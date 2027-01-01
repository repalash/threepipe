import {Box3, BufferAttribute, BufferGeometry, type Camera, Color, Float32BufferAttribute, IcosahedronGeometry, InstancedMesh, type LOD, type Material, Matrix4, Mesh, Object3D, type PhysicalMaterial, Quaternion, Vector3} from 'threepipe'
import {Row} from '../looklab/plants.js'
import {deerShapes, poseDeer} from '../view/units.js'
import type {Kind, Layer, Many, One} from '../field/many.js'
import {bushOf, crownsOf, leaves, rocksOf, treeOf} from './general.js'
import {deerSkins, oreRock} from './older.js'
import {formation} from './formations.js'
import {COARSE, farther} from './afar.js'
import {sketchOf} from './sketch.js'
import type {Table} from './table.js'

// What stands on the land in great numbers: woods, berry bushes, stone, ore; and the deer. All of it is drawn at once (field/many.ts),
// each the simpler the farther off it is: near, every leaf; then fewer and larger ones over a dark crown; far off the crown and a
// few. As a sketch they are paper and ink at any distance.

const SQUARE = 40
/** (a fifth, still simpler, was tried from 720 m on: one saw it in a wood's crowns)
 * metres off, up to which each of the four is drawn, one by one; the shadow of each the same, so that a crown's own shade fits it */
const FAR = [45, 115, 345, Infinity]

interface Part {geometry: BufferGeometry, material: Material}
/** how one shape is drawn: from near to far, and as a sketch */
export interface Look {levels: Part[][], paper?: Part[]}
export interface Still {id: number, look: string, x: number, y: number, z: number, size: number, turn: number}
interface Falls {o: Object3D, along: Vector3, turn: Quaternion, lean: number, speed: number, rests: number, size: number, y: number, high: number}
/** what stands in a square of the map; of a look that cannot be drawn with the others (a sketch): its own meshes */
interface Square {x: number, z: number, all: Still[], /** with what looks it was made, and which of them are sketches */ of: string, apart: InstancedMesh[]}

const keep = (g: BufferGeometry) => { g.userData.disposeOnIdle = false; return g }

/** a geometry moved: its corners as plain numbers first (a model's are packed small, and would be cut off) */
function moved(g: BufferGeometry, m: Matrix4) {
    const out = g.clone()
    for (const k of ['position', 'normal']) { const a = g.attributes[k]; if (a) out.setAttribute(k, new Float32BufferAttribute(Array.from({length: a.count * 3}, (_, i) => a.getComponent(Math.floor(i / 3), i % 3)), 3)) }
    return keep(out.applyMatrix4(m))
}

/** every so many leaves of the far ones (looklab/plants.ts leafy(): two triangles each), so much larger */
type Rows = Record<'p' | 'n' | 'c', Row>
export function thin(g: BufferGeometry, every: number, grow: number): Rows {
    const at = g.attributes.position.array, nn = g.attributes.normal.array, cc = g.attributes.color.array, out: Rows = {p: new Row(), n: new Row(), c: new Row()}
    for (let k = 0; k * 18 < at.length; k += every) for (let q = 0; q < 6; q++) {
        const i = k * 18 + q * 3
        const from = k * 18, wide = (a: number) => at[from + a] + (at[i + a] - at[from + a]) * grow
        out.p.push(wide(0), wide(1), wide(2)); out.n.push(nn[i], nn[i + 1], nn[i + 2]); out.c.push(cc[i], cc[i + 1], cc[i + 2])
    }
    return out
}
const DARK = new Color(0.05, 0.135, 0.03)
/** the dark of a crown behind its leaves, lumpy */
export function heart(out: ReturnType<typeof thin>, [x, y, z, r]: number[], share: number, fine: number, bright = 1) {
    const g = new IcosahedronGeometry(1, fine), p = g.attributes.position
    for (let k = 0; k < p.count; k++) {
        const a = p.getX(k), b = p.getY(k), c = p.getZ(k), q = r * share * (0.92 + 0.12 * Math.sin(a * 4.1 + x * 3) * Math.cos(c * 3.7 + z * 5) + 0.06 * Math.sin(b * 7 + y)), light = bright * (0.75 + 0.5 * Math.max(0, b))
        out.p.push(x + a * q, y + b * q * 0.9, z + c * q)
        out.n.push(a, b, c)
        out.c.push(DARK.r * light, DARK.g * light, DARK.b * light)
    }
    g.dispose()
}
export const mesh = (t: ReturnType<typeof thin>) => { const g = new BufferGeometry(); for (const [k, a] of [['position', t.p], ['normal', t.n], ['color', t.c]] as const) g.setAttribute(k, new BufferAttribute(a.done(), 3)); return keep(g) }

/** the table with another number for which one of many it is */
const other = (t: Table, seed: number) => ({number: (id: string, k: string) => k === 'seed' ? t.number(id, k) + seed : t.number(id, k), choice: (id: string, k: string) => t.choice(id, k), colour: (id: string, k: string) => t.colour(id, k)}) as unknown as Table

/** a tree or a bush, its leaves from near to far */
function grown(o: Object3D, crowns: number[][]): Look {
    let lod: LOD | undefined
    const rest: Part[] = []
    o.traverse(c => { if ((c as LOD).isLOD) lod = c as LOD; else if ((c as Mesh).isMesh && c.parent !== lod) rest.push({geometry: keep((c as Mesh).geometry), material: (c as Mesh).material as Material}) })
    const light = (lod!.levels[1].object as Mesh).geometry, material = leaves() as Material
    const near = keep(light), mid = thin(light, 3, 1.55), far = thin(light, 18, 2.8)
    for (const c of crowns) { heart(mid, c, 0.82, 2); heart(far, c, 0.95, 1, 1.35) }
    return {levels: [[{geometry: near, material}, ...rest], [{geometry: mesh(mid), material}, ...rest], [{geometry: mesh(far), material}, ...rest], [{geometry: mesh(far), material}]]}
}
/** what a thing of the made land looks like: `tree.0` … `ore.2`, or in a way of its own: `stone.ledge.1` (formations.ts) */
export async function lookOf(t: Table, look: string): Promise<Look> {
    const [kind, which, more] = look.split('.'), own = more === undefined ? null : formation(kind, which, Number(more)), shape = Number(more ?? which) || 0
    // (a place in painted rock: the rock is drawn by itself, rocks.ts)
    if (which === 'painted') return {levels: [[], [], [], []], paper: []}
    if (own?.crowns) return grown(own.o, own.crowns)
    const s = other(t, shape * 7)
    if (kind === 'tree') return grown(treeOf(s, 'small-tree'), crownsOf(s, 'small-tree'))
    if (kind === 'berry') { const r = t.number('berry-bush', 'size'); return grown(bushOf(s, 'berry-bush'), [[0, r * 0.62, 0, r * 0.95]]) }
    const o = own ? own.o : kind === 'stone' ? rocksOf(s, 'stone-outcrop') : await oreRock(shape), parts: Part[] = []
    o.updateMatrixWorld(true)
    o.traverse(c => { const m = c as Mesh; if (m.isMesh) parts.push({geometry: moved(m.geometry, m.matrixWorld), material: m.material as Material}) })
    const small = (cell: number) => parts.map(p => ({...p, geometry: farther(p, cell)}))
    return {levels: [parts, parts, parts, small(COARSE.far)]}
}
/** its sketch, from the look itself (the sketches' style is loaded: sketch.ts) */
export function draw(l: Look, green: boolean): Part[] {
    if (!l.paper) {
        const o = new Object3D()
        for (const p of l.levels[0]) o.add(new Mesh(p.geometry, p.material as PhysicalMaterial))
        l.paper = (sketchOf(o, green).children as Mesh[]).map(m => ({geometry: keep(m.geometry), material: m.material as Material}))
    }
    return l.paper
}

const m4 = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), at = new Vector3(), one = new Vector3(), eye = new Vector3()

export class Woods {
    readonly root = new Object3D()
    private _squares = new Map<string, Square>()
    private _of = new Map<number, Square>()
    /** which looks are drawn as sketches */
    private _paper: (look: string) => boolean = () => false
    private _layer: Layer
    private _kinds = new WeakMap<Look, Kind | null>()
    private _names = new WeakMap<Look, number>()
    private _named = 0

    constructor(private _looks: Map<string, Look>, private _many: Many) { this.root.name = 'Woods'; this._layer = _many.layer('Woods') }

    private _kind(l: Look): Kind | null { let k = this._kinds.get(l); if (k === undefined) this._kinds.set(l, k = this._many.waiting(l.levels)); return k }
    /** All of them; a square in which nothing is other stays as it is */
    fill(all: Still[]) {
        const by = new Map<string, Still[]>()
        for (const s of all) { const key = `${Math.floor(s.x / SQUARE)} ${Math.floor(s.z / SQUARE)}`, l = by.get(key); if (l) l.push(s); else by.set(key, [s]) }
        for (const key of [...this._squares.keys()]) if (!by.has(key)) this._build(key, [])
        this._of.clear()
        for (const [key, l] of by) {
            const was = this._squares.get(key)
            if (was && was.of === this._made(l) && was.all.length === l.length && was.all.every((s, i) => { const t = l[i]; return s.x === t.x && s.y === t.y && s.z === t.z && s.size === t.size && s.turn === t.turn && s.look === t.look })) was.all = l; else this._build(key, l)
            const c = this._squares.get(key)!
            for (const s of l) this._of.set(s.id, c)
        }
    }
    /** the crowns of trees about a place, as boxes: nobody looks out of the middle of one */
    crowns(x: number, z: number, r: number, out: {x0: number, y0: number, z0: number, x1: number, y1: number, z1: number}[]) {
        for (const g of this._squares.values()) if (Math.abs(g.x - x) < r + SQUARE && Math.abs(g.z - z) < r + SQUARE) for (const t of g.all) if (Math.abs(t.x - x) < r && Math.abs(t.z - z) < r && t.look.startsWith('tree')) {
            const o = this._looks.get(t.look)
            let b = o && this._boxes.get(o)
            if (o && !b) { b = new Box3(); for (const p of o.levels[1] ?? []) if (p.geometry.userData.leaf) { if (!p.geometry.boundingBox) p.geometry.computeBoundingBox(); b.union(p.geometry.boundingBox!) } this._boxes.set(o, b) }
            if (!b) continue
            // (a crown is round, and thin at its rim: what is thick of it. Under its lowest leaves one stands well)
            if (b.isEmpty()) continue
            const w = Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2 * t.size * 0.66, low = b.min.y + (b.max.y - b.min.y) * 0.38
            out.push({x0: t.x - w, x1: t.x + w, z0: t.z - w, z1: t.z + w, y0: t.y + low * t.size, y1: t.y + b.max.y * t.size * 0.9})
        }
    }
    private _boxes = new WeakMap<Look, Box3>()
    /** with which looks a square is drawn: another one is another name */
    private _made(l: Still[]) {
        const names = new Set<string>()
        for (const {look} of l) { const o = this._looks.get(look)!; let n = this._names.get(o); if (!n) this._names.set(o, n = ++this._named); names.add(n + (this._paper(look) ? 'p' : '')) }
        return [...names].sort().join()
    }
    private _build(key: string, all: Still[]) {
        const was = this._squares.get(key)
        for (const m of was?.apart ?? []) { m.removeFromParent(); m.dispose() }
        if (!all.length) { this._layer.set(key, [], FAR); this._squares.delete(key); return }
        const c: Square = Object.assign(was ?? {} as Square, {x: (Math.floor(all[0].x / SQUARE) + 0.5) * SQUARE, z: (Math.floor(all[0].z / SQUARE) + 0.5) * SQUARE, all, of: this._made(all), apart: []}), with_: One[] = [], apart = new Map<string, Still[]>()
        for (const s of all) {
            const kind = this._paper(s.look) ? null : this._kind(this._looks.get(s.look)!)
            if (kind) with_.push({kind, at: this._place(s).toArray()}); else { const l = apart.get(s.look); if (l) l.push(s); else apart.set(s.look, [s]) }
        }
        this._layer.set(key, with_, FAR)
        for (const [look, l] of apart) {
            const o = this._looks.get(look)!
            for (const p of this._paper(look) ? o.paper ?? [] : o.levels[1]) {
                const m = new InstancedMesh(p.geometry, p.material, l.length)
                m.name = 'Woods ' + look
                l.forEach((s, i) => m.setMatrixAt(i, this._place(s)))
                m.castShadow = m.receiveShadow = true
                Object.assign(m.userData, {__keepShadowDef: true, userSelectable: false, of: l})
                m.computeBoundingSphere()
                this.root.add(m)
                c.apart.push(m)
            }
        }
        this._squares.set(key, c)
    }
    private _place(s: Still) { return m4.compose(at.set(s.x, s.y, s.z), q.setFromAxisAngle(up, s.turn), one.setScalar(s.size)) }
    /** the ground moved there: what stands on it goes with it, at once */
    lift(part: [number, number, number, number], height: (x: number, z: number) => number) {
        const [x0, z0, x1, z1] = part
        this._layer.lift(part, height)
        for (const c of this._squares.values()) {
            if (c.x + SQUARE < x0 || c.x - SQUARE > x1 || c.z + SQUARE < z0 || c.z - SQUARE > z1) continue
            for (const s of c.all) if (s.x >= x0 && s.x <= x1 && s.z >= z0 && s.z <= z1) s.y = height(s.x, s.z)
            for (const m of c.apart) { (m.userData.of as Still[]).forEach((s, i) => m.setMatrixAt(i, this._place(s))); m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere() }
        }
    }
    private _falls: Falls[] = []
    /** one lies: where its crown came down, how long it is */
    fell: (x: number, y: number, z: number, long: number) => void = () => { /* the page's */ }
    /** a tree as it is seen now, by itself, to fall */
    private _fall(s: Still) {
        const l = this._looks.get(s.look)!, o = new Object3D(), way = s.id * 2.399, box = new Box3()
        const far = eye.distanceTo(at.set(s.x, s.y, s.z))
        for (const p of (this._paper(s.look) ? l.paper : l.levels[Math.max(0, FAR.findIndex(f => far < f))]) ?? []) {
            const m = new Mesh(p.geometry, p.material as PhysicalMaterial)
            m.castShadow = m.receiveShadow = true
            m.userData.__keepShadowDef = true
            m.userData.userSelectable = false
            if (!p.geometry.boundingBox) p.geometry.computeBoundingBox()
            box.union(p.geometry.boundingBox!)
            o.add(m)
        }
        o.name = 'Tree that falls'
        o.position.set(s.x, s.y, s.z)
        o.scale.setScalar(s.size)
        this.root.add(o)
        this._falls.push({o, along: new Vector3(Math.cos(way), 0, Math.sin(way)), turn: new Quaternion().setFromAxisAngle(up, s.turn), lean: 0.02, speed: 0.12, rests: 0, size: s.size, y: s.y, high: box.max.y * s.size})
    }
    /** a moment on; whether any falls */
    step(dt: number): boolean {
        for (const f of [...this._falls]) {
            const down = 1.42
            if (!f.rests) {
                // (slowly at first, as it leaves the stump, then all at once; it gives a little where it lands)
                f.speed += Math.sin(f.lean) * 5.2 * dt
                f.lean += f.speed * dt
                if (f.lean >= down) { f.lean = down; if (f.speed > 0.7) { f.speed *= -0.16; this.fell(f.o.position.x - f.along.z * f.high * 0.75, f.y, f.o.position.z + f.along.x * f.high * 0.75, f.high) } else f.rests = 1e-3 }
            } else {
                f.rests += dt
                // it lies a moment, then it is cut up and carried off
                const k = Math.max(0, f.rests - 1.4) / 0.7
                if (k >= 1) { f.o.removeFromParent(); this._falls = this._falls.filter(o => o !== f); continue }
                f.o.scale.setScalar(f.size * (1 - k * k))
            }
            f.o.quaternion.setFromAxisAngle(f.along, f.lean).multiply(f.turn)
        }
        return !!this._falls.length
    }
    /** one of them is gone; a tree falls first, where it is seen */
    remove(id: number, falls = false) {
        const c = this._of.get(id), s = c?.all.find(o => o.id === id)
        if (!c || !s) return
        if (falls && s.look.startsWith('tree')) this._fall(s)
        this._of.delete(id)
        this._build(`${Math.floor(s.x / SQUARE)} ${Math.floor(s.z / SQUARE)}`, c.all.filter(o => o.id !== id))
    }
    /** which are sketches now (each look's own is made: `draw`) */
    drawn(paper: (look: string) => boolean) { this._paper = paper; for (const [key, c] of [...this._squares]) if (c.of !== this._made(c.all)) this._build(key, c.all) }
    /** Each picture: where one looks from, and whether they are there at all */
    update(camera: Camera) { eye.setFromMatrixPosition(camera.matrixWorld); this._layer.on = this.root.visible }
    clear() { for (const key of [...this._squares.keys()]) this._build(key, []); for (const f of this._falls) f.o.removeFromParent(); this._falls = []; this._of.clear() }
    get triangles() { return this._layer.triangles }
}

/** The deer: a few parts each, posed anew each frame (view/units.ts has the animal) */
export class Herd {
    readonly root = new Object3D()
    private _parts = new Map<string, {made: InstancedMesh, paper?: InstancedMesh}>()
    constructor(private _most = 64) {
        this.root.name = 'Deer'
        const {coat, horn} = deerSkins()
        for (const [k, g] of Object.entries(deerShapes())) this._parts.set(k, {made: this._mesh(keep(g), k === 'deer-antler' ? horn : coat, k)})
    }
    private _mesh(g: BufferGeometry, m: Material, part: string) {
        const o = new InstancedMesh(g, m, this._most * (part === 'deer-leg' ? 4 : part === 'deer-antler' ? 2 : 1))
        o.count = 0
        o.frustumCulled = false
        o.castShadow = o.receiveShadow = true
        this.root.add(o)
        return o
    }
    /** `step`: the moment of its walk (null: it stands); `lies`: shot, being cut up: its share left */
    private _posed: {x: number, y: number, z: number, angle: number, step: number | null, graze: boolean, antlers: boolean, parts: [string, Matrix4][]}[] = []
    draw(all: {x: number, y: number, z: number, angle: number, step: number | null, graze: boolean, antlers: boolean, lies: number | null}[], paper: boolean) {
        const count = new Map<string, number>()
        for (const [k, p] of this._parts) if (paper && !p.paper) { const s = sketchOf(new Mesh(p.made.geometry, p.made.material as PhysicalMaterial), false).children[0] as Mesh; p.paper = this._mesh(keep(s.geometry), s.material as Material, k) }
        const put = (k: string, m: Matrix4) => { const p = this._parts.get(k)!, o = paper ? p.paper! : p.made, n = count.get(k) ?? 0; if (n < o.instanceMatrix.count) { o.setMatrixAt(n, m); count.set(k, n + 1) } }
        for (const [k, d] of all.entries()) {
            if (d.lies !== null) { const s = 0.6 + 0.4 * d.lies; put('deer-body', new Matrix4().compose(new Vector3(d.x, d.y + 0.2, d.z), new Quaternion().setFromAxisAngle(up, d.angle).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2)), new Vector3(s, s, s))); continue }
            // (most of them stand and graze: one is posed anew when it does something else)
            let w = this._posed[k]
            if (!w || w.x !== d.x || w.y !== d.y || w.z !== d.z || w.angle !== d.angle || w.step !== d.step || w.graze !== d.graze || w.antlers !== d.antlers) {
                w = this._posed[k] = {x: d.x, y: d.y, z: d.z, angle: d.angle, step: d.step, graze: d.graze, antlers: d.antlers, parts: []}
                poseDeer((part, m) => w.parts.push([part, m]), new Matrix4().makeRotationY(d.angle).setPosition(d.x, d.y, d.z), d.step, d.graze, d.antlers)
            }
            for (const [part, m] of w.parts) put(part, m)
        }
        for (const [k, p] of this._parts) for (const o of [p.made, p.paper]) if (o) { o.count = o === (paper ? p.paper : p.made) ? count.get(k) ?? 0 : 0; o.visible = o.count > 0; o.instanceMatrix.needsUpdate = true }
    }
}
