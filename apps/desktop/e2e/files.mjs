// Files in the real app (PLAN.md 5.32): sent from the message box (the + menu, a drop, a paste) and shown large in the
// chat, a text copied whole, the viewer whose buttons a tap hides, the depot's page with its search and types, a
// download into the picked folder, taking a file off the list without touching the disk, the storage settings. Then a
// narrow window plays a phone: it sees the picture, downloads it byte for byte, and sends one of its own.
// Usage: node e2e/files.mjs   (after electron-vite build; E2E_EXE=release/win-unpacked/Rumpus.exe for packaged)
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { _electron as electron } from 'playwright-core';
import { locale } from './locale.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const appDir = join(here, '..');
const electronPath = createRequire(import.meta.url)('electron');
const L = locale('tr');
const F = L.files;
const shots = join(appDir, 'test-results');
mkdirSync(shots, { recursive: true });
const home = mkdtempSync(join(tmpdir(), 'rumpus-e2e-files-'));
const src = mkdtempSync(join(tmpdir(), 'rumpus-e2e-src-'));
const saves = mkdtempSync(join(tmpdir(), 'rumpus-e2e-saves-'));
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

/** A PNG of rings, so that pictures in the screenshots are told apart. */
function png(width, height, [r, g, b]) {
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const d = Math.hypot(x - width * 0.3, y - height * 0.4);
      const k = (Math.sin(d / 26) + 1.4) / 2.4;
      rows.set([r * k, g * k, b * (0.4 + (0.6 * x) / width)], y * (width * 3 + 1) + 1 + x * 3);
    }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width);
  head.writeUInt32BE(height, 4);
  head.set([8, 2], 8);
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}
const pdf = (() => {
  const text = 'BT /F1 36 Tf 60 700 Td (Rumpus PDF 42) Tj ET';
  const parts = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const at = parts.map((p, i) => {
    const here = out.length;
    out += `${i + 1} 0 obj\n${p}\nendobj\n`;
    return here;
  });
  const xref = out.length;
  out += `xref\n0 6\n0000000000 65535 f \n${at.map((a) => `${String(a).padStart(10, '0')} 00000 n \n`).join('')}`;
  return `${out}trailer << /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
})();
const sha = (data) => createHash('sha256').update(data).digest('hex');
const put = (name, data) => {
  writeFileSync(join(src, name), data);
  return join(src, name);
};
const wide = put('manzara.png', png(1600, 900, [190, 240, 70]));
const tall = put('karakter.png', png(700, 1100, [255, 120, 90]));
const lines = Array.from({ length: 40 }, (_, i) => `- madde ${i + 1}: şğüöçı`).join('\n');
const notes = put('notlar.md', `# Plan\n\n${lines}\n`);
const doc = put('sozlesme.pdf', pdf);
const model = put('ejderha.blend', Buffer.alloc(300_000, 7));

const packaged = process.env.E2E_EXE ? join(appDir, process.env.E2E_EXE) : undefined;
const app = await electron.launch({
  executablePath: packaged ?? electronPath,
  args: packaged ? [] : [appDir],
  env: { ...process.env, RUMPUS_HOME: home, RUMPUS_LANG: 'tr', RUMPUS_PHONE_PORT: '0' },
});
const errors = [];
const desk = await app.firstWindow();
desk.setDefaultTimeout(12_000);
desk.on('pageerror', (e) => errors.push(String(e)));
desk.on('console', (m) => /Content Security Policy/.test(m.text()) && errors.push(m.text()));
const shot = async (name) => {
  await desk.waitForTimeout(450);
  const data = await app.evaluate(async ({ BrowserWindow }) =>
    (
      await BrowserWindow.getAllWindows()
        .find((w) => w.webContents.getURL().startsWith('file:') && !w.webContents.getURL().includes('#'))
        .webContents.capturePage()
    )
      .toPNG()
      .toString('base64'),
  );
  writeFileSync(join(shots, `files-${name}.png`), Buffer.from(data, 'base64'));
};
const size = (width, height) =>
  app.evaluate(
    ({ BrowserWindow }, [w, h]) =>
      BrowserWindow.getAllWindows()
        .find((x) => x.webContents.getURL().startsWith('file:') && !x.webContents.getURL().includes('#'))
        .setSize(w, h),
    [width, height],
  );
const loaded = (img) => img.evaluate((el) => el.decode().then(() => [el.naturalWidth, el.naturalHeight]), undefined);

/** Every file above the message box is stored. */
const kept = (page) => page.waitForFunction(() => !document.querySelector('.staged__busy'));

try {
  await desk.getByRole('heading', { name: L.shell.crew }).waitFor();
  await desk.getByRole('button', { name: /^genel/ }).click();
  const box = desk.locator('#composer');

  // The + menu: files of several kinds, sent without a word.
  await desk.getByRole('button', { name: F.attach }).click();
  await desk.getByRole('button', { name: F.choose }).waitFor();
  await shot('menu');
  await desk.keyboard.press('Escape');
  await desk.locator('.composer input[type=file]').setInputFiles([wide]);
  await desk.locator('.staged').waitFor();
  await kept(desk);
  await box.press('Enter');
  const picture = desk.locator('.msg .fpics--one img').first();
  await picture.waitFor();
  assert.deepEqual(await loaded(picture), [1600, 900]);
  const room = await picture.boundingBox();
  assert.ok(room.width >= 440, `a single picture is large: ${room.width}`);
  assert.equal(await desk.locator('.staged').count(), 0);

  await desk.locator('.composer input[type=file]').setInputFiles([notes, doc, model]);
  await desk.locator('.staged').nth(2).waitFor();
  await kept(desk);
  await shot('staged');
  await box.fill('Üç dosya');
  await box.press('Enter');
  const msg = desk.locator('.msg', { hasText: 'Üç dosya' });
  await msg.locator('.ftext pre').waitFor();
  assert.equal(await msg.locator('.fcard').count(), 2);
  assert.ok(!(await msg.locator('.ftext pre').innerText()).includes('madde 40'));
  await msg.locator('.ftext__more').click();
  assert.ok((await msg.locator('.ftext pre').innerText()).includes('madde 40'));
  await msg.locator('.ftext__more').click();
  await msg.locator('.ftext').hover();
  await msg.locator('.ftext').getByRole('button', { name: F.copyAll }).click();
  await msg.locator('.ftext').getByRole('button', { name: L.common.copied }).waitFor();
  assert.equal(await app.evaluate(({ clipboard }) => clipboard.readText()), readFileSync(notes, 'utf8'));
  await shot('chat');

  // A pasted screenshot is a file too, no reference record.
  await box.evaluate((el, data) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const clipboardData = new DataTransfer();
    clipboardData.items.add(new File([bytes], 'image.png', { type: 'image/png' }));
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  }, readFileSync(tall).toString('base64'));
  await desk.locator('.staged', { hasText: F.screenshot }).waitFor();
  await kept(desk);
  await box.fill('Yapıştırılan');
  await box.press('Enter');
  await desk.locator('.msg', { hasText: 'Yapıştırılan' }).locator('.pics__item img').waitFor();

  // Dropped anywhere on the channel, it waits above the message box; taken out again, it is not sent.
  await desk.locator('main.chat').evaluate((el) => {
    const dataTransfer = new DataTransfer();
    dataTransfer.items.add(new File(['bir iki'], 'birakilan.txt', { type: 'text/plain' }));
    for (const type of ['dragover', 'drop'])
      el.dispatchEvent(new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true }));
  });
  const dropped = desk.locator('.staged', { hasText: 'birakilan.txt' });
  await dropped.waitFor();
  await kept(desk);
  await dropped.locator('.staged__x').click();
  await dropped.waitFor({ state: 'detached' });

  // The viewer: a tap hides the bar and brings it back; the wheel zooms; the PDF opens in the engine's own viewer.
  await picture.click();
  const bar = desk.locator('.lightbox__bar');
  await desk.locator('.lightbox img').waitFor();
  await shot('viewer');
  await desk.locator('.lightbox .zoom').click();
  await desk.locator('.lightbox.is-bare').waitFor();
  await desk.locator('.lightbox .zoom').click();
  await desk.locator('.lightbox:not(.is-bare)').waitFor();
  await desk.mouse.wheel(0, -300);
  await desk.locator('.zoom[data-zoomed]').waitFor();
  await desk.keyboard.press('Escape');
  await desk.locator('.lightbox').waitFor({ state: 'detached' });
  await msg.locator('.fcard', { hasText: 'sozlesme.pdf' }).locator('.fcard__open').click();
  await desk.locator('.lightbox__pdf').waitFor();
  await desk.waitForTimeout(1500);
  await shot('pdf');
  await bar.getByRole('button', { name: L.common.close }).click();

  // The depot, right under the overview: everything on one wall, found by name and type.
  await desk.getByRole('button', { name: L.shell.depot, exact: true }).click();
  await desk.locator('.dtile').nth(4).waitFor();
  assert.equal(await desk.locator('.dtile').count(), 5);
  await desk.locator('.depot input[type=file]').setInputFiles([tall]);
  await desk.locator('.dtile', { hasText: 'karakter.png' }).waitFor();
  await desk.locator('.dtile', { hasText: 'karakter.png' }).locator('img').waitFor();
  await shot('depot');
  await size(960, 800);
  await shot('depot-960');
  await size(1440, 900);
  await desk.getByRole('textbox', { name: F.search }).fill('sozles');
  await desk.locator('.dtile', { hasText: 'manzara' }).waitFor({ state: 'detached' });
  assert.equal(await desk.locator('.dtile').count(), 1);
  await desk.getByRole('textbox', { name: F.search }).fill('');
  await desk.locator('.l-seg__opt', { hasText: F.filters.image }).click();
  await desk.locator('.dtile', { hasText: 'sozles' }).waitFor({ state: 'detached' });
  assert.equal(await desk.locator('.dtile').count(), 3);
  await desk.locator('.l-seg__opt', { hasText: F.filters.all }).click();

  // The settings behind the page's button: another place for downloads, then the same file twice.
  await desk.getByRole('button', { name: F.settings }).click();
  const prefs = desk.getByRole('dialog', { name: L.settings.title });
  await prefs.getByRole('heading', { name: F.storage.folder }).waitFor();
  await app.evaluate(({ dialog }, dir) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] });
  }, saves);
  await prefs.getByRole('button', { name: L.common.change }).nth(1).click();
  await prefs.locator('.folder__path', { hasText: saves.split(/[\\/]/).at(-1) }).waitFor();
  await shot('settings');
  await desk.keyboard.press('Escape');
  await prefs.waitFor({ state: 'detached' });
  const tile = desk.locator('.dtile', { hasText: 'manzara.png' });
  for (let i = 0; i < 2; i++) {
    await tile.hover();
    await tile.getByRole('button', { name: /^İndir/ }).click();
    await desk.waitForTimeout(500);
  }
  const saved = readdirSync(saves);
  assert.ok(saved.length >= 1);
  for (const name of saved) assert.equal(sha(readFileSync(join(saves, name))), sha(readFileSync(wide)));

  // Off the list, still on the disk.
  const gone = desk.locator('.dtile', { hasText: 'ejderha.blend' });
  await gone.hover();
  await gone.getByRole('button', { name: F.remove }).click();
  await shot('remove');
  await desk.locator('.l-dialog').getByRole('button', { name: F.remove }).click();
  await gone.waitFor({ state: 'detached' });
  const disk = readdirSync(home, { recursive: true }).map(String);
  assert.ok(disk.some((p) => p.endsWith('ejderha.blend') && existsSync(join(home, p))));

  // The phone.
  await desk.keyboard.press('Control+Comma');
  await prefs.getByRole('button', { name: L.settings.tabs.phone }).click();
  await prefs.getByRole('switch', { name: L.phone.on }).click();
  await prefs.getByRole('button', { name: L.phone.add }).click();
  const link = await prefs.locator('.phone__url').innerText();
  await desk.keyboard.press('Escape');
  const before = app.windows().length;
  await app.evaluate(({ BrowserWindow }, url) => {
    const w = new BrowserWindow({ width: 390, height: 844, webPreferences: { partition: 'persist:f', sandbox: true } });
    void w.loadURL(url);
  }, link);
  for (let i = 0; i < 100 && app.windows().length === before; i++) await new Promise((r) => setTimeout(r, 100));
  const p = app.windows().at(-1);
  p.on('pageerror', (e) => errors.push(`phone: ${e}`));
  const session = await p.context().newCDPSession(p);
  await p.getByRole('navigation', { name: L.phone.bar }).waitFor();
  const metrics = { width: 390, height: 844, deviceScaleFactor: 2, mobile: true };
  await session.send('Emulation.setDeviceMetricsOverride', metrics);
  await session.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await p.reload();
  const pshot = async (name) => {
    await p.waitForTimeout(500);
    const data = await p.screenshot({ timeout: 10_000 }).catch(() => undefined);
    if (data) writeFileSync(join(shots, `files-phone-${name}.png`), data);
  };
  await p.getByRole('button', { name: L.shell.channels }).click();
  await p.getByRole('button', { name: /^genel/ }).click();
  const seen = p.locator('.msg .fpics--one img').first();
  await seen.waitFor();
  assert.deepEqual(await loaded(seen), [1600, 900]);
  await seen.scrollIntoViewIfNeeded();
  await pshot('chat');
  await seen.click();
  await p.locator('.lightbox img').waitFor();
  await pshot('viewer');
  // Tapping the picture clears the buttons off it, tapping again brings them back.
  await p.locator('.lightbox .zoom').click();
  await p.locator('.lightbox.is-bare').waitFor();
  await pshot('viewer-bare');
  await p.locator('.lightbox .zoom').click();
  const phoneFile = join(saves, 'phone.png');
  await app.evaluate(({ session }, path) => {
    session.fromPartition('persist:f').once('will-download', (_e, item) => {
      item.setSavePath(path);
      item.once('done', (_x, state) => {
        globalThis.phoneDownload = `${state} ${item.getFilename()}`;
      });
    });
  }, phoneFile);
  await p
    .locator('.lightbox__bar')
    .getByRole('button', { name: /^İndir/ })
    .click();
  let done;
  for (let i = 0; i < 60 && !done; i++) {
    await p.waitForTimeout(100);
    done = await app.evaluate(() => globalThis.phoneDownload);
  }
  assert.equal(done, 'completed manzara.png');
  assert.equal(sha(readFileSync(phoneFile)), sha(readFileSync(wide)));
  await p.locator('.lightbox__close').click();

  // A photo from the phone shows on the computer.
  await p.locator('.composer input[type=file]').setInputFiles([tall]);
  await p.locator('.staged').waitFor();
  await kept(p);
  await p.locator('#composer').fill('Telefondan');
  await p.locator('.composer__send').click();
  await desk.getByRole('button', { name: /^genel/ }).click();
  const sent = desk.locator('.msg', { hasText: 'Telefondan' }).locator('.pics__item img');
  await sent.waitFor({ timeout: 15_000 });
  assert.deepEqual(await loaded(sent), [700, 1100]);
  await p.getByRole('button', { name: L.shell.channels }).click();
  await p.getByRole('button', { name: L.shell.depot, exact: true }).click();
  await p.locator('.dtile img').first().waitFor();
  await pshot('depot');
  const over = await p.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(over <= 390, `the depot fits a phone: ${over}`);

  assert.deepEqual(errors, []);
  console.log('files e2e ok');
} catch (err) {
  await shot('failed').catch(() => {});
  console.error('page errors:', errors);
  throw err;
} finally {
  await app.close().catch(() => {});
  for (const dir of [home, src, saves]) rmSync(dir, { recursive: true, force: true });
}
