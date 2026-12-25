// The trees and plants of TreeGen Studio (ProcThreeTree, https://github.com/SamG-Coder/ProcThreeTree, MIT, SamG-Coder)
// as RuntimeGeneratorPlugin modules: one module per preset (model-<slug>.js, a few hundred bytes) calls `treegen(name)`
// here, in the build's shared chunk with the library. Its parameters are the preset's own recipe (each default is that
// species' value), so the panel starts at the preset and every change is a tweak of it.
//
// three.js is the app's: the build points the library's `three` imports at threepipe (globalThis.__threepipeGenerators,
// RuntimeGeneratorPlugin.PROVIDED_GLOBAL), so this runs on threepipe's three, not the r187 the library is made for (its
// geometry and maps are plain BufferGeometry and DataTexture data, the same on both). Its materials are MeshStandardMaterial
// with shader patches written for r187 (bark relief traced per pixel, leaf undersides, wind): each becomes a threepipe
// PhysicalMaterial with the same maps and values, without the patches, as the library's own GLB export does.
// treegen-src/: the library's src (the build's alias; bake.mjs resolves it the same way in Node)
import {createTree} from 'treegen-src/tree.js'
import {options, plantLimits, rules} from 'treegen-src/rules.js'
import {assetCatalog} from 'treegen-src/catalog.js'
import {isCard, plantKind, plantVariants} from 'treegen-src/plants/catalog.js'
import {growthDefaults, growthLimits, soils, terrain} from 'treegen-src/growth-settings.js'
import {isRock, rockVariants} from 'treegen-src/rocks/catalog.js'
import {isNature, nature, natureVariants} from 'treegen-src/nature/catalog.js'
import labels from '../labels.json' with {type: 'json'}
import {slugOf} from './slug.mjs'

export const VERSION = '2.22.0'
const CREDIT = 'TreeGen Studio (ProcThreeTree) by SamG-Coder, MIT'

const words = key => key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, c => c.toUpperCase()).toLowerCase().replace(/^./, c => c.toUpperCase())
const isColor = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
// the sections of the editor, for the fields it shows; the leaf designer's and the rest by what they shape
const sectionOf = key => labels[key]?.section ||
    (/^(leaf|lobe|tooth|needle|pinnae|frond|vein|whorl|organ|apex|basal|split|taper|asymmetry|scaleRows|unfurl)/.test(key) ? 'Leaf shape' :
        /^card/.test(key) ? 'Cards' : 'Advanced')
// the fields the panel leaves out: what names the preset (species, seed: the generator's own), and what the library
// itself resolves from the others
const SKIP = new Set(['species', 'seed', 'asset', 'leafSource', 'barkSource', 'resolution', 'barkResolution', 'heightMode'])

/** The preset of a catalog name */
const presetOf = name => assetCatalog.find(a => a.name === name)

/**
 * The variant field of a preset and its choices, as rules() checks them: rocks (rockRules: natural, fractured, worn,
 * polished) and the nature presets (natureRecipe: by their kind) have their own; a plant its kind's; a tree its habit
 */
function variantsOf(name) {
    if (isRock(name)) return ['variant', rockVariants]
    if (isNature(name)) return ['variant', natureVariants[nature[name].kind]]
    const kind = plantKind[name]
    if (kind && kind !== 'tree' && plantVariants[kind]) return ['variant', plantVariants[kind]]
    return ['habit', options.habit]
}

/**
 * The documented parameters of a preset: the fields of its resolved recipe that rules() takes back, each with the range
 * rules() clamps it to for this preset (plantLimits: rocks, the nature presets and some plant kinds have their own) or its
 * choices. A field whose preset value is outside that range is left out: given back, rules() would clamp it and change
 * the preset
 */
function paramsOf(name, recipe) {
    const params = {}
    // the variant first: a tree's habit (sapling, old, dead, snow…), another asset's variant of its kind
    const [variantKey, variants] = variantsOf(name)
    if (variants?.length && (variantKey === 'habit' || variantKey in recipe)) params[variantKey] = {type: 'string', label: 'Variant', default: recipe[variantKey] ?? variants[0], options: [...variants], group: 'shape',
        doc: 'The form of the plant: natural, young or old, weathered, seasonal, damaged'}
    if (options.detail) params.detail = {type: 'string', label: 'Detail', default: isCard(name) ? 'closeup' : recipe.detail ?? 'balanced', options: [...options.detail], group: 'shape',
        doc: 'balanced: the default mesh; closeup: more geometry (and a full mesh for grasses, flowers, crops and ferns, which are cards otherwise)'}
    // a tree's growth simulation (the library's `growth` site): its age and the site it grew on. Age 0 is the preset as
    // designed (no simulation, the default). Trees only: the library takes a site for any preset without a plant kind
    // (rocks, palms, cacti, fungi too) but only a tree's shape follows it (checked on every kind, 2026-12-22)
    if (presetOf(name)?.kind === 'tree') Object.assign(params, GROWTH)
    for (const [key, value] of Object.entries(recipe)) {
        if (SKIP.has(key) || key in params || value === null || value === undefined) continue
        const l = labels[key] ?? {}
        const base = {label: l.label ?? words(key), group: key === 'height' || key === 'radius' ? 'shape' : sectionOf(key)}
        if (typeof value === 'number') {
            // this preset's range (a rock's width, a cactus's spread…); none: rules() doesn't take the field back
            const range = plantLimits(name, key)
            if (!range || value < range[0] || value > range[1]) continue
            const [min, max] = range
            const step = l.step ?? (Number.isInteger(value) && Number.isInteger(min) && Number.isInteger(max) && max - min > 4 ? 1 : 0.01)
            params[key] = {type: 'number', ...base, default: value, min, max, step, ...l.unit ? {doc: `${base.label} (${l.unit})`} : {}}
        } else if (typeof value === 'string' && options[key]) {
            if (!options[key].includes(value)) continue
            params[key] = {type: 'string', ...base, default: value, options: [...options[key]]}
        } else if (isColor(value)) {
            params[key] = {type: 'color', ...base, default: value.toLowerCase(), group: 'look'}
        } // nothing else: rules() refuses other fields given back (booleans, objects)
    }
    return params
}

/** The growth parameters (group Growth) and the library's `growth` field each sets */
const GROWTH_KEYS = {age: 'age', soil: 'soil', terrain: 'terrain', water: 'water', sunlight: 'sunlight', sunAngle: 'sunAngle', fertility: 'fertility', exposure: 'wind'}
const range = key => ({min: growthLimits[key][0], max: growthLimits[key][1]})
const GROWTH = {
    age: {type: 'number', label: 'Age', group: 'Growth', default: 0, min: 0, max: growthLimits.age[1], step: 1,
        doc: 'Years of growth on the site below (1 to 500): height, trunk, crown, bark and dieback from a simulated life; 0: the preset as designed'},
    soil: {type: 'string', label: 'Soil', group: 'Growth', default: growthDefaults.soil, options: Object.keys(soils), doc: 'Water storage, drainage and nutrients (with an age)'},
    terrain: {type: 'string', label: 'Terrain', group: 'Growth', default: growthDefaults.terrain, options: Object.keys(terrain), doc: 'Runoff, exposure and lean (with an age)'},
    water: {type: 'number', label: 'Water', group: 'Growth', default: growthDefaults.water, ...range('water'), step: 1, doc: 'Rain and irrigation, mm a week (with an age)'},
    sunlight: {type: 'number', label: 'Sunlight', group: 'Growth', default: growthDefaults.sunlight, ...range('sunlight'), step: 1, doc: 'Available sunlight, % (with an age)'},
    sunAngle: {type: 'number', label: 'Sun direction', group: 'Growth', default: growthDefaults.sunAngle, ...range('sunAngle'), step: 1, doc: 'Towards the light, degrees from +X towards +Z (with an age)'},
    fertility: {type: 'number', label: 'Fertility', group: 'Growth', default: growthDefaults.fertility, ...range('fertility'), step: 1, doc: 'Soil fertility, % (with an age)'},
    exposure: {type: 'number', label: 'Wind exposure', group: 'Growth', default: growthDefaults.wind, ...range('wind'), step: 1, doc: 'Long-term wind towards +X, %: anchoring and asymmetry (with an age)'},
}

/** The recipe input of parameters: the growth ones as the library's `growth` (only with an age), the rest as they are */
function inputOf(name, params, seed) {
    const input = {species: name, seed}
    const growth = {}
    for (const [key, value] of Object.entries(params ?? {})) {
        if (key in GROWTH_KEYS) growth[GROWTH_KEYS[key]] = value
        else input[key] = value
    }
    if (growth.age > 0) input.growth = growth
    return input
}

/** A MeshStandardMaterial of the library as a threepipe PhysicalMaterial: its maps and values, not its shader patches */
function toPhysical(T, m) {
    if (!m || !m.isMeshStandardMaterial || m.isPhysicalMaterial) return m
    const p = new T.PhysicalMaterial({
        name: m.name, color: m.color, map: m.map, normalMap: m.normalMap, normalScale: m.normalScale,
        roughness: m.roughness, roughnessMap: m.roughnessMap, metalness: m.metalness, metalnessMap: m.metalnessMap,
        aoMap: m.aoMap, aoMapIntensity: m.aoMapIntensity, emissive: m.emissive, emissiveMap: m.emissiveMap,
        emissiveIntensity: m.emissiveIntensity, alphaMap: m.alphaMap, transparent: m.transparent, opacity: m.opacity,
        alphaTest: m.alphaTest, alphaToCoverage: m.alphaToCoverage, side: m.side, vertexColors: m.vertexColors,
        flatShading: m.flatShading, toneMapped: m.toneMapped,
        // the render state setLeafOpacity sets for blended foliage (leafOpacity < 1): no depth writes, one pass, hidden at 0
        depthWrite: m.depthWrite, forceSinglePass: m.forceSinglePass, visible: m.visible,
    })
    m.dispose() // its textures stay: the new material has them
    return p
}

/**
 * The generator of a preset (`generator`, `generate`) for a module of the build. Its recipe is resolved by the library
 * (rules: its defaults, ranges and checks) when the module is imported, with threepipe's three
 */
export function treegen(name) {
    const preset = presetOf(name)
    if (!preset) throw new Error(`treegen: no preset ${name}`)
    const recipe = rules({species: name})
    const params = paramsOf(name, recipe)
    const generator = {
        name: 'treegen-' + slugOf(name),
        label: name,
        output: 'object',
        version: VERSION,
        seed: 1,
        doc: `${name}${preset.botanicalName ? ` (${preset.botanicalName})` : ''}, a ${preset.kind} from ${CREDIT}. Every parameter starts at this preset's value.`,
        params,
        extras: {source: 'treegen', species: name, botanicalName: preset.botanicalName, kind: preset.kind, tags: preset.tags, credit: CREDIT, library: `threejs-tree-gen@${VERSION}`},
    }
    function generate(ctx) {
        const T = ctx.provided.threepipe
        const tree = buildTree(name, ctx.params, ctx.seed)
        tree.name = name
        tree.traverse(o => {
            if (!o.isMesh) return
            o.material = Array.isArray(o.material) ? o.material.map(m => toPhysical(T, m)) : toPhysical(T, o.material)
        })
        return {object: tree, extras: {credit: CREDIT}}
    }
    return {generator, generate}
}

/**
 * The library's tree (its own materials) of a preset with parameters and a seed: what `generate` builds before its
 * materials become threepipe's, and what bake.mjs writes to GLB
 */
export const buildTree = (name, params, seed) => createTree(rules(inputOf(name, params, seed)))

/** Every preset's catalog name, for the build */
export const presetNames = () => assetCatalog.map(a => a.name)
