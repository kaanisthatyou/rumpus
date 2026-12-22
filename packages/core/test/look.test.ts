// The personal workspace's own look, a look changed while another workspace is open, everything read at once, and
// the one check of a channel's name (PLAN.md 5.30).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type Channel,
  channelNameProblem,
  cleanChannelName,
  type Frame,
  type Response,
  type WorkspaceState,
  type WorkspaceSummary,
} from '@rumpus/protocol';
import { afterAll, describe, expect, it } from 'vitest';
import { LocalSigner } from '../src/identity.js';
import { Core } from '../src/server.js';

const cores: Core[] = [];
afterAll(() => {
  for (const c of cores) c.shutdown();
});
const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

function app(dir = mkdtempSync(join(tmpdir(), 'rumpus-look-')), signer = new LocalSigner()) {
  const core = new Core({
    appDir: dir,
    language: 'tr',
    env: { PATH: '' },
    platform: 'linux',
    runner: async () => ({ code: 1, stdout: '', stderr: '', timedOut: false, failed: true }),
    signer,
    peer: { host: '127.0.0.1', port: 0 },
  });
  cores.push(core);
  let listener: (f: unknown) => void = () => {};
  const sent: Frame[] = [];
  core.attach({ send: (f) => sent.push(f), onFrame: (l) => (listener = l) });
  let id = 0;
  const call = async <T>(method: string, params?: unknown): Promise<T> => {
    const rid = ++id;
    listener({ id: rid, method, params });
    for (let i = 0; i < 1000; i++) {
      const r = sent.find((f) => 'id' in f && f.id === rid && ('result' in f || 'error' in f)) as Response | undefined;
      if (r) {
        if ('error' in r) throw new Error(r.error.code);
        return r.result as T;
      }
      await new Promise((res) => setTimeout(res, 5));
    }
    throw new Error(`no answer: ${method}`);
  };
  return { core, call, dir, signer };
}

const personal = async (a: ReturnType<typeof app>) =>
  (await a.call<WorkspaceSummary[]>('workspaces.list')).find((w) => w.id === 'personal');

describe('the look of a workspace', () => {
  it('gives the personal workspace a name, an icon and a banner that outlive a restart and a new team', async () => {
    const a = app();
    expect((await a.call<WorkspaceState>('workspace.get')).name).toBe('');
    const named = await a.call<WorkspaceState>('workspace.look', { name: ' Atölye ', about: 'Kendi işler' });
    expect(named).toMatchObject({ kind: 'personal', name: 'Atölye', about: 'Kendi işler' });
    await a.call('workspace.picture', { slot: 'icon', data: PNG });
    const pictured = await a.call<WorkspaceState>('workspace.picture', { slot: 'banner', data: PNG });
    expect(pictured.icon?.blob).toBe(pictured.banner?.blob);
    // Making a team rewrites the list the look is kept beside.
    await a.call('workspaces.create', { name: 'Ekip' });
    expect(await personal(a)).toMatchObject({ name: 'Atölye', icon: pictured.icon, manage: true });
    a.core.shutdown();

    const again = app(a.dir, a.signer);
    expect(await personal(again)).toMatchObject({ name: 'Atölye', icon: pictured.icon });
    // Changed while the team is the open one: the answer is the personal one's, the open one stays.
    const cleared = await again.call<WorkspaceState>('workspace.look', { id: 'personal', name: '' });
    expect(cleared).toMatchObject({ id: 'personal', name: '' });
    expect((await again.call<WorkspaceState>('workspace.get')).name).toBe('Ekip');
    await again.call('workspace.picture', { id: 'personal', slot: 'icon', data: null });
    expect((await personal(again))?.icon).toBeUndefined();
  });

  it('refuses a team without a name, a workspace that is not here, and roles in the personal one', async () => {
    const a = app();
    await expect(a.call('workspace.look', { id: 'yok', name: 'x' })).rejects.toThrow('not_found');
    await expect(a.call('roles.save', { name: 'Tasarım', color: '' })).rejects.toThrow('bad_request');
    await a.call('workspaces.create', { name: 'Ekip' });
    await expect(a.call('workspace.look', { name: ' ' })).rejects.toThrow('bad_request');
  });

  it('counts everything in a workspace as read', async () => {
    const a = app();
    await expect(a.call('workspaces.read', { id: 'yok' })).rejects.toThrow('not_found');
    expect(await a.call('workspaces.read', { id: 'personal' })).toEqual({ ok: true });
  });
});

describe("a channel's name", () => {
  it('says why a typed name cannot be one', () => {
    expect(cleanChannelName('  İş Planı ')).toBe('iş-planı');
    expect(channelNameProblem('İş Planı')).toBeUndefined();
    expect(channelNameProblem('   ')).toBe('empty');
    expect(channelNameProblem('a/b')).toBe('characters');
    expect(channelNameProblem('oyun!')).toBe('characters');
    expect(channelNameProblem('-oyun')).toBe('start');
    expect(channelNameProblem('x'.repeat(41))).toBe('long');
    expect(channelNameProblem('x'.repeat(40))).toBeUndefined();
    expect(channelNameProblem('Genel', ['genel'])).toBe('taken');
  });

  it('is refused by the core for the same reasons, also when a channel is renamed', async () => {
    const a = app();
    await expect(a.call('channels.create', { name: 'a/b' })).rejects.toThrow('bad_request');
    await expect(a.call('channels.create', { name: 'Genel' })).rejects.toThrow('handle_taken');
    const c = await a.call<Channel>('channels.create', { name: 'Oyun Notları' });
    expect(c.name).toBe('oyun-notları');
    await expect(a.call('channels.rename', { id: c.id, name: 'genel' })).rejects.toThrow('handle_taken');
    // Its own name is not taken from itself.
    expect((await a.call<Channel>('channels.rename', { id: c.id, name: 'oyun-notları' })).id).toBe(c.id);
  });
});
