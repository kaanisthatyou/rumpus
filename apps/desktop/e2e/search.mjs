// Message search in the real app: the panel, filters typed and picked, results by channel, images, a result opened
// far back in its channel, and the narrow window and phone layouts. Run after `electron-vite build`.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { _electron as electron } from 'playwright-core';
import { locale } from './locale.mjs';

const appDir = join(dirname(fileURLToPath(import.meta.url)), '..');
const L = locale('tr');
const home = mkdtempSync(join(tmpdir(), 'rumpus-e2e-search-'));
writeFileSync(
  join(home, 'settings.json'),
  JSON.stringify({ v: 1, language: 'tr', profile: { name: 'Kaan' }, dataDir: '', onboarded: true }),
);
const launch = async () => {
  const app = await electron.launch({
    executablePath: createRequire(import.meta.url)('electron'),
    args: [appDir],
    env: { ...process.env, RUMPUS_HOME: home, RUMPUS_LANG: 'tr' },
  });
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.getByRole('button', { name: /^genel/ }).waitFor({ timeout: 30_000 });
  return { app, page, errors };
};

/** A plain PNG of one color. */
function png(r, g, b) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(64, 0);
  head.writeUInt32BE(48, 4);
  head.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.concat(Array(64).fill(Buffer.from([r, g, b])))]);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(Buffer.concat(Array(48).fill(row)))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Months of messages, written into the workspace's file while the app is closed. */
function seed() {
  const file = readdirSync(home, { recursive: true })
    .map(String)
    .find((f) => basename(f) === 'rumpus.db');
  assert.ok(file, 'no workspace file');
  const path = join(home, file);
  const blobs = join(dirname(path), 'blobs');
  if (!existsSync(blobs)) mkdirSync(blobs);
  const db = new DatabaseSync(path);
  const genel = db.prepare("SELECT id FROM channels WHERE name = 'genel'").get().id;
  const now = Date.now();
  db.prepare(
    "INSERT INTO channels (id, name, kind, topic, created) VALUES ('tasarim', 'tasarım', 'channel', '', ?)",
  ).run(now);
  const agent = {
    id: 'a-nora',
    name: 'Nora',
    handle: 'nora',
    kind: 'claude',
    folder: home,
    mode: 'read',
    access: 'owner',
    created: now,
  };
  db.prepare('INSERT INTO agents (id, data, created) VALUES (?, ?, ?)').run(agent.id, JSON.stringify(agent), now);
  const kaan = { kind: 'person', id: 'someone', name: 'Kaan' };
  const nora = { kind: 'agent', id: agent.id, name: agent.name };
  const add = db.prepare(
    'INSERT INTO messages (id, channel_id, author, text, created, extra) VALUES (?, ?, ?, ?, ?, ?)',
  );
  db.exec('BEGIN');
  for (let i = 0; i < 600; i++)
    add.run(
      `s${i}`,
      genel,
      JSON.stringify(i % 3 ? kaan : nora),
      `sıradan mesaj ${i}`,
      now - (600 - i) * 3_600_000,
      null,
    );
  add.run(
    'old',
    genel,
    JSON.stringify(nora),
    'Işıkları **KAPAT** düğmesi eklendi, IŞIK rengi limon.',
    now - 550.5 * 3_600_000,
    null,
  );
  add.run('new', 'tasarim', JSON.stringify(kaan), 'ışık kartı: https://rumpus.lol/x', now - 60_000, null);
  const images = [png(198, 242, 78), png(164, 139, 255), png(255, 138, 91)].map((bytes) => {
    const blob = `${createHash('sha256').update(bytes).digest('hex')}.png`;
    writeFileSync(join(blobs, blob), bytes);
    return { blob, mime: 'image/png', width: 64, height: 48 };
  });
  add.run('pic', 'tasarim', JSON.stringify(nora), 'Işık için üç taslak', now - 50_000, JSON.stringify({ images }));
  db.exec('COMMIT');
  db.close();
}

const shots = join(appDir, 'test-results');
mkdirSync(shots, { recursive: true });
let { app, page, errors } = await launch();
try {
  await app.close();
  seed();
  ({ app, page, errors } = await launch());
  const size = async (width, height) => {
    await app.evaluate(
      ({ BrowserWindow }, s) => {
        const win = BrowserWindow.getAllWindows()[0];
        win.unmaximize();
        win.setMinimumSize(300, 300);
        win.setContentSize(s.width, s.height);
      },
      { width, height },
    );
    await page.waitForTimeout(350);
  };
  let n = 0;
  const shot = async (name) => {
    await page.waitForTimeout(450);
    n += 1;
    const data = await app.evaluate(async ({ BrowserWindow }) =>
      (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toPNG().toString('base64'),
    );
    writeFileSync(join(shots, `find-${String(n).padStart(2, '0')}-${name}.png`), Buffer.from(data, 'base64'));
  };
  const fits = async (what) => {
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(over <= 0, `${what}: ${over}px wider than the window`);
  };
  await size(1440, 900);
  await page.getByRole('button', { name: /^genel/ }).click();
  const panel = page.getByRole('complementary', { name: L.find.title });
  const field = panel.getByRole('textbox', { name: L.find.title });
  const hits = panel.locator('.mfind__hit');
  await shot('header');

  // The shortcut opens it with the filters listed, this channel first.
  await page.keyboard.press('Control+f');
  await field.waitFor();
  assert.match(await panel.locator('.mfind__option').first().innerText(), new RegExp(L.find.onlyHere));
  await shot('filters');

  // Words: any case of the Turkish I, in both channels, marked.
  await field.fill('ISIK');
  await panel.getByText('3 sonuç').waitFor();
  assert.equal(await panel.locator('section').count(), 2, 'results are not grouped by channel');
  assert.deepEqual(await panel.locator('mark').allInnerTexts(), ['Işık', 'ışık', 'Işıkları', 'IŞIK']);
  await shot('results');

  // A filter typed with a suggestion taken by the keyboard, then one typed out in English.
  await field.press('End');
  await field.pressSequentially(' kimden:no');
  await panel.getByRole('button', { name: /Nora/ }).waitFor();
  await shot('suggestion');
  await field.press('Enter');
  await panel.getByText('2 sonuç').waitFor();
  assert.equal(await field.inputValue(), 'ISIK ');
  await field.pressSequentially('in:genel ');
  await panel.getByText('1 sonuç').waitFor();
  assert.equal(await panel.locator('.mfind__chip').count(), 2);

  // The result is 550 messages back: its channel opens there, not at its newest messages.
  await hits.first().getByRole('button').first().click();
  const row = page.locator('[data-msg="old"]');
  await row.waitFor();
  const inSight = await row.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return r.top > 52 && r.bottom < window.innerHeight - 60;
  });
  assert.ok(inSight, 'the message is not in sight');
  await page.getByText(L.find.past).waitFor();
  await shot('jump');
  const count = await page.locator('[data-msg]').count();
  const top = await page.locator('[data-msg]').last().getAttribute('data-msg');
  await page.getByRole('button', { name: L.find.newer }).click();
  await page.waitForFunction((c) => document.querySelectorAll('[data-msg]').length > c, count);
  assert.ok(await page.locator(`[data-msg="${top}"]`).count(), 'loading newer ones dropped the edge');
  await page.getByRole('button', { name: L.find.toNewest }).click();
  await page.locator('[data-msg="s599"]').waitFor();
  assert.equal(await page.getByText(L.find.past).count(), 0);

  // Pages, the order, days, and a filter whose value names nothing.
  await panel.getByRole('button', { name: L.find.clear }).click();
  await field.fill('sıradan');
  await panel.getByText('600 sonuç').waitFor();
  await panel.getByRole('button', { name: L.find.next }).click();
  await page.waitForFunction(() => document.querySelectorAll('.mfind__hit').length === 50);
  await panel.getByRole('button', { name: L.find.sorts.newest }).click();
  await panel.locator('.mfind__hit').first().getByText('mesaj 0').waitFor();
  await field.fill('sıradan tarih:bugün ');
  await page.waitForFunction(() => document.querySelectorAll('.mfind__chip').length === 1);
  await field.fill('kimden:kimse ');
  await panel.getByText(/kimden:kimse/).waitFor();
  await panel.getByRole('button', { name: L.find.clear }).click();
  await field.fill('zzzz');
  await panel.getByText(L.find.none).waitFor();
  await shot('none');

  // Pictures as a grid; one leads to its message in the other channel.
  await field.fill('ışık');
  await panel.getByRole('button', { name: L.find.views.images }).click();
  await panel.locator('.mfind__shot img').nth(2).waitFor();
  await shot('images');

  // A narrow window: over the page; a result puts it away.
  await size(960, 700);
  await fits('narrow');
  await shot('narrow');
  await panel.locator('.mfind__shot').first().click();
  await page.locator('[data-msg="pic"]').waitFor();
  await panel.waitFor({ state: 'detached' });
  await size(420, 760);
  await page.getByRole('button', { name: L.find.title }).click();
  await field.waitFor();
  await panel.getByRole('button', { name: L.find.views.messages }).click();
  await panel.getByText('3 sonuç').waitFor();
  await fits('phone width');
  await shot('phone');
  await field.press('Escape');
  await panel.waitFor({ state: 'detached' });
  assert.deepEqual(errors, []);
  console.log('search e2e ok');
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await app.close().catch(() => {});
  rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
