// Compute min/max peaks per bucket across all channels (mixed by extremes).
// channels: array of Float32Array; returns { min: Float32Array, max: Float32Array }
function computePeaks(channels, buckets) {
  const min = new Float32Array(buckets);
  const max = new Float32Array(buckets);
  const len = channels[0].length;
  if (len === 0 || buckets <= 0) return { min, max };
  const per = len / buckets;
  for (let b = 0; b < buckets; b++) {
    const start = Math.floor(b * per);
    const end = Math.max(start + 1, Math.min(len, Math.floor((b + 1) * per)));
    let lo = 1, hi = -1;
    for (const ch of channels) {
      for (let i = start; i < end; i++) {
        const v = ch[i];
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
    min[b] = lo > hi ? 0 : lo;
    max[b] = lo > hi ? 0 : hi;
  }
  return { min, max };
}

function formatTime(sec) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const s = Math.floor(sec);
  const m = Math.floor(s / 60);
  const r = String(s % 60).padStart(2, '0');
  return `${m}:${r}`;
}

if (typeof module !== 'undefined') module.exports = { computePeaks, formatTime };
if (typeof window !== 'undefined') window.VibePeaks = { computePeaks, formatTime };
