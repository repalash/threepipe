import type {
    BufferAttribute,
    GLTFExporterPlugin,
    GLTFLoaderPlugin,
    GLTFParser,
    GLTFWriter2,
    InterleavedBufferAttribute,
    Object3D,
} from 'threepipe'
import {Group, Quaternion, Vector3} from 'threepipe'
import {SplatMesh} from '@sparkjsdev/spark'
import {createSplatMesh, readSplatData, SH_C0, SH_DEGREE_COEFS, type SplatData} from './splatData'
import {isSplatMesh, type ISplatObject, setupSplatObject} from './splatObject'

/**
 * Name of the [KHR_gaussian_splatting](https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos/KHR_gaussian_splatting)
 * glTF extension.
 */
export const KHR_GAUSSIAN_SPLATTING = 'KHR_gaussian_splatting'

/**
 * The `KHR_gaussian_splatting` object of a mesh primitive.
 */
export interface KHRGaussianSplattingDef {
    /** `'ellipse'` (the only kernel of the extension) */
    kernel: string
    /** `'srgb_rec709_display'` or `'lin_rec709_display'` */
    colorSpace: string
    /** default `'perspective'` */
    projection?: string
    /** default `'cameraDistance'` */
    sortingMethod?: string
    extensions?: Record<string, unknown>
    extras?: unknown
}

/**
 * How a splat object is written to a glTF or glb file, see {@link GaussianSplattingPlugin.gltfExport}:
 * - `'auto'`: the URL it was loaded from when it has one (`userData.rootPath`, loaded again from it), else its splats
 *   (a `KHR_gaussian_splatting` primitive).
 * - `'always'`: always its splats.
 * - `'url'`: only the URL; a splat object without one is not saved.
 */
export type SplatGltfExportMode = 'auto' | 'always' | 'url'

const ATTRIBUTE = KHR_GAUSSIAN_SPLATTING + ':'
const SH_ATTRIBUTES = SH_DEGREE_COEFS.map((n, l) => Array.from({length: n}, (_, k) => `${ATTRIBUTE}SH_DEGREE_${l + 1}_COEF_${k}`))
const REQUIRED_ATTRIBUTES = ['POSITION', ATTRIBUTE + 'ROTATION', ATTRIBUTE + 'SCALE', ATTRIBUTE + 'OPACITY', ATTRIBUTE + 'SH_DEGREE_0_COEF_0']

/** glTF POINTS primitive mode */
const POINTS = 0
const FLOAT = 5126
const ARRAY_BUFFER = 34962

// sRGB transfer functions (IEC 61966-2-1), as three.js ColorManagement's SRGBToLinear and LinearToSRGB
function srgbToLinear(c: number) {
    return c < 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4)
}
function linearToSrgb(c: number) {
    return c < 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 0.41666) - 0.055
}
/** derivative of {@link linearToSrgb} */
function linearToSrgbSlope(c: number) {
    return c < 0.0031308 ? 12.92 : 1.055 * 0.41666 * Math.pow(c, 0.41666 - 1)
}

/**
 * What to do with a splat object when writing a glTF file with the given setting: write its splats (`'splats'`), only
 * its URL (`'url'`, the node with `userData.rootPath`, loaded again from it), or nothing (`'none'`, an empty node).
 * `'splats'` needs splats that can be read ({@link readSplatData}); without them, the URL is written when there is one.
 */
export function splatGltfExportMode(splat: SplatMesh, mode: SplatGltfExportMode, canRead = canReadSplats(splat)): 'splats' | 'url' | 'none' {
    const url = !!splat.userData.rootPath
    if (mode === 'url' || mode === 'auto' && url || !canRead) return url ? 'url' : 'none'
    return 'splats'
}

/**
 * Whether {@link readSplatData} can read the splats of the mesh (without reading them). Not for paged splats (a `.rad`
 * file): Spark has only the pages of splats needed for the current view.
 */
export function canReadSplats(splat: SplatMesh): boolean {
    // paged splats (a .rad file): only the pages of the current view are loaded
    if (splat.paged) return false
    if (splat.packedSplats?.packedArray && splat.packedSplats.numSplats > 0) return true
    if (splat.extSplats && splat.extSplats.numSplats > 0) return true
    const s = splat.splats
    return !!s && s !== splat.packedSplats && s !== splat.extSplats && s.getNumSplats() > 0
}

type Attribute = BufferAttribute | InterleavedBufferAttribute

/**
 * Loads mesh primitives with the `KHR_gaussian_splatting` extension as a Spark {@link SplatMesh} (set up with
 * {@link setupSplatObject}): the splats of a node are made from the accessors of its primitive (normalized integer
 * accessors are dequantized, sparse accessors work), in the coordinates of the file (glTF is y-up: no `flipY`). The
 * transform, name and extras of the node are set by three.js `GLTFLoader` as for any mesh.
 *
 * - Colors: Spark keeps splat colors as sRGB display values (its shader converts them to linear only when rendering into
 *   a linear target). `srgb_rec709_display` splats are used as they are; for `lin_rec709_display` the diffuse color is
 *   encoded to sRGB, and the higher degrees of spherical harmonics are scaled by the slope of the sRGB encoding at it
 *   (exact for the diffuse color, a first order approximation of the view dependent color).
 * - Storage: a `PackedSplats` with Spark's default encoding, as Spark loads `.ply` and `.spz` files, or an `ExtSplats`
 *   with the import option `splat.extSplats` (float centers; for large scenes). The import option `splat.lod` builds
 *   Spark's level of detail tree after loading, and keeps the splats too.
 * - Not loaded as splats (the base glTF point cloud instead, with a warning): a primitive whose mode is not `POINTS`,
 *   without a required attribute, or with a nested extension that is in `extensionsRequired` (like a compression
 *   extension: its data is not in the accessors).
 * - An unknown `kernel` is rendered as `ellipse`, as the extension asks of renderers that do not know a kernel; an
 *   unknown `colorSpace` as `srgb_rec709_display`; `projection` and `sortingMethod` other than the defaults are ignored
 *   (Spark sorts by camera distance when the plugin's `sortRadial` is on, the default). All with a warning.
 * - Spherical harmonics: the degrees that are complete, from 1 up (a degree with a missing coefficient and the degrees
 *   above it are ignored, with a warning).
 *
 * A node of a mesh used by several nodes gets its own copy of the splats.
 */
export class GLTFGaussianSplattingImport implements GLTFLoaderPlugin {
    readonly name = KHR_GAUSSIAN_SPLATTING

    /**
     * @param parser - the glTF parser
     * @param active - called for each node: when it returns false (the plugin was removed), the plugin does nothing and
     * the primitives load as points, as without it
     * @param warn - for the warnings, `console.warn` by default
     */
    constructor(public parser: GLTFParser, protected _active: () => boolean = () => true, protected _warn: (msg: string) => void = console.warn) {
    }

    private _meshes = new Map<number, (KHRGaussianSplattingDef | null)[]>()

    /**
     * The splat primitives of a mesh: their extension objects, `null` for the primitives that are not loaded as splats.
     * Checked once per mesh (the warnings too).
     */
    protected _splatPrimitives(meshIndex: number): (KHRGaussianSplattingDef | null)[] {
        let res = this._meshes.get(meshIndex)
        if (res) return res
        const json = this.parser.json
        const meshDef = json.meshes?.[meshIndex]
        res = (meshDef?.primitives ?? []).map((p: any, i: number) => this._checkPrimitive(p, `mesh ${meshIndex} (${meshDef.name ?? ''}) primitive ${i}`))
        this._meshes.set(meshIndex, res!)
        return res!
    }

    protected _checkPrimitive(primitive: any, label: string): KHRGaussianSplattingDef | null {
        const def = primitive.extensions?.[KHR_GAUSSIAN_SPLATTING] as KHRGaussianSplattingDef | undefined
        if (!def || typeof def !== 'object') return null
        const warn = (msg: string) => this._warn(`GLTFGaussianSplattingImport: ${label}: ${msg}`)
        if ((primitive.mode ?? 4) !== POINTS) {
            warn(`mode is ${primitive.mode ?? 4}, not POINTS (0): not a splat primitive`)
            return null
        }
        const missing = REQUIRED_ATTRIBUTES.filter(a => primitive.attributes?.[a] === undefined)
        if (missing.length) {
            warn(`no ${missing.join(', ')}: loaded as points`)
            return null
        }
        const required: string[] = this.parser.json.extensionsRequired ?? []
        const unsupported = Object.keys(def.extensions ?? {}).filter(e => required.includes(e))
        if (unsupported.length) {
            warn(`the required extension ${unsupported.join(', ')} of ${KHR_GAUSSIAN_SPLATTING} is not supported: loaded as points`)
            return null
        }
        if (def.kernel !== 'ellipse') warn(`unknown kernel "${def.kernel}": rendered as "ellipse"`)
        if (def.colorSpace !== 'srgb_rec709_display' && def.colorSpace !== 'lin_rec709_display') warn(`unknown colorSpace "${def.colorSpace}": used as "srgb_rec709_display"`)
        if ((def.projection ?? 'perspective') !== 'perspective') warn(`projection "${def.projection}" is not supported, rendered with "perspective"`)
        if ((def.sortingMethod ?? 'cameraDistance') !== 'cameraDistance') warn(`sortingMethod "${def.sortingMethod}" is not supported, sorted with the setting of the plugin`)
        return def
    }

    /**
     * Warns for splats with a nonuniform scale in the scene of the file (their node or a parent node): Spark 2.4 draws a
     * `SplatMesh` with the average of the three scales of its world transform, unless the splats are covariance splats
     * (`covSplats`, with `ExtSplats`, and a `SparkRenderer` with `covSplats`), which the plugin does not use.
     */
    afterRoot(result: {scene?: Object3D, scenes?: Object3D[]}): null {
        if (!this._active()) return null
        const position = new Vector3(), quaternion = new Quaternion(), scale = new Vector3()
        for (const scene of result.scenes ?? (result.scene ? [result.scene] : [])) {
            scene.updateMatrixWorld(true)
            scene.traverse((o) => {
                if (!isSplatMesh(o)) return
                o.matrixWorld.decompose(position, quaternion, scale)
                const s = [Math.abs(scale.x), Math.abs(scale.y), Math.abs(scale.z)]
                if (Math.max(...s) > Math.min(...s) * (1 + 1e-4))
                    this._warn(`GLTFGaussianSplattingImport: "${o.name}" has a nonuniform scale (${s.map(v => +v.toFixed(4)).join(', ')}): its splats are drawn with the average scale (Spark draws a SplatMesh with a uniform scale)`)
            })
        }
        return null
    }

    createNodeMesh(nodeIndex: number): Promise<any> | null {
        if (!this._active()) return null
        const parser = this.parser
        const json = parser.json
        const nodeDef = json.nodes?.[nodeIndex]
        if (nodeDef?.mesh === undefined) return null
        const meshIndex: number = nodeDef.mesh
        const splatDefs = this._splatPrimitives(meshIndex)
        if (!splatDefs.some(Boolean)) return null
        const meshDef = json.meshes[meshIndex]
        const primitives: any[] = meshDef.primitives

        return Promise.all(primitives.map(async(p, i) => {
            if (!splatDefs[i]) return null
            try {
                return await this._loadSplats(p, splatDefs[i]!)
            } catch (e) {
                this._warn(`GLTFGaussianSplattingImport: mesh ${meshIndex} primitive ${i} not loaded as splats: ${(e as Error)?.message ?? e}`)
                return null
            }
        })).then(async(splats) => {
            // the other primitives (or the ones that failed) load as three.js loads them
            const mesh: Object3D | null = splats.every(Boolean) ? null : await parser.getDependency('mesh', meshIndex)
            const objects: Object3D[] = primitives.map((_, i) => {
                const splat = splats[i]
                if (!splat) {
                    // as in GLTFLoader's createNodeMesh: each node gets a clone (that shares the geometry and material)
                    const o = primitives.length === 1 ? mesh! : mesh!.children[i]
                    return o.clone()
                }
                splat.name = parser.createUniqueName(meshDef.name || 'mesh_' + meshIndex)
                if (meshDef.extras && typeof meshDef.extras === 'object') Object.assign(splat.userData, meshDef.extras)
                parser.associations.set(splat, {meshes: meshIndex, primitives: i} as any)
                return splat
            })
            if (objects.length === 1) return objects[0]
            const group = new Group()
            group.name = parser.createUniqueName(meshDef.name || 'mesh_' + meshIndex)
            group.add(...objects)
            return group
        })
    }

    protected async _loadSplats(primitive: any, def: KHRGaussianSplattingDef): Promise<ISplatObject> {
        const parser = this.parser
        const attributes = primitive.attributes
        const accessor = (name: string): Promise<Attribute> => parser.getDependency('accessor', attributes[name])

        // complete degrees of spherical harmonics only, from 1 up
        let shDegree = 0
        for (; shDegree < SH_ATTRIBUTES.length; shDegree++) {
            const names = SH_ATTRIBUTES[shDegree]
            const present = names.filter(n => attributes[n] !== undefined).length
            if (present === names.length) continue
            const above = SH_ATTRIBUTES.slice(shDegree).flat().some(n => attributes[n] !== undefined)
            if (above) this._warn(`GLTFGaussianSplattingImport: spherical harmonics of degree ${shDegree + 1} are not complete: degree ${shDegree + 1} and above are ignored`)
            break
        }

        const [position, rotation, scale, opacity, sh0, ...sh] = await Promise.all([
            ...REQUIRED_ATTRIBUTES.map(accessor),
            ...SH_ATTRIBUTES.slice(0, shDegree).flat().map(accessor),
        ])
        const count = position.count
        for (const a of [rotation, scale, opacity, sh0, ...sh]) {
            if (a.count !== count) throw new Error(`accessors of different counts (${a.count} and ${count})`)
        }
        const linear = def.colorSpace === 'lin_rec709_display'
        // per degree: its coefficients, in the order of SH_ATTRIBUTES
        let first = 0
        const shAttributes = SH_DEGREE_COEFS.slice(0, shDegree).map(n => sh.slice(first, first += n))
        const slope = [1, 1, 1]
        const rgb = [0, 0, 0]

        const mesh = createSplatMesh({
            count,
            shDegree,
            get(i, v) {
                v.center.set(position.getComponent(i, 0), position.getComponent(i, 1), position.getComponent(i, 2))
                v.quaternion.set(rotation.getComponent(i, 0), rotation.getComponent(i, 1), rotation.getComponent(i, 2), rotation.getComponent(i, 3))
                v.scales.set(scale.getComponent(i, 0), scale.getComponent(i, 1), scale.getComponent(i, 2))
                v.opacity = opacity.getComponent(i, 0)
                for (let c = 0; c < 3; c++) {
                    let color = 0.5 + SH_C0 * sh0.getComponent(i, c)
                    if (linear) {
                        slope[c] = linearToSrgbSlope(Math.max(0, color))
                        color = linearToSrgb(Math.max(0, color))
                    }
                    rgb[c] = color
                }
                // set as they are: Spark's colors are sRGB display values, not three.js working color space colors
                v.color.r = rgb[0]
                v.color.g = rgb[1]
                v.color.b = rgb[2]
                for (let l = 0; l < shDegree; l++) {
                    const coefs = shAttributes[l]
                    const out = v.sh[l]
                    for (let k = 0; k < coefs.length; k++) {
                        for (let c = 0; c < 3; c++) out[k * 3 + c] = coefs[k].getComponent(i, c) * slope[c]
                    }
                }
            },
        }, !!parser.importOptions?.splat?.extSplats)
        // level of detail, as for splat files: built in Spark's worker. Spark keeps the splats too (unlike a file loaded
        // with lod), so the object can be written to a glTF file again
        const lod = parser.importOptions?.splat?.lod
        if (lod) await mesh.createLodSplats({quality: lod === 'quality'})
        return setupSplatObject(mesh)
    }
}

/**
 * Writes splat objects (Spark {@link SplatMesh}) as a node with a mesh of one `POINTS` primitive with the
 * `KHR_gaussian_splatting` extension: float32 accessors `POSITION` (with min and max), `KHR_gaussian_splatting:ROTATION`,
 * `:SCALE` (linear), `:OPACITY`, `:SH_DEGREE_0_COEF_0` (`(color - 0.5) / SH_C0`), the spherical harmonics of degree 1
 * to 3 the splats have, and `COLOR_0` (linear diffuse color and opacity, for viewers that show the points). The
 * `colorSpace` is `srgb_rec709_display`: Spark keeps splat colors as sRGB display values. The splats are in the local
 * space of the node (the node keeps the transform of the object).
 *
 * The extension is in `extensionsUsed` (when a splat is written), not in `extensionsRequired`: viewers without it show
 * the points. A splat written with its splats does not keep `rootPathRefresh`, so it is not loaded again from its URL.
 *
 * Which splat objects are written with their splats: see {@link SplatGltfExportMode}.
 */
export class GLTFGaussianSplattingExport implements GLTFExporterPlugin {
    readonly name = KHR_GAUSSIAN_SPLATTING

    /**
     * @param writer - the glTF writer
     * @param mode - called for each splat object: the {@link SplatGltfExportMode}, or `undefined` when the plugin was
     * removed (nothing is written then, as without it)
     * @param warn - for the warnings, `console.warn` by default
     */
    constructor(public writer: GLTFWriter2, protected _mode: () => SplatGltfExportMode | undefined = () => 'auto', protected _warn: (msg: string) => void = console.warn) {
    }

    writeNode(object: Object3D, nodeDef: Record<string, any>) {
        if (!isSplatMesh(object)) return
        const mode = this._mode()
        if (!mode || splatGltfExportMode(object, mode) !== 'splats') return
        const data = readSplatData(object)
        if (!data) return
        if (object.matrixWorld.determinant() <= 0)
            this._warn(`GLTFGaussianSplattingExport: "${object.name}" has a negative scale, splats with it are undefined in ${KHR_GAUSSIAN_SPLATTING}`)
        nodeDef.mesh = this.writeSplatMesh(data, object.name)
        // the splats are in the file: not loaded again from the URL
        if (nodeDef.extras) {
            delete nodeDef.extras.rootPathRefresh
            if (!Object.keys(nodeDef.extras).length) delete nodeDef.extras
        }
    }

    /**
     * Write a mesh with one splat primitive, returns its index.
     */
    writeSplatMesh(data: SplatData, name?: string): number {
        const writer = this.writer
        const json = writer.json
        const n = data.count

        const sh0 = new Float32Array(n * 3)
        const color = new Float32Array(n * 4)
        for (let i = 0; i < n; i++) {
            for (let c = 0; c < 3; c++) {
                const v = data.colors[i * 3 + c]
                sh0[i * 3 + c] = (v - 0.5) / SH_C0
                // COLOR_0 is linear: the clamped diffuse color decoded from sRGB (KHR_gaussian_splatting, Fallback Behavior)
                color[i * 4 + c] = srgbToLinear(Math.min(1, Math.max(0, v)))
            }
            color[i * 4 + 3] = data.opacities[i]
        }

        const attributes: Record<string, number> = {
            POSITION: this._accessor(data.positions, 3, true),
            COLOR_0: this._accessor(color, 4),
            [ATTRIBUTE + 'ROTATION']: this._accessor(data.rotations, 4),
            [ATTRIBUTE + 'SCALE']: this._accessor(data.scales, 3),
            [ATTRIBUTE + 'OPACITY']: this._accessor(data.opacities, 1),
            [ATTRIBUTE + 'SH_DEGREE_0_COEF_0']: this._accessor(sh0, 3),
        }
        data.sh.forEach((coefs, l) => coefs.forEach((coef, k) => {
            attributes[SH_ATTRIBUTES[l][k]] = this._accessor(coef, 3)
        }))

        const def: KHRGaussianSplattingDef = {kernel: 'ellipse', colorSpace: 'srgb_rec709_display'}
        const meshDef: Record<string, any> = {primitives: [{attributes, mode: POINTS, extensions: {[KHR_GAUSSIAN_SPLATTING]: def}}]}
        if (name) meshDef.name = name
        if (!json.meshes) json.meshes = []
        writer.extensionsUsed[KHR_GAUSSIAN_SPLATTING] = true
        return json.meshes.push(meshDef) - 1
    }

    /**
     * A float accessor of the array, in a bufferView of its own. The array is used as it is (not copied): the writer
     * merges the buffers at the end.
     */
    protected _accessor(array: Float32Array, itemSize: number, minMax = false): number {
        const writer = this.writer
        const json = writer.json
        const count = array.length / itemSize
        if (!json.bufferViews) json.bufferViews = []
        if (!json.accessors) json.accessors = []
        const bufferView = json.bufferViews.push({
            buffer: writer.processBuffer(array.buffer as ArrayBuffer),
            byteOffset: writer.byteOffset,
            byteLength: array.byteLength,
            byteStride: itemSize * 4,
            target: ARRAY_BUFFER,
        }) - 1
        writer.byteOffset += array.byteLength
        const accessorDef: Record<string, any> = {
            bufferView,
            componentType: FLOAT,
            count,
            type: itemSize === 1 ? 'SCALAR' : 'VEC' + itemSize,
        }
        if (minMax) {
            const min = new Array(itemSize).fill(Infinity), max = new Array(itemSize).fill(-Infinity)
            for (let i = 0; i < array.length; i++) {
                const c = i % itemSize, v = array[i]
                if (v < min[c]) min[c] = v
                if (v > max[c]) max[c] = v
            }
            accessorDef.min = min
            accessorDef.max = max
        }
        return json.accessors.push(accessorDef) - 1
    }
}
