import {
    Blending,
    BufferGeometry,
    Camera,
    FrontSide,
    Group,
    HalfFloatType,
    LinearSRGBColorSpace,
    Material,
    NearestFilter,
    NoBlending,
    NoColorSpace,
    Object3D,
    RGBAFormat,
    Scene,
    Texture,
    UnsignedByteType,
    WebGLRenderer,
    WebGLRenderTarget,
} from 'three'
import {RenderManager} from '../../../rendering'
import {ICamera} from '../../../core'
import {GBufferMaterial} from '../../pipeline/GBufferMaterial'
import {TransmissionRayDenoiser} from './TransmissionRayDenoiser'
import {copyLocalClipping, renderTransmissiveObjects} from './TransmissionBackfacePass'

/**
 * The G-buffer's depth-normal material for the glass surfaces of {@link TransmissionDenoisePass}, with the local
 * clipping planes of each draw's material ({@link copyLocalClipping}), so the surfaces clipped away in the render are
 * not in the surfaces the denoiser filters on. The G-buffer's material leaves out local clipping (`clipping` false).
 */
class TransmissionNormalDepthMaterial extends GBufferMaterial {
    constructor() {
        super(false)
        this.side = FrontSide
        this.clipping = true
    }

    onBeforeRender(renderer: WebGLRenderer, s: Scene, c: Camera, geometry: BufferGeometry, object: Object3D, group: Group) {
        super.onBeforeRender(renderer, s, c, geometry, object, group)
        const material = (object as any).material as Material | Material[] | undefined
        copyLocalClipping(this, Array.isArray(material) ? material[(group as any)?.materialIndex ?? 0] : material, renderer)
    }
}

/**
 * Sampled rough glass in real time (as EEVEE's ray-traced refraction): every frame, moving or not, the transmitted light
 * of the glass is sampled with one ray of its lobe per pixel and denoised by {@link TransmissionRayDenoiser} (the rays of
 * the neighbours reused, then over time and along the glass surfaces).
 *
 * Per frame, before the transmission render of ExtendedRenderPass (after the Gaussian chain, which the glass samples):
 * 1. the front faces of the glass objects, with the G-buffer's depth-normal material (its packing) and the local
 *    clipping planes of their materials, into {@link normalDepth}: the surfaces the denoiser reprojects and filters on
 *    (the G-buffer has only opaque objects);
 * 2. the raw transmission: the glass objects with their own materials, in the variant of TransmissionPlugin's
 *    material extension that writes only the sampled ray: its transmitted light, direction, distance and density, the
 *    exit point and the lobe ({@link rawActive}), into the four textures of {@link raw};
 * 3. the denoiser, into {@link output}, which the transmission render of the glass then reads at its pixel.
 * Skipped when no glass object of {@link isDenoisedMaterial} is visible.
 */
export class TransmissionDenoisePass {
    /**
     * Set by TransmissionPlugin, which calls {@link render} when true (before the transmission render of ExtendedRenderPass).
     */
    enabled = false

    /**
     * Whether a material is denoised: set by TransmissionPlugin (transmissive, a refraction model of the plugin).
     */
    isDenoisedMaterial: (material: Material) => boolean = () => false

    /**
     * True while the raw transmission is rendered (step 2): the material extension then sets TRANSMISSION_OUTPUT_RAW.
     */
    rawActive = false

    /**
     * True after a {@link render} of this frame produced {@link output}: the transmission render then reads it
     * (TRANSMISSION_DENOISED). Set false by ExtendedRenderPass after the transmission render.
     */
    outputReady = false

    readonly denoiser: TransmissionRayDenoiser

    /**
     * TransmissionPlugin.sampleRoughnessScale, set by the plugin: the alpha of the raw pass's lobe over the material's.
     */
    sampleRoughnessScale = 1
    private readonly _normalDepthMaterial: TransmissionNormalDepthMaterial
    private _normalDepth?: WebGLRenderTarget
    private _raw?: WebGLRenderTarget
    private _output?: WebGLRenderTarget
    private readonly _objects: Object3D[] = []
    // Counts the renders of the main camera, as SSGIPluginPass does. The denoiser keeps a history for each camera: one
    // that did not render in the last cycle (a virtual camera that was off, a former main camera) has its history targets
    // freed, and starts over if it renders again.
    private _cycle = 0
    private readonly _cameraCycles = new Map<string, number>()

    constructor(private readonly _renderer: RenderManager) {
        this.denoiser = new TransmissionRayDenoiser(_renderer)
        this._normalDepthMaterial = new TransmissionNormalDepthMaterial()
    }

    get normalDepth(): Texture | undefined {
        return this._normalDepth?.texture
    }

    get raw(): Texture | undefined {
        return this._raw?.texture
    }

    get output(): Texture | undefined {
        return this._output?.texture
    }

    /**
     * Renders steps 1-3 for this frame. `chain` is the target the glass samples (the Gaussian chain, already rendered,
     * set as renderer.userData.transmissionRenderTarget for the raw render). `mainCamera`: the scene's main camera, whose
     * renders count the cycles that free the history of a camera that stopped rendering (see _cycle). Returns false
     * when nothing was done.
     */
    render(renderer: WebGLRenderer, scene: Scene, camera: Camera, iCamera: ICamera, chain: WebGLRenderTarget, staticFrame: boolean, mainCamera?: ICamera): boolean {
        this.outputReady = false
        this._objects.length = 0
        this._collect(scene, camera)
        if (!this._objects.length) return false
        this._createTargets()
        // the other materials of a material array (opaque groups, glass that is not denoised) are hidden for these
        // renders, as three skips a group whose material is not visible: neither a surface of the filter nor raw light
        const hidden = this._hidden = this._hideOtherGroups()

        try {
            // 1. glass surfaces
            iCamera.updateShaderProperties(this._normalDepthMaterial as any)
            // cleared to white, as the G-buffer: depth 1 (nothing) where there is no glass
            renderTransmissiveObjects(renderer, scene, camera, this._objects, this._normalDepth!, this._normalDepthMaterial, 1, 0xffffff)

            // 2. raw transmission (the glass samples the chain)
            const ud = (renderer as any).userData
            const lastTransmissionTarget = ud.transmissionRenderTarget
            ud.transmissionRenderTarget = chain
            this.rawActive = true
            // the raw render writes data, not colour: the alpha of each target is a value (the index ratio, the
            // density, the alpha of the lobe, a normal), so no blending, whatever the material's (transparent glass
            // blends with its alpha, which would scale each target by that value)
            const blended = this._withoutBlending()
            try {
                renderTransmissiveObjects(renderer, scene, camera, this._objects, this._raw!, null, 0)
            } finally {
                for (const [m, blending] of blended) m.blending = blending
                this.rawActive = false
                ud.transmissionRenderTarget = lastTransmissionTarget
            }
        } finally {
            for (const m of hidden) m.visible = true
            this._hidden = []
        }

        // 3. denoise
        this._updateViews(iCamera, mainCamera)
        this.denoiser.render(renderer, this._raw!, this._output!, this._normalDepth!.texture, iCamera, staticFrame, this.sampleRoughnessScale)
        this.outputReady = true
        return true
    }

    // The visible meshes with a denoised material (visibility, layers; frustum culling is left to three).
    private _collect(object: Object3D, camera: Camera) {
        if (!object.visible) return
        const o = object as any
        if ((o.isMesh || o.isSkinnedMesh) && object.layers.test(camera.layers)) {
            const material = o.material as Material | Material[] | undefined
            if (material && (Array.isArray(material) ? material.some(m => this._denoises(m)) : this._denoises(material)))
                this._objects.push(object)
        }
        for (const child of object.children) this._collect(child, camera)
    }

    private _hidden: Material[] = [] // the materials hidden for the renders of the glass (_hideOtherGroups)

    /**
     * Runs `render` with the materials hidden for the raw render (the groups of material arrays that are not denoised)
     * shown again, as the rest of the frame sees them, then hides them again: for renders inside the raw render that are
     * not of it, as the back faces of a layer (TransmissionPlugin.beforeTransmissiveObject).
     */
    withOtherGroupsShown(render: () => void): void {
        const hidden = this._hidden
        for (const m of hidden) m.visible = true
        try {
            render()
        } finally {
            for (const m of hidden) m.visible = false
        }
    }

    // Hides the visible materials of the collected objects' material arrays that are not denoised; returns them.
    private _hideOtherGroups(): Material[] {
        const hidden: Material[] = []
        for (const o of this._objects) {
            const material = (o as any).material as Material | Material[]
            if (!Array.isArray(material)) continue
            for (const m of material) if (m && m.visible && !this._denoises(m)) {
                m.visible = false
                hidden.push(m)
            }
        }
        return hidden
    }

    // Sets NoBlending on the denoised materials of the collected objects; returns them with their blending.
    private _withoutBlending(): [Material, Blending][] {
        const blended: [Material, Blending][] = []
        for (const o of this._objects) {
            const material = (o as any).material as Material | Material[]
            for (const m of Array.isArray(material) ? material : [material]) {
                if (!m || !this._denoises(m) || m.blending === NoBlending || blended.some(b => b[0] === m)) continue
                blended.push([m, m.blending])
                m.blending = NoBlending
            }
        }
        return blended
    }

    private _denoises(material: Material) {
        return material.visible && (material as any).transmission > 0 && this.isDenoisedMaterial(material)
    }

    private _createTargets() {
        if (this._raw) return
        const r = this._renderer
        // the packing of the G-buffer's depth-normal material (one target): RGBA8, with a depth buffer of its own
        this._normalDepth = r.createTarget<WebGLRenderTarget>({
            type: UnsignedByteType,
            format: RGBAFormat,
            colorSpace: NoColorSpace,
            depthBuffer: true,
            generateMipmaps: false,
            minFilter: NearestFilter,
            magFilter: NearestFilter,
        })
        this._normalDepth.texture.name = 'TransmissionDenoisePass.normalDepth'
        for (const name of ['raw', 'output'] as const) {
            const t = r.createTarget<WebGLRenderTarget>({
                type: HalfFloatType,
                format: RGBAFormat,
                colorSpace: LinearSRGBColorSpace,
                depthBuffer: name === 'raw', // the nearest glass surface per pixel
                // the raw pass: the light, the ray, the exit and the lobe (TransmissionRayDenoiser)
                textureCount: name === 'raw' ? 4 : 1,
                generateMipmaps: false,
                minFilter: NearestFilter,
                magFilter: NearestFilter,
            })
            t.texture.name = 'TransmissionDenoisePass.' + name
            if (name === 'raw') this._raw = t
            else this._output = t
        }
    }

    // See _cycle. Without a main camera, every render is a cycle.
    private _updateViews(camera: ICamera, mainCamera: ICamera | undefined) {
        if (!mainCamera || camera === mainCamera) {
            this._cycle++
            for (const [uuid, cycle] of this._cameraCycles) {
                if (cycle >= this._cycle - 1) continue
                this._cameraCycles.delete(uuid)
                this.denoiser.disposeView(uuid)
            }
        }
        const last = this._cameraCycles.get(camera.uuid)
        if (last !== undefined && last < this._cycle - 1) this.denoiser.reset(camera)
        this._cameraCycles.set(camera.uuid, this._cycle)
    }

    /**
     * Clears the history of the denoiser (after a large change).
     */
    reset() {
        this.denoiser.reset()
    }

    dispose() {
        const r = this._renderer
        for (const t of [this._normalDepth, this._raw, this._output]) if (t) r.disposeTarget(t as any)
        this._normalDepth = this._raw = this._output = undefined
        this.denoiser.dispose()
        this._cameraCycles.clear()
        this._normalDepthMaterial.dispose()
    }
}
