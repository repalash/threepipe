import {Data3DTexture, DataTexture, RGBAFormat, UnsignedByteType, WebGL3DRenderTarget} from 'threepipe'
import type {VolumeData} from '../VolumeData'
import {DerivedField, DerivedFieldPass} from './DerivedField'
import {VolumeKernel} from './VolumeKernel'

const labelColorKernel = `
uniform sampler3D uSource;   // label ids
uniform sampler2D uTable;    // LabelTable.texture: id i at (i % width, i / width)
uniform vec2 uIdMap;         // id = round(texture value * x + y)
uniform int uSmooth;         // 1: a 3x3x3 binomial blur (1 2 1 per axis), for round surfaces instead of voxel steps
vec4 look(ivec3 p, ivec3 size) {
    float t = texelFetch(uSource, clamp(p, ivec3(0), size - 1), 0).r;
    int id = int(floor(t * uIdMap.x + uIdMap.y + 0.5));
    ivec2 ts = textureSize(uTable, 0);
    if (id < 0 || id >= ts.x * ts.y) return vec4(0.0);
    vec4 c = texelFetch(uTable, ivec2(id % ts.x, id / ts.x), 0);
    // premultiplied, so filtering at the edge of a label does not mix in the black of the background
    return vec4(c.rgb * c.a, c.a);
}
vec4 kernel(ivec3 p) {
    ivec3 size = textureSize(uSource, 0);
    if (uSmooth == 0) return look(p, size);
    vec4 sum = vec4(0.0);
    for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        float w = float((2 - abs(x)) * (2 - abs(y)) * (2 - abs(z)));
        sum += w * look(p + ivec3(x, y, z), size);
    }
    return sum / 64.0;
}
`

export interface LabelColorVolumeParams {
    /**
     * The label map ({@link VolumeData.labelMap}).
     */
    source: VolumeData
    /**
     * The baked {@link LabelTable}.
     */
    table: DataTexture
    /**
     * Changes when the table changes ({@link LabelTable.version}).
     */
    tableVersion: number
    /**
     * Blur the colour volume by one voxel (3x3x3 binomial), so label surfaces are round instead of voxel steps.
     */
    smooth?: boolean
}

/**
 * The colour and opacity of each voxel of a label map, from a {@link LabelTable}: an RGBA8 3D texture of the size of
 * the map, colour premultiplied by opacity, filtered linearly so label surfaces are smooth. Built on the GPU when the
 * map or the table change, and kept double buffered: while it builds again (a label hidden or recoloured),
 * {@link texture} is the previous one.
 *
 * @category Derived Fields
 */
export class LabelColorVolume extends DerivedField {
    readonly isLabelColorVolume = true
    name = 'label-color'

    private _params?: LabelColorVolumeParams
    private _key = ''
    private _front?: WebGL3DRenderTarget
    private _back?: WebGL3DRenderTarget
    private _kernel?: VolumeKernel

    get size(): [number, number, number] {
        return this._params?.source.textureSize ?? [1, 1, 1]
    }

    get texture(): Data3DTexture | undefined {
        return this._front?.texture
    }

    get gpuBytes() {
        const [x, y, z] = this.size
        return ((this._front ? 1 : 0) + (this._back ? 1 : 0)) * x * y * z * 4
    }

    /**
     * Sets the inputs; the volume is built again when they change.
     */
    setParams(params: LabelColorVolumeParams) {
        const tex = params.source.texture
        const key = [tex.uuid, params.source.textureSize.join('x'), params.table.uuid, params.tableVersion, !!params.smooth].join(',')
        if (this._params?.source !== params.source) {
            this._params?.source.events.removeEventListener('update', this._sourceUpdate)
            params.source.events.addEventListener('update', this._sourceUpdate)
        }
        this._params = params
        if (key !== this._key) {
            this._key = key
            this.invalidate()
        }
    }

    private _sourceUpdate = () => {
        this._key = ''
        this.invalidate()
    }

    protected _canBuild() {
        return !!this._params
    }

    protected _onBuilt() {
        const t = this._front
        this._front = this._back
        this._back = t
    }

    protected _createPasses(): DerivedFieldPass[] {
        const p = this._params!
        this._back = this._makeTarget(this._back, this.size, {format: RGBAFormat, type: UnsignedByteType, linear: true, name: p.source.name + '-label-color'})
        if (!this._kernel) this._kernel = new VolumeKernel({
            name: 'VolumeLabelColor',
            fragment: labelColorKernel,
            uniforms: {uSource: {value: null}, uTable: {value: null}, uIdMap: {value: [1, 0]}, uSmooth: {value: 0}},
        })
        return [{
            kernel: this._kernel,
            target: this._back,
            cost: p.smooth ? 54 : 2,
            before: () => {
                const u = this._kernel!.uniforms
                const [t0, t1] = p.source.textureRange
                u.uSource.value = p.source.texture
                u.uTable.value = p.table
                u.uIdMap.value = [t1 - t0, t0]
                u.uSmooth.value = p.smooth ? 1 : 0
            },
        }]
    }

    protected _releaseGpu() {
        this._front?.dispose()
        this._back?.dispose()
        this._front = this._back = undefined
        this._kernel?.dispose()
        this._kernel = undefined
    }

    dispose() {
        this._params?.source.events.removeEventListener('update', this._sourceUpdate)
        this._params = undefined
        super.dispose()
    }
}
