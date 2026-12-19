// Test harness: serves src/ over HTTP, launches headless Chromium, and stubs the small
// `window.vibe` bridge that preload.js provides in Electron, so the real UI runs unmodified.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { makeState, KEY } = require('../../src/state.js');

const SRC = path.join(__dirname, '..', '..', 'src');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };

function startServer() {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = path.join(SRC, path.normalize(rel === '/' ? '/index.html' : rel));
    if (!file.startsWith(SRC) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({ url: `http://127.0.0.1:${server.address().port}/`, close: () => new Promise((r) => server.close(r)) });
    });
  });
}

// Chromium comes from `npx playwright install chromium`; set VIBEWIN_CHROMIUM to use another binary.
function launchBrowser() {
  return chromium.launch({ executablePath: process.env.VIBEWIN_CHROMIUM || undefined });
}

function seedState({ tracks = 14, queued = 8 } = {}) {
  const library = [];
  for (let i = 1; i <= tracks; i++) {
    library.push({
      path: `C:/m/s${i}.mp3`,
      name: `s${i}`,
      addedAt: i,
      liked: false,
      meta: { title: `Song ${i}`, artist: `Artist ${(i % 3) + 1}`, album: 'Album', duration: 200 },
    });
  }
  const queue = library.slice(0, queued).map((t) => t.path);
  return makeState({ library, contextPaths: library.map((t) => t.path), contextName: 'All Songs', queue, current: null, volume: 0.5 });
}

// Runs inside the page before any app code.
function installBridge({ key, state, audioSeconds }) {
  // A silent mono WAV (60 s by default), returned as an ArrayBuffer exactly like main.js's read-file does.
  const n = 8000 * audioSeconds;
  const bytes = new Uint8Array(44 + n * 2);
  const v = new DataView(bytes.buffer);
  const tag = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  tag(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); tag(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 16000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  tag(36, 'data'); v.setUint32(40, n * 2, true);
  window.vibe = {
    pathForFile: () => '',
    expandPaths: async (ps) => ps.map((p) => ({ path: p, name: p.split('/').pop().replace(/\.[^.]+$/, '') })),
    openDialog: async () => [],
    readMeta: async () => null,
    readFile: async () => bytes.buffer.slice(0),
    setFullScreen: async () => {},
    onFullScreenChange: () => {},
    onMediaCommand: () => {},
    sendPlaybackState: () => {},
  };
  localStorage.setItem(key, JSON.stringify(state));
}

// seed: { tracks, queued, audioSeconds }. extra: { script, arg } runs in the page before the app (extra stubs).
async function openApp(browser, url, seed = {}, extra = null) {
  const { audioSeconds = 60, ...libSeed } = seed;
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(installBridge, { key: KEY, state: seedState(libSeed), audioSeconds });
  if (extra) await page.addInitScript(extra.script, extra.arg);
  await page.goto(url);
  await page.waitForSelector('#q-up-list .q-item');
  await page.waitForTimeout(300);
  return { page, errors };
}

const rowTitles = (page) =>
  page.evaluate(() => [...document.querySelectorAll('#q-up-list .q-item')].map((e) => e.querySelector('.q-item-title').textContent));

const savedQueue = (page) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k)).queue.map((p) => p.split('/').pop()), KEY);

// Resolves once no row is mid-drag, mid-settle, or folding shut.
const settled = (page) =>
  page.waitForFunction(() => !document.querySelector('#q-up-list .q-drag-item, #q-up-list .q-leave'), null, { timeout: 5000 });

async function rowCenter(page, i) {
  const r = await page.locator('#q-up-list .q-item').nth(i).boundingBox();
  return { x: r.x + r.width / 2 - 20, y: r.y + r.height / 2, h: r.height };
}

// Press on row `from`, glide the pointer to absolute y `toY`, optionally hold, then release.
async function dragTo(page, from, toY, { hold = 250, release = true, steps = 20 } = {}) {
  const { x, y } = await rowCenter(page, from);
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let k = 1; k <= steps; k++) {
    await page.mouse.move(x, y + ((toY - y) * k) / steps);
    await page.waitForTimeout(12);
  }
  await page.waitForTimeout(hold);
  if (release) await page.mouse.up();
  return { x, y };
}

module.exports = { startServer, launchBrowser, openApp, rowTitles, savedQueue, settled, rowCenter, dragTo };
