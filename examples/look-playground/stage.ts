import {
    ACESFilmicToneMapping, AgXToneMapping, BufferGeometry, Color, DataTexture, DirectionalLight2, EquirectangularReflectionMapping, Euler, FloatType, GBufferPlugin, HalfFloatType, HemisphereLight2,
    InstancedBufferAttribute, InstancedMesh2, LinearFilter, LinearToneMapping, MaterialExtension, Matrix4, NeutralToneMapping, PCFShadowMap, Quaternion, RGBAFormat, SSAOPlugin, ThreeViewer, TonemapPlugin, Vector3,
} from 'threepipe'
import {BloomPlugin, DepthOfFieldPlugin, RenderQualityPlugin, SSGIPlugin} from '@threepipe/webgi-plugins'
import type {Frame, Slot, Thing} from './games/index.js'
import {hash} from './games/types.js'
import {BASE, EVEN, type LightOption, type Look, option, type Tune, type ViewOption} from './looks.js'
import {FILLS, type Model, MODELS, type Role, ROLES} from './models.js'
import {lip, TILE, turf} from './plants.js'
import {PicturePlugin} from './picture.js'
import {loadPhotos, lookMaterial, setSurface, U} from './shade.js'
import {buildModel, LEAVES} from './shapes.js'

// The stage puts a game's list of things on the screen in a look. It is the only part that knows both; the game never
// hears of the look, nor the look of the game.

const DEEP = 12 // metres one "depth of the scene" is, for haze and blur
const luminance = (c: Color) => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722
const rad = Math.PI / 180

/** Who leans into a run */
const LEANS = new Set(['hero', 'lizard'])
const drawn = new Map<string, ReturnType<typeof option<'shape'>>>()
/** A look's shape. One with outlines has solid crowns and bare land: a line round every blade would be all line */
function shapeOf(look: Look) {
    const shape = option('shape', look.shape)
    if (!option('effects', look.effects).fx.line || !shape.leaves && !shape.grass) return shape
    let plain = drawn.get(shape.id)
    if (!plain) drawn.set(shape.id, plain = {...shape, id: shape.id + '-drawn', leaves: undefined, grass: undefined})
    return plain
}

/**
 * One kind of model's one joint: all of them in one draw. A thing keeps its place in the list for as long as it is shown: the
 * engine takes the motion of each instance from where that place in the list was a frame ago.
 */
interface Row {mesh: InstancedMesh2, thing: InstancedBufferAttribute, at: Map<string, number>, was: Map<string, number>, free: number[], n: number}

export class Stage {
    readonly viewer: ThreeViewer
    look: Look = {...BASE}
    tune: Tune = {...EVEN}
    readonly sun = new DirectionalLight2(0xffffff, 3)
    readonly fill = new HemisphereLight2(0xffffff, 0x888888, 1)
    private _material = lookMaterial()
    private _plants = lookMaterial(true)
    private _turf: {id: string, near: BufferGeometry[], far: BufferGeometry[], lip: BufferGeometry[]} = {id: '', near: [], far: [], lip: []}
    private _rows = new Map<string, Row>()
    private _picture: PicturePlugin
    private _ssgi?: InstanceType<typeof SSGIPlugin>
    private _band = {value: 0}
    private _skyOf = ''
    private _behind = {yaw: 0, set: false}
    private _picNo = 0
    private _focus = new Vector3()

    /** the picture's quality left to the engine (RenderQualityPlugin), or undefined: the stage's own set-up */
    readonly engine?: InstanceType<typeof RenderQualityPlugin>

    constructor(canvas: HTMLCanvasElement, phone: boolean, engine?: 'auto' | 'low' | 'medium' | 'high' | 'ultra') {
        this._picture = new PicturePlugin()
        const viewer = this.viewer = new ThreeViewer({
            canvas, msaa: true, renderScale: Math.min(phone ? 1.25 : 1.5, devicePixelRatio), tonemap: true,
            plugins: [...engine ? [new RenderQualityPlugin(engine)] : [GBufferPlugin, SSAOPlugin], BloomPlugin, DepthOfFieldPlugin, this._picture],
        })
        this.engine = viewer.getPlugin(RenderQualityPlugin)
        viewer.renderManager.renderer.shadowMap.type = PCFShadowMap
        const {sun, fill} = this
        sun.castShadow = true
        sun.shadowMapSize.setScalar(phone ? 1024 : 2048)
        sun.shadowNear = 1
        sun.shadowFar = 160
        sun.shadow.bias = -0.0004
        sun.shadow.normalBias = 0.03
        viewer.scene.addObject(sun, {addToRoot: true})
        viewer.scene.addObject(fill, {addToRoot: true})
        const cam = viewer.scene.mainCamera
        cam.controlsMode = ''
        cam.autoNearFar = false
        this._sharpBand()
    }

    /** Lays a look on: all nine layers, each through its own few lines */
    async setLook(look: Look, tune: Tune = this.tune) {
        const shapeChanged = shapeOf(look).id !== shapeOf(this.look).id
        this.look = {...look}
        this.tune = {...tune}
        const {viewer} = this, set = option('set', look.set), palette = option('palette', look.palette), {surface} = option('surface', look.surface), light = option('light', look.light)
        const transport = option('transport', look.transport), {fx} = option('effects', look.effects), shape = shapeOf(look)
        if (shapeChanged) this._clear()
        if (surface.scan) await loadPhotos(viewer.renderManager.webglRenderer.capabilities.getMaxAnisotropy())

        // palette: what lies underfoot is another thing in a desert or a city
        const c = {...palette.colours}
        if (look.palette !== 'grey' && look.palette !== 'blueprint' && look.palette !== 'white' && look.palette !== 'neon') {
            const under = (a: string, b: string, k: number) => '#' + new Color(a).lerp(new Color(b), k).getHexString()
            if (look.set === 'desert') Object.assign(c, {ground: under('#dcb070', c.ground, 0.22), soil: under('#b87848', c.soil, 0.3), far: under('#c08060', c.far, 0.35)})
            if (look.set === 'city') Object.assign(c, {ground: under('#8a8c94', c.ground, 0.22), soil: under('#5c5a60', c.soil, 0.3)})
            if (look.set === 'coast') Object.assign(c, {soil: under('#dcc08c', c.soil, 0.35)})
        }
        // (a table top is its paper, and goes over into the page)
        if (set.bare) c.ground = palette.paper
        ROLES.forEach((r: Role, i) => U.lookColour.value[i].set(c[r]))
        U.lookPaper.value.set(palette.paper)

        // surface
        const unlit = transport.id === 'none'
        setSurface(unlit ? {...surface, toon: 1, flat: Math.max(surface.flat, 0.9)} : surface, tune.texture, light.lamps)
        U.lookSnap.value.x = shape.snap ?? 0
        const inkOn = surface.ink * Math.min(1, tune.line), ink = new Color(option('effects', look.effects).fx.turned ? '#ffffff' : palette.ink)
        U.lookInk.value.set(ink.r, ink.g, ink.b, inkOn)
        U.lookGrass.value = shape.grass ? set.grass ?? 0 : 0
        if (shape.grass && this._turf.id !== shape.id) {
            const {grass} = shape, thin = {...grass, blades: Math.round(grass.blades * 0.36), wide: grass.wide * 1.9, flowers: Math.round(grass.flowers * 0.7)}
            this._turf = {id: shape.id, near: [1, 2, 3].map(i => turf(i, grass)), far: [4, 5].map(i => turf(i, thin)), lip: [6, 7, 8].map(i => lip(i, grass))}
        }

        // light
        const {sun, fill} = this, s = light.sun, a = s.az * rad, e = s.up * rad, dir = new Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e))
        U.lookSunDir.value.copy(dir)
        sun.color.set(s.colour)
        sun.intensity = s.power
        sun.castShadow = transport.shadows
        sun.shadow.radius = s.soft
        fill.color.set(light.fill.sky)
        fill.groundColor.set(light.fill.ground)
        fill.intensity = light.fill.power
        U.lookSun.value = Math.max(0.001, luminance(sun.color) * s.power)
        const shade = new Color(light.shade.colour)
        U.lookShade.value.set(shade.r, shade.g, shade.b, Math.min(1.6, light.shade.k * tune.shade))
        // (a toon's lit side has the sun's hue at full brightness)
        const lit = new Color(s.colour), top = Math.max(lit.r, lit.g, lit.b), dim = Math.min(1, 0.35 + (s.power + light.fill.power) / 6)
        U.lookLit.value.set(lit.r, lit.g, lit.b).divideScalar(top).lerp(new Vector3(1, 1, 1), 0.45).multiplyScalar(dim)
        const mono = surface.mono > 0.5
        this._sky(light, set.bare || mono ? undefined : light.day ? palette.sky : undefined, set.bare || mono ? palette.paper : undefined)
        viewer.scene.environmentIntensity = light.fill.around
        const leaves = light.leaves
        U.lookLeaves.value.set(leaves && !set.bare ? leaves.k : 0, leaves?.size ?? 1, leaves?.pool ?? 5, 0)
        const hazeColour = new Color(set.bare || mono ? palette.paper : light.day && palette.sky ? palette.sky[1] : light.haze.colour)
        U.lookHaze.value.set(hazeColour.r, hazeColour.g, hazeColour.b, set.bare ? 1 : Math.min(1, light.haze.most * Math.min(1, tune.haze)))

        // transport
        if (!this.engine) {
            const ao = viewer.getPlugin(SSAOPlugin)!
            ao.enabled = transport.corners > 0 && tune.corners > 0
            if (ao.enabled) Object.assign(ao.pass!, {intensity: transport.corners * tune.corners, occlusionWorldRadius: 0.9, falloff: 1.3, numSamples: 8})
            if (transport.bounce && !this._ssgi) this._ssgi = viewer.addPluginSync(new SSGIPlugin(HalfFloatType, 0.5))
            if (this._ssgi) this._ssgi.enabled = transport.bounce
        }

        // effects
        const tone = viewer.getPlugin(TonemapPlugin)!, bloom = viewer.getPlugin(BloomPlugin)!, dof = viewer.getPlugin(DepthOfFieldPlugin)!
        tone.toneMapping = {aces: ACESFilmicToneMapping, neutral: NeutralToneMapping, agx: AgXToneMapping, none: LinearToneMapping}[fx.curve]
        Object.assign(tone, {exposure: fx.exposure * tune.exposure, saturation: fx.saturation * tune.colour, contrast: fx.contrast})
        bloom.enabled = fx.glow[0] * tune.glow > 0
        if (bloom.enabled) Object.assign(bloom.pass!, {intensity: fx.glow[0] * tune.glow, threshold: fx.glow[1]})
        // (blur belongs to a long lens; the view's own share: a wide lens has little of it)
        const blur = fx.blur * tune.blur * (look.view === 'diorama' ? 1 : 0.45)
        dof.enabled = blur > 0.02
        if (dof.enabled) Object.assign(dof.pass!, {nearBlurScale: Math.min(1, 0.4 * blur), farBlurScale: Math.min(1, 0.17 * blur)})
        viewer.setDirty()
    }

    // ── the things ───────────────────────────────────────────────────────────────────────────────────────────────────
    private _clear() {
        for (const {mesh} of this._rows.values()) { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.dispose() }
        this._rows.clear()
    }
    private _row(name: string, joint: string, shared: BufferGeometry, plant = false): Row {
        const key = name + '/' + joint, old = this._rows.get(key)
        if (old && old.n < old.mesh.instanceMatrix.count) return old
        const room = old ? old.mesh.instanceMatrix.count * 2 : 16
        // the points are shared by all; what differs a thing is this mesh's own
        const g = new BufferGeometry()
        for (const [k, v] of Object.entries(shared.attributes)) g.setAttribute(k, v)
        const thing = new InstancedBufferAttribute(new Float32Array(room * 4), 4)
        g.setAttribute('aThing', thing)
        const mesh = new InstancedMesh2(g as any, (plant ? this._plants : this._material) as any, room)
        mesh.name = key
        mesh.frustumCulled = false
        mesh.castShadow = name !== 'field' && name !== 'turf' && name !== 'water'
        mesh.receiveShadow = true
        const row: Row = {mesh, thing, at: old?.at ?? new Map(), was: old?.was ?? new Map(), free: old?.free ?? [], n: 0}
        if (old) {
            mesh.instanceMatrix.array.set(old.mesh.instanceMatrix.array)
            thing.array.set(old.thing.array)
            row.n = old.n
            old.mesh.removeFromParent()
            old.mesh.geometry.dispose()
            old.mesh.dispose()
        }
        this._rows.set(key, row)
        this.viewer.scene.addObject(mesh as any, {addToRoot: true})
        return row
    }

    /** The place of a thing in a row's list: the one it had, or one that is free */
    private _at(row: Row, key: string): number {
        const {at, was, free} = row
        while (at.has(key)) key += '+'
        const i = was.get(key) ?? free.pop() ?? row.n++
        was.delete(key)
        at.set(key, i)
        return i
    }
    /** After the last thing: places that nobody took are empty, and free from the next picture on */
    private _settle(row: Row) {
        for (const i of row.was.values()) {
            // (no size, at a place where there is something: at 0, 0, 0 it would count in the size of the scene)
            row.mesh.instanceMatrix.array.fill(0, i * 16, i * 16 + 12)
            row.free.push(i)
        }
        row.was.clear()
        ;[row.at, row.was] = [row.was, row.at]
    }

    private _m = new Matrix4()
    private _t = new Matrix4()
    private _q = new Quaternion()
    private _e = new Euler()
    private _v = new Vector3()
    private _w = new Vector3()

    /** Puts the things of this moment on the stage; `picture` counts the pictures drawn so far */
    show(things: Thing[], frame: Frame, picture: number) {
        const {look} = this, shape = shapeOf(look), motion = option('motion', look.motion), set = option('set', look.set), fills = FILLS[set.fills]
        this._picNo = picture
        U.lookTime.value = this.time
        const front = !this._board && (look.view === 'front' || look.view === 'diorama'), blurred = option('effects', look.effects).fx.blur * (look.view === 'diorama' ? 1 : 0.45) > 0.5, lands: Thing[] = []
        for (let t of [...things, ...set.water && !this._board ? this._bank(frame) : [], ...this._air(frame)]) {
            let name = t.m
            if (set.deep && t.still) {
                // on a roof: the land and its towers lie below, and nothing else stands behind
                const off = this._board ? !!frame.clear && (Math.abs(t.x) > frame.clear[0] || Math.abs(t.z) > frame.clear[1]) : Math.abs(t.z) > 1.6
                if (name === 'field' || name === '@back' || name === '@far') t = {...t, y: t.y - set.deep + (name === '@back' ? hash(t.seed ?? 0, 51) * 7 : 0), s: name === '@back' ? 1.5 : t.s}
                else if (off && name !== '@sky') continue
            }
            if (set.deep && name.startsWith('ground')) name = name.replace('ground', 'deck')
            if (set.tall && (name === '@tall' || name === '@back') && typeof t.s === 'number') t = {...t, s: t.s * set.tall}
            if (name.startsWith('ground') && shape.grass && set.grass) for (const side of [1, -1]) {
                const n = Math.floor(hash(t.seed ?? 0, 13 + side) * 3), row = this._row('turf', 'lip' + n, this._turf.lip[n], true), i = this._at(row, `${t.x},${side}`)
                this._m.compose(this._w.set(t.x, t.y, 1.5 * side), this._q.setFromEuler(this._e.set(0, side > 0 ? 0 : Math.PI, 0)), this._v.set(1, 1, 1)).toArray(row.mesh.instanceMatrix.array, i * 16)
                row.thing.setXYZW(i, 0, 1, 0, 0)
            }
            if (name === 'field') {
                // a stream runs before a side-on game, the other bank beyond it
                if (set.water && t.z > 0 && !this._board) { this._lay('water', {...t, m: 'water', y: -1.25, z: 30}); continue }
                lands.push(t)
            }
            if (name === '@near' && !(front && blurred)) continue
            // (nothing stands in a board's rim)
            if (this._board && frame.clear && name[0] === '@' && Math.abs(t.x) < frame.clear[0] + 1.3 && Math.abs(t.z) < frame.clear[1] + 1.3) continue
            // (what is well out of the picture to either side)
            if (front && t.still && name !== 'field' && Math.abs(t.x - frame.focus[0]) > 13 + Math.max(0, -t.z) * 0.75) continue
            if (set.bare && (name === '@far' || name === '@sky' || name[0] === '@' && t.z < -9)) continue
            if (name[0] === '@') { const list = fills[name.slice(1) as Slot]; if (!list.length) continue; name = list[Math.floor(hash(t.seed ?? 0, 91) * list.length)] }
            this._place(t, motion.squash, motion.boil * (t.still ? 0 : 1))
            this._lay(name, t, motion.swing)
        }
        if (shape.grass && set.grass) for (const land of lands) this._grow(land, frame, set.grass)
        for (const r of this._rows.values()) {
            this._settle(r)
            r.mesh.count = r.n
            r.mesh.visible = r.was.size > 0
            r.mesh.instanceMatrix.needsUpdate = true
            r.thing.needsUpdate = true
        }
        this._aim(frame)
        this._picture.tick(motion.boil || option('effects', look.effects).fx.shake ? Math.floor(picture / (motion.fps ? 1 : 7)) : picture)
        this.viewer.renderManager.resetShadows()
        this.viewer.setDirty()
    }
    /** One thing, where `_place` put it */
    private _lay(name: string, t: Thing, swing = 1) {
        const model = MODELS[name], shape = shapeOf(this.look)
        if (!model) throw new Error('No model ' + name)
        if (name === 'water') this._place(t, 0, 0)
        const key = t.still ? `${t.x.toFixed(2)},${t.z.toFixed(2)},${t.seed}` : String(t.seed)
        for (const [joint, g] of buildModel(name, model, shape.id, shape)) {
            const plant = joint === LEAVES, row = this._row(name, joint, g, plant), i = this._at(row, key)
            const m = joint && !plant && model.joints ? this._limb(joint, model, t, swing) : this._m
            m.toArray(row.mesh.instanceMatrix.array, i * 16)
            row.thing.setXYZW(i, t.seed ?? 0, t.still ? 1 : 0, t.flash ?? 0, 0)
        }
    }
    /** Turf on a piece of land, tile by tile, where the camera looks */
    private _grow(land: Thing, f: Frame, share: number) {
        const [w, h, d] = land.s as [number, number, number], y = land.y + h / 2, [fx,, fz] = f.focus, wide = Math.max(...f.half) * 2.1 + 6, {near, far} = this._turf
        const x0 = Math.floor((fx - wide) / TILE), x1 = Math.ceil((fx + wide) / TILE), z0 = Math.max(land.z - d / 2, fz - 34), z1 = Math.min(land.z + d / 2, fz + (this._board ? 16 : 11))
        for (let i = x0; i <= x1; i++) for (let z = z0 + TILE / 2; z < z1; z += TILE) {
            const x = i * TILE, k = Math.round(z / TILE), seed = i * 31 + k * 17
            if (Math.abs(x - land.x) > w / 2 || f.clear && Math.abs(x) < f.clear[0] + TILE / 2 - 0.9 && Math.abs(z) < f.clear[1] + TILE / 2 - 0.9) continue
            if (hash(seed, 3) > share) continue
            const away = Math.hypot(x - fx, z - fz) > 15, list = away ? far : near, n = Math.floor(hash(seed, 5) * list.length), row = this._row('turf', (away ? 'far' : 'near') + n, list[n], true), at = this._at(row, `${i},${z}`)
            this._m.compose(this._w.set(x, y, z), this._q.setFromEuler(this._e.set(0, Math.floor(hash(seed, 7) * 4) * Math.PI / 2, 0)), this._v.set(1, 0.85 + hash(seed, 9) * 0.4, 1))
            this._m.toArray(row.mesh.instanceMatrix.array, at * 16)
            row.thing.setXYZW(at, 0, 1, 0, 0)
        }
    }
    /** Stones and reeds in the stream, along the wall's foot and in the gaps (where there is ground they are inside it) */
    private _bank(f: Frame): Thing[] {
        const out: Thing[] = []
        for (let i = Math.floor(f.focus[0]) - 13; i < f.focus[0] + 14; i++) {
            const k = hash(i, 61)
            if (k < 0.42) out.push({m: 'rock', x: i + hash(i, 62) * 0.8, y: -1.42, z: 1.75 + hash(i, 63) * 1.5, yaw: hash(i, 64) * 6.3, s: 0.45 + hash(i, 65) * 0.65, seed: i, still: true})
            if (k > 0.3 && k < 0.62) out.push({m: 'reed', x: i + 0.4 + hash(i, 66) * 0.5, y: -1.3, z: 1.7 + hash(i, 67) * 0.4, yaw: hash(i, 68) * 6.3, s: 0.6 + hash(i, 69) * 0.4, seed: i, still: true})
            if (hash(i, 70) < 0.5) out.push({m: 'rock', x: i + 0.2, y: -1.42, z: -1 + hash(i, 71) * 2, yaw: hash(i, 72) * 6.3, s: 0.5 + hash(i, 73) * 0.4, seed: i + 5, still: true})
        }
        return out
    }
    /** What drifts or falls through the picture: each its own way, round and round */
    private _air(f: Frame): Thing[] {
        const {air} = option('light', this.look.light), out: Thing[] = [], [fx, fy, fz] = f.focus, t = this.time
        if (!air) return out
        for (let i = 0; i < (air === 'rain' ? 150 : 34); i++) {
            const wide = 22, high = 11, speed = air === 'rain' ? 17 + hash(i, 3) * 6 : 0.35 + hash(i, 3) * 0.4, wrap = (v: number, n: number) => (v % n + n) % n
            const x = fx + wrap(hash(i, 1) * wide + t * (air === 'rain' ? 1.2 : -0.5 - hash(i, 5) * 0.4) - fx, wide) - wide / 2, y = fy + 5.5 - wrap(hash(i, 2) * high + t * speed, high), z = fz - 5 + hash(i, 4) * 10
            out.push({m: air === 'rain' ? 'drop' : air === 'petals' ? 'petal' : 'mote', x: x + (air === 'rain' ? 0 : Math.sin(t * 0.9 + i) * 0.5), y, z, yaw: t * hash(i, 6) * 2, s: 0.7 + hash(i, 7) * 0.6, seed: i})
        }
        return out
    }
    /** seconds of play shown */
    time = 0
    private _board = true
    /** a board is seen from other sides than a side-on game */
    setPlane(plane: 'board' | 'side') { this._board = plane === 'board'; this._behind.set = false }

    private _place(t: Thing, squash: number, boil: number) {
        const s = t.s ?? 1, v = this._v
        if (typeof s === 'number') v.setScalar(s)
        else v.set(...s)
        const k = Math.max(-0.92, (t.squash ?? 0) * (t.squash === -1 ? 1 : squash))
        if (k) { v.y *= 1 + k; const w = 1 / Math.sqrt(1 + Math.max(-0.75, k)); v.x *= w; v.z *= w }
        if (t.pose === 'duck') { v.y *= 0.56; v.x *= 1.25 }
        const h = (n: number) => boil ? (hash(this._picNo * 7 + n, (t.seed ?? 0) + n) - 0.5) * boil : 0
        this._e.set(h(1) * 0.07, (t.yaw ?? 0) + h(2) * 0.09, t.pose === 'flat' ? 0.7 : h(3) * 0.07 - (LEANS.has(t.m) ? t.pose === 'run' ? 0.16 : t.pose === 'air' ? 0.1 : 0 : 0), 'YXZ')
        this._m.compose(this._w.set(t.x + h(4) * 0.03, t.y, t.z + h(5) * 0.03), this._q.setFromEuler(this._e), v)
    }
    private _limb(joint: string, model: Model, t: Thing, swing: number): Matrix4 {
        const right = joint.endsWith('R'), beat = (t.t ?? 0) * Math.PI + (right ? Math.PI : 0), at = model.joints![joint], on = model.hangs?.[joint]
        const run = t.pose === 'run' || t.pose === 'duck', air = t.pose === 'air' || t.pose === 'flat'
        let x = 0, y = 0, z = 0
        if (joint.startsWith('leg')) z = run ? Math.sin(beat) * (model.hangs ? 1.05 : 0.85) * swing : air ? model.hangs ? right ? 1.35 : -0.55 : right ? -0.6 : 0.75 : 0
        // (a knee bends one way only: as the leg comes forward)
        else if (joint.startsWith('shin')) z = run ? -(0.2 + 0.95 * Math.max(0, Math.cos(beat))) * swing : air ? right ? -1.25 : -0.95 : 0
        else if (joint.startsWith('arm')) z = run ? -Math.sin(beat) * 0.95 * swing : air ? right ? 2 : -0.9 : Math.sin((t.t ?? 0) * 2.2) * 0.06
        else if (joint.startsWith('wing')) x = (right ? 1 : -1) * (Math.sin((t.t ?? 0) * 1.6) * 0.5 - 0.12) * swing
        else if (joint === 'body') z = -(t.t ?? 0)
        else if (joint === 'cloth') y = Math.sin((t.t ?? 0) * 3) * 0.22 * swing
        const own = new Matrix4().makeRotationFromEuler(this._e.set(x, y, z)).setPosition(...at).multiply(this._t.makeTranslation(-at[0], -at[1], -at[2]))
        return own.premultiply(on ? this._limb(on, model, t, swing) : this._m)
    }

    // ── the camera ───────────────────────────────────────────────────────────────────────────────────────────────────
    private _aim(f: Frame) {
        const cam = this.viewer.scene.mainCamera, view: ViewOption = option('view', this.look.view), canvas = this.viewer.canvas, aspect = Math.max(0.3, canvas.clientWidth / Math.max(1, canvas.clientHeight))
        const [round, down, lens] = this._board ? view.board : view.side, focus = this._focus.set(...f.focus)
        let yaw = round * rad, d: number
        const pitch = down * rad, tall = Math.tan(lens * rad / 2), wide = tall * aspect
        if (view.behind) {
            // behind the head, turning after it
            const want = -Math.PI / 2 + f.heading, b = this._behind
            if (!b.set) { b.yaw = want; b.set = true }
            b.yaw += Math.atan2(Math.sin(want - b.yaw), Math.cos(want - b.yaw)) * 0.12
            yaw = b.yaw
            d = 6.8
            focus.set(...f.hero).add(this._w.set(-Math.sin(yaw) * 2.6, 0.5, -Math.cos(yaw) * 2.6))
        } else {
            // as near as all that must be seen allows
            d = 0
            const back = this._v.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)), rx = Math.cos(yaw), rz = -Math.sin(yaw)
            const ux = -Math.sin(yaw) * Math.sin(pitch), uy = Math.cos(pitch), uz = -Math.cos(yaw) * Math.sin(pitch)
            for (const x of [-f.half[0], f.half[0]]) for (const y of [-f.half[1], f.half[1]]) for (const z of [-f.half[2], f.half[2]])
                d = Math.max(d, x * back.x + y * back.y + z * back.z + Math.max(Math.abs(x * rx + z * rz) / wide, Math.abs(x * ux + y * uy + z * uz) / tall))
        }
        cam.fov = lens
        cam.near = Math.max(0.3, d - 45)
        cam.far = d + 150
        cam.target.copy(focus)
        cam.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(d).add(focus)
        cam.updateProjectionMatrix()
        cam.setDirty()
        U.lookSnap.value.y = aspect

        // what follows from where one stands: the shadows' reach, the haze's start, the blur's focus, the lines' width
        const {sun, tune, look} = this, light = option('light', look.light), {fx} = option('effects', look.effects)
        const reach = Math.max(...f.half) * 2 + (this._board ? 12 : 16), step = 1
        const at = this._w.set(Math.round(focus.x / step) * step, 0, Math.round(focus.z / step) * step - (this._board ? 2 : 3))
        sun.position.copy(at).addScaledVector(U.lookSunDir.value, 70)
        sun.lookAt(at)
        if (Math.abs(sun.shadowFrustum - reach) > 0.5) sun.shadowFrustum = reach
        const thick = Math.max(0.2, tune.haze), bare = option('set', look.set).bare
        if (bare) U.lookHazeAt.value.set(d + 9, 9, 0, 0)
        else U.lookHazeAt.value.set(d + light.haze.from * DEEP / thick, light.haze.over * DEEP / thick, 0, 0)
        const dof = this.viewer.getPlugin(DepthOfFieldPlugin)!
        if (dof.enabled) {
            dof.setFocalPoint(focus, false)
            const half = this._board ? f.half[2] : 2.6
            this._band.value = half * 0.9
            dof.pass!.depthRange = half * 0.8 + 6
        }
        U.lookPoolAt.value.set(this._board ? focus.x : f.hero[0] + (light.beam ? 0 : 1.4), 0, focus.z)
        this._shine(f, light, d - cam.near)
        const size = this.viewer.renderManager.renderSize, scale = this.viewer.renderManager.renderScale
        const palette = option('palette', look.palette)
        U.lookDrawn.value.z = Math.max(0.6, size.y * scale / 1080)
        U.lookInk.value.w = option('surface', look.surface).surface.ink * tune.line * (fx.dots ? 1 : Math.max(0.6, size.y * scale / 1080))
        this._picture.set(fx, palette.ink, tune.line, size.x * scale, size.y * scale, [cam.far - cam.near, d - cam.near + 30, d - cam.near + 85])
    }

    /** The beam and the shafts, from the scene to the screen */
    private _shine(f: Frame, light: LightOption, off: number) {
        const u = this._picture.extraUniforms, cam = this.viewer.scene.mainCamera, k = f.half[1]
        cam.updateMatrixWorld()
        const on = (x: number, y: number, z: number) => this._v.set(x, y, z).project(cam as any)
        if (light.beam && !this._board) {
            const [x, y, z] = f.who ?? f.hero, top = on(x - 1.5, y + 6.5, z - 1.5), a = [top.x * 0.5 + 0.5, top.y * 0.5 + 0.5], foot = on(x + 0.25, y - 1.15, z - 0.4)
            u.picBeam.value.set(a[0], a[1], foot.x * 0.5 + 0.5, foot.y * 0.5 + 0.5)
            u.picBeamAt.value.set(0.42 / k, 0.95 / k, light.beam.k, off + 0.7)
            u.picGlow.value.set(light.beam.colour)
        } else u.picBeamAt.value.z = 0
        if (light.rays) {
            const s = this._v.copy(U.lookSunDir.value).transformDirection(cam.matrixWorldInverse), l = Math.hypot(s.x, s.y) || 1
            u.picRays.value.set(s.x / l, s.y / l, light.rays.k, off + 1.5)
            u.picGlow.value.set(light.rays.colour)
        } else u.picRays.value.z = 0
    }

    /** A depth either side of the focus that stays fully sharp (metres): the plugin's blur starts at the focus itself */
    private _sharpBand() {
        const {pass} = this.viewer.getPlugin(DepthOfFieldPlugin)!, band = this._band
        for (const m of [pass!.computeCocMaterial, pass!.material]) (m as any).registerMaterialExtensions([{
            extraUniforms: {lookBand: band},
            shaderExtender: (shader: {fragmentShader: string}) => {
                const line = /float coc\s*=\s*\(depth\s*-\s*focalDepthRange\.x\)\s*\/\s*focalDepthRange\.y;/
                if (!line.test(shader.fragmentShader)) console.error('look playground: the blur’s shader works its circle out another way')
                shader.fragmentShader = 'uniform float lookBand;\n' + shader.fragmentShader.replace(line, 'float coc = depth - focalDepthRange.x; coc = sign(coc) * max(0.0, abs(coc) - lookBand) / focalDepthRange.y;')
            },
            computeCacheKey: 'look-band',
            isCompatible: () => true,
        } as MaterialExtension])
    }

    /** The sky, as a picture all round: what one sees behind, and the soft light and reflections of the surroundings */
    private _sky(light: LightOption, own?: [string, string], paper?: string) {
        const {scene} = this.viewer, key = [light.id, own, paper].join()
        if (key === this._skyOf) return
        this._skyOf = key
        const W = 512, H = 256, data = new Float32Array(W * H * 4), top = new Color(own?.[0] ?? light.sky.top), low = new Color(own?.[1] ?? light.sky.low), glow = new Color(light.sky.glow), under = new Color(light.fill.ground).lerp(low, 0.4)
        const page = paper ? new Color(paper) : undefined, sun = U.lookSunDir.value, c = new Color(), haze = new Color(light.haze.colour)
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
            // (three.js: u from −x round by −z … atan2(z, x) / 2π + ½, v from below)
            const v = (y + 0.5) / H, up = Math.sin((v - 0.5) * Math.PI), flat = Math.cos((v - 0.5) * Math.PI), a = ((x + 0.5) / W - 0.5) * Math.PI * 2
            const toSun = Math.max(0, Math.cos(a) * flat * sun.x + up * sun.y + Math.sin(a) * flat * sun.z)
            c.copy(low).lerp(top, Math.pow(Math.max(0, up), 0.55))
            if (!own) c.lerp(haze, Math.max(0, 1 - Math.abs(up) * 7) * 0.35)
            if (up < 0) c.copy(low).lerp(under, Math.min(1, -up * 4))
            c.lerp(glow, Math.pow(toSun, 7) * 0.5)
            const disc = Math.pow(toSun, 900) * light.sun.power * 1.4 + Math.pow(toSun, 60) * 0.25
            if (page) c.copy(page)
            else {
                c.r += glow.r * disc; c.g += glow.g * disc; c.b += glow.b * disc
                if (light.sky.stars && up > 0.02 && hash(x * 3.7 + y * 911, 5) > 0.9975) c.lerp(new Color('#ffffff'), 0.35 + 0.65 * hash(x, y))
            }
            data.set([c.r, c.g, c.b, 1], (x + y * W) * 4)
        }
        const t = new DataTexture(data, W, H, RGBAFormat, FloatType)
        t.mapping = EquirectangularReflectionMapping
        t.minFilter = t.magFilter = LinearFilter
        t.needsUpdate = true
        t.name = 'look-sky'
        scene.environment = t as any
        scene.background = page ? null : t as any
        if (page) scene.setBackgroundColor(paper!)
    }
}
