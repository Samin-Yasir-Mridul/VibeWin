const assert = require('assert');
const path = require('path');
const fs = require('fs');
const { readMeta } = require('../src/meta');

const dir = process.argv[2] || path.join(__dirname, 'fixtures');
const f = (n) => path.join(dir, n);

(async () => {
  if (!fs.existsSync(f('a.mp3'))) { console.log('meta tests skipped (no fixtures)'); return; }

  const a = await readMeta(f('a.mp3'), true);
  assert.strictEqual(a.title, 'Test Title');
  assert.strictEqual(a.artist, 'Test Artist');
  assert.strictEqual(a.album, 'Test Album');
  assert.strictEqual(a.year, 2024);
  assert.strictEqual(a.track, 3);
  assert.ok(a.art && a.art.data.length > 100 && a.art.mime.startsWith('image/'), 'mp3 cover');

  const a2 = await readMeta(f('a.mp3'), false);
  assert.strictEqual(a2.art, null, 'no cover when not requested');

  const b = await readMeta(f('b.flac'), true);
  assert.strictEqual(b.title, 'Flac Song');
  assert.ok(b.art && b.art.data.length > 100, 'flac cover');

  const p = await readMeta(f('plain.mp3'), true);
  assert.ok(p && p.title === null && p.artist === null && p.art === null, 'untagged file');

  const br = await readMeta(f('broken.mp3'), true);
  assert.ok(br === null || (br.title === null && br.art === null), 'broken file yields no tags');
  assert.strictEqual(await readMeta(f('missing.mp3'), true), null, 'missing file returns null');
  console.log('meta tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
