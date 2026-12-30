import {Box3, BufferGeometry, type Camera, Color, Float32BufferAttribute, IcosahedronGeometry, InstancedMesh, type LOD, type Material, Matrix4, Mesh, Object3D, type PhysicalMaterial, Quaternion, Vector3} from 'threepipe'
import {deerShapes, poseDeer} from '../view/units.js'
import {shownIn, sight} from '../field/squares.js'
import {bushOf, crownsOf, leaves, rocksOf, treeOf} from './general.js'
import {deerSkins, oreRock} from './older.js'
import {formation} from './formations.js'
import {sketchOf} from './sketch.js'
import type {Table} from './table.js'

// What stands on the land in great numbers: woods, berry bushes, stone, ore; and the deer. All alike in a square of the map are
// drawn at once, and the farther off that square is, the simpler: near, every leaf; then fewer and larger ones over a dark
// crown; far off the crown and a few. As a sketch they are paper and ink at any distance.

const SQUARE = 40
/** metres off, up to which each of the three is drawn */
const FAR = [30, 95, 330, Infinity]
/** the two farther ones are drawn in larger groups, so many squares a side: each square by itself was cheap to paint, but hundreds
 * of them took the processor three quarters of a frame */
const WIDE: Record<number, number> = {2: 3, 3: 6}
/** drawn as a sketch: after the four */
const PAPER = 4

interface Part {geometry: BufferGeometry, material: Material}
/** how one shape is drawn: from near to far, and as a sketch */
export interface Look {levels: Part[][], paper?: Part[]}
export interface Still {id: number, look: string, x: number, y: number, z: number, size: number, turn: number}
interface Falls {o: Object3D, along: Vector3, turn: Quaternion, lean: number, speed: number, rests: number, size: number, y: number, high: number}
/** the far trees of one look over some squares, as one */
interface Group {look: string, of: Look, level: number, meshes: InstancedMesh[], squares: Set<Square>}
interface Square {/** its look and where it lies */ key: string, /** where its trees stand */ at: Float32Array, /** the group it is drawn in now */ in?: Group, look: string, /** the look it was made with */ of?: Look, x: number, z: number, all: Still[], meshes: InstancedMesh[][], shown: number, /** in the picture, or near it; how high it lies */ seen: boolean, y: number}

const keep = (g: BufferGeometry) => { g.userData.disposeOnIdle = false; return g }

/** a geometry moved: its corners as plain numbers first (a model's are packed small, and would be cut off) */
function moved(g: BufferGeometry, m: Matrix4) {
    const out = g.clone()
    for (const k of ['position', 'normal']) { const a = g.attributes[k]; if (a) out.setAttribute(k, new Float32BufferAttribute(Array.from({length: a.count * 3}, (_, i) => a.getComponent(Math.floor(i / 3), i % 3)), 3)) }
    return keep(out.applyMatrix4(m))
}

/** every so many leaves of the far ones (looklab/plants.ts leafy(): two triangles each), so much larger */
export function thin(g: BufferGeometry, every: number, grow: number): {p: number[], n: number[], c: number[]} {
    const at = g.attributes.position.array, nn = g.attributes.normal.array, cc = g.attributes.color.array, out = {p: [] as number[], n: [] as number[], c: [] as number[]}
    for (let k = 0; k * 18 < at.length; k += every) for (let q = 0; q < 6; q++) {
        const i = k * 18 + q * 3
        for (let a = 0; a < 3; a++) { out.p.push(at[k * 18 + a] + (at[i + a] - at[k * 18 + a]) * grow); out.n.push(nn[i + a]); out.c.push(cc[i + a]) }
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
export const mesh = (t: ReturnType<typeof thin>) => { const g = new BufferGeometry(); for (const [k, a] of [['position', t.p], ['normal', t.n], ['color', t.c]] as const) g.setAttribute(k, new Float32BufferAttribute(a, 3)); return keep(g) }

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
    return {levels: [parts, parts, parts, parts]}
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
    private _squares: Square[] = []
    private _of = new Map<number, Square>()
    /** which looks are drawn as sketches */
    private _paper: (look: string) => boolean = () => false

    constructor(private _looks: Map<string, Look>) { this.root.name = 'Woods' }

    /** All of them; a square in which nothing is other stays as it is */
    fill(all: Still[]) {
        const by = new Map<string, Square>(), was = new Map(this._squares.map(c => [c.key, c])), make: Square[] = []
        this._squares = []
        this._of.clear()
        for (const s of all) {
            const i = Math.floor(s.x / SQUARE), j = Math.floor(s.z / SQUARE), key = `${s.look} ${i} ${j}`
            let c = by.get(key)
            if (!c) { by.set(key, c = {key, at: new Float32Array(0), look: s.look, x: (i + 0.5) * SQUARE, z: (j + 0.5) * SQUARE, all: [], meshes: [], shown: -1, seen: true, y: s.y}); this._squares.push(c) }
            c.all.push(s)
        }
        for (const [k, c] of this._squares.entries()) {
            const o = was.get(c.key)
            if (o && o.of === this._looks.get(c.look) && o.all.length === c.all.length && o.all.every((s, i) => { const t = c.all[i]; return s.x === t.x && s.y === t.y && s.z === t.z && s.size === t.size && s.turn === t.turn })) { o.all = c.all; this._squares[k] = o; was.delete(c.key) } else { if (o) { c.shown = o.shown; c.seen = o.seen } make.push(c) }
        }
        for (const c of was.values()) this._away(c)
        for (const c of this._squares) for (const s of c.all) this._of.set(s.id, c)
        for (const c of make) this._build(c)
    }
    private _away(c: Square) { this._join(c); for (const m of c.meshes.flat()) { m.removeFromParent(); m.dispose() } }
    private _build(c: Square) {
        const l = this._looks.get(c.look)!
        for (const m of c.meshes.flat()) { m.removeFromParent(); m.dispose() }
        const seen = c.shown
        c.of = l
        c.at = new Float32Array(c.all.length * 16)
        c.all.forEach((s, i) => m4.compose(at.set(s.x, s.y, s.z), q.setFromAxisAngle(up, s.turn), one.setScalar(s.size)).toArray(c.at, i * 16))
        c.meshes = [...l.levels, l.paper ?? []].map((parts, k) => (WIDE[k] ? [] : parts).map(p => {
            const m = new InstancedMesh(p.geometry, p.material, c.all.length)
            m.name = 'Woods ' + c.look
            m.instanceMatrix.array.set(c.at)
            m.castShadow = m.receiveShadow = true
            m.userData.__keepShadowDef = true
            m.userData.userSelectable = false
            m.computeBoundingSphere()
            shownIn(this.root, m, k === seen && c.seen)
            return m
        }))
        if (c.in || WIDE[seen]) this._join(c, c.seen || seen > 2 ? seen : -1)
    }
    /** the ground moved there: what stands on it goes with it, at once */
    lift([x0, z0, x1, z1]: [number, number, number, number], height: (x: number, z: number) => number) {
        for (const c of this._squares) {
            if (c.x + SQUARE < x0 || c.x - SQUARE > x1 || c.z + SQUARE < z0 || c.z - SQUARE > z1) continue
            let some = false
            c.all.forEach((s, i) => { if (s.x < x0 || s.x > x1 || s.z < z0 || s.z > z1) return; const y = s.y = height(s.x, s.z); c.at[i * 16 + 13] = y; for (const l of c.meshes) for (const m of l) m.instanceMatrix.array[i * 16 + 13] = y; some = true })
            if (!some) continue
            for (const l of c.meshes) for (const m of l) { m.instanceMatrix.needsUpdate = true; if (m.boundingSphere) m.boundingSphere.radius = Math.max(m.boundingSphere.radius, SQUARE + 40) }
            if (c.in) this._stale.add(c.in)
        }
    }
    private _falls: Falls[] = []
    /** one lies: where its crown came down, how long it is */
    fell: (x: number, y: number, z: number, long: number) => void = () => { /* the page's */ }
    /** a tree as it is seen now, by itself, to fall */
    private _fall(c: Square, s: Still) {
        const l = this._looks.get(c.look)!, o = new Object3D(), way = s.id * 2.399, box = new Box3()
        for (const p of (c.shown === PAPER ? l.paper : l.levels[c.shown]) ?? []) {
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
        const c = this._of.get(id)
        if (!c) return
        if (falls && c.look.startsWith('tree') && c.shown >= 0) this._fall(c, c.all.find(s => s.id === id)!)
        this._of.delete(id)
        c.all = c.all.filter(s => s.id !== id)
        if (c.all.length) this._build(c)
        else { this._away(c); this._squares = this._squares.filter(o => o !== c) }
    }
    /** which are sketches now (each look's own is made: `draw`) */
    drawn(paper: (look: string) => boolean) { this._paper = paper; for (const c of this._squares) { if (c.meshes[PAPER].length === 0 && paper(c.look)) this._build(c); c.shown = -1 } }
    private _groups = new Map<string, Group>()
    private _stale = new Set<Group>()
    /** a square is drawn at this level now: in the group it belongs to (none: by itself, or no more) */
    private _join(c: Square, level = -1) {
        if (c.in) { c.in.squares.delete(c); this._stale.add(c.in); c.in = undefined }
        const n = WIDE[level], of = this._looks.get(c.look)
        if (!n || !of) return
        const key = `${c.look} ${level} ${Math.floor(c.x / SQUARE / n)} ${Math.floor(c.z / SQUARE / n)}`
        let g = this._groups.get(key)
        if (g && g.of !== of) { this._drop(g); for (const o of g.squares) o.in = undefined; g = undefined }
        if (!g) this._groups.set(key, g = {look: c.look, of, level, meshes: [], squares: new Set()})
        g.squares.add(c)
        c.in = g
        this._stale.add(g)
    }
    private _drop(g: Group) { for (const m of g.meshes) { m.removeFromParent(); m.dispose() } g.meshes = []; this._stale.delete(g) }
    /** the groups in which something changed, put together again */
    private _regroup(): boolean {
        if (!this._stale.size) return false
        for (const g of this._stale) {
            let n = 0
            for (const c of g.squares) n += c.all.length
            if (!g.meshes.length || g.meshes[0].instanceMatrix.count < n) {
                this._drop(g)
                if (n) g.meshes = g.of.levels[g.level].map(p => {
                    const m = new InstancedMesh(p.geometry, p.material, Math.ceil(n * 1.4) + 8)
                    m.name = 'Far woods ' + g.look
                    m.castShadow = m.receiveShadow = true
                    m.userData.__keepShadowDef = true
                    m.userData.userSelectable = false
                    return m
                })
            }
            for (const m of g.meshes) {
                let k = 0
                for (const c of g.squares) { m.instanceMatrix.array.set(c.at, k); k += c.at.length }
                m.count = n
                m.instanceMatrix.needsUpdate = true
                if (n) m.computeBoundingSphere()
                shownIn(this.root, m, n > 0)
            }
        }
        this._stale.clear()
        return true
    }
    /** Each frame: how each square is drawn, by how far off it is. Whether anything changed */
    update(camera: Camera): boolean {
        eye.setFromMatrixPosition(camera.matrixWorld)
        const seen = sight(camera)
        let changed = false
        for (const c of this._squares) {
            const now = seen(c.x, c.y + 5, c.z, SQUARE * 0.71 + 8)
            const far = Math.max(0, Math.hypot(eye.x - c.x, eye.y, eye.z - c.z) - SQUARE * 0.7), was = c.shown
            let k = this._paper(c.look) ? PAPER : FAR.findIndex(f => far < f)
            // (it does not go to and fro at the border)
            if (k !== was && was >= 0 && was < PAPER && k < PAPER && Math.abs(far - FAR[Math.min(k, was)]) < 3) k = was
            if (k === was && now === c.seen) continue
            // (the nearer of the two still has many leaves: only squares in the picture are in its groups)
            const joins = WIDE[k] && (now || k > 2) ? k : -1
            if (joins !== (c.in?.level ?? -1)) this._join(c, joins)
            c.shown = k
            c.seen = now
            c.meshes.forEach((l, n) => { for (const m of l) shownIn(this.root, m, now && n === k) })
            changed = true
        }
        return this._regroup() || changed
    }
    clear() { for (const g of this._groups.values()) this._drop(g); this._groups.clear(); for (const f of this._falls) f.o.removeFromParent(); this._falls = []; for (const c of this._squares) for (const m of c.meshes.flat()) { m.removeFromParent(); m.dispose() } this._squares = []; this._of.clear() }
    get triangles() { let n = 0; for (const c of this._squares) if (c.seen && c.shown >= 0) for (const m of c.meshes[c.shown]) n += (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3 * m.count; for (const g of this._groups.values()) for (const m of g.meshes) if (m.parent) n += (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3 * m.count; return n }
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
    draw(all: {x: number, y: number, z: number, angle: number, step: number | null, graze: boolean, antlers: boolean, lies: number | null}[], paper: boolean) {
        const count = new Map<string, number>()
        for (const [k, p] of this._parts) if (paper && !p.paper) { const s = sketchOf(new Mesh(p.made.geometry, p.made.material as PhysicalMaterial), false).children[0] as Mesh; p.paper = this._mesh(keep(s.geometry), s.material as Material, k) }
        const put = (k: string, m: Matrix4) => { const p = this._parts.get(k)!, o = paper ? p.paper! : p.made, n = count.get(k) ?? 0; if (n < o.instanceMatrix.count) { o.setMatrixAt(n, m); count.set(k, n + 1) } }
        for (const d of all) {
            if (d.lies !== null) { const s = 0.6 + 0.4 * d.lies; put('deer-body', new Matrix4().compose(new Vector3(d.x, d.y + 0.2, d.z), new Quaternion().setFromAxisAngle(up, d.angle).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2)), new Vector3(s, s, s))); continue }
            poseDeer(put, new Matrix4().makeRotationY(d.angle).setPosition(d.x, d.y, d.z), d.step, d.graze, d.antlers)
        }
        for (const [k, p] of this._parts) for (const o of [p.made, p.paper]) if (o) { o.count = o === (paper ? p.paper : p.made) ? count.get(k) ?? 0 : 0; o.visible = o.count > 0; o.instanceMatrix.needsUpdate = true }
    }
}
