import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { localPath, openFileLink } from '../src/main/links';
import { linkUrl } from '../src/renderer/src/channel/links';

const dir = join(mkdtempSync(join(tmpdir(), 'rumpus-links-')), 'Coding(Real) ş');
mkdirSync(dir);
for (const name of ['note.md', 'run.bat', 'run.js', 'page.html']) writeFileSync(join(dir, name), 'x');

async function click(url: string, fails = false) {
  const did: string[] = [];
  const found = await openFileLink(url, {
    openPath: async (p) => {
      did.push(`open ${p}`);
      return fails ? 'no program' : '';
    },
    showItemInFolder: (p) => did.push(`show ${p}`),
  });
  return { found, did };
}
const url = (name: string) => pathToFileURL(join(dir, name)).href;

describe('a link to a file in a message', () => {
  it('opens a folder and a document, also at a line', async () => {
    expect(await click(pathToFileURL(dir).href)).toEqual({ found: true, did: [`open ${dir}`] });
    const open = { found: true, did: [`open ${join(dir, 'note.md')}`] };
    expect(await click(url('note.md'))).toEqual(open);
    expect(await click(`${url('note.md')}#L3`)).toEqual(open);
    expect(await click(`${url('note.md')}:12:4`)).toEqual(open);
  });

  it('never starts a program, a script or a page: its folder is shown', async () => {
    for (const name of ['run.bat', 'run.js', 'page.html'])
      expect(await click(url(name))).toEqual({ found: true, did: [`show ${join(dir, name)}`] });
  });

  it('shows a document no program opens in its folder, and says when a file is not here', async () => {
    const path = join(dir, 'note.md');
    expect(await click(url('note.md'), true)).toEqual({ found: true, did: [`open ${path}`, `show ${path}`] });
    expect(await click(url('gone.md'))).toEqual({ found: false, did: [] });
  });

  it('never looks at another computer', () => {
    for (const u of ['file://host/share/a.md', 'file:////host/share/a.md', 'file:///%5C%5Chost/share/a.md'])
      expect(localPath(u) ?? '').not.toMatch(/^[\\/]{2}/);
    expect(localPath('https://example.com/a.md')).toBeUndefined();
    expect(localPath(undefined)).toBeUndefined();
  });

  it('keeps file and web addresses in a message and drops ones that could run', () => {
    for (const u of ['file:///C:/a%20b.md', 'https://example.com', 'http://127.0.0.1:80/']) expect(linkUrl(u)).toBe(u);
    expect(linkUrl('javascript:alert(1)')).toBe('');
  });
});
