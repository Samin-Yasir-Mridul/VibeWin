const assert = require('assert');
const { buildLogBins, sampleBands, updateChannelMeters } = require('../src/spectrum');

// 1. Logarithmic frequency bands are monotonic & valid
const bands = buildLogBins(1024, 48000, 64);
assert.strictEqual(bands.length, 64);
for (let i = 0; i < bands.length; i++) {
  const [b0, b1] = bands[i];
  assert.ok(b0 >= 1 && b0 <= b1 && b1 < 1024, `valid band ${i}: [${b0}, ${b1}]`);
  if (i > 0) assert.ok(b0 >= bands[i - 1][0], 'bands increase monotonically');
}

// 2. Band sampling peaks and zeros
const bytes = new Uint8Array(1024);
bytes[bands[0][0]] = 255;
const sampled = sampleBands(bytes, bands);
assert.ok(sampled[0] > 0.7, 'bass spike captured');
assert.strictEqual(sampled[63], 0, 'silent treble stays 0');
assert.strictEqual(sampleBands(null, bands)[0], 0);

// 3. Channel smoothing + peak hold + bass beat energy
const levels = new Float32Array(64);
const peaks = new Float32Array(64);
const bass = updateChannelMeters(levels, peaks, sampled, 0.016);
assert.ok(levels[0] > 0 && peaks[0] === levels[0], 'rises on attack');
assert.ok(bass > 0, 'bass beat energy computed');

const prevPeak = peaks[0];
updateChannelMeters(levels, peaks, null, 0.05);
assert.ok(levels[0] < prevPeak, 'level decays');
assert.ok(peaks[0] >= levels[0], 'peak holds above or equal to level');

console.log('spectrum tests passed');
