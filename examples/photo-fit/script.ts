import {
    _testFinish, _testStart, captureVisualFrame, Color, downloadBlob, Euler, GBufferPlugin, PerspectiveCamera, ThreeViewer,
} from 'threepipe'
import type {Pose} from '../reference-fit/camera-fit.js'
import {fitParameters} from '../reference-fit/optimize.js'
import {setupCameraModel} from '../visual-validation/fixture.js'
import {chooseTolerance, distanceField, features, Pixels, segment} from './features.js'
import {alignHousing} from './align.js'

const el = (id: string) => document.getElementById(id)!
const canvas = (id: string) => el(id) as HTMLCanvasElement
const select = (id: string) => el(id) as HTMLSelectElement
const source = canvas('source'), result = canvas('result'), status = el('status')
const file = el('file') as HTMLInputElement, threshold = el('threshold') as HTMLInputElement
const {width, height} = source
const start: Pose = {position: [0, 0, 6], rotation: [0, 0, 0], fov: 30}
const defaults = {lensX: 0, shutterY: 1.01}
const bounds: Record<keyof typeof defaults, [number, number]> = {lensX: [-0.6, 0.6], shutterY: [0.9, 1.12]}

function analyse(image: Pixels, mask: Uint8Array) {
    const {boundary, edges} = features(image, mask)
    const indices = []
    for (let i = 0; i < edges.length; i++) if (edges[i]) indices.push(i)
    return {image, mask, boundary, edges, indices, field: distanceField(edges, width)}
}
type Layer = ReturnType<typeof analyse>
function compare(a: Layer, b: Layer) {
    let intersection = 0, union = 0
    for (let i = 0; i < a.mask.length; i++) {
        if (a.mask[i] || b.mask[i]) union++
        if (a.mask[i] && b.mask[i]) intersection++
    }
    const gap = (x: Layer, y: Layer) => x.indices.reduce((sum, i) => sum + Math.min(24, y.field[i]), 0) / x.indices.length
    const iou = intersection / union, edgeGap = (gap(a, b) + gap(b, a)) / 2
    return {iou, edgeGap, loss: 25 * (1 - iou) + edgeGap}
}
function paint(target: HTMLCanvasElement, layer: Layer, mode: string, ref = layer) {
    const ctx = target.getContext('2d')!
    const image = ctx.createImageData(width, height), data = image.data
    data.set(layer.image.data)
    const black = [0, 0, 0], mint = [112, 255, 190], blue = [62, 184, 255], pink = [255, 83, 144], dim = [20, 26, 32], white = [255, 255, 255]
    for (let i = 0; i < layer.mask.length; i++) {
        let color
        if (mode === 'Edges') color = layer.boundary[i] ? mint : layer.edges[i] ? white : dim
        if (mode === 'Mask') color = layer.mask[i] ? white : black
        if (mode === 'Mask difference') color = layer.mask[i] === ref.mask[i] ? dim : layer.mask[i] ? blue : pink
        if ((mode === 'Overlay' || mode === 'Outline') && ref.boundary[i]) color = mint
        if (color) {
            data.set(color, 4 * i)
            data[4 * i + 3] = 255
        }
    }
    ctx.putImageData(image, 0, 0)
}

// Read the object's surround before adding padding. Keep the same aspect ratio and never upload a file.
async function readImage(input: File) {
    const bitmap = await createImageBitmap(input)
    try {
        const scale = Math.min(width / bitmap.width, height / bitmap.height)
        const w = Math.round(bitmap.width * scale), h = Math.round(bitmap.height * scale)
        if (w < 4 || h < 4) throw new Error('Choose a less extreme aspect ratio.')
        const tmp = document.createElement('canvas')
        tmp.width = width
        tmp.height = height
        const ctx = tmp.getContext('2d')!
        ctx.drawImage(bitmap, 0, 0, w, h)
        const crop = ctx.getImageData(0, 0, w, h)
        const x = Math.floor((width - w) / 2), y = Math.floor((height - h) / 2)
        ctx.clearRect(0, 0, width, height)
        ctx.putImageData(crop, x, y)
        return {crop, x, y, image: ctx.getImageData(0, 0, width, height), original: [bitmap.width, bitmap.height]}
    } finally {
        bitmap.close()
    }
}
type Input = Awaited<ReturnType<typeof readImage>>
function extract(input: Input) {
    const {crop, x, y, image} = input
    const s = segment(crop, threshold.valueAsNumber)
    const mask = new Uint8Array(width * height)
    for (let j = 0; j < crop.height; j++) mask.set(s.mask.subarray(j * crop.width, (j + 1) * crop.width), (j + y) * width + x)
    const layer = analyse(image, mask)
    return {...layer, clipped: s.clipped, area: s.area, alpha: s.alpha, background: s.background}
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
    async function render(pose: Pose, parts: typeof defaults, gbuffer: boolean) {
        configure('same', parts)
        camera.position.fromArray(pose.position)
        camera.rotation.set(...pose.rotation, 'YXZ')
        camera.fov = pose.fov
        camera.updateProjectionMatrix()
        camera.setDirty()
        return captureVisualFrame(viewer, {gbuffer})
    }
    async function sample(index: number): Promise<Input> {
        const [x, y, z, roll, fov, lensX, shutterY] = [
            [2.95, 1.65, 5.15, 0, 26, 0.395, 1.073],
            [-3.35, 1.22, 4.95, 0, 28, -0.445, 0.937],
            [1.15, 2.1, 6.3, -0.14, 25, -0.247, 1.105],
        ][index]
        const c = new PerspectiveCamera(fov, width / height)
        c.position.set(x, y, z)
        c.lookAt(0, 0.06, 0)
        c.rotateZ(roll)
        const e = new Euler().setFromQuaternion(c.quaternion, 'YXZ')
        const {data} = await render({position: [x, y, z], rotation: [e.x, e.y, e.z], fov}, {lensX, shutterY}, false)
        const image = new ImageData(new Uint8ClampedArray(data), width, height)
        return {image, crop: image, x: 0, y: 0, original: [width, height]}
    }
    let input: Input, reference: ReturnType<typeof extract> | undefined
    let model: Layer, report: Record<string, unknown>
    function controls(busy: boolean) {
        for (const button of document.querySelectorAll<HTMLButtonElement | HTMLSelectElement | HTMLInputElement>('button,select,input')) {
            const needsMask = ['run', 'save', 'mask', 'layer', 'mode'].includes(button.id)
            button.disabled = busy || needsMask && !reference
        }
    }
    async function run(action: () => Promise<void>) {
        controls(true)
        try {
            await action()
        } catch (error) {
            status.textContent = error instanceof Error ? error.message : String(error)
        } finally {
            controls(false)
        }
    }
    function repaint() {
        if (!reference) return
        paint(source, reference, select('layer').value)
        paint(result, model, select('mode').value, reference)
    }
    async function trial(pose: Pose, parts: typeof defaults) {
        const frame = await render(pose, parts, true)
        if (frame.width !== width || frame.height !== height) throw new Error('Unexpected render size')
        const layer = analyse(frame, frame.mask!)
        const stats = compare(reference!, layer)
        return {layer, stats: {...stats, pose, parts}}
    }
    function show({layer, stats}: Awaited<ReturnType<typeof trial>>) {
        model = layer
        repaint()
        el('iou').textContent = (stats.iou * 100).toFixed(2) + '%'
        el('gap').textContent = stats.edgeGap.toFixed(2) + ' px'
        el('yaw').textContent = (stats.pose.rotation[1] * 180 / Math.PI).toFixed(1) + '°'
        el('fov').textContent = stats.pose.fov.toFixed(1) + '°'
        el('values').textContent = 'Lens X ' + stats.parts.lensX.toFixed(3) + ' · Shutter Y ' + stats.parts.shutterY.toFixed(3)
    }
    async function reset(automatic = true) {
        if (automatic) {
            threshold.value = String(chooseTolerance(input.crop))
            el('amount').textContent = threshold.value
        }
        reference = undefined
        source.getContext('2d')!.putImageData(input.image, 0, 0)
        result.getContext('2d')!.clearRect(0, 0, width, height)
        for (const id of ['gap', 'iou', 'yaw', 'fov', 'values']) el(id).textContent = '—'
        reference = extract(input)
        const first = await trial(start, defaults)
        const {clipped, area, alpha, background, indices} = reference
        report = {width, height, original: input.original, crop: [input.x, input.y, input.crop.width, input.crop.height],
            tolerance: threshold.valueAsNumber, area, alpha, background, clipped, edgeCount: indices.length, edgeIndices: indices, start: first.stats}
        show(first)
        status.textContent = clipped ? 'The object touches the image edge. Check the mask before fitting.' :
            'Extracted ' + indices.length.toLocaleString() + ' edge pixels · ' + (alpha ? 'Alpha mask' : 'Border segmentation')
    }
    async function fit() {
        const ref = reference!
        status.textContent = 'Aligning the housing and front details…'
        await new Promise(resolve => setTimeout(resolve, 30))
        const {pose, markers} = alignHousing(ref.image, ref.mask)
        report.projectedGuides = markers
        let best = await trial(pose, defaults)
        report.aligned = best.stats
        show(best)
        let count = 0
        const search = await fitParameters(defaults, bounds, async parts => {
            status.textContent = 'Fitting the lens and shutter · Trial ' + ++count
            const candidate = await trial(pose, parts)
            if (candidate.stats.loss < best.stats.loss) {
                best = candidate
                show(best)
            }
            return candidate.stats.loss
        }, 7)
        report.search = search.history
        report.final = best.stats
        show(best)
        status.textContent = best.stats.iou < 0.94 || best.stats.edgeGap > 3 ? 'Weak match · Check the mask and model shape.' :
            'Fit complete · ' + count + ' model trials. Switch to Overlay to inspect the outline.'
    }
    el('run').onclick = () => run(fit)
    el('reset').onclick = () => run(reset)
    el('layer').onchange = el('mode').onchange = repaint
    const pick = () => run(async() => {
        input = await sample(select('preset').selectedIndex)
        await reset()
    })
    el('preset').onchange = pick
    el('open').onclick = () => file.click()
    file.onchange = () => run(async() => {
        if (!file.files?.length) return
        const selected = file.files[0]
        file.value = ''
        input = await readImage(selected)
        select('preset').selectedIndex = -1
        await reset()
    })
    threshold.oninput = () => {el('amount').textContent = threshold.value}
    threshold.onchange = () => run(() => reset(false))
    el('save').onclick = () => downloadBlob(new Blob([JSON.stringify(report, null, 2)], {type: 'application/json'}), 'photo-fit.json')
    el('mask').onclick = () => {
        const out = document.createElement('canvas')
        out.width = width
        out.height = height
        paint(out, reference!, 'Mask')
        out.toBlob(blob => {
            if (blob) downloadBlob(blob, 'foreground.png')
        })
    }
    await pick()
}
_testStart()
init().then(_testFinish).catch(error => { status.textContent = String(error) })
