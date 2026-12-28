import {
    DataTexture,
    DepthTexture,
    DoubleSide,
    FloatType,
    type ICamera,
    type IPipelinePass,
    type IScene,
    type IWebGLRenderer,
    type InstancedMesh,
    LessEqualCompare,
    LinearFilter,
    type MaterialExtension,
    MathUtils,
    Matrix4,
    type Mesh,
    MeshBasicMaterial,
    NearestFilter,
    onChange,
    OrthographicCamera,
    PerspectiveCamera,
    type PhysicalMaterial,
    PipelinePassPlugin,
    type RectAreaLight,
    RenderManager,
    RGBAFormat,
    Scene,
    serialize,
    shaderReplaceString,
    Sphere,
    ThreeViewer,
    uiFolderContainer,
    uiSlider,
    uiToggle,
    UnsignedIntType,
    Vector2,
    Vector3,
    WebGLRenderTarget,
} from 'threepipe'
import {loadAreaLightTables} from './areaLightTables'
import {SkinLightMaterial} from '../skin/SkinLightMaterial'
import {makeMeshProxy, syncMeshProxy} from '../utils/meshProxy'
import shadowPars from './shaders/areaShadow.pars.glsl'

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

/** The sphere around a caster in its own space, with all its instances */
export function casterSphere(mesh: Mesh): Sphere {
    const instanced = mesh as InstancedMesh
    if (instanced.isInstancedMesh) {
        if (!instanced.boundingSphere) instanced.computeBoundingSphere()
        return instanced.boundingSphere!
    }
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
    before = ['skinLight', 'render']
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
 * converges to the exact soft shadow of the light.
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
     * The part of the scene that needs the shadows, in world space. Without it, all the casters. Set it to the people in a
     * scene with a large floor, as the texture is shared by everything in it.
     */
    bounds: Sphere | null = null

    private _target?: WebGLRenderTarget
    private _views?: DataTexture
    private _scene = new Scene()
    private _proxies = new WeakMap<Mesh, Mesh>()
    private _depth = new MeshBasicMaterial({colorWrite: false, side: DoubleSide})
    private _cutouts = new WeakMap<PhysicalMaterial, MeshBasicMaterial>()

    /** The material that draws the depth of a caster: with its holes, when it has some (leaves, hair cards) */
    private _depthOf(source: PhysicalMaterial | PhysicalMaterial[]) {
        const m = Array.isArray(source) ? source[0] : source
        if (!(m.alphaTest > 0) || !m.map && !m.alphaMap) return this._depth
        let depth = this._cutouts.get(m)
        if (!depth) {
            this._cutouts.set(m, depth = new MeshBasicMaterial({name: 'AreaShadowCutout', colorWrite: false, side: DoubleSide}))
            const made = depth
            m.addEventListener('dispose', () => made.dispose())
        }
        if (depth.map !== m.map || depth.alphaMap !== m.alphaMap) depth.needsUpdate = true
        depth.map = m.map
        depth.alphaMap = m.alphaMap
        depth.alphaTest = m.alphaTest
        depth.opacity = m.opacity
        return depth
    }

    private _perspective = new PerspectiveCamera()
    private _parallel = new OrthographicCamera()
    private _renderScene?: IScene
    private _renderCamera?: ICamera
    /** Counts the draws of the shadows, for what depends on them */
    version = 0
    /** Area lights of the last frame, part of the program of the materials */
    private _lightCount = 0

    private _uniforms = {
        areaShadowMap: {value: null as any},
        areaShadowViews: {value: null as any},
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

    private _render(renderer: IWebGLRenderer) {
        const scene = this._renderScene, camera = this._renderCamera, manager = this._viewer?.renderManager
        if (!scene || !camera || !manager) return
        scene.updateMatrixWorld()
        const casters: Mesh[] = [], all = new Sphere(), s = new Sphere()
        all.makeEmpty()
        scene.traverseVisible((o: any) => {
            if (!o.isMesh || !o.castShadow || !o.layers.test(camera.layers)) return
            const m = Array.isArray(o.material) ? o.material[0] : o.material
            if (!m?.visible || o.isBatchedMesh || o.userData.areaShadow === false) return
            casters.push(o)
            const sphere = casterSphere(o)
            all.union(s.copy(sphere).applyMatrix4(o.matrixWorld))
        })
        const lights = this._lights(scene, camera)
        const bounds = this.bounds ?? all
        const u = this._uniforms
        while (u.areaShadowRange.value.length < lights.length + 1) u.areaShadowRange.value.push(new Vector2())
        u.areaShadowRange.value.length = lights.length + 1
        const frame = this.accumulate ? 1 + manager.frameCount % 4096 : 1
        const count = casters.length && bounds.radius > 0 ? lights.map(l => l.userData.areaShadow === false ? 0 : this.views) : lights.map(() => 0)
        const ambient = casters.length && bounds.radius > 0 ? this.ambientViews : 0
        const total = count.reduce((a, b) => a + b, 0) + ambient
        let first = 0
        count.forEach((n, i) => {
            u.areaShadowRange.value[i].set(first, n)
            first += n
        })
        u.areaShadowRange.value[lights.length].set(first, ambient)
        u.areaShadowBias.value.x = this.normalBias
        if (!total) return
        this.version++

        this._prepare(total)
        const target = this._target!, data = this._views!.image.data as unknown as Float32Array
        const grid = Math.ceil(Math.sqrt(total)), tile = Math.floor(this.size / grid)
        this._scene.children.length = 0
        for (const mesh of casters) {
            let proxy = this._proxies.get(mesh)
            const geometry = (mesh.userData.areaShadowGeometry ?? mesh.geometry)
            if (!proxy || proxy.geometry !== geometry) {
                proxy = makeMeshProxy(mesh, this._depth)
                proxy.geometry = geometry
                this._proxies.set(mesh, proxy)
            }
            proxy.material = mesh.userData.__areaShadowMaterial ?? this._depthOf(mesh.material as any)
            syncMeshProxy(proxy, mesh, camera.layers.mask)
            this._scene.children.push(proxy)
        }

        const last = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel()
        const autoClear = renderer.autoClear, xr = renderer.xr.enabled
        renderer.xr.enabled = false
        renderer.autoClear = false
        target.viewport.set(0, 0, this.size, this.size)
        renderer.setRenderTarget(target)
        renderer.clear(true, true, false)
        let k = 0
        const m = new Matrix4()
        const draw = (view: PerspectiveCamera | OrthographicCamera, texel: number) => {
            const x = k % grid * tile, y = Math.floor(k / grid) * tile
            view.layers.mask = camera.layers.mask
            view.matrixWorldInverse.copy(view.matrixWorld).invert()
            view.updateProjectionMatrix()
            target.viewport.set(x, y, tile, tile)
            renderer.setRenderTarget(target)
            renderer.render(this._scene, view)
            m.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse).toArray(data, 20 * k)
            data.set([x / this.size, y / this.size, tile / this.size, texel], 20 * k + 16)
            k++
        }
        renderer.renderWithModes({
            shadowMapRender: false, backgroundRender: false, sceneRender: true, opaqueRender: true,
            transparentRender: false, transmissionRender: false, mainRenderPass: false,
        }, () => {
            const c = bounds.center, r = bounds.radius, p = new Vector3(), up = new Vector3()
            lights.forEach((light, i) => {
                if (!count[i]) return
                for (const [x, y] of areaSamples(count[i], light.width / light.height, frame + 7 * i)) {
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
            for (const d of ambient ? ambientDirections(ambient, frame) : []) {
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
        renderer.autoClear = autoClear
        renderer.xr.enabled = xr
        renderer.setRenderTarget(last, face, mip)
    }

    private _prepare(total: number) {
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
        }
        if (!this._views || this._views.image.height < total) {
            this._views?.dispose()
            const height = Math.max(64, total)
            this._views = new DataTexture(new Float32Array(5 * height * 4), 5, height, RGBAFormat, FloatType)
            this._views.minFilter = this._views.magFilter = NearestFilter
        }
    }

    readonly materialExtension: MaterialExtension = {
        uuid: AreaLightShadowPlugin.PluginType,
        priority: -10, // after the extensions that change the light loop
        extraUniforms: {...this._uniforms},
        isCompatible: material => (material as PhysicalMaterial).isPhysicalMaterial,
        computeCacheKey: () => this.isDisabled() ? '0' : 'area' + this._lightCount,
        shaderExtender: (shader) => {
            if (this.isDisabled()) return
            const chunk = RenderManager.ShaderChunk
            let f = shader.fragmentShader
            for (const name of ['lights_fragment_begin', 'lights_fragment_end'] as const) f = f.replace(`#include <${name}>`, chunk[name])
            f = shaderReplaceString(f, 'void main()', `#define AREA_SHADOW_LIGHTS ${this._lightCount}\n${shadowPars}\n`, {prepend: true})
            if (this._lightCount) f = shaderReplaceString(f, 'rectAreaLight = rectAreaLights[ i ];', '\nif ( receiveShadow ) rectAreaLight.color *= areaShadow( UNROLLED_LOOP_INDEX, geometryPosition, nonPerturbedNormal );\n', {append: true})
            f = shaderReplaceString(f, 'RE_IndirectDiffuse( irradiance,', `
                float areaAmbient = areaShadowAmbient( geometryPosition, nonPerturbedNormal );
                irradiance *= areaAmbient;
                #if defined( USE_ENVMAP ) && defined( STANDARD )
                    iblIrradiance *= areaAmbient;
                    radiance *= computeSpecularOcclusion( saturate( dot( geometryNormal, geometryViewDir ) ), areaAmbient, material.roughness );
                #endif
            `, {prepend: true})
            shader.fragmentShader = f
        },
        onObjectRender: () => {
            this._uniforms.areaShadowMap.value = this._target?.depthTexture ?? null
        },
    }

    private _skinState = () => this.isDisabled() ? 0 : this.version

    setDirty() {
        this.materialExtension?.setDirty?.()
        super.setDirty()
    }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        loadAreaLightTables()
        SkinLightMaterial.LightExtensions.add(AreaLightShadowPlugin.PluginType)
        viewer.assetManager.materials.registerMaterialExtension(this.materialExtension)
        viewer.forPlugin<any>('SkinPlugin', (p) => p.pass?.state.push(this._skinState), (p) => {
            const list = p?.pass?.state as (() => unknown)[] | undefined
            const i = list?.indexOf(this._skinState) ?? -1
            if (i >= 0) list!.splice(i, 1)
        })
    }

    onRemove(viewer: ThreeViewer) {
        viewer.assetManager.materials?.unregisterMaterialExtension(this.materialExtension)
        this._target?.dispose()
        this._views?.dispose()
        this._target = this._views = undefined
        super.onRemove(viewer)
    }
}

const Z = new Vector3()

function look(v: PerspectiveCamera | OrthographicCamera, from: Vector3, to: Vector3, up: Vector3) {
    Z.subVectors(from, to).normalize()
    up.set(0, Math.abs(Z.y) > 0.99 ? 0 : 1, Math.abs(Z.y) > 0.99 ? 1 : 0)
    v.matrixWorld.lookAt(from, to, up).setPosition(from)
}
