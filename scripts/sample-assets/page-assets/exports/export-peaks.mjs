// Exports the code-built models of the Peaks game (private, repalash/threepipe-webgi examples/peaks; the owner
// licenses these models MIT) as GLB files: the four cars, three landmarks, the stylised trees, the plank bridge, the
// roadside props, and the coin and fuel can. No Peaks code is in this repo: exports/peaks-page.ts imports the game's
// modules from the checkout given with --src, builds each model with the game's own code and parameters in headless
// Chromium, and threepipe exports it; each file is then read back and checked (verify.mjs).
//
//   npm run assets -- export-peaks --src <threepipe-webgi checkout> --out <dir> [--only peaks-jeep,...]
//       [--index <exports.json>] [--planck <planck package folder or planck.mjs>] [--pw /tmp/pw] [--shots]
//
// Writes <out>/<name>.glb and the list of what was written (bytes, triangles, meshes, materials, bounds, source,
// notes) to --index (default <out>/exports.json; entries of other names already there are kept, `file` relative to it);
// --shots: a look at each file loaded back (<out>/shots/<name>.png, software GL).
// planck (the game's physics: the cars are posed from a settled sim, the bridge hangs from it) is not a dependency of
// threepipe: it comes from --planck, else the checkout's node_modules (`npm ci` there), else this repo's.
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {parseArgs} from 'node:util'
import {bundlePage, exportAll, openPage, shootAll} from './page.mjs'
import {verifyGLB} from './verify.mjs'

const {values: args} = parseArgs({options: {
    src: {type: 'string'},
    out: {type: 'string'},
    only: {type: 'string'},
    index: {type: 'string'},
    planck: {type: 'string'},
    pw: {type: 'string', default: '/tmp/pw'},
    shots: {type: 'boolean', default: false},
}})
if (!args.src || !args.out) throw new Error('--src <threepipe-webgi checkout> and --out <dir> are needed')
const src = path.resolve(args.src)
const out = path.resolve(args.out)
const peaks = path.join(src, 'examples/peaks'), ssgi = path.join(src, 'examples/ssgi-demo')
if (!fs.existsSync(path.join(peaks, 'vehicle/jeep.ts'))) throw new Error(`no Peaks game in ${src} (examples/peaks/vehicle/jeep.ts)`)

const repo = path.resolve(import.meta.dirname, '../../../..')
function planckModule() {
    const tries = [args.planck, path.join(src, 'node_modules/planck'), path.join(repo, 'node_modules/planck')].filter(Boolean)
    for (const t of tries) {
        const p = path.resolve(t)
        if (p.endsWith('.mjs') && fs.existsSync(p)) return p
        if (fs.existsSync(path.join(p, 'dist/planck.mjs'))) return path.join(p, 'dist/planck.mjs')
    }
    throw new Error(`planck not found (tried ${tries.join(', ')}): pass --planck <folder of the planck@1.5.0 package>`)
}

const git = (...a) => { try { return execFileSync('git', ['-C', src, ...a], {stdio: ['ignore', 'pipe', 'ignore']}).toString().trim() } catch { return null } }
const commit = git('rev-parse', 'HEAD')
const dirty = git('status', '--porcelain', '--', 'examples/peaks', 'examples/ssgi-demo')

const REPO = 'repalash/threepipe-webgi'
const P = 'examples/peaks/', S = 'examples/ssgi-demo/worlds/'
const VC = 'Vertex-coloured PhysicalMaterials (the game\'s shared palette: one material per kind, the colours in COLOR_0) export as they are'
const CAR_NOTES = [
    'A skinned mesh per material on the car\'s 21-bone rig (0 body, 1-2 wheels, 3 torso, 4 head, 5-12 suspension arms/shocks/rods/coils, 13-20 the driver\'s limbs), bound with identity inverse bind matrices; the bones are posed as the game\'s update() poses them from the physics sim settled 3 s on flat ground, so the wheels can turn about their bone\'s z.',
    'The driver (helmet, shades, limbs placed by the game\'s two-bone IK) is part of the model, as in the game.',
    'Forward is +x, up +y, the car\'s width along z (the game is a side-scroller in the xy plane); the chassis is over x = 0 and the tyres stand on y = 0.',
    VC + '; envMapIntensity 1.6 of the paint and metal materials is not in glTF.',
    'Not in the file: the motion vectors of the skinned parts (render/skinvel.ts, a velocity-buffer shader patch), the lamps\' lights and glow (render/lights.ts), exhaust smoke and dust.',
]
const LANDMARK_NOTES = [
    'Exported with the worlds\' GLB exporter (ssgi-demo worlds/kit/exportScene.ts exportSceneGLB, viewerConfig off): the procedural surface shaders (kit/surface.ts on Poly Haven scans, triplanar in world space) are baked into COLOR_0 at the vertices on standard materials, so the finer patterns (boards, rust streaks, corrugation, grain) are lost; roughness and metalness are the materials\' flat values.',
    'Repeated beams stay GPU-instanced (EXT_mesh_gpu_instancing, a required extension; the baked colour of an instanced mesh is its first instance\'s).',
    'Built at scale 1 (metres); the game places it scaled by the landmark\'s placementScale (in info).',
]
const SOURCES = {
    'peaks-jeep': {label: 'Peaks jeep', file: P + 'vehicle/jeep.ts', function: 'buildCar(viewer, JEEP_DESIGN) (body: jeepBody, wheels: wheelGeometry)', notes: CAR_NOTES},
    'peaks-monster-truck': {label: 'Peaks monster truck', file: P + 'vehicle/designs.ts', function: 'buildCar(viewer, MONSTER_DESIGN) (body: monsterBody)', notes: CAR_NOTES},
    'peaks-dune-buggy': {label: 'Peaks dune buggy', file: P + 'vehicle/designs.ts', function: 'buildCar(viewer, BUGGY_DESIGN) (body: buggyBody)', notes: CAR_NOTES},
    'peaks-tractor': {label: 'Peaks tractor', file: P + 'vehicle/designs.ts', function: 'buildCar(viewer, TRACTOR_DESIGN) (body: tractorBody)', notes: CAR_NOTES},
    'peaks-barn-and-silo': {label: 'Peaks barn and silo', file: P + 'biomes/farm.ts (landmark "Barn and silo"); ' + S + 'tiles/farm/props.ts', function: 'farm landmark make(viewer): barn(m, set) + silo(m, set, beams) on the farm materials (tiles/farm/materials.ts)', notes: LANDMARK_NOTES},
    'peaks-mine-headframe': {label: 'Peaks mine headframe', file: P + 'biomes/mine.ts (landmark "Headframe"); ' + S + 'tiles/mine/props.ts', function: 'mine landmark make(viewer): headframe(m, beams, set, origin, 10.5, hoist) with a spoil heap and an ore heap (heapGeometry)', notes: LANDMARK_NOTES},
    'peaks-oil-storage-tank': {label: 'Peaks oil storage tank', file: P + 'biomes/oilfield.ts (landmark "Tank"); ' + S + 'tiles/oilfield/props.ts', function: 'oilfield landmark make(viewer): storageTank(oilMaterials, 4.5, 6) with its stair and rails', notes: LANDMARK_NOTES},
    'peaks-stylised-trees': {label: 'Peaks stylised trees', file: P + 'render/trees.ts', function: 'stylTree(kind, colours) of the biomes\' scatter (treeGeometry, treeMaterial)', notes: [
        'Seven nodes side by side, one per kind: round (countryside oak), pine (countryside pine), birch (autumn), cactus (desert saguaro), acacia (savanna), cypress (bayou), dead snag (volcano), each with its biome\'s colours and seed. Poplar, the eighth kind of treeGeometry, is used by no biome (scatter or backdrop) and is not in the set.',
        'The builder makes a tree 1 m tall; each node is scaled to the middle of its scatter\'s scale range (in info), the size the game shows by the road.',
        VC + ' (one "Stylised tree" material).',
        'In the game the trees are GPU-instanced per chunk; here each is one plain mesh.',
    ]},
    'peaks-plank-bridge': {label: 'Peaks plank bridge', file: P + 'render/bridge.ts, ' + P + 'physics/bridge.ts', function: 'new BridgeView(viewer).update(sim) over a Bridge(world, 0, 0, 12, 0, BRIDGE) of the sim, settled 3 s', notes: [
        'A 12 m bridge (the middle of the endless track\'s 9-15 m ravines), its planks hanging where the physics left them after 3 s.',
        'The game draws the planks and posts as two instanced meshes with per-instance colour (wood variation); here each plank and post is a node of its own with that colour multiplied into COLOR_0 (the same look), so a plank can be moved.',
        VC + '.',
        'Not in the file: the stream and boulders the game puts in the ravine under it (render/stream.ts).',
    ]},
    'peaks-fences-hay-rocks-rails': {label: 'Peaks fences, hay bales, rock stacks and mine rails', file: P + 'biomes/countryside.ts (fence, hayBales), ' + P + 'biomes/common.ts (rockStacks, mineRails)', function: 'the farm and mine biomes\' chunk props run as render/ground.ts runs them (rand = rng(i * 911 + 3)), on flat ground', notes: [
        'The research pass named biomes/detail.ts for these: fence() and hayBales() are in biomes/countryside.ts, rockStacks() and mineRails() in biomes/common.ts (detail.ts is groundDetail: pebbles, face stones, roots).',
        'Four rows along z, each one chunk (40 m) of the game: Fence and Hay bales from the first farm chunk with both, Mine rails (with an ore cart) and Rock stacks from the first mine chunk with both (chunk numbers in info).',
        'On flat ground (the game follows the terrain under each post, sleeper and bale).',
        'Kept as the builders make them: the palette\'s matte and metal materials, the rocks with a material each. The game then merges a chunk\'s props into one mesh on one two-sided vertex-coloured "Props" material (roughness 0.8, render/ground.ts mergeProps), so in the game the rails are not metallic.',
    ]},
    'peaks-coin-and-fuel-can': {label: 'Peaks coin and fuel can', file: P + 'render/items3d.ts', function: 'new ItemsView(viewer, items, profile) (coinGeometry, fuelCan: module-private, built by the constructor)', notes: [
        'Four coins (values 5, 25, 100, 500: the size and gold shade of each, as ItemsView sets them) facing +z on their rims, and the red jerry can at the game\'s scale 1.15.',
        'The game draws them as instanced meshes with instance colours (coins) and spins the coins; here each is a node of its own with the colour multiplied into COLOR_0 on a vertex-coloured copy of the "Coins" material.',
        'Coins: a metallic clear-coated PhysicalMaterial (clearcoat exports as KHR_materials_clearcoat); envMapIntensity 2.2 is not in glTF. Not in the file: the pick-up sparkles, the checkpoint flags and the finish gate.',
    ]},
}

const names = args.only ? args.only.split(',') : Object.keys(SOURCES)
for (const n of names) if (!SOURCES[n]) throw new Error('unknown asset ' + n)

console.log(`Peaks from ${src} at ${commit ?? 'unknown commit'}${dirty ? ' (with local changes)' : ''}`)
const planck = planckModule()
console.log(`planck: ${planck}`)
console.log('bundling the page...')
const bundle = await bundlePage(path.join(import.meta.dirname, 'peaks-page.ts'), {'@peaks': peaks, '@ssgi': ssgi, 'planck': planck, 'rand-seed': path.join(repo, 'node_modules/rand-seed')}, [src])
const {page, close} = await openPage(bundle, args.pw)
let results
try {
    results = await exportAll(page, names, out)
    if (args.shots) await shootAll(page, results, path.join(out, 'shots'))
} finally {
    await close()
    fs.rmSync(bundle, {recursive: true, force: true})
}

const index = path.resolve(args.index ?? path.join(out, 'exports.json'))
const prev = fs.existsSync(index) ? JSON.parse(fs.readFileSync(index, 'utf8')) : []
const entries = new Map(prev.map(e => [e.name, e]))
let failed = 0
for (const r of results) {
    const s = SOURCES[r.name]
    const source = {repo: REPO, private: true, commit, dirty: !!dirty, file: s.file, function: s.function, params: r.info ?? null}
    if (r.error) {
        failed++
        entries.set(r.name, {name: r.name, label: s.label, file: null, error: r.error, source, notes: s.notes})
        continue
    }
    const v = await verifyGLB(r.file)
    delete v.allNodeNames
    if (!v.ok) failed++
    console.log(`  ${r.name}: ${v.ok ? 'ok' : 'NOT OK'}, ${v.triangles} triangles, ${v.meshes} meshes, ${v.materials} materials, size ${v.size?.join(' x ')} m` +
        `${v.skins.length ? `, skin of ${v.skins[0].joints} joints` : ''}, validator ${v.validator.errors} errors / ${v.validator.warnings} warnings`)
    entries.set(r.name, {
        name: r.name, label: s.label, file: path.relative(path.dirname(index), r.file), bytes: r.bytes,
        triangles: v.triangles, meshes: v.meshes, materials: v.materials, bounds: v.bounds, verify: v, source, notes: s.notes, license: 'MIT',
    })
}
fs.mkdirSync(path.dirname(index), {recursive: true})
fs.writeFileSync(index, JSON.stringify([...entries.values()], null, 2))
console.log(`${results.length - failed}/${results.length} exported and verified; list: ${index}`)
process.exit(failed ? 1 : 0)
