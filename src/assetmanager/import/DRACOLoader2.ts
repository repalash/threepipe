import {DRACOLoader} from 'three/examples/jsm/loaders/DRACOLoader.js'
import {BufferGeometry, Color, LoadingManager, Mesh} from 'three'
import {AnyOptions} from 'ts-browser-helpers'
import {ILoader} from '../IImporter'
import {PhysicalMaterial} from '../../core'

export class DRACOLoader2 extends DRACOLoader implements ILoader<BufferGeometry, Mesh|undefined> {
    public encoderPending: Promise<any>|null = null
    public decoderModulePending: Promise<any>|null = null
    /**
     * Encoder config (used for export). `type: 'wasm'` (default) uses the WebAssembly encoder
     * (`draco_encoder_wrapper.js` and `draco_encoder.wasm` from {@link DRACOLoader2.DRACO_LIBRARY_PATH}, which google/draco's
     * javascript folder has): about twice as fast as the JS encoder, and it compresses larger meshes. When it cannot be
     * loaded (no WebAssembly, or a library path without these files), the JS encoder (`draco_encoder.js`) is used.
     * `type: 'js'` uses only the JS encoder.
     */
    public encoderConfig: any = {type: 'wasm'}
    readonly isDRACOLoader2 = true

    /**
     * Path to the draco decoder/encoder libraries, default uses jsdelivr CDN
     * You may want to set this to your own path or use {@link DRACOLoader2.SetDecoderJsString}
     * to bundle the draco decoder js file with your app source
     * @default 'https://cdn.jsdelivr.net/gh/google/draco@1.5.6/javascript/'
     */
    public static DRACO_LIBRARY_PATH = 'https://cdn.jsdelivr.net/gh/google/draco@1.5.6/javascript/' // https://github.com/google/draco
    // public static DRACO_LIBRARY_PATH = 'https://www.gstatic.com/draco/versioned/decoders/1.4.1/'
    // public static DRACO_LIBRARY_PATH = 'https://threejs.org/examples/jsm/libs/draco/'

    constructor(manager?: LoadingManager) {
        super(manager)
        this.setDecoderPath(DRACOLoader2.DRACO_LIBRARY_PATH)
    }

    transform(res: BufferGeometry, _: AnyOptions): Mesh|undefined {
        if (!res.attributes?.normal) res.computeVertexNormals()
        // todo set mesh name from options/path
        return res ? new Mesh(res, new PhysicalMaterial({color: new Color(1, 1, 1)})) : undefined
    }

    preload(decoder = true, encoder = false): DRACOLoader {
        if (decoder) super.preload()
        if (encoder) this.initEncoder()
        return this
    }

    /**
     * Loads the encoder module (used for export), see {@link encoderConfig}.
     * Call {@link resetEncoder} after the encoder failed: a module that aborted (e.g. out of memory for a very large
     * mesh) cannot encode again.
     */
    public async initEncoder() {

        if (this.encoderPending) return this.encoderPending

        const useWasm = typeof WebAssembly === 'object' && this.encoderConfig.type !== 'js'

        this.encoderPending = useWasm ?
            this._initEncoderModule(true).catch(async(e) => {
                console.warn('DRACOLoader2: unable to load the WebAssembly encoder, using the JS encoder', e)
                return this._initEncoderModule(false)
            }) :
            this._initEncoderModule(false)

        return this.encoderPending

    }

    /**
     * Drops the loaded encoder module, so the next {@link initEncoder} creates a new one.
     */
    public resetEncoder() {
        this.encoderPending = null
    }

    private async _initEncoderModule(wasm: boolean) {
        // the encoder has its own wrapper: draco_wasm_wrapper.js is the decoder's
        const libraries = await Promise.all(wasm ? [
            this._loadLibrary('draco_encoder_wrapper.js', 'text'),
            this._loadLibrary('draco_encoder.wasm', 'arraybuffer'),
        ] : [this._loadLibrary('draco_encoder.js', 'text')])
        const eval2 = eval
        const factory = eval2(libraries[0] + '\nDracoEncoderModule;')
        if (typeof factory !== 'function') throw new Error('DRACOLoader2: unable to find DracoEncoderModule')
        const config = {...this.encoderConfig}
        if (wasm) config.wasmBinary = libraries[1]
        return new Promise((resolve, reject) => {
            // the factory returns a promise, which rejects when the module cannot be created (onModuleLoaded is not called then)
            const ret = factory({...config, onModuleLoaded: resolve})
            if (ret && typeof ret.catch === 'function') ret.catch(reject)
        })
    }

    public async initDecoder() {
        if (this.decoderModulePending) return this.decoderModulePending
        this.decoderModulePending = (async() => {
            await (this as any)._initDecoder()
            const jsContent = await fetch((this as any).workerSourceURL).then(async response => response.text()).then(text => {
                const i = text.indexOf('/* worker */')
                if (i < 1) throw new Error('unable to load decoder module')
                return text.substring(0, i - 1)
            })
            const eval2 = eval
            const factory = eval2(jsContent + '\nDracoDecoderModule;')
            if (typeof factory !== 'function') throw new Error('DRACOLoader2: unable to find DracoDecoderModule')
            return new Promise((resolve) => {
                factory({...(this as any).decoderConfig, onModuleLoaded: resolve})
            })
        })()
        return this.decoderModulePending
    }

    /**
     * This is a hack to allow bundling the draco decoder js file with your app source
     * See {@link DRACOLoader2.SetDecoderJsString} for example
     */
    static LibraryValueMap: Record<string, any> = {}

    // eslint-disable-next-line @typescript-eslint/naming-convention
    async _loadLibrary(url: string, responseType: string): Promise<any> {
        if (DRACOLoader2.LibraryValueMap[url]) return DRACOLoader2.LibraryValueMap[url]
        return DRACOLoader2.LibraryValueMap[url] = await super._loadLibrary(url, responseType)
    }

    /**
     * Set the decoder js string (JS-only build)
     * Sample for how to set LibraryValueMap
     * This is useful for bundling the draco decoder js file with your app source
     *
     * If you bundle only the JS build (no wasm), also call `dracoLoader.setDecoderConfig({type: 'js'})`
     * on the instance (or the wasm fetch will be attempted and fail). Alternatively use
     * {@link DRACOLoader2.SetDecoderWasmBinary} to bundle the wasm build instead.
     * @example
     * First put the draco_decoder.js file in your src folder, then import it in js/ts as a string
     * ```js
     * import draco_decoder from './libs/draco_decoder.1.5.6.js?raw' // vite will load this as a string
     * // console.log(draco_decoder) // this should be a string with js content
     * DRACOLoader2.SetDecoderJsString(draco_decoder)
     * ```
     * @param jsString - the contents of draco_decoder.js file
     */
    static SetDecoderJsString(jsString: string) {
        this.LibraryValueMap['draco_decoder.js'] = jsString
    }

    /**
     * Set the decoder wasm wrapper js + wasm binary (WASM build)
     * This is useful for bundling the draco wasm decoder with your app source instead of fetching from CDN.
     * @example
     * ```js
     * import draco_wasm_wrapper from './libs/draco_wasm_wrapper.1.5.6.js?raw'
     * import draco_decoder_wasm from './libs/draco_decoder.1.5.6.wasm?arraybuffer' // or any loader that returns ArrayBuffer
     * DRACOLoader2.SetDecoderWasmBinary(draco_wasm_wrapper, draco_decoder_wasm)
     * ```
     * @param wrapperJs - the contents of draco_wasm_wrapper.js file (string)
     * @param wasmBinary - the contents of draco_decoder.wasm file (ArrayBuffer)
     */
    static SetDecoderWasmBinary(wrapperJs: string, wasmBinary: ArrayBuffer) {
        this.LibraryValueMap['draco_wasm_wrapper.js'] = wrapperJs
        this.LibraryValueMap['draco_decoder.wasm'] = wasmBinary
    }

}
