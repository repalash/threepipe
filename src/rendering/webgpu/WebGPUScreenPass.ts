import {ColorSpace, SRGBColorSpace} from 'three'
import {Pass} from 'three/examples/jsm/postprocessing/Pass.js'
import type {IScreenPass, IScreenPassExtension} from '../../postprocessing'

/**
 * The screen pass of {@link WebGPURenderManager}, so that plugins can call `renderManager.screenPass` with either
 * renderer. Not built yet: WebGPURenderer writes the scene to the screen with its own tone mapping and output color
 * space, and an extension (tonemap, vignette, film grain...) is named once in a warning and not applied.
 */
export class WebGPUScreenPass extends Pass implements IScreenPass {
    readonly passId = 'screen'
    outputColorSpace: ColorSpace = SRGBColorSpace
    clipBackground = false

    private _warned = new WeakSet<IScreenPassExtension>()

    registerExtension(extension: IScreenPassExtension) {
        if (this._warned.has(extension)) return
        this._warned.add(extension)
        const name = (extension.constructor as {PluginType?: string}).PluginType ?? extension.uuid ?? 'extension' // a plugin is often its own extension
        console.warn(`WebGPURenderManager: screen pass extensions are not supported yet, "${name}" is not applied.`)
    }

    unregisterExtension(_extension: IScreenPassExtension) {
        return
    }

    setDirty() {
        return
    }

    render() {
        return
    }
}
