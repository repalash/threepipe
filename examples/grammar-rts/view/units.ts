import {
    AnimationMixer, BoxGeometry, GLTFMeshOptDecodePlugin, BufferAttribute, CircleGeometry, UnlitMaterial, BufferGeometry, Color, ConeGeometry, CylinderGeometry, InstancedBufferAttribute, InstancedMesh,
    type Material, Matrix3, Matrix4, type Mesh, Object3D, PhysicalMaterial, Quaternion, type SkinnedMesh, SphereGeometry, type ThreeViewer, Vector3,
} from 'threepipe'
import {TEAM_COLOURS, TICK_RATE, UNITS, type UnitType} from '../sim/defs.js'
import {heightAt} from '../sim/map.js'
import {hash3} from '../sim/rng.js'
import type {ResourceNode, Unit, World} from '../sim/world.js'
import type {WarFog} from './fog.js'
import {dyedCloth} from './buildings.js'
import {SkinnedCrowd} from './crowd.js'
import {FigureCrowds, type FigureLook} from './figures.js'
import {bit, type FigureKind, ITEM, teamCoat, WOOLS} from './figure-rig.js'

// The units, drawn as instanced rigid parts. Kenney's Mini Characters (CC0) are skinned with one bone a vertex, so
// each model splits into a part per bone (its vertices moved into the bone's space) and a unit is drawn as those
// parts at its bones' matrices; the clips (idle, walk, sprint, attack, shoot, interact, pick-up, die, sit) are baked to
// bone matrices at 30 frames a second. Every part of a model is one InstancedMesh for all units of that model, so 200
// units are a few dozen draw calls. Weapons (Kenney's) and tools ride the right arm's bone, shields the left. Horses,
// deer and the siege engines are procedural rigs of the same kind (their bones posed by code).

const KENNEY = 'https://files.threepipe.org/a/'
const MODELS: Record<string, string> = {
    worker: KENNEY + '73db034e3c41196c/character-worker.glb',
    maleA: KENNEY + '9f19fa5fa90d8a15/character-male-a.glb',
    maleC: KENNEY + 'f06df1990fb984f9/character-male-c.glb',
    femaleA: KENNEY + '6746e0d5409a3eae/character-female-a.glb',
    femaleD: KENNEY + 'cfe8e7d7a5b8e3fd/character-female-d.glb',
    soldier: KENNEY + '05a3130338c06dcc/character-soldier.glb',
    knight: KENNEY + '9af55d07df669e70/character-knight.glb',
    raider: KENNEY + '9bdf20822bcdb374/character-raider.glb',
    maleE: KENNEY + 'c78dab35f412402f/character-male-e.glb',
    maleB: KENNEY + 'a96ecd16c9b93931/character-male-b.glb',
    maleD: KENNEY + 'c42de7d4de1379cb/character-male-d.glb',
    femaleC: KENNEY + 'd48c25a6588ad449/character-female-c.glb',
}
const ITEMS: Record<string, string> = {
    sword: KENNEY + 'e5bbb3030c4bdebc/weapon-sword.glb',
    spear: KENNEY + 'defcbc093de78683/weapon-spear.glb',
    bow: KENNEY + 'c41a28804ffe5846/weapon-bow.glb',
    shieldRound: KENNEY + '79152484946d3411/shield-round.glb',
    shieldRect: KENNEY + 'e2816816f607b9fc/shield-rectangle.glb',
}
export const UNIT_CREDITS = 'people: the period figures of Palash Bansal\'s Meadow study (MIT; its clothes and joints, ported); the horse: Mesh2Motion (CC0); ' +
    'fallback characters, weapons, shields and engines: Kenney, Mini Characters and Castle Kit (CC0)'

/**
 * The period figures (figure-rig.ts): their size (1.73 m figures at life size: the key art's direction, the houses'
 * doors and eaves set the scale; they read from afar by the distance upscale and their coats), a rider's
 */
const FIG = 1.0, RIDER = 1.0
/** the camera's distance from which the lighter (far) figures are drawn */
const FAR_FIGURES = 40
/** A stride of the figures' walk: 1.264 m at their own size */
const STRIDE = 1.264
/** Each unit type's figure, its clips (stance, walk, blow), and the soldiers' kit by age */
const FIGURES: Record<UnitType, {kind?: FigureKind, guard: string, walk: string, blow: string}> = {
    folk: {guard: 'idle', walk: 'walk', blow: 'strike'},
    pathfinder: {kind: 'pathfinder', guard: 'ride', walk: 'ride', blow: 'ride-strike'},
    hewer: {kind: 'hewer', guard: 'guard', walk: 'march', blow: 'strike'},
    pikeward: {kind: 'pikeward', guard: 'guard-spear', walk: 'march-spear', blow: 'thrust'},
    yewbow: {kind: 'yewbow', guard: 'guard-bow', walk: 'march-bow', blow: 'shoot'},
    outrider: {kind: 'outrider', guard: 'ride', walk: 'ride', blow: 'ride-strike'},
    gatebreaker: {guard: 'idle', walk: 'walk', blow: 'strike'},
    stonecaster: {guard: 'idle', walk: 'walk', blow: 'strike'},
}
const AGE_KIT = [bit(ITEM.coif), bit(ITEM.kettle) | bit(ITEM.tabard), bit(ITEM.nasal) | bit(ITEM.tabard), bit(ITEM.greathelm) | bit(ITEM.tabard) | bit(ITEM.plate)]
/** the soldiers' padded coats by age: quilted, quilted, mail, bright mail and plate */
const AGE_CLOTH = [0x9b835d, 0x8c7a5c, 0x7d8287, 0x9ca2a8]
/** port-life.js's skins, hairs and slacks */
const SKINS = [0xbb8462, 0xe1b18a, 0x996242, 0xcd936e, 0xd9a07c], HAIRS = [0x573729, 0x70472d, 0x3a2920, 0x332825, 0x846853]
const SLACKS = [0x54433a, 0x565045, 0x4e4a3c, 0x5d4a3a, 0x48443f]
const TOOL: Record<string, number> = {tree: ITEM.axe, stone: ITEM.pick, ore: ITEM.pick, farm: ITEM.hoe, fish: ITEM.rod, berry: ITEM.basket, deer: ITEM.knife}
const WORK: Record<string, string> = {tree: 'chop', stone: 'mine', ore: 'mine', farm: 'hoe', fish: 'fish', berry: 'gather', deer: 'gather'}
const LOAD: Record<string, number> = {food: ITEM.loadFood, wood: ITEM.loadWood, stone: ITEM.loadStone, ore: ITEM.loadOre}

/** The siege engines: Kenney's Castle Kit (CC0), their wheels, ram and arm posed by code */
const SIEGE = {ram: KENNEY + 'e0f1459b41a83b2f/siege-ram.glb', caster: KENNEY + '1c29f3328a66a51e/siege-trebuchet.glb'}
/** The siege engines as rts grammars (generators/grammars/rts-ram.cga, rts-caster.cga): built once an age, their wheels, log and arm known by id */
const GENERATORS = new URL('../../../generators/dist/', import.meta.url).href
const ENGINE_GRAMMARS = {ram: 'rts-ram', caster: 'rts-caster'} as const
/** the grammars' engines at life size (Palash's decision; larger than a unit's 2.2 m footprint) */
const ENGINE_SCALE = 1
/** A siege engine's piece: its mesh in the model's rest frame, what moves it */
interface SiegePart {batch: PartBatch, rest: Matrix4, kind: 'frame' | 'wheel' | 'ram' | 'arm', pivot?: Matrix4, pivotInv?: Matrix4, grammar?: boolean, banner?: boolean}

/** The horse (Mesh2Motion, CC0): smooth-skinned, drawn as a skinned crowd (crowd.ts), its clips */
export const HORSE = {
    model: KENNEY + '401f7a3573beb736/model.glb',
    clips: {idle: KENNEY + '52584b58083eeac3/idle.glb', walk: KENNEY + '20f0fd1206762982/walk.glb', trot: KENNEY + 'd8c99cf3466dbf61/trot.glb',
        run: KENNEY + '6e01ded4a6a15bcb/run.glb', eat: KENNEY + 'c9e64605543796e9/eating.glb', rear: KENNEY + '94f95cbe4aaaa778/rear.glb'},
}

const CLIPS = ['idle', 'walk', 'sprint', 'attack-melee-right', 'holding-right-shoot', 'holding-right', 'interact-right', 'pick-up', 'die', 'sit'] as const
type Clip = typeof CLIPS[number]
const FPS = 30
/** Kenney's characters are 0.8 units tall: about 2 m in the game (a little larger than life, to read from above) */
const SCALE = 2.45

interface Baked {frames: Float32Array, n: number, duration: number}
interface RigPart {bone: number, geometry: BufferGeometry, material: Material, team: number}
interface Rig {name: string, bones: number, parts: RigPart[], clips: Map<string, Baked>, hand: Vector3, gripR: Matrix4, gripBow: Matrix4, gripL: Matrix4}

const ease = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t) }
const _m = new Matrix4(), _m2 = new Matrix4(), _q = new Quaternion(), _v = new Vector3(), _s = new Vector3()
const UP = new Vector3(0, 1, 0)

/** The parts of a skinned model and its clips, baked */
function bakeRig(name: string, scene: Object3D): Rig {
    scene.updateMatrixWorld(true)
    const skinned: SkinnedMesh[] = []
    scene.traverse(o => { if ((o as SkinnedMesh).isSkinnedMesh) skinned.push(o as SkinnedMesh) })
    const bones = skinned[0].skeleton.bones
    const rootInv = new Matrix4().copy(scene.matrixWorld).invert()
    const parts: RigPart[] = []
    let hand = new Vector3()
    for (const sm of skinned) {
        const g = sm.geometry
        const pos = g.getAttribute('position'), nor = g.getAttribute('normal'), uv = g.getAttribute('uv'), si = g.getAttribute('skinIndex')
        const index = g.index
        const boneIdx = sm.skeleton.bones.map(b => bones.indexOf(b))
        // the triangles of each bone (a triangle goes to its first vertex's bone)
        const byBone = new Map<number, number[]>()
        const tri = index ? index.count / 3 : pos.count / 3
        for (let t = 0; t < tri; t++) {
            const a = index ? index.getX(t * 3) : t * 3
            const b = boneIdx[si.getX(a)]
            let list = byBone.get(b)
            if (!list) byBone.set(b, list = [])
            for (let k = 0; k < 3; k++) list.push(index ? index.getX(t * 3 + k) : t * 3 + k)
        }
        for (const [b, ids] of byBone) {
            const local = sm.skeleton.boneInverses[sm.skeleton.bones.indexOf(bones[b])]
            const toBone = new Matrix4().multiplyMatrices(local, sm.bindMatrix)
            const nm = new Matrix3().getNormalMatrix(toBone)
            const n = ids.length
            const p = new Float32Array(n * 3), q = new Float32Array(n * 3), u = new Float32Array(n * 2)
            ids.forEach((v, k) => {
                _v.fromBufferAttribute(pos as BufferAttribute, v).applyMatrix4(toBone)
                p.set([_v.x, _v.y, _v.z], k * 3)
                if (nor) { _v.fromBufferAttribute(nor as BufferAttribute, v).applyMatrix3(nm).normalize(); q.set([_v.x, _v.y, _v.z], k * 3) }
                if (uv) u.set([uv.getX(v), uv.getY(v)], k * 2)
            })
            const geom = new BufferGeometry()
            geom.setAttribute('position', new BufferAttribute(p, 3))
            geom.setAttribute('normal', new BufferAttribute(q, 3))
            geom.setAttribute('uv', new BufferAttribute(u, 2))
            geom.computeBoundingSphere()
            const boneName = bones[b].name
            if (boneName === 'arm-right') {
                // the hand: the arm's vertex furthest from the shoulder
                let best = 0
                for (let k = 0; k < n; k++) {
                    const d = p[k * 3] ** 2 + p[k * 3 + 1] ** 2 + p[k * 3 + 2] ** 2
                    if (d > best) { best = d; hand = new Vector3(p[k * 3] * 0.86, p[k * 3 + 1], p[k * 3 + 2]) }
                }
            }
            parts.push({bone: b, geometry: geom, material: sm.material as Material, team: boneName === 'torso' ? 1 : boneName.startsWith('leg') ? 0.4 : 0})
        }
    }
    // the clips: each bone's matrix in the model at 30 frames a second
    const mixer = new AnimationMixer(scene)
    const clips = new Map<string, Baked>()
    for (const clipName of CLIPS) {
        const clip = scene.animations.find(a => a.name === clipName)
        if (!clip) continue
        mixer.stopAllAction()
        const action = mixer.clipAction(clip)
        action.reset().play()
        const n = Math.max(2, Math.round(clip.duration * FPS) + 1)
        const frames = new Float32Array(n * bones.length * 16)
        for (let f = 0; f < n; f++) {
            mixer.setTime(Math.min(clip.duration, f / FPS))
            scene.updateMatrixWorld(true)
            bones.forEach((b, j) => {
                _m.multiplyMatrices(rootInv, b.matrixWorld)
                _m.toArray(frames, (f * bones.length + j) * 16)
            })
        }
        action.stop()
        clips.set(clipName, {frames, n, duration: clip.duration})
    }
    // the grips, whatever way the arm's bone is turned in those poses: a blade's or a tool's +Y up and forward out of the
    // right fist as the arm hangs (idle), a bow upright in the fist held out ahead (holding), a shield's face (+Z)
    // forward on the left forearm
    const armR = bones.findIndex(b => b.name === 'arm-right'), armL = bones.findIndex(b => b.name === 'arm-left')
    const rotOf = (clip: string, j: number) => {
        const b = clips.get(clip) ?? clips.get('idle')!
        const m = new Matrix4().fromArray(b.frames, j * 16)
        return new Quaternion().setFromRotationMatrix(m)
    }
    const up = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(0, 1, 0.75).normalize())
    const gripR = new Matrix4().makeRotationFromQuaternion(rotOf('idle', armR).invert().multiply(up))
    const gripBow = new Matrix4().makeRotationFromQuaternion(rotOf('holding-right', armR).invert())
    const gripL = new Matrix4().makeRotationFromQuaternion(rotOf('idle', armL).invert())
    return {name, bones: bones.length, parts, clips, hand, gripR, gripBow, gripL}
}

/** Geometry of a box with its base at y = 0 */
const box = (w: number, h: number, d: number, y = 0) => new BoxGeometry(w, h, d).translate(0, h / 2 + y, 0)

/** One InstancedMesh per part of a rig, refilled each frame */
class PartBatch {
    mesh: InstancedMesh
    count = 0
    shadows = true
    constructor(private _root: Object3D, readonly geometry: BufferGeometry, readonly material: Material, capacity = 64) {
        this.mesh = this._make(capacity)
    }
    private _make(capacity: number) {
        const m = new InstancedMesh(this.geometry, this.material, capacity)
        m.instanceColor = new InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3)
        m.castShadow = this.shadows
        m.receiveShadow = this.shadows
        m.frustumCulled = false
        m.userData.userSelectable = false
        this._root.add(m)
        return m
    }
    push(matrix: Matrix4, colour?: Color) {
        if (this.count >= this.mesh.instanceMatrix.count) {
            const old = this.mesh
            this.mesh = this._make(old.instanceMatrix.count * 2)
            ;(this.mesh.instanceMatrix.array as Float32Array).set(old.instanceMatrix.array as Float32Array)
            ;(this.mesh.instanceColor!.array as Float32Array).set(old.instanceColor!.array as Float32Array)
            old.removeFromParent()
            old.dispose()
        }
        this.mesh.setMatrixAt(this.count, matrix)
        if (colour) this.mesh.setColorAt(this.count, colour)
        else this.mesh.setColorAt(this.count, WHITE)
        this.count++
    }
    flush() {
        this.mesh.count = this.count
        this.mesh.instanceMatrix.needsUpdate = true
        if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
        this.count = 0
    }
}
const WHITE = new Color(1, 1, 1)

/** What each unit type looks like */
interface Look {models: string[], right?: string, left?: string, mount?: 'horse', engine?: 'ram' | 'caster'}
const LOOKS: Record<UnitType, Look> = {
    folk: {models: ['worker', 'maleA', 'femaleA', 'maleC', 'femaleD', 'maleB', 'femaleC', 'maleD']},
    pathfinder: {models: ['maleE'], mount: 'horse'},
    hewer: {models: ['soldier'], right: 'sword', left: 'shieldRound'},
    pikeward: {models: ['raider'], right: 'spear', left: 'shieldRect'},
    yewbow: {models: ['maleC'], right: 'bow'},
    outrider: {models: ['knight'], right: 'sword', left: 'shieldRound', mount: 'horse'},
    gatebreaker: {models: [], engine: 'ram'},
    stonecaster: {models: [], engine: 'caster'},
}

/** A deer's parts, in metres */
export const deerShapes = (): Record<string, BufferGeometry> => ({
    'deer-body': new CylinderGeometry(0.22, 0.2, 0.95, 9).rotateX(Math.PI / 2), 'deer-neck': new CylinderGeometry(0.09, 0.13, 0.55, 7).translate(0, 0.27, 0), 'deer-head': new BoxGeometry(0.13, 0.14, 0.34).translate(0, 0, 0.12),
    'deer-antler': new ConeGeometry(0.03, 0.42, 5).translate(0, 0.21, 0), 'deer-leg': new CylinderGeometry(0.04, 0.03, 0.72, 5).translate(0, -0.36, 0),
})
/** Where each part of a deer is: `step`, the moment of its walk (null: it stands) */
export function poseDeer(put: (part: string, at: Matrix4) => void, root: Matrix4, step: number | null, graze: boolean, antlers: boolean) {
    const body = root.clone().multiply(new Matrix4().makeTranslation(0, 0.92 + (step === null ? 0 : Math.abs(Math.sin(step)) * 0.04), 0))
    put('deer-body', body)
    const neck = body.clone().multiply(new Matrix4().makeTranslation(0, 0.12, 0.42)).multiply(new Matrix4().makeRotationX(graze ? 2.0 : 0.45))
    put('deer-neck', neck)
    const head = neck.clone().multiply(new Matrix4().makeTranslation(0, 0.52, 0)).multiply(new Matrix4().makeRotationX(graze ? 0.4 : 1.0))
    put('deer-head', head)
    if (antlers) for (const s of [-1, 1]) put('deer-antler', head.clone().multiply(new Matrix4().makeTranslation(s * 0.05, 0.06, -0.02)).multiply(new Matrix4().makeRotationZ(-s * 0.45)))
    for (const [lx, lz, off] of [[0.12, 0.35, 0], [-0.12, 0.35, Math.PI], [0.12, -0.35, Math.PI], [-0.12, -0.35, 0]]) put('deer-leg', body.clone().multiply(new Matrix4().makeTranslation(lx, -0.06, lz)).multiply(new Matrix4().makeRotationX(step === null ? 0 : Math.sin(step + off) * 0.5)))
}

/** The view state of a unit: its drawn heading, eased */
interface Shown {angle: number, seen: number}
interface Corpse {type: UnitType, owner: number, x: number, z: number, angle: number, t: number, model: string, id: number}

export class UnitsView {
    readonly root = new Object3D()
    private _rigs = new Map<string, Rig>()
    private _batches = new Map<string, PartBatch[]>()
    private _itemBatches = new Map<string, {batch: PartBatch, offset: Matrix4}[]>()
    private _tools = new Map<string, PartBatch[]>()
    private _proc = new Map<string, PartBatch>()
    private _shown = new Map<number, Shown>()
    private _corpses: Corpse[] = []
    /** the owners' colours as dyed wool (buildings.ts dyedCloth: the key art's direction), not the interface's bright ones */
    private _team: Color[] = TEAM_COLOURS.map(c => dyedCloth(c))
    private _tints = new Map<string, Color>()
    ready = false
    /** the camera's distance (game.ts sets it): people and horses are drawn larger as it pulls back, to read from afar */
    zoom: () => number = () => 16
    /** the size people and horses are drawn at: life size to 24 m, up to 1.25 from 80 m (the key art's direction) */
    private _upscale = 1
    private _far = false

    /** units drawn last frame (for the stats) */
    drawn = 0

    constructor(private _viewer: ThreeViewer, private _world: World, private _fog: WarFog, private _me: () => number) {
        this.root.name = 'Units'
    }

    /** the period figures (figures.ts); Kenney's characters stand in with `?figures=0` */
    private _figures?: FigureCrowds
    private _looks = new Map<number, FigureLook & {kind: FigureKind, base: number, type: UnitType, owner: number}>()

    async load() {
        const kenney = typeof location !== 'undefined' && new URLSearchParams(location.search).get('figures') === '0'
        if (!kenney) {
            try {
                this._figures = new FigureCrowds(m => this._prep(m))
                for (const m of this._figures.live) this.root.add(m)
            } catch (e) {
                console.warn('units: the figures could not be made (Kenney\'s characters stand in)', e)
                this._figures = undefined
            }
        }
        await (this._figures ? Promise.resolve() : this._loadKenney())
        this._makeTools()
        this._makeProcedural()
        // the siege engines (the procedural ones stand in if they do not load)
        // (the grammars' engines for the Guild and Crown Ages; Kenney's stand in where one does not build)
        await Promise.all((Object.entries(ENGINE_GRAMMARS) as ['ram' | 'caster', string][]).flatMap(([kind, g]) => [2, 3].map(async age => {
            try {
                const o = await this._viewer.import(GENERATORS + 'model-grammar-' + g + '.js', {fileExtension: 'tpgen', params: {Age: age, Wear: 0.1}, seed: 3} as any) as Object3D
                this._siege.set(kind + ':' + age, this._grammarEngine(o))
            } catch (e) { console.warn('units: the engine grammar did not build', g, age, e) }
        })))
        for (const [kind, url] of Object.entries(SIEGE) as ['ram' | 'caster', string][]) {
            if (this._siege.has(kind + ':2') && this._siege.has(kind + ':3')) continue
            try { this._siege.set(kind, this._siegeParts(await this._viewer.import(url) as Object3D)) } catch (e) { console.warn('units: could not load', url, e) }
        }
        // the horse: the skinned crowd (the procedural horse stands in if it does not load)
        try {
            await this._viewer.getPlugin(GLTFMeshOptDecodePlugin)?.initialize()
            this._horses = await SkinnedCrowd.load(this._viewer, HORSE.model, HORSE.clips, {height: 2.35, max: 256, front: 'spine_5', back: 'hips', seat: 'spine_3', prepare: m => this._prep(m)})
            this.root.add(this._horses.mesh)
        } catch (e) {
            console.warn('units: the skinned horse did not load (the procedural one stands in)', e)
        }
        this.ready = true
    }

    /** Kenney's Mini Characters, their weapons and shields (the fallback) */
    private async _loadKenney() {
        const entries = await Promise.all(Object.entries(MODELS).map(async([k, url]) => {
            try { return [k, bakeRig(k, await this._viewer.import(url) as Object3D)] as const } catch (e) { console.warn('units: could not load', url, e); return null }
        }))
        for (const e of entries) if (e) this._rigs.set(e[0], e[1])
        for (const [k, rig] of this._rigs) {
            for (const p of rig.parts) this._prep(p.material)
            this._batches.set(k, rig.parts.map(p => new PartBatch(this.root, p.geometry, p.material)))
        }
        // the weapons and shields: on the right arm's hand, the shield on the left forearm
        const items = await Promise.all(Object.entries(ITEMS).map(async([k, url]) => {
            try { return [k, await this._viewer.import(url) as Object3D] as const } catch { return null }
        }))
        for (const e of items) {
            if (!e) continue
            const [k, o] = e
            o.updateMatrixWorld(true)
            const list: {batch: PartBatch, offset: Matrix4}[] = []
            o.traverse(c => {
                const m = c as Mesh
                if (!m.isMesh) return
                this._prep(m.material as Material)
                list.push({batch: new PartBatch(this.root, m.geometry, m.material as Material), offset: m.matrixWorld.clone()})
            })
            this._itemBatches.set(k, list)
        }
    }

    private _prep(m: Material) {
        m.userData.disposeOnIdle = false
        this._fog.apply(m)
    }

    private _material(name: string, color: string, roughness = 0.8, metalness = 0): Material {
        const m = new PhysicalMaterial({color, roughness, metalness})
        m.name = name
        this._prep(m)
        return m
    }

    /** Folk's tools (on the right hand): an axe, a pick, a hammer, a hoe, a basket; their loads on the back */
    private _makeTools() {
        const wood = this._material('Tool handle', '#8a6a48'), iron = this._material('Tool iron', '#8b9096', 0.45, 0.6)
        const mk = (parts: [BufferGeometry, Material][]) => parts.map(([g, m]) => new PartBatch(this.root, g, m))
        const handle = (l: number) => new CylinderGeometry(0.018, 0.022, l, 6).translate(0, l / 2 - 0.05, 0)
        this._tools.set('axe', mk([[handle(0.36), wood], [box(0.03, 0.08, 0.11, 0.24).translate(0, 0, 0.04), iron]]))
        this._tools.set('pick', mk([[handle(0.36), wood], [box(0.03, 0.035, 0.24, 0.27), iron]]))
        this._tools.set('hammer', mk([[handle(0.28), wood], [box(0.07, 0.06, 0.13, 0.2), iron]]))
        this._tools.set('hoe', mk([[handle(0.5), wood], [box(0.03, 0.02, 0.12, 0.43).translate(0, 0, 0.05), iron]]))
        this._tools.set('rod', mk([[handle(0.7), wood]]))
        const load = (c: string) => this._material('Load ' + c, c, 0.85)
        this._tools.set('load-wood', mk([[new CylinderGeometry(0.05, 0.05, 0.3, 7).rotateZ(Math.PI / 2).translate(0, 0.05, 0), load('#7a5a3a')], [new CylinderGeometry(0.045, 0.045, 0.28, 7).rotateZ(Math.PI / 2).translate(0, 0.13, 0.01), load('#8a6844')]]))
        this._tools.set('load-food', mk([[new SphereGeometry(0.1, 8, 6).scale(1, 0.85, 0.8).translate(0, 0.08, 0), load('#c9a55a')]]))
        this._tools.set('load-stone', mk([[new BoxGeometry(0.14, 0.1, 0.12).translate(0, 0.06, 0), load('#9a958c')]]))
        this._tools.set('load-ore', mk([[new BoxGeometry(0.13, 0.1, 0.12).translate(0, 0.06, 0), load('#9a5a3e')]]))
    }

    /** The horse, the deer and the engines: parts in metres posed by code */
    private _makeProcedural() {
        // the team discs: flat, unlit, see-through, no shadow
        const discMat = new UnlitMaterial({color: '#ffffff', transparent: true, opacity: 0.5, depthWrite: false})
        discMat.name = 'Team disc'
        this._prep(discMat)
        const disc = new PartBatch(this.root, new CircleGeometry(1, 20).rotateX(-Math.PI / 2), discMat, 128)
        disc.mesh.castShadow = false
        disc.mesh.receiveShadow = false
        disc.mesh.renderOrder = 1
        disc.shadows = false
        this._proc.set('disc', disc)
        const coat = this._material('Horse coat', '#6e4a32', 0.75), mane = this._material('Horse mane', '#2a2220', 0.8)
        const caparison = this._material('Caparison', '#ffffff', 0.85)
        const hoof = this._material('Hoof', '#3a3330', 0.7)
        const deer = this._material('Deer coat', '#9a6c44', 0.8), antler = this._material('Antler', '#d8c8a8', 0.7)
        const timber = this._material('Engine timber', '#7d5d3e', 0.85), irn = this._material('Engine iron', '#5d6166', 0.5, 0.5)
        const hide = this._material('Engine hide', '#8a7458', 0.9)
        const add = (k: string, g: BufferGeometry, m: Material) => this._proc.set(k, new PartBatch(this.root, g, m))
        // horse: body, neck+head, four legs (pivot at the hip), tail, a cloth in the team's colour
        add('horse-body', new CylinderGeometry(0.34, 0.3, 1.35, 10).rotateX(Math.PI / 2).scale(1, 1.15, 1).translate(0, 0, 0), coat)
        add('horse-cloth', new BoxGeometry(0.74, 0.5, 0.9).translate(0, -0.05, -0.05), caparison)
        add('horse-neck', new CylinderGeometry(0.15, 0.22, 0.8, 8).translate(0, 0.4, 0), coat)
        add('horse-head', new BoxGeometry(0.2, 0.22, 0.52).translate(0, 0, 0.18), coat)
        add('horse-mane', new BoxGeometry(0.06, 0.5, 0.16).translate(0, 0.38, -0.08), mane)
        add('horse-leg', new CylinderGeometry(0.07, 0.055, 0.95, 6).translate(0, -0.475, 0), coat)
        add('horse-hoof', new CylinderGeometry(0.075, 0.085, 0.09, 6).translate(0, -0.99, 0), hoof)
        add('horse-tail', new CylinderGeometry(0.03, 0.08, 0.6, 6).translate(0, -0.3, 0), mane)
        // deer: lighter, antlers
        for (const [k, g] of Object.entries(deerShapes())) add(k, g, k === 'deer-antler' ? antler : deer)
        // the ram: a hide roof on a timber frame, four wheels, a swinging log with an iron head
        add('ram-roof', new CylinderGeometry(0.02, 1.15, 1.1, 4, 1, false, Math.PI / 4).scale(1, 1, 1.9).translate(0, 1.45, 0), hide)
        add('ram-frame', box(1.5, 0.18, 2.9, 0.42), timber)
        add('ram-wheel', new CylinderGeometry(0.42, 0.42, 0.14, 12).rotateZ(Math.PI / 2), timber)
        add('ram-log', new CylinderGeometry(0.16, 0.16, 3.2, 8).rotateX(Math.PI / 2), timber)
        add('ram-head', new CylinderGeometry(0.22, 0.17, 0.35, 8).rotateX(Math.PI / 2), irn)
        // the caster: a base frame, wheels, uprights and a throwing arm with its sling bucket
        add('caster-frame', box(1.6, 0.2, 2.6, 0.45), timber)
        add('caster-upright', box(0.16, 1.4, 0.16, 0.6), timber)
        add('caster-wheel', new CylinderGeometry(0.45, 0.45, 0.14, 12).rotateZ(Math.PI / 2), timber)
        add('caster-arm', box(0.14, 2.6, 0.14, -0.6), timber)
        add('caster-bucket', new SphereGeometry(0.22, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI).translate(0, 2.0, 0), irn)
        add('caster-weight', box(0.6, 0.5, 0.5, -0.9), irn)
    }

    private _tint(owner: number, k: number): Color {
        const key = owner + ':' + k
        let c = this._tints.get(key)
        if (!c) this._tints.set(key, c = new Color(1, 1, 1).lerp(this._team[this._world.players[owner]?.colour ?? owner] ?? WHITE, k))
        return c
    }

    /** A baked bone matrix of a clip at time t (looping or clamped) */
    private _bone(rig: Rig, clip: Clip, t: number, j: number, loop: boolean, out: Matrix4): Matrix4 {
        const b = rig.clips.get(clip) ?? rig.clips.get('idle')!
        let f = t * FPS
        f = loop ? f % (b.n - 1) : Math.min(b.n - 1, f)
        const i = Math.floor(f)
        return out.fromArray(b.frames, (i * rig.bones + j) * 16)
    }

    onDeath(e: {id: number, type: UnitType, owner: number, x: number, z: number, angle: number}) {
        const look = LOOKS[e.type]
        this._corpses.push({type: e.type, owner: e.owner, x: e.x, z: e.z, angle: this._shown.get(e.id)?.angle ?? e.angle, t: 0, model: look.models[e.id % Math.max(1, look.models.length)] ?? '', id: e.id})
        this._shown.delete(e.id)
    }

    /** Fills the instances for this frame. `alpha` is how far between the last two ticks the frame is */
    update(dt: number, alpha: number, time: number, visible: (x: number, z: number) => boolean) {
        if (!this.ready) return
        const w = this._world
        this.drawn = 0
        this._upscale = 1 + 0.25 * Math.min(1, Math.max(0, (this.zoom() - 24) / 56))
        // the lighter figures from 40 m (a figure is then ~30 px tall: the small details are under a pixel)
        this._far = this.zoom() > FAR_FIGURES
        for (const u of w.units.values()) {
            if (u.inside !== undefined) continue
            const x = u.px + (u.x - u.px) * alpha, z = u.pz + (u.z - u.pz) * alpha
            if (u.owner !== this._me() && !visible(x, z)) continue
            let s = this._shown.get(u.id)
            if (!s) this._shown.set(u.id, s = {angle: u.angle, seen: time})
            // turn the shortest way
            let da = u.angle - s.angle
            da = Math.atan2(Math.sin(da), Math.cos(da))
            s.angle += da * Math.min(1, dt * 10)
            this._drawUnit(u, x, z, s.angle, time)
            this.drawn++
        }
        // the dead lie a few seconds, then sink
        this._corpses = this._corpses.filter(c => (c.t += dt) < 6)
        for (const c of this._corpses) {
            if (c.owner !== this._me() && !visible(c.x, c.z)) continue
            this._drawCorpse(c)
        }
        for (const n of w.nodes.values()) {
            if (n.type !== 'deer') continue
            const x = n.px + (n.x - n.px) * alpha, z = n.pz + (n.z - n.pz) * alpha
            if (!visible(x, z) && !w.players[this._me()]?.explored[Math.floor(z / 2) * w.map.w + Math.floor(x / 2)]) continue
            this._drawDeer(n, x, z, time)
        }
        for (const list of this._batches.values()) for (const b of list) b.flush()
        for (const list of this._itemBatches.values()) for (const b of list) b.batch.flush()
        for (const list of this._tools.values()) for (const b of list) b.flush()
        for (const b of this._proc.values()) b.flush()
        this._horses?.flush()
        this._figures?.flush()
        // (a grammar engine's parts share their piece mesh's batch: each batch flushed once)
        for (const b of new Set([...this._siege.values()].flatMap(kit => kit.map(p => p.batch)))) b.flush()
    }

    private _clipOf(u: Unit, mounted: boolean): {clip: Clip, loop: boolean, t: number} {
        const t = this._world.time - u.animAt
        if (mounted) return {clip: 'sit', loop: true, t}
        switch (u.anim) {
        case 'walk': case 'carry': return {clip: UNITS[u.type].speed > 2.5 ? 'sprint' : 'walk', loop: true, t}
        case 'attack': return UNITS[u.type].projectile ? {clip: 'holding-right-shoot', loop: false, t} : {clip: 'attack-melee-right', loop: false, t: t * 1.2}
        case 'build': return {clip: 'attack-melee-right', loop: true, t: t * 0.8}
        case 'gather': {
            const g = u.gatherType
            if (g === 'tree' || g === 'stone' || g === 'ore') return {clip: 'attack-melee-right', loop: true, t: t * 0.7}
            if (g === 'farm') return {clip: 'pick-up', loop: true, t: t * 0.35}
            if (g === 'fish') return {clip: 'holding-right', loop: true, t}
            return {clip: 'interact-right', loop: true, t: t * 0.8}
        }
        default: return {clip: UNITS[u.type].cls === 'ranged' ? 'holding-right' : 'idle', loop: true, t}
        }
    }

    private _drawUnit(u: Unit, x: number, z: number, angle: number, time: number) {
        const look = LOOKS[u.type]
        const y = heightAt(this._world.map, x, z)
        // (no disc under every unit: the owner's colour is on the figures' coats and tabards; rings only round the selected, fx.ts;
        // Kenney's fallback keeps its disc)
        if (!this._figures) {
            const r = UNITS[u.type].radius + (UNITS[u.type].cls === 'villager' ? 0.25 : 0.4)
            this._proc.get('disc')!.push(_m.compose(_v.set(x, y + 0.06, z), _q.identity(), _s.set(r, 1, r)), this._tint(u.owner, 1))
        }
        if (look.engine) return this._drawEngine(u, x, y, z, angle, time)
        if (this._figures) return this._drawFigure(u, x, y, z, angle, time)
        const modelKey = look.models[u.id % look.models.length]
        const rig = this._rigs.get(modelKey)
        if (!rig) return
        const base = new Matrix4().compose(_v.set(x, y, z), _q.setFromAxisAngle(UP, angle), _s.set(SCALE, SCALE, SCALE))
        if (look.mount) {
            const moving = u.anim === 'walk' || u.anim === 'carry'
            const seat = this._drawHorse(u.owner, x, y, z, angle, moving ? (UNITS[u.type].speed > 3 ? 2 : 1) : 0, time + u.id * 0.37, u.anim === 'attack')
            base.copy(seat).multiply(_m2.makeTranslation(0, -0.3, 0)).multiply(_m.makeScale(SCALE * 0.62, SCALE * 0.62, SCALE * 0.62))
        }
        const {clip, loop, t} = this._clipOf(u, !!look.mount)
        const parts = this._batches.get(modelKey)!
        const team = u.type === 'folk' ? 0.35 : 0.7
        rig.parts.forEach((p, k) => {
            this._bone(rig, clip, t, p.bone, loop, _m)
            parts[k].push(_m2.multiplyMatrices(base, _m), p.team ? this._tint(u.owner, p.team * team) : undefined)
        })
        // the right hand: a weapon, a tool; the left: a shield; the back: a load
        const armR = 5, armL = 4, torso = 3
        const armRight = this._bone(rig, clip, t, armR, loop, new Matrix4())
        const handM = new Matrix4().makeTranslation(rig.hand.x, rig.hand.y, rig.hand.z)
        if (look.right) {
            const items = this._itemBatches.get(look.right)
            if (items) {
                // the weapon in the fist, pointing forward and up out of the hand
                const grip = look.right === 'bow' ? rig.gripBow : rig.gripR
                for (const it of items) it.batch.push(_m2.multiplyMatrices(base, armRight).multiply(handM).multiply(grip).multiply(it.offset))
            }
        }
        if (look.left) {
            const items = this._itemBatches.get(look.left)
            const armLeft = this._bone(rig, clip, t, armL, loop, new Matrix4())
            const at = new Matrix4().makeTranslation(-rig.hand.x * 0.7, rig.hand.y, rig.hand.z + 0.05).multiply(rig.gripL)
            if (items) for (const it of items) it.batch.push(_m2.multiplyMatrices(base, armLeft).multiply(at).multiply(it.offset), this._tint(u.owner, 0.85))
        }
        if (u.type === 'folk') {
            const tool = u.anim === 'build' ? 'hammer' : u.anim === 'gather' ? ({tree: 'axe', stone: 'pick', ore: 'pick', farm: 'hoe', fish: 'rod'} as Record<string, string>)[u.gatherType ?? ''] : undefined
            if (tool) for (const b of this._tools.get(tool)!) b.push(_m2.multiplyMatrices(base, armRight).multiply(handM).multiply(rig.gripR))
            if (u.carryN > 0.5 && u.carry) {
                const tm = this._bone(rig, clip, t, torso, loop, new Matrix4())
                const back = new Matrix4().makeTranslation(0, 0.1, -0.15)
                for (const b of this._tools.get('load-' + u.carry)!) b.push(_m2.multiplyMatrices(base, tm).multiply(back))
            }
        }
    }

    /** A unit's figure: who it is (kept), what it holds and carries, its clip */
    private _lookOf(u: {id: number, type: UnitType, owner: number}): FigureLook & {kind: FigureKind, base: number, type: UnitType, owner: number} {
        let l = this._looks.get(u.id)
        if (l && (l.type !== u.type || l.owner !== u.owner)) l = undefined
        const age = this._world.players[u.owner]?.age ?? 0
        const team = this._team[this._world.players[u.owner]?.colour ?? u.owner] ?? WHITE
        if (!l) {
            const h = (k: number) => hash3(u.id, k, 17)
            const folk = u.type === 'folk'
            const kind: FigureKind = FIGURES[u.type].kind ?? (h(1) < 0.42 ? 'folkWoman' : 'folkMan')
            let base = 0
            if (kind === 'folkMan') base = bit(h(2) < 0.4 ? ITEM.cap : h(2) < 0.75 ? ITEM.felt : 0) | bit(h(3) < 0.5 ? ITEM.beard : 0) | bit(h(4) < 0.3 ? ITEM.satchel : 0) | bit(h(5) < 0.15 ? ITEM.cloak : 0)
            else if (kind === 'folkWoman') base = bit(h(2) < 0.85 ? ITEM.bonnet : 0) | bit(h(3) < 0.7 ? ITEM.apron : 0)
            else base = bit(h(3) < 0.35 ? ITEM.beard : 0)
            l = {kind, base, type: u.type, owner: u.owner, mask: base, coat: new Color(), skin: new Color(SKINS[Math.floor(h(6) * 5)]), hair: new Color(HAIRS[Math.floor(h(7) * 5)]),
                cloth: new Color(folk ? SLACKS[Math.floor(h(8) * 5)] : AGE_CLOTH[0])}
            teamCoat(team, WOOLS[Math.floor(h(9) * WOOLS.length)], folk ? 0.66 : 0.92, l.coat)
            this._looks.set(u.id, l)
        }
        // (the Hearth Age's levies wear their coats in the owner's colour; tabards over quilted coats and mail from the Kiln Age)
        if (u.type !== 'folk') { if (age === 0 && u.type !== 'pathfinder') l.cloth.copy(l.coat); else l.cloth.set(AGE_CLOTH[Math.min(3, age)]); l.mask = l.base | (u.type === 'pathfinder' ? 0 : AGE_KIT[Math.min(3, age)]) }
        return l
    }

    private _drawFigure(u: Unit, x: number, y: number, z: number, angle: number, time: number) {
        const F = this._figures!, f = FIGURES[u.type], l = this._lookOf(u)
        const t = this._world.time - u.animAt
        const ride = !!LOOKS[u.type].mount
        let clip = f.guard, ct = time + u.id * 7.3, mask = l.mask
        if (u.type === 'folk') {
            mask = l.base
            const carrying = u.carryN > 0.5 && u.carry
            if (carrying) mask |= bit(LOAD[u.carry!] ?? 0)
            if (u.anim === 'walk' || u.anim === 'carry') { clip = carrying ? 'carry' : 'walk'; ct = t * this._world.speedOf(u) / (STRIDE * FIG) } else if (u.anim === 'gather') { clip = WORK[u.gatherType ?? ''] ?? 'gather'; ct = t; mask |= bit(TOOL[u.gatherType ?? ''] ?? 0) } else if (u.anim === 'build') { clip = 'hammer'; ct = t; mask |= bit(ITEM.hammer) } else if (u.anim === 'attack') { clip = 'strike'; ct = t / UNITS[u.type].rate; mask |= bit(ITEM.knife) }
        } else if (u.anim === 'walk' || u.anim === 'carry') { clip = f.walk; ct = ride ? time : t * this._world.speedOf(u) / (STRIDE * FIG) } else if (u.anim === 'attack') { clip = f.blow; ct = t / this._world.rateOf(u) }
        l.mask = mask
        let base: Matrix4
        if (ride) {
            const moving = u.anim === 'walk' || u.anim === 'carry'
            const seat = this._drawHorse(u.owner, x, y, z, angle, moving ? (UNITS[u.type].speed > 3 ? 2 : 1) : 0, time + u.id * 0.37, u.anim === 'attack')
            // astride: the hips on the saddle
            base = seat.multiply(_m2.makeTranslation(0, -0.8 * RIDER, -0.05)).multiply(_m.makeScale(RIDER, RIDER, RIDER))
        } else base = new Matrix4().compose(_v.set(x, y, z), _q.setFromAxisAngle(UP, angle), _s.setScalar(FIG * this._upscale))
        F.push(l.kind, base, F.row(clip, ct), l, this._far)
    }

    /** the skinned horses (crowd.ts), when loaded */
    private _horses?: SkinnedCrowd

    /** A horse at (x, y, z) facing `angle`; gait 0 standing, 1 trot, 2 gallop. Returns the saddle's matrix */
    private _drawHorse(owner: number, x: number, y: number, z: number, angle: number, gait: number, time: number, rearing: boolean): Matrix4 {
        const H = this._horses
        if (H) {
            // the clip by the gait; a horse standing now and then grazes (by its own time, not in step with the others)
            const clip = rearing ? 'rear' : gait === 2 ? 'run' : gait === 1 ? 'trot' : (Math.floor(time / 9) % 3 === 2 ? 'eat' : 'idle')
            const root = new Matrix4().compose(_v.set(x, y, z), _q.setFromAxisAngle(UP, angle), _s.setScalar(this._figures ? this._upscale : 1))
            H.push(root, clip, time)
            const seat = H.seat(clip, time)
            void owner
            return root.multiply(new Matrix4().makeTranslation(seat.x, seat.y + 0.12, seat.z))
        }
        const P = this._proc
        const speed = gait === 2 ? 11 : 7
        const ph = time * speed
        const bob = gait ? Math.abs(Math.sin(ph)) * 0.07 : Math.sin(time * 1.5) * 0.01
        const pitch = rearing ? -0.12 : gait === 2 ? Math.sin(ph * 2) * 0.04 : 0
        const root = new Matrix4().compose(_v.set(x, y, z), _q.setFromAxisAngle(UP, angle), _s.set(1.45, 1.45, 1.45))
        const body = root.clone().multiply(new Matrix4().makeTranslation(0, 1.25 + bob, 0)).multiply(new Matrix4().makeRotationX(pitch))
        P.get('horse-body')!.push(body)
        P.get('horse-cloth')!.push(body, this._tint(owner, 0.9))
        const neck = body.clone().multiply(new Matrix4().makeTranslation(0, 0.18, 0.6)).multiply(new Matrix4().makeRotationX(0.55 + (gait ? Math.sin(ph) * 0.08 : Math.sin(time * 0.7) * 0.05)))
        P.get('horse-neck')!.push(neck)
        P.get('horse-mane')!.push(neck)
        P.get('horse-head')!.push(neck.clone().multiply(new Matrix4().makeTranslation(0, 0.78, 0.02)).multiply(new Matrix4().makeRotationX(0.9)))
        P.get('horse-tail')!.push(body.clone().multiply(new Matrix4().makeTranslation(0, 0.18, -0.68)).multiply(new Matrix4().makeRotationX(-0.5 + (gait ? Math.sin(ph * 2) * 0.15 : 0))))
        const legs: [number, number, number][] = [[0.2, 0.5, 0], [-0.2, 0.5, Math.PI], [0.2, -0.5, Math.PI * (gait === 2 ? 0.5 : 1)], [-0.2, -0.5, gait === 2 ? Math.PI * 1.5 : 0]]
        for (const [lx, lz, off] of legs) {
            const swing = gait ? Math.sin(ph + off) * (gait === 2 ? 0.7 : 0.45) : 0
            const leg = body.clone().multiply(new Matrix4().makeTranslation(lx, -0.08, lz)).multiply(new Matrix4().makeRotationX(swing - pitch))
            P.get('horse-leg')!.push(leg)
            P.get('horse-hoof')!.push(leg)
        }
        // the saddle: a rider sits over the middle of the back
        return body.clone().multiply(new Matrix4().makeTranslation(0, 0.05, -0.05)).multiply(new Matrix4().makeRotationX(-pitch))
    }

    private _drawDeer(n: ResourceNode, x: number, z: number, time: number) {
        const P = this._proc
        const y = heightAt(this._world.map, x, z)
        if (!n.alive) {
            // a carcass: lying on its side, shrinking as it is butchered
            const s = 0.6 + 0.4 * n.amount / n.max
            const m = new Matrix4().compose(_v.set(x, y + 0.2, z), _q.setFromAxisAngle(UP, n.angle).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2)), _s.set(s, s, s))
            P.get('deer-body')!.push(m)
            return
        }
        const moving = Math.hypot(n.x - n.px, n.z - n.pz) > 1e-4
        const ph = time * 8 + n.id
        const root = new Matrix4().compose(_v.set(x, y, z), _q.setFromAxisAngle(UP, n.angle), _s.set(1, 1, 1))
        poseDeer((part, m) => P.get(part)!.push(m), root, moving ? ph : null, !moving && Math.sin(time * 0.4 + n.id) > 0.3, n.variant % 3 === 0)
    }

    /** the Castle Kit engines' parts, by engine */
    private _siege = new Map<string, SiegePart[]>()

    /**
     * A grammar's engine: each instance of each piece mesh a part at its rest place (the lot centred on its wheels,
     * turned to face +z: the grammars' front is −Z, scaled by ENGINE_SCALE), one batch a piece mesh; Wheel*, Hub turn on
     * their own axles, Ram* slide along the length, Arm* turn about the ArmAxle; the pennant takes the owner's colour
     */
    private _grammarEngine(o: Object3D): SiegePart[] {
        o.updateMatrixWorld(true)
        const rootInv = new Matrix4().copy(o.matrixWorld).invert()
        const found: {mesh: InstancedMesh, rest: Matrix4, id: string}[] = []
        o.traverse(c => {
            const mesh = c as InstancedMesh
            if (!(mesh as unknown as Mesh).isMesh || !mesh.geometry) return
            const local = new Matrix4().multiplyMatrices(rootInv, mesh.matrixWorld)
            const ids = (mesh.userData?.meshIds ?? []) as string[]
            const n = mesh.isInstancedMesh ? mesh.count : 1
            for (let i = 0; i < n; i++) {
                const m = new Matrix4()
                if (mesh.isInstancedMesh) mesh.getMatrixAt(i, m)
                found.push({mesh, rest: m.premultiply(local), id: ids[i] ?? mesh.name ?? ''})
            }
        })
        // the frame: centred on the wheels, turned to face +z, scaled
        const centre = new Vector3(), p = new Vector3()
        let n = 0
        for (const f of found) if (/^Wheel$/.test(f.id)) { centre.add(p.setFromMatrixPosition(f.rest)); n++ }
        if (n) centre.divideScalar(n)
        centre.y = 0
        const F = new Matrix4().makeScale(ENGINE_SCALE, ENGINE_SCALE, ENGINE_SCALE).multiply(new Matrix4().makeRotationY(Math.PI)).multiply(new Matrix4().makeTranslation(-centre.x, 0, -centre.z))
        const axle = found.find(f => f.id === 'ArmAxle')
        const pivot = axle ? new Matrix4().makeTranslation(p.setFromMatrixPosition(new Matrix4().multiplyMatrices(F, axle.rest)).x, p.y, p.z) : undefined
        const batches = new Map<string, PartBatch>()
        const parts: SiegePart[] = []
        for (const f of found) {
            const banner = /^Flag/.test(f.id)
            let material = (Array.isArray(f.mesh.material) ? f.mesh.material[0] : f.mesh.material) as Material
            if (banner) {
                // the pennant white, so the instance's colour is the owner's own
                const key = 'engine-banner'
                material = (this as any)[key] ??= this._material('Engine pennant', '#ffffff', 0.85)
            } else this._prep(material)
            f.mesh.geometry.userData.disposeOnIdle = false
            const key = f.mesh.geometry.uuid + '|' + material.uuid
            let batch = batches.get(key)
            if (!batch) {
                batches.set(key, batch = new PartBatch(this.root, f.mesh.geometry, material, 16))
                if (/Rope|Flag|Pole/.test(f.id)) { batch.mesh.castShadow = false; batch.shadows = false }
            }
            const kind: SiegePart['kind'] = /^(Wheel|Hub)/.test(f.id) ? 'wheel' : /^Ram/.test(f.id) ? 'ram' : /^Arm/.test(f.id) && f.id !== 'ArmAxle' ? 'arm' : 'frame'
            const part: SiegePart = {batch, rest: new Matrix4().multiplyMatrices(F, f.rest), kind, grammar: true, banner}
            if (kind === 'arm' && pivot) { part.pivot = pivot; part.pivotInv = pivot.clone().invert() }
            parts.push(part)
        }
        return parts
    }

    /**
     * A Castle Kit model's pieces: each mesh at its rest place in the model, turned to face +z (the kit's engines face
     * +x) and scaled to the game's size; the wheels (turning on their axles), the ram (swinging along its length) and
     * the arm with what hangs on it (turning on its pivot) known by their node names
     */
    private _siegeParts(o: Object3D): SiegePart[] {
        o.updateMatrixWorld(true)
        const F = new Matrix4().makeRotationY(-Math.PI / 2).premultiply(new Matrix4().makeScale(2.3, 2.3, 2.3))
        const rootInv = new Matrix4().copy(o.matrixWorld).invert()
        const parts: SiegePart[] = []
        const armNode = o.getObjectByName('arm')
        const armRest = armNode ? new Matrix4().copy(rootInv).multiply(armNode.matrixWorld) : undefined
        o.traverse(c => {
            const mesh = c as Mesh
            if (!mesh.isMesh) return
            let n: Object3D | null = mesh, kind: SiegePart['kind'] = 'frame', node: Object3D = mesh
            while (n && n !== o) {
                if (n.name === 'arm') { kind = 'arm'; break }
                if (/^wheel/.test(n.name)) { kind = 'wheel'; node = n; break }
                if (n.name === 'ram') { kind = 'ram'; break }
                n = n.parent
            }
            // (the kit repeats the arm's bucket and weight outside the arm: those copies left out)
            if (kind === 'frame' && armNode && /^(catapult|weight)/.test(mesh.name) && mesh.parent === o) return
            const rest = new Matrix4().copy(rootInv).multiply(mesh.matrixWorld)
            const material = mesh.material as Material
            this._prep(material)
            const part: SiegePart = {batch: new PartBatch(this.root, mesh.geometry, material, 16), rest, kind}
            if (kind === 'wheel') { part.pivot = new Matrix4().copy(rootInv).multiply(node.matrixWorld); part.pivotInv = part.pivot.clone().invert() }
            if (kind === 'arm' && armRest) { part.pivot = armRest; part.pivotInv = armRest.clone().invert() }
            part.rest.premultiply(F)
            if (part.pivot) { part.pivot = part.pivot.clone().premultiply(F); part.pivotInv = part.pivot.clone().invert() }
            parts.push(part)
        })
        return parts
    }

    private _drawEngine(u: Unit, x: number, y: number, z: number, angle: number, time: number) {
        const engine = LOOKS[u.type].engine!
        const age = Math.min(3, Math.max(2, this._world.players[u.owner]?.age ?? 2))
        const kit = this._siege.get(engine + ':' + age) ?? this._siege.get(engine)
        if (kit?.[0]?.grammar) {
            const root = new Matrix4().compose(_v.set(x, y, z), _q.setFromAxisAngle(UP, angle), _s.set(1, 1, 1))
            const t = this._world.time - u.animAt
            // the wheels roll with the ground covered (0.42 m wheels, a little smaller at the engine's scale)
            const roll = u.anim === 'walk' ? time * UNITS[u.type].speed / (0.41 * ENGINE_SCALE) : 0
            const swing = u.anim === 'attack' ? (t < 0.6 ? t / 0.6 * 0.5 : Math.max(0, 0.5 - (t - 0.6) * 4)) : 0
            const rate = this._world.rateOf(u)
            // the arm: cocked with its long end down at the back, thrown up and over, wound back down over the reload
            const throwA = u.anim === 'attack' ? (t < 0.35 ? ease(t / 0.35) : Math.max(0, 1 - (t - 0.35) / Math.max(0.5, rate - 0.8))) : 0
            const m = new Matrix4(), r = new Matrix4()
            for (const p of kit) {
                if (p.kind === 'wheel') m.copy(p.rest).multiply(r.makeRotationX(roll))
                else if (p.kind === 'arm' && p.pivot) m.copy(p.pivot).multiply(r.makeRotationX(-0.75 + throwA * 2.05)).multiply(p.pivotInv!).multiply(p.rest)
                else if (p.kind === 'ram') m.makeTranslation(0, 0, -swing * 1.2).multiply(p.rest)
                else m.copy(p.rest)
                p.batch.push(new Matrix4().multiplyMatrices(root, m), p.banner ? this._tint(u.owner, 1) : undefined)
            }
            return
        }
        if (kit) {
            const root = new Matrix4().compose(_v.set(x, y, z), _q.setFromAxisAngle(UP, angle), _s.set(1, 1, 1))
            const roll = u.anim === 'walk' ? time * 2.6 : 0
            const t = this._world.time - u.animAt
            const swing = u.anim === 'attack' ? (t < 0.6 ? t / 0.6 * 0.5 : Math.max(0, 0.5 - (t - 0.6) * 4)) : 0
            const rate = UNITS[u.type].rate
            const throwA = u.anim === 'attack' ? (t < 0.35 ? t / 0.35 : Math.max(0, 1 - (t - 0.35) / (rate - 0.6))) : 0
            const m = new Matrix4()
            for (const p of kit) {
                if (p.kind === 'wheel') m.copy(p.pivot!).multiply(new Matrix4().makeRotationX(roll)).multiply(p.pivotInv!).multiply(p.rest)
                else if (p.kind === 'arm') m.copy(p.pivot!).multiply(new Matrix4().makeRotationX(-0.6 + throwA * 1.6)).multiply(p.pivotInv!).multiply(p.rest)
                // the ram pulled back, then driven forward (along +z, the engine's front)
                else if (p.kind === 'ram') m.makeTranslation(0, 0, -swing * 1.2).multiply(p.rest)
                else m.copy(p.rest)
                p.batch.push(new Matrix4().multiplyMatrices(root, m), p.kind === 'frame' ? this._tint(u.owner, 0.12) : undefined)
            }
            return
        }
        const P = this._proc
        const root = new Matrix4().compose(_v.set(x, y, z), _q.setFromAxisAngle(UP, angle), _s.set(1, 1, 1))
        const moving = u.anim === 'walk'
        const roll = moving ? time * 2.6 : 0
        const t = this._world.time - u.animAt
        if (LOOKS[u.type].engine === 'ram') {
            P.get('ram-frame')!.push(root)
            P.get('ram-roof')!.push(root, this._tint(u.owner, 0.25))
            for (const [wx, wz] of [[0.82, 1], [-0.82, 1], [0.82, -1], [-0.82, -1]]) P.get('ram-wheel')!.push(root.clone().multiply(new Matrix4().makeTranslation(wx, 0.42, wz)).multiply(new Matrix4().makeRotationX(roll)))
            // the log swings back and strikes
            const swing = u.anim === 'attack' ? (t < 0.6 ? -t / 0.6 * 0.8 : Math.max(0, 0.8 - (t - 0.6) * 6)) * -1 : 0
            const log = root.clone().multiply(new Matrix4().makeTranslation(0, 1.05, 0.2 + swing))
            P.get('ram-log')!.push(log)
            P.get('ram-head')!.push(log.clone().multiply(new Matrix4().makeTranslation(0, 0, 1.7)))
        } else {
            P.get('caster-frame')!.push(root)
            for (const s of [-0.55, 0.55]) P.get('caster-upright')!.push(root.clone().multiply(new Matrix4().makeTranslation(s, 0, 0.2)))
            for (const [wx, wz] of [[0.86, 0.9], [-0.86, 0.9], [0.86, -0.9], [-0.86, -0.9]]) P.get('caster-wheel')!.push(root.clone().multiply(new Matrix4().makeTranslation(wx, 0.45, wz)).multiply(new Matrix4().makeRotationX(roll)))
            // the arm: cocked back, thrown forward when it shoots, wound back over the reload
            const rate = UNITS[u.type].rate
            const throwA = u.anim === 'attack' ? (t < 0.35 ? t / 0.35 : Math.max(0, 1 - (t - 0.35) / (rate - 0.6))) : 0
            const arm = root.clone().multiply(new Matrix4().makeTranslation(0, 1.9, 0.2)).multiply(new Matrix4().makeRotationX(-1.1 + throwA * 1.9))
            P.get('caster-arm')!.push(arm, this._tint(u.owner, 0.15))
            P.get('caster-bucket')!.push(arm)
            P.get('caster-weight')!.push(arm)
        }
    }

    private _drawCorpse(c: Corpse) {
        const y = heightAt(this._world.map, c.x, c.z) - Math.max(0, c.t - 3.5) * 0.4
        const look = LOOKS[c.type]
        if (look.engine) return
        if (this._figures) {
            const l = this._lookOf(c)
            const base = new Matrix4().compose(_v.set(c.x, y, c.z), _q.setFromAxisAngle(UP, c.angle), _s.setScalar(FIG * this._upscale))
            if (c.type === 'folk') l.mask = l.base
            this._figures.push(l.kind, base, this._figures.row('die', c.t), l, this._far)
            if (look.mount) this._proc.get('horse-body')!.push(new Matrix4().compose(_v.set(c.x + Math.cos(c.angle) * 1.2, y + 0.35, c.z - Math.sin(c.angle) * 1.2), _q.setFromAxisAngle(UP, c.angle).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2)), _s.set(1, 1, 1)))
            if (c.t > 5.9) this._looks.delete(c.id)
            return
        }
        const rig = this._rigs.get(c.model)
        if (!rig) return
        const base = new Matrix4().compose(_v.set(c.x, y, c.z), _q.setFromAxisAngle(UP, c.angle), _s.set(SCALE, SCALE, SCALE))
        const parts = this._batches.get(c.model)!
        rig.parts.forEach((p, k) => {
            this._bone(rig, 'die', c.t, p.bone, false, _m)
            parts[k].push(_m2.multiplyMatrices(base, _m), p.team ? this._tint(c.owner, p.team * 0.6) : undefined)
        })
        if (look.mount) {
            // the horse lies down too
            const m = new Matrix4().compose(_v.set(c.x, y + 0.35, c.z), _q.setFromAxisAngle(UP, c.angle).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2)), _s.set(1, 1, 1))
            this._proc.get('horse-body')!.push(m)
        }
    }

    /** Where a unit is drawn now (for selection rings and bars): the same interpolation */
    static at(u: Unit, alpha: number): [number, number] {
        return [u.px + (u.x - u.px) * alpha, u.pz + (u.z - u.pz) * alpha]
    }
}

export const TICKS = TICK_RATE
export const hashUnit = (id: number) => hash3(id, 1, 2)
