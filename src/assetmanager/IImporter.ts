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
     * Its results are made, not read from the file at the URL (a generator module's object, texture or material): the
     * importer keeps no `rootPath` for them, so they are saved with their own data and not as a reference to that URL
     * (a texture's would be written as its image). Default false.
     */
    noRootPath?: boolean
}
export interface IImporter {
    ext: ValOrFunc<string[]>;
    mime: string[];
    root: boolean;
    extensions?: any[]; // extra plugins/extensions for this importer, like for gltf loader.
    ctor: (assetImporter: IAssetImporter)=>ILoader|undefined;
}
