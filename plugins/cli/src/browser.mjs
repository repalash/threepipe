/**
 * Browser renderer — Playwright-based rendering and conversion.
 *
 * Architecture:
 *   helpers.mjs   — shared logic (runs in both Node.js and browser page)
 *   browser.mjs   — Node.js orchestrator (Playwright page lifecycle)
 *
 * No HTTP server. Uses page.route() to serve files from the local filesystem
 * and page.setContent() with an importmap to load threepipe's ESM bundle.
 *
 * Config is passed to the browser via window.__cliConfig (page.evaluate).
 * Results come back via __notifyDone() (Playwright exposeFunction).
 */

import { resolve, dirname, extname, basename, isAbsolute, join } from 'node:path';
import { readFileSync, statSync } from './sandbox.mjs';
import { installOptional, requireOptional } from './optional.mjs';

// ─── Constants ──────────────────────────────────────────────────────────────

const SRC_DIR = dirname(new URL(import.meta.url).pathname);

const MIME_TYPES = {
  '.gltf': 'model/gltf+json', '.glb': 'model/gltf-binary',
  '.bin': 'application/octet-stream',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.hdr': 'application/octet-stream', '.exr': 'application/octet-stream',
  '.ktx2': 'application/octet-stream', '.basis': 'application/octet-stream',
  '.mjs': 'application/javascript', '.js': 'application/javascript',
  '.json': 'application/json', '.map': 'application/json',
  '.wasm': 'application/wasm',
};

// ─── Chrome flags ───────────────────────────────────────────────────────────

const CHROME_BASE_ARGS = [
  '--enable-webgl',                                        // Ensure WebGL is available
  '--ignore-gpu-blocklist',                                // Allow GPU even if blocklisted
  '--enable-gpu-rasterization',                            // GPU-accelerated page rasterization
  '--disable-background-timer-throttling',                 // Keep timers fast in background tabs
  '--disable-renderer-backgrounding',                      // Don't throttle renderer in background
  '--disable-backgrounding-occluded-windows',              // Don't throttle occluded windows
  '--enable-zero-copy',                                    // Zero-copy texture uploads
  '--disable-gpu-vsync',                                   // Don't wait for vsync (faster renders)
  '--disable-background-networking',                       // No background network requests
  '--disable-hang-monitor',                                // Don't show "page unresponsive" dialogs
  '--disable-breakpad',                                    // Disable crash reporter
  '--disable-component-extensions-with-background-pages',  // No built-in extension background pages
  '--disable-extensions',                                  // No browser extensions
  '--enable-accelerated-video-decode',                     // Hardware video decode
  '--enable-accelerated-video',                            // Hardware video rendering
];
// Headless: SwiftShader for software WebGL (bundled with Playwright Chromium)
const CHROME_HEADLESS_ARGS = ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'];
// Alpine: No SwiftShader in system Chromium — use ANGLE → Mesa EGL → llvmpipe
const CHROME_HEADLESS_ALPINE_ARGS = ['--use-gl=angle', '--use-angle=gl-egl'];
// Headed: Use real GPU, disable software fallback
const CHROME_HEADED_ARGS = ['--disable-software-rasterizer'];

// Detect Alpine at import time (before sandbox is configured).
let _isAlpine = false;
try {
  const { readFileSync: _rawRead } = await import('node:fs');
  _isAlpine = _rawRead('/etc/os-release', 'utf8').includes('ID=alpine');
} catch { /* not Linux */ }
function isAlpine() { return _isAlpine; }

function getChromeArgs(headed) {
  const mode = headed ? CHROME_HEADED_ARGS
    : isAlpine() ? CHROME_HEADLESS_ALPINE_ARGS : CHROME_HEADLESS_ARGS;
  return [...CHROME_BASE_ARGS, ...mode, ...(process.env.CHROME_FLAGS || '').split(',').filter(Boolean)];
}

// ─── Playwright helpers ─────────────────────────────────────────────────────

let _chromium = null;

async function detectAlpineChromium() {
  if (!isAlpine()) return undefined;
  const p = '/usr/bin/chromium-browser';
  // Raw fs — system path is outside sandbox.
  try { const { statSync: _stat } = await import('node:fs'); _stat(p); return p; } catch { /* not installed */ }
  throw new Error(
    'Alpine Linux detected but system Chromium not found.\n' +
    'Options:\n' +
    '  1. apk add chromium\n' +
    '  2. --renderer webgpu (the default), which needs no browser\n' +
    '  3. Switch to a Debian-based image\n'
  );
}


// ─── Page setup ─────────────────────────────────────────────────────────────

/**
 * Set up a page with console forwarding + routes for src/.
 * @param {object} page - Playwright page
 * @param {object} opts - { verbose, exec } — exec mode forwards ALL console output
 */
async function setupPage(page, { verbose = false, exec = false } = {}) {
  page.on('console', msg => {
    const type = msg.type();
    if (exec) {
      // Exec mode: forward ALL console output to stdout/stderr (like Node stdio:inherit)
      const text = msg.text();
      if (type === 'error') process.stderr.write(text + '\n');
      else process.stdout.write(text + '\n');
    } else if (type === 'error' || type === 'warn' || verbose) {
      process.stderr.write(`[browser ${type}] ${msg.text()}\n`);
    }
  });
  page.on('pageerror', err => console.error('[browser error]', err.message));

  // Serve src/ files so helpers and their dependencies resolve in-browser.
  await page.route('https://localhost/src/**', async route => {
    const relPath = new URL(route.request().url()).pathname.replace('/src/', '');
    const filePath = resolve(SRC_DIR, relPath);
    const { readFile } = await import('node:fs/promises');
    try { await route.fulfill({ body: await readFile(filePath), contentType: MIME_TYPES[extname(filePath)] || 'application/javascript' }); }
    catch { return route.abort(); }
  });
}

/**
 * Add file serving routes with sandbox control.
 *
 * Sandbox semantics (consistent across all browser commands):
 *   default (or 'defaults') — serve from baseDir with path traversal guard
 *   --sandbox (true / 'strict') — serve ONLY allowedFile (or no files if null)
 *   --no-sandbox (false / 'none') — serve from filesystem root (unrestricted)
 *
 * @param {object} page — Playwright page
 * @param {string} routePrefix — URL prefix ('assets' or 'files')
 * @param {string} baseDir — base directory to serve from
 * @param {object} [opts] — { sandbox, allowedFile }
 */
async function setupFileRoutes(page, routePrefix, baseDir, { sandbox, allowedFile } = {}) {
  const fileOnly = sandbox === true || sandbox === 'strict';  // --sandbox / --sandbox=strict
  const unrestricted = sandbox === false || sandbox === 'none'; // --no-sandbox

  // --sandbox with no allowedFile = no files served
  if (fileOnly && !allowedFile) return;

  const resolvedBase = resolve(baseDir);
  const prefix = routePrefix ? `/${routePrefix}/` : '/';
  const pattern = routePrefix ? `https://localhost/${routePrefix}/**` : 'https://localhost/**';

  await page.route(pattern, async route => {
    const relPath = decodeURIComponent(new URL(route.request().url()).pathname.replace(prefix, ''));
    const filePath = resolve(resolvedBase, relPath);

    if (!unrestricted && !filePath.startsWith(resolvedBase + '/') && filePath !== resolvedBase) {
      console.warn(`[sandbox] Blocked path traversal: ${relPath}`);
      return route.abort();
    }
    if (fileOnly && allowedFile && filePath !== resolve(allowedFile)) {
      console.warn(`[sandbox] Blocked: ${basename(filePath)} (--sandbox mode)`);
      return route.abort();
    }
    try {
      const stat = statSync(filePath);
      if (stat.isDirectory()) return route.fallback();
      await route.fulfill({
        body: readFileSync(filePath),
        contentType: MIME_TYPES[extname(filePath)] || 'application/octet-stream',
      });
    } catch { return route.fallback(); }
  });
}

// ─── Public API ─────────────────────────────────────────────────────────────

/**
 * Launch a Playwright Chromium browser, or connect to a running one: a Playwright server (`playwright run-server`,
 * `launchServer()`), also on another machine, like one with a GPU. All files go through the connection.
 * @param {{headed?: boolean, browserUrl?: string}} opts
 */
export async function launchBrowser(opts = {}) {
  if (!_chromium) {
    const pw = await requireOptional('playwright');
    _chromium = pw.chromium;
  }
  if (opts.browserUrl) {
    // a server behind a proxy or in a container's host may ask for headers, like Host
    const headers = process.env.THREEPIPE_BROWSER_HEADERS ? JSON.parse(process.env.THREEPIPE_BROWSER_HEADERS) : undefined;
    const browser = await _chromium.connect(opts.browserUrl, { headers, timeout: 15000 }).catch(error => {
      throw new Error(`Cannot connect to the browser of --browser-url. Its Playwright has to be the same version as the one here.\n${error.message.split('\n').slice(0, 6).join('\n')}`);
    });
    return { browser, close: () => browser.close() }; // closes what this connection opened; the server runs on
  }
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || await detectAlpineChromium();
  const launch = () => _chromium.launch({
    headless: !opts.headed,
    args: getChromeArgs(opts.headed),
    ...(executablePath ? { executablePath } : {}),
  });
  const browser = await launch().catch(async error => {
    if (executablePath || !error.message.includes("Executable doesn't exist")) throw error;
    await installOptional('Chromium', 'npx playwright install chromium');
    return launch();
  });
  return { browser, close: () => browser.close() };
}

// Browser preamble — timer ref-counting + process stubs.
// Tracks pending setTimeout/setInterval so the page exits when all drain
// (matching Node.js event loop behavior). rAF is NOT tracked — animation
// loops don't prevent exit (same as Node.js .unref() behavior).
const BROWSER_PREAMBLE = `(function() {
  let _topLevelDone = false;
  const _timerIds = new Set();
  const _orig = {
    setTimeout: window.setTimeout.bind(window),
    clearTimeout: window.clearTimeout.bind(window),
    setInterval: window.setInterval.bind(window),
    clearInterval: window.clearInterval.bind(window),
  };
  function _checkExit() {
    if (_topLevelDone && _timerIds.size <= 0)
      window.__notifyDone({ done: true, exitCode: window.process?.exitCode ?? 0 });
  }
  window.setTimeout = (fn, ms, ...args) => {
    const id = _orig.setTimeout((...a) => { _timerIds.delete(id); fn(...a); _checkExit(); }, ms, ...args);
    _timerIds.add(id);
    return id;
  };
  window.clearTimeout = (id) => {
    _timerIds.delete(id);
    _orig.clearTimeout(id); _checkExit();
  };
  window.setInterval = (fn, ms, ...args) => {
    const id = _orig.setInterval(fn, ms, ...args);
    _timerIds.add(id);
    return id;
  };
  window.clearInterval = (id) => {
    _timerIds.delete(id);
    _orig.clearInterval(id); _checkExit();
  };

  // The frame clock: requestAnimationFrame without the screen. A frame every 16 ms, as in Node (polyfill.mjs), and
  // while an image is made (__fastFrames) as fast as the GPU draws: at most 3 frames wait on it, told by fences.
  if (!window.__cliConfig?.headed) {
    const frames = new Map(), fences = [], channel = new MessageChannel();
    let id = 0, gl = null, scheduled = false;
    const schedule = (wait) => {
      if (scheduled || !frames.size) return;
      scheduled = true;
      if (gl && !wait) channel.port2.postMessage(0);
      else _orig.setTimeout(tick, gl ? 1 : 16);
    };
    const tick = () => {
      scheduled = false;
      if (gl) {
        while (fences.length && (gl.isContextLost() || gl.getSyncParameter(fences[0], gl.SYNC_STATUS) === gl.SIGNALED)) gl.deleteSync(fences.shift());
        if (fences.length >= 3) return schedule(true);
      }
      for (const key of [...frames.keys()]) {
        const callback = frames.get(key);
        frames.delete(key);
        try { callback?.(performance.now()); } catch (error) { reportError(error); }
      }
      if (gl) {
        fences.push(gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0));
        gl.flush();
      }
      schedule();
    };
    channel.port1.onmessage = tick;
    window.requestAnimationFrame = (callback) => { frames.set(++id, callback); schedule(); return id; };
    window.cancelAnimationFrame = (key) => frames.delete(key);
    window.__fastFrames = (context) => {
      gl = context;
      return () => {
        for (const fence of fences.splice(0)) gl.deleteSync(fence);
        gl = null;
      };
    };
  }

  if (!window.process) window.process = {};
  window.process.exit = (code = 0) => {
    window.process.exitCode = code;
    window.__notifyDone({ done: true, exitCode: code });
  };
  if (window.process.exitCode === undefined) window.process.exitCode = 0;
  window.process.env = window.__cliConfig?.env || {};
  window.process.cwd = () => window.__cliConfig?.cwd || '/';
  window.__markTopLevelDone = () => { _topLevelDone = true; _checkExit(); };
})();`;

/**
 * Run helpers in a browser page with __cliConfig.
 *
 * @param {object} page — Playwright page with routes already set up
 * @param {object} cliConfig — becomes window.__cliConfig in the browser
 * @param {object} [opts] — { width, height, timeout, script }
 */
export async function runInBrowser(page, cliConfig, { width = 800, height = 600, timeout = 120000, script } = {}) {
  await page.goto('about:blank');
  await page.evaluate(cfg => { window.__cliConfig = cfg; window.__browser = true; }, cliConfig);

  // Same wrapper for all modes. Default mode serves `await context()` as the script.
  const userCode = script || `import { context } from '@threepipe/cli/helpers';\nawait context();`;
  const moduleScript = `try {
  await import('./user-script.mjs');
} catch(e) {
  console.error(e.stack || e.message);
  window.process.exitCode = 1;
} finally {
  window.__markTopLevelDone();
}`;

  // Result callback — page calls __notifyDone(result) when done (no polling).
  let resolveResult;
  const resultPromise = new Promise(r => { resolveResult = r; });
  await page.exposeFunction('__notifyDone', (result) => resolveResult(result));

  // Serve user script as a separate module — browser's native loader handles imports.
  await page.route('https://localhost/user-script.mjs', r => r.fulfill({
    body: userCode, contentType: 'application/javascript',
  }));

  // Serve wrapper script via route to avoid HTML escaping issues with inline scripts.
  await page.route('https://localhost/exec-script.mjs', r => r.fulfill({
    body: moduleScript, contentType: 'application/javascript',
  }));

  await page.setContent(`<!DOCTYPE html>
<html><head><base href="https://localhost/">
<script type="importmap">{"imports":{"threepipe":"./packages/threepipe/dist/index.mjs","three":"./packages/threepipe/dist/index.mjs","three/addons/":"./packages/three/examples/jsm/","three/examples/jsm/":"./packages/three/examples/jsm/","@threepipe/webgi-plugins":"./packages/webgi-plugins/dist/index.mjs","@threepipe/cli/helpers":"./src/helpers.mjs"}}</script></head>
<body style="margin:0;background:#000;">
<script>${BROWSER_PREAMBLE}</script>
<canvas id="canvas" width="${width}" height="${height}" style="width:${width}px;height:${height}px;"></canvas>
<script type="module" src="./exec-script.mjs"></script></body></html>`, { waitUntil: 'domcontentloaded' });

  // Wait for result — __notifyDone resolves the promise directly (no polling).
  let timeoutId;
  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(`Timed out waiting for browser result after ${timeout}ms`)), timeout);
  });
  const result = await Promise.race([resultPromise, timeoutPromise]);
  clearTimeout(timeoutId);
  return { ...result, writes: await page.evaluate(() => window.__writeCount || 0) };
}

/**
 * Run a command in a browser page — unified entry point for render, convert, exec.
 *
 * All browser commands follow the same flow:
 *   newPage → setupPage → setupFileRoutes → runInBrowser → save downloads → page.close
 *
 * @param {object} browser — Playwright browser
 * @param {object} opts — __cliConfig + command-specific fields:
 *   For snapshot/convert: modelUrl (absolute path), snapshotPath, outputPath
 *   For exec: evalCode or scriptFile, scriptBaseDir
 * @returns {Promise<object>} — result from page
 */
export async function runCommandInBrowser(browser, opts = {}) {
  const width = opts.width || 800;
  const height = opts.height || 600;
  const timeout = opts.timeout || 120000;
  // Exec mode: -e (evalCode) or -f (scriptFile)
  const userScript = opts.evalCode || (opts.scriptFile ? readFileSync(opts.scriptFile, 'utf8') : null);
  const isExec = !!userScript;

  const context = await browser.newContext({ viewport: { width, height } });
  const page = await context.newPage();
  await setupPage(page, { ...opts, exec: isExec });

  // threepipe and three, from where Node finds them (also linked ones): code of the CLI, so not through the sandbox.
  const { packageFolders } = await import('./resolver.mjs');
  const { readFile } = await import('node:fs/promises');
  const folders = packageFolders(opts.cwd);
  await page.route('https://localhost/packages/**', async route => {
    const [, , name, ...path] = new URL(route.request().url()).pathname.split('/');
    if (!folders[name]) return route.abort();
    try { await route.fulfill({ body: await readFile(join(folders[name], ...path)), contentType: MIME_TYPES[extname(path.at(-1))] || 'application/javascript' }); }
    catch (error) { console.error(`[browser] ${name}/${path.join('/')}: ${error.message}`); await route.abort(); }
  });
  // Other packages of the project, for scripts
  const userNodeModules = resolve(opts.cwd || process.cwd(), 'node_modules');
  await page.route('https://localhost/node_modules/**', async route => {
    const relPath = new URL(route.request().url()).pathname.replace('/node_modules/', '');
    try { await route.fulfill({ body: readFileSync(resolve(userNodeModules, relPath)), contentType: MIME_TYPES[extname(relPath)] || 'application/javascript' }); }
    catch { await route.abort(); }
  });

  // File routes — model dir for render/convert, CWD/script dir for exec
  if (opts.modelUrl) {
    const absModelPath = resolve(opts.modelUrl);
    const modelDir = dirname(absModelPath);
    await setupFileRoutes(page, 'files', modelDir, { sandbox: opts.sandbox, allowedFile: absModelPath });
    opts = { ...opts, modelUrl: './files/' + basename(absModelPath) };
  }
  // Each local file of a flag at its own URL; the sandbox is checked in readFileSync
  for (const key of ['envMap', 'bgMap', 'config']) {
    const path = opts[key];
    if (!path || !isAbsolute(path)) continue;
    const url = `https://localhost/flags/${key}/${encodeURIComponent(basename(path))}`;
    await page.route(url, route => route.fulfill({ body: readFileSync(path), contentType: MIME_TYPES[extname(path)] || 'application/octet-stream' }));
    opts = { ...opts, [key]: url };
  }
  if (isExec) {
    // Exec: serve CWD at root so relative paths work like Node.js.
    const baseDir = opts.scriptBaseDir || opts.cwd || process.cwd();
    await setupFileRoutes(page, '', baseDir, { sandbox: opts.sandbox });
    opts = { ...opts, cwd: baseDir };
  }

  // Save downloads in realtime as writeFile() fires <a> clicks in browser mode.
  // Uses __downloadPaths for intended save path, validates against sandbox.
  const { isAllowed } = await import('./sandbox.mjs');
  const cwd = opts.cwd || process.cwd();
  const pendingDownloads = [];
  page.on('download', (download) => {
    const p = (async () => {
      const intendedPath = await page.evaluate(() =>
        (window.__downloadPaths || []).shift()
      ).catch(() => null);

      const savePath = intendedPath
        ? resolve(cwd, intendedPath)
        : resolve(cwd, basename(download.suggestedFilename() || 'download'));

      if (!isAllowed(savePath, 'write')) {
        console.warn(`[sandbox] Write blocked: ${savePath}`);
        await download.delete();
        return;
      }
      await download.saveAs(savePath);
      await download.delete().catch(() => {});
    })();
    pendingDownloads.push(p);
  });

  // without the browser's URL: it can hold a token, and scripts run in the page
  const result = await runInBrowser(page, { ...opts, browserUrl: undefined }, {
    width, height, timeout,
    script: userScript,
  });

  // a download is announced some time after its click: wait for each file the page wrote
  for (let waited = 0; pendingDownloads.length < result.writes && waited < 30000; waited += 20) await new Promise(r => setTimeout(r, 20));
  if (pendingDownloads.length < result.writes) throw new Error(`The browser saved ${pendingDownloads.length} of ${result.writes} files`);
  await Promise.all(pendingDownloads);

  // --capture page: Playwright-level screenshot. Get the buffer and route
  // the write through sandbox.writeFileSync instead of page.screenshot({
  // path }) — otherwise Playwright writes directly, bypassing the sandbox.
  if (opts.snapshotPath && opts.capture === 'page') {
    const buf = await page.locator('#canvas').screenshot();
    const { writeFileSync: sandboxWrite } = await import('./sandbox.mjs');
    sandboxWrite(resolve(opts.snapshotPath), buf);
  }

  // The GPU that rendered, to tell a real one from software
  const gpu = await page.evaluate(() => {
    const gl = document.getElementById('canvas')?.getContext('webgl2');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : null;
  }).catch(() => null);
  if (gpu) globalThis.__cliResult = { ...globalThis.__cliResult, gpu };

  // the caller closes the browser, and the page with it
  return result;
}

