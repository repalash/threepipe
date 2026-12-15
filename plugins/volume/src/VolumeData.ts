import {
    ClampToEdgeWrapping,
    Data3DTexture,
    DataUtils,
    EventDispatcher,
    FloatType,
    HalfFloatType,
    Matrix3,
    Matrix4,
    LinearFilter,
    NearestFilter,
    RedFormat,
    TypedArray,
    UnsignedByteType,
    Vector3,
} from 'threepipe'
import {Volume} from 'three/examples/jsm/misc/Volume.js'
import type {DerivedField} from './derived/DerivedField'
import type {VolumeLabelInput} from './LabelTable'

/**
 * How the values of a {@link VolumeData} are stored on the GPU.
 * - `auto`: `r8` for 8-bit unsigned data, `r16f` for everything else.
 * - `r8`: 1 byte per voxel. Other types are scaled to 0..255 over their value range.
 * - `r16f`: half float, 2 bytes per voxel, linear filtering on every WebGL2 device. Values are stored normalized to
 *   0..1 over the value range, so precision is about 1/2048 of the range.
 * - `r32f`: float, 4 bytes per voxel, exact. Linear filtering needs `OES_texture_float_linear`, which many phones
 *   do not have; there the texture is filtered nearest ({@link VolumeData.floatLinearFiltering}).
 */
export type VolumeGpuFormat = 'auto' | 'r8' | 'r16f' | 'r32f'

export interface VolumeDataOptions {
    /**
     * The values, x fastest, then y, then z (the order of NRRD, NIfTI and three.js `Volume`).
     */
    data: TypedArray
    /**
     * Voxel counts along x, y, z.
     */
    size: [number, number, number] | Vector3
    /**
     * Distance between voxel centres along x, y, z, in {@link VolumeData.units}. Default 1, 1, 1.
     */
    spacing?: [number, number, number] | Vector3
    /**
     * Unit of the spacing, as in NRRD `space units`. Default `mm` for scans; any string is kept as it is.
     */
    units?: string
    /**
     * Name of the field, as a USD volume field name (`density`, `temperature`, `intensity`, ...). Default `density`.
     */
    name?: string
    /**
     * The value range to use, in data units. Default: the min and max of the data.
     */
    valueRange?: [number, number]
    gpuFormat?: VolumeGpuFormat
    /**
     * Largest size of the texture in bytes; a larger field is downsampled. Default {@link VolumeData.defaultMaxGpuBytes}.
     */
    maxGpuBytes?: number
}

export interface VolumeDataEventMap {
    update: object
    dispose: object
}

/**
 * One scalar field on a regular grid: the values, their size, spacing and value range, and the 3D texture that holds
 * them on the GPU.
 *
 * It extends three.js `Volume` (`three/examples/jsm/misc/Volume.js`), so the `NRRDLoader` result, `VolumeSlice` and
 * code written for three.js volumes work with it, and a plain `Volume` can be wrapped with {@link VolumeData.fromVolume}.
 *
 * The field follows the USD volume field model: a name ({@link name}), the file it came from
 * ({@link filePath}, {@link fieldName}, {@link fieldIndex}) and its data type ({@link fieldDataType}).
 */
export class VolumeData extends Volume {
    readonly isVolumeData = true

    readonly events = new EventDispatcher<VolumeDataEventMap>()

    /**
     * Field name in the volume, as a USD `field:<name>` relationship: `density`, `temperature`, `intensity`, ...
     */
    name = 'density'

    /**
     * USD `VolumeFieldAsset.filePath`: the file the field was loaded from, if any. A saved scene keeps only this link,
     * not the voxels.
     */
    filePath = ''

    /**
     * USD `VolumeFieldAsset.fieldName`: the name of the grid in the file, for files with several grids.
     */
    fieldName = ''

    /**
     * USD `VolumeFieldAsset.fieldIndex`: the index of the grid in the file, for files with several grids.
     */
    fieldIndex = 0

    /**
     * Unit of {@link spacing}.
     */
    units = 'mm'

    /**
     * Where the grid is in patient space, when the file says (NRRD `space directions`, NIfTI `sform`/`qform`, MetaImage
     * `TransformMatrix`): the i, j and k axes as unit vectors, the columns of the matrix, in RAS (x to the patient's
     * right, y to the front, z up). Undefined for data with no patient space, like volumes made in code.
     * {@link VolumeObject.orientation} uses it to stand a scan up. The axes need not be square: the slices of a CT scan
     * with a tilted gantry step along the tilt, and the volume is a slanted box ({@link VolumeObject.boxShear}).
     */
    direction?: Matrix3

    /**
     * The centre of the first voxel in patient space (RAS, in {@link units}), when the file says.
     */
    origin?: [number, number, number]

    /**
     * The value range in data units: the default range of the materials that show this field, and the range
     * normalized values are stored over on the GPU.
     */
    valueRange: [number, number] = [0, 1]

    gpuFormat: VolumeGpuFormat = 'auto'

    /**
     * Largest texture size along an axis for all fields: the WebGL limit `MAX_3D_TEXTURE_SIZE` (2048 or more on
     * nearly every device, 256 by the spec). {@link VolumePlugin} sets it from the renderer.
     */
    static maxTextureSize = 2048

    /**
     * Default of {@link maxGpuBytes}: 512 MiB.
     */
    static defaultMaxGpuBytes = 512 * 2 ** 20

    /**
     * Largest size of the texture in bytes. A field above it, or above {@link VolumeData.maxTextureSize} along an
     * axis, is uploaded downsampled (box filter, halving the axis with the finest voxels first), with a warning; the
     * data on the CPU stays at full size. See {@link textureSize}.
     */
    maxGpuBytes?: number

    /**
     * Whether the GPU filters float textures linearly (`OES_texture_float_linear`). Without it an `r32f` texture with
     * linear filtering reads as 0, so it is filtered nearest. Set by the volume material from its renderer.
     */
    static floatLinearFiltering = true

    private _interpolate = true
    private _texture?: Data3DTexture
    private _textureSize?: [number, number, number]
    private _textureOutside = false
    private _textureExtent: [number, number] = [0, 1]
    private _derived = new Map<string, DerivedField>()
    /**
     * Value range the texture values span: a texture value t in 0..1 is the data value
     * `textureRange[0] + t * (textureRange[1] - textureRange[0])`.
     */
    private _textureRange: [number, number] = [0, 1]

    constructor(options?: VolumeDataOptions) {
        super()
        if (options) this.setData(options)
    }

    /**
     * Wrap a three.js `Volume` (for example the result of `NRRDLoader`), keeping its data, size, spacing, matrix,
     * header and thresholds. The data array is shared, not copied.
     */
    static fromVolume(volume: Volume, options: Partial<Omit<VolumeDataOptions, 'data' | 'size'>> = {}): VolumeData {
        const v = volume as Volume & {header?: any, dimensions?: number[], windowLow?: number, windowHigh?: number, RASDimensions?: number[], inverseMatrix?: any}
        const res = new VolumeData()
        Object.assign(res, {
            header: v.header,
            matrix: v.matrix,
            inverseMatrix: v.inverseMatrix,
            axisOrder: v.axisOrder,
            offset: v.offset,
            RASDimensions: v.RASDimensions,
        })
        const units = options.units ?? parseNrrdUnits(v.header?.['space units'])
        const space = nrrdSpaceToRas(v.header?.space)
        if (space && Array.isArray(v.header?.vectors) && v.header.vectors.length >= 3) {
            res.direction = rasDirection(v.header.vectors.slice(0, 3).map((d: number[]) => d.map((x, i) => x * space[i])))
            const o = v.header.space_origin as string[] | undefined
            if (o?.length === 3) res.origin = [0, 1, 2].map(i => parseFloat(o[i]) * space[i]) as [number, number, number]
        }
        // a 3D Slicer segmentation (.seg.nrrd): the segments, each a label value with a name and a colour
        const segments = slicerSegments(v.header)
        if (segments.length) {
            res._labelMap = true
            res._interpolate = false
            res.labelLooks = segments
        }
        res.setData({
            data: v.data,
            size: [v.xLength, v.yLength, v.zLength],
            spacing: (options.spacing ?? v.spacing) as [number, number, number],
            units,
            name: options.name,
            valueRange: options.valueRange ?? (v.windowLow !== undefined && v.windowHigh !== undefined && isFinite(v.windowLow) && isFinite(v.windowHigh) ? [v.windowLow, v.windowHigh] : undefined),
            gpuFormat: options.gpuFormat,
            maxGpuBytes: options.maxGpuBytes,
        })
        return res
    }

    /**
     * Same as `new VolumeData(options)`.
     */
    static from(options: VolumeDataOptions): VolumeData {
        return new VolumeData(options)
    }

    /**
     * Replace the values. The GPU texture is rebuilt on its next use.
     */
    setData(options: VolumeDataOptions) {
        const size = Array.isArray(options.size) ? options.size : options.size.toArray()
        const [nx, ny, nz] = size.map(s => Math.max(1, Math.floor(s)))
        if (options.data.length < nx * ny * nz) throw new Error(`VolumeData: data has ${options.data.length} values, size ${nx}x${ny}x${nz} needs ${nx * ny * nz}`)
        this.data = options.data
        this.xLength = nx
        this.yLength = ny
        this.zLength = nz
        const spacing = options.spacing ? Array.isArray(options.spacing) ? options.spacing : options.spacing.toArray() : this.spacing ?? [1, 1, 1]
        this.spacing = spacing.map(s => isFinite(s) && s > 0 ? s : 1)
        if (options.units) this.units = options.units
        if (options.name) this.name = options.name
        if (options.gpuFormat) this.gpuFormat = options.gpuFormat
        if (options.maxGpuBytes) this.maxGpuBytes = options.maxGpuBytes
        if (!this.axisOrder) this.axisOrder = ['x', 'y', 'z']
        if (!this.offset) this.offset = [0, 0, 0]
        if (options.valueRange) this.valueRange = [options.valueRange[0], options.valueRange[1]]
        else {
            const [min, max] = this.computeMinMax()
            this.valueRange = [min, max]
        }
        this.setDirty()
    }

    get size(): [number, number, number] {
        return [this.xLength, this.yLength, this.zLength]
    }

    /**
     * Size of the whole grid in {@link units}: voxel count times spacing along each axis.
     */
    get physicalSize(): [number, number, number] {
        return [this.xLength * this.spacing[0], this.yLength * this.spacing[1], this.zLength * this.spacing[2]]
    }

    /**
     * USD `fieldDataType` of the values: `uchar`, `short`, `float`, ...
     */
    get fieldDataType(): string {
        const d = this.data as TypedArray
        if (d instanceof Uint8Array || d instanceof Uint8ClampedArray) return 'uchar'
        if (d instanceof Int8Array) return 'char'
        if (d instanceof Int16Array) return 'short'
        if (d instanceof Uint16Array) return 'ushort'
        if (d instanceof Int32Array) return 'int'
        if (d instanceof Uint32Array) return 'uint'
        if (d instanceof Float64Array) return 'double'
        return 'float'
    }

    /**
     * Whether the GPU can filter the texture of this field linearly: a float (`r32f`) texture needs
     * OES_texture_float_linear ({@link VolumeData.floatLinearFiltering}).
     */
    get linearFilterSupported(): boolean {
        return this.resolvedGpuFormat !== 'r32f' || VolumeData.floatLinearFiltering
    }

    /**
     * The GPU format used for the texture, after resolving `auto`.
     */
    get resolvedGpuFormat(): Exclude<VolumeGpuFormat, 'auto'> {
        const u8 = this.data instanceof Uint8Array || this.data instanceof Uint8ClampedArray
        // label ids are stored as they are, exact: bytes, half floats up to 2048 (exact integers), else floats
        // (from the values in the data: valueRange can be set narrower)
        if (this._labelMap) {
            if (u8) return 'r8'
            const [lo, hi] = this._dataExtent()
            return lo >= -2048 && hi <= 2048 ? 'r16f' : 'r32f'
        }
        if (this.gpuFormat !== 'auto') return this.gpuFormat
        return u8 ? 'r8' : 'r16f'
    }

    private _labelMap = false
    private _labelIds?: number[]
    private _extent?: [number, number]

    // the smallest and largest value in the data (kept until the data changes)
    private _dataExtent(): [number, number] {
        if (!this._extent) {
            let lo = Infinity, hi = -Infinity
            for (const v of this.data as TypedArray) {
                if (v < lo) lo = v
                if (v > hi) hi = v
            }
            this._extent = [lo, hi]
        }
        return this._extent
    }

    /**
     * The look of the labels as the file gives them (the segments of a 3D Slicer `.seg.nrrd`), for the
     * {@link VolumeMaterial.labels} of the volume made at load.
     */
    labelLooks?: [number, VolumeLabelInput][]

    /**
     * The values are label ids (a segmentation): integers, each a region with its own look ({@link LabelTable}). A
     * label map is stored exactly on the GPU (its ids as they are, bytes for 8-bit data, half floats up to id 2048,
     * else floats; {@link gpuFormat} is not used), sampled without interpolation, and downsampled by picking voxels
     * instead of averaging them. Show it with {@link VolumeMaterial.labelField}. The loaders set it for files that
     * say they hold labels.
     */
    get labelMap() {
        return this._labelMap
    }
    set labelMap(v: boolean) {
        if (v === this._labelMap) return
        this._labelMap = v
        if (v) this._interpolate = false
        this.setDirty()
    }

    /**
     * Texture coordinate (0..1 over the box) to patient space (RAS, in {@link units}), from {@link direction},
     * {@link origin} and the spacing; undefined without a patient space.
     */
    get patientMatrix(): Matrix4 | undefined {
        if (!this.direction || !this.origin) return undefined
        const d = this.direction.elements
        const [nx, ny, nz] = this.size
        const [sx, sy, sz] = this.spacing
        const [ox, oy, oz] = this.origin
        // voxel index i = uvw * n - 0.5 (the first voxel centre at origin), p = origin + D * spacing * i
        const toIndex = new Matrix4().makeScale(nx, ny, nz).premultiply(new Matrix4().makeTranslation(-0.5, -0.5, -0.5))
        const axes = new Matrix4().set(
            d[0] * sx, d[3] * sy, d[6] * sz, ox,
            d[1] * sx, d[4] * sy, d[7] * sz, oy,
            d[2] * sx, d[5] * sy, d[8] * sz, oz,
            0, 0, 0, 1)
        return axes.multiply(toIndex)
    }

    /**
     * The label ids in the data, sorted (counted once, then kept until the data changes).
     */
    get labelIds(): number[] {
        if (!this._labelIds) {
            const set = new Set<number>()
            for (const v of this.data as TypedArray) set.add(v)
            this._labelIds = [...set].filter(v => Number.isInteger(v) && v >= 0).sort((a, b) => a - b)
        }
        return this._labelIds
    }

    /**
     * See {@link _textureRange}.
     */
    get textureRange(): [number, number] {
        this.texture // makes sure the range is computed
        return this._textureRange
    }

    /**
     * The 3D texture with the values, built on first use. One channel, linear filtering (nearest for `r32f` without
     * float linear filtering is chosen by three.js).
     */
    get texture(): Data3DTexture {
        if (!this._texture) this._texture = this._createTexture()
        this._applyFilter(this._texture)
        return this._texture
    }

    /**
     * Whether the texture is filtered linearly for a material with `interpolate` (else nearest): float textures need
     * OES_texture_float_linear, and label maps are nearest.
     */
    linearFor(interpolate: boolean): boolean {
        // label ids are never blended
        return interpolate && !this._labelMap && this.linearFilterSupported
    }

    private _applyFilter(t: Data3DTexture) {
        const linear = this.linearFor(this._interpolate)
        const f = linear ? LinearFilter : NearestFilter
        if (t.minFilter !== f || t.magFilter !== f) {
            t.minFilter = f
            t.magFilter = f
            t.needsUpdate = true
        }
    }

    /**
     * Bytes the texture takes on the GPU (without driver overhead).
     */
    get gpuBytes(): number {
        const [x, y, z] = this.textureSize
        return x * y * z * this._bytesPerVoxel()
    }

    /**
     * Whether some texture values are outside 0..1: only an `r32f` texture of data that goes past
     * {@link valueRange} (the other formats are clamped).
     */
    get textureOutsideUnitRange(): boolean {
        this.texture // computed with the texture
        return this._textureOutside
    }

    /**
     * The smallest and largest value stored in the texture (0..1 unless {@link textureOutsideUnitRange}).
     */
    get textureExtent(): [number, number] {
        this.texture // computed with the texture
        return this._textureExtent
    }

    /**
     * Size of the texture along x, y, z: the voxel counts, or less when the field is downsampled to fit
     * {@link maxGpuBytes} and {@link VolumeData.maxTextureSize}. Each texel then covers the same part of the box as
     * the voxels it averages.
     */
    get textureSize(): [number, number, number] {
        if (!this._textureSize) this._textureSize = this._fitTextureSize()
        return this._textureSize
    }

    /**
     * Whether the texture is smaller than the data, see {@link textureSize}.
     */
    get downsampled(): boolean {
        const [x, y, z] = this.textureSize
        return x !== this.xLength || y !== this.yLength || z !== this.zLength
    }

    /**
     * A field computed from this one (a gradient, block ranges, ...), made with `create` the first time and kept
     * until {@link dispose}. Derived fields rebuild themselves when this field changes.
     */
    getDerived<T extends DerivedField>(key: string, create: () => T): T {
        let d = this._derived.get(key)
        if (!d) {
            d = create()
            this._derived.set(key, d)
        }
        return d as T
    }

    /**
     * Rebuild the derived fields cached on this field, for example after the WebGL context was lost and restored.
     */
    invalidateDerived() {
        for (const d of this._derived.values()) d.invalidate()
    }

    /**
     * Free the GPU targets of the derived fields cached on this field. They stay cached, and are built again when the
     * field is drawn again (it can be shared by another volume).
     */
    releaseDerivedGpu() {
        for (const d of this._derived.values()) d.releaseGpu()
    }

    /**
     * Bytes on the GPU of the derived fields cached on this field ({@link getDerived}).
     */
    get derivedGpuBytes(): number {
        let b = 0
        for (const d of this._derived.values()) b += d.gpuBytes
        return b
    }

    private _bytesPerVoxel() {
        const f = this.resolvedGpuFormat
        return f === 'r8' ? 1 : f === 'r16f' ? 2 : 4
    }

    private _fitTextureSize(): [number, number, number] {
        const n = [this.xLength, this.yLength, this.zLength]
        const maxSize = Math.max(1, VolumeData.maxTextureSize)
        const maxBytes = this.maxGpuBytes ?? VolumeData.defaultMaxGpuBytes
        const bpv = this._bytesPerVoxel()
        const f = [1, 1, 1]
        let d = n.slice()
        for (let i = 0; i < 64; i++) {
            d = n.map((v, a) => Math.ceil(v / f[a]))
            const over = d.findIndex(v => v > maxSize)
            if (over < 0 && d[0] * d[1] * d[2] * bpv <= maxBytes) break
            let axis = over
            if (axis < 0) {
                // the axis with the finest voxels, which keeps them closest to cubes
                axis = -1
                for (let a = 0; a < 3; a++) {
                    if (d[a] <= 1) continue
                    if (axis < 0 || this.spacing[a] * f[a] < this.spacing[axis] * f[axis]) axis = a
                }
                if (axis < 0) break
            }
            f[axis] *= 2
        }
        return d as [number, number, number]
    }

    /**
     * The values box filtered to the texture size, in their own type for 8-bit data, else as floats.
     */
    private _downsample(size: [number, number, number]): TypedArray {
        const src = this.data as TypedArray
        const [nx, ny, nz] = [this.xLength, this.yLength, this.zLength]
        const [mx, my, mz] = size
        // output texel j covers the voxels from floor(j n / m) to floor((j + 1) n / m) - 1: the same part of the box
        const ranges = (n: number, m: number) => {
            const r = new Int32Array(m + 1)
            for (let j = 0; j <= m; j++) r[j] = Math.min(n, Math.floor(j * n / m))
            for (let j = 0; j < m; j++) if (r[j + 1] <= r[j]) r[j + 1] = Math.min(n, r[j] + 1)
            return r
        }
        const rx = ranges(nx, mx), ry = ranges(ny, my), rz = ranges(nz, mz)
        const isU8 = src instanceof Uint8Array || src instanceof Uint8ClampedArray
        const out = isU8 ? new Uint8Array(mx * my * mz) : new Float32Array(mx * my * mz)
        let o = 0
        if (this._labelMap) {
            // label ids cannot be averaged: the voxel at the middle of each output texel
            const mid = (r: Int32Array, j: number) => (r[j] + r[j + 1] - 1) >> 1
            for (let k = 0; k < mz; k++) for (let j = 0; j < my; j++) for (let i = 0; i < mx; i++) {
                out[o++] = src[(mid(rz, k) * ny + mid(ry, j)) * nx + mid(rx, i)]
            }
            return out
        }
        for (let k = 0; k < mz; k++) for (let j = 0; j < my; j++) for (let i = 0; i < mx; i++) {
            let sum = 0
            let count = 0
            for (let z = rz[k]; z < rz[k + 1]; z++) for (let y = ry[j]; y < ry[j + 1]; y++) {
                const row = (z * ny + y) * nx
                for (let x = rx[i]; x < rx[i + 1]; x++) sum += src[row + x]
                count += rx[i + 1] - rx[i]
            }
            out[o++] = isU8 ? Math.round(sum / Math.max(1, count)) : sum / Math.max(1, count)
        }
        return out
    }

    private _createTexture(): Data3DTexture {
        const size = this.textureSize
        const n = size[0] * size[1] * size[2]
        let src = this.data as TypedArray
        if (this.downsampled) {
            console.warn(`VolumeData: ${this.name} (${this.xLength}x${this.yLength}x${this.zLength}) is uploaded downsampled to ${size.join('x')} to fit the GPU limits (maxGpuBytes, VolumeData.maxTextureSize)`)
            src = this._downsample(size)
        }
        const format = this.resolvedGpuFormat
        const isU8 = src instanceof Uint8Array || src instanceof Uint8ClampedArray
        this._textureOutside = false
        this._textureExtent = [0, 1]
        let data: TypedArray
        let type: typeof UnsignedByteType | typeof HalfFloatType | typeof FloatType
        if (format === 'r8' && isU8) {
            data = src.length === n ? src : src.subarray(0, n)
            type = UnsignedByteType
            this._textureRange = [0, 255]
        } else if (this._labelMap) {
            // ids as they are (exact as half floats up to 2048, as floats beyond): the texture holds the ids' extent
            this._textureRange = [0, 1]
            const [eMin, eMax] = this._dataExtent()
            this._textureOutside = eMin < 0 || eMax > 1
            if (this._textureOutside) this._textureExtent = [eMin, eMax]
            if (format === 'r16f') {
                const out = new Uint16Array(n)
                for (let i = 0; i < n; i++) out[i] = DataUtils.toHalfFloat(src[i])
                data = out
                type = HalfFloatType
            } else {
                data = src instanceof Float32Array && src.length === n ? src : Float32Array.from(src.subarray(0, n))
                type = FloatType
            }
        } else {
            const [lo, hi] = this.valueRange
            const scale = hi > lo ? 1 / (hi - lo) : 0
            this._textureRange = [lo, hi > lo ? hi : lo + 1]
            if (format === 'r8') {
                const out = new Uint8Array(n)
                for (let i = 0; i < n; i++) out[i] = Math.max(0, Math.min(255, Math.round((src[i] - lo) * scale * 255)))
                data = out
                type = UnsignedByteType
            } else if (format === 'r16f') {
                const out = new Uint16Array(n)
                for (let i = 0; i < n; i++) out[i] = DataUtils.toHalfFloat(Math.max(0, Math.min(1, (src[i] - lo) * scale)))
                data = out
                type = HalfFloatType
            } else {
                const out = new Float32Array(n)
                let vMin = Infinity, vMax = -Infinity
                for (let i = 0; i < n; i++) {
                    const v = (src[i] - lo) * scale
                    out[i] = v
                    if (v < vMin) vMin = v
                    if (v > vMax) vMax = v
                }
                this._textureOutside = vMin < 0 || vMax > 1
                if (this._textureOutside) this._textureExtent = [vMin, vMax]
                data = out
                type = FloatType
            }
        }
        const tex = new Data3DTexture(data as any, size[0], size[1], size[2])
        tex.format = RedFormat
        tex.type = type
        tex.wrapS = ClampToEdgeWrapping
        tex.wrapT = ClampToEdgeWrapping
        tex.wrapR = ClampToEdgeWrapping
        tex.unpackAlignment = 1
        tex.generateMipmaps = false
        tex.name = this.name
        tex.needsUpdate = true
        return tex
    }

    /**
     * Linear (default) or nearest sampling of the texture; kept when the texture is built again.
     */
    set interpolate(v: boolean) {
        this._interpolate = v
        if (this._texture) this._applyFilter(this._texture)
    }
    get interpolate() {
        return this._interpolate
    }

    private _baseHistogram?: Float32Array
    private _lastHistogram?: {key: string, counts: Float32Array}

    /**
     * Counts of the values in `bins` equal bins over `range` (default {@link valueRange}); values outside are left out.
     * The voxels are counted once, into 4096 bins over {@link valueRange} (at most about 4M of them, evenly spread),
     * and each call rebins that, so it is cheap to call while a range is dragged. For the transfer function editor.
     */
    histogram(bins = 256, range: [number, number] = this.valueRange): Float32Array {
        const key = bins + ':' + range[0] + ':' + range[1]
        if (this._lastHistogram?.key === key) return this._lastHistogram.counts
        const base = this._fineHistogram()
        const [v0, v1] = this.valueRange
        const n = base.length, vs = (v1 - v0) / n
        const out = new Float32Array(bins)
        const scale = bins / ((range[1] - range[0]) || 1)
        for (let k = 0; k < n; k++) {
            if (!base[k]) continue
            const b = Math.floor((v0 + (k + 0.5) * vs - range[0]) * scale)
            if (b >= 0 && b < bins) out[b] += base[k]
        }
        this._lastHistogram = {key, counts: out}
        return out
    }

    private _fineHistogram() {
        if (this._baseHistogram) return this._baseHistogram
        const n = 4096
        const h = new Float32Array(n)
        const data = this.data as ArrayLike<number>
        const [lo, hi] = this.valueRange
        const scale = n / ((hi - lo) || 1)
        const step = Math.max(1, Math.floor(data.length / 4e6))
        for (let i = 0; i < data.length; i += step) {
            const b = Math.floor((data[i] - lo) * scale)
            if (b >= 0 && b < n) h[b]++
            else if (b === n) h[n - 1]++ // the top of the range
        }
        return this._baseHistogram = h
    }

    /**
     * Call after changing {@link data} or {@link valueRange} in place: the texture is rebuilt on its next use.
     */
    setDirty() {
        this._labelIds = undefined
        this._extent = undefined
        this._baseHistogram = undefined
        this._lastHistogram = undefined
        this._texture?.dispose()
        this._texture = undefined
        this._textureSize = undefined
        this.events.dispatchEvent({type: 'update'})
    }

    /**
     * Free the GPU texture. The data stays, and the texture is created again on next use.
     */
    disposeTexture() {
        this._texture?.dispose()
        this._texture = undefined
    }

    dispose() {
        this.disposeTexture()
        for (const d of this._derived.values()) d.dispose()
        this._derived.clear()
        this.events.dispatchEvent({type: 'dispose'})
    }
}

/**
 * The first unit of an NRRD `space units` field. three.js `NRRDLoader` keeps the field as the raw string
 * (`"mm" "mm" "mm"`); an array is accepted too.
 */
function parseNrrdUnits(value: unknown): string | undefined {
    if (Array.isArray(value)) value = value[0]
    if (typeof value !== 'string') return undefined
    const quoted = value.match(/"([^"]*)"/)
    const unit = (quoted ? quoted[1] : value.trim().split(/\s+/)[0]) || ''
    return unit || undefined
}

/**
 * The sign of each axis to go from an NRRD `space` to RAS; undefined for a space that is not a patient space.
 */
export function nrrdSpaceToRas(space?: string): [number, number, number] | undefined {
    switch ((space ?? '').trim().toLowerCase()) {
    case 'right-anterior-superior': case 'ras': case 'scanner-xyz': return [1, 1, 1]
    case 'left-anterior-superior': case 'las': return [-1, 1, 1]
    case 'left-posterior-superior': case 'lps': return [-1, -1, 1]
    default: return undefined
    }
}

/**
 * A direction matrix from the RAS vectors of the i, j, k axes (any length; they are normalized). Undefined when an axis
 * has no direction.
 */
export function rasDirection(axes: number[][]): Matrix3 | undefined {
    const cols = axes.map(a => {
        const l = Math.hypot(a[0], a[1], a[2])
        return l > 0 && isFinite(l) ? [a[0] / l, a[1] / l, a[2] / l] : undefined
    })
    if (cols.some(c => !c)) return undefined
    const [i, j, k] = cols as number[][]
    return new Matrix3().set(i[0], j[0], k[0], i[1], j[1], k[1], i[2], j[2], k[2])
}

/**
 * The segments of a 3D Slicer segmentation (`.seg.nrrd` header fields `Segment<i>_LabelValue`, `_Name`, `_Color`,
 * `_Layer`, as in Slicer's segmentation file format). Only layer 0, the one a 3D file holds.
 */
export function slicerSegments(header?: Record<string, any>): [number, VolumeLabelInput][] {
    if (!header) return []
    // three.js keeps unknown fields; Slicer writes them as `key:=value`, so the value starts with '='
    const get = (k: string) => typeof header[k] === 'string' ? (header[k] as string).replace(/^=/, '').trim() : undefined
    const out: [number, VolumeLabelInput][] = []
    for (let i = 0; get(`Segment${i}_ID`) !== undefined || get(`Segment${i}_LabelValue`) !== undefined; i++) {
        if ((parseInt(get(`Segment${i}_Layer`) ?? '0') || 0) !== 0) continue
        const value = parseInt(get(`Segment${i}_LabelValue`) ?? String(i + 1))
        const c = (get(`Segment${i}_Color`) ?? '').split(/\s+/).map(Number)
        const color = c.length >= 3 && c.every(x => Number.isFinite(x)) ? `rgb(${c.slice(0, 3).map(x => Math.round(x * 255)).join(', ')})` : undefined
        if (Number.isInteger(value) && value > 0) out.push([value, {name: get(`Segment${i}_Name`) ?? 'Segment ' + i, color, visible: true}])
    }
    return out
}

/**
 * Metres per one of `units` (a length unit of {@link VolumeData.units}), or undefined for units that are not a known
 * length (voxels, `px`, none).
 */
export function unitInMetres(units: string): number | undefined {
    const u = (units || '').trim().toLowerCase()
    // a plural name (not a symbol: `ms` is not metres)
    return lengthUnits[u] ?? (u.length > 3 ? lengthUnits[u.replace(/s$/, '')] : undefined)
}

// metres per unit, by symbol and name (the OME UnitsLength symbols in use, and their names, also plural)
const lengthUnits: Record<string, number> = {
    km: 1e3, kilometer: 1e3, kilometre: 1e3,
    m: 1, meter: 1, metre: 1,
    dm: 0.1, decimeter: 0.1, decimetre: 0.1,
    cm: 0.01, centimeter: 0.01, centimetre: 0.01,
    mm: 1e-3, millimeter: 1e-3, millimetre: 1e-3,
    'µm': 1e-6, 'μm': 1e-6, um: 1e-6, micron: 1e-6, micrometer: 1e-6, micrometre: 1e-6,
    nm: 1e-9, nanometer: 1e-9, nanometre: 1e-9,
    'å': 1e-10, angstrom: 1e-10, 'ångström': 1e-10,
    pm: 1e-12, picometer: 1e-12, picometre: 1e-12,
    in: 0.0254, inch: 0.0254, inches: 0.0254,
    ft: 0.3048, foot: 0.3048, feet: 0.3048,
}
