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

/** The studio */
const EFFECTS = ['SSReflectionPlugin', 'SSAOPlugin', 'TemporalAAPlugin', 'BloomPlugin', 'AdvancedGroundPlugin'];
/** Material effects: their glTF extensions are read with the model, so they are there before it */
const MATERIALS = ['AnisotropyPlugin', 'ClearcoatTintPlugin', 'CustomBumpMapPlugin', 'NoiseBumpMaterialPlugin', 'FragmentClippingExtensionPlugin', 'ParallaxMappingPlugin'];
/** Effects that are only added for a file that has them on */
const SAVED = ['SSGIPlugin', 'DepthOfFieldPlugin', 'SSContactShadowsPlugin', 'VelocityBufferPlugin', 'VignettePlugin', 'FilmicGrainPlugin', 'ChromaticAberrationPlugin', 'HDRiGroundPlugin', 'BaseGroundPlugin', 'ContactShadowGroundPlugin', 'CascadedShadowsPlugin', 'WatchHandsPlugin'];
/** What the old WebGi editor had and threepipe has not, for the message: type or glTF extension -> name */
const MISSING = {
  Diamond: 'Diamond materials', LUTPlugin1: 'LUT', ThinFilmLayerPlugin: 'Thin film', TriplanarUVMappingPlugin: 'Triplanar mapping', SSBevelPlugin: 'Screen space bevel', LayeredMaterialPlugin: 'Layered materials',
  RandomizedDirectionalLight: 'Randomized directional light', SnowFallPlugin: 'Snow', WaveGroundPlugin: 'Wave ground', GradientSvgPlugin: 'Gradient background',
  WEBGI_materials_diamond: 'Diamond materials', WEBGI_materials_thin_film_layer: 'Thin film', WEBGI_materials_triplanar: 'Triplanar mapping', WEBGI_materials_ssbevel: 'Screen space bevel', WEBGI_materials_layered: 'Layered materials', WEBGI_materials_geminclusions: 'Gem inclusions', WEBGI_materials_auto_uv_mapping: 'Automatic UV mapping', WEBGI_materials_separate_metalrough: 'Separate metalness and roughness maps',
};
const _effects = new WeakMap(); // viewer -> {name: plugin}

/** Whether saved plugin settings have it switched on. The old editor kept the switch in different places */
const isOn = saved => [saved, saved.extension, saved.pass, ...Object.values(saved.passes ?? {})].every(s => s?.enabled !== false);

/** Browser: add the effects that a viewer config has on and the viewer doesn't have. Before the config is imported. */
export async function addSavedEffects(viewer, config) {
  if (!config?.plugins?.length) return;
  const threepipe = await requireOptional('threepipe');
  const webgi = await import('@threepipe/webgi-plugins').catch(() => ({}));
  for (const name of SAVED) {
    const Plugin = webgi[name] ?? threepipe[name];
    const saved = Plugin && config.plugins.find(p => p.type === Plugin.PluginType || p.type === Plugin.OldPluginType && !TYPES.AdvancedGroundPlugin.includes(p.type));
    if (saved && isOn(saved) && saved.visible !== false && !viewer.getPlugin(Plugin)) viewer.addPluginSync(new Plugin());
  }
}

/** Names of what a file uses and threepipe can't draw, from its config and the glTF extensions of its materials. */
export function unsupported(config, extensionsUsed = []) {
  const types = (config?.plugins ?? []).filter(p => p.type in MISSING && isOn(p)
    // on by default in the old editor, and without an effect of their own: the materials tell
    && !['Diamond', 'ThinFilmLayerPlugin', 'TriplanarUVMappingPlugin', 'LayeredMaterialPlugin', 'GradientSvgPlugin'].includes(p.type)
    && !(p.type === 'LUTPlugin1' && !p.lutMap && !p.extension?.lutMap)).map(p => p.type);
  return [...new Set([...types, ...extensionsUsed].filter(t => t in MISSING).map(t => MISSING[t]))];
}

/** The types an effect has in a config: the ones of threepipe, and of the older WebGi editor, whose files still open */
const TYPES = {
  SSReflectionPlugin: ['SSReflectionPlugin', 'SSReflection'],
  SSAOPlugin: ['SSAOPlugin', 'SSAO'],
  TemporalAAPlugin: ['TemporalAAPlugin', 'TAA'],
  BloomPlugin: ['BloomPlugin', 'Bloom'],
  AdvancedGroundPlugin: ['AdvancedGroundPlugin', 'Ground'],
  BaseGroundPlugin: ['BaseGroundPlugin'],
  ContactShadowGroundPlugin: ['ContactShadowGroundPlugin'],
};

/** Whether a viewer config says how the scene looks: an environment, or one of the effects. Else it's only a container. */
export function hasOwnLook(config) {
  if (!config) return false;
  if (config.isScene) return true; // --config
  const types = new Set(config.plugins?.map(p => p.type));
  return !!config.scene?.environment || !!config.environmentMap || Object.values(TYPES).flat().some(type => types.has(type));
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
  for (const name of [...EFFECTS, ...MATERIALS]) {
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
  const own = hasOwnLook(config);
  const saved = name => config?.plugins?.find(p => TYPES[name].includes(p.type));
  const on = name => !own || !!saved(name);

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
  else if (on('AdvancedGroundPlugin')) ground.visible = saved('AdvancedGroundPlugin').visible ?? true;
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
