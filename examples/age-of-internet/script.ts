import * as tp from 'threepipe'
import {_testFinish, _testStart, DirectionalLight, HemisphereLight, Mesh, OrbitControls, PerspectiveCamera, Scene, WebGLRenderer} from 'threepipe'

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const here = import.meta.url
const moduleUrl = new URL('../../generators/dist/model-internet.js', here).href
const references = 'https://files.threepipe.org/p/age-of-internet/references/v1/'
const views = ['garage', 'inside', 'computer']

interface Workshop {
    generate(input: {provided: {threepipe: typeof tp}, seed: number, params: {lod: number, view: string}}): {
        object: tp.Group
        extras: {triangles: number, identity: {garage: {name: string, panels: number}, computer: {vents: number}}}
    }
}

function release(group: tp.Group) {
    group.removeFromParent()
    group.traverse(o => {
        if (!(o instanceof Mesh)) return
        o.geometry.dispose()
        o.material.dispose()
    })
}

// The handling mask is sampled in the same metre-based UVs as the original ABS grain.
// Local coordinates keep the ageing fixed when the terminal is moved onto a bench.
function finishSurface(material: tp.MeshStandardMaterial, wear: tp.Texture, screen: boolean) {
    material.customProgramCacheKey = () => screen ? 'crt-glass-v3' : 'crt-abs-v3'
    material.onBeforeCompile = shader => {
        shader.uniforms.wear = {value: wear}
        shader.vertexShader = 'varying vec3 localPosition; varying vec2 surfaceUv;\n' + shader.vertexShader
            .replace('#include <begin_vertex>', `#include <begin_vertex>
                localPosition = position;
                surfaceUv = uv * 3.33;`)
        shader.fragmentShader = 'varying vec3 localPosition; varying vec2 surfaceUv; uniform sampler2D wear;\n' +
            shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
                vec3 p = localPosition;
                float dirt = clamp(1.0 - texture2D(wear, surfaceUv).r, 0.0, 1.0);
                ${screen ? `
                    vec2 glass = (p.xy - vec2(-.038, .237)) / vec2(.141, .112);
                    float centre = max(0., 1. - .7 * dot(glass, glass));
                    diffuseColor.rgb *= .24 + .9 * centre;
                    totalEmissiveRadiance += vec3(.008, .018, .008) * centre + .04 * dirt;
                    vec2 offset = (p.xy - vec2(-.13, .3)) / vec2(.012, .016);
                    totalEmissiveRadiance += vec3(.01, .065, .035) * exp(-dot(offset, offset));
                ` : `
                    float rim = smoothstep(.177, .232, abs(p.x)) + 1. - smoothstep(.016, .095, p.y);
                    float knob = min(length(p.xy - vec2(.166,.312)), length(p.xy - vec2(.169,.237)));
                    float nearControl = (1. - smoothstep(.02, .062, knob)) * step(.08, p.z);
                    float palm = smoothstep(.36, .43, p.z);
                    float stain = clamp(dirt * (1.6 + .9 * rim + 1.5 * nearControl + palm), 0., .85);
                    diffuseColor.rgb *= 1. - stain * vec3(.75,.88,.99);
                    diffuseColor.rgb *= 1. - nearControl * .34;
                `}
            `)
    }
}

async function init() {
    const workshop: Workshop = await import(/* @vite-ignore */ moduleUrl)
    const canvas = el<HTMLCanvasElement>('mcanvas'), dialog = el<HTMLDialogElement>('worlds')
    const seed = el<HTMLInputElement>('seed'), lod = el<HTMLSelectElement>('lod')
    const url = new URL(location.href), options = url.searchParams
    const initial = options.get('view') ?? ''
    let view = views.includes(initial) ? initial : 'garage'
    if (/^\d+$/.test(options.get('seed') ?? '') && Number(options.get('seed')) <= 0xffffffff) seed.value = String(Number(options.get('seed')))
    if (/^[0-3]$/.test(options.get('lod') ?? '')) lod.value = options.get('lod')!

    const angle = el<HTMLSelectElement>('angle')
    angle.value = options.get('angle') ?? 'hero'
    if (angle.selectedIndex < 0) angle.value = 'hero'
    const deskOnly = () => view === 'computer' && angle.value === 'desk'
    const installed = () => view === 'computer' && (angle.value === 'bench' || angle.value === 'game')
    angle.onchange = () => show(true)
    const compare = el('compare'), crop = el('crop'), wipe = el<HTMLInputElement>('wipe')
    const main = document.querySelector('main')!
    wipe.oninput = () => {
        el('overlay').style.clipPath = 'inset(0 ' + (100 - wipe.valueAsNumber) + '% 0 0)'
    }
    compare.onclick = () => {
        if (options.has('compare')) options.delete('compare')
        else options.set('compare', '1')
        show(true)
    }

    // One renderer for the inspection view and all 25 thumbnails. Only draw on changes.
    const renderer = new WebGLRenderer({canvas, antialias: true})
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = tp.VSMShadowMap
    const scene = new Scene(), camera = new PerspectiveCamera(27, 1, 0.01, 180)
    const orbit = new OrbitControls(camera, canvas)
    orbit.maxPolarAngle = Math.PI * 0.49
    const ground = new Mesh(new tp.PlaneGeometry(250, 250), new tp.ShadowMaterial({opacity: 0.32}))
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -0.001
    ground.receiveShadow = true
    // Two soft footprints on the inspection floor, excluded from the portable generator.
    const contact = new Mesh(new tp.PlaneGeometry(1.6, 1.6), new tp.ShaderMaterial({
        transparent: true, depthWrite: false,
        vertexShader: `varying vec2 floorXZ;
            void main() {
                floorXZ = vec2(position.x, -position.y);
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
            }`,
        fragmentShader: `varying vec2 floorXZ;
            float contact(float z, vec2 halfSize) {
                vec2 d = abs(floorXZ - vec2(0., z)) - halfSize + .022;
                float outside = max(0., length(max(d, 0.)) - .022);
                return .42 * exp(-outside * 86.) + .26 * exp(-outside * 21.);
            }
            void main() {
                float shade = contact(-.053, vec2(.211, .177)) + contact(.353, vec2(.22, .08));
                gl_FragColor = vec4(.12, .048, .025, shade);
            }`,
    }))
    contact.rotation.x = -Math.PI / 2
    scene.add(contact)
    const sun = new DirectionalLight(0xffefde, 2.65)
    sun.castShadow = true
    sun.shadow.mapSize.set(1024, 1024)
    sun.shadow.bias = -0.00035
    sun.shadow.blurSamples = 12
    const edge = new DirectionalLight(0xfff1db, 1.65)
    edge.position.set(-1.8, 0.65, -0.9)
    // Aim the shadow map at the installed terminal in close-up.
    scene.add(sun.target)
    scene.add(ground, sun, edge, new HemisphereLight(0xfff4f1, 0xffcfaa, 1.53))
    let current: tp.Group
    const render = () => renderer.render(scene, camera)
    let framing = false
    orbit.addEventListener('change', () => { if (!dialog.open && !framing) render() })

    function frame() {
        const pc = view === 'computer', inside = view === 'inside'
        const onDesk = installed(), isolated = pc && !onDesk && !deskOnly()
        const rear = isolated && angle.value === 'rear', top = isolated && angle.value === 'top'
        const game = onDesk && angle.value === 'game'
        const span = deskOnly() ? 1.75 : isolated ? 0.74 : onDesk ? game ? 3.2 : 1.45 : 8
        camera.fov = pc ? 16 : 27
        camera.updateProjectionMatrix()
        scene.background = new tp.Color(isolated || deskOnly() ? 0xd9bda6 : 0xece9e0)
        edge.visible = pc
        contact.visible = pc && !deskOnly()
        if (onDesk) contact.position.set(-1.64, 0.9501, -1.62)
        else contact.position.set(0, 0, 0)
        sun.shadow.radius = isolated ? 14 : onDesk ? 5 : 3
        let distance: number
        if (pc) {
            if (deskOnly()) {
                orbit.target.set(0, 0.41, 0)
                camera.position.set(0.52, 0.41, 1)
                distance = 6.1 * Math.max(1, 1.33 / camera.aspect)
            } else if (onDesk) {
                orbit.target.set(game ? -1.4 : -1.64, game ? 0.97 : 1.1, -1.62)
                camera.position.set(0.66, game ? 1.67 : 0.45, 1)
                distance = (game ? 10.5 : 4.35) * Math.max(1, 1.15 / camera.aspect)
            } else if (rear || top) {
                orbit.target.set(0, 0.21, -0.07)
                camera.position.set(top ? 1.35 : -0.46, top ? 0.65 : 0.34, top ? -1.78 : -1)
                distance = (top ? 2.46 : 2.24) * Math.max(1, 1.12 / camera.aspect)
            } else {
                orbit.target.set(-0.018, 0.157, 0.069)
                camera.position.set(0.42, 0.365, 1)
                distance = 2.64 * Math.max(1, 0.98 / camera.aspect)
            }
        } else {
            orbit.target.set(inside ? -1.4 : 0, inside ? 1.22 : 1.97, inside ? -1.62 : 0)
            camera.position.set(0.7, inside ? 0.32 : 0.68, 1)
            distance = (inside ? 7.8 : 21) * Math.max(1, 1.32 / camera.aspect)
        }
        camera.position.setLength(distance).add(orbit.target)
        orbit.minDistance = pc ? 0.18 : 1
        orbit.maxDistance = distance * 2
        if (onDesk) sun.target.position.copy(orbit.target)
        else sun.target.position.set(0, 0, 0)
        sun.position.set(-span, span * 1.7, span * 0.9).add(sun.target.position)
        Object.assign(sun.shadow.camera, {left: -span, right: span, top: span, bottom: -span, near: 0.01, far: span * 5})
        sun.shadow.camera.updateProjectionMatrix()
        sun.shadow.normalBias = span * 0.001
        framing = true
        orbit.update()
        framing = false
        render()
    }

    function resize() {
        if (dialog.open) return
        const {clientWidth: w, clientHeight: h} = canvas
        if (!w || !h) return
        const ratio = crop.classList.contains('terminal') ? 965 / 1024 : crop.classList.contains('rear') ? 571 / 423 : 1.5
        crop.style.width = Math.min(w, h * ratio) + 'px'
        renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
        renderer.setSize(w, h, false)
        camera.aspect = w / h
        camera.updateProjectionMatrix()
        frame()
    }

    // Piece UVs are in metres. Share one set of images across seed and LOD changes.
    const loader = new tp.TextureLoader()
    let maps: {color: tp.Texture, roughness: tp.Texture, room: tp.Texture, wear: tp.Texture} | undefined
    let requested = false
    const applyMaps = (group: tp.Group) => {
        const textures = maps
        if (!textures) return
        group.getObjectByName('Terminal')?.traverse(o => {
            if (!(o instanceof Mesh) || !(o.material instanceof tp.MeshStandardMaterial)) return
            const m = o.material
            const role = m.userData.role
            if (role === 'abs') {
                finishSurface(m, textures.wear, false)
                m.map = textures.color
                m.roughnessMap = m.bumpMap = textures.roughness
                m.roughness = 0.82
                m.bumpScale = 0.00042
                m.color.lerp(new tp.Color(0xffffff), 0.8)
            } else if (role === 'glass') {
                finishSurface(m, textures.wear, true)
                m.roughness = 0.055
                m.envMap = textures.room
                m.envMapIntensity = 7
                m.envMapRotation.set(0.035, -0.29, -0.08)
            } else if (role === 'paint' || role === 'metal' || role === 'cord') {
                m.map = textures.wear
                m.roughnessMap = textures.roughness
                m.roughness = role === 'metal' ? 0.64 : 0.68
                m.bumpMap = textures.roughness
                m.bumpScale = 0.00012
                m.envMap = textures.room
                m.envMapIntensity = role === 'metal' ? 7 : 3
                if (role === 'paint') {
                    // The piece builder stores edge proximity in weather.x.
                    const {weather, position} = o.geometry.attributes
                    const colors = new Float32Array(position.count * 3)
                    for (let i = 0; i < position.count; i++) {
                        const polish = position.getZ(i) > 0.27 ? weather.getX(i) * 0.64 : 0
                        colors.fill(1 + polish, 3 * i, 3 * i + 3)
                    }
                    o.geometry.setAttribute('color', new tp.BufferAttribute(colors, 3))
                    m.vertexColors = true
                }
            } else return
            m.needsUpdate = true
        })
    }
    async function loadMaps() {
        requested = true
        const [color, roughness, room, wear] = await Promise.all(['abs-color', 'abs-roughness', 'small-window', 'handling-wear']
            .map(name => loader.loadAsync(references + 'maps/' + name + '.png')))
        for (const texture of [color, roughness, wear]) {
            texture.wrapS = texture.wrapT = tp.RepeatWrapping
            texture.repeat.set(4, 4)
            texture.anisotropy = 4
        }
        color.colorSpace = room.colorSpace = tp.SRGBColorSpace
        room.mapping = tp.EquirectangularReflectionMapping
        maps = {color, roughness, room, wear}
        canvas.dataset.maps = 'ready'
        if (!dialog.open && Number(lod.value) === 3) {
            applyMaps(current)
            render()
        }
    }
    let timber: {color: tp.Texture, relief: tp.Texture} | undefined
    let loadingTimber = false
    function applyWood(group: tp.Group) {
        const wood = timber
        if (!wood) return
        group.getObjectByName('Workbench')?.traverse(o => {
            if (!(o instanceof Mesh) || !(o.material instanceof tp.MeshStandardMaterial)) return
            const m = o.material
            if (m.userData.role !== 'wood') return
            m.map = wood.color
            m.bumpMap = wood.relief
            m.bumpScale = 0.0014
            m.roughness = 0.57
            m.color.lerp(new tp.Color(0xfff9ee), 0.78)
            m.needsUpdate = true
        })
    }
    async function loadWood() {
        loadingTimber = true
        const [color, relief] = await Promise.all(['bench-oak', 'bench-relief']
            .map(name => loader.loadAsync(references + 'maps/' + name + '.png')))
        for (const texture of [color, relief]) {
            texture.wrapS = texture.wrapT = tp.RepeatWrapping
            texture.repeat.set(1 / 1.84, 1 / 0.96)
            texture.anisotropy = 4
        }
        color.colorSpace = tp.SRGBColorSpace
        timber = {color, relief}
        canvas.dataset.wood = 'ready'
        if (!dialog.open && Number(lod.value) === 3 && current.getObjectByName('Workbench')) {
            applyWood(current)
            render()
        }
    }
    function make(world: number, detail: number) {
        const result = workshop.generate({provided: {threepipe: tp}, seed: world, params: {view: deskOnly() ? 'bench' : installed() ? 'inside' : view, lod: detail}})
        if (detail === 3 && result.object.getObjectByName('Workbench')) {
            if (!loadingTimber) loadWood().catch(error => {
                loadingTimber = false
                el('metrics').textContent += ' · Could not load oak maps'
                console.warn(error)
            })
            applyWood(result.object)
        }
        if (detail === 3 && result.object.getObjectByName('Terminal')) {
            if (!requested) loadMaps().catch(error => {
                requested = false
                el('metrics').textContent += ' · Could not load surface maps'
                console.warn(error)
            })
            applyMaps(result.object)
        }
        return result
    }
    const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-view]'))
    function show(reset = false) {
        const {object, extras: {identity, triangles}} = make(seed.valueAsNumber, Number(lod.value))
        if (current) release(current)
        scene.add(current = object)
        for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.view === view))
        angle.hidden = view !== 'computer'
        if (view === 'computer') options.set('angle', angle.value)
        else options.delete('angle')
        const pcName = deskOnly() ? 'Oak workbench' : installed() ? 'Terminal on workbench' : 'CRT terminal'
        el('name').textContent = view === 'computer' ? pcName : identity.garage.name + (view === 'inside' ? ' · Workbench' : ' · Garage')
        const part = deskOnly() ? '3 drawers' : view === 'garage' ? identity.garage.panels + ' panels' : identity.computer.vents + ' vents'
        el('metrics').textContent = part + '  ·  ' + triangles.toLocaleString('en-US') + ' triangles'
        const original = references + 'source/' + (view === 'garage' ? 'garage' : 'desks') + '.jpg'
        const sheet = view === 'garage' ? '00-Starting-garage' : view === 'inside' || installed() || deskOnly() ? '05-Bench' : '01-Terminal'
        const target = references + 'images/' + sheet + '.png'
        el<HTMLAnchorElement>('source').href = original
        const comparing = options.has('compare')
        main.classList.toggle('compare', comparing)
        compare.setAttribute('aria-pressed', String(comparing))
        if (comparing) {
            el<HTMLImageElement>('original').src = el<HTMLAnchorElement>('game').href = original
            el<HTMLImageElement>('plate').src = el<HTMLImageElement>('photo').src = el<HTMLAnchorElement>('reference').href = target
            crop.classList.toggle('terminal', sheet === '01-Terminal' && angle.value === 'hero')
            crop.classList.toggle('rear', sheet === '01-Terminal' && angle.value !== 'hero')
            if (reset) wipe.value = '0'
            wipe.dispatchEvent(new Event('input'))
        }
        options.set('seed', seed.value)
        options.set('lod', lod.value)
        options.set('view', view)
        history.replaceState(null, '', url)
        if (reset) resize()
        else render()
    }

    function selectView(event: MouseEvent) {
        view = (event.currentTarget as HTMLButtonElement).dataset.view!
        show(true)
    }
    for (const tab of tabs) tab.onclick = selectView
    el('reset').onclick = frame
    el('next').onclick = () => {
        seed.value = String((seed.valueAsNumber + 1) >>> 0)
        show()
    }
    seed.onchange = () => {
        seed.value = seed.value && seed.validity.valid ? String(seed.valueAsNumber) : options.get('seed')!
        show()
    }
    lod.onchange = () => show()

    // A cell is a snapshot of the actual model. Keep the live view out of the thumbnail pass.
    const grid = el('grid')
    let generation = 0
    el('open').onclick = async() => {
        const run = ++generation
        dialog.showModal()
        canvas.style.visibility = 'hidden'
        scene.remove(current)
        renderer.setPixelRatio(1)
        renderer.setSize(260, 182, false)
        camera.aspect = 260 / 182
        camera.updateProjectionMatrix()
        const start = seed.valueAsNumber
        for (let i = 0; i < 25; i++) {
            await new Promise(requestAnimationFrame)
            if (run !== generation) return
            const world = (start + i) >>> 0
            const {object} = make(world, 2)
            scene.add(object)
            frame()
            const photo = document.createElement('canvas')
            photo.width = canvas.width
            photo.height = canvas.height
            photo.getContext('2d')!.drawImage(canvas, 0, 0)
            release(object)
            const button = document.createElement('button')
            button.append(photo, String(world))
            button.onclick = () => {
                seed.value = String(world)
                dialog.close()
            }
            grid.appendChild(button)
        }
    }
    el('close').onclick = () => dialog.close()
    dialog.onclose = () => {
        generation++
        canvas.style.visibility = ''
        grid.replaceChildren()
        show(true)
    }
    window.addEventListener('resize', resize)
    show(true)
}

_testStart()
init().catch(error => {
    el('name').textContent = 'Cannot open the 3D workshop'
    el('metrics').textContent = String(error)
    throw error
}).finally(_testFinish)
