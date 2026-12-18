import {IMaterial, ITexture, MaterialExtension, PhysicalMaterial, RepeatWrapping, shaderReplaceString, SRGBColorSpace, ThreeViewer} from 'threepipe'

/**
 * Damage paint: crease normals and paint layers, as a threepipe material extension on a `PhysicalMaterial`, driven by
 * the per-vertex damage attributes from the lattice (`initDamageAttributes`, `updateDamageAttributes` of
 * `@threepipe/vehicle-damage/three`):
 * - `restPosition`: the vertex at rest, the domain of the noise, so creases and chips stay put on the panel as it bends;
 * - `damage`: x = crush (the lattice's accumulated plastic compression), y = distortion (|F^T F - I| / 2: where the
 *   metal between the lattice's nodes would have creased).
 *
 * Shading, by a damage level d = max(crush scale, distortion scale):
 * - crease normals: a ridged noise in rest space, its amplitude growing with d, as a height bump (Mikkelsen,
 *   "Bump Mapping Unparametrized Surfaces on the GPU", 2010, the form three.js' bumpmap chunk uses, here without the
 *   normalisation of the surface derivatives so the height is in metres at any distance);
 * - paint: the clear coat dulls first, then scratches (lighter, rougher flecks), primer (grey, matte) and bare metal
 *   (metallic) come through in noise-broken patches as d rises, like chipped paint on a crumpled panel;
 * - optional textures ({@link setVehicleDamageTextures}): projected triplanar in rest space (no UVs needed, the chips stay
 *   on the panel as it bends): the grey areas of a chipped paint tile give authored chip shapes on moderately damaged
 *   paint, a scraped steel tile the bare metal's gouges. None ship with the package.
 */

const pars = /* glsl */`
varying vec3 vDamageRest;
varying vec2 vDamage;
uniform float damageCreaseHeight;
uniform float damageCreaseScale;
uniform vec3 damagePrimer;
uniform vec3 damageMetal;
uniform sampler2D damageChips;
uniform sampler2D damageSteel;
uniform float damageTextures;
uniform float damageTexScale;

// triplanar sample in rest space, the weights from the rest-space surface normal
vec3 dmgTriplanar(sampler2D t, vec3 p, vec3 n) {
    vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z + 1e-5);
    return texture2D(t, p.yz).rgb * w.x + texture2D(t, p.xz).rgb * w.y + texture2D(t, p.xy).rgb * w.z;
}

float dmgHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float dmgNoise(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(dmgHash(i), dmgHash(i + vec3(1, 0, 0)), f.x), mix(dmgHash(i + vec3(0, 1, 0)), dmgHash(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(dmgHash(i + vec3(0, 0, 1)), dmgHash(i + vec3(1, 0, 1)), f.x), mix(dmgHash(i + vec3(0, 1, 1)), dmgHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
// ridged noise: sharp crests, like folds
float dmgRidged(vec3 p) {
    float s = 0.0, a = 0.5;
    for (int k = 0; k < 4; k++) { s += a * (1.0 - abs(2.0 * dmgNoise(p) - 1.0)); p = p * 2.03 + 7.1; a *= 0.5; }
    return s;
}
// damage level 0..1 from crush (accumulated plastic compression) and distortion (|F^T F - I|), calibrated on the lab:
// an undamaged roof reads crush 0 and distortion under 0.03; a nose crushed by a pole reads crush 0.17 / 0.4 and
// distortion 0.25 / 0.66 (median / top tenth)
float dmgLevelOf(vec2 d) { return max(smoothstep(0.08, 0.7, d.x), smoothstep(0.06, 0.9, d.y)); }
vec3 dmgPerturbNormal(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float faceDirection) {
    vec3 vSigmaX = dFdx(surf_pos), vSigmaY = dFdy(surf_pos);
    vec3 R1 = cross(vSigmaY, surf_norm), R2 = cross(surf_norm, vSigmaX);
    float fDet = dot(vSigmaX, R1) * faceDirection;
    vec3 vGrad = sign(fDet) * (dHdxy.x * R1 + dHdxy.y * R2);
    return normalize(abs(fDet) * surf_norm - vGrad);
}
`

const patch = /* glsl */`
{
    float dmgLevel = dmgLevelOf(vDamage);
    if (dmgLevel > 0.0) {
        // creases: a ridged height, in metres, growing with the damage
        float h = dmgRidged(vDamageRest * damageCreaseScale) * damageCreaseHeight * smoothstep(0.0, 0.5, dmgLevel);
        normal = dmgPerturbNormal(-vViewPosition, normal, vec2(dFdx(h), dFdy(h)), faceDirection);
        // paint layers through noise-broken patches; each covers more of the panel as the damage rises: scratches
        // first, primer past a level of 0.5, bare metal past 0.75 (on the Golf, lower thresholds turned whole crushed
        // panels into blotches of primer; panel 14 is mostly scuffed paint with chips at the worst folds)
        float n1 = smoothstep(0.25, 0.75, dmgNoise(vDamageRest * 41.0) * 0.6 + dmgNoise(vDamageRest * 113.0) * 0.4);
        float scratch = 1.0 - smoothstep(dmgLevel * 0.8 - 0.04, dmgLevel * 0.8, n1);
        float primer = 1.0 - smoothstep(max(0.0, dmgLevel - 0.5) * 1.1 - 0.03, max(0.0, dmgLevel - 0.5) * 1.1, n1);
        float metal = 1.0 - smoothstep(max(0.0, dmgLevel - 0.75) * 1.2 - 0.02, max(0.0, dmgLevel - 0.75) * 1.2, n1);
        vec3 steel = damageMetal;
        if (damageTextures > 0.5) {
            vec3 restN = normalize(cross(dFdx(vDamageRest), dFdy(vDamageRest)));
            vec3 q = vDamageRest * damageTexScale;
            // the chipped paint tile: its grey (desaturated) areas are the exposed primer, authored chip shapes that
            // show on moderately damaged paint; the noise coverage still takes over as the damage rises
            vec3 chips = dmgTriplanar(damageChips, q, restN);
            float sat = (max(chips.r, max(chips.g, chips.b)) - min(chips.r, min(chips.g, chips.b))) / max(1e-3, max(chips.r, max(chips.g, chips.b)));
            primer = max(primer, smoothstep(0.42, 0.22, sat) * smoothstep(0.3, 0.6, dmgLevel));
            // bare metal with the scraped steel tile's gouges (it averages about mid grey)
            steel = damageMetal * dmgTriplanar(damageSteel, q * 1.7, restN) * 1.6;
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.35 + 0.08, scratch * 0.6);
        roughnessFactor = mix(roughnessFactor, 0.7, scratch * 0.7);
        diffuseColor.rgb = mix(diffuseColor.rgb, damagePrimer, primer);
        roughnessFactor = mix(roughnessFactor, 0.8, primer);
        diffuseColor.rgb = mix(diffuseColor.rgb, steel, metal);
        roughnessFactor = mix(roughnessFactor, 0.32, metal);
        metalnessFactor = mix(metalnessFactor, 1.0, metal);
    }
}
`

const clearcoatPatch = /* glsl */`
#ifdef USE_CLEARCOAT
    // the clear coat goes first: dull where the panel is damaged
    material.clearcoat *= 1.0 - clamp(dmgLevelOf(vDamage) * 2.0, 0.0, 1.0);
    material.clearcoatRoughness = mix(material.clearcoatRoughness, 0.5, clamp(dmgLevelOf(vDamage) * 2.5, 0.0, 1.0));
#endif
`

/**
 * The damage paint, a material extension for a `PhysicalMaterial`: add it with
 * `material.registerMaterialExtensions([vehicleDamagePaintExtension])` on meshes whose geometry has the damage attributes
 * (`initDamageAttributes`, written by the `DamageDeformer` for its `paint` parts). Its uniforms are shared by every
 * material it is on.
 */
export const vehicleDamagePaintExtension: MaterialExtension = {
    parsFragmentSnippet: pars,
    parsVertexSnippet: /* glsl */`
attribute vec3 restPosition;
attribute vec2 damage;
varying vec3 vDamageRest;
varying vec2 vDamage;
`,
    extraUniforms: {
        damageCreaseHeight: {value: 0.006},
        damageCreaseScale: {value: 7},
        damagePrimer: {value: [0.55, 0.57, 0.58]},
        damageMetal: {value: [0.72, 0.73, 0.75]},
        damageChips: {value: null},
        damageSteel: {value: null},
        damageTextures: {value: 0},
        // tiles per metre: the chipped paint tile spans ~0.4 m of panel
        damageTexScale: {value: 2.5},
    },
    shaderExtender: shader => {
        shader.vertexShader = shaderReplaceString(shader.vertexShader, '#include <begin_vertex>', '\nvDamageRest = restPosition;\nvDamage = damage;\n', {append: true})
        shader.fragmentShader = shaderReplaceString(shader.fragmentShader, '#glMarker beforeAccumulation', patch, {prepend: true})
        shader.fragmentShader = shaderReplaceString(shader.fragmentShader, '#include <lights_physical_fragment>', clearcoatPatch, {append: true})
    },
    computeCacheKey: 'vehicleDamagePaint',
    isCompatible: (m: IMaterial) => (m as PhysicalMaterial).isPhysicalMaterial,
}

/**
 * Sets the paint's textures (both, or null for none): a chipped paint tile (its grey, desaturated areas show as primer)
 * and a scraped steel tile (multiplies the bare metal), sRGB colour textures that repeat, applied triplanar at
 * `damageTexScale` tiles per metre.
 */
export function setVehicleDamageTextures(chips: ITexture | null, steel: ITexture | null) {
    const u = vehicleDamagePaintExtension.extraUniforms as Record<string, {value: any}>
    const on = !!chips && !!steel
    for (const t of [chips, steel]) if (t) { t.wrapS = t.wrapT = RepeatWrapping; t.colorSpace = SRGBColorSpace; t.needsUpdate = true }
    u.damageChips.value = on ? chips : null
    u.damageSteel.value = on ? steel : null
    u.damageTextures.value = on ? 1 : 0
}

/** Loads the paint's textures from URLs with the viewer's importer and sets them ({@link setVehicleDamageTextures}). */
export async function loadVehicleDamageTextures(viewer: ThreeViewer, chipsUrl: string, steelUrl: string) {
    const load = async(url: string) => await viewer.assetManager.importer.importSingle<ITexture>(url) ?? null
    const [chips, steel] = await Promise.all([load(chipsUrl), load(steelUrl)])
    if (!chips || !steel) return false
    setVehicleDamageTextures(chips, steel)
    viewer.setDirty()
    return true
}
