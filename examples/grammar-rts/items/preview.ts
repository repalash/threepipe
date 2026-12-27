import {Box3, CylinderGeometry, DoubleSide, type IMaterial, IcosahedronGeometry, Mesh, Object3D, PhysicalMaterial, PlaneGeometry, Vector3} from 'threepipe'
import {cottage, GARDEN, gardenPiece, sceneMaterial} from '../board/garden.js'
import {swatch} from '../board/parts.js'
import {blossom, bush, random, Tris, tuft} from '../looklab/plants.js'
import {board, flag} from '../looklab/scene.js'
import {dressMaterial, KIND, type Surface} from '../looklab/style.js'
import {POND_AT, SAND_AT} from '../field/land.js'
import type {Item, Table} from './table.js'
import {berry, berryBush, boulder, cottage as kitCottage, flag as playerFlag, GROVE, outcrop, townHall, townPart} from './town.js'

// An item to look at, standing in the field: what is built shows as the field itself, from as near as it needs; what is
// still the cottage scene's is taken from there. Small things are shown larger, and say so.

export interface Shown {
    object?: Object3D
    /** metres from it */
    far: number
    /** a round without grass for it to stand in */
    clear?: number
    /** the grass away, the ground bare */
    bare?: boolean
    /** where on the land */
    at?: [number, number]
    /** the camera's turn and tilt, degrees */
    turn?: number
    tilt?: number
    note?: string
}

/** the field itself, from how near */
const FIELD: Record<string, Shown> = {
    'grass-blade-shape': {far: 2.2}, 'grass-colour': {far: 16}, 'grass-blades': {far: 7}, 'grass-soil': {far: 9, bare: true}, 'field': {far: 42, at: SAND_AT, tilt: 32}, 'world': {far: 105, at: [27, 15], tilt: 32}, 'game-rules': {far: 96, at: [27, 17], tilt: 34}, 'game-interface': {far: 96, at: [27, 17], tilt: 34}, 'camera-view': {far: 37}, 'gablecrown': {far: 96, at: [27, 17], tilt: 34},
    'pond': {far: 40, at: POND_AT}, 'water': {far: 24, at: POND_AT},
    'sand-soil': {far: 34, at: SAND_AT}, 'sand-grains': {far: 15, at: SAND_AT}, 'sand-grain-shape': {far: 8, at: SAND_AT}, 'sand-grain-colour': {far: 8, at: SAND_AT}, 'soil-border': {far: 22, at: [SAND_AT[0] - 4, SAND_AT[1] - 3]},
    'smooth-edge': {far: 70, at: [-40, 40], tilt: 20}, 'bank-edge': {far: 26, at: [-6, -30], turn: 195, tilt: 24}, 'step-edge': {far: 24, at: [53, 30], tilt: 28}, 'bare-soil': {far: 9, at: [53, 30], tilt: 28}, 'ground-cell': {far: 40, at: [62, 34]}, 'ground': {far: 90, at: [50, 36], bare: true}, 'map-shape': {far: 185, at: [0, 0]},
}

/** where in the field a setting of a part of it is seen: by `item.setting`, or for all of an item's. (Two show nothing in an
 * empty field, with no shadow in it and nothing to light from below.) */
const SPOTS: Record<string, Shown> = {
    'map-shape.hill': FIELD['smooth-edge'], 'map-shape.terrace': FIELD['ground-cell'], 'map-shape.hollow': {...FIELD['bank-edge'], far: 60}, 'map-shape.rolling': {far: 150, at: [-60, 0], tilt: 20}, 'map-shape.size': {far: 150, at: [118, 0]},
    'map-shape.sand': FIELD['sand-soil'], 'sand-soil.ripple': FIELD['sand-grains'], 'sand-soil.apart': FIELD['sand-grains'], 'sand-grains': FIELD['sand-grains'], 'sand-grain-shape': FIELD['sand-grain-shape'], 'sand-grain-colour': FIELD['sand-grain-shape'], 'sand-soil': FIELD['sand-soil'], 'soil-border': FIELD['soil-border'], 'ground-cell': FIELD['ground-cell'], 'ground-cell.edge': FIELD['smooth-edge'], 'bank-edge': FIELD['bank-edge'], 'step-edge': FIELD['step-edge'], 'bare-soil': FIELD['step-edge'], 'grass-blade-shape': FIELD['grass-blades'], 'grass-blades': FIELD['grass-blades'], 'grass-soil': {far: 12},
}
export const spot = (key: string): Shown | undefined => SPOTS[key] ?? SPOTS[key.split('.')[0]]

const mats = new Map<string, PhysicalMaterial>()
const mat = (name: string, s: Surface, colour = '#ffffff') => {
    let m = mats.get(name)
    if (!m) {
        mats.set(name, m = new PhysicalMaterial({color: colour, vertexColors: true, side: DoubleSide, roughness: 0.9}))
        m.name = name
        m.userData.disposeOnIdle = false
        dressMaterial(m as unknown as IMaterial, s)
    }
    return m
}
const LEAF = () => mat('Leaf', {kind: KIND.leaf, ref: 0.19}), BLOOM = () => mat('Bloom', {kind: KIND.flower}), WOOD = () => mat('Wood', {kind: KIND.painted, clean: '#bd8a68'}), STONE = () => mat('Paving', {kind: KIND.paving, clean: '#aca2ac'})
const PLAIN = () => mat('Plain', {kind: KIND.painted, clean: '#e9e2da'})
const V = (x: number, y: number, z: number) => new Vector3(x, y, z)
const group = (...o: Object3D[]) => { const g = new Object3D(); g.add(...o); return g }
/** drawn `k` times its size, its middle `y` over the ground */
const larger = (o: Object3D, k: number, y = 0, x = 0) => {
    const m = o as Mesh, p = m.geometry.attributes.position, n = Math.min(p.count, m.geometry.drawRange.count), b = new Box3(), v = new Vector3()
    for (let i = 0; i < n; i++) b.expandByPoint(v.fromBufferAttribute(p, i))
    o.scale.setScalar(k)
    o.position.set(x, y, x).addScaledVector(b.getCenter(v), -k)
    return group(o)
}

let all: Promise<Object3D> | undefined
export const stones = (rows: number, wide: number) => {
    const t = new Tris(), rand = random(4)
    for (let z = 0; z < rows; z++) for (let x = -wide / 2; x < wide / 2 - 0.2;) { const w = Math.min(wide / 2 - x, 0.42 + rand() * 0.36); flag(t, rand, x, (z - rows / 2) * 0.44, w - 0.035, 0.4, 0.08); x += w }
    return t.mesh('Flagstones', STONE())
}

/** a holder for a building there is one of */
const shared = (it: Object3D) => { const o = new Object3D(); o.userData.shares = {it, whole: true}; hold(o); return o }
/** the ones made here, of the scene's own parts */
const MADE: Record<string, (t: Table) => Shown | Promise<Shown>> = {
    'town-centre-base': async t => ({object: await townPart('base', t), far: 40}),
    'town-centre-wall': async t => ({object: await townPart('wall', t), far: 40}),
    'town-centre-window': async t => ({object: await townPart('window', t), far: 40}),
    'town-centre-door': async t => ({object: await townPart('door', t), far: 40}),
    'town-centre-roof': async t => ({object: await townPart('roof', t), far: 40}),
    'town-centre-chimney': async t => ({object: await townPart('chimney', t), far: 40}),
    'town-centre-tower': async t => ({object: await townPart('tower', t), far: 40}),
    'town-centre': async t => ({object: shared(await townHall(t)), far: 62}),
    'cottage': async t => ({object: shared(await kitCottage(t)), far: 34, clear: 3.2}),
    'player-flag': t => ({object: playerFlag(t), far: 18}), 'flag-shape': t => ({object: playerFlag(t), far: 18}),
    'house-slate': async t => { let m: PhysicalMaterial | undefined; (await townHall(t)).traverse(c => { if (((c as Mesh).material as any)?.name === 'slate') m = (c as Mesh).material as PhysicalMaterial }); return {object: swatch(m!), far: 10} },
    'berry-colour': () => ({object: swatch(berry(1).material as PhysicalMaterial), far: 10}), 'boulder-stone': () => ({object: swatch(boulder(1, 1).material as PhysicalMaterial), far: 10}),
    'berry-shape': () => { const b = berry(0.5); b.position.y = 0.5; return {object: group(b), far: 6} }, 'boulder-shape': () => { const b = boulder(1.8, 2); b.position.y = 0.4; return {object: group(b), far: 9} },
    'berry-bush': () => ({object: berryBush(LEAF()), far: 10}), 'stone-outcrop': () => ({object: outcrop(), far: 14}),
    'tree-grove': async t => { const o = new Object3D(), one = (await MADE['small-tree'](t)).object!; GROVE.forEach(([x, z, size, turn], k) => { const c = k ? one.clone() : one; c.position.set(x, 0, z); c.scale.setScalar(size); c.rotation.y = turn; o.add(c) }); return {object: o, far: 40} },
    'leaf-shape': () => { const t = new Tris(); bush(t, new Tris(), random(2), 'round', 0, 0, 0, 0.02); const m = t.mesh('Leaves', LEAF()); m.geometry.setDrawRange(0, 12); return {object: larger(m, 7, 0.6), far: 7, clear: 0.9, note: 'Seven times its size'} },
    'leaf-sprig': () => { const t = new Tris(); bush(t, new Tris(), random(2), 'round', 0, 0, 0, 0.02); const m = t.mesh('Leaves', LEAF()); m.geometry.setDrawRange(0, 60); return {object: larger(m, 4.5, 0.7), far: 8, clear: 0.9, note: 'About five times its size'} },
    'blossom-shape': () => { const t = new Tris(); blossom(t, V(0, 0, 0), V(0.3, 0.6, -0.7).normalize(), 0.06, 0.4); return {object: larger(t.mesh('Blossom', BLOOM()), 6, 0.6, 0.45), far: 8, clear: 1.2, note: 'Six times its size'} },
    'wild-flower': () => { const t = new Tris(), g = new Tris(), r = random(5); for (let i = 0; i < 14; i++) { const x = (r() - 0.5) * 1.1, z = (r() - 0.5) * 1.1, h = 0.18 + r() * 0.16; blossom(t, V(x, h, z), V((r() - 0.5) * 0.7, 1, -r() * 0.7).normalize(), 0.05 + r() * 0.03, r() * 6); tuft(g, r, x, 0, z, h, 6) } return {object: group(t.mesh('Blossom', BLOOM()), g.mesh('Stems', mat('Stems', {kind: KIND.green, ref: 0.17}))), far: 5} },
    'board-shape': () => { const t = new Tris(), r = random(3); board(t, r, V(-0.9, 0.35, 0), V(0.9, 0.42, 0.1), 0.14, 0.06); board(t, r, V(-0.75, 0, 0.1), V(-0.72, 0.8, 0.1), 0.12, 0.12, V(1, 0, 0)); return {object: t.mesh('Boards', WOOD()), far: 7, clear: 1} },
    'paving-slab-shape': () => ({object: larger(stones(1, 0.6), 2.2, 0.1), far: 7, clear: 1.1, note: 'Twice its size'}),
    'river-stone-shape': () => { const g = new IcosahedronGeometry(0.6, 4).scale(1.2, 0.7, 1), p = g.attributes.position; for (let k = 0; k < p.count; k++) { const q = 0.86 + 0.16 * Math.sin(p.getX(k) * 4.7) * Math.cos(p.getZ(k) * 5.1 + 2); p.setXYZ(k, p.getX(k) * q, p.getY(k) * q, p.getZ(k) * q) } g.computeVertexNormals(); return {object: new Mesh(g.translate(0, 0.3, 0), river()), far: 7, clear: 0.7} },
    'grass-tuft': () => { const t = new Tris(), r = random(8); for (let i = 0; i < 3; i++) tuft(t, r, (i - 1) * 0.5, 0, (i % 2) * 0.3, 0.42); return {object: t.mesh('Tufts', mat('Stems', {kind: KIND.green, ref: 0.17})), far: 6, clear: 0.95} },
    'small-tree': () => { const t = new Tris(), r = random(11); for (const [x, y, z, k] of [[-0.4, 2.2, -0.4, 0.95], [0.6, 2.6, 0.1, 0.9], [-0.9, 2.8, 0.6, 0.95], [0, 3.4, 0, 0.9]]) bush(t, new Tris(), r, 'round', x, y, z, k); const trunk = new Mesh(new CylinderGeometry(0.08, 0.15, 3, 9).translate(-0.2, 1.5, 0), trunkMat()); return {object: group(t.mesh('Crown', LEAF()), trunk), far: 20, clear: 0.2} },
    // (the scene's bushes, without what grows about them there)
    'round-bush': () => { const t = new Tris(); bush(t, new Tris(), random(3), 'round', 0, 0, 0, 0.9); return {object: t.mesh('Leaves', LEAF()), far: 10, clear: 1} },
    'tall-bush': () => { const t = new Tris(), f = new Tris(); bush(t, f, random(6), 'tall', 0, 0, 0, 0.5); return {object: group(t.mesh('Leaves', LEAF()), f.mesh('Blossom', BLOOM())), far: 9, clear: 0.7} },
    'flowering-bush': () => { const t = new Tris(), f = new Tris(); bush(t, f, random(4), 'flowering', 0, 0, 0, 0.85); return {object: group(t.mesh('Leaves', LEAF()), f.mesh('Blossom', BLOOM())), far: 10, clear: 1} },
    'stream': () => {
        const water = single('Water', {kind: KIND.water, shore: 24.2}), g = new Object3D(), r = random(9)
        water.color.setRGB(0.03, 0.06, 0.06)
        water.roughness = 0.12
        g.add(new Mesh(new PlaneGeometry(9, 4.6).rotateX(-Math.PI / 2).translate(0, 0.05, 0), water))
        for (let x = -4.1; x < 4.3; x += 0.75 + r() * 0.5) { const k = 0.2 + r() * 0.3, s = new IcosahedronGeometry(1, 3), p = s.attributes.position; for (let q = 0; q < p.count; q++) { const w = 0.86 + 0.16 * Math.sin(p.getX(q) * 2.7 + x) * Math.cos(p.getZ(q) * 3.1 + x * 2); p.setXYZ(q, p.getX(q) * w, p.getY(q) * w, p.getZ(q) * w) } s.computeVertexNormals(); g.add(new Mesh(s.scale(k * 1.2, k * 0.7, k).translate(x, k * 0.25, 2.15 + r() * 0.2), river())) }
        return {object: g, far: 22, clear: 4.4}
    },
    'garden-path': () => ({object: stones(8, 1.12), far: 14, clear: 1.9}),
    'paved-lane': () => ({object: stones(5, 7), far: 22, clear: 3.6}),
}
const single = (name: string, s: Surface) => { const m = mat(name, s); m.vertexColors = false; return m }
const river = () => single('River stone', {kind: KIND.painted, clean: '#a59cb4'}), trunkMat = () => single('Bark', {kind: KIND.painted, clean: '#a07a62'})

/** the cottage is one, wherever it is shown: whoever shows it now takes it */
export function hold(own: Object3D) {
    const s = own.userData.shares as {it: Object3D, whole: boolean} | undefined
    if (!s) return
    for (const c of s.it.children) c.visible = s.whole || !!(c as any).isBatchedMesh
    own.add(s.it)
}

export async function preview(i: Item, t: Table): Promise<Shown> {
    if (FIELD[i.id]) return FIELD[i.id]
    if (i.id === 'sun-light' || i.id === 'sky-light') {
        // the light needs something to fall on
        const ball = new Mesh(new IcosahedronGeometry(0.7, 6).translate(-1, 0.72, 0), single('White', {kind: KIND.plaster, clean: '#f3e6cc'})), post = new Mesh(new CylinderGeometry(0.12, 0.12, 2.4, 20).translate(1, 1.2, 0), PLAIN())
        return {object: group(ball, post), far: 14, note: 'A ball and a post to see it by'}
    }
    const own = await MADE[i.id]?.(t)
    if (own) return own
    const s = i.scene
    if (s?.material) {
        const m = await sceneMaterial(s.material)
        if (m) return {object: swatch(m), far: 10, clear: 1.15}
    }
    if (s?.thing) {
        const [name, cut, w, d, h] = GARDEN.find(g => g[0] === s.thing)!
        return {object: await gardenPiece(name, cut), far: 6 + Math.max(w, d, h) * 2.6, clear: Math.min(w, d) * 0.32}
    }
    if (s?.cottage) {
        const o = await (all ??= cottage()), whole = s.cottage === 'all'
        const holder = new Object3D()
        holder.userData.shares = {it: o, whole}
        hold(holder)
        return {object: holder, far: whole ? 44 : 34, clear: whole ? 6.6 : 3.2}
    }
    return {far: 30, note: i.from === 'none' ? 'Not made yet' : 'No picture of it alone yet'}
}
