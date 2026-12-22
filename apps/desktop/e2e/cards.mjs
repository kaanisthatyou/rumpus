// End-to-end test of the cards and of a workspace's look (PLAN.md 5.30), in the real app: an agent's card with what it
// does now, a picture changed on the face, the card in a low window, one's own card opened with the keyboard and its
// banner, a channel name refused while it is typed, and the rail's right-click menu on the personal workspace and a
// team's (a moving icon, a banner, a name, mute, read, delete), kept after a restart.
// Usage: node e2e/cards.mjs   (after electron-vite build; E2E_EXE=release/win-unpacked/<name>.exe for packaged)
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright-core';
import { locale } from './locale.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const appDir = join(here, '..');
const electronPath = createRequire(import.meta.url)('electron');
const L = locale('tr');
const shots = join(appDir, 'test-results');
mkdirSync(shots, { recursive: true });
const picture = join(appDir, 'build', 'icon.png');

const home = mkdtempSync(join(tmpdir(), 'rumpus-e2e-cards-'));
const project = mkdtempSync(join(tmpdir(), 'rumpus-e2e-project-'));
writeFileSync(join(project, 'README.md'), '# Fake project\n');
const bin = mkdtempSync(join(tmpdir(), 'rumpus-e2e-bin-'));
copyFileSync(join(here, 'fake-claude.mjs'), join(bin, 'fake-claude.mjs'));
if (process.platform === 'win32') {
  writeFileSync(
    join(bin, 'claude.cmd'),
    '@ECHO off\r\nSETLOCAL\r\nSET dp0=%~dp0\r\nnode "%dp0%\\fake-claude.mjs" %*\r\n',
  );
} else {
  writeFileSync(join(bin, 'claude'), `#!/bin/sh\nexec node "${join(bin, 'fake-claude.mjs')}" "$@"\n`, { mode: 0o755 });
}
// Two frames, so it moves.
const gif = join(bin, 'moves.gif');
writeFileSync(
  gif,
  Buffer.from(
    'R0lGODlhIAAgAIEAAMbyTgAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQAHgAAACwAAAAAIAAgAAAINQABCBxIsKDBgwgTKlzIsKHDhxAjSpxIsaLFixgzatzIsaPHjyBDihxJsqTJkyhTqlzJUmRAACH5BAEeAAEALAAAAAAgACAAgRQWGgAAAAAAAAAAAAg1AAEIHEiwoMGDCBMqXMiwocOHECNKnEixosWLGDNq3Mixo8ePIEOKHEmypMmTKFOqXMlSZEAAOw==',
    'base64',
  ),
);
const noPicture = join(bin, 'notes.png');
writeFileSync(noPicture, 'not a picture');
writeFileSync(
  join(home, 'settings.json'),
  JSON.stringify({
    v: 1,
    language: 'tr',
    theme: 'dark',
    accent: 'lime',
    motion: 'system',
    profile: { name: 'Kaan', status: 'Oyun yapıyor' },
    dataDir: '',
    onboarded: true,
  }),
);
const settings = () => JSON.parse(readFileSync(join(home, 'settings.json'), 'utf8'));

let n = 0;
let current;
const shot = async (name) => {
  await new Promise((r) => setTimeout(r, 400));
  n += 1;
  const png = await current.evaluate(async ({ BrowserWindow }) =>
    (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64'),
  );
  writeFileSync(join(shots, `cards-${String(n).padStart(2, '0')}-${name}.png`), Buffer.from(png, 'base64'));
};
const until = async (fn, what, ms = 15_000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`timed out: ${what}`);
};
const size = (w, h) =>
  current.evaluate(
    ({ BrowserWindow }, [width, height]) => {
      const win = BrowserWindow.getAllWindows()[0];
      win.unmaximize();
      win.setMinimumSize(400, 400);
      win.setContentSize(width, height);
    },
    [w, h],
  );

async function launch() {
  const packaged = process.env.E2E_EXE ? join(appDir, process.env.E2E_EXE) : undefined;
  const pathKey = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
  const app = await electron.launch({
    executablePath: packaged ?? electronPath,
    args: packaged ? [] : [appDir],
    env: {
      ...process.env,
      [pathKey]: `${bin}${delimiter}${process.env[pathKey]}`,
      RUMPUS_HOME: home,
      RUMPUS_LANG: 'tr',
      RUMPUS_PEER_HOST: '127.0.0.1',
      RUMPUS_PEER_PORT: '0',
    },
  });
  current = app;
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] });
  }, project);
  await size(1280, 860);
  await page.getByRole('heading', { name: L.shell.crew }).waitFor();
  return { app, page, errors };
}

let { app, page, errors } = await launch();
const rail = () => page.getByRole('navigation', { name: L.shell.workspaces });
const side = () => page.getByRole('complementary', { name: L.shell.channels });
const menu = () => page.getByRole('menu');
const line = (name) => menu().getByRole('menuitem', { name, exact: true });
/** Picks a file through the window a menu's line opens. */
const choose = async (name, file) => {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), line(name).click()]);
  await chooser.setFiles(file);
};
try {
  // ---------------------------------------------------------------- an agent's card
  await page.getByRole('button', { name: L.crew.add, exact: true }).first().click();
  const form = page.getByRole('dialog', { name: L.agentForm.new });
  await form.getByRole('button', { name: L.agentForm.pick, exact: true }).click();
  await form.getByText(project).waitFor();
  await form.getByRole('button', { name: L.agentForm.save }).click();
  await form.waitFor({ state: 'detached' });
  await side()
    .getByRole('button', { name: /^genel/ })
    .click();
  const composer = page.getByRole('textbox', { name: 'Mesaj · #genel' });
  await composer.fill('@claude yavaş yavaş README dosyasına bak');
  await composer.press('Enter');
  await page.locator('.job').first().waitFor();
  const row = page.locator('.who__open', { hasText: '@claude' });
  const card = page.locator('.pcard-pop');
  await row.click();
  // What it does now is on the card and leads to the job.
  await card.locator('.pcard__now').waitFor();
  await card.getByText(L.agentForm.modes.read, { exact: true }).waitFor();
  await shot('agent-working');
  await card.locator('.pcard__now').click();
  await card.waitFor({ state: 'detached' });
  await page.getByRole('complementary', { name: L.job.live }).waitFor();
  await page.getByRole('button', { name: L.common.close }).click();
  await page.getByText(L.job.state.done).first().waitFor({ timeout: 30_000 });
  await row.click();
  await card.getByText(L.quota.window.five_hour).waitFor();
  assert.equal(await card.locator('.pcard__now').count(), 0);
  // No text button for the picture: the face itself changes it.
  assert.equal(await card.getByText(L.profile.choose).count(), 0);
  const face = card.getByRole('button', { name: L.profile.changeAvatar });
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), face.click()]);
  await chooser.setFiles(picture);
  await card.locator('.pcard__face .l-avatar img').waitFor();
  await page.mouse.move(5, 400);
  await shot('agent-idle');
  // With a picture there it asks: change or remove. Escape closes the menu, then the card.
  await face.click();
  await line(L.profile.change).waitFor();
  await shot('agent-picture-menu');
  await page.keyboard.press('Escape');
  await menu().waitFor({ state: 'detached' });
  assert.equal(await card.count(), 1, 'the card closed with its menu');
  await face.click();
  await line(L.profile.remove).click();
  await card.locator('.pcard__face .l-avatar img').waitFor({ state: 'detached' });
  await card.getByLabel(`${L.profile.avatar}: ${L.profile.choose}`).setInputFiles(picture);
  await card.locator('.pcard__face .l-avatar img').waitFor();
  await page.keyboard.press('Escape');
  await card.waitFor({ state: 'detached' });

  // A narrow, low window: the card stays inside it with its foot in sight.
  await size(960, 460);
  await page
    .locator('aside.strip')
    .getByRole('button', { name: /^Claude · / })
    .click();
  await card.getByRole('button', { name: L.profile.openChannel }).waitFor();
  await until(async () => {
    const box = await card.boundingBox();
    return box && box.y >= 36 && box.y + box.height <= 460;
  }, 'the card inside a low window');
  const foot = await card.locator('.pcard__foot').boundingBox();
  assert.ok(foot.y + foot.height <= 460, 'the foot is out of sight');
  assert.ok(await card.locator('.pcard__scroll').evaluate((el) => el.scrollHeight > el.clientHeight));
  await shot('agent-low');
  await page.keyboard.press('Escape');
  await card.waitFor({ state: 'detached' });
  await size(1280, 860);

  // ---------------------------------------------------------------- one's own card, by keyboard
  const me = page.locator('.crew .who__open', { hasText: 'Kaan' });
  await me.focus();
  await page.keyboard.press('Enter');
  await card.getByText('Oyun yapıyor').waitFor();
  await until(() => card.evaluate((el) => el === document.activeElement), 'the focus on the card');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), L.profile.changeBanner);
  await card.getByLabel(`${L.profile.banner}: ${L.profile.choose}`).setInputFiles(picture);
  await card.locator('.pcard__banner.has-picture').waitFor();
  await card.getByLabel(`${L.profile.avatar}: ${L.profile.choose}`).setInputFiles(noPicture);
  await card.getByText(L.errors.picture_type).waitFor();
  await shot('own-card');
  await page.keyboard.press('Escape');
  await card.waitFor({ state: 'detached' });
  await until(() => me.evaluate((el) => el === document.activeElement), 'the focus back on the row');

  // ---------------------------------------------------------------- a channel's name
  await side().getByRole('button', { name: L.channel.create }).click();
  const field = side().getByRole('textbox', { name: L.channel.create });
  assert.equal(await field.getAttribute('aria-invalid'), null, 'red before anything was typed');
  const refused = async (typed, why) => {
    await field.fill(typed);
    await side().getByText(why, { exact: true }).waitFor();
    assert.equal(await field.getAttribute('aria-invalid'), 'true');
    await field.press('Enter');
    assert.equal(await field.count(), 1, `"${typed}" was taken`);
  };
  await refused('Genel', L.channel.nameError.taken);
  await refused('-oyun', L.channel.nameError.start);
  await refused('x'.repeat(41), L.channel.nameError.long.replace('{{max}}', '40'));
  await refused('   ', L.channel.nameError.empty);
  await refused('oyun/notlar!', L.channel.nameError.characters);
  const red = await field.evaluate((el) => getComputedStyle(el).borderColor);
  assert.match(red, /^(rgb\(255, 10\d, 11\d\)|color)/, `the frame is ${red}`);
  await shot('channel-name');
  await field.fill('Oyun Notları');
  await side().getByText(L.channel.nameAs.replace('{{name}}', 'oyun-notları')).waitFor();
  assert.equal(await field.getAttribute('aria-invalid'), null);
  await field.press('Enter');
  const made = side().getByRole('button', { name: 'oyun-notları', exact: true });
  await made.click({ button: 'right' });
  await line(L.groups.renameChannel).click();
  const rename = side().getByRole('textbox', { name: L.groups.renameChannel });
  await rename.fill('genel');
  await side().getByText(L.channel.nameError.taken).waitFor();
  await rename.press('Escape');
  await made.waitFor();

  // ---------------------------------------------------------------- the personal workspace's look
  const personal = rail().getByRole('button', { name: L.shell.workspace, exact: true });
  // With the menu key's click the menu opens under the icon.
  await personal.focus();
  await personal.evaluate((el) => el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
  await menu().waitFor();
  assert.equal(await line(L.wsForm.delete).count(), 0, 'the personal workspace offers to be deleted');
  assert.equal(await line(L.wsMenu.invite).count(), 0);
  await shot('rail-menu');
  await choose(L.wsMenu.icon, gif);
  const icon = personal.locator('img');
  await icon.waitFor();
  // It stands still until it is pointed at.
  await page.mouse.move(640, 400);
  await until(async () => (await icon.getAttribute('src')).startsWith('data:image/png'), 'a still icon');
  await personal.hover();
  await until(async () => (await icon.getAttribute('src')).startsWith('data:image/gif'), 'the icon moving');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await until(async () => (await icon.getAttribute('src')).startsWith('data:image/png'), 'still with less motion');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await personal.click({ button: 'right' });
  await choose(L.wsMenu.banner, picture);
  await side().locator('.side__banner').waitFor();
  await personal.click({ button: 'right' });
  await line(L.wsMenu.edit).click();
  const look = page.getByRole('dialog', { name: L.wsForm.title });
  await look.getByLabel(L.wsForm.name).fill('Atölye');
  await look.getByLabel(L.wsForm.name).press('Enter');
  await side().getByRole('heading', { name: 'Atölye' }).waitFor();
  assert.equal(await look.getByRole('button', { name: L.wsForm.delete }).count(), 0);
  await shot('personal-look');
  await page.keyboard.press('Escape');
  await look.waitFor({ state: 'detached' });

  // ---------------------------------------------------------------- a team's menu
  await page.getByRole('button', { name: L.shell.newWorkspace }).click();
  const create = page.getByRole('dialog', { name: L.shell.newWorkspace });
  await create.getByLabel(L.workspaces.name).fill('  ');
  await create.getByText(L.channel.nameError.empty).waitFor();
  await create.getByLabel(L.workspaces.name).fill('Ekip');
  await create.getByRole('button', { name: L.workspaces.create }).click();
  await side().getByRole('heading', { name: 'Ekip', exact: true }).waitFor();
  const named = rail().getByRole('button', { name: 'Atölye', exact: true });
  const team = rail().getByRole('button', { name: 'Ekip', exact: true });
  // The one that is not open changes without being opened.
  await named.click({ button: 'right' });
  await line(L.groups.open).waitFor();
  await line(L.wsMenu.iconRemove).click();
  await named.locator('img').waitFor({ state: 'detached' });
  await side().getByRole('heading', { name: 'Ekip', exact: true }).waitFor();
  await named.click({ button: 'right' });
  await choose(L.wsMenu.icon, gif);
  await named.locator('img').waitFor();
  await team.click({ button: 'right' });
  await line(L.wsMenu.invite).waitFor();
  await line(L.wsForm.delete).waitFor();
  await shot('team-menu');
  await line(L.wsMenu.mute).click();
  await until(() => settings().mutedWorkspaces?.length === 1, 'the mute kept');
  await team.click({ button: 'right' });
  await line(L.wsMenu.unmute).click();
  await until(() => settings().mutedWorkspaces?.length === 0, 'the mute gone');
  await team.click({ button: 'right' });
  await line(L.wsForm.delete).click();
  const ask = page.getByRole('alertdialog', { name: L.wsForm.deleteTitle.replace('{{name}}', 'Ekip') });
  await ask.getByRole('button', { name: L.common.cancel }).click();
  await ask.waitFor({ state: 'detached' });
  assert.deepEqual(errors, []);
  await app.close();

  // ---------------------------------------------------------------- after a restart, in the light theme
  writeFileSync(join(home, 'settings.json'), JSON.stringify({ ...settings(), theme: 'light', workspace: 'personal' }));
  ({ app, page, errors } = await launch());
  await side().getByRole('heading', { name: 'Atölye' }).waitFor();
  await rail().getByRole('button', { name: 'Atölye', exact: true }).locator('img').waitFor();
  await page.locator('.who__open', { hasText: '@claude' }).click();
  await page.locator('.pcard-pop .pcard__pic').waitFor();
  await shot('light');
  assert.deepEqual(errors, []);
  console.log(`cards e2e ok, ${n} screenshots in ${shots}`);
} catch (e) {
  await shot('failure').catch(() => {});
  throw e;
} finally {
  await app.close().catch(() => {});
  for (const dir of [home, project, bin]) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      // a file still held for a moment on Windows
    }
  }
}
