import {BufferAttribute, BufferGeometry, Color, DoubleSide, GLTFMeshOptDecodePlugin, type IMaterial, type InstancedMesh, type Material, type MaterialExtension, Matrix4, Mesh, Object3D, PhysicalMaterial, Quaternion, type ThreeViewer, Vector3} from 'threepipe'
import type {Table} from '../items/table.js'
import {isSoldier, type Kind, type Match, type Person as Now} from '../play/match.js'
import type {Air} from '../items/hanging.js'
import {ARMS, HELMETS} from './soldiers.js'
import {random} from '../looklab/plants.js'
import {dressMaterial, KIND} from '../looklab/style.js'
import {SkinnedCrowd} from '../view/crowd.js'
import {bit, buildFigure, type FigureKind, ITEM, SLOT, teamCoat} from '../view/figure-rig.js'
import {FigureCrowds, type FigureLook, PAPER, paperAndInk} from '../view/figures.js'
import {HORSE} from '../view/units.js'

// The people of the new game, by the table (items/: `villager`, `scout` and all they are made of): what each looks like, and
// how they are drawn as the rules have them (play/match.ts).
// The bodies, clothes and movements are the older game's own (view/figure-rig.ts), here taken apart.

/** a step pair of the walk is so many metres */
const STRIDE = 1.264
/** somebody else's: their coat in another colour */
const inCoat = (t: Table, l: Person, colour: string | null): Person => colour ? {...l, coat: teamCoat(new Color(colour), new Color(t.colour('coat-fabric', 'wool')).getHex(), t.number('coat-fabric', 'share')), cloth: l.kind === 'pathfinder' ? new Color(colour) : l.cloth} : l
export const HATS: Record<string, number> = {none: 0, cap: ITEM.cap, felt: ITEM.felt, bonnet: ITEM.bonnet}
export const GEAR: Record<string, number> = {apron: ITEM.apron, satchel: ITEM.satchel, cloak: ITEM.cloak, beard: ITEM.beard}
export const TOOLS: Record<string, number> = {axe: ITEM.axe, pickaxe: ITEM.pick, hammer: ITEM.hammer, hoe: ITEM.hoe, rod: ITEM.rod, knife: ITEM.knife, basket: ITEM.basket}
export const LOADS: Record<string, number> = {food: ITEM.loadFood, wood: ITEM.loadWood, stone: ITEM.loadStone, ore: ITEM.loadOre}
/** each work, its movement and its tool */
export const WORKS: Record<string, [clip: string, tool: string]> = {chop: ['chop', 'axe'], mine: ['mine', 'pickaxe'], build: ['hammer', 'hammer'], hoe: ['hoe', 'hoe'], pick: ['gather', 'basket'], cut: ['gather', 'knife'], hunt: ['chop', 'knife'], fish: ['fish', 'rod']}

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
const posed = (o: Object3D, angle: number, size: number) => { o.updateMatrix(); return o.matrix.clone().multiply(new Matrix4().makeRotationY(angle)).multiply(new Matrix4().makeScale(size, size, size)) }
/** who cannot stand there */
const RED = new Color('#f0483a')

export class People {
    readonly root = new Object3D()
    /** 1: the horses are drawn as a sketch */
    readonly paperHorse = {value: 0}
    private _figures = new FigureCrowds((m: Material) => dressMaterial(m as unknown as IMaterial, {kind: KIND.figure}), 24)
    private _horses?: SkinnedCrowd
    private _shown = new Set<InstancedMesh>()
    /** the horse is loaded (or did not load) */
    readonly ready: Promise<void>

    constructor(viewer: ThreeViewer) {
        this.root.name = 'People'
        this.ready = (async() => {
            await viewer.getPlugin(GLTFMeshOptDecodePlugin)?.initialize()
            this._horses = await SkinnedCrowd.load(viewer, HORSE.model, HORSE.clips, {height: 2.35, max: 96, front: 'spine_5', back: 'hips', seat: 'spine_3', prepare: m => {
                dressMaterial(m as unknown as IMaterial, {kind: KIND.figure})
                // (as a sketch: all horses at once)
                ;(m as unknown as IMaterial).registerMaterialExtensions?.([{
                    extraUniforms: {horsePaper: this.paperHorse}, parsFragmentSnippet: 'uniform float horsePaper;\n', computeCacheKey: 'horse-paper-1', isCompatible: () => true,
                    shaderExtender: (s: {fragmentShader: string}) => { s.fragmentShader = paperAndInk(s.fragmentShader, 'horsePaper') },
                } as MaterialExtension])
            }})
            this.root.add(this._horses.mesh)
        })().catch(e => console.warn('people: the horse did not load', e))
    }

    person(p: Person, x: number, y: number, z: number, angle: number, clip: string, t: number, size = 1, /** how it hangs or falls (then not at that place) */ pose?: Object3D) {
        this._figures.push(p.kind, pose ? posed(pose, angle, size) : new Matrix4().compose(at.set(x, y, z), q.setFromAxisAngle(UP, angle), one.setScalar(size)), this._figures.row(clip, t), p)
    }
    /** a horse, and on it, if given, a rider */
    horse(rider: Person | null, x: number, y: number, z: number, angle: number, clip: string, t: number, ride = 'ride', size = 1, rideAt = t, pose?: Object3D) {
        const H = this._horses
        if (!H) return
        const root = pose ? posed(pose, angle, 1) : new Matrix4().compose(at.set(x, y, z), q.setFromAxisAngle(UP, angle), one.setScalar(1))
        H.push(root, clip, t)
        if (!rider) return
        const s = H.seat(clip, t)
        this._figures.push(rider.kind, root.multiply(new Matrix4().makeTranslation(s.x, s.y + 0.12 - 0.8 * size, s.z - 0.05)).multiply(new Matrix4().makeScale(size, size, size)), this._figures.row(ride, rideAt), rider)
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

/** The people of a running game (play/match.ts), drawn as they are now */
export class Folk {
    private _looks = new Map<string, Person>()
    private _last = ''
    constructor(readonly people: People, private _table: Table) {}

    /** `drawn`: this kind as a sketch */
    draw(play: Match, height: (x: number, z: number) => number, look: string, drawn: (kind: Kind) => boolean, /** those in the air */ air: Air[] = []) {
        const t = this._table, time = play.state.time, size = t.number('person-body-shape', 'height'), ride = t.number('scout', 'speed')
        // (their looks made again when a colour or a share changed)
        if (look !== this._last) { this._last = look; this._looks.clear() }
        const flown = new Set(air.map(a => a.id))
        for (const a of air) {
            if (a.kind === 'battering-ram' || a.kind === 'stone-thrower') continue
            const p = play.likeness(a.kind, a.owner, a.id || play.world.nextId), own = isSoldier(a.kind) ? this._armed(p) : inCoat(t, a.kind === 'villager' ? villager(t, p.id) : scout(t, p.id), p.colour), now = performance.now() / 1000 + p.id
            own.mask = own.gear
            const l: Person = drawn(a.kind) ? {...own, skin: PAPER} : a.can ? own : {...own, skin: RED, hair: RED, coat: RED, cloth: RED}, high = t.number('scout-body-shape', 'height')
            if (a.kind === 'scout' || a.kind === 'rider') { this.people.paperHorse.value = drawn(a.kind) ? 1 : 0; this.people.horse(l, 0, 0, 0, a.angle, a.up ? 'run' : 'idle', now * 0.8, 'ride', high, now, a.root) } else this.people.person(l, 0, 0, 0, a.angle, a.up ? 'dangle' : 'idle', now, size, a.root)
        }
        for (const p of [...play.state.people, ...play.state.foes]) {
            if (flown.has(p.id)) continue
            // (in shelter: not to be seen; engines are drawn by items/fight.ts)
            if (p.why === 'sheltering-rule.2' || p.kind === 'battering-ram' || p.kind === 'stone-thrower') continue
            if (isSoldier(p.kind)) { this._soldier(p, height(p.x, p.z), time, size, drawn(p.kind)); continue }
            const key = p.kind + p.id + p.colour
            let l = this._looks.get(key)
            if (!l) this._looks.set(key, l = inCoat(t, p.kind === 'villager' ? villager(t, p.id) : scout(t, p.id), p.colour))
            const paper = drawn(p.kind), y = height(p.x, p.z), going = p.doing === 'walk'
            if (p.kind === 'scout') {
                this.people.paperHorse.value = paper ? 1 : 0
                this.people.horse(play.loose.has(p.id) ? null : paper ? {...l, skin: PAPER} : l, p.x, y, p.z, p.angle, going ? ride > 3 ? 'run' : ride > 1.6 ? 'trot' : 'walk' : 'idle', (time + p.id * 1.3) * t.number('horse-movement', 'pace'), 'ride', t.number('scout-body-shape', 'height'))
                continue
            }
            const act = !going && !p.work ? play.acts.get(p.id) : undefined
            if (act) { l.mask = l.gear; this.people.person(paper ? {...l, skin: PAPER} : l, p.x, y, p.z, p.angle, act.clip, time - act.since, size); continue }
            const load = p.carrying && going ? bit(LOADS[p.carrying.what]) : 0, work = p.work ? WORKS[p.work] : null
            l.mask = l.gear | load | bit(work ? TOOLS[work[1]] : 0)
            const clip = going ? load ? 'carry' : 'walk' : work?.[0] ?? 'idle', pace = t.number(going ? load ? 'carry-movement' : 'walk-movement' : work ? 'work-movement' : 'stand-movement', 'pace')
            this.people.person(paper ? {...l, skin: PAPER} : l, p.x, y, p.z, p.angle, clip, going ? p.gone / (STRIDE * size) * pace : (time + p.id * 3.7) * pace, size)
        }
        for (const p of play.state.fallen) {
            if (p.kind === 'battering-ram' || p.kind === 'stone-thrower') continue
            // (they lie a while, then are gone into the grass)
            const past = time - p.hitAt, l = isSoldier(p.kind) ? this._armed(p) : this._looks.get(p.kind + p.id + p.colour) ?? inCoat(t, villager(t, p.id), p.colour), paper = drawn(p.kind)
            l.mask = l.gear
            this.people.person(paper ? {...l, skin: PAPER} : l, p.x, height(p.x, p.z) - Math.max(0, past - 3.5) * 0.3, p.z, p.angle, 'die', past, size)
        }
        this.people.flush()
    }
    /** a soldier's look: their arms, what the age puts on them, whose they are */
    private _armed(p: Now): Person {
        const t = this._table, key = `${p.kind}${p.id} ${p.age}${p.colour}`, was = this._looks.get(key)
        if (was) return was
        const {kind} = ARMS[t.choice(p.kind, 'arms')], v = villager(t, p.id, false), mask = p.foe ? HELMETS[p.age] | HELMETS[1] : HELMETS[p.age]
        const l: Person = {...v, kind, gear: mask, mask, coat: teamCoat(new Color(p.colour ?? t.colour('coat-fabric', 'player')), new Color(t.colour('coat-fabric', 'wool')).getHex(), 0.85), cloth: new Color(p.foe ? '#6b5a50' : '#c9ccd6')}
        this._looks.set(key, l)
        return l
    }
    private _soldier(p: Now, y: number, time: number, size: number, paper: boolean) {
        const l = this._armed(p), t = this._table, {clips, blow, kind} = ARMS[t.choice(p.kind, 'arms')], look = paper ? {...l, skin: PAPER} : l, does = p.doing === 'walk' ? 1 : p.doing === 'fight' ? 2 : 0
        const phase = does === 2 ? Math.min(0.999, p.since / blow) : does === 1 ? p.gone / (STRIDE * size) : time + p.id * 7.3
        if (kind === 'outrider') this.people.horse(look, p.x, y, p.z, p.angle, does === 1 ? 'run' : 'idle', (time + p.id * 1.3) * t.number('horse-movement', 'pace'), clips[does], t.number('scout-body-shape', 'height'), does === 2 ? phase : undefined)
        else this.people.person(look, p.x, y, p.z, p.angle, clips[does], phase, size)
    }
}
