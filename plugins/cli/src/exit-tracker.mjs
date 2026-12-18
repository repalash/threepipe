/**
 * Exit tracker — unified exit behavior for browser and Node.js.
 *
 * Wraps setTimeout/setInterval with ref-counting to detect when
 * all user work is done. rAF is NOT tracked (matches Node.js
 * .unref() behavior — animation loops don't prevent exit).
 *
 * Usage:
 *   install()            — wrap timer APIs, save originals
 *   markTopLevelDone()   — signal top-level code finished
 *   onAllDone(callback)  — fires when done + no pending timers
 *   originals            — unwrapped timer functions for internal use
 */

let _installed = false;
let _topLevelDone = false;
let _onAllDone = null;
const _timerIds = new Set();
const _intervalIds = new Set();

// Save originals before wrapping.
// Internal code (frames) uses these directly
// so its timers don't count as "user work."
export const originals = {
  setTimeout: globalThis.setTimeout?.bind(globalThis),
  clearTimeout: globalThis.clearTimeout?.bind(globalThis),
  setInterval: globalThis.setInterval?.bind(globalThis),
  clearInterval: globalThis.clearInterval?.bind(globalThis),
};

function _pendingCount() {
  return _timerIds.size + _intervalIds.size;
}

function _checkExit() {
  if (_topLevelDone && _pendingCount() <= 0 && _onAllDone) {
    const cb = _onAllDone;
    _onAllDone = null; // fire once
    cb();
  }
}

/**
 * Wrap setTimeout/setInterval globally with ref-counting.
 * Idempotent — safe to call multiple times.
 */
export function install() {
  if (_installed) return;
  _installed = true;

  // In browser mode, originals might not be bound yet.
  // Re-capture in case they weren't available at module load.
  if (!originals.setTimeout) {
    originals.setTimeout = globalThis.setTimeout.bind(globalThis);
    originals.clearTimeout = globalThis.clearTimeout.bind(globalThis);
    originals.setInterval = globalThis.setInterval.bind(globalThis);
    originals.clearInterval = globalThis.clearInterval.bind(globalThis);
  }

  // For the frames of polyfill.mjs and headless.mjs: not timers of the user's script
  globalThis.__exitTrackerOriginals = originals;

  globalThis.setTimeout = (fn, ms, ...args) => {
    const id = originals.setTimeout((...a) => {
      _timerIds.delete(id);
      fn(...a);
      _checkExit();
    }, ms, ...args);
    _timerIds.add(id);
    return id;
  };

  globalThis.clearTimeout = (id) => {
    _timerIds.delete(id);
    originals.clearTimeout(id);
    _checkExit();
  };

  globalThis.setInterval = (fn, ms, ...args) => {
    const id = originals.setInterval(fn, ms, ...args);
    _intervalIds.add(id);
    return id;
  };

  globalThis.clearInterval = (id) => {
    _intervalIds.delete(id);
    originals.clearInterval(id);
    _checkExit();
  };
}

let _keepAlive = null;

/** Keep Node running until markTopLevelDone(), for code that waits for frames (their timers don't keep it running). */
export function keepAliveUntilDone() {
  if (_installed && !_topLevelDone) _keepAlive ??= originals.setInterval(() => {}, 1 << 30);
}

/**
 * Signal that top-level code has finished.
 * Auto-dispose will fire once pending timers drain.
 */
export function markTopLevelDone() {
  _topLevelDone = true;
  if (_keepAlive) originals.clearInterval(_keepAlive);
  _keepAlive = null;
  _checkExit();
}

/**
 * Register a callback for when all work is done
 * (top-level finished AND no pending timers).
 * Fires at most once.
 */
export function onAllDone(callback) {
  _onAllDone = callback;
  // Check immediately in case already done
  _checkExit();
}

/**
 * Reset state (for testing).
 */
export function reset() {
  _topLevelDone = false;
  _onAllDone = null;
  _timerIds.clear();
  _intervalIds.clear();
}
