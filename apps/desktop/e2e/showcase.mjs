// The pictures of the app in the README and on the site: the real app, hidden, on a temporary data folder, with an
// example project, example people and written answers (fake-showcase.mjs). Nobody's own workspace, login or quota
// is touched, and no window opens.
// Usage: node e2e/showcase.mjs <out-folder> [en|tr] [scenes, e.g. job,live,approval,race,search,friends]
//   after electron-vite build; SHOWCASE_EXE=<Rumpus.exe> or SHOWCASE_APP=<built apps/desktop> for another build.
// Writes <scene>-<lang>.png (2x) and, for `job`, the frames of the clip in job-<lang>-frames/ with their times.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, delimiter, dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const appDir = resolve(process.env.SHOWCASE_APP ?? join(here, '..'));
const require = createRequire(join(appDir, 'package.json'));
const { _electron: electron } = require('playwright-core');
const { locale } = await import(new URL('./locale.mjs', import.meta.url));
const [outArg = 'test-results/showcase', lang = 'en', scenes = 'job,live,approval,race'] = process.argv.slice(2);
const outDir = resolve(outArg);
mkdirSync(outDir, { recursive: true });
const L = locale(lang);
const tr = lang === 'tr';
const wants = (s) => scenes.split(',').includes(s);
const SIZE = [1190, 700];

const dirs = [];
const temp = (n) => {
  const d = mkdtempSync(join(tmpdir(), `rumpus-show-${n}-`));
  dirs.push(d);
  return d;
};

// The CLIs: Claude Code answers from the script; Codex and Antigravity are only found, never run.
const bin = temp('bin');
copyFileSync(join(here, 'fake-showcase.mjs'), join(bin, 'fake-showcase.mjs'));
const shim = (name, body, sh) =>
  process.platform === 'win32'
    ? writeFileSync(join(bin, `${name}.cmd`), `@ECHO off\r\n${body}\r\n`)
    : writeFileSync(join(bin, name), `#!/bin/sh\n${sh}\n`, { mode: 0o755 });
shim(
  'claude',
  'SETLOCAL\r\nSET dp0=%~dp0\r\nnode "%dp0%\\fake-showcase.mjs" %*',
  `exec node "${join(bin, 'fake-showcase.mjs')}" "$@"`,
);
shim('codex', 'if "%1"=="--version" (echo codex-cli 0.179.0) else (echo Logged in using ChatGPT)', 'echo 0.179.0');
shim('agy', 'if "%1"=="--version" (echo 1.6.1) else (echo Signed in with OAuth)', 'echo 1.6.1');

const project = join(temp('project'), 'webshop');
for (const d of ['src', 'test']) mkdirSync(join(project, d), { recursive: true });
const put = (file, text) => writeFileSync(join(project, file), text);
put('README.md', '# Webshop\n');
put('src/session.js', 'export async function restore(token) {\n  refresh(token);\n  return read(token);\n}\n');
put('src/date.js', 'export const parseDate = (s) => s.match(/(\\d+)-(\\d+)-(\\d+)/);\n');
put('test/session.test.js', "test('session survives a restart', async () => {});\n");
const gitEnv = {
  GIT_AUTHOR_NAME: 'Maya',
  GIT_AUTHOR_EMAIL: 'maya@example.com',
  GIT_COMMITTER_NAME: 'Maya',
  GIT_COMMITTER_EMAIL: 'maya@example.com',
};
const git = (...a) => execFileSync('git', a, { cwd: project, env: { ...process.env, ...gitEnv }, stdio: 'ignore' });
git('init', '-q', '-b', 'main');
git('add', '.');
git('commit', '-qm', 'Webshop');

function home(name, status, presence) {
  const d = temp('home');
  writeFileSync(
    join(d, 'settings.json'),
    JSON.stringify({
      v: 1,
      language: lang,
      theme: 'dark',
      accent: 'lime',
      motion: 'system',
      notifications: false,
      sounds: false,
      presence,
      profile: { name, status },
      dataDir: '',
      onboarded: true,
    }),
  );
  return d;
}

// Nothing of this computer's own reaches the pictures: its RUMPUS_* variables, home folder and other CLIs stay out.
const nobody = temp('user');
const pathKey = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
const env = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !/^(RUMPUS|CLAUDE|ANTHROPIC|CODEX|ELECTRON)/.test(k)),
);
const open = new Set();
async function launch(dir) {
  const exe = process.env.SHOWCASE_EXE;
  const app = await electron.launch({
    executablePath: exe ?? require('electron'),
    args: [...(exe ? [] : [appDir]), '--hidden', '--force-device-scale-factor=2'],
    env: {
      ...env,
      ...gitEnv,
      [pathKey]: `${bin}${delimiter}${process.env[pathKey]}`,
      HOME: nobody,
      USERPROFILE: nobody,
      LOCALAPPDATA: join(nobody, 'local'),
      RUMPUS_HOME: dir,
      RUMPUS_LANG: lang,
      RUMPUS_DESKTOP_DIR: project,
      RUMPUS_PEER_HOST: '127.0.0.1',
      RUMPUS_PEER_PORT: '0',
      SHOWCASE_LANG: lang,
    },
  });
  const page = await app.firstWindow();
  page.setDefaultTimeout(25_000);
  page.on('pageerror', (e) => console.log('page error:', e.message));
  await app.evaluate(({ BrowserWindow }, [w, h]) => {
    const win = BrowserWindow.getAllWindows()[0];
    win.webContents.setBackgroundThrottling(false);
    win.setMinimumSize(300, 300);
    win.setContentSize(w, h);
  }, SIZE);
  const x = { app, page };
  open.add(x);
  await page.getByRole('heading', { name: L.shell.crew }).waitFor();
  return x;
}
const close = async (x) => {
  open.delete(x);
  await x.app.close();
};
const grab = async (x) =>
  Buffer.from(
    await x.app.evaluate(async ({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0];
      if (win.isVisible()) throw new Error('the window is on screen');
      return (await win.webContents.capturePage(undefined, { stayHidden: true })).toPNG().toString('base64');
    }),
    'base64',
  );
const shot = async (x, name) => {
  await x.page.mouse.move(600, 4);
  await x.page.waitForTimeout(600);
  writeFileSync(join(outDir, `${name}-${lang}.png`), await grab(x));
  console.log(`${name}-${lang}.png`);
};

/** Channels, agents and what was said before: written into the store while the app is closed. */
function seed(dir) {
  const files = readdirSync(dir, { recursive: true }).map(String);
  const file = files.find((f) => basename(f) === 'rumpus.db');
  if (!file) throw new Error(`no store in ${dir}: ${files.slice(0, 40).join(' ')}`);
  const db = new DatabaseSync(join(dir, file));
  const now = Date.now();
  const general = db.prepare("SELECT id FROM channels WHERE kind = 'channel' ORDER BY created LIMIT 1").get().id;
  const channel = db.prepare(
    "INSERT INTO channels (id, name, kind, agent_id, topic, created) VALUES (?, ?, ?, ?, '', ?)",
  );
  for (const [i, name] of (tr ? ['ödeme', 'tasarım', 'hatalar'] : ['checkout', 'design', 'bugs']).entries())
    channel.run(`c-${i}`, name, 'channel', null, now + i);
  const agent = db.prepare('INSERT INTO agents (id, data, created) VALUES (?, ?, ?)');
  for (const [i, [name, kind, mode]] of [
    ['Claude', 'claude-code', 'edit'],
    ['Reviewer', 'claude-code', 'edit'],
    ['Codex', 'codex', 'read'],
  ].entries()) {
    const id = `a-${name.toLowerCase()}`;
    const handle = name.toLowerCase();
    agent.run(
      id,
      JSON.stringify({
        id,
        name,
        handle,
        kind,
        folder: project,
        mode,
        access: 'owner',
        instructions: '',
        created: now,
      }),
      now + i,
    );
    channel.run(`c-${handle}`, handle, 'agent', id, now + i);
  }
  const maya = { kind: 'person', id: 'someone', name: 'Maya' };
  const add = db.prepare('INSERT INTO messages (id, channel_id, author, text, created) VALUES (?, ?, ?, ?, ?)');
  const said = tr
    ? ['@reviewer dünkü ödeme değişikliğine bakar mısın?', 'Baktım. Tek not: **boş sepet** için test yok, ekledim.']
    : [
        '@reviewer can you look over yesterday’s checkout change?',
        'Looked. One note: an **empty cart** had no test, so I added it.',
      ];
  add.run('m0', general, JSON.stringify(maya), said[0], now - 42 * 60_000);
  add.run(
    'm1',
    general,
    JSON.stringify({ kind: 'agent', id: 'a-reviewer', name: 'Reviewer' }),
    said[1],
    now - 38 * 60_000,
  );
  db.close();
}

try {
  const dir = home('Maya', '', 'online');
  let k = await launch(dir);
  await k.page
    .getByRole('button', { name: tr ? /^genel/ : /^general/ })
    .first()
    .waitFor();
  await k.page.waitForTimeout(1000);
  await close(k);
  seed(dir);
  k = await launch(dir);
  const { page } = k;
  const side = page.getByRole('complementary', { name: L.shell.channels });
  const general = tr ? 'genel' : 'general';
  await side.getByRole('button', { name: new RegExp(`^${general}`) }).click();
  const box = page.getByRole('textbox', { name: L.shell.composer.replace('{{channel}}', general) });
  const send = async (text) => {
    await box.fill(text);
    await box.press('Enter');
  };
  const done = () => page.getByText(L.job.state.done, { exact: false }).last().waitFor({ timeout: 40_000 });
  const ASK = tr
    ? '@claude giriş testi beş çalıştırmada bir kalıyor. Nedenini bul ve düzelt.'
    : '@claude the login test fails one run in five. Find out why and fix it.';

  if (wants('job')) {
    const frames = join(outDir, `job-${lang}-frames`);
    rmSync(frames, { recursive: true, force: true });
    mkdirSync(frames);
    const times = [];
    let on = true;
    const start = Date.now();
    const film = (async () => {
      while (on) {
        const png = await grab(k);
        const name = `${String(times.length).padStart(4, '0')}.png`;
        times.push({ name, at: Date.now() - start });
        writeFileSync(join(frames, name), png);
        await page.waitForTimeout(60);
      }
    })();
    await box.pressSequentially(ASK, { delay: 18 });
    await page.waitForTimeout(500);
    await box.press('Enter');
    await page
      .getByText(/14 (tests pass|test geçiyor)/)
      .first()
      .waitFor({ timeout: 40_000 });
    await page.waitForTimeout(1800);
    on = false;
    await film;
    writeFileSync(join(frames, 'times.json'), JSON.stringify(times));
    await shot(k, 'job');
    git('checkout', '-q', '--', '.');
  }
  if (wants('live')) {
    await send(ASK);
    await page.getByRole('button', { name: L.job.watch }).last().click();
    await page.getByText('13 passed, 1 failed').first().waitFor();
    await shot(k, 'live');
    await page.keyboard.press('Escape');
    await done();
    await page.waitForTimeout(6000);
    git('checkout', '-q', '--', '.');
  }
  if (wants('approval')) {
    await send(tr ? '@claude testler geçince gönder' : '@claude push it when the tests pass');
    const allow = page.getByRole('button', { name: L.job.approval.allow }).first();
    await allow.waitFor();
    // the panel opens with a motion that a hidden window plays slowly
    await page.waitForTimeout(2500);
    await allow.scrollIntoViewIfNeeded();
    await shot(k, 'approval');
    await page.getByRole('button', { name: L.job.approval.deny }).first().click();
    await page.waitForTimeout(1500);
  }
  if (wants('race')) {
    await send(
      tr ? '/yarış tarih ayrıştırıcıyı regex olmadan yeniden yaz' : '/race rewrite the date parser without the regex',
    );
    const dialog = page.getByRole('dialog', { name: L.race.new });
    await dialog.getByRole('button', { name: L.race.start, exact: true }).click();
    const card = page.getByRole('region', { name: L.race.title, exact: true }).last();
    await card.getByText(L.race.state.ready, { exact: true }).waitFor({ timeout: 60_000 });
    // both contestants' changes are on the card
    await card.getByText(/^\+7$/).first().waitFor();
    await page.waitForTimeout(2500);
    await card.evaluate((el) => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
    await shot(k, 'race');
  }
  if (wants('search')) {
    await page.keyboard.press('Control+f');
    await page.waitForTimeout(500);
    await page.keyboard.type('test');
    await page.waitForTimeout(1200);
    await shot(k, 'search');
    await page.keyboard.press('Escape');
  }
  if (wants('friends')) {
    // Each friend is an app of its own, one after the other: they add each other with real codes.
    const friends = (p) => p.getByRole('button', { name: new RegExp(`^${L.friends.title}`) }).first();
    const tab = (p, id) =>
      p.getByRole('navigation', { name: L.friends.tabsLabel }).getByRole('button', { name: L.friends.tabs[id] });
    let last;
    for (const [name, status, presence] of [
      ['Ece', tr ? 'sunumda' : 'in a demo', 'busy'],
      ['Tom', tr ? 'ödeme sayfasını yazıyor' : 'writing the checkout page', 'working'],
    ]) {
      if (last) await close(last);
      last = await launch(home(name, status, presence));
      await friends(last.page).click();
      const own = last.page.getByRole('textbox', { name: L.friends.myCode, exact: true });
      await own.waitFor();
      const code = await own.inputValue();
      await friends(page).click();
      await tab(page, 'add').click();
      await page.getByLabel(L.friends.theirCode).fill(code);
      await page.getByRole('button', { name: L.friends.send }).click();
      await tab(last.page, 'pending').click();
      await last.page
        .getByRole('list', { name: L.friends.requests })
        .getByRole('button', { name: L.friends.accept })
        .click();
      await tab(page, 'all').click();
      await page.getByRole('list', { name: L.friends.list }).getByText(status).waitFor({ timeout: 45_000 });
    }
    await page.waitForTimeout(4000);
    await shot(k, 'friends');
  }
} catch (e) {
  console.log('failed:', e.message);
  for (const x of open) writeFileSync(join(outDir, 'failed.png'), await grab(x).catch(() => Buffer.alloc(0)));
  process.exitCode = 1;
} finally {
  for (const x of open) await x.app.close().catch(() => {});
  for (const d of dirs)
    try {
      rmSync(d, { recursive: true, force: true });
    } catch {
      // a CLI still closing holds its folder: the system's temporary folder is cleaned later
    }
}
