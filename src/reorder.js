// Pure geometry helpers for drag-to-reorder lists (used by the Play Queue).
// All positions are in the list's own (untransformed) layout coordinates.

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

// Which index the dragged row would land on if released with its top edge at
// `dragTop`: the number of *other* rows whose centre sits above the dragged centre.
function targetIndex(tops, heights, from, dragTop) {
  const n = tops.length;
  if (n === 0 || from < 0 || from >= n) return -1;
  const centre = dragTop + heights[from] / 2;
  let idx = 0;
  for (let j = 0; j < n; j++) {
    if (j === from) continue;
    if (tops[j] + heights[j] / 2 < centre) idx++;
  }
  return idx;
}

// Vertical offset (px) each row needs so a gap opens at `to` while row `from`
// is lifted out. `step` is the dragged row's height plus the list gap.
function slotShifts(n, from, to, step) {
  const out = new Array(n).fill(0);
  if (from === to) return out;
  for (let j = 0; j < n; j++) {
    if (j === from) continue;
    if (from < to && j > from && j <= to) out[j] = -step;
    else if (from > to && j >= to && j < from) out[j] = step;
  }
  return out;
}

// Top edge of the slot the dragged row settles into when dropped at `to`.
function slotTop(tops, heights, from, to) {
  if (to === from) return tops[from];
  if (to > from) return tops[to] + heights[to] - heights[from];
  return tops[to];
}

if (typeof module !== 'undefined') {
  module.exports = { clamp, targetIndex, slotShifts, slotTop };
}
if (typeof window !== 'undefined') {
  window.VibeReorder = { clamp, targetIndex, slotShifts, slotTop };
}
