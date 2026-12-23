import {loadThreepipeWebgi} from '../load-scripts.js'

const viewpoints = {
    courtyard: [-0.45, 0.02, 1],
    lamp: [0, -0.11, 1],
    copper: [0.1, 0.16, 1],
    olive: [0.14, 0.13, 1],
    pagoda: [0.59, -0.035, 1],
    coupe: [1.14, 0.23, 1],
}

// The same ThreePipe + WebGI build used by the live examples in the plugin docs.
export async function createViewer(canvas, {editor = false} = {}) {
    await loadThreepipeWebgi()
    const {ThreeViewer, DirectionalLight2, HemisphereLight2, PointLight2, GBufferPlugin, ProgressivePlugin, SSAAPlugin, Vector3, Box3} = window.threepipe
    const {BloomPlugin, SSGIPlugin} = window['@threepipe/webgi-plugins']
    const gi = editor ? null : new SSGIPlugin(undefined, 0.5)
    const viewer = new ThreeViewer({
        canvas,
        rgbm: false, // keep the alpha channel for compositing against the page
        renderScale: 'auto',
        maxRenderScale: 1.5,
        cacheImportedAssets: false,
        plugins: [new ProgressivePlugin(12), SSAAPlugin, GBufferPlugin, BloomPlugin, ...(gi ? [gi] : [])],
    })
    const {scene} = viewer
    const camera = scene.mainCamera
    viewer.renderEnabled = false // don't run post-processing on the empty canvas
    scene.backgroundColor = null
    Object.assign(camera.controls, {enablePan: false, enableZoom: false, rotateSpeed: 0.6, minDistance: 0})
    canvas.style.touchAction = 'pan-y'
    viewer.getPlugin(BloomPlugin).pass.intensity = 0.12
    const sky = scene.addObject(new HemisphereLight2(0xfff8ec, 0xe0b8a2), {addToRoot: true})
    const sun = scene.addObject(new DirectionalLight2(0xffedd2), {addToRoot: true})
    // The recessed fittings in the courtyard light the stone, planter and steps directly.
    const bulbs = [
        [-2.55, 0.16, -1.82, 1.4],
        [-0.52, 0.16, -1.82, 1.4],
        [-1.18, 0.61, -0.32, 1.2],
        [1.53, 0.31, 2.3, 2],
        [1.38, 1.95, 1.18, 3],
    ]
    const eye = new Vector3()
    let time = 0.8, courtyard = false, revision = 0, disposed = false
    let model, studio, onFrame, previous, frame
    let lights = []

    function setTime(value) {
        time = value
        const day = 1 - time
        sky.intensity = courtyard ? 0.8 + day * 1.4 : 0.5
        sky.color.setRGB(1 - time * 0.35, 0.95 - time * 0.18, 1)
        sun.position.set(-6 + time * 10, 3 + day * 9, 3)
        sun.intensity = courtyard ? 0.5 + day * 4 : 1 + day
        lights.forEach((light, i) => { light.intensity = bulbs[i][3] * time })
        if (!courtyard) scene.environmentIntensity = 0.65 + day * 0.65
        viewer.setDirty()
    }

    function fit() {
        if (!model || !canvas.clientHeight || !canvas.clientWidth) return
        const size = new Box3().setFromObject(model).getSize(new Vector3())
        const aspect = canvas.clientWidth / canvas.clientHeight
        eye.normalize()
        const width = Math.hypot(size.x, size.z)
        const height = size.y + width * Math.abs(eye.y)
        const distance = Math.max(width / aspect, height) / (2 * Math.tan(camera.fov * Math.PI / 360))
        eye.setLength(distance * 1.05 + size.z / 2)
        camera.position.copy(camera.target).add(eye)
        camera.lookAt(camera.target)
        camera.setDirty()
    }
    viewer.renderManager.addEventListener('resize', fit)

    async function load(url) {
        const id = ++revision
        const name = url.split('/').pop().replace('.glb', '')
        const room = name === 'courtyard'
        // A reflection map for the metallic catalog assets. Keep it out of the initial courtyard download.
        if (!room && !studio) {
            studio = viewer.import(url.replace(/[^/]+$/, 'studio.hdr'))
                .catch(error => console.warn('Could not load studio lighting', error))
        }
        const [next, environment] = await Promise.all([viewer.import(url), room ? null : studio])
        if (disposed || id !== revision) {
            next?.dispose()
            return
        }
        if (!next?.isObject3D) throw new Error('Cannot load ' + url)
        courtyard = room
        camera.fov = room ? 36 : 28
        model = scene.addObject(next, {disposeSceneObjects: true})
        scene.environment = environment || null
        if (!environment) studio = null // replacing the map disposes the old texture
        camera.controls.stopDamping?.()
        new Box3().setFromObject(model).getCenter(camera.target)
        if (room) camera.target.set(0, 2.05, 0)
        lights = room ? bulbs.map(([x, y, z]) => {
            const light = scene.addObject(new PointLight2(0xffae55, 0, 3))
            light.position.set(x, y, z)
            return light
        }) : []
        eye.fromArray(viewpoints[name])
        setTime(time)
        fit()
        viewer.renderEnabled = true
        await viewer.nextFrame()
        if (!disposed && !viewer.renderEnabled) throw new Error('Could not render ' + url)
    }

    // Each pass replays the same arc, stepping by rendered frames, not elapsed time.
    // Measure the wall time between presented frames, including the display's refresh limit.
    const up = new Vector3(0, 1, 0)
    viewer.addEventListener('preFrame', () => {
        if (!onFrame) return
        camera.position.copy(eye).applyAxisAngle(up, 0.3 * Math.sin(frame++ * 0.05)).add(camera.target)
        camera.lookAt(camera.target)
        camera.setDirty()
    })
    viewer.addEventListener('postRender', () => {
        if (!onFrame) return
        const now = performance.now()
        const start = previous
        previous = now
        if (start !== undefined) onFrame(now - start)
    })

    return {
        load,
        setTime,
        setActive(active) {
            previous = undefined
            viewer.enabled = active
        },
        setGI(enabled) {
            if (gi) gi.enabled = enabled
            viewer.setDirty()
        },
        setMaterial(color, roughness) {
            model?.traverse(({material}) => {
                if (material?.name !== 'Enamel') return
                material.color.set(color)
                material.roughness = roughness
                material.setDirty()
            })
        },
        benchmark(callback) {
            frame = 0
            previous = undefined
            onFrame = callback
            camera.setInteractions(!callback, 'benchmark')
        },
        dispose() {
            disposed = true
            viewer.renderManager.removeEventListener('resize', fit)
            viewer.dispose()
        },
    }
}
