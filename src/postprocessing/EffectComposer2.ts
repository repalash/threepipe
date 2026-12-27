import {EffectComposer} from 'three/examples/jsm/postprocessing/EffectComposer.js'
import {ClearMaskPass, MaskPass} from 'three/examples/jsm/postprocessing/MaskPass.js'
import type {Pass} from 'three/examples/jsm/postprocessing/Pass.js'
import {WebGLRenderer, WebGLRenderTarget} from 'three'
import {ExtendedCopyPass} from './ExtendedCopyPass'

export class EffectComposer2 extends EffectComposer {

    copyPass2 = new ExtendedCopyPass()

    /**
     * The pass that is rendering, while {@link render} runs; undefined between renders. Lets a tool tell which pass a
     * draw belongs to (`PerfPanelPlugin` counts the draws of each pass this way).
     */
    currentPass: Pass | undefined = undefined

    constructor(renderer: WebGLRenderer, renderTarget: WebGLRenderTarget) {
        super(renderer, renderTarget)
    }

    setPixelRatio(pixelRatio: number, updateSize = true): void {
        const t = this.setSize
        if (!updateSize) this.setSize = ()=>{return}
        super.setPixelRatio(pixelRatio)
        if (!updateSize) this.setSize = t
    }

    /**
     * The render of three.js's `EffectComposer`, which also sets {@link currentPass} around each pass.
     */
    render(deltaTime?: number): void {
        if (deltaTime === undefined) deltaTime = this.clock.getDelta()
        const currentRenderTarget = this.renderer.getRenderTarget()
        let maskActive = false
        try {
            for (let i = 0, il = this.passes.length; i < il; i++) {
                const pass = this.passes[i]
                if (pass.enabled === false) continue
                pass.renderToScreen = this.renderToScreen && this.isLastEnabledPass(i)
                this.currentPass = pass
                pass.render(this.renderer, this.writeBuffer, this.readBuffer, deltaTime, maskActive)
                if (pass.needsSwap) {
                    if (maskActive) {
                        const context = this.renderer.getContext()
                        const stencil = this.renderer.state.buffers.stencil
                        stencil.setFunc(context.NOTEQUAL, 1, 0xffffffff)
                        this.copyPass.render(this.renderer, this.writeBuffer, this.readBuffer, deltaTime, false)
                        stencil.setFunc(context.EQUAL, 1, 0xffffffff)
                    }
                    this.swapBuffers()
                }
                if (pass instanceof MaskPass) maskActive = true
                else if (pass instanceof ClearMaskPass) maskActive = false
            }
        } finally {
            this.currentPass = undefined
        }
        this.renderer.setRenderTarget(currentRenderTarget)
    }

}
