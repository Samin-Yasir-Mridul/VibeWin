// Album art dominant palette extraction & contrast-safe adaptive theme helpers.

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: h * 60, s, l };
}

function hslToRgb(h, s, l) {
  h = ((h % 360) + 360) % 360;
  s = Math.min(1, Math.max(0, s));
  l = Math.min(1, Math.max(0, l));
  if (s === 0) {
    const v = Math.round(l * 255);
    return { r: v, g: v, b: v };
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return {
    r: Math.round(hue2rgb(h / 360 + 1 / 3) * 255),
    g: Math.round(hue2rgb(h / 360) * 255),
    b: Math.round(hue2rgb(h / 360 - 1 / 3) * 255),
  };
}

const rgbStr = ({ r, g, b }) => `rgb(${r}, ${g}, ${b})`;
const rgbTuple = ({ r, g, b }) => `${r}, ${g}, ${b}`;

const DEFAULT_PALETTE = {
  hasColor: false,
  bg1: 'rgb(20, 26, 36)',
  bg2: 'rgb(17, 19, 25)',
  accent: 'rgb(76, 194, 255)',
  accentRgb: '76, 194, 255',
  accent2: 'rgb(140, 122, 255)',
  accent2Rgb: '140, 122, 255',
};

function extractPalette(rgba) {
  if (!rgba || rgba.length < 4) return { ...DEFAULT_PALETTE };

  const BINS = 24;
  const weights = new Float64Array(BINS);
  const sumR = new Float64Array(BINS);
  const sumG = new Float64Array(BINS);
  const sumB = new Float64Array(BINS);
  let totalChromaticWeight = 0;

  for (let i = 0; i + 3 < rgba.length; i += 4) {
    const a = rgba[i + 3];
    if (a < 128) continue;
    const r = rgba[i], g = rgba[i + 1], b = rgba[i + 2];
    const { h, s, l } = rgbToHsl(r, g, b);
    // Favor saturated, mid-luminance pixels; ignore near-black/near-white/gray
    if (s < 0.14 || l < 0.08 || l > 0.92) continue;
    const lumBias = 1 - Math.abs(l - 0.5) * 1.1;
    const w = (s * s) * Math.max(0.2, lumBias);
    const bin = Math.floor((h / 360) * BINS) % BINS;
    weights[bin] += w;
    sumR[bin] += r * w;
    sumG[bin] += g * w;
    sumB[bin] += b * w;
    totalChromaticWeight += w;
  }

  if (totalChromaticWeight <= 0.05) {
    return { ...DEFAULT_PALETTE };
  }

  let bestBin = 0;
  for (let i = 1; i < BINS; i++) {
    if (weights[i] > weights[bestBin]) bestBin = i;
  }

  // Find secondary distinct hue (>= 3 bins / 45 deg away)
  let secBin = -1;
  let secWeight = 0;
  for (let i = 0; i < BINS; i++) {
    const dist = Math.min(Math.abs(i - bestBin), BINS - Math.abs(i - bestBin));
    if (dist >= 3 && weights[i] > secWeight) {
      secWeight = weights[i];
      secBin = i;
    }
  }

  const pRgb = {
    r: sumR[bestBin] / weights[bestBin],
    g: sumG[bestBin] / weights[bestBin],
    b: sumB[bestBin] / weights[bestBin],
  };
  const pHsl = rgbToHsl(pRgb.r, pRgb.g, pRgb.b);

  let sHsl;
  if (secBin !== -1 && secWeight > weights[bestBin] * 0.12) {
    const sRgb = {
      r: sumR[secBin] / weights[secBin],
      g: sumG[secBin] / weights[secBin],
      b: sumB[secBin] / weights[secBin],
    };
    sHsl = rgbToHsl(sRgb.r, sRgb.g, sRgb.b);
  } else {
    sHsl = { h: (pHsl.h + 38) % 360, s: pHsl.s, l: pHsl.l };
  }

  const bg1Rgb = hslToRgb(pHsl.h, Math.min(0.68, Math.max(0.32, pHsl.s)), 0.22);
  const bg2Rgb = hslToRgb(sHsl.h, Math.min(0.62, Math.max(0.28, sHsl.s)), 0.15);
  const accentRgbObj = hslToRgb(pHsl.h, Math.min(0.92, Math.max(0.65, pHsl.s)), 0.65);
  const accent2RgbObj = hslToRgb(sHsl.h, Math.min(0.9, Math.max(0.6, sHsl.s)), 0.67);

  return {
    hasColor: true,
    bg1: rgbStr(bg1Rgb),
    bg2: rgbStr(bg2Rgb),
    accent: rgbStr(accentRgbObj),
    accentRgb: rgbTuple(accentRgbObj),
    accent2: rgbStr(accent2RgbObj),
    accent2Rgb: rgbTuple(accent2RgbObj),
  };
}

if (typeof module !== 'undefined') module.exports = { DEFAULT_PALETTE, rgbToHsl, hslToRgb, extractPalette };
if (typeof window !== 'undefined') window.VibePalette = { DEFAULT_PALETTE, rgbToHsl, hslToRgb, extractPalette };
