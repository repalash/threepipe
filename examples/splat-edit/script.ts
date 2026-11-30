import {
    _testFinish,
    _testStart,
    CameraView,
    CameraViewPlugin,
    CanvasTexture,
    Color,
    EasingFunctions,
    LoadingScreenPlugin,
    Raycaster,
    SRGBColorSpace,
    ThreeViewer,
    Vector2,
    Vector3,
} from 'threepipe'
import {GaussianSplattingPlugin, ISplatObject, spark} from '@threepipe/plugin-gaussian-splatting'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'

/** The splat, change the URL here to host it elsewhere: Spark sample, MIT License */
const CAT_URL = 'https://sparkjs.dev/assets/splats/cat.spz'

/** Stamps of one stroke: Spark evaluates each signed distance shape for each splat, so a stroke has a limit */
const MAX_STAMPS = 160

type Mode = 'light' | 'paint' | 'erase'

/**
 * How each brush edits the splats. A Spark `SplatEdit` applies its shapes (here spheres, `SplatEditSdf`) with a blend
 * mode: `ADD_RGBA` adds the shape color, `SET_RGB` replaces the color, `MULTIPLY` multiplies (opacity 0 hides).
 */
const BRUSHES: Record<Mode, {blend: spark.SplatEditRgbaBlendMode, color: () => Color, opacity: number, preview: () => Color}> = {
    light: {
        blend: spark.SplatEditRgbaBlendMode.ADD_RGBA,
        color: () => new Color(0.55, 0.32, 0.1), // a warm glow
        opacity: 0, // adds no opacity
        preview: () => new Color(0.18, 0.1, 0.03),
    },
    paint: {
        blend: spark.SplatEditRgbaBlendMode.SET_RGB,
        color: () => new Color(paintColor.value), // the color input is sRGB, as Spark's splat colors
        opacity: 1, // keeps the opacity
        preview: () => new Color(paintColor.value).multiplyScalar(0.25),
    },
    erase: {
        blend: spark.SplatEditRgbaBlendMode.MULTIPLY,
        color: () => new Color(1, 1, 1),
        opacity: 0, // opacity times 0: hidden
        preview: () => new Color(0.25, 0.02, 0.02),
    },
}

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    renderScale: 'auto',
    plugins: [LoadingScreenPlugin],
})
viewer.addPluginSync(GaussianSplattingPlugin)
viewer.scene.setBackgroundColor('#ffffff') // multiplies the background image
viewer.scene.background = gradientTexture('#323848', '#0d0e13')

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const paintColor = $<HTMLInputElement>('paint-color')
const radiusInput = $<HTMLInputElement>('radius')
const softInput = $<HTMLInputElement>('soft')

let mode: Mode = 'light'
let cat: ISplatObject | undefined
const strokes: spark.SplatEdit[] = []

// the brush preview: one more edit, with one sphere at the pointer, a faint tint of the brush
const preview = new spark.SplatEdit({name: 'Brush preview', rgbaBlendMode: spark.SplatEditRgbaBlendMode.ADD_RGBA})
const previewSdf = new spark.SplatEditSdf({type: spark.SplatEditSdfType.SPHERE, opacity: 0})
preview.addSdf(previewSdf) // in the list of the edit, not its child: the shapes are placed in world space
preview.visible = false

function radius() {
    return parseFloat(radiusInput.value)
}

function updatePreview() {
    previewSdf.radius = radius()
    previewSdf.color.copy(BRUSHES[mode].preview())
    preview.softEdge = parseFloat(softInput.value) * radius()
    preview.ordering = Number.MAX_SAFE_INTEGER // on top of the strokes
    $('stat-brush').textContent = `${mode}, size ${radius().toFixed(2)}`
    viewer.setDirty() // Spark reads the edits when the viewer renders
}

function setMode(m: Mode) {
    mode = m
    document.querySelectorAll<HTMLButtonElement>('#modes button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === m)))
    updatePreview()
}

// region pointer: raycast the splats (Spark's raycast) and move the brush to the hit

const raycaster = new Raycaster()
const pointer = new Vector2()
const canvas = viewer.canvas

function hitPoint(e: PointerEvent): Vector3 | undefined {
    if (!cat) return
    const rect = canvas.getBoundingClientRect()
    pointer.set((e.clientX - rect.left) / rect.width * 2 - 1, -(e.clientY - rect.top) / rect.height * 2 + 1)
    raycaster.setFromCamera(pointer, viewer.scene.mainCamera)
    return raycaster.intersectObject(cat, false)[0]?.point
}

let stroke: spark.SplatEdit | undefined
let lastStamp: Vector3 | undefined

function stamp(point: Vector3) {
    if (!stroke || (stroke.sdfs?.length ?? 0) >= MAX_STAMPS) return
    if (lastStamp && lastStamp.distanceTo(point) < radius() * 0.35) return
    const brush = BRUSHES[mode]
    const sdf = new spark.SplatEditSdf({type: spark.SplatEditSdfType.SPHERE, radius: radius(), color: brush.color(), opacity: brush.opacity})
    // world space (not a child of the edit, which is in the cat): Spark applies the edits to the splats in world space
    sdf.position.copy(point)
    stroke.addSdf(sdf)
    lastStamp = point.clone()
    viewer.setDirty()
}

// capture phase on the container: a press on the cat starts a stroke and does not reach the orbit controls
const container = canvas.parentElement!
container.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target !== canvas) return
    const p = hitPoint(e)
    if (!p || !cat) return
    e.stopPropagation()
    canvas.setPointerCapture(e.pointerId)
    const brush = BRUSHES[mode]
    stroke = new spark.SplatEdit({name: 'Stroke ' + (strokes.length + 1), rgbaBlendMode: brush.blend, softEdge: parseFloat(softInput.value) * radius()})
    // an edit inside the SplatMesh applies to it only (not saved with it: the object writes no children)
    cat.add(stroke)
    strokes.push(stroke)
    lastStamp = undefined
    stamp(p)
    $('stat-strokes').textContent = String(strokes.length)
}, {capture: true})

let moveEvent: PointerEvent | undefined
container.addEventListener('pointermove', (e) => {
    if (e.target !== canvas) return
    // one raycast per frame at most
    if (!moveEvent) requestAnimationFrame(onMove)
    moveEvent = e
    if (stroke) e.stopPropagation()
}, {capture: true})

function onMove() {
    const e = moveEvent
    moveEvent = undefined
    if (!e) return
    const p = hitPoint(e)
    preview.visible = !!p
    if (p) {
        previewSdf.position.copy(p)
        if (stroke) stamp(p)
    }
    viewer.setDirty()
}

const endStroke = (e: PointerEvent) => {
    if (!stroke) return
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId)
    stroke = undefined
    e.stopPropagation()
}
container.addEventListener('pointerup', endStroke, {capture: true})
container.addEventListener('pointercancel', endStroke, {capture: true})
canvas.addEventListener('pointerleave', () => {
    preview.visible = false
    viewer.setDirty()
})

// endregion

function undo() {
    const s = strokes.pop()
    if (!s) return
    s.removeFromParent()
    $('stat-strokes').textContent = String(strokes.length)
    viewer.setDirty()
}

function clear() {
    for (const s of strokes) s.removeFromParent()
    strokes.length = 0
    $('stat-strokes').textContent = '0'
    viewer.setDirty()
}

document.querySelectorAll<HTMLButtonElement>('#modes button').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode as Mode)))
paintColor.addEventListener('input', () => setMode('paint'))
radiusInput.addEventListener('input', updatePreview)
softInput.addEventListener('input', updatePreview)
$('btn-undo').addEventListener('click', undo)
$('btn-clear').addEventListener('click', clear)
window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement && e.target.type !== 'range') return
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        undo()
    } else if (e.key === '1') setMode('light')
    else if (e.key === '2') setMode('paint')
    else if (e.key === '3') setMode('erase')
    else if (e.key === '[' || e.key === ']') {
        radiusInput.value = String(Math.min(0.4, Math.max(0.03, radius() * (e.key === ']' ? 1.2 : 1 / 1.2))))
        updatePreview()
    }
})

async function init() {
    cat = await viewer.load<ISplatObject>(CAT_URL, {autoCenter: true, autoScale: true, autoScaleRadius: 1})
    if (!cat) return
    await cat._loadingPromise
    cat.add(preview)
    updatePreview()

    const camera = viewer.scene.mainCamera
    camera.position.set(0, 0.8, 5)
    camera.target.set(0, 0, 0)
    camera.setDirty()
    viewer.getOrAddPluginSync(CameraViewPlugin).animateToView(
        portraitView('Cat', new Vector3(0.5, 0.3, 2.3), new Vector3(0, 0.05, 0)),
        1600, EasingFunctions.easeInOutSine,
    )

    const ui = viewer.addPluginSync(TweakpaneUiPlugin)
    ui.setupPluginUi(GaussianSplattingPlugin)
}

/**
 * A radial gradient image, for the scene background
 */
function gradientTexture(inner: string, outer: string) {
    const c = document.createElement('canvas')
    c.width = c.height = 512
    const ctx = c.getContext('2d')!
    const g = ctx.createRadialGradient(256, 200, 0, 256, 256, 400)
    g.addColorStop(0, inner)
    g.addColorStop(1, outer)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 512, 512)
    const texture = new CanvasTexture(c)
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
