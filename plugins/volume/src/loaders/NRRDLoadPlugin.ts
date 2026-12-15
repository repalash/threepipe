import {AnyOptions, BaseImporterPlugin, ILoader, Importer} from 'threepipe'
import {NRRDLoader} from 'three/examples/jsm/loaders/NRRDLoader.js'
import type {Volume} from 'three/examples/jsm/misc/Volume.js'
import {VolumeData} from '../VolumeData'
import type {VolumeObject} from '../VolumeObject'
import {VolumePlugin} from '../VolumePlugin'
import {volumeFilePath, volumeLoadResult, VolumeLoadOptions} from './common'

/**
 * Options of `viewer.load` for `.nrrd` files, see {@link VolumeLoadOptions}.
 */
export type NRRDLoadOptions = VolumeLoadOptions

/**
 * Loads `.nrrd` files (`.nhdr` with a separate data file is not supported by the three.js loader yet) with the three.js
 * `NRRDLoader`, as a {@link VolumeObject}.
 *
 * ```ts
 * const viewer = new ThreeViewer({canvas, plugins: [NRRDLoadPlugin]})
 * const volume = await viewer.load<VolumeObject>('https://example.com/scan.nrrd')
 * ```
 *
 * @category Plugins
 */
export class NRRDLoadPlugin extends BaseImporterPlugin {
    public static readonly PluginType = 'NRRDLoadPlugin'
    dependencies = [VolumePlugin]

    protected _importer = new Importer(class extends NRRDLoader implements ILoader {
        transform(res: Volume, options: AnyOptions & NRRDLoadOptions): VolumeObject | VolumeData {
            const data = VolumeData.fromVolume(res)
            // the url of this load (the loader is shared by loads that can run at the same time)
            return volumeLoadResult(data, volumeFilePath(options, (res as any).__url), options)
        }

        load(url: string, onLoad: (data: Volume) => void, onProgress?: (event: ProgressEvent) => void, onError?: (err: unknown) => void): void {
            super.load(url, (volume) => {
                (volume as any).__url = url
                onLoad(volume)
            }, onProgress, onError)
        }
    }, ['nrrd'], ['application/x-nrrd'], true)
}
