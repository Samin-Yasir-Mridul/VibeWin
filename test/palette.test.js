const assert = require('assert');
const { DEFAULT_PALETTE, rgbToHsl, hslToRgb, extractPalette } = require('../src/palette');

// 1. RGB <-> HSL roundtrip
const { h, s, l } = rgbToHsl(230, 80, 40);
const back = hslToRgb(h, s, l);
assert.ok(Math.abs(back.r - 230) <= 1 && Math.abs(back.g - 80) <= 1 && Math.abs(back.b - 40) <= 1);

// 2. Empty / monochrome input falls back cleanly to default palette
assert.deepStrictEqual(extractPalette(null), DEFAULT_PALETTE);
const gray = new Uint8Array(16 * 4);
for (let i = 0; i < gray.length; i += 4) {
  gray[i] = 90; gray[i + 1] = 90; gray[i + 2] = 90; gray[i + 3] = 255;
}
assert.deepStrictEqual(extractPalette(gray), DEFAULT_PALETTE);

// 3. Saturated red + teal album art extracts chromatic colors & bright readable accent
const pixels = new Uint8Array(20 * 4);
for (let i = 0; i < 14; i++) {
  pixels[i * 4] = 220; pixels[i * 4 + 1] = 35; pixels[i * 4 + 2] = 55; pixels[i * 4 + 3] = 255;
}
for (let i = 14; i < 20; i++) {
  pixels[i * 4] = 30; pixels[i * 4 + 1] = 190; pixels[i * 4 + 2] = 210; pixels[i * 4 + 3] = 255;
}
const pal = extractPalette(pixels);
assert.strictEqual(pal.hasColor, true);
assert.ok(pal.accent.startsWith('rgb('));
assert.ok(pal.accentRgb.split(',').length === 3);
assert.notStrictEqual(pal.bg1, DEFAULT_PALETTE.bg1);
assert.notStrictEqual(pal.accent, DEFAULT_PALETTE.accent);

console.log('palette tests passed');
