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
  playwright: {
    postInstall: 'npx playwright install chromium',
  },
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

    const info = PACKAGES[pkg] || {};
    const cmd = installCmd(pkg);

    if (globalThis.__cliConfig?.autoInstall) {
      // --auto-install: skip prompt
    } else if (isInteractive()) {
      const ok = await promptYN(`${pkg} is required for this command. Install it? [Y/n] `);
      if (!ok) throw new Error(`${pkg} is required. Install manually: ${cmd}`);
    } else {
      throw new Error(`${pkg} is required. Install: ${cmd}`);
    }

    await runInstall(cmd);
    if (info.postInstall) await runInstall(info.postInstall);

    return await import(pkg);
  }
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
