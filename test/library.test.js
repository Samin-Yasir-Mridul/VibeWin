const assert = require('assert');
const lib = require('../src/library');

const tracks = [
  {
    path: 'C:\\Music\\Rock\\02_song.mp3',
    name: '02_song',
    liked: true,
    meta: { title: 'Track Two', artist: 'Alpha', album: 'Debut', year: 2020, track: 2, duration: 180 },
    customMeta: null,
  },
  {
    path: 'C:\\Music\\Rock\\01_song.mp3',
    name: '01_song',
    liked: false,
    meta: { title: 'Track One', artist: 'Alpha', album: 'Debut', year: 2020, track: 1, duration: 200 },
    customMeta: null,
  },
  {
    path: 'C:\\Music\\Jazz\\blue.flac',
    name: 'blue',
    liked: true,
    meta: null,
    customMeta: null,
  },
];

// 1. Folder grouping
const folders = lib.groupByFolder(tracks);
assert.strictEqual(folders.length, 2);
assert.strictEqual(folders[0].name, 'Jazz');
assert.strictEqual(folders[1].name, 'Rock');

// 2. Album grouping & track number sort
const albums = lib.groupByAlbum(tracks);
assert.strictEqual(albums.length, 2);
assert.strictEqual(albums[0].name, 'Debut');
assert.strictEqual(albums[0].artist, 'Alpha');
assert.strictEqual(lib.displayTitle(albums[0].tracks[0]), 'Track One');
assert.strictEqual(albums[1].name, 'Unknown Album');

// 3. Artist grouping
const artists = lib.groupByArtist(tracks);
assert.strictEqual(artists[0].name, 'Alpha');
assert.strictEqual(artists[0].albumCount, 1);
assert.strictEqual(artists[1].name, 'Unknown Artist');

// 4. Filter & Sort
assert.strictEqual(lib.filterTracks(tracks, 'alpha').length, 2);
assert.strictEqual(lib.filterTracks(tracks, 'blue').length, 1);
const byTitle = lib.sortTracks(tracks, 'title');
assert.strictEqual(lib.displayTitle(byTitle[0]), 'blue');

// 5. Editing track, album, artist metadata overrides
lib.setTrackCustomMeta(tracks[2], { title: 'Blue Note', artist: 'Miles', album: 'Kind of Blue', year: 1959, track: 1 });
assert.strictEqual(lib.displayTitle(tracks[2]), 'Blue Note');
assert.strictEqual(lib.effectiveMeta(tracks[2]).artist, 'Miles');

assert.strictEqual(lib.updateAlbumTracks(tracks, 'debut', { album: 'Debut (Deluxe)', artist: 'Alpha Band' }), 2);
assert.strictEqual(lib.effectiveMeta(tracks[0]).album, 'Debut (Deluxe)');
assert.strictEqual(lib.effectiveMeta(tracks[1]).artist, 'Alpha Band');

assert.strictEqual(lib.updateArtistTracks(tracks, 'alpha band', 'The Alphas'), 2);
assert.strictEqual(lib.effectiveMeta(tracks[0]).artist, 'The Alphas');

// Reset customMeta restores file tags
lib.setTrackCustomMeta(tracks[0], null);
assert.strictEqual(lib.effectiveMeta(tracks[0]).artist, 'Alpha');

// 6. Playlists CRUD + reorder
const playlists = [];
const pl = lib.createPlaylist(playlists, 'Favorites');
assert.ok(pl && playlists.length === 1);
assert.strictEqual(lib.addTracksToPlaylist(pl, ['a', 'b', 'a', 'c']), 3);
assert.deepStrictEqual(pl.paths, ['a', 'b', 'c']);
assert.strictEqual(lib.moveTrackInPlaylist(pl, 2, 0), true);
assert.deepStrictEqual(pl.paths, ['c', 'a', 'b']);
assert.strictEqual(lib.removeTrackFromPlaylist(pl, 1), true);
assert.deepStrictEqual(pl.paths, ['c', 'b']);
assert.strictEqual(lib.renamePlaylist(playlists, pl.id, 'Top Picks'), true);
assert.strictEqual(pl.name, 'Top Picks');
assert.strictEqual(lib.deletePlaylist(playlists, pl.id), true);
assert.strictEqual(playlists.length, 0);

console.log('library tests passed');
