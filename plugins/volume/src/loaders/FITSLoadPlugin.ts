import {AnyOptions, BaseImporterPlugin, FileLoader, ILoader, Importer} from 'threepipe'
import type {VolumeData} from '../VolumeData'
import type {VolumeObject} from '../VolumeObject'
import {VolumePlugin} from '../VolumePlugin'
import {volumeFilePath, volumeLoadResult, VolumeLoadOptions} from './common'
import {readFits} from './fits'

/**
 * Options of `viewer.load` for FITS files, see {@link VolumeLoadOptions}. `fieldIndex` picks the volume of a file
 * with more than three axes (a Stokes parameter, a time).
 */
export interface FITSLoadOptions extends VolumeLoadOptions {
    /**
     * The HDU to read, by its index, unless {@link fieldName} names one. Default: the first with an image.
     */
    fitsHdu?: number
}

/**
 * Loads FITS images and cubes (`.fits`, `.fit`, `.fts`, also gzip compressed), the format of astronomy: spectral
 * cubes from radio telescopes, image stacks, simulations. The values are scaled by BSCALE and BZERO; undefined values
 * (BLANK, NaN) become empty. Data with a large dynamic range often looks best with `material.valueScale = 'asinh'` or
 * `'log'`. The header is on the data as `fitsHeader`. Tile-compressed files (`.fz`) are not supported yet.
 *
 * @category Plugins
 */
export class FITSLoadPlugin extends BaseImporterPlugin {
    public static readonly PluginType = 'FITSLoadPlugin'
    dependencies = [VolumePlugin]

    protected _importer = new Importer(class extends FileLoader implements ILoader {
        constructor(...args: ConstructorParameters<typeof FileLoader>) {
            super(...args)
            this.setResponseType('arraybuffer')
        }

        load(url: string, onLoad: (data: any) => void, onProgress?: (event: ProgressEvent) => void, onError?: (err: unknown) => void) {
            return super.load(url, (buffer) => {
                (buffer as any).__url = url
                onLoad(buffer)
            }, onProgress, onError)
        }

        transform(res: ArrayBuffer, options: AnyOptions & FITSLoadOptions): VolumeObject | VolumeData {
            // a field name (the HDU a saved volume reloads) wins over fitsHdu, which can be left from an earlier load
            const data = readFits(res, {frame: options?.fieldIndex, hdu: options?.fieldName ? undefined : options?.fitsHdu, fieldName: options?.fieldName})
            const out = volumeLoadResult(data, volumeFilePath(options, (res as any).__url), options)
            const name = data.fitsHeader.get('OBJECT')
            if ((out as any).isVolumeObject && typeof name === 'string' && name.trim()) (out as VolumeObject).name = name.trim()
            return out
        }
    }, ['fits', 'fit', 'fts', 'fits.gz', 'fit.gz'], ['application/fits', 'image/fits'], true)
}
