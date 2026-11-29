import {AnyOptions, BaseImporterPlugin, FileLoader, ILoader, Importer, LoaderUtils} from 'threepipe'
import type {VolumeData} from '../VolumeData'
import type {VolumeObject} from '../VolumeObject'
import {VolumePlugin} from '../VolumePlugin'
import {volumeFilePath, volumeLoadResult, VolumeLoadOptions} from './common'
import {metaImageDataFile, parseMetaImageHeader, readMetaImage} from './metaImage'

/**
 * Options of `viewer.load` for MetaImage files, see {@link VolumeLoadOptions}. `fieldIndex` picks the channel of a
 * multi channel image (or the frame of a 4D one).
 */
export type MetaImageLoadOptions = VolumeLoadOptions

interface MetaImageFiles {
    buffer: ArrayBuffer
    data?: ArrayBuffer
    url: string
}

/**
 * Loads MetaImage files (`.mha`, and `.mhd` with its data file next to it), the format of ITK and 3D Slicer, as a
 * {@link VolumeObject} standing in its patient space (see {@link VolumeObject.orientation}). Compressed data is
 * supported; data split in a list of files is not.
 *
 * ```ts
 * const viewer = new ThreeViewer({canvas, plugins: [MetaImageLoadPlugin]})
 * const volume = await viewer.load<VolumeObject>('https://example.com/scan.mha')
 * ```
 *
 * @category Plugins
 */
export class MetaImageLoadPlugin extends BaseImporterPlugin {
    public static readonly PluginType = 'MetaImageLoadPlugin'
    dependencies = [VolumePlugin]

    protected _importer = new Importer(class extends FileLoader implements ILoader {
        constructor(...args: ConstructorParameters<typeof FileLoader>) {
            super(...args)
            this.setResponseType('arraybuffer')
        }

        // onLoad gets the header and the data file ({@link MetaImageFiles}), not the ArrayBuffer of FileLoader
        load(url: string, onLoad: (data: any) => void, onProgress?: (event: ProgressEvent) => void, onError?: (err: unknown) => void) {
            return super.load(url, (res) => {
                const buffer = res as ArrayBuffer
                let file: string | undefined
                try {
                    file = metaImageDataFile(parseMetaImageHeader(buffer).header)
                } catch (e) {
                    onError?.(e)
                    return
                }
                if (!file) {
                    onLoad({buffer, url} satisfies MetaImageFiles)
                    return
                }
                // the data file next to the header (the loading manager maps it to a dropped file of that name)
                const loader = new FileLoader(this.manager).setResponseType('arraybuffer')
                loader.setRequestHeader(this.requestHeader).setWithCredentials(this.withCredentials)
                // the folder of the header (FileLoader puts its path before the url)
                const base = LoaderUtils.extractUrlBase((this.path ?? '') + url)
                loader.load(base + file, (data) => onLoad({buffer, data: data as ArrayBuffer, url} satisfies MetaImageFiles), onProgress, onError)
            }, onProgress, onError)
        }

        transform(res: MetaImageFiles, options: AnyOptions & MetaImageLoadOptions): VolumeObject | VolumeData {
            const data = readMetaImage(res.buffer, res.data, {frame: options?.fieldIndex})
            return volumeLoadResult(data, volumeFilePath(options, res.url), options)
        }
    }, ['mha', 'mhd'], [], true)
}
