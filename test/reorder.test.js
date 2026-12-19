const assert = require('assert');
const { clamp, targetIndex, slotShifts, slotTop } = require('../src/reorder');

// Four rows, height 30, gap 2 -> tops 0, 32, 64, 96
const tops = [0, 32, 64, 96];
const heights = [30, 30, 30, 30];

assert.strictEqual(clamp(5, 0, 3), 3);
assert.strictEqual(clamp(-2, 0, 3), 0);

// Dragging row 0 down: crosses row 1's centre (47) once its own centre passes it
assert.strictEqual(targetIndex(tops, heights, 0, 0), 0);
assert.strictEqual(targetIndex(tops, heights, 0, 31), 0);   // centre 46 < 47
assert.strictEqual(targetIndex(tops, heights, 0, 33), 1);   // centre 48 > 47
assert.strictEqual(targetIndex(tops, heights, 0, 200), 3);
// Dragging row 3 up
assert.strictEqual(targetIndex(tops, heights, 3, 96), 3);
assert.strictEqual(targetIndex(tops, heights, 3, 0), 0);
assert.strictEqual(targetIndex(tops, heights, 3, 30), 1);   // centre 45 < 47: only row 0 is above
assert.strictEqual(targetIndex(tops, heights, 3, 40), 2);   // centre 55 > 47: rows 0 and 1 are above
// Degenerate input
assert.strictEqual(targetIndex([], [], 0, 0), -1);
assert.strictEqual(targetIndex(tops, heights, 9, 0), -1);

// Gap opens where the row will land; rows in between slide by one step
assert.deepStrictEqual(slotShifts(4, 0, 2, 32), [0, -32, -32, 0]);
assert.deepStrictEqual(slotShifts(4, 3, 1, 32), [0, 32, 32, 0]);
assert.deepStrictEqual(slotShifts(4, 2, 2, 32), [0, 0, 0, 0]);
assert.deepStrictEqual(slotShifts(2, 0, 1, 32), [0, -32]);

// Settle positions
assert.strictEqual(slotTop(tops, heights, 1, 1), 32);
assert.strictEqual(slotTop(tops, heights, 0, 2), 64);
assert.strictEqual(slotTop(tops, heights, 3, 1), 32);
// Uneven heights: dragged row's bottom aligns with the old bottom of the target row
assert.strictEqual(slotTop([0, 20, 60], [20, 40, 20], 0, 1), 40);

// Applying the shifts really does produce the reordered layout (equal heights)
{
  const to = 2, from = 0, step = 32;
  const sh = slotShifts(4, from, to, step);
  const finalTops = tops.map((t, j) => (j === from ? slotTop(tops, heights, from, to) : t + sh[j]));
  const order = finalTops.map((t, j) => [t, j]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  assert.deepStrictEqual(order, [1, 2, 0, 3]);
}

console.log('reorder tests passed');
