import {Data3DTexture, LinearMipmapLinearFilter, Matrix3, RedFormat, RGBAFormat, UnsignedByteType, Vector3, WebGL3DRenderTarget, WebGLRenderer} from 'threepipe'
import {DerivedField, DerivedFieldPass} from './DerivedField'
import {VolumeKernel} from './VolumeKernel'
import {lightDepthGLSL} from './lightDepth'
import {generate3DMipmaps} from './mipmaps'
import {opacityKernelGLSL, opacityParamsKey, opacityReadCost, opacityUniforms, setOpacityProgram, setOpacityUniforms, VolumeOpacityParams} from './opacityParams'

export interface LightCacheParams extends VolumeOpacityParams {
    /**
     * Direction toward the sun (the shadow light) in texture coordinates, not normalized.
     */
    lightDirection: Vector3
    /**
     * World up in texture coordinates, not normalized.
     */
    upDirection: Vector3
    /**
     * The horizontal direction toward the sun in texture coordinates, not normalized (world up when the sun is
     * overhead).
     */
    sideDirection: Vector3
    /**
     * Voxel counts of the source texture.
     */
    sourceSize: [number, number, number]
    /**
     * Size of the cache relative to the source, per axis. Default 0.5.
     */
    scale: number
}

/**
 * The extinction stored per voxel of the cache, for the cone and the taps (the R8 target, mip mapped): the optical
 * depth across a voxel at the reference length, linear from 0 to EXT_MAX so the mips average it right. Denser voxels
 * (a transmittance under e^-8 across one) are clamped: they are dark either way.
 */
const EXT_MAX = 8

// supersampled: a cache voxel covers 1 / scale^3 source voxels
const extinctionKernel = `
${opacityKernelGLSL}
uniform vec3 uRefUnits;   // reference length of a cache voxel, in opacity unit distances, along x, y, z (all equal)
vec4 kernel(ivec3 p) {
    vec3 cell = 1.0 / vec3(uOutputSize);
    vec3 c = (vec3(p) + 0.5) * cell;
    float tau = 0.0;
    for (int i = 0; i < 8; i++) {
        vec3 o = vec3(float(i & 1), float((i >> 1) & 1), float((i >> 2) & 1)) - 0.5;
        tau += volOpticalDepth(volOpacity(c + 0.5 * o * cell), uRefUnits.x);
    }
    return vec4(clamp(tau / 8.0 / ${EXT_MAX.toFixed(1)}, 0.0, 1.0));
}
`

// Cloud Lab (lovisdotio/cloud-lab, MIT, engine/bake.glsl): the sun's optical depth by an exponentially widening cone
// through the extinction mips, sky visibility from a widening cone up, the lit mass (its mips are the light from lit
// neighbours) and the visibility below and to the side. Cloud Lab's distances (km, with its 115 m cache voxels) are in
// cache voxels here, so they fit a volume of any size; its mip levels are of a field 1.67 times finer than its cache,
// so they are 0.74 lower here (the extinction is at the cache's resolution).
const cacheKernel = `
uniform highp sampler3D uExtinction;
uniform vec3 uSunStep;    // one cache voxel toward the sun, in texture coordinates
uniform vec3 uUpStep;     // one cache voxel up
uniform vec3 uSideStep;   // one cache voxel toward the horizontal of the sun
uniform float uSunLength; // length of uSunStep relative to the reference length of the extinction
${lightDepthGLSL}
bool volInside(vec3 q) {
    return all(greaterThanEqual(q, vec3(0.0))) && all(lessThanEqual(q, vec3(1.0)));
}
// optical depth across a voxel at the reference length, at a mip level; none outside the box
float volExt(vec3 q, float lod) {
    return volInside(q) ? textureLod(uExtinction, q, max(lod, 0.0)).r * ${EXT_MAX.toFixed(1)} : 0.0;
}
// how much of a voxel is taken (Cloud Lab's density mask, 0 to 1)
float volMass(vec3 q, float lod) {
    return 1.0 - exp(-volExt(q, lod));
}
vec4 kernel(ivec3 p) {
    vec3 v = (vec3(p) + 0.5) / vec3(uOutputSize);
    // the sun: 15 steps, each 1.304 times longer, read from coarser mips farther away
    vec3 q = v;
    float tau = 0.0;
    float s = 0.55;
    for (int i = 0; i < 15; i++) {
        vec3 m = q + uSunStep * (0.49 * s);
        if (!volInside(m)) break;
        tau += s * uSunLength * volExt(m, float(i) * 0.28 - 1.54);
        if (tau > 85.0) break;
        q += uSunStep * s;
        s *= 1.304;
    }
    // the sky: a widening cone up
    float cover = 0.31 * volMass(v + uUpStep * 1.06, 0.26) + 0.30 * volMass(v + uUpStep * 3.08, 1.26)
                + 0.23 * volMass(v + uUpStep * 7.1, 2.26) + 0.16 * volMass(v + uUpStep * 14.8, 3.26);
    float openSky = exp(-3.8 * cover);
    // light the mass here sends on (its mips light the neighbours)
    float mass = volMass(v, 0.26);
    float reflected = mass * (exp(-0.21 * tau) * 0.67 + 0.33 * exp(-0.047 * tau));
    // below and to the side: keeps the underside shaped when the sky is blocked
    float lower = 0.26 * volMass(v - uUpStep * 1.15, 0.26) + 0.28 * volMass(v - uUpStep * 2.8, 1.26)
                + 0.24 * volMass(v + uSideStep * 3.1 - uUpStep * 1.54, 1.26) + 0.22 * volMass(v + uSideStep * 7.4 - uUpStep * 2.9, 2.26);
    return vec4(volEncodeLightDepth(tau), openSky, reflected, exp(-4.15 * lower));
}
`

/**
 * Voxels of a {@link LightCache} at most: it is soft (a cone), and the march reads the detail near each sample from
 * the field itself, so a coarse cache is enough (Cloud Lab's has 96 x 72 x 96). About 21 MB with its mips, both
 * buffers and the extinction.
 */
export const LIGHT_CACHE_MAX_VOXELS = 2 ** 21

/**
 * Size of the {@link LightCache} of a field: `scale` of it per axis, smaller if that is over
 * {@link LIGHT_CACHE_MAX_VOXELS}.
 */
export function lightCacheSize(sourceSize: [number, number, number], scale: number): [number, number, number] {
    const n = sourceSize[0] * sourceSize[1] * sourceSize[2] * scale ** 3
    const s = n > LIGHT_CACHE_MAX_VOXELS ? scale * Math.cbrt(LIGHT_CACHE_MAX_VOXELS / n) : scale
    return sourceSize.map(x => Math.max(2, Math.ceil(x * s))) as [number, number, number]
}

/**
 * The light of a volume from one light and the sky, as Cloud Lab caches it for its clouds (lovisdotio/cloud-lab,
 * MIT): for each voxel the optical depth toward the sun (red, `1 / (1 + 0.24 τ)`), traced through a widening cone of
 * the extinction mips so it is soft, as light scattered many times is; how open the sky above is (green); the light
 * the mass there sends on (blue), whose mips light its neighbours; and how open it is below and to the side (alpha).
 * One RGBA8 texture with mips, at `scale` of the source, at most {@link LIGHT_CACHE_MAX_VOXELS}. The march adds the detail near each sample (a few short
 * taps toward the sun) and reads the rest from here ({@link VolumeMaterial.lightModel} `'cloud'`).
 *
 * Built in two passes: the extinction of each voxel (8 samples, with mips), then the cache from it. Kept double
 * buffered like {@link LightVolume}.
 *
 * @category Derived Fields
 */
export class LightCache extends DerivedField {
    readonly isLightCache = true
    name = 'light-cache'

    private _front?: WebGL3DRenderTarget
    private _back?: WebGL3DRenderTarget
    private _extinction?: WebGL3DRenderTarget
    private _extKernel?: VolumeKernel
    private _cacheKernel?: VolumeKernel
    private _params?: LightCacheParams
    private _key = ''
    private _size: [number, number, number] = [1, 1, 1]
    private _extMips = false
    private _renderer?: WebGLRenderer

    get size(): [number, number, number] {
        return this._size
    }

    /**
     * The last finished cache (with mips), or undefined before the first build.
     */
    get texture(): Data3DTexture | undefined {
        return this._front?.texture
    }

    /**
     * The inputs last set ({@link setParams}): the voxel model of the volume, for passes that read it as the kernels do
     * (the air of `VolumeShaftsPlugin`).
     */
    get params(): Readonly<LightCacheParams> | undefined {
        return this._params
    }

    get gpuBytes() {
        const [x, y, z] = this._size
        const n = x * y * z
        // RGBA8 front and back, R8 extinction, each with mips (about 8/7)
        return Math.round(((this._front ? 4 : 0) + (this._back ? 4 : 0) + (this._extinction ? 1 : 0)) * n * 8 / 7)
    }

    /**
     * Sets the inputs; the cache is built again when they change. Directions that moved by less than about half a
     * degree keep it.
     */
    setParams(params: LightCacheParams) {
        const q = (v: Vector3) => {
            const d = v.clone().normalize()
            return [d.x, d.y, d.z].map(x => Math.round(x * 100) / 100).join(' ')
        }
        const key = [opacityParamsKey(params), q(params.lightDirection), q(params.upDirection), q(params.sideDirection),
            params.sourceSize.join('x'), params.scale].join(',')
        this._params = params
        if (key !== this._key) {
            this._key = key
            this.invalidate()
        }
    }

    protected _canBuild() {
        return !!this._params && this._params.lightDirection.lengthSq() > 1e-12
    }

    protected _onBuilt() {
        if (this._renderer && this._back) generate3DMipmaps(this._renderer, this._back)
        const t = this._front
        this._front = this._back
        this._back = t
        this._frontSun.step.copy(this._backSun.step)
        this._frontSun.units = this._backSun.units
        this._frontUp.copy(this._backUp)
    }

    /**
     * A direction in texture coordinates as one cache voxel along it (in texture coordinates), and its length in
     * opacity unit distances.
     */
    private _voxelStep(dir: Vector3, grid: [number, number, number], p: LightCacheParams) {
        const g = new Vector3(...grid)
        const inVoxels = dir.clone().multiply(g)
        if (inVoxels.lengthSq() < 1e-24) return {step: new Vector3(), units: 0}
        inVoxels.normalize()
        const step = inVoxels.clone().divide(g)
        // the physical vector of the step: texture units times the texture's length in opacity units, slanted
        const units = step.clone().multiply(new Vector3(...p.sourceSize).multiply(new Vector3(...p.unitScale)))
        if (p.shear) units.applyMatrix3(new Matrix3().fromArray(p.shear))
        return {step, units: units.length()}
    }

    protected _createPasses(renderer: WebGLRenderer): DerivedFieldPass[] {
        this._renderer = renderer
        const p = this._params!
        const grid = lightCacheSize(p.sourceSize, p.scale)
        this._size = grid
        const mipmapped = (t: WebGL3DRenderTarget) => {
            t.texture.minFilter = LinearMipmapLinearFilter
            return t
        }
        this._extinction = mipmapped(this._makeTarget(this._extinction, grid, {format: RedFormat, type: UnsignedByteType, linear: true, name: 'light-cache-extinction'}))
        this._back = mipmapped(this._makeTarget(this._back, grid, {format: RGBAFormat, type: UnsignedByteType, linear: true, name: 'light-cache'}))
        if (!this._extKernel) this._extKernel = new VolumeKernel({
            name: 'VolumeLightCacheExtinction',
            fragment: extinctionKernel,
            uniforms: {...opacityUniforms(), uRefUnits: {value: [1, 1, 1]}},
        })
        setOpacityProgram([this._extKernel], p)
        if (!this._cacheKernel) this._cacheKernel = new VolumeKernel({
            name: 'VolumeLightCache',
            fragment: cacheKernel,
            uniforms: {
                uExtinction: {value: null}, uSunStep: {value: new Vector3()}, uUpStep: {value: new Vector3()},
                uSideStep: {value: new Vector3()}, uSunLength: {value: 1},
            },
        })
        // the reference length: the mean length of a cache voxel's edges, in opacity unit distances
        const edge = [0, 1, 2].map(i => {
            const d = new Vector3()
            d.setComponent(i, 1)
            return this._voxelStep(d, grid, p).units
        })
        const ref = Math.cbrt(edge[0] * edge[1] * edge[2]) || 1
        const sun = this._voxelStep(p.lightDirection, grid, p)
        const up = this._voxelStep(p.upDirection, grid, p)
        const side = this._voxelStep(p.sideDirection.lengthSq() > 1e-12 ? p.sideDirection : p.upDirection, grid, p)
        this._backSun = sun
        this._backUp.copy(up.step)
        this._extMips = false
        return [{
            kernel: this._extKernel,
            target: this._extinction,
            cost: 8 * opacityReadCost(p),
            before: () => {
                setOpacityUniforms(this._extKernel!.uniforms, p)
                this._extKernel!.uniforms.uRefUnits.value = [ref, ref, ref]
            },
        }, {
            kernel: this._cacheKernel,
            target: this._back,
            cost: 31,
            before: () => {
                // the extinction is finished: its mips, once
                if (!this._extMips) this._extMips = generate3DMipmaps(renderer, this._extinction!)
                const u = this._cacheKernel!.uniforms
                u.uExtinction.value = this._extinction!.texture
                u.uSunStep.value.copy(sun.step)
                u.uUpStep.value.copy(up.step)
                u.uSideStep.value.copy(side.step)
                u.uSunLength.value = sun.units / ref
            },
        }]
    }

    /**
     * One cache voxel toward the sun, in texture coordinates, and its length in opacity unit distances, for the last
     * finished cache: the march's short taps toward the sun.
     */
    get sunStep(): {readonly step: Vector3, readonly units: number} {
        return this._frontSun
    }

    /**
     * One cache voxel up (world up), in texture coordinates, for the last finished cache.
     */
    get upStep(): Vector3 {
        return this._frontUp
    }

    private _frontSun = {step: new Vector3(), units: 0}
    private _backSun = {step: new Vector3(), units: 0}
    private _frontUp = new Vector3()
    private _backUp = new Vector3()

    protected _releaseGpu() {
        this._front?.dispose()
        this._back?.dispose()
        this._extinction?.dispose()
        this._front = this._back = this._extinction = undefined
        this._extKernel?.dispose()
        this._cacheKernel?.dispose()
        this._extKernel = this._cacheKernel = undefined
    }
}
