/**
 * Sandbox — centralized file access control and I/O.
 *
 * All user-controlled file paths go through this module. readFile /
 * writeFileSync / statSync check sandbox access, then do the I/O.
 *
 * Paths are resolved through realpath before the check, so symlinks
 * cannot escape the sandbox. For write-only paths that don't exist
 * yet, the parent directory is realpath'd.
 *
 * Modes:
 *   defaults (--sandbox=defaults, or no flag):
 *     Read/write within parent dirs of all referenced paths + CWD.
 *
 *   strict (--sandbox, or --sandbox=strict):
 *     Read/write only the exact paths specified in the command.
 *     Input paths are read-only.
 *
 *   none (--no-sandbox):
 *     Unrestricted.
 *
 * A small set of raw node:fs reads of SYSTEM metadata files
 * (/etc/os-release, /usr/bin/chromium-browser) live in browser.mjs
 * at import time, before __cliConfig exists to configure this module.
 * Those paths are not user-controlled.
 */

import { resolve, dirname, basename, join, sep } from 'node:path';
import { readFile as _readFile } from 'node:fs/promises';
import { readFileSync as _readFileSync, writeFileSync as _writeFileSync, statSync as _statSync, realpathSync as _realpathSync } from 'node:fs';

/**
 * Resolve symlinks. Falls back to dirname-realpath + basename when the
 * target itself doesn't exist yet (e.g. write paths). If even the parent
 * doesn't exist, returns the plain resolve() — the I/O operation will
 * fail for unrelated reasons and sandbox checking degrades to textual.
 */
function realResolve(p) {
  const abs = resolve(p);
  try { return _realpathSync(abs); } catch { /* not there yet */ }
  try { return join(_realpathSync(dirname(abs)), basename(abs)); } catch { /* nor its folder */ }
  return abs;
}

const isUrl = path => /^[a-z][\w+.-]+:/i.test(path) || path === 'environment'; // two letters or more: C:\ is a path

let _mode = 'none';
let _allowedDirs = [];
let _strictPaths = new Map();

/**
 * Configure sandbox from CLI config.
 */
export function configureSandbox(config) {
  const sandbox = config.sandbox;

  if (sandbox === false || sandbox === 'none') {
    _mode = 'none';
    return;
  }

  _allowedDirs = [];
  _strictPaths = new Map();

  if (sandbox === true || sandbox === 'strict') {
    _mode = 'strict';
    const addPath = (p, perm) => {
      if (!p) return;
      const real = realResolve(p);
      const existing = _strictPaths.get(real) || new Set();
      existing.add(perm);
      _strictPaths.set(real, existing);
    };
    addPath(config.modelUrl, 'read');
    for (const p of [config.snapshotPath, config.sheetPath, config.outputPath, config.infoPath]) {
      addPath(p, 'write');
      addPath(p, 'read'); // the CLI reads its own results back, to check and report them
    }
    addPath(config.scriptFile, 'read');
    for (const p of [config.envMap, config.bgMap, config.config]) if (p && !isUrl(p)) addPath(p, 'read');
    if (config.tmpDir) _allowedDirs.push(realResolve(config.tmpDir));
  } else {
    _mode = 'defaults';
    _allowedDirs = [realResolve(config.cwd || process.cwd())];
    const paths = [
      config.modelUrl, config.snapshotPath, config.outputPath,
      config.infoPath, config.scriptFile, config.sheetPath,
      ...[config.envMap, config.bgMap, config.config].filter(p => p && !isUrl(p)),
    ];
    if (config.tmpDir) _allowedDirs.push(realResolve(config.tmpDir));
    for (const p of paths) {
      if (p) {
        const dir = realResolve(dirname(p));
        if (!_allowedDirs.includes(dir)) _allowedDirs.push(dir);
      }
    }
  }
}

/**
 * Check if a path is allowed.
 */
export function isAllowed(absPath, mode = 'read') {
  if (_mode === 'none') return true;
  const resolved = realResolve(absPath);

  if (_mode === 'strict') {
    if (_strictPaths.get(resolved)?.has(mode)) return true;
  }
  // strict mode has one folder: the CLI's own temporary one
  return _allowedDirs.some(dir => resolved === dir || resolved.startsWith(dir + sep));
}

/**
 * Check access and throw if denied.
 */
export function checkAccess(absPath, mode = 'read') {
  if (!isAllowed(absPath, mode)) {
    throw new Error(`[sandbox] ${mode === 'write' ? 'Write' : 'Read'} blocked: ${absPath}`);
  }
}

// ─── Sandbox-checked I/O ────────────────────────────────────────────────────

/**
 * Read a file (async). Checks sandbox access.
 */
export async function readFile(filePath, encoding) {
  const abs = resolve(filePath);
  checkAccess(abs, 'read');
  return _readFile(abs, encoding);
}

/**
 * Read a file (sync). Checks sandbox access.
 */
export function readFileSync(filePath, encoding) {
  const abs = resolve(filePath);
  checkAccess(abs, 'read');
  return _readFileSync(abs, encoding);
}

/**
 * Write a file (sync). Checks sandbox access.
 */
export function writeFileSync(filePath, data) {
  const abs = resolve(filePath);
  checkAccess(abs, 'write');
  _writeFileSync(abs, data);
}

/**
 * Stat a file (sync). Checks sandbox read access.
 */
export function statSync(filePath) {
  const abs = resolve(filePath);
  checkAccess(abs, 'read');
  return _statSync(abs);
}
