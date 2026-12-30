import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import {
  closeSync,
  createReadStream,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type {
  DepotState,
  FileEntry,
  Frame,
  Message,
  MessageFile,
  PhoneState,
  Response,
  WorkspaceState,
} from '@rumpus/protocol';
import { cleanFileName, fileKind } from '@rumpus/protocol';
import { afterAll, describe, expect, it } from 'vitest';
import type { DriverEvent, OpenSession } from '../src/drivers/types.js';
import { FileStore, FileTickets, imageSize, type LocalFile } from '../src/files.js';
import { LocalSigner } from '../src/identity.js';
import { Previews } from '../src/previews.js';
import { which } from '../src/proc.js';
import { Core } from '../src/server.js';
import { messageExtra, WorkspaceStore } from '../src/store.js';

const tmp = (p: string) => mkdtempSync(join(tmpdir(), p));
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const cores: Core[] = [];
afterAll(() => {
  for (const c of cores) c.shutdown();
});

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

function app() {
  const bin = tmp('rumpus-files-bin-');
  writeFileSync(join(bin, 'claude'), '');
  const web = tmp('rumpus-files-web-');
  writeFileSync(join(web, 'index.html'), '<!doctype html>');
  const sessions: {
    emit: (e: DriverEvent) => void;
    sent: string[];
    images: number;
    mcp?: { url: string; token: string };
  }[] = [];
  const open: OpenSession = (o, emit) => {
    const s = { emit, sent: [] as string[], images: 0, ...(o.mcp ? { mcp: o.mcp } : {}) };
    sessions.push(s);
    return {
      steering: 'live',
      busy: false,
      send: (t, images) => {
        s.sent.push(t);
        s.images += images?.length ?? 0;
      },
      stop: () => {},
      dispose: () => {},
    };
  };
  const filesDir = tmp('rumpus-files-dir-');
  const core = new Core({
    appDir: tmp('rumpus-files-app-'),
    filesDir,
    language: 'en',
    env: { PATH: bin },
    platform: 'linux',
    runner: async (_f, args) =>
      args[0] === '--version'
        ? { code: 0, stdout: '2.1.0', stderr: '', timedOut: false }
        : args[0] === 'auth'
          ? {
              code: 0,
              stdout: JSON.stringify({ loggedIn: true, authMethod: 'claude.ai' }),
              stderr: '',
              timedOut: false,
            }
          : { code: 1, stdout: '', stderr: '', timedOut: false, failed: true },
    drivers: { 'claude-code': open },
    launch: (path) => ({ file: path, args: [] }),
    signer: new LocalSigner(),
    peer: { host: '127.0.0.1', port: 0 },
    web: { dir: web, port: 0, https: false },
  });
  cores.push(core);
  let listener: (f: unknown) => void = () => {};
  const sent: Frame[] = [];
  core.attach({ send: (f) => sent.push(f), onFrame: (l) => (listener = l) });
  let id = 0;
  const call = async <T>(method: string, params?: unknown): Promise<T> => {
    const rid = ++id;
    listener({ id: rid, method, params });
    for (let i = 0; i < (process.env.RUMPUS_LARGE_FILES ? 60_000 : 2000); i++) {
      const r = sent.find((f) => 'id' in f && f.id === rid && ('result' in f || 'error' in f)) as Response | undefined;
      if (r) {
        if ('error' in r) throw new Error(r.error.code);
        return r.result as T;
      }
      await new Promise((res) => setTimeout(res, 5));
    }
    throw new Error(`no answer: ${method}`);
  };
  const events = (event: string) =>
    sent.filter((f) => 'event' in f && f.event === event).map((f) => (f as { data: unknown }).data);
  const list = () => call<FileEntry[]>('files.list');
  /** A file on disk with these bytes, kept for sending. */
  const add = (name: string, bytes: Buffer) => {
    const path = join(tmp('rumpus-files-src-'), name);
    writeFileSync(path, bytes);
    return call<MessageFile>('files.add', { path });
  };
  return { core, call, sessions, events, list, add, filesDir };
}
type App = ReturnType<typeof app>;

async function until<T>(
  fn: () => Promise<T | undefined | false> | T | undefined | false,
  what: string,
  ms = 12_000,
): Promise<T> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 40));
  }
  throw new Error(`timed out: ${what}`);
}

/** Two apps in one team workspace. */
async function team(): Promise<{ a: App; b: App; ws: WorkspaceState }> {
  const [a, b] = [app(), app()];
  await a.call('settings.update', { profile: { name: 'Ada' } });
  await b.call('settings.update', { profile: { name: 'Bo' } });
  const ws = await a.call<WorkspaceState>('workspaces.create', { name: 'Team' });
  const { code } = await a.call<{ code: string }>('invites.create', { role: 'editor' });
  await b.call('invites.join', { code });
  const join_ = await until(async () => (await a.call<WorkspaceState>('workspace.get')).joins?.[0], 'join request');
  await a.call('invites.answer', { id: join_.id, approve: true });
  await until(async () => {
    await b.call('workspaces.open', { id: ws.id }).catch(() => {});
    return (await b.call<WorkspaceState>('workspace.get')).members?.length === 2;
  }, 'joined');
  return { a, b, ws };
}
const channelOf = async (x: App) =>
  (await x.call<WorkspaceState>('workspace.get')).channels.find((c) => c.kind === 'channel')?.id as string;

describe('a file of this computer', () => {
  function shelf() {
    const known = new Map<string, LocalFile>();
    const folder = tmp('rumpus-files-depot-');
    const own = tmp('rumpus-files-own-');
    const passing = tmp('rumpus-files-passing-');
    const index = {
      localFile: (h: string) => known.get(h),
      saveLocalFile: (f: LocalFile) => void known.set(f.hash, f),
    };
    return { folder, own, passing, files: new FileStore(() => folder, index, passing) };
  }

  it('is noted where it lies, and copied only from the temporary folder', async () => {
    const { folder, own, passing, files } = shelf();
    const path = join(own, 'film.mp4');
    writeFileSync(path, 'film');
    const kept = await files.add(path);
    expect(files.path(kept.hash)).toBe(path);
    expect(files.keeps(path)).toBe(false);
    expect(readdirSync(folder)).toEqual([]);
    writeFileSync(join(passing, 'soon.txt'), 'gone soon');
    const copied = await files.add(join(passing, 'soon.txt'));
    expect(files.path(copied.hash)).toBe(join(folder, 'soon.txt'));
    rmSync(path);
    expect(files.path(kept.hash)).toBeUndefined();
  });

  it('is copied once into the download location', async () => {
    const { own, passing, files } = shelf();
    const path = join(own, 'film.mp4');
    writeFileSync(path, 'film');
    const { hash } = await files.add(path);
    for (let i = 0; i < 2; i++) await files.copyTo(hash, path, passing, 'film.mp4');
    expect(readdirSync(passing)).toEqual(['film.mp4']);
    writeFileSync(join(passing, 'film.mp4'), 'mine');
    await files.copyTo(hash, path, passing, 'film.mp4');
    expect(readdirSync(passing).sort()).toEqual(['film (2).mp4', 'film.mp4']);
  });
});

describe('previews of a video', () => {
  const ffmpeg = which('ffmpeg');
  const make = () => {
    const path = join(tmp('rumpus-files-video-'), 'film.mp4');
    const args = ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=1080x1920:r=30:d=3', '-c:v', 'libx264'];
    execFileSync(ffmpeg as string, [...args, '-qp', '8', '-pix_fmt', 'yuv420p', path]);
    return path;
  };

  it.skipIf(!ffmpeg)(
    'are a still picture and a much smaller copy, kept for the next time',
    async () => {
      const path = make();
      const previews = new Previews(tmp('rumpus-files-previews-'), () => ffmpeg);
      await Promise.all([
        previews.make(path, 'a'.repeat(64), 'film.mp4', 'small', false),
        previews.make(path, 'a'.repeat(64), 'film.mp4', 'poster', true),
      ]);
      const small = previews.ready('a'.repeat(64), 'small') as string;
      expect(readFileSync(small).length).toBeLessThan(readFileSync(path).length / 2);
      expect(readFileSync(small).indexOf('moov')).toBeLessThan(readFileSync(small).indexOf('mdat'));
      expect(imageSize(readFileSync(previews.ready('a'.repeat(64), 'poster') as string))).toEqual({
        width: 360,
        height: 640,
      });
      expect(previews.wanted(path, 'a'.repeat(64), 'film.mp4', 'small')).toBe(false);
      previews.drop('a'.repeat(64));
      expect(previews.ready('a'.repeat(64), 'small')).toBeUndefined();
      // Not a video at all: tried once, then the file itself is the answer.
      const fake = join(tmp('rumpus-files-video-'), 'fake.mp4');
      writeFileSync(fake, 'nothing');
      await previews.make(fake, 'b'.repeat(64), 'fake.mp4', 'poster', true);
      expect(previews.wanted(fake, 'b'.repeat(64), 'fake.mp4', 'poster')).toBe(false);
    },
    60_000,
  );

  it('are none without ffmpeg', async () => {
    const previews = new Previews(tmp('rumpus-files-previews-'), () => undefined);
    expect(previews.wanted('film.mp4', 'a'.repeat(64), 'film.mp4', 'poster')).toBe(false);
  });
});

describe('a download that broke off', () => {
  it('goes on from where it stopped, and starts over when the file is another one', async () => {
    const path = join(tmp('rumpus-files-resume-'), 'film.mp4');
    writeFileSync(path, '0123456789');
    const tickets = new FileTickets(() => ({ path, name: 'film.mp4' }));
    const id = tickets.issue({ ws: 'w', message: 'm', hash: 'a'.repeat(64) });
    const server = createServer((req, res) => tickets.serve(id, new URL(req.url ?? '/', 'http://files'), req, res));
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const get = (headers: Record<string, string>) =>
      fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/?dl=1`, { headers });
    try {
      const first = await get({});
      const etag = first.headers.get('etag') as string;
      expect(await first.text()).toBe('0123456789');
      const rest = await get({ range: 'bytes=4-', 'if-range': etag });
      expect([rest.status, await rest.text()]).toEqual([206, '456789']);
      const other = await get({ range: 'bytes=4-', 'if-range': '"other"' });
      expect([other.status, await other.text()]).toEqual([200, '0123456789']);
    } finally {
      server.close();
      server.closeAllConnections();
    }
  });
});

describe('what a file is', () => {
  it('cleans names, and never takes the kind from the sender', () => {
    expect(cleanFileName('../../etc/passwd')).toBe('..-..-etc-passwd');
    expect(cleanFileName('con.txt')).toBe('_con.txt');
    expect(cleanFileName('a\u202egnp.exe')).toBe('agnp.exe');
    expect(cleanFileName('  . ')).toBe('file');
    expect(cleanFileName(`${'x'.repeat(300)}.pdf`)).toHaveLength(150);
    expect([fileKind('a.svg'), fileKind('a.html'), fileKind('a.PDF'), fileKind('a.exe'), fileKind('.env')]).toEqual([
      'text',
      'text',
      'pdf',
      'other',
      'text',
    ]);
    const hash = 'a'.repeat(64);
    const { files } = messageExtra({
      files: [
        { hash, name: 'x.exe', size: 5, mime: 'image/png' },
        { hash, name: 'twice.png', size: 5 },
        { hash: 'nope', name: 'y', size: 5 },
        { hash: 'b'.repeat(64), name: 'z', size: -1 },
      ],
    });
    expect(files).toEqual([{ hash, name: 'x.exe', size: 5 }]);
  });

  it('reads the size of a picture', () => {
    expect(imageSize(PNG)).toEqual({ width: 1, height: 1 });
    expect(imageSize(Buffer.alloc(40))).toBeUndefined();
  });

  it('keeps a file only under the hash of its bytes, and not one that changed since', async () => {
    const index = new Map<string, LocalFile>();
    const folder = tmp('rumpus-store-');
    const store = new FileStore(() => folder, {
      localFile: (h) => index.get(h),
      saveLocalFile: (f) => index.set(f.hash, f),
    });
    const good = Buffer.from('good');
    store.append(sha(good), Buffer.from('evil'));
    expect(await store.finish(sha(good), 'x.txt')).toBe(false);
    expect(readdirSync(folder)).toEqual(['.rumpus']);
    expect(store.received(sha(good))).toBe(0);
    store.append(sha(good), good);
    expect(await store.finish(sha(good), 'x.txt')).toBe(true);
    const path = store.path(sha(good)) as string;
    expect(path).toBe(join(folder, 'x.txt'));
    writeFileSync(path, 'something else');
    expect(store.path(sha(good))).toBeUndefined();
  });
});

describe('files in one workspace', () => {
  it('sends a file alone, lists it, and takes it off without touching the disk', async () => {
    const x = app();
    const channelId = await channelOf(x);
    const f = await x.add('photo.png', PNG);
    expect(f).toMatchObject({ name: 'photo.png', mime: 'image/png', width: 1, height: 1 });
    await expect(x.call('messages.send', { channelId, text: ' ' })).rejects.toThrow('bad_request');
    await expect(x.call('messages.send', { channelId, text: '', files: ['f'.repeat(64)] })).rejects.toThrow(
      'not_found',
    );
    const m = await x.call<Message>('messages.send', { channelId, text: '', files: [f.hash] });
    expect(await x.call('records.list')).toEqual([]);
    const notes = await x.add('plan.md', Buffer.from('# Plan\nçok önemli'));
    const direct = await x.call<Message>('files.post', { files: [notes.hash] });
    expect((await x.list()).map((e) => [e.name, e.channelId, e.here, e.mine])).toEqual([
      ['plan.md', 'files', true, true],
      ['photo.png', channelId, true, true],
    ]);
    expect(await x.call('files.text', { message: direct.id, hash: notes.hash })).toEqual({
      text: '# Plan\nçok önemli',
      cut: false,
    });

    const { url } = await x.call<{ url: string }>('files.link', { message: m.id, hash: f.hash });
    const shown = await fetch(url);
    expect(shown.headers.get('content-type')).toBe('image/png');
    expect(sha(Buffer.from(await shown.arrayBuffer()))).toBe(f.hash);
    const part = await fetch(url, { headers: { range: 'bytes=1-3' } });
    expect([part.status, await part.text()]).toEqual([206, 'PNG']);
    expect((await fetch(`${url}?dl=1`)).headers.get('content-disposition')).toMatch(/^attachment/);

    const { path } = await x.call<{ path: string }>('files.save', { message: m.id, hash: f.hash });
    await x.call('files.remove', { message: m.id, hash: f.hash });
    expect((await x.list()).map((e) => e.name)).toEqual(['plan.md']);
    expect((await fetch(url)).status).toBe(403);
    expect(existsSync(path)).toBe(true);
  });

  it('refuses a folder another workspace uses until it is confirmed', async () => {
    const x = app();
    const first = await x.call<DepotState>('files.depot');
    expect(first).toMatchObject({ folder: join(x.filesDir, 'Personal'), isDefault: true });
    await x.call('workspaces.create', { name: 'Team' });
    await expect(x.call('files.setDepot', { folder: first.folder })).rejects.toThrow('folder_shared');
    const inner = join(first.folder, 'inner');
    mkdirSync(inner);
    await expect(x.call('files.setDepot', { folder: inner })).rejects.toThrow('folder_shared');
    expect(await x.call('files.setDepot', { folder: first.folder, force: true })).toMatchObject({
      folder: first.folder,
    });
  });

  it('serves a paired phone, takes its files, and tells it no paths', async () => {
    const x = app();
    const channelId = await channelOf(x);
    const f = await x.add('a.bin', randomBytes(300_000));
    const m = await x.call<Message>('messages.send', { channelId, text: 'x', files: [f.hash] });
    await x.call('settings.update', { phone: true });
    const base = await until(async () => (await x.call<PhoneState>('phones.state')).url, 'phone server');
    const { url: pairing } = await x.call<{ url: string }>('phones.pair');
    const json = { 'content-type': 'application/json', 'x-rumpus': '1' };
    const code = new URL(pairing).searchParams.get('pair');
    const { token } = (await (
      await fetch(`${base}/api/pair`, { method: 'POST', headers: json, body: JSON.stringify({ code, name: 'P' }) })
    ).json()) as { token: string };
    const ask = async (method: string, params?: unknown) =>
      (await (
        await fetch(`${base}/api/frame`, {
          method: 'POST',
          headers: { ...json, 'x-rumpus-phone': token },
          body: JSON.stringify({ id: 1, method, params }),
        })
      ).json()) as { result?: { url: string }; error?: { code: string } };
    const link = (await ask('files.link', { message: m.id, hash: f.hash })).result?.url as string;
    expect(link).toMatch(/^\/api\/file\//);
    expect(sha(Buffer.from(await (await fetch(`${base}${link}?dl=1`)).arrayBuffer()))).toBe(f.hash);
    expect((await fetch(`${base}/api/file/guess`)).status).toBe(403);
    for (const method of ['files.add', 'files.save', 'files.setDepot'])
      expect((await ask(method, {})).error?.code).toBe('not_allowed');

    const photo = randomBytes(500_000);
    const up = (headers: Record<string, string>) =>
      fetch(`${base}/api/upload?name=${encodeURIComponent('fotoğraf.jpg')}`, { method: 'POST', headers, body: photo });
    expect((await up({ 'x-rumpus': '1' })).status).toBe(401);
    const kept = (await (await up({ 'x-rumpus': '1', 'x-rumpus-phone': token })).json()) as MessageFile;
    expect(kept).toMatchObject({ hash: sha(photo), name: 'fotoğraf.jpg' });
    expect((await ask('files.post', { files: [kept.hash] })).error).toBeUndefined();
    expect((await x.list())[0]?.name).toBe('fotoğraf.jpg');
  });

  it('gives an agent the files of a message, and lets it attach only from its own folder', async () => {
    const x = app();
    const folder = tmp('rumpus-agent-');
    const outside = join(tmp('rumpus-outside-'), 'secret.txt');
    writeFileSync(outside, 'secret');
    writeFileSync(join(folder, 'model.glb'), 'model');
    let linked = true;
    try {
      symlinkSync(outside, join(folder, 'link.txt'));
    } catch {
      linked = false; // Windows without the right to make links
    }
    const agent = await x.call<{ id: string }>('agents.save', {
      kind: 'claude-code',
      name: 'Fx',
      handle: 'fx',
      folder,
      mode: 'edit',
      instructions: '',
    });
    const channel = (await x.call<WorkspaceState>('workspace.get')).channels.find((c) => c.agentId === agent.id)?.id;
    const png = await x.add('ref.png', PNG);
    const zip = await x.add('kit.zip', Buffer.from('zip'));
    await x.call('messages.send', { channelId: channel, text: '', files: [png.hash, zip.hash] });
    const s = await until(() => x.sessions.find((v) => v.sent.length > 0), 'the job');
    expect(s.sent[0]).toContain('kit.zip');
    expect(s.sent[0]).toContain(x.filesDir);
    expect(s.images).toBe(1);
    const tool = async (name: string, args: unknown) => {
      const res = await fetch(s.mcp?.url as string, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          authorization: `Bearer ${s.mcp?.token}`,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
      });
      return res.text();
    };
    expect(await tool('attach_file', { path: outside })).toContain('only files inside');
    expect(await tool('attach_file', { path: '../x' })).toMatch(/only files inside|No such file/);
    if (linked) expect(await tool('attach_file', { path: 'link.txt' })).toContain('only files inside');
    expect(await tool('attach_file', { path: 'model.glb' })).toContain('Attached');
    const listed = await tool('list_files', { query: 'kit' });
    expect(listed).toContain('kit.zip');
    expect(await tool('get_file', { id: /[\w-]+\/[a-f0-9]{12}/.exec(listed.replaceAll('\\n', ' '))?.[0] })).toContain(
      'kit.zip',
    );
    s.emit({ type: 'end', ok: true, final: 'Here.' });
    await until(async () => (await x.list()).some((f) => f.name === 'model.glb'), 'the attached file').catch(() => {
      throw new Error(`answer: ${JSON.stringify(x.events('message.added'))}`);
    });
  });
});

describe('files between two apps', () => {
  it('fetches on demand, resumes, refuses strangers, and forgets a removed file', async () => {
    const { a, b, ws } = await team();
    const channelId = await channelOf(a);
    const big = randomBytes(5 * 1024 * 1024 + 123);
    const f = await a.add('scene.blend', big);
    const small = await a.add('look.png', PNG);
    const m = await a.call<Message>('messages.send', { channelId, text: 'both', files: [f.hash, small.hash] });
    // The picture comes by itself, the scene only when asked for.
    await until(async () => (await b.list()).find((e) => e.name === 'look.png')?.here, 'the picture');
    expect((await b.list()).find((e) => e.name === 'scene.blend')).toMatchObject({ here: false, mine: false });
    await expect(b.call('files.link', { message: m.id, hash: f.hash })).rejects.toThrow('not_here');
    await expect(b.call('files.remove', { message: m.id, hash: f.hash })).rejects.toThrow('not_allowed');

    // As if an earlier download had stopped after 3 MB.
    const folder = (await b.call<DepotState>('files.depot')).folder;
    mkdirSync(join(folder, '.rumpus'), { recursive: true });
    writeFileSync(join(folder, '.rumpus', `${f.hash}.part`), big.subarray(0, 3 * 1024 * 1024));
    expect(await b.call('files.fetch', { message: m.id, hash: f.hash })).toEqual({ here: false });
    await until(async () => (await b.list()).find((e) => e.name === 'scene.blend')?.here, 'the scene');
    expect(sha(readFileSync(join(folder, 'scene.blend')))).toBe(f.hash);
    const steps = (b.events('file.changed') as { hash: string; state: string; received?: number }[]).filter(
      (e) => e.hash === f.hash,
    );
    expect(steps[0]).toMatchObject({ state: 'loading', received: 3 * 1024 * 1024 });
    expect(steps.at(-1)?.state).toBe('here');

    // A file dropped into the depot is in no channel there either, and counts nowhere as unread.
    const doc = await a.add('contract.pdf', Buffer.from('%PDF-1.7'));
    const posted = await a.call<Message>('files.post', { files: [doc.hash] });
    await until(async () => (await b.list()).some((e) => e.name === 'contract.pdf'), 'the document');
    expect(
      (await b.call<{ messages: Message[] }>('messages.list', { channelId })).messages.map((x) => x.id),
    ).not.toContain(posted.id);

    // Another workspace of the same person does not open this one's files.
    const other = await a.call<WorkspaceState>('workspaces.create', { name: 'Other' });
    const peer = a.core as unknown as { load(id: string): { depot: { serve(b: unknown): unknown } } };
    expect(peer.load(other.id).depot.serve({ message: m.id, hash: f.hash, offset: 0 })).toBeUndefined();
    expect(peer.load(ws.id).depot.serve({ message: m.id, hash: f.hash, offset: 0 })).toBeDefined();
    await a.call('workspaces.open', { id: ws.id });

    await a.call('files.remove', { message: m.id, hash: f.hash });
    await until(async () => !(await b.list()).some((e) => e.name === 'scene.blend'), 'taken off');
    expect(peer.load(ws.id).depot.serve({ message: m.id, hash: f.hash, offset: 0 })).toBeUndefined();
    expect(existsSync(join(folder, 'scene.blend'))).toBe(true);

    // Nobody online has it: told soon, with a name.
    a.core.shutdown();
    cores.splice(cores.indexOf(a.core), 1);
    const at = Date.now();
    await b.call('files.fetch', { message: posted.id, hash: doc.hash });
    const failed = await until(
      () =>
        (b.events('file.changed') as { hash: string; state: string; code?: string; who?: string }[]).find(
          (e) => e.hash === doc.hash && e.state === 'failed',
        ),
      'told it is away',
    );
    expect(failed).toMatchObject({ code: 'file_away', who: 'Ada' });
    expect(Date.now() - at).toBeLessThan(5000);
  }, 60_000);
});

describe('an app from before files', () => {
  it('keeps the event whole, and the files show once it is updated', () => {
    const dir = tmp('rumpus-old-');
    const store = new WorkspaceStore(join(dir, 'x.db'), 'me');
    const hash = 'c'.repeat(64);
    store.commit({
      type: 'message.posted',
      data: {
        id: 'm1',
        channelId: 'c1',
        author: { kind: 'person', id: 'me', name: 'Me' },
        text: '',
        created: 1,
        files: [{ hash, name: 'a.zip', size: 3 }],
      },
    });
    // What the older version stored of it.
    (store as unknown as { db: { exec(sql: string): void } }).db.exec(
      "UPDATE messages SET extra = NULL; DELETE FROM meta WHERE key = 'files'",
    );
    expect(store.message('m1')?.files).toBeUndefined();
    store.close();
    const again = new WorkspaceStore(join(dir, 'x.db'), 'me');
    expect(again.message('m1')?.files).toEqual([{ hash, name: 'a.zip', size: 3 }]);
    again.close();
    rmSync(dir, { recursive: true, force: true });
  });
});

// By hand, since it writes about 6 GB: RUMPUS_LARGE_FILES=1 vitest run packages/core/test/files.test.ts -t gigabytes
describe.skipIf(!process.env.RUMPUS_LARGE_FILES)('a file of two gigabytes', () => {
  it('reaches another member whole, without filling the memory', { timeout: 600_000 }, async () => {
    const { a, b } = await team();
    const channelId = await channelOf(a);
    const src = tmp('rumpus-files-large-');
    try {
      const path = join(src, 'big.bin');
      const chunk = randomBytes(64 * 1024 * 1024);
      const fd = openSync(path, 'w');
      for (let i = 0; i < 32; i++) {
        chunk.writeUInt32LE(i);
        // A byte short of the limit: a size that is no multiple of the pieces'.
        writeSync(fd, i === 31 ? chunk.subarray(0, -1) : chunk);
      }
      closeSync(fd);
      const before = process.memoryUsage().rss;
      let peak = before;
      const watch = setInterval(() => {
        peak = Math.max(peak, process.memoryUsage().rss);
      }, 50);
      const start = Date.now();
      const f = await a.call<MessageFile>('files.add', { path });
      const added = Date.now();
      const m = await a.call<Message>('messages.send', { channelId, text: '', files: [f.hash] });
      await until(async () => (await b.list()).length === 1, 'the message');
      await b.call('files.fetch', { message: m.id, hash: f.hash });
      await until(async () => (await b.list())[0]?.here, 'the file', 400_000);
      clearInterval(watch);
      const got = createHash('sha256');
      const { folder } = await b.call<DepotState>('files.depot');
      for await (const part of createReadStream(join(folder, 'big.bin'))) got.update(part as Buffer);
      expect(got.digest('hex')).toBe(f.hash);
      const grown = Math.round((peak - before) / 1024 / 1024);
      console.log(`kept in ${added - start} ms, fetched in ${Date.now() - added} ms, memory grew ${grown} MB`);
      expect(grown).toBeLessThan(200);
    } finally {
      for (const dir of [src, a.filesDir, b.filesDir]) rmSync(dir, { recursive: true, force: true });
    }
  });
});
