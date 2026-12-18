// Pure library query, grouping, and editing helpers (shared by renderer and tests).

const clean = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);

function effectiveMeta(track) {
  const m = (track && track.meta) || {};
  const c = (track && track.customMeta) || {};
  return {
    title: c.title !== undefined && c.title !== null ? c.title : (m.title || null),
    artist: c.artist !== undefined && c.artist !== null ? c.artist : (m.artist || null),
    album: c.album !== undefined && c.album !== null ? c.album : (m.album || null),
    year: c.year !== undefined && c.year !== null ? c.year : (m.year || null),
    track: c.track !== undefined && c.track !== null ? c.track : (m.track || null),
    duration: m.duration || null,
  };
}

function displayTitle(track) {
  const em = effectiveMeta(track);
  return em.title || track.name || track.path;
}

function folderOf(filePath) {
  if (!filePath) return { dir: '', name: '' };
  const sep = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'));
  if (sep <= 0) return { dir: filePath, name: filePath };
  let dir = filePath.slice(0, sep);
  // Keep Windows drive root like "C:\" intact
  if (/^[A-Za-z]:$/.test(dir)) dir += filePath[sep];
  const prevSep = Math.max(dir.lastIndexOf('/'), dir.lastIndexOf('\\'));
  const name = prevSep >= 0 && prevSep < dir.length - 1 ? dir.slice(prevSep + 1) : dir;
  return { dir, name };
}

function groupByFolder(tracks) {
  const map = new Map();
  for (const t of tracks) {
    const { dir, name } = folderOf(t.path);
    let grp = map.get(dir);
    if (!grp) {
      grp = { dir, name, tracks: [] };
      map.set(dir, grp);
    }
    grp.tracks.push(t);
  }
  return [...map.values()].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  );
}

function sortAlbumTracks(tracks) {
  return [...tracks].sort((a, b) => {
    const ma = effectiveMeta(a);
    const mb = effectiveMeta(b);
    const ta = ma.track != null ? ma.track : 99999;
    const tb = mb.track != null ? mb.track : 99999;
    if (ta !== tb) return ta - tb;
    return displayTitle(a).localeCompare(displayTitle(b), undefined, { numeric: true, sensitivity: 'base' });
  });
}

function groupByAlbum(tracks) {
  const map = new Map();
  for (const t of tracks) {
    const em = effectiveMeta(t);
    const albumName = em.album || 'Unknown Album';
    const key = albumName.toLowerCase();
    let grp = map.get(key);
    if (!grp) {
      grp = { key, name: albumName, artists: new Set(), tracks: [], isUnknown: !em.album };
      map.set(key, grp);
    }
    if (em.artist) grp.artists.add(em.artist);
    grp.tracks.push(t);
  }
  const out = [...map.values()].map((g) => {
    const sorted = sortAlbumTracks(g.tracks);
    let artist = null;
    if (g.artists.size === 1) artist = [...g.artists][0];
    else if (g.artists.size > 1) artist = 'Various Artists';
    return {
      key: g.key,
      name: g.name,
      artist,
      isUnknown: g.isUnknown,
      tracks: sorted,
      coverPath: sorted[0] ? sorted[0].path : null,
    };
  });
  return out.sort((a, b) => {
    if (a.isUnknown !== b.isUnknown) return a.isUnknown ? 1 : -1;
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  });
}

function groupByArtist(tracks) {
  const map = new Map();
  for (const t of tracks) {
    const em = effectiveMeta(t);
    const artistName = em.artist || 'Unknown Artist';
    const key = artistName.toLowerCase();
    let grp = map.get(key);
    if (!grp) {
      grp = { key, name: artistName, albums: new Set(), tracks: [], isUnknown: !em.artist };
      map.set(key, grp);
    }
    if (em.album) grp.albums.add(em.album.toLowerCase());
    grp.tracks.push(t);
  }
  const out = [...map.values()].map((g) => ({
    key: g.key,
    name: g.name,
    isUnknown: g.isUnknown,
    albumCount: g.albums.size,
    tracks: [...g.tracks].sort((a, b) =>
      displayTitle(a).localeCompare(displayTitle(b), undefined, { numeric: true, sensitivity: 'base' })
    ),
  }));
  return out.sort((a, b) => {
    if (a.isUnknown !== b.isUnknown) return a.isUnknown ? 1 : -1;
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  });
}

function filterTracks(tracks, query) {
  const q = typeof query === 'string' ? query.trim().toLowerCase() : '';
  if (!q) return tracks;
  return tracks.filter((t) => {
    const em = effectiveMeta(t);
    return (
      (em.title && em.title.toLowerCase().includes(q)) ||
      (em.artist && em.artist.toLowerCase().includes(q)) ||
      (em.album && em.album.toLowerCase().includes(q)) ||
      (t.name && t.name.toLowerCase().includes(q)) ||
      t.path.toLowerCase().includes(q)
    );
  });
}

function sortTracks(tracks, mode) {
  if (!mode || mode === 'added') return tracks;
  const copy = [...tracks];
  copy.sort((a, b) => {
    const ma = effectiveMeta(a);
    const mb = effectiveMeta(b);
    if (mode === 'title') {
      return displayTitle(a).localeCompare(displayTitle(b), undefined, { numeric: true, sensitivity: 'base' });
    }
    if (mode === 'artist') {
      const aa = ma.artist || '\uffff';
      const ab = mb.artist || '\uffff';
      const cmp = aa.localeCompare(ab, undefined, { numeric: true, sensitivity: 'base' });
      return cmp !== 0 ? cmp : displayTitle(a).localeCompare(displayTitle(b), undefined, { numeric: true, sensitivity: 'base' });
    }
    if (mode === 'album') {
      const aa = ma.album || '\uffff';
      const ab = mb.album || '\uffff';
      const cmp = aa.localeCompare(ab, undefined, { numeric: true, sensitivity: 'base' });
      if (cmp !== 0) return cmp;
      const ta = ma.track != null ? ma.track : 99999;
      const tb = mb.track != null ? mb.track : 99999;
      return ta !== tb ? ta - tb : displayTitle(a).localeCompare(displayTitle(b), undefined, { numeric: true, sensitivity: 'base' });
    }
    return 0;
  });
  return copy;
}

function setTrackCustomMeta(track, patch) {
  if (!patch) {
    track.customMeta = null;
    return track;
  }
  const next = {
    title: clean(patch.title),
    artist: clean(patch.artist),
    album: clean(patch.album),
    year: Number.isFinite(patch.year) && patch.year > 0 ? Math.floor(patch.year) : null,
    track: Number.isFinite(patch.track) && patch.track > 0 ? Math.floor(patch.track) : null,
  };
  if (!next.title && !next.artist && !next.album && next.year === null && next.track === null) {
    track.customMeta = null;
  } else {
    track.customMeta = next;
  }
  return track;
}

function updateAlbumTracks(tracks, albumKey, { album, artist }) {
  let updated = 0;
  for (const t of tracks) {
    const em = effectiveMeta(t);
    const key = (em.album || 'Unknown Album').toLowerCase();
    if (key !== albumKey) continue;
    const cm = { ...(t.customMeta || {}) };
    if (album !== undefined) cm.album = clean(album);
    if (artist !== undefined) cm.artist = clean(artist);
    setTrackCustomMeta(t, {
      title: cm.title !== undefined ? cm.title : em.title,
      artist: cm.artist !== undefined ? cm.artist : em.artist,
      album: cm.album !== undefined ? cm.album : em.album,
      year: cm.year !== undefined ? cm.year : em.year,
      track: cm.track !== undefined ? cm.track : em.track,
    });
    updated++;
  }
  return updated;
}

function updateArtistTracks(tracks, artistKey, newArtistName) {
  let updated = 0;
  const nextArtist = clean(newArtistName);
  for (const t of tracks) {
    const em = effectiveMeta(t);
    const key = (em.artist || 'Unknown Artist').toLowerCase();
    if (key !== artistKey) continue;
    setTrackCustomMeta(t, {
      title: em.title,
      artist: nextArtist,
      album: em.album,
      year: em.year,
      track: em.track,
    });
    updated++;
  }
  return updated;
}

function createPlaylist(playlists, name) {
  const trimmed = clean(name);
  if (!trimmed) return null;
  const id = `pl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const pl = { id, name: trimmed, paths: [], createdAt: Date.now() };
  playlists.push(pl);
  return pl;
}

function renamePlaylist(playlists, id, newName) {
  const trimmed = clean(newName);
  if (!trimmed) return false;
  const pl = playlists.find((p) => p.id === id);
  if (!pl) return false;
  pl.name = trimmed;
  return true;
}

function deletePlaylist(playlists, id) {
  const idx = playlists.findIndex((p) => p.id === id);
  if (idx === -1) return false;
  playlists.splice(idx, 1);
  return true;
}

function addTracksToPlaylist(playlist, paths) {
  if (!playlist) return 0;
  const existing = new Set(playlist.paths);
  let added = 0;
  for (const p of paths) {
    if (typeof p === 'string' && p && !existing.has(p)) {
      existing.add(p);
      playlist.paths.push(p);
      added++;
    }
  }
  return added;
}

function removeTrackFromPlaylist(playlist, index) {
  if (!playlist || index < 0 || index >= playlist.paths.length) return false;
  playlist.paths.splice(index, 1);
  return true;
}

function moveTrackInPlaylist(playlist, fromIndex, toIndex) {
  if (
    !playlist ||
    fromIndex < 0 || fromIndex >= playlist.paths.length ||
    toIndex < 0 || toIndex >= playlist.paths.length ||
    fromIndex === toIndex
  ) return false;
  const [item] = playlist.paths.splice(fromIndex, 1);
  playlist.paths.splice(toIndex, 0, item);
  return true;
}

if (typeof module !== 'undefined') {
  module.exports = {
    effectiveMeta,
    displayTitle,
    folderOf,
    groupByFolder,
    groupByAlbum,
    groupByArtist,
    filterTracks,
    sortTracks,
    setTrackCustomMeta,
    updateAlbumTracks,
    updateArtistTracks,
    createPlaylist,
    renamePlaylist,
    deletePlaylist,
    addTracksToPlaylist,
    removeTrackFromPlaylist,
    moveTrackInPlaylist,
  };
}
if (typeof window !== 'undefined') {
  window.VibeLibrary = {
    effectiveMeta,
    displayTitle,
    folderOf,
    groupByFolder,
    groupByAlbum,
    groupByArtist,
    filterTracks,
    sortTracks,
    setTrackCustomMeta,
    updateAlbumTracks,
    updateArtistTracks,
    createPlaylist,
    renamePlaylist,
    deletePlaylist,
    addTracksToPlaylist,
    removeTrackFromPlaylist,
    moveTrackInPlaylist,
  };
}
