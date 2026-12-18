const assert = require('assert');
const { computePeaks, formatTime } = require('../src/peaks.js');

// Sine + silence
const n = 1000;
const a = new Float32Array(n);
for (let i = 0; i < 500; i++) a[i] = Math.sin(i / 10) * 0.5;
const p = computePeaks([a], 10);
assert.strictEqual(p.max.length, 10);
assert.ok(p.max[0] > 0.45 && p.min[0] < -0.45, 'loud bucket has full swing');
assert.strictEqual(p.max[9], 0);
assert.strictEqual(p.min[9], 0);

// Multi-channel uses extremes across channels
const l = new Float32Array(100).fill(0.2);
const r = new Float32Array(100).fill(-0.7);
const q = computePeaks([l, r], 4);
assert.ok(Math.abs(q.max[0] - 0.2) < 1e-6 && Math.abs(q.min[0] + 0.7) < 1e-6);

// More buckets than samples must not crash
const s = computePeaks([new Float32Array(3).fill(0.1)], 10);
assert.strictEqual(s.max.length, 10);

// Empty input
assert.strictEqual(computePeaks([new Float32Array(0)], 5).max[0], 0);

assert.strictEqual(formatTime(0), '0:00');
assert.strictEqual(formatTime(65.9), '1:05');
assert.strictEqual(formatTime(NaN), '0:00');
console.log('peaks tests passed');
