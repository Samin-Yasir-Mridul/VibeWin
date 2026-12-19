// Pure helpers for the sleep timer (choices, parsing, countdown text).

const SLEEP_CHOICES = [
  { id: 'off', label: 'Off' },
  { id: '15', label: '15 min' },
  { id: '30', label: '30 min' },
  { id: '45', label: '45 min' },
  { id: '60', label: '1 hour' },
  { id: '90', label: '90 min' },
  { id: 'track', label: 'End of track' },
];

// 'off' | 'track' | '<minutes>'  ->  { mode: 'off' } | { mode: 'track' } | { mode: 'timer', minutes }
function parseChoice(id) {
  if (id === 'track') return { mode: 'track' };
  const minutes = Number(id);
  if (Number.isFinite(minutes) && minutes > 0 && minutes <= 24 * 60) return { mode: 'timer', minutes: Math.round(minutes) };
  return { mode: 'off' };
}

// 754000 -> "12:34", 3723000 -> "1:02:03" (rounds up so it never shows 0:00 while still counting)
function formatRemaining(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

if (typeof module !== 'undefined') module.exports = { SLEEP_CHOICES, parseChoice, formatRemaining };
if (typeof window !== 'undefined') window.VibeSleep = { SLEEP_CHOICES, parseChoice, formatRemaining };
