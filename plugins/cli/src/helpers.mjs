/**
 * Helpers — importable functions for common 3D operations.
 *
 * In Node.js the viewer renders with WebGPU (webgpu.mjs), in the browser (--renderer browser) with WebGL.
 *
 * Two layers:
 *   Low-level (pure — take explicit opts, no globals):
 *     getViewer, loadModel, setupScene, snapshot, convert, disposeViewer
 *
 *   High-level (read __cliConfig, convenience):
 *     context() — merge __cliConfig + opts, load + setup, return context object
 *
 * Usage:
 *   // Context API (CLI flags applied automatically)
 *   const ctx = await context('model.glb');
 *   await ctx.snapshot('out.png');
 *   await ctx.convert('out.glb');
 *   ctx.dispose();
 *
 *   // Full control (no __cliConfig)
 *   const viewer = await getViewer({ rgbm: true });
 *   await loadModel('model.glb', { viewer, autoCenter: true });
 *   await setupScene(viewer, { bgColor: '#f00', envMap: 'env.hdr' });
 *   await snapshot('out.png', { viewer, width: 1920, height: 1080 });
 */

// Side-effect import: apply all polyfills in ESM evaluation order.
// MUST come before any import of 'three' or 'threepipe'.
import './polyfill-apply.mjs';

import { requireOptional } from './optional.mjs';
import { STUDIO, addEffects, addSavedEffects, applyEffects, bakeGround, hasOwnLook, unsupported } from './look.mjs';

// ─── Deterministic mode ─────────────────────────────────────────────────────

/**
 * Apply deterministic overrides for reproducible output.
 * Based on three.js e2e deterministic-injection.js.
 * Call before any rendering or model processing.
 */
export function applyDeterministicMode(seed) {
  let s = seed ?? Math.PI / 4;
  Math.random = () => { const x = Math.sin(s++) * 10000; return x - Math.floor(x); };

  let frameId = 0;
  const now = () => frameId * 16;
  if (typeof performance !== 'undefined') {
    performance._now = performance._now || performance.now;
    performance.now = now;
  }
  if (typeof Date !== 'undefined') {
    Date.now = now;
    Date.prototype.getTime = now;
  }
  if (typeof requestAnimationFrame === 'function') {
    const origRAF = globalThis.__origRAF || requestAnimationFrame;
    globalThis.__origRAF = origRAF;
    globalThis.requestAnimationFrame = (cb) => origRAF(() => { frameId++; cb(now()); });
  }
}

// ─── Internal utilities ─────────────────────────────────────────────────────

let _resolve;
async function resolvePath(path) {
  if (globalThis.__browser || path.startsWith('/') || path.startsWith('http') || path.startsWith('./') || path.startsWith('blob:')) return path;
  if (!_resolve) _resolve = (await import('node:path')).resolve;
  return _resolve(path);
}

function parseVec3(str) {
  if (!str) return null;
  const parts = str.split(',').map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return null;
  return parts;
}

function degToRad(deg) { return deg * Math.PI / 180; }

const VALID_TONEMAPS = ['linear', 'reinhard', 'cineon', 'aces', 'agx'];
const VALID_GROUNDS = ['default', 'contact-shadow', 'contact'];

function resolveFormat(format, outputPath) {
  if (format) return format.toLowerCase();
  if (!outputPath) return 'png';
  const ext = outputPath.split('.').pop()?.toLowerCase();
  return { png: 'png', jpg: 'jpg', jpeg: 'jpg', webp: 'webp' }[ext] || 'png';
}

function mimeFromFormat(format) {
  return format === 'jpg' || format === 'jpeg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
}

function applyMaxDim(width, height, maxDim) {
  if (!maxDim || (width <= maxDim && height <= maxDim)) return { width, height };
  const scale = maxDim / Math.max(width, height);
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** three.js, from threepipe's own exports: the same instance as the viewer's. */
const getTHREE = () => requireOptional('threepipe');


// ═══════════════════════════════════════════════════════════════════════════
// LOW-LEVEL HELPERS — pure functions, explicit opts, no __cliConfig access
// ═══════════════════════════════════════════════════════════════════════════

// ─── Viewer ─────────────────────────────────────────────────────────────────

/** The viewer config of the file that was loaded last, when it has one: `{viewer => config}` */
const _fileConfig = new WeakMap();

const FORMAT_PLUGINS = ['STLLoadPlugin', 'PLYLoadPlugin', 'USDZLoadPlugin', 'Rhino3dmLoadPlugin', 'KTX2LoadPlugin', 'GLTFMeshOptDecodePlugin'];

/** @type {import('threepipe').ThreeViewer | null} */
let _defaultViewer = null;
/** The GPU that renders it: {gpu, adapter} of loadWebGPU */
let _webgpu = null;

/**
 * Get or create the default ThreeViewer.
 * Node.js: WebGPU, or no renderer with `renderer: 'none'`. Browser: WebGL, in the page's canvas.
 * @param {object} [opts] - { renderer, webgpu, canvas, width, height, rgbm, msaa, renderScale }, else from the command's flags
 */
export async function getViewer(opts = {}) {
  if (_defaultViewer) return _defaultViewer;
  opts = { ...globalThis.__cliConfig, ...opts };

  const threepipe = await requireOptional('threepipe');
  const { ThreeViewer } = threepipe;
  const assetManager = { simpleCache: false, storage: false };

  if (globalThis.__browser) {
    _defaultViewer = new ThreeViewer({
      canvas: opts.canvas || document.getElementById('canvas'),
      assetManager,
      rgbm: opts.rgbm || false,
      msaa: opts.msaa || false,
      ...(opts.renderScale && opts.renderScale !== 'auto' ? { renderScale: opts.renderScale } : {}),
    });
  } else {
    if (!opts.verbose) ThreeViewer.Console.log = () => {}; // stdout is for the script and --json
    const canvas = opts.canvas || document.body.appendChild(document.createElement('div')).appendChild(document.createElement('canvas'));
    canvas.style.width = `${opts.width ?? 800}px`;
    canvas.style.height = `${opts.height ?? 600}px`;
    if (opts.renderer === 'none') {
      const { getDummyRenderManager } = await import('./headless.mjs');
      _defaultViewer = new ThreeViewer({ canvas, assetManager, tonemap: false, rmClass: getDummyRenderManager(threepipe) });
    } else {
      const { loadWebGPU } = await import('./webgpu.mjs');
      _webgpu = await loadWebGPU(opts.webgpu);
      _defaultViewer = new ThreeViewer({ canvas, assetManager, renderer: 'webgpu', renderScale: opts.renderScale || 1 });
      await _defaultViewer.renderManager.ready;
    }
    // frames come from timers that don't keep Node running: a script may be waiting for one
    const { keepAliveUntilDone } = await import('./exit-tracker.mjs');
    keepAliveUntilDone();
  }
  // The file formats that are plugins. The meshopt one adds a <script>, which does nothing in Node: give it the decoder
  if (!globalThis.__browser) globalThis.MeshoptDecoder ??= (await import('three/examples/jsm/libs/meshopt_decoder.module.js')).MeshoptDecoder;
  for (const name of FORMAT_PLUGINS) _defaultViewer.addPluginSync(new threepipe[name]());

  // Register GLTF extension to capture extensionsUsed/Required during load
  try {
    _defaultViewer.assetManager.registerGltfExtension({
      name: 'THREEPIPE_CLI_INFO',
      import: (parser) => ({
        name: 'THREEPIPE_CLI_INFO',
        afterRoot: (result) => {
          const scene = result.scene || result.scenes?.[0];
          if (scene) {
            scene.userData.__extensionsUsed = parser.json?.extensionsUsed || [];
            scene.userData.__extensionsRequired = parser.json?.extensionsRequired || [];
          }
        },
      }),
      export: () => ({ name: 'THREEPIPE_CLI_INFO' }),
    });
  } catch (e) {
    console.warn('GLTF extension registration failed:', e.message);
  }

  // Auto-dispose: when top-level code finishes and all user timers drain,
  // dispose the viewer so the animation loop stops and the process/page can exit.
  // Same mechanism in both browser and Node.js (via exit-tracker).
  try {
    const { onAllDone } = await import('./exit-tracker.mjs');
    onAllDone(() => queueMicrotask(() => disposeViewer()));
  } catch { /* exit-tracker not installed — manual dispose needed */ }

  return _defaultViewer;
}

/**
 * Dispose the default viewer and release resources.
 */
export function disposeViewer() {
  if (_defaultViewer) {
    _defaultViewer.dispose();
    _defaultViewer = null;
  }
}

// ─── Load model ─────────────────────────────────────────────────────────────

/**
 * Load a 3D model into the viewer's scene.
 *
 * Handles 'auto' for autoCenter/autoScale: true when model has no cameras
 * (or --camera default), false when cameras are present.
 *
 * @param {string} path - File path or URL
 * @param {object} [opts] - { viewer, autoCenter, autoScale, autoScaleRadius,
 *   centerGeometries, centerGeometriesKeepPosition, license, importConfig,
 *   recomputeNormals, camera }
 */
export async function loadModel(path, opts = {}) {
  const { viewer: viewerOpt, recomputeNormals, camera,
    autoCenter, autoScale, autoScaleRadius, centerGeometries,
    centerGeometriesKeepPosition, license, ...viewerLoadOpts } = opts;
  const viewer = viewerOpt || await getViewer(opts);
  const absPath = await resolvePath(path);

  // Import first: whether to center and scale it depends on the cameras in the file
  const imported = await viewer.assetManager.importer.import(absPath, viewerLoadOpts);
  const objects = imported?.filter(Boolean) ?? [];
  if (!objects.length) throw new Error(`Failed to load model: ${path}`);
  const modelHasView = camera !== 'default' && objects.some(o => { let found = false; o.traverse?.(c => { found ||= !!c.isCamera; }); return found; });

  const config = viewerLoadOpts.importConfig === false ? undefined : objects.find(o => o.importedViewerConfig)?.importedViewerConfig;
  _fileConfig.set(viewer, config);
  if (globalThis.__browser) await addSavedEffects(viewer, config);
  tellUnsupported(unsupported(config, objects.flatMap(o => o.userData?.__extensionsUsed ?? [])));

  const [result] = await viewer.assetManager.loadImported(objects, {
    ...viewerLoadOpts,
    autoCenter: autoCenter === 'auto' ? !modelHasView : !!autoCenter,
    autoScale: autoScale === 'auto' ? !modelHasView : !!autoScale,
    autoScaleRadius: autoScaleRadius ?? 2,
    centerGeometries: !!centerGeometries,
    centerGeometriesKeepPosition: centerGeometriesKeepPosition ?? false,
    license,
  });

  // formats without normals would be black
  viewer.scene.modelRoot?.traverse(o => { if (o.isMesh && o.geometry && (recomputeNormals || !o.geometry.attributes.normal)) o.geometry.computeVertexNormals(); });
  return result;
}

function tellUnsupported(names) {
  if (names.length) console.error(`Not supported by threepipe yet, and left out of the image: ${names.join(', ')}.`);
}

// ─── Scene setup ────────────────────────────────────────────────────────────

/** Find all cameras in the scene. */
function findCameras(viewer) {
  const cameras = [];
  viewer.scene.modelRoot?.traverse(o => { if (o.isCamera) cameras.push(o); });
  return cameras;
}

/** Check if model defines its own view (has cameras and user didn't pick --camera default). */
function hasModelView(cameras, cameraOpt) {
  return cameras.length > 0 && cameraOpt !== 'default';
}

/**
 * Select camera: auto (first from model), default (built-in), or named.
 */
function selectCamera(viewer, camera = 'auto') {
  const cameras = findCameras(viewer);

  if (camera === 'auto' && cameras.length) {
    viewer.scene.mainCamera = cameras[0];
  } else if (camera && camera !== 'auto' && camera !== 'default') {
    const cam = cameras.find(c => c.name === camera);
    if (cam) viewer.scene.mainCamera = cam;
    else console.warn('Camera not found:', camera);
  }
  return cameras;
}

/**
 * Configure scene: environment, background, transparency, camera, fitView.
 * Pure — only uses opts passed in, no __cliConfig.
 */
export async function setupScene(viewer, opts = {}) {
  // A saved scene (.vjson) first: the flags change it. It is the look, instead of the studio
  let preset = opts.config;
  if (preset) {
    const config = await fetch(preset).then(r => r.json());
    if (config.plugins || config.scene) {
      if (!config.type) throw new Error(`${preset.split('/').pop()} has no "type", so it can't be read yet. It was saved by an early WebGi editor: add "type": "ViewerApp" to it.`);
      if (globalThis.__browser) {
        await addEffects(viewer, opts);
        await addSavedEffects(viewer, config);
      }
      await viewer.load(preset);
      tellUnsupported(unsupported(config));
      _fileConfig.set(viewer, { ...config, isScene: true });
      preset = null;
    }
  }

  // Environment
  if (opts.envMap) await viewer.setEnvironmentMap(opts.envMap);
  if (opts.envIntensity != null) viewer.scene.environmentIntensity = opts.envIntensity;
  if (opts.envRotation != null) viewer.scene.environmentRotation.y = degToRad(opts.envRotation);

  // Background
  const ownLook = hasOwnLook(_fileConfig.get(viewer));
  if (opts.bgColor === 'transparent') {
    opts.transparent = true;
  } else if (opts.bgColor || !ownLook) {
    viewer.scene.setBackgroundColor(opts.bgColor || STUDIO.background);
  }
  if (opts.bgMap === 'environment') viewer.scene.background = 'environment';
  else if (opts.bgMap) await viewer.setBackgroundMap(opts.bgMap);
  if (opts.bgIntensity != null) viewer.scene.backgroundIntensity = opts.bgIntensity;
  if (opts.bgRotation != null) viewer.scene.backgroundRotation.y = degToRad(opts.bgRotation);

  if (opts.transparent) {
    viewer.scene.backgroundColor = null;
    viewer.scene.background = null;
    if (opts.rgbm) {
      const sp = viewer.renderManager.screenPass;
      if (sp) sp.clipBackground = true;
    }
  }

  // Camera
  // the view saved in the file's config comes before the cameras in the model, as in the editor that saved it
  const savedView = opts.camera !== 'default' && !!_fileConfig.get(viewer)?.scene?.defaultCamera && ownLook;
  const cameras = savedView && (opts.camera ?? 'auto') === 'auto' ? [] : selectCamera(viewer, opts.camera);

  // Camera overrides
  const cam = viewer.scene.mainCamera;
  const ownView = hasModelView(cameras, opts.camera) || savedView;
  if (!ownView) {
    const { position, target, fov } = STUDIO.camera;
    cam.position.set(...position);
    cam.target.set(...target);
    cam.fov = fov;
    cam.setDirty();
  }
  const pos = parseVec3(opts.cameraPosition);
  const tgt = parseVec3(opts.cameraTarget);
  if (pos) cam.position.set(pos[0], pos[1], pos[2]);
  if (tgt) {
    cam.target?.set ? cam.target.set(tgt[0], tgt[1], tgt[2])
      : (cam.target = new (await getTHREE()).Vector3(tgt[0], tgt[1], tgt[2]));
    if (cam.autoLookAtTarget !== undefined) cam.autoLookAtTarget = true;
  }
  if (opts.fov != null) cam.fov = opts.fov;
  if (pos || tgt || opts.fov != null) cam.setDirty?.();

  // Fit to view (skipped if explicit camera position/target)
  if (!pos && !tgt) {
    const fit = opts.fitView === 'auto' ? !ownView : opts.fitView !== false && opts.fitView !== 'false';
    if (fit) {
      await viewer.fitToView(undefined, opts.distanceMultiplier ?? 1.5, 0);
    }
  }

  // Plugins. The WebGPU renderer tone maps by itself; the other effects need the browser.
  const {
    ProgressivePlugin, GBufferPlugin,
    TonemapPlugin, SSAOPlugin, BaseGroundPlugin, ContactShadowGroundPlugin, HDRiGroundPlugin,
    LinearToneMapping, ReinhardToneMapping, CineonToneMapping, ACESFilmicToneMapping, AgXToneMapping,
  } = await requireOptional('threepipe');

  const TONEMAP = { linear: LinearToneMapping, reinhard: ReinhardToneMapping,
    cineon: CineonToneMapping, aces: ACESFilmicToneMapping, agx: AgXToneMapping };

  // Validate
  if (opts.tonemap && !TONEMAP[opts.tonemap])
    throw new Error(`Invalid tonemap mode: ${opts.tonemap}. Valid: ${VALID_TONEMAPS.join(', ')}`);
  if (opts.ground && typeof opts.ground === 'string' && opts.ground !== '' && !VALID_GROUNDS.includes(opts.ground.toLowerCase()))
    throw new Error(`Invalid ground type: ${opts.ground}. Valid: ${VALID_GROUNDS.join(', ')}`);

  if (!globalThis.__browser && 'toneMappingExposure' in viewer.renderManager) {
    if (opts.tonemap) viewer.renderManager.toneMapping = TONEMAP[opts.tonemap];
    if (opts.exposure != null) viewer.renderManager.toneMappingExposure = opts.exposure;
  }
  if (globalThis.__browser) {
    const add = (Plugin, ...args) => viewer.getPlugin(Plugin) ?? viewer.addPluginSync(new Plugin(...args));
    add(ProgressivePlugin).maxFrameCount = opts.samples || 128;
    add(GBufferPlugin);

    // Tonemap
    const tp = viewer.getPlugin(TonemapPlugin);
    if (tp) {
      if (opts.tonemap) tp.toneMapping = TONEMAP[opts.tonemap];
      if (opts.exposure != null) tp.exposure = opts.exposure;
      if (opts.tonemapBg != null || !ownLook) tp.tonemapBackground = !!opts.tonemapBg; // white stays white
    }

    // Optional plugins
    if (opts.ssao) add(SSAOPlugin);
    if (typeof opts.ground === 'string' || opts.ground && opts.look === 'plain')
      add(/^contact/.test(opts.ground) ? ContactShadowGroundPlugin : BaseGroundPlugin);
    if (opts.hdriGround) add(HDRiGroundPlugin, true, false);

    await addEffects(viewer, opts);
    await applyEffects(viewer, opts, _fileConfig.get(viewer));
  }

  if (preset) { // the settings of one plugin, on top
    const config = await fetch(preset).then(r => r.json());
    if (globalThis.__browser) await addSavedEffects(viewer, { plugins: [config] });
    if (!viewer.getPlugin(config.type)) console.error(`The settings in ${preset.split('/').pop()} are for ${config.type}, which isn't used here. They are ignored.`);
    else await viewer.load(preset);
  }

  if (globalThis.__browser) {
    if (!viewer.scene.environment) await viewer.setEnvironmentMap(STUDIO.envMap); // it's in the reflections of the ground
    await bakeGround(viewer);
  }
}

/**
 * Something that changes the scene in every frame (an animation, a camera with its own idea of where it is) starts the
 * progressive rendering over each time, and it would never end. After 300 such frames the changes are ignored.
 */
function guardConvergence(viewer) {
  const { renderManager } = viewer;
  let frames = 0;
  const reset = renderManager.reset;
  renderManager.reset = (...args) => {
    if (++frames > 300) {
      if (frames === 301) console.error('The scene changes in every frame. The image is made from how it is now.');
      return;
    }
    return reset.apply(renderManager, args);
  };
}

/**
 * Capture image from viewer. Gets CanvasSnapshotPlugin and ProgressivePlugin
 * from the viewer directly (added by setupScene).
 * Falls back to progressive wait if --capture page mode.
 */
async function captureImage(viewer, opts = {}) {
  const { CanvasSnapshotPlugin, ProgressivePlugin } = await requireOptional('threepipe');
  const snapshotPlugin = opts.capture !== 'page' ? viewer.getOrAddPluginSync(CanvasSnapshotPlugin) : null;
  const progressive = viewer.getPlugin(ProgressivePlugin);

  const samples = opts.samples || 128;
  // frames as fast as the GPU draws them, see the page's frame clock in browser.mjs
  const stop = globalThis.__fastFrames?.(viewer.renderManager.webglRenderer.getContext());
  try {
    if (snapshotPlugin) {
      guardConvergence(viewer);
      return await snapshotPlugin.getFile('snapshot', {
        waitForProgressive: true,
        progressiveFrames: samples,
        mimeType: opts.mimeType || 'image/png',
        quality: opts.quality ?? 0.95,
      });
    }
    if (progressive) {
      await new Promise(resolve => {
        const tick = () => progressive.isConverged() ? resolve() : requestAnimationFrame(tick);
        requestAnimationFrame(tick);
      });
    }
  } finally { stop?.(); }
  return null;
}

// ─── Snapshot (low-level) ───────────────────────────────────────────────────

/**
 * Render the current scene to an image. Does NOT call setupScene.
 *
 * Resolves format from outputPath extension, applies maxDim cap,
 * validates transparent+JPEG. Works for both CLI and user scripts.
 *
 * @param {string} outputPath - Output file path or download filename
 * @param {object} [opts] - { viewer, width, height, maxDim, format, mimeType, quality, samples, capture }
 */
export async function snapshot(outputPath, opts = {}) {
  const viewer = opts.viewer || await getViewer(opts);

  // Resolve format from extension if not explicit
  const format = resolveFormat(opts.format, outputPath);
  const mimeType = opts.mimeType || mimeFromFormat(format);

  // Apply maxDim cap
  let { width = 800, height = 600 } = opts;
  ({ width, height } = applyMaxDim(width, height, opts.maxDim));

  // Validate
  if ((opts.transparent || opts.bgColor === 'transparent') && format === 'jpg')
    throw new Error('Transparent background is not supported with JPEG output. Use PNG or WebP.');

  // A model without lights is black: light it with an environment
  if (!viewer.scene.environment) await viewer.setEnvironmentMap(opts.envMap || STUDIO.envMap);

  const file = globalThis.__browser
    ? await captureImage(viewer, { ...opts, mimeType })
    : await renderInNode(viewer, { width, height, format, quality: opts.quality });

  if (file && outputPath !== null) await writeFile(outputPath || 'snapshot.png', file);
  return file;
}

/** Render one frame of the viewer at twice the size and scale it down, for smooth edges. Returns the encoded image. */
async function renderInNode(viewer, { width, height, format, quality }) {
  const { renderManager, canvas } = viewer;
  if (!renderManager.isWebGPURenderManager) throw new Error("This viewer has no renderer. Use --renderer webgpu or browser.");
  const { readCanvas, encodeImage } = await import('./webgpu.mjs');
  const scale = Math.max(width, height) * renderManager.renderScale * 2 <= renderManager.renderer.backend.device.limits.maxTextureDimension2D ? 2 : 1;
  const renderScale = renderManager.renderScale;
  viewer.setSize({ width, height });
  renderManager.renderScale = renderScale * scale;
  viewer.setDirty();
  // A frame without rendering first: the viewer turns a moved camera to its target at the end of a frame
  for (const render of [false, true]) {
    viewer.renderEnabled = render;
    renderManager.animationLoop(performance.now());
  }
  if (!viewer.renderEnabled) throw new Error('The frame could not be rendered, see the error above.');
  const pixels = await readCanvas(canvas);
  renderManager.renderScale = renderScale;
  // WebGPU leaves the background colour out of its image
  const { background, backgroundColor } = viewer.scene;
  return encodeImage(pixels, { format, quality, scale: 1 / scale, background: !background && backgroundColor ? '#' + backgroundColor.getHexString() : undefined });
}

/**
 * Save a canvas to an image file: what a three.js renderer has drawn (`renderer.domElement`), or a 2D canvas.
 * @param {HTMLCanvasElement} canvas
 * @param {string} outputPath - .png, .jpg or .webp
 */
export async function saveCanvas(canvas, outputPath, { quality = 0.95 } = {}) {
  const blob = await new Promise(resolve => canvas.toBlob(resolve, mimeFromFormat(resolveFormat(null, outputPath)), quality));
  if (!blob) throw new Error('The canvas could not be saved, see the error above.');
  await writeFile(outputPath, blob);
}

// ─── Views ──────────────────────────────────────────────────────────────────

const VIEWS = { front: [0, 0, 1], right: [1, 0, 0], back: [0, 0, -1], left: [-1, 0, 0], top: [0, 1, 0.001], bottom: [0, -1, 0.001], iso: [1, 0.8, 1] };

/**
 * The camera directions of --views: names (`front,top,iso`), or a number for that many turns around the model.
 * @returns {{name: string, direction: number[]}[]}
 */
export function parseViews(views = 'front,right,back,left,top,iso') {
  const count = Number(views);
  if (Number.isInteger(count) && count > 0)
    return Array.from({ length: count }, (_, i) => ({ name: `${Math.round(i * 360 / count)}deg`, direction: [Math.sin(i / count * 2 * Math.PI), 0.35, Math.cos(i / count * 2 * Math.PI)] }));
  return String(views).split(',').map(name => {
    if (!VIEWS[name.trim()]) throw new Error(`Unknown view: ${name}. Use a number, or any of: ${Object.keys(VIEWS).join(', ')}`);
    return { name: name.trim(), direction: VIEWS[name.trim()] };
  });
}

/**
 * Render the scene's model from several sides, framed to fit.
 * @param {object} [opts] - those of snapshot(), and `views`
 * @returns {Promise<{name: string, image: Blob|Buffer}[]>}
 */
export async function renderViews(opts = {}) {
  const viewer = opts.viewer || await getViewer(opts);
  const { Box3, Sphere, Vector3 } = await getTHREE();
  const camera = viewer.scene.mainCamera, root = viewer.scene.modelRoot;
  const { center, radius } = new Box3().setFromObject(root, true).getBoundingSphere(new Sphere());
  const half = camera.fov * Math.PI / 360;
  const distance = (radius || 1) / Math.sin(Math.min(half, Math.atan(Math.tan(half) * (opts.width ?? 800) / (opts.height ?? 600)))) * 1.05;
  const before = [camera.position.clone(), camera.target.clone()];
  const images = [];
  for (const { name, direction } of parseViews(opts.views)) {
    camera.position.copy(center).addScaledVector(new Vector3(...direction).normalize(), distance);
    camera.target.copy(center);
    camera.setDirty();
    images.push({ name, image: await snapshot(null, { ...opts, viewer, format: 'png', mimeType: 'image/png' }) });
  }
  camera.position.copy(before[0]);
  camera.target.copy(before[1]);
  camera.setDirty();
  return images;
}

// ─── Convert (low-level) ────────────────────────────────────────────────────

/**
 * Export the current scene as GLB. Does NOT call setupScene.
 *
 * @param {string} [outputPath] - Output file path or download filename
 * @param {object} [opts] - { viewer, embedConfig }
 */
export async function convert(outputPath, opts = {}) {
  if (outputPath) {
    const ext = outputPath.split('.').pop()?.toLowerCase();
    if (ext && ext !== 'glb' && ext !== 'gltf')
      throw new Error(`Only GLB/GLTF output supported. Got: .${ext}`);
  }
  const viewer = opts.viewer || await getViewer(opts);
  if (!viewer.scene.modelRoot?.children?.length) {
    throw new Error('Cannot convert: scene is empty. Call loadModel() first.');
  }
  const exportOpts = {};
  if (opts.embedConfig === false) exportOpts.viewerConfig = false;
  const blob = await viewer.export(undefined, exportOpts);

  await writeFile(outputPath || 'export.glb', blob);
  return blob;
}

// ─── Info (low-level) ──────────────────────────────────────────────────────

/**
 * Get model stats and output them. Handles --info, --json, file output.
 *
 * @param {object} [opts] - { viewer, filePath, fileSize, json, verbose, infoPath, _cliOutput }
 * @returns {Promise<object>} The stats object
 */
export async function info(opts = {}) {
  const viewer = opts.viewer || await getViewer(opts);
  const root = viewer.scene.modelRoot;

  let fileSize = opts.fileSize;
  if (!fileSize && opts.filePath) {
    try {
      const { statSync } = await import('./sandbox.mjs');
      fileSize = statSync(opts.filePath).size;
    } catch { /* file may not be accessible */ }
  }

  const stats = await getStats(root, { filePath: opts.filePath, fileSize });

  // Output if infoPath or stdout requested
  if (opts.infoPath || opts._output) {
    const { formatInfoText, formatSceneTree } = await import('./info.mjs');
    let output;
    if (opts.json) {
      output = JSON.stringify(stats, null, 2);
    } else {
      output = formatInfoText(stats, { verbose: opts.verbose });
      if (opts.verbose) output += formatSceneTree(root);
    }

    if (opts.infoPath) {
      await writeFile(opts.infoPath, output + '\n');
    } else {
      process.stdout.write(output + '\n');
    }
  }

  return stats;
}

// ─── Inspection helpers (pure) ──────────────────────────────────────────────

export async function ls(root, opts = {}) {
  if (!root) {
    const viewer = opts.viewer || await getViewer();
    root = viewer.scene.modelRoot;
  }
  printTree(root, 0);
}

function printTree(obj, depth) {
  const indent = '  '.repeat(depth);
  const parts = [indent, obj.type || 'Object3D'];
  if (obj.name) parts.push(`"${obj.name}"`);
  if (obj.isMesh) {
    parts.push(`[${obj.geometry?.attributes?.position?.count ?? '?'} verts]`);
    if (obj.material) parts.push(`<${obj.material.type}>`);
  }
  console.log(parts.join(' '));
  if (obj.children) {
    for (const child of obj.children) printTree(child, depth + 1);
  }
}

export async function inspect(obj) {
  if (!obj) { console.log('null'); return; }
  const THREE = await getTHREE();
  if (obj.isObject3D) {
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const fmt = (v) => `(${v.x.toFixed(3)}, ${v.y.toFixed(3)}, ${v.z.toFixed(3)})`;
    console.log(`${obj.type} "${obj.name || '(unnamed)'}"`);
    console.log(`  position:  ${fmt(obj.position)}`);
    console.log(`  rotation:  ${fmt(obj.rotation)}`);
    console.log(`  scale:     ${fmt(obj.scale)}`);
    console.log(`  bounds:    ${fmt(box.min)} → ${fmt(box.max)}`);
    console.log(`  size:      ${fmt(size)}`);
    console.log(`  center:    ${fmt(center)}`);
    console.log(`  children:  ${obj.children.length}`);
    if (obj.isMesh) {
      const geo = obj.geometry;
      console.log(`  vertices:  ${geo.attributes.position?.count ?? 0}`);
      console.log(`  triangles: ${(geo.index?.count ?? geo.attributes.position?.count ?? 0) / 3}`);
    }
  } else if (obj.isBufferGeometry) {
    console.log(`BufferGeometry`);
    console.log(`  vertices:   ${obj.attributes.position?.count ?? 0}`);
    console.log(`  indexed:    ${!!obj.index}`);
    console.log(`  attributes: ${Object.keys(obj.attributes).join(', ')}`);
  } else if (obj.isMaterial) {
    console.log(`${obj.type} "${obj.name || '(unnamed)'}"`);
    console.log(`  color:       ${obj.color ? '#' + obj.color.getHexString() : 'n/a'}`);
    console.log(`  opacity:     ${obj.opacity}`);
    console.log(`  transparent: ${obj.transparent}`);
  } else {
    console.log(obj);
  }
}

// ─── Stats ──────────────────────────────────────────────────────────────────

const FORMAT_DESCRIPTIONS = {
  glb: 'glTF 2.0 binary', gltf: 'glTF 2.0', fbx: 'FBX', obj: 'OBJ',
  stl: 'STL', ply: 'PLY', '3dm': 'Rhino 3DM', drc: 'Draco',
  usdz: 'USDZ', usda: 'USDA',
};

function inferAlphaMode(mat) {
  if (mat.transparent) return 'BLEND';
  if (mat.alphaTest > 0) return 'MASK';
  return 'OPAQUE';
}

function getTextureName(tex) {
  if (tex.name) return tex.name;
  if (tex.image?.src) {
    const src = tex.image.src;
    return src.split('/').pop().split('?')[0] || 'unnamed';
  }
  return `texture_${tex.uuid.slice(0, 8)}`;
}

/**
 * Collect comprehensive model stats — meshes, materials, textures,
 * cameras, lights, animations, morph targets, bones, metadata.
 *
 * Single traverse. Returns a JSON-ready object.
 */
export async function getStats(root, opts = {}) {
  if (!root) {
    const viewer = opts.viewer || await getViewer();
    root = viewer.scene.modelRoot;
  }
  const THREE = await getTHREE();

  // Collections
  const meshes = [], cameraList = [], lightList = [];
  const materialMap = new Map(); // uuid → data
  const textureMap = new Map();  // uuid → data
  const textureSlots = new Map(); // uuid → Set of slot names
  let totalVerts = 0, totalTris = 0, nodeCount = 0, boneCount = 0;
  let morphTargetCount = 0;
  const morphTargetMeshes = [];

  root.traverse(obj => {
    nodeCount++;

    if (obj.isMesh) {
      const geo = obj.geometry;
      const vertCount = geo?.attributes?.position?.count ?? 0;
      const triCount = geo?.index ? geo.index.count / 3 : vertCount / 3;
      totalVerts += vertCount;
      totalTris += triCount;

      const meshData = {
        index: meshes.length,
        name: obj.name || `mesh_${meshes.length}`,
        vertices: vertCount,
        triangles: Math.round(triCount),
        indexed: !!geo?.index,
        skinned: !!obj.isSkinnedMesh,
        instanced: !!obj.isInstancedMesh,
        attributes: Object.keys(geo?.attributes || {}),
        material: '',
        morphTargets: [],
        castShadow: obj.castShadow,
        receiveShadow: obj.receiveShadow,
      };

      // Morph targets
      if (obj.morphTargetDictionary) {
        meshData.morphTargets = Object.keys(obj.morphTargetDictionary);
        morphTargetCount += meshData.morphTargets.length;
        if (meshData.morphTargets.length > 0) morphTargetMeshes.push(meshData.name);
      }

      // Material
      const mats = Array.isArray(obj.material) ? obj.material : (obj.material ? [obj.material] : []);
      if (mats.length === 1) meshData.material = mats[0].name || `material_${mats[0].uuid.slice(0, 8)}`;
      else if (mats.length > 1) meshData.material = mats.map(m => m.name || m.uuid.slice(0, 8)).join(', ');

      for (const mat of mats) {
        if (!materialMap.has(mat.uuid)) {
          const mapKeys = [];
          for (const key of Object.keys(mat)) {
            if (mat[key]?.isTexture) {
              mapKeys.push(key);
              const tex = mat[key];
              if (!textureMap.has(tex.uuid)) {
                textureMap.set(tex.uuid, {
                  index: textureMap.size,
                  name: getTextureName(tex),
                  width: tex.image?.width ?? 0,
                  height: tex.image?.height ?? 0,
                  mimeType: tex.userData?.mimeType || '',
                  colorSpace: tex.colorSpace || 'sRGB',
                  slots: [],
                });
                textureSlots.set(tex.uuid, new Set());
              }
              textureSlots.get(tex.uuid).add(key);
            }
          }
          materialMap.set(mat.uuid, {
            index: materialMap.size,
            name: mat.name || `material_${mat.uuid.slice(0, 8)}`,
            type: (mat.type || '').replace('MeshPhysicalMaterial', 'Physical').replace('MeshStandardMaterial', 'Physical').replace('MeshBasicMaterial', 'Unlit').replace('Mesh', '').replace('Material', '') || 'Unknown',
            color: mat.color ? '#' + mat.color.getHexString() : undefined,
            roughness: mat.roughness ?? undefined,
            metalness: mat.metalness ?? undefined,
            opacity: mat.opacity ?? 1,
            transparent: mat.transparent ?? false,
            alphaMode: inferAlphaMode(mat),
            doubleSided: mat.side === THREE.DoubleSide,
            maps: mapKeys,
            transmission: mat.transmission ?? 0,
            clearcoat: mat.clearcoat ?? 0,
            sheen: mat.sheen ?? 0,
            ior: mat.ior ?? 1.5,
          });
        }
      }

      meshes.push(meshData);
    }

    if (obj.isCamera) {
      cameraList.push({
        index: cameraList.length,
        name: obj.name || `camera_${cameraList.length}`,
        type: obj.isPerspectiveCamera ? 'perspective' : 'orthographic',
        fov: obj.fov ?? undefined,
        near: obj.near,
        far: obj.far,
        position: obj.position.toArray().map(v => Math.round(v * 1000) / 1000),
      });
    }

    if (obj.isLight) {
      lightList.push({
        index: lightList.length,
        name: obj.name || `light_${lightList.length}`,
        type: obj.type?.replace('Light', '').toLowerCase() || 'unknown',
        intensity: obj.intensity,
        color: obj.color ? '#' + obj.color.getHexString() : undefined,
        castShadow: obj.castShadow,
      });
    }

    if (obj.isBone) boneCount++;
  });

  // Finalize texture slots
  for (const [uuid, data] of textureMap) {
    data.slots = [...(textureSlots.get(uuid) || [])];
  }

  // Animations
  const animations = [];
  const collectAnimations = (obj) => {
    if (obj.animations?.length) {
      for (const clip of obj.animations) {
        animations.push({
          index: animations.length,
          name: clip.name || `animation_${animations.length}`,
          duration: Math.round(clip.duration * 100) / 100,
          channels: clip.tracks?.length ?? 0,
          keyframes: clip.tracks?.reduce((sum, t) => sum + (t.times?.length ?? 0), 0) ?? 0,
        });
      }
    }
    obj.children?.forEach(collectAnimations);
  };
  collectAnimations(root);

  // Bounds
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const r3 = v => Math.round(v * 1000) / 1000;
  const safeArr = (arr) => arr.map(v => Number.isFinite(v) ? r3(v) : 0);

  // Model group metadata
  const modelGroup = root.children?.[0];
  const gltfAsset = modelGroup?.userData?.gltfAsset || {};
  const filePath = modelGroup?.userData?.rootPath || opts.filePath;
  const ext = filePath ? filePath.split('.').pop()?.toLowerCase() : '';

  // State
  const ud = modelGroup?.userData || {};

  // Viewer config
  let hasViewerConfig = false;
  let viewerConfigPlugins = [];
  try {
    const viewer = await getViewer();
    if (viewer.scene?.importedViewerConfig) {
      hasViewerConfig = true;
      const plugins = viewer.scene.importedViewerConfig?.plugins;
      if (Array.isArray(plugins)) viewerConfigPlugins = plugins.map(p => p.type || p.constructor?.name || 'Unknown');
    }
  } catch { /* viewer not created — stats requested without loading a model */ }

  return {
    file: filePath || null,
    fileSize: opts.fileSize || null,
    format: ext || null,
    formatDescription: FORMAT_DESCRIPTIONS[ext] || ext?.toUpperCase() || null,
    gltfVersion: gltfAsset.version || null,
    generator: gltfAsset.generator || null,
    copyright: gltfAsset.copyright || null,
    extensionsUsed: ud.__extensionsUsed || [],
    extensionsRequired: ud.__extensionsRequired || [],

    nodeCount,
    meshCount: meshes.length,
    vertexCount: totalVerts,
    triangleCount: Math.round(totalTris),
    materialCount: materialMap.size,
    textureCount: textureMap.size,
    cameraCount: cameraList.length,
    lightCount: lightList.length,
    animationCount: animations.length,
    morphTargetCount,
    boneCount,

    bounds: {
      min: safeArr(box.min.toArray()),
      max: safeArr(box.max.toArray()),
      size: safeArr(size.toArray()),
      center: safeArr(center.toArray()),
    },

    state: {
      autoCentered: ud.isCentered ?? ud.autoCentered ?? false,
      autoScaled: ud.autoScaled ?? false,
      autoScaleRadius: ud.autoScaleRadius ?? null,
      geometriesCentered: ud.geometriesCentered ?? false,
    },

    hasViewerConfig,
    viewerConfigPlugins,

    meshes,
    materials: [...materialMap.values()],
    textures: [...textureMap.values()],
    animations,
    cameras: cameraList,
    lights: lightList,

    // Legacy compat fields
    children: root.children.length,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// HIGH-LEVEL HELPERS — read __cliConfig, convenience pipeline functions
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Create a context: merge __cliConfig + opts, load model, setup scene,
 * execute CLI actions (--snapshot, -o), return context object with bound methods.
 *
 * @param {string|object} [modelPathOrOpts] - Model path, or opts object
 * @param {object} [opts] - Override any __cliConfig values
 * @returns {Promise<Context>}
 */
export async function context(modelPathOrOpts, opts) {
  let modelPath;
  if (typeof modelPathOrOpts === 'object') { opts = modelPathOrOpts; }
  else { modelPath = modelPathOrOpts; }
  opts = opts || {};

  const config = { ...(globalThis.__cliConfig || {}), ...opts };
  if (!modelPath) modelPath = config.modelUrl;

  if (config.seed != null) applyDeterministicMode(config.seed);

  const viewer = await getViewer(config);
  if (_webgpu) globalThis.__cliResult = { ...globalThis.__cliResult, gpu: _webgpu.adapter };

  if (modelPath) {
    if (globalThis.__browser) await addEffects(viewer, config);
    await loadModel(modelPath, { viewer, ...config });
    await setupScene(viewer, config);
  }

  // Execute CLI actions from config flags.
  if (config.snapshotPath) {
    await snapshot(config.snapshotPath, { viewer, ...config });
  }
  if (config.sheetPath) { // shared.mjs puts the views on one sheet
    const views = await renderViews({ viewer, ...config });
    for (const [i, { image }] of views.entries()) await writeFile(`${config.tmpDir}/view-${i}.png`, image);
  }
  if (config.outputPath) {
    await convert(config.outputPath, { viewer, ...config });
  }
  if (config.info) {
    const others = config.combined || config.snapshotPath || config.sheetPath || config.outputPath;
    const stats = await info({
      viewer, filePath: config.modelUrl, json: config.json,
      verbose: config.verbose, infoPath: config.infoPath,
      _output: !(config.json && others), // shared.mjs prints one object for them all
    });
    if (config.json && others) globalThis.__cliResult = { ...globalThis.__cliResult, info: stats };
  }

  // Return context with bound methods
  const ctx = {
    viewer,
    config,
    success: !!(config.snapshotPath || config.sheetPath || config.outputPath || config.info),
    snapshot: (path, o) => snapshot(path, { viewer, ...config, ...o }),
    renderViews: (o) => renderViews({ viewer, ...config, ...o }),
    convert: (path, o) => convert(path, { viewer, ...config, ...o }),
    info: (o) => info({ viewer, ...config, ...o }),
    loadModel: (path, o) => loadModel(path, { viewer, ...config, ...o }),
    dispose: () => disposeViewer(),
  };
  return ctx;
}

/**
 * Read a file. Sandbox-enforced in both modes.
 * Browser: fetch through file routes. Node.js: sandbox.readFile.
 * @param {string} path — relative to CWD
 * @param {string} [encoding] — 'utf8' for text, omit for Buffer/Uint8Array
 */
export async function readFile(path, encoding) {
  if (globalThis.__browser) {
    const resp = await fetch(path);
    if (!resp.ok) throw new Error(`readFile: ${path} (${resp.status})`);
    if (encoding) return resp.text();
    return new Uint8Array(await resp.arrayBuffer());
  }
  const sandbox = await import('./sandbox.mjs');
  return sandbox.readFile(path, encoding);
}

/**
 * Write a file. Sandbox-enforced in both modes.
 * Browser: <a> download → Playwright handler saves to disk.
 * Node.js: sandbox.writeFileSync.
 * @param {string} path — file path (relative to CWD)
 * @param {Blob|Buffer|string|Uint8Array} data
 */
export async function writeFile(path, data) {
  if (!path) return;

  if (globalThis.__browser) {
    const blob = data instanceof Blob ? data : new Blob([data]);
    globalThis.__downloadPaths = globalThis.__downloadPaths || [];
    globalThis.__downloadPaths.push(path);
    globalThis.__writeCount = (globalThis.__writeCount || 0) + 1;

    const a = globalThis.document.createElement('a');
    a.href = URL.createObjectURL(blob); // not revoked: the download reads it later
    a.download = path.split('/').pop();
    globalThis.document.body.appendChild(a); a.click(); a.remove();
  } else {
    const { writeFileSync: sandboxWrite } = await import('./sandbox.mjs');
    const buffer = data instanceof Blob ? Buffer.from(await data.arrayBuffer())
      : data instanceof ArrayBuffer ? Buffer.from(data)
      : Buffer.isBuffer(data) ? data : Buffer.from(data);
    sandboxWrite(path, buffer);
  }
}

