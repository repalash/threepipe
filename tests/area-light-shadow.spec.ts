import {expect, test} from '@playwright/test'

/** Small scenes whose brightness says whether the shadow is there. They need a GPU, or its software stand-in, so not a unit test */
test('AreaLightShadowPlugin: what is lit and what is not', async({page}) => {
    test.setTimeout(90000)
    await page.setViewportSize({width: 160, height: 160})
    await page.goto('/examples/area-light-shadow-plugin/index.html')
    await page.waitForFunction(() => (window as any).threeViewers?.[0], null, {timeout: 40000})
    const light = await page.evaluate(async() => {
        // the modules of the page
        const load = (name: string) => import(/* @vite-ignore */ name), T = await load('threepipe'), W = await load('@threepipe/webgi-plugins')
        ;(window as any).threeViewers[0].renderEnabled = false
        const canvas = document.createElement('canvas'), size = 96
        canvas.style.cssText = `position:fixed;left:0;top:0;width:${size}px;height:${size}px;z-index:9`
        document.body.append(canvas)
        const viewer = new T.ThreeViewer({canvas, renderScale: 1, msaa: false, tonemap: false, plugins: []}), {scene} = viewer, camera = scene.mainCamera
        const shadows = viewer.addPluginSync(new W.AreaLightShadowPlugin())
        Object.assign(shadows, {accumulate: false, size: 1024, perPixel: 0, ambientViews: 16})
        scene.addObject(new T.AmbientLight(0xffffff, 2))

        const frame = async() => new Promise<void>(resolve => {
            const done = () => {
                viewer.removeEventListener('postRender', done)
                resolve()
            }
            viewer.addEventListener('postRender', done)
            viewer.setDirty()
        })
        /** The mean brightness in the middle of the picture */
        const read = async() => {
            for (let i = 0; i < 4; i++) await frame()
            const copy = document.createElement('canvas').getContext('2d')!
            copy.canvas.width = copy.canvas.height = size
            const drawn = frame().then(() => copy.drawImage(canvas, 0, 0, size, size))
            await drawn
            const {data} = copy.getImageData(38, 40, 20, 16)
            let sum = 0
            for (let i = 0; i < data.length; i += 4) sum += data[i]
            return Math.round(sum / (data.length / 4))
        }
        const from = (x: number, y: number, z: number) => {
            camera.position.set(x, y, z)
            camera.target.set(0, 0, 0)
            camera.setDirty()
        }
        const add = (geometry: any, material: any = {}, data: any = {}) => {
            const mesh = new T.Mesh2(geometry, new T.PhysicalMaterial({color: 0xffffff, roughness: 1, ...material}))
            mesh.castShadow = mesh.receiveShadow = true
            Object.assign(mesh.userData, data)
            scene.addObject(mesh)
            return mesh
        }
        const flat = () => new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
        const roof = () => {
            const mesh = add(new T.BoxGeometry(1.2, 0.05, 1.2))
            mesh.position.y = 0.3
            return mesh
        }
        const clear = () => { for (const o of [...scene.modelRoot.children]) if (o.isMesh) o.removeFromParent() }
        const baked = {areaShadowMap: 128}, out: Record<string, number> = {}

        from(0, 0.22, 1.2) // below the roof
        let floor = add(flat())
        const over = roof()
        out.roof = await read()
        floor.receiveShadow = false
        out.receivesNone = await read()
        over.removeFromParent()
        out.open = await read()
        clear()

        floor = add(flat(), {}, baked)
        roof()
        out.baked = await read()
        // more views than the shader takes at once: those of the ambient light are the last ones
        const lights = [-1, 1].map(x => {
            const l = new T.RectAreaLight2(0xffffff, 0.0001, 1, 1)
            l.position.set(x, 3, 0)
            l.lookAt(0, 0, 0)
            scene.addObject(l)
            return l
        })
        shadows.views = 32
        out.manyViews = await read()
        for (const l of lights) l.removeFromParent()
        delete floor.userData.areaShadowMap
        out.bakedNoMore = await read()
        clear()

        shadows.ambientViews = 1
        add(flat())
        add(new T.BoxGeometry(0.01, 0.01, 0.01)).position.set(0.9, -0.5, 0.9)
        out.oneView = await read()
        shadows.ambientViews = 16
        clear()

        // a floor that its displacement lifts over the roof
        from(0, 3, 0.01)
        const white = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
        white.needsUpdate = true
        add(flat(), {displacementMap: white, displacementScale: 0.6}, baked)
        roof()
        out.lifted = await read()
        clear()

        // a slope that is squashed, and the same slope made like that
        const wall = () => {
            const mesh = add(new T.BoxGeometry(0.05, 1.5, 2))
            mesh.position.set(0.6, 0.5, 0)
        }
        const slope = () => flat().rotateZ(Math.PI / 4)
        add(slope(), {}, baked).scale.y = 0.15
        wall()
        out.squashed = await read()
        clear()
        add(slope().scale(1, 0.15, 1), {}, baked)
        wall()
        out.madeSo = await read()
        return out
    })
    const near = (a: number, b: number) => expect(Math.abs(a - b), JSON.stringify(light)).toBeLessThan(15)
    expect(light.open - light.roof, JSON.stringify(light)).toBeGreaterThan(60)
    near(light.receivesNone, light.open)
    near(light.baked, light.roof)
    near(light.manyViews, light.roof)
    near(light.bakedNoMore, light.roof)
    near(light.oneView, light.open)
    near(light.lifted, light.open)
    near(light.squashed, light.madeSo)
    expect(light.madeSo).toBeLessThan(light.open - 15)
})
