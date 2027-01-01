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

async function init() {
    const workshop: Workshop = await import(/* @vite-ignore */ moduleUrl)
    const canvas = el<HTMLCanvasElement>('mcanvas'), dialog = el<HTMLDialogElement>('worlds')
    const seed = el<HTMLInputElement>('seed'), lod = el<HTMLSelectElement>('lod')
    const url = new URL(location.href), options = url.searchParams
    const initial = options.get('view') ?? ''
    let view = views.includes(initial) ? initial : 'garage'
    if (/^\d+$/.test(options.get('seed') ?? '') && Number(options.get('seed')) <= 0xffffffff) seed.value = String(Number(options.get('seed')))
    if (/^[0-3]$/.test(options.get('lod') ?? '')) lod.value = options.get('lod')!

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
    scene.add(ground, sun, new HemisphereLight(0xfff4f1, 0xffcfaa, 1.53))
    let current: tp.Group
    const render = () => renderer.render(scene, camera)
    orbit.addEventListener('change', () => { if (!dialog.open) render() })

    function frame() {
        const pc = view === 'computer', inside = view === 'inside'
        const span = pc ? 0.74 : 8
        camera.fov = pc ? 16 : 27
        camera.updateProjectionMatrix()
        scene.background = new tp.Color(pc ? 0xd9bda6 : 0xece9e0)
        contact.visible = pc
        sun.shadow.radius = pc ? 14 : 3
        const distance = pc ? 2.64 * Math.max(1, 0.98 / camera.aspect) :
            (inside ? 7.8 : 21) * Math.max(1, 1.32 / camera.aspect)
        orbit.target.set(inside ? -1.4 : pc ? -0.018 : 0, pc ? 0.157 : inside ? 1.22 : 1.97, inside ? -1.62 : pc ? 0.069 : 0)
        camera.position.set(pc ? 0.42 : 0.7, inside ? 0.32 : pc ? 0.365 : 0.68, 1)
            .setLength(distance).add(orbit.target)
        orbit.minDistance = pc ? 0.18 : 1
        orbit.maxDistance = distance * 2
        sun.position.set(-span, span * 1.7, span * 0.9)
        Object.assign(sun.shadow.camera, {left: -span, right: span, top: span, bottom: -span, near: 0.01, far: span * 5})
        sun.shadow.camera.updateProjectionMatrix()
        sun.shadow.normalBias = span * 0.001
        orbit.update()
        render()
    }

    function resize() {
        if (dialog.open) return
        const {clientWidth: w, clientHeight: h} = canvas
        if (!w || !h) return
        crop.style.width = Math.min(w, h * (view === 'computer' ? 965 / 1024 : 1.5)) + 'px'
        renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
        renderer.setSize(w, h, false)
        camera.aspect = w / h
        camera.updateProjectionMatrix()
        frame()
    }

    // Piece UVs are in metres. Share one set of images across seed and LOD changes.
    const loader = new tp.TextureLoader()
    let maps: {color: tp.Texture, roughness: tp.Texture, room: tp.Texture} | undefined
    let requested = false
    const applyMaps = (group: tp.Group) => {
        const textures = maps
        if (!textures) return
        group.getObjectByName('Terminal')?.traverse(o => {
            if (!(o instanceof Mesh) || !(o.material instanceof tp.MeshStandardMaterial)) return
            const m = o.material
            if (m.userData.role === 'abs') {
                m.map = textures.color
                m.roughnessMap = m.bumpMap = textures.roughness
                m.roughness = 1
                m.bumpScale = 0.00032
                m.color.lerp(new tp.Color(0xffffff), 0.55)
            } else if (m.userData.role === 'glass') {
                m.envMap = textures.room
                m.envMapIntensity = 5.1
                m.envMapRotation.set(0.02, 0, 0)
            } else if (m.userData.role === 'paint') {
                m.roughnessMap = textures.roughness
                m.roughness = 0.78
                m.bumpMap = textures.roughness
                m.bumpScale = 0.00008
            } else return
            m.needsUpdate = true
        })
    }
    async function loadMaps() {
        requested = true
        const [color, roughness, room] = await Promise.all(['abs-color', 'abs-roughness', 'workshop-light']
            .map(name => loader.loadAsync(references + 'maps/' + name + '.png')))
        for (const texture of [color, roughness]) {
            texture.wrapS = texture.wrapT = tp.RepeatWrapping
            texture.repeat.set(4, 4)
            texture.anisotropy = 4
        }
        color.colorSpace = room.colorSpace = tp.SRGBColorSpace
        room.mapping = tp.EquirectangularReflectionMapping
        maps = {color, roughness, room}
        canvas.dataset.maps = 'ready'
        if (!dialog.open && Number(lod.value) === 3) {
            applyMaps(current)
            render()
        }
    }
    function make(world: number, detail: number) {
        const result = workshop.generate({provided: {threepipe: tp}, seed: world, params: {view, lod: detail}})
        if (view !== 'garage' && detail === 3) {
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
        el('name').textContent = view === 'computer' ? 'CRT terminal' : identity.garage.name + (view === 'inside' ? ' · Workbench' : ' · Garage')
        const part = view === 'garage' ? identity.garage.panels + ' panels' : identity.computer.vents + ' vents'
        el('metrics').textContent = part + '  ·  ' + triangles.toLocaleString('en-US') + ' triangles'
        const original = references + 'source/' + (view === 'garage' ? 'garage' : 'desks') + '.jpg'
        const target = references + 'images/' + (view === 'computer' ? '01-Terminal' : view === 'inside' ? '05-Bench' : '00-Starting-garage') + '.png'
        el<HTMLAnchorElement>('source').href = original
        const comparing = options.has('compare')
        main.classList.toggle('compare', comparing)
        compare.setAttribute('aria-pressed', String(comparing))
        if (comparing) {
            el<HTMLImageElement>('original').src = el<HTMLAnchorElement>('game').href = original
            el<HTMLImageElement>('plate').src = el<HTMLImageElement>('photo').src = el<HTMLAnchorElement>('reference').href = target
            crop.classList.toggle('terminal', view === 'computer')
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

    for (const tab of tabs) tab.onclick = () => {
        view = tab.dataset.view!
        show(true)
    }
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
