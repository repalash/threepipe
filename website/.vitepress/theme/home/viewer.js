import {captureLayers} from './layers.js'
import {studioMotion, studios} from './studios.js'
import {courtyardMotion} from './courtyard.js'
import {environmentUrl} from './assets.js'
import {loadThreepipeWebgi} from '../load-scripts.js'

const viewpoints = {
    courtyard: [-0.82, 0.06, 1],
    lamp: [0.12, -0.07, 1],
    copper: [0.1, 0.055, 1],
    olive: [0.14, 0.045, 1],
    pagoda: [0.49, 0.035, 1],
    coupe: [0.8, 0.061, 1],
}

// The same threepipe + WebGI build used by the live examples in the plugin docs.
export async function createViewer(canvas, {editor = false} = {}) {
    await loadThreepipeWebgi()
    const {ThreeViewer, DirectionalLight2, HemisphereLight2, GBufferPlugin, GLTFMeshOptDecodePlugin, ProgressivePlugin, SSAAPlugin, Vector3, Box3} = window.threepipe
    const {BloomPlugin, VelocityBufferPlugin, SSGIPlugin, SSReflectionPlugin, AdvancedGroundPlugin} = window['@threepipe/webgi-plugins']
    const gi = editor ? null : new SSGIPlugin()
    const ssr = editor ? null : new SSReflectionPlugin()
    const viewer = new ThreeViewer({
        canvas,
        rgbm: false, // keep the alpha channel for compositing against the page
        renderScale: 'auto',
        maxRenderScale: 2,
        cacheImportedAssets: false,
        plugins: [GLTFMeshOptDecodePlugin, new ProgressivePlugin(16), SSAAPlugin, GBufferPlugin, BloomPlugin, ...(gi ? [VelocityBufferPlugin, ssr, gi] : [])],
    })
    const {scene} = viewer
    const ground = viewer.addPluginSync(AdvancedGroundPlugin)
    ground.bakedShadows = false
    ground.groundReflection = true
    // The shadow catcher normally makes unshadowed pixels transparent.
    // Keep the reflected image there too, fading only at the floor perimeter.
    ground.material.registerMaterialExtensions([{
        shaderExtender(shader) {
            shader.fragmentShader = shader.fragmentShader.replace('#include <tonemapping_fragment>', `
                #ifdef USE_UV
                    float radius = length(vUv - 0.5);
                    gl_FragColor.a = opacity * (1.0 - smoothstep(0.13, 0.38, radius));
                #endif
                #include <tonemapping_fragment>
            `)
        },
        isCompatible: () => true,
    }])

    const water = {value: 0}
    ground.material.registerMaterialExtensions([{
        priority: -10,
        extraUniforms: {lakeWave: water},
        computeCacheKey: () => exhibit === 'pagoda' ? 'lake' : 'floor',
        shaderExtender(shader) {
            if (exhibit !== 'pagoda') return
            // Perturb both the central reflection sample and the blur taps.
            shader.fragmentShader = 'uniform float lakeWave;\n' + shader.fragmentShader
                .replace(/float mip\s*=\s*getSpecularMIPLevel/, `
                    float ring = length(vUv - .5);
                    float phase = 800. * ring + 15. * lakeWave;
                    float slope = sin(phase) * lakeWave * .003 + .002 * sin(vUv.y * 1360. + 2. * sin(vUv.x * 75.));
                    vec2 lakeUV = vRefUv.xy + vRefUv.w * vec2(.25, 1.) * slope;
                    float mip = getSpecularMIPLevel`)
                .replace('vRefUv.xy/vRefUv.w', 'lakeUV/vRefUv.w')
                .replace(/ofs\s*=\s*vRefUv.xy\s*\+/, 'ofs = lakeUV +')
        },
        isCompatible: () => true,
    }])

    function setGround(size, room) {
        const span = Math.max(size.x, size.y, size.z)
        ground.size = span * 3
        // Positive offsets lower the reflector. Keep it clear of coplanar faces.
        ground.yOffset = span * 0.0005
        ground.physicalReflections = true
        ground.bakedShadows = editor || exhibit === 'coupe' || exhibit === 'olive'
        if (ground.bakedShadows) {
            ground.shadowBaker.maxFrameNumber = 32
            ground.shadowBaker.smoothShadow = true
        }
        const floor = ground.material
        // Reuse the courtyard limestone. Its normal and color textures share
        // the paving mesh's UV scale, so give the larger floor its own repeat.
        const stone = room && model.getObjectByName('Paving')?.material
        for (const key of ['map', 'normalMap']) {
            floor[key]?.dispose()
            floor[key] = stone ? stone[key].clone() : null
            floor[key]?.repeat.setScalar(7)
        }
        floor.normalScale.setScalar(0.28)
        floor.transparent = true
        floor.opacity = editor ? 0.36 : room ? 0.9 : exhibit === 'pagoda' ? 0.96 : exhibit === 'coupe' ? 0.93 : 0.66
        floor.color.set(editor ? 0x433831 : studios[exhibit].floor)
        floor.metalness = room ? 0 : 0.07
        floor.roughness = room ? 0.34 : exhibit === 'olive' ? 0.56 : exhibit === 'coupe' ? 0.185 : 0.115
        floor.setDirty()
    }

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
        sun.castShadow = !editor
        sun.shadowFrustum = 13
        sun.shadow.normalBias = 0.008
        if (!courtyard) {
            // Aimed by studioMotion for the studios and by setTime for the docs scene.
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
    let overscan = 0, lastAspect, listener, lastFrame, frameId = 0, savedPosition
    let settings = {bounce: true, reflections: true, occlusion: true, split: 0}

    // Both inline passes read the same screen-space boundary. No second viewer
    // or snapshot is needed, so the two halves always share a camera and time.
    function applyEffects({bounce, reflections, occlusion, split}) {
        if (!gi) return
        gi.enabled = bounce || occlusion
        ssr.enabled = reflections
        gi.pass.giEnabled = bounce
        gi.pass.power = occlusion ? 1.1 : 0
        gi.pass.split = ssr.pass.split = split ? (split + overscan) / (1 + overscan) : 0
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
        } else if (exhibit && !editor) {
            subject?.update(value)
        } else {
            sky.intensity = 0.32
            // DirectionalLight2 shines along its rotation (its target is a child at 0, 0, -1), not at a target point.
            sun.position.set(-5, 6, -4)
            sun.lookAt(0, 0, 0)
            sun.intensity = 1 + day
            scene.environmentIntensity = 0.47 + day * 0.55
        }
        viewer.setDirty()
    }

    // An opening camera move, never an idle loop. Stop as soon as the
    // visitor takes control, starts a measurement or leaves the viewport.
    const motion = window.matchMedia('(prefers-reduced-motion: no-preference)')
    let revealFrame, inspecting, customRays
    // Moving frames have no accumulated samples. Keep the full-resolution
    // buffers and spend more rays as soon as progressive refinement begins.
    if (gi) viewer.addEventListener('preRender', () => {
        gi.pass.rayCount = customRays ?? (viewer.renderManager.frameCount === 0 && !inspecting ? 3 : 6)
    })
    function stopReveal() {
        cancelAnimationFrame(revealFrame)
    }
    function reveal() {
        if (editor || !motion.matches || !viewer.enabled) return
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

    function fit() {
        if (!model || !canvas.clientHeight || !canvas.clientWidth) return
        sizeReflection()
        // The desktop courtyard extends under the copy to catch the sun.
        // Keep the model and the comparison divider in the original viewport.
        const widthPx = courtyard ? canvas.parentElement.clientWidth : canvas.clientWidth
        const aspect = widthPx / canvas.clientHeight
        const extra = canvas.clientWidth / widthPx - 1
        if (lastAspect === aspect && extra === overscan) return
        overscan = extra
        camera.filmOffset = -camera.getFilmWidth() * Math.tan(camera.fov * Math.PI / 360) * aspect * extra
        camera.updateProjectionMatrix()
        if (!onFrame && !inspecting) applyEffects(settings)
        stopReveal()
        const direction = lastAspect && camera.position.clone().sub(camera.target)
        lastAspect = aspect
        const size = bounds.getSize(new Vector3())
        eye.normalize()
        const width = Math.hypot(size.x, size.z)
        const height = size.y + width * Math.abs(eye.y)
        const distance = Math.max(width / aspect, height) / (2 * Math.tan(camera.fov * Math.PI / 360))
        // The coupe's long axis already contributes to the projected width.
        const padding = courtyard ? 1.02 : editor ? 1.05 : 0.96
        camera.controls.minPolarAngle = exhibit === 'coupe' ? Math.PI * 70 / 180 : 0
        if (exhibit === 'coupe') eye.setLength(Math.max(5.78, 8.54 / aspect))
        else if (exhibit === 'olive') eye.setLength(Math.max(2.28, 2.66 / aspect))
        else if (exhibit === 'pagoda') eye.setLength(Math.max(26.7, 25 / aspect))
        else eye.setLength(distance * padding + size.z / 2)
        // Allow low views of the lamp shade without orbiting under the floor.
        const clearance = camera.target.y - bounds.min.y
        camera.controls.maxPolarAngle = Math.acos(-0.9 * clearance / eye.length())
        // Include the floor between the camera and model. Clipping at the
        // model bounds cuts a horizontal line across low-angle reflections.
        const radius = size.length() * 0.55 + bounds.getCenter(new Vector3()).distanceTo(camera.target)
        camera.autoNearFar = false
        camera.near = Math.max(0.01, Math.min(eye.length() * 0.1, eye.length() - radius))
        camera.far = eye.length() + radius * 3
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
        if (!room && !studio) {
            studio = viewer.import(environmentUrl)
                .catch(error => console.warn('Could not load studio lighting', error))
        }
        // The models are meshopt-compressed. GLTFLoader2 reads window.MeshoptDecoder when it parses, so wait for the
        // decoder the plugin started loading with the viewer.
        await viewer.getPlugin(GLTFMeshOptDecodePlugin).initialize()
        const [next, environment] = await Promise.all([viewer.import(url), room ? null : studio])
        if (disposed || id !== revision) {
            next?.dispose()
            return
        }
        if (!next?.isObject3D) throw new Error('Cannot load ' + url)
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
        bounds.getCenter(camera.target)
        setGround(bounds.getSize(new Vector3()), room)
        if (room) camera.target.set(0, 1.82, 0)
        if (name === 'pagoda') camera.target.set(0, 4.22, 0)
        if (name === 'coupe') camera.target.set(-0.17, 0.61, 0.17)
        if (name === 'olive') camera.target.set(0.073, 0.438, 0)
        if (name === 'copper' || name === 'lamp') camera.target.y *= 0.93
        prepareLights()
        if (!room && !editor) subject = studioMotion(name, canvas, model, viewer, sky, sun, water)
        subject?.pause(!motion.matches || !viewer.enabled || !!onFrame || !!inspecting)
        if (room) weather = courtyardMotion(canvas, model, sun, camera, viewer, motion)
        lastAspect = undefined
        previous = undefined
        viewer.getPlugin(BloomPlugin).pass.intensity = room ? 0.12 : exhibit === 'coupe' ? 0.13 : 0.05
        applyEffects(settings)
        eye.fromArray(viewpoints[name])
        setTime(editor ? time : studios[name].value)
        fit()
        viewer.renderEnabled = true
        reveal()
        await viewer.nextFrame()
        if (!disposed && !viewer.renderEnabled) throw new Error('Could not render ' + url)
    }

    // Each pass replays the same arc, stepping by rendered frames, not elapsed time.
    // Measure the wall time between presented frames, including the display's refresh limit.
    const up = new Vector3(0, 1, 0)
    viewer.addEventListener('preFrame', ({deltaTime}) => {
        frameId++
        weather?.step(deltaTime, time)
        subject?.step(deltaTime)
        if (!onFrame) return
        camera.position.copy(eye).applyAxisAngle(up, 0.3 * Math.sin(frame++ * 0.05)).add(camera.target)
        camera.lookAt(camera.target)
        camera.setDirty()
    })
    viewer.addEventListener('postRender', () => {
        if (inspecting || !onFrame && !listener) return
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
            syncMotion()
        },
        setEffects(options) {
            settings = options
            if (!onFrame && !inspecting) applyEffects(settings)
        },
        setResolution(percent) {
            viewer.renderManager.renderScale = nativeScale * percent / 100
            previous = undefined
            viewer.setDirty()
        },
        setGI(intensity, rays) {
            gi.pass.intensity = intensity
            customRays = rays
            viewer.setDirty()
        },
        setLamp(lit) {
            const diffuser = model?.getObjectByName('Opal')?.material
            if (!diffuser) return
            diffuser.emissiveIntensity = lit ? 4.2 : 0
            diffuser.setDirty()
        },
        setZoom(zoom) {
            camera.zoom = zoom
            camera.updateProjectionMatrix()
            camera.setDirty()
        },
        async photograph() {
            // Read within the render frame. The WebGL drawing buffer is not preserved.
            const id = revision
            viewer.setDirty()
            for (let i = 0; i < 8; i++) {
                if (!await viewer.nextFrame() || disposed || revision !== id || !viewer.enabled) {
                    throw new Error('Exposure interrupted')
                }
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
            listener = onFrame = undefined
            spots.clear()
            emitters.clear()
            ground.material.map?.dispose()
            ground.material.normalMap?.dispose()
            viewer.dispose()
        },
    }
}
