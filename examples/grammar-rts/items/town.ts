import {BufferGeometry, CylinderGeometry, Float32BufferAttribute, DoubleSide, IcosahedronGeometry, type IMaterial, Mesh, Object3D, PhysicalMaterial, PlaneGeometry} from 'threepipe'
import {bush, random, Tris} from '../looklab/plants.js'
import {type HallPart, hallParts, house, type HouseLike} from '../looklab/hall.js'
import {dressMaterial, KIND, type Surface} from '../looklab/style.js'
import type {Table} from './table.js'

// What the game starts with beside the people: the town centre with its flag, and what there is to gather.

const mats = new Map<string, PhysicalMaterial>()
const mat = (name: string, s: Surface, vertexColors = false) => {
    let m = mats.get(name)
    if (!m) {
        mats.set(name, m = new PhysicalMaterial({vertexColors, side: DoubleSide, roughness: 0.85}))
        m.name = name
        m.userData.disposeOnIdle = false
        dressMaterial(m as unknown as IMaterial, s)
    }
    return m
}

/** a pole and a cloth in the player's colour, blown to one side */
export function flag(t: Table): Object3D {
    const o = new Object3D(), pole = new Mesh(new CylinderGeometry(0.05, 0.07, 5.2, 10).translate(0, 2.6, 0), mat('Flag pole', {kind: KIND.painted, clean: '#bd8a68'})), top = new Mesh(new IcosahedronGeometry(0.11, 2).translate(0, 5.28, 0), mat('Flag top', {kind: KIND.painted, clean: '#d9b45a'}))
    const g = new PlaneGeometry(1.7, 1.05, 22, 10).translate(0.9, 4.55, 0), p = g.attributes.position
    for (let k = 0; k < p.count; k++) { const x = p.getX(k); p.setZ(k, 0.13 * Math.sin(x * 4.4 + p.getY(k) * 0.9) * Math.min(1, x)); p.setY(k, p.getY(k) - 0.05 * x * x) }
    g.computeVertexNormals()
    const cloth = new PhysicalMaterial({color: t.colour('coat-fabric', 'player'), side: DoubleSide, roughness: 0.9})
    cloth.name = 'Flag cloth'
    o.add(pole, top, new Mesh(g, cloth))
    return o
}

/** what the table says of one of the houses the kit builds */
export const houseLike = (t: Table, id: 'cottage' | 'town-centre'): HouseLike => ({
    family: id === 'cottage' ? 'house' : 'hall', width: t.number(id, 'width'), depth: t.number(id, 'depth'), floors: t.number(id, 'floors'), height: t.number(id, 'height'), rise: t.number(id, 'rise'),
    wealth: t.number(id, 'wealth'), age: t.number(id, 'age'), condition: t.choice(id, 'condition'), progress: t.number(id, 'progress'), seed: t.number(id, 'seed'),
})
/** the last few built of each, by what they were built by: no need to build one twice */
const built = new Map<string, Promise<Object3D>>()
function build(t: Table, id: 'cottage' | 'town-centre'): Promise<Object3D> {
    const like = houseLike(t, id), key = JSON.stringify(like)
    let o = built.get(key)
    if (!o) {
        built.set(key, o = house(like))
        o.catch(() => built.delete(key))
        if (built.size > 6) { const [old, was] = built.entries().next().value!; built.delete(old); void was.then((h: Object3D) => { if (!h.parent) h.traverse((c: Object3D) => { if ((c as any).isBatchedMesh) (c as any).dispose(); else (c as Mesh).geometry?.dispose() }) }) }
    }
    return o
}
export const cottage = (t: Table) => build(t, 'cottage')
/** the hall, one for all who show it (preview.ts `hold`); its flag before the door */
export async function townHall(t: Table): Promise<Object3D> {
    const o = await build(t, 'town-centre')
    if (!o.userData.flag) { const f = flag(t); f.position.set(Math.min(4.6, t.number('town-centre', 'width') / 2 - 1.5), 0, -t.number('town-centre', 'depth') / 2 - 2.5); o.userData.flag = f; o.add(f) }
    return o
}
let parts: {key: string, of: ReturnType<typeof hallParts>} | undefined
/** one part of it by itself; of windows and chimneys, one */
export async function townPart(k: HallPart, t: Table): Promise<Object3D> {
    const like = houseLike(t, 'town-centre'), key = JSON.stringify(like)
    if (parts?.key !== key) parts = {key, of: hallParts(await townHall(t), like)}
    const o = parts.of[k === 'window' ? 'oneWindow' : k].clone()
    if (k !== 'chimney') return o
    const out = new Object3D()
    o.children.forEach(c => {
        const m = c as Mesh, p = m.geometry.attributes.position, ix: number[] = []
        for (let i = 0; i < p.count; i += 3) if (p.getX(i) > 0) ix.push(i, i + 1, i + 2)
        if (!ix.length) return
        const g = m.geometry.clone()
        g.setIndex(ix)
        out.add(new Mesh(g.toNonIndexed(), m.material))
    })
    return out
}

/** many meshes of one material as one: drawn at once */
function joined(of: Mesh[]): Mesh {
    const p: number[] = [], n: number[] = []
    for (const m of of) {
        m.updateMatrix()
        const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix)
        p.push(...g.attributes.position.array as Float32Array)
        n.push(...g.attributes.normal.array as Float32Array)
        g.dispose()
        m.geometry.dispose()
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(p, 3))
    g.setAttribute('normal', new Float32BufferAttribute(n, 3))
    return new Mesh(g, of[0].material)
}

/** a round bush with berries all over it */
export function berryBush(leaves: PhysicalMaterial, seed = 3): Object3D {
    const o = new Object3D(), t = new Tris(), r = random(seed)
    bush(t, new Tris(), random(seed + 1), 'round', 0, 0, 0, 0.85)
    o.add(t.mesh('Leaves', leaves))
    const berries: Mesh[] = []
    for (let k = 0; k < 46; k++) {
        const a = r() * 6.283, u = 0.15 + r() * 0.8, d = Math.sqrt(1 - (u - 0.25) ** 2) * 0.9
        const b = berry(0.052 + r() * 0.026, 1)
        b.position.set(Math.cos(a) * d, 0.12 + u * 0.95, Math.sin(a) * d)
        berries.push(b)
    }
    o.add(joined(berries))
    return o
}
export const berry = (size: number, fine = 3) => new Mesh(new IcosahedronGeometry(size, fine), mat('Berries', {kind: KIND.painted, accent: '#e0364f'}))

/** one worn boulder, so wide */
export function boulder(size: number, seed: number): Mesh {
    const g = new IcosahedronGeometry(1, 4), p = g.attributes.position, r = random(seed), a = r() * 9, b = r() * 9
    for (let k = 0; k < p.count; k++) {
        const x = p.getX(k), y = p.getY(k), z = p.getZ(k), q = 0.84 + 0.13 * Math.sin(x * 2.9 + a) * Math.cos(z * 2.6 + b) + 0.07 * Math.sin(y * 5 + x * 3 + a)
        // (broken faces: flat where it is pushed in)
        p.setXYZ(k, Math.max(-0.82, Math.min(0.84, x * q)), Math.max(-0.5, y * q), Math.max(-0.8, Math.min(0.78, z * q)))
    }
    g.computeVertexNormals()
    return new Mesh(g.scale(size * 0.62, size * 0.56, size * 0.55), mat('Boulders', {kind: KIND.painted, clean: '#aaa4b8'}))
}
export function outcrop(): Object3D {
    const o = new Object3D(), all: Mesh[] = []
    for (const [x, z, s, k] of [[0, 0, 1.9, 1], [1.15, 0.35, 1.25, 2], [-1.05, 0.5, 1.35, 3], [0.35, -0.95, 1.05, 4], [-0.65, -0.8, 0.8, 5], [1.5, -0.6, 0.6, 6], [-1.6, -0.35, 0.55, 7]]) { const b = boulder(s, k); b.position.set(x, s * 0.2, z); b.rotation.y = k * 1.7; all.push(b) }
    o.add(joined(all))
    return o
}
/** where the trees of a grove stand about its middle, how large and turned */
export const GROVE: [x: number, z: number, size: number, turn: number][] = [[0, 0, 1.25, 0], [3.4, 1.2, 1.05, 1], [-3.1, 1.6, 1.12, 2], [1.4, 3.9, 0.95, 3], [-1.6, -3.2, 1.08, 4], [2.6, -2.9, 1.2, 5], [-4.9, -1.7, 0.9, 0.5], [5.6, -1.4, 0.94, 2.5], [-1.9, 5, 1.1, 1.6]]
