import {AnyOptions, IEventDispatcher} from 'ts-browser-helpers'
import {IObject3D} from '../core'
import {GLTFExporter2Options} from './export/GLTFExporter2'

export type BlobExt = Blob&{
    ext:string
    __buffer?: ArrayBufferLike
    /**
     * Set when a compressed export (`compress: true`, `GLTFDracoExportPlugin`) could not be compressed, e.g. a mesh too
     * large for the Draco encoder: the blob is then the uncompressed file, and this is the error message.
     */
    compressionError?: string
}

export interface IExportWriter {
    // parse(obj: any, options: AnyOptions): any;
    parseAsync(obj: any, options: AnyOptions): Promise<Blob>
}
export interface IExporter {
    extensions?: any[]
    ext: string[];
    ctor: (assetExporter: IAssetExporter, exporter: IExporter)=>IExportWriter|undefined;
}

export type ExportFileOptions = {
    /**
     * Extension to export to, default for object/scene = glb, default for viewerConfig = json, default for material = mat, otherwise determined by exporter
     */
    exportExt?: string,
    /**
     * Export and bundle the viewer config (scene settings).
     * only works for rootSceneModelRoot and supported only in GLTFExporter2 {@link GLTFExporter2Options.viewerConfig}
     * @default true
     */
    viewerConfig?: boolean,
    /**
     * Ask before the export of a model that may need more memory than the browser allows
     * ({@link AssetExporter.memoryBudget}, {@link AssetExporter.confirmLargeExport}). `false` skips the check.
     * @default true
     */
    memoryCheck?: boolean,

    [key: string]: any
} & GLTFExporter2Options

export interface IAssetExporter extends IEventDispatcher<'exportFile' | 'exporterCreate'>{
    getExporter(...ext: string[]): IExporter|undefined
    exportObject(obj?: IObject3D, options?: ExportFileOptions): Promise<BlobExt|undefined>
    // processors: ObjectProcessorMap<TAssetTypes>
}
