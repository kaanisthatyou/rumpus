// Opt-in end-to-end test with the real Antigravity CLI on this computer, signed in (it spends a little quota: three
// short turns on its smallest model). It adds an agent from the CLI's own model list, asks about a README, has it
// read the board with Rumpus's own tools, and allows one command on the job card.
// Run by hand after `electron-vite build`: node e2e/real-antigravity.mjs.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright-core';
import { locale } from './locale.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const appDir = join(here, '..');
const L = locale('tr');
const shots = join(appDir, 'test-results');
mkdirSync(shots, { recursive: true });
const home = mkdtempSync(join(tmpdir(), 'rumpus-real-agy-'));
const project = mkdtempSync(join(tmpdir(), 'rumpus-real-project-'));
writeFileSync(
  join(project, 'README.md'),
  '# Kumbara\n\nKumbara, harcamaları kategorilere ayıran küçük bir bütçe uygulamasıdır.\n',
);
writeFileSync(
  join(home, 'settings.json'),
  JSON.stringify({
    v: 1,
    language: 'tr',
    theme: 'dark',
    accent: 'lime',
    motion: 'system',
    profile: { name: 'Kaan' },
    dataDir: '',
    onboarded: true,
  }),
);

const app = await electron.launch({
  executablePath: createRequire(import.meta.url)('electron'),
  args: [appDir],
  env: { ...process.env, RUMPUS_HOME: home, RUMPUS_LANG: 'tr' },
});
const page = await app.firstWindow();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await app.evaluate(({ dialog }, dir) => {
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] });
}, project);
const shot = async (name) => {
  await page.waitForTimeout(500);
  const png = await app.evaluate(async ({ BrowserWindow }) =>
    (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64'),
  );
  writeFileSync(join(shots, `real-agy-${name}.png`), Buffer.from(png, 'base64'));
};
const until = async (fn, what, ms = 60_000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`timed out: ${what}`);
};
const answers = page.locator('.msg--agent');

try {
  await page.getByRole('heading', { name: L.shell.crew }).waitFor();
  await page.getByRole('button', { name: L.crew.add, exact: true }).last().click();
  const form = page.getByRole('dialog', { name: L.agentForm.new });
  await form.waitFor();
  const kind = form.getByText(L.agent.kind.antigravity, { exact: true });
  if ((await kind.count()) > 0) await kind.first().click();
  await form.getByRole('button', { name: L.agentForm.pick, exact: true }).click();
  const model = form.getByLabel(L.agentForm.model, { exact: true });
  await until(async () => (await model.locator('option').count()) > 3, 'the model list');
  console.log('models:', (await model.locator('option').allTextContents()).join(' | '));
  await model.selectOption('gemini-4-hydrogen-low');
  await form.getByText(L.agentForm.modes.edit, { exact: true }).first().click();
  await shot('form');
  await form.getByRole('button', { name: L.agentForm.save }).click();
  await form.waitFor({ state: 'detached' });

  await page.getByRole('button', { name: /^genel/ }).click();
  const composer = page.getByRole('textbox', { name: 'Mesaj · #genel' });
  await composer.fill('@gemini README.md dosyası ne anlatıyor? Tek cümleyle yanıtla.');
  await composer.press('Enter');
  await until(async () => (await answers.count()) >= 1, 'first answer');
  const first = await answers.first().innerText();
  console.log('answer 1:', first.replace(/\s+/g, ' ').slice(0, 200));
  assert.match(first, /bütçe|harcama|Kumbara/i);

  const quota = page.locator('.quota', { hasText: L.agent.kind.antigravity }).first();
  await quota.waitFor({ timeout: 30_000 });
  console.log('quota:', (await quota.innerText()).replace(/\s+/g, ' '));
  assert.match(await quota.innerText(), /%\d+/);
  await shot('quota');

  await composer.fill('@gemini rumpus MCP sunucusunun list_cards aracını çağır ve panoda kaç kart olduğunu söyle.');
  await composer.press('Enter');
  await until(async () => (await answers.count()) >= 2, 'second answer');
  await page.getByText('rumpus.list_cards').first().waitFor();
  console.log('answer 2:', (await answers.nth(1).innerText()).replace(/\s+/g, ' ').slice(0, 200));

  await composer.fill('@gemini Şu kabuk komutunu çalıştır ve çıktısını yaz: echo merhaba-kumbara');
  await composer.press('Enter');
  await page.getByRole('button', { name: L.job.approval.allow }).waitFor({ timeout: 60_000 });
  console.log('approval:', (await page.locator('.job__approval').first().innerText()).replace(/\s+/g, ' '));
  await shot('approval');
  await page.getByRole('button', { name: L.job.approval.allow }).click();
  await until(async () => (await answers.count()) >= 3, 'third answer');
  const third = await answers.nth(2).innerText();
  console.log('answer 3:', third.replace(/\s+/g, ' ').slice(0, 200));
  assert.match(third, /merhaba-kumbara/);
  await shot('done');
  assert.deepEqual(errors, []);
  console.log('real antigravity ok');
} catch (e) {
  await shot('failed').catch(() => {});
  throw e;
} finally {
  await app.close().catch(() => {});
  for (const dir of [home, project]) rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
