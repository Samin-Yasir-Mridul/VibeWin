(() => {
  const { formatTime } = window.VibePeaks;
  const { buildLogBins, sampleBands, updateChannelMeters } = window.VibeSpectrum;
  const { DEFAULT_PALETTE, extractPalette } = window.VibePalette;
  const { KEY, makeState, parseState } = window.VibeState;
  const PBMod = window.VibePlayback;
  const LibMod = window.VibeLibrary;
  const { createMediaSession } = window.VibeMediaSession;
  const VReorder = window.VibeReorder;
  const VSleep = window.VibeSleep;

  const $ = (id) => document.getElementById(id);
  const canvas = $('spectrum'), g = canvas.getContext('2d');
  const progressBar = $('progress-bar'), progressFill = $('progress-fill'), progressThumb = $('progress-thumb');
  const artistEl = $('artist'), artBox = $('art'), artImg = $('art-img');
  const ambientImg = $('ambient-img');
  const titleEl = $('title'), subEl = $('sub'), statusEl = $('status');
  const playBtn = $('play'), shuffleBtn = $('shuffle'), repeatBtn = $('repeat');
  const likeCurBtn = $('like-cur'), editCurBtn = $('edit-cur'), plCurBtn = $('pl-cur');
  const muteBtn = $('mute'), volSlider = $('vol');
  const fsBtn = $('fullscreen'), fsExitBtn = $('fs-exit'), fsContextEl = $('fs-context');
  const curEl = $('time-cur'), totEl = $('time-tot');

  // Library DOM
  const navItems = [...document.querySelectorAll('.nav-item[data-view]')];
  const navPlList = $('nav-pl-list');
  const libBackBtn = $('lib-back'), libTitleEl = $('lib-title'), libSubEl = $('lib-sub');
  const libSearch = $('lib-search'), libSort = $('lib-sort');
  const libPlayBtn = $('lib-play'), libShuffleBtn = $('lib-shuffle'), libQueueBtn = $('lib-queue');
  const libEditBtn = $('lib-edit'), libExtraBtn = $('lib-extra'), libDangerBtn = $('lib-danger');
  const libBody = $('lib-body');

  // Queue DOM
  const qNowWrap = $('q-now-wrap'), qNowEl = $('q-now');
  const qScroll = $('queue-scroll');
  const qUpList = $('q-up-list'), qUpCount = $('q-up-count'), qUpEmpty = $('q-up-empty');
  const qCtxTitle = $('q-ctx-title'), qCtxList = $('q-ctx-list'), qCtxCount = $('q-ctx-count');

  // Modal & Context Menu DOM
  const modalBackdrop = $('modal-backdrop'), modalTitle = $('modal-title');
  const modalBody = $('modal-body'), modalFoot = $('modal-foot');
  const ctxMenu = $('ctx-menu');
  const optsBtn = $('opts'), optsPop = $('opts-pop'), sleepLeft = $('sleep-left'), sleepChips = $('sleep-chips');
  const outRow = $('out-row'), outSelect = $('out-select');

  // AudioContext + Dual-Channel Spectrum Analysers
  const ctx = new AudioContext();
  const gain = ctx.createGain();
  gain.connect(ctx.destination);
  gain.gain.value = parseFloat($('vol').value);

  // Sleep timer state (declared early: setVolume() and play() consult it)
  const SLEEP_FADE_S = 4;
  let sleepChoice = 'off';
  let sleepEndsAt = 0;
  let sleepAtTrackEnd = false;
  let sleepTick = 0;
  let sleepFade = 0;

  // System media controls (Windows overlay / Quick Settings card, hardware media keys)
  const MSess = createMediaSession({
    play: () => play(),
    pause: () => pause(),
    previous: () => prev(),
    next: () => next(false),
    stop: () => pause(),
    seekTo: (t) => seek(t),
    seekBy: (d) => seek(position() + d),
  });
  let artMime = null;
  function refreshMediaSession() {
    const t = getTrack(PB.current);
    const em = t ? LibMod.effectiveMeta(t) : null;
    MSess.update({
      hasTrack: Boolean(t),
      playing: Boolean(S.playing),
      title: t ? LibMod.displayTitle(t) : null,
      artist: em && em.artist ? em.artist : null,
      album: em && em.album ? em.album : null,
      artUrl,
      artMime,
      duration: S.buffer ? S.buffer.duration : 0,
      position: S.buffer ? position() : 0,
    });
  }

  const BARS = 64;
  const splitter = ctx.createChannelSplitter(2);
  const analyserL = ctx.createAnalyser();
  const analyserR = ctx.createAnalyser();
  analyserL.fftSize = 2048;
  analyserR.fftSize = 2048;
  analyserL.smoothingTimeConstant = 0.65;
  analyserR.smoothingTimeConstant = 0.65;
  analyserL.minDecibels = -85;
  analyserL.maxDecibels = -12;
  analyserR.minDecibels = -85;
  analyserR.maxDecibels = -12;
  splitter.connect(analyserL, 0);
  splitter.connect(analyserR, 1);

  const freqBytesL = new Uint8Array(analyserL.frequencyBinCount);
  const freqBytesR = new Uint8Array(analyserR.frequencyBinCount);
  const bandsL = new Float32Array(BARS);
  const bandsR = new Float32Array(BARS);
  const levelsL = new Float32Array(BARS);
  const levelsR = new Float32Array(BARS);
  const peaksL = new Float32Array(BARS);
  const peaksR = new Float32Array(BARS);
  let logBins = buildLogBins(analyserL.frequencyBinCount, ctx.sampleRate, BARS);

  // Library State
  const L = {
    tracks: [],
    byPath: new Map(),
    playlists: [],
  };

  function rebuildIndex() {
    L.byPath.clear();
    for (const t of L.tracks) L.byPath.set(t.path, t);
  }
  const getTrack = (p) => L.byPath.get(p) || null;

  // View State
  const V = {
    tab: 'all', // 'all' | 'liked' | 'folders' | 'albums' | 'artists' | 'playlist'
    detail: null, // { type: 'folder'|'album'|'artist'|'playlist', key: string }
    search: '',
    sort: 'added',
  };

  // Playback & Spectrum State
  const PB = PBMod.createPlaybackState();
  const S = {
    buffer: null,
    source: null,
    playing: false,
    startedAt: 0,
    offset: 0,
    token: 0,
    cw: 0,
    ch: 0,
    lastFrameTime: 0,
  };

  // Cover art & adaptive album-art background palette
  let artUrl = null;
  let artLoadToken = 0;
  let themePalette = { ...DEFAULT_PALETTE };
  const paletteCanvas = document.createElement('canvas');
  paletteCanvas.width = 24;
  paletteCanvas.height = 24;
  const paletteCtx = paletteCanvas.getContext('2d', { willReadFrequently: true });
  const albumArtCache = new Map(); // samplePath -> blobUrl | null
  const albumArtPending = new Set();

  function applyThemePalette(pal) {
    themePalette = pal || { ...DEFAULT_PALETTE };
    const root = document.documentElement.style;
    root.setProperty('--dyn-1', themePalette.bg1);
    root.setProperty('--dyn-2', themePalette.bg2);
    root.setProperty('--accent', themePalette.accent);
    root.setProperty('--accent-rgb', themePalette.accentRgb);
    root.setProperty('--accent2', themePalette.accent2);
  }

  function setArt(art) {
    const tok = ++artLoadToken;
    if (artUrl) { URL.revokeObjectURL(artUrl); artUrl = null; }
    if (art && art.data && art.data.length) {
      const url = URL.createObjectURL(new Blob([art.data], { type: art.mime }));
      artUrl = url;
      artMime = art.mime || null;
      artImg.onload = () => {
        if (tok !== artLoadToken) return;
        try {
          paletteCtx.clearRect(0, 0, 24, 24);
          paletteCtx.drawImage(artImg, 0, 0, 24, 24);
          const rgba = paletteCtx.getImageData(0, 0, 24, 24).data;
          applyThemePalette(extractPalette(rgba));
        } catch {
          applyThemePalette(DEFAULT_PALETTE);
        }
      };
      artImg.src = url;
      ambientImg.src = url;
      artBox.classList.add('has-art');
      document.body.classList.add('has-ambient');
    } else {
      artImg.onload = null;
      artImg.removeAttribute('src');
      ambientImg.removeAttribute('src');
      artBox.classList.remove('has-art');
      document.body.classList.remove('has-ambient');
      applyThemePalette(DEFAULT_PALETTE);
      artMime = null;
    }
    refreshMediaSession();
  }

  function requestAlbumArt(samplePath, imgEl, phEl) {
    if (!samplePath) return;
    if (albumArtCache.has(samplePath)) {
      const url = albumArtCache.get(samplePath);
      if (url) { imgEl.src = url; imgEl.classList.remove('hidden'); phEl.classList.add('hidden'); }
      return;
    }
    if (albumArtPending.has(samplePath)) return;
    albumArtPending.add(samplePath);
    window.vibe.readMeta(samplePath, true).then((m) => {
      albumArtPending.delete(samplePath);
      if (m && m.art && m.art.data && m.art.data.length) {
        const url = URL.createObjectURL(new Blob([m.art.data], { type: m.art.mime }));
        albumArtCache.set(samplePath, url);
        if (imgEl.isConnected) {
          imgEl.src = url;
          imgEl.classList.remove('hidden');
          phEl.classList.add('hidden');
        }
      } else {
        albumArtCache.set(samplePath, null);
      }
    }).catch(() => albumArtPending.delete(samplePath));
  }

  const byline = (em) => [em.artist, em.album].filter(Boolean).join(' — ');

  function showMeta(t) {
    if (!t) {
      titleEl.textContent = 'Drop audio files or a folder here';
      artistEl.textContent = '';
      subEl.textContent = 'MP3 · FLAC · WAV · Ogg · Opus · M4A/AAC';
      document.title = 'VibeWin';
      updateNowLikeButton();
      notifyPlaybackState();
      return;
    }
    const em = LibMod.effectiveMeta(t);
    const title = LibMod.displayTitle(t);
    titleEl.textContent = title;
    artistEl.textContent = byline(em);
    document.title = em.artist ? `${em.artist} – ${title}` : title;
    updateNowLikeButton();
    notifyPlaybackState();
  }

  function notifyPlaybackState() {
    refreshMediaSession();
    if (!window.vibe || !window.vibe.sendPlaybackState) return;
    const t = getTrack(PB.current);
    const em = t ? LibMod.effectiveMeta(t) : null;
    window.vibe.sendPlaybackState({
      playing: Boolean(S.playing),
      title: t ? LibMod.displayTitle(t) : null,
      artist: em && em.artist ? em.artist : null,
    });
  }

  function updateNowLikeButton() {
    const cur = getTrack(PB.current);
    const liked = Boolean(cur && cur.liked);
    likeCurBtn.classList.toggle('liked', liked);
    likeCurBtn.title = liked ? 'Unlike current song (L)' : 'Like current song (L)';
    likeCurBtn.disabled = !cur;
    editCurBtn.disabled = !cur;
    plCurBtn.disabled = !cur;
  }

  function setPlayingUI(isPlaying) {
    playBtn.classList.toggle('playing', Boolean(isPlaying));
    notifyPlaybackState();
  }

  let lastNonZeroVol = parseFloat(volSlider.value) || 0.9;
  function setVolume(val) {
    if (sleepFade) setSleep('off');
    const v = Math.min(1, Math.max(0, Number.isFinite(val) ? val : 0.9));
    if (v > 0) lastNonZeroVol = v;
    volSlider.value = String(v);
    gain.gain.value = v;
    muteBtn.classList.toggle('muted', v <= 0.001);
  }
  function toggleMute() {
    setVolume(gain.gain.value > 0.001 ? 0 : (lastNonZeroVol || 0.9));
    saveSoon();
  }

  // ---- Sleep timer + output device (popover next to the full-screen button) ----
  function cancelSleepFade() {
    if (!sleepFade) return;
    clearTimeout(sleepFade);
    sleepFade = 0;
    gain.gain.cancelScheduledValues(ctx.currentTime);
    gain.gain.value = parseFloat(volSlider.value);   // undo the fade-out
  }

  function renderSleepUI() {
    const active = Boolean(sleepFade || sleepAtTrackEnd || sleepEndsAt);
    let text = '';
    if (sleepFade) text = 'fading out…';
    else if (sleepAtTrackEnd) text = 'after this track';
    else if (sleepEndsAt) text = `${VSleep.formatRemaining(sleepEndsAt - Date.now())} left`;
    sleepLeft.textContent = text;
    optsBtn.classList.toggle('on', active);
    optsBtn.title = active ? `Sleep timer: ${text}` : 'Sleep timer & output device';
    for (const chip of sleepChips.children) chip.setAttribute('aria-pressed', String(chip.dataset.id === sleepChoice));
  }

  function setSleep(id) {
    const c = VSleep.parseChoice(id);
    clearInterval(sleepTick);
    sleepTick = 0;
    cancelSleepFade();
    sleepEndsAt = 0;
    sleepAtTrackEnd = false;
    sleepChoice = 'off';
    if (c.mode === 'track') {
      sleepAtTrackEnd = true;
      sleepChoice = 'track';
    } else if (c.mode === 'timer') {
      sleepEndsAt = Date.now() + c.minutes * 60000;
      sleepChoice = String(c.minutes);
      sleepTick = setInterval(() => {
        if (sleepEndsAt - Date.now() <= 0) fireSleep();
        else renderSleepUI();
      }, 1000);
    }
    renderSleepUI();
  }

  function fireSleep() {
    clearInterval(sleepTick);
    sleepTick = 0;
    sleepEndsAt = 0;
    sleepChoice = 'off';
    if (!S.playing) { renderSleepUI(); return; }
    const t = ctx.currentTime;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setValueAtTime(gain.gain.value, t);
    gain.gain.linearRampToValueAtTime(0, t + SLEEP_FADE_S);
    sleepFade = setTimeout(() => {
      sleepFade = 0;
      pause();
      gain.gain.cancelScheduledValues(ctx.currentTime);
      gain.gain.value = parseFloat(volSlider.value);   // back to normal for the next listen
      renderSleepUI();
    }, SLEEP_FADE_S * 1000 + 150);
    renderSleepUI();
  }

  for (const c of VSleep.SLEEP_CHOICES) {
    const chip = document.createElement('button');
    chip.className = 'opt-chip';
    chip.dataset.id = c.id;
    chip.textContent = c.label;
    chip.addEventListener('click', () => setSleep(c.id));
    sleepChips.appendChild(chip);
  }

  function setOptsOpen(open) {
    optsPop.classList.toggle('hidden', !open);
    optsBtn.setAttribute('aria-expanded', String(open));
    if (open) { renderSleepUI(); refreshOutputs(); }
  }
  optsBtn.addEventListener('click', (e) => { e.stopPropagation(); setOptsOpen(optsPop.classList.contains('hidden')); });
  window.addEventListener('click', (e) => {
    if (!optsPop.classList.contains('hidden') && !$('opts-wrap').contains(e.target)) setOptsOpen(false);
  });

  // Output device: Chromium can route an AudioContext to a chosen device with setSinkId.
  const OUTPUT_KEY = 'vibewin.outputDevice';
  const readSavedOutput = () => { try { return localStorage.getItem(OUTPUT_KEY) || ''; } catch { return ''; } };
  const saveOutput = (id) => { try { localStorage.setItem(OUTPUT_KEY, id); } catch {} };

  async function applyOutput(id) {
    try {
      await ctx.setSinkId(id);          // '' = system default
      saveOutput(id);
      return true;
    } catch {
      await ctx.setSinkId('').catch(() => {});
      saveOutput('');
      return false;
    }
  }

  let outputsReady = false;
  async function refreshOutputs() {
    if (typeof ctx.setSinkId !== 'function' || !navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      outRow.classList.add('hidden');
      return;
    }
    let devices = [];
    try {
      // Chromium also lists virtual "default"/"communications" entries; "System default" below covers those.
      devices = (await navigator.mediaDevices.enumerateDevices()).filter(
        (d) => d.kind === 'audiooutput' && d.deviceId !== 'default' && d.deviceId !== 'communications',
      );
    } catch {}
    if (!outputsReady) {
      outputsReady = true;
      const saved = readSavedOutput();
      if (saved && devices.some((d) => d.deviceId === saved)) await applyOutput(saved);
    }
    const wanted = readSavedOutput();
    const stillThere = !wanted || devices.some((d) => d.deviceId === wanted);
    if (!stillThere) await applyOutput('');       // the chosen device was unplugged: fall back to default
    outRow.classList.toggle('hidden', devices.length < 2);
    outSelect.textContent = '';
    const addOpt = (value, label) => {
      const o = document.createElement('option');
      o.value = value;
      o.textContent = label;
      outSelect.appendChild(o);
    };
    addOpt('', 'System default');
    devices.forEach((d, i) => addOpt(d.deviceId, d.label || `Audio output ${i + 1}`));
    outSelect.value = stillThere ? readSavedOutput() : '';
  }
  outSelect.addEventListener('change', async () => {
    const ok = await applyOutput(outSelect.value);
    if (!ok) outSelect.value = '';
  });
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
    navigator.mediaDevices.addEventListener('devicechange', refreshOutputs);
  }
  refreshOutputs();                       // restores the saved device at startup
  renderSleepUI();

  // ---- Background Tag Scan (batched UI updates) ----
  let scanning = false;
  async function scanTags() {
    if (scanning) return;
    scanning = true;
    let dirty = false;
    let lastRender = performance.now();
    try {
      for (let i = 0; i < L.tracks.length; i++) {
        const t = L.tracks[i];
        if (!t || t.meta !== undefined) continue;
        t.meta = (await window.vibe.readMeta(t.path, false)) || null;
        dirty = true;
        if (t.path === PB.current) showMeta(t);
        const now = performance.now();
        if (now - lastRender > 180) {
          lastRender = now;
          dirty = false;
          renderAll();
          saveSoon();
        }
      }
    } finally {
      scanning = false;
      if (dirty) {
        renderAll();
        saveSoon();
      }
    }
  }

  // ---- Session Persistence ----
  let restored = false, saveTimer = null;
  function saveNow() {
    if (!restored) return;
    clearTimeout(saveTimer);
    saveTimer = null;
    try {
      let off = S.buffer ? position() : S.offset;
      if (S.buffer && off > S.buffer.duration - 1) off = 0;
      localStorage.setItem(KEY, JSON.stringify(makeState({
        library: L.tracks,
        playlists: L.playlists,
        contextPaths: PB.contextPaths,
        contextName: PB.contextName,
        queue: PB.queue,
        shuffle: PB.shuffle,
        repeat: PB.repeat,
        current: PB.current,
        offset: off,
        volume: gain.gain.value,
      })));
    } catch {}
  }
  const saveSoon = () => { if (!saveTimer) saveTimer = setTimeout(saveNow, 400); };
  setInterval(() => { if (S.playing) saveNow(); }, 5000);
  window.addEventListener('beforeunload', saveNow);

  // ---- Audio Engine ----
  const position = () => {
    if (!S.buffer) return 0;
    const p = S.playing ? S.offset + (ctx.currentTime - S.startedAt) : S.offset;
    return Math.min(Math.max(p, 0), S.buffer.duration);
  };

  function stopSource() {
    if (S.source) {
      S.source.onended = null;
      try { S.source.stop(); } catch {}
      S.source.disconnect();
      S.source = null;
    }
  }

  async function play() {
    if (sleepFade) setSleep('off');
    if (!S.buffer) {
      if (PB.current) { await loadTrack(PB.current, true); return; }
      if (PB.contextPaths.length) {
        const first = PB.shuffle ? PB.contextPaths[PB.shuffleOrder[0] || 0] : PB.contextPaths[0];
        PB.current = first;
        PB.contextIndex = PB.contextPaths.indexOf(first);
        await loadTrack(first, true);
      } else if (L.tracks.length) {
        playTrackList(L.tracks.map((t) => t.path), 'All Songs', 0);
      }
      return;
    }
    if (S.playing) return;
    if (ctx.state === 'suspended') await ctx.resume();
    if (S.offset >= S.buffer.duration - 0.01) S.offset = 0;
    const src = ctx.createBufferSource();
    src.buffer = S.buffer;
    src.connect(gain);
    src.connect(splitter);
    const tok = S.token;
    src.onended = () => { if (tok === S.token && S.playing) next(true); };
    src.start(0, S.offset);
    S.source = src;
    S.startedAt = ctx.currentTime;
    S.playing = true;
    setPlayingUI(true);
  }

  function pause() {
    if (!S.playing) return;
    S.offset = position();
    S.playing = false;
    stopSource();
    setPlayingUI(false);
    saveNow();
  }

  function seek(t) {
    if (!S.buffer) return;
    const was = S.playing;
    if (was) { S.offset = position(); S.playing = false; stopSource(); }
    S.offset = Math.min(Math.max(t, 0), S.buffer.duration);
    if (was) play();
    saveSoon();
    refreshMediaSession();
  }

  function toggle() { S.playing ? pause() : play(); }

  async function loadTrack(filePath, autoplay, startOffset = 0) {
    const tr = getTrack(filePath);
    if (!tr) return;
    const tok = ++S.token;
    S.playing = false;
    stopSource();
    setPlayingUI(false);
    PB.current = filePath;
    S.buffer = null;
    S.offset = 0;
    progressFill.style.width = '0%';
    progressThumb.style.left = '0%';

    showMeta(tr);
    setArt(null);
    subEl.textContent = tr.path;
    statusEl.textContent = 'Decoding…';
    totEl.textContent = tr.meta && tr.meta.duration ? formatTime(tr.meta.duration) : '0:00';
    renderPlaybackUI();

    window.vibe.readMeta(tr.path, true).then((m) => {
      if (tok !== S.token) return;
      if (m) {
        tr.meta = {
          title: m.title,
          artist: m.artist,
          album: m.album,
          year: m.year,
          track: m.track,
          duration: m.duration || (tr.meta && tr.meta.duration) || null,
        };
      } else if (tr.meta === undefined) {
        tr.meta = null;
      }
      showMeta(tr);
      setArt(m && m.art);
      renderPlaybackUI();
    });

    try {
      const data = await window.vibe.readFile(tr.path);
      const buf = await ctx.decodeAudioData(data);
      if (tok !== S.token) return;
      S.buffer = buf;
      if (!tr.meta) tr.meta = { title: null, artist: null, album: null, year: null, track: null, duration: buf.duration };
      else if (!tr.meta.duration) tr.meta.duration = buf.duration;
      if (startOffset > 0 && startOffset < buf.duration - 1) S.offset = startOffset;
      saveSoon();
      const sr = Math.round(buf.sampleRate);
      subEl.textContent = `${buf.numberOfChannels} ch · ${sr} Hz · ${tr.path}`;
      statusEl.textContent = '';
      totEl.textContent = formatTime(buf.duration);
      logBins = buildLogBins(analyserL.frequencyBinCount, ctx.sampleRate, BARS);
      refreshMediaSession();
      if (autoplay) play();
    } catch {
      if (tok !== S.token) return;
      tr.error = true;
      statusEl.textContent = 'Could not decode this file';
      renderPlaybackUI();
      if (autoplay) setTimeout(() => { if (tok === S.token) next(true); }, 600);
    }
  }

  function playTrackList(paths, contextName, startIndex = 0, forceShuffle = null) {
    if (!paths.length) return;
    if (forceShuffle !== null) {
      PB.shuffle = Boolean(forceShuffle);
      updateShuffleButton();
    }
    PBMod.setContext(PB, paths, contextName, startIndex);
    if (forceShuffle === true && paths.length > 1) {
      // Pick a random starting track when explicitly clicking "Shuffle" play button
      const randIdx = Math.floor(Math.random() * paths.length);
      PBMod.setContext(PB, paths, contextName, randIdx, { recordHistory: false });
    }
    saveSoon();
    loadTrack(PB.current, true);
  }

  function next(auto) {
    if (auto && sleepAtTrackEnd) {
      setSleep('off');
      S.playing = false;
      stopSource();
      S.offset = 0;
      setPlayingUI(false);
      const upNext = PBMod.advanceNext(PB, true);
      if (upNext.action === 'play' && upNext.path) loadTrack(upNext.path, false);   // ready to resume with Play
      else renderQueue();
      saveSoon();
      return;
    }
    const res = PBMod.advanceNext(PB, auto);
    if (res.action === 'play' && res.path) {
      saveSoon();
      loadTrack(res.path, true);
    } else {
      S.playing = false;
      stopSource();
      S.offset = 0;
      setPlayingUI(false);
      renderQueue();
      saveSoon();
    }
  }

  function prev() {
    if (position() > 3) return seek(0);
    const res = PBMod.stepPrev(PB);
    if (res.action === 'play' && res.path) {
      saveSoon();
      loadTrack(res.path, true);
    } else if (res.action === 'restart') {
      seek(0);
    }
  }

  function updateShuffleButton() {
    shuffleBtn.classList.toggle('active', PB.shuffle);
    shuffleBtn.title = PB.shuffle ? 'Shuffle: On (S)' : 'Shuffle: Off (S)';
  }

  function toggleShuffleMode() {
    PBMod.toggleShuffle(PB);
    updateShuffleButton();
    renderQueue();
    saveSoon();
  }

  function updateRepeatButton() {
    repeatBtn.classList.toggle('active', PB.repeat !== 'off');
    repeatBtn.classList.toggle('repeat-one', PB.repeat === 'one');
    repeatBtn.title = PB.repeat === 'one'
      ? 'Repeat: One (R)'
      : PB.repeat === 'all'
        ? 'Repeat: All (R)'
        : 'Repeat: Off (R)';
  }

  function cycleRepeatMode() {
    PBMod.cycleRepeat(PB);
    updateRepeatButton();
    saveSoon();
  }

  let fsMode = false;
  function updateFsContext() {
    if (!fsContextEl) return;
    fsContextEl.textContent = PB.fromQueue
      ? 'Playing From Queue'
      : (PB.contextName ? `Playing From: ${PB.contextName}` : 'Now Playing');
  }

  function setFullScreenMode(on, syncWindow = true) {
    fsMode = Boolean(on);
    document.body.classList.toggle('fs-mode', fsMode);
    updateFsContext();
    if (syncWindow && window.vibe && window.vibe.setFullScreen) {
      window.vibe.setFullScreen(fsMode);
    }
    requestAnimationFrame(resize);
  }

  // ---- Wide Dual-Channel Spectrum & Minimal Progress Rendering ----
  function resize() {
    const r = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    S.cw = Math.max(1, Math.floor(r.width * dpr));
    S.ch = Math.max(1, Math.floor(r.height * dpr));
    canvas.width = S.cw;
    canvas.height = S.ch;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = S.lastFrameTime ? (now - S.lastFrameTime) / 1000 : 0.016;
    S.lastFrameTime = now;

    // Update minimal progress bar
    const buf = S.buffer;
    if (buf) {
      const p = position();
      const pct = Math.min(100, Math.max(0, (p / buf.duration) * 100));
      progressFill.style.width = `${pct.toFixed(3)}%`;
      progressThumb.style.left = `${pct.toFixed(3)}%`;
      curEl.textContent = formatTime(p);
    } else {
      progressFill.style.width = '0%';
      progressThumb.style.left = '0%';
      curEl.textContent = '0:00';
    }

    // Sample Left & Right channel frequencies
    const active = S.playing && buf && gain.gain.value > 0;
    if (active) {
      analyserL.getByteFrequencyData(freqBytesL);
      if (buf.numberOfChannels === 1) {
        freqBytesR.set(freqBytesL);
      } else {
        analyserR.getByteFrequencyData(freqBytesR);
      }
      sampleBands(freqBytesL, logBins, bandsL);
      sampleBands(freqBytesR, logBins, bandsR);
    }

    const bassL = updateChannelMeters(levelsL, peaksL, active ? bandsL : null, dt);
    const bassR = updateChannelMeters(levelsR, peaksR, active ? bandsR : null, dt);

    // Draw wide stereo frequency spectrum
    const w = S.cw, h = S.ch;
    g.clearRect(0, 0, w, h);
    if (w <= 0 || h <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    const midY = Math.floor(h / 2);
    const padX = Math.round(10 * dpr);
    const padY = Math.round(8 * dpr);
    const maxBarH = Math.max(4, midY - padY);

    // Beat-reactive channel ambient glow
    const accRgb = themePalette.accentRgb || '76, 194, 255';
    const acc2Rgb = themePalette.accent2Rgb || '140, 122, 255';
    if (bassL > 0.02) {
      const glowL = g.createLinearGradient(0, midY, 0, 0);
      glowL.addColorStop(0, `rgba(${accRgb}, ${(bassL * 0.24).toFixed(3)})`);
      glowL.addColorStop(1, `rgba(${accRgb}, 0)`);
      g.fillStyle = glowL;
      g.fillRect(0, 0, w, midY);
    }
    if (bassR > 0.02) {
      const glowR = g.createLinearGradient(0, midY, 0, h);
      glowR.addColorStop(0, `rgba(${acc2Rgb}, ${(bassR * 0.24).toFixed(3)})`);
      glowR.addColorStop(1, `rgba(${acc2Rgb}, 0)`);
      g.fillStyle = glowR;
      g.fillRect(0, midY, w, h - midY);
    }

    // Center divider hairline
    g.fillStyle = 'rgba(255, 255, 255, 0.1)';
    g.fillRect(padX, midY, Math.max(1, w - padX * 2), Math.max(1, Math.round(dpr)));

    const usableW = Math.max(BARS * 2, w - padX * 2);
    const slotW = usableW / BARS;
    const gap = Math.max(1, Math.round(slotW * 0.26));
    const barW = Math.max(2, Math.floor(slotW - gap));
    const capH = Math.max(1.5, Math.round(2 * dpr));
    const minTick = Math.max(1.5, Math.round(2 * dpr));

    // Left channel gradient (upward) & Right channel gradient (downward)
    const gradL = g.createLinearGradient(0, midY, 0, padY);
    gradL.addColorStop(0, `rgba(${accRgb}, 0.65)`);
    gradL.addColorStop(0.55, `rgb(${accRgb})`);
    gradL.addColorStop(1, 'rgba(235, 248, 255, 0.96)');

    const gradR = g.createLinearGradient(0, midY, 0, h - padY);
    gradR.addColorStop(0, `rgba(${acc2Rgb}, 0.65)`);
    gradR.addColorStop(0.55, `rgb(${acc2Rgb})`);
    gradR.addColorStop(1, 'rgba(240, 236, 255, 0.96)');

    for (let i = 0; i < BARS; i++) {
      const x = Math.round(padX + i * slotW + (slotW - barW) / 2);

      // Left channel (top)
      const valL = Math.min(1, levelsL[i] * (1 + bassL * 0.12));
      const barHL = Math.max(minTick, Math.round(valL * maxBarH));
      g.fillStyle = valL > 0.01 ? gradL : `rgba(${accRgb}, 0.2)`;
      g.fillRect(x, midY - 1 - barHL, barW, barHL);

      if (peaksL[i] > 0.02) {
        const pyL = Math.max(padY, midY - 1 - Math.round(Math.min(1, peaksL[i]) * maxBarH) - capH);
        g.fillStyle = 'rgba(235, 248, 255, 0.85)';
        g.fillRect(x, pyL, barW, capH);
      }

      // Right channel (bottom)
      const valR = Math.min(1, levelsR[i] * (1 + bassR * 0.12));
      const barHR = Math.max(minTick, Math.round(valR * maxBarH));
      g.fillStyle = valR > 0.01 ? gradR : `rgba(${acc2Rgb}, 0.2)`;
      g.fillRect(x, midY + 2, barW, barHR);

      if (peaksR[i] > 0.02) {
        const pyR = Math.min(h - padY - capH, midY + 2 + Math.round(Math.min(1, peaksR[i]) * maxBarH));
        g.fillStyle = 'rgba(240, 236, 255, 0.85)';
        g.fillRect(x, pyR, barW, capH);
      }
    }
  }

  progressBar.addEventListener('pointerdown', (e) => {
    if (!S.buffer) return;
    progressBar.classList.add('dragging');
    const seekFromEvent = (ev) => {
      const r = progressBar.getBoundingClientRect();
      const frac = Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width));
      seek(frac * S.buffer.duration);
    };
    seekFromEvent(e);
    progressBar.setPointerCapture(e.pointerId);
    const up = () => {
      progressBar.classList.remove('dragging');
      progressBar.removeEventListener('pointermove', seekFromEvent);
      progressBar.removeEventListener('pointerup', up);
    };
    progressBar.addEventListener('pointermove', seekFromEvent);
    progressBar.addEventListener('pointerup', up);
  });

  // ---- Library Operations ----
  function addTracksToLibrary(rawTracks, opts = {}) {
    const { playFirst = false, targetPlaylistId = null } = opts;
    if (!rawTracks || !rawTracks.length) return [];
    const addedPaths = [];
    const now = Date.now();
    for (const raw of rawTracks) {
      if (!raw || !raw.path) continue;
      addedPaths.push(raw.path);
      if (!L.byPath.has(raw.path)) {
        const item = {
          path: raw.path,
          name: raw.name,
          addedAt: now,
          liked: false,
          meta: undefined,
          customMeta: null,
        };
        L.tracks.push(item);
        L.byPath.set(item.path, item);
      }
    }

    if (targetPlaylistId) {
      const pl = L.playlists.find((p) => p.id === targetPlaylistId);
      if (pl) LibMod.addTracksToPlaylist(pl, addedPaths);
    } else if (playFirst && addedPaths.length) {
      const label = addedPaths.length === 1 ? 'Added Track' : 'Added Tracks';
      playTrackList(addedPaths, label, 0);
    }

    renderAll();
    saveSoon();
    scanTags();
    return addedPaths;
  }

  function toggleLike(filePath) {
    const t = getTrack(filePath);
    if (!t) return;
    t.liked = !t.liked;
    if (filePath === PB.current) updateNowLikeButton();
    renderAll();
    saveSoon();
  }

  function removeTrackFromLibrary(filePath) {
    const idx = L.tracks.findIndex((t) => t.path === filePath);
    if (idx === -1) return;
    const wasCurrent = PB.current === filePath;
    L.tracks.splice(idx, 1);
    rebuildIndex();
    for (const pl of L.playlists) {
      pl.paths = pl.paths.filter((p) => p !== filePath);
    }
    PBMod.prunePath(PB, filePath);
    if (wasCurrent) {
      S.token++;
      S.playing = false;
      stopSource();
      S.buffer = null;
      S.offset = 0;
      progressFill.style.width = '0%';
      progressThumb.style.left = '0%';
      setPlayingUI(false);
      totEl.textContent = '0:00';
      statusEl.textContent = '';
      setArt(null);
      showMeta(null);
    }
    renderAll();
    saveNow();
  }

  function removeFolderFromLibrary(dir) {
    const toRemove = L.tracks.filter((t) => LibMod.folderOf(t.path).dir === dir).map((t) => t.path);
    for (const p of toRemove) removeTrackFromLibrary(p);
    if (V.detail && V.detail.type === 'folder' && V.detail.key === dir) {
      V.detail = null;
    }
    renderAll();
  }

  // ---- Modals (custom dark UI, no window.prompt) ----
  let modalCleanup = null;
  function closeModal() {
    modalBackdrop.classList.add('hidden');
    modalBody.textContent = '';
    modalFoot.textContent = '';
    if (modalCleanup) { modalCleanup(); modalCleanup = null; }
  }

  function openModal({ title, buildBody, buttons }) {
    closeModal();
    modalTitle.textContent = title;
    buildBody(modalBody);
    for (const b of buttons) {
      const btn = document.createElement('button');
      btn.textContent = b.label;
      btn.className = b.className || 'btn-sm';
      btn.addEventListener('click', () => b.onClick());
      modalFoot.appendChild(btn);
    }
    modalBackdrop.classList.remove('hidden');
    const firstInput = modalBody.querySelector('input');
    if (firstInput) setTimeout(() => { firstInput.focus(); firstInput.select(); }, 0);
  }

  $('modal-close').addEventListener('click', closeModal);
  modalBackdrop.addEventListener('click', (e) => { if (e.target === modalBackdrop) closeModal(); });

  function makeField(labelText, value, type = 'text', placeholder = '') {
    const wrap = document.createElement('div');
    wrap.className = 'field';
    const lbl = document.createElement('label');
    lbl.textContent = labelText;
    const inp = document.createElement('input');
    inp.type = type;
    inp.value = value ?? '';
    if (placeholder) inp.placeholder = placeholder;
    wrap.append(lbl, inp);
    return { wrap, inp };
  }

  function openEditTrackModal(filePath) {
    const t = getTrack(filePath);
    if (!t) return;
    const em = LibMod.effectiveMeta(t);
    const fTitle = makeField('Title', em.title || t.name);
    const fArtist = makeField('Artist', em.artist || '');
    const fAlbum = makeField('Album', em.album || '');
    const fYear = makeField('Year', em.year || '', 'number');
    const fTrack = makeField('Track #', em.track || '', 'number');

    const save = () => {
      LibMod.setTrackCustomMeta(t, {
        title: fTitle.inp.value,
        artist: fArtist.inp.value,
        album: fAlbum.inp.value,
        year: fYear.inp.value ? Number(fYear.inp.value) : null,
        track: fTrack.inp.value ? Number(fTrack.inp.value) : null,
      });
      if (t.path === PB.current) showMeta(t);
      closeModal();
      renderAll();
      saveNow();
    };

    openModal({
      title: 'Edit Track Info',
      buildBody: (body) => {
        const form = document.createElement('div');
        form.style.cssText = 'display:flex;flex-direction:column;gap:10px;';
        const row = document.createElement('div');
        row.className = 'field-row';
        row.append(fYear.wrap, fTrack.wrap);
        const note = document.createElement('div');
        note.style.cssText = 'font-size:11.5px;color:var(--muted);margin-top:2px;';
        note.textContent = 'Edits are saved in your VibeWin library without modifying the audio file.';
        form.append(fTitle.wrap, fArtist.wrap, fAlbum.wrap, row, note);
        form.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
        body.appendChild(form);
      },
      buttons: [
        ...(t.customMeta ? [{
          label: 'Reset to File Tags',
          className: 'btn-sm',
          onClick: () => {
            LibMod.setTrackCustomMeta(t, null);
            if (t.path === PB.current) showMeta(t);
            closeModal();
            renderAll();
            saveNow();
          },
        }] : []),
        { label: 'Cancel', className: 'btn-sm', onClick: closeModal },
        { label: 'Save', className: 'btn-sm btn-accent', onClick: save },
      ],
    });
  }

  function openEditAlbumModal(albumGroup) {
    const fAlbum = makeField('Album Name', albumGroup.isUnknown ? '' : albumGroup.name);
    const fArtist = makeField('Artist (applied to tracks in album)', albumGroup.artist && albumGroup.artist !== 'Various Artists' ? albumGroup.artist : '');

    const save = () => {
      const nextAlbum = fAlbum.inp.value.trim();
      const nextArtist = fArtist.inp.value.trim();
      LibMod.updateAlbumTracks(L.tracks, albumGroup.key, {
        album: nextAlbum || null,
        artist: nextArtist ? nextArtist : undefined,
      });
      if (V.detail && V.detail.type === 'album') {
        V.detail.key = (nextAlbum || 'Unknown Album').toLowerCase();
      }
      const cur = getTrack(PB.current);
      if (cur) showMeta(cur);
      closeModal();
      renderAll();
      saveNow();
    };

    openModal({
      title: `Edit Album (${albumGroup.tracks.length} tracks)`,
      buildBody: (body) => {
        const form = document.createElement('div');
        form.style.cssText = 'display:flex;flex-direction:column;gap:10px;';
        form.append(fAlbum.wrap, fArtist.wrap);
        form.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
        body.appendChild(form);
      },
      buttons: [
        { label: 'Cancel', className: 'btn-sm', onClick: closeModal },
        { label: 'Save', className: 'btn-sm btn-accent', onClick: save },
      ],
    });
  }

  function openEditArtistModal(artistGroup) {
    const fArtist = makeField('Artist Name', artistGroup.isUnknown ? '' : artistGroup.name);

    const save = () => {
      const nextArtist = fArtist.inp.value.trim();
      LibMod.updateArtistTracks(L.tracks, artistGroup.key, nextArtist || null);
      if (V.detail && V.detail.type === 'artist') {
        V.detail.key = (nextArtist || 'Unknown Artist').toLowerCase();
      }
      const cur = getTrack(PB.current);
      if (cur) showMeta(cur);
      closeModal();
      renderAll();
      saveNow();
    };

    openModal({
      title: `Edit Artist (${artistGroup.tracks.length} tracks)`,
      buildBody: (body) => {
        const form = document.createElement('div');
        form.style.cssText = 'display:flex;flex-direction:column;gap:10px;';
        form.append(fArtist.wrap);
        form.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
        body.appendChild(form);
      },
      buttons: [
        { label: 'Cancel', className: 'btn-sm', onClick: closeModal },
        { label: 'Save', className: 'btn-sm btn-accent', onClick: save },
      ],
    });
  }

  function openPlaylistNameModal(existingPl = null) {
    const fName = makeField('Playlist Name', existingPl ? existingPl.name : '', 'text', 'My Playlist');
    const save = () => {
      const name = fName.inp.value.trim();
      if (!name) return;
      if (existingPl) {
        LibMod.renamePlaylist(L.playlists, existingPl.id, name);
        if (PB.contextName === `Playlist: ${existingPl.name}`) PB.contextName = `Playlist: ${name}`;
      } else {
        const pl = LibMod.createPlaylist(L.playlists, name);
        if (pl) {
          V.tab = 'playlist';
          V.detail = { type: 'playlist', key: pl.id };
        }
      }
      closeModal();
      renderAll();
      saveNow();
    };

    openModal({
      title: existingPl ? 'Rename Playlist' : 'New Playlist',
      buildBody: (body) => {
        const form = document.createElement('div');
        form.style.cssText = 'display:flex;flex-direction:column;gap:10px;';
        form.append(fName.wrap);
        form.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
        body.appendChild(form);
      },
      buttons: [
        { label: 'Cancel', className: 'btn-sm', onClick: closeModal },
        { label: existingPl ? 'Save' : 'Create', className: 'btn-sm btn-accent', onClick: save },
      ],
    });
  }

  function openAddToPlaylistModal(paths) {
    const pathList = Array.isArray(paths) ? paths : [paths];
    const quickNew = makeField('Or create new playlist', '', 'text', 'New playlist name…');

    openModal({
      title: pathList.length === 1 ? 'Add to Playlist' : `Add ${pathList.length} Tracks to Playlist`,
      buildBody: (body) => {
        const list = document.createElement('div');
        list.className = 'pick-list';
        if (!L.playlists.length) {
          const emp = document.createElement('div');
          emp.className = 'q-empty';
          emp.textContent = 'No playlists yet. Create one below.';
          list.appendChild(emp);
        } else {
          for (const pl of L.playlists) {
            const row = document.createElement('div');
            row.className = 'pick-row';
            const left = document.createElement('span');
            left.textContent = pl.name;
            const right = document.createElement('span');
            right.className = 'q-cnt';
            const already = pathList.length === 1 && pl.paths.includes(pathList[0]);
            right.textContent = already ? 'Added ✓' : `${pl.paths.length} tracks`;
            if (already) row.classList.add('checked');
            row.append(left, right);
            row.addEventListener('click', () => {
              LibMod.addTracksToPlaylist(pl, pathList);
              closeModal();
              renderAll();
              saveNow();
            });
            list.appendChild(row);
          }
        }
        body.append(list, quickNew.wrap);
        quickNew.inp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && quickNew.inp.value.trim()) {
            const pl = LibMod.createPlaylist(L.playlists, quickNew.inp.value.trim());
            if (pl) LibMod.addTracksToPlaylist(pl, pathList);
            closeModal();
            renderAll();
            saveNow();
          }
        });
      },
      buttons: [
        { label: 'Close', className: 'btn-sm', onClick: closeModal },
        {
          label: 'Create & Add',
          className: 'btn-sm btn-accent',
          onClick: () => {
            const name = quickNew.inp.value.trim();
            if (!name) return;
            const pl = LibMod.createPlaylist(L.playlists, name);
            if (pl) LibMod.addTracksToPlaylist(pl, pathList);
            closeModal();
            renderAll();
            saveNow();
          },
        },
      ],
    });
  }

  function openAddSongsToPlaylistModal(pl) {
    const selected = new Set();
    const searchField = makeField('Filter library songs', '', 'search', 'Search title, artist, album…');

    openModal({
      title: `Add Songs to "${pl.name}"`,
      buildBody: (body) => {
        const list = document.createElement('div');
        list.className = 'pick-list';
        const renderPick = () => {
          list.textContent = '';
          const filtered = LibMod.filterTracks(L.tracks, searchField.inp.value);
          if (!filtered.length) {
            const emp = document.createElement('div');
            emp.className = 'q-empty';
            emp.textContent = 'No matching songs in library.';
            list.appendChild(emp);
            return;
          }
          for (const t of filtered.slice(0, 200)) {
            const em = LibMod.effectiveMeta(t);
            const row = document.createElement('div');
            row.className = 'pick-row';
            const inPl = pl.paths.includes(t.path);
            if (selected.has(t.path) || inPl) row.classList.add('checked');
            const left = document.createElement('div');
            left.style.cssText = 'min-width:0;flex:1;';
            const t1 = document.createElement('div');
            t1.className = 'q-item-title';
            t1.textContent = LibMod.displayTitle(t);
            const t2 = document.createElement('div');
            t2.className = 'q-item-sub';
            t2.textContent = byline(em) || t.path;
            left.append(t1, t2);
            const badge = document.createElement('span');
            badge.className = 'q-cnt';
            badge.textContent = inPl ? 'In playlist' : (selected.has(t.path) ? '✓' : '+');
            row.append(left, badge);
            if (!inPl) {
              row.addEventListener('click', () => {
                if (selected.has(t.path)) selected.delete(t.path);
                else selected.add(t.path);
                renderPick();
              });
            }
            list.appendChild(row);
          }
        };
        searchField.inp.addEventListener('input', renderPick);
        renderPick();
        body.append(searchField.wrap, list);
      },
      buttons: [
        { label: 'Cancel', className: 'btn-sm', onClick: closeModal },
        {
          label: 'Add Selected',
          className: 'btn-sm btn-accent',
          onClick: () => {
            if (selected.size) {
              LibMod.addTracksToPlaylist(pl, [...selected]);
              renderAll();
              saveNow();
            }
            closeModal();
          },
        },
      ],
    });
  }

  function openConfirmModal(title, message, confirmLabel, onConfirm) {
    openModal({
      title,
      buildBody: (body) => {
        const p = document.createElement('div');
        p.textContent = message;
        body.appendChild(p);
      },
      buttons: [
        { label: 'Cancel', className: 'btn-sm', onClick: closeModal },
        {
          label: confirmLabel,
          className: 'btn-sm btn-danger',
          onClick: () => { closeModal(); onConfirm(); },
        },
      ],
    });
  }

  // ---- Context Menu ----
  function hideCtxMenu() {
    ctxMenu.classList.add('hidden');
    ctxMenu.textContent = '';
  }

  function showCtxMenu(x, y, items) {
    hideCtxMenu();
    for (const item of items) {
      if (item.sep) {
        const sep = document.createElement('div');
        sep.className = 'ctx-sep';
        ctxMenu.appendChild(sep);
        continue;
      }
      const btn = document.createElement('button');
      btn.className = 'ctx-item' + (item.danger ? ' danger' : '');
      btn.textContent = item.label;
      btn.addEventListener('click', () => { hideCtxMenu(); item.action(); });
      ctxMenu.appendChild(btn);
    }
    ctxMenu.classList.remove('hidden');
    const r = ctxMenu.getBoundingClientRect();
    const left = Math.min(x, window.innerWidth - r.width - 8);
    const top = Math.min(y, window.innerHeight - r.height - 8);
    ctxMenu.style.left = `${Math.max(4, left)}px`;
    ctxMenu.style.top = `${Math.max(4, top)}px`;
  }

  window.addEventListener('click', (e) => {
    if (!ctxMenu.classList.contains('hidden') && !ctxMenu.contains(e.target)) hideCtxMenu();
  });

  function buildTrackCtxItems(t, opts = {}) {
    const { onPlay, playlistObj = null, playlistIndex = -1 } = opts;
    const items = [
      { label: '▶ Play Now', action: () => onPlay && onPlay() },
      { label: '⏭ Play Next', action: () => { PBMod.playNext(PB, t.path); renderQueue(); saveSoon(); } },
      { label: '+ Add to Queue', action: () => { PBMod.enqueue(PB, t.path); renderQueue(); saveSoon(); } },
      { sep: true },
      { label: t.liked ? '♡ Remove from Liked' : '♥ Add to Liked', action: () => toggleLike(t.path) },
      { label: '+ Add to Playlist…', action: () => openAddToPlaylistModal(t.path) },
      { label: '✎ Edit Track Info…', action: () => openEditTrackModal(t.path) },
    ];
    if (playlistObj && playlistIndex >= 0) {
      items.push({ sep: true });
      if (playlistIndex > 0) {
        items.push({
          label: '↑ Move Up in Playlist',
          action: () => { LibMod.moveTrackInPlaylist(playlistObj, playlistIndex, playlistIndex - 1); renderAll(); saveNow(); },
        });
      }
      if (playlistIndex < playlistObj.paths.length - 1) {
        items.push({
          label: '↓ Move Down in Playlist',
          action: () => { LibMod.moveTrackInPlaylist(playlistObj, playlistIndex, playlistIndex + 1); renderAll(); saveNow(); },
        });
      }
      items.push({
        label: '✕ Remove from Playlist',
        danger: true,
        action: () => { LibMod.removeTrackFromPlaylist(playlistObj, playlistIndex); renderAll(); saveNow(); },
      });
    }
    items.push({ sep: true });
    items.push({
      label: '🗑 Remove from Library',
      danger: true,
      action: () => removeTrackFromLibrary(t.path),
    });
    return items;
  }

  // ---- Navigation & Rendering ----
  function renderNav() {
    $('cnt-all').textContent = L.tracks.length;
    $('cnt-liked').textContent = L.tracks.filter((t) => t.liked).length;
    $('cnt-folders').textContent = LibMod.groupByFolder(L.tracks).length;
    $('cnt-albums').textContent = LibMod.groupByAlbum(L.tracks).length;
    $('cnt-artists').textContent = LibMod.groupByArtist(L.tracks).length;

    for (const btn of navItems) {
      btn.classList.toggle('active', btn.dataset.view === V.tab);
    }

    navPlList.textContent = '';
    for (const pl of L.playlists) {
      const li = document.createElement('li');
      li.className = 'nav-pl-item';
      if (V.tab === 'playlist' && V.detail && V.detail.key === pl.id) li.classList.add('active');

      const ico = document.createElement('span');
      ico.className = 'nav-ico';
      ico.textContent = '☰';

      const name = document.createElement('span');
      name.className = 'nav-pl-name';
      name.textContent = pl.name;
      name.title = pl.name;

      const cnt = document.createElement('span');
      cnt.className = 'nav-count nav-pl-count';
      cnt.textContent = pl.paths.length;

      const acts = document.createElement('span');
      acts.className = 'nav-pl-actions';
      const renBtn = document.createElement('button');
      renBtn.className = 'btn-icon';
      renBtn.textContent = '✎';
      renBtn.title = 'Rename playlist';
      renBtn.addEventListener('click', (e) => { e.stopPropagation(); openPlaylistNameModal(pl); });

      const delBtn = document.createElement('button');
      delBtn.className = 'btn-icon';
      delBtn.textContent = '✕';
      delBtn.title = 'Delete playlist';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openConfirmModal('Delete Playlist', `Delete playlist "${pl.name}"? Songs remain in your library.`, 'Delete', () => {
          LibMod.deletePlaylist(L.playlists, pl.id);
          if (V.tab === 'playlist' && V.detail && V.detail.key === pl.id) {
            V.tab = 'all';
            V.detail = null;
          }
          renderAll();
          saveNow();
        });
      });
      acts.append(renBtn, delBtn);

      li.append(ico, name, cnt, acts);
      li.addEventListener('click', () => {
        V.tab = 'playlist';
        V.detail = { type: 'playlist', key: pl.id };
        renderAll();
      });

      // Allow dropping files from OS onto a playlist
      li.addEventListener('dragover', (e) => { e.preventDefault(); e.stopPropagation(); li.classList.add('drag-over'); });
      li.addEventListener('dragleave', () => li.classList.remove('drag-over'));
      li.addEventListener('drop', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        dragDepth = 0;
        document.body.classList.remove('dragging');
        li.classList.remove('drag-over');
        const paths = [...e.dataTransfer.files].map((f) => window.vibe.pathForFile(f)).filter(Boolean);
        if (paths.length) {
          addTracksToLibrary(await window.vibe.expandPaths(paths), { targetPlaylistId: pl.id });
        }
      });

      navPlList.appendChild(li);
    }
  }

  function createTrackRow(t, index, contextPaths, contextName, opts = {}) {
    const { playlistObj = null, playlistIndex = -1, showReorder = false } = opts;
    const em = LibMod.effectiveMeta(t);
    const row = document.createElement('div');
    row.className = 'track-row';
    if (t.path === PB.current) row.classList.add('current');
    if (t.error) row.classList.add('error');
    row.title = t.path;

    const num = document.createElement('span');
    num.className = 'tr-num';
    num.textContent = t.path === PB.current ? '▶' : String(index + 1);

    const main = document.createElement('div');
    main.className = 'tr-main';
    const title = document.createElement('div');
    title.className = 'tr-title';
    title.textContent = LibMod.displayTitle(t);
    const sub = document.createElement('div');
    sub.className = 'tr-sub';
    sub.textContent = em.artist || 'Unknown Artist';
    main.append(title, sub);

    const album = document.createElement('div');
    album.className = 'tr-album';
    album.textContent = em.album || '';

    const dur = document.createElement('span');
    dur.className = 'tr-dur';
    dur.textContent = em.duration ? formatTime(em.duration) : '';

    const likeBtn = document.createElement('button');
    likeBtn.className = 'tr-like' + (t.liked ? ' liked' : '');
    likeBtn.textContent = t.liked ? '♥' : '♡';
    likeBtn.title = t.liked ? 'Unlike' : 'Like';
    likeBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleLike(t.path); });

    const acts = document.createElement('div');
    acts.className = 'tr-actions';

    const playNextBtn = document.createElement('button');
    playNextBtn.className = 'tr-act-btn';
    playNextBtn.textContent = 'Next';
    playNextBtn.title = 'Play Next';
    playNextBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      PBMod.playNext(PB, t.path);
      renderQueue();
      saveSoon();
    });

    const queueBtn = document.createElement('button');
    queueBtn.className = 'tr-act-btn';
    queueBtn.textContent = '+Q';
    queueBtn.title = 'Add to Queue';
    queueBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      PBMod.enqueue(PB, t.path);
      renderQueue();
      saveSoon();
    });

    const plBtn = document.createElement('button');
    plBtn.className = 'tr-act-btn';
    plBtn.textContent = '+PL';
    plBtn.title = 'Add to Playlist';
    plBtn.addEventListener('click', (e) => { e.stopPropagation(); openAddToPlaylistModal(t.path); });

    const editBtn = document.createElement('button');
    editBtn.className = 'tr-act-btn';
    editBtn.textContent = '✎';
    editBtn.title = 'Edit Track Info';
    editBtn.addEventListener('click', (e) => { e.stopPropagation(); openEditTrackModal(t.path); });

    acts.append(playNextBtn, queueBtn, plBtn, editBtn);

    if (showReorder && playlistObj && playlistIndex >= 0) {
      const upBtn = document.createElement('button');
      upBtn.className = 'tr-act-btn';
      upBtn.textContent = '↑';
      upBtn.title = 'Move Up';
      upBtn.disabled = playlistIndex === 0;
      upBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        LibMod.moveTrackInPlaylist(playlistObj, playlistIndex, playlistIndex - 1);
        renderAll();
        saveNow();
      });

      const dnBtn = document.createElement('button');
      dnBtn.className = 'tr-act-btn';
      dnBtn.textContent = '↓';
      dnBtn.title = 'Move Down';
      dnBtn.disabled = playlistIndex === playlistObj.paths.length - 1;
      dnBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        LibMod.moveTrackInPlaylist(playlistObj, playlistIndex, playlistIndex + 1);
        renderAll();
        saveNow();
      });

      const rmBtn = document.createElement('button');
      rmBtn.className = 'tr-act-btn danger';
      rmBtn.textContent = '✕';
      rmBtn.title = 'Remove from Playlist';
      rmBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        LibMod.removeTrackFromPlaylist(playlistObj, playlistIndex);
        renderAll();
        saveNow();
      });
      acts.append(upBtn, dnBtn, rmBtn);
    } else {
      const moreBtn = document.createElement('button');
      moreBtn.className = 'tr-act-btn';
      moreBtn.textContent = '⋯';
      moreBtn.title = 'More actions';
      moreBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const r = moreBtn.getBoundingClientRect();
        showCtxMenu(r.left, r.bottom + 4, buildTrackCtxItems(t, {
          onPlay: () => playTrackList(contextPaths, contextName, index),
          playlistObj,
          playlistIndex,
        }));
      });
      acts.appendChild(moreBtn);
    }

    const onPlay = () => playTrackList(contextPaths, contextName, index);
    row.addEventListener('click', onPlay);
    row.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      showCtxMenu(e.clientX, e.clientY, buildTrackCtxItems(t, {
        onPlay,
        playlistObj,
        playlistIndex,
      }));
    });

    row.append(num, main, album, dur, likeBtn, acts);
    return row;
  }

  function renderTrackListView(tracks, contextName, opts = {}) {
    const { playlistObj = null, allowSort = true, emptyText = 'No tracks yet.' } = opts;
    const filtered = LibMod.filterTracks(tracks, V.search);
    const sorted = allowSort ? LibMod.sortTracks(filtered, V.sort) : filtered;
    const paths = sorted.map((t) => t.path);

    libPlayBtn.disabled = !paths.length;
    libShuffleBtn.disabled = !paths.length;
    libQueueBtn.disabled = !paths.length;
    libPlayBtn.onclick = () => playTrackList(paths, contextName, 0, false);
    libShuffleBtn.onclick = () => playTrackList(paths, contextName, 0, true);
    libQueueBtn.onclick = () => {
      if (!paths.length) return;
      PBMod.enqueue(PB, paths);
      renderQueue();
      saveSoon();
    };

    libBody.textContent = '';
    if (!sorted.length) {
      const emp = document.createElement('div');
      emp.className = 'empty-state';
      const msg = document.createElement('div');
      msg.textContent = V.search ? 'No matching tracks.' : emptyText;
      emp.appendChild(msg);
      if (!L.tracks.length) {
        const btn = document.createElement('button');
        btn.className = 'btn-sm btn-accent';
        btn.textContent = '+ Add Music or Folder';
        btn.addEventListener('click', openDialog);
        emp.appendChild(btn);
      }
      libBody.appendChild(emp);
      return;
    }

    const list = document.createElement('div');
    list.className = 'track-list';
    const showReorder = Boolean(playlistObj && !V.search);
    sorted.forEach((t, i) => {
      const plIdx = playlistObj ? (showReorder ? i : playlistObj.paths.indexOf(t.path)) : -1;
      list.appendChild(createTrackRow(t, i, paths, contextName, {
        playlistObj,
        playlistIndex: plIdx,
        showReorder,
      }));
    });
    libBody.appendChild(list);
  }

  function resetHeaderExtras() {
    libBackBtn.classList.add('hidden');
    libSort.classList.remove('hidden');
    libPlayBtn.classList.remove('hidden');
    libShuffleBtn.classList.remove('hidden');
    libQueueBtn.classList.remove('hidden');
    libEditBtn.classList.add('hidden');
    libExtraBtn.classList.add('hidden');
    libDangerBtn.classList.add('hidden');
    libEditBtn.onclick = null;
    libExtraBtn.onclick = null;
    libDangerBtn.onclick = null;
  }

  function renderLibrary() {
    resetHeaderExtras();

    // 1. All Songs
    if (V.tab === 'all') {
      libTitleEl.textContent = 'All Songs';
      libSubEl.textContent = `${L.tracks.length} track${L.tracks.length === 1 ? '' : 's'}`;
      renderTrackListView(L.tracks, 'All Songs', {
        emptyText: 'Drop audio files or a folder anywhere, or click + Music.',
      });
      return;
    }

    // 2. Liked Songs
    if (V.tab === 'liked') {
      const liked = L.tracks.filter((t) => t.liked);
      libTitleEl.textContent = 'Liked Songs';
      libSubEl.textContent = `${liked.length} track${liked.length === 1 ? '' : 's'}`;
      renderTrackListView(liked, 'Liked Songs', {
        emptyText: 'No liked songs yet. Click ♡ on any track to add it here.',
      });
      return;
    }

    // 3. Playlist View
    if (V.tab === 'playlist' && V.detail && V.detail.type === 'playlist') {
      const pl = L.playlists.find((p) => p.id === V.detail.key);
      if (!pl) { V.tab = 'all'; V.detail = null; return renderLibrary(); }
      const tracks = pl.paths.map(getTrack).filter(Boolean);
      libSort.classList.add('hidden');
      libTitleEl.textContent = pl.name;
      libSubEl.textContent = `Playlist · ${tracks.length} track${tracks.length === 1 ? '' : 's'}`;

      libEditBtn.classList.remove('hidden');
      libEditBtn.textContent = 'Rename';
      libEditBtn.onclick = () => openPlaylistNameModal(pl);

      libExtraBtn.classList.remove('hidden');
      libExtraBtn.textContent = '+ Songs';
      libExtraBtn.onclick = () => openAddSongsToPlaylistModal(pl);

      libDangerBtn.classList.remove('hidden');
      libDangerBtn.textContent = 'Delete';
      libDangerBtn.onclick = () => openConfirmModal('Delete Playlist', `Delete playlist "${pl.name}"?`, 'Delete', () => {
        LibMod.deletePlaylist(L.playlists, pl.id);
        V.tab = 'all';
        V.detail = null;
        renderAll();
        saveNow();
      });

      renderTrackListView(tracks, `Playlist: ${pl.name}`, {
        playlistObj: pl,
        allowSort: false,
        emptyText: 'This playlist is empty. Click "+ Songs" or drop files onto it in the sidebar.',
      });
      return;
    }

    // 4. Folders (list or detail)
    if (V.tab === 'folders') {
      const folders = LibMod.groupByFolder(L.tracks);
      if (V.detail && V.detail.type === 'folder') {
        const grp = folders.find((f) => f.dir === V.detail.key);
        if (!grp) { V.detail = null; return renderLibrary(); }
        libBackBtn.classList.remove('hidden');
        libBackBtn.onclick = () => { V.detail = null; renderLibrary(); };
        libTitleEl.textContent = grp.name;
        libSubEl.textContent = `${grp.dir} · ${grp.tracks.length} track${grp.tracks.length === 1 ? '' : 's'}`;
        libDangerBtn.classList.remove('hidden');
        libDangerBtn.textContent = 'Remove Folder';
        libDangerBtn.onclick = () => openConfirmModal(
          'Remove Folder from Library',
          `Remove all ${grp.tracks.length} track(s) from "${grp.name}" out of your VibeWin library? (Files on disk will not be deleted.)`,
          'Remove',
          () => removeFolderFromLibrary(grp.dir)
        );
        renderTrackListView(grp.tracks, `Folder: ${grp.name}`);
        return;
      }

      libTitleEl.textContent = 'Folders';
      libSubEl.textContent = `${folders.length} folder${folders.length === 1 ? '' : 's'}`;
      libSort.classList.add('hidden');
      libPlayBtn.classList.add('hidden');
      libShuffleBtn.classList.add('hidden');
      libQueueBtn.classList.add('hidden');
      libExtraBtn.classList.remove('hidden');
      libExtraBtn.textContent = '+ Add Folder';
      libExtraBtn.onclick = openDialog;

      const q = V.search.trim().toLowerCase();
      const shown = q ? folders.filter((f) => f.name.toLowerCase().includes(q) || f.dir.toLowerCase().includes(q)) : folders;

      libBody.textContent = '';
      if (!shown.length) {
        const emp = document.createElement('div');
        emp.className = 'empty-state';
        emp.textContent = folders.length ? 'No matching folders.' : 'No folders in library yet. Add a folder to browse by directory.';
        libBody.appendChild(emp);
        return;
      }

      const list = document.createElement('div');
      list.className = 'group-list';
      for (const f of shown) {
        const row = document.createElement('div');
        row.className = 'group-row';
        const ico = document.createElement('span');
        ico.className = 'group-ico';
        ico.textContent = '📁';
        const main = document.createElement('div');
        main.className = 'group-main';
        const t = document.createElement('div');
        t.className = 'group-title';
        t.textContent = f.name;
        const sub = document.createElement('div');
        sub.className = 'group-sub';
        sub.textContent = `${f.tracks.length} track${f.tracks.length === 1 ? '' : 's'} · ${f.dir}`;
        main.append(t, sub);

        const acts = document.createElement('div');
        acts.className = 'group-actions';
        const pBtn = document.createElement('button');
        pBtn.className = 'btn-sm';
        pBtn.textContent = '▶';
        pBtn.title = 'Play folder';
        pBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          playTrackList(f.tracks.map((x) => x.path), `Folder: ${f.name}`, 0);
        });
        const qBtn = document.createElement('button');
        qBtn.className = 'btn-sm';
        qBtn.textContent = '+Q';
        qBtn.title = 'Add folder to queue';
        qBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          PBMod.enqueue(PB, f.tracks.map((x) => x.path));
          renderQueue();
          saveSoon();
        });
        const rmBtn = document.createElement('button');
        rmBtn.className = 'btn-sm btn-danger';
        rmBtn.textContent = '✕';
        rmBtn.title = 'Remove folder from library';
        rmBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          openConfirmModal(
            'Remove Folder',
            `Remove all ${f.tracks.length} track(s) from "${f.name}" out of your library?`,
            'Remove',
            () => removeFolderFromLibrary(f.dir)
          );
        });
        acts.append(pBtn, qBtn, rmBtn);

        row.append(ico, main, acts);
        row.addEventListener('click', () => {
          V.detail = { type: 'folder', key: f.dir };
          renderLibrary();
        });
        list.appendChild(row);
      }
      libBody.appendChild(list);
      return;
    }

    // 5. Albums (grid or detail)
    if (V.tab === 'albums') {
      const albums = LibMod.groupByAlbum(L.tracks);
      if (V.detail && V.detail.type === 'album') {
        const alb = albums.find((a) => a.key === V.detail.key);
        if (!alb) { V.detail = null; return renderLibrary(); }
        libBackBtn.classList.remove('hidden');
        libBackBtn.onclick = () => { V.detail = null; renderLibrary(); };
        libSort.classList.add('hidden');
        libTitleEl.textContent = alb.name;
        libSubEl.textContent = `${alb.artist || 'Unknown Artist'} · ${alb.tracks.length} track${alb.tracks.length === 1 ? '' : 's'}`;
        libEditBtn.classList.remove('hidden');
        libEditBtn.textContent = 'Edit Album';
        libEditBtn.onclick = () => openEditAlbumModal(alb);
        renderTrackListView(alb.tracks, `Album: ${alb.name}`, { allowSort: false });
        return;
      }

      libTitleEl.textContent = 'Albums';
      libSubEl.textContent = `${albums.length} album${albums.length === 1 ? '' : 's'}`;
      libSort.classList.add('hidden');
      libPlayBtn.classList.add('hidden');
      libShuffleBtn.classList.add('hidden');
      libQueueBtn.classList.add('hidden');

      const q = V.search.trim().toLowerCase();
      const shown = q
        ? albums.filter((a) => a.name.toLowerCase().includes(q) || (a.artist && a.artist.toLowerCase().includes(q)))
        : albums;

      libBody.textContent = '';
      if (!shown.length) {
        const emp = document.createElement('div');
        emp.className = 'empty-state';
        emp.textContent = albums.length ? 'No matching albums.' : 'No albums in library yet.';
        libBody.appendChild(emp);
        return;
      }

      const grid = document.createElement('div');
      grid.className = 'card-grid';
      for (const a of shown) {
        const card = document.createElement('div');
        card.className = 'card';

        const art = document.createElement('div');
        art.className = 'card-art';
        const img = document.createElement('img');
        img.className = 'hidden';
        const ph = document.createElement('span');
        ph.textContent = '💿';
        art.append(img, ph);
        if (a.coverPath) requestAlbumArt(a.coverPath, img, ph);

        const title = document.createElement('div');
        title.className = 'card-title';
        title.textContent = a.name;

        const sub = document.createElement('div');
        sub.className = 'card-sub';
        sub.textContent = `${a.artist || 'Unknown Artist'} · ${a.tracks.length}`;

        const foot = document.createElement('div');
        foot.className = 'card-foot';
        const pBtn = document.createElement('button');
        pBtn.className = 'btn-sm';
        pBtn.textContent = '▶ Play';
        pBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          playTrackList(a.tracks.map((x) => x.path), `Album: ${a.name}`, 0);
        });
        const eBtn = document.createElement('button');
        eBtn.className = 'btn-sm';
        eBtn.textContent = '✎';
        eBtn.title = 'Edit Album';
        eBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          openEditAlbumModal(a);
        });
        const qBtn = document.createElement('button');
        qBtn.className = 'btn-sm';
        qBtn.textContent = '+Q';
        qBtn.title = 'Add Album to Queue';
        qBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          PBMod.enqueue(PB, a.tracks.map((x) => x.path));
          renderQueue();
          saveSoon();
        });
        foot.append(pBtn, qBtn, eBtn);

        card.append(art, title, sub, foot);
        card.addEventListener('click', () => {
          V.detail = { type: 'album', key: a.key };
          renderLibrary();
        });
        grid.appendChild(card);
      }
      libBody.appendChild(grid);
      return;
    }

    // 6. Artists (list or detail)
    if (V.tab === 'artists') {
      const artists = LibMod.groupByArtist(L.tracks);
      if (V.detail && V.detail.type === 'artist') {
        const artGrp = artists.find((a) => a.key === V.detail.key);
        if (!artGrp) { V.detail = null; return renderLibrary(); }
        libBackBtn.classList.remove('hidden');
        libBackBtn.onclick = () => { V.detail = null; renderLibrary(); };
        libTitleEl.textContent = artGrp.name;
        libSubEl.textContent = `${artGrp.albumCount} album${artGrp.albumCount === 1 ? '' : 's'} · ${artGrp.tracks.length} track${artGrp.tracks.length === 1 ? '' : 's'}`;
        libEditBtn.classList.remove('hidden');
        libEditBtn.textContent = 'Edit Artist';
        libEditBtn.onclick = () => openEditArtistModal(artGrp);
        renderTrackListView(artGrp.tracks, `Artist: ${artGrp.name}`);
        return;
      }

      libTitleEl.textContent = 'Artists';
      libSubEl.textContent = `${artists.length} artist${artists.length === 1 ? '' : 's'}`;
      libSort.classList.add('hidden');
      libPlayBtn.classList.add('hidden');
      libShuffleBtn.classList.add('hidden');
      libQueueBtn.classList.add('hidden');

      const q = V.search.trim().toLowerCase();
      const shown = q ? artists.filter((a) => a.name.toLowerCase().includes(q)) : artists;

      libBody.textContent = '';
      if (!shown.length) {
        const emp = document.createElement('div');
        emp.className = 'empty-state';
        emp.textContent = artists.length ? 'No matching artists.' : 'No artists in library yet.';
        libBody.appendChild(emp);
        return;
      }

      const list = document.createElement('div');
      list.className = 'group-list';
      for (const a of shown) {
        const row = document.createElement('div');
        row.className = 'group-row';
        const ico = document.createElement('span');
        ico.className = 'group-ico';
        ico.textContent = '👤';
        const main = document.createElement('div');
        main.className = 'group-main';
        const t = document.createElement('div');
        t.className = 'group-title';
        t.textContent = a.name;
        const sub = document.createElement('div');
        sub.className = 'group-sub';
        sub.textContent = `${a.albumCount} album${a.albumCount === 1 ? '' : 's'} · ${a.tracks.length} track${a.tracks.length === 1 ? '' : 's'}`;
        main.append(t, sub);

        const acts = document.createElement('div');
        acts.className = 'group-actions';
        const pBtn = document.createElement('button');
        pBtn.className = 'btn-sm';
        pBtn.textContent = '▶';
        pBtn.title = 'Play artist';
        pBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          playTrackList(a.tracks.map((x) => x.path), `Artist: ${a.name}`, 0);
        });
        const qBtn = document.createElement('button');
        qBtn.className = 'btn-sm';
        qBtn.textContent = '+Q';
        qBtn.title = 'Add artist to queue';
        qBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          PBMod.enqueue(PB, a.tracks.map((x) => x.path));
          renderQueue();
          saveSoon();
        });
        const eBtn = document.createElement('button');
        eBtn.className = 'btn-sm';
        eBtn.textContent = '✎';
        eBtn.title = 'Rename artist';
        eBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          openEditArtistModal(a);
        });
        acts.append(pBtn, qBtn, eBtn);

        row.append(ico, main, acts);
        row.addEventListener('click', () => {
          V.detail = { type: 'artist', key: a.key };
          renderLibrary();
        });
        list.appendChild(row);
      }
      libBody.appendChild(list);
    }
  }

  // ---- Play Queue: drag-to-reorder + flowing list motion ----
  const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DRAG_THRESHOLD = 4;     // px of movement before a press becomes a drag
  let queueRendered = false;    // the very first render must not play "enter" animations
  let qDrag = null;             // pending/active drag; renderQueue() waits while it is set
  let qSuppressClick = false;   // swallow the click that follows a drop

  function snapshotTops(listEl) {
    const m = new Map();
    for (const el of listEl.children) if (el.dataset.key) m.set(el.dataset.key, el.getBoundingClientRect().top);
    return m;
  }

  // FLIP: rows are rebuilt on every render, so measure where each one WAS, then let it
  // glide from there to where it is now. A small per-row delay makes the shift ripple
  // through the list like a wave instead of moving as one block.
  function playFlip(listEl, first, enter) {
    if (reduceMotion()) return;
    const view = qScroll.getBoundingClientRect();
    const rows = [...listEl.children].filter((el) => el.dataset.key);
    const lasts = rows.map((el) => el.getBoundingClientRect().top);
    const moved = [];
    rows.forEach((el, i) => {
      const k = el.dataset.key;
      if (!first.has(k)) {
        if (enter) {
          el.classList.add('q-enter');
          el.addEventListener('animationend', () => el.classList.remove('q-enter'), { once: true });
        }
        return;
      }
      const from = first.get(k);
      const dy = from - lasts[i];
      if (Math.abs(dy) < 0.5) return;
      const h = el.offsetHeight;
      const offscreen = (from + h < view.top && lasts[i] + h < view.top) || (from > view.bottom && lasts[i] > view.bottom);
      if (offscreen) return;
      el.style.transition = 'none';
      el.style.transform = `translate3d(0, ${dy}px, 0)`;
      moved.push(el);
    });
    if (!moved.length) return;
    void listEl.offsetHeight; // commit the start positions before releasing them
    moved.forEach((el, i) => {
      el.style.transition = `transform 480ms var(--ease-flow) ${Math.min(i * 14, 150)}ms`;
      el.style.transform = '';
      el.addEventListener('transitionend', () => { el.style.transition = ''; }, { once: true });
    });
  }

  function removeQueueItem(li, index, path) {
    if (li.dataset.leaving) return;
    const commit = () => {
      li.dataset.done = '1';
      const at = PB.queue[index] === path ? index : PB.queue.indexOf(path);
      if (at >= 0) { PBMod.removeFromQueue(PB, at); saveSoon(); }
      // If several rows are collapsing at once, only the last one rebuilds the list.
      if (!qUpList.querySelector('.q-item[data-leaving]:not([data-done])')) renderQueue();
    };
    if (reduceMotion()) { commit(); return; }
    li.dataset.leaving = '1';
    li.style.height = `${li.offsetHeight}px`;
    void li.offsetHeight;
    li.classList.add('q-leave');
    li.style.height = '0px';
    setTimeout(commit, 320);
  }

  function onQueuePointerDown(e, li, path) {
    if (qDrag || e.button !== 0 || PB.queue.length < 2 || li.dataset.leaving) return;
    if (e.target.closest('.q-item-btns')) return;
    // Mouse can drag from anywhere on the row; touch/pen only from the grip so scrolling still works.
    if (e.pointerType !== 'mouse' && !e.target.closest('.q-handle')) return;
    qDrag = {
      el: li, path, pointerId: e.pointerId,
      startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY,
      active: false, settling: false, dirty: false, raf: 0,
    };
    window.addEventListener('pointermove', onQueuePointerMove);
    window.addEventListener('pointerup', onQueuePointerUp);
    window.addEventListener('pointercancel', onQueueDragAbort);
    window.addEventListener('blur', onQueueDragAbort);
    window.addEventListener('keydown', onQueueDragKey, true);
  }

  function onQueuePointerMove(e) {
    const d = qDrag;
    if (!d || e.pointerId !== d.pointerId) return;
    d.x = e.clientX; d.y = e.clientY;
    if (!d.active && !d.settling && Math.hypot(d.x - d.startX, d.y - d.startY) > DRAG_THRESHOLD) activateQueueDrag(d);
  }

  function activateQueueDrag(d) {
    const items = [...qUpList.children].filter((c) => c.classList.contains('q-item') && !c.dataset.leaving);
    d.items = items;
    d.pos = items.indexOf(d.el);
    if (d.pos < 0 || items.length < 2) { finishQueueDrag(false); return; }
    d.tops = items.map((c) => c.offsetTop);
    d.heights = items.map((c) => c.offsetHeight);
    d.step = d.heights[d.pos] + (parseFloat(getComputedStyle(qUpList).rowGap) || 0);
    d.grab = d.startY - d.el.getBoundingClientRect().top;
    d.cur = 0;
    d.to = d.pos;
    d.active = true;
    qSuppressClick = true;
    qUpList.classList.add('q-reordering');
    d.el.classList.add('q-drag-item');
    document.body.classList.add('q-dragging');
    d.raf = requestAnimationFrame(queueDragFrame);
  }

  function applyQueueShifts(d) {
    const sh = VReorder.slotShifts(d.items.length, d.pos, d.to, d.step);
    d.items.forEach((el, j) => {
      if (j !== d.pos) el.style.transform = sh[j] ? `translate3d(0, ${sh[j]}px, 0)` : '';
    });
  }

  function queueDragFrame() {
    const d = qDrag;
    if (!d || !d.active || d.settling) return;
    // Edge auto-scroll while dragging near the top/bottom of the queue pane
    const cr = qScroll.getBoundingClientRect();
    const edge = 44;
    if (d.y < cr.top + edge) qScroll.scrollTop -= 14 * Math.min(1, (cr.top + edge - d.y) / edge);
    else if (d.y > cr.bottom - edge) qScroll.scrollTop += 14 * Math.min(1, (d.y - (cr.bottom - edge)) / edge);

    const n = d.tops.length;
    const base = d.tops[d.pos];
    const minTop = d.tops[0];
    const maxTop = d.tops[n - 1] + d.heights[n - 1] - d.heights[d.pos];
    const wantTop = VReorder.clamp(d.y - qUpList.getBoundingClientRect().top - d.grab, minTop, maxTop);
    // The lifted row trails the pointer slightly (like it has weight in water) and leans into the motion.
    const prev = d.cur;
    const goal = wantTop - base;
    d.cur += (goal - d.cur) * 0.38;
    if (Math.abs(goal - d.cur) < 0.4) d.cur = goal;   // land exactly; an endless lerp tail breaks edge ties
    const tilt = VReorder.clamp((d.cur - prev) * 0.14, -1.6, 1.6);
    d.el.style.transform = `translate3d(0, ${d.cur.toFixed(2)}px, 0) rotate(${tilt.toFixed(2)}deg) scale(1.03)`;

    // Pick the slot from where the pointer is (not the trailing visual) so the gap opens promptly.
    const to = VReorder.targetIndex(d.tops, d.heights, d.pos, wantTop);
    if (to !== d.to) { d.to = to; applyQueueShifts(d); }
    d.raf = requestAnimationFrame(queueDragFrame);
  }

  function endQueueDragListeners() {
    window.removeEventListener('pointermove', onQueuePointerMove);
    window.removeEventListener('pointerup', onQueuePointerUp);
    window.removeEventListener('pointercancel', onQueueDragAbort);
    window.removeEventListener('blur', onQueueDragAbort);
    window.removeEventListener('keydown', onQueueDragKey, true);
  }

  function onQueuePointerUp(e) {
    if (qDrag && e.pointerId === qDrag.pointerId) finishQueueDrag(true);
  }
  function onQueueDragAbort() {
    if (qDrag && !qDrag.settling) finishQueueDrag(false);
  }
  function onQueueDragKey(e) {
    if (e.key !== 'Escape' || !qDrag || qDrag.settling) return;
    e.preventDefault();
    e.stopPropagation();
    finishQueueDrag(false);
  }

  function finishQueueDrag(commit) {
    const d = qDrag;
    if (!d || d.settling) return;
    endQueueDragListeners();
    cancelAnimationFrame(d.raf);
    if (!d.active) {            // it was just a click; let the row's click handler run
      qDrag = null;
      if (d.dirty) renderQueue();
      return;
    }
    setTimeout(() => { qSuppressClick = false; }, 60);
    document.body.classList.remove('q-dragging');

    let to = commit ? d.to : d.pos;
    if (to !== d.pos) {
      // Commit to playback state immediately so "next" already follows the new order.
      const qFrom = Number(d.items[d.pos].dataset.qi);
      const qTo = Number(d.items[to].dataset.qi);
      if (PB.queue[qFrom] === d.path && PBMod.moveInQueue(PB, qFrom, qTo)) saveSoon();
      else to = d.pos;          // queue changed under us; just settle back
    }
    // Settle: the lifted row glides into its slot while the rest finish opening/closing the gap.
    d.settling = true;
    d.to = to;
    applyQueueShifts(d);
    const offset = VReorder.slotTop(d.tops, d.heights, d.pos, to) - d.tops[d.pos];
    d.el.classList.add('q-settle');
    d.el.style.transform = `translate3d(0, ${offset}px, 0)`;
    const done = () => {
      if (qDrag !== d) return;
      qDrag = null;
      renderQueue();            // rebuilt rows land exactly where they already are, so nothing jumps
    };
    d.el.addEventListener('transitionend', (ev) => { if (ev.propertyName === 'transform') done(); });
    setTimeout(done, 520);
  }

  function makeQueueRow(t, subText, buttons = [], opts = {}) {
    const li = document.createElement('li');
    li.className = 'q-item';
    li.title = t.path;
    if (opts.handle) {
      const grip = document.createElement('span');
      grip.className = 'q-handle';
      grip.title = 'Drag to reorder';
      grip.setAttribute('aria-hidden', 'true');
      li.appendChild(grip);
    }
    const main = document.createElement('div');
    main.className = 'q-item-main';
    const title = document.createElement('div');
    title.className = 'q-item-title';
    title.textContent = LibMod.displayTitle(t);
    const sub = document.createElement('div');
    sub.className = 'q-item-sub';
    sub.textContent = subText;
    main.append(title, sub);
    li.appendChild(main);

    if (buttons.length) {
      const btns = document.createElement('div');
      btns.className = 'q-item-btns';
      for (const b of buttons) {
        const btn = document.createElement('button');
        btn.className = 'btn-icon';
        btn.textContent = b.label;
        btn.title = b.title;
        btn.disabled = Boolean(b.disabled);
        btn.addEventListener('click', (e) => { e.stopPropagation(); b.onClick(); });
        btns.appendChild(btn);
      }
      li.appendChild(btns);
    }
    return li;
  }

  function renderQueue() {
    if (qDrag) { qDrag.dirty = true; return; }   // never rebuild rows under the user's finger
    // Let a row that is folding shut finish; its commit() rebuilds the list when the last one is done.
    if (qUpList.querySelector('.q-item[data-leaving]:not([data-done])')) return;
    const scrollTop = qScroll.scrollTop;
    const firstUp = snapshotTops(qUpList);
    const firstCtx = snapshotTops(qCtxList);

    // Now Playing
    const cur = getTrack(PB.current);
    qNowEl.textContent = '';
    if (cur) {
      qNowWrap.classList.remove('hidden');
      const em = LibMod.effectiveMeta(cur);
      const nowItem = makeQueueRow(cur, em.artist || 'Unknown Artist');
      nowItem.classList.add('now');
      qNowEl.appendChild(nowItem);
    } else {
      qNowWrap.classList.add('hidden');
    }

    // Up Next (explicit queue): draggable rows
    qUpList.textContent = '';
    qUpList.classList.remove('q-reordering');
    qUpCount.textContent = PB.queue.length ? String(PB.queue.length) : '';
    qUpEmpty.classList.toggle('hidden', PB.queue.length > 0);
    const upSeen = new Map();
    PB.queue.forEach((p, i) => {
      const t = getTrack(p);
      if (!t) return;
      const em = LibMod.effectiveMeta(t);
      const li = makeQueueRow(t, em.artist || 'Unknown Artist', [
        {
          label: '✕',
          title: 'Remove from Queue',
          onClick: () => removeQueueItem(li, i, p),
        },
      ], { handle: true });
      const n = upSeen.get(p) || 0;
      upSeen.set(p, n + 1);
      li.dataset.key = `${p}#${n}`;   // stable identity (a song can be queued twice)
      li.dataset.qi = String(i);      // index in PB.queue
      li.addEventListener('pointerdown', (e) => onQueuePointerDown(e, li, p));
      li.addEventListener('click', () => {
        if (qSuppressClick || li.dataset.leaving) return;
        const nextPath = PBMod.playQueuedAt(PB, i);
        if (nextPath) {
          saveSoon();
          loadTrack(nextPath, true);
        }
      });
      qUpList.appendChild(li);
    });

    // Upcoming from Context
    const upcoming = PBMod.getUpcomingFromContext(PB, 60);
    qCtxTitle.textContent = `${PB.shuffle ? 'Shuffled' : 'Next'} From: ${PB.contextName}`;
    qCtxCount.textContent = upcoming.length ? String(upcoming.length) : '';
    qCtxList.textContent = '';
    const ctxSeen = new Map();
    for (const item of upcoming) {
      const t = getTrack(item.path);
      if (!t) continue;
      const em = LibMod.effectiveMeta(t);
      const li = makeQueueRow(t, em.artist || 'Unknown Artist');
      const n = ctxSeen.get(item.path) || 0;
      ctxSeen.set(item.path, n + 1);
      li.dataset.key = `${item.path}#${n}`;
      li.addEventListener('click', () => {
        const p = PBMod.jumpToContextIndex(PB, item.contextIndex);
        if (p) {
          saveSoon();
          loadTrack(p, true);
        }
      });
      qCtxList.appendChild(li);
    }

    if (qScroll.scrollTop !== scrollTop) qScroll.scrollTop = scrollTop;
    playFlip(qUpList, firstUp, queueRendered);
    playFlip(qCtxList, firstCtx, false);
    queueRendered = true;
  }

  function renderPlaybackUI() {
    updateNowLikeButton();
    updateFsContext();
    renderQueue();
    // Lightweight highlight update in track rows without losing scroll position if possible,
    // or update current class directly on existing rows:
    const rows = libBody.querySelectorAll('.track-row');
    if (rows.length) {
      // If library structure hasn't changed, updating classes keeps scroll smooth;
      // on edit/add/remove we call renderAll() which rebuilds.
      renderLibraryKeepScroll();
    }
  }

  function renderLibraryKeepScroll() {
    const scrollTop = libBody.scrollTop;
    renderLibrary();
    libBody.scrollTop = scrollTop;
  }

  function renderAll() {
    const scrollTop = libBody.scrollTop;
    renderNav();
    renderLibrary();
    libBody.scrollTop = scrollTop;
    renderQueue();
    updateNowLikeButton();
  }

  // ---- Drag & Drop ----
  let dragDepth = 0;
  window.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; document.body.classList.add('dragging'); });
  window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dragging'); } });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', async (e) => {
    e.preventDefault();
    dragDepth = 0;
    document.body.classList.remove('dragging');
    const paths = [...e.dataTransfer.files].map((f) => window.vibe.pathForFile(f)).filter(Boolean);
    if (!paths.length) return;
    const expanded = await window.vibe.expandPaths(paths);
    const targetPl = V.tab === 'playlist' && V.detail && V.detail.type === 'playlist' ? V.detail.key : null;
    addTracksToLibrary(expanded, { playFirst: !targetPl, targetPlaylistId: targetPl });
  });

  async function openDialog() {
    const tracks = await window.vibe.openDialog();
    addTracksToLibrary(tracks, { playFirst: !PB.current });
  }

  // ---- Event Listeners ----
  for (const btn of navItems) {
    btn.addEventListener('click', () => {
      V.tab = btn.dataset.view;
      V.detail = null;
      renderAll();
    });
  }

  $('add-music').addEventListener('click', openDialog);
  $('new-playlist').addEventListener('click', () => openPlaylistNameModal(null));
  libSearch.addEventListener('input', (e) => { V.search = e.target.value; renderLibrary(); });
  libSort.addEventListener('change', (e) => { V.sort = e.target.value; renderLibrary(); });

  playBtn.addEventListener('click', toggle);
  $('next').addEventListener('click', () => next(false));
  $('prev').addEventListener('click', prev);
  shuffleBtn.addEventListener('click', toggleShuffleMode);
  repeatBtn.addEventListener('click', cycleRepeatMode);
  likeCurBtn.addEventListener('click', () => { if (PB.current) toggleLike(PB.current); });
  plCurBtn.addEventListener('click', () => { if (PB.current) openAddToPlaylistModal(PB.current); });
  editCurBtn.addEventListener('click', () => { if (PB.current) openEditTrackModal(PB.current); });
  artBox.addEventListener('click', () => setFullScreenMode(!fsMode, true));
  fsBtn.addEventListener('click', () => setFullScreenMode(!fsMode, true));
  fsExitBtn.addEventListener('click', () => setFullScreenMode(false, true));
  if (window.vibe && window.vibe.onFullScreenChange) {
    window.vibe.onFullScreenChange((isWinFs) => {
      if (!isWinFs && fsMode) setFullScreenMode(false, false);
    });
  }
  muteBtn.addEventListener('click', toggleMute);
  volSlider.addEventListener('input', (e) => { setVolume(parseFloat(e.target.value)); saveSoon(); });

  $('toggle-queue').addEventListener('click', (e) => {
    const hidden = document.body.classList.toggle('queue-hidden');
    e.currentTarget.classList.toggle('active', !hidden);
  });

  $('clear-queue').addEventListener('click', () => {
    PBMod.clearQueue(PB);
    renderQueue();
    saveSoon();
  });

  window.addEventListener('keydown', (e) => {
    if (!modalBackdrop.classList.contains('hidden')) {
      if (e.key === 'Escape') closeModal();
      return;
    }
    if (e.key === 'Escape' && !optsPop.classList.contains('hidden')) {
      e.preventDefault();
      setOptsOpen(false);
      return;
    }
    if (e.key === 'Escape' && fsMode) {
      e.preventDefault();
      setFullScreenMode(false, true);
      return;
    }
    const tag = e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.ctrlKey && e.key.toLowerCase() === 'o') { e.preventDefault(); return openDialog(); }
    switch (e.key) {
      case ' ': e.preventDefault(); toggle(); break;
      case 'ArrowRight': seek(position() + 5); break;
      case 'ArrowLeft': seek(position() - 5); break;
      case 'ArrowUp':
        e.preventDefault();
        setVolume(gain.gain.value + 0.05);
        saveSoon();
        break;
      case 'ArrowDown':
        e.preventDefault();
        setVolume(gain.gain.value - 0.05);
        saveSoon();
        break;
      case 'n': case 'N': next(false); break;
      case 'p': case 'P': prev(); break;
      case 's': case 'S': toggleShuffleMode(); break;
      case 'r': case 'R': cycleRepeatMode(); break;
      case 'l': case 'L': if (PB.current) toggleLike(PB.current); break;
      case 'm': case 'M': toggleMute(); break;
      case 'f': case 'F': setFullScreenMode(!fsMode, true); break;
    }
  });

  // Media keys (hardware) and system-tray playback commands
  if (window.vibe && window.vibe.onMediaCommand) {
    window.vibe.onMediaCommand((cmd) => {
      if (cmd === 'play-pause') toggle();
      else if (cmd === 'next') next(false);
      else if (cmd === 'previous') prev();
      else if (cmd === 'stop') pause();
    });
  }

  // ---- Session Restore ----
  async function restoreSession() {
    try {
      const st = parseState(localStorage.getItem(KEY));
      if (st.volume !== null) {
        setVolume(st.volume);
      }

      // Collect all candidate paths to verify existence on disk
      const allPaths = new Set();
      for (const item of st.library) allPaths.add(item.path);
      for (const p of st.contextPaths) allPaths.add(p);
      for (const p of st.queue) allPaths.add(p);
      for (const pl of st.playlists) {
        for (const p of pl.paths) allPaths.add(p);
      }

      if (allPaths.size > 0) {
        const existing = await window.vibe.expandPaths([...allPaths]);
        const existingMap = new Map(existing.map((e) => [e.path, e]));

        L.tracks = st.library
          .filter((item) => existingMap.has(item.path))
          .map((item) => ({
            ...item,
            name: item.name || existingMap.get(item.path).name,
          }));
        rebuildIndex();
        for (const p of [...st.contextPaths, ...st.queue]) {
          if (existingMap.has(p) && !L.byPath.has(p)) {
            const info = existingMap.get(p);
            const item = { path: info.path, name: info.name, addedAt: 0, liked: false, meta: undefined, customMeta: null };
            L.tracks.push(item);
            L.byPath.set(p, item);
          }
        }

        L.playlists = st.playlists.map((pl) => ({
          ...pl,
          paths: pl.paths.filter((p) => existingMap.has(p)),
        }));

        const validCtx = st.contextPaths.filter((p) => existingMap.has(p));
        const validQueue = st.queue.filter((p) => existingMap.has(p));
        const validCurrent = st.current && existingMap.has(st.current) ? st.current : null;

        PB.shuffle = st.shuffle;
        updateShuffleButton();
        PB.repeat = st.repeat || 'off';
        updateRepeatButton();
        PB.queue = validQueue;

        if (validCtx.length) {
          const idx = validCurrent ? Math.max(0, validCtx.indexOf(validCurrent)) : 0;
          PBMod.setContext(PB, validCtx, st.contextName, idx, { recordHistory: false });
          if (validCurrent && validCtx.indexOf(validCurrent) === -1) {
            // Current track came from queue
            PB.current = validCurrent;
            PB.fromQueue = true;
          }
          loadTrack(PB.current, false, st.offset);
        } else if (validCurrent) {
          PB.current = validCurrent;
          loadTrack(validCurrent, false, st.offset);
        }
      } else {
        PB.shuffle = st.shuffle;
        updateShuffleButton();
        PB.repeat = st.repeat || 'off';
        updateRepeatButton();
      }
    } catch {}

    restored = true;
    renderAll();
    scanTags();
  }

  window.addEventListener('resize', resize);
  new ResizeObserver(resize).observe(canvas);
  resize();
  requestAnimationFrame(frame);
  restoreSession();
})();
