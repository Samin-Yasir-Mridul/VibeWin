const assert = require('assert');
const { SLEEP_CHOICES, parseChoice, formatRemaining } = require('../src/sleep');

assert.deepStrictEqual(parseChoice('off'), { mode: 'off' });
assert.deepStrictEqual(parseChoice('track'), { mode: 'track' });
assert.deepStrictEqual(parseChoice('30'), { mode: 'timer', minutes: 30 });
assert.deepStrictEqual(parseChoice(45), { mode: 'timer', minutes: 45 });
// Anything unusable falls back to "off" rather than arming a bogus timer
for (const bad of ['', 'abc', '0', '-5', 'NaN', undefined, null, 99999]) {
  assert.deepStrictEqual(parseChoice(bad), { mode: 'off' }, `parseChoice(${String(bad)})`);
}

assert.strictEqual(formatRemaining(0), '0:00');
assert.strictEqual(formatRemaining(-5000), '0:00');
assert.strictEqual(formatRemaining(1), '0:01');          // rounds up while still counting
assert.strictEqual(formatRemaining(59000), '0:59');
assert.strictEqual(formatRemaining(754000), '12:34');
assert.strictEqual(formatRemaining(15 * 60000), '15:00');
assert.strictEqual(formatRemaining(3723000), '1:02:03');

// Every offered choice is parseable
for (const c of SLEEP_CHOICES) assert.notStrictEqual(parseChoice(c.id).mode === 'off', c.id !== 'off', c.id);
assert.strictEqual(new Set(SLEEP_CHOICES.map((c) => c.id)).size, SLEEP_CHOICES.length);

console.log('sleep tests passed');
