import {expect, test} from 'vitest'
import {PerspectiveCamera} from 'three'
import {BasicSVGRendererPlugin} from '../../plugins/svg-renderer/src/BasicSVGRendererPlugin'

// the SVG renderer builds its <svg> on construction: an element with what it calls (the test setup's has no attributes)
const fakeElement = (): any => ({
    style: {}, childNodes: [], attributes: {} as Record<string, string>,
    setAttribute(k: string, v: string) { this.attributes[k] = v },
    removeAttribute(k: string) { delete this.attributes[k] },
    appendChild(c: any) { this.childNodes.push(c); return c },
    removeChild(c: any) { this.childNodes.splice(this.childNodes.indexOf(c), 1); return c },
    addEventListener: () => {}, removeEventListener: () => {},
})
;(globalThis as any).document.createElementNS = () => fakeElement()

test('BasicSVGRendererPlugin.render right after a scene change uses the near/far planes for it (the scene bounds are flushed first)', () => {
    const camera = new PerspectiveCamera(50, 2, 0.1, 20)
    // RootScene.flushSceneBounds: a far plane refit waiting for the next frame, applied by the flush
    const scene = {mainCamera: camera, pendingFar: 500 as number | null, flushSceneBounds() {
        if (this.pendingFar === null) return false
        camera.far = this.pendingFar
        this.pendingFar = null
        return true
    }}
    const viewer: any = {canvas: {clientWidth: 200, clientHeight: 100}, scene, addEventListener: () => {}, removeEventListener: () => {}}
    // not added to a container: the svg element is not placed
    const plugin = new BasicSVGRendererPlugin(true, false)
    plugin.onAdded(viewer)
    let farAtRender = 0
    plugin.renderer.render = (_s: any, cam: any) => { farAtRender = cam.far }
    plugin.render()
    expect(farAtRender).toBe(500)
})
