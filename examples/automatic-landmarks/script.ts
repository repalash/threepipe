import {_testFinish, _testStart, downloadBlob, GBufferPlugin, ThreeViewer, Vector3} from 'threepipe'
import {Pose, project} from '../reference-fit/camera-fit.js'
import {findLandmarks, Match, Picture} from './match.js'
import {robustCamera} from './consensus.js'
import {experiments, far, fixtures, near, rotation, size} from './fixtures.js'

const el = (id: string) => document.getElementById(id)!
const canvas = (id: string) => el(id) as HTMLCanvasElement
const preset = el('preset') as HTMLSelectElement
const offset = el('offset') as HTMLSelectElement
const toggle = el('marks') as HTMLInputElement
const file = el('file') as HTMLInputElement
const status = el('status')
for (const name of experiments) preset.add(new Option(name, name))

function paint(id: string, frame: Picture, matches: Match[], right: boolean) {
    const ctx = canvas(id).getContext('2d')!
    ctx.putImageData(new ImageData(new Uint8ClampedArray(frame.data), frame.width, frame.height), 0, 0)
    if (!toggle.checked) return
    for (const p of matches) {
        const [x, y] = right ? p.pixel : p.source
        ctx.beginPath()
        ctx.arc(x, y, 2 + p.weight * 2, 0, Math.PI * 2)
        ctx.fillStyle = '#acff7e'
        ctx.strokeStyle = '#16220f'
        ctx.lineWidth = 1.5
        ctx.fill()
        ctx.stroke()
    }
}

function error(pose: Pose, truth: Pose) {
    const position = new Vector3(...pose.position).distanceTo(new Vector3(...truth.position))
    const degrees = rotation(pose).angleTo(rotation(truth)) * 180 / Math.PI
    return {position, degrees}
}

async function init() {
    const viewer = new ThreeViewer({canvas: canvas('mcanvas'), msaa: false, rgbm: false, renderScale: 1, plugins: [GBufferPlugin]})
    const scene = fixtures(viewer)
    let input: Awaited<ReturnType<typeof scene.prepare>> | undefined
    let report: Record<string, unknown> | undefined, kept: Match[] = []
    let result: Picture | undefined, upload: File | undefined
    const showFit = el('fitted') as HTMLInputElement
    function draw() {
        if (!input) return
        const fitted = showFit.checked && result
        const uv = fitted ? project(kept.map(p => p.world), report!.pose as Pose, size) : undefined
        paint('model', fitted || input.model, uv ? kept.map((p, i) => ({...p, source: uv[i]})) : kept, false)
        paint('photo', input.image, kept, true)
        el('title').textContent = fitted ? 'Fitted view' : 'Starting view'
    }
    async function run(action: () => Promise<void>) {
        const controls = document.querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLSelectElement>('input,button,select')
        controls.forEach(c => {c.disabled = true})
        try { await action() } catch (e) {
            status.dataset.state = 'warning'
            status.textContent = String(e)
            console.error(e)
        } finally {
            controls.forEach(c => {c.disabled = false})
            showFit.disabled = !result
            ;(el('run') as HTMLButtonElement).disabled = !input
            ;(el('save') as HTMLButtonElement).disabled = !report
        }
    }
    async function reset() {
        input = report = result = undefined
        status.dataset.state = ''
        for (const id of ['model', 'photo']) canvas(id).getContext('2d')!.clearRect(0, 0, size.width, size.height)
        showFit.checked = false
        kept = []
        status.textContent = 'Preparing the views…'
        for (const id of ['count', 'angle', 'distance', 'elapsed']) el(id).textContent = '—'
        input = await scene.prepare(preset.value, Number(offset.value), upload)
        el('photoTitle').textContent = upload?.name ?? preset.value
        el('reference').textContent = !upload && preset.value.startsWith('Photo') ? 'Approximate scan reference' : 'Fixed lens'
        draw()
        status.textContent = 'Ready · Known field of view, no marked points'
    }
    async function solve() {
        if (!input) return
        const {image, initial, model, truth} = input
        const start = performance.now()
        const pairs = findLandmarks(model, image, initial, near, far)
        const fit = robustCamera(pairs, initial, size)
        const ms = performance.now() - start
        const matched = fit.status === 'matched'
        kept = matched ? fit.landmarks : []
        const before = truth && error(initial, truth)
        const after = matched && truth ? error(fit.pose, truth) : undefined
        report = {experiment: upload ? 'Local file' : preset.value, size, initial, before, after, ms, pairs, ...fit}
        el('count').textContent = kept.length + ' / ' + pairs.length
        el('elapsed').textContent = ms.toFixed(0) + ' ms'
        el('angle').textContent = after ? after.degrees.toFixed(2) + '°' : '—'
        el('distance').textContent = after ? after.position.toFixed(3) + ' m' : '—'
        status.dataset.state = matched ? '' : 'warning'
        status.textContent = matched ? 'Matched · Reprojection RMS ' + fit.rms.toFixed(2) + ' px' :
            'Not enough to go on · ' + fit.reason
        result = matched ? await scene.render(fit.pose) : undefined
        showFit.checked = matched
        draw()
    }
    showFit.onchange = toggle.onchange = draw
    el('run').onclick = () => run(solve)
    preset.onchange = el('reset').onclick = () => {upload = undefined; return run(reset)}
    offset.onchange = () => run(reset)
    el('open').onclick = () => file.click()
    file.onchange = () => {
        if (!file.files?.length) return
        upload = file.files[0]
        file.value = ''
        return run(reset)
    }
    el('save').onclick = () => downloadBlob(new Blob([JSON.stringify(report, null, 2)], {type: 'application/json'}), 'landmarks.json')
    await run(reset)
}
_testStart()
init().then(_testFinish).catch(e => {status.textContent = String(e)})
