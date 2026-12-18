const { app, BrowserWindow, ipcMain, dialog, globalShortcut, Tray, Menu, nativeImage, shell } = require('electron');
const fs = require('fs');
const path = require('path');
const { readMeta } = require('./meta');

// ---- Settings (tiny JSON file in the user-data folder) ----
const settings = { legacyMediaKeys: false };
function settingsPath() { return path.join(app.getPath('userData'), 'settings.json'); }
function loadSettings() {
  try {
    const o = JSON.parse(fs.readFileSync(settingsPath(), 'utf8'));
    settings.legacyMediaKeys = Boolean(o && o.legacyMediaKeys);
  } catch { /* first run or unreadable: defaults */ }
}
function saveSettings() {
  try { fs.writeFileSync(settingsPath(), JSON.stringify(settings)); } catch {}
}
loadSettings();

// Media keys + the Windows "now playing" card come from the system media controls (Media Session API).
// "Legacy" mode instead hands the keys to our own global shortcuts: it needs Chromium's built-in
// handling switched off, which can only be decided at startup.
if (settings.legacyMediaKeys) {
  app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling,MediaSessionService');
} else {
  app.commandLine.appendSwitch('enable-features', 'HardwareMediaKeyHandling,MediaSessionService');
}
// Let media keys / the overlay start playback before the first click in the window.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.setAppUserModelId('io.github.samin-yasir-mridul.vibewin'); // keep in sync with build.appId in package.json

// Only one copy may run. A second copy would not get the media keys and would leave a ghost
// instance (and a second tray icon) running in the background.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) app.exit(0);

const EXTS = new Set(['.mp3', '.flac', '.wav', '.ogg', '.oga', '.m4a', '.aac', '.opus', '.weba']);
const BUILD_DIR = path.join(__dirname, '..', 'build');
const ICON_PATH = path.join(BUILD_DIR, 'icon.png');

function scan(p, out) {
  let st;
  try { st = fs.statSync(p); } catch { return; }
  if (st.isDirectory()) {
    let names = [];
    try { names = fs.readdirSync(p); } catch { return; }
    names.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    for (const n of names) scan(path.join(p, n), out);
  } else if (EXTS.has(path.extname(p).toLowerCase())) {
    out.push({ path: p, name: path.basename(p, path.extname(p)) });
  }
}

ipcMain.handle('expand-paths', (_e, paths) => {
  const out = [];
  for (const p of paths) scan(p, out);
  return out;
});

ipcMain.handle('open-dialog', async (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showOpenDialog(win, {
    properties: ['openFile', 'openDirectory', 'multiSelections'],
    filters: [{ name: 'Audio', extensions: [...EXTS].map((x) => x.slice(1)) }],
  });
  if (r.canceled) return [];
  const out = [];
  for (const p of r.filePaths) scan(p, out);
  return out;
});

ipcMain.handle('read-file', async (_e, p) => {
  const buf = await fs.promises.readFile(p);
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
});

ipcMain.handle('read-meta', (_e, p, withCover) => readMeta(p, !!withCover));

ipcMain.handle('set-fullscreen', (e, flag) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (win) win.setFullScreen(Boolean(flag));
});

// ---- System tray + global media keys ----
let mainWindow = null;
let tray = null;
let trayOk = false;
let isQuitting = false;
let playing = false;
let trayLabel = 'VibeWin';
let keyStatus = { ok: 0, failed: [] };
let balloonShown = false;
let logFile = null;

function log(msg) {
  if (!logFile) return;
  try { fs.appendFileSync(logFile, `${new Date().toISOString()} ${msg}\n`); } catch {}
}

function initLog() {
  try {
    logFile = path.join(app.getPath('userData'), 'media-debug.log');
    if (fs.existsSync(logFile) && fs.statSync(logFile).size > 100 * 1024) fs.writeFileSync(logFile, '');
    log(`--- start (electron ${process.versions.electron}, ${process.platform}) ---`);
  } catch { logFile = null; }
}

function getWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) return mainWindow;
  const [win] = BrowserWindow.getAllWindows();
  mainWindow = win || null;
  return mainWindow;
}

function sendCommand(cmd) {
  const win = getWindow();
  if (win) win.webContents.send('media-command', cmd);
}

function showWindow() {
  const win = getWindow();
  if (!win) { createWindow(); return; }
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function keyStatusLabel() {
  if (keyStatus.failed.length === 0) return 'Media keys: active';
  if (keyStatus.ok === 0) return 'Media keys: unavailable (another app is using them)';
  return `Media keys: ${keyStatus.failed.length} unavailable (another app is using them)`;
}

function updateTray() {
  if (!tray) return;
  tray.setToolTip(trayLabel.slice(0, 120)); // Windows limits tooltips to 127 characters
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: playing ? '⏸ Pause' : '▶ Play', click: () => sendCommand('play-pause') },
    { label: '⏭ Next', click: () => sendCommand('next') },
    { label: '⏮ Previous', click: () => sendCommand('previous') },
    { type: 'separator' },
    { label: 'Show VibeWin', click: showWindow },
    { type: 'separator' },
    ...(settings.legacyMediaKeys ? [{ label: keyStatusLabel(), enabled: false }] : []),
    {
      label: 'Legacy media keys (try if the keyboard keys do nothing)',
      type: 'checkbox',
      checked: settings.legacyMediaKeys,
      click: (item) => toggleLegacyKeys(item.checked),
    },
    { label: 'Open diagnostics log', enabled: Boolean(logFile), click: () => { if (logFile) shell.showItemInFolder(logFile); } },
    { type: 'separator' },
    { label: 'Quit', click: () => { isQuitting = true; app.quit(); } },
  ]));
}

// Small multi-resolution icon: a 1024px image can render blank in the Windows tray.
function buildTrayImage() {
  const sizes = [[16, 1], [24, 1.5], [32, 2], [48, 3]];
  let img = null;
  for (const [px, scale] of sizes) {
    let buf;
    try { buf = fs.readFileSync(path.join(BUILD_DIR, `tray-${px}.png`)); } catch { continue; }
    const dataURL = 'data:image/png;base64,' + buf.toString('base64');
    if (!img) img = nativeImage.createFromBuffer(buf, { scaleFactor: scale });
    else img.addRepresentation({ scaleFactor: scale, dataURL });
  }
  if (!img || img.isEmpty()) {
    img = nativeImage.createFromPath(ICON_PATH);
    if (!img.isEmpty()) img = img.resize({ width: 32, height: 32 });
  }
  return img;
}

function createTray() {
  try {
    tray = new Tray(buildTrayImage());
    trayOk = true;
    updateTray();
    tray.on('click', showWindow);
    tray.on('double-click', showWindow);
    log('tray created');
  } catch (err) {
    tray = null;
    trayOk = false;
    log(`tray FAILED: ${err && err.message}`);
  }
}

const MEDIA_BINDS = [
  ['MediaPlayPause', 'play-pause'],
  ['MediaNextTrack', 'next'],
  ['MediaPreviousTrack', 'previous'],
  ['MediaStop', 'stop'],
];
let keyRetries = 0;
let keyRetryTimer = null;

function toggleLegacyKeys(on) {
  settings.legacyMediaKeys = Boolean(on);
  saveSettings();
  log(`legacy media keys set to ${settings.legacyMediaKeys}`);
  updateTray();
  const win = getWindow();
  dialog.showMessageBox(win || undefined, {
    type: 'info',
    buttons: ['Quit now', 'Later'],
    defaultId: 0,
    cancelId: 1,
    title: 'Restart VibeWin',
    message: 'Restart VibeWin to apply the media key setting.',
    detail: 'Close the app, then open it again.',
  }).then((r) => { if (r.response === 0) { isQuitting = true; app.quit(); } });
}

function registerMediaKeys() {
  if (!settings.legacyMediaKeys) return;
  keyStatus = { ok: 0, failed: [] };
  for (const [accel, cmd] of MEDIA_BINDS) {
    let ok = false;
    try {
      if (globalShortcut.isRegistered(accel)) globalShortcut.unregister(accel);
      ok = globalShortcut.register(accel, () => { log(`key ${accel} -> ${cmd}`); sendCommand(cmd); });
    } catch (err) { log(`register ${accel} threw: ${err && err.message}`); }
    if (ok) keyStatus.ok++; else keyStatus.failed.push(accel);
    log(`register ${accel}: ${ok ? 'ok' : 'FAILED (taken by another app?)'}`);
  }
  updateTray();
  // Another app may release the keys later; retry a few times.
  if (keyStatus.failed.length && keyRetries < 5) {
    keyRetries++;
    clearTimeout(keyRetryTimer);
    keyRetryTimer = setTimeout(registerMediaKeys, 20000);
  }
}

ipcMain.on('playback-state', (_e, state) => {
  if (!state || typeof state !== 'object') return;
  playing = Boolean(state.playing);
  const label = `${state.artist ? state.artist + ' — ' : ''}${state.title || ''}`.trim();
  trayLabel = label ? `VibeWin — ${label}` : 'VibeWin';
  updateTray();
});

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 700,
    minWidth: 740,
    minHeight: 460,
    backgroundColor: '#111317',
    title: 'VibeWin',
    icon: ICON_PATH,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false, // keep playback, auto-advance and tray commands snappy while hidden
    },
  });
  mainWindow.on('enter-full-screen', () => mainWindow.webContents.send('fullscreen-changed', true));
  mainWindow.on('leave-full-screen', () => mainWindow.webContents.send('fullscreen-changed', false));
  mainWindow.on('close', (e) => {
    // Hide to the tray only if the tray icon really exists; otherwise closing quits normally.
    if (!isQuitting && trayOk) {
      e.preventDefault();
      mainWindow.hide();
      if (!balloonShown && process.platform === 'win32' && tray) {
        balloonShown = true;
        try {
          tray.displayBalloon({ title: 'VibeWin is still running', content: 'Music keeps playing. Use the tray icon to control it or quit.' });
        } catch {}
      }
    }
  });
  mainWindow.loadFile(path.join(__dirname, 'index.html'));
}

if (gotLock) {
  app.on('second-instance', () => showWindow());

  app.whenReady().then(() => {
    initLog();
    createWindow();
    createTray();
    registerMediaKeys();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on('before-quit', () => { isQuitting = true; });
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => {
  // Keep the app alive in the system tray so playback can continue.
  // Quit explicitly from the tray menu. Without a tray there is nothing to return to, so quit.
  if (!trayOk) app.quit();
});
