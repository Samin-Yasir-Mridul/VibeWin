const assert = require('assert');
const { buildSilentWav, createMediaSession } = require('../src/mediasession');

// --- silent WAV is a valid 8-bit mono PCM file, long enough (>5s) to count as a real media player
const wav = buildSilentWav(10, 8000);
const dv = new DataView(wav.buffer);
assert.strictEqual(String.fromCharCode(...wav.slice(0, 4)), 'RIFF');
assert.strictEqual(String.fromCharCode(...wav.slice(8, 12)), 'WAVE');
assert.strictEqual(dv.getUint16(20, true), 1);          // PCM
assert.strictEqual(dv.getUint32(40, true), 80000);      // data bytes = 10 s @ 8 kHz
assert.strictEqual(wav.length, 44 + 80000);
assert.ok(wav.slice(44).every((b) => b === 128), 'digital silence');

// --- fakes
function makeEnv({ unsupported = [] } = {}) {
  const listeners = {};
  const audio = {
    paused: true, loop: false, src: '', style: {}, id: '',
    play() { this.paused = false; (listeners.play || []).forEach((f) => f()); return Promise.resolve(); },
    pause() { if (this.paused) return; this.paused = true; (listeners.pause || []).forEach((f) => f()); },
    addEventListener(t, f) { (listeners[t] = listeners[t] || []).push(f); },
  };
  const handlers = {};
  const ms = {
    metadata: 'unset', playbackState: 'none', position: null, setCount: 0,
    setActionHandler(n, f) { if (unsupported.includes(n)) throw new Error('unsupported'); handlers[n] = f; },
    setPositionState(p) { this.position = p; },
  };
  class MM { constructor(o) { Object.assign(this, o); ms.setCount++; } }
  return {
    audio, ms, handlers, listeners,
    env: {
      navigator: { mediaSession: ms },
      document: { createElement: () => audio, body: { appendChild() {} } },
      MediaMetadata: MM, URL: { createObjectURL: () => 'blob:wav', revokeObjectURL() {} }, Blob: class {},
    },
  };
}

// --- unsupported platform: harmless no-op
const none = createMediaSession({}, { navigator: {}, document: {}, MediaMetadata: null });
assert.strictEqual(none.supported, false);
none.update({ hasTrack: true });

// --- wiring
const calls = [];
const h = { play: () => calls.push('play'), pause: () => calls.push('pause'), previous: () => calls.push('prev'),
  next: () => calls.push('next'), stop: () => calls.push('stop'), seekTo: (t) => calls.push('seekTo:' + t), seekBy: (d) => calls.push('seekBy:' + d) };
const f = makeEnv({ unsupported: ['seekforward'] }); // an unsupported action must not break the rest
const m = createMediaSession(h, f.env);
assert.strictEqual(m.supported, true);
assert.strictEqual(f.audio.loop, true);
for (const n of ['play', 'pause', 'previoustrack', 'nexttrack', 'stop', 'seekto', 'seekbackward']) assert.ok(f.handlers[n], n);
f.handlers.play(); f.handlers.pause(); f.handlers.previoustrack(); f.handlers.nexttrack(); f.handlers.stop();
f.handlers.seekto({ seekTime: 42 }); f.handlers.seekto({}); f.handlers.seekbackward({});
assert.deepStrictEqual(calls, ['play', 'pause', 'prev', 'next', 'stop', 'seekTo:42', 'seekBy:-10']);

// --- metadata, state, anchor
m.update({ hasTrack: true, playing: true, title: 'T', artist: 'A', album: 'B', artUrl: 'blob:art', artMime: 'image/jpeg', duration: 200, position: 50 });
assert.strictEqual(f.ms.metadata.title, 'T');
assert.strictEqual(f.ms.metadata.artist, 'A');
assert.strictEqual(f.ms.metadata.artwork[0].src, 'blob:art');
assert.strictEqual(f.ms.metadata.artwork[0].type, 'image/jpeg');
assert.strictEqual(f.ms.playbackState, 'playing');
assert.strictEqual(f.audio.paused, false, 'anchor plays while playing');
assert.deepStrictEqual(f.ms.position, { duration: 200, playbackRate: 1, position: 50 });

// same track again must NOT rebuild metadata (would flicker the cover in the overlay)
const before = f.ms.setCount;
m.update({ hasTrack: true, playing: true, title: 'T', artist: 'A', album: 'B', artUrl: 'blob:art', artMime: 'image/jpeg', duration: 200, position: 60 });
assert.strictEqual(f.ms.setCount, before);
assert.strictEqual(f.ms.position.position, 60);

// position clamps into [0, duration]; bad duration skips position state
m.update({ hasTrack: true, playing: true, title: 'T', artist: 'A', album: 'B', artUrl: 'blob:art', duration: 100, position: 999 });
assert.strictEqual(f.ms.position.position, 100);
f.ms.position = null;
m.update({ hasTrack: true, playing: true, title: 'T', artist: 'A', album: 'B', artUrl: 'blob:art', duration: 0, position: 5 });
assert.strictEqual(f.ms.position, null);

// pause: anchor paused, state paused, and our own pause must not call back into the player
calls.length = 0;
m.update({ hasTrack: true, playing: false, title: 'T', artUrl: 'blob:art' });
assert.strictEqual(f.audio.paused, true);
assert.strictEqual(f.ms.playbackState, 'paused');
assert.deepStrictEqual(calls, [], 'no feedback loop');

// system pauses the anchor while we think we are playing -> player is told to pause
m.update({ hasTrack: true, playing: true, title: 'T', artUrl: 'blob:art' });
calls.length = 0;
f.audio.pause();
assert.deepStrictEqual(calls, ['pause']);

// anchor started behind our back while we are paused -> forced back to paused
m.update({ hasTrack: true, playing: false, title: 'T', artUrl: 'blob:art' });
f.audio.play();
assert.strictEqual(f.audio.paused, true);

// no track -> cleared
m.update({ hasTrack: false });
assert.strictEqual(f.ms.metadata, null);
assert.strictEqual(f.ms.playbackState, 'none');

// untitled track falls back gracefully; no artwork entry without a URL
m.update({ hasTrack: true, playing: false, title: null });
assert.strictEqual(f.ms.metadata.title, 'Unknown title');
assert.deepStrictEqual(f.ms.metadata.artwork, []);

m.destroy();
assert.strictEqual(f.ms.metadata, null);
console.log('mediasession tests passed');
