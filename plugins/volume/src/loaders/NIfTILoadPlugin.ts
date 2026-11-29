import {AnyOptions, BaseImporterPlugin, FileLoader, ILoader, Importer} from 'threepipe'
import type {VolumeData} from '../VolumeData'
import type {VolumeObject} from '../VolumeObject'
import {VolumePlugin} from '../VolumePlugin'
import {volumeFilePath, volumeLoadResult, VolumeLoadOptions} from './common'
import {readNifti} from './nifti'

/**
 * Options of `viewer.load` for NIfTI files, see {@link VolumeLoadOptions}. `fieldIndex` picks the frame of a 4D file.
 */
export type NIfTILoadOptions = VolumeLoadOptions

/**
 * Loads NIfTI-1 and NIfTI-2 images (`.nii`, `.nii.gz`, the format of brain MRI and most research scans) as a
 * {@link VolumeObject}, standing in its patient space (see {@link VolumeObject.orientation}). The values are scaled by
 * the file's slope and intercept; a file with the label intent loads as a label map. `.hdr`/`.img` pairs are not
 * supported.
 *
 * ```ts
 * const viewer = new ThreeViewer({canvas, plugins: [NIfTILoadPlugin]})
 * const volume = await viewer.load<VolumeObject>('https://example.com/brain.nii.gz')
 * ```
 *
 * @category Plugins
 */
export class NIfTILoadPlugin extends BaseImporterPlugin {
    public static readonly PluginType = 'NIfTILoadPlugin'
    dependencies = [VolumePlugin]

    protected _importer = new Importer(class extends FileLoader implements ILoader {
        constructor(...args: ConstructorParameters<typeof FileLoader>) {
            super(...args)
            this.setResponseType('arraybuffer')
        }

        load(url: string, onLoad: (data: ArrayBuffer) => void, onProgress?: (event: ProgressEvent) => void, onError?: (err: unknown) => void) {
            return super.load(url, (buffer) => {
                // the url of this load (the loader is shared by loads that can run at the same time)
                (buffer as any).__url = url
                onLoad(buffer as ArrayBuffer)
            }, onProgress, onError)
        }

        transform(res: ArrayBuffer, options: AnyOptions & NIfTILoadOptions): VolumeObject | VolumeData {
            const data = readNifti(res, {frame: options?.fieldIndex})
            return volumeLoadResult(data, volumeFilePath(options, (res as any).__url), options)
        }
    }, ['nii', 'nii.gz'], [], true)
}
