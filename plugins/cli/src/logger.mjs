/**
 * Logger — Cargo-style output with consola backend.
 *
 * Status messages use right-aligned verb prefixes (12 chars):
 *
 *    Loading  model.fbx (2.4 MB)
 *   Imported  12 meshes, 24,891 vertices
 *  Rendering  800x600 with Dawn WebGPU...
 *      Saved  output.png (1.2 MB)
 *  Completed  in 1.23s
 *
 * Log levels: error (0) < warn (1) < info (3) < verbose (4) < debug (5)
 */

import { createConsola } from 'consola';
import pc from 'picocolors';

const VERB_WIDTH = 12;
const LOG_LEVELS = { error: 0, warn: 1, info: 3, verbose: 4, debug: 5 };

function formatStatus(verb, detail, color = pc.cyan) {
  return `${color(pc.bold(verb.padStart(VERB_WIDTH)))}  ${detail}`;
}

const consola = createConsola({ level: 3 });

function write(line) {
  process.stderr.write(line + '\n');
}

export const logger = {
  /** Action in progress: cyan verb (info level) */
  status(verb, detail) {
    if (consola.level >= LOG_LEVELS.info) write(formatStatus(verb, detail, pc.cyan));
  },

  /** Successful completion: green verb (info level) */
  success(verb, detail) {
    if (consola.level >= LOG_LEVELS.info) write(formatStatus(verb, detail, pc.green));
  },

  /** Warning: yellow verb */
  warn(verb, detail) {
    consola.warn(formatStatus(verb, detail, pc.yellow));
  },

  /** Error: red verb */
  error(verb, detail) {
    consola.error(formatStatus(verb, detail, pc.red));
  },

  /** Debug info (verbose+ level) */
  debug(...args) {
    consola.debug(...args);
  },

  /** Set log level from CLI --log-level flag */
  setLevel(level) {
    consola.level = LOG_LEVELS[level] ?? 3;
  },

};

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDuration(ms) {
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

