import {BufferGeometry, CylinderGeometry, Float32BufferAttribute, DoubleSide, IcosahedronGeometry, type IMaterial, Mesh, Object3D, PhysicalMaterial, PlaneGeometry, Vector3} from 'threepipe'
import {block} from '../field/block.js'
import {bush, leafy, random, Tris} from '../looklab/plants.js'
import {board, flag as slab} from '../looklab/scene.js'
import {dressMaterial, KIND, type Surface} from '../looklab/style.js'
import type {Table} from './table.js'

// The general things: each a function of its settings, that can become many things. A variant (items.json: `of`, `set`) is one
// of these with its own numbers and its own name: a cottage and a town centre are both a timber building. `id` is the general
// thing itself or a variant of it: the table gives either's numbers.

const mats = new Map<string, PhysicalMaterial>()
export const paint = (name: string, s: Surface, vertexColors = false) => {
    let m = mats.get(name)
    if (!m) {
        mats.set(name, m = new PhysicalMaterial({vertexColors, side: DoubleSide, roughness: 0.88}))
        m.name = name
        m.userData.disposeOnIdle = false
        dressMaterial(m as unknown as IMaterial, s)
    }
    return m
}
export const leaves = () => paint('Leaf', {kind: KIND.leaf, ref: 0.19}, true), blooms = () => paint('Bloom', {kind: KIND.flower}, true), slabs = () => paint('Paving', {kind: KIND.paving, clean: '#aca2ac'}, true), bark = () => paint('Bark', {kind: KIND.painted, clean: '#a07a62'})
export const group = (...o: Object3D[]) => { const g = new Object3D(); g.add(...o.filter(c => !(c as Mesh).isMesh || (c as Mesh).geometry.attributes.position.count > 0)); return g }

/** many meshes of one material as one: drawn at once */
export function joined(of: Mesh[]): Mesh {
    const p: number[] = [], n: number[] = [], c: number[] = []
    for (const m of of) {
        m.updateMatrix()
        const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix)
        p.push(...g.attributes.position.array as Float32Array)
        n.push(...g.attributes.normal.array as Float32Array)
        if (g.attributes.color) c.push(...g.attributes.color.array as Float32Array)
        g.dispose()
        m.geometry.dispose()
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(p, 3))
    g.setAttribute('normal', new Float32BufferAttribute(n, 3))
    if (c.length) g.setAttribute('color', new Float32BufferAttribute(c, 3))
    return new Mesh(g, of[0].material)
}

export const berry = (size: number, fine = 3) => new Mesh(new IcosahedronGeometry(size, fine), paint('Berries', {kind: KIND.painted, accent: '#e0364f'}))

/** the rock of a boulder: painted as a cliff's is (looklab/style.ts), in the colour of the item *Boulder stone* */
export const rock = (t?: Table) => { const m = paint('Boulders', {kind: KIND.rock}, true); m.color.set(t?.colour('boulder-stone', 'colour') ?? '#b9b0b4'); return m }
/** one boulder, so wide: a block of a cliff, come down (field/block.ts) */
export function boulder(size: number, seed: number, t?: Table): Mesh {
    const r = random(seed * 7 + 3)
    return new Mesh(block(401 + seed * 17).scale(size * (0.98 + r() * 0.3), size * (0.78 + r() * 0.26), size * (0.86 + r() * 0.24)), rock(t))
}
/** bush: round or tall, so large, with so many flowers and berries on it (shares) */
export function bushOf(t: Table, id: string): Object3D {
    const tall = t.choice(id, 'form') === 'tall', size = t.number(id, 'size'), seed = t.number(id, 'seed'), flowers = t.number(id, 'flowers'), berries = t.number(id, 'berries')
    const leaf = new Tris(), all = new Tris(), r = random(seed)
    bush(leaf, all, r, tall ? 'tall' : flowers > 0 ? 'flowering' : 'round', 0, 0, 0, size)
    const o: Object3D[] = [leafy(leaf, 'Leaves', leaves(), undefined, tall ? [] : [[0, size * 0.62, 0, size * 0.95]])]
    if (flowers > 0 && all.triangles) { const m = all.mesh('Blossom', blooms(), false); m.geometry.setDrawRange(0, Math.ceil(m.geometry.attributes.position.count / 3 * flowers) * 3); o.push(m) }
    if (berries > 0) {
        const rb = random(seed + 40), on: Mesh[] = []
        for (let k = 0; k < Math.round(110 * berries * size * size); k++) {
            const a = rb() * 6.283, u = 0.15 + rb() * 0.8, d = Math.sqrt(Math.max(0, 1 - (u - 0.25) ** 2)) * 1.06 * size, b = berry(0.052 + rb() * 0.026, 1)
            b.position.set(Math.cos(a) * d * (tall ? 0.6 : 1), (0.14 + u * 1.12) * size * (tall ? 2 : 1), Math.sin(a) * d * (tall ? 0.6 : 1))
            on.push(b)
        }
        if (on.length) o.push(joined(on))
    }
    return group(...o)
}

/** where a tree's crowns are: each one's foot, and how large it is */
function crownFeet(t: Table, id: string): [x: number, y: number, z: number, size: number][] {
    const height = t.number(id, 'height'), size = t.number(id, 'crown'), k = height / 3, w = size / 0.95, first = [[-0.4, 2.2, -0.4, 0.95], [0.6, 2.6, 0.1, 0.9], [-0.9, 2.8, 0.6, 0.95], [0, 3.4, 0, 0.9]]
    return Array.from({length: t.number(id, 'crowns')}, (_, i) => {
        // (the first four as they always were; more of them in a ring that rises)
        const a = i * 2.4, [x, y, z, q] = first[i] ?? [Math.cos(a) * (1.25 - i * 0.04), 2.5 + (i % 4) * 0.42, Math.sin(a) * (1.25 - i * 0.04), 0.86]
        return [x * w, y * k + (w - 1) * 0.2, z * w, q / 0.95 * size]
    })
}
/** each crown as a ball: its middle and how far it reaches (woods.ts) */
export const crownsOf = (t: Table, id: string) => crownFeet(t, id).map(([x, y, z, s]) => [x, y + s * 0.62, z, s * 0.95])

/** tree: a trunk so high, under so many round crowns so large */
export function treeOf(t: Table, id: string): Object3D {
    const height = t.number(id, 'height'), thick = t.number(id, 'trunk'), r = random(t.number(id, 'seed')), leaf = new Tris()
    for (const [x, y, z, s] of crownFeet(t, id)) bush(leaf, new Tris(), r, 'round', x, y, z, s)
    const trunk = new Mesh(new CylinderGeometry(0.08 * thick, 0.15 * thick, height, 9).translate(0, height / 2, 0), bark())
    return group(leafy(leaf, 'Leaves', leaves(), undefined, crownsOf(t, id)), trunk)
}

/** rock pile: so many boulders, so large, so far apart */
export function rocksOf(t: Table, id: string): Object3D {
    const count = t.number(id, 'count'), size = t.number(id, 'size'), spread = t.number(id, 'spread'), seed = t.number(id, 'seed'), r = random(seed), all: Mesh[] = []
    const first = [[0, 0, 1.9], [1.15, 0.35, 1.25], [-1.05, 0.5, 1.35], [0.35, -0.95, 1.05], [-0.65, -0.8, 0.8], [1.5, -0.6, 0.6], [-1.6, -0.35, 0.55]]
    for (let k = 0; k < count; k++) {
        const a = k * 2.4 + r(), far = 1.3 + Math.sqrt(k) * 0.35, [x, z, s] = first[k] ?? [Math.cos(a) * far, Math.sin(a) * far, 0.45 + r() * 0.5], b = boulder(s * size, k + seed, t)
        b.position.set(x * size * spread, s * size * 0.27, z * size * spread)
        b.rotation.y = (k + 1) * 1.7
        all.push(b)
    }
    return group(joined(all))
}

/** paving: rows of slabs, so long and so wide */
export function pavingOf(t: Table, id: string): Object3D {
    const long = t.number(id, 'long'), wide = t.number(id, 'wide'), size = t.number(id, 'slab'), out = new Tris(), r = random(t.number(id, 'seed')), row = 0.44 * size, rows = Math.max(1, Math.round(long / row))
    for (let z = 0; z < rows; z++) for (let x = -wide / 2; x < wide / 2 - 0.12;) { let w = (0.42 + r() * 0.36) * size; if (wide / 2 - x - w < 0.26 * size) w = wide / 2 - x; slab(out, r, x, (z - rows / 2) * row, w - 0.035, row - 0.04, 0.08); x += w }
    return group(out.mesh('Flagstones', slabs()))
}

/** rail fence: posts so far apart with so many rails; in a line, or round a plot with a gap for the gate */
export function fenceOf(t: Table, id: string, wood: PhysicalMaterial): Object3D {
    const out = new Tris(), r = random(t.number(id, 'seed')), long = t.number(id, 'long'), high = t.number(id, 'height'), rails = t.number(id, 'rails'), gap = t.number(id, 'gap'), V = (x: number, y: number, z: number) => new Vector3(x, y, z)
    const run = (ax: number, az: number, bx: number, bz: number) => {
        const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / gap))
        for (let i = 0; i <= n; i++) {
            const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n, lean = (r() - 0.5) * 0.07
            board(out, r, V(x, -0.1, z), V(x + lean, high * (0.94 + r() * 0.13), z + lean), 0.125, 0.115, V(1, 0, 0.2))
            if (i < n) for (let k = 0; k < rails; k++) { const y = high * (rails === 1 ? 0.7 : 0.39 + 0.35 * k / (rails - 1) * (rails > 2 ? 1.25 : 1)); board(out, r, V(x - (bx - ax) / n * 0.04, y + (r() - 0.5) * 0.09, z - (bz - az) / n * 0.04), V(ax + (bx - ax) * (i + 1.04) / n, y + (r() - 0.5) * 0.09, az + (bz - az) * (i + 1.04) / n), 0.1, 0.055) }
        }
    }
    const h = long / 2
    if (t.choice(id, 'plan') === 'line') run(-h, 0, h, 0)
    else { run(-h, -h, -0.85, -h); run(0.85, -h, h, -h); run(h, -h, h, h); run(h, h, -h, h); run(-h, h, -h, -h) }
    return group(out.mesh('Fence', wood))
}

const cloths = new Map<string, PhysicalMaterial>()
const cloth = (color: string) => { let m = cloths.get(color); if (!m) { cloths.set(color, m = new PhysicalMaterial({color, side: DoubleSide, roughness: 0.9})); m.name = 'Flag cloth'; m.userData.disposeOnIdle = false } return m }
/** flag: a pole so high, a cloth so wide, in the player's colour, blown to one side */
export function flagOf(t: Table, id: string): Object3D {
    const high = t.number(id, 'height'), wide = t.number(id, 'wide'), wind = t.number(id, 'wind'), pole = new Mesh(new CylinderGeometry(0.05, 0.07, high, 10).translate(0, high / 2, 0), paint('Flag pole', {kind: KIND.painted, clean: '#bd8a68'})), top = new Mesh(new IcosahedronGeometry(0.11, 2).translate(0, high + 0.08, 0), paint('Flag top', {kind: KIND.painted, clean: '#d9b45a'}))
    const g = new PlaneGeometry(wide, wide * 0.62, 22, 10).translate(wide / 2 + 0.05, high - wide * 0.31 - 0.12, 0), p = g.attributes.position
    for (let k = 0; k < p.count; k++) { const x = p.getX(k); p.setZ(k, 0.13 * wind * Math.sin(x * 4.4 + p.getY(k) * 0.9) * Math.min(1, x)); p.setY(k, p.getY(k) - 0.05 * x * x / Math.max(0.25, wind)) }
    g.computeVertexNormals()
    return group(pole, top, new Mesh(g, cloth(t.colour('coat-fabric', 'player'))))
}
