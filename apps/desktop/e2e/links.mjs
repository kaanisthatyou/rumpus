// Links in a message, clicked in the real app: a page, a folder, a document, a script and a file that is not there.
// What the system would open is only recorded. Run after `electron-vite build`: node e2e/links.mjs.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { _electron as electron } from 'playwright-core';
import { locale } from './locale.mjs';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const L = locale('tr');
const home = mkdtempSync(join(tmpdir(), 'rumpus-e2e-links-'));
const dir = join(home, 'Proje(Real) ş');
mkdirSync(dir);
for (const name of ['not.md', 'run.bat']) writeFileSync(join(dir, name), 'x');
writeFileSync(
  join(home, 'settings.json'),
  JSON.stringify({ v: 1, language: 'tr', profile: { name: 'Kaan' }, dataDir: '', onboarded: true }),
);

const app = await electron.launch({
  executablePath: createRequire(import.meta.url)('electron'),
  args: [appDir],
  env: { ...process.env, RUMPUS_HOME: home, RUMPUS_LANG: 'tr' },
});
try {
  const page = await app.firstWindow();
  await app.evaluate(({ shell }) => {
    globalThis.did = [];
    shell.openExternal = async (url) => void globalThis.did.push(`web ${url}`);
    shell.openPath = async (path) => {
      globalThis.did.push(`open ${path}`);
      return '';
    };
    shell.showItemInFolder = (path) => void globalThis.did.push(`show ${path}`);
  });
  await page.getByRole('button', { name: /^genel/ }).click();
  const url = (name) => pathToFileURL(join(dir, name)).href;
  const composer = page.getByRole('textbox', { name: 'Mesaj · #genel' });
  await composer.fill(
    `[sayfa](https://example.com/a) [klasör](${pathToFileURL(dir).href}) [belge](${url('not.md')}) [betik](${url('run.bat')}) [yok](${url('yok.md')})`,
  );
  await composer.press('Enter');
  const link = (name) => page.locator('.md').getByRole('link', { name, exact: true });
  for (const name of ['sayfa', 'klasör', 'betik']) await link(name).click();
  await link('belge').click({ modifiers: ['Control'] });
  await link('yok').click();
  await page.getByText(L.errors.file_missing).waitFor({ timeout: 10_000 });
  await page.waitForTimeout(300);
  const png = await app.evaluate(async ({ BrowserWindow }) =>
    (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64'),
  );
  mkdirSync(join(appDir, 'test-results'), { recursive: true });
  writeFileSync(join(appDir, 'test-results', 'links.png'), Buffer.from(png, 'base64'));
  const did = await app.evaluate(() => globalThis.did);
  console.log(did.join('\n'));
  assert.deepEqual(did.sort(), [
    `open ${dir}`,
    `open ${join(dir, 'not.md')}`,
    `show ${join(dir, 'run.bat')}`,
    'web https://example.com/a',
  ]);
  console.log('links e2e ok');
} finally {
  await app.close().catch(() => {});
  rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
