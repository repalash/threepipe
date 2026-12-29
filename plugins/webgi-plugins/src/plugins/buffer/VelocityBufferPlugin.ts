import {
    BufferGeometry,
    Camera,
    Color,
    DataTexture,
    FloatType,
    InstancedMesh,
    NearestFilter,
    RGBAFormat,
    DoubleSide,
    GBufferRenderPass,
    ICamera,
    IObject3D,
    IRenderManager,
    IScene,
    IUniform,
    IWebGLRenderer,
    LinearSRGBColorSpace,
    MaterialExtension,
    Matrix3,
    Matrix4,
    NoBlending,
    PipelinePassPlugin,
    Scene,
    ShaderMaterial,
    shaderReplaceString,
    Texture,
    TextureDataType,
    ThreeViewer,
    onChange,
    serialize,
    uiFolderContainer,
    uiImage,
    uiSlider,
    Group,
    UnsignedByteType,
    Vector2,
    WebGLRenderer,
    WebGLRenderTarget,
} from 'threepipe'
import VelocityBufferUnpack from './shaders/VelocityBufferPlugin.unpack.glsl'
import ssVelocityVert from './shaders/VelocityBufferPlugin.mat.vert.glsl'
import ssVelocityFrag from './shaders/VelocityBufferPlugin.mat.frag.glsl'
import {unjitteredProjection} from '../../utils/cameraJitter'
import {TemporalAAPlugin} from '../postprocessing/TemporalAAPlugin'

// type VelocityBufferPluginTarget = WebGLRenderTarget
export type VelocityBufferPluginTarget = WebGLRenderTarget
export type VelocityBufferPluginPass = GBufferRenderPass<'velocityBuffer', VelocityBufferPluginTarget>
/**
 * Velocity Buffer Plugin
 *
 * Adds a pre-render pass to render the normal buffer to a render target that can be used for postprocessing.
 * @category Plugins
 */
@uiFolderContainer('Velocity Buffer Plugin (for TAA)')
export class VelocityBufferPlugin
    extends PipelinePassPlugin<VelocityBufferPluginPass, 'velocityBuffer'> {

    readonly passId = 'velocityBuffer'
    public static readonly PluginType = 'VelocityBuffer'
    public static readonly OldPluginType = 'VelocityBufferPlugin' // todo swap

    target?: VelocityBufferPluginTarget
    @uiImage('Velocity Buffer', {readOnly: true}) texture?: Texture
    readonly material: SSVelocityMaterial = new SSVelocityMaterial()

    /**
     * Debug: a split of the screen at this x (0 to 1, 0 is off). Left of it the buffer holds the camera's motion only,
     * as if there were no velocity buffer, so TAA and the screen-space reflections and GI smear moving objects there;
     * right of it, the full motion. Off (0), the shader is as without it.
     */
    @uiSlider('Split', [0, 1], 0.01, {tags: ['debug']})
    @onChange(VelocityBufferPlugin.prototype._splitChanged)
    @serialize() split = 0

    protected _splitChanged() {
        const m = this.material, on = this.split > 0
        m.uniforms.velocitySplitX.value = this.split
        if (!!m.defines.VELOCITY_SPLIT !== on) {
            if (on) m.defines.VELOCITY_SPLIT = 1
            else delete m.defines.VELOCITY_SPLIT
            m.needsUpdate = true
        }
        // (also set while constructing, before the extension below exists)
        if (this._viewer) this.setDirty()
    }

    // @onChange2(VelocityBufferPlugin.prototype._createTarget)
    // @uiDropdown('Buffer Type', threeConstMappings.TextureDataType.uiConfig)
    readonly bufferType: TextureDataType // cannot be changed after creation (for now)

    protected _createTarget(recreate = true) {
        if (!this._viewer) return
        if (recreate) this._disposeTarget()

        if (!this.target) this.target = this._viewer.renderManager.createTarget<VelocityBufferPluginTarget>(
            {
                depthBuffer: true,
                // samples: v.renderManager.composerTarget.samples || 0,
                samples: 0,
                type: this.bufferType,
                // magFilter: NearestFilter,
                // minFilter: NearestFilter,
                generateMipmaps: false,
                colorSpace: LinearSRGBColorSpace,
            })
        this.texture = this.target.texture
        this.texture.name = 'velocityBuffer'

        if (this._pass) this._pass.target = this.target
    }
    protected _disposeTarget() {
        if (!this._viewer) return
        if (this.target) {
            this._viewer.renderManager.disposeTarget(this.target)
            this.target = undefined
        }
        this.texture = undefined
    }

    protected _createPass() {
        this._createTarget(true)
        if (!this.target) throw new Error('VelocityBufferPlugin: target not created')
        this.material.userData.isGBufferMaterial = true
        const v = this._viewer!
        const pass = new class extends GBufferRenderPass {
            private _firstCall = true
            render(renderer: IWebGLRenderer, writeBuffer?: WebGLRenderTarget | null, readBuffer?: WebGLRenderTarget, deltaTime?: number, maskActive?: boolean) {
                if (v.renderManager.frameCount > 0) return
                if (!this.enabled || !this.camera) return
                const mat = this.overrideMaterial as ShaderMaterial
                // (without the jitter of TemporalAAPlugin, which is no motion)
                mat.uniforms.currentProjectionViewMatrix.value.copy(unjitteredProjection(this.camera)).multiply(this.camera.matrixWorldInverse)
                if (this._firstCall) {
                    mat.uniforms.lastProjectionViewMatrix.value.copy(mat.uniforms.currentProjectionViewMatrix.value)
                    this._firstCall = false
                }
                (mat as SSVelocityMaterial).prepareFrame(renderer)
                super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive)
                mat.uniforms.lastProjectionViewMatrix.value.copy(mat.uniforms.currentProjectionViewMatrix.value)
            }
        }(this.passId, this.target, this.material, new Color(0.5, 0.5, 0.5), 1) // clear color 0.5 means 0 velocity
        const preprocessMaterial = pass.preprocessMaterial
        // `disabled` is the opposite of renderToGBuffer; undefined keeps the material's own renderToGBuffer
        pass.preprocessMaterial = (m) => {
            const disabled = m.userData[VelocityBufferPlugin.PluginType]?.disabled
            return preprocessMaterial(m, disabled === undefined ? undefined : !disabled)
        }
        pass.before = ['render']
        pass.after = []
        pass.required = ['render']
        return pass as any
    }

    // automatically register the unpack extension with TAA plugin
    protected readonly _attachToTaa: boolean

    constructor(
        bufferType: TextureDataType = UnsignedByteType,
        enabled = true,
        _attachToTaa = true
    ) {
        super()
        this.enabled = enabled
        this.bufferType = bufferType
        this._attachToTaa = _attachToTaa
    }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        viewer.forPlugin(TemporalAAPlugin, (taa) => {
            this._attachToTaa && taa.pass?.material.registerMaterialExtensions([this.unpackExtension])
        }, (taa)=>{
            taa.pass?.material?.unregisterMaterialExtensions([this.unpackExtension])
        }, this)
    }

    onRemove(viewer: ThreeViewer): void {
        this._disposeTarget()
        // the per-mesh history (instance matrix textures, listeners on the meshes) lives in the material: released
        // here, not only when each mesh is disposed. The material is reused if the plugin is added again.
        this.material.dispose()
        return super.onRemove(viewer)
    }

    unpackExtension: MaterialExtension = {
        shaderExtender: (shader)=>{
            if(this.isDisabled()) return
            shader.fragmentShader = shaderReplaceString(shader.fragmentShader,
                '#pragma <velocity_unpack>',
                '\n' + VelocityBufferUnpack + '\n')
        },
        computeCacheKey: ()=>this.isDisabled() ? '' : 'vb',
        extraUniforms: {
            tVelocity: ()=>({value: !this.isDisabled() ? this.target?.texture:null}),
        },
        extraDefines: {
            ['HAS_VELOCITY_BUFFER']: ()=>!this.isDisabled() && this.target?.texture ? 1 : undefined,
        },
        priority: 100,
        isCompatible: () => true,
    }

    setDirty() {
        super.setDirty();
        this.unpackExtension.setDirty?.()
    }

    protected _beforeRender(scene: IScene, camera: ICamera, renderManager: IRenderManager): boolean {
        if (!super._beforeRender(scene, camera, renderManager)) return false
        const pass = this.pass
        if (!pass) return false
        if (renderManager.frameCount > 0) return false
        pass.scene = scene
        pass.camera = camera
        camera.updateShaderProperties(pass.overrideMaterial as ShaderMaterial)
        return true
    }

}


declare module 'threepipe' {
    interface IMaterialUserData {
        [VelocityBufferPlugin.PluginType]?: {
            /**
             * Disables rendering to the velocity buffer.
             */
            disabled?: boolean
        }
    }
}
interface InstanceHistory {
    object: InstancedMesh
    textures: [DataTexture, DataTexture]
    data: [Float32Array, Float32Array]
    /** which of the two has the matrices of the last frame */
    last: 0 | 1
    /** the attribute and its version when they were taken */
    instanceMatrix: InstancedMesh['instanceMatrix']
    version: number
    capacity: number
    frame: number
    /** the texture for the draws of this frame, none when the matrices are the ones of the last */
    readNow: DataTexture | null
    /** prepareFrame has done this frame */
    ready: boolean
}

export class SSVelocityMaterial extends ShaderMaterial {

    constructor() {
        super({
            vertexShader: ssVelocityVert,
            fragmentShader: ssVelocityFrag,
            uniforms: {
                cameraNearFar: {value: new Vector2(0.1, 1000)},
                alphaMap: {value: null},
                alphaTest: {value: null},
                alphaMapTransform: {value: /* @__PURE__*/ new Matrix3()},
                currentProjectionViewMatrix: {value: new Matrix4()},
                lastProjectionViewMatrix: {value: new Matrix4()},
                velocitySplitX: {value: 0},
            },
            blending: NoBlending, // todo?
        })
    }

    extraUniformsToUpload: Record<string, IUniform> = {
        modelMatrixPrevious: {value: new Matrix4().identity()},
        // instanced meshes: the previous frame's instance matrices, 4 texels (columns) per instance, 1024 per row
        instanceMatrixPrevious: {value: null},
        hasInstanceMatrixPrevious: {value: false},
    }

    /**
     * The world matrix of each object in the last and in this frame's velocity render. Advanced once per render
     * (`frame`): an object with several material groups is drawn (and gets onBeforeRender) once per group, and
     * copying the matrix at each draw left every group after the first with no motion.
     */
    private _previousWorldMatrices: Record<string, {previous: Matrix4, current: Matrix4, frame: number}> = {}
    /**
     * The instance matrices of each instanced mesh a frame ago. Without them every instance got the mesh's motion only (camera
     * motion for a static mesh), so TAA and the SSGI/SSR history smeared moving instances.
     * They are read from a texture, which is uploaded only when the matrices have changed: an upload between the draws of a pass
     * costs far more than the draws on a tile-based GPU (Apple, phones). While they stay the same, the previous matrices are
     * the current ones, and there is no texture.
     */
    private _previousInstanceMatrices: Record<string, InstanceHistory> = {}
    /** The dispose listener added to each instanced mesh with a history (removed in {@link dispose}). */
    private _meshListeners = new Map<string, {object: IObject3D, listener: () => void}>()

    /** To the next frame: what was drawn last becomes the previous matrices, if there are other ones now */
    private _advance(e: InstanceHistory) {
        const {instanceMatrix} = e.object
        if (instanceMatrix === e.instanceMatrix && instanceMatrix.version === e.version || instanceMatrix.count !== e.capacity) {
            e.readNow = null
            return
        }
        e.readNow = e.textures[e.last]
        e.readNow.needsUpdate = true
        e.last = 1 - e.last as 0 | 1
        e.data[e.last].set(instanceMatrix.array)
        e.instanceMatrix = instanceMatrix
        e.version = instanceMatrix.version
    }

    /** Before a velocity render: the textures of the meshes whose instances moved are uploaded here, not between its draws */
    prepareFrame(renderer: Pick<WebGLRenderer, 'initTexture'>) {
        for (const e of Object.values(this._previousInstanceMatrices)) {
            this._advance(e)
            e.ready = true
            if (e.readNow && e.object.visible && e.object.parent) renderer.initTexture(e.readNow)
        }
    }

    private _instancePrevious(object: InstancedMesh, frame: number) {
        const capacity = object.instanceMatrix.count
        let e = this._previousInstanceMatrices[object.uuid]
        if (!e || e.capacity !== capacity) {
            if (e) e.textures.forEach(t => t.dispose())
            else if ((object as any as IObject3D).addEventListener) {
                const o = object as any as IObject3D
                const listener = () => {
                    const d = this._previousInstanceMatrices[object.uuid]
                    if (d) d.textures.forEach(t => t.dispose())
                    delete this._previousInstanceMatrices[object.uuid]
                    delete this._previousWorldMatrices[object.uuid]
                    this._meshListeners.delete(object.uuid)
                    o.removeEventListener('dispose', listener)
                }
                o.addEventListener('dispose', listener)
                this._meshListeners.set(object.uuid, {object: o, listener})
            }
            // the texture's layout is the instanceMatrix array's: instance i's 16 floats at i * 16
            const width = 4 * Math.min(capacity, 1024), height = Math.ceil(capacity / 1024)
            const data = [new Float32Array(width * height * 4), new Float32Array(width * height * 4)] as const
            const make = (i: 0 | 1) => {
                const t = new DataTexture(data[i], width, height, RGBAFormat, FloatType)
                t.minFilter = t.magFilter = NearestFilter
                t.generateMipmaps = false
                t.name = 'instanceMatrixPrevious'
                return t
            }
            const {instanceMatrix} = object
            data[0].set(instanceMatrix.array)
            e = this._previousInstanceMatrices[object.uuid] = {object, textures: [make(0), make(1)], data: [data[0], data[1]], last: 0, instanceMatrix, version: instanceMatrix.version, capacity, frame, readNow: null, ready: false}
        }
        if (e.frame !== frame) {
            e.frame = frame
            if (!e.ready) this._advance(e)
            e.ready = false
        }
        const u = this.extraUniformsToUpload
        u.instanceMatrixPrevious.value = e.readNow
        u.hasInstanceMatrixPrevious.value = !!e.readNow
    }

    dispose() {
        for (const e of Object.values(this._previousInstanceMatrices)) e.textures.forEach(t => t.dispose())
        for (const {object, listener} of this._meshListeners.values()) object.removeEventListener('dispose', listener)
        this._meshListeners.clear()
        this._previousInstanceMatrices = {}
        this._previousWorldMatrices = {}
        super.dispose()
    }

    // this gets called for each object.
    onBeforeRender(_r: WebGLRenderer, _s: Scene, _c: Camera, _geometry: BufferGeometry, object: IObject3D, group: Group) {
        super.onBeforeRender(_r, _s, _c, _geometry, object, group)
        // one velocity render is one renderer.render call: its frame counter tells a new frame from another group's draw
        const frame = _r.info.render.frame
        let world = this._previousWorldMatrices[object.uuid]
        if (!world) world = this._previousWorldMatrices[object.uuid] = {previous: object.matrixWorld.clone(), current: object.matrixWorld.clone(), frame}
        else if (world.frame !== frame) {
            world.previous.copy(world.current)
            world.current.copy(object.matrixWorld)
            world.frame = frame
        }
        this.extraUniformsToUpload.modelMatrixPrevious.value.copy(world.previous)

        if ((object as any).isInstancedMesh) this._instancePrevious(object as any as InstancedMesh, frame)
        else {
            this.extraUniformsToUpload.instanceMatrixPrevious.value = null
            this.extraUniformsToUpload.hasInstanceMatrixPrevious.value = false
        }

        // todo: add support for all this in the shaders.
        let mat = object.material

        if (Array.isArray(mat)) { // todo: add support for multi materials.
            mat = mat[0]
        }
        this.uniforms.alphaMap.value = mat?.alphaMap ?? null
        this.uniforms.alphaTest.value = !mat || !mat.alphaTest || mat.alphaTest < 0.0000001 ? 0.001 : mat.alphaTest

        let x = this.uniforms.alphaMap.value ? 1 : undefined
        if (x !== this.defines.USE_ALPHAMAP) {
            if (x === undefined) {
                delete this.defines.USE_ALPHAMAP
                delete this.defines.ALPHAMAP_UV
            } else {
                this.defines.USE_ALPHAMAP = x
                this.defines.ALPHAMAP_UV = 'uv' // uv_vertex needs the channel for vAlphaMapUv, as in GBufferMaterial
            }
            this.needsUpdate = true
        }
        const alphaMap = this.uniforms.alphaMap.value as Texture | null
        if (alphaMap) {
            if (alphaMap.matrixAutoUpdate) alphaMap.updateMatrix()
            this.uniforms.alphaMapTransform.value.copy(alphaMap.matrix)
        }
        x = mat?.userData.ALPHA_I_RGBA_PACKING ? 1 : undefined
        if (x !== this.defines.ALPHA_I_RGBA_PACKING) {
            if (x === undefined) delete this.defines.ALPHA_I_RGBA_PACKING
            else this.defines.ALPHA_I_RGBA_PACKING = x
            this.needsUpdate = true
        }

        this.side = mat?.side ?? DoubleSide
    }
}
