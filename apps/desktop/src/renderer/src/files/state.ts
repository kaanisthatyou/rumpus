// Files in the page (PLAN.md 5.32): what is on its way, the addresses files are shown from, and sending, saving and
// opening them on a computer and on a phone.
import {
  type CoreEvents,
  type DepotState,
  FILE_MAX_BYTES,
  type FileEntry,
  fileKind,
  type Message,
  type MessageFile,
} from '@rumpus/protocol';
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import i18n from '../i18n';
import { core, RpcError } from '../rpc';
import { useApp } from '../store';

export const onPhone = typeof document !== 'undefined' && document.documentElement.dataset.phone === '1';
const LONG = 30 * 60_000;

/** One file of one message, as every view here takes it. */
export interface FileItem extends MessageFile {
  message: string;
  caption?: string;
  /** On the depot's page: this person may take it off the list. */
  mine?: boolean;
}

/** A message's files and its agent's pictures, in one list. */
export function itemsOf(m: Message): FileItem[] {
  return [
    ...(m.files ?? []).map((f) => ({ ...f, message: m.id })),
    ...(m.images ?? []).map((i) => {
      const [hash = '', ext = 'png'] = i.blob.split('.');
      return {
        hash,
        name: `${i.caption?.slice(0, 60) || `image-${hash.slice(0, 8)}`}.${ext}`,
        size: 0,
        mime: i.mime,
        message: m.id,
        ...(i.caption ? { caption: i.caption } : {}),
        ...(i.width && i.height ? { width: i.width, height: i.height } : {}),
      };
    }),
  ];
}

/** A file waiting above a message box. */
export interface Staged {
  id: string;
  name: string;
  size: number;
  /** A picture's own bytes, shown before anything is stored. */
  preview?: string;
  progress?: number;
  file?: MessageFile;
  error?: string;
}

interface FilesState {
  /** What the core last said about files on their way, by hash. */
  moves: Record<string, CoreEvents['file.changed']>;
  links: Record<string, string>;
  texts: Record<string, { text: string; cut: boolean }>;
  staged: Record<string, Staged[]>;
  list?: FileEntry[] | undefined;
  depot?: DepotState | undefined;
  /** Counts up when files may have arrived by a way that names no hash. */
  epoch: number;
}

export const useFiles = create<FilesState>(() => ({ moves: {}, links: {}, texts: {}, staged: {}, epoch: 0 }));
const set = useFiles.setState;
const get = useFiles.getState;
const key = (f: { message: string; hash: string }) => `${f.message}/${f.hash}`;
const codeOf = (err: unknown) => (err instanceof RpcError ? err.code : 'internal');
const say = (code: string) => useApp.getState().flash(i18n.t(`errors.${code}`, i18n.t('errors.internal')));

core.on('file.changed', (e) => {
  set((s) => ({ moves: { ...s.moves, [e.hash]: e } }));
  if (e.state === 'here' && get().list) {
    set((s) => ({ list: s.list?.map((f) => (f.hash === e.hash ? { ...f, here: true } : f)) }));
  }
});
core.on('reports.images', () => set((s) => ({ epoch: s.epoch + 1 })));
const again = () => get().list && void loadFiles();
core.on('message.added', (m) => (m.files?.length || m.images?.length) && again());
core.on('message.updated', again);
core.on('message.deleted', again);
// A restarted core has forgotten its addresses.
core.onConnect(() => {
  previews.clear();
  set((s) => ({ links: {}, epoch: s.epoch + 1 }));
});

export async function loadFiles(): Promise<void> {
  const ws = useApp.getState().workspace?.id;
  const list = await core.call('files.list').catch(() => undefined);
  if (list && useApp.getState().workspace?.id === ws) set({ list });
}

export async function loadDepot(): Promise<void> {
  const depot = await core.call('files.depot').catch(() => undefined);
  if (depot) set({ depot });
}

// ---------------------------------------------------------------- showing

export type FileStatus = 'asking' | 'here' | 'elsewhere' | 'loading' | 'failed';

/** An address to show a file from, once it is on the computer the page talks to. */
export function useFile(f: FileItem, wanted = true) {
  const url = useFiles((s) => s.links[key(f)]);
  const move = useFiles((s) => s.moves[f.hash]);
  const epoch = useFiles((s) => s.epoch);
  const [missing, setMissing] = useState(false);
  const arrived = move?.state === 'here';
  // biome-ignore lint/correctness/useExhaustiveDependencies: an arrival and the epoch are reasons to ask again
  useEffect(() => {
    if (url || !wanted) return;
    let live = true;
    linkOf(f).then(
      () => live && setMissing(false),
      () => live && setMissing(true),
    );
    return () => {
      live = false;
    };
  }, [url, wanted, f.message, f.hash, arrived, epoch]);
  const status: FileStatus = url
    ? 'here'
    : move?.state === 'loading'
      ? 'loading'
      : move?.state === 'failed'
        ? 'failed'
        : missing
          ? 'elsewhere'
          : 'asking';
  return { url, status, move };
}

async function linkOf(f: FileItem): Promise<string> {
  const known = get().links[key(f)];
  if (known) return known;
  const { url } = await core.call('files.link', { message: f.message, hash: f.hash });
  set((s) => ({ links: { ...s.links, [key(f)]: url } }));
  return url;
}

// ---------------------------------------------------------------- videos on a phone

/** What a phone shows of a video: `preparing` while the computer makes it, `none` when only the file itself is there. */
export type Preview = { state: 'ready'; url: string; size: number } | { state: 'preparing' | 'none' };
const previews = new Map<string, { at: number; got: Extract<Preview, { state: 'ready' }> }>();
const PREVIEW_LIFE = 50 * 60_000;

/** A video's small copy or still picture. The computer may be busy making it, so the page asks until it is there. */
export function usePreview(f: FileItem, as: 'small' | 'poster', wanted: boolean): Preview {
  const id = `${as}/${key(f)}`;
  const [found, setFound] = useState<Preview>({ state: 'preparing' });
  const epoch = useFiles((s) => s.epoch);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the file is named by its message and hash
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    const ask = async () => {
      const known = previews.get(id);
      if (known && Date.now() - known.at < PREVIEW_LIFE) return setFound(known.got);
      for (let misses = 0; live; ) {
        try {
          const got = await core.call('files.preview', { message: f.message, hash: f.hash, as });
          if (got.state === 'ready') previews.set(id, { at: Date.now(), got });
          if (live) setFound(got);
          if (got.state !== 'preparing') return;
        } catch {
          if (++misses > 2) return void (live && setFound({ state: 'none' }));
        }
        await new Promise((r) => setTimeout(r, 1000));
      }
    };
    setFound({ state: 'preparing' });
    void ask();
    return () => {
      live = false;
    };
  }, [id, wanted, epoch]);
  return found;
}

/** An address that is over: the next look asks for a new one. */
export const dropPreview = (f: FileItem, as: 'small' | 'poster') => void previews.delete(`${as}/${key(f)}`);

/** An address that stopped working (an hour is over): the next look asks for a new one. */
export function dropLink(f: FileItem): void {
  const url = get().links[key(f)];
  if (!url || dropped.get(key(f)) === url) return;
  // Only once per address, or a file that cannot be drawn at all would be asked for without end.
  const again = dropped.has(key(f)) && Date.now() - (droppedAt.get(key(f)) ?? 0) < 60_000;
  dropped.set(key(f), url);
  droppedAt.set(key(f), Date.now());
  if (again) return;
  set((s) => {
    const { [key(f)]: _old, ...links } = s.links;
    return { links };
  });
}
const dropped = new Map<string, string>();
const droppedAt = new Map<string, number>();

export function useText(f: FileItem, ready: boolean) {
  const found = useFiles((s) => s.texts[key(f)]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the file is named by its message and hash
  useEffect(() => {
    if (!found && ready) void textOf(f).catch(() => {});
  }, [found, ready, f.message, f.hash]);
  return found;
}

async function textOf(f: FileItem): Promise<{ text: string; cut: boolean }> {
  const known = get().texts[key(f)];
  if (known) return known;
  const text = await core.call('files.text', { message: f.message, hash: f.hash });
  set((s) => ({ texts: { ...s.texts, [key(f)]: text } }));
  return text;
}

export async function copyText(f: FileItem): Promise<boolean> {
  try {
    await bring(f);
    await window.rumpus.shell.copy((await textOf(f)).text);
    return true;
  } catch (err) {
    say(codeOf(err));
    return false;
  }
}

// ---------------------------------------------------------------- downloading

/** Makes sure the computer has a file, fetching it from another member when it must. */
export async function bring(f: FileItem): Promise<void> {
  const { here } = await core.call('files.fetch', { message: f.message, hash: f.hash });
  if (here) return;
  await new Promise<void>((done, fail) => {
    const off = core.on('file.changed', (e) => {
      if (e.hash !== f.hash || e.state === 'loading') return;
      off();
      if (e.state === 'here') done();
      else fail(new AwayError(e));
    });
  });
}

class AwayError extends Error {
  constructor(readonly move: CoreEvents['file.changed']) {
    super(move.code);
  }
}

/** Why a file could not be had, in words. */
export function whyFailed(e: CoreEvents['file.changed'] | undefined): string {
  if (e?.code === 'file_away' && e.who) return i18n.t('files.awayWho', { name: e.who });
  return i18n.t(`files.failed.${e?.code ?? 'file_away'}`);
}

/** The browser's own download. */
export function saveAs(url: string, name: string): void {
  const a = Object.assign(document.createElement('a'), { href: `${url}?dl=1`, download: name });
  document.body.append(a);
  a.click();
  a.remove();
}

/** The download button: into the depot's folder (or the one picked) on a computer, into Downloads on a phone. */
export async function download(f: FileItem): Promise<void> {
  try {
    await bring(f);
    if (onPhone) {
      const { url } = await core.call('files.link', { message: f.message, hash: f.hash });
      return saveAs(url, f.name);
    }
    const { path } = await core.call('files.save', { message: f.message, hash: f.hash }, LONG);
    useApp.getState().flash(i18n.t('files.saved', { path }));
  } catch (err) {
    if (err instanceof AwayError) useApp.getState().flash(whyFailed(err.move));
    else say(codeOf(err));
  }
}

export async function showInFolder(f: FileItem): Promise<void> {
  try {
    const { path } = await core.call('files.save', { message: f.message, hash: f.hash }, LONG);
    await window.rumpus.shell.showInFolder(path);
  } catch (err) {
    say(codeOf(err));
  }
}

export function askRemove(f: FileItem): void {
  useApp.setState({
    confirm: {
      title: i18n.t('files.removeTitle', { name: f.name }),
      body: i18n.t('files.removeBody'),
      action: i18n.t('files.remove'),
      icon: 'close',
      run: async () => {
        try {
          await core.call('files.remove', { message: f.message, hash: f.hash });
          useApp.setState({ lightbox: undefined });
          return true;
        } catch (err) {
          say(codeOf(err));
          return false;
        }
      },
    },
  });
}

// ---------------------------------------------------------------- sending

const dataUrl = (file: File) =>
  new Promise<string>((done, fail) => {
    const r = new FileReader();
    r.onload = () => done(String(r.result));
    r.onerror = () => fail(r.error);
    r.readAsDataURL(file);
  });

/** Keeps one picked, dropped or pasted file on the computer. */
async function keep(file: File, onProgress: (part: number) => void): Promise<MessageFile> {
  if (file.size > FILE_MAX_BYTES) throw new RpcError('file_too_large', file.name);
  if (file.size === 0) throw new RpcError('file_empty', file.name);
  if (onPhone) {
    return new Promise((done, fail) => {
      const x = new XMLHttpRequest();
      x.open('POST', `/api/upload?name=${encodeURIComponent(file.name || 'photo.jpg')}`);
      x.setRequestHeader('x-rumpus', '1');
      const token = localStorage.getItem('rumpus.phone');
      if (token) x.setRequestHeader('x-rumpus-phone', token);
      x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
      x.onerror = () => fail(new RpcError('core_offline', file.name));
      x.onload = () => {
        const body = JSON.parse(x.responseText || '{}') as MessageFile & { error?: never };
        if (x.status === 200) done(body);
        else fail(new RpcError((body.error ?? 'internal') as never, file.name));
      };
      x.send(file);
    });
  }
  const path = window.rumpus.shell.pathOf(file);
  if (path) return core.call('files.add', { path }, LONG);
  return core.call('files.addData', { name: file.name || 'image.png', data: await dataUrl(file) }, LONG);
}

/** The name a pasted picture gets: every screenshot is called `image.png` by the system. */
function named(file: File): File {
  if (file.name && !/^image\.png$/i.test(file.name)) return file;
  const at = new Date();
  const two = (n: number) => String(n).padStart(2, '0');
  const stamp = `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}.${two(at.getMinutes())}.${two(at.getSeconds())}`;
  return new File([file], `${i18n.t('files.screenshot')} ${stamp}.png`, { type: file.type });
}

let staging = 0;
const DEPOT = 'depot';

/** Puts files above a channel's message box; they are kept at once, so that sending is instant. */
export function stage(channelId: string, files: File[]): Promise<Staged[]> {
  const change = (id: string, patch: Partial<Staged>) =>
    set((s) => ({
      staged: {
        ...s.staged,
        [channelId]: (s.staged[channelId] ?? []).map((x) => (x.id === id ? { ...x, ...patch } : x)),
      },
    }));
  const room = 10 - (get().staged[channelId]?.length ?? 0);
  if (channelId !== DEPOT && files.length > room) useApp.getState().flash(i18n.t('files.tooMany'));
  return Promise.all(
    files.slice(0, channelId === DEPOT ? 10 : Math.max(0, room)).map(async (raw): Promise<Staged> => {
      // A file with a path keeps its own name; only pasted bytes are named here.
      const file = onPhone || window.rumpus.shell.pathOf(raw) ? raw : named(raw);
      const item: Staged = {
        id: String(++staging),
        name: file.name,
        size: file.size,
        progress: 0,
        ...(fileKind(file.name) === 'image' ? { preview: URL.createObjectURL(file) } : {}),
      };
      set((s) => ({ staged: { ...s.staged, [channelId]: [...(s.staged[channelId] ?? []), item] } }));
      try {
        const kept = await keep(file, (progress) => change(item.id, { progress }));
        change(item.id, { file: kept });
        return { ...item, file: kept };
      } catch (err) {
        const error = codeOf(err);
        change(item.id, { error });
        say(error);
        return { ...item, error };
      }
    }),
  );
}

export function unstage(channelId: string, ids?: string[]): void {
  set((s) => {
    const list = s.staged[channelId] ?? [];
    const gone = list.filter((x) => !ids || ids.includes(x.id));
    for (const x of gone) if (x.preview) URL.revokeObjectURL(x.preview);
    return { staged: { ...s.staged, [channelId]: list.filter((x) => !gone.includes(x)) } };
  });
}

/** Straight into the depot: the files join the list without a channel. */
export async function addToDepot(files: File[]): Promise<void> {
  // Ten to a message, as in a chat; more go in as several.
  for (let i = 0; i < files.length; i += 10) {
    const done = await stage(DEPOT, files.slice(i, i + 10));
    const hashes = done.flatMap((x) => (x.file ? [x.file.hash] : []));
    try {
      if (hashes.length) await core.call('files.post', { files: hashes });
      await loadFiles();
    } catch (err) {
      say(codeOf(err));
    }
    unstage(
      DEPOT,
      done.map((x) => x.id),
    );
  }
}

const UNITS = ['B', 'KB', 'MB', 'GB'];
export function sizeText(bytes: number): string {
  let [n, i] = [bytes, 0];
  while (n >= 1000 && i < UNITS.length - 1) {
    n /= 1024;
    i += 1;
  }
  return `${new Intl.NumberFormat(i18n.language, { maximumFractionDigits: n < 10 && i > 0 ? 1 : 0 }).format(n)} ${UNITS[i]}`;
}
