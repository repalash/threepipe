/**
 * The default look of a render ("studio"): a white room with a glossy ground, soft baked shadows, a soft light and a
 * long lens from the side. Tuned for render3d-cli, the first version of this CLI.
 *
 * The camera, the light and the background are the same with every renderer. The ground, the reflections, the ambient
 * occlusion and the bloom are plugins for WebGL, so they are only in the browser (--renderer browser).
 *
 * A file that has a look of its own, in its viewer config, keeps it.
 */

import { requireOptional } from './optional.mjs';

export const STUDIO = {
  camera: { position: [4.73, 1, 7], target: [0, 0, 0], fov: 20 },
  envMap: 'https://demo-assets.pixotronics.com/pixo/hdr/gem_2.hdr',
  background: '#ffffff',
  ground: { roughness: 0.5, metalness: 0.5, shadowLights: 180 },
};

const EFFECTS = ['SSReflectionPlugin', 'SSAOPlugin', 'TemporalAAPlugin', 'BloomPlugin', 'AdvancedGroundPlugin'];
const _effects = new WeakMap(); // viewer -> {name: plugin}

const pluginType = name => name === 'SSAOPlugin' ? ['SSAOPlugin', 'SSAO'] : name === 'AdvancedGroundPlugin' ? ['AdvancedGroundPlugin', 'Ground'] : [name];

/** Whether a viewer config says how the scene looks: an environment, or one of the effects. Else it's only a container. */
export function hasOwnLook(config) {
  if (!config) return false;
  const types = new Set(config.plugins?.map(p => p.type));
  return !!config.scene?.environment || !!config.environmentMap || [...EFFECTS, 'BaseGroundPlugin', 'ContactShadowGroundPlugin'].some(name => pluginType(name).some(t => types.has(t)));
}

/** Browser: add the effects. Before the model is loaded, so that a viewer config in it can set them. */
export async function addEffects(viewer, opts) {
  if (_effects.has(viewer) || opts.look === 'plain') return;
  const threepipe = await requireOptional('threepipe');
  let webgi;
  try { webgi = await import('@threepipe/webgi-plugins'); } catch (error) {
    console.error(`Rendering without reflections and ground: @threepipe/webgi-plugins could not be loaded. ${error.message}`);
    return;
  }
  const effects = {};
  for (const name of [...EFFECTS, 'AnisotropyPlugin']) {
    const Plugin = webgi[name] ?? threepipe[name];
    effects[name] = viewer.getPlugin(Plugin) ?? viewer.addPluginSync(new Plugin());
  }
  const ground = effects.AdvancedGroundPlugin;
  ground.visible = false;
  ground.autoBakeShadows = false; // once, when the scene is ready
  _effects.set(viewer, effects);
}

/** Browser: set the effects for a model that is loaded: those of its own config, or all of them as tuned. */
export async function applyEffects(viewer, opts, config) {
  const effects = _effects.get(viewer);
  if (!effects) return;
  const { TonemapPlugin } = await requireOptional('threepipe');
  const ground = effects.AdvancedGroundPlugin;
  const own = hasOwnLook(config), types = new Set(config?.plugins?.map(p => p.type));
  const on = name => !own || pluginType(name).some(t => types.has(t));

  for (const name of EFFECTS) if (name !== 'AdvancedGroundPlugin' && !on(name)) effects[name].enabled = false;
  if (opts.ssao !== undefined) effects.SSAOPlugin.enabled = opts.ssao;

  if (!own) {
    const { roughness, metalness, shadowLights } = STUDIO.ground;
    // the white of the background and the ground stays white
    const tonemap = viewer.getPlugin(TonemapPlugin);
    if (tonemap) tonemap.tonemapBackground = !!opts.tonemapBg;
    ground.visible = !opts.transparent && opts.ground !== false && typeof opts.ground !== 'string'; // a named ground replaces it
    ground.tonemapGround = false; // after visible: a hidden ground ignores it
    Object.assign(ground.material, { roughness, metalness });
    ground.shadowBaker.maxFrameNumber = shadowLights;
  } else if (opts.ground === false || opts.transparent) ground.visible = false;
  else if (on('AdvancedGroundPlugin')) ground.visible = config.plugins.find(p => pluginType('AdvancedGroundPlugin').includes(p.type))?.visible ?? true;
}

/** Browser: wait for the shadows of the ground, now that everything is in its place. */
export async function bakeGround(viewer) {
  const ground = _effects.get(viewer)?.AdvancedGroundPlugin;
  if (!ground?.visible || !ground.bakedShadows || !ground.shadowBaker) return;
  const stop = globalThis.__fastFrames?.(viewer.renderManager.webglRenderer.getContext());
  let timer, onBaked;
  try {
    await new Promise(resolve => {
      onBaked = resolve;
      ground.shadowBaker.addEventListener('shadowBaked', resolve);
      timer = setTimeout(() => { console.error('The shadows of the ground took too long, they are not finished.'); resolve(); }, 20000);
      ground.bakeShadows();
      viewer.setDirty();
    });
  } finally {
    clearTimeout(timer);
    ground.shadowBaker.removeEventListener('shadowBaked', onBaked);
    stop?.();
  }
}
