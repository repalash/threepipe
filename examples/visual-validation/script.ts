import {
    _testFinish, _testStart, captureVisualFrame, Color, compareVisualViews, downloadBlob,
    GBufferPlugin, ThreeViewer, VisualFrame,
} from 'threepipe'
import {setupCameraModel} from './fixture.js'
import {drawSheet} from './sheet.js'

const status = document.querySelector<HTMLElement>('#status')!
const sheet = document.querySelector<HTMLCanvasElement>('#report')!
const png = document.querySelector<HTMLButtonElement>('#png')!
const json = document.querySelector<HTMLButtonElement>('#json')!
const choices = Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-mode]'))
const angles = {Front: 0, '45°': 45, Side: 90, Back: 180}
const tolerances = {color: 2, depth: 0.0001, normalDegrees: 1, maxChangedFraction: 0.0005, minIoU: 0.999}

async function init() {
    const viewer = new ThreeViewer({
        canvas: document.querySelector<HTMLCanvasElement>('#mcanvas')!,
        msaa: false, renderScale: 1, rgbm: false, plugins: [GBufferPlugin],
    })
    const camera = viewer.scene.mainCamera
    camera.controlsMode = ''
    camera.userData.autoLookAtTarget = true
    camera.autoNearFar = false
    camera.minNearPlane = camera.near = 1
    camera.maxFarPlane = camera.far = 12
    camera.fov = 27
    viewer.scene.backgroundColor = new Color('#313c49')
    viewer.renderManager.stableNoise = true
    const configure = setupCameraModel(viewer)
    // Only the subject changes. No fitting the camera or clip planes to the new bounds.
    const capture = async(mode: string) => {
        configure(mode)
        const frames: Record<string, VisualFrame> = {}
        for (const [name, degrees] of Object.entries(angles)) {
            const angle = degrees * Math.PI / 180
            camera.position.set(6 * Math.sin(angle), 1.1, 6 * Math.cos(angle))
            camera.target.set(0, 0.05, 0)
            camera.setDirty()
            frames[name] = await captureVisualFrame(viewer, {gbuffer: true})
        }
        return frames
    }
    const reference = await capture('same')
    const run = async(choice: HTMLButtonElement) => {
        const mode = choice.dataset.mode!
        status.textContent = 'Comparing four views…'
        delete status.dataset.pass
        for (const b of [png, json, ...choices]) b.disabled = true
        const candidate = await capture(mode)
        const report = compareVisualViews(reference, candidate, tolerances)
        drawSheet(sheet, reference, candidate, report)
        const failed = report.views.filter(v => !v.metrics.passed).map(v => v.name)
        status.dataset.pass = String(report.passed)
        status.textContent = report.passed ? 'All four views passed' : 'Failed views — ' + failed.join(', ')
        const summary = {
            mode, angles, tolerances, passed: report.passed,
            views: report.views.map(({name, width, height, metrics}) => ({name, width, height, ...metrics})),
        }
        json.onclick = () => downloadBlob(new Blob([JSON.stringify(summary, null, 2)], {type: 'application/json'}), mode + '.json')
        png.onclick = () => sheet.toBlob(blob => {
            if (blob) downloadBlob(blob, mode + '.png')
        })
        for (const b of choices) b.setAttribute('aria-pressed', String(b === choice))
        for (const b of [png, json, ...choices]) b.disabled = false
    }
    for (const choice of choices) choice.onclick = () => run(choice).catch(showError)
    await run(choices[0])
}

function showError(error: Error) {
    status.textContent = error.message
    console.error(error)
}

_testStart()
init().then(_testFinish).catch(showError)
