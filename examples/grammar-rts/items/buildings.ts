import {type BatchedMesh, Box3, BoxGeometry, BufferAttribute, BufferGeometry, type Camera, InstancedMesh, type LOD, type Material, Matrix4, Mesh, Object3D, PhysicalMaterial, PlaneGeometry, Quaternion, type Ray, UnlitMaterial, Vector3} from 'threepipe'
import type {BuildingType} from '../sim/defs.js'
import {Held} from '../motion/hand.js'
import {Marks} from '../motion/marks.js'
import {Coming, lightsIn} from '../motion/pieces.js'
import {Puffs} from '../motion/puffs.js'
import {type Fit, type House, ITEM_OF} from '../play/match.js'
import {KIND} from '../looklab/style.js'
import {Afar, gathered, gathering, type Home, type How, howFar, simpler} from './afar.js'
import {paint} from './general.js'
import {shadowOf} from '../things/life.js'
import {buildingNow} from './older.js'
import {meets, meetsBox} from './pick.js'
import {sketches, sketchOf} from './sketch.js'
import type {Table} from './table.js'

// The buildings of the town as they stand in the game: each of a kind that looks alike is drawn at once with the others, near in
// every piece, far off its main shapes, all of a square of the land at once (afar.ts); one going up shows the pieces that are up so far; one that is not final is a sketch.
// What a building looks like is asked of its item (older.ts), here nobody knows who made it.

interface Part {geometry: BufferGeometry, material: Material}
/** one piece as the grammar set it: a post, a board, a wall */
export interface Piece extends Part {/** what its grammar calls it */ id: string, matrix: Matrix4, box: Box3, /** when it goes up: 0 with the ground, 1 last */ when: number}
/** what is held where it cannot stand */
export const NOT_HERE = new PhysicalMaterial({color: '#ff8b76', roughness: 1, metalness: 0, transparent: true, opacity: 0.72, depthWrite: true})
NOT_HERE.userData.disposeOnIdle = false
interface Model {/** materials that are kept for it: those nobody else keeps */ kept: Material[], /** its lot was trodden earth, not a lawn; what of the lot it stands on itself (from its middle) */ yard: boolean, foot: [x: number, z: number, wide: number, deep: number], pieces: Piece[], high: number, stages: Map<string, Part[]>, /** as it was made; what puts it up piece by piece, as made and as a sketch */ from: Object3D, coming: Map<string, Coming>, chimney: Vector3 | null, lights: Vector3[]}
/** one that is going up: how far it is seen to be, and how far it is */
interface Site {it: Coming, key: string, k: number, to: number, holder: Object3D}
/** what is drawn of one once it is let go of, until its first stone lies */
const LYING = 0.22
/** how far a building is up, in so many steps */
const STEPS = 6
/** so many that look alike are drawn as one shape in many places, however far they are */
const ALIKE = 4

const v = new Vector3()
const keep = (g: BufferGeometry) => { g.userData.disposeOnIdle = false; return g }

/** Without the slab that its grammar lays over the whole lot: the ground there is the land's own, and can be painted like any. Whether that slab was a work yard */
function bare(o: Object3D): boolean {
    let yard = false, lawn = false
    const is = (m: Material) => { if (/grass/i.test(m.name)) lawn = true; else yard = true }
    o.traverse(c => {
        const m = c as InstancedMesh, ids = m.userData.meshIds as string[] | undefined
        if (!m.isInstancedMesh) { if ((c as Mesh).isMesh && c.name === 'Ground') { c.visible = false; is((c as Mesh).material as Material) } return }
        for (let i = 0; i < m.count; i++) if (ids?.[i] === 'Ground') { m.setMatrixAt(i, new Matrix4().makeScale(0, 0, 0)); is(m.material as Material) }
    })
    return yard && !lawn
}
/** a building taken into its pieces */
/** what a batch draws, piece by piece: each by itself, and where it is (the building kit puts all of a material into one) */
/** where light falls out of it: of a home on its plot, out of the house and not at the plot's edge */
function litBy(o: Object3D) { const all = o.children.filter(c => c.name === 'House' || c.name === 'Barn'); return all.length ? all.flatMap(h => lightsIn(h).map(l => l.applyMatrix4(h.matrix))) : lightsIn(o) }
function unbatched(m: BatchedMesh): [BufferGeometry, Matrix4][] {
    const {_drawInfo: all, _drawRanges: ranges} = m as unknown as {_drawInfo: {visible: boolean, active: boolean, geometryIndex: number}[], _drawRanges: {start: number, count: number}[]}, from = m.geometry, own = new Map<number, BufferGeometry>()
    return all.flatMap((d, k) => {
        if (!d.visible || !d.active) return []
        let g = own.get(d.geometryIndex)
        if (!g) {
            const {start, count} = ranges[d.geometryIndex], at = new Map<number, number>(), index = new Array<number>(count)
            for (let i = 0; i < count; i++) { const p = from.index ? from.index.getX(start + i) : start + i; let n = at.get(p); if (n === undefined) at.set(p, n = at.size); index[i] = n }
            own.set(d.geometryIndex, g = new BufferGeometry())
            for (const [name, a] of Object.entries(from.attributes) as [string, BufferAttribute][]) {
                if (name === 'tangent') continue
                const to = new Float32Array(at.size * a.itemSize)
                for (const [p, n] of at) for (let c = 0; c < a.itemSize; c++) to[n * a.itemSize + c] = a.getComponent(p, c)
                g.setAttribute(name, new BufferAttribute(to, a.itemSize))
            }
            g.setIndex(index)
            g.computeBoundingBox()
        }
        return [[g, m.getMatrixAt(k, new Matrix4())] as [BufferGeometry, Matrix4]]
    })
}
export function pieces(o: Object3D): Model {
    const out: Piece[] = [], whole = new Box3()
    o.updateWorldMatrix(true, true)
    // (from its own middle: the page may have put the same object somewhere to be looked at)
    const back = o.matrixWorld.clone().invert()
    o.traverse(c => {
        const m = c as InstancedMesh
        if (!m.isMesh || !m.visible) return
        // (leaves for near and for far: the first only)
        const levels = (m.parent as LOD | null)?.isLOD ? (m.parent as LOD).levels : null
        if (levels && levels[0].object !== m) return
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox()
        // (a tenth of all its numbers, and our look does without)
        if (m.geometry.attributes.tangent) m.geometry.deleteAttribute('tangent')
        if ((m as unknown as BatchedMesh).isBatchedMesh) { for (const [geometry, matrix] of unbatched(m as unknown as BatchedMesh)) { matrix.premultiply(m.matrixWorld).premultiply(back); const box = geometry.boundingBox!.clone().applyMatrix4(matrix); out.push({id: m.name, geometry, material: m.material as Material, matrix, box, when: 0}); whole.union(box) } return }
        for (let i = 0; i < (m.isInstancedMesh ? m.count : 1); i++) {
            const matrix = new Matrix4()
            if (m.isInstancedMesh) m.getMatrixAt(i, matrix)
            if (matrix.elements[0] === 0 && matrix.elements[5] === 0 && matrix.elements[10] === 0) continue
            matrix.premultiply(m.matrixWorld).premultiply(back)
            const box = m.geometry.boundingBox!.clone().applyMatrix4(matrix)
            out.push({id: (m.userData.meshIds as string[] | undefined)?.[i] ?? m.name, geometry: m.geometry, material: m.material as Material, matrix, box, when: 0})
            whole.union(box)
        }
    })
    // (what stands is drawn by other meshes from near than from afar: a material that is in none of them for a moment would be thrown away,
    // and its shader made again. That held the picture up for a fifth of a second, each time one went away or came near)
    const kept: Material[] = []
    for (const {material: m} of out) if (m.userData.disposeOnIdle !== false) { m.userData.disposeOnIdle = false; kept.push(m) }
    const high = Math.max(0.5, whole.max.y)
    for (const p of out) {
        const s = p.box.getSize(v), flat = p.box.max.y < 0.3, [a, b] = [s.x, s.y, s.z].sort((x, y) => y - x)
        // (the lowest first, and what holds before what fills)
        p.when = flat ? 0 : Math.min(1, 0.04 + Math.max(0, p.box.min.y) / high * 0.82 + (a * b > 1.6 ? 0.16 : 0))
    }
    let chimney: Vector3 | null = null
    for (const p of out) if (/brick|chimney|smoke/i.test(p.material.name) && p.box.max.y > (chimney?.y ?? high * 0.6)) { chimney = p.box.getCenter(new Vector3()); chimney.y = p.box.max.y }
    // (what is as high as a person and no bush: the house itself, not its fence or its garden)
    const stands = new Box3()
    for (const p of out) if (p.box.max.y > 1.9 && !/leaves|leaf|grass|bush|flower|flag|banner|cloth/i.test(p.material.name)) stands.union(p.box)
    if (stands.isEmpty()) stands.copy(whole)
    const mid = stands.getCenter(new Vector3()), size = stands.getSize(new Vector3())
    return {kept, yard: false, foot: [mid.x, mid.z, size.x, size.z], pieces: out, high, stages: new Map(), from: o, coming: new Map(), chimney, lights: litBy(o)}
}

/** pieces of one material as one geometry */
export const joined = (all: Piece[]): Part[] => gathered(all)
const CROPS = /^(crop|ears|grain)/i
/** what of it is large enough to be seen from there */
const LEAST = {light: 0, far: 0.35, off: 0.9}
const seen = (m: Model, all: Piece[], how: 'light' | 'far' | 'off') => all.filter(p => { const [a, b] = p.box.getSize(v).toArray().sort((x, y) => y - x); return a * b > LEAST[how] || p.box.max.y > m.high * 0.8 })
/** how it is drawn by itself for now: as it should be from there if that is made, else as it was till now (its square is being made) */
const asWas = (m: Model, how: How): How => m.stages.has(STEPS + how) ? how : (['far', 'light', 'near'] as const).find(h => m.stages.has(STEPS + h)) ?? how
/** a whole one as it is from there, bit by bit (as `stage` makes it at once) */
function* staging(m: Model, how: How): Generator<void, Part[]> {
    const all: Piece[] = []
    for (const p of how === 'near' ? m.pieces : seen(m, m.pieces, how)) { all.push({...p, geometry: simpler(p.geometry, how)}); yield }
    return yield* gathering(all)
}
/** a part of the pieces drawn as made (`near`), as from afar (afar.ts), or as a sketch (`paper`) */
function stage(m: Model, step: number, how: How | 'paper'): Part[] {
    const key = step + how, was = m.stages.get(key)
    if (was) return was
    const up = step >= STEPS ? m.pieces : m.pieces.filter(p => p.when <= step / STEPS)
    let parts: Part[]
    if (how === 'near') parts = joined(up)
    else if (how !== 'paper') {
        parts = joined(seen(m, up, how).map(p => ({...p, geometry: simpler(p.geometry, how)})))
    } else {
        const o = new Object3D()
        // (grain as a few long rows: a sketch has no ears)
        for (const p of joined([...up.filter(c => !CROPS.test(c.material.name)), ...rows(up.filter(c => CROPS.test(c.material.name)))])) o.add(new Mesh(p.geometry, p.material as PhysicalMaterial))
        parts = (sketchOf(o, false).children as Mesh[]).map(c => ({geometry: keep(c.geometry), material: c.material as Material}))
        for (const c of o.children as Mesh[]) c.geometry.dispose()
    }
    m.stages.set(key, parts)
    return parts
}
const BOX = new BoxGeometry(1, 1, 1)
/** what grows on a field as rows over all of it, of what there is most of, as high as it stands */
function rows(all: Piece[]): Piece[] {
    if (!all.length) return []
    const by = new Map<Material, number>(), whole = new Box3()
    for (const p of all) { by.set(p.material, (by.get(p.material) ?? 0) + 1); whole.union(p.box) }
    const material = [...by].sort((a, b) => b[1] - a[1])[0][0], s = whole.getSize(new Vector3()), c = whole.getCenter(new Vector3()), n = Math.max(2, Math.round(s.x / 1.5))
    return Array.from({length: n}, (_, k) => { const x = whole.min.x + (k + 0.5) * s.x / n, matrix = new Matrix4().compose(new Vector3(x, c.y, c.z), new Quaternion(), new Vector3(s.x / n * 0.62, s.y, s.z)); return {id: 'Row', geometry: BOX, material, matrix, box: whole, when: 1} })
}

interface Group {meshes: InstancedMesh[], by: string, /** whose they are, in the order they are drawn */ ids: number[]}

export class Buildings {
    readonly root = new Object3D()
    private _models = new Map<string, Model | Promise<Model | null> | null>()
    private _groups = new Map<string, Group>()
    private _afar = new Afar()
    /** versions of some that are to be made, bit by bit, and the one that is */
    private _dues = new Map<string, {model: Model, how: How}>()
    private _making: {key: string, model: Model, how: How, go: Generator<void, Part[]>} | null = null
    /** goes on with what is to be made, a few milliseconds a frame; whether something is ready */
    private _make(ms: number): boolean {
        const until = performance.now() + ms
        if (this._making && !this._dues.has(this._making.key)) this._making = null
        if (!this._making) {
            const next = this._dues.entries().next().value
            if (!next) { if (this._afar.waits) return this._afar.step(ms); this._ahead(); return false }
            const [key, {model, how}] = next
            this._making = {key, model, how, go: staging(model, how)}
        }
        const {key, model, how, go} = this._making
        let r = go.next()
        while (!r.done && performance.now() < until) r = go.next()
        if (!r.done) return false
        model.stages.set(STEPS + how, r.value)
        this._dues.delete(key)
        this._making = null
        return true
    }
    /** Nothing waits: the simple shapes of those that stand near, before one looks from afar. Only when the page has nothing else to do
     * between two pictures */
    private _ahead() {
        if (this._idle || typeof requestIdleCallback === 'undefined') return
        const next = [...this._was.values()].map(([, m]) => m).find(m => !this._simple.has(m))
        if (!next) return
        this._idle = true
        requestIdleCallback(time => {
            this._idle = false
            for (const p of next.pieces) { if (time.timeRemaining() < 3) return; simpler(p.geometry, 'far') }
            this._simple.add(next)
            this._warmFar(next)
        })
    }
    private _idle = false
    private _simple = new WeakSet<Model>()
    /** which of them are drawn with their neighbours */
    private _inAfar = new Set<number>()
    private _paper: (item: string) => boolean = () => false
    private _held: Held
    /** those that were let go of: each falls just as it hung there, and is drawn so until what it is now can take its place */
    private _drops = new Map<number, {held: Held, age: number, ready: boolean}>()
    /** which of its kind's looks hangs from the hand: the one that is built */
    seed = Math.floor(Math.random() * 1e6)
    /** what one put there now would look like (play/match.ts) */
    now: (type: BuildingType) => Record<string, number> = () => ({})
    /** what is in the hand has numbers of its own (own-home.ts) */
    own: Record<string, number> | null = null
    /** one that is not drawn for now: its grips are being pulled, and blocks stand in for it */
    without: number | null = null
    /** one that is another now where it stood: it does not fall out of the hand */
    stays(id: number) { this._known?.add(id) }
    /** it is there to be seen, as it is now */
    has(h: House) { const m = this._models.get(this._look(h).key); return !!m && !(m instanceof Promise) }
    private _sites = new Map<number, Site>()
    private _known: Set<number> | null = null
    /** posts and a rope about each lot where something is being built */
    private _ropes = new Map<number, Object3D>()
    private _rope(h: House) {
        if (this._ropes.has(h.id)) return
        // (a wall's: a rope from post to post along it, not a pen about each step)
        const wall = h.type === 'wall' && h.looks, to: [number, number][] = wall ? [...wall.E ? [[h.wide, 0]] : [], ...wall.S ? [[0, h.deep]] : []] as [number, number][] : []
        if (wall && !to.length) { this._ropes.set(h.id, new Object3D()); return }
        const m = new Marks(paint('Marking wood', {kind: KIND.painted, clean: '#e8c894'}), paint('Marking rope', {kind: KIND.painted, clean: '#fff6e0'})), a = h.wide / 2 - 0.15, b = h.deep / 2 - 0.15
        m.set((wall ? to.length > 1 ? [[0, 0], to[0], [0, 0], to[1]] : [[0, 0], to[0], to[0], [0, 0]] : [[-a, -b], [a, -b], [a, b], [-a, b]]).map(([p, q]) => [h.x + p, this._height(h.x + p, h.z + q), h.z + q]), null)
        this.root.add(m.root)
        this._ropes.set(h.id, m.root)
    }
    /** what the hand waits for: made before all others */
    private _first = ''
    /** something that stands there has no model yet (seen anew each time they are drawn) */
    private _waits = false
    private _smokes: {x: number, y: number, z: number, wait: number}[] = []
    readonly dust = new Puffs()
    private _ghostOf = ''
    private _plate = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new UnlitMaterial({color: '#8a6f45', transparent: true, opacity: 0.35, depthWrite: false}) as any)
    /** how many are being made: most of the time each waits for its pictures, so several go side by side */
    private _busy = 0
    /** something is heard there: a stone laid, a building that lands, one taken up (sounds.ts) */
    heard: (id: 'laying-sound' | 'landing-sound' | 'lifting-sound' | 'rustling-sound', x: number, z: number) => void = () => { /* the page's */ }
    private _was = new Map<number, [string, Model]>()
    /** something is there to be drawn that was not */
    changed: () => void = () => { /* the page's */ }

    constructor(private _table: Table, private _height: (x: number, z: number) => number) {
        this.root.name = 'Buildings'
        this._held = new Held(this._height)
        this.root.add(this._held.root, this.dust.mesh, this._afar.root)
    }

    /** how one looks that stands there: its garden makes room for what stands in it (the game says so) */
    looks: (h: House) => Record<string, number> | null = h => h.looks
    private _look(h: Pick<House, 'item' | 'looks' | 'health' | 'seed'> & {colour?: string | null, id?: number}) { return buildingNow(this._table, h.item, (h.id === undefined ? h.looks : this.looks(h as House)) ?? {}, h.health, h.seed, h.colour) }
    /** the model of a look: at once if it is there, else it is made, one after another */
    private _model(key: string, make: () => Promise<Object3D>, spare = false): Model | null {
        const m = this._models.get(key)
        if (m && !(m instanceof Promise)) return m
        // (what hangs from the hand at once; what stands there already, six at a time; what is only made ready, when nobody waits)
        if (m === undefined && (key === this._first || (spare ? !this._busy && !this._waits : this._busy < 6))) {
            if (key === this._first) this._first = ''
            this._busy++
            this._models.set(key, Promise.all([make(), sketches()]).then(([o]) => { const yard = bare(o), of = pieces(o); of.yard = yard; return of }).catch(e => { console.warn('buildings:', key, e); return null }).then(r => { this._models.set(key, r); this._busy--; if (this._held.state === 'held') this._again?.(); this.changed(); return r }))
        }
        return null
    }
    drawn(paper: (item: string) => boolean) { this._paper = paper }
    /** what a building stands on itself, in the land; `yard`: about it the earth is trodden. Null: it is not made yet */
    foot(h: House): {x: number, z: number, wide: number, deep: number, yard: boolean} | null {
        const m = this._was.get(h.id)?.[1]
        if (!m) return null
        const [x, z, wide, deep] = m.foot, turn = h.rot % 2 === 1, a = -h.rot * Math.PI / 2, c = Math.round(Math.cos(a)), s = Math.round(Math.sin(a))
        return {x: h.x + c * x + s * z, z: h.z - s * x + c * z, wide: turn ? deep : wide, deep: turn ? wide : deep, yard: m.yard}
    }
    /** one of them has its shape now: the ground about it can be laid */
    shaped: () => void = () => { /* the page's */ }
    /** made before they are asked for, one after another, so that a site is no empty square */
    async prepare(types: BuildingType[]) {
        for (const type of types) {
            const {key, make} = this._look({item: ITEM_OF[type], looks: this.now(type), health: 1, seed: this.seed})
            while (this._models.get(key) === undefined || this._models.get(key) instanceof Promise) { this._model(key, make, true); await new Promise(r => setTimeout(r, 120)) }
            const m = this._models.get(key)
            if (m && !(m instanceof Promise)) { this.warm(stage(m, STEPS, 'near')); this._warmFar(m) }
        }
    }
    /** Materials not drawn yet: each is drawn once, too small to be seen, some frames apart. The first of a kind held the game up
     * for a fifth of a second: that is when its shader is made and its pictures go to the graphics card. One material has a shader for each
     * way it is drawn: many at once or `alone` (a square from afar), with colours at its corners or without. While the view moves they wait */
    private _cold: (Part & {depth?: Material, alone?: boolean})[] = []
    private _drawn = new Set<string>()
    /** the view does not move */
    rests: () => boolean = () => true
    private _tiny: Mesh[] = []
    private _pause = 0
    warm(parts: Part[], alone = false, /** before the others */ first = false) { for (const p of parts) { const key = [p.material.uuid, alone, ...Object.keys(p.geometry.attributes).sort()].join(); if (this._drawn.has(key)) continue; this._drawn.add(key); if (first) this._cold.unshift({...p, alone}); else this._cold.push({...p, alone}) } }
    /** as a building is drawn from afar: what some of its pieces of a material have, all have there */
    private _warmFar(m: Model) {
        const by = new Map<Material, Map<string, number>>()
        for (const {geometry, material} of m.pieces) { const has = by.get(material) ?? new Map<string, number>(); for (const [k, a] of Object.entries(geometry.attributes)) has.set(k, a.itemSize); by.set(material, has) }
        for (const [material, has] of by) { const geometry = keep(new BufferGeometry()); for (const [k, size] of has) geometry.setAttribute(k, new BufferAttribute(new Float32Array(size * 3).fill(1), size)); geometry.setIndex([0, 1, 2]); for (const alone of [true, false]) this.warm([{geometry, material}], alone) }
    }
    private _warming(eye: Vector3): boolean {
        if (this._pause-- > 0) return !!this._cold.length
        for (const t of this._tiny) { t.removeFromParent(); (t as InstancedMesh).dispose?.() }
        this._tiny = []
        // (what goes up piece by piece is waited for; the rest a few at a time, when nothing is lost by it)
        const waited = !!this._cold[0]?.depth
        if (!this._cold.length) return false
        if (!waited && !this.rests()) return true
        const at = new Matrix4().makeScale(1e-4, 1e-4, 1e-4).setPosition(eye.x, this._height(eye.x, eye.z) - 1, eye.z)
        for (const p of this._cold.splice(0, waited ? 1 : 4)) {
            // (one that goes up piece by piece is a mesh of its own, the others are drawn many at once)
            const one = p.depth || p.alone ? null : new InstancedMesh(p.geometry, p.material as PhysicalMaterial, 1), m = one ?? new Mesh(p.geometry, p.material as PhysicalMaterial)
            if (one) one.setMatrixAt(0, at); else { at.decompose(m.position, m.quaternion, m.scale); if (p.depth) m.customDepthMaterial = p.depth as typeof m.customDepthMaterial }
            m.name = 'Drawn once'
            m.frustumCulled = false
            m.castShadow = m.receiveShadow = true
            m.userData.__keepShadowDef = true
            m.userData.userSelectable = false
            this.root.add(m)
            this._tiny.push(m)
        }
        this._pause = waited ? 5 : 2
        this.stirred()
        return true
    }

    /** one like it that can go up piece by piece */
    private _coming(m: Model, how: 'near' | 'paper'): Coming { return new Coming(this._parts(m, how)) }
    private _parts(m: Model, how: 'near' | 'paper'): Coming {
        let first = m.coming.get(how)
        if (!first) {
            m.coming.set(how, first = new Coming(how === 'near' ? m.from : sketchOf(m.from, false)))
            for (const c of first.root.children as Mesh[]) this._cold.unshift({geometry: c.geometry, material: c.material as Material, depth: c.customDepthMaterial as Material})
        }
        return first
    }
    /** those that come up out of the ground piece by piece, one after another (a wall drawn in the sandbox), and when each begins (seconds) */
    private _rising = new Map<number, number>()
    rise(ids: number[]) { const now = performance.now() / 1000; ids.forEach((id, k) => this._rising.set(id, now + k * 0.07)) }
    /** they are put down finished (the sandbox) */
    whole = false
    private _next = Math.floor(Math.random() * 1e6)
    private _end(id: number) {
        const s = this._sites.get(id)
        if (!s) return
        s.it.dispose()
        s.holder.removeFromParent()
        this._sites.delete(id)
        this._rising.delete(id)
        // (what puts one up is as heavy as the house: kept only while one of its kind is going up)
        const key = s.key.replace(/paper$/, ''), m = this._models.get(key)
        if (m && !(m instanceof Promise) && ![...this._sites.values()].some(o => o.key.replace(/paper$/, '') === key)) { for (const c of m.coming.values()) c.dispose(); m.coming.clear() }
    }
    /** A moment on: what goes up, falls, smokes, hangs from the hand; whether any of it moves */
    step(dt: number, /** where one looks */ at = v.set(0, 0, 0)): boolean {
        const warm = this._warming(at)
        if (this._make(9)) this.changed()
        let moves = this._held.step(dt)
        if (this._no) this._reds()
        for (const [id, d] of [...this._drops]) {
            const still = !d.held.step(dt)
            if (d.held.state === 'stands') d.age += dt
            // (it stands; and one that is still to be built takes itself apart again, down to its first stones)
            if (still && d.age > (this._sites.has(id) ? LYING : 0) && (d.ready || d.age > 5)) {
                d.held.root.removeFromParent()
                this._drops.delete(id)
                const s = this._sites.get(id)
                if (s) s.holder.visible = true
                this.changed()
            }
            moves = true
        }
        for (const [id, s] of this._sites) {
            if (this._drops.has(id)) continue
            if ((this._rising.get(id) ?? 0) > performance.now() / 1000) { moves = true; continue }
            const was = s.k
            s.k += (s.to - s.k) * (1 - Math.exp(-dt * 4)) + (s.to >= 1 ? dt * 0.08 : 0)
            if (Math.abs(s.k - was) < 1e-5) continue
            s.it.at(s.k)
            moves = true
            const c = Math.cos(s.holder.rotation.y), q = Math.sin(s.holder.rotation.y), {x, y, z} = s.holder.position
            const laid = s.it.between(was, s.k)
            if (laid.length) this.heard('laying-sound', x, z)
            for (const l of laid) if (l.wide > 0.25 && Math.random() < 0.3) this.dust.add(x + c * l.x + q * l.z, y + l.y + 0.05, z - q * l.x + c * l.z, 0.08 + Math.min(0.22, l.wide * 0.1), (Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.9, '#f3e6cd', {life: 0.42, vy: 0.3})
            // (it stands: from now on it is drawn with the others)
            if (s.k >= 1) { this._end(id); this.changed() }
        }
        for (const s of this._smokes) if ((s.wait -= dt) < 0) { s.wait = 0.4 + Math.random() * 0.12; this.dust.add(s.x, s.y, s.z, 0.18 + Math.random() * 0.12, 0.35, 0.22, '#eceaf2', {life: 3, vy: 0.75, still: true}) }
        if (moves) this.stirred()
        return this.dust.step(dt) || moves || warm
    }
    /** what casts a shadow moved */
    stirred: () => void = () => { /* the page's */ }

    /** All that stand, as they are now; what is alike in one go */
    draw(houses: House[], camera: Camera) {
        const eye = v.setFromMatrixPosition(camera.matrixWorld).clone(), want = new Map<string, {parts: Part[], at: Matrix4[], ids: number[]}>()
        // (those there when one comes to it stand; one that is new was just put down)
        this._waits = false
        const known = this._known ?? new Set(houses.map(h => h.id)), smokes: Buildings['_smokes'] = [], away = new Map<string, {model: Model, how: How, of: Home}[]>()
        const put = (k: string, parts: () => Part[], id: number, at: Matrix4) => { let w = want.get(k); if (!w) want.set(k, w = {parts: parts(), at: [], ids: []}); w.ids.push(id); w.at.push(at) }
        for (const id of [...this._sites.keys()]) if (!houses.some(h => h.id === id)) this._end(id)
        for (const [id, m] of this._ropes) if (!houses.some(h => h.id === id && (!h.done || !this._was.has(id)))) { m.removeFromParent(); this._ropes.delete(id) }
        for (const h of houses) {
            if (!h.looks) continue
            // (it is made all the same: the blocks go when it can be seen)
            if (h.id === this.without) { const l = this._look(h); if (!this._model(l.key, l.make)) this._waits = true; continue }
            // (it falls at once out of the hand, also when what it will look like is still being made)
            if (!known.has(h.id) && !this._sites.has(h.id) && !this._drops.has(h.id) && !this._rising.has(h.id) && h.type !== 'wall') this._drop(h)
            const falls = this._drops.get(h.id)
            const look = this._look(h.done ? h : {...h, health: 1}), y = this._height(h.x, h.z), now = this._model(look.key, look.make), /* (until its new look is made it keeps the one it had) */ [key, model] = now ? [look.key, now] : this._was.get(h.id) ?? [look.key, null], step = h.done ? STEPS : Math.min(STEPS - 1, Math.floor(h.progress * STEPS)), place = new Matrix4().makeRotationY(-h.rot * Math.PI / 2).setPosition(h.x, y + 0.02, h.z)
            const how = this._paper(h.item) ? 'paper' : howFar(Math.hypot(eye.x - h.x, eye.y - y, eye.z - h.z)), k = model ? `${key} ${step} ${how}` : 'lot'
            if (model && this._was.get(h.id)?.[1] !== model) { this._was.set(h.id, [key, model]); this.shaped() }
            // (posts and a rope where something is being built, or is still being made; that before all others)
            if (falls && model) falls.ready = true
            if ((!h.done || !model) && !falls) this._rope(h)
            if (!model && this._models.get(look.key) !== null) this._waits = true
            if (model && (!h.done || this._sites.has(h.id) || this._rising.has(h.id))) {
                const drawnAs = key + (how === 'paper' ? 'paper' : ''), was = this._sites.get(h.id)
                if (was?.key !== drawnAs) {
                    const holder = new Object3D(), it = this._coming(model, how === 'paper' ? 'paper' : 'near'), at = was?.k ?? (falls ? 1 : !known.has(h.id) || this._rising.has(h.id) ? 0 : h.progress)
                    if (was) this._end(h.id)
                    holder.name = 'Site'
                    holder.position.set(h.x, y, h.z)
                    holder.rotation.y = -h.rot * Math.PI / 2
                    holder.add(it.root)
                    it.at(at)
                    this.root.add(holder)
                    this._sites.set(h.id, {it, key: drawnAs, k: at, to: at, holder})
                    holder.visible = !falls
                }
                // (a first few stones lie at once: one sees where it will be)
                this._sites.get(h.id)!.to = h.done ? 1.001 : 0.05 + h.progress * 0.93
                continue
            }
            if (model?.chimney && h.done && how !== 'paper' && Math.hypot(eye.x - h.x, eye.z - h.z) < 140 && smokes.length < 30) {
                const c = model.chimney.clone().applyMatrix4(place), was = this._smokes.find(o => o.x === c.x && o.z === c.z)
                smokes.push(was ?? {x: c.x, y: c.y, z: c.z, wait: Math.random()})
            }
            // (its look is not made yet: its posts and rope say that it will be there)
            if (falls || !model && !h.done) continue
            if (model && how !== 'paper') { const l = away.get(key), o = {model, how, of: {id: h.id, x: h.x, z: h.z, key, place, ready: model.stages.has(STEPS + how), pieces: (q: 'far' | 'off') => seen(model, model.pieces, q)}}; if (l) l.push(o); else away.set(key, [o]) } else put(k, () => model ? stage(model, step, how) : [{geometry: BOX, material: this._plate.material as unknown as Material}], h.id, model ? place : new Matrix4().makeScale(h.wide, 0.1, h.deep).setPosition(h.x, y + 0.05, h.z))
        }
        // what stands is drawn with its neighbours, or, one that looks like others and one near by, by itself; as it was, till what it is from here is made
        const {drawn, own} = this._afar.draw([...away.values()].filter(l => l.length < ALIKE).flatMap(l => l.map(o => o.of)), camera)
        this._inAfar = drawn
        this._dues.clear()
        for (const l of away.values()) for (const {model, how, of} of l) {
            if ((l.length >= ALIKE || own.has(of.id)) && !of.ready) this._dues.set(of.key + how, {model, how})
            if (drawn.has(of.id)) { for (const q of ['far', 'off'] as const) if (own.has(of.id)) break; else { for (const p of model.stages.get(STEPS + q) ?? []) p.geometry.dispose(); model.stages.delete(STEPS + q) } continue }
            const now = asWas(model, how)
            put(`${of.key} ${STEPS} ${now}`, () => stage(model, STEPS, now), of.id, of.place)
        }
        if (this._empty) { this._empty = false; this._held.drop() }
        this._smokes = smokes
        this._known = new Set(houses.map(h => h.id))
        for (const [k, g] of this._groups) if (!want.has(k)) { for (const m of g.meshes) { m.removeFromParent(); m.dispose() } this._groups.delete(k) }
        for (const [k, w] of want) {
            const by = w.at.map(m => [12, 13, 14, 0, 2].map(i => m.elements[i].toFixed(2)).join()).join('|'), was = this._groups.get(k)
            if (was?.by === by) { was.ids = w.ids; continue }
            for (const m of was?.meshes ?? []) { m.removeFromParent(); m.dispose() }
            this._groups.set(k, {by, ids: w.ids, meshes: w.parts.map(p => {
                const m = new InstancedMesh(p.geometry, p.material, w.at.length)
                m.name = 'Building ' + k
                w.at.forEach((a, i) => m.setMatrixAt(i, a))
                m.castShadow = m.receiveShadow = k !== 'lot'
                const shadow = shadowOf(p.material)
                if (shadow) m.customDepthMaterial = shadow
                m.userData.__keepShadowDef = true
                m.userData.userSelectable = false
                m.computeBoundingSphere()
                this.root.add(m)
                return m
            })})
        }
    }

    /** one was let go of here: it falls, with dust */
    private _drop(h: House) {
        const g = this._held, [x, z] = g.at
        if (this._ghostItem !== h.item || !g.root.children.length || Math.hypot(x - h.x, z - h.z) > 4) return
        const held = new Held(this._height)
        for (const c of g.root.children) held.root.add(c.clone())
        held.as(g)
        held.down(h.x, h.z, () => { this.heard('landing-sound', h.x, h.z); this.dust.ring(h.x, this._height(h.x, h.z), h.z, h.wide, h.deep, 0, 0.8) })
        this.root.add(held.root)
        this._drops.set(h.id, {held, age: 0, ready: false})
        g.drop()
        // (another one is in the hand now)
        this.seed = this._next
        this._next = Math.floor(Math.random() * 1e6)
    }
    private _ghostItem = ''
    /** nothing is held any more: seen until what was let go of falls in its place (else there is nothing for a moment) */
    private _empty = false
    /** whose it will be: in their colour (null: the player's own) */
    colour: string | null = null
    /** the hand as it was last told: what it holds is there now */
    private _again?: () => void
    /** What one is about to build, hanging from the hand over its lot; null: nothing is */
    ghost(type: BuildingType | null, fit?: Fit, rot = 0) {
        const g = this._held
        this._again = type && fit ? () => this.ghost(type, fit, rot) : undefined
        if (!type || !fit) { this._first = ''; if (g.state === 'held') { this._empty = true; this.changed() } return }
        this._empty = false
        const item = ITEM_OF[type], {key, make} = this._look({item, looks: {...this.now(type), ...this.own}, health: 1, seed: this.seed, colour: this.colour}), model = (this._models.has(key) || (this._first = key), this._model(key, make)), how = this._paper(item) ? 'paper' : 'near', of = key + how + !!model
        if (this._ghostOf !== of) {
            this._ghostOf = of
            this._ghostItem = item
            g.root.clear()
            if (model) for (const p of stage(model, STEPS, how)) { const m = new Mesh(p.geometry, p.material as PhysicalMaterial); m.castShadow = true; m.userData.__keepShadowDef = true; m.name = 'Ghost'; g.root.add(m) }
        }
        // (what is needed once it is let go of is made while it hangs there: the pieces it goes up by; the one after it)
        if (model && !this.whole) this._parts(model, how)
        else if (model) { const n = this._look({item, looks: {...this.now(type), ...this.own}, health: 1, seed: this._next, colour: this.colour}); this._model(n.key, n.make, true) }
        if (g.state === 'held') g.to(fit.x, fit.z); else { g.take(fit.x, fit.z); this.heard('lifting-sound', fit.x, fit.z) }
        for (const c of g.root.children as Mesh[]) {
            c.rotation.y = -rot * Math.PI / 2
            c.userData.own ??= c.material
        }
        this._no = fit.no ? this._no || performance.now() : 0
        this._reds()
    }
    /** since when it is over a place where it cannot stand: there it is red all over, but not while it only passes */
    private _no = 0
    private _reds() { const no = !!this._no && performance.now() - this._no > 300; for (const c of this._held.root.children as Mesh[]) if (c.userData.own) c.material = no ? NOT_HERE : c.userData.own }
    /** which building a ray meets first, as it is drawn (one going up: its lot, as high as it is) */
    hit(ray: Ray, houses: House[]): {id: number, far: number} | null {
        const {far, object, instance} = meets(ray, this.root), group = [...this._groups.values()].find(g => g.meshes.includes(object as InstancedMesh))
        let best = group ? {id: group.ids[instance], far} : null
        for (const h of houses) if (this._inAfar.has(h.id)) { const d = this._meets(ray, h); if (d < (best?.far ?? Infinity)) best = {id: h.id, far: d} } else if (h.looks && !h.done) { const d = meetsBox(ray, h.x, this._height(h.x, h.z), h.z, h.wide, 0.6 + 5 * h.progress, h.deep); if (d < (best?.far ?? Infinity)) best = {id: h.id, far: d} }
        return best
    }
    /** where a ray meets one that is drawn with its neighbours: by the boxes of its pieces, from there that is near enough */
    private _meets(ray: Ray, h: House): number {
        const m = this._was.get(h.id)?.[1]
        if (!m) return Infinity
        const at = new Matrix4().makeRotationY(-h.rot * Math.PI / 2).setPosition(h.x, this._height(h.x, h.z), h.z), own = ray.clone().applyMatrix4(at.invert())
        let far = Infinity
        for (const p of m.pieces) { const hit = own.intersectBox(p.box, v); if (hit) far = Math.min(far, hit.distanceTo(own.origin)) }
        return far
    }
    /** where the light of those that stand falls in the evening */
    lamps(houses: House[]): [number, number, number, number][] {
        return houses.filter(h => h.done && h.looks).flatMap(h => { const m = this._models.get(this._look(h).key); if (!m || m instanceof Promise) return []; const y = this._height(h.x, h.z), a = -h.rot * Math.PI / 2, c = Math.cos(a), s = Math.sin(a); return m.lights.map(l => [h.x + c * l.x + s * l.z, y + l.y, h.z - s * l.x + c * l.z, 0.8] as [number, number, number, number]) })
    }
    /** they are made anew (numbers of an item changed) */
    forget() { for (const id of [...this._sites.keys()]) this._end(id); this._known = null; for (const d of this._drops.values()) d.held.root.removeFromParent(); this._drops.clear(); this._first = ''; for (const m of this._ropes.values()) m.removeFromParent(); this._ropes.clear(); for (const m of this._models.values()) if (m && !(m instanceof Promise)) for (const c of m.coming.values()) c.dispose(); for (const g of this._groups.values()) for (const m of g.meshes) { m.removeFromParent(); m.dispose() } this._groups.clear(); this._afar.clear(); for (const m of this._models.values()) if (m && !(m instanceof Promise)) for (const k of m.kept) { k.userData.disposeOnIdle = undefined; (k as PhysicalMaterial).dispose(false) } this._inAfar.clear(); this._dues.clear(); this._making = null; this._models.clear(); this._was.clear(); this._ghostOf = '' }
}
