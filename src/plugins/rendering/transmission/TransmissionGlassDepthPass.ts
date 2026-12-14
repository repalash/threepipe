import {
    BufferGeometry,
    Camera,
    CustomBlending,
    FrontSide,
    Group,
    HalfFloatType,
    Material,
    MaxEquation,
    NearestFilter,
    NoBlending,
    NoColorSpace,
    Object3D,
    OneFactor,
    RedFormat,
    RGBAFormat,
    Scene,
    ShaderMaterial,
    Texture,
    Vector2,
    Vector4,
    WebGLRenderer,
    WebGLRenderTarget,
} from 'three'
import {glsl} from 'ts-browser-helpers'
import {RenderTargetManager} from '../../../rendering'
import {alphaCutFragment, alphaCutParsFragment, alphaCutUniforms, copyAlphaCut, copyLocalClipping, renderTransmissiveObjects} from './TransmissionBackfacePass'
import {compileDisplacement, copyDisplacement, displacementUniforms} from './TransmissionDisplacement'
import {IWebGLRenderer} from '../../../core'
import {FullScreenQuad} from 'three/examples/jsm/postprocessing/Pass.js'
import {shaderUtils} from '../../../utils'
import unpackGbuffer from '../../pipeline/shaders/GBufferPlugin.unpack.glsl'

/**
 * How the sorted transmission render of ExtendedRenderPass lets the exit ray of a glass meet the glass drawn before it
 * ({@link TransmissionGlassDepthPass}):
 * - 'off': the ray is traced to the opaque scene only (the G-buffer depth), past the glass drawn before;
 * - 'layers': one render before the transmission render, a channel per layer;
 * - 'refresh': at each refresh of the chain, the glass drawn since the last one is added.
 */
export type TransmissionGlassDepthMode = 'off' | 'layers' | 'refresh'
export const TRANSMISSION_GLASS_DEPTH_MODES: TransmissionGlassDepthMode[] = ['off', 'layers', 'refresh']

const zeroVector = new Vector4(0, 0, 0, 0) // Vector4() is (0, 0, 0, 1)
const channels = [new Vector4(1, 0, 0, 0), new Vector4(0, 1, 0, 0), new Vector4(0, 0, 1, 0), new Vector4(0, 0, 0, 1)]

/**
 * The depth the exit ray of a glass is traced against in the sorted transmission render of ExtendedRenderPass: the opaque
 * scene and the glass drawn before. The ray was traced to the opaque scene only (the G-buffer depth, which has no
 * glass), so it went past a liquid drawn before the glass around it, to the backdrop, and near the walls (where the
 * wall bends the ray) the sample landed beside the liquid: the liquid looked narrower than the glass, the walls thick.
 * With this target the trace meets the nearest of the opaque surface and the front faces of the glass drawn before
 * (transmissionRefraction.glsl, transmissionTraceViewZ), as 'traced' does, with one texture read per step as before.
 *
 * Per pixel and per channel, the nearness 1 / distance (-1 / view z; 0: nothing, the background), in a HalfFloat
 * target of the render size (11 bits, about 1.5 mm at 3 m; blendable without EXT_float_blend, and every step of the
 * trace reads it: a Float RGBA target, 16 bytes a read, cost the trace 40% more at 160 objects), not multisampled,
 * nearest filtered: one channel for 'refresh' (2 bytes, less than the G-buffer it replaces), RGBA for 'layers'.
 * {@link start} writes the G-buffer depth in every channel; the front faces of the glass are added by MAX blending
 * (the order does not matter):
 * - {@link renderLayers} ('layers'): before the transmission render, every object into the channels above its layer
 *   (TransmissionSorter.layerOf): channel c has the opaque scene and the layers below c, and an object of layer L
 *   reads channel min(L, 3) ({@link selectorOf}). One render, no switch of target in the middle of the transmission
 *   render; an object of layer 4 or above misses the glass of layers 3 and above.
 * - {@link renderObjects} ('refresh'): at each refresh of the chain in the transmission render, the objects drawn since
 *   the last refresh are added to channel 0, which every object reads. Exact for any number of layers, one render
 *   more at each refresh.
 */
export class TransmissionGlassDepthPass {
    readonly material: TransmissionGlassDepthMaterial
    readonly opaqueMaterial: ShaderMaterial

    private _target?: WebGLRenderTarget
    private readonly _fsQuad = new FullScreenQuad()
    private readonly _writes = new Map<Object3D, Vector4>() // the channels an object writes
    private readonly _selectors = new Map<Object3D, Vector4>() // the channel an object reads ('layers')
    private _started = false // the opaque depth is in the target this frame

    constructor(private readonly _targetManager: RenderTargetManager) {
        this.material = new TransmissionGlassDepthMaterial(this)
        this.opaqueMaterial = new ShaderMaterial({
            uniforms: {
                tNormalDepth: {value: null as Texture | null},
                cameraNearFar: {value: new Vector2(0.1, 1000)},
            },
            vertexShader: shaderUtils.defaultVertex,
            fragmentShader: unpackGbuffer + '\n' + glsl`
                uniform vec2 cameraNearFar;
                varying vec2 vUv;
                void main() {
                    float depth = getDepth(vUv);
                    // the linear depth of the G-buffer (cameraHelpers.glsl, depthToViewZ); 0 for the background
                    gl_FragColor = vec4(depth > 0.999 ? 0. : 1. / mix(cameraNearFar.x, cameraNearFar.y, depth));
                }
            `,
            blending: NoBlending,
            depthTest: false,
            depthWrite: false,
        })
    }

    /**
     * The texture the transmission shader traces against, undefined when the pass did not start this frame.
     */
    get texture(): Texture | undefined {
        return this._started ? this._target?.texture : undefined
    }

    /**
     * The channel of {@link texture} the transmission shader of `object` reads (one-hot; zero: the G-buffer depth).
     */
    selectorOf(object: Object3D): Vector4 {
        if (!this._started) return zeroVector
        return this._selectors.get(object) ?? channels[0]
    }

    /**
     * Ends the last frame: nothing is read until {@link start}.
     */
    reset(): void {
        this._writes.clear()
        this._selectors.clear()
        this._started = false
    }

    /**
     * Starts a frame: writes the opaque depth (`normalDepth`, the G-buffer depth of the camera with `near` and `far`)
     * into every channel, of a target with 4 channels when `layered` ('layers'), else 1. False when there is no
     * G-buffer depth or the target is not supported (nothing is read).
     */
    start(renderer: WebGLRenderer, width: number, height: number, normalDepth: Texture | null | undefined, near: number, far: number, layered: boolean): boolean {
        this.reset()
        if (!normalDepth || !width || !height || !isSupported(renderer)) return false
        const target = this._getTarget(width, height, layered ? RGBAFormat : RedFormat)
        const lastTarget = renderer.getRenderTarget()
        const lastCubeFace = renderer.getActiveCubeFace()
        const lastMipLevel = renderer.getActiveMipmapLevel()
        this.opaqueMaterial.uniforms.tNormalDepth.value = normalDepth
        this.opaqueMaterial.uniforms.cameraNearFar.value.set(near, far)
        this._fsQuad.material = this.opaqueMaterial
        renderer.setRenderTarget(target)
        ;(renderer as IWebGLRenderer).renderWithModes({
            sceneRender: true,
            opaqueRender: true,
            shadowMapRender: false,
            backgroundRender: false,
            transparentRender: true,
            transmissionRender: false,
        }, () => this._fsQuad.render(renderer))
        this.opaqueMaterial.uniforms.tNormalDepth.value = null
        renderer.setRenderTarget(lastTarget, lastCubeFace, lastMipLevel)
        this._started = true
        return true
    }

    /**
     * 'layers' (after {@link start}): renders the front faces of `objects` (the transmissive objects three draws,
     * culled) into the channels above their layer; each object reads the channel of its layer.
     */
    renderLayers(renderer: WebGLRenderer, scene: Scene, camera: Camera, objects: Object3D[], layerOf: (object: Object3D) => number): void {
        if (!this._started || !this._target) return
        let layers = 0
        for (const object of objects) {
            const layer = layerOf(object)
            this._selectors.set(object, channels[Math.min(layer, 3)])
            this._writes.set(object, new Vector4(0, +(layer < 1), +(layer < 2), +(layer < 3)))
            layers = Math.max(layers, layer + 1)
        }
        if (layers < 2) return // one layer: every object reads the opaque depth
        renderTransmissiveObjects(renderer, scene, camera, objects, this._target, this.material, 0, 0x000000, false)
    }

    /**
     * 'refresh' (after {@link start}): adds the front faces of `objects` (drawn since the last refresh) to channel 0,
     * which every object reads.
     */
    renderObjects(renderer: WebGLRenderer, scene: Scene, camera: Camera, objects: Object3D[]): void {
        if (!this._started || !this._target || !objects.length) return
        for (const object of objects) this._writes.set(object, channels[0])
        renderTransmissiveObjects(renderer, scene, camera, objects, this._target, this.material, 0, 0x000000, false)
    }

    /**
     * @internal for the override material: the channels `object` writes, undefined when it is not drawn here.
     */
    writesOf(object: Object3D): Vector4 | undefined {
        return this._writes.get(object)
    }

    private _getTarget(width: number, height: number, format: typeof RGBAFormat | typeof RedFormat): WebGLRenderTarget {
        let target = this._target
        if (target && target.texture.format !== format) {
            this._targetManager.disposeTarget(target as any)
            target = this._target = undefined
        }
        if (target && target.width === width && target.height === height) return target
        if (!target) {
            target = this._targetManager.createTarget<WebGLRenderTarget>({
                size: {width, height},
                type: HalfFloatType,
                format,
                colorSpace: NoColorSpace,
                depthBuffer: false,
                samples: 0,
                generateMipmaps: false,
                minFilter: NearestFilter,
                magFilter: NearestFilter,
            })
            target.texture.name = 'TransmissionGlassDepthPass.target'
            this._target = target
        } else {
            target.setSize(width, height)
        }
        return target
    }

    dispose(): void {
        if (this._target) this._targetManager.disposeTarget(this._target as any)
        this._target = undefined
        this.reset()
        this._fsQuad.dispose()
        this.material.dispose()
        this.opaqueMaterial.dispose()
    }
}

// HalfFloat targets are renderable and blendable with either extension (WebGL2)
function isSupported(renderer: WebGLRenderer) {
    return renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float')
}

/**
 * The override material of {@link TransmissionGlassDepthPass}: front faces only, the nearness (-1 / view z) in the
 * channels the object writes, MAX blended. Skinning, morph targets, batching, clipping planes, the displacement map and
 * the alpha cut of the material as TransmissionBackfaceMaterial (the vertex chunks as three's depth.glsl.js); a group whose material is not transmissive is collapsed.
 */
export class TransmissionGlassDepthMaterial extends ShaderMaterial {
    constructor(private readonly _pass: TransmissionGlassDepthPass) {
        super({
            uniforms: {
                glassDepthChannel: {value: new Vector4(0, 0, 0, 0)},
                glassDepthEnabled: {value: 1},
                ...displacementUniforms(),
                ...alphaCutUniforms(),
            },
            vertexShader: glsl`
                #include <common>
                #include <batching_pars_vertex>
                #include <uv_pars_vertex>
                #include <displacementmap_pars_vertex>
                #include <morphtarget_pars_vertex>
                #include <skinning_pars_vertex>
                #include <logdepthbuf_pars_vertex>
                #include <clipping_planes_pars_vertex>
                uniform float glassDepthEnabled;
                varying float vGlassViewZ;
                void main() {
                    #include <uv_vertex>
                    #include <batching_vertex>
                    #include <skinbase_vertex>
                    #include <morphinstance_vertex>
                    #ifdef USE_DISPLACEMENTMAP
                    #include <beginnormal_vertex>
                    #include <morphnormal_vertex>
                    #include <skinnormal_vertex>
                    #endif
                    #include <begin_vertex>
                    #include <morphtarget_vertex>
                    #include <skinning_vertex>
                    #include <displacementmap_vertex>
                    #include <project_vertex>
                    #include <logdepthbuf_vertex>
                    #include <clipping_planes_vertex>
                    vGlassViewZ = mvPosition.z;
                    if (glassDepthEnabled < 0.5) gl_Position = vec4(0., 0., 2., 1.); // outside the clip volume
                }
            `,
            fragmentShader: glsl`
                #include <common>
                #include <logdepthbuf_pars_fragment>
                #include <clipping_planes_pars_fragment>
                ${alphaCutParsFragment}
                uniform vec4 glassDepthChannel;
                varying float vGlassViewZ;
                void main() {
                    #include <clipping_planes_fragment>
                    ${alphaCutFragment}
                    #include <logdepthbuf_fragment>
                    gl_FragColor = glassDepthChannel * (-1. / min(vGlassViewZ, -1e-6));
                }
            `,
            side: FrontSide,
            blending: CustomBlending,
            blendEquation: MaxEquation,
            blendSrc: OneFactor,
            blendDst: OneFactor,
            depthTest: false,
            depthWrite: false,
            clipping: true,
        })
    }

    /**
     * Before the renders of a frame: compiles the displacement in when a transmissive material of `objects` (all the
     * objects the pass may draw in the frame) has a displacement map ({@link compileDisplacement}).
     */
    updateDisplacement(objects: Iterable<Object3D>): void {
        compileDisplacement(this, objects, m => !!m && m.visible && (m as any).transmission > 0)
    }

    // Called by three for each object (and group) drawn with this override material.
    onBeforeRender(renderer: WebGLRenderer, _scene: Scene, _camera: Camera, _geometry: BufferGeometry, object: Object3D, group: Group) {
        const material = (object as any).material as Material | Material[] | undefined
        const groupMaterial = Array.isArray(material) ? material[(group as any)?.materialIndex ?? 0] : material
        copyLocalClipping(this, groupMaterial, renderer)
        copyAlphaCut(this, groupMaterial)
        copyDisplacement(this, groupMaterial)
        const channel = this._pass.writesOf(object)
        this.uniforms.glassDepthChannel.value.copy(channel ?? zeroVector)
        this.uniforms.glassDepthEnabled.value = channel && groupMaterial?.visible && (groupMaterial as any).transmission > 0 ? 1 : 0
        this.uniformsNeedUpdate = true
    }
}
