import {IViewerPluginSync} from '../../viewer'
import {SimpleEventDispatcher} from 'ts-browser-helpers'

/**
 * Loads the MeshOpt Decoder module from [meshoptimizer](https://github.com/zeux/meshoptimizer) library at runtime from a customisable cdn url.
 * The loaded module is set in window.MeshoptDecoder and then used by {@link GLTFLoader2} to decode files using [EXT_meshopt_compression](https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Vendor/EXT_meshopt_compression/README.md) extension
 *
 * The plugin name includes GLTF, but its not really GLTF specific, it can be used to decode any meshopt compressed files.
 */
export class GLTFMeshOptDecodePlugin extends SimpleEventDispatcher<'initialized'> implements IViewerPluginSync {
    declare ['constructor']: typeof GLTFMeshOptDecodePlugin
    public static readonly PluginType = 'GLTFMeshOptDecodePlugin'
    enabled = true
    toJSON: any = undefined

    constructor(initialize = true, public readonly rootNode = document.head) {
        super()
        // todo: check if compatible?
        if (initialize) this.initialize().catch(e => console.error(e))
    }

    get initialized() {
        return !!window.MeshoptDecoder
    }

    /**
     * Path to the meshopt decoder library, default uses unpkg cdn
     */
    static DECODER_URL = 'https://unpkg.com/meshoptimizer@0.20.0/meshopt_decoder.module.js'
    // static DECODER_URL = 'https://cdn.jsdelivr.net/gh/zeux/meshoptimizer@master/js/meshopt_decoder.module.js'

    protected _script?: HTMLScriptElement

    protected _initializing?: Promise<void> = undefined

    /**
     * Loads the decoder, once. GLTFLoader2 calls it when it loads a file with EXT_meshopt_compression, and waits for it.
     * Rejects when the decoder could not be loaded (the module from {@link DECODER_URL} failed, or the page's
     * Content-Security-Policy blocks the inline module script or WebAssembly, or the browser has no WebAssembly), and the
     * next call tries again.
     */
    async initialize() {
        if (this.initialized) return
        if (this._initializing) return await this._initializing
        const s = document.createElement('script')
        s.type = 'module'
        const ev = Math.random().toString(36).substring(7)
        s.innerHTML = `
import { MeshoptDecoder } from ${JSON.stringify(GLTFMeshOptDecodePlugin.DECODER_URL)};
window.MeshoptDecoder = MeshoptDecoder; // setting it before ready as GLTFLoader supports it.
// no WebAssembly at all: the decoder is {supported: false}, without ready
(MeshoptDecoder.supported === false ? Promise.reject() : MeshoptDecoder.ready).then(() => {
window.dispatchEvent(new CustomEvent('${ev}'))
}, () => {
window.dispatchEvent(new CustomEvent('${ev}', {detail: 'error'}))
});
`
        this._initializing = new Promise<void>((res, rej) => {
            const done = (e?: Event) => {
                if ((e as CustomEvent | undefined)?.detail === 'error') { // its WebAssembly could not start
                    delete window.MeshoptDecoder
                    fail()
                    return
                }
                window.removeEventListener(ev, done)
                s.removeEventListener('error', fail)
                s.removeEventListener('securitypolicyviolation', blocked)
                res()
            }
            const fail = () => {
                window.removeEventListener(ev, done)
                s.remove()
                if (this._script === s) this._script = undefined
                this._initializing = undefined
                rej(new Error('GLTFMeshOptDecodePlugin: could not load the meshopt decoder from ' + GLTFMeshOptDecodePlugin.DECODER_URL))
            }
            // a Content-Security-Policy without 'unsafe-inline' blocks the script. A report-only policy reports it, and runs it
            const blocked = (e: Event) => (e as SecurityPolicyViolationEvent).disposition !== 'report' && fail()
            window.addEventListener(ev, done)
            s.addEventListener('error', fail) // the module or the decoder could not be fetched
            s.addEventListener('securitypolicyviolation', blocked)
            this.rootNode.appendChild(s)
            this._script = s
        })
        await this._initializing
        this.dispatchEvent({type: 'initialized'})
    }

    dispose() {
        if (this._script) {
            this._script.remove()
            delete window.MeshoptDecoder
        }
        this._script = undefined
        this._initializing = undefined // initialize loads it again
    }

    onAdded(): void { return }
    onRemove(): void { return }
}

declare global{
    interface Window{
        MeshoptDecoder?: any
    }
}
