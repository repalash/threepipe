import {expect, test} from '@playwright/test'

// The light map of SkinPlugin on a sphere, in the page of its example (whose own script is not run).
test('SkinPlugin light map', async({page}) => {
    await page.route(/examples\/skin-plugin\/script\.js/, r => r.fulfill({body: '', contentType: 'application/javascript'}))
    const errors: string[] = []
    page.on('console', m => m.type() === 'error' && /shader|GLSL|THREE/i.test(m.text()) && errors.push(m.text()))
    await page.goto('examples/skin-plugin/')
    const result = await page.evaluate(async() => {
        const tp = await import('threepipe' as any), {SkinPlugin} = await import('@threepipe/plugin-human' as any)
        const viewer = new tp.ThreeViewer({canvas: document.getElementById('mcanvas'), renderScale: 1, plugins: [new SkinPlugin(256)]})
        const material = new tp.PhysicalMaterial({color: 0xffffff, roughness: 0.5})
        const sphere = new tp.Mesh2(new tp.SphereGeometry(1, 64, 48), material)
        viewer.scene.addObject(sphere)
        const area = new tp.RectAreaLight2(0xffffff, 6, 2, 2), sun = new tp.DirectionalLight2(0xffffff, 1)
        for (const [light, x] of [[area, -2], [sun, 3]]) {
            light.position.set(x, 1, 2)
            light.lookAt(0, 0, 0)
            viewer.scene.addObject(light)
        }
        SkinPlugin.EnableSkin(material, {realSize: 200})
        const plugin = viewer.getPlugin('SkinPlugin')
        const frames = async(n: number, dirty = () => viewer.setDirty()) => {
            for (let i = 0; i < n; i++) {
                dirty()
                await new Promise(r => viewer.addEventListener('postFrame', function f() {
                    viewer.removeEventListener('postFrame', f)
                    r(0)
                }))
            }
        }
        await frames(4)
        const map = [...plugin.pass.maps.values()][0]
        const data = new Uint16Array(256 * 256 * 4)
        viewer.renderManager.webglRenderer.readRenderTargetPixels(map.blurred, 0, 0, 256, 256, data)
        const at = (x: number, y: number) => tp.DataUtils.fromHalfFloat(data[4 * (256 * y + x)])
        // away from the poles, where the UVs of a sphere pinch, and from the edge of its UVs
        let jump = 0, max = 0, bad = 0
        for (let y = 40; y < 216; y++) for (let x = 9; x < 248; x++) {
            const v = at(x, y)
            if (!Number.isFinite(v)) bad++
            max = Math.max(max, v)
            jump = Math.max(jump, Math.abs(v - at(x - 1, y)))
        }
        const drawn = plugin.pass.drawn
        await frames(5, () => {
            viewer.scene.mainCamera.position.x += 0.1
            viewer.scene.mainCamera.setDirty()
        })
        const camera = plugin.pass.drawn - drawn
        sun.position.x = 1
        sun.setDirty()
        await frames(2)
        const light = plugin.pass.drawn - drawn - camera
        return {bad, max, jump: jump / max, camera, light}
    })
    expect(errors).toEqual([])
    expect(result.bad).toBe(0)
    expect(result.max).toBeGreaterThan(0.1)
    // smooth: an area light with a view along the normal gave patches of garbage (0 / 0 in LTC_Evaluate)
    expect(result.jump).toBeLessThan(0.05)
    expect(result.camera).toBe(0)
    expect(result.light).toBeGreaterThan(0)
})
