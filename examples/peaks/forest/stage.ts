import {blendLayer} from '../kit/terrain.js'
import {Noise2, smoothstep} from '../kit/noise.js'
import {RULES} from '../track/rules.js'
import type {Biome} from '../biomes/types.js'
import {leafLight} from './leafLight.js'
import {bonnets, litter, root, trunk} from './models.js'

const n = new Noise2(61)
const A = 'https://files.threepipe.org/a/'
/** The two scans with -alpha are the catalog's with their alpha maps put back (tools/alpha_glb.py). */
/** Models of the asset catalog (cloud.threepipe.org/catalog): treegen (MIT), Poly Haven (CC0). */
export const M = {
    bracken: A + 'aabc72928adc2414/bracken-lod1.glb',
    brackenNear: A + 'aabc72928adc2414/bracken.glb',
    pinkSorrel: A + '5045a6455270cab4/pink-wood-sorrel-lod1.glb',
    sorrel: A + '0332ed1c6ef77f30/wood-sorrel.glb',
    sorrelScan: A + 'a8897aa0/shrub_sorrel_01-alpha-a8897aa0a5f0.glb',
    moss: A + '432da62f/moss_01-alpha-432da62f0542.glb',
    oakLeaves: A + '0388ba06f58e420d/oak-leaf-litter-lod1.glb',
    twigs: A + '5b3339a175a36aec/scattered-twigs-lod1.glb',
    mossRocks: A + '6523425e/rock_moss_set_01-light-6523425e0890.glb',
}

/** Leaves: two-sided, lit through by the sun behind them. */
const leaf = (strength: number, tint?: [number, number, number]) => (m: any) => {
    m.side = 2
    if (tint) m.color.setRGB(...tint)
    m.roughness = Math.min(m.roughness ?? 1, 0.62)
    m.registerMaterialExtensions([leafLight(strength)])
}

/** Where moss grows, 0..1: cushions on both sides of the track, off the wheel ruts. The paint and the moss models share it. */
const mossAt = (x: number, z: number) => smoothstep(-0.12, 0.3, n.fbm(x * 0.16, z * 0.2 + 9, 4)) * smoothstep(1.5, 2.6, Math.abs(z + 0.2 * n.noise(x * 0.5, 3)))

/**
 * Where trees shade the road, 0..1: groves with sunny clearings between them. A trunk at (x, z) throws its shade on the
 * road at x + 0.78 z (the sun stands at azimuth -52).
 */
const grove = (x: number, z: number) => smoothstep(0.02, 0.2, n.fbm((x + 0.78 * z) * 0.034 + 40, 1.7, 2))
/** Trunks for the eye only, where a shade would fill a clearing. */
const glade = (x: number, z: number) => 1 - grove(x, z)

/**
 * Forest Floor: the world at a toy's height, after the concept art peaks-concept-forest-* of the asset catalog. One
 * metre of the game is about 4 cm: bonnet mushrooms stand as high as the truck, ferns arch over it, and the trees are
 * walls of bark in the mist. Scanned ground, moss of scanned tufts, leaves the sun shines through, a macro lens.
 */
export const forest: Biome = {
    id: 'forest',
    name: 'Forest Floor',
    blurb: 'A toy truck, a mossy trail, a long way home',
    rules: RULES.countryside,
    softGround: true,
    character: {slope: 1.05, amp: 0.75, rough: 0.8},
    look: {
        sky: 'mossy_forest',
        skyLight: {ground: 0.25, tint: [0.95, 1, 0.8], saturation: 0.7},
        fill: 1.5,
        backgroundIntensity: 0.65,
        sun: {azimuth: -52, elevation: 41, intensity: 13, kelvin: 4300},
        exposure: 1.3,
        fog: {color: '#8d976c', density: 0.021},
        grade: {shadows: [0.95, 1.0, 0.98], highlights: [1.07, 1.02, 0.9], saturation: 1.02},
        vignette: 0.1,
        plugins: {
            ssgi: {intensity: 1.1, rayCount: 2, stepCount: 10, autoRadius: false, objectRadius: 2.2, maxScreenRadius: 0.5, falloff: 0, tolerance: 1.2},
            ssr: {intensity: 1, rayCount: 1, stepCount: 8},
            bloom: {threshold: 1.4, intensity: 0.1},
        },
    },
    real: {
        car: 'pickup',
        camera: {fov: 28, pitch: 5, width: 21, carAt: 0.3, lookUp: 0.035, zoomOut: 0.25},
        focus: {sharp: 3.2, range: 20, near: 1, far: 0.6},
        // the sun stands ahead of the track: trunks up to ~75 m on shade what is in view
        window: [22, 80],
        shafts: {color: '#ffe2a8', strength: 0.3},
    },
    ground: {
        layers: [
            {id: 'forrest_ground_01', tile: 7, tint: [0.34, 0.33, 0.17], normal: 1.6},
            {id: 'mud_forest', tile: 7, tint: [0.7, 0.5, 0.35], normal: 1.7, roughness: 0.82},
            {id: 'brown_mud_leaves_01', tile: 9, tint: [0.5, 0.39, 0.3], normal: 1.6},
            {id: 'brown_mud_02', tile: 7, tint: [0.5, 0.34, 0.22], normal: 1.8, roughness: 0.66},
        ],
        textureRes: '2k',
        textures: A + '7edf9e676783a80d/',
        road: 1.25,
        lip: 2.3,
        lipWobble: 0.4,
        lipRadius: 0.4,
        faceDepth: 30, faceLean: 0.1, faceRelief: 0,
        back: 62,
        backMounds: 2.4,
        shoulder: 5,
        backFall: 4,
        detail: 2.6,
        front: {depth: 24, drop: 4.6, roll: 1.6},
        relief: (x, z) => 0.5 * mossAt(x, z) * (0.6 + 0.4 * n.fbm(x * 0.7, z * 0.7, 2)) + 0.16 * n.fbm(x * 0.55, z * 0.6 + 2, 3),
        puddles: {perMeter: 0.03, water: '#2c2418', mud: '#33261a'},
        paint: (s, w, tint) => {
            const az = Math.abs(s.z), bank = smoothstep(-0.9, -0.15, s.wet), moss = mossAt(s.x, s.z) * (1 - 0.8 * s.mud * smoothstep(7, 3, az)) * (1 - bank), patch = 0.5 + 0.5 * n.fbm(s.x * 0.11, s.z * 0.13 + 4, 3)
            w[2] = 1
            blendLayer(w, 0, moss)
            blendLayer(w, 1, Math.max(1 - smoothstep(1.0, 2.1, az + 0.4 * n.noise(s.x * 0.8, s.z)), smoothstep(0.62, 0.8, patch) * 0.8 * (1 - moss)))
            // wet, pressed mud in the ruts
            blendLayer(w, 3, 0.8 * Math.exp(-(((az - 0.7) / 0.26) ** 2)) * smoothstep(0.3, 0.6, patch))
            // wet mud stretches: churned earth over the road and its edges
            if (s.mud) blendLayer(w, 3, s.mud * (1 - smoothstep(2.4, 5.5, az + 1.2 * n.fbm(s.x * 0.3, s.z * 0.3, 2))) * (0.55 + 0.45 * patch))
            if (bank) blendLayer(w, 3, bank)
            const k = (0.8 + 0.4 * patch) * (1 - 0.38 * Math.max(bank, 0.75 * s.mud * smoothstep(5, 2, az)))
            tint[0] = k; tint[1] = k; tint[2] = k
        },
    },
    scatter: [
        // moss: scanned tufts, packed where the paint is mossy
        {asset: 'moss', url: M.moss, variants: true, maxVariants: 12, unit: 'height', patch: {count: 20, radius: 2.5, kinds: 5}, perMeter: 44, z: [-10, -1.5], scale: [0.16, 0.3], align: 0.95, seed: 21, castShadow: false, density: mossAt, material: leaf(0.8, [1.05, 1.15, 0.6])},
        {asset: 'moss', url: M.moss, variants: true, maxVariants: 12, unit: 'height', patch: {count: 20, radius: 2.5, kinds: 5}, perMeter: 68, z: [-0.8, 9.5], scale: [0.16, 0.3], align: 0.95, seed: 22, front: true, castShadow: false, density: mossAt, material: leaf(0.8, [1.05, 1.15, 0.6])},
        // needles and bark on the bare soil
        {asset: 'litter', make: litter, perMeter: 9, z: [-10, -1.2], scale: [0.9, 1.5], align: 1, seed: 45, castShadow: false},
        {asset: 'litter', make: litter, perMeter: 14, z: [-0.9, 8], scale: [0.9, 1.5], align: 1, seed: 46, front: true, castShadow: false},
        // ferns arching behind the track, thinning into the mist
        {asset: 'bracken near', url: M.brackenNear, unit: 'height', perMeter: 0.1, z: [-9, -3.6], scale: [2.4, 4], reach: 20, sink: 0.03, seed: 23, material: leaf(1.1)},
        {asset: 'bracken', url: M.bracken, unit: 'height', perMeter: 1.2, z: [-34, -8], scale: [2.4, 4.8], reach: 26, sink: 0.03, seed: 24, material: leaf(1.1)},
        // clover-leaved sorrel with its flowers
        {asset: 'sorrel scan', url: M.sorrelScan, variants: true, maxVariants: 5, unit: 'height', perMeter: 1.1, z: [1.6, 9], scale: [0.9, 1.9], sink: 0.02, seed: 25, front: true, material: leaf(1)},
        {asset: 'pink sorrel', url: M.pinkSorrel, unit: 'height', perMeter: 0.05, z: [3.2, 9], scale: [1.4, 2], sink: 0.02, seed: 26, front: true, material: leaf(1)},
        {asset: 'sorrel', url: M.sorrel, unit: 'height', perMeter: 0.35, z: [-14, -2.4], scale: [1.0, 1.9], sink: 0.02, seed: 27, material: leaf(1)},
        // out of focus, close to the lens
        {asset: 'pink sorrel', url: M.pinkSorrel, unit: 'height', perMeter: 0.05, z: [9, 12.5], scale: [2.2, 3.2], seed: 28, front: true, castShadow: false, material: leaf(1)},
        {asset: 'bonnets', make: bonnets, perMeter: 0.06, z: [-4.5, -1.9], scale: [1.3, 2.3], sink: 0.03, seed: 29},
        {asset: 'bonnets', make: bonnets, perMeter: 0.05, z: [0.3, 5], scale: [0.8, 1.3], sink: 0.03, seed: 30, front: true},
        {asset: 'oak leaves', url: M.oakLeaves, unit: 'width', perMeter: 0.5, z: [-9, 2], scale: [3, 5], sink: -0.004, align: 1, seed: 31, offRoad: true, castShadow: false, tint: [0.5, 0.4, 0.34]},
        {asset: 'oak leaves', url: M.oakLeaves, unit: 'width', perMeter: 0.3, z: [0, 8], scale: [3, 5], sink: -0.004, align: 1, seed: 32, front: true, castShadow: false, tint: [0.5, 0.4, 0.34]},
        {asset: 'twigs', url: M.twigs, unit: 'width', perMeter: 0.5, z: [-0.6, 8], scale: [3, 5.5], align: 1, seed: 33, front: true},
        {asset: 'twigs', url: M.twigs, unit: 'width', perMeter: 0.3, z: [-9, -2], scale: [3, 5], align: 1, seed: 34},
        {asset: 'moss rocks', url: M.mossRocks, variants: true, maxVariants: 5, unit: 'width', perMeter: 0.16, z: [0.6, 9], scale: [0.7, 2.2], sink: 0.16, align: 0.6, seed: 35, front: true},
        {asset: 'moss rocks', url: M.mossRocks, variants: true, maxVariants: 5, unit: 'width', perMeter: 0.14, z: [-14, -2.8], scale: [0.8, 2.6], sink: 0.16, align: 0.6, seed: 36},
        // stones in and beside the streams
        {asset: 'moss rocks', url: M.mossRocks, variants: true, maxVariants: 5, unit: 'width', perMeter: 3.4, z: [-26, -1.2], scale: [0.7, 2.6], sink: 0.2, align: 0.3, seed: 41, water: [-0.55, 0.9]},
        {asset: 'moss rocks', url: M.mossRocks, variants: true, maxVariants: 5, unit: 'width', perMeter: 3.2, z: [-0.6, 15], scale: [0.6, 2.2], sink: 0.2, align: 0.3, seed: 42, front: true, water: [-0.55, 0.9]},
        {asset: 'moss', url: M.moss, variants: true, maxVariants: 12, unit: 'height', perMeter: 60, z: [0, 0], scale: [0.2, 0.42], sink: 0.28, seed: 43, castShadow: false, onLogs: true, density: (x, z) => smoothstep(-0.25, 0.25, n.fbm(x * 0.35, z, 2)), material: leaf(0.8, [1.05, 1.15, 0.6])},
        {asset: 'root a', make: root(1), perMeter: 0.1, z: [0.6, 7], scale: [0.9, 1.7], align: 1, seed: 37, front: true},
        {asset: 'root b', make: root(4), perMeter: 0.08, z: [-8, -2.6], scale: [1, 1.8], align: 1, seed: 38},
        {asset: 'bracken', url: M.bracken, unit: 'height', perMeter: 1.5, z: [-58, -30], scale: [4, 8], sink: 0.03, seed: 44, castShadow: false, material: leaf(1.1)},
        {asset: 'trunk a', make: trunk(1), perMeter: 0.045, z: [-34, -14], scale: [1.3, 2.4], reach: 80, seed: 39, density: grove},
        {asset: 'trunk b', make: trunk(2), perMeter: 0.07, z: [-61, -26], scale: [1.2, 2.2], reach: 80, seed: 40, density: grove},
        {asset: 'trunk a', make: trunk(1), perMeter: 0.03, z: [-38, -20], scale: [1.2, 2], castShadow: false, seed: 46, density: glade},
        {asset: 'trunk b', make: trunk(2), perMeter: 0.1, z: [-61, -30], scale: [1.2, 2.2], castShadow: false, seed: 47, density: glade},
    ],
    credits: 'Grove 07 and trail models generated with Python. Fallback pickup: "1950s pickup truck" by Scenario (CC BY 4.0), made with GPT-6 Astra. Plants: TreeGen Studio by SamG-Coder (MIT). Moss, rocks, ground, bark, sky: Poly Haven (CC0). Track, trunks, roots, mushrooms and acorn generated at runtime.',
}
