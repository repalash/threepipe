import {
    _testFinish, _testStart, ACESFilmicToneMapping, Color, DirectionalLight2, GBufferPlugin, HemisphereLight2, PCFSoftShadowMap, ProgressivePlugin, RuntimeGeneratorPlugin,
    SSAAPlugin, SSAOPlugin, ThreeViewer, TonemapPlugin, Vector3,
} from 'threepipe'
import {BloomPlugin, DepthOfFieldPlugin} from '@threepipe/webgi-plugins'
import {buildScene, HOME} from './scene.js'
import {STRENGTH, SUN} from './style.js'
import {curve, sharpBand} from './picture.js'

// Gablecrown's look lab: one small scene and the seven ingredients of a bright, painted, miniature look, each with its
// own switch and strength, over the game's look as it was ("Before"). The light and the materials do the work
// (style.ts), then the tone curve and a glow, the blur last.
//
// URL: ?step=N (the first N ingredients on), ?clean=1 (no panel), ?frames=N. window.__lab drives it (tools/looklab.mjs).

export const INGREDIENTS = [
    ['shade', 'Violet-blue shade'], ['whites', 'White, glowing pale surfaces'], ['greens', 'Emerald greens'], ['simple', 'Painted, simple surfaces'],
    ['accents', 'Pure accents'], ['blur', 'Miniature blur'], ['dense', 'Dense planting'],
] as const
type Key = typeof INGREDIENTS[number][0]

async function init() {
    const q = new URLSearchParams(location.search), info = document.getElementById('info')!
    const phone = Math.min(innerWidth, innerHeight) < 640
    if (q.get('clean') === '1') document.body.classList.add('clean')
    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement, msaa: true, renderScale: Math.min(phone ? 1.5 : 2, Number(q.get('scale')) || devicePixelRatio),
        plugins: [GBufferPlugin, SSAOPlugin, ProgressivePlugin, SSAAPlugin, BloomPlugin, DepthOfFieldPlugin],
    })
    viewer.renderManager.stableNoise = true
    viewer.renderManager.renderer.shadowMap.type = PCFSoftShadowMap
    viewer.scene.setBackgroundColor('#abb9c5')
    viewer.addPluginSync(RuntimeGeneratorPlugin)
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr').catch(e => console.warn('environment', e))
    const P = {
        ssao: viewer.getPlugin(SSAOPlugin)!, bloom: viewer.getPlugin(BloomPlugin)!, dof: viewer.getPlugin(DepthOfFieldPlugin)!, tonemap: viewer.getPlugin(TonemapPlugin)!,
        progressive: viewer.getPlugin(ProgressivePlugin)!,
    }
    P.tonemap.toneMapping = ACESFilmicToneMapping
    const tone = curve(viewer), band = sharpBand(P.dof as any)
    P.progressive.maxFrameCount = Number(q.get('frames')) || (phone ? 16 : 32)

    // the sun over the lane's far end: the cottage's front lit, its gable and the garden's near side in shade
    const target = new Vector3(HOME.x + 0.2, 1.2, HOME.z - 3.4)
    const sun = new DirectionalLight2(0xffe4bf, 4.6)
    sun.position.copy(target).addScaledVector(new Vector3(-0.6, 0.7, -0.52).normalize(), 50)
    sun.lookAt(target)
    sun.castShadow = true
    sun.shadowMapSize.setScalar(phone ? 2048 : 4096)
    sun.shadowNear = 1
    sun.shadowFar = 110
    sun.shadowFrustum = 40
    sun.shadow.bias = -0.0002
    sun.shadow.normalBias = 0.02
    const sky = new HemisphereLight2('#d5e6ff', '#c6ad90', 1.02)
    viewer.scene.addObject(sun, {addToRoot: true})
    viewer.scene.addObject(sky, {addToRoot: true})

    const lab = await buildScene(phone)
    viewer.scene.addObject(lab.root, {addToRoot: true})

    // a long lens from high up (38° down), a little to the side of the cottage's front
    const cam = viewer.scene.mainCamera
    cam.autoNearFar = false
    cam.near = 5
    cam.far = 140
    cam.fov = 20
    const look = () => {
        // about 20 m across on a wide screen, 11 m on a tall one
        const aspect = innerWidth / innerHeight, d = Math.max(36, 11 / (2 * Math.tan(Math.PI / 18) * aspect)), p = 38 * Math.PI / 180, yaw = 0.6
        cam.target.copy(target)
        cam.position.set(target.x + Math.sin(yaw) * Math.cos(p) * d, target.y + Math.sin(p) * d, target.z - Math.cos(yaw) * Math.cos(p) * d)
        cam.updateProjectionMatrix()
        cam.setDirty()
    }
    look()
    /** the camera at a place of the scene, `d` metres off, for a close look (tools/looklab.mjs) */
    const close = (x: number, y: number, z: number, d: number, yaw = 0.6, pitch = 30) => {
        const p = pitch * Math.PI / 180
        cam.near = 1
        cam.fov = 36
        cam.target.set(x, y, z)
        cam.position.set(x + Math.sin(yaw) * Math.cos(p) * d, y + Math.sin(p) * d, z - Math.cos(yaw) * Math.cos(p) * d)
        cam.updateProjectionMatrix()
        cam.setDirty()
        P.dof.enabled = false
        viewer.setDirty()
    }

    const value = Object.fromEntries(INGREDIENTS.map(([k]) => [k, 1])) as Record<Key, number>
    const on = Object.fromEntries(INGREDIENTS.map(([k]) => [k, true])) as Record<Key, boolean>
    const mix = (a: string, b: string, k: number) => new Color(a).lerp(new Color(b), k)
    const at = (a: number, b: number, k: number) => a + (b - a) * k
    function apply() {
        const s = Object.fromEntries(INGREDIENTS.map(([k]) => [k, on[k] ? value[k] : 0])) as Record<Key, number>
        STRENGTH.shade.value = s.shade
        STRENGTH.whites.value = s.whites
        STRENGTH.greens.value = s.greens
        STRENGTH.simple.value = s.simple
        STRENGTH.accents.value = s.accents
        // 1: the sky fills with blue-violet and the ground gives lilac back, not sand; the sunset map steps back
        sky.color.copy(mix('#d5e6ff', '#b4c0ff', s.shade))
        sky.groundColor.copy(mix('#c6ad90', '#a89cd8', s.shade))
        sky.intensity = at(1.02, 1.35, s.shade)
        viewer.scene.environmentIntensity = at(0.3, 0.12, s.shade)
        // 2: a nearly white sun, a tone curve that keeps colours pure up to white, a soft glow
        sun.color.copy(mix('#ffe4bf', '#fff3e2', s.whites))
        sun.intensity = at(4.6, 5.0, s.whites)
        SUN.value = (sun.color.r * 0.2126 + sun.color.g * 0.7152 + sun.color.b * 0.0722) * sun.intensity
        tone.value = s.whites
        P.tonemap.exposure = at(1.05, 1.08, s.whites)
        P.tonemap.saturation = 0.95
        P.tonemap.contrast = 1.04
        P.bloom.enabled = true
        Object.assign(P.bloom.pass, {intensity: at(0.1, 0.22, s.whites), threshold: at(1.6, 0.92, s.whites)})
        P.ssao.pass!.intensity = at(0.45, 0.3, s.simple)
        Object.assign(P.ssao.pass!, {occlusionWorldRadius: 1.1, falloff: 1.3, numSamples: 11})
        lab.clothes(s.accents)
        lab.density(s.dense)
        // 6: sharp from the lane's people to the cottage's back wall, soft beyond the far fence and at the nearest corner
        P.dof.enabled = s.blur > 0
        band.value = 5.7
        Object.assign(P.dof.pass, {depthRange: 5, nearBlurScale: 0.9 * s.blur, farBlurScale: 0.3 * s.blur})
        P.dof.setFocalPoint(target, false)
        viewer.renderManager.resetShadows()
        viewer.setDirty()
        const n = INGREDIENTS.filter(([k]) => s[k] > 0).length
        document.getElementById('before')!.setAttribute('aria-pressed', String(n === 0))
        document.getElementById('all')!.setAttribute('aria-pressed', String(n === INGREDIENTS.length))
        info.textContent = n ? `${n} of ${INGREDIENTS.length} on · ${(lab.triangles / 1e6).toFixed(1)} M triangles` : 'As it was, before any of them'
    }

    // ── the panel: a switch and a strength an ingredient
    const rows = document.getElementById('rows')!, inputs = new Map<Key, [HTMLInputElement, HTMLInputElement]>()
    for (const [k, name] of INGREDIENTS) {
        const row = document.createElement('div'), label = document.createElement('label'), box = document.createElement('input'), range = document.createElement('input')
        row.className = 'row'
        box.type = 'checkbox'
        range.type = 'range'
        range.min = '0'
        range.max = '1'
        range.step = '0.05'
        range.setAttribute('aria-label', name + ', strength')
        label.append(box, name)
        row.append(label, range)
        rows.append(row)
        inputs.set(k, [box, range])
        box.onchange = () => { on[k] = box.checked; apply() }
        range.oninput = () => { value[k] = Number(range.value); on[k] = box.checked = value[k] > 0; apply() }
    }
    const step = (n: number) => {
        INGREDIENTS.forEach(([k], i) => {
            on[k] = i < n
            value[k] = 1
            const [box, range] = inputs.get(k)!
            box.checked = on[k]
            range.value = '1'
        })
        apply()
    }
    // "Before" and back again to the switches as they were
    let kept: Record<Key, boolean> | null = null
    document.getElementById('before')!.onclick = () => {
        if (kept) Object.assign(on, kept)
        else { kept = {...on}; for (const [k] of INGREDIENTS) on[k] = false }
        if (INGREDIENTS.some(([k]) => on[k])) kept = null
        for (const [k] of INGREDIENTS) inputs.get(k)![0].checked = on[k]
        apply()
    }
    document.getElementById('all')!.onclick = () => { kept = null; step(INGREDIENTS.length) }
    const fold = document.getElementById('fold')!
    const setFold = (f: boolean) => { document.body.classList.toggle('folded', f); fold.textContent = f ? 'Show list' : 'Hide list' }
    fold.onclick = () => setFold(!document.body.classList.contains('folded'))
    setFold(phone)
    addEventListener('resize', look)
    step(q.has('step') ? Number(q.get('step')) : INGREDIENTS.length)

    ;(window as any).__lab = {viewer, plugins: P, sun, sky, lab, step, close, on, value, apply, INGREDIENTS, get progress() { return {frame: viewer.renderManager.frameCount, of: P.progressive.maxFrameCount} }}
}

_testStart()
init().catch(e => {
    console.error(e)
    document.getElementById('info')!.textContent = 'Could not start: ' + (e?.message ?? e)
}).finally(_testFinish)
