import {
    AViewerPluginSync,
    DataTexture,
    FloatType,
    getTextureDataType,
    HalfFloatType,
    IImporter,
    ILoader,
    Importer,
    LinearFilter,
    LinearSRGBColorSpace,
    Loader,
    RGBAFormat,
    ThreeViewer,
} from 'threepipe'
import {compactEnvMapHint, decodeCompactEnvMap, findCompactEnvMap} from './compactEnvMap'

/**
 * Loads an EXR environment map from the compact copy in its header: 25 to 500 kB for most 2k maps, in place of 3 to 10 MB.
 *
 * Only for a URL with the hint `?ijhdr=<bytes>`, as the Poly Haven files with the variant `ijhdr` in the threepipe asset
 * catalog have. Any other EXR, and a map whose compact copy can't be used, loads whole with threepipe's own EXR loader.
 * @category Plugins
 */
export class CompactEnvMapLoadPlugin extends AViewerPluginSync {
    public static readonly PluginType = 'CompactEnvMapLoadPlugin'
    enabled = true
    toJSON: any = null // nothing to save

    /** Called when a map with the hint loads whole instead, with the reason. */
    onFallback?: (url: string, error: unknown) => void

    private _replaced?: IImporter
    private _importer?: Importer

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        const importer = viewer.assetManager.importer
        const exr = importer.importers.find(i => (typeof i.ext === 'function' ? i.ext() : i.ext).includes('exr'))
        if (!exr) throw new Error('CompactEnvMapLoadPlugin: the viewer has no EXR importer')
        const type = getTextureDataType(viewer.renderManager.renderer)
        // eslint-disable-next-line @typescript-eslint/no-this-alias
        const plugin = this
        class CompactEXRLoader extends Loader {
            whole?: ILoader

            async loadAsync(url: string, onProgress?: (e: ProgressEvent) => void): Promise<any> {
                const bytes = !plugin.isDisabled() && (type === HalfFloatType || type === FloatType) ? compactEnvMapHint(url) : 0
                if (bytes) {
                    try {
                        return await this._loadCompact(url, bytes, type === HalfFloatType)
                    } catch (e) {
                        plugin.onFallback?.(url, e)
                    }
                }
                this.whole ??= exr!.ctor(importer)
                if (!this.whole) throw new Error('CompactEnvMapLoadPlugin: no EXR loader')
                this.whole.setPath(this.path).setRequestHeader(this.requestHeader).setWithCredentials(this.withCredentials).setCrossOrigin(this.crossOrigin)
                return this.whole.loadAsync(url, onProgress)
            }

            load(url: string, onLoad: (t: any) => void, onProgress?: (e: ProgressEvent) => void, onError?: (e: unknown) => void) {
                this.loadAsync(url, onProgress).then(onLoad, onError)
            }

            dispose() {
                (this.whole as any)?.dispose?.()
                this.whole = undefined
            }

            private async _loadCompact(url: string, bytes: number, half: boolean) {
                this.manager.itemStart(url)
                try {
                    const response = await fetch(this.manager.resolveURL((this.path || '') + url), {
                        headers: {...this.requestHeader, ['Range']: `bytes=0-${bytes - 1}`},
                        credentials: this.withCredentials ? 'include' : 'same-origin',
                    })
                    if (!response.ok) throw new Error(`HTTP ${response.status}`)
                    // a server without range requests answers 200 with the whole file, which has the copy too
                    const copy = findCompactEnvMap(await response.arrayBuffer())
                    if (!copy) throw new Error('no compact copy in the file')
                    const {width, height, data} = await decodeCompactEnvMap(copy, half)
                    // as EXRLoader's
                    const texture = new DataTexture(data, width, height, RGBAFormat, type)
                    texture.colorSpace = LinearSRGBColorSpace
                    texture.minFilter = LinearFilter
                    texture.magFilter = LinearFilter
                    texture.generateMipmaps = false
                    texture.flipY = false
                    texture.needsUpdate = true
                    return texture
                } finally {
                    this.manager.itemEnd(url)
                }
            }
        }
        this._replaced = exr
        this._importer = new Importer(CompactEXRLoader as any, exr.ext, exr.mime, exr.root)
        // in place of the other one, not next to it: the importer keeps one loader for an extension
        importer.removeImporter(exr)
        importer.addImporter(this._importer)
    }

    onRemove(viewer: ThreeViewer) {
        const importer = viewer.assetManager.importer
        if (this._importer) importer.removeImporter(this._importer)
        if (this._replaced) importer.addImporter(this._replaced)
        this._importer = undefined
        this._replaced = undefined
        super.onRemove(viewer)
    }
}
