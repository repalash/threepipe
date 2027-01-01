import {
    _testFinish, _testStart, captureVisualFrame, Color, compareVisualFrames, downloadBlob,
    Euler, GBufferPlugin, PerspectiveCamera, ThreeViewer, Vector3, Vector3Tuple, VisualFrame,
} from 'threepipe'
import {setupCameraModel} from '../visual-validation/fixture.js'
import {fitCamera, Landmark, Pose, project} from './camera-fit.js'
import {fitParameters} from './optimize.js'

const el = (id: string) => document.getElementById(id)!
const canvas = (id: string) => el(id) as HTMLCanvasElement
const preset = el('preset') as HTMLSelectElement
const diff = el('diff') as HTMLInputElement, pins = el('pins') as HTMLInputElement
const status = el('status')
const view = canvas('reference')
const {width, height} = view
const size = {width, height}
const world: Vector3Tuple[] = [
    [-0.94, 0.6, 0.54], [-1.14, 0.6, 0.54], [-0.74, 0.6, 0.54],
    [0.84, 0.61, 0.545], [1.08, 0.61, 0.545],
    [-1.2, 0.85, 0.39], [1.2, 0.85, 0.39], [-1.2, 0.85, -0.39], [1.2, 0.85, -0.39],
    [-1.28, -0.78, 0.42], [1.28, -0.78, 0.42],
]
const initial: Pose = {position: [0, 0, 6], rotation: [0, 0, 0], fov: 30}
const defaults = {lensX: 0, shutterY: 1.01}
const ranges: Record<keyof typeof defaults, [number, number]> = {lensX: [-0.6, 0.6], shutterY: [0.90, 1.12]}

// Generate a controlled reference. Only the image, its mask and the pairs of points leave this function.
async function makeReference(index: number, render: (pose: Pose, parts: typeof defaults) => Promise<VisualFrame>) {
    const [x, y, z, tilt, fov, lensX, shutterY] = [
        [2.95, 1.65, 5.15, 0, 26, 0.395, 1.073],
        [-3.35, 1.22, 4.95, 0, 28, -0.445, 0.937],
        [1.15, 2.1, 6.3, -0.14, 25, -0.247, 1.105],
    ][index]
    const c = new PerspectiveCamera(fov, width / height)
    c.position.set(x, y, z)
    c.lookAt(0, 0.06, 0)
    c.rotateZ(tilt)
    c.updateMatrixWorld()
    const e = new Euler().setFromQuaternion(c.quaternion, 'YXZ')
    const {data, mask} = await render({position: [x, y, z], rotation: [e.x, e.y, e.z], fov}, {lensX, shutterY})
    const points: Landmark[] = world.map(p => {
        const v = new Vector3(...p).project(c)
        return {world: p, pixel: [(1 + v.x) * width / 2, (1 - v.y) * height / 2]}
    })
    return {image: {width, height, data, mask}, points}
}

function draw(target: HTMLCanvasElement, pixels: VisualFrame['data'], markers: number[][], color: string) {
    const ctx = target.getContext('2d')!
    const image = ctx.createImageData(width, height)
    image.data.set(pixels)
    ctx.putImageData(image, 0, 0)
    if (!pins.checked) return
    for (const [x, y] of markers) {
        ctx.beginPath()
        ctx.arc(x, y, 4.5, 0, Math.PI * 2)
        ctx.lineWidth = 2
        ctx.strokeStyle = '#0a171c'
        ctx.fillStyle = color
        ctx.fill()
        ctx.stroke()
    }
}

async function init() {
    const viewer = new ThreeViewer({canvas: canvas('mcanvas'), msaa: false, rgbm: false, renderScale: 1, plugins: [GBufferPlugin]})
    const camera = viewer.scene.mainCamera
    camera.controlsMode = ''
    camera.userData.autoLookAtTarget = false
    camera.autoNearFar = false
    camera.minNearPlane = camera.near = 0.5
    camera.maxFarPlane = camera.far = 20
    viewer.scene.backgroundColor = new Color('#344555')
    viewer.renderManager.stableNoise = true
    const configure = setupCameraModel(viewer)
    async function render(pose: Pose, parts: typeof defaults) {
        configure('same', parts)
        camera.position.fromArray(pose.position)
        camera.rotation.set(...pose.rotation, 'YXZ')
        camera.fov = pose.fov
        camera.updateProjectionMatrix()
        camera.setDirty()
        return captureVisualFrame(viewer, {gbuffer: true})
    }
    let reference: Awaited<ReturnType<typeof makeReference>>
    let pose = initial, parts = defaults, busy = false, aligned = false
    let result: ReturnType<typeof compareVisualFrames>, model: VisualFrame
    let cameraFit: ReturnType<typeof fitCamera> | undefined
    let search: Awaited<ReturnType<typeof fitParameters<keyof typeof defaults>>> | undefined
    const stages: Record<string, unknown> = {}
    function paint(current = parts) {
        const markers = project(world, pose, size)
        const pixels = reference.points.map(p => p.pixel)
        const rms = Math.sqrt(markers.reduce((sum, [x, y], i) => sum + (x - pixels[i][0]) ** 2 + (y - pixels[i][1]) ** 2, 0) / markers.length)
        draw(view, reference.image.data, pixels, '#b7ff6d')
        if (pins.checked && cameraFit) {
            const ctx = view.getContext('2d')!
            cameraFit.errors.forEach((error, i) => {
                if (error <= 5) return
                const [x, y] = pixels[i]
                ctx.strokeStyle = '#ff876e'
                ctx.beginPath()
                ctx.arc(x, y, 9, 0, Math.PI * 2)
                ctx.stroke()
                ctx.fillStyle = '#ff876e'
                ctx.font = 'bold 15px system-ui'
                ctx.fillText(String(i + 1), x + 10, y - 6)
            })
        }
        draw(canvas('candidate'), diff.checked ? result.heatmap : model.data, diff.checked ? [] : markers, '#fff')
        el('label').textContent = diff.checked ? 'Pixel differences' : 'Current model'
        const m = result.metrics
        el('rms').textContent = rms.toFixed(2) + ' px'
        el('delta').textContent = (100 * m.changedFraction).toFixed(2) + '%'
        el('iou').textContent = (100 * m.iou).toFixed(2) + '%'
        el('fov').textContent = pose.fov.toFixed(2) + '°'
        el('params').textContent = 'Lens X ' + current.lensX.toFixed(4) + '   ·   Shutter Y ' + current.shutterY.toFixed(4)
        return {rms, pose, parts, changedPixels: m.changedPixels, changedFraction: m.changedFraction, iou: m.iou}
    }
    // The reference is an unregistered image, so compare only shared channels and score alignment independently.
    async function compare(candidate: typeof defaults) {
        const {data, mask} = await render(pose, candidate)
        model = {width, height, data, mask}
        result = compareVisualFrames(reference.image, model, {color: 3})
        return result.metrics.changedPixels
    }
    async function reset() {
        pose = initial
        parts = defaults
        aligned = false
        search = cameraFit = undefined
        diff.checked = false
        reference = await makeReference(preset.selectedIndex, render)
        await compare(parts)
        delete stages.camera
        delete stages.model
        stages.start = paint()
        status.textContent = 'Ready · ' + world.length + ' fixed landmarks'
    }
    async function align() {
        cameraFit = fitCamera(reference.points, initial, size, {fitFov: true})
        pose = cameraFit.pose
        parts = defaults
        search = undefined
        delete stages.model
        await compare(parts)
        stages.camera = paint()
        aligned = true
        const worst = Math.max(...cameraFit.errors)
        status.textContent = worst > 5 ? 'Review marker ' + (1 + cameraFit.errors.indexOf(worst)) + ' · ' +
            worst.toFixed(1) + ' px from the projected feature.' : 'Camera fitted · Check Difference to see the remaining shape errors.'
    }
    async function optimize() {
        let n = 0, best = Infinity
        search = await fitParameters(defaults, ranges, async candidate => {
            status.textContent = 'Testing model ' + ++n + ' with the camera locked…'
            const loss = await compare(candidate)
            if (loss < best) {
                best = loss
                paint(candidate)
            }
            return loss
        }, 8)
        parts = search.best
        await compare(parts)
        stages.model = paint()
        status.textContent = 'Best of ' + n + ' trials · ' + search.history[0].loss.toLocaleString() +
            ' → ' + search.loss.toLocaleString() + ' changed pixels after camera alignment.'
    }
    function controls() {
        for (const b of document.querySelectorAll('button')) b.disabled = busy || (b.id === 'parts' && !aligned)
        preset.disabled = busy
        pins.disabled = diff.disabled = busy
    }
    async function run(task: () => Promise<void>) {
        busy = true
        controls()
        try {
            await task()
        } catch (error) {
            status.textContent = String(error)
            console.error(error)
        } finally {
            busy = false
            controls()
        }
    }
    let drag = -1
    function move(event: PointerEvent) {
        if (busy || !pins.checked) return
        const rect = view.getBoundingClientRect()
        const x = (event.clientX - rect.left) * width / rect.width, y = (event.clientY - rect.top) * height / rect.height
        if (event.type === 'pointerdown') {
            const distances = reference.points.map(({pixel: p}) => Math.hypot(p[0] - x, p[1] - y))
            const nearest = Math.min(...distances)
            if (nearest > 16) return
            drag = distances.indexOf(nearest)
            view.setPointerCapture(event.pointerId)
        }
        if (drag < 0) return
        reference.points[drag].pixel = [Math.max(0, Math.min(width, x)), Math.max(0, Math.min(height, y))]
        aligned = false
        search = cameraFit = undefined
        delete stages.camera
        delete stages.model
        controls()
        paint()
        status.textContent = 'Marker moved · Fit the camera again.'
    }
    view.onpointerdown = view.onpointermove = move
    view.onlostpointercapture = () => {drag = -1}
    diff.onchange = pins.onchange = () => paint()
    el('pose').onclick = () => run(align)
    el('parts').onclick = () => run(optimize)
    el('run').onclick = () => run(async() => {await align(); await optimize()})
    preset.onchange = el('reset').onclick = () => run(reset)
    el('save').onclick = () => downloadBlob(new Blob([JSON.stringify({
        size, points: reference.points, initial, ranges, stages, cameraFit, search, current: paint(),
    }, null, 2)], {type: 'application/json'}), 'reference-fit.json')
    await run(reset)
}
_testStart()
init().then(_testFinish).catch(error => {
    status.textContent = String(error)
    console.error(error)
})
