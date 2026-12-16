import {
    FloatType,
    HalfFloatType,
    ITexture,
    NearestFilter,
    NearestMipmapNearestFilter,
    PMREMGenerator,
    RedFormat,
    Texture,
    WebGLRenderer,
    WebGLRenderTarget,
} from 'threepipe'
import {VolumeKernel} from './VolumeKernel'

// the importance of each texel of an N x N map over the equirectangular environment: its luminance times sin(theta)
// (PBRT v3 InfiniteAreaLight), the mean of a grid of samples over the texel
const importanceKernel = `
uniform sampler2D uEnv;
uniform ivec2 uSamples;
// the intense light sources only (US 9,905,042 B2: a threshold relative to the mean intensity of the probe): the
// luminance pyramid of the whole probe, its 1 x 1 level, and the threshold (0: all of the probe)
uniform sampler2D uMean;
uniform int uMeanMip;
uniform float uThreshold;
#define PI 3.14159265358979323846
vec4 kernel(ivec3 p) {
    // the mean luminance over the sphere: the mean of luminance sin(theta) over the square, over the mean of sin(theta)
    float meanLum = uThreshold > 0.0 ? texelFetch(uMean, ivec2(0), uMeanMip).r * PI / 2.0 : 0.0;
    vec2 n = vec2(uOutputSize.xy);
    float sum = 0.0;
    for (int y = 0; y < 64; y++) {
        if (y >= uSamples.y) break;
        for (int x = 0; x < 64; x++) {
            if (x >= uSamples.x) break;
            vec2 uv = (vec2(p.xy) + (vec2(x, y) + 0.5) / vec2(uSamples)) / n;
            vec3 c = textureLod(uEnv, uv, 0.0).rgb;
            float lat = (uv.y - 0.5) * PI;
            float lum = max(0.0, dot(c, vec3(0.212671, 0.715160, 0.072169)));
            if (lum > uThreshold * meanLum) sum += lum * cos(lat);
        }
    }
    return vec4(sum / float(uSamples.x * uSamples.y));
}
`

// one mip level of the importance map: the mean of the level 0 texels under a texel (each level straight from level 0,
// so that every level is the exact mean of its children and no level is read while it is drawn)
const pyramidKernel = `
uniform sampler2D uLevel0;
uniform int uLevel;
vec4 kernel(ivec3 p) {
    int k = 1 << uLevel;
    ivec2 o = p.xy * k;
    float sum = 0.0;
    for (int y = 0; y < 4096; y++) {
        if (y >= k) break;
        for (int x = 0; x < 4096; x++) {
            if (x >= k) break;
            sum += texelFetch(uLevel0, o + ivec2(x, y), 0).r;
        }
    }
    return vec4(sum / float(k * k));
}
`

/**
 * The environment of the scene for the path tracer ({@link VolumeMaterial.lightModel} `pathtrace`): an importance map
 * over an equirectangular environment, square with a power of two size and all its mip levels down to 1 x 1, which the
 * shader walks down to sample a direction by its radiance (volren's hierarchical warp; the map is weighted by sin(theta)
 * as PBRT's InfiniteAreaLight, see `pathtrace.ts`).
 *
 * The radiance is the environment texture itself. Built again when the texture or its version changes; the intensity
 * and the rotation of the environment are uniforms of the material.
 */
export class PathEnvironment {
    /**
     * Texels per side of the importance map.
     */
    readonly size: number
    private _level0?: WebGLRenderTarget
    private _pyramid?: WebGLRenderTarget
    private _intense?: WebGLRenderTarget
    private _pmrem?: WebGLRenderTarget
    private _importance?: VolumeKernel
    private _levels?: VolumeKernel
    private _key = ''

    /**
     * The intense light sources of the probe: texels brighter than this many times its mean luminance
     * (US 9,905,042 B2). Changing it builds the maps again.
     */
    intenseThreshold = 4

    constructor(size = 256) {
        this.size = 2 ** Math.round(Math.log2(Math.max(1, size)))
    }

    /**
     * The importance map of the intense light sources only, with its mips (its 1 x 1 level is 0 when there are none).
     */
    get intense(): ITexture | undefined {
        return this._key ? this._intense?.texture as ITexture : undefined
    }

    /**
     * The probe prefiltered by three.js PMREMGenerator (cube UV), for the slightly blurred probe of reflected rays.
     */
    get prefiltered(): ITexture | undefined {
        return this._key ? this._pmrem?.texture as ITexture : undefined
    }

    /**
     * The importance map with its mips, after {@link update}.
     */
    get importance(): ITexture | undefined {
        return this._key ? this._pyramid?.texture as ITexture : undefined
    }

    /**
     * Whether the environment can be sampled: an equirectangular texture with its image.
     */
    static Supports(env: ITexture | null | undefined): env is ITexture {
        // cube environments: to do (an equirectangular copy first)
        if (!env || (env as any).isCubeTexture) return false
        const img = (env as Texture).image as {width?: number, height?: number} | undefined
        return !!img?.width && !!img?.height
    }

    /**
     * Builds the importance map of `env` if it changed. Returns false when `env` cannot be sampled.
     */
    update(renderer: WebGLRenderer, env: ITexture): boolean {
        if (!PathEnvironment.Supports(env)) {
            this._key = ''
            return false
        }
        const key = env.uuid + ';' + env.version + ';' + this.intenseThreshold
        if (key === this._key) return true
        const n = this.size
        const levels = Math.round(Math.log2(n)) + 1
        // float sums where the GPU can render them, else half floats
        const type = renderer.extensions.has('EXT_color_buffer_float') ? FloatType : HalfFloatType
        if (!this._level0 || this._level0.texture.type !== type) {
            this._level0?.dispose()
            this._pyramid?.dispose()
            this._intense?.dispose()
            this._level0 = new WebGLRenderTarget(n, n, {format: RedFormat, type, minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false, depthBuffer: false})
            this._level0.texture.name = 'pathtrace-importance-0'
            this._pyramid = new WebGLRenderTarget(n, n, {format: RedFormat, type, minFilter: NearestMipmapNearestFilter, magFilter: NearestFilter, generateMipmaps: false, depthBuffer: false})
            this._pyramid.texture.name = 'pathtrace-importance'
            // a framebuffer per level (three.js renders into the level given to setRenderTarget)
            this._pyramid.texture.mipmaps = Array.from({length: levels}, () => ({})) as any
            this._intense = this._pyramid.clone()
            this._intense.texture.name = 'pathtrace-intense'
            this._intense.texture.mipmaps = Array.from({length: levels}, () => ({})) as any
        }
        if (!this._importance) this._importance = new VolumeKernel({
            name: 'PathEnvironmentImportance', fragment: importanceKernel,
            uniforms: {uEnv: {value: null}, uSamples: {value: [1, 1]}, uMean: {value: null}, uMeanMip: {value: 0}, uThreshold: {value: 0}},
        })
        if (!this._levels) this._levels = new VolumeKernel({
            name: 'PathEnvironmentPyramid', fragment: pyramidKernel,
            uniforms: {uLevel0: {value: null}, uLevel: {value: 0}},
        })
        const img = (env as Texture).image as {width: number, height: number}
        const iu = this._importance.uniforms
        iu.uEnv.value = env
        // a sample per environment texel at least, up to 64 per axis
        iu.uSamples.value = [Math.min(64, Math.max(1, Math.ceil(img.width / n))), Math.min(64, Math.max(1, Math.ceil(img.height / n)))]
        const build = (pyramid: WebGLRenderTarget, threshold: number) => {
            iu.uThreshold.value = threshold
            iu.uMean.value = this._pyramid!.texture
            iu.uMeanMip.value = levels - 1
            this._importance!.run(renderer, this._level0!)
            const lu = this._levels!.uniforms
            lu.uLevel0.value = this._level0!.texture
            for (let l = 0; l < levels; l++) {
                const s = Math.max(1, n >> l)
                lu.uLevel.value = l
                pyramid.viewport.set(0, 0, s, s)
                this._levels!.run(renderer, pyramid, 0, 1, l)
            }
            pyramid.viewport.set(0, 0, n, n)
        }
        // the whole probe, then its intense sources (the threshold reads the mean of the first)
        build(this._pyramid!, 0)
        build(this._intense!, this.intenseThreshold)
        iu.uEnv.value = null
        iu.uMean.value = null
        // the prefiltered probe for reflected rays
        this._pmrem?.dispose()
        const gen = new PMREMGenerator(renderer)
        this._pmrem = gen.fromEquirectangular(env as Texture)
        gen.dispose()
        this._key = key
        return true
    }

    dispose() {
        this._level0?.dispose()
        this._pyramid?.dispose()
        this._intense?.dispose()
        this._pmrem?.dispose()
        this._importance?.dispose()
        this._levels?.dispose()
        this._level0 = this._pyramid = this._intense = this._pmrem = this._importance = this._levels = undefined
        this._key = ''
    }
}
