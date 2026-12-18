const assert = require('assert');
const pb = require('../src/playback');

// Deterministic RNG helper
function makeRng(seed = 42) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

// 1. Sequential context playback + auto stop at end vs manual wrap
{
  const st = pb.createPlaybackState({ contextPaths: ['a', 'b', 'c'], contextName: 'All', current: 'a' });
  assert.strictEqual(st.contextIndex, 0);
  assert.deepStrictEqual(pb.advanceNext(st, true), { action: 'play', path: 'b' });
  assert.deepStrictEqual(pb.advanceNext(st, true), { action: 'play', path: 'c' });
  assert.deepStrictEqual(pb.advanceNext(st, true), { action: 'stop' });
  // Manual next wraps to start
  assert.deepStrictEqual(pb.advanceNext(st, false), { action: 'play', path: 'a' });
}

// 2. Explicit queue precedence (enqueue + playNext) even while shuffle is ON
{
  const st = pb.createPlaybackState({
    contextPaths: ['a', 'b', 'c', 'd'],
    contextName: 'All',
    current: 'a',
    shuffle: true,
    rng: makeRng(7),
  });
  pb.enqueue(st, 'q1');
  pb.enqueue(st, 'q2');
  pb.playNext(st, 'q0'); // goes to front
  assert.deepStrictEqual(st.queue, ['q0', 'q1', 'q2']);

  assert.deepStrictEqual(pb.advanceNext(st, true), { action: 'play', path: 'q0' });
  assert.strictEqual(st.fromQueue, true);
  assert.deepStrictEqual(pb.advanceNext(st, true), { action: 'play', path: 'q1' });
  assert.deepStrictEqual(pb.advanceNext(st, true), { action: 'play', path: 'q2' });
  assert.strictEqual(st.queue.length, 0);

  // Next track comes from remaining shuffled context without repeating 'a'
  const afterQueue = pb.advanceNext(st, true, makeRng(7));
  assert.strictEqual(afterQueue.action, 'play');
  assert.notStrictEqual(afterQueue.path, 'a');
  assert.strictEqual(st.fromQueue, false);
}

// 3. Shuffle plays every track once without repeat before stopping on auto
{
  const paths = ['t1', 't2', 't3', 't4', 't5'];
  const st = pb.createPlaybackState({
    contextPaths: paths,
    current: 't3',
    shuffle: true,
    rng: makeRng(99),
  });
  assert.strictEqual(st.shuffleOrder[0], 2); // current track pinned first
  const played = [st.current];
  for (let i = 0; i < 4; i++) {
    const r = pb.advanceNext(st, true, makeRng(99));
    assert.strictEqual(r.action, 'play');
    played.push(r.path);
  }
  assert.strictEqual(new Set(played).size, 5);
  assert.deepStrictEqual(pb.advanceNext(st, true, makeRng(99)), { action: 'stop' });

  // Stepping prev goes back through history cleanly
  const back1 = pb.stepPrev(st);
  assert.strictEqual(back1.path, played[3]);
  const back2 = pb.stepPrev(st);
  assert.strictEqual(back2.path, played[2]);
}

// 4. Queue editing: move, remove, playQueuedAt, clear, upcoming preview, prunePath
{
  const st = pb.createPlaybackState({ contextPaths: ['a', 'b', 'c'], current: 'a' });
  pb.enqueue(st, ['x', 'y', 'z']);
  assert.strictEqual(pb.moveInQueue(st, 2, 0), true);
  assert.deepStrictEqual(st.queue, ['z', 'x', 'y']);
  assert.strictEqual(pb.removeFromQueue(st, 1), 'x');
  assert.deepStrictEqual(st.queue, ['z', 'y']);
  assert.strictEqual(pb.playQueuedAt(st, 1), 'y');
  assert.strictEqual(st.current, 'y');
  assert.deepStrictEqual(st.queue, ['z']);

  const up = pb.getUpcomingFromContext(st);
  assert.deepStrictEqual(up.map((u) => u.path), ['b', 'c']);

  pb.prunePath(st, 'b');
  assert.deepStrictEqual(st.contextPaths, ['a', 'c']);
  pb.clearQueue(st);
  assert.deepStrictEqual(st.queue, []);
}

// 5. Repeat modes: off -> all -> one
{
  const st = pb.createPlaybackState({ contextPaths: ['a', 'b'], current: 'b' });
  assert.strictEqual(st.repeat, 'off');
  assert.strictEqual(pb.cycleRepeat(st), 'all');
  assert.deepStrictEqual(pb.advanceNext(st, true), { action: 'play', path: 'a' });
  assert.strictEqual(pb.cycleRepeat(st), 'one');
  assert.deepStrictEqual(pb.advanceNext(st, true), { action: 'play', path: 'a' });
  assert.deepStrictEqual(pb.advanceNext(st, false), { action: 'play', path: 'b' });
  assert.strictEqual(pb.cycleRepeat(st), 'off');
}

console.log('playback tests passed');
