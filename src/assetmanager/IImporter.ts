import type {IFile} from './IAsset'
import {Loader} from 'three'
import {IAssetImporter} from './IAssetImporter'
import {IDisposable, ValOrFunc} from 'ts-browser-helpers'
import {ImportAddOptions} from './AssetManager'

export interface ILoader<T = any, T2 = T> extends Loader, Partial<IDisposable> {
    importOptions?: ImportAddOptions
    loadAsync(url: string, onProgress?: (event: ProgressEvent) => void): Promise<any>;
    /**
     * Transform after load, like convert geometry to mesh, etc. for reference see {@link DRACOLoader2} or {@link PLYLoadPlugin}
     * @param res - result of load
     * @param options
     */
    transform?(res: T, options: ImportAddOptions): T2|Promise<T2>
    /**
     * Load a group of files as one asset (see {@link IImporter.group}), instead of {@link loadAsync} on one url. The
     * result goes through {@link transform} as a loaded file does.
     * @param files - the files of the group, by path
     * @param onProgress
     */
    loadGroupAsync?(files: Map<string, IFile>, onProgress?: (event: ProgressEvent) => void): Promise<any>
}

/**
 * Files that load together as one asset, from {@link IImporter.group}.
 */
export interface IFileGroup {
    /**
     * Path of the asset (its name in the result of `importFiles`, and in the import events). Usually the path of one of
     * its files, or a folder.
     */
    path: string
    /**
     * Paths of the files of the group, keys of the map given to {@link IImporter.group}.
     */
    files: string[]
}
export interface IImporter {
    ext: ValOrFunc<string[]>;
    mime: string[];
    root: boolean;
    extensions?: any[]; // extra plugins/extensions for this importer, like for gltf loader.
    ctor: (assetImporter: IAssetImporter)=>ILoader|undefined;
    /**
     * Claim files that load together as one asset (a DICOM series, a stack of TIFF slices, an image and its header)
     * when several files are imported at once (`importFiles`: a dropped folder, the files of a zip). Files without an
     * extension are offered too. Each group is loaded with the {@link ILoader.loadGroupAsync} of this importer's loader;
     * the files it claims are not loaded on their own. Optional; called before the files are loaded one by one.
     * @param files - the files not claimed by an earlier importer, by path
     */
    group?(files: Map<string, IFile>): IFileGroup[] | Promise<IFileGroup[]>
}
