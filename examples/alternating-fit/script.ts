import {_testFinish, _testStart, downloadBlob, GBufferPlugin, ThreeViewer} from 'threepipe'
import {experiments, labels} from './experiments.js'

const el = (id: string) => document.getElementById(id)!
const ctx = (id: string) => (el(id) as HTMLCanvasElement).getContext('2d')!
const preset = el('preset') as HTMLSelectElement
const run = el('run') as HTMLButtonElement
const save = el('save') as HTMLButtonElement
const start = el('start') as HTMLInputElement
const overlay = el('overlay') as HTMLInputElement
const depth = el('depth') as HTMLInputElement
const status = el('status')
for (const label of labels) preset.add(new Option(label, label))

function message(value: string, tone = '') {
    status.textContent = value
    status.dataset.tone = tone
}

function init() {
    const viewer = new ThreeViewer({canvas: el('mcanvas') as HTMLCanvasElement, plugins: [GBufferPlugin],
        msaa: false, rgbm: false, renderScale: 1})
    const compare = experiments(viewer)
    let output: Awaited<ReturnType<typeof compare>> | undefined
    function draw() {
        if (!output) return
        const {image, begin, current} = output
        const {gray} = start.checked ? begin : current
        el('modelTitle').textContent = start.checked ? 'Start' : 'Candidate'
        ctx('model').putImageData(new ImageData(new Uint8ClampedArray(gray), 640, 480), 0, 0)
        const data = new Uint8ClampedArray(image.data)
        if (overlay.checked) {
            for (let i = 0; i < data.length - 2560; i += 4) {
                if (Math.abs(gray[i] - gray[i + 2560]) > 13 ||
                    i % 2560 < 2556 && Math.abs(gray[i] - gray[i + 4]) > 13) data.set([85, 255, 195, 255], i)
            }
        }
        ctx('reference').putImageData(new ImageData(data, 640, 480), 0, 0)
    }
    function reset() {
        output = undefined
        el('report').hidden = true
        start.checked = false
        save.disabled = start.disabled = overlay.disabled = true
        depth.disabled = preset.selectedIndex >= 6
        preset.disabled = run.disabled = false
        for (const id of ['columns', 'values', 'note', 'timing']) el(id).replaceChildren()
        for (const id of ['model', 'reference']) ctx(id).clearRect(0, 0, 640, 480)
        message('Ready · ' + preset.value)
    }
    async function solve() {
        reset()
        run.disabled = preset.disabled = depth.disabled = true
        try {
            message('Preparing the image and model…')
            output = await compare(preset.selectedIndex, depth.checked, message)
            const {result, diagnostics, approximate, ms} = output.report
            message(result.status + ' · ' + result.reason, result.status === 'Camera calibrated' ? 'pass' : 'warn')
            el('report').hidden = false
            draw()
            const last = diagnostics[diagnostics.length - 1]
            const corners = last.cornerRms !== undefined
            const keys = Object.keys(last.params)
            const headings = ['Step', 'Centre', 'Angle', 'Drift', ...corners ? ['Corner RMS'] : [], 'Score', ...keys.map(k => k + ' (m)')]
            el('columns').innerHTML = '<tr>' + headings.map(k => '<th>' + k + '</th>').join('') + '</tr>'
            el('values').innerHTML = diagnostics.map(r => {
                const row = [r.label, r.metres.toFixed(3) + ' m', r.degrees.toFixed(2) + '°', r.drift.toFixed(2) + ' px',
                    ...corners ? [r.cornerRms!.toFixed(2) + ' px'] : [], r.evidence.score.toFixed(3), ...keys.map(k => r.params[k])]
                return '<tr>' + row.map(v => '<td>' + v + '</td>').join('') + '</tr>'
            }).join('')
            el('timing').textContent = last.trials + ' shape trials · ' + (ms / 1000).toFixed(2) + ' s'
            el('note').textContent = (approximate ? 'Approximate reference camera. ' : 'Known reference camera. ') +
                (last.metres > diagnostics[0].metres ? 'The candidate camera centre is farther from the reference than the start.' : '') +
                (corners ? ' Corner labels are used only for evaluation.' : '')
            save.disabled = start.disabled = overlay.disabled = false
        } catch (e) {
            message(String(e), 'warn')
        } finally {
            depth.disabled = preset.selectedIndex >= 6
            preset.disabled = run.disabled = false
        }
    }
    run.onclick = solve
    start.onchange = overlay.onchange = draw
    preset.onchange = () => {
        depth.checked = preset.selectedIndex === 5
        reset()
    }
    depth.onchange = reset
    save.onclick = () => downloadBlob(new Blob([JSON.stringify(output!.report, null, 2)], {type: 'application/json'}), 'rounds.json')
    const selected = new URLSearchParams(location.search).get('case')
    preset.selectedIndex = selected && labels.includes(selected) ? labels.indexOf(selected) : 2
    depth.checked = preset.selectedIndex === 5
    reset()
    if (selected && labels.includes(selected)) void solve()
}
_testStart()
try {
    init()
    _testFinish()
} catch (e) {
    message(String(e), 'warn')
}
