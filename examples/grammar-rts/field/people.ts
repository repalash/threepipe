import {BufferAttribute, BufferGeometry, Color, DoubleSide, GLTFMeshOptDecodePlugin, type IMaterial, type InstancedMesh, type Material, Matrix4, Mesh, Object3D, PhysicalMaterial, Quaternion, type ThreeViewer, Vector3} from 'threepipe'
import type {Table} from '../items/table.js'
import {random} from '../looklab/plants.js'
import {dressMaterial, KIND} from '../looklab/style.js'
import {SkinnedCrowd} from '../view/crowd.js'
import {bit, buildFigure, type FigureKind, ITEM, SLOT, teamCoat} from '../view/figure-rig.js'
import {FigureCrowds, type FigureLook} from '../view/figures.js'
import {HORSE} from '../view/units.js'

// The people of the new game, by the table (items/: `villager`, `scout` and all they are made of): what each looks like, and
// what they do until there are rules: villagers stand, walk about and work near the main building, the scout rides round it.
// The bodies, clothes and movements are the older game's own (view/figure-rig.ts), here taken apart.

/** a step pair of the walk is so many metres */
const STRIDE = 1.264
export const HATS: Record<string, number> = {none: 0, cap: ITEM.cap, felt: ITEM.felt, bonnet: ITEM.bonnet}
export const GEAR: Record<string, number> = {apron: ITEM.apron, satchel: ITEM.satchel, cloak: ITEM.cloak, beard: ITEM.beard}
export const TOOLS: Record<string, number> = {axe: ITEM.axe, pickaxe: ITEM.pick, hammer: ITEM.hammer, hoe: ITEM.hoe, rod: ITEM.rod, knife: ITEM.knife, basket: ITEM.basket}
export const LOADS: Record<string, number> = {food: ITEM.loadFood, wood: ITEM.loadWood, stone: ITEM.loadStone, ore: ITEM.loadOre}
/** each work, its movement and its tool */
export const WORKS: Record<string, [clip: string, tool: string]> = {chop: ['chop', 'axe'], mine: ['mine', 'pickaxe'], build: ['hammer', 'hammer'], hoe: ['hoe', 'hoe'], pick: ['gather', 'basket'], fish: ['fish', 'rod']}

export interface Person extends FigureLook {kind: FigureKind, woman: boolean, gear: number}

/** what the `n`th villager looks like */
export function villager(t: Table, n: number, woman = random(n * 7 + 3)() < t.number('villager', 'women')): Person {
    const r = random(n * 13 + 1), five = (id: string) => t.colour(id, ['first', 'second', 'third', 'fourth', 'fifth'][Math.floor(r() * 5)]), skin = new Color(five('skin-colour')), hair = new Color(five('hair-colour')), a = r(), b = r(), c = r()
    const gear = woman ? bit(a < 0.85 ? ITEM.bonnet : 0) | bit(b < 0.7 ? ITEM.apron : 0) : bit(a < 0.4 ? ITEM.cap : a < 0.75 ? ITEM.felt : 0) | bit(b < 0.5 ? ITEM.beard : 0) | bit(c < 0.3 ? ITEM.satchel : 0)
    return {kind: woman ? 'folkWoman' : 'folkMan', woman, gear, mask: gear, skin, hair, coat: coat(t), cloth: new Color(t.colour('trouser-fabric', woman ? 'skirt' : 'trousers'))}
}
const coat = (t: Table) => teamCoat(new Color(t.colour('coat-fabric', 'player')), new Color(t.colour('coat-fabric', 'wool')).getHex(), t.number('coat-fabric', 'share'))
export function scout(t: Table, n: number): Person {
    const v = villager(t, n + 50, false)
    return {...v, kind: 'pathfinder', gear: 0, mask: 0, cloth: v.coat.clone()}
}

const UP = new Vector3(0, 1, 0), q = new Quaternion(), at = new Vector3(), one = new Vector3()

/** Figures and horses drawn, each frame anew */
export class People {
    readonly root = new Object3D()
    private _figures = new FigureCrowds((m: Material) => dressMaterial(m as unknown as IMaterial, {kind: KIND.figure}), 24)
    private _horses?: SkinnedCrowd
    private _shown = new Set<InstancedMesh>()
    /** the horse is loaded (or did not load) */
    readonly ready: Promise<void>

    constructor(viewer: ThreeViewer) {
        this.root.name = 'People'
        this.ready = (async() => {
            await viewer.getPlugin(GLTFMeshOptDecodePlugin)?.initialize()
            this._horses = await SkinnedCrowd.load(viewer, HORSE.model, HORSE.clips, {height: 2.35, max: 16, front: 'spine_5', back: 'hips', seat: 'spine_3', prepare: m => dressMaterial(m as unknown as IMaterial, {kind: KIND.figure})})
            this.root.add(this._horses.mesh)
        })().catch(e => console.warn('people: the horse did not load', e))
    }

    person(p: Person, x: number, y: number, z: number, angle: number, clip: string, t: number, size = 1) {
        this._figures.push(p.kind, new Matrix4().compose(at.set(x, y, z), q.setFromAxisAngle(UP, angle), one.setScalar(size)), this._figures.row(clip, t), p)
    }
    /** a horse, and on it, if given, a rider */
    horse(rider: Person | null, x: number, y: number, z: number, angle: number, clip: string, t: number, ride = 'ride', size = 1) {
        const H = this._horses
        if (!H) return
        const root = new Matrix4().compose(at.set(x, y, z), q.setFromAxisAngle(UP, angle), one.setScalar(1))
        H.push(root, clip, t)
        if (!rider) return
        const s = H.seat(clip, t)
        this._figures.push(rider.kind, root.multiply(new Matrix4().makeTranslation(s.x, s.y + 0.12 - 0.8 * size, s.z - 0.05)).multiply(new Matrix4().makeScale(size, size, size)), this._figures.row(ride, t), rider)
    }
    /** what was pushed since is what is seen */
    flush() {
        this._figures.flush()
        this._horses?.flush()
        // (a kind that needed more room has another mesh)
        for (const m of this._figures.live) if (!this._shown.has(m)) { this._shown.add(m); this.root.add(m) }
    }
}

/** One item of the figures' (a hat, a tool; 0: the body without any), as a mesh of its own in the colours of a person */
let plain: PhysicalMaterial | undefined
export function piece(p: Person, item: number): Mesh {
    const g = buildFigure(p.kind), pos = g.attributes.position, nor = g.attributes.normal, col = g.attributes.color, rig = g.attributes.aRig, ix = g.index!, P: number[] = [], N: number[] = [], C: number[] = []
    const slots: Record<number, Color> = {[SLOT.skin]: p.skin, [SLOT.hair]: p.hair, [SLOT.coat]: p.coat, [SLOT.cloth]: p.cloth}
    for (let k = 0; k < ix.count; k++) {
        const i = ix.getX(k)
        if (Math.round(rig.getZ(i)) !== item) continue
        const s = slots[Math.round(rig.getY(i))]
        P.push(pos.getX(i), pos.getY(i), pos.getZ(i))
        N.push(nor.getX(i), nor.getY(i), nor.getZ(i))
        C.push(col.getX(i) * (s?.r ?? 1), col.getY(i) * (s?.g ?? 1), col.getZ(i) * (s?.b ?? 1))
    }
    g.dispose()
    const out = new BufferGeometry()
    for (const [name, a] of [['position', P], ['normal', N], ['color', C]] as const) out.setAttribute(name, new BufferAttribute(new Float32Array(a), 3))
    if (!plain) {
        plain = new PhysicalMaterial({vertexColors: true, roughness: 0.86, side: DoubleSide})
        plain.name = 'Figure piece'
        plain.userData.disposeOnIdle = false
        dressMaterial(plain as unknown as IMaterial, {kind: KIND.figure})
    }
    // (its front to the one who looks)
    out.rotateY(Math.PI + 0.35)
    return new Mesh(out, plain)
}

interface Walker {person: Person, x: number, z: number, angle: number, to: [number, number] | null, wait: number, gone: number, work: [string, string] | null, turn: number}
/** where villagers go about (before the main building), and the scout's round */
const YARD = {x: 26, z: 8.2, wide: 9, deep: 4}, ROUND: [number, number][] = [[11, 9], [8, 26], [18, 38], [34, 38], [44, 27], [40, 16], [31, 12.5]]

/** Those in the game, moving about */
export class Townsfolk {
    private _villagers: Walker[] = []
    private _scouts: Walker[] = []
    private _r = random(77)
    private _t = 0

    constructor(readonly people: People, private _table: Table, private _height: (x: number, z: number) => number) {}

    /** as many as the table says, looking as it says; 0 of those that are still in scratch */
    set(villagers: boolean, scouts: boolean) {
        const t = this._table, many = (list: Walker[], n: number, look: (k: number) => Person, place: (k: number) => [number, number]) => {
            while (list.length > n) list.pop()
            while (list.length < n) { const [x, z] = place(list.length); list.push({person: look(list.length), x, z, angle: this._r() * 6.28, to: null, wait: 1 + this._r() * 3, gone: 0, work: null, turn: list.length}) }
            list.forEach((w, k) => { w.person = look(k) })
        }
        many(this._villagers, villagers ? Math.round(t.number('villager', 'count')) : 0, k => villager(t, k), () => this._spot())
        many(this._scouts, scouts ? Math.round(t.number('scout', 'count')) : 0, k => scout(t, k), k => ROUND[k * 2 % ROUND.length])
    }
    private _spot(): [number, number] { return [YARD.x + (this._r() - 0.5) * 2 * YARD.wide, YARD.z + (this._r() - 0.5) * 2 * YARD.deep] }

    /** where one of them is now */
    get villagerAt(): [number, number] | null { const w = this._villagers[0]; return w ? [w.x, w.z] : null }
    get scoutAt(): [number, number] | null { const w = this._scouts[0]; return w ? [w.x, w.z] : null }
    get any() { return this._villagers.length + this._scouts.length > 0 }

    update(dt: number) {
        dt = Math.min(0.1, dt)
        this._t += dt
        const t = this._table
        const go = (w: Walker, speed: number): boolean => {
            if (!w.to) return false
            const dx = w.to[0] - w.x, dz = w.to[1] - w.z, d = Math.hypot(dx, dz), want = Math.atan2(dx, dz), by = Math.atan2(Math.sin(want - w.angle), Math.cos(want - w.angle))
            w.angle += Math.max(-dt * 5, Math.min(dt * 5, by))
            const s = Math.min(d, speed * dt)
            if (d > 0.001) { w.x += dx / d * s; w.z += dz / d * s }
            w.gone += s
            if (d - s < 0.05) w.to = null
            return true
        }
        const walk = t.number('villager', 'speed'), size = t.number('villager-body-shape', 'height')
        for (const w of this._villagers) {
            const going = go(w, walk)
            if (!going) {
                w.wait -= dt
                if (w.wait < 0) {
                    // stand, or work a while; then somewhere else
                    if (w.work || this._r() < 0.4) { w.work = null; w.to = this._spot(); w.wait = 1.5 + this._r() * 3 } else { const all = Object.values(WORKS).slice(0, 5); w.work = all[Math.floor(this._r() * all.length)]; w.wait = 4 + this._r() * 5 }
                }
            }
            const [clip, tool] = going ? ['walk', ''] : w.work ?? ['idle', '']
            w.person.mask = w.person.gear | bit(tool ? TOOLS[tool] : 0)
            const pace = t.number(going ? 'walk-movement' : w.work ? 'work-movement' : 'stand-movement', 'pace')
            this.people.person(w.person, w.x, this._height(w.x, w.z), w.z, w.angle, clip, going ? w.gone / (STRIDE * size) * pace : (this._t + w.turn * 3.7) * pace, size)
        }
        const ride = t.number('scout', 'speed')
        for (const w of this._scouts) {
            const going = go(w, ride)
            if (!going) { w.wait -= dt; if (w.wait < 0) { w.turn++; w.to = ROUND[w.turn % ROUND.length]; w.wait = this._r() < 0.35 ? 3 + this._r() * 3 : 0 } }
            this.people.horse(w.person, w.x, this._height(w.x, w.z), w.z, w.angle, going ? ride > 3 ? 'run' : ride > 1.6 ? 'trot' : 'walk' : 'idle', this._t * t.number('horse-movement', 'pace'), 'ride', t.number('scout-body-shape', 'height'))
        }
        this.people.flush()
    }
}
