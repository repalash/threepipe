import {AnyOptions, BaseImporterPlugin, FileLoader, IFile, IFileGroup, ILoader, ImportAddOptions, Importer, ThreeViewer} from 'threepipe'
import type {VolumeData} from '../VolumeData'
import type {VolumeObject} from '../VolumeObject'
import {VolumePlugin} from '../VolumePlugin'
import {volumeFilePath, volumeLoadResult, VolumeLoadOptions} from './common'
import {buildDicomSeries, DicomImage, isDicom, parseDicomImage, readDicomSeries} from './dicom/dicom'
import {registerDefaultDicomDecoders} from './dicom/codecs'

/**
 * Options of `viewer.load` for DICOM files, see {@link VolumeLoadOptions}. `fieldIndex` picks the series when a file
 * set holds several, largest first.
 */
export type DICOMLoadOptions = VolumeLoadOptions

interface DicomLoadResult {
    images: DicomImage[]
    url?: string
}

/**
 * Loads DICOM images as volumes: a series of slices (a dropped folder, a zip, {@link loadSeries} with urls) or a
 * multi-frame file (`.dcm`), standing in its patient space (see {@link VolumeObject.orientation}), in real units
 * (the rescale: Hounsfield units for CT). The slices are sorted by position along the slice normal and spaced by their
 * positions; a folder with several series gives a volume per series.
 *
 * Uncompressed, deflated and RLE files are read as they are; JPEG, JPEG lossless, JPEG-LS, JPEG 2000 and HTJ2K files
 * fetch their decoder (the Cornerstone codecs, WebAssembly) the first time one is needed, from a CDN
 * ({@link dicomCodecs} to serve them yourself). Files without an extension are recognised when several files are loaded
 * at once; a single one needs `viewer.load(url, {fileExtension: 'dcm'})`. Colour images are not supported.
 *
 * ```ts
 * const viewer = new ThreeViewer({canvas, plugins: [DICOMLoadPlugin]})
 * const ct = await viewer.load<VolumeObject>('https://example.com/ct-series.zip')
 * const mr = await viewer.getPlugin(DICOMLoadPlugin)!.loadSeries(sliceUrls)
 * ```
 *
 * @category Plugins
 */
export class DICOMLoadPlugin extends BaseImporterPlugin {
    public static readonly PluginType = 'DICOMLoadPlugin'
    dependencies = [VolumePlugin]

    protected _importer = new Importer(class extends FileLoader implements ILoader {
        constructor(...args: ConstructorParameters<typeof FileLoader>) {
            super(...args)
            this.setResponseType('arraybuffer')
        }

        // a single file: one image or a multi-frame file
        load(url: string, onLoad: (data: any) => void, onProgress?: (event: ProgressEvent) => void, onError?: (err: unknown) => void) {
            return super.load(url, (buffer) => {
                try {
                    const image = parseDicomImage(buffer as ArrayBuffer, url)
                    if (!image) throw new Error('DICOM: the file has no image')
                    onLoad({images: [image], url} satisfies DicomLoadResult)
                } catch (e) {
                    onError?.(e)
                }
            }, onProgress, onError)
        }

        // the files of a group (IImporter.group): all the DICOM files of a folder or a zip
        async loadGroupAsync(files: Map<string, IFile>, onProgress?: (event: ProgressEvent) => void): Promise<DicomLoadResult> {
            const images: DicomImage[] = []
            let done = 0
            for (const [path, file] of files) {
                // one file that cannot be read does not stop the series (it may be a report or a damaged slice)
                try {
                    const image = parseDicomImage(await file.arrayBuffer(), path)
                    if (image) images.push(image)
                } catch (e) {
                    console.warn('DICOMLoadPlugin: could not read', path, e)
                }
                onProgress?.(new ProgressEvent('progress', {lengthComputable: true, loaded: ++done, total: files.size}))
            }
            return {images}
        }

        async transform(res: DicomLoadResult, options: AnyOptions & DICOMLoadOptions): Promise<VolumeObject | VolumeData | (VolumeObject | VolumeData)[]> {
            const series = buildDicomSeries(res.images)
            if (!series.length) throw new Error('DICOM: no image found')
            const picked = options?.fieldIndex !== undefined ? [series[options.fieldIndex]] : series
            if (!picked[0]) throw new Error(`DICOM: series ${options.fieldIndex} is out of the ${series.length} found`)
            const out: (VolumeObject | VolumeData)[] = []
            for (const s of picked) {
                const data = await readDicomSeries(s)
                // its series in the file, saved with the volume, to read the same one when the scene is opened again
                data.fieldIndex = series.indexOf(s)
                // the file it is read again from: the rootPath given, else the url (a group of dropped files has none)
                const r = volumeLoadResult(data, volumeFilePath(options, res.url), options)
                if ((r as any).isVolumeObject && s.description) (r as VolumeObject).name = s.description
                out.push(r)
            }
            return out.length === 1 ? out[0] : out
        }
    }, ['dcm', 'dicom'], ['application/dicom'], true)

    private _viewer?: ThreeViewer

    constructor() {
        super()
        registerDefaultDicomDecoders()
        // when several files are loaded at once: the DICOM files (by their "DICM" mark, any extension), as one group
        this._importer.group = async(files: Map<string, IFile>): Promise<IFileGroup[]> => {
            const paths: string[] = []
            for (const [path, file] of files) {
                const ext = path.split('/').pop()!.split('.')
                const known = ext.length > 1 && ['dcm', 'dicom'].includes(ext.pop()!.toLowerCase())
                if (known || isDicom(new Uint8Array(await file.slice(0, 132).arrayBuffer()))) paths.push(path)
            }
            if (!paths.length) return []
            // the folder they share, as the name of the group
            const parts = paths.map(p => p.split('/').slice(0, -1))
            const common: string[] = []
            for (let i = 0; parts.every(p => p.length > i && p[i] === parts[0][i]); i++) common.push(parts[0][i])
            return [{path: common.join('/') || 'dicom', files: paths}]
        }
    }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        this._viewer = viewer
    }

    onRemove(viewer: ThreeViewer) {
        this._viewer = undefined
        super.onRemove(viewer)
    }

    /**
     * Load the files of a DICOM series (or of several) from urls, and add the volumes to the scene, as `viewer.load`
     * does. Returns the volumes, largest series first.
     */
    async loadSeries(urls: string[], options: ImportAddOptions & DICOMLoadOptions = {}): Promise<VolumeObject[]> {
        const viewer = this._viewer
        if (!viewer) throw new Error('DICOMLoadPlugin: add the plugin to a viewer first')
        const files = new Map<string, IFile>()
        await Promise.all(urls.map(async(url, i) => {
            const r = await fetch(url)
            if (!r.ok) throw new Error(`DICOMLoadPlugin: could not load ${url} (${r.status})`)
            const name = `series/${String(i).padStart(5, '0')}-${url.split('/').pop()!.split('?')[0]}`
            files.set(name, new File([await r.blob()], name))
        }))
        const imported = await viewer.assetManager.importer.importFiles(files, options)
        const results = [...imported?.values() ?? []].flat(2).filter(Boolean)
        const added = await viewer.assetManager.loadImported(results as any, options) as unknown as any[]
        return added.filter(o => o?.isVolumeObject) as VolumeObject[]
    }
}
