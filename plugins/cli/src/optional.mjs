/**
 * Optional dependency management — detect, prompt, install.
 * The browser page loads this too (helpers.mjs), so Node's modules are only imported where they are used.
 *
 * Usage:
 *   import { requireOptional } from './optional.mjs';
 *   const pw = await requireOptional('playwright');
 */


// ─── Package registry ───────────────────────────────────────────────────────

const PACKAGES = {
  playwright: {},
  '@drawcall/webgpu': {},
  webgpu: {},
  sharp: {},
  threepipe: {},
};

// ─── Core ───────────────────────────────────────────────────────────────────

/**
 * Import an optional package. If missing:
 *   - Interactive terminal: prompt user to install (Y/n)
 *   - --auto-install: install without prompting
 *   - Non-interactive: throw with install command
 *
 * Only catches ERR_MODULE_NOT_FOUND. Broken packages (e.g. native addon
 * compilation failures) throw through.
 *
 * @param {string} pkg — npm package name
 * @returns {Promise<object>} — the imported module
 */
export async function requireOptional(pkg) {
  try {
    return await import(pkg);
  } catch (err) {
    if (globalThis.__browser || err.code !== 'ERR_MODULE_NOT_FOUND' || !err.message.includes(`'${pkg}'`)) throw err; // also when a package of `pkg` is missing
    // Only handle bare package specifiers — relative/absolute paths re-throw as-is
    if (pkg.startsWith('.') || pkg.startsWith('/')) throw err;

    if (!(pkg in PACKAGES)) throw err;
    await installOptional(pkg, installCmd(pkg));
    return await import(pkg);
  }
}

/** Install with `command`: without asking with --auto-install, after a yes in a terminal, else an error that says how. */
export async function installOptional(name, command) {
  // the default renderer needs the browser, the other one doesn't
  const other = name === 'playwright' || name === 'Chromium' ? '\nOr render without a browser: --renderer webgpu (no ground or reflections).' : '';
  if (!globalThis.__cliConfig?.autoInstall) {
    if (!isInteractive()) throw new Error(`${name} is required. Install: ${command}${other}`);
    if (!await promptYN(`${name} is required for this command. Install it? [Y/n] `)) throw new Error(`${name} is required. Install: ${command}${other}`);
  }
  await runInstall(command);
}

// ─── Helpers ────────────────────────────────────────────────────────────────

/**
 * Check if running in an interactive terminal.
 */
function isInteractive() {
  return process.stdin.isTTY && process.stdout.isTTY;
}

/**
 * Check if the CLI is installed globally (outside CWD tree).
 */
function isGlobalInstall() {
  const cliDir = new URL('.', import.meta.url).pathname;
  const cwd = process.cwd();
  return !cliDir.startsWith(cwd);
}

/**
 * Build the npm install command for a package.
 */
function installCmd(pkg) {
  const flag = isGlobalInstall() ? ' -g' : '';
  return `npm install${flag} ${pkg}`;
}

/**
 * Prompt the user with a Y/n question. Default is Y (Enter = yes).
 * Output goes to stderr to avoid polluting stdout.
 */
async function promptYN(message) {
  const { createInterface } = await import('node:readline');
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  return new Promise(resolve => {
    rl.question(message, answer => {
      rl.close();
      resolve(answer.trim().toLowerCase() !== 'n');
    });
  });
}

/** Run an install command, with its output on stderr. */
async function runInstall(cmd) {
  const { execFileSync } = await import('node:child_process');
  const { logger } = await import('./logger.mjs');
  const [command, ...args] = cmd.split(' ');
  logger.status('Installing', cmd);
  execFileSync(command, args, { stdio: ['ignore', 2, 2], shell: process.platform === 'win32' });
}
