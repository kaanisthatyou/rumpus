// Links to files in messages. An agent or another member wrote them, so a click may show things but never run them.
import { statSync } from 'node:fs';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';

/** What opens in its own program. Everything else (programs, scripts, web pages, shortcuts) is only shown in its folder. */
const OPENS = new Set(
  (
    'md markdown txt log json jsonl csv tsv yml yaml toml ts tsx css pdf docx xlsx pptx ' +
    'png jpg jpeg gif webp bmp mp3 wav ogg m4a mp4 mov webm mkv'
  ).split(' '),
);

/**
 * The path a `file:` link names on this computer. Never one on another computer (`\\host\share`): only looking at it
 * would send that host this person's Windows login.
 */
export function localPath(url: unknown): string | undefined {
  if (typeof url !== 'string' || !/^file:\/\//i.test(url)) return undefined;
  try {
    const path = fileURLToPath(url);
    return /^[\\/]{2}/.test(path) ? undefined : path;
  } catch {
    return undefined;
  }
}

export interface Opener {
  /** Resolves with an error's text, or '' (Electron's `shell.openPath`). */
  openPath(path: string): Promise<string>;
  showItemInFolder(path: string): void;
}

/** Opens a folder or a document, shows any other file in its folder. False when there is no such file here. */
export async function openFileLink(url: unknown, shell: Opener): Promise<boolean> {
  const named = localPath(url);
  if (!named) return false;
  const find = (path: string) => {
    const stat = statSync(path, { throwIfNoEntry: false });
    return stat && { path, folder: stat.isDirectory() };
  };
  // Agents point at a line as `file.ts:12`.
  const found = find(named) ?? find(named.replace(/(:\d+){1,2}$/, ''));
  if (!found) return false;
  const opens = found.folder || OPENS.has(extname(found.path).slice(1).toLowerCase());
  if (!opens || (await shell.openPath(found.path)) !== '') shell.showItemInFolder(found.path);
  return true;
}
