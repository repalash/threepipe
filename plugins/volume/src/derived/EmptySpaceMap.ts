import {setValueScaleUniforms, valueScaleGLSL, valueScaleUniforms, VolumeValueScale} from '../scaling'
import {
    Data3DTexture,
    DataTexture,
    FloatType,
    HalfFloatType,
    NearestFilter,
    RedFormat,
    Texture,
    UnsignedByteType,
    WebGL3DRenderTarget,
} from 'threepipe'
import {DerivedField, DerivedFieldPass} from './DerivedField'
import {MinMaxBlocks} from './MinMaxBlocks'
import {VolumeKernel} from './VolumeKernel'

/**
 * What makes a block of the volume worth sampling.
 * - `transfer`: some value in the block has a non-zero opacity on the transfer function (composite and x-ray rays).
 * - `iso`: the value range of the block contains the iso value (isosurface rays).
 */
export type EmptySpaceMode = 'transfer' | 'iso'

export interface EmptySpaceParams {
    mode: EmptySpaceMode
    /**
     * Texture value to transfer function coordinate: `t * valueMap[0] + valueMap[1]`, as in the material.
     */
    valueMap: [number, number]
    /**
     * The iso value on the transfer function coordinate before the value scale (not clamped), for `iso`.
     */
    iso: number
    /**
     * The baked transfer function (RGBA bytes); its opacity decides `transfer` occupancy.
     */
    transferTexture: DataTexture
    /**
     * The value scale of the material ({@link VolumeMaterial.valueScale}) and its log exponent. Default linear.
     */
    valueScale?: VolumeValueScale
    logExponent?: number
    /**
     * How far the material's hooks can move a texture value (render-time detail, `VolumeMaterialExtension.skipBounds`):
     * the range of each block is widened by it, so a block that could show after them is kept. Default 0.
     */
    margin?: number
    /**
     * Also build the majorant of each block ({@link EmptySpaceMap.majorantTexture}): the largest optical depth per
     * opacity unit distance (before the material's density) that the transfer function gives a value in the block's
     * range, for the delta tracking of the path tracer ({@link VolumeMaterial.lightModel} `pathtrace`). Default off.
     */
    majorant?: boolean
}

const occupancyKernel = `
uniform sampler3D uMinMax;
uniform sampler2D uTfCount;   // number of transfer function texels with opacity > 0, up to and including each texel
uniform vec2 uValueMap;
uniform float uIso;
uniform int uMode;            // 0 transfer, 1 iso
${valueScaleGLSL}
uniform int uOpenEnds;        // 1: 0 and 1 also stand for values below and above (see MinMaxBlocks)
uniform vec2 uOpenExtent;     // the smallest and largest texture value of the field: what an open end stands for
uniform float uMargin;        // texture values the hooks of the material can add or take away
vec4 kernel(ivec3 b) {
    vec2 mm = texelFetch(uMinMax, b, 0).rg;
    float t0 = (uOpenEnds == 1 && mm.x <= 0.0 ? min(uOpenExtent.x, 0.0) : mm.x) - uMargin;
    float t1 = (uOpenEnds == 1 && mm.y >= 1.0 ? max(uOpenExtent.y, 1.0) : mm.y) + uMargin;
    // the scales are monotonic: the range of the scaled values is that of the scaled ends
    float v0 = volScale(t0 * uValueMap.x + uValueMap.y);
    float v1 = volScale(t1 * uValueMap.x + uValueMap.y);
    float lo = min(v0, v1);
    float hi = max(v0, v1);
    bool occupied;
    if (uMode == 1) {
        // the iso value is before the value scale (which clamps to the range)
        float r0 = t0 * uValueMap.x + uValueMap.y, r1 = t1 * uValueMap.x + uValueMap.y;
        occupied = min(r0, r1) <= uIso && uIso <= max(r0, r1);
    } else {
        // the texels a linear lookup between clamp(lo) and clamp(hi) can touch: the material reads value v at texel
        // position v * (w - 1) (texel centres at whole numbers), between texels floor and floor + 1
        int w = textureSize(uTfCount, 0).x;
        float fw = float(w - 1);
        int i0 = clamp(int(floor(clamp(lo, 0.0, 1.0) * fw)), 0, w - 1);
        int i1 = clamp(int(floor(clamp(hi, 0.0, 1.0) * fw)) + 1, 0, w - 1);
        float c1 = texelFetch(uTfCount, ivec2(i1, 0), 0).r;
        float c0 = i0 > 0 ? texelFetch(uTfCount, ivec2(i0 - 1, 0), 0).r : 0.0;
        occupied = c1 - c0 > 0.5;
    }
    return vec4(occupied ? 0.0 : 1.0); // 1: empty
}
`

// the largest optical depth per opacity unit (before the density) over the transfer function texels a block's range
// can touch, as the occupancy finds them: the majorant of the block for delta tracking (volren's brick majorants, with
// the transfer function's maximum over the range instead of its value at the largest density, which holds for any
// transfer function)
const majorantKernel = `
uniform sampler3D uMinMax;
uniform sampler2D uTf;        // the baked transfer function (RGBA)
uniform vec2 uValueMap;
${valueScaleGLSL}
uniform int uOpenEnds;
uniform vec2 uOpenExtent;
uniform float uMargin;
vec4 kernel(ivec3 b) {
    vec2 mm = texelFetch(uMinMax, b, 0).rg;
    float t0 = (uOpenEnds == 1 && mm.x <= 0.0 ? min(uOpenExtent.x, 0.0) : mm.x) - uMargin;
    float t1 = (uOpenEnds == 1 && mm.y >= 1.0 ? max(uOpenExtent.y, 1.0) : mm.y) + uMargin;
    float v0 = volScale(t0 * uValueMap.x + uValueMap.y);
    float v1 = volScale(t1 * uValueMap.x + uValueMap.y);
    int w = textureSize(uTf, 0).x;
    float fw = float(w - 1);
    int i0 = clamp(int(floor(clamp(min(v0, v1), 0.0, 1.0) * fw)), 0, w - 1);
    int i1 = clamp(int(floor(clamp(max(v0, v1), 0.0, 1.0) * fw)) + 1, 0, w - 1);
    float a = 0.0;
    for (int i = 0; i < 4096; i++) {
        if (i0 + i > i1) break;
        a = max(a, texelFetch(uTf, ivec2(i0 + i, 0), 0).a);
    }
    // a little up, so that half float rounding never leaves it under the medium (delta tracking needs a bound)
    return vec4(-log(max(1.0 - a, 1e-6)) * (1.0 + 1.0 / 1024.0));
}
`

// separable Chebyshev (L-infinity) distance transform, after the per-axis passes of Deakin and Knackstedt 2019,
// "Accelerated volume rendering with Chebyshev distance maps". Distances in blocks, up to 255.
const distanceKernel = `
uniform sampler3D uInput;
uniform ivec3 uAxis;
uniform int uFirst;           // 1: the input is the occupancy (1 empty, 0 occupied); else distances / 255
vec4 kernel(ivec3 b) {
    ivec3 size = textureSize(uInput, 0);
    int n = uAxis.x == 1 ? size.x : uAxis.y == 1 ? size.y : size.z;
    int p = uAxis.x == 1 ? b.x : uAxis.y == 1 ? b.y : b.z;
    float d = 255.0;
    for (int i = 0; i < n; i++) {
        ivec3 q = b + uAxis * (i - p);
        float v = texelFetch(uInput, q, 0).r;
        float dq = uFirst == 1 ? (v > 0.5 ? 255.0 : 0.0) : floor(v * 255.0 + 0.5);
        d = min(d, max(float(abs(i - p)), dq));
    }
    return vec4(d / 255.0);
}
`

/**
 * For each block of a field ({@link MinMaxBlocks}), the Chebyshev distance in blocks to the nearest block that can
 * add to the image (R8, 0 for those blocks, up to 255). A ray in a block at distance `d` can jump over the cube of
 * `2d - 1` blocks around it, which has nothing to show.
 *
 * Which blocks are empty depends on the transfer function and the range of the material (or the iso value), so
 * the material rebuilds it when they change ({@link setParams}); it is small (one texel per block) and quick to
 * build.
 *
 * Deakin and Knackstedt, "Accelerated volume rendering with Chebyshev distance maps", SIGGRAPH Asia 2019.
 *
 * @category Derived Fields
 */
export class EmptySpaceMap extends DerivedField {
    readonly isEmptySpaceMap = true
    name = 'emptyspace'

    private _a?: WebGL3DRenderTarget
    private _b?: WebGL3DRenderTarget
    private _occupancy?: VolumeKernel
    private _distance?: VolumeKernel
    private _majorant?: WebGL3DRenderTarget
    private _majorantKernel?: VolumeKernel
    private _tfCount?: DataTexture
    private _tfVersion = -1
    // the transfer texture the counts were made from: another texture can have the same version and width
    private _tfSource?: string
    private _params?: EmptySpaceParams
    private _key = ''
    private _minMaxVersion = -1

    constructor(readonly minMax: MinMaxBlocks) {
        super()
    }

    get size(): [number, number, number] {
        return this.minMax.size
    }

    get blockSize() {
        return this.minMax.blockSize
    }

    /**
     * The distance map (valid when {@link ready}).
     */
    get texture(): Data3DTexture | undefined {
        return this._b?.texture
    }

    /**
     * The majorant of each block (R16F; with {@link EmptySpaceParams.majorant}, valid when {@link ready}).
     */
    get majorantTexture(): Data3DTexture | undefined {
        return this._params?.majorant ? this._majorant?.texture : undefined
    }

    get gpuBytes() {
        const [x, y, z] = this.size
        return (this._a ? x * y * z : 0) + (this._b ? x * y * z : 0) + (this._majorant ? x * y * z * 2 : 0) + (this._tfCount ? this._tfCount.image.width * 4 : 0)
    }

    /**
     * Sets what counts as empty. The map is built again when the parameters, the transfer function or the field
     * change.
     */
    setParams(params: EmptySpaceParams) {
        const tex = params.transferTexture
        const key = [params.mode, this.minMax.openEnds, this.minMax.openEnds ? this.minMax.source.textureExtent.join(':') : '', params.valueMap[0], params.valueMap[1], params.mode === 'iso' ? params.iso : '', tex.uuid, tex.version,
            params.valueScale ?? 'linear', params.valueScale === 'log' ? params.logExponent ?? 1000 : '', params.margin ?? 0, params.majorant ? 'majorant' : ''].join(',')
        this._params = params
        if (key !== this._key) {
            this._key = key
            this.invalidate()
        }
    }

    protected _canBuild(): boolean {
        if (this._built && this.minMax.version !== this._minMaxVersion) this.invalidate()
        return !!this._params && this.minMax.ready
    }

    /**
     * Whether the map is up to date for the current field, transfer function and parameters.
     */
    get ready(): boolean {
        return super.ready && this.minMax.ready && this.minMax.version === this._minMaxVersion
    }

    private _updateTfCount(tex: DataTexture) {
        if (this._tfCount && this._tfSource === tex.uuid && this._tfVersion === tex.version && this._tfCount.image.width === tex.image.width) return
        this._tfSource = tex.uuid
        const data = tex.image.data as Uint8Array
        const w = tex.image.width
        if (!this._tfCount || this._tfCount.image.width !== w) {
            this._tfCount?.dispose()
            this._tfCount = new DataTexture(new Float32Array(w), w, 1, RedFormat, FloatType)
            this._tfCount.minFilter = this._tfCount.magFilter = NearestFilter
            this._tfCount.generateMipmaps = false
        }
        const out = this._tfCount.image.data as unknown as Float32Array
        let count = 0
        for (let i = 0; i < w; i++) {
            if (data[i * 4 + 3] > 0) count++
            out[i] = count
        }
        this._tfCount.needsUpdate = true
        this._tfVersion = tex.version
    }

    protected _createPasses(): DerivedFieldPass[] {
        const size = this.size
        const opts = {format: RedFormat, type: UnsignedByteType} as const
        this._a = this._makeTarget(this._a, size, {...opts, name: 'emptyspace-a'})
        this._b = this._makeTarget(this._b, size, {...opts, name: 'emptyspace'})
        this._minMaxVersion = this.minMax.version
        if (!this._occupancy) this._occupancy = new VolumeKernel({
            name: 'VolumeOccupancy',
            fragment: occupancyKernel,
            uniforms: {uMinMax: {value: null}, uTfCount: {value: null}, uValueMap: {value: [1, 0]}, uIso: {value: 0.5}, uMode: {value: 0}, uOpenEnds: {value: 0}, uOpenExtent: {value: [0, 1]}, uMargin: {value: 0}, ...valueScaleUniforms()},
        })
        if (!this._distance) this._distance = new VolumeKernel({
            name: 'VolumeChebyshevDistance',
            fragment: distanceKernel,
            uniforms: {uInput: {value: null}, uAxis: {value: [1, 0, 0]}, uFirst: {value: 1}},
        })
        const occ = this._occupancy
        const dist = this._distance
        const a = this._a
        const b = this._b
        const axis = (input: WebGL3DRenderTarget, ax: number[], first: number) => () => {
            dist.uniforms.uInput.value = input.texture
            dist.uniforms.uAxis.value = ax
            dist.uniforms.uFirst.value = first
        }
        return [{
            kernel: occ, target: a, cost: 3,
            before: () => {
                const p = this._params!
                if (p.mode === 'transfer') this._updateTfCount(p.transferTexture)
                occ.uniforms.uMinMax.value = this.minMax.texture
                occ.uniforms.uTfCount.value = this._tfCount ?? dummyTexture()
                occ.uniforms.uValueMap.value = p.valueMap
                occ.uniforms.uIso.value = p.iso
                occ.uniforms.uMode.value = p.mode === 'iso' ? 1 : 0
                occ.uniforms.uOpenEnds.value = this.minMax.openEnds ? 1 : 0
                occ.uniforms.uOpenExtent.value = this.minMax.source.textureExtent
                occ.uniforms.uMargin.value = p.margin ?? 0
                setValueScaleUniforms(occ.uniforms, p.valueScale ?? 'linear', p.logExponent ?? 1000)
            },
        },
        {kernel: dist, target: b, cost: size[0], before: axis(a, [1, 0, 0], 1)},
        {kernel: dist, target: a, cost: size[1], before: axis(b, [0, 1, 0], 0)},
        {kernel: dist, target: b, cost: size[2], before: axis(a, [0, 0, 1], 0)},
        ...this._majorantPasses(),
        ]
    }

    private _majorantPasses(): DerivedFieldPass[] {
        const p = this._params!
        if (!p.majorant || p.mode !== 'transfer') return []
        this._majorant = this._makeTarget(this._majorant, this.size, {format: RedFormat, type: HalfFloatType, name: 'majorant'})
        if (!this._majorantKernel) this._majorantKernel = new VolumeKernel({
            name: 'VolumeMajorant',
            fragment: majorantKernel,
            uniforms: {uMinMax: {value: null}, uTf: {value: null}, uValueMap: {value: [1, 0]}, uOpenEnds: {value: 0}, uOpenExtent: {value: [0, 1]}, uMargin: {value: 0}, ...valueScaleUniforms()},
        })
        const k = this._majorantKernel
        return [{
            kernel: k, target: this._majorant, cost: p.transferTexture.image.width,
            before: () => {
                const q = this._params!
                k.uniforms.uMinMax.value = this.minMax.texture
                k.uniforms.uTf.value = q.transferTexture
                k.uniforms.uValueMap.value = q.valueMap
                k.uniforms.uOpenEnds.value = this.minMax.openEnds ? 1 : 0
                k.uniforms.uOpenExtent.value = this.minMax.source.textureExtent
                k.uniforms.uMargin.value = q.margin ?? 0
                setValueScaleUniforms(k.uniforms, q.valueScale ?? 'linear', q.logExponent ?? 1000)
            },
        }]
    }

    protected _releaseGpu() {
        this._a?.dispose()
        this._b?.dispose()
        this._a = this._b = undefined
        this._majorant?.dispose()
        this._majorant = undefined
        this._occupancy?.dispose()
        this._distance?.dispose()
        this._majorantKernel?.dispose()
        this._occupancy = this._distance = this._majorantKernel = undefined
        this._tfCount?.dispose()
        this._tfCount = undefined
        this._tfSource = undefined
    }
}

let _dummy: Texture | undefined
function dummyTexture() {
    if (!_dummy) {
        const t = new DataTexture(new Float32Array(1), 1, 1, RedFormat, FloatType)
        t.needsUpdate = true
        _dummy = t
    }
    return _dummy
}
