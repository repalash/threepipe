import {
    _testFinish,
    _testStart,
    CameraView,
    CameraViewPlugin,
    EasingFunctions,
    LoadingScreenPlugin,
    OrbitControls3,
    Raycaster,
    ThreeViewer,
    Vector2,
    Vector3,
} from 'threepipe'
import {GaussianSplattingPlugin, ISplatObject} from '@threepipe/plugin-gaussian-splatting'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'

/**
 * The scenes, `.rad` files (Spark's paged level of detail format) streamed with range requests: only the pages of
 * splats needed for the view are downloaded. Change the URLs here to host the files elsewhere.
 */
const SCENES = {
    cozy: {
        url: 'https://storage.googleapis.com/forge-dev-public/asundqui/rad/260217/cozy-spaceship_2-lod.rad',
        credit: 'Cozy spaceship, a .rad sample of <a href="https://sparkjs.dev/" target="_blank" rel="noopener">Spark</a> (World Labs).',
        // [position, look at]: an overview from above, then a room inside
        intro: [[-6, 5, 0.5], [-6, -7, 0]],
        start: [[2, -6.7, 2], [2, -6.7, 1]],
        speed: 2, // units per second
    },
    coit: {
        url: 'https://storage.googleapis.com/forge-dev-public/asundqui/rad/260217/coit-40m-sh1-lod.rad',
        credit: 'Coit Tower (San Francisco), 51M splats, a .rad sample of <a href="https://sparkjs.dev/" target="_blank" rel="noopener">Spark</a> (World Labs).',
        // the scale and the view of Spark's on-demand example (examples/on-demand in its repository)
        scale: 10,
        intro: [[-5.2, 6.5, -5], [0.588, 1.781, 0.187]],
        start: [[-0.858, 2.203, -1.128], [0.588, 1.781, 0.187]],
        speed: 1.5,
    },
} satisfies Record<string, {url: string, credit: string, scale?: number, intro: number[][], start: number[][], speed: number}>
type SceneName = keyof typeof SCENES

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    renderScale: 'auto',
    plugins: [LoadingScreenPlugin],
})
const splats = viewer.addPluginSync(GaussianSplattingPlugin)
viewer.scene.setBackgroundColor('#06070b')

const camera = viewer.scene.mainCamera
const cameraViews = viewer.getOrAddPluginSync(CameraViewPlugin)
const $ = (id: string) => document.getElementById(id)!

let current: ISplatObject | undefined
let currentName: SceneName = 'cozy'
let totalSplats = 0

async function loadScene(name: SceneName) {
    currentName = name
    const scene = SCENES[name]
    document.querySelectorAll<HTMLButtonElement>('.scenes button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.scene === name)))
    $('credit').innerHTML = scene.credit
    totalSplats = 0

    // free the previous scene: its SplatMesh, its pages and its pending requests
    current?.dispose()
    current = undefined

    // a .rad file: the header is read now, the pages while rendering (no autoScale: first-person, in the file's units)
    const splat = await viewer.load<ISplatObject>(scene.url)
    if (!splat || currentName !== name) {
        splat?.dispose()
        return
    }
    current = splat
    if ('scale' in scene) {
        splat.scale.setScalar(scene.scale)
        splat.updateMatrix()
    }
    splat.paged?.getRadMeta().then(({meta}) => totalSplats = meta.count)

    // intro: the overview, then fly in once the first splats are drawn
    setView(scene.intro)
    await splat._loadingPromise
    if (current !== splat) return
    cameraViews.animateToView(view(scene.start), 2500, EasingFunctions.easeInOutSine) // not awaited
}

function view([p, t]: number[][]) {
    return new CameraView('view', new Vector3(...p), new Vector3(...t))
}

function setView([p, t]: number[][]) {
    camera.position.set(p[0], p[1], p[2])
    camera.target.set(t[0], t[1], t[2])
    camera.setDirty()
}

// region first-person navigation: the orbit controls turn the camera around a target just in front of it

const controls = camera.controls as OrbitControls3 | undefined
if (controls) {
    controls.enableZoom = false
    controls.enablePan = false
    controls.minDistance = 0.001
    controls.rotateSpeed = -0.35 // drag the view, not the world
}

const keys = new Set<string>()
window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return
    keys.add(e.code)
    if (e.shiftKey) keys.add('Shift')
})
window.addEventListener('keyup', (e) => {
    keys.delete(e.code)
    if (!e.shiftKey) keys.delete('Shift')
})
window.addEventListener('blur', () => keys.clear())

const forward = new Vector3(), right = new Vector3(), move = new Vector3(), up = new Vector3(0, 1, 0)
let lastTime = performance.now()

/** Moves the camera and its target together, in the view direction */
function moveCamera(f: number, r: number, u: number, distance: number) {
    if (!f && !r && !u) return
    forward.subVectors(camera.target, camera.position).normalize()
    right.crossVectors(forward, up).normalize()
    move.set(0, 0, 0).addScaledVector(forward, f).addScaledVector(right, r).addScaledVector(up, u)
    if (move.lengthSq() < 1e-8) return
    move.normalize().multiplyScalar(distance)
    camera.position.add(move)
    camera.target.copy(camera.position).add(forward.multiplyScalar(0.01))
    camera.setDirty()
}

viewer.addEventListener('preFrame', () => {
    const now = performance.now()
    const dt = Math.min(0.1, (now - lastTime) / 1000)
    lastTime = now
    if (!keys.size) return
    const k = (...codes: string[]) => codes.some(c => keys.has(c)) ? 1 : 0
    const f = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown')
    const r = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft')
    const u = k('KeyE', 'PageUp') - k('KeyQ', 'PageDown')
    // setDirty in moveCamera renders the next frame too, so the camera keeps moving while a key is held
    moveCamera(f, r, u, SCENES[currentName].speed * (keys.has('Shift') ? 3 : 1) * dt)
})

const canvas = viewer.canvas
canvas.addEventListener('wheel', (e) => {
    e.preventDefault()
    moveCamera(-Math.sign(e.deltaY), 0, 0, SCENES[currentName].speed * 0.4)
}, {passive: false})

// double-click (double-tap): raycast the splats (Spark's raycast, on the splats drawn) and fly to the hit
const raycaster = new Raycaster()
const pointer = new Vector2()
canvas.addEventListener('dblclick', async(e) => {
    if (!current) return
    const rect = canvas.getBoundingClientRect()
    pointer.set((e.clientX - rect.left) / rect.width * 2 - 1, -(e.clientY - rect.top) / rect.height * 2 + 1)
    raycaster.setFromCamera(pointer, camera)
    const hit = raycaster.intersectObject(current, false)[0]
    if (!hit) return
    const dir = hit.point.clone().sub(camera.position)
    const stop = Math.min(dir.length() * 0.6, SCENES[currentName].speed * 2) // stop before the surface
    const position = camera.position.clone().addScaledVector(dir.normalize(), dir.length() > 0 ? stop : 0)
    const target = position.clone().addScaledVector(dir, 0.01)
    await cameraViews.animateToView(new CameraView('fly', position, target), 900, EasingFunctions.easeInOutSine)
})

// endregion

// stats: read from Spark (the paged splats of the object and the pager of the plugin's renderer), 4 times a second
setInterval(() => {
    const paged = current?.paged
    const pager = splats.spark?.pager
    $('stat-total').textContent = totalSplats ? totalSplats.toLocaleString() : '–'
    $('stat-drawn').textContent = paged ? paged.numSplats.toLocaleString() : '–'
    const pages = pager ? pager.pageToSplatsChunk.filter(Boolean).length : 0
    $('stat-pages').textContent = pager ? `${pages} / ${pager.maxPages} (${(pages * pager.pageSplats / 1e6).toFixed(1)}M splats)` : '–'
    const fetching = !!pager?.isPending()
    const el = $('stat-fetching')
    el.textContent = !paged ? '–' : fetching ? 'loading pages…' : 'idle'
    el.dataset.state = fetching ? 'on' : 'off'
}, 250)

document.querySelectorAll<HTMLButtonElement>('.scenes button').forEach(b => b.addEventListener('click', () => {
    const name = b.dataset.scene as SceneName
    if (name !== currentName || !current) loadScene(name)
}))

async function init() {
    const ui = viewer.addPluginSync(TweakpaneUiPlugin)
    // Level of detail and LoD splat scale: how many splats Spark draws (and so which pages it fetches)
    ui.setupPluginUi(GaussianSplattingPlugin, {expanded: window.innerWidth > 600}) // collapsed on a phone

    await loadScene('cozy')
}

_testStart()
init().finally(_testFinish)
