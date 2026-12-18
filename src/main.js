const { app, BrowserWindow, ipcMain, dialog, globalShortcut, Tray, Menu, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');
const { readMeta } = require('./meta');

const EXTS = new Set(['.mp3', '.flac', '.wav', '.ogg', '.oga', '.m4a', '.aac', '.opus', '.weba']);
const ICON_PATH = path.join(__dirname, '..', 'build', 'icon.png');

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
let isQuitting = false;
let playing = false;
let trayLabel = 'VibeWin';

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

function updateTray() {
  if (!tray) return;
  tray.setToolTip(trayLabel);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: playing ? '⏸ Pause' : '▶ Play', click: () => sendCommand('play-pause') },
    { label: '⏭ Next', click: () => sendCommand('next') },
    { label: '⏮ Previous', click: () => sendCommand('previous') },
    { type: 'separator' },
    { label: 'Show VibeWin', click: showWindow },
    { type: 'separator' },
    { label: 'Quit', click: () => { isQuitting = true; app.quit(); } },
  ]));
}

function createTray() {
  const img = nativeImage.createFromPath(ICON_PATH);
  tray = new Tray(img);
  updateTray();
  tray.on('click', showWindow);
  tray.on('double-click', showWindow);
}

function registerMediaKeys() {
  const binds = [
    ['MediaPlayPause', 'play-pause'],
    ['MediaNextTrack', 'next'],
    ['MediaPreviousTrack', 'previous'],
    ['MediaStop', 'stop'],
  ];
  for (const [accel, cmd] of binds) {
    const ok = globalShortcut.register(accel, () => sendCommand(cmd));
    if (!ok) console.warn(`VibeWin: could not register media key ${accel} (already taken by another app?)`);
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
    },
  });
  mainWindow.on('enter-full-screen', () => mainWindow.webContents.send('fullscreen-changed', true));
  mainWindow.on('leave-full-screen', () => mainWindow.webContents.send('fullscreen-changed', false));
  mainWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      mainWindow.hide();
    }
  });
  mainWindow.loadFile(path.join(__dirname, 'index.html'));
}

app.whenReady().then(() => {
  createWindow();
  createTray();
  registerMediaKeys();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => { isQuitting = true; });
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => {
  // Keep the app alive in the system tray so playback can continue.
  // Quit explicitly from the tray menu.
});
