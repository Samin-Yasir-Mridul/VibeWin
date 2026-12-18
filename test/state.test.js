const assert = require('assert');
const { makeState, parseState } = require('../src/state');

const s = makeState({ paths: ['a', 'b'], current: 'b', offset: 12.345, volume: 2 });
assert.strictEqual(s.volume, 1);
assert.strictEqual(s.offset, 12.3);
const back = parseState(JSON.stringify(s));
assert.deepStrictEqual(back.paths, ['a', 'b']);
assert.strictEqual(back.current, 'b');
assert.strictEqual(back.offset, 12.3);

for (const bad of [null, '', 'not json', '42', '{"paths":"x"}', '{"paths":[1,null,"ok"],"volume":"loud","offset":-5}']) {
  const r = parseState(bad);
  assert.ok(Array.isArray(r.paths));
  assert.strictEqual(r.offset, 0);
}
assert.deepStrictEqual(parseState('{"paths":[1,null,"ok"]}').paths, ['ok']);
assert.strictEqual(parseState('{"volume":-3}').volume, 0);
assert.strictEqual(makeState({ paths: [], current: null, offset: NaN, volume: NaN }).volume, 0.9);

// v1 -> v2 migration
const v1 = parseState(JSON.stringify({ v: 1, paths: ['x.mp3', 'y.mp3', 'x.mp3'], current: 'y.mp3', offset: 5, volume: 0.5 }));
assert.strictEqual(v1.library.length, 2);
assert.deepStrictEqual(v1.contextPaths, ['x.mp3', 'y.mp3', 'x.mp3']);
assert.strictEqual(v1.current, 'y.mp3');

// v2 full roundtrip (library, customMeta, liked, playlists, queue, shuffle)
const s2 = makeState({
  library: [{
    path: 'a.mp3',
    name: 'a',
    addedAt: 1000,
    liked: true,
    meta: { title: 'Orig', artist: 'Art', album: 'Alb', year: 2022, track: 1, duration: 120 },
    customMeta: { title: 'Edited', artist: 'Art2', album: null, year: null, track: null },
  }],
  playlists: [{ id: 'pl1', name: 'Mix', paths: ['a.mp3'], createdAt: 2000 }],
  contextPaths: ['a.mp3'],
  contextName: 'Playlist: Mix',
  queue: ['a.mp3'],
  shuffle: true,
  repeat: 'one',
  current: 'a.mp3',
  offset: 3.4,
  volume: 0.8,
});
const p2 = parseState(JSON.stringify(s2));
assert.strictEqual(p2.library.length, 1);
assert.strictEqual(p2.library[0].liked, true);
assert.strictEqual(p2.library[0].customMeta.title, 'Edited');
assert.strictEqual(p2.playlists.length, 1);
assert.strictEqual(p2.playlists[0].name, 'Mix');
assert.deepStrictEqual(p2.queue, ['a.mp3']);
assert.strictEqual(p2.shuffle, true);
assert.strictEqual(p2.repeat, 'one');
assert.strictEqual(p2.contextName, 'Playlist: Mix');

console.log('state tests passed');
