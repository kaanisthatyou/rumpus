// A workspace's files (PLAN.md 5.32), found by the hash of their bytes. One that already lies on this computer stays
// where it is and only its place is noted; what comes from elsewhere is kept in a folder the person picked.
import { createHash, randomBytes } from 'node:crypto';
import {
  appendFileSync,
  closeSync,
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  openSync,
  readSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { type Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { CoreError, cleanFileName, FILE_MAX_BYTES, fileMime, type MessageFile } from '@rumpus/protocol';

/** Where this computer keeps a file, and how it looked then: a file changed since does not count as the same one. */
export interface LocalFile {
  hash: string;
  path: string;
  size: number;
  mtime: number;
}

export interface FileIndex {
  localFile(hash: string): LocalFile | undefined;
  saveLocalFile(file: LocalFile): void;
}

const HASH = /^[a-f0-9]{64}$/;
/** Unfinished copies and downloads, inside the folder so that finishing is a rename on the same disk. */
const PARTS = '.rumpus';

/** Whether a path lies inside a folder (or is it). */
export function inside(folder: string, path: string): boolean {
  const r = relative(resolve(folder), resolve(path));
  return r === '' || (!r.startsWith('..') && !isAbsolute(r));
}

/** A free name in a folder: `plan.pdf`, `plan (2).pdf`… */
function freePath(folder: string, name: string): string {
  const ext = extname(name);
  const stem = basename(name, ext);
  for (let i = 1; ; i++) {
    const path = join(folder, i === 1 ? name : `${stem} (${i})${ext}`);
    if (!existsSync(path)) return path;
  }
}

/** The first bytes of a file. */
function head(path: string, length: number): Buffer {
  const fd = openSync(path, 'r');
  try {
    const buf = Buffer.alloc(length);
    return buf.subarray(0, readSync(fd, buf, 0, length, 0));
  } finally {
    closeSync(fd);
  }
}

/** An image's size from its header (PNG, GIF, JPEG, WebP), so that a chat keeps its room before it loads. */
export function imageSize(b: Buffer): { width: number; height: number } | undefined {
  const ok = (width: number, height: number) => (width > 0 && height > 0 ? { width, height } : undefined);
  if (b.length < 30) return undefined;
  if (b.readUInt32BE(0) === 0x89504e47) return ok(b.readUInt32BE(16), b.readUInt32BE(20));
  if (b.toString('latin1', 0, 3) === 'GIF') return ok(b.readUInt16LE(6), b.readUInt16LE(8));
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
    const kind = b.toString('latin1', 12, 16);
    if (kind === 'VP8X') return ok(b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1);
    if (kind === 'VP8 ') return ok(b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff);
    if (kind === 'VP8L') {
      const n = b.readUInt32LE(21);
      return ok((n & 0x3fff) + 1, ((n >>> 14) & 0x3fff) + 1);
    }
    return undefined;
  }
  if (b[0] !== 0xff || b[1] !== 0xd8) return undefined;
  let at = 2;
  let turned = false;
  while (at + 9 < b.length) {
    if (b[at] !== 0xff) return undefined;
    const marker = b[at + 1] ?? 0;
    const length = b.readUInt16BE(at + 2);
    // A phone's photo lies on its side with a note (EXIF orientation 5 to 8) that says to turn it.
    if (marker === 0xe1 && b.toString('latin1', at + 4, at + 8) === 'Exif') turned = exifTurned(b.subarray(at + 10));
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      const [h, w] = [b.readUInt16BE(at + 5), b.readUInt16BE(at + 7)];
      return turned ? ok(h, w) : ok(w, h);
    }
    at += 2 + length;
  }
  return undefined;
}

function exifTurned(tiff: Buffer): boolean {
  try {
    const le = tiff.toString('latin1', 0, 2) === 'II';
    const u16 = (o: number) => (le ? tiff.readUInt16LE(o) : tiff.readUInt16BE(o));
    const ifd = le ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4);
    for (let i = 0; i < Math.min(u16(ifd), 64); i++) {
      const entry = ifd + 2 + i * 12;
      if (u16(entry) === 0x0112) return u16(entry + 8) >= 5;
    }
  } catch {
    // a header cut short: taken as it lies
  }
  return false;
}

export class FileStore {
  constructor(
    /** The folder now; it may change while the app runs, and files kept before stay where they are. */
    readonly folder: () => string,
    private readonly index: FileIndex,
    private readonly temporary = tmpdir(),
  ) {}

  private parts(): string {
    const dir = join(this.folder(), PARTS);
    mkdirSync(dir, { recursive: true });
    return dir;
  }

  /** Where a file is on this computer; undefined when it is not, or was changed or removed since. */
  path(hash: string): string | undefined {
    const kept = HASH.test(hash) ? this.index.localFile(hash) : undefined;
    const st = kept && statSync(kept.path, { throwIfNoEntry: false });
    return kept && st?.isFile() && st.size === kept.size && Math.round(st.mtimeMs) === kept.mtime
      ? kept.path
      : undefined;
  }

  private remember(hash: string, path: string): void {
    const st = statSync(path);
    this.index.saveLocalFile({ hash, path, size: st.size, mtime: Math.round(st.mtimeMs) });
  }

  private describe(hash: string, name: string, path: string): MessageFile {
    const mime = fileMime(name);
    const size = mime?.startsWith('image/') ? imageSize(head(path, 256 * 1024)) : undefined;
    return { hash, name, size: statSync(path).size, ...(mime ? { mime } : {}), ...size };
  }

  /** Keeps what a stream brings; refuses an empty file and one over the limit, and leaves nothing of it. */
  async addStream(from: Readable, given: string): Promise<MessageFile> {
    const name = cleanFileName(given);
    const part = join(this.parts(), `${randomBytes(8).toString('hex')}.new`);
    const hash = createHash('sha256');
    let size = 0;
    const meter = new Transform({
      transform(chunk: Buffer, _enc, done) {
        size += chunk.length;
        if (size > FILE_MAX_BYTES) return done(new CoreError('file_too_large'));
        hash.update(chunk);
        done(null, chunk);
      },
    });
    try {
      await pipeline(from, meter, createWriteStream(part));
      if (size === 0) throw new CoreError('file_empty');
      const digest = hash.digest('hex');
      const here = this.path(digest);
      if (here) return this.describe(digest, name, here);
      const path = freePath(this.folder(), name);
      renameSync(part, path);
      this.remember(digest, path);
      return this.describe(digest, name, path);
    } finally {
      rmSync(part, { force: true });
    }
  }

  /** Whether a file lies in the folder, rather than being noted at a place of its own. */
  keeps(path: string): boolean {
    return inside(this.folder(), path);
  }

  /**
   * Notes a file of this computer where it lies, without a second copy. Only one in the system's temporary folder is
   * copied, since it is gone soon; the newest place wins, as an older one may be a copy the person wants to delete.
   */
  async add(path: string, name = basename(path)): Promise<MessageFile> {
    const st = statSync(path, { throwIfNoEntry: false });
    if (!st?.isFile()) throw new CoreError('not_found');
    if (st.size > FILE_MAX_BYTES) throw new CoreError('file_too_large');
    if (st.size === 0) throw new CoreError('file_empty');
    const passing = inside(join(this.folder(), PARTS), path) || (!this.keeps(path) && inside(this.temporary, path));
    if (!passing) {
      const digest = await hashOf(path);
      this.remember(digest, path);
      return this.describe(digest, cleanFileName(name), path);
    }
    return this.addStream(createReadStream(path), name);
  }

  /** A copy of a file in a folder of the person's choice; the one put there before is found, not made again. */
  async copyTo(hash: string, from: string, folder: string, name: string): Promise<string> {
    mkdirSync(folder, { recursive: true });
    const before = join(folder, cleanFileName(name));
    const st = statSync(before, { throwIfNoEntry: false });
    if (st?.isFile() && st.size === statSync(from).size && (await hashOf(before)) === hash) return before;
    const path = freePath(folder, cleanFileName(name));
    await pipeline(createReadStream(from), createWriteStream(path, { flags: 'wx' }));
    return path;
  }

  // ---------------------------------------------------------------- a download, piece by piece

  private part(hash: string): string {
    if (!HASH.test(hash)) throw new CoreError('bad_request', 'hash');
    return join(this.parts(), `${hash}.part`);
  }

  /** How much of a download is here. */
  received(hash: string): number {
    return statSync(this.part(hash), { throwIfNoEntry: false })?.size ?? 0;
  }

  append(hash: string, piece: Buffer): void {
    appendFileSync(this.part(hash), piece);
  }

  dropPart(hash: string): void {
    rmSync(this.part(hash), { force: true });
  }

  /**
   * A download is complete: kept under its name only when its bytes are the ones asked for. On Windows it is marked
   * as coming from another computer, so that the system warns before running it.
   */
  async finish(hash: string, given: string): Promise<boolean> {
    const part = this.part(hash);
    if ((await hashOf(part)) !== hash) {
      rmSync(part, { force: true });
      return false;
    }
    const path = freePath(this.folder(), cleanFileName(given));
    renameSync(part, path);
    if (process.platform === 'win32') {
      try {
        writeFileSync(`${path}:Zone.Identifier`, '[ZoneTransfer]\r\nZoneId=3\r\n');
      } catch {
        // a disk without streams (FAT) cannot hold the mark
      }
    }
    this.remember(hash, path);
    return true;
  }
}

export async function hashOf(path: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

/** One piece of a file, for a member who downloads it. */
export function pieceOf(path: string, offset: number, length: number): Buffer {
  const fd = openSync(path, 'r');
  try {
    const buf = Buffer.alloc(length);
    return buf.subarray(0, readSync(fd, buf, 0, length, offset));
  } finally {
    closeSync(fd);
  }
}

// ---------------------------------------------------------------- showing and saving files in a page

/** Types a page may show; everything else (HTML, SVG, scripts) only ever arrives as a file to save. */
const SHOWN =
  /^(image\/(png|jpeg|webp|gif|avif|bmp)|video\/(mp4|webm)|audio\/(mpeg|wav|ogg|mp4|flac)|application\/pdf)$/;
const TICKET_MS = 60 * 60 * 1000;

export interface Ticket {
  ws: string;
  message: string;
  hash: string;
  /** A video's small copy or still picture instead of the file itself. */
  as?: 'small' | 'poster';
}

/**
 * Addresses for single files: a random ticket stands for one file of one message for an hour, and whether the
 * message still carries it is asked every time, so a file taken off the list stops downloading at once.
 */
export class FileTickets {
  private readonly tickets = new Map<string, Ticket & { expires: number }>();

  constructor(private readonly find: (t: Ticket) => { path: string; name: string } | undefined) {}

  issue(t: Ticket): string {
    const now = Date.now();
    for (const [k, v] of this.tickets) if (v.expires < now) this.tickets.delete(k);
    const id = randomBytes(24).toString('base64url');
    this.tickets.set(id, { ...t, expires: now + TICKET_MS });
    return id;
  }

  clear(): void {
    this.tickets.clear();
  }

  /** Answers a GET for `<ticket>`, with ranges (videos ask for them); `?dl=1` saves instead of showing. */
  serve(id: string, url: URL, req: IncomingMessage, res: ServerResponse): void {
    const t = this.tickets.get(id);
    const file = t && t.expires > Date.now() ? this.find(t) : undefined;
    if (!file || (req.method !== 'GET' && req.method !== 'HEAD')) return void res.writeHead(403).end();
    const size = statSync(file.path).size;
    const mime = fileMime(file.name) ?? '';
    const show = SHOWN.test(mime) && url.searchParams.get('dl') !== '1';
    const etag = `"${t?.hash}${t?.as ? `-${t.as}` : ''}"`;
    const headers: Record<string, string | number> = {
      'content-type': show ? mime : 'application/octet-stream',
      'content-disposition': `${show ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
      'accept-ranges': 'bytes',
      // A phone keeps the small copies it was given, so that looking again costs nothing.
      'cache-control': t?.as ? 'private, max-age=3600' : 'private, no-store',
      // With this a browser goes on with a download that broke off, rather than starting over.
      etag,
      'x-content-type-options': 'nosniff',
    };
    const since = req.headers['if-range'];
    const m = since && since !== etag ? null : /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''));
    let [from, to] = [0, size - 1];
    if (m && (m[1] || m[2])) {
      from = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
      to = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
      if (from > to) return void res.writeHead(416, { 'content-range': `bytes */${size}` }).end();
      headers['content-range'] = `bytes ${from}-${to}/${size}`;
    }
    res.writeHead(m && (m[1] || m[2]) ? 206 : 200, { ...headers, 'content-length': to - from + 1 });
    if (req.method === 'HEAD') return void res.end();
    // The listener went away (a video closed, a download stopped): nothing more to do.
    pipeline(createReadStream(file.path, { start: from, end: to }), res).catch(() => {});
  }
}
