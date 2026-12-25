import {studio as assets} from './assets.js'
import {loadThreepipeWebgi} from '../load-scripts.js'

const viewpoints = {
    courtyard: [-0.82, 0.06, 1],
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
    const {BloomPlugin, VelocityBufferPlugin, SSGIPlugin, SSReflectionPlugin, AdvancedGroundPlugin} = window['@threepipe/webgi-plugins']
    const gi = editor ? null : new SSGIPlugin()
    const ssr = editor ? null : new SSReflectionPlugin()
    const viewer = new ThreeViewer({
        canvas,
        rgbm: false, // keep the alpha channel for compositing against the page
        renderScale: 'auto',
        maxRenderScale: 2,
        cacheImportedAssets: false,
        plugins: [new ProgressivePlugin(16), SSAAPlugin, GBufferPlugin, BloomPlugin, ...(gi ? [VelocityBufferPlugin, ssr, gi] : [])],
    })
    const {scene} = viewer
    const ground = viewer.addPluginSync(AdvancedGroundPlugin)
    ground.bakedShadows = false
    ground.groundReflection = true
    ground.physicalReflections = false
    ground.material.roughness = 0.2
    ground.material.color.set(0x221913)
    ground.material.transparent = true
    ground.material.opacity = editor ? 0.36 : 0.8
    if (gi) {
        // Reproject indirect light only. Whole-frame TAA softened the silhouette
        // and left trails behind the railings while orbiting.
        viewer.renderManager.stableNoise = true
        gi.pass.intensity = 1.1
        gi.pass.rayCount = 6
        gi.pass.stepCount = 12
        gi.pass.denoiser.spatialIterations = 2
        gi.pass.denoiser.maxHistory = 5
        gi.pass.denoiser.historyOnStop = 1
        gi.pass.denoiser.phiDepth = 0.6
        gi.pass.denoiser.phiNormal = 128
    }
    const nativeScale = viewer.renderManager.renderScale
    function sizeReflection() {
        const source = ground.mesh.getRenderTarget()
        const target = typeof source === 'function' ? source() : source
        const pixels = canvas.clientWidth * viewer.renderManager.renderScale
        const size = pixels > 600 ? 1024 : 512
        target?.setSize(size, size)
    }
    const camera = scene.mainCamera
    viewer.renderEnabled = false // don't run post-processing on the empty canvas
    scene.backgroundColor = null
    Object.assign(camera.controls, {enablePan: false, enableZoom: false, rotateSpeed: 0.6, minDistance: 0})
    canvas.style.touchAction = 'pan-y'
    const sky = scene.addObject(new HemisphereLight2(0xfff8ec, 0xe0b8a2), {addToRoot: true})
    const sun = scene.addObject(new DirectionalLight2(0xffedd2), {addToRoot: true})
    // The recessed fittings in the courtyard light the stone, planter and steps directly.
    const bulbs = [
        [-2.62, 0.35, -1.54, 2.5],
        [-0.24, 0.32, -1.57, 2.4],
        [-1.18, 0.61, -0.32, 1.2],
        [0.49, 0.35, 2.07, 3.3],
        [1.25, 2.2, 0.65, 3],
        [1, 3.8, -0.75, 4.5],
        [2.45, 0.25, 2.68, 1.7],
    ]
    const eye = new Vector3()
    let time = 0.8, courtyard = false, revision = 0, disposed = false
    let model, studio, onFrame, previous, frame
    let lights = []
    let lastAspect, listener, lastFrame, frameId = 0, savedPosition
    let settings = {bounce: true, reflections: true, occlusion: true, split: 0}

    // Both inline passes read the same screen-space boundary. No second viewer
    // or snapshot is needed, so the two halves always share a camera and time.
    function applyEffects({bounce, reflections, occlusion, split}) {
        if (!gi) return
        gi.enabled = bounce || occlusion
        ssr.enabled = reflections
        gi.pass.giEnabled = bounce
        gi.pass.power = occlusion ? 1.1 : 0
        gi.pass.split = ssr.pass.split = split
        viewer.setDirty()
    }

    function setTime(value) {
        time = value
        const day = 1 - time
        sky.intensity = courtyard ? 1.65 + day * 1.55 : 0.32
        sky.color.setRGB(1 - time * 0.35, 0.95 - time * 0.18, 1)
        if (courtyard) sun.position.set(-6 + time * 10, 3 + day * 9, 3)
        else sun.position.set(-5, 6, -4)
        sun.intensity = courtyard ? 0.9 + day * 3 : 1 + day
        lights.forEach((light, i) => { light.intensity = bulbs[i][3] * time })
        if (!courtyard) scene.environmentIntensity = 0.47 + day * 0.55
        viewer.setDirty()
    }

    // An opening camera move, never an idle loop. Stop as soon as the
    // visitor takes control, starts a measurement or leaves the viewport.
    const motion = window.matchMedia('(prefers-reduced-motion: no-preference)')
    let revealFrame
    function stopReveal() {
        cancelAnimationFrame(revealFrame)
    }
    function reveal() {
        if (editor || !motion.matches || !viewer.enabled) return
        const start = performance.now()
        function move(now) {
            const t = Math.min(1, (now - start) / 950)
            camera.position.copy(eye).applyAxisAngle(up, -0.19 * (1 - t) ** 3).add(camera.target)
            camera.lookAt(camera.target)
            camera.setDirty()
            if (t < 1) revealFrame = requestAnimationFrame(move)
        }
        move(start)
    }
    canvas.addEventListener('pointerdown', stopReveal, {passive: true})
    motion.addEventListener('change', stopReveal)

    function fit() {
        if (!model || !canvas.clientHeight || !canvas.clientWidth) return
        sizeReflection()
        const aspect = canvas.clientWidth / canvas.clientHeight
        if (lastAspect === aspect) return
        stopReveal()
        lastAspect = aspect
        const bounds = new Box3().setFromObject(model)
        const size = bounds.getSize(new Vector3())
        eye.normalize()
        const width = Math.hypot(size.x, size.z)
        const height = size.y + width * Math.abs(eye.y)
        const distance = Math.max(width / aspect, height) / (2 * Math.tan(camera.fov * Math.PI / 360))
        eye.setLength(distance * (courtyard ? 1.09 : 1.05) + size.z / 2)
        // Zoom and pan are locked. Bound the depth range to the orbit,
        // leaving room for the ground reflection below the object.
        const radius = size.length() * 0.55 + bounds.getCenter(new Vector3()).distanceTo(camera.target)
        camera.autoNearFar = false
        camera.near = Math.max(0.01, eye.length() - radius)
        camera.far = eye.length() + radius * 3
        camera.position.copy(camera.target).add(eye)
        camera.lookAt(camera.target)
        camera.setDirty()
    }
    viewer.renderManager.addEventListener('resize', fit)

    async function load(url) {
        stopReveal()
        const id = ++revision
        const name = url.split('/').pop().replace('.glb', '')
        const room = name === 'courtyard'
        // A reflection map for the metallic catalog assets. Keep it out of the initial courtyard download.
        if (!room && !studio) {
            studio = viewer.import(assets + 'studio.hdr')
                .catch(error => console.warn('Could not load studio lighting', error))
        }
        const [next, environment] = await Promise.all([viewer.import(url), room ? null : studio])
        if (disposed || id !== revision) {
            next?.dispose()
            return
        }
        if (!next?.isObject3D) throw new Error('Cannot load ' + url)
        courtyard = room
        camera.fov = room ? 40 : 28
        model = scene.addObject(next, {disposeSceneObjects: true})
        scene.environment = environment || null
        if (!environment) studio = null // replacing the map disposes the old texture
        camera.controls.stopDamping?.()
        new Box3().setFromObject(model).getCenter(camera.target)
        if (room) camera.target.set(0, 1.82, 0)
        lights = room ? bulbs.map(([x, y, z]) => {
            const light = scene.addObject(new PointLight2(0xffad56, 0, 3))
            light.position.set(x, y, z)
            return light
        }) : []
        lastAspect = undefined
        previous = undefined
        viewer.getPlugin(BloomPlugin).pass.intensity = room ? 0.12 : 0.05
        applyEffects(settings)
        ground.yOffset = -0.006
        eye.fromArray(viewpoints[name])
        setTime(time)
        fit()
        viewer.renderEnabled = true
        reveal()
        await viewer.nextFrame()
        if (!disposed && !viewer.renderEnabled) throw new Error('Could not render ' + url)
    }

    // Each pass replays the same arc, stepping by rendered frames, not elapsed time.
    // Measure the wall time between presented frames, including the display's refresh limit.
    const up = new Vector3(0, 1, 0)
    viewer.addEventListener('preFrame', () => {
        frameId++
        if (!onFrame) return
        camera.position.copy(eye).applyAxisAngle(up, 0.3 * Math.sin(frame++ * 0.05)).add(camera.target)
        camera.lookAt(camera.target)
        camera.setDirty()
    })
    viewer.addEventListener('postRender', () => {
        if (!onFrame && !listener) return
        const now = performance.now()
        const start = previous
        previous = now
        // Exclude pauses when progressive rendering settles or the tab hides.
        const consecutive = lastFrame === frameId - 1
        lastFrame = frameId
        if (start !== undefined && consecutive && now > start) (onFrame || listener)(now - start)
    })

    return {
        load,
        setTime,
        setActive(active) {
            previous = undefined
            if (!active) stopReveal()
            viewer.enabled = active
        },
        setEffects(options) {
            settings = options
            if (!onFrame) applyEffects(settings)
        },
        setResolution(percent) {
            viewer.renderManager.renderScale = nativeScale * percent / 100
            previous = undefined
            viewer.setDirty()
        },
        setGI(intensity, rays) {
            gi.pass.intensity = intensity
            gi.pass.rayCount = rays
            viewer.setDirty()
        },
        setLamp(lit) {
            const diffuser = model?.getObjectByName('Opal')?.material
            if (!diffuser) return
            diffuser.emissiveIntensity = lit ? 4.2 : 0
            diffuser.setDirty()
        },
        setMaterial(color, roughness) {
            model?.traverse(({material}) => {
                if (material?.name !== 'Enamel') return
                material.color.set(color)
                material.roughness = roughness
                material.setDirty()
            })
        },
        monitor(callback) {
            listener = callback
        },
        benchmark(callback, webgi) {
            stopReveal()
            if (callback && !savedPosition) {
                camera.controls.stopDamping?.()
                savedPosition = camera.position.clone()
            }
            if (!callback && savedPosition) {
                camera.position.copy(savedPosition)
                savedPosition = undefined
                camera.lookAt(camera.target)
                camera.setDirty()
            }
            // A masked pass still costs GPU time. Disable the passes completely
            // for the baseline and use the selected effects over the full frame.
            applyEffects(!callback ? settings : webgi ? {...settings, split: 0} :
                {bounce: false, reflections: false, occlusion: false, split: 0})
            frame = 0
            previous = undefined
            onFrame = callback
            camera.setInteractions(!callback, 'benchmark')
        },
        dispose() {
            disposed = true
            stopReveal()
            canvas.removeEventListener('pointerdown', stopReveal)
            motion.removeEventListener('change', stopReveal)
            viewer.renderManager.removeEventListener('resize', fit)
            listener = onFrame = undefined
            viewer.dispose()
        },
    }
}
