import type {AnyOptions} from 'threepipe'
import type {VolumeData} from '../VolumeData'
import {VolumeObject} from '../VolumeObject'

/**
 * Options of `viewer.load` for volume files, besides the usual import options.
 */
export interface VolumeLoadOptions {
    /**
     * Return the {@link VolumeData} instead of a {@link VolumeObject}. Default false.
     */
    volumeDataOnly?: boolean
    /**
     * Treat the file as a label map (segmentation, {@link VolumeData.labelMap}): the volume shows each label with its
     * own look ({@link VolumeMaterial.labelField}). Default false; files that say they hold labels (a NIfTI with the
     * label intent, a 3D Slicer `.seg.nrrd`) are label maps anyway.
     */
    segmentation?: boolean
    /**
     * The grid to read from a file with several (the frame of a 4D NIfTI). Default 0.
     */
    fieldIndex?: number
    /**
     * The named grid to read from a file with several ({@link VolumeData.fieldName}, as USD `fieldName`): the HDU
     * of a FITS file. A saved volume reloads its fields with it. Default: the file's first.
     */
    fieldName?: string
    /**
     * Read the file as a volume also when it could be an image (a single-page TIFF). A saved volume reloads its
     * fields with it. Default false.
     */
    asVolume?: boolean
}

/**
 * The url a load came from, kept on the data to save the volume as a link to its file (not for blob and data urls).
 */
export function volumeFilePath(options: AnyOptions | undefined, url?: string) {
    const path = typeof options?.rootPath === 'string' ? options.rootPath : url ?? ''
    return path && !path.startsWith('blob:') && !path.startsWith('data:') ? path : ''
}

/**
 * What a volume loader returns: the data, or a {@link VolumeObject} named after the file.
 */
export function volumeLoadResult(data: VolumeData, path: string, options?: AnyOptions & VolumeLoadOptions): VolumeObject | VolumeData {
    if (path) data.filePath = path
    if (options?.segmentation) data.labelMap = true
    if (options?.volumeDataOnly) return data
    const object = new VolumeObject(data)
    if (data.labelMap) {
        // a label map alone: each label with its own look (from the file when it gives them)
        object.material.labelField = data.name
        if (data.labelLooks) object.material.labels.setAll(data.labelLooks)
    } else if (!data.interpolate) object.material.interpolate = false
    const name = path ? path.split('/').pop()?.split('?')[0] : ''
    if (name) object.name = name
    return object
}
