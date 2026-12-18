// Windows/OS media controls integration (Media Session API).
// Shows the now-playing card (title, artist, cover, buttons) in the system media overlay and
// routes hardware media keys here. Chromium only treats a page as "playing media" when an
// <audio>/<video> element is playing, and VibeWin plays through Web Audio, so a silent looping
// "anchor" element is played alongside the real audio to hold the media session open.

function buildSilentWav(seconds = 10, rate = 8000) {
  const n = Math.round(seconds * rate);
  const buf = new Uint8Array(44 + n);
  const dv = new DataView(buf.buffer);
  const tag = (o, s) => { for (let i = 0; i < s.length; i++) buf[o + i] = s.charCodeAt(i); };
  tag(0, 'RIFF'); dv.setUint32(4, 36 + n, true); tag(8, 'WAVE'); tag(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, rate, true); dv.setUint32(28, rate, true); dv.setUint16(32, 1, true); dv.setUint16(34, 8, true);
  tag(36, 'data'); dv.setUint32(40, n, true);
  buf.fill(128, 44); // 8-bit PCM silence
  return buf;
}

// handlers: { play, pause, previous, next, stop, seekTo(seconds), seekBy(deltaSeconds) }
function createMediaSession(handlers, env = {}) {
  const nav = env.navigator || (typeof navigator !== 'undefined' ? navigator : null);
  const ms = nav && nav.mediaSession;
  const doc = env.document || (typeof document !== 'undefined' ? document : null);
  const MM = env.MediaMetadata || (typeof MediaMetadata !== 'undefined' ? MediaMetadata : null);
  if (!ms || !doc || !MM) return { supported: false, update() {}, destroy() {} };

  const URLApi = env.URL || URL;
  const BlobApi = env.Blob || Blob;
  const call = (fn, ...a) => { try { if (typeof fn === 'function') fn(...a); } catch {} };

  // Silent anchor element
  const anchor = doc.createElement('audio');
  anchor.id = 'vw-media-anchor';
  anchor.loop = true;
  anchor.preload = 'auto';
  if (anchor.style) anchor.style.display = 'none';
  const wavUrl = URLApi.createObjectURL(new BlobApi([buildSilentWav()], { type: 'audio/wav' }));
  anchor.src = wavUrl;
  if (doc.body && doc.body.appendChild) doc.body.appendChild(anchor);

  let wantPlaying = false;
  const syncAnchor = () => {
    if (wantPlaying && anchor.paused) { const p = anchor.play(); if (p && p.catch) p.catch(() => {}); }
    else if (!wantPlaying && !anchor.paused) anchor.pause();
  };
  // If the system pauses the anchor (audio focus, overlay button) tell the player; keep both in step.
  anchor.addEventListener('pause', () => { if (wantPlaying) call(handlers.pause); });
  anchor.addEventListener('play', () => { if (!wantPlaying) anchor.pause(); });

  const actions = {
    play: () => call(handlers.play),
    pause: () => call(handlers.pause),
    previoustrack: () => call(handlers.previous),
    nexttrack: () => call(handlers.next),
    stop: () => call(handlers.stop),
    seekto: (d) => { if (d && Number.isFinite(d.seekTime)) call(handlers.seekTo, d.seekTime); },
    seekbackward: (d) => call(handlers.seekBy, -((d && d.seekOffset) || 10)),
    seekforward: (d) => call(handlers.seekBy, (d && d.seekOffset) || 10),
  };
  for (const [name, fn] of Object.entries(actions)) {
    try { ms.setActionHandler(name, fn); } catch { /* action not supported on this platform */ }
  }

  let lastKey = null;
  function update(s = {}) {
    wantPlaying = Boolean(s.hasTrack && s.playing);
    syncAnchor();
    if (!s.hasTrack) {
      lastKey = null;
      try { ms.metadata = null; ms.playbackState = 'none'; } catch {}
      return;
    }
    const key = [s.title, s.artist, s.album, s.artUrl].join('\u0001');
    if (key !== lastKey) {
      lastKey = key;
      try {
        ms.metadata = new MM({
          title: s.title || 'Unknown title',
          artist: s.artist || '',
          album: s.album || '',
          artwork: s.artUrl ? [{ src: s.artUrl, sizes: '512x512', type: s.artMime || 'image/png' }] : [],
        });
      } catch {}
    }
    try { ms.playbackState = wantPlaying ? 'playing' : 'paused'; } catch {}
    const d = Number(s.duration);
    if (Number.isFinite(d) && d > 0 && typeof ms.setPositionState === 'function') {
      const p = Math.min(Math.max(Number(s.position) || 0, 0), d);
      try { ms.setPositionState({ duration: d, playbackRate: 1, position: p }); } catch {}
    }
  }

  function destroy() {
    wantPlaying = false;
    try { anchor.pause(); } catch {}
    try { URLApi.revokeObjectURL(wavUrl); } catch {}
    for (const name of Object.keys(actions)) { try { ms.setActionHandler(name, null); } catch {} }
    try { ms.metadata = null; ms.playbackState = 'none'; } catch {}
  }

  return { supported: true, update, destroy };
}

if (typeof module !== 'undefined') module.exports = { buildSilentWav, createMediaSession };
if (typeof window !== 'undefined') window.VibeMediaSession = { buildSilentWav, createMediaSession };
