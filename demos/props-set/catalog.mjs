/**
 * props-set → catalog: the GLBs of run.mjs in the catalog's layout, and a manifest in the shape of the props library's
 * (https://files.threepipe.org/p/ssgi-worlds/props/manifest.json), for scripts/sample-assets (lists/props-set.json).
 *
 *     node demos/props-set/run.mjs <id>            (for every prop first: the GLBs and the check results)
 *     node demos/props-set/catalog.mjs [--out tmp/props-set-catalog] [--base https://files.threepipe.org/p/props-set/]
 *
 * Each GLB is one level of detail, as the props library's: a root node `<name>_lod<n>` with one mesh per material slot
 * (the material named by its slot), moving parts as child nodes at their pivot (rotate the node about `extras.axis`;
 * `extras.limits` in radians), and the collision boxes in the root's extras. The modelling plugin's own extensions
 * (mesh topology, the editor's material extras) are left out: a game does not read them.
 */
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {createRequire} from 'node:module'
import {Builder, SLOTS} from './lib.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const require = createRequire(path.join(root, 'package.json'))
const {NodeIO} = require('@gltf-transform/core')
const {dedup, prune} = require('@gltf-transform/functions')
const args = process.argv.slice(2)
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d }
const out = path.resolve(root, opt('--out', 'tmp/props-set-catalog'))
const base = opt('--base', 'https://files.threepipe.org/p/props-set/')

// catalog name (underscores, as the props library's), label, description and facets (scripts/sample-assets/facets.mjs:
// only values in its vocabulary; it has no plastic or rubber, so those props carry no material facet)
const PROPS = {
    'pallet': {name: 'pallet', label: 'EUR pallet', tags: ['category:decoration', 'setting:harbour', 'setting:urban', 'era:modern', 'palette:warm', 'material:wood'],
        doc: 'A EUR pallet (EPAL 1), 1200 x 800 x 144 mm: five deck boards on three stringer boards, nine blocks and three chamfered bottom boards, nailed; four-way fork entry.'},
    'traffic-cone': {name: 'traffic_cone', label: 'Traffic cone (750 mm)', tags: ['category:street', 'setting:urban', 'era:modern', 'palette:saturated'],
        doc: 'A 750 mm one-piece road cone on a 380 mm square base, hollow, with two retroreflective sleeves.'},
    'bollard': {name: 'bollard', label: 'Steel bollard', tags: ['category:street', 'setting:urban', 'era:modern', 'palette:dark', 'material:metal'],
        doc: 'A steel bollard: a 114.3 mm tube standing 1000 mm above the ground, a welded dome cap and two reflective bands.'},
    'speed-bump': {name: 'speed_bump', label: 'Speed bump (50 mm, modular)', tags: ['category:street', 'setting:urban', 'era:modern', 'palette:saturated'],
        doc: "A modular rubber speed bump, 350 mm across and 50 mm high: four 500 mm sections in black and yellow with cat's eyes, two rounded end caps, coach screws in counterbores."},
    'gas-cylinder': {name: 'gas_cylinder', label: 'Gas cylinder (13 kg propane)', tags: ['category:decoration', 'setting:urban', 'setting:rural', 'era:modern', 'palette:saturated', 'material:metal'],
        doc: 'A 13 kg propane cylinder, 580 mm tall and 315 mm across: a welded body with elliptical heads on a foot ring, a shroud with two hand holes round the valve.'},
    'cardboard-box': {name: 'cardboard_box', label: 'Cardboard box', tags: ['category:decoration', 'setting:urban', 'setting:interior', 'era:modern', 'palette:warm'],
        doc: 'A regular slotted carton (FEFCO 0201), 400 x 300 x 300 mm, single-wall board, the flaps closed and taped.'},
    'road-barrier': {name: 'jersey_barrier', label: 'Jersey barrier (precast concrete)', tags: ['category:street', 'setting:urban', 'era:modern', 'palette:neutral', 'material:concrete'],
        doc: 'A New Jersey precast concrete barrier, 813 mm tall and 3048 mm long, in the FHWA safety shape; fork slots, lifting loops and pin-and-loop ends, so segments placed every 3048 mm join.'},
    'guard-rail': {name: 'guard_rail', label: 'W-beam guard rail (one bay)', tags: ['category:street', 'setting:urban', 'setting:rural', 'era:modern', 'palette:neutral', 'material:metal', 'material:wood'],
        doc: 'One 3810 mm bay of W-beam guard rail (Midwest Guardrail System): the rail at 787 mm on two W6x9 posts with blockouts, bolted and spliced; bays tile end to end.'},
    'wheelie-bin': {name: 'wheelie_bin', label: 'Wheelie bin (240 L)', tags: ['category:street', 'setting:urban', 'era:modern', 'palette:dark'],
        doc: 'A 240 litre two-wheeled bin (EN 840), 1066 mm tall: a tapered body with a lifting comb, a hinged lid, a handle, two 200 mm wheels.'},
    'dumpster': {name: 'dumpster', label: 'Dumpster (4 yard, front-load)', tags: ['category:street', 'setting:urban', 'era:modern', 'palette:dark', 'material:metal'],
        doc: 'A 4 yard front-load dumpster, 1981 mm wide, 46 in high at the front and 56 in at the back: a steel body on skids with fork pockets and two hinged plastic lids.'},
    'shipping-container': {name: 'shipping_container', label: 'Shipping container (20 ft)', tags: ['category:structure', 'setting:harbour', 'setting:urban', 'era:modern', 'palette:saturated', 'material:metal'],
        doc: 'A 20 ft dry container (ISO 668 1CC), 6058 x 2438 x 2591 mm: corrugated walls, eight corner fittings, and two doors with locking bars that open.'},
    'suitcase': {name: 'suitcase', label: 'Suitcase (cabin, hard shell)', tags: ['category:decoration', 'setting:urban', 'setting:interior', 'era:modern', 'palette:cool'],
        doc: 'A hard-shell cabin suitcase, 550 x 400 x 200 mm with wheels and handles: two shells on a zip, four spinner wheels, a telescopic grip and a carry handle.'},
}

const io = new NodeIO()
const r6 = v => +(+v).toFixed(6)
const items = []
for (const [id, p] of Object.entries(PROPS)) {
    const mod = await import(pathToFileURL(path.join(here, id, `${id}.mjs`)).href)
    const lods = mod.meta.lods ?? [0, 1, 2]
    const src = path.join(root, 'tmp/props-set', id)
    const builders = lods.map(lod => { const b = new Builder(lod, {}); b.colors = mod.meta.colors ?? {}; mod.build(b); return b })
    const result = lod => JSON.parse(fs.readFileSync(path.join(src, `result-lod${lod}.json`), 'utf8'))
    const measures = lod => result(lod).results.filter(x => x.op === 'measure').map(x => x.data)

    // colliders: a box per closed part of the coarsest level (moving parts included, where they are when closed)
    const last = lods[lods.length - 1], bLast = builders[builders.length - 1]
    const lastBounds = measures(last)[0]
    const colliders = lastBounds.filter(o => bLast.checks.closed.includes(o.name)).map(o => ({type: 'box',
        center: o.min.map((v, i) => r6((v + o.max[i]) / 2)), size: o.size.map(r6)}))
    // moving parts: the motion the checks turned (lids, doors), and wheels about their axle
    const moving = new Map()
    for (const b of builders) {
        for (const m of b.checks.motion ?? []) moving.set(m.name, {name: m.name, pivot: m.pivot.map(r6), axis: {x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1]}[m.axis],
            limits: [Math.min(0, ...m.angles), Math.max(0, ...m.angles)].map(a => r6(a * Math.PI / 180)), speed: 0})
        for (const n of b.separate) if (!moving.has(n) && /^wheel/.test(n)) moving.set(n, {name: n, axis: [1, 0, 0], speed: 0})
    }

    const files = [], lodInfo = []
    let bounds
    for (const [k, lod] of lods.entries()) {
        const b = builders[k]
        const doc = await io.read(path.join(src, `${id}-lod${lod}.glb`))
        const scene = doc.getRoot().listScenes()[0]
        const rootNode = doc.createNode(`${p.name}_lod${lod}`)
        const slotOf = new Map([...b.slots].flatMap(([slot, names]) => names.map(n => [n, slot])))
        const mats = []
        for (const n of scene.listChildren()) {
            scene.removeChild(n)
            rootNode.addChild(n)
            const name = n.getName()
            const slot = name.startsWith(`${id}-`) ? name.slice(id.length + 1) : slotOf.get(name)
            const mv = moving.get(name)
            n.setExtras(mv ? {axis: mv.axis, speed: 0, ...mv.limits ? {limits: mv.limits} : {}} : {})
            if (!mv && !b.attached?.has(name)) n.setName(slot)
            for (const prim of n.getMesh()?.listPrimitives() ?? []) { prim.getMaterial()?.setName(slot).setExtras({}); mats.push(slot) }
            n.getMesh()?.setExtras({}).setName(n.getName())
        }
        // parts attached to a moving part go under its node, placed relative to its pivot
        for (const [child, parent] of b.attached ?? []) {
            const cn = rootNode.listChildren().find(n => n.getName() === child), pn = rootNode.listChildren().find(n => n.getName() === parent)
            if (!cn || !pn) continue
            const ct = cn.getTranslation(), pt = pn.getTranslation()
            rootNode.removeChild(cn); pn.addChild(cn)
            cn.setTranslation([ct[0] - pt[0], ct[1] - pt[1], ct[2] - pt[2]]).setExtras({})
        }
        const measured = measures(lod)
        const all = measured[0]
        bounds ??= {min: [0, 1, 2].map(i => r6(Math.min(...all.map(o => o.min[i])))), max: [0, 1, 2].map(i => r6(Math.max(...all.map(o => o.max[i]))))}
        const tris = measured[2].reduce((s, t) => s + t.tris, 0)
        rootNode.setExtras({prop: p.name, lod, seed: 0, params: {}, colliders, profile: null})
        scene.addChild(rootNode)
        // the modelling plugin's extensions: editor data, not for a game
        for (const ext of doc.getRoot().listExtensionsUsed()) ext.dispose()
        // one material per slot (each exported mesh brought its own copy)
        await doc.transform(dedup(), prune())
        const rel = `${p.name}/${p.name}-lod${lod}.glb`
        fs.mkdirSync(path.join(out, 'files', p.name), {recursive: true})
        await io.write(path.join(out, 'files', rel), doc)
        const bytes = fs.statSync(path.join(out, 'files', rel)).size
        files.push({lod, url: base + rel, bytes, triangles: tris})
        lodInfo.push({lod, triangles: tris, materials: [...new Set(mats)]})
    }
    const size = bounds.max.map((v, i) => r6(v - bounds.min[i]))
    const diag = Math.hypot(...size)
    const used = [...new Set(builders[0].slots.keys())]
    items.push({
        kind: 'model', set_name: 'props-set', name: p.name, label: p.label,
        tags: ['procedural', 'prop', ...p.tags],
        url: files[0].url,
        metadata: {recipe: {generator: `demos/props-set/${id}`, version: '1.0.0', params: {}, seed: 0},
            spec: `${base}props-set.spec.md`, checks: `${base}checks/${id}.md`},
        doc: p.doc, params: {},
        slots: Object.fromEntries(used.map(s => [s, {material: s, color: (mod.meta.colors ?? {})[s] ?? SLOTS[s].color}])),
        size, files, lods: lodInfo,
        lodDistances: [r6(Math.max(6, 3 * diag)), r6(Math.max(18, 9 * diag))].slice(0, lods.length - 1),
        colliders, profile: null, moving: [...moving.values()], bounds, anchors: {},
    })
    console.log(p.name, files.map(f => `${f.triangles} tris ${(f.bytes / 1024).toFixed(0)} KB`).join(' | '))
}

const manifest = {
    name: 'threepipe shared props (set 1)', version: '1.0.0', generated: new Date().toISOString(), license: 'CC-BY-4.0',
    note: 'Twelve generic props many game genres need (asset inventory, 2026-12-16), built with the modelling command API on the mesh kernel from demos/props-set (one builder per prop) and sized from standards and makers\' sheets (props-set.spec.md). Each GLB is one level of detail: one mesh per material slot with a plain standard material, moving parts as child nodes at their pivot (extras.axis, extras.limits in rad), collision boxes in the root node extras. No live generator yet: the builders need the modelling plugins, which are not merged.',
    gallery: `${base}props-set-sheet.png`,
    props: items,
}
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 1))
console.log(`${items.length} props → ${path.join(out, 'manifest.json')}`)
