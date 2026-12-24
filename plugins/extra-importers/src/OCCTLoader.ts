import {BufferAttribute, BufferGeometry, Color, FileLoader, Group, Loader, LoadingManager, Material, Mesh, Object3D, SRGBColorSpace} from 'three'
import {PhysicalMaterial} from 'threepipe'

/**
 * Tessellation settings of {@link OCCTLoader}, passed to occt-import-js (`ReadFile`'s params).
 * See https://github.com/kovacsv/occt-import-js#parameters
 */
export interface OCCTImportParams {
    /**
     * Unit of the output geometry. Ignored for BREP files (they have no unit).
     * @default 'millimeter', the unit 3D printing slicers expect
     */
    linearUnit?: 'millimeter' | 'centimeter' | 'meter' | 'inch' | 'foot'
    /** How {@link linearDeflection} is measured: relative to the model's bounding box, or in {@link linearUnit} */
    linearDeflectionType?: 'bounding_box_ratio' | 'absolute_value'
    /** The largest distance between the curved surface and its triangles. Smaller is finer and heavier */
    linearDeflection?: number
    /** The largest angle (radians) between the normals of neighbouring triangles. Smaller is finer and heavier */
    angularDeflection?: number
}

/** The JSON occt-import-js returns (https://github.com/kovacsv/occt-import-js#output) */
interface OCCTResult {
    success: boolean
    root: OCCTNode
    meshes: OCCTMesh[]
}
interface OCCTNode {
    name: string
    meshes: number[]
    children: OCCTNode[]
}
interface OCCTMesh {
    name: string
    color?: [number, number, number]
    brep_faces?: {first: number, last: number, color: [number, number, number] | null}[]
    attributes: {position: {array: number[]}, normal?: {array: number[]}}
    index: {array: number[]}
}

/** The format occt-import-js reads, from a file's extension */
function formatOf(ext: string): 'step' | 'iges' | 'brep' | undefined {
    ext = ext.toLowerCase()
    if (ext === 'step' || ext === 'stp') return 'step'
    if (ext === 'iges' || ext === 'igs') return 'iges'
    if (ext === 'brep' || ext === 'brp') return 'brep'
    return undefined
}

/**
 * Loads CAD files, STEP (`.step`, `.stp`), IGES (`.iges`, `.igs`) and BREP (`.brep`), with OpenCascade, compiled to
 * WebAssembly by occt-import-js (https://github.com/kovacsv/occt-import-js, LGPL-2.1). The exact surfaces of the file
 * are tessellated into triangle meshes ({@link OCCTLoader.PARAMS}); the result keeps the file's assembly tree, the names
 * of its parts and their colours, of whole parts and of single faces.
 *
 * The library (2.6 MB of js and 7.6 MB of wasm) is downloaded the first time a file loads, from
 * {@link OCCTLoader.LIBRARY_PATH}, and runs in a worker that later files reuse.
 *
 * CAD files are Z up: the result is turned to three.js' Y up. Sizes are in {@link OCCTImportParams.linearUnit}.
 */
export class OCCTLoader extends Loader<Object3D> {
    /**
     * Where `occt-import-js.js` and `occt-import-js.wasm` are, the `dist/` of the occt-import-js package.
     * Point it at your own copy to load nothing from a CDN (an app that must not download code, or works offline).
     * @default 'https://cdn.jsdelivr.net/npm/occt-import-js@0.0.23/dist/'
     */
    static LIBRARY_PATH = 'https://cdn.jsdelivr.net/npm/occt-import-js@0.0.23/dist/'

    /** Tessellation settings, see {@link OCCTImportParams}. The library's defaults for what is not set */
    static PARAMS: OCCTImportParams = {linearUnit: 'millimeter'}

    /** Colour of the parts and faces the file gives no colour (sRGB) */
    static DEFAULT_COLOR = 0xb4b8bf

    constructor(manager?: LoadingManager) {
        super(manager)
    }

    load(url: string, onLoad: (data: Object3D) => void, onProgress?: (event: ProgressEvent) => void, onError?: (err: unknown) => void): void {
        const loader = new FileLoader(this.manager)
        loader.setPath(this.path)
        loader.setResponseType('arraybuffer')
        loader.setRequestHeader(this.requestHeader)
        loader.setWithCredentials(this.withCredentials)
        loader.load(url, (data) => {
            const format = formatOf(OCCTLoader.ExtOf((this as any).importOptions?.fileExtension || url))
            if (!format) {
                onError ? onError(new Error('OCCTLoader: not a STEP, IGES or BREP file: ' + url)) : console.error('OCCTLoader: not a STEP, IGES or BREP file', url)
                return
            }
            this.parseAsync(data as ArrayBuffer, format).then(onLoad).catch((e) => {
                if (onError) onError(e)
                else console.error(e)
                this.manager.itemError(url)
            })
        }, onProgress, onError)
    }

    /** The extension of a URL or file name; a blob URL of a dropped file ends with `#<its path>` */
    static ExtOf(url: string) {
        const path = (url.includes('#') ? url.slice(url.lastIndexOf('#') + 1) : url).replace(/\?.*$/, '')
        return path.includes('.') ? path.slice(path.lastIndexOf('.') + 1) : path
    }

    /** Reads a file's bytes in the worker and builds the objects */
    async parseAsync(buffer: ArrayBuffer, format: 'step' | 'iges' | 'brep'): Promise<Object3D> {
        const result = await OCCTLoader._read(buffer, format, OCCTLoader.PARAMS)
        if (!result?.success) throw new Error(`OCCTLoader: OpenCascade could not read this ${format.toUpperCase()} file`)
        return this._build(result)
    }

    // ---- the worker ----

    private static _worker: Promise<Worker> | undefined
    private static _workerPath = ''
    private static _requests = new Map<number, {resolve: (r: OCCTResult) => void, reject: (e: Error) => void}>()
    private static _nextId = 1

    /** The shared worker: the library's script and wasm are downloaded once, the module is made once */
    private static _getWorker(): Promise<Worker> {
        if (this._worker && this._workerPath === this.LIBRARY_PATH) return this._worker
        this._workerPath = this.LIBRARY_PATH
        const base = this.LIBRARY_PATH.endsWith('/') ? this.LIBRARY_PATH : this.LIBRARY_PATH + '/'
        this._worker = (async() => {
            const [script, wasm] = await Promise.all([
                fetch(base + 'occt-import-js.js').then(r => {
                    if (!r.ok) throw new Error(`OCCTLoader: could not download ${base}occt-import-js.js (${r.status})`)
                    return r.text()
                }),
                fetch(base + 'occt-import-js.wasm').then(r => {
                    if (!r.ok) throw new Error(`OCCTLoader: could not download ${base}occt-import-js.wasm (${r.status})`)
                    return r.arrayBuffer()
                }),
            ])
            // the library's script with a message handler: the wasm comes in the first message, so the worker
            // fetches nothing itself (a blob worker has no base URL to find it)
            const body = script + `
;let occtModule
self.onmessage = async (e) => {
    const {id, wasm, format, buffer, params} = e.data
    try {
        if (!occtModule) occtModule = occtimportjs({wasmBinary: wasm})
        const occt = await occtModule
        if (!format) return
        const result = occt.ReadFile(format, new Uint8Array(buffer), params)
        self.postMessage({id, result})
    } catch (err) {
        self.postMessage({id, error: String(err && err.message || err)})
    }
}`
            const url = URL.createObjectURL(new Blob([body], {type: 'text/javascript'}))
            const worker = new Worker(url)
            URL.revokeObjectURL(url)
            worker.onmessage = (e: MessageEvent) => {
                const req = this._requests.get(e.data.id)
                if (!req) return
                this._requests.delete(e.data.id)
                if (e.data.error) req.reject(new Error('OCCTLoader: ' + e.data.error))
                else req.resolve(e.data.result)
            }
            worker.onerror = (e) => {
                const error = new Error('OCCTLoader: the worker failed: ' + (e.message || 'unknown error'))
                for (const req of this._requests.values()) req.reject(error)
                this._requests.clear()
                this._worker = undefined // a new worker for the next file
            }
            worker.postMessage({id: 0, wasm}, [wasm])
            return worker
        })()
        this._worker.catch(() => { this._worker = undefined }) // a failed download is tried again next time
        return this._worker
    }

    private static async _read(buffer: ArrayBuffer, format: string, params: OCCTImportParams): Promise<OCCTResult> {
        const worker = await this._getWorker()
        const id = this._nextId++
        return new Promise<OCCTResult>((resolve, reject) => {
            this._requests.set(id, {resolve, reject})
            worker.postMessage({id, format, buffer, params: {...params}}, [buffer])
        })
    }

    /** Ends the shared worker (a later file starts a new one) */
    static DisposeWorker() {
        const worker = this._worker
        this._worker = undefined
        worker?.then(w => w.terminate()).catch(() => {/* ignore */})
        for (const req of this._requests.values()) req.reject(new Error('OCCTLoader: the worker was disposed'))
        this._requests.clear()
    }

    // ---- the objects ----

    private _build(result: OCCTResult): Object3D {
        const materials = new Map<string, Material>()
        const material = (rgb?: [number, number, number] | null) => {
            const color = rgb ? new Color().setRGB(rgb[0], rgb[1], rgb[2], SRGBColorSpace) : new Color(OCCTLoader.DEFAULT_COLOR)
            const key = color.getHexString()
            let m = materials.get(key)
            if (!m) {
                m = new PhysicalMaterial({color, roughness: 0.45, metalness: 0.1, name: '#' + key})
                materials.set(key, m)
            }
            return m
        }

        // one geometry and material (list) per mesh of the file; a node that uses a mesh again shares them
        const meshes = result.meshes.map((m) => {
            const geometry = new BufferGeometry()
            geometry.setAttribute('position', new BufferAttribute(new Float32Array(m.attributes.position.array), 3))
            if (m.attributes.normal) geometry.setAttribute('normal', new BufferAttribute(new Float32Array(m.attributes.normal.array), 3))
            const vertexCount = m.attributes.position.array.length / 3
            const index = vertexCount > 65535 ? new Uint32Array(m.index.array) : new Uint16Array(m.index.array)
            geometry.setIndex(new BufferAttribute(index, 1))
            if (!m.attributes.normal) geometry.computeVertexNormals()

            // faces with their own colour: a group of triangles per run of the same colour
            const faces = m.brep_faces ?? []
            const partColor = m.color ?? null
            if (!faces.some(f => f.color)) return {name: m.name, geometry, material: material(partColor)}
            const list: Material[] = []
            const indexOf = (mat: Material) => {
                let i = list.indexOf(mat)
                if (i < 0) i = list.push(mat) - 1
                return i
            }
            let start = -1, count = 0, current = -1
            for (const f of faces) {
                const mi = indexOf(material(f.color ?? partColor))
                if (mi === current && f.first * 3 === start + count) {
                    count += (f.last - f.first + 1) * 3
                    continue
                }
                if (current >= 0) geometry.addGroup(start, count, current)
                start = f.first * 3
                count = (f.last - f.first + 1) * 3
                current = mi
            }
            if (current >= 0) geometry.addGroup(start, count, current)
            return {name: m.name, geometry, material: list.length === 1 ? list[0] : list}
        })

        const node = (n: OCCTNode): Object3D => {
            const group = new Group()
            group.name = n.name || ''
            for (const i of n.meshes) {
                const m = meshes[i]
                if (!m) continue
                const mesh = new Mesh(m.geometry, m.material)
                mesh.name = m.name || ''
                mesh.castShadow = true
                mesh.receiveShadow = true
                group.add(mesh)
            }
            for (const child of n.children) group.add(node(child))
            return group
        }
        const root = node(result.root)
        if (!root.name) root.name = 'CAD model'
        root.rotateX(-Math.PI / 2) // CAD files are Z up
        root.updateMatrix()
        return root
    }
}
