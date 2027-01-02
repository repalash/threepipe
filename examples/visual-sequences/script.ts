import {
    _testFinish, _testStart, captureVisualFrame, Color, compareVisualFrames, compareVisualSequences, downloadBlob,
    ThreeViewer, VisualFrame,
} from 'threepipe'
import {frameCount, setupScene} from './scene.js'

const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const status = get('status'), stills = get('stills'), step = get('step'), chart = get('chart')
const play = get<HTMLButtonElement>('play'), json = get<HTMLButtonElement>('json'), slider = get<HTMLInputElement>('frame')
const choices = Array.from(document.querySelectorAll<HTMLButtonElement>('button[data-mode]'))
const tolerances = {color: 2, maxChangedFraction: 0.0005}
const gain = 24

function draw(id: string, {width, height}: {width: number, height: number}, data: Uint8Array | Uint8ClampedArray) {
    const canvas = get<HTMLCanvasElement>(id)
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    const image = ctx.createImageData(width, height)
    image.data.set(data)
    ctx.putImageData(image, 0, 0)
}

async function init() {
    const viewer = new ThreeViewer({
        canvas: get<HTMLCanvasElement>('mcanvas'), msaa: true, renderScale: 1, rgbm: false,
    })
    const camera = viewer.scene.mainCamera
    camera.controlsMode = ''
    camera.userData.autoLookAtTarget = true
    camera.autoNearFar = false
    camera.minNearPlane = camera.near = 1
    camera.maxFarPlane = camera.far = 20
    camera.fov = 32
    viewer.scene.backgroundColor = new Color('#313c49')
    viewer.renderManager.stableNoise = true
    const pose = setupScene(viewer)
    const capture = async(mode: string) => {
        const frames: VisualFrame[] = []
        for (let i = 0; i < frameCount; i++) {
            pose(mode, i)
            frames.push(await captureVisualFrame(viewer))
        }
        return frames
    }

    const reference = await capture('same')
    let candidate = reference, report = compareVisualSequences(reference, candidate, {...tolerances, gain})
    const show = (frame: number) => {
        slider.value = String(frame)
        draw('reference', reference[frame], reference[frame].data)
        draw('candidate', candidate[frame], candidate[frame].data)
        const s = report.metrics.steps[frame - 1]
        step.textContent = `Frame ${frame}` + (s ? `, flicker ${s.flicker.toFixed(2)}, ${s.changedPixels} px changed` : '')
        Array.from(chart.children).forEach((bar, i) => bar.classList.toggle('on', i === frame - 1))
    }
    const pause = () => {
        play.setAttribute('aria-pressed', 'false')
        play.textContent = 'Play'
    }
    play.onclick = () => {
        if (play.getAttribute('aria-pressed') === 'true') return pause()
        play.setAttribute('aria-pressed', 'true')
        play.textContent = 'Pause'
    }
    slider.max = String(frameCount - 1)
    slider.oninput = () => {
        pause()
        show(slider.valueAsNumber)
    }
    setInterval(() => {
        if (play.getAttribute('aria-pressed') === 'true' && !play.disabled) show((slider.valueAsNumber + 1) % frameCount)
    }, 1000 / 15)

    const run = async(choice: HTMLButtonElement) => {
        const mode = choice.dataset.mode!
        status.textContent = `Rendering ${frameCount} frames…`
        delete status.dataset.pass
        for (const b of [play, json, slider, ...choices]) b.disabled = true
        candidate = await capture(mode)
        report = compareVisualSequences(reference, candidate, {...tolerances, gain})
        const {metrics} = report
        // The same limits, one still at a time. Small flicker passes here.
        const failedStills = reference.filter((f, i) => !compareVisualFrames(f, candidate[i], tolerances).metrics.passed).length
        draw('heatmap', report, report.heatmap)
        const top = Math.max(metrics.worst.flicker, 0.01)
        chart.replaceChildren(...metrics.steps.map(s => {
            const bar = document.createElement('i')
            bar.style.height = Math.max(2, 100 * s.flicker / top) + '%'
            return bar
        }))
        status.dataset.pass = String(metrics.passed)
        status.textContent = !metrics.flicker ? 'No flicker' : metrics.passed ? `Within the limits, flicker ${metrics.flicker.toFixed(2)}` : `Failed, flicker ${metrics.flicker.toFixed(2)}, most at frame ${metrics.worst.frame}`
        stills.textContent = failedStills ? `As stills: ${failedStills} of ${frameCount} frames fail` : 'As stills: every frame passes'
        show(metrics.passed ? 0 : metrics.worst.frame)
        json.onclick = () => downloadBlob(new Blob([JSON.stringify({mode, tolerances, failedStills, ...metrics}, null, 2)], {type: 'application/json'}), mode + '.json')
        for (const b of choices) b.setAttribute('aria-pressed', String(b === choice))
        for (const b of [play, json, slider, ...choices]) b.disabled = false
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
