import {
    ACESFilmicToneMapping, AgXToneMapping, BufferGeometry, Color, DataTexture, DirectionalLight2, EquirectangularReflectionMapping, Euler, FloatType, GBufferPlugin, HalfFloatType, HemisphereLight2,
    InstancedBufferAttribute, InstancedMesh2, LinearFilter, LinearToneMapping, MaterialExtension, Matrix4, NeutralToneMapping, PCFShadowMap, Quaternion, RGBAFormat, SSAOPlugin, ThreeViewer, TonemapPlugin, Vector3,
} from 'threepipe'
import {BloomPlugin, DepthOfFieldPlugin, SSGIPlugin} from '@threepipe/webgi-plugins'
import type {Frame, Slot, Thing} from './games/index.js'
import {hash} from './games/types.js'
import {BASE, EVEN, type LightOption, type Look, option, type Tune, type ViewOption} from './looks.js'
import {FILLS, MODELS, type Role, ROLES} from './models.js'
import {PicturePlugin} from './picture.js'
import {loadPhotos, lookMaterial, setSurface, U} from './shade.js'
import {buildModel} from './shapes.js'

// The stage puts a game's list of things on the screen in a look. It is the only part that knows both; the game never
// hears of the look, nor the look of the game.

const DEEP = 12 // metres one "depth of the scene" is, for haze and blur
const luminance = (c: Color) => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722
const rad = Math.PI / 180

/** One kind of model's one joint: all of them in one draw */
interface Row {mesh: InstancedMesh2, thing: InstancedBufferAttribute, n: number}

export class Stage {
    readonly viewer: ThreeViewer
    look: Look = {...BASE}
    tune: Tune = {...EVEN}
    readonly sun = new DirectionalLight2(0xffffff, 3)
    readonly fill = new HemisphereLight2(0xffffff, 0x888888, 1)
    private _material = lookMaterial()
    private _rows = new Map<string, Row>()
    private _picture: PicturePlugin
    private _ssgi?: InstanceType<typeof SSGIPlugin>
    private _band = {value: 0}
    private _skyOf = ''
    private _behind = {yaw: 0, set: false}
    private _picNo = 0
    private _focus = new Vector3()

    constructor(canvas: HTMLCanvasElement, phone: boolean) {
        this._picture = new PicturePlugin()
        const viewer = this.viewer = new ThreeViewer({
            canvas, msaa: true, renderScale: Math.min(phone ? 1.5 : 2, devicePixelRatio), tonemap: true,
            plugins: [GBufferPlugin, SSAOPlugin, BloomPlugin, DepthOfFieldPlugin, this._picture],
        })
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
        const shapeChanged = look.shape !== this.look.shape
        this.look = {...look}
        this.tune = {...tune}
        const {viewer} = this, set = option('set', look.set), palette = option('palette', look.palette), {surface} = option('surface', look.surface), light = option('light', look.light)
        const transport = option('transport', look.transport), {fx} = option('effects', look.effects), shape = option('shape', look.shape)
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
        const hazeColour = new Color(set.bare || mono ? palette.paper : light.day && palette.sky ? palette.sky[1] : light.haze.colour)
        U.lookHaze.value.set(hazeColour.r, hazeColour.g, hazeColour.b, set.bare ? 1 : Math.min(1, light.haze.most * Math.min(1, tune.haze)))

        // transport
        const ao = viewer.getPlugin(SSAOPlugin)!
        ao.enabled = transport.corners > 0 && tune.corners > 0
        if (ao.enabled) Object.assign(ao.pass!, {intensity: transport.corners * tune.corners, occlusionWorldRadius: 0.9, falloff: 1.3, numSamples: 8})
        if (transport.bounce && !this._ssgi) this._ssgi = viewer.addPluginSync(new SSGIPlugin(HalfFloatType, 0.5))
        if (this._ssgi) this._ssgi.enabled = transport.bounce

        // effects
        const tone = viewer.getPlugin(TonemapPlugin)!, bloom = viewer.getPlugin(BloomPlugin)!, dof = viewer.getPlugin(DepthOfFieldPlugin)!
        tone.toneMapping = {aces: ACESFilmicToneMapping, neutral: NeutralToneMapping, agx: AgXToneMapping, none: LinearToneMapping}[fx.curve]
        Object.assign(tone, {exposure: fx.exposure * tune.exposure, saturation: fx.saturation * tune.colour, contrast: fx.contrast})
        bloom.enabled = fx.glow[0] * tune.glow > 0
        if (bloom.enabled) Object.assign(bloom.pass!, {intensity: fx.glow[0] * tune.glow, threshold: fx.glow[1]})
        // (blur belongs to a long lens; the view's own share: a wide lens has little of it)
        const blur = fx.blur * tune.blur * (look.view === 'diorama' ? 1 : 0.45)
        dof.enabled = blur > 0.02
        if (dof.enabled) Object.assign(dof.pass!, {nearBlurScale: Math.min(1, 0.4 * blur), farBlurScale: Math.min(1, 0.13 * blur)})
        viewer.setDirty()
    }

    // ── the things ───────────────────────────────────────────────────────────────────────────────────────────────────
    private _clear() {
        for (const {mesh} of this._rows.values()) { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.dispose() }
        this._rows.clear()
    }
    private _row(name: string, joint: string, shared: BufferGeometry): Row {
        const key = name + '/' + joint, old = this._rows.get(key)
        if (old && old.n < old.mesh.instanceMatrix.count) return old
        const room = old ? old.mesh.instanceMatrix.count * 2 : 16
        // the points are shared by all; what differs a thing is this mesh's own
        const g = new BufferGeometry()
        for (const [k, v] of Object.entries(shared.attributes)) g.setAttribute(k, v)
        const thing = new InstancedBufferAttribute(new Float32Array(room * 4), 4)
        g.setAttribute('aThing', thing)
        const mesh = new InstancedMesh2(g as any, this._material as any, room)
        mesh.name = key
        mesh.frustumCulled = false
        mesh.castShadow = name !== 'field'
        mesh.receiveShadow = true
        const row: Row = {mesh, thing, n: 0}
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

    private _m = new Matrix4()
    private _j = new Matrix4()
    private _t = new Matrix4()
    private _q = new Quaternion()
    private _e = new Euler()
    private _v = new Vector3()
    private _w = new Vector3()

    /** Puts the things of this moment on the stage; `picture` counts the pictures drawn so far */
    show(things: Thing[], frame: Frame, picture: number) {
        const {look} = this, shape = option('shape', look.shape), motion = option('motion', look.motion), set = option('set', look.set), fills = FILLS[set.fills]
        this._picNo = picture
        for (const r of this._rows.values()) r.n = 0
        for (const t of things) {
            let name = t.m
            if (set.bare && (name === '@far' || name === '@sky' || name[0] === '@' && t.z < -9)) continue
            if (name[0] === '@') { const list = fills[name.slice(1) as Slot]; name = list[Math.floor(hash(t.seed ?? 0, 91) * list.length)] }
            const model = MODELS[name]
            if (!model) throw new Error('No model ' + name)
            this._place(t, motion.squash, motion.boil * (t.still ? 0 : 1))
            for (const [joint, g] of buildModel(name, model, shape.id, shape)) {
                const row = this._row(name, joint, g), i = row.n++
                const m = joint && model.joints ? this._limb(joint, model.joints[joint], t, motion.swing) : this._m
                m.toArray(row.mesh.instanceMatrix.array, i * 16)
                row.thing.setXYZW(i, t.seed ?? 0, t.still ? 1 : 0, t.flash ?? 0, 0)
            }
        }
        for (const r of this._rows.values()) {
            r.mesh.count = r.n
            r.mesh.visible = r.n > 0
            r.mesh.instanceMatrix.needsUpdate = true
            r.thing.needsUpdate = true
        }
        this._aim(frame)
        this._picture.tick(motion.boil || option('effects', look.effects).fx.shake ? Math.floor(picture / (motion.fps ? 1 : 7)) : picture)
        this.viewer.renderManager.resetShadows()
        this.viewer.setDirty()
    }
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
        this._e.set(h(1) * 0.07, (t.yaw ?? 0) + h(2) * 0.09, t.pose === 'flat' ? 0.7 : h(3) * 0.07, 'YXZ')
        this._m.compose(this._w.set(t.x + h(4) * 0.03, t.y, t.z + h(5) * 0.03), this._q.setFromEuler(this._e), v)
    }
    private _limb(joint: string, at: [number, number, number], t: Thing, swing: number) {
        const right = joint.endsWith('R'), beat = Math.sin((t.t ?? 0) * Math.PI + (right ? Math.PI : 0))
        const run = t.pose === 'run' || t.pose === 'duck', air = t.pose === 'air' || t.pose === 'flat'
        let x = 0, y = 0, z = 0
        if (joint.startsWith('leg')) z = run ? beat * 0.85 * swing : air ? right ? -0.6 : 0.75 : 0
        else if (joint.startsWith('arm')) z = run ? -beat * 0.8 * swing : air ? right ? 2.7 : -0.8 : Math.sin((t.t ?? 0) * 2.2) * 0.06
        else if (joint.startsWith('wing')) x = (right ? 1 : -1) * Math.sin((t.t ?? 0) * 1.6) * 0.75 * swing
        else if (joint === 'body') z = -(t.t ?? 0)
        else if (joint === 'cloth') y = Math.sin((t.t ?? 0) * 3) * 0.22 * swing
        this._j.makeRotationFromEuler(this._e.set(x, y, z)).setPosition(...at)
        this._j.multiply(this._t.makeTranslation(-at[0], -at[1], -at[2]))
        return this._j.premultiply(this._m)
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
            const half = this._board ? f.half[2] : 3
            this._band.value = half * 0.9
            dof.pass!.depthRange = half * 0.8 + 6
        }
        const size = this.viewer.renderManager.renderSize, scale = this.viewer.renderManager.renderScale
        const palette = option('palette', look.palette)
        this._picture.set(fx, palette.ink, tune.line, size.x * scale, size.y * scale, [cam.far - cam.near, d - cam.near + 30, d - cam.near + 85])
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
