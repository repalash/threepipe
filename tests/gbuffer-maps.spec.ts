import {expect, test} from '@playwright/test'

// The G-buffer normal (GBufferPlugin) has the normal map and the bump map of the material, as the render: a plane facing
// the camera with a tilted normal map, or a bump map that rises to the right, writes another normal than the plain plane,
// and the same depth. Through the viewer's own G-buffer pass, in the fragment-clipping example page (its script blanked).

test('gbuffer normal and bump maps', async({page}) => {
    await page.route(/examples\/fragment-clipping-extension-plugin\/script\.js/, r => r.fulfill({body: '', contentType: 'application/javascript'}))
    await page.goto('examples/fragment-clipping-extension-plugin/')
    const res = await page.evaluate(async() => {
        // eval: the module specifiers are resolved by the import map of the page, not by the test transpiler
        const tp: typeof import('threepipe') = await (0, eval)('import("threepipe")')
        const canvas = document.getElementById('mcanvas') as HTMLCanvasElement
        canvas.style.width = canvas.style.height = '64px'
        const viewer = new tp.ThreeViewer({canvas, msaa: false, rgbm: false, renderScale: 1, plugins: [tp.GBufferPlugin]})
        const gbuffer = viewer.getPlugin(tp.GBufferPlugin)!
        let shaderError = ''
        const renderer = viewer.renderManager.webglRenderer
        renderer.debug.checkShaderErrors = true
        renderer.debug.onShaderError = (gl, program, vs, fs) => {
            shaderError += (gl.getShaderInfoLog(fs) || '') + (gl.getShaderInfoLog(vs) || '') + (gl.getProgramInfoLog(program) || '')
        }
        const camera = viewer.scene.mainCamera
        camera.position.set(0, 0, 3)
        camera.target.set(0, 0, 0)
        camera.setDirty()
        // a 4 x 4 texture of one colour per column (left to right)
        // linear: a bump map's slope is the difference between texels (a DataTexture is nearest by default)
        const texture = (columns: number[][]) => {
            const data = new Uint8Array(4 * 4 * 4)
            for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) data.set([...columns[x], 255], (y * 4 + x) * 4)
            const t = new tp.DataTexture(data, 4, 4)
            t.magFilter = tp.LinearFilter
            t.minFilter = tp.LinearFilter
            t.needsUpdate = true
            return t
        }
        const tilted = [255, 128, 140] // tangent space (1, 0, 0.1)
        const plane = new tp.Mesh(new tp.PlaneGeometry(8, 8), new tp.PhysicalMaterial())
        viewer.scene.addObject(plane)
        const read = async(material: any) => {
            plane.material = material
            for (let i = 0; i < 2; i++) {
                viewer.setDirty()
                await viewer.doOnce('postFrame')
            }
            const target = gbuffer.target!
            const px = new Uint8Array(4)
            renderer.readRenderTargetPixels(target as any, target.width / 2, target.height / 2, 1, 1, px)
            return Array.from(px)
        }
        const flat = await read(new tp.PhysicalMaterial())
        const normal = await read(new tp.PhysicalMaterial({normalMap: texture([tilted, tilted, tilted, tilted])}))
        const bump = await read(new tp.PhysicalMaterial({bumpMap: texture([[0, 0, 0], [85, 85, 85], [170, 170, 170], [255, 255, 255]]), bumpScale: 60}))
        return {shaderError, flat, normal, bump}
    })
    console.log('gbuffer normal and bump maps', JSON.stringify(res))
    expect(res.shaderError).toBe('')
    expect(res.flat).not.toEqual([255, 255, 255, 255])
    const differs = (a: number[], b: number[]) => Math.abs(a[2] - b[2]) + Math.abs(a[3] - b[3])
    // the depth (.xy) is the plane's, the normal (.zw) is turned by the map
    expect(res.normal.slice(0, 2)).toEqual(res.flat.slice(0, 2))
    expect(differs(res.normal, res.flat)).toBeGreaterThan(20)
    expect(res.bump.slice(0, 2)).toEqual(res.flat.slice(0, 2))
    expect(differs(res.bump, res.flat)).toBeGreaterThan(5)
})
