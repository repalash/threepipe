import {
    attributeState,
    Color,
    ConstantAlphaFactor,
    ConstantColorFactor,
    CustomBlending,
    DataTexture,
    DepthTexture,
    DoubleSide,
    FloatType,
    FullScreenQuad,
    HalfFloatType,
    type ICamera,
    type IPipelinePass,
    type IScene,
    type IWebGLRenderer,
    type InstancedMesh,
    LessEqualCompare,
    LinearFilter,
    LinearMipmapLinearFilter,
    makeMeshProxy,
    type MaterialExtension,
    MathUtils,
    Matrix3,
    Matrix4,
    type Mesh,
    MeshBasicMaterial,
    MeshDepthMaterial,
    NearestFilter,
    NoBlending,
    onChange,
    OneMinusConstantAlphaFactor,
    OneMinusConstantColorFactor,
    OrthographicCamera,
    PerspectiveCamera,
    type PhysicalMaterial,
    PipelinePassPlugin,
    posedSphere,
    type ProgressivePlugin,
    type RectAreaLight,
    RenderManager,
    RGBAFormat,
    Scene,
    serialize,
    ShaderMaterial,
    type SkinnedMesh,
    shaderReplaceString,
    Sphere,
    syncMeshProxy,
    textureState,
    ThreeViewer,
    uiFolderContainer,
    uiSlider,
    uiToggle,
    UnsignedIntType,
    Vector2,
    Vector3,
    Vector4,
    WebGLRenderTarget,
} from 'threepipe'
import shadowPars from './shaders/areaShadow.pars.glsl'
import collect from './shaders/areaShadowCollect.glsl'
import pointsFrag from './shaders/areaShadowPoints.frag.glsl'
import surfaceVert from './shaders/areaShadowSurface.vert.glsl'
import surfaceFrag from './shaders/areaShadowSurface.frag.glsl'
import borderFrag from './shaders/areaShadowBorder.frag.glsl'

/** Van der Corput sequence in base `b` */
function halton(i: number, b: number) {
    let f = 1, r = 0
    while (i > 0) {
        f /= b
        r += f * (i % b)
        i = Math.floor(i / b)
    }
    return r
}

/**
 * Which views are drawn in a frame. The views are in groups, one for each light: after a change some or all of each group are
 * drawn, then in each frame a few more until all are there, then a few again, each with the next set of points on its light.
 */
export class ViewTurns {
    private _counts: number[] = []
    private _turns: number[] = []
    private _cursor = 0
    /** Views of each group that are drawn, the first ones of it */
    have: number[] = []

    get complete() { return this.have.every((n, i) => n >= this._counts[i]) }

    /** Starts again. `few`: views to draw at once for each group. @returns the views to draw now */
    start(counts: number[], few: number[] = counts): Set<number> {
        this._counts = [...counts]
        this.have = counts.map((n, i) => Math.min(n, Math.max(1, few[i])))
        this._turns = new Array(counts.reduce((a, b) => a + b, 0)).fill(1)
        this._cursor = 0
        const views = new Set<number>()
        let first = 0
        this.have.forEach((n, i) => {
            for (let j = 0; j < n; j++) views.add(first + j)
            first += counts[i]
        })
        return views
    }

    /** The views to draw in the next frame */
    next(amount: number): Set<number> {
        const views = new Set<number>(), total = this._turns.length
        amount = Math.min(total, Math.max(1, amount))
        while (views.size < amount && !this.complete) {
            // of the groups that miss some, the one with the smallest share of its views. A light without shadows has no views
            const missing = [...this._counts.keys()].filter(i => this.have[i] < this._counts[i])
            const group = missing.reduce((a, b) => this.have[b] * this._counts[a] < this.have[a] * this._counts[b] ? b : a)
            let first = 0
            for (let i = 0; i < group; i++) first += this._counts[i]
            views.add(first + this.have[group]++)
        }
        if (!views.size) {
            for (let i = 0; i < amount; i++) {
                views.add(this._cursor)
                this._turns[this._cursor]++
                this._cursor = (this._cursor + 1) % total
            }
        }
        return views
    }

    /** How many times the view was drawn, from 1 */
    of(view: number) { return this._turns[view] }

    /** The order of the points in a group: any first few of them are spread over all */
    static Spread(i: number, count: number) {
        const gcd = (a: number, b: number): number => b ? gcd(b, a % b) : a
        let step = Math.max(1, Math.round(count * 0.381966))
        while (gcd(step, count) > 1) step++
        return i * step % count
    }
}

/** The most views that are drawn in a frame */
const MAX_NEW = 64
/** Views that were drawn in this frame, by light with the ambient light last, and whether something changed: then how many there are of it in all */
interface Fresh {fresh: number[], whole?: number[]}
/** Shadows that are collected over frames. `seen`: how many views are in them, for the first three area lights and the ambient light */
interface Collected {target: WebGLRenderTarget, seen: number[], drop: () => void}
interface Surface extends Collected {sums: [WebGLRenderTarget, WebGLRenderTarget], size: number, uv: string, lights: number, displaced: string, material: ShaderMaterial, proxy: Mesh}
/** A UV set where each triangle has its own place, and how it is laid out in a square */
interface Layout {uv: string, size: number, scale: [number, number], offset: [number, number]}

const materialsOf = (mesh: Mesh) => (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as PhysicalMaterial[]

/** All that the depth of a caster depends on, to know when to draw it again */
export function casterState(mesh: Mesh): unknown[] {
    const g = (mesh.userData.__areaShadowGeometry ?? mesh.geometry) as Mesh['geometry']
    // positions, normals for displacement, UVs of cutouts, weights of bones
    const state: unknown[] = [mesh, g, ...Object.values(g.attributes).flatMap(a => attributeState(a as any)), ...attributeState(g.index), g.drawRange.start, g.drawRange.count,
        mesh.userData.__areaShadowMaterial, mesh.userData.__areaShadowVersion, ...mesh.matrixWorld.elements, ...mesh.morphTargetInfluences ?? []]
    // hair has a material of its own for the shadows: that its visible one compiles again changes nothing
    const own = mesh.userData.__areaShadowMaterial as ShaderMaterial | undefined
    for (const m of materialsOf(mesh)) state.push(m, (own ?? m).version, m.visible, m.opacity, m.alphaTest, ...textureState(m.map), ...textureState(m.alphaMap), ...textureState(m.displacementMap), m.displacementScale, m.displacementBias)
    if (Array.isArray(mesh.material)) for (const group of g.groups) state.push(group.start, group.count, group.materialIndex)
    const instanced = mesh as InstancedMesh, skeleton = (mesh as SkinnedMesh).skeleton
    if (instanced.isInstancedMesh) state.push(instanced.count, ...attributeState(instanced.instanceMatrix), ...textureState(instanced.morphTexture))
    if (skeleton) for (const bone of skeleton.bones) state.push(...bone.matrixWorld.elements)
    return state
}

/** How far the displacement map of a mesh moves its surface at most, for one with values from 0 to 1 */
function displacementOf(mesh: Mesh) {
    let far = 0
    for (const m of materialsOf(mesh)) if (m?.displacementMap) far = Math.max(far, Math.abs(m.displacementBias), Math.abs(m.displacementScale + m.displacementBias))
    if (far && (mesh as InstancedMesh).isInstancedMesh) {
        // each instance has its own size
        let most = 0
        for (let i = 0; i < (mesh as InstancedMesh).count; i++) {
            (mesh as InstancedMesh).getMatrixAt(i, M)
            most = Math.max(most, M.getMaxScaleOnAxis())
        }
        far *= most
    }
    return far
}
const M = new Matrix4(), DISPLACED = new Sphere()

/** The sphere around a caster in its own space, with all its instances, its displacement, and in the pose of its skeleton. Do not change it */
export function casterSphere(mesh: Mesh): Sphere {
    const sphere = undisplacedSphere(mesh), far = displacementOf(mesh)
    if (!far) return sphere
    DISPLACED.copy(sphere).radius += far
    return DISPLACED
}

function undisplacedSphere(mesh: Mesh): Sphere {
    const instanced = mesh as InstancedMesh
    if (instanced.isInstancedMesh) {
        if (!instanced.boundingSphere) instanced.computeBoundingSphere()
        return instanced.boundingSphere!
    }
    if ((mesh as SkinnedMesh).isSkinnedMesh && (mesh as SkinnedMesh).skeleton) return posedSphere(mesh as SkinnedMesh)
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere()
    return mesh.geometry.boundingSphere!
}

/** Points on a square (-1 to 1), a jittered grid as close to square cells as `aspect` (width / height) allows. */
export function areaSamples(count: number, aspect: number, frame: number): [number, number][] {
    let nx = 1
    for (let k = 1; k <= count; k++) if (count % k === 0 && Math.abs(Math.log(k / (count / k) / aspect)) < Math.abs(Math.log(nx / (count / nx) / aspect))) nx = k
    const ny = count / nx, a = halton(frame, 2), b = halton(frame, 3)
    return Array.from({length: count}, (_, i) => {
        const x = i % nx, y = Math.floor(i / nx)
        // each row starts at another part of the cell (Kensler 2013), so the samples of a frame don't line up
        return [2 * (x + (a + y / ny) % 1) / nx - 1, 2 * (y + (b + x / nx) % 1) / ny - 1]
    })
}

/** Directions spread evenly over the sphere, turned for each frame. */
export function ambientDirections(count: number, frame: number): Vector3[] {
    const a = halton(frame, 2), b = halton(frame, 3)
    return Array.from({length: count}, (_, i) => {
        const y = 1 - 2 * (i + a) / count, r = Math.sqrt(Math.max(0, 1 - y * y)), f = 2 * Math.PI * ((i * 0.61803398875 + b) % 1)
        return new Vector3(r * Math.cos(f), y, r * Math.sin(f))
    })
}

class AreaShadowPass implements IPipelinePass<'areaShadow'> {
    readonly passId = 'areaShadow'
    before = ['render']
    after = []
    required = ['render']
    enabled = true
    needsSwap = false
    clear = false
    renderToScreen = false
    readonly isPass = true
    onDirty: (() => void)[] = []
    constructor(public beforeRender: (scene: IScene, camera: ICamera) => void, public render: (renderer: IWebGLRenderer) => void) {}
    setSize() { return }
    setDirty = () => this.onDirty.forEach(f => f())
    dispose() { this.onDirty = [] }
}

/**
 * Area Light Shadow Plugin
 *
 * Soft shadows for `RectAreaLight`, which three.js draws without shadows, and for the ambient light and the environment
 * (ambient occlusion from the geometry, not from the screen).
 *
 * The depth of the scene is drawn from many points on each light into one texture, and every point of a surface looks up
 * how many of them it sees. The points move from frame to frame, so a still image that accumulates (ProgressivePlugin)
 * converges to the exact soft shadow of the light. All views are drawn when a light or a caster changes. While a still
 * image accumulates only {@link refresh} of them are drawn in each frame, and none while only the camera moves.
 *
 * On a mesh with `userData.areaShadowMap` (the size of a texture, like 512) the shadows are collected in its UVs, where each
 * triangle needs its own place: then they have no noise, and stay when the camera moves. SkinPlugin and HairPlugin do it.
 *
 * Casters are the meshes with `castShadow`. One that moves its vertices in its own shader sets the material that draws its
 * depth in `userData.__areaShadowMaterial`. A light with `userData.areaShadow = false` gets no shadows.
 * @category Plugins
 */
@uiFolderContainer('Area Light Shadows')
export class AreaLightShadowPlugin extends PipelinePassPlugin<AreaShadowPass, 'areaShadow'> {
    static readonly PluginType = 'AreaLightShadowPlugin'
    readonly passId = 'areaShadow'

    /** Points on each area light. More is smoother in motion. */
    @uiSlider('Views per light', [1, 32], 1) @onChange(AreaLightShadowPlugin.prototype.setDirty)
    @serialize() views = 12

    /** Directions for the ambient light. 0: no ambient occlusion. */
    @uiSlider('Ambient views', [0, 48], 1) @onChange(AreaLightShadowPlugin.prototype.setDirty)
    @serialize() ambientViews = 16

    /** Width of the depth texture, for all views together */
    @uiSlider('Texture size', [1024, 8192], 1024) @onChange(AreaLightShadowPlugin.prototype.setDirty)
    @serialize() size = 4096

    /** Offset of the lookup along the normal, in texels */
    @uiSlider('Normal bias', [0, 4]) @onChange(AreaLightShadowPlugin.prototype.setDirty)
    @serialize() normalBias = 1.2

    /** Move the points on the lights in each frame of a still image */
    @uiToggle('Accumulate') @onChange(AreaLightShadowPlugin.prototype.setDirty)
    @serialize() accumulate = true

    /**
     * Views of each light that are drawn at once when a light or a caster moves (and twice as many of the ambient light),
     * for speed: the others come in the next frames. Only with ProgressivePlugin, which averages them. 0: all at once.
     */
    @uiSlider('Views, moving', [0, 32], 1) @onChange(AreaLightShadowPlugin.prototype.setDirty)
    @serialize() movingViews = 2

    /** Views that are drawn again in each frame of a still image, with new points on the lights */
    @uiSlider('Refresh per frame', [1, 32], 1) @onChange(AreaLightShadowPlugin.prototype.setDirty)
    @serialize() refresh = 4

    /**
     * Frames after a change that go on adding new points on the lights. Then the shadows are done, and nothing of them is drawn
     * again until a light or a caster moves: the camera is no such change.
     */
    @uiSlider('Frames', [8, 256], 1) @onChange(AreaLightShadowPlugin.prototype.setDirty)
    @serialize() frames = 64

    /**
     * Views that a pixel looks up for each light, another few in each frame: the rest is averaged over the frames
     * (ProgressivePlugin, TemporalAAPlugin). 0: all of them, without noise in a single frame. Hair, skin and meshes with
     * `userData.areaShadowMap` have their shadows collected on them, without noise. A material can have its own number, in
     * `userData.areaShadowPerPixel`.
     */
    @uiSlider('Views per pixel', [0, 32], 1) @onChange(AreaLightShadowPlugin.prototype.setDirty)
    @serialize() perPixel = 4

    /**
     * The part of the scene that needs the shadows, in world space. Without it, all the casters. Set it to the people in a
     * scene with a large floor, as the texture is shared by everything in it.
     */
    bounds: Sphere | null = null

    private _target?: WebGLRenderTarget
    private _views?: DataTexture
    private _scene = new Scene()
    private _proxies = new WeakMap<Mesh, Mesh>()
    private _depth = new MeshBasicMaterial({colorWrite: false, side: DoubleSide})
    private _hidden = new MeshBasicMaterial({visible: false})
    private _cutouts = new WeakMap<PhysicalMaterial, MeshDepthMaterial>()

    /** The material that draws the depth of a caster: with its holes, when it has some (leaves, hair cards), and its displacement */
    private _depthOf(m: PhysicalMaterial) {
        if (!m.visible) return this._hidden
        const holes = m.alphaTest > 0 && !!(m.map || m.alphaMap)
        if (!holes && !m.displacementMap) return this._depth
        let depth = this._cutouts.get(m)
        if (!depth) {
            this._cutouts.set(m, depth = new MeshDepthMaterial({name: 'AreaShadowCutout', colorWrite: false, side: DoubleSide}))
            const made = depth
            m.addEventListener('dispose', () => made.dispose())
        }
        const next = {map: holes ? m.map : null, alphaMap: holes ? m.alphaMap : null, alphaTest: holes ? m.alphaTest : 0, displacementMap: m.displacementMap}
        if (depth.map !== next.map || depth.alphaMap !== next.alphaMap || depth.displacementMap !== next.displacementMap || depth.alphaTest > 0 !== holes) depth.needsUpdate = true
        Object.assign(depth, next)
        depth.displacementScale = m.displacementScale
        depth.displacementBias = m.displacementBias
        depth.opacity = m.opacity
        return depth
    }

    private _perspective = new PerspectiveCamera()
    private _parallel = new OrthographicCamera()
    private _renderScene?: IScene
    private _renderCamera?: ICamera
    /** What the views were drawn with */
    private _state: unknown[] = []
    private _turns = new ViewTurns()
    /** Counts the draws of the shadows, for what depends on them */
    version = 0
    /** Frames since the last change */
    private _step = 0
    /** Area lights of the last frame, part of the program of the materials */
    private _lightCount = 0

    private _uniforms = {
        areaShadowMap: {value: null as any},
        areaShadowViews: {value: null as any},
        areaShadowSubset: {value: new Vector3(1, 1, 0)},
        areaShadowPoints: {value: null as any},
        areaShadowBaked: {value: null as any},
        areaShadowBakedUv: {value: new Vector4()},
        areaShadowNew: {value: Array.from({length: MAX_NEW}, () => new Vector2())},
        areaShadowNewCount: {value: 0},
        areaShadowRange: {value: [new Vector2()]},
        areaShadowBias: {value: new Vector2(1.2, 0.0005)},
    }

    constructor() {
        super()
        this._scene.matrixAutoUpdate = this._scene.matrixWorldAutoUpdate = false
        this._depth.name = 'AreaShadowDepth'
        for (const c of [this._perspective, this._parallel]) c.matrixAutoUpdate = c.matrixWorldAutoUpdate = false
    }

    protected _createPass() {
        return new AreaShadowPass((scene, camera) => {
            this._renderScene = scene
            this._renderCamera = camera
            const lights = this._lights(scene, camera)
            if (lights.length !== this._lightCount) {
                this._lightCount = lights.length
                this.materialExtension.setDirty?.()
            }
            this._job = this._plan()
        }, (renderer) => this._render(renderer))
    }

    /** In the order of the `rectAreaLights` uniform: as three.js walks the scene. */
    private _lights(scene: IScene, camera: ICamera): RectAreaLight[] {
        const lights: RectAreaLight[] = []
        scene.traverseVisible((o: any) => {
            if (o.isRectAreaLight && o.layers.test(camera.layers)) lights.push(o)
        })
        return lights
    }

    private _job?: ReturnType<AreaLightShadowPlugin['_plan']>

    /**
     * What to draw in this frame. It is worked out before any pass is drawn: what depends on the shadows, like the light on
     * skin, sees by {@link version} that they change in this frame.
     */
    private _plan() {
        const scene = this._renderScene, camera = this._renderCamera, manager = this._viewer?.renderManager
        if (!scene || !camera || !manager) return undefined
        scene.updateMatrixWorld()
        const casters: Mesh[] = [], all = new Sphere(), s = new Sphere()
        all.makeEmpty()
        // meshes that keep their shadows at points (hair), also those that cast none themselves
        const keepers: Mesh[] = [], surfaces: Mesh[] = [], others = new Set<PhysicalMaterial>()
        scene.traverseVisible((o: any) => {
            if (o.isMesh && o.geometry.userData.__areaShadowPoints && o.layers.test(camera.layers)) keepers.push(o)
            if (o.isMesh && o.receiveShadow && o.layers.test(camera.layers)) {
                if (this._layoutOf(o)) surfaces.push(o)
                else for (const m of materialsOf(o)) others.add(m)
            }
            if (!o.isMesh || !o.castShadow || !o.layers.test(camera.layers)) return
            if (!materialsOf(o).some(m => m?.visible) || o.isBatchedMesh || o.userData.areaShadow === false) return
            casters.push(o)
            const sphere = casterSphere(o)
            all.union(s.copy(sphere).applyMatrix4(o.matrixWorld))
        })
        for (const mesh of surfaces) {
            const m = mesh.material as PhysicalMaterial, {uv} = this._layoutOf(mesh)!
            // without the look-ups in many views, which slow the shader down also when it does not come to them
            const only = !others.has(m)
            if (m.userData.__areaShadowBaked === uv && m.userData.__areaShadowBakedOnly === only) continue
            m.userData.__areaShadowBaked = uv
            m.userData.__areaShadowBakedOnly = only
            m.needsUpdate = true
        }
        // a mesh that keeps its shadows no more: its material looks them up again
        for (const m of others) {
            if (!m?.userData.__areaShadowBaked || surfaces.some(o => o.material === m as any)) continue
            delete m.userData.__areaShadowBaked
            delete m.userData.__areaShadowBakedOnly
            m.needsUpdate = true
        }
        const lights = this._lights(scene, camera)
        const bounds = this.bounds ?? all
        const u = this._uniforms
        while (u.areaShadowRange.value.length < lights.length + 1) u.areaShadowRange.value.push(new Vector2())
        u.areaShadowRange.value.length = lights.length + 1
        const count = casters.length && bounds.radius > 0 ? lights.map(l => l.userData.areaShadow === false ? 0 : this.views) : lights.map(() => 0)
        const ambient = casters.length && bounds.radius > 0 ? this.ambientViews : 0
        const total = count.reduce((a, b) => a + b, 0) + ambient
        // which views of each light there are
        const setRanges = (have: number[]) => {
            let first = 0
            ;[...count, ambient].forEach((n, i) => {
                u.areaShadowRange.value[i].set(first, have[i] ?? 0)
                first += n
            })
            const by = (n: number) => this.perPixel > 0 && isFinite(n) ? Math.max(1, Math.round(n / this.perPixel)) : 1
            u.areaShadowSubset.value.set(by(Math.min(...have.slice(0, -1).filter(n => n > 0))), by(have[lights.length]), manager.frameCount % 1024)
        }
        u.areaShadowBias.value.x = this.normalBias
        for (const [mesh, map] of this._points) if (!keepers.includes(mesh)) map.drop()
        for (const [mesh, map] of this._surfaces) if (!surfaces.includes(mesh)) map.drop()
        if (!total) {
            // the last shadows are gone: that is a change too, for what is made with them
            if (this._state.length) this.version++
            this._state = []
            setRanges([...count, 0].map(() => 0))
            return {camera, casters, keepers, surfaces, lights, bounds, count, ambient, total, whole: false, drawn: new Set<number>()}
        }
        const state: unknown[] = [this.size, this.views, this.ambientViews, camera.layers.mask, ...bounds.center.toArray(), bounds.radius]
        for (const l of lights) state.push(l, l.width, l.height, l.userData.areaShadow, ...l.matrixWorld.elements)
        for (const mesh of casters) state.push(...casterState(mesh))
        for (const mesh of keepers) state.push(mesh, mesh.geometry, mesh.userData.__areaShadowVersion, ...mesh.matrixWorld.elements)
        for (const mesh of surfaces) if (!casters.includes(mesh)) state.push(...casterState(mesh))
        for (const mesh of surfaces) state.push(...Object.values(this._layoutOf(mesh)!).flat())
        const made = this._prepare(total)
        const whole = made || state.length !== this._state.length || state.some((v, i) => v !== this._state[i])
        this._state = state
        // the first frame after a change of anything, like the camera, is not one of a still image yet
        const settles = this.accumulate && !!this._viewer?.getPlugin<ProgressivePlugin>('ProgressivePlugin')
        this._step = whole ? 0 : this._step
        if (!whole && !(this.accumulate && manager.frameCount > 0 && this._step < this.frames)) {
            setRanges(this._turns.have)
            return undefined
        }
        // while things change a few views do: more come in the frames after it, which average with this one
        const few = (n: number, share: number) => settles && this.movingViews > 0 ? Math.min(n, share) : n
        const drawn = whole ? this._turns.start([...count, ambient], [...count.map(n => few(n, this.movingViews)), few(ambient, 2 * this.movingViews)]) : this._turns.next(this.refresh)
        setRanges(this._turns.have)
        this._step++
        this.version++
        return {camera, casters, keepers, surfaces, lights, bounds, count, ambient, total, whole, drawn}
    }

    private _render(renderer: IWebGLRenderer) {
        if (!this._job) return
        const {camera, casters, keepers, surfaces, lights, bounds, count, ambient, total, whole, drawn} = this._job, u = this._uniforms
        this._job = undefined
        if (!total) {
            for (const mesh of keepers) this._drawPoints(renderer, mesh, lights.length, undefined)
            for (const [, map] of this._surfaces) map.drop()
            return
        }
        const target = this._target!, data = this._views!.image.data as unknown as Float32Array
        const grid = Math.ceil(Math.sqrt(total)), tile = Math.floor(this.size / grid)
        this._scene.children.length = 0
        for (const mesh of casters) {
            let proxy = this._proxies.get(mesh)
            const geometry = (mesh.userData.__areaShadowGeometry ?? mesh.geometry)
            if (!proxy || proxy.geometry !== geometry) {
                proxy = makeMeshProxy(mesh, this._depth)
                proxy.geometry = geometry
                this._proxies.set(mesh, proxy)
            }
            proxy.material = mesh.userData.__areaShadowMaterial ?? (Array.isArray(mesh.material) ? mesh.material.map(m => this._depthOf(m as any)) : this._depthOf(mesh.material as any))
            syncMeshProxy(proxy, mesh, camera.layers.mask)
            this._scene.children.push(proxy)
        }

        const last = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel()
        const autoClear = renderer.autoClear, xr = renderer.xr.enabled
        renderer.xr.enabled = false
        renderer.autoClear = false
        if (whole) {
            target.scissorTest = false
            target.viewport.set(0, 0, this.size, this.size)
            renderer.setRenderTarget(target)
            renderer.clear(true, true, false)
        } else target.scissorTest = true
        let k = 0
        const m = new Matrix4()
        const draw = (view: PerspectiveCamera | OrthographicCamera, texel: number) => {
            const x = k % grid * tile, y = Math.floor(k / grid) * tile
            view.layers.mask = camera.layers.mask
            view.matrixWorldInverse.copy(view.matrixWorld).invert()
            view.updateProjectionMatrix()
            target.viewport.set(x, y, tile, tile)
            target.scissor.set(x, y, tile, tile)
            renderer.setRenderTarget(target)
            if (!whole) renderer.clear(true, true, false)
            renderer.render(this._scene, view)
            m.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse).toArray(data, 20 * k)
            data.set([x / this.size, y / this.size, tile / this.size, texel], 20 * k + 16)
        }
        renderer.renderWithModes({
            shadowMapRender: false, backgroundRender: false, sceneRender: true, opaqueRender: true,
            transparentRender: false, transmissionRender: false, mainRenderPass: false,
        }, () => {
            const c = bounds.center, r = bounds.radius, p = new Vector3(), up = new Vector3()
            lights.forEach((light, i) => {
                if (!count[i]) return
                for (let j = 0; j < count[i]; j++, k++) {
                    if (!drawn.has(k)) continue
                    const [x, y] = areaSamples(count[i], light.width / light.height, this._turns.of(k) + 7 * i)[ViewTurns.Spread(j, count[i])]
                    p.set(x * light.width / 2, y * light.height / 2, 0).applyMatrix4(light.matrixWorld)
                    const d = Math.max(p.distanceTo(c), r * 1.02), v = this._perspective
                    const half = Math.asin(Math.min(0.999, r / d))
                    v.fov = MathUtils.RAD2DEG * 2 * half
                    v.aspect = 1
                    v.near = Math.max(d - r, 0.02 * r)
                    v.far = d + r
                    look(v, p, c, up)
                    draw(v, 2 * Math.tan(half) / tile)
                }
            })
            for (let j = 0; j < ambient; j++, k++) {
                if (!drawn.has(k)) continue
                const d = ambientDirections(ambient, this._turns.of(k))[ViewTurns.Spread(j, ambient)]
                const v = this._parallel
                v.left = v.bottom = -r
                v.right = v.top = r
                v.near = 0
                v.far = 2 * r
                look(v, p.copy(c).addScaledVector(d, r), c, up)
                draw(v, 2 * r / tile)
            }
        })
        this._scene.children.length = 0
        this._views!.needsUpdate = true
        u.areaShadowMap.value = target.depthTexture
        u.areaShadowViews.value = this._views
        const news: [number, number][] = [], all = [...count, ambient].map(() => 0)
        let group = 0, end = 0
        for (let view = 0; view < total; view++) {
            while (view >= end) end += [...count, ambient][group++]
            if (!drawn.has(view)) continue
            news.push([view, group - 1])
            all[group - 1]++
        }
        // as many as the shader takes at once, then the others
        for (let from = 0; from < news.length; from += MAX_NEW) {
            const some = news.slice(from, from + MAX_NEW), fresh = all.map((_, g) => some.filter(v => v[1] === g).length)
            some.forEach((v, i) => u.areaShadowNew.value[i].set(...v))
            u.areaShadowNewCount.value = some.length
            const now: Fresh = {fresh, whole: whole && !from ? all : undefined}
            for (const mesh of keepers) this._drawPoints(renderer, mesh, lights.length, now)
            for (const mesh of surfaces) this._drawSurface(renderer, mesh, lights.length, now, camera)
        }
        renderer.autoClear = autoClear
        renderer.xr.enabled = xr
        renderer.setRenderTarget(last, face, mip)
    }

    private _points = new Map<Mesh, Collected>()
    private _pointsQuad = new FullScreenQuad()
    private _pointsMaterial?: ShaderMaterial

    /** The first three area lights and the ambient light: how much of what was collected before stays, and how much comes now */
    private _weigh(map: Collected, lights: number, {fresh, whole}: Fresh) {
        const four = (views: number[]) => [0, 1, 2].map(i => i < lights ? views[i] : 0).concat(views[lights])
        const now = four(fresh), all = whole && four(whole)
        // after a change the shadows of before go in a few frames, which looks like a light that moves and not like a new start.
        // Without the frames after it, they would stay
        if (all) map.seen = map.seen.map((v, i) => this.accumulate ? Math.min(v, 2 * all[i]) : 0)
        const before = [...map.seen]
        map.seen = before.map((v, i) => v + now[i])
        return {before, now}
    }

    /**
     * The shadows at the points of a mesh that keeps them in a texture (`geometry.userData.__areaShadowPoints`), like hair:
     * strands lie on top of each other many times in each pixel, so a look up for each of them in each pixel is slow.
     * Without `fresh` there are no shadows, all points are lit.
     */
    private _drawPoints(renderer: IWebGLRenderer, mesh: Mesh, lights: number, fresh: Fresh | undefined) {
        const g = mesh.geometry, points = g.userData.__areaShadowPoints as DataTexture, {width, height} = points.image
        let map = this._points.get(mesh)
        if (map && (map.target.width !== width || map.target.height !== height)) {
            map.drop()
            map = undefined
        }
        if (!map) {
            const target = new WebGLRenderTarget(width, height, {type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false, depthBuffer: false})
            target.texture.name = 'areaShadowPoints'
            const drop = () => {
                target.dispose()
                this._points.delete(mesh)
                g.removeEventListener('dispose', drop)
            }
            g.addEventListener('dispose', drop)
            this._points.set(mesh, map = {target, seen: [0, 0, 0, 0], drop})
        }
        if (!fresh) {
            const last = renderer.getRenderTarget(), color = renderer.getClearColor(new Color()), alpha = renderer.getClearAlpha()
            map.seen = [0, 0, 0, 0]
            renderer.setClearColor(0xffffff, 1)
            renderer.setRenderTarget(map.target)
            renderer.clear(true, false, false)
            renderer.setClearColor(color, alpha)
            renderer.setRenderTarget(last)
            return
        }
        if (this._pointsMaterial?.defines.AREA_SHADOW_LIGHTS !== lights) {
            this._pointsMaterial?.dispose()
            this._pointsMaterial = new ShaderMaterial({
                defines: {['AREA_SHADOW_LIGHTS']: lights, ['AREA_SHADOW_NEW']: MAX_NEW},
                uniforms: {...this._uniforms, points: {value: null}, pointsMatrix: {value: new Matrix4()}},
                vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
                fragmentShader: `#define AREA_SHADOW_ALL_VIEWS\n${shadowPars}\n${collect}\n${pointsFrag}`,
                depthTest: false, depthWrite: false, toneMapped: false, transparent: true,
                // each light by its own weight
                blending: CustomBlending, blendSrc: ConstantColorFactor, blendDst: OneMinusConstantColorFactor, blendSrcAlpha: ConstantAlphaFactor, blendDstAlpha: OneMinusConstantAlphaFactor,
            })
        }
        const m = this._pointsMaterial!, {before, now} = this._weigh(map, lights, fresh)
        const share = before.map((v, i) => now[i] ? now[i] / (v + now[i]) : v ? 0 : 1)
        m.blendColor.setRGB(share[0], share[1], share[2])
        m.blendAlpha = share[3]
        m.uniforms.points.value = points
        m.uniforms.pointsMatrix.value.copy(mesh.matrixWorld)
        renderer.setRenderTarget(map.target)
        this._pointsQuad.material = m
        this._pointsQuad.render(renderer)
    }

    private _surfaces = new Map<Mesh, Surface>()
    private _surfaceScene = new Scene()
    private _border?: ShaderMaterial

    /** Where the shadows of a mesh are collected: in its UVs, for `userData.areaShadowMap`, or as another plugin says */
    private _layoutOf(mesh: Mesh): Layout | undefined {
        const size = mesh.userData.areaShadowMap as number | undefined
        const layout = mesh.userData.__areaShadowUv as Layout | undefined ?? (size ? {uv: 'uv', size, scale: [1, 1], offset: [0, 0]} : undefined)
        return layout && mesh.geometry.attributes[layout.uv] && !(mesh as InstancedMesh).isInstancedMesh && !Array.isArray(mesh.material) ? layout : undefined
    }

    /** Adds the new views to the shadows on a mesh, in its UV space */
    private _drawSurface(renderer: IWebGLRenderer, mesh: Mesh, lights: number, fresh: Fresh, camera: ICamera) {
        const layout = this._layoutOf(mesh)!, {uv, size, scale, offset} = layout
        let map = this._surfaces.get(mesh)
        const {displacementMap, displacementScale, displacementBias} = mesh.material as PhysicalMaterial, displaced = displacementMap ? 'uv' + (displacementMap.channel || '') : ''
        if (map && (map.size !== size || map.uv !== uv || map.lights !== lights || map.displaced !== displaced || map.proxy.geometry !== mesh.geometry)) {
            map.drop()
            map = undefined
        }
        if (!map) {
            const make = (last: boolean) => new WebGLRenderTarget(size, size, last ? {minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, depthBuffer: false} :
                {type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false, depthBuffer: false})
            const material = new ShaderMaterial({
                name: 'areaShadowSurface',
                defines: {['AREA_SHADOW_LIGHTS']: lights, ['AREA_SHADOW_NEW']: MAX_NEW, ['AREA_SHADOW_UV']: uv, ...displaced ? {['AREA_SHADOW_DISPLACED']: displaced} : {}},
                uniforms: {...this._uniforms, before: {value: null}, seen: {value: new Vector4()}, uvTransform: {value: new Vector4()},
                    displacementMap: {value: null}, displacementUv: {value: new Matrix3()}, displacementScale: {value: 1}, displacementBias: {value: 0}},
                vertexShader: [...new Set([uv, displaced])].filter(a => a && a !== 'uv').map(a => `attribute vec2 ${a};\n`).join('') + surfaceVert, fragmentShader: `#define AREA_SHADOW_ALL_VIEWS\n${shadowPars}\n${collect}\n${surfaceFrag}`,
                depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false, side: DoubleSide,
            })
            const target = make(true), sums = [make(false), make(false)] as [WebGLRenderTarget, WebGLRenderTarget], g = mesh.geometry
            target.texture.name = 'areaShadowBaked'
            const drop = () => {
                for (const t of [target, ...sums]) this._viewer?.renderManager.disposeTarget(t as any)
                material.dispose()
                this._surfaces.delete(mesh)
                g.removeEventListener('dispose', drop)
            }
            g.addEventListener('dispose', drop)
            this._surfaces.set(mesh, map = {target, sums, seen: [0, 0, 0, 0], size, uv, lights, displaced, material, proxy: makeMeshProxy(mesh, material), drop})
        }
        const u = map.material.uniforms, {before} = this._weigh(map, lights, fresh), [from, to] = map.sums
        map.sums = [to, from]
        u.before.value = from.texture
        u.seen.value.fromArray(before)
        u.uvTransform.value.set(...scale, ...offset)
        u.displacementMap.value = displacementMap
        if (displacementMap) {
            if (displacementMap.matrixAutoUpdate) displacementMap.updateMatrix()
            u.displacementUv.value.copy(displacementMap.matrix)
            u.displacementScale.value = displacementScale
            u.displacementBias.value = displacementBias
        }
        syncMeshProxy(map.proxy, mesh, camera.layers.mask)
        const color = renderer.getClearColor(new Color()), alpha = renderer.getClearAlpha()
        renderer.setClearColor(0x000000, 0)
        renderer.setRenderTarget(to)
        renderer.clear(true, false, false)
        renderer.setClearColor(color, alpha)
        this._surfaceScene.children.push(map.proxy)
        renderer.renderWithModes({
            shadowMapRender: false, backgroundRender: false, sceneRender: true, opaqueRender: true,
            transparentRender: false, transmissionRender: false, mainRenderPass: false,
        }, () => renderer.render(this._surfaceScene, camera))
        this._surfaceScene.children.length = 0
        const border = this._border ??= new ShaderMaterial({
            uniforms: {from: {value: null}}, vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: borderFrag,
            depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false,
        })
        border.uniforms.from.value = to.texture
        renderer.setRenderTarget(map.target)
        this._pointsQuad.material = border
        this._pointsQuad.render(renderer)
    }

    /** @returns whether the depth is a new texture, with nothing in it */
    private _prepare(total: number): boolean {
        let made = false
        if (this._target && this._target.width !== this.size) {
            this._target.dispose()
            this._target = undefined
        }
        if (!this._target) {
            const depth = new DepthTexture(this.size, this.size, UnsignedIntType)
            depth.compareFunction = LessEqualCompare
            depth.minFilter = depth.magFilter = LinearFilter // with a comparison: 2 x 2 tests, blended
            this._target = new WebGLRenderTarget(this.size, this.size, {depthTexture: depth, minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false})
            this._target.texture.name = 'areaShadow'
            made = true
        }
        if (!this._views || this._views.image.height < total) {
            this._views?.dispose()
            const height = Math.max(64, total)
            this._views = new DataTexture(new Float32Array(5 * height * 4), 5, height, RGBAFormat, FloatType)
            this._views.minFilter = this._views.magFilter = NearestFilter
            made = true
        }
        return made
    }

    readonly materialExtension: MaterialExtension = {
        uuid: AreaLightShadowPlugin.PluginType,
        priority: -10, // after the extensions that change the light loop
        extraUniforms: {...this._uniforms},
        isCompatible: material => (material as PhysicalMaterial).isPhysicalMaterial,
        computeCacheKey: (material) => this.isDisabled() ? '0' : 'area' + this._lightCount + (material.userData.__areaShadowPoint ?? '') + (material.userData.__areaShadowBaked ?? '') + (material.userData.__areaShadowBakedOnly ? 'only' : '') + (material.userData.areaShadowPerPixel === 0 ? 'all' : ''),
        shaderExtender: (shader, material) => {
            if (this.isDisabled()) return
            const chunk = RenderManager.ShaderChunk
            let f = shader.fragmentShader
            for (const name of ['lights_fragment_begin', 'lights_fragment_end'] as const) f = f.replace(`#include <${name}>`, chunk[name])
            const baked = material.userData.__areaShadowBaked as string | undefined, all = material.userData.areaShadowPerPixel === 0 ? '#define AREA_SHADOW_ALL_VIEWS\n' : ''
            const only = baked && material.userData.__areaShadowBakedOnly ? '#define AREA_SHADOW_BAKED_ONLY\n' : ''
            f = shaderReplaceString(f, 'void main()', `#define AREA_SHADOW_LIGHTS ${this._lightCount}\n${all}${only}${shadowPars}\n${baked ? bakedPars : ''}`, {prepend: true})
            if (baked) {
                const own = baked === 'uv' ? '' : `#ifndef USE_${baked.toUpperCase()}\nattribute vec2 ${baked};\n#endif\n`
                shader.vertexShader = shaderReplaceString(shader.vertexShader, 'void main()', own + 'uniform vec4 areaShadowBakedUv;\nvarying vec2 vAreaShadowUv;\n', {prepend: true})
                shader.vertexShader = shaderReplaceString(shader.vertexShader, '#include <fog_vertex>', `\nvAreaShadowUv = ${baked} * areaShadowBakedUv.xy + areaShadowBakedUv.zw;\n`, {append: true})
            }
            // hair: the shadows are in a texture, read for each vertex
            // only when the shader has what it reads: not when HairPlugin is disabled
            const needs = material.userData.__areaShadowPointNeeds as string | undefined
            const point = needs && !shader.vertexShader.includes(needs) ? undefined : material.userData.__areaShadowPoint as string | undefined
            if (point) {
                shader.vertexShader = shaderReplaceString(shader.vertexShader, 'void main()', 'uniform highp sampler2D areaShadowPoints;\nvarying vec4 vAreaShadow;\n', {prepend: true})
                shader.vertexShader = shaderReplaceString(shader.vertexShader, '#include <fog_vertex>', `\nvAreaShadow = texelFetch( areaShadowPoints, ${point}, 0 );\n`, {append: true})
                f = shaderReplaceString(f, 'void main()', 'varying vec4 vAreaShadow;\n', {prepend: true})
            }
            if (this._lightCount && point) {
                f = shaderReplaceString(f, 'rectAreaLight = rectAreaLights[ i ];', `
                    #if UNROLLED_LOOP_INDEX < 3
                        if ( receiveShadow ) rectAreaLight.color *= vAreaShadow[ UNROLLED_LOOP_INDEX ];
                    #else
                        if ( receiveShadow ) rectAreaLight.color *= areaShadow( UNROLLED_LOOP_INDEX, geometryPosition, nonPerturbedNormal );
                    #endif
                `, {append: true})
            } else if (this._lightCount) f = shaderReplaceString(f, 'rectAreaLight = rectAreaLights[ i ];', `\nif ( receiveShadow && areaLightInFront( rectAreaLight, geometryPosition, nonPerturbedNormal, geometryNormal ) ) rectAreaLight.color *= ${baked ? 'areaShadowOf' : 'areaShadow'}( UNROLLED_LOOP_INDEX, geometryPosition, nonPerturbedNormal );\n`, {append: true})
            f = shaderReplaceString(f, 'RE_IndirectDiffuse( irradiance,', `
                float areaAmbient = receiveShadow ? ${point ? 'vAreaShadow.a' : baked ? 'areaShadowAmbientOf( geometryPosition, nonPerturbedNormal )' : 'areaShadowAmbient( geometryPosition, nonPerturbedNormal )'} : 1.;
                irradiance *= areaAmbient;
                #if defined( USE_ENVMAP ) && defined( STANDARD )
                    iblIrradiance *= areaAmbient;
                    radiance *= computeSpecularOcclusion( saturate( dot( geometryNormal, geometryViewDir ) ), areaAmbient, material.roughness );
                #endif
            `, {prepend: true})
            shader.fragmentShader = f
        },
        onObjectRender: (object, material, renderer) => {
            this._uniforms.areaShadowMap.value = this._target?.depthTexture ?? null
            if (material.userData.__areaShadowBaked) {
                const mesh = (object as any).userData.__areaShadowOf ?? object, map = this._surfaces.get(mesh), layout = map && this._layoutOf(mesh)
                this._uniforms.areaShadowBaked.value = layout ? map.target.texture : null
                this._uniforms.areaShadowBakedUv.value.set(...layout?.scale ?? [0, 0], ...layout?.offset ?? [0, 0])
                ;(renderer as IWebGLRenderer & {resetCurrentMaterial?: () => void}).resetCurrentMaterial?.()
            }
            if (!material.userData.__areaShadowPoint) return
            this._uniforms.areaShadowPoints.value = this._points.get(object as any)?.target.texture ?? null
            ;(renderer as IWebGLRenderer & {resetCurrentMaterial?: () => void}).resetCurrentMaterial?.()
        },
    }

    setDirty() {
        this._state = []
        this.materialExtension?.setDirty?.()
        super.setDirty()
    }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        viewer.assetManager.materials.registerMaterialExtension(this.materialExtension)
    }

    onRemove(viewer: ThreeViewer) {
        viewer.assetManager.materials?.unregisterMaterialExtension(this.materialExtension)
        this._target?.dispose()
        this._views?.dispose()
        this._target = this._views = undefined
        for (const {drop} of [...this._points.values(), ...this._surfaces.values()]) drop()
        this._border?.dispose()
        this._border = undefined
        this._points.clear()
        this._pointsMaterial?.dispose()
        this._pointsMaterial = undefined
        this._state = []
        super.onRemove(viewer)
    }
}

/**
 * For meshes that have their shadows collected in a texture. Another mesh with the same material may not: its transform is 0.
 * AREA_SHADOW_BAKED_ONLY says that there is none.
 */
const bakedPars = `
uniform sampler2D areaShadowBaked;
uniform vec4 areaShadowBakedUv;
varying vec2 vAreaShadowUv;
float areaShadowOf(const in int light, const in vec3 position, const in vec3 normal) {
    if (light > 2) return areaShadow(light, position, normal);
#ifdef AREA_SHADOW_BAKED_ONLY
    if (areaShadowBakedUv.x == 0.) return 1.; // nothing collected: nothing casts a shadow
#else
    if (areaShadowBakedUv.x == 0.) return areaShadow(light, position, normal);
#endif
    return texture2D(areaShadowBaked, vAreaShadowUv)[light];
}
float areaShadowAmbientOf(const in vec3 position, const in vec3 normal) {
#ifdef AREA_SHADOW_BAKED_ONLY
    if (areaShadowBakedUv.x == 0.) return 1.;
#else
    if (areaShadowBakedUv.x == 0.) return areaShadowAmbient(position, normal);
#endif
    return texture2D(areaShadowBaked, vAreaShadowUv).a;
}
`

const Z = new Vector3()

function look(v: PerspectiveCamera | OrthographicCamera, from: Vector3, to: Vector3, up: Vector3) {
    Z.subVectors(from, to).normalize()
    up.set(0, Math.abs(Z.y) > 0.99 ? 0 : 1, Math.abs(Z.y) > 0.99 ? 1 : 0)
    v.matrixWorld.lookAt(from, to, up).setPosition(from)
}
