// Session & library persistence helpers: what we save, and how we sanitize it on load.
const KEY = 'vibewin.state.v1';
const MAX_TRACKS = 5000;
const MAX_PLAYLISTS = 200;

const cleanStr = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
const cleanNum = (v) => (Number.isFinite(v) && v >= 0 ? v : null);

function sanitizeMeta(m) {
  if (!m || typeof m !== 'object') return null;
  const out = {
    title: cleanStr(m.title),
    artist: cleanStr(m.artist),
    album: cleanStr(m.album),
    year: cleanNum(m.year),
    track: cleanNum(m.track),
    duration: cleanNum(m.duration),
  };
  if (!out.title && !out.artist && !out.album && out.year === null && out.track === null && out.duration === null) {
    return null;
  }
  return out;
}

function sanitizePaths(arr) {
  if (!Array.isArray(arr)) return [];
  return arr.filter((p) => typeof p === 'string' && p).slice(0, MAX_TRACKS);
}

function sanitizeLibraryItem(item) {
  if (!item || typeof item !== 'object' || typeof item.path !== 'string' || !item.path) return null;
  const dot = item.path.lastIndexOf('.');
  const slash = Math.max(item.path.lastIndexOf('/'), item.path.lastIndexOf('\\'));
  const fallbackName = item.path.slice(slash + 1, dot > slash ? dot : undefined) || item.path;
  return {
    path: item.path,
    name: typeof item.name === 'string' && item.name ? item.name : fallbackName,
    addedAt: Number.isFinite(item.addedAt) ? item.addedAt : 0,
    liked: Boolean(item.liked),
    meta: item.meta === undefined ? undefined : sanitizeMeta(item.meta),
    customMeta: sanitizeMeta(item.customMeta),
  };
}

function sanitizePlaylists(arr) {
  if (!Array.isArray(arr)) return [];
  const out = [];
  const seen = new Set();
  for (const pl of arr.slice(0, MAX_PLAYLISTS)) {
    if (!pl || typeof pl !== 'object') continue;
    const id = typeof pl.id === 'string' && pl.id ? pl.id : null;
    const name = typeof pl.name === 'string' && pl.name.trim() ? pl.name.trim() : null;
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      name,
      paths: sanitizePaths(pl.paths),
      createdAt: Number.isFinite(pl.createdAt) ? pl.createdAt : 0,
    });
  }
  return out;
}

function makeState({
  paths,
  library,
  playlists,
  contextPaths,
  contextName,
  queue,
  shuffle,
  repeat,
  current,
  offset,
  volume,
} = {}) {
  const ctxPaths = sanitizePaths(contextPaths !== undefined ? contextPaths : paths);
  const lib = Array.isArray(library)
    ? library.map(sanitizeLibraryItem).filter(Boolean).slice(0, MAX_TRACKS)
    : [];
  return {
    v: 2,
    paths: ctxPaths,
    library: lib,
    playlists: sanitizePlaylists(playlists),
    contextPaths: ctxPaths,
    contextName: typeof contextName === 'string' && contextName ? contextName : 'All Songs',
    queue: sanitizePaths(queue),
    shuffle: Boolean(shuffle),
    repeat: repeat === 'all' || repeat === 'one' ? repeat : 'off',
    current: typeof current === 'string' && current ? current : null,
    offset: Number.isFinite(offset) && offset > 0 ? Math.round(offset * 10) / 10 : 0,
    volume: Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : 0.9,
  };
}

// Accepts the raw string from storage; never throws; returns safe defaults on bad data.
function parseState(raw) {
  const out = {
    paths: [],
    library: [],
    playlists: [],
    contextPaths: [],
    contextName: 'All Songs',
    queue: [],
    shuffle: false,
    repeat: 'off',
    current: null,
    offset: 0,
    volume: null,
  };
  let o;
  try { o = JSON.parse(raw); } catch { return out; }
  if (!o || typeof o !== 'object') return out;

  const legacyPaths = sanitizePaths(o.paths);
  out.paths = legacyPaths;
  out.contextPaths = Array.isArray(o.contextPaths) ? sanitizePaths(o.contextPaths) : legacyPaths;
  if (typeof o.contextName === 'string' && o.contextName) out.contextName = o.contextName;

  if (Array.isArray(o.library)) {
    const seen = new Set();
    for (const rawItem of o.library.slice(0, MAX_TRACKS)) {
      const item = sanitizeLibraryItem(rawItem);
      if (item && !seen.has(item.path)) {
        seen.add(item.path);
        out.library.push(item);
      }
    }
  } else if (legacyPaths.length) {
    // Migrate v1 flat playlist into v2 library
    const seen = new Set();
    for (const p of legacyPaths) {
      if (seen.has(p)) continue;
      seen.add(p);
      const item = sanitizeLibraryItem({ path: p });
      if (item) out.library.push(item);
    }
  }

  out.playlists = sanitizePlaylists(o.playlists);
  out.queue = sanitizePaths(o.queue);
  out.shuffle = Boolean(o.shuffle);
  out.repeat = o.repeat === 'all' || o.repeat === 'one' ? o.repeat : 'off';
  if (typeof o.current === 'string' && o.current) out.current = o.current;
  if (Number.isFinite(o.offset) && o.offset > 0) out.offset = o.offset;
  if (Number.isFinite(o.volume)) out.volume = Math.min(1, Math.max(0, o.volume));
  return out;
}

if (typeof module !== 'undefined') module.exports = { KEY, makeState, parseState, sanitizeMeta };
if (typeof window !== 'undefined') window.VibeState = { KEY, makeState, parseState, sanitizeMeta };
