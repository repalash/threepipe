import {
    Box2,
    Camera,
    HalfFloatType,
    LinearFilter,
    LinearMipmapLinearFilter,
    LinearSRGBColorSpace,
    Material,
    NoColorSpace,
    Object3D,
    RGBAFormat,
    Vector2,
    WebGLRenderer,
    WebGLRenderTarget,
} from 'three'
import {FullScreenQuad} from 'three/examples/jsm/postprocessing/Pass.js'
import {glsl} from 'ts-browser-helpers'
import {RenderTargetManager} from '../../../rendering'
import {ExtendedShaderMaterial, IWebGLRenderer} from '../../../core'
import {MaterialExtension} from '../../../materials'
import {shaderUtils} from '../../../utils'
import transmissionBlurShader from '../shaders/transmissionBlurShader.glsl'

/**
 * A Gaussian mip chain of the scene colour for the transmission render of {@link ExtendedRenderPass}, used in place of the
 * box mipmaps that three.js generates on the transmission target (`renderer.userData.blurTransmissionTarget`).
 *
 * The transmission shader reads its target as a mip chain: `textureBicubic(transmissionSamplerMap, uv, lod)` with
 * `lod = log2(transmissionSamplerSize.x) * applyIorToRoughness(roughness, ior)`. This pass writes such a chain into the
 * mip levels of its own linear HalfFloat target, of the size of the source: level 0 is a copy of the source, decoded
 * from RGBM when the source is RGBM, and level i is a separable Gaussian blur of level i - 1 at half the size.
 * So the levels are filtered in linear colour (box mipmaps of an RGBM target average encoded texels), it works with a
 * multisampled source (that one is resolved when its render ends), and the sampled texture is never the target the
 * transmissive objects render into.
 *
 * Rendering into the mip levels of a 2D render target is three.js r163+: `texture.mipmaps` holds one entry per level
 * (WebGLTextures.setupRenderTarget makes a framebuffer per level) and `setRenderTarget(target, 0, level)`.
 */
export class TransmissionBlurPass {
    /**
     * Set by TransmissionPlugin (mode 'gaussian' or 'depth-aware'). When false, three's mipmaps are used as before.
     */
    enabled = false

    /**
     * Standard deviation of the Gaussian of each level, in texels of the level it reads (the one above).
     */
    get sigma(): number {
        return this._blurMaterial.uniforms.sigma.value
    }

    set sigma(value: number) {
        this._blurMaterial.uniforms.sigma.value = value
        const radius = gaussianKernelRadius(value)
        if (this._blurMaterial.defines.KERNEL_RADIUS !== radius) {
            this._blurMaterial.defines.KERNEL_RADIUS = radius
            this._blurMaterial.needsUpdate = true
        }
        this._stepVariance = transmissionBlurStepVariance(value)
    }

    /**
     * The variance one level adds to the level above, in texels of that level: the discrete Gaussian of
     * {@link sigma} and the 2-tap average of the half-size sampling. See {@link transmissionBlurVariance}.
     */
    get stepVariance(): number {
        return this._stepVariance
    }

    private _stepVariance = transmissionBlurStepVariance(1)

    /**
     * The target of the chain, after the first {@link render}.
     */
    get target(): WebGLRenderTarget | undefined {
        return this._target
    }

    private _target?: WebGLRenderTarget
    private _hasChain = false
    // per level (index 1 up): the rectangle of the source (uv) changed since that level was rendered
    private _pending: Box2[] = []

    /**
     * Whether a level is behind the source after a partial {@link render} with fewer `levels`.
     */
    get hasPendingLevels(): boolean {
        return this._pending.some(b => !b.isEmpty())
    }
    private _temps: WebGLRenderTarget[] = []
    private readonly _fsQuad = new FullScreenQuad()
    private readonly _copyMaterial: ExtendedShaderMaterial
    private readonly _blurMaterial: ExtendedShaderMaterial

    constructor(private readonly _targetManager: RenderTargetManager) {
        this._copyMaterial = new ExtendedShaderMaterial({
            uniforms: {
                tSource: {value: null},
            },
            vertexShader: shaderUtils.defaultVertex,
            fragmentShader: glsl`
                varying vec2 vUv;
                void main() {
                    gl_FragColor = tSourceTexelToLinear(textureLod(tSource, vUv, 0.));
                    #include <colorspace_fragment>
                }
            `,
            depthTest: false,
            depthWrite: false,
        }, ['tSource'])
        this._blurMaterial = new ExtendedShaderMaterial({
            uniforms: {
                tSource: {value: null},
                sourceLod: {value: 0},
                sourceTexelSize: {value: new Vector2()},
                direction: {value: new Vector2()},
                sigma: {value: 1},
            },
            defines: {KERNEL_RADIUS: 3},
            vertexShader: shaderUtils.defaultVertex,
            fragmentShader: transmissionBlurShader,
            depthTest: false,
            depthWrite: false,
        }, ['tSource'])
    }

    /**
     * True when the renderer can render into a HalfFloat target (the context is always WebGL2).
     */
    isSupported(renderer: WebGLRenderer): boolean {
        return renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float')
    }

    /**
     * Writes the blurred mip chain of `source` and returns the target to sample, or undefined when not supported.
     * With `dirty` (a rectangle of the screen in uv, 0 to 1, can be empty), only that part of `source` changed since
     * the last render of the chain (the sorted transmission render of ExtendedRenderPass): each level is rendered only where
     * it can change, the rectangle grown by the footprint of the blur down to that level (scissor), and only the
     * levels below `levels` (smooth glass reads only level 0); the others keep the changed rectangle until a render
     * asks for them ({@link hasPendingLevels}). The whole chain when the target was just made or resized.
     * The renderer's render target, its mip level and cube face are restored.
     */
    render(renderer: WebGLRenderer, source: WebGLRenderTarget, dirty?: Box2, levels = Infinity): WebGLRenderTarget | undefined {
        if (!this.isSupported(renderer) || !source.width || !source.height) return undefined
        const target = this._getTarget(source.width, source.height)
        const partial = !!dirty && this._hasChain
        this._hasChain = true
        const count = target.texture.mipmaps!.length
        if (!partial) this._pending.forEach(b => b.makeEmpty())
        else for (let level = 1; level < count; level++) this._pending[level].union(dirty!)

        const lastTarget = renderer.getRenderTarget()
        const lastCubeFace = renderer.getActiveCubeFace()
        const lastMipLevel = renderer.getActiveMipmapLevel()
        const lastAutoClear = renderer.autoClear
        renderer.autoClear = false // every texel is written by the quad

        ;(renderer as IWebGLRenderer).renderWithModes({
            sceneRender: true,
            opaqueRender: true,
            shadowMapRender: false,
            backgroundRender: false,
            transparentRender: true,
            transmissionRender: false,
        }, () => {
            const w = target.width, h = target.height
            // the taps of one direction reach KERNEL_RADIUS texels of the level read, and the bilinear tap one more
            const reach = this._blurMaterial.defines.KERNEL_RADIUS + 1
            if (!partial || !dirty!.isEmpty()) {
                this._copyMaterial.uniforms.tSource.value = source.texture
                setScissor(target, partial ? dirty : undefined, w, h)
                this._renderLevel(renderer, this._copyMaterial, target, 0)
            }
            for (let level = 1; level < Math.min(levels, count); level++) {
                const pending = this._pending[level]
                if (partial && pending.isEmpty()) continue
                // the changed rectangle, grown by the footprint of each level down to this one
                const rect = partial ? tempRect.copy(pending) : undefined
                for (let l = 1; rect && l <= level; l++) {
                    const lw = Math.max(1, w >> l), lh = Math.max(1, h >> l)
                    const pw = Math.max(1, w >> l - 1), ph = Math.max(1, h >> l - 1)
                    rect.expandByVector(tempGrow.set(reach / pw + 2 / lw, reach / ph + 2 / lh))
                }
                pending.makeEmpty()
                const temp = this._temps[level - 1]
                const lw = Math.max(1, w >> level), lh = Math.max(1, h >> level), ph = Math.max(1, h >> level - 1)
                // Horizontal: level - 1 (w, h) -> temp (w / 2, h)
                setScissor(temp, rect, lw, ph)
                this._setBlur(target, level - 1, 1, 0)
                this._renderLevel(renderer, this._blurMaterial, temp, 0)
                // Vertical: temp (w / 2, h) -> level (w / 2, h / 2)
                setScissor(target, rect, lw, lh)
                this._setBlur(temp, 0, 0, 1)
                this._renderLevel(renderer, this._blurMaterial, target, level)
            }
            target.scissorTest = false
            this._temps.forEach(t => t.scissorTest = false)
        })
        this._copyMaterial.uniforms.tSource.value = null
        this._blurMaterial.uniforms.tSource.value = null

        renderer.autoClear = lastAutoClear
        renderer.setRenderTarget(lastTarget, lastCubeFace, lastMipLevel)
        return target
    }

    private _setBlur(source: WebGLRenderTarget, lod: number, dx: number, dy: number) {
        const u = this._blurMaterial.uniforms
        u.tSource.value = source.texture
        u.sourceLod.value = lod
        u.sourceTexelSize.value.set(1 / Math.max(1, source.width >> lod), 1 / Math.max(1, source.height >> lod))
        u.direction.value.set(dx, dy)
    }

    private _renderLevel(renderer: WebGLRenderer, material: Material, target: WebGLRenderTarget, level: number) {
        // setRenderTarget uses target.viewport, which is the size of level 0
        target.viewport.set(0, 0, Math.max(1, target.width >> level), Math.max(1, target.height >> level))
        renderer.setRenderTarget(target, 0, level)
        this._fsQuad.material = material
        this._fsQuad.render(renderer)
        target.viewport.set(0, 0, target.width, target.height)
    }

    private _getTarget(width: number, height: number): WebGLRenderTarget {
        let target = this._target
        if (target && target.width === width && target.height === height) return target
        this._hasChain = false // a new or resized target: the next render is the whole chain
        if (!target) {
            target = this._targetManager.createTarget<WebGLRenderTarget>({
                size: {width, height},
                type: HalfFloatType,
                format: RGBAFormat,
                colorSpace: NoColorSpace, // linear: the transmission shader does not decode it (transmissionSamplerMapEncoding)
                depthBuffer: false,
                generateMipmaps: false, // the levels are rendered here, three.js must not regenerate them
            })
            target.texture.name = 'TransmissionBlurPass.target'
            this._target = target
        } else {
            target.setSize(width, height) // disposes the GL target, it is set up again on the next setRenderTarget
        }
        // createTarget sets LinearFilter when generateMipmaps is false
        target.texture.minFilter = LinearMipmapLinearFilter
        target.texture.magFilter = LinearFilter
        // A complete chain, down to 1x1, as the transmission shader can read up to lod log2(width)
        const levels = Math.floor(Math.log2(Math.max(width, height))) + 1
        // For a render target only the number of entries is used (a framebuffer and a texImage2D per level), not the data.
        target.texture.mipmaps = Array.from({length: levels}, (_, i) => ({width: Math.max(1, width >> i), height: Math.max(1, height >> i)})) as any[]
        this._pending = Array.from({length: levels}, () => new Box2())

        // One temp per level, for the horizontal pass: (width of the level, height of the level above)
        this._disposeTemps()
        for (let level = 1; level < levels; level++) {
            const temp = this._targetManager.createTarget<WebGLRenderTarget>({
                size: {width: Math.max(1, width >> level), height: Math.max(1, height >> level - 1)},
                type: HalfFloatType,
                format: RGBAFormat,
                colorSpace: NoColorSpace,
                depthBuffer: false,
                generateMipmaps: false,
                minFilter: LinearFilter,
                magFilter: LinearFilter,
            })
            temp.texture.name = 'TransmissionBlurPass.temp' + level
            this._temps.push(temp)
        }
        return target
    }

    private _disposeTemps() {
        this._temps.forEach(t => this._targetManager.disposeTarget(t as any))
        this._temps = []
    }

    dispose() {
        this._disposeTemps()
        if (this._target) this._targetManager.disposeTarget(this._target as any)
        this._target = undefined
        this._copyMaterial.dispose()
        this._blurMaterial.dispose()
        this._fsQuad.dispose()
    }
}

/**
 * Half width of the kernel of the blur shader for `sigma` (KERNEL_RADIUS): 3 sigma, at least 1.
 */
export function gaussianKernelRadius(sigma: number): number {
    return Math.max(1, Math.ceil(3 * sigma))
}

/**
 * The variance, in texels of the level read, that one level of {@link TransmissionBlurPass} adds to the level above:
 * - the discrete Gaussian of transmissionBlurShader.glsl, weights exp(-k^2 / (2 sigma^2)) for |k| <= KERNEL_RADIUS,
 *   normalized: its variance is sum(k^2 w_k) / sum(w_k), close to sigma^2 from sigma 1 up, less below;
 * - plus 1/4: each texel of the half-size level is centred between two texels of the level read, so every tap of the
 *   bilinear sampler is the mean of those two, a 2-tap box of variance 1/4. The two convolve, so the variances add.
 */
export function transmissionBlurStepVariance(sigma: number): number {
    const radius = gaussianKernelRadius(sigma)
    let sum = 0
    let moment = 0
    for (let k = -radius; k <= radius; k++) {
        const w = Math.exp(-0.5 * k * k / (sigma * sigma))
        sum += w
        moment += k * k * w
    }
    return moment / sum + 0.25
}

/**
 * The variance, in texels of level 0, of the blur the transmission shader samples at `lod` from the chain of
 * {@link TransmissionBlurPass} (sampled with three's textureBicubic):
 * - level 0 is a copy; level i adds `stepVariance` texels^2 of level i - 1 ({@link transmissionBlurStepVariance}),
 *   and a texel of level i - 1 is 2^(i-1) texels of level 0, so the levels add stepVariance * (4^i - 1) / 3;
 * - textureBicubic reconstructs level i with the cubic B-spline (the w0..w3 of transmission_pars_fragment), variance
 *   1/3 texels^2 of level i, so 4^i / 3;
 * - V(i) = stepVariance * (4^i - 1) / 3 + 4^i / 3. Between two levels textureBicubic mixes them linearly, and the
 *   variance of a mix of two centred kernels is the same mix of their variances.
 *
 * Filament (PostProcessManager.cpp, prepareMipmapSSR) uses sigma = sigma0 * sqrt(5)^lod for the same kind of chain, a
 * simplification ("we pretend that lod 0 is blurred by sigma0"); summing the variances, the standard deviation of
 * such a chain grows by a factor that tends to 2 per level. {@link transmissionBlurLod} is the inverse, the GLSL one is
 * in transmissionDepthAware.glsl.
 */
export function transmissionBlurVariance(lod: number, stepVariance: number): number {
    const level = Math.floor(lod)
    const v = (i: number) => (stepVariance * (Math.pow(4, i) - 1) + Math.pow(4, i)) / 3
    return v(level) + (lod - level) * (v(level + 1) - v(level))
}

/**
 * The lod at which the chain has the blur `variance` (texels^2 of level 0): the inverse of
 * {@link transmissionBlurVariance}, clamped to [0, maxLod]. Same as transmissionBlurLod in transmissionDepthAware.glsl.
 */
export function transmissionBlurLod(variance: number, stepVariance: number, maxLod: number): number {
    const a = (stepVariance + 1) / 3
    const b = -stepVariance / 3
    if (variance <= a + b) return 0
    const level = Math.floor(0.5 * Math.log2((variance - b) / a))
    const p = Math.pow(4, level)
    const lod = level + Math.min(1, Math.max(0, (variance - (a * p + b)) / (3 * a * p)))
    return Math.min(lod, maxLod)
}

/**
 * The colour space the transmission shader decodes `transmissionSamplerMap` with, as WebGLPrograms picks it
 * (`transmissionSamplerMapEncoding`) from `renderer.userData.transmissionRenderTarget`.
 */
export function transmissionSamplerColorSpace(renderer: WebGLRenderer): string {
    const target = (renderer as any).userData?.transmissionRenderTarget as WebGLRenderTarget | undefined
    return target ? target.texture.colorSpace || LinearSRGBColorSpace : LinearSRGBColorSpace
}

/**
 * Recompiles a transmissive material when the colour space of the transmission target changes, for example from the
 * RGBM composer target ('mipmap') to the linear target of {@link TransmissionBlurPass} ('gaussian').
 * three.js chooses the decode of transmissionSamplerMap when the program is compiled, but the colour space is not in
 * the program cache key or in the checks for a program change, so the first one would stay.
 */
export function makeTransmissionColorSpaceExtension(): MaterialExtension {
    const colorSpaces = new WeakMap<Material, string>()
    return {
        isCompatible: (material) => (material as any).isMeshPhysicalMaterial === true,
        onObjectRender: (_object, material, renderer) => {
            const m = material as any
            if (!(m.transmission > 0)) return
            const colorSpace = transmissionSamplerColorSpace(renderer)
            if (colorSpaces.get(m) === colorSpace) return
            colorSpaces.set(m, colorSpace)
            m.needsUpdate = true
        },
        computeCacheKey: (material) => colorSpaces.get(material as any) ?? '',
    }
}

/**
 * True if a visible object with a transmissive material is in `object` for `camera`, as three.js sorts them into the
 * transmissive render list (material.transmission > 0), without the frustum test.
 */
export function hasVisibleTransmissive(object: Object3D, camera: Camera): boolean {
    if (!object.visible) return false
    if (object.layers.test(camera.layers)) {
        const material = (object as any).material as Material | Material[] | undefined
        if (material && (Array.isArray(material) ? material.some(isTransmissive) : isTransmissive(material))) return true
    }
    for (const child of object.children) {
        if (hasVisibleTransmissive(child, camera)) return true
    }
    return false
}

function isTransmissive(material: Material): boolean {
    return material.visible && (material as any).transmission > 0
}

// The scissor of `target` (in pixels of a level of size width x height) to `rect` (uv, rounded out), or none (the whole
// level) when there is no rectangle or it covers the level.
function setScissor(target: WebGLRenderTarget, rect: Box2 | undefined, width: number, height: number) {
    if (!rect) {
        target.scissorTest = false
        return
    }
    const x0 = Math.max(0, Math.floor(rect.min.x * width)), y0 = Math.max(0, Math.floor(rect.min.y * height))
    const x1 = Math.min(width, Math.ceil(rect.max.x * width)), y1 = Math.min(height, Math.ceil(rect.max.y * height))
    target.scissorTest = x0 > 0 || y0 > 0 || x1 < width || y1 < height
    target.scissor.set(x0, y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0))
}
const tempRect = new Box2()
const tempGrow = new Vector2()
