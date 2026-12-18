// Pure playback queue, context, and shuffle state machine.

function createPlaybackState(opts = {}) {
  const contextPaths = Array.isArray(opts.contextPaths) ? [...opts.contextPaths] : [];
  const contextName = typeof opts.contextName === 'string' && opts.contextName ? opts.contextName : 'All Songs';
  const queue = Array.isArray(opts.queue) ? [...opts.queue] : [];
  const shuffle = Boolean(opts.shuffle);
  const repeat = opts.repeat === 'all' || opts.repeat === 'one' ? opts.repeat : 'off';
  const current = typeof opts.current === 'string' && opts.current ? opts.current : null;
  let contextIndex = Number.isInteger(opts.contextIndex) ? opts.contextIndex : -1;
  if (contextIndex < 0 && current) contextIndex = contextPaths.indexOf(current);

  const pb = {
    contextPaths,
    contextName,
    contextIndex,
    current,
    queue,
    shuffle,
    repeat,
    shuffleOrder: [],
    shufflePos: -1,
    history: [],
    fromQueue: Boolean(opts.fromQueue),
  };
  if (pb.shuffle && pb.contextPaths.length) {
    rebuildShuffle(pb, opts.rng);
  }
  return pb;
}

function shuffleArray(arr, rng = Math.random) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function rebuildShuffle(pb, rng = Math.random, avoidFirstIndex = -1) {
  const n = pb.contextPaths.length;
  if (n === 0) {
    pb.shuffleOrder = [];
    pb.shufflePos = -1;
    return;
  }
  const hasPin = !pb.fromQueue && pb.contextIndex >= 0 && pb.contextIndex < n && avoidFirstIndex < 0;
  if (hasPin) {
    const rest = [];
    for (let i = 0; i < n; i++) {
      if (i !== pb.contextIndex) rest.push(i);
    }
    shuffleArray(rest, rng);
    pb.shuffleOrder = [pb.contextIndex, ...rest];
    pb.shufflePos = 0;
  } else {
    const all = Array.from({ length: n }, (_, i) => i);
    shuffleArray(all, rng);
    if (n > 1 && avoidFirstIndex >= 0 && all[0] === avoidFirstIndex) {
      const swap = 1 + Math.floor(rng() * (n - 1));
      [all[0], all[swap]] = [all[swap], all[0]];
    }
    pb.shuffleOrder = all;
    pb.shufflePos = -1;
  }
}

function setContext(pb, paths, name, startIndex = 0, opts = {}) {
  const { fromQueue = false, recordHistory = true, rng = Math.random } = opts;
  if (recordHistory && pb.current) {
    pushHistory(pb, { path: pb.current, contextIndex: pb.contextIndex, fromQueue: pb.fromQueue });
  }
  pb.contextPaths = [...paths];
  pb.contextName = name || 'All Songs';
  if (pb.contextPaths.length === 0) {
    pb.contextIndex = -1;
    pb.current = null;
    pb.fromQueue = false;
    pb.shuffleOrder = [];
    pb.shufflePos = -1;
    return pb;
  }
  const idx = Math.min(Math.max(0, startIndex), pb.contextPaths.length - 1);
  pb.contextIndex = idx;
  pb.current = pb.contextPaths[idx];
  pb.fromQueue = Boolean(fromQueue);
  if (pb.shuffle) rebuildShuffle(pb, rng);
  else { pb.shuffleOrder = []; pb.shufflePos = -1; }
  return pb;
}

function toggleShuffle(pb, on, rng = Math.random) {
  pb.shuffle = on === undefined ? !pb.shuffle : Boolean(on);
  if (pb.shuffle) rebuildShuffle(pb, rng);
  else { pb.shuffleOrder = []; pb.shufflePos = -1; }
  return pb.shuffle;
}

function cycleRepeat(pb) {
  pb.repeat = pb.repeat === 'off' ? 'all' : pb.repeat === 'all' ? 'one' : 'off';
  return pb.repeat;
}

function pushHistory(pb, entry) {
  if (!entry || !entry.path) return;
  pb.history.push(entry);
  if (pb.history.length > 200) pb.history.shift();
}

function enqueue(pb, pathsOrPath) {
  const items = Array.isArray(pathsOrPath) ? pathsOrPath : [pathsOrPath];
  for (const p of items) {
    if (typeof p === 'string' && p) pb.queue.push(p);
  }
  return pb.queue.length;
}

function playNext(pb, pathsOrPath) {
  const items = (Array.isArray(pathsOrPath) ? pathsOrPath : [pathsOrPath]).filter((p) => typeof p === 'string' && p);
  if (!items.length) return pb.queue.length;
  pb.queue.unshift(...items);
  return pb.queue.length;
}

function removeFromQueue(pb, index) {
  if (index < 0 || index >= pb.queue.length) return null;
  return pb.queue.splice(index, 1)[0];
}

function moveInQueue(pb, fromIndex, toIndex) {
  if (
    fromIndex < 0 || fromIndex >= pb.queue.length ||
    toIndex < 0 || toIndex >= pb.queue.length ||
    fromIndex === toIndex
  ) return false;
  const [item] = pb.queue.splice(fromIndex, 1);
  pb.queue.splice(toIndex, 0, item);
  return true;
}

function clearQueue(pb) {
  pb.queue = [];
}

function playQueuedAt(pb, index) {
  if (index < 0 || index >= pb.queue.length) return null;
  const path = pb.queue.splice(index, 1)[0];
  if (pb.current) {
    pushHistory(pb, { path: pb.current, contextIndex: pb.contextIndex, fromQueue: pb.fromQueue });
  }
  pb.current = path;
  pb.fromQueue = true;
  return path;
}

function jumpToContextIndex(pb, index, rng = Math.random) {
  if (index < 0 || index >= pb.contextPaths.length) return null;
  if (pb.current) {
    pushHistory(pb, { path: pb.current, contextIndex: pb.contextIndex, fromQueue: pb.fromQueue });
  }
  pb.contextIndex = index;
  pb.current = pb.contextPaths[index];
  pb.fromQueue = false;
  if (pb.shuffle) {
    const pos = pb.shuffleOrder.indexOf(index);
    if (pos !== -1) pb.shufflePos = pos;
    else rebuildShuffle(pb, rng);
  }
  return pb.current;
}

function advanceNext(pb, auto = false, rng = Math.random) {
  // 0. Repeat One replays current track on auto-advance
  if (auto && pb.repeat === 'one' && pb.current) {
    return { action: 'play', path: pb.current };
  }

  // 1. Explicit Up Next queue always takes precedence
  if (pb.queue.length > 0) {
    if (pb.current) {
      pushHistory(pb, { path: pb.current, contextIndex: pb.contextIndex, fromQueue: pb.fromQueue });
    }
    const path = pb.queue.shift();
    pb.current = path;
    pb.fromQueue = true;
    return { action: 'play', path };
  }

  // 2. Context list
  const n = pb.contextPaths.length;
  if (n === 0) return { action: 'stop' };

  if (pb.shuffle) {
    if (pb.shuffleOrder.length !== n) rebuildShuffle(pb, rng);
    let nextPos = pb.shufflePos + 1;
    if (nextPos >= pb.shuffleOrder.length) {
      if (auto && pb.repeat !== 'all') return { action: 'stop' };
      rebuildShuffle(pb, rng, pb.contextIndex);
      nextPos = 0;
    }
    if (pb.current) {
      pushHistory(pb, { path: pb.current, contextIndex: pb.contextIndex, fromQueue: pb.fromQueue });
    }
    pb.shufflePos = nextPos;
    pb.contextIndex = pb.shuffleOrder[nextPos];
    pb.current = pb.contextPaths[pb.contextIndex];
    pb.fromQueue = false;
    return { action: 'play', path: pb.current };
  }

  let nextIdx = pb.contextIndex + 1;
  if (nextIdx >= n) {
    if (auto && pb.repeat !== 'all') return { action: 'stop' };
    nextIdx = 0;
  }
  if (pb.current) {
    pushHistory(pb, { path: pb.current, contextIndex: pb.contextIndex, fromQueue: pb.fromQueue });
  }
  pb.contextIndex = nextIdx;
  pb.current = pb.contextPaths[nextIdx];
  pb.fromQueue = false;
  return { action: 'play', path: pb.current };
}

function stepPrev(pb) {
  if (pb.history.length > 0) {
    const prev = pb.history.pop();
    pb.current = prev.path;
    if (prev.contextIndex >= 0 && prev.contextIndex < pb.contextPaths.length) {
      pb.contextIndex = prev.contextIndex;
    }
    pb.fromQueue = Boolean(prev.fromQueue);
    if (pb.shuffle && !pb.fromQueue) {
      const pos = pb.shuffleOrder.indexOf(pb.contextIndex);
      if (pos !== -1) pb.shufflePos = pos;
    }
    return { action: 'play', path: pb.current };
  }

  const n = pb.contextPaths.length;
  if (n === 0) return { action: 'stop' };

  if (pb.shuffle) {
    if (pb.shufflePos > 0) {
      pb.shufflePos -= 1;
      pb.contextIndex = pb.shuffleOrder[pb.shufflePos];
      pb.current = pb.contextPaths[pb.contextIndex];
      pb.fromQueue = false;
      return { action: 'play', path: pb.current };
    }
    return { action: 'restart' };
  }

  if (pb.contextIndex > 0) {
    pb.contextIndex -= 1;
    pb.current = pb.contextPaths[pb.contextIndex];
    pb.fromQueue = false;
    return { action: 'play', path: pb.current };
  }
  return { action: 'restart' };
}

function getUpcomingFromContext(pb, limit = 50) {
  const n = pb.contextPaths.length;
  if (n === 0) return [];
  const out = [];
  if (pb.shuffle) {
    const start = Math.max(0, pb.shufflePos + 1);
    for (let p = start; p < pb.shuffleOrder.length && out.length < limit; p++) {
      const idx = pb.shuffleOrder[p];
      if (idx >= 0 && idx < n) out.push({ path: pb.contextPaths[idx], contextIndex: idx });
    }
  } else {
    const start = pb.contextIndex < 0 ? 0 : pb.contextIndex + 1;
    for (let i = start; i < n && out.length < limit; i++) {
      out.push({ path: pb.contextPaths[i], contextIndex: i });
    }
  }
  return out;
}

function prunePath(pb, path, rng = Math.random) {
  pb.queue = pb.queue.filter((p) => p !== path);
  pb.history = pb.history.filter((h) => h.path !== path);

  const curBefore = pb.current;
  const oldIdx = pb.contextIndex;
  const nextCtx = [];
  let newIdx = -1;
  for (let i = 0; i < pb.contextPaths.length; i++) {
    if (pb.contextPaths[i] === path) continue;
    if (i === oldIdx) newIdx = nextCtx.length;
    nextCtx.push(pb.contextPaths[i]);
  }
  pb.contextPaths = nextCtx;
  if (curBefore === path) {
    pb.current = null;
    pb.contextIndex = Math.min(oldIdx, nextCtx.length - 1);
    pb.fromQueue = false;
  } else {
    pb.contextIndex = newIdx;
  }
  if (pb.shuffle) rebuildShuffle(pb, rng);
}

if (typeof module !== 'undefined') {
  module.exports = {
    createPlaybackState,
    rebuildShuffle,
    setContext,
    toggleShuffle,
    cycleRepeat,
    enqueue,
    playNext,
    removeFromQueue,
    moveInQueue,
    clearQueue,
    playQueuedAt,
    jumpToContextIndex,
    advanceNext,
    stepPrev,
    getUpcomingFromContext,
    prunePath,
  };
}
if (typeof window !== 'undefined') {
  window.VibePlayback = {
    createPlaybackState,
    rebuildShuffle,
    setContext,
    toggleShuffle,
    cycleRepeat,
    enqueue,
    playNext,
    removeFromQueue,
    moveInQueue,
    clearQueue,
    playQueuedAt,
    jumpToContextIndex,
    advanceNext,
    stepPrev,
    getUpcomingFromContext,
    prunePath,
  };
}
