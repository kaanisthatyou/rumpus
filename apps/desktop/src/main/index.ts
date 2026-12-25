import { existsSync, renameSync, rmdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BRAND, CARD_MAX_BYTES } from '@rumpus/protocol';
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  globalShortcut,
  type IpcMainInvokeEvent,
  ipcMain,
  Menu,
  MessageChannelMain,
  Notification,
  nativeImage,
  screen,
  session,
  shell,
  Tray,
  type UtilityProcess,
  utilityProcess,
} from 'electron';
import type { BackgroundSettings, ReportToast, UpdateState } from '../shared/bridge.js';
import { Identity } from './identity.js';
import { openFileLink } from './links.js';
import { errorCode, Providers } from './providers.js';
import { attachSecrets } from './secrets.js';
import { Updater } from './updater.js';
import { loadWindowState, trackWindowState } from './window-state.js';

// RUMPUS_HOME gives a separate app folder (tests, a second instance next to the normal one).
if (process.env.RUMPUS_HOME) app.setPath('userData', process.env.RUMPUS_HOME);
else adoptFormerData();

/**
 * The app's folder is named after the product. After a rename, the folder of a former name (the latest one that
 * holds settings) is moved to the new one, once and before anything opens it: settings, workspaces, sealed keys
 * (their key travels in `Local State`). A folder that cannot be moved (another copy of the app holds it) is used
 * where it is.
 */
function adoptFormerData(): void {
  const now = app.getPath('userData');
  if (existsSync(join(now, 'settings.json'))) return;
  const former = BRAND.formers
    .map((f) => join(dirname(now), f.name))
    .find((dir) => existsSync(join(dir, 'settings.json')));
  if (!former) return;
  try {
    if (existsSync(now)) rmdirSync(now); // only an empty folder goes; anything else throws and the old one is used
    renameSync(former, now);
  } catch {
    app.setPath('userData', former);
  }
}
// Windows takes the name and icon of notifications and the taskbar button from the Start menu shortcut with this
// id, and Electron writes one ("Electron") for a development run. That run has an id of its own, or its shortcut
// would stand in for the installed app's.
app.setAppUserModelId(app.isPackaged ? BRAND.appId : `${BRAND.appId}.dev`);

const here = import.meta.dirname;
const appDir = app.getPath('userData');
// The development server's address counts only in a development run: an installed app loads its own files,
// whatever the environment says.
const devUrl = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL;
/** The one page the app loads (the quick-entry window is the same file with a hash). */
const pageUrl = pathToFileURL(join(here, '../renderer/index.html')).href;

let win: BrowserWindow | undefined;
/**
 * The island (Ctrl Alt Space), made the first time it is asked for: quick entry as a see-through layer over the
 * whole screen. Clicks pass through it to the desktop except over its text box and bubbles.
 */
let quick: BrowserWindow | undefined;
/** The global key that opens it, as an Electron accelerator; the person can change it in Settings. */
let quickKey: string | undefined;
/** The same key as Rumpus writes it (`Ctrl+Alt+Space`), for the page; undefined while another app holds it. */
let quickCombo: string | undefined;
/**
 * The report toast (PLAN.md 5.21): Bub over the lower right corner of the screen when a report arrives, made the
 * first time one does. It never takes the keyboard; clicks pass through it except over Bub and the card.
 */
let toast: BrowserWindow | undefined;
/** What the toast shows (its page asks for it once it is up, in case it came before the page listened). */
let toastLast: ReportToast | undefined;
const TOAST = { width: 420, height: 190 };
/** The text size as a zoom factor; Chromium shares it between windows of one origin, so both follow it. */
let zoom = 1;
const TITLE_BAR_HEIGHT = 36;

function applyZoom(): void {
  if (win && !win.isDestroyed()) {
    win.webContents.setZoomFactor(zoom);
    if (process.platform !== 'darwin') win.setTitleBarOverlay({ height: Math.round(TITLE_BAR_HEIGHT * zoom) });
  }
  if (quick && !quick.isDestroyed()) quick.webContents.setZoomFactor(zoom);
}

/** A report toast from the page, held to what it may say: short strings, small numbers, known looks. */
function cleanToast(raw: unknown): ReportToast | undefined {
  const t = (raw ?? {}) as Record<string, unknown>;
  const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
  const num = (v: unknown) => (Number.isInteger(v) ? Math.max(0, Math.min(99, v as number)) : 0);
  const look = (t.look ?? {}) as Record<string, unknown>;
  const labels = (t.labels ?? {}) as Record<string, unknown>;
  const id = str(t.id, 64);
  if (!id) return undefined;
  return {
    id,
    title: str(t.title, 160),
    by: str(t.by, 60),
    code: str(t.code, 8),
    count: Math.max(1, num(t.count)),
    decisions: num(t.decisions),
    look: {
      theme: look.theme === 'light' ? 'light' : 'dark',
      accent: /^[a-z]{2,12}$/.test(String(look.accent)) ? String(look.accent) : 'lime',
      motion: /^[a-z]{2,12}$/.test(String(look.motion)) ? String(look.motion) : 'full',
    },
    labels: {
      kind: str(labels.kind, 40),
      open: str(labels.open, 40),
      close: str(labels.close, 40),
      more: str(labels.more, 40),
      decisions: str(labels.decisions, 60),
    },
  };
}

/** The lower right corner of the screen the main window is on (or the pointer, while it is hidden). */
function toastBounds(): Electron.Rectangle {
  const visible = win && !win.isDestroyed() && win.isVisible() && !win.isMinimized();
  const display = visible
    ? screen.getDisplayMatching(win?.getBounds() ?? screen.getPrimaryDisplay().bounds)
    : screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const area = display.workArea;
  const width = Math.round(TOAST.width * zoom);
  const height = Math.round(TOAST.height * zoom);
  return { x: area.x + area.width - width - 8, y: area.y + area.height - height - 8, width, height };
}

function createToastWindow(): BrowserWindow {
  const t = new BrowserWindow({
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    focusable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    title: BRAND.name,
    ...toastBounds(),
    webPreferences: {
      preload: join(here, '../preload/index.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  t.setAlwaysOnTop(true, 'pop-up-menu');
  t.setIgnoreMouseEvents(true, { forward: true });
  t.webContents.on('did-finish-load', () => {
    t.webContents.setZoomFactor(zoom);
    if (!toastLast) return;
    t.setBounds(toastBounds());
    t.showInactive();
  });
  t.on('closed', () => {
    toast = undefined;
  });
  if (devUrl) void t.loadURL(`${devUrl}#toast`);
  else void t.loadFile(join(here, '../renderer/index.html'), { hash: 'toast' });
  return t;
}

function showToast(next: ReportToast): void {
  toastLast = next;
  const t = toast ?? createToastWindow();
  toast = t;
  if (t.webContents.isLoading()) return;
  t.setBounds(toastBounds());
  t.webContents.send('toast:data', next);
  t.showInactive();
}

/** Rumpus's combo (`Ctrl+Alt+Space`, `Ctrl+Shift+ArrowUp`) as an Electron accelerator. */
function accelerator(combo: string): string {
  return combo
    .split('+')
    .map((p) => (p === 'Ctrl' ? 'Control' : p.startsWith('Arrow') ? p.slice(5) : p))
    .join('+');
}

/** Registers the quick-entry key; when it cannot be had, the old one stays. */
function setQuickKey(combo: string): boolean {
  const next = accelerator(combo);
  if (next === quickKey) return true;
  try {
    if (!globalShortcut.register(next, toggleQuick)) return false;
  } catch {
    return false;
  }
  if (quickKey) globalShortcut.unregister(quickKey);
  quickKey = next;
  quickCombo = combo;
  win?.webContents.send('quick:key', combo);
  return true;
}
/**
 * An invite link (`rumpus://join/<code>`) this app was opened with: from the command line on Windows and Linux
 * (also a second copy's, which hands it over and quits), from `open-url` on macOS. Only the link's own shape gets
 * through; the page reads it as a pasted invite code and nothing is joined without the person.
 */
const JOIN_LINK = new RegExp(`^${BRAND.slug}://join/[\\w.-]{10,4000}/?$`, 'i');
let pendingLink: string | undefined;

function takeLink(args: readonly string[]): void {
  const link = args.find((a) => JOIN_LINK.test(a));
  if (!link) return;
  pendingLink = link;
  if (win && !win.isDestroyed()) win.webContents.send('link:join', link);
}

let core: UtilityProcess | undefined;
let quitting = false;
let coreRestarts = 0;
const updater = new Updater();
let providers: Providers | undefined;
let identity: Identity | undefined;
/** Running without a window (Settings → General); the page sends it, with the tray's words, once it has settings. */
let background: BackgroundSettings | undefined;
let tray: Tray | undefined;
/** Started with the system: the window waits in the tray until it is asked for. */
const startHidden = process.argv.includes('--hidden');

function showWindow(): void {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function trayIcon(): Electron.NativeImage {
  // Windows draws an .ico at the tray's own size; elsewhere a PNG made small.
  const name = process.platform === 'win32' ? 'icon.ico' : 'icon.png';
  const file = app.isPackaged ? join(process.resourcesPath, name) : join(here, '../../build', name);
  const image = nativeImage.createFromPath(file);
  return process.platform === 'win32' || image.isEmpty() ? image : image.resize({ width: 22, height: 22 });
}

function applyBackground(): void {
  const b = background;
  if (!b) return;
  if (b.tray) {
    if (!tray) {
      tray = new Tray(trayIcon());
      tray.on('click', showWindow);
    }
    tray.setToolTip(b.labels.tip);
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: b.labels.open, click: showWindow },
        { type: 'separator' },
        { label: b.labels.quit, click: () => app.quit() },
      ]),
    );
  } else {
    tray?.destroy();
    tray = undefined;
    // Nothing would bring a hidden window back.
    if (win && !win.isDestroyed() && !win.isVisible()) showWindow();
  }
  // Only the installed app registers itself with the system; a development run or a test leaves it alone.
  if (app.isPackaged && !process.env.RUMPUS_HOME)
    app.setLoginItemSettings({ openAtLogin: b.startAtLogin, args: ['--hidden'] });
}

/** Closing the window while the tray is on hides it; the first time, a notification says where the app went. */
function hideToTray(event: Electron.Event): void {
  if (quitting || !background?.tray || !tray || !win) return;
  event.preventDefault();
  win.hide();
  const told = join(appDir, 'tray-told');
  if (existsSync(told) || !background.labels.hidden || !Notification.isSupported()) return;
  try {
    writeFileSync(told, '');
  } catch {
    return;
  }
  new Notification({ title: BRAND.name, body: background.labels.hidden, silent: true }).show();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    takeLink(argv);
    showWindow();
  });
  app.whenReady().then(start);
}

function desktopDir(): string {
  try {
    return app.getPath('desktop');
  } catch {
    return '';
  }
}

function startCore(): void {
  core = utilityProcess.fork(join(here, 'core.js'), [], {
    serviceName: `${BRAND.name} core`,
    env: {
      ...process.env,
      RUMPUS_APP_DIR: appDir,
      RUMPUS_LOCALE: process.env.RUMPUS_LANG ?? app.getLocale(),
      // Where agents work when no folder is picked: the desktop as the system knows it (tests give their own).
      RUMPUS_DESKTOP_DIR: process.env.RUMPUS_DESKTOP_DIR ?? desktopDir(),
      // Files are kept where downloads are; a separate app folder (tests) keeps its own.
      ...(process.env.RUMPUS_HOME ? {} : { RUMPUS_FILES_DIR: join(app.getPath('downloads'), BRAND.name) }),
      // The built UI, for paired phones (in development the page comes from Vite instead).
      ...(devUrl ? {} : { RUMPUS_WEB_DIR: join(here, '../renderer') }),
    },
  });
  providers?.attach(core);
  identity?.attach(core);
  attachSecrets(core);
  core.on('exit', () => {
    core = undefined;
    if (quitting || coreRestarts > 5) return;
    coreRestarts += 1;
    setTimeout(() => {
      startCore();
      if (win && !win.isDestroyed()) connect(win);
      if (quick && !quick.isDestroyed()) connect(quick);
    }, 500 * coreRestarts);
  });
}

/** Gives the page its own channel to the core; called again after every reload. */
function connect(target: BrowserWindow): void {
  if (!core) return;
  const { port1, port2 } = new MessageChannelMain();
  core.postMessage({ type: 'connect' }, [port1]);
  target.webContents.postMessage('rumpus:port', null, [port2]);
}

/** The bridge answers the app's own page in its top frame, not any file that happens to be open in a window. */
function isOwnPage(event: IpcMainInvokeEvent): boolean {
  const frame = event.senderFrame;
  if (!frame || frame.parent) return false;
  const url = frame.url.split(/[?#]/)[0] ?? '';
  return devUrl ? frame.url.startsWith(devUrl) : url === pageUrl;
}

function handle<T>(channel: string, fn: (event: IpcMainInvokeEvent, ...args: unknown[]) => T): void {
  ipcMain.handle(channel, (event, ...args) => {
    if (!isOwnPage(event)) throw new Error('refused');
    return fn(event, ...args);
  });
}

function registerIpc(): void {
  handle('shell:pickFolder', async () => {
    if (!win) return null;
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] });
    return r.canceled ? null : (r.filePaths[0] ?? null);
  });
  // A file the page made (an agent card, PLAN.md 5.28), written where the person picks: PNG or JSON only.
  handle('shell:saveFile', async (_e, name, data) => {
    if (!win || typeof name !== 'string' || !(data instanceof Uint8Array) || data.length > CARD_MAX_BYTES) return false;
    const ext = /\.(png|json)$/i.exec(name)?.[1]?.toLowerCase();
    if (!ext) return false;
    // Characters a file name cannot hold become dashes (control characters too).
    const base = [...name]
      .map((c) => (c.charCodeAt(0) < 32 || '\\/:*?"<>|'.includes(c) ? '-' : c))
      .join('')
      .slice(-80);
    const r = await dialog.showSaveDialog(win, {
      defaultPath: join(app.getPath('downloads'), base),
      filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
    });
    if (r.canceled || !r.filePath) return false;
    writeFileSync(r.filePath, data);
    return true;
  });
  handle('shell:openExternal', async (_e, url) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) await shell.openExternal(url);
  });
  handle('shell:openFile', (_e, url) => openFileLink(url, shell));
  handle('shell:openFolder', async (_e, path) => {
    // Folders only: a file path could start a program.
    if (typeof path === 'string' && statSync(path, { throwIfNoEntry: false })?.isDirectory())
      await shell.openPath(path);
  });
  handle('shell:showInFolder', (_e, path) => {
    if (typeof path === 'string' && statSync(path, { throwIfNoEntry: false })?.isFile()) shell.showItemInFolder(path);
  });
  handle('shell:copy', (_e, text) => {
    if (typeof text === 'string') clipboard.writeText(text);
  });
  handle('shell:appInfo', () => ({ version: app.getVersion(), platform: process.platform, packaged: app.isPackaged }));
  handle('shell:setTitleBar', (_e, colors) => {
    const c = colors as { background?: unknown; symbols?: unknown };
    if (!win || typeof c?.background !== 'string' || typeof c.symbols !== 'string') return;
    if (process.platform !== 'darwin') win.setTitleBarOverlay({ color: c.background, symbolColor: c.symbols });
    win.setBackgroundColor(c.background);
  });
  handle('shell:setZoom', (_e, factor) => {
    if (typeof factor !== 'number' || !(factor >= 0.8 && factor <= 1.3) || factor === zoom) return;
    zoom = factor;
    applyZoom();
  });
  // The taskbar says what this computer's agents are doing while the window is elsewhere: a moving bar while
  // jobs run; while jobs wait for approval a held bar, a badge with their number, and a flash when one is added.
  let waitingBefore = 0;
  handle('shell:setActivity', (event, activity) => {
    if (!win || win.isDestroyed() || event.sender !== win.webContents) return;
    const a = activity as { running?: unknown; waiting?: unknown; badge?: unknown } | undefined;
    const running = Number.isInteger(a?.running) ? Math.max(0, a?.running as number) : 0;
    const waiting = Number.isInteger(a?.waiting) ? Math.max(0, a?.waiting as number) : 0;
    if (waiting > 0) win.setProgressBar(1, { mode: 'paused' });
    else if (running > 0) win.setProgressBar(2, { mode: 'indeterminate' });
    else win.setProgressBar(-1);
    if (process.platform === 'win32') {
      const badge =
        waiting > 0 && typeof a?.badge === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]{1,60000}$/.test(a.badge)
          ? nativeImage.createFromDataURL(a.badge)
          : null;
      win.setOverlayIcon(badge && !badge.isEmpty() ? badge : null, waiting > 0 ? String(waiting) : '');
    } else app.setBadgeCount(waiting);
    if (waiting > waitingBefore && !win.isFocused()) {
      const w = win;
      w.flashFrame(true);
      w.once('focus', () => w.flashFrame(false));
    }
    waitingBefore = waiting;
  });
  handle('shell:setBackground', (event, value) => {
    if (!win || win.isDestroyed() || event.sender !== win.webContents) return;
    const v = value as { tray?: unknown; startAtLogin?: unknown; labels?: Record<string, unknown> } | undefined;
    const word = (x: unknown) => (typeof x === 'string' ? x.slice(0, 200) : '');
    if (typeof v?.tray !== 'boolean' || typeof v.startAtLogin !== 'boolean' || typeof v.labels !== 'object') return;
    const l = v.labels ?? {};
    background = {
      tray: v.tray,
      startAtLogin: v.startAtLogin,
      labels: {
        tip: word(l.tip) || BRAND.name,
        open: word(l.open) || BRAND.name,
        quit: word(l.quit) || 'Quit',
        hidden: word(l.hidden),
      },
    };
    applyBackground();
  });
  handle('shell:notify', (_e, title, body, silent) => {
    if (typeof title !== 'string' || typeof body !== 'string' || !Notification.isSupported()) return;
    const n = new Notification({ title: title.slice(0, 120), body: body.slice(0, 300), silent: silent === true });
    n.on('click', () => {
      if (!win) return;
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    });
    n.show();
  });
  // Providers: a refusal travels as its error code in the message.
  const guarded =
    <A extends unknown[], T>(fn: (...args: A) => T | Promise<T>) =>
    async (_e: IpcMainInvokeEvent, ...args: unknown[]) => {
      try {
        return await fn(...(args as A));
      } catch (e) {
        throw new Error(errorCode(e));
      }
    };
  handle(
    'providers:state',
    guarded(() => providers?.state()),
  );
  handle(
    'providers:save',
    guarded((input: unknown) => providers?.save(input)),
  );
  handle(
    'providers:remove',
    guarded((id: unknown) => providers?.remove(id)),
  );
  handle(
    'providers:removeKey',
    guarded((id: unknown, keyId: unknown) => providers?.removeKey(id, keyId)),
  );
  handle(
    'providers:models',
    guarded((id: unknown) => providers?.models(id)),
  );
  handle('link:pending', () => {
    const link = pendingLink ?? null;
    pendingLink = undefined;
    return link;
  });
  handle('toast:show', (event, raw) => {
    if (!win || win.isDestroyed() || event.sender !== win.webContents) return;
    const next = cleanToast(raw);
    if (next) showToast(next);
  });
  handle('toast:open', (event, id) => {
    if (!toast || event.sender !== toast.webContents || typeof id !== 'string') return;
    toast.hide();
    showWindow();
    win?.webContents.send('toast:open', id.slice(0, 64));
  });
  handle('toast:pending', (event) => (toast && event.sender === toast.webContents ? (toastLast ?? null) : null));
  handle('toast:hide', (event) => {
    if (toast && event.sender === toast.webContents) toast.hide();
  });
  handle('toast:solid', (event, solid) => {
    if (!toast || toast.isDestroyed() || event.sender !== toast.webContents) return;
    toast.setIgnoreMouseEvents(solid !== true, { forward: true });
  });
  handle('quick:hide', () => quick?.hide());
  // The page says when the pointer is over something of its own (the text box, a bubble): only then does the
  // island take the mouse; everywhere else clicks reach the desktop and the windows under it.
  handle('quick:solid', (event, solid) => {
    if (!quick || quick.isDestroyed() || event.sender !== quick.webContents) return;
    quick.setIgnoreMouseEvents(solid !== true, { forward: true });
  });
  handle('quick:openApp', () => showWindow());
  handle('quick:open', () => toggleQuick());
  handle('quick:setKey', (_e, combo) => (typeof combo === 'string' && combo.length < 40 ? setQuickKey(combo) : false));
  handle('quick:key', () => quickCombo ?? null);
  handle('update:state', () => updater.get());
  handle('update:check', () => updater.check());
  handle('update:install', () => updater.install());
  updater.onChange((state: UpdateState) => {
    if (win && !win.isDestroyed()) win.webContents.send('update:changed', state);
  });
}

function hardenSessions(): void {
  // Nothing in Rumpus needs camera, location or notifications from the page yet; the microphone comes with voice.
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) =>
    callback(permission === 'clipboard-sanitized-write'),
  );
  app.on('web-contents-created', (_e, contents) => {
    contents.setWindowOpenHandler(({ url }) => {
      if (/^https:\/\//.test(url)) void shell.openExternal(url);
      return { action: 'deny' };
    });
    contents.on('will-navigate', (event, url) => {
      if (url !== contents.getURL()) event.preventDefault();
    });
  });
}

function createWindow(): BrowserWindow {
  const state = loadWindowState(appDir);
  const w = new BrowserWindow({
    ...state,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: BRAND.name,
    backgroundColor: '#0a0b0d',
    titleBarStyle: 'hidden',
    ...(process.platform !== 'darwin'
      ? { titleBarOverlay: { color: '#08090a', symbolColor: '#969ca7', height: 36 } }
      : {}),
    webPreferences: {
      preload: join(here, '../preload/index.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      // The engine's own PDF viewer, for files sent in a chat (PLAN.md 5.32); no other plugin exists in Electron.
      plugins: true,
    },
  });
  // Maximizing shows a hidden window: one started with the system is maximized when it is first shown.
  if (state.maximized) {
    if (startHidden) w.once('show', () => w.maximize());
    else w.maximize();
  }
  trackWindowState(w, appDir);
  // Started with the system and the tray on: the window stays hidden until the tray icon is clicked. If the page
  // never says how it runs in the background (it failed to load), nothing could bring it back: it is shown.
  w.once('ready-to-show', () => {
    if (!startHidden) w.show();
  });
  if (startHidden) setTimeout(() => !background?.tray && showWindow(), 20_000).unref?.();
  w.webContents.on('did-finish-load', () => connect(w));
  if (devUrl) void w.loadURL(devUrl);
  else void w.loadFile(join(here, '../renderer/index.html'));
  return w;
}

function createQuickWindow(): BrowserWindow {
  const q = new BrowserWindow({
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    title: BRAND.name,
    webPreferences: {
      preload: join(here, '../preload/index.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  q.setIgnoreMouseEvents(true, { forward: true });
  q.webContents.on('did-finish-load', () => {
    q.webContents.setZoomFactor(zoom);
    connect(q);
  });
  q.on('closed', () => {
    quick = undefined;
  });
  if (devUrl) void q.loadURL(`${devUrl}#quick`);
  else void q.loadFile(join(here, '../renderer/index.html'), { hash: 'quick' });
  return q;
}

/**
 * The key brings the island up over the screen the pointer is on, with its text box ready; pressed again while
 * the island has the keyboard, it puts it away. Losing focus leaves it in place: answers keep arriving on it.
 */
function toggleQuick(): void {
  if (quick?.isVisible() && quick.isFocused()) {
    quick.hide();
    return;
  }
  const q = quick ?? createQuickWindow();
  quick = q;
  if (!q.isVisible()) q.setBounds(screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea);
  const show = () => {
    q.show();
    q.focus();
  };
  if (q.webContents.isLoading()) q.once('ready-to-show', show);
  else show();
}

function start(): void {
  // Invite links open the installed app; a development run, or one with its own folder (a test, a second copy
  // next to the installed one), leaves the system's handlers alone.
  if (app.isPackaged && !process.env.RUMPUS_HOME) app.setAsDefaultProtocolClient(BRAND.slug);
  takeLink(process.argv);
  app.on('open-url', (event, url) => {
    event.preventDefault();
    takeLink([url]);
  });
  providers = new Providers(appDir);
  identity = new Identity(appDir);
  providers.onChange((state) => {
    if (win && !win.isDestroyed()) win.webContents.send('providers:changed', state);
  });
  hardenSessions();
  registerIpc();
  startCore();
  win = createWindow();
  win.on('close', hideToTray);
  // The page counts what arrives while the window is in the tray as unread, even in the channel it shows.
  win.on('hide', () => win?.webContents.send('window:shown', false));
  win.on('show', () => win?.webContents.send('window:shown', true));
  win.on('closed', () => {
    win = undefined;
    quick?.destroy();
    toast?.destroy();
  });
  // Never Ctrl Space (editors use it); when another app holds the key, quick entry stays in the palette.
  setQuickKey('Ctrl+Alt+Space');
  updater.start();
}

app.on('will-quit', () => globalShortcut.unregisterAll());

app.on('before-quit', () => {
  quitting = true;
  core?.kill();
});

app.on('activate', showWindow);

app.on('window-all-closed', () => {
  app.quit();
});
