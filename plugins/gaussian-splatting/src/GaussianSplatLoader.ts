import {
    BufferGeometry,
    Color,
    FileLoader,
    ILoader,
    ImportAddOptions,
    Loader,
    LoadingManager,
    Mesh,
    parseFileExtension,
    PhysicalMaterial,
    PLYLoader,
} from 'threepipe'
import {getSplatFileType, PagedSplats, SplatFileType, SplatMesh} from '@sparkjsdev/spark'
import {isGaussianSplatPly} from './splatPly'
import {ISplatObject, setupSplatObject} from './splatObject'

/**
 * Import options for splat files, `viewer.load(url, {splat: {...}})`. They are saved with the object
 * (`userData.rootPathOptions`), so a saved scene loads the file again with them.
 */
export interface SplatImportOptions {
    /**
     * Turn the splats upside down (`quaternion.set(1, 0, 0, 0)`, 180° about X), from the y-down, z-forward OpenCV
     * convention of 3DGS training to the y-up convention of three.js. Spark keeps the coordinates of the file and
     * re-orients this way in its docs and examples. The default for each file type is in
     * {@link GaussianSplatLoader.FlipYDefaults} (`true` for all of them).
     */
    flipY?: boolean
    /**
     * Build a level of detail tree in Spark's worker after loading (`SplatMesh` option `lod`): `true` for the fast
     * build, `'quality'` for the slower and better one. Rendering it needs `enableLod` in the plugin (on by default).
     * Not for `.rad` files, which have their level of detail tree.
     * @default false
     */
    lod?: boolean | 'quality'
    /**
     * Keep the splats in a Spark `ExtSplats` instead of a `PackedSplats`: float32 centers (half floats in a
     * `PackedSplats`), half float colors, opacities and log scales (8 bits), 32-bit rotations (24 bits) and spherical
     * harmonics of 8 bits with an exponent (7, 8 and 6 bits). 32 bytes per splat instead of 16, and 16, 32 or 64 more
     * with spherical harmonics of degree 1, 2 or 3 (8, 24 or 40 in a `PackedSplats`). For large scenes, where half
     * float centers are too coarse. Used for splat files and for `KHR_gaussian_splatting` primitives in glTF files, not
     * for `.rad` files (the plugin's renderer sets how paged splats are kept: `SparkRenderer.pagedExtSplats`).
     * @default false
     */
    extSplats?: boolean
}

declare module 'threepipe' {
    interface ImportAddOptions {
        /**
         * Options for Gaussian splat files, see {@link SplatImportOptions}
         */
        splat?: SplatImportOptions
    }
}

/**
 * Loads Gaussian splat files with [Spark](https://sparkjs.dev): `.spz`, `.splat`, `.ksplat`, `.sog`, splat `.ply` and
 * `.rad`.
 *
 * The bytes are downloaded with three.js's `FileLoader` through the viewer's loading manager (so paths relative to the
 * root file, files in zips, blobs, request headers and progress work as for other files), then decoded by Spark in its
 * worker, and the promise resolves when the splats are ready.
 *
 * `.rad` (Spark's paged level of detail format) is streamed instead: the loader gives the URL to Spark (a
 * {@link PagedSplats}), which reads the header, then fetches the pages of splats it needs for the view with range
 * requests while the viewer renders (`enableLod` and `lodSplatScale` of the plugin set how many). The promise resolves
 * when the header is read; the object's `_loadingPromise` (which `autoCenter` and `autoScale` wait for) when the first
 * splats are drawn. A `.rad` blob, data URL or file (dropped, or in a zip) is kept in memory and paged from there, which
 * works for a single-file `.rad`; a `.rad` with its chunks in other files can only be loaded from its URL.
 *
 * A `.ply` file that is not a splat file (see {@link isGaussianSplatPly}) is loaded with three.js's `PLYLoader` into a
 * mesh, as `PLYLoadPlugin` does.
 *
 * The result is a {@link SplatMesh} set up with {@link setupSplatObject}.
 */
export class GaussianSplatLoader extends Loader implements ILoader<ISplatObject | Mesh> {
    readonly isGaussianSplatLoader = true
    importOptions?: ImportAddOptions

    /**
     * Spark's file type for each file extension. A file with another extension is detected from its bytes (only
     * `.ply`, `.spz`, `.rad` and `.sog` can be).
     */
    static readonly FileTypes: Record<string, SplatFileType> = {
        ply: SplatFileType.PLY,
        spz: SplatFileType.SPZ,
        splat: SplatFileType.SPLAT,
        ksplat: SplatFileType.KSPLAT,
        sog: SplatFileType.PCSOGSZIP,
        rad: SplatFileType.RAD,
    }

    /**
     * The default of {@link SplatImportOptions.flipY} for each file type. Files trained with the 3DGS code (and the
     * `.splat`, `.ksplat`, `.spz` and `.sog` files converted from them) are y-down.
     */
    static readonly FlipYDefaults: Record<string, boolean> = {
        [SplatFileType.PLY]: true,
        [SplatFileType.SPZ]: true,
        [SplatFileType.SPLAT]: true,
        [SplatFileType.KSPLAT]: true,
        [SplatFileType.PCSOGSZIP]: true,
        [SplatFileType.PCSOGS]: true,
        [SplatFileType.RAD]: true,
    }

    constructor(manager?: LoadingManager) {
        super(manager)
    }

    load(url: string, onLoad: (data: ISplatObject | Mesh) => void, onProgress?: (event: ProgressEvent) => void, onError?: (err: unknown) => void): void {
        // read now: the importer sets importOptions before loadAsync and removes them after the load
        const options = this.importOptions
        const ext = (options?.fileExtension || parseFileExtension(url)).toLowerCase()
        const fullUrl = this.manager.resolveURL((this.path ?? '') + url)
        if (ext === 'rad' && !/^(blob|data):/.test(fullUrl)) {
            this._loadRadUrl(url, fullUrl, options).then(onLoad, (e) => {
                if (onError) onError(e)
                else console.error(e)
            })
            return
        }

        const loader = new FileLoader(this.manager)
        loader.setPath(this.path)
        loader.setResponseType('arraybuffer')
        loader.setRequestHeader(this.requestHeader)
        loader.setWithCredentials(this.withCredentials)
        loader.load(url, (data) => {
            this.parseAsync(data as ArrayBuffer, url, ext, options).then(onLoad, (e) => {
                if (onError) onError(e)
                else console.error(e)
                this.manager.itemError(url)
            })
        }, onProgress, onError)
    }

    /**
     * A `.rad` file streamed from its URL: Spark reads the header now (a range request), and the pages of splats later,
     * while rendering. Reported to the loading manager like a download (itemStart, itemEnd), until the header is read.
     */
    protected async _loadRadUrl(url: string, fullUrl: string, options?: ImportAddOptions): Promise<ISplatObject> {
        this.manager.itemStart(url)
        try {
            const paged = new ObservedPagedSplats({
                rootUrl: fullUrl,
                requestHeader: this.requestHeader,
                withCredentials: this.withCredentials,
                fileType: SplatFileType.RAD,
            })
            const obj = await this._makePagedObject(paged, fileNameOf(url), options, false)
            this.manager.itemEnd(url)
            return obj
        } catch (e) {
            this.manager.itemError(url)
            this.manager.itemEnd(url)
            throw e
        }
    }

    /**
     * A splat object of paged splats (a `.rad` file), set up with {@link setupSplatObject}. Waits for the header of the
     * file, so a missing or broken file is an error of the load. The `_loadingPromise` of the object resolves when Spark
     * draws its first splats (it needs renders: the plugin's renderer fetches the pages).
     */
    protected async _makePagedObject(paged: ObservedPagedSplats, name: string, options: ImportAddOptions | undefined, fromBytes: boolean): Promise<ISplatObject> {
        const splatOptions = options?.splat
        let meta
        try {
            meta = (await paged.getRadMeta()).meta
        } catch (e) {
            paged.dispose()
            throw new Error(`GaussianSplatLoader: unable to read the .rad file ${name}: ${(e as Error)?.message ?? e}`)
        }
        if (fromBytes && meta.chunks.some(c => c.filename)) {
            paged.dispose()
            throw new Error(`GaussianSplatLoader: the chunks of the .rad file ${name} are in other files, which can be loaded only from its URL, not from a file or a blob`)
        }
        if (splatOptions?.extSplats) console.warn('GaussianSplatLoader: the extSplats option does not apply to .rad files, the plugin\'s renderer sets how paged splats are kept')
        const splat = new SplatMesh({paged, fileName: name})
        await splat.initialized
        const obj = setupSplatObject(splat)
        if (name) obj.name = name
        // drawn splats: the bounds can be computed and autoCenter and autoScale can run. A microtask after Spark's
        // update of the drawn indices: the pages that came with it are copied to the page textures just after it
        obj._loadingPromise = new Promise<void>((resolve) => {
            paged.onUpdate = (count) => {
                if (!count) return
                paged.onUpdate = undefined
                queueMicrotask(() => {
                    obj.computeBoundingBox!()
                    obj.setDirty?.({change: 'splatsLoaded', frameFade: false})
                    resolve()
                })
            }
        })
        if (splatOptions?.flipY ?? GaussianSplatLoader.FlipYDefaults[SplatFileType.RAD] ?? false) {
            obj.quaternion.set(1, 0, 0, 0)
            obj.updateMatrix()
        }
        return obj
    }

    /**
     * Make the object from the bytes of a file.
     * @param buffer - the file
     * @param fileName - its name or URL (the object is named after it)
     * @param ext - its extension, when the name has none
     * @param options - the import options (`splat`)
     */
    async parseAsync(buffer: ArrayBuffer, fileName: string, ext?: string, options?: ImportAddOptions): Promise<ISplatObject | Mesh> {
        const bytes = new Uint8Array(buffer)
        ext = (ext || parseFileExtension(fileName)).toLowerCase()
        const fileType = GaussianSplatLoader.FileTypes[ext] ?? getSplatFileType(bytes)
        if (!fileType) throw new Error(`GaussianSplatLoader: unknown splat file type of ${fileName}`)

        // a blob or data URL has no file name, the importer names the object from its file then
        const name = fileNameOf(fileName)

        if (fileType === SplatFileType.PLY && !isGaussianSplatPly(bytes)) {
            return this._loadPlyMesh(buffer, name)
        }
        if (fileType === SplatFileType.RAD) {
            // paged from the bytes in memory (Spark's PagedSplats with fileBytes)
            return this._makePagedObject(new ObservedPagedSplats({fileBytes: bytes, fileType}), name, options, true)
        }

        const splatOptions = options?.splat
        const splat = new SplatMesh({
            fileBytes: bytes,
            fileType,
            fileName: name,
            lod: splatOptions?.lod || undefined,
            extSplats: splatOptions?.extSplats || undefined,
        })
        await splat.initialized
        const obj = setupSplatObject(splat)
        if (name) obj.name = name
        if (splatOptions?.flipY ?? GaussianSplatLoader.FlipYDefaults[fileType] ?? false) {
            obj.quaternion.set(1, 0, 0, 0)
            obj.updateMatrix()
        }
        return obj
    }

    /**
     * A PLY mesh or point cloud, made the same way as `PLYLoadPlugin` does.
     */
    protected _loadPlyMesh(buffer: ArrayBuffer, name: string): Mesh {
        const res: BufferGeometry = new PLYLoader(this.manager).parse(buffer)
        if (!res.attributes?.normal) res.computeVertexNormals()
        const mesh = new Mesh(res, new PhysicalMaterial({
            color: new Color(1, 1, 1),
            vertexColors: res.hasAttribute('color'),
        }))
        if (name) mesh.name = name
        return mesh
    }
}

function fileNameOf(url: string) {
    return /^(blob|data):/.test(url) ? '' : url.replace(/[?#].*$/, '').split('/').pop() ?? ''
}

/**
 * Spark's {@link PagedSplats} with a callback after each update of the splats drawn (Spark has no event for it): the
 * loader resolves the `_loadingPromise` of a `.rad` object with it.
 */
class ObservedPagedSplats extends PagedSplats {
    onUpdate?: (numSplats: number) => void
    update(numSplats: number, indices: Uint32Array) {
        super.update(numSplats, indices)
        this.onUpdate?.(numSplats)
    }
}
