/**
 * Shared CLI helpers — config building and command execution.
 */

import { resolve, dirname, basename, extname, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { readFileSync, statSync, writeFileSync } from './sandbox.mjs';
import { pathToFileURL } from 'node:url';
import { logger, formatBytes, formatDuration } from './logger.mjs';

// ─── Input validation ───────────────────────────────────────────────────────

/**
 * Validate input file exists, log status. Returns absolute path.
 */
function validateInput(path) {
  const absPath = resolve(path);
  let fileSize;
  try { fileSize = statSync(absPath).size; }
  catch { throw new Error(`File not found: ${absPath}`); }
  logger.status('Loading', `${path} (${formatBytes(fileSize)})`);
  return absPath;
}

// ─── Config building ────────────────────────────────────────────────────────

// parseBoolOrAuto is in main.mjs — Commander applies it before
// opts reach buildCliConfig, so values are already parsed.

/**
 * Resolve snapshot output path.
 * --snapshot out.png → 'out.png'
 * --snapshot (no value, true) → derive from model name + format
 * --snapshot not set → null
 */
function resolveSnapshotPath(snapshot, modelUrl, format) {
  if (!snapshot) return null;
  if (typeof snapshot === 'string') return resolve(snapshot);
  // --snapshot with no path: derive from model or default
  if (modelUrl) {
    const base = basename(modelUrl, extname(modelUrl));
    return resolve(base + '.' + (format || 'png'));
  }
  return resolve('snapshot.' + (format || 'png'));
}

/**
 * Resolve info output path.
 * --info report.txt → 'report.txt'
 * --info (no value, true) → null (stdout)
 */
function resolveInfoPath(info) {
  if (!info) return null;
  if (typeof info === 'string') return resolve(info);
  return null; // true = stdout
}

/** An absolute path, so a script and the sandbox mean the same file; URLs and 'environment' as they are. */
const localPath = path => !path || path === 'environment' || /^[a-z][\w+.-]+:/i.test(path) ? path : resolve(path);

/**
 * Build __cliConfig from parsed CLI flags.
 * Flat config — no nested objects. Each helper picks what it needs.
 */
export function buildCliConfig(opts) {
  const modelUrl = opts.modelPath ? resolve(opts.modelPath) : null;
  // --show draws an image that is rendered anyway, or a snapshot (to a temporary file when there is a terminal)
  const tmpDir = resolve(tmpdir(), `threepipe-cli-${process.pid}`);
  const showOnly = opts.show && !opts.snapshot && !opts.sheet;
  const snapshotPath = showOnly && process.stdout.isTTY ? resolve(tmpDir, 'show.png') : resolveSnapshotPath(opts.snapshot || showOnly, modelUrl, opts.format);
  const sheetPath = !opts.sheet ? null : typeof opts.sheet === 'string' ? resolve(opts.sheet)
    : resolve((modelUrl ? basename(modelUrl, extname(modelUrl)) + '-' : '') + 'sheet.png');
  const outputPath = opts.output ? resolve(opts.output) : null;
  const infoPath = resolveInfoPath(opts.info);
  const scriptFile = opts.file ? resolve(opts.file) : null;

  return {
    // input/output
    modelUrl,
    snapshotPath,
    sheetPath,
    views: opts.views,
    show: opts.show,
    tmpDir,
    outputPath,
    infoPath,
    info: !!opts.info,

    // execution
    evalCode: opts.eval || null,
    scriptFile,
    scriptBaseDir: scriptFile ? dirname(scriptFile) : null,

    // viewer
    // opaque, as in the editors: with half floats a ground with some transmission is see-through in the image.
    // A cut-out needs the half floats, for its soft edges
    rgbm: opts.rgbm ?? !(opts.transparent || opts.bgColor === 'transparent'),
    msaa: opts.msaa,
    renderScale: opts.renderScale ?? 1,

    // model loading
    autoCenter: opts.autoCenter,
    autoScale: opts.autoScale,
    autoScaleRadius: opts.autoScaleRadius,
    centerGeometries: opts.centerGeometries ?? false,
    centerGeometriesKeepPosition: opts.centerGeometriesKeepPosition ?? false,
    license: opts.license,
    importConfig: opts.ignoreModelConfig ? false : undefined,
    recomputeNormals: opts.recomputeNormals ?? false,
    embedConfig: opts.embedConfig ?? true,

    // scene
    bgColor: opts.bgColor ?? opts.background,
    bgMap: localPath(opts.bgMap),
    transparent: opts.transparent ?? false,
    envMap: localPath(opts.envMap),
    envIntensity: opts.envIntensity,
    envRotation: opts.envRotation,
    bgIntensity: opts.bgIntensity,
    bgRotation: opts.bgRotation,
    fitView: opts.fitView ?? 'auto',
    camera: opts.camera ?? 'auto',
    cameraPosition: opts.cameraPosition,
    cameraTarget: opts.cameraTarget,
    fov: opts.fov,
    distanceMultiplier: opts.distanceMultiplier ?? 1.5,

    // render
    width: opts.width ?? 800,
    height: opts.height ?? 600,
    maxDim: opts.maxDim ?? 4096,
    format: opts.format,
    quality: opts.quality ?? 0.95,
    samples: opts.samples ?? 128,
    capture: opts.capture ?? 'canvas',
    tonemap: opts.tonemap,
    exposure: opts.exposure,
    tonemapBg: opts.tonemapBg,
    ssao: opts.ssao,
    ground: opts.ground,
    hdriGround: opts.hdriGround ?? false,
    config: localPath(opts.config),
    seed: opts.seed,

    // meta
    // renders are made in the browser, for the look; scripts run in Node
    renderer: opts.renderer ?? (opts.eval || opts.file ? 'webgpu' : 'browser'),
    rendererGiven: !!opts.renderer,
    look: opts.look ?? 'studio',
    webgpu: opts.webgpu,
    sandbox: opts.sandbox,
    logLevel: opts.logLevel ?? 'info',
    verbose: (opts.logLevel === 'verbose' || opts.logLevel === 'debug'),
    json: opts.json ?? false,
    headed: opts.headed ?? false,
    browserUrl: opts.browserUrl,
    keepAlive: opts.keepAlive ?? false,
    autoInstall: opts.autoInstall ?? false,
    cwd: process.cwd(),
  };
}

// ─── Browser-only flag warnings ─────────────────────────────────────────────

const BROWSER_ONLY_FLAGS = [
  'rgbm', 'msaa', 'tonemapBg', 'ssao', 'ground', 'hdriGround',
];

function warnBrowserOnlyFlags(cfg) {
  if (cfg.renderer === 'browser') return;
  const used = BROWSER_ONLY_FLAGS.filter(flag => cfg[flag] !== false && cfg[flag] !== undefined);
  if (used.length > 0) {
    const flagNames = used.map(f => '--' + f.replace(/([A-Z])/g, '-$1').toLowerCase());
    logger.warn('Warning', `${flagNames.join(', ')} only work with --renderer browser. Ignored with WebGPU.`);
  }
}

// ─── Command execution ──────────────────────────────────────────────────────

/**
 * Run the CLI command — unified entry point for all modes.
 *
 * Execution paths:
 *   1. renders, and --renderer browser → Playwright page
 *   2. -e code, -f script → imported in this process
 *   3. Model operations → context() in this process
 */
export async function runCommand() {
  const cfg = globalThis.__cliConfig;
  const start = performance.now();

  // Install exit tracker for unified auto-dispose
  const { install, markTopLevelDone } = await import('./exit-tracker.mjs');
  install();
  const { installResolver } = await import('./resolver.mjs');
  installResolver(cfg.cwd);

  if (cfg.logLevel) logger.setLevel(cfg.logLevel);
  warnBrowserOnlyFlags(cfg);

  // Configure sandbox BEFORE any file I/O — validateInput's statSync
  // must run under sandbox rules, not the initial 'none' mode.
  const { configureSandbox } = await import('./sandbox.mjs');
  configureSandbox(cfg);
  if (cfg.modelUrl) cfg.modelUrl = validateInput(cfg.modelUrl);

  const script = cfg.evalCode || cfg.scriptFile;
  const renders = !!(cfg.snapshotPath || cfg.sheetPath);
  const { mkdirSync, rmSync } = await import('node:fs');
  if (renders) mkdirSync(cfg.tmpDir, { recursive: true });

  try {
    const inBrowser = { ...cfg, outputPath: cfg.rendererGiven || script ? cfg.outputPath : null };
    if (cfg.renderer === 'browser' && (renders || inBrowser.outputPath || script)) {
      await runBrowser(inBrowser);
      // --info and -o next to a render: here in Node, with the model as it is in the file and not in the studio
      const outputPath = inBrowser.outputPath ? null : cfg.outputPath;
      if ((cfg.info || outputPath) && cfg.modelUrl && !script) await runInProcess({ ...cfg, snapshotPath: null, sheetPath: null, outputPath, renderer: 'none', combined: true });
    } else if (script) {
      await runScript(cfg);
    } else {
      await runInProcess(renders ? cfg : { ...cfg, renderer: 'none' });
    }

    if (renders) await finishRenders(cfg);
    if (cfg.outputPath) logOutputFile(cfg.outputPath, 'Converted');
    if (cfg.json && !script && (renders || cfg.outputPath)) printJson(cfg);
  } finally {
    // the exit tracker disposes the viewer when the script's timers are done
    markTopLevelDone();
    if (renders) rmSync(cfg.tmpDir, { recursive: true, force: true });
  }
  logger.success('Completed', formatDuration(performance.now() - start));
}

// ─── Execution paths ─────────────────────────────────────────────────────────

/** Browser: launch Playwright, run everything in page. */
async function runBrowser(cfg) {
  const { launchBrowser, runCommandInBrowser } = await import('./browser.mjs');
  const { browser, close } = await launchBrowser({ headed: cfg.headed, browserUrl: cfg.browserUrl });
  try {
    const result = await runCommandInBrowser(browser, cfg);
    if (result.exitCode) {
      const err = new Error(`Browser exec exited with code ${result.exitCode}`);
      err.exitCode = result.exitCode;
      throw err;
    }
    return result;
  } finally {
    await close();
  }
}

/** -e and -f: the same, a module imported in this process. It calls context() if it wants the CLI's actions. */
async function runScript(cfg) {
  await import('./polyfill-apply.mjs'); // before the script imports three.js
  if (cfg.renderer !== 'none') {
    // navigator.gpu has to be there when the script makes its renderer; a script that renders nothing runs without a GPU
    const { loadWebGPU } = await import('./webgpu.mjs');
    await loadWebGPU(cfg.webgpu).catch(error => logger.warn('Warning', `No WebGPU for this script: ${error.message}`));
  }
  const { evalModule } = await import('./resolver.mjs');
  try {
    await import(cfg.evalCode ? evalModule(cfg.evalCode, cfg.cwd) : pathToFileURL(cfg.scriptFile).href);
  } catch (error) {
    if (error?.stack) error.message = error.stack; // where in the script
    throw error;
  }
}

/** Model operations: in-process context(). */
async function runInProcess(cfg) {
  globalThis.__cliConfig = cfg;
  const { context } = await import('./helpers.mjs');
  return await context();
}

// ─── Results ─────────────────────────────────────────────────────────────────

/** Put the sheet together, check the images and show them. The same for both renderers: they left files. */
async function finishRenders(cfg) {
  const { default: sharp } = await import('sharp');
  const images = cfg.__renders = [];
  const exists = path => { try { return statSync(path).size > 0; } catch { return false; } };

  if (cfg.sheetPath && exists(resolve(cfg.tmpDir, 'view-0.png'))) {
    const { parseViews } = await import('./helpers.mjs');
    const views = parseViews(cfg.views), columns = views.length === 4 ? 2 : Math.min(4, views.length < 7 ? 3 : 4, views.length);
    const tiles = views.map((_, i) => ({ input: readFileSync(resolve(cfg.tmpDir, `view-${i}.png`)), left: i % columns * cfg.width, top: Math.floor(i / columns) * cfg.height }));
    const sheet = sharp({ create: { width: columns * cfg.width, height: Math.ceil(views.length / columns) * cfg.height, channels: 4, background: '#0000' } }).composite(tiles);
    writeFileSync(cfg.sheetPath, await sheet.toFormat({ jpg: 'jpeg', jpeg: 'jpeg', webp: 'webp' }[extname(cfg.sheetPath).slice(1).toLowerCase()] ?? 'png').toBuffer());
    images.push({ path: cfg.sheetPath, views: views.map(v => v.name) });
  }
  if (cfg.snapshotPath && exists(cfg.snapshotPath)) images.unshift({ path: cfg.snapshotPath });

  for (const image of images) {
    const temporary = image.path.startsWith(cfg.tmpDir);
    const data = readFileSync(image.path), { width, height } = await sharp(data).metadata();
    Object.assign(image, { width, height, bytes: data.length });
    const warning = await checkImage(sharp(data));
    if (warning) image.warning = warning;
    if (image.warning) logger.warn('Warning', `${basename(image.path)}: ${image.warning}`);
    if (!temporary) logOutputFile(image.path, 'Saved');
    if (cfg.show && process.stdout.isTTY) {
      const { detectProtocol, encodeForTerminal } = await import('./terminal.mjs');
      const protocol = typeof cfg.show === 'string' ? cfg.show : await detectProtocol();
      process.stdout.write(await encodeForTerminal(data, { protocol, columns: process.stdout.columns - 1, rows: process.stdout.rows - 4 }));
    } else if (cfg.show && !cfg.json) process.stdout.write(image.path + '\n'); // not a terminal: say where it is
  }
}

/** What is wrong with a render that shows nothing, or only a silhouette. */
async function checkImage(image) {
  const data = await image.ensureAlpha().raw().toBuffer();
  let drawn = 0, solid = 0, black = 0;
  for (let i = 0; i < data.length; i += 4) {
    // unlike the first pixel, the background of a framed model
    if ([0, 1, 2, 3].every(c => Math.abs(data[i + c] - data[c]) < 4)) continue;
    drawn++;
    if (data[i + 3] < 250) continue; // a soft edge
    solid++;
    if (Math.max(data[i], data[i + 1], data[i + 2]) < 4) black++;
  }
  if (!drawn) return 'The image is one flat colour: the model is out of view, or was not drawn.';
  if (solid && black > solid * 0.9) return 'The model is black: no light reaches its materials. With --renderer webgpu, old material types (Phong, Lambert) get no light from the environment.';
}

/** --json: one object with what was made, and the model's stats under `info` with --info. */
function printJson(cfg) {
  const path = p => relative(cfg.cwd, p) || p;
  process.stdout.write(JSON.stringify({
    ...globalThis.__cliResult,
    ...cfg.__renders?.length ? { renderer: cfg.renderer, renders: cfg.__renders.filter(r => !r.path.startsWith(cfg.tmpDir)).map(r => ({ ...r, path: path(r.path) })) } : {},
    ...cfg.outputPath ? { output: { path: path(cfg.outputPath), bytes: statSync(cfg.outputPath).size } } : {},
  }, null, 2) + '\n');
}

function logOutputFile(path, label) {
  try {
    const size = statSync(path).size;
    logger.success(label, `${basename(path)} (${formatBytes(size)})`);
  } catch { /* file may not exist if action didn't produce output */ }
}
