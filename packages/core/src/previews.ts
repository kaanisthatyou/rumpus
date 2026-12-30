// Videos for a phone (PLAN.md 5.32): a phone is often reached through a Tailscale relay, which carries far less than a
// video straight from an editor asks for. ffmpeg, when this computer has it, makes a small copy to watch and a still
// picture. Both are kept by the file's hash and can be made again at any time.
import { type ChildProcess, spawn } from 'node:child_process';
import { mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { constants, setPriority } from 'node:os';
import { join } from 'node:path';
import { fileExt } from '@rumpus/protocol';

export type PreviewKind = 'small' | 'poster';

/** A video this small is watched as it is. */
const SMALL_ENOUGH = 3 * 1024 * 1024;
const KEEP_BYTES = 500 * 1024 * 1024;
const LIMIT_MS = { small: 30 * 60_000, poster: 30_000 };
const END = { small: 'mp4', poster: 'jpg' };
/** The reader is named, never guessed: a file someone sent must not pass as a playlist that opens other files. */
const READERS: Record<string, string> = { mp4: 'mov', m4v: 'mov', webm: 'matroska' };

interface Work {
  key: string;
  path: string;
  hash: string;
  reader: string;
  kind: PreviewKind;
  done: () => void;
}

/** What ffmpeg is asked for: at most 540 pixels on the short side and about 1 Mbit/s, its index at the start. */
export function previewArgs(kind: PreviewKind, reader: string, from: string, to: string): string[] {
  const fit = (side: number) =>
    `scale='if(gt(iw,ih),-2,trunc(min(${side},iw)/2)*2)':'if(gt(iw,ih),trunc(min(${side},ih)/2)*2,-2)'`;
  const input = ['-nostdin', '-v', 'error', '-y', '-protocol_whitelist', 'file', '-f', reader, '-i', from];
  return kind === 'poster'
    ? [...input, '-map', '0:v:0', '-vf', `thumbnail=30,${fit(360)}`, '-frames:v', '1', '-q:v', '5', '-f', 'mjpeg', to]
    : [
        ...input,
        ...['-map', '0:v:0', '-map', '0:a:0?', '-vf', fit(540), '-fpsmax', '30'],
        ...['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '27', '-maxrate', '1100k', '-bufsize', '2200k'],
        ...['-pix_fmt', 'yuv420p', '-g', '60', '-c:a', 'aac', '-b:a', '96k', '-ac', '2'],
        ...['-movflags', '+faststart', '-f', 'mp4', to],
      ];
}

export class Previews {
  private readonly waiting: Work[] = [];
  private readonly promises = new Map<string, Promise<void>>();
  /** What could not be made since the app started: not tried again and again. */
  private readonly failed = new Set<string>();
  private child: ChildProcess | undefined;
  private busy = false;
  private closed = false;

  constructor(
    private readonly dir: string,
    private readonly ffmpeg: () => string | undefined,
  ) {}

  close(): void {
    this.closed = true;
    this.child?.kill();
    for (const w of this.waiting.splice(0)) w.done();
  }

  private place(hash: string, kind: PreviewKind): string {
    return join(this.dir, `${hash}.${END[kind]}`);
  }

  /** One that is made already. An empty file says that the video itself is the better one to send. */
  ready(hash: string, kind: PreviewKind): string | undefined {
    const path = this.place(hash, kind);
    return (statSync(path, { throwIfNoEntry: false })?.size ?? 0) > 0 ? path : undefined;
  }

  /** Whether a preview is still to be made; false when it is there, or when there will be none. */
  wanted(path: string, hash: string, name: string, kind: PreviewKind): boolean {
    if (this.closed || this.failed.has(`${kind}/${hash}`) || !READERS[fileExt(name)]) return false;
    if (kind === 'small' && (statSync(path, { throwIfNoEntry: false })?.size ?? 0) <= SMALL_ENOUGH) return false;
    return !statSync(this.place(hash, kind), { throwIfNoEntry: false }) && Boolean(this.ffmpeg());
  }

  /** Makes a preview, one at a time; `now` puts it before what nobody is waiting for. */
  make(path: string, hash: string, name: string, kind: PreviewKind, now: boolean): Promise<void> {
    const reader = READERS[fileExt(name)];
    if (!reader || !this.wanted(path, hash, name, kind)) return Promise.resolve();
    const key = `${kind}/${hash}`;
    const running = this.promises.get(key);
    if (running) {
      const at = this.waiting.findIndex((w) => w.key === key);
      if (now && at > 0) this.waiting.unshift(...this.waiting.splice(at, 1));
      return running;
    }
    const promise = new Promise<void>((done) => {
      const work = { key, path, hash, reader, kind, done };
      if (now) this.waiting.unshift(work);
      else this.waiting.push(work);
    }).finally(() => this.promises.delete(key));
    this.promises.set(key, promise);
    void this.next();
    return promise;
  }

  private async next(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      for (let w = this.waiting.shift(); w; w = this.waiting.shift()) {
        if (!(await this.run(w).catch(() => false))) this.failed.add(w.key);
        w.done();
      }
    } finally {
      this.busy = false;
    }
  }

  private async run({ path, hash, reader, kind }: Work): Promise<boolean> {
    const ffmpeg = this.ffmpeg();
    if (!ffmpeg || this.closed) return false;
    mkdirSync(this.dir, { recursive: true });
    const part = join(this.dir, `${hash}.${kind}.part`);
    try {
      const ok = await new Promise<boolean>((done) => {
        const child = spawn(ffmpeg, previewArgs(kind, reader, path, part), {
          windowsHide: true,
          stdio: 'ignore',
        });
        this.child = child;
        const timer = setTimeout(() => child.kill(), LIMIT_MS[kind]);
        child.on('error', () => done(false));
        child.on('close', (code) => {
          clearTimeout(timer);
          done(code === 0);
        });
        try {
          if (child.pid) setPriority(child.pid, constants.priority.PRIORITY_BELOW_NORMAL);
        } catch {
          // it runs at the usual priority, then
        }
      });
      this.child = undefined;
      const size = statSync(part, { throwIfNoEntry: false })?.size ?? 0;
      if (!ok || size === 0) return false;
      if (kind === 'small' && size > statSync(path).size * 0.8) writeFileSync(this.place(hash, kind), '');
      else renameSync(part, this.place(hash, kind));
      this.prune();
      return true;
    } finally {
      rmSync(part, { force: true });
    }
  }

  /** A file taken off the list leaves no preview behind. */
  drop(hash: string): void {
    for (const kind of ['small', 'poster'] as const) rmSync(this.place(hash, kind), { force: true });
  }

  /** The ones made longest ago go first once all of them take too much room. */
  private prune(): void {
    const all = readdirSync(this.dir)
      .map((name) => ({ path: join(this.dir, name), st: statSync(join(this.dir, name), { throwIfNoEntry: false }) }))
      .sort((a, b) => (b.st?.mtimeMs ?? 0) - (a.st?.mtimeMs ?? 0));
    let bytes = 0;
    for (const { path, st } of all) {
      bytes += st?.size ?? 0;
      if (bytes > KEEP_BYTES) rmSync(path, { force: true });
    }
  }
}
