// Tag and artwork reading (main process). music-metadata is ESM-only, so load it lazily.
let mmPromise;
const loadMM = () => (mmPromise ||= import('music-metadata'));

const clean = (s) => (typeof s === 'string' ? s.trim() : '') || null;

async function readMeta(filePath, withCover) {
  try {
    const { parseFile, selectCover } = await loadMM();
    const md = await parseFile(filePath, { skipCovers: !withCover, duration: false });
    const c = md.common;
    const cover = withCover ? selectCover(c.picture) : null;
    const dur = md.format && Number.isFinite(md.format.duration) ? md.format.duration : null;
    return {
      title: clean(c.title),
      artist: clean(c.artist) || clean(c.albumartist),
      album: clean(c.album),
      year: c.year || null,
      track: c.trackNumber || (c.track && c.track.no) || null,
      duration: dur,
      art: cover ? { mime: cover.format || 'image/jpeg', data: new Uint8Array(cover.data) } : null,
    };
  } catch {
    return null;
  }
}

module.exports = { readMeta };
