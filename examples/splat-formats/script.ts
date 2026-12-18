import {
    _testFinish,
    _testStart,
    CameraView,
    CameraViewPlugin,
    CanvasTexture,
    downloadBlob,
    EasingFunctions,
    IObject3D,
    LoadingScreenPlugin,
    OrbitControls3,
    SRGBColorSpace,
    ThreeViewer,
    Vector3,
} from 'threepipe'
import {GaussianSplattingPlugin, isSplatMesh, ISplatObject} from '@threepipe/plugin-gaussian-splatting'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'

/** For hosts without CORS headers: adds `access-control-allow-origin: *` */
const CORS_PROXY = 'https://generic-cors-proxy.repalash.workers.dev/'

/**
 * One file per format, with its credit. Change the URLs here to host the files elsewhere.
 * `view`: the camera position for the file (it is centered at the origin and scaled to a radius of 1), looking at
 * `target` (default the origin). `up`: the up direction of a file that is not y-up (it is loaded as it is and turned
 * so that this direction is up), instead of the loader's default orientation.
 */
const FORMATS: {format: string, name: string, url: string, credit: string, view: number[], target?: number[], up?: number[]}[] = [
    {
        format: '.splat', name: 'Bonsai',
        url: 'https://samples.threepipe.org/splat/bonsai.splat',
        credit: 'Bonsai from the <a href="https://jonbarron.info/mipnerf360/" target="_blank" rel="noopener">Mip-NeRF 360</a> dataset, trained with 3D Gaussian Splatting.',
        view: [0.55, 0.3, 1.5],
    },
    {
        format: '.spz', name: 'Butterfly',
        url: 'https://sparkjs.dev/assets/splats/butterfly.spz',
        credit: 'Butterfly, a sample of <a href="https://github.com/sparkjsdev/spark" target="_blank" rel="noopener">Spark</a> (MIT License).',
        view: [0, 0.5, 3.2],
    },
    {
        format: 'compressed .ply', name: 'Guitar',
        url: 'https://playcanvas.vercel.app/static/assets/splats/guitar.compressed.ply',
        credit: 'Guitar, from the <a href="https://github.com/playcanvas/engine/tree/main/examples/assets/splats" target="_blank" rel="noopener">PlayCanvas engine examples</a>.',
        view: [1.8, 0.4, 2.3],
    },
    {
        format: '.sog', name: 'Bicycle',
        url: 'https://playcanvas.vercel.app/static/assets/splats/bicycle.sog',
        credit: 'Bicycle, from the <a href="https://github.com/playcanvas/engine/tree/main/examples/assets/splats" target="_blank" rel="noopener">PlayCanvas engine examples</a>.',
        view: [2.1, 0.35, 0.6],
    },
    {
        format: '.ksplat', name: 'Bonsai (trimmed)',
        // no CORS headers on the host
        url: CORS_PROXY + 'https://projects.markkellogg.org/threejs/assets/data/bonsai/bonsai_trimmed.ksplat',
        credit: 'Bonsai (trimmed), from the <a href="https://github.com/mkkellogg/GaussianSplats3D" target="_blank" rel="noopener">GaussianSplats3D</a> demo by Mark Kellogg.',
        // the scene is not y-up: its up direction. The camera up of the GaussianSplats3D bonsai demo
        // (0.019, -0.758, -0.652) leaves the table leaning by about 10 degrees, this one was set by eye from it
        up: [0.1004, -0.7601, -0.6421],
        // the file has faint splats around the bonsai, which make its bounds larger: a closer view
        view: [0.1, 0.22, 1.8], target: [0, 0.12, 0],
    },
    {
        format: 'glTF', name: 'Butterfly as KHR_gaussian_splatting',
        // made in the page: the .spz file exported to a glb with KHR_gaussian_splatting, then loaded
        url: '',
        credit: 'The Spark butterfly (.spz) exported to a glb with <a href="https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Khronos/KHR_gaussian_splatting" target="_blank" rel="noopener">KHR_gaussian_splatting</a> in this page, then loaded from it.',
        view: [0, 0.5, 3.2],
    },
]

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    renderScale: 'auto',
    plugins: [LoadingScreenPlugin],
})
const plugin = viewer.addPluginSync(GaussianSplattingPlugin)
viewer.scene.setBackgroundColor('#ffffff') // multiplies the background image
viewer.scene.background = gradientTexture('#2d3342', '#0d0e13')

const cameraViews = viewer.getOrAddPluginSync(CameraViewPlugin)
const controls = viewer.scene.mainCamera.controls as OrbitControls3 | undefined
if (controls) controls.autoRotateSpeed = 0.8

const $ = (id: string) => document.getElementById(id)!

let current: IObject3D | undefined // the loaded object (a splat, or the root of a glb)
let currentIndex = -1
let loadId = 0 // a newer load cancels the result of an older one

/** Downloaded sizes, from the asset importer's progress events */
const sizes = new Map<string, number>()
viewer.assetManager.importer.addEventListener('importFile', (e) => {
    const bytes = e.totalBytes || e.loadedBytes
    if (e.path && bytes) sizes.set(e.path, bytes)
})

function findSplat(obj?: IObject3D): ISplatObject | undefined {
    let found: ISplatObject | undefined
    obj?.traverse(o => {
        if (!found && isSplatMesh(o)) found = o as ISplatObject
    })
    return found
}

/** Export a splat object to a glb, with its splats (KHR_gaussian_splatting), not only its URL */
async function exportGlb(obj: IObject3D) {
    const mode = plugin.gltfExport
    plugin.gltfExport = 'always'
    try {
        return await viewer.export(obj, {exportExt: 'glb'})
    } finally {
        plugin.gltfExport = mode
    }
}

/** Load a file, a URL or a glb blob, replacing the current object, and frame it */
async function show(index: number, source: string | File, sizeHint?: number) {
    selectId++
    const id = ++loadId
    const item = FORMATS[index]
    currentIndex = index
    document.querySelectorAll<HTMLButtonElement>('#formats button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)))
    $('credit').innerHTML = item.credit
    $('stat-format').textContent = typeof source === 'string' ? item.format : 'glb'
    for (const s of ['size', 'splats', 'sh']) $('stat-' + s).textContent = '–'
    $('stat-time').textContent = 'loading…'
    $('stat-time').dataset.loading = ''

    // free the previous splats (Spark's textures and buffers)
    current?.dispose()
    current = undefined

    const start = performance.now()
    const up = typeof source === 'string' ? item.up : undefined
    const obj = await viewer.load<IObject3D>(source, up ? {autoCenter: false, autoScale: false, splat: {flipY: false}} : {autoCenter: true, autoScale: true, autoScaleRadius: 1})
    if (id !== loadId) { // switched to another format while this one loaded
        obj?.dispose()
        return
    }
    if (!obj) {
        $('stat-time').textContent = 'failed (see the console)'
        return
    }
    current = obj
    const splat = findSplat(obj)
    await obj._loadingPromise
    await splat?._loadingPromise
    if (id !== loadId) return
    if (up) {
        // turn the file's up direction to +y, then center and scale it as the others
        obj.quaternion.setFromUnitVectors(new Vector3(...up).normalize(), new Vector3(0, 1, 0))
        obj.updateMatrix()
        obj.autoCenter?.()
        obj.autoScale?.(1)
    }
    delete $('stat-time').dataset.loading
    $('stat-time').textContent = ((performance.now() - start) / 1000).toFixed(2) + ' s'
    const size = sizeHint ?? (typeof source === 'string' ? sizes.get(source) : source.size)
    $('stat-size').textContent = size ? (size / 1024 / 1024).toFixed(2) + ' MB' : '–'
    if (splat) {
        $('stat-splats').textContent = splat.numSplats.toLocaleString()
        const sh = splat.splats?.getNumSh() ?? 0
        $('stat-sh').textContent = sh ? 'degree ' + sh : 'none'
    }
    // not awaited: the file is ready, the camera moves on
    cameraViews.animateToView(portraitView(item.name, new Vector3(...item.view), new Vector3(...(item.target ?? [0, 0, 0]))), 1200, EasingFunctions.easeInOutSine)
}

let selectId = 0

async function select(index: number) {
    if (index === currentIndex && current) return
    const id = ++selectId
    const item = FORMATS[index]
    if (item.url) return show(index, item.url)
    // glTF: import the .spz (not added to the scene), write it to a glb in memory, then load the glb
    $('stat-time').textContent = 'writing the glb…'
    $('stat-time').dataset.loading = ''
    const spz = await viewer.import<ISplatObject>(FORMATS[1].url)
    await spz?._loadingPromise
    const glb = spz && id === selectId ? await exportGlb(spz) : undefined
    spz?.dispose()
    if (!glb || id !== selectId) return // failed, or another format was selected meanwhile
    return show(index, new File([glb], 'butterfly.glb'), glb.size)
}

// the glb round trip of the current splats
let lastGlb: Blob | undefined
$('btn-export').addEventListener('click', async() => {
    const splat = findSplat(current)
    if (!splat) return
    lastGlb = await exportGlb(splat)
    if (lastGlb) downloadBlob(lastGlb, (FORMATS[currentIndex].name.split(' ')[0] || 'splats').toLowerCase() + '.glb')
})
$('btn-reload').addEventListener('click', async() => {
    const splat = findSplat(current)
    if (!splat) return
    const glb = await exportGlb(splat)
    if (!glb) return
    lastGlb = glb
    const index = currentIndex
    currentIndex = -1
    await show(index, new File([glb], 'splats.glb'), glb.size)
})

const rotate = $('chk-rotate') as HTMLInputElement
rotate.addEventListener('change', () => {
    if (controls) controls.autoRotate = rotate.checked
    viewer.setDirty()
})

// the format buttons, and the number keys
const chips = $('formats')
FORMATS.forEach((f, i) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.innerHTML = `<kbd>${i + 1}</kbd>${f.format}`
    b.title = f.name
    b.addEventListener('click', () => select(i))
    chips.appendChild(b)
})
window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement) return
    const i = parseInt(e.key) - 1
    if (i >= 0 && i < FORMATS.length) select(i)
})

async function init() {
    const ui = viewer.addPluginSync(TweakpaneUiPlugin)
    ui.setupPluginUi(GaussianSplattingPlugin)

    viewer.scene.mainCamera.position.set(0, 1, 6)
    viewer.scene.mainCamera.setDirty()
    await select(0)
}

/**
 * A radial gradient image, for the scene background
 */
function gradientTexture(inner: string, outer: string) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 512
    const ctx = canvas.getContext('2d')!
    const g = ctx.createRadialGradient(256, 200, 0, 256, 256, 400)
    g.addColorStop(0, inner)
    g.addColorStop(1, outer)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 512, 512)
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    return texture
}

/**
 * A camera view that fits a portrait screen (a phone) too: the camera moves back so the subject fits the width, and
 * looks a little lower so the subject is above the card at the bottom of the page.
 */
function portraitView(name: string, position: Vector3, target: Vector3) {
    const aspect = viewer.canvas.clientWidth / Math.max(1, viewer.canvas.clientHeight)
    if (aspect < 1) {
        const k = Math.min(2.2, 1.15 / aspect)
        const offset = position.clone().sub(target)
        target = target.clone()
        target.y -= offset.length() * 0.12 * (k - 1)
        position = offset.multiplyScalar(k).add(target)
    }
    return new CameraView(name, position, target)
}

_testStart()
init().finally(_testFinish)
