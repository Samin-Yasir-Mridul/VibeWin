// Logarithmic dual-channel frequency spectrum binning & meter smoothing helpers.

function buildLogBins(fftBins, sampleRate, barCount, minHz = 28, maxHz = 18000) {
  if (fftBins <= 0 || sampleRate <= 0 || barCount <= 0) return [];
  const nyquist = sampleRate / 2;
  const lo = Math.max(10, minHz);
  const hi = Math.max(lo * 2, Math.min(maxHz, nyquist));
  const logRatio = Math.log(hi / lo);
  const hzPerBin = nyquist / fftBins;

  const bands = [];
  for (let i = 0; i < barCount; i++) {
    const f0 = lo * Math.exp((i / barCount) * logRatio);
    const f1 = lo * Math.exp(((i + 1) / barCount) * logRatio);
    let b0 = Math.floor(f0 / hzPerBin);
    let b1 = Math.floor(f1 / hzPerBin);
    b0 = Math.max(1, Math.min(fftBins - 1, b0));
    b1 = Math.max(b0, Math.min(fftBins - 1, b1));
    bands.push([b0, b1]);
  }
  return bands;
}

function sampleBands(freqBytes, bands, out) {
  const n = bands.length;
  const res = out && out.length === n ? out : new Float32Array(n);
  if (!freqBytes || !freqBytes.length) {
    res.fill(0);
    return res;
  }
  for (let i = 0; i < n; i++) {
    const [b0, b1] = bands[i];
    let maxV = 0;
    let sum = 0;
    const count = b1 - b0 + 1;
    for (let b = b0; b <= b1; b++) {
      const v = freqBytes[b] || 0;
      if (v > maxV) maxV = v;
      sum += v;
    }
    const avgV = sum / count;
    // Blend peak and average so sharp transients beat clearly while dense mids stay smooth
    res[i] = Math.min(1, (0.72 * maxV + 0.28 * avgV) / 255);
  }
  return res;
}

function updateChannelMeters(levels, peaks, target, dtSec) {
  const n = levels.length;
  const dt = Math.min(Math.max(dtSec || 0.016, 0.001), 0.1);
  const attack = Math.min(1, dt * 28);
  const decay = dt * 2.1;
  const peakDecay = dt * 0.45;

  const bassCount = Math.max(1, Math.floor(n * 0.18));
  let bassSum = 0;

  for (let i = 0; i < n; i++) {
    const t = target ? target[i] : 0;
    const cur = levels[i];
    if (t >= cur) {
      levels[i] = cur + (t - cur) * attack;
    } else {
      levels[i] = Math.max(0, cur - decay);
    }
    if (levels[i] >= peaks[i]) {
      peaks[i] = levels[i];
    } else {
      peaks[i] = Math.max(levels[i], peaks[i] - peakDecay);
    }
    if (i < bassCount) bassSum += levels[i];
  }

  return bassSum / bassCount;
}

if (typeof module !== 'undefined') module.exports = { buildLogBins, sampleBands, updateChannelMeters };
if (typeof window !== 'undefined') window.VibeSpectrum = { buildLogBins, sampleBands, updateChannelMeters };
