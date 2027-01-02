import {expect, test} from '@playwright/test'

// A lamp of 100 cd, 2 m above a rough grey floor (WebGLPathTracer2): the floor must be as bright as the formula says,
// albedo / PI * intensity / distance^2, less the 4% that a surface with an ior of 1.5 reflects. three-gpu-pathtracer lost up to
// a quarter of it, the floor shadowed itself. In the three-gpu-pathtracer example page (its script blanked).

test('path tracer: a rough floor gets all the light of a lamp', async({page}) => {
    test.setTimeout(120000)
    await page.route(/examples\/three-gpu-pathtracer\/script\.js/, r => r.fulfill({body: '', contentType: 'application/javascript'}))
    await page.goto('examples/three-gpu-pathtracer/')
    const res = await page.evaluate(async() => {
        // eval: the module specifiers are resolved by the import map of the page, not by the test transpiler
        const tp: typeof import('threepipe') = await (0, eval)('import("threepipe")')
        const {WebGLPathTracer2} = await (0, eval)('import("@threepipe/plugin-path-tracing")')
        const size = 32
        const expected = 0.96 * 0.5 / Math.PI * 100 / 2 ** 2
        const lamp: Record<string, () => any> = {
            point: () => new tp.PointLight(0xffffff, 100, 0, 2),
            spot: () => new tp.SpotLight(0xffffff, 100, 0, 1.1, 0.5, 2),
            directional: () => new tp.DirectionalLight(0xffffff, 100 / 2 ** 2),
        }
        const result: Record<string, number> = {}
        for (const kind of Object.keys(lamp)) {
            const scene = new tp.Scene()
            scene.background = new tp.Color(0)
            const material = new tp.MeshPhysicalMaterial({roughness: 1, specularIntensity: 0})
            material.color.setRGB(0.5, 0.5, 0.5)
            const floor = new tp.Mesh(new tp.PlaneGeometry(40, 40), material)
            floor.rotation.x = -Math.PI / 2
            const light = lamp[kind]()
            light.position.set(0, 2, 0)
            scene.add(floor, light)
            const camera = new tp.PerspectiveCamera(2, 1, 0.1, 100)
            camera.position.set(0, 6, 0.01)
            camera.lookAt(0, 0, 0)
            scene.updateMatrixWorld(true)
            camera.updateMatrixWorld()
            const renderer = new tp.WebGLRenderer()
            renderer.setSize(size, size, false)
            const tracer = new WebGLPathTracer2(renderer)
            Object.assign(tracer, {renderDelay: 0, minSamples: 1, fadeDuration: 0, bounces: 2, dynamicLowRes: false})
            tracer.tiles.set(1, 1)
            tracer.textureSize.setScalar(8)
            tracer.setScene(scene, camera)
            while (tracer.samples < 32) {
                tracer.renderSample()
                await new Promise(r => setTimeout(r, tracer.isCompiling ? 30 : 0))
            }
            const px = new Float32Array(size * size * 4)
            renderer.readRenderTargetPixels(tracer.target, 0, 0, size, size, px)
            let sum = 0
            for (let i = 0; i < px.length; i += 4) sum += px[i]
            result[kind] = sum / size / size / expected
            tracer.dispose()
            renderer.dispose()
            renderer.forceContextLoss()
        }
        return result
    })
    console.log('path tracer lamps, of the right brightness', JSON.stringify(res))
    for (const kind of ['point', 'spot', 'directional']) {
        expect(res[kind], kind).toBeGreaterThan(0.98)
        expect(res[kind], kind).toBeLessThan(1.02)
    }
})
