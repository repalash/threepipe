import * as tp from 'threepipe'
import {_testFinish, _testStart, DirectionalLight, HemisphereLight, Mesh, OrbitControls, PerspectiveCamera, Scene, WebGLRenderer} from 'threepipe'

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const here = import.meta.url
const moduleUrl = new URL('../../generators/dist/model-internet.js', here).href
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

    // One renderer for the inspection view and all 25 thumbnails. Only draw on changes.
    const renderer = new WebGLRenderer({canvas, antialias: true})
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = tp.PCFSoftShadowMap
    const scene = new Scene(), camera = new PerspectiveCamera(27, 1, 0.01, 180)
    const orbit = new OrbitControls(camera, canvas)
    orbit.maxPolarAngle = Math.PI * 0.49
    const ground = new Mesh(new tp.PlaneGeometry(250, 250), new tp.ShadowMaterial({opacity: 0.21}))
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -0.001
    ground.receiveShadow = true
    scene.background = new tp.Color('#ece9e0')
    const sun = new DirectionalLight(0xffedd2, 2.55)
    sun.castShadow = true
    sun.shadow.mapSize.set(1024, 1024)
    sun.shadow.bias = -0.00025
    scene.add(ground, sun, new HemisphereLight(0xe3eeff, 0xffe1c0, 1.75))
    let current: tp.Group
    const render = () => renderer.render(scene, camera)
    orbit.addEventListener('change', () => { if (!dialog.open) render() })

    function frame() {
        const pc = view === 'computer', inside = view === 'inside'
        const span = pc ? 0.74 : 8
        const distance = (pc ? 1.96 : inside ? 7.8 : 21) * Math.max(1, 1.32 / camera.aspect)
        orbit.target.set(inside ? -1.4 : 0, pc ? 0.18 : inside ? 1.22 : 1.97, inside ? -1.62 : 0)
        camera.position.set(pc ? 0.46 : 0.7, inside ? 0.32 : pc ? 0.44 : 0.68, 1)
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
        renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
        renderer.setSize(w, h, false)
        camera.aspect = w / h
        camera.updateProjectionMatrix()
        frame()
    }

    const make = (world: number, detail: number) =>
        workshop.generate({provided: {threepipe: tp}, seed: world, params: {view, lod: detail}})
    const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-view]'))
    function show(reset = false) {
        const {object, extras: {identity, triangles}} = make(seed.valueAsNumber, Number(lod.value))
        if (current) release(current)
        scene.add(current = object)
        for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.view === view))
        el('name').textContent = view === 'computer' ? 'CRT terminal' : identity.garage.name + (view === 'inside' ? ' · Workbench' : ' · Garage')
        const part = view === 'garage' ? identity.garage.panels + ' panels' : identity.computer.vents + ' vents'
        el('metrics').textContent = part + '  ·  ' + triangles.toLocaleString('en-US') + ' triangles'
        el<HTMLAnchorElement>('source').href = 'https://files.threepipe.org/p/age-of-internet/concept-art/single/' + (view === 'garage' ? 'garage' : 'desks') + '.jpg'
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
