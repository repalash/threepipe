import {AnyOptions, BaseImporterPlugin, DataTexture, FileLoader, IFile, IFileGroup, ILoader, Importer, TypedArray} from 'threepipe'
import type {VolumeData} from '../VolumeData'
import type {VolumeObject} from '../VolumeObject'
import {VolumePlugin} from '../VolumePlugin'
import {volumeFilePath, volumeLoadResult, VolumeLoadOptions} from './common'
import {isTiffStack, loadGeoTiff, readTiffTexture, readTiffVolume, stackPages, tiffLayout} from './tiff'

/**
 * Options of `viewer.load` for TIFF files, see {@link VolumeLoadOptions}. `fieldIndex` picks the channel and time point
 * of a hyperstack (`t * channels + c`), and the sample (0 red, 1 green, 2 blue) of numbered RGB slices.
 */
export interface TIFFLoadOptions extends VolumeLoadOptions {
    /**
     * Load a single-page TIFF as a one-slice volume instead of a texture (as {@link asVolume}). Default false.
     */
    tiffAsVolume?: boolean
}

interface TiffLoadResult {
    buffer?: ArrayBuffer
    /** The files of a group of single-page slices, in order. */
    slices?: ArrayBuffer[]
    url?: string
}

// "slice_0012.tif" -> "slice_#.tif" and 12: the files of one series differ in one number
function sliceKey(path: string) {
    const name = path.split('/').pop()!
    const m = name.match(/^(.*?)(\d+)(\D*\.tiff?)$/i)
    if (!m) return undefined
    return {key: path.slice(0, path.length - name.length) + m[1] + '#' + m[3].toLowerCase(), index: parseInt(m[2])}
}

/**
 * Loads TIFF files: stacks as volumes and single images as textures. A file with several pages, an OME-TIFF or an
 * ImageJ hyperstack (z slices, channels, time points; `fieldIndex` picks the channel and time point) becomes a
 * {@link VolumeObject}, with the voxel size the file gives (OME physical sizes, ImageJ spacing, the resolution tags).
 * A single-page TIFF becomes a texture (TIFF images load in every browser, not only Safari), unless `tiffAsVolume`.
 * Numbered single-page files loaded together (a dropped folder or zip of `slice_0001.tif`, `slice_0002.tif`, ...)
 * become one stack (of one sample of RGB slices: `fieldIndex`).
 *
 * The files are decoded with geotiff.js, fetched the first time it is needed ({@link tiffLibrary}).
 *
 * @category Plugins
 */
export class TIFFLoadPlugin extends BaseImporterPlugin {
    public static readonly PluginType = 'TIFFLoadPlugin'
    dependencies = [VolumePlugin]

    protected _importer = new Importer(class extends FileLoader implements ILoader {
        constructor(...args: ConstructorParameters<typeof FileLoader>) {
            super(...args)
            this.setResponseType('arraybuffer')
        }

        // the bytes, for transform (which reads them with the load options): what the asset importer loads
        loadAsync(url: string, onProgress?: (event: ProgressEvent) => void): Promise<any> {
            return new Promise((resolve, reject) => this._loadBytes(url, resolve, onProgress, reject))
        }

        _loadBytes(url: string, onLoad: (data: TiffLoadResult) => void, onProgress?: (event: ProgressEvent) => void, onError?: (err: unknown) => void) {
            return FileLoader.prototype.load.call(this, url, (buffer: string | ArrayBuffer) => onLoad({buffer: buffer as ArrayBuffer, url}), onProgress, onError)
        }

        // a three.js loader that finds this as the TIFF handler of the loading manager (MTLLoader2 for the texture of a
        // material) calls load and needs a texture: the first image of the file
        load(url: string, onLoad: (data: any) => void, onProgress?: (event: ProgressEvent) => void, onError?: (err: unknown) => void) {
            this._loadBytes(url, (res) => {
                loadGeoTiff().then(lib => lib.fromArrayBuffer(res.buffer!)).then(readTiffTexture).then(tex => {
                    const name = url.split('/').pop()?.split('?')[0]
                    if (name) tex.name = name
                    onLoad(tex)
                }, e => onError ? onError(e) : console.error('TIFFLoadPlugin: could not read', url, e))
            }, onProgress, onError)
            return undefined as any
        }

        async loadGroupAsync(files: Map<string, IFile>): Promise<TiffLoadResult> {
            const sorted = [...files.keys()].sort((a, b) => (sliceKey(a)?.index ?? 0) - (sliceKey(b)?.index ?? 0))
            return {slices: await Promise.all(sorted.map(p => files.get(p)!.arrayBuffer()))}
        }

        async transform(res: TiffLoadResult, options: AnyOptions & TIFFLoadOptions): Promise<VolumeObject | VolumeData | DataTexture | (VolumeObject | VolumeData)[]> {
            const lib = await loadGeoTiff()
            // the file it is read again from: the rootPath given (a group of files has no url), else the url
            const path = volumeFilePath(options, res.url)
            if (res.slices) {
                // one page per file: the first file gives the size and the voxel size
                const tiffs = await Promise.all(res.slices.map(b => lib.fromArrayBuffer(b)))
                const layout = await tiffLayout(tiffs[0])
                // numbered files that are stacks themselves: a volume each
                if (isTiffStack(layout)) return Promise.all(tiffs.map(async t => volumeLoadResult(await readTiffVolume(t, {frame: options?.fieldIndex}), path, options))) as any
                // fieldIndex is the sample of the pixels (an RGB image: 0 red, 1 green, 2 blue), as for a multipage file
                const samples = (await tiffs[0].getImage(0)).getSamplesPerPixel()
                const sample = Math.floor(options?.fieldIndex ?? 0)
                if (sample < 0 || sample >= samples) throw new Error(`TIFF: volume ${sample} is out of the ${samples} in the slices`)
                const pages: TypedArray[] = []
                for (const t of tiffs) {
                    const img = await t.getImage(0)
                    if (img.getWidth() !== layout.width || img.getHeight() !== layout.height) throw new Error('TIFF: the slices have different sizes')
                    const r = await img.readRasters({samples: [sample]})
                    pages.push(Array.isArray(r) ? r[0] : r)
                }
                const d = stackPages(pages, {...layout, sizeZ: pages.length})
                // saved with the volume, to read the same one when the scene is opened again
                d.fieldIndex = sample
                return volumeLoadResult(d, path, options)
            }
            const tiff = await lib.fromArrayBuffer(res.buffer!)
            const layout = await tiffLayout(tiff)
            if (isTiffStack(layout) || options?.tiffAsVolume || options?.asVolume || options?.volumeDataOnly) {
                return volumeLoadResult(await readTiffVolume(tiff, {frame: options?.fieldIndex}, layout), path, options)
            }
            const tex = await readTiffTexture(tiff)
            const name = path ? path.split('/').pop()?.split('?')[0] : ''
            if (name) tex.name = name
            return tex
        }
    }, ['tif', 'tiff', 'ome.tif', 'ome.tiff'], ['image/tiff'], true)

    constructor() {
        super()
        // numbered single-page TIFFs loaded together: one stack per name pattern (at least two files)
        this._importer.group = (files: Map<string, IFile>): IFileGroup[] => {
            const groups = new Map<string, string[]>()
            for (const path of files.keys()) {
                const k = sliceKey(path)
                if (!k) continue
                if (!groups.has(k.key)) groups.set(k.key, [])
                groups.get(k.key)!.push(path)
            }
            return [...groups].filter(([, p]) => p.length > 1).map(([key, paths]) => ({path: key.replace('#', ''), files: paths}))
        }
    }
}
