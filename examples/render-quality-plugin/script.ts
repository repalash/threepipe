import {_testFinish, _testStart, DirectionalLight2, IObject3D, LoadingScreenPlugin, ThreeViewer} from 'threepipe'
import {RenderQualityPlugin} from '@threepipe/webgi-plugins'
import {SCENES} from './scenes.js'

// One plugin and nothing to set. In the address: ?scene=town&quality=high&off (the engine's defaults)&still (no camera ride)&count=400 (in the crowd and the stress test)

type Quality = 'auto' | 'low' | 'medium' | 'high' | 'ultra'

async function init() {
    const options = new URLSearchParams(location.search), get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

    const viewer = new ThreeViewer({
        canvas: get<HTMLCanvasElement>('mcanvas'),
        plugins: [LoadingScreenPlugin, RenderQualityPlugin],
    })
    const quality = viewer.getPlugin(RenderQualityPlugin)!
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr', {setBackground: true})

    // a sun as anyone would write it: no shadow setting at all
    const sun = new DirectionalLight2(0xfff0dc, 5)
    sun.position.set(30, 42, 18)
    sun.lookAt(0, 0, 0)
    sun.castShadow = true
    sun.name = 'sun'
    viewer.scene.addObject(sun, {addToRoot: true}) // (not among the models, which the scenes replace)

    const camera = viewer.scene.mainCamera
    // (no ride for one who asks for less motion, nor in the picture tests, which wait for a still picture)
    const testing = !!(window as any).TESTING, calm = options.has('still') || testing || matchMedia('(prefers-reduced-motion: reduce)').matches
    let scene = SCENES[options.get('scene') ?? ''] ? options.get('scene')! : 'street', time = 0, ride = !calm
    const place = () => {
        const {round, high, at} = SCENES[scene], angle = 0.6 + time * 0.12
        camera.position.set(Math.cos(angle) * round, high, Math.sin(angle) * round)
        camera.target.set(0, at, 0)
        camera.setDirty()
    }
    const open = async(id: string) => {
        scene = id
        const s = SCENES[id]
        viewer.scene.disposeSceneModels()
        sun.intensity = s.sun
        viewer.scene.environmentIntensity = s.around
        if (s.load) await s.load(viewer)
        else await viewer.load<IObject3D>(s.url!, {autoCenter: true, autoScale: true, autoScaleRadius: 30})
        // (the lights that a model brings are left out: every scene has the one sun, but the night's own lamps)
        if (id !== 'night') viewer.scene.modelRoot.traverse(o => { if ((o as any).isLight) o.visible = false })
        place()
    }

    // a slow ride round the scene, until someone takes the camera
    viewer.canvas.addEventListener('pointerdown', () => { ride = false })
    viewer.addEventListener('preFrame', (e: {deltaTime?: number}) => {
        if (!ride) return
        time += Math.min(100, e.deltaTime ?? 16) / 1000
        place()
    })

    const scenes = get<HTMLSelectElement>('scene'), levels = get<HTMLSelectElement>('quality'), toggle = get<HTMLButtonElement>('plugin'), state = get('state')
    for (const [id, s] of Object.entries(SCENES)) scenes.add(new Option(s.name, id))
    for (const l of ['auto', 'low', 'medium', 'high', 'ultra']) levels.add(new Option(l[0].toUpperCase() + l.slice(1), l))
    scenes.value = scene
    quality.quality = levels.value = [...levels.options].some(o => o.value === options.get('quality')) ? options.get('quality') as Quality : testing ? 'medium' : 'auto'
    scenes.onchange = () => { ride = !calm; void open(scenes.value) }
    levels.onchange = () => { quality.quality = levels.value as Quality; show() }
    toggle.onclick = () => { quality.enabled = !quality.enabled; show() }

    let frames = 0, since = performance.now(), fps = 0
    const show = () => {
        toggle.textContent = quality.enabled ? 'Plugin on' : 'Plugin off'
        toggle.setAttribute('aria-pressed', String(quality.enabled))
        levels.disabled = !quality.enabled
        state.textContent = (quality.enabled ? `${quality.level}, ${Math.round(viewer.renderManager.renderScale * 100)}% pixels` : 'engine defaults') + (fps ? `, ${fps} fps` : ', at rest')
    }
    viewer.addEventListener('postRender', () => { frames++ })
    setInterval(() => {
        const now = performance.now()
        fps = Math.round(frames * 1000 / (now - since))
        frames = 0
        since = now
        show()
    }, 1000)
    quality.addEventListener('qualityChange', show)
    if (options.has('off')) quality.enabled = false

    await open(scene)
    show()
    Object.assign(window, {renderQuality: {viewer, quality, open, sun}}) // for measuring, see the tests
}

_testStart()
init().finally(_testFinish)
