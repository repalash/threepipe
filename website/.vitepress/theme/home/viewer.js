import {captureLayers} from './layers.js'
import {stages, studioMotion, studios} from './studios.js'
import {courtyardMotion} from './courtyard.js'
import {environmentUrl, environments, setUrl} from './assets.js'
import {loadThreepipeWebgi} from '../load-scripts.js'

// The same threepipe + WebGI build used by the live examples in the plugin docs.
export async function createViewer(canvas) {
    await loadThreepipeWebgi()
    const {ThreeViewer, DirectionalLight2, HemisphereLight2, GBufferPlugin, GLTFMeshOptDecodePlugin, ProgressivePlugin, SSAAPlugin, Vector3, Box3} = window.threepipe
    const {AnisotropyPlugin, BloomPlugin, VelocityBufferPlugin, SSGIPlugin, SSReflectionPlugin, AdvancedGroundPlugin} = window['@threepipe/webgi-plugins']
    const gi = new SSGIPlugin()
    const ssr = new SSReflectionPlugin()
    const viewer = new ThreeViewer({
        canvas,
        rgbm: false, // keep the alpha channel for compositing against the page
        // The device's pixel ratio, up to 2: phones (3x screens) looked pixelated at the 1.5 they were capped at.
        renderScale: 'auto',
        maxRenderScale: 2,
        // Edges stay smooth while the scene moves (the studios animate, so the SSAA samples of a still frame don't
        // build up). The GBuffer and the effects keep rendering without it.
        msaa: true,
        maxQueuedFrames: 2, // a drag shows at once on a slow GPU too
        cacheImportedAssets: false,
        plugins: [GLTFMeshOptDecodePlugin, new ProgressivePlugin(16), SSAAPlugin, GBufferPlugin, BloomPlugin, VelocityBufferPlugin, AnisotropyPlugin, ssr, gi],
    })
    const {scene} = viewer
    const ground = viewer.addPluginSync(AdvancedGroundPlugin)
    ground.bakedShadows = false
    ground.groundReflection = true
    // A see-through floor that keeps its reflection everywhere, fading out only at its perimeter.
    // With baked shadows, setGround also turns off the baker's shadow catcher and its own vignette.
    ground.edgeFade = true
    ground.edgeFadeStart = 0.26
    ground.edgeFadeEnd = 0.76

    // The pagoda's lake: concentric ripples in a normal map bend the floor's reflection
    // (AdvancedGroundPlugin.reflectionDistortion). studioMotion sets water.value as a tap's ripple dies down.
    let lake
    const water = {
        set value(ripple) {
            if (!lake || ground.material.normalMap !== lake) return
            ground.material.normalScale.setScalar(0.11 * ripple)
            // Scale the rings about the centre, so the wavefronts travel outwards as the ripple settles.
            lake.repeat.setScalar(1 + 0.094 * ripple)
            viewer.setDirty()
        },
    }
    function lakeNormals() {
        const {DataTexture, LinearFilter, LinearMipmapLinearFilter} = window.threepipe
        const size = 512, data = new Uint8Array(size * size * 4)
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
            // A height of sin(800 r): its slope is radial, 800 cos(800 r), normalised here and scaled by normalScale.
            const u = (x + 0.5) / size - 0.5, v = (y + 0.5) / size - 0.5, r = Math.hypot(u, v)
            const slope = Math.cos(800 * r) / r
            const nx = -slope * u, ny = -slope * v, length = Math.hypot(nx, ny, 1)
            const i = 4 * (y * size + x)
            data[i] = 255 * (0.5 + 0.5 * nx / length)
            data[i + 1] = 255 * (0.5 + 0.5 * ny / length)
            data[i + 2] = 255 * (0.5 + 0.5 / length)
            data[i + 3] = 255
        }
        const texture = new DataTexture(data, size, size)
        texture.center.set(0.5, 0.5)
        texture.minFilter = LinearMipmapLinearFilter
        texture.magFilter = LinearFilter
        texture.generateMipmaps = true
        // The lake is seen at a grazing angle: without anisotropy the mipmaps flatten the rings.
        texture.anisotropy = viewer.renderManager.renderer.capabilities.getMaxAnisotropy()
        texture.needsUpdate = true
        return texture
    }

    /** The ground's soft shadow of the whole studio's light, under the sun's sharp one */
    async function bakeShadow(id) {
        const baker = ground.shadowBaker
        baker.reset()
        // A few passes per frame: a browser ends the context of a page whose frame keeps the GPU busy for too long.
        for (let i = 0; i < baker.maxFrameNumber; i += 4) {
            for (let k = 0; k < 4; k++) baker.updateShadow()
            viewer.setDirty()
            if (!await viewer.nextFrame() || id !== revision) return
        }
    }

    function setGround(size, room) {
        const stage = stages[exhibit]
        if (ground.bakedShadows) {
            ground.bakedShadows = false
            ground.refresh() // takes the bake's map off the material
        }
        // The pagoda's lake is the ground itself, for its reflection and ripples: it goes on over the page where the
        // set has its pool.
        let pond
        if (!room) model.traverse(part => {
            if (part.material?.name === 'Indigo water') pond = part
            if (/^Pool/.test(part.name)) part.visible = /submerged/.test(part.name)
        })
        if (pond) pond.visible = false
        const span = Math.max(size.x, size.y, size.z)
        ground.size = room ? span * 3 : stage.floor.fade[1] * 2
        ground.edgeFadeStart = room ? 0.26 : stage.floor.fade[0] / stage.floor.fade[1]
        ground.edgeFadeEnd = room ? 0.76 : 1
        // Positive offsets lower the reflector. Keep it clear of coplanar faces.
        ground.yOffset = span * 0.0005
        ground.autoAdjustTransform = !pond
        if (pond) ground.mesh.position.set(0, new Box3().expandByObject(pond).max.y, 0)
        ground.physicalReflections = true
        ground.reflectionEnvironment = !!stage?.bare
        ground.reflectionDistortion = exhibit === 'pagoda' ? 1 : 0
        const floor = ground.material
        // Reuse the courtyard limestone. Its normal and color textures share
        // the paving mesh's UV scale, so give the larger floor its own repeat.
        const stone = room && model.getObjectByName('Paving')?.material
        for (const key of ['map', 'normalMap']) {
            if (floor[key] !== lake) floor[key]?.dispose()
            floor[key] = stone ? stone[key].clone() : null
            floor[key]?.repeat.setScalar(7)
        }
        floor.normalScale.setScalar(0.28)
        if (exhibit === 'pagoda') {
            floor.normalMap = lake ??= lakeNormals()
            water.value = 0
        }
        floor.transparent = true
        floor.opacity = room ? 0.9 : stage.floor.opacity
        floor.color.set(room ? studios.courtyard.floor : stage.floor.color)
        floor.metalness = room ? 0 : stage.floor.metalness ?? 0.07
        floor.roughness = room ? 0.34 : stage.floor.roughness
        floor.envMapIntensity = room ? 1 : stage.floor.gloss ?? 0.2
        if (stage?.floor.baked) {
            ground.bakedShadows = true
            ground.refresh()
            // The shadow darkens the floor and leaves the rest of it as it is.
            const baker = ground.shadowBaker
            baker.shadowAutoUpdate = baker.shadowCatcher = baker.alphaVignette = false
            baker.smoothShadow = true
            baker.maxFrameNumber = 64
            baker.groundMapMode = 'map'
            floor.transparent = true
        }
        floor.setDirty()
    }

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
    const nativeScale = viewer.renderManager.renderScale

    // The frame time grows with the pixels (GI and reflections run at full resolution), and a full window has over twice
    // those of a small one. So the page finds the pixels this GPU can draw at a steady rate and keeps to them. It does so
    // for each scene behind its preview (findBudget): a new resolution drops the history of the reflections and the
    // indirect light, which flickers in a scene that shows. The Resolution slider shows the result (autoResolution's
    // callback); a visitor who moves the slider turns this off.
    const SLOW = 21 // ms per moving frame (under 48 fps)
    // at least one pixel per CSS pixel, in the slider's steps of 5
    const lowest = nativeScale > 1 ? Math.max(50, Math.ceil(20 / nativeScale) * 5) : 75
    const budgets = {} // the pixels found for each scene
    let percent = 100, onResolution, budget = Infinity, found = Infinity, refit = false, exposing = false
    function setPercent(value) {
        percent = value
        previous = undefined
        viewer.renderManager.renderScale = nativeScale * value / 100
        viewer.setDirty()
    }
    const canvasPixels = () => canvas.clientWidth * canvas.clientHeight * nativeScale ** 2 // at 100%
    /** Sets the highest step of the slider within the budget: a smaller canvas gets a higher percentage */
    function applyBudget() {
        const value = Math.max(lowest, Math.min(100, Math.floor(20 * Math.sqrt(budget / canvasPixels())) * 5))
        if (value === percent) return
        setPercent(value)
        onResolution(value)
    }
    /** The time of a frame of the changing scene, ms; undefined when the viewer stops meanwhile */
    async function frameTime() {
        const times = []
        let last, sum = 0
        // The first frames also allocate buffers and compile shaders.
        for (let i = 0; i < 3 || times.length < 6 || sum < 200; i++) {
            viewer.setDirty()
            if (!await viewer.nextFrame()) return
            const now = performance.now()
            if (i >= 3) sum += times[times.push(now - last) - 1]
            last = now
        }
        // The mean, without the slowest few: a display shows a 20 ms frame after 17 or 33 ms, so the median says neither.
        const steady = times.sort((a, b) => a - b).slice(0, -2)
        return steady.reduce((total, x) => total + x, 0) / steady.length
    }
    async function findBudget(name) {
        // A new scene starts from what the last one could do, or a little more.
        budget = budgets[name] ?? 1.6 * found
        if (!onResolution || !canvasPixels()) return
        applyBudget()
        if (budgets[name]) return
        const id = revision
        let before
        for (let round = 0; round < 3; round++) {
            const mean = await frameTime()
            if (!mean || id !== revision || !onResolution) return
            if (before && mean / before.mean > 0.92) {
                // The same rate with fewer pixels: a low-power mode or the display sets it.
                budget = before.budget
                break
            }
            if (mean <= SLOW || percent <= lowest) break
            before = {mean, budget}
            budget = canvasPixels() * (percent / 100) ** 2 * Math.max(0.35, 17 / mean)
            applyBudget()
        }
        applyBudget()
        budgets[name] = budget
        found = Math.min(budget, canvasPixels())
    }
    function sizeReflection() {
        const source = ground.mesh.getRenderTarget()
        const target = typeof source === 'function' ? source() : source
        const pixels = canvas.clientWidth * nativeScale // not the resolution in use: a step of it keeps this target
        const size = pixels > 600 ? 1024 : 512
        target?.setSize(size, size)
    }
    const camera = scene.mainCamera
    viewer.renderEnabled = false // don't run post-processing on the empty canvas
    scene.backgroundColor = null
    Object.assign(camera.controls, {enablePan: false, enableZoom: false, rotateSpeed: 0.6})
    // Touch: one finger orbits and two pinch to zoom. OrbitControls sets touch-action: none on the canvas and captures
    // the pointer, so the page doesn't scroll under the fingers (it still scrolls from outside the canvas).
    // A mouse wheel scrolls the page: zoom is turned on only for a touch, before OrbitControls handles it.
    canvas.addEventListener('pointerdown', event => {
        camera.controls.enableZoom = event.pointerType === 'touch'
    }, {capture: true, passive: true})
    canvas.addEventListener('wheel', () => {
        camera.controls.enableZoom = false
    }, {capture: true, passive: true})
    const sky = scene.addObject(new HemisphereLight2(0xfff8ec, 0xe0b8a2), {addToRoot: true})
    const sun = scene.addObject(new DirectionalLight2(0xffedd2), {addToRoot: true})
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadowFar = 24
    sun.shadowFrustum = 13
    sun.shadow.normalBias = 0.008
    sun.shadow.bias = -0.00012
    ground.mesh.castShadow = false

    // The GLB owns the beam directions, ranges and intensities. Keep their
    // original values so repeated scrubbing never compounds the dimmer.
    const spots = new Map()
    const emitters = new Map()
    let backdrop, weather, subject
    function prepareLights() {
        spots.clear()
        emitters.clear()
        backdrop = undefined
        sun.castShadow = true
        sun.shadowFrustum = 13
        sun.shadow.normalBias = 0.008
        sun.shadowFar = 24
        sun.shadow.bias = -0.00012
        if (!courtyard) {
            // studioMotion aims the sun of each studio.
            sun.color.set(0xffedd2)
            return
        }
        model.traverse(object => {
            if (object.isSpotLight) {
                spots.set(object, object.intensity)
                object.castShadow = true
                object.shadowNear = 0.025
                object.shadow.normalBias = 0.004
                object.shadow.bias = -0.00004
                return
            }
            if (!object.isMesh) return
            const {material} = object
            // The unlit panorama closes both openings for the camera only.
            if (material.name === 'Dusk') backdrop = material
            if (material.name === 'Light') emitters.set(material, material.emissiveIntensity)
            object.castShadow = object.receiveShadow = material !== backdrop && !emitters.has(material)
        })
    }

    const eye = new Vector3()
    let exhibit, time = studios.courtyard.value, courtyard = false, revision = 0, disposed = false
    let model, bounds, studio, onFrame, previous, frame
    let overscan = {left: 0, right: 0}, lastAspect, listener, lastFrame, frameId = 0, savedPosition
    let settings = {bounce: true, reflections: true, occlusion: true, split: 0}

    // Both inline passes read the same screen-space boundary. No second viewer
    // or snapshot is needed, so the two halves always share a camera and time.
    function applyEffects({bounce, reflections, occlusion, split}) {
        gi.enabled = bounce || occlusion
        ssr.enabled = reflections
        gi.pass.giEnabled = bounce
        gi.pass.power = occlusion ? 1.1 : 0
        gi.pass.split = ssr.pass.split = split ? (split + overscan.left) / (1 + overscan.left + overscan.right) : 0
        viewer.setDirty()
    }

    function setTime(value) {
        time = value
        const day = 1 - time
        sky.color.setRGB(1 - time * 0.35, 0.95 - time * 0.18, 1)
        if (courtyard) {
            weather?.aim(time)
            sun.color.setRGB(1, 0.92 - 0.52 * time, 0.82 - 0.76 * time)
            sun.intensity = 34 * day
            sky.intensity = 0.87 + 2.5 * day
            backdrop.color.setScalar(0.64 + 3.2 * day)
            const dimmer = time * time * (3 - 2 * time)
            spots.forEach((power, light) => { light.intensity = power * dimmer })
            emitters.forEach((strength, material) => { material.emissiveIntensity = strength * dimmer })
            viewer.renderManager.resetShadows()
        } else {
            subject?.update(value)
        }
        viewer.setDirty()
    }

    // An opening camera move, never an idle loop. Stop as soon as the
    // visitor takes control, starts a measurement or leaves the viewport.
    const motion = window.matchMedia('(prefers-reduced-motion: no-preference)')
    let revealFrame, inspecting, customRays, changing = false
    // Moving frames have no accumulated samples. Keep the full-resolution
    // buffers and spend more rays as soon as progressive refinement begins.
    // Write the uniform, as the pass does for its per-frame values: setting gi.pass.rayCount marks the viewer dirty,
    // which restarts the refinement at frame 0 and flips the count again, so a still scene never stopped rendering.
    viewer.addEventListener('preRender', () => {
        changing = viewer.renderManager.frameCount === 0
        gi.pass.uniforms.rayCount.value = customRays ?? (changing && !inspecting ? 3 : 6)
    })
    function stopReveal() {
        cancelAnimationFrame(revealFrame)
    }
    function reveal() {
        if (!motion.matches || !viewer.enabled) return
        const start = performance.now()
        function move(now) {
            const t = Math.min(1, (now - start) / 950)
            camera.position.copy(eye).applyAxisAngle(up, (weather?.yaw || 0) - 0.19 * (1 - t) ** 3).add(camera.target)
            camera.lookAt(camera.target)
            camera.setDirty()
            if (t < 1) revealFrame = requestAnimationFrame(move)
        }
        move(start)
    }
    canvas.addEventListener('pointerdown', stopReveal, {passive: true})
    function syncMotion() {
        if (!motion.matches) stopReveal()
        subject?.pause(!motion.matches || !viewer.enabled || !!onFrame || !!inspecting)
        weather?.pause(!motion.matches || !viewer.enabled || !!onFrame || !!inspecting, time)
    }
    motion.addEventListener('change', syncMotion)

    let shown = 0 // the canvas's CSS pixels when fit last ran
    function fit() {
        if (!model || !canvas.clientHeight || !canvas.clientWidth) return
        if (shown !== (shown = canvasPixels())) {
            // the window, fullscreen or the photo booth: the same pixels, not the same percentage
            refit = true
        }
        sizeReflection()
        // The canvas runs on past the stage (the viewport), under the copy and to the edges of the page. Keep the
        // subject and the comparison divider in the stage.
        const box = canvas.parentElement.getBoundingClientRect(), bleed = canvas.getBoundingClientRect()
        const left = Math.max(0, box.left - bleed.left) / box.width, right = Math.max(0, bleed.right - box.right) / box.width
        const aspect = box.width / box.height, tall = canvas.clientHeight / box.height
        if (lastAspect === aspect && left === overscan.left && right === overscan.right) return
        overscan = {left, right}
        const tan = Math.tan(camera.fov * Math.PI / 360) / tall // of half the stage's height
        camera.filmOffset = -camera.getFilmWidth() * tan * aspect * (left - right)
        camera.updateProjectionMatrix()
        if (!onFrame && !inspecting) applyEffects(settings)
        stopReveal()
        const direction = lastAspect && camera.position.clone().sub(camera.target)
        lastAspect = aspect
        const size = bounds.getSize(new Vector3())
        const look = courtyard ? [0, 1.82, 0] : stages[exhibit].look
        eye.normalize()
        if (courtyard) {
            const width = Math.hypot(size.x, size.z)
            const height = size.y + width * Math.abs(eye.y)
            eye.setLength(Math.max(width / aspect, height) / (2 * tan) * 0.86 + size.z / 2)
        } else {
            // A phone's stage is the whole page wide, and closer still.
            const [width, height] = stages[exhibit].frame
            eye.setLength(Math.max(width * (canvas.clientWidth < 700 ? 0.84 : 1) / aspect, height) / (2 * tan))
        }
        // The canvas also goes on below the stage: aim lower by half of that, so that look is in the stage's middle.
        camera.target.fromArray(look)
        camera.target.y -= (tall - 1) * tan * eye.length()
        // Not from straight above, where a set is only its roof or its floor
        camera.controls.minPolarAngle = courtyard ? 0 : Math.PI * (exhibit === 'coupe' ? 0.36 : 0.25)
        // Allow low views of the lamp shade without orbiting under the floor.
        const clearance = Math.max(0, camera.target.y - bounds.min.y)
        camera.controls.maxPolarAngle = Math.acos(-0.9 * clearance / eye.length())
        // Include the floor between the camera and model. Clipping at the
        // model bounds cuts a horizontal line across low-angle reflections.
        const radius = size.length() * 0.55 + bounds.getCenter(new Vector3()).distanceTo(camera.target)
        // A pinch moves the camera between these, never into the model (outside its bounding sphere); near and far
        // cover the whole range. The courtyard's walls close the view: no farther there.
        camera.controls.minDistance = Math.min(eye.length(), Math.max(eye.length() * 0.6, radius))
        camera.controls.maxDistance = eye.length() * (courtyard ? 1 : 1.5)
        const closest = camera.controls.minDistance
        camera.autoNearFar = false
        camera.near = Math.max(0.01, Math.min(closest * 0.1, closest - radius))
        camera.far = camera.controls.maxDistance + radius * 3
        if (direction) camera.position.copy(direction.setLength(eye.length())).add(camera.target)
        else camera.position.copy(eye).applyAxisAngle(up, weather?.yaw || 0).add(camera.target)
        camera.lookAt(camera.target)
        camera.setDirty()
    }
    viewer.renderManager.addEventListener('resize', fit)

    async function load(url) {
        stopReveal()
        weather?.dispose()
        weather = undefined
        subject?.dispose()
        subject = undefined
        water.value = 0
        const id = ++revision
        const name = url.split('/').pop().replace('.glb', '')
        const room = name === 'courtyard'
        // A reflection map for the metallic catalog assets. Keep it out of the initial courtyard download.
        const lighting = environments[name] ?? environmentUrl
        if (!room && studio?.url !== lighting) {
            studio = {url: lighting, map: viewer.import(lighting)
                .catch(error => console.warn('Could not load studio lighting', error))}
        }
        // The models are meshopt-compressed. GLTFLoader2 reads window.MeshoptDecoder when it parses, so wait for the
        // decoder the plugin started loading with the viewer.
        await viewer.getPlugin(GLTFMeshOptDecodePlugin).initialize()
        const [next, environment, set] = await Promise.all([viewer.import(url), room ? null : studio.map,
            room || stages[name].bare ? null : viewer.import(setUrl(name))])
        if (disposed || id !== revision) {
            next?.dispose()
            set?.dispose()
            return
        }
        if (!next?.isObject3D) throw new Error('Cannot load ' + url)
        // A part of the subject, so it turns, scales, casts shadows and is disposed with it.
        if (!room && !stages[name].bare) {
            if (!set?.isObject3D) throw new Error('Cannot load ' + setUrl(name))
            next.add(set)
        }
        exhibit = name
        courtyard = room
        camera.fov = room ? 40 : 28
        model = scene.addObject(next, {disposeSceneObjects: true})
        scene.environment = environment || null
        if (!environment) studio = null // replacing the map disposes the old texture
        camera.controls.stopDamping?.()
        if (name === 'pagoda') {
            model.scale.set(1.18, 1, 1.18)
            model.updateMatrixWorld(true)
        }
        bounds = new Box3()
        model.traverse(part => {
            if (part.isMesh && !['Braided_flex', 'Flex'].includes(part.name)) bounds.expandByObject(part)
        })
        setGround(bounds.getSize(new Vector3()), room)
        prepareLights()
        if (!room) subject = studioMotion(name, canvas, model, viewer, sky, sun, water)
        subject?.pause(!motion.matches || !viewer.enabled || !!onFrame || !!inspecting)
        if (room) weather = courtyardMotion(canvas, model, sun, camera, viewer, motion)
        lastAspect = undefined
        previous = undefined
        viewer.getPlugin(BloomPlugin).pass.intensity = room ? 0.12 : exhibit === 'coupe' ? 0.13 : 0.05
        applyEffects(settings)
        eye.fromArray(room ? [-0.82, 0.06, 1] : stages[name].view)
        setTime(studios[name].value)
        fit()
        viewer.renderEnabled = true
        // Behind the preview: the ground's soft shadow, and the resolution for the cost of this scene.
        if (ground.bakedShadows) await bakeShadow(id)
        if (id === revision) await findBudget(name)
        if (disposed || id !== revision) return
        reveal()
        await viewer.nextFrame()
        if (!disposed && !viewer.renderEnabled) throw new Error('Could not render ' + url)
    }

    // Each pass replays the same arc, stepping by rendered frames, not elapsed time.
    // Measure the wall time between presented frames, including the display's refresh limit.
    const up = new Vector3(0, 1, 0)
    viewer.addEventListener('preFrame', ({deltaTime}) => {
        frameId++
        // Here, before the frame is drawn: resizing clears the canvas, so after it the page would show a blank frame.
        if (refit && onResolution && !onFrame && !inspecting && !exposing && canvasPixels()) {
            refit = false
            applyBudget()
        }
        weather?.step(deltaTime, time)
        subject?.step(deltaTime)
        if (!onFrame) return
        camera.position.copy(eye).applyAxisAngle(up, 0.3 * Math.sin(frame++ * 0.05)).add(camera.target)
        camera.lookAt(camera.target)
        camera.setDirty()
    })
    viewer.addEventListener('postRender', () => {
        if (inspecting) return
        const now = performance.now()
        const start = previous
        previous = now
        // Exclude pauses when progressive rendering settles or the tab hides.
        const consecutive = lastFrame === frameId - 1
        lastFrame = frameId
        if (start === undefined || !consecutive || now <= start) return
        const report = onFrame || listener
        report?.(now - start)
    })

    return {
        load,
        setTime,
        setActive(active) {
            previous = undefined
            if (!active) stopReveal()
            viewer.enabled = active
            syncMotion()
        },
        setEffects(options) {
            settings = options
            if (!onFrame && !inspecting) applyEffects(settings)
        },
        /** The slider's value. One that this viewer reported itself is set already. */
        setResolution(value) {
            if (value === percent) return
            onResolution = undefined
            setPercent(value)
        },
        /** Lowers the resolution on a GPU that can't keep up, and reports it as the slider's percentage */
        autoResolution(callback) {
            onResolution = callback
        },
        setGI(intensity, rays) {
            gi.pass.intensity = intensity
            customRays = rays
            viewer.setDirty()
        },
        setZoom(zoom) {
            camera.zoom = zoom
            camera.updateProjectionMatrix()
            camera.setDirty()
        },
        async photograph() {
            // Read within the render frame. The WebGL drawing buffer is not preserved.
            const id = revision
            exposing = true
            try {
                viewer.setDirty()
                for (let i = 0; i < 8; i++) {
                    if (!await viewer.nextFrame() || disposed || revision !== id || !viewer.enabled) {
                        throw new Error('Exposure interrupted')
                    }
                }
            } finally {
                exposing = false
            }
            const print = document.createElement('canvas')
            print.width = canvas.width
            print.height = canvas.height
            const ctx = print.getContext('2d')
            ctx.fillStyle = studios[exhibit].backdrop
            ctx.fillRect(0, 0, print.width, print.height)
            ctx.drawImage(canvas, 0, 0)
            return print.toDataURL('image/jpeg', 0.96)
        },
        async inspect(signal) {
            inspecting = signal
            stopReveal()
            camera.controls.stopDamping?.()
            camera.setInteractions(false, 'layers')
            syncMotion()
            const width = canvas.width, height = canvas.height
            try {
                return await captureLayers(canvas, overscan, async options => {
                    applyEffects(options)
                    // Wait for the same number of progressive samples per exposure.
                    for (let i = 0; i < 8; i++) {
                        if (!await viewer.nextFrame() || disposed || signal.aborted ||
                            width !== canvas.width || height !== canvas.height) {
                            throw new Error('Capture interrupted')
                        }
                    }
                })
            } finally {
                if (!disposed && inspecting === signal) {
                    inspecting = undefined
                    previous = undefined
                    camera.setInteractions(true, 'layers')
                    applyEffects(settings)
                    syncMotion()
                }
            }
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
            syncMotion()
            camera.setInteractions(!callback, 'benchmark')
        },
        dispose() {
            disposed = true
            stopReveal()
            canvas.removeEventListener('pointerdown', stopReveal)
            motion.removeEventListener('change', syncMotion)
            weather?.dispose()
            subject?.dispose()
            viewer.renderManager.removeEventListener('resize', fit)
            listener = onFrame = onResolution = undefined
            spots.clear()
            emitters.clear()
            ground.material.map?.dispose()
            if (ground.material.normalMap !== lake) ground.material.normalMap?.dispose()
            lake?.dispose()
            viewer.dispose()
        },
    }
}
