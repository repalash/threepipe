import {expect, test} from '@playwright/test'

// The G-buffer pass draws an object with a GBufferMaterial: the material extensions of the object's material read its
// settings from `sourceMaterial`. A plane clipped in a circle at the centre (FragmentClippingExtensionPlugin) leaves
// the centre of the G-buffer empty, as in the render. In the fragment-clipping example page (its own script is not run).

test('gbuffer-extensions source material', async({page}) => {
    await page.route(/examples\/fragment-clipping-extension-plugin\/script\.js/, r => r.fulfill({body: '', contentType: 'application/javascript'}))
    await page.goto('examples/fragment-clipping-extension-plugin/')
    const res = await page.evaluate(async() => {
        // eval: the module specifiers are resolved by the import map of the page, not by the test transpiler
        const tp: typeof import('threepipe') = await (0, eval)('import("threepipe")')
        const canvas = document.getElementById('mcanvas') as HTMLCanvasElement
        canvas.style.width = canvas.style.height = '64px'
        const viewer = new tp.ThreeViewer({canvas, msaa: false, rgbm: false, renderScale: 1, plugins: [tp.GBufferPlugin, tp.FragmentClippingExtensionPlugin]})
        const gbuffer = viewer.getPlugin(tp.GBufferPlugin)!
        const camera = viewer.scene.mainCamera
        camera.position.set(0, 0, 3)
        camera.target.set(0, 0, 0)
        camera.setDirty()
        // fills the view
        const clipped = new tp.PhysicalMaterial()
        const plane = new tp.Mesh(new tp.PlaneGeometry(8, 8), clipped)
        viewer.scene.addObject(plane)
        tp.FragmentClippingExtensionPlugin.AddFragmentClipping(clipped, {clipPosition: new tp.Vector4(0.5, 0.5, 0, 0), clipParams: new tp.Vector4(0.2, 0, 0, 1)})
        const frame = async() => {
            viewer.setDirty()
            await viewer.doOnce('postFrame')
            await viewer.doOnce('postFrame')
        }
        const read = () => {
            const target = gbuffer.target!
            const buf = new Uint8Array(4)
            const px = (x: number, y: number) => {
                viewer.renderManager.webglRenderer.readRenderTargetPixels(target as any, x, y, 1, 1, buf)
                return Array.from(buf)
            }
            return {centre: px(target.width / 2, target.height / 2), corner: px(2, 2)}
        }
        await frame()
        const withClip = read()
        // the same plane without clipping: the centre has the plane
        clipped.userData._fragmentClippingExt!.clipEnabled = false
        clipped.setDirty()
        await frame()
        const noClip = read()
        const type = (Array.isArray(gbuffer.target!.texture) ? gbuffer.target!.texture[0] : gbuffer.target!.texture).type
        return {withClip, noClip, unsignedByte: type === tp.UnsignedByteType}
    })
    expect(res.unsignedByte).toBe(true)
    // the plane in the corner, in both
    expect(res.withClip.corner).toEqual(res.noClip.corner)
    expect(res.noClip.centre).toEqual(res.noClip.corner)
    // the centre is cut: the clear value of the G-buffer, not the plane
    expect(res.withClip.centre).not.toEqual(res.withClip.corner)
    expect(res.withClip.centre).toEqual([255, 255, 255, 255])
})
