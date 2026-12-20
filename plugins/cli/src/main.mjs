#!/usr/bin/env node

/**
 * threepipe CLI — Headless three.js / threepipe for Node.js and AI agents
 *
 * Flag-based CLI — no subcommands. Actions compose via flags.
 *
 * Usage:
 *   threepipe model.glb --snapshot              # render → model.png
 *   threepipe model.glb --snapshot out.png      # render → out.png
 *   threepipe model.glb --sheet                 # several views → model-sheet.png
 *   threepipe model.glb --show                  # draw it in the terminal
 *   threepipe model.glb -o out.glb              # convert → out.glb
 *   threepipe model.glb --info                  # inspect model
 *   threepipe -f script.mjs model.glb           # run script with model
 *   threepipe -e "await context()"              # eval inline code
 *   threepipe model.glb --snapshot -o out.glb   # snapshot + convert
 */

import { program, Option } from 'commander';
import { createRequire } from 'node:module';

const { version } = createRequire(import.meta.url)('../package.json');

// ─── Flag parsers ───────────────────────────────────────────────────────────

/** Boolean parser that supports `--flag=false` and `--flag=0`. */
const parseBool = (v) => v !== 'false' && v !== '0';

/** Boolean-or-auto parser: 'auto' passes through, otherwise boolean. */
const parseBoolOrAuto = (v) => v === 'auto' ? 'auto' : v !== 'false' && v !== '0';

/** parseInt without its second argument, which Commander would fill with the previous value. */
const parseIntR10 = (v) => parseInt(v, 10);

/** parseFloat for numeric flags. */
const parseNum = (v) => parseFloat(v);

// In --json mode, redirect console.log/info to stderr so that library logs
// (threepipe init, three.js loader warnings) don't pollute JSON on stdout.
if (process.argv.includes('--json')) {
  console.log = (...args) => process.stderr.write(args.map(String).join(' ') + '\n');
  console.info = (...args) => process.stderr.write(args.map(String).join(' ') + '\n');
}

// ─── Program definition ─────────────────────────────────────────────────────

program
  .name('threepipe')
  .description('Headless three.js / threepipe CLI — 3D for Node.js and AI agents')
  .version(version)
  .argument('[model]', 'Input 3D model file')

  // ── Actions ──
  .option('--snapshot [path]', 'Render to image (default: {model}.png)')
  .option('--sheet [path]', 'Render several views to one image (default: {model}-sheet.png)')
  .option('--views <list>', 'Views of --sheet: names (front,right,back,left,top,bottom,iso) or a number of turns', 'front,right,back,left,top,iso')
  .addOption(new Option('--show [protocol]', 'Draw the render in the terminal (default: what it supports)').choices(['kitty', 'iterm2', 'sixel', 'blocks']))
  .option('-o, --output <path>', 'Convert/export model to path')
  .option('--info [path]', 'Inspect model stats (to stdout or file)')
  .option('-e, --eval <code>', 'Evaluate inline JavaScript (ESM, like node -e)')
  .option('-f, --file <path>', 'Run a script file (in-process)')
  .option('-i, --input <path>', 'Input model file (alternative to positional)')

  // ── Meta ──
  .option('--json', 'Output in JSON format')
  .option('--sandbox [mode]', 'Sandbox: strict (no value) or defaults', 'defaults')
  .option('--no-sandbox', 'Unrestricted file access')
  .addOption(new Option('--renderer <type>', 'browser: in Chromium, with ground, reflections and all effects (default for renders). webgpu: in Node.js, no browser (default for scripts). none: no rendering').choices(['browser', 'webgpu', 'none']))
  .addOption(new Option('--look <name>', 'studio: ground, reflections, soft shadows, ambient occlusion. plain: none of these').choices(['studio', 'plain']).default('studio'))
  .addOption(new Option('--webgpu <package>', 'The npm package that provides WebGPU').choices(['@drawcall/webgpu', 'webgpu']).env('THREEPIPE_WEBGPU'))
  .addOption(new Option('--browser-url <ws-url>', 'The running Playwright server to render in, instead of a local Chromium').env('THREEPIPE_BROWSER_URL'))
  .option('--headed', 'Show browser window (browser renderer only)')
  .option('--keep-alive', 'Don\'t dispose after operations (future: REPL)')
  .addOption(new Option('--log-level <level>', 'Log verbosity').choices(['error', 'warn', 'info', 'verbose', 'debug']).default('info'))
  .option('-q, --quiet', 'Alias for --log-level error')
  .option('--verbose', 'Alias for --log-level verbose')
  .option('--seed <n>', 'Deterministic seed (makes output reproducible)', parseIntR10)
  .option('--auto-install', 'Auto-install missing optional dependencies without prompting')

  // ── Model loading ──
  .option('--auto-center [bool]', 'Center model (auto=true when no cameras)', parseBoolOrAuto, 'auto')
  .option('--no-auto-center', 'Do not center model')
  .option('--auto-scale [bool]', 'Scale to fit radius (auto=true when no cameras)', parseBoolOrAuto, 'auto')
  .option('--no-auto-scale', 'Do not scale model')
  .option('--auto-scale-radius <n>', 'Target radius for auto-scale', parseNum, 2)
  .option('--center-geometries [bool]', 'Center geometry pivots', parseBool, false)
  .option('--center-geometries-keep-position [bool]', 'Keep world position when centering', parseBool, false)
  .option('--license <text>', 'Embed license string')
  .option('--ignore-model-config [bool]', 'Ignore WEBGI_viewer config in GLB', parseBool, false)
  .option('--recompute-normals [bool]', 'Recompute vertex normals', parseBool, false)
  .option('--embed-config [bool]', 'Embed viewer config in exported GLB', parseBool, true)
  .option('--no-embed-config', 'Do not embed viewer config')

  // ── Render output ──
  .option('-W, --width <px>', 'Image width in pixels', parseIntR10, 800)
  .option('-H, --height <px>', 'Image height in pixels', parseIntR10, 600)
  .option('--max-dim <px>', 'Max viewport dimension', parseIntR10, 4096)
  .option('-s, --render-scale <val>', 'Render scale', parseNum, 1)
  .option('--format <fmt>', 'Output format: png, jpg, webp (default: infer from extension)')
  .option('--quality <0-1>', 'JPEG/WebP quality', parseNum, 0.95)
  .option('--config <path>', 'Load viewer config (.vjson)')

  // ── Camera ──
  .option('--fit-view [bool]', 'Fit camera to scene', parseBoolOrAuto, 'auto')
  .option('--no-fit-view', 'Do not fit camera to scene')
  .option('--camera <name>', 'Camera: auto, default, or name', 'auto')
  .option('--camera-position <x,y,z>', 'Camera position (x,y,z)')
  .option('--camera-target <x,y,z>', 'Camera look-at target (x,y,z)')
  .option('--fov <degrees>', 'Field of view in degrees', parseNum)
  .option('--distance-multiplier <n>', 'Fit-view distance multiplier', parseNum, 1.5)

  // ── Background & environment ──
  .option('--env-map <path>', 'Environment map (.hdr) path or URL (default: a soft studio light)')
  .option('--env-intensity <n>', 'Environment light intensity', parseNum)
  .option('--env-rotation <deg>', 'Environment rotation in degrees', parseNum)
  .option('--bg-color <color>', 'Background color (default: white)')
  .option('--background <color>', 'Background color (deprecated, use --bg-color)')
  .option('--bg-map <path>', 'Background image/HDR, or "environment"')
  .option('--bg-intensity <n>', 'Background intensity', parseNum)
  .option('--bg-rotation <deg>', 'Background rotation in degrees', parseNum)
  .option('--transparent [bool]', 'Transparent background, without the ground (PNG/WebP only)', parseBool, false)

  // ── Rendering pipeline (browser only, except tonemap and exposure) ──
  .option('--rgbm [bool]', 'RGBM16 encoding (default: on, off with --transparent)', parseBool)
  .option('--msaa [samples]', 'MSAA anti-aliasing')
  .option('--tonemap <mode>', 'Tonemapping: linear, reinhard, cineon, aces, agx (default: aces, or the file\'s own)')
  .option('--exposure <val>', 'Exposure value (default: 1, or the file\'s own)', parseNum)
  .option('--tonemap-bg [bool]', 'Apply tonemapping to background', parseBool)
  .option('--ssao [bool]', 'Screen-space ambient occlusion (default: on in the studio look)', parseBool)
  .option('--no-ssao', 'No ambient occlusion')
  .option('--ground [type]', 'Another ground: default, contact-shadow, contact')
  .option('--no-ground', 'No ground')
  .option('--hdri-ground [bool]', 'HDRi ground projection', parseBool, false)
  .option('--samples <n>', 'Progressive frame count (browser only)', parseIntR10, 128)
  .addOption(new Option('--capture <method>', 'Capture method (browser only)').choices(['canvas', 'page']).default('canvas'));

// ─── Main action ─────────────────────────────────────────────────────────────

program.action(async (model, opts) => {
  // Resolve model: positional arg or -i flag (not both)
  const modelPath = model || opts.input;
  if (model && opts.input) throw new Error('Specify model as positional argument or -i, not both.');
  if (opts.eval && opts.file) throw new Error('Specify -e or -f, not both.');

  // Resolve log level from aliases
  if (opts.quiet) opts.logLevel = 'error';
  if (opts.verbose) opts.logLevel = 'verbose';

  // No args at all → help
  if (!modelPath && !opts.eval && !opts.file && !opts.snapshot && !opts.sheet && !opts.show && !opts.output && !opts.info) {
    program.help();
    return;
  }

  // Validate
  if (opts.info && !modelPath && !opts.eval && !opts.file)
    throw new Error('--info requires a model (-i) or script (-e/-f).');
  for (const action of ['snapshot', 'sheet', 'show']) {
    if (!opts[action]) continue;
    if (!modelPath && !opts.eval && !opts.file) throw new Error(`--${action} requires a model (-i) or script (-e/-f).`);
    if (opts.renderer === 'none') throw new Error(`Cannot use --${action} with --renderer none.`);
  }
  if (opts.output && !modelPath && !opts.eval && !opts.file)
    throw new Error('-o requires a model (-i) or script (-e/-f).');

  const { buildCliConfig, runCommand } = await import('./shared.mjs');
  globalThis.__cliConfig = buildCliConfig({ ...opts, modelPath });
  await runCommand();
});

// ─── Parse and run ──────────────────────────────────────────────────────────

try {
  await program.parseAsync(process.argv);
} catch (err) {
  const { logger } = await import('./logger.mjs');
  logger.error('Error', err.message);
  process.exitCode = err.exitCode || 1;
}

