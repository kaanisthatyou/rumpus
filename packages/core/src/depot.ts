// The depot of one workspace (PLAN.md 5.32): the files its messages carry, where this computer keeps them, and
// fetching the ones it lacks from the members that have them. A file is always part of a message, so the list
// syncs like every message and there is no second record of what was shared.
import { readFileSync } from 'node:fs';
import type { Readable } from 'node:stream';
import {
  CoreError,
  type CoreEvents,
  cleanFileName,
  FILE_AUTO_BYTES,
  type FileEntry,
  fileKind,
  fileMime,
  MESSAGE_FILES_MAX,
  type Message,
  type MessageFile,
} from '@rumpus/protocol';
import type { Blobs } from './blobs.js';
import { type FileStore, pieceOf, type Ticket } from './files.js';
import type { PreviewKind, Previews } from './previews.js';
import type { WorkspaceStore } from './store.js';

/** Bytes per request: as base64 this stays well under what the peer API and the phone server take. */
export const PIECE = 2 * 1024 * 1024;
const TEXT_MAX = 2 * 1024 * 1024;
const PROBE_MS = 4000;
/** How long one question about a preview waits for it; the page asks again. */
const PREVIEW_MS = 15_000;

export interface DepotDeps {
  ws: string;
  deviceId: string;
  store: WorkspaceStore;
  blobs: Blobs;
  files: FileStore;
  previews: Previews;
  /** Calls another member's app; undefined in the personal workspace. */
  peer?: (device: string, path: string, body: unknown, timeoutMs: number) => Promise<unknown>;
  /** Members that can be asked now. */
  members: () => string[];
  nameOf: (device: string) => string | undefined;
  emit: (data: CoreEvents['file.changed']) => void;
}

interface Found {
  file: MessageFile;
  /** Where its bytes are on this computer. */
  path: string | undefined;
  /** An agent's picture, kept in the blob store rather than in the folder. */
  blob: boolean;
}

export class Depot {
  /** Files kept for a message that is not sent yet. */
  private readonly waiting = new Map<string, MessageFile>();
  private readonly loading = new Map<string, Promise<boolean>>();
  private autoRunning = false;
  private closed = false;

  constructor(private readonly deps: DepotDeps) {}

  close(): void {
    this.closed = true;
    this.deps.previews.close();
  }

  // ---------------------------------------------------------------- sending

  async add(path: string): Promise<MessageFile> {
    return this.keep(await this.deps.files.add(path));
  }

  async addStream(from: Readable, name: string): Promise<MessageFile> {
    return this.keep(await this.deps.files.addStream(from, name));
  }

  private keep(file: MessageFile): MessageFile {
    this.waiting.set(file.hash, file);
    return file;
  }

  /** The files a message is about to carry, by the hashes the page was given. */
  take(hashes: unknown): MessageFile[] {
    const wanted = Array.isArray(hashes) ? [...new Set(hashes.map(String))] : [];
    if (wanted.length > MESSAGE_FILES_MAX) throw new CoreError('bad_request', 'files');
    return wanted.map((hash) => {
      const file = this.waiting.get(hash);
      if (!file || !this.deps.files.path(hash)) throw new CoreError('not_found', 'file');
      return file;
    });
  }

  // ---------------------------------------------------------------- the list

  /** What a message carries, its agent's pictures included. */
  private carried(m: Message): MessageFile[] {
    const pictures = (m.images ?? []).map((i): MessageFile => {
      const [hash = '', ext = 'png'] = i.blob.split('.');
      return {
        hash,
        name: cleanFileName(`${(i.caption ?? '').slice(0, 60).trim() || `image-${hash.slice(0, 8)}`}.${ext}`),
        size: this.deps.blobs.size(i.blob),
        mime: i.mime,
        ...(i.width && i.height ? { width: i.width, height: i.height } : {}),
      };
    });
    return [...(m.files ?? []), ...pictures];
  }

  list(): FileEntry[] {
    return this.deps.store.fileMessages(2000).flatMap((m) => {
      const mine = this.mine(m.id);
      return this.carried(m).map((f) => ({
        ...f,
        message: m.id,
        channelId: m.channelId,
        author: m.author,
        created: m.created,
        ...this.place(m, f.hash),
        mine,
      }));
    });
  }

  private place(m: Message, hash: string): { here: boolean; path?: string } {
    const found = this.find(m.id, hash, m);
    // A picture in the blob store has no name of its own there: its place says nothing to a person.
    return { here: Boolean(found?.path), ...(found?.path && !found.blob ? { path: found.path } : {}) };
  }

  /** How much the depot's own folder holds: files noted at another place take no room in it. */
  used(): { count: number; bytes: number } {
    const kept = new Map(
      this.list().flatMap((f) => (f.path && this.deps.files.keeps(f.path) ? [[f.hash, f.size]] : [])),
    );
    return { count: kept.size, bytes: [...kept.values()].reduce((a, b) => a + b, 0) };
  }

  private mine(message: string): boolean {
    return this.deps.store.firstAuthor(`message:${message}`) === this.deps.deviceId;
  }

  /** One file of one message; undefined when the message is gone or does not carry it (any more). */
  find(message: unknown, hash: unknown, known?: Message): Found | undefined {
    if (typeof message !== 'string' || typeof hash !== 'string' || this.closed) return undefined;
    const m = known ?? this.deps.store.message(message);
    const file = m && this.carried(m).find((f) => f.hash === hash);
    if (!m || !file) return undefined;
    const picture = m.images?.find((i) => i.blob.startsWith(hash));
    if (picture && !m.files?.some((f) => f.hash === hash)) {
      return {
        file,
        path: this.deps.blobs.has(picture.blob) ? this.deps.blobs.path(picture.blob) : undefined,
        blob: true,
      };
    }
    return { file, path: this.deps.files.path(hash), blob: false };
  }

  private must(message: unknown, hash: unknown): Found {
    const found = this.find(message, hash);
    if (!found) throw new CoreError('not_found', 'file');
    return found;
  }

  /** The same, on this computer. */
  here(message: unknown, hash: unknown): Found & { path: string } {
    const found = this.must(message, hash);
    if (!found.path) throw new CoreError('not_here');
    return { ...found, path: found.path };
  }

  text(message: unknown, hash: unknown): { text: string; cut: boolean } {
    const { file, path } = this.here(message, hash);
    if (fileKind(file.name) !== 'text') throw new CoreError('bad_request', 'text');
    const bytes = file.size > TEXT_MAX ? pieceOf(path, 0, TEXT_MAX) : readFileSync(path);
    return { text: bytes.toString('utf8').replace(/^\ufeff/, ''), cut: file.size > TEXT_MAX };
  }

  /** A video's small copy or still picture: made when first asked for. */
  async preview(message: unknown, hash: unknown, kind: PreviewKind): Promise<'ready' | 'preparing' | 'none'> {
    const { file, path } = this.here(message, hash);
    if (fileKind(file.name) !== 'video') return 'none';
    const { previews } = this.deps;
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<void>((r) => {
      timer = setTimeout(r, PREVIEW_MS);
    });
    await Promise.race([previews.make(path, file.hash, file.name, kind, true), late]);
    clearTimeout(timer);
    // Whoever sees the picture may open the video next: its small copy is begun behind everything else.
    if (kind === 'poster') void previews.make(path, file.hash, file.name, 'small', false);
    if (previews.ready(file.hash, kind)) return 'ready';
    return previews.wanted(path, file.hash, file.name, kind) ? 'preparing' : 'none';
  }

  /** What a ticket stands for, asked at every request. */
  ticketed(t: Ticket): { path: string; name: string } | undefined {
    const found = this.find(t.message, t.hash);
    if (!found?.path) return undefined;
    if (!t.as) return { path: found.path, name: found.file.name };
    const path = this.deps.previews.ready(t.hash, t.as);
    const stem = found.file.name.replace(/\.[^.]*$/, '');
    return path ? { path, name: t.as === 'small' ? `${stem}-small.mp4` : `${stem}.jpg` } : undefined;
  }

  /**
   * Puts a file where downloads go: the folder itself (a file already there stays), or another one as a copy. One that
   * lies elsewhere on this computer is not copied; its own place is the answer.
   */
  async save(message: unknown, hash: unknown, downloads: string): Promise<string> {
    const { file, path, blob } = this.here(message, hash);
    if (!blob && !this.deps.files.keeps(path)) return path;
    if (downloads) return this.deps.files.copyTo(file.hash, path, downloads, file.name);
    if (!blob) return path;
    await this.deps.files.add(path, file.name);
    return this.deps.files.path(file.hash) ?? path;
  }

  /** Takes a file off its message. A message that held nothing else goes with it. */
  remove(message: unknown, hash: unknown): { gone: Message } | { left: Message } {
    this.must(message, hash);
    const m = this.deps.store.message(String(message)) as Message;
    if (!this.mine(m.id)) throw new CoreError('not_allowed');
    this.deps.previews.drop(String(hash));
    const files = (m.files ?? []).filter((f) => f.hash !== hash);
    const images = (m.images ?? []).filter((i) => !i.blob.startsWith(String(hash)));
    if (!m.text && files.length === 0 && images.length === 0) {
      this.deps.store.commit({ type: 'message.deleted', data: { id: m.id } });
      return { gone: m };
    }
    this.deps.store.commit({
      type: 'message.edited',
      data: { id: m.id, text: m.text, edited: Date.now(), files, images },
    });
    return { left: this.deps.store.message(m.id) as Message };
  }

  // ---------------------------------------------------------------- between members

  /** Another member asks for a piece, or only whether this computer has the file. */
  serve(body: { message?: unknown; hash?: unknown; offset?: unknown; probe?: unknown }): unknown {
    const found = this.find(body.message, body.hash);
    if (!found?.path) return undefined;
    if (body.probe === true) return { here: true };
    const offset = Number(body.offset);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > found.file.size) return undefined;
    return { data: pieceOf(found.path, offset, PIECE).toString('base64') };
  }

  /** Fetches a file this computer lacks; asking again while it comes joins the same download. */
  fetch(message: string, hash: string, quiet = false): Promise<boolean> {
    const found = this.must(message, hash);
    if (found.path) return Promise.resolve(true);
    const running = this.loading.get(hash);
    if (running) return running;
    const work = this.download(message, found, quiet)
      .catch((err: NodeJS.ErrnoException) => {
        if (!this.closed) this.deps.emit({ hash, state: 'failed', code: err.code ? 'disk' : 'file_away' });
        return false;
      })
      .finally(() => this.loading.delete(hash));
    this.loading.set(hash, work);
    return work;
  }

  private async download(message: string, found: Found, quiet: boolean): Promise<boolean> {
    const { files, peer, emit, nameOf } = this.deps;
    const { file } = found;
    const { hash, size, name } = file;
    const owner = this.deps.store.firstAuthor(`message:${message}`);
    if (!quiet) emit({ hash, state: 'loading', received: files.received(hash), size });
    const asked = found.blob || !peer ? [] : this.deps.members();
    const has = await Promise.all(
      asked.map((d) =>
        peer?.(d, '/v1/file', { message, hash, probe: true }, PROBE_MS).then(
          (a) => (a as { here?: unknown } | undefined)?.here === true,
          () => false,
        ),
      ),
    );
    // The sender first, then whoever else downloaded it.
    const sources = asked.filter((_, i) => has[i]).sort((a, b) => Number(b === owner) - Number(a === owner));
    let broken = false;
    let told = 0;
    for (const device of sources) {
      try {
        for (;;) {
          if (this.closed) return false;
          const offset = files.received(hash);
          if (offset >= size) break;
          const answer = (await peer?.(device, '/v1/file', { message, hash, offset }, 60_000)) as { data?: unknown };
          const piece = Buffer.from(typeof answer?.data === 'string' ? answer.data : '', 'base64');
          if (piece.length === 0 || offset + piece.length > size) throw new PieceError();
          files.append(hash, piece);
          if (Date.now() - told > 250) {
            told = Date.now();
            emit({ hash, state: 'loading', received: offset + piece.length, size });
          }
        }
        if (files.received(hash) === size && (await files.finish(hash, name))) {
          emit({ hash, state: 'here' });
          return true;
        }
        files.dropPart(hash);
        broken = true;
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        // This computer's own disk refused: another member would not help.
        if (code === 'ENOSPC' || code === 'EACCES' || code === 'EPERM' || code === 'EROFS') throw err;
        // What came so far stays; the next member, or the next try, goes on from there.
      }
    }
    if (!quiet) {
      const who = owner && owner !== this.deps.deviceId ? nameOf(owner) : undefined;
      emit({ hash, state: 'failed', code: broken ? 'file_broken' : 'file_away', ...(who ? { who } : {}) });
    }
    return false;
  }

  /**
   * Small pictures and texts come by themselves, since the chat shows them: the newest messages' only, and never one
   * that was here once and was deleted from the folder.
   */
  async auto(): Promise<void> {
    if (this.autoRunning || !this.deps.peer) return;
    this.autoRunning = true;
    try {
      for (const m of this.deps.store.fileMessages(60)) {
        for (const f of m.files ?? []) {
          const kind = fileKind(f.name);
          if (f.size > FILE_AUTO_BYTES || (kind !== 'image' && kind !== 'text')) continue;
          if (this.closed) return;
          if (!this.deps.store.localFile(f.hash)) await this.fetch(m.id, f.hash, true);
        }
      }
    } finally {
      this.autoRunning = false;
    }
  }

  // ---------------------------------------------------------------- for agents

  /** Waits a while for the files of a message that starts work here. */
  async ready(m: Message, ms = 20_000): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<void>((r) => {
      timer = setTimeout(r, ms);
    });
    await Promise.race([Promise.all((m.files ?? []).map((f) => this.fetch(m.id, f.hash))), late]).catch(() => {});
    clearTimeout(timer);
  }

  /** A message's files for the agent it starts: pictures it can see, and every file's place on this computer. */
  forAgent(m: Message): { notes: string[]; images: { mime: string; data: string; path: string }[] } {
    const notes: string[] = [];
    const images: { mime: string; data: string; path: string }[] = [];
    for (const f of m.files ?? []) {
      const path = this.deps.files.path(f.hash);
      const mime = fileMime(f.name) ?? '';
      const seen = path && f.size <= 5 * 1024 * 1024 && /^image\/(png|jpeg|webp|gif)$/.test(mime);
      if (seen) images.push({ mime, data: readFileSync(path).toString('base64'), path });
      notes.push(
        `- "${f.name}" (${f.size} bytes): ${path ?? 'not on this computer yet'}${seen ? ' (shown to you)' : ''}`,
      );
    }
    return { notes, images };
  }
}

class PieceError extends Error {}
