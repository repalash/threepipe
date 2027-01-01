import {
    _testFinish, _testStart, captureVisualFrame, Color, DirectionalLight2, downloadBlob, Euler, GBufferPlugin, HemisphereLight2,
    IObject3D, PerspectiveCamera, RuntimeGeneratorPlugin, ThreeViewer, Vector3, Vector3Tuple, VisualFrame,
} from 'threepipe'
import {Pose} from '../reference-fit/camera-fit.js'
import {calibrate, controls, fitGenerator, Reference} from './fit.js'

const here = import.meta.url
const folder = new URL('../../generators/dist/', here).href
const el = (id: string) => document.getElementById(id)!
const preset = el('preset') as HTMLSelectElement
const diff = el('diff') as HTMLInputElement
const status = el('status')
const width = 320, height = 240
const percent = (value: number) => (100 * value).toFixed(2) + '%'
const options = new URLSearchParams(location.search)
if (['house', 'villa'].includes(options.get('case')!)) preset.value = options.get('case')!

// The calibration points belong to the scene, not to an adjustable part of the building.
function viewpoint(side: number, house: boolean, seed = false): Pose {
    const c = new PerspectiveCamera(seed ? 32 : 30, width / height)
    const d = house ? 0.8 : 1
    c.position.set(side * (seed ? 33 : 37), house ? 19 : 31, side > 0 ? 47 : -48).multiplyScalar(d)
    c.lookAt(0, house ? 3 : 9, 0)
    const e = new Euler().setFromQuaternion(c.quaternion, 'YXZ')
    return {position: c.position.toArray(), rotation: [e.x, e.y, e.z], fov: c.fov}
}

function landmarks(pose: Pose) {
    const camera = new PerspectiveCamera(pose.fov, width / height)
    camera.position.fromArray(pose.position)
    camera.rotation.set(...pose.rotation, 'YXZ')
    camera.updateMatrixWorld()
    return Array.from({length: 8}, (_, i) => {
        const world: Vector3Tuple = [i & 1 ? 7 : -7, i & 2 ? 7 : 0, i & 4 ? 5 : -5]
        const p = new Vector3(...world).project(camera)
        const pixel: [number, number] = [(1 + p.x) * width / 2, (1 - p.y) * height / 2]
        return {world, pixel}
    })
}

function draw(id: string, frame: VisualFrame, against?: VisualFrame) {
    const canvas = el(id) as HTMLCanvasElement
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    const image = ctx.createImageData(width, height)
    image.data.set(frame.data)
    if (against && diff.checked) {
        for (let i = 0; i < width * height; i++) {
            const a = !!against.mask![i], b = !!frame.mask![i]
            if (a !== b) image.data.set(a ? [255, 144, 95, 255] : [75, 222, 240, 255], i * 4)
        }
    }
    ctx.putImageData(image, 0, 0)
}

async function init() {
    const viewer = new ThreeViewer({canvas: el('mcanvas') as HTMLCanvasElement, msaa: false, rgbm: false, renderScale: 1, plugins: [GBufferPlugin]})
    const generators = viewer.addPluginSync(RuntimeGeneratorPlugin)
    generators.trustedUrls.push(folder)
    viewer.scene.backgroundColor = new Color('#26323b')
    viewer.scene.addObject(new HemisphereLight2(0xffffff, 0xc8c7d9, 1.9))
    const sun = new DirectionalLight2(0xffefd1, 2.5)
    sun.position.set(4, 7, 2)
    viewer.scene.addObject(sun)
    viewer.renderManager.stableNoise = true
    const camera = viewer.scene.mainCamera
    camera.controlsMode = ''
    camera.userData.autoLookAtTarget = false
    camera.autoNearFar = false
    camera.minNearPlane = camera.near = 0.5
    camera.maxFarPlane = camera.far = 200
    async function capture(pose: Pose) {
        camera.position.fromArray(pose.position)
        camera.rotation.set(...pose.rotation, 'YXZ')
        camera.fov = pose.fov
        camera.updateProjectionMatrix()
        camera.setDirty()
        const {data, mask} = await captureVisualFrame(viewer, {gbuffer: true})
        return {width, height, data, mask}
    }
    let object: IObject3D | undefined
    async function load(name: string, params: Record<string, unknown>) {
        if (object) {
            object.removeFromParent()
            generators.release(object)
        }
        object = await viewer.import<IObject3D>(folder + 'model-grammar-' + name + '.js', {fileExtension: 'tpgen', forceImport: true, params})
        if (!object) throw new Error('Could not import ' + name)
        viewer.scene.addObject(object, {addToRoot: true})
    }
    let references: Reference[] = [], current: VisualFrame[] = []
    let result: Awaited<ReturnType<typeof fitGenerator>> | undefined
    let defaults: Record<string, number> = {}
    const selected = () => Array.from(document.querySelectorAll<HTMLInputElement>('#params input:checked'), input => input.value)
    const count = () => Number((el('views') as HTMLSelectElement).value)
    function paint() {
        current.forEach((frame, i) => draw('model' + i, frame, references[i].image))
    }
    function values(params: Record<string, number>) {
        for (const [name, value] of Object.entries(params)) el('value-' + name).textContent = String(value)
    }
    function clear() {
        result = undefined
        el('trials').textContent = '0'
        el('time').textContent = '—'
        el('second').hidden = count() < 2
        el('score0').textContent = el('score1').textContent = '—'
        status.dataset.warning = ''
    }
    async function reset() {
        clear()
        await generators.regenerate(object!, {params: defaults})
        values(defaults)
        current = []
        for (const reference of references.slice(0, count())) current.push(await capture(calibrate(reference).pose))
        paint()
        status.textContent = 'Ready · Select the controls to fit'
    }
    async function prepare() {
        clear()
        status.textContent = 'Rendering reference views…'
        const house = preset.value === 'house', villa = preset.value === 'villa'
        const model = house ? 'house' : 'parametric-hall'
        const mode: Record<string, string> = house ? {show: 'sketch'} : {}
        await load(villa ? 'detailed-villa' : model, villa ? {} : house ?
            {...mode, WallH: 3.4, RoofH: 4.4} : {Floors: 6, width: 24, depth: 20})
        references = []
        for (const side of [1, -1]) {
            const pose = viewpoint(side, house)
            const image = await capture(pose)
            draw('ref' + references.length, image)
            references.push({image, landmarks: landmarks(pose), initial: viewpoint(side, house, true), fitFov: true})
        }
        // Only the raster, mask and calibration observations survive the target.
        await load(model, mode)
        const {generator} = await generators.module(object!.userData.generator.url)
        const items = controls(generator)
        defaults = Object.fromEntries(items.map(c => [c.name, c.default]))
        el('params').replaceChildren(...items.map(c => {
            const label = document.createElement('label'), input = document.createElement('input'), value = document.createElement('b')
            input.type = 'checkbox'
            input.disabled = true
            input.value = c.name
            input.checked = !house || ['WallH', 'RoofH'].includes(c.name)
            input.onchange = () => run(reset)
            value.id = 'value-' + c.name
            label.title = c.name + ' · ' + c.min + ' to ' + c.max + ' · step ' + (c.step ?? 'continuous') + ' · default ' + c.default
            label.append(input, c.label, value)
            return label
        }))
        el('name').textContent = generator.label + (house ? ' · sketch' : '')
        await reset()
    }
    async function fit() {
        clear()
        await generators.regenerate(object!, {params: defaults})
        let duration = 0
        result = await fitGenerator(generators, object!, selected(), references.slice(0, count()), capture, (trial, frames, n) => {
            duration += trial.ms
            el('trials').textContent = String(n)
            el('time').textContent = (duration / n).toFixed(1) + ' ms'
            status.textContent = 'Searching · Showing the best fit so far'
            if (!frames) return
            current = frames
            paint()
            values(trial.params)
            trial.overlap.forEach((iou, i) => {el('score' + i).textContent = percent(iou)})
        })
        const mismatch = result.outcome === 'shape-mismatch'
        status.dataset.warning = String(mismatch)
        status.textContent = mismatch ? 'This generator cannot make this shape with the selected controls. A view is below ' +
            percent(result.minOverlap) + '. Check calibration and try another generator.' :
            'Fit complete · Mean overlap ' + percent(1 - result.best.loss)
    }
    async function run(task: () => Promise<void>) {
        const lock = (busy: boolean) => {
            document.querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLSelectElement>('button,input,select').forEach(c => {c.disabled = busy})
            ;(el('save') as HTMLButtonElement).disabled = busy || !result
            ;(el('run') as HTMLButtonElement).disabled = busy || !selected().length
        }
        lock(true)
        try { await task() } catch (error) {
            status.textContent = String(error)
            status.dataset.warning = 'true'
            console.error(error)
        } finally { lock(false) }
    }
    diff.onchange = paint
    preset.onchange = () => run(prepare)
    el('views').onchange = el('reset').onclick = () => run(reset)
    el('run').onclick = () => run(fit)
    el('save').onclick = () => downloadBlob(new Blob([JSON.stringify(result, null, 2)], {type: 'application/json'}), 'generator-fit.json')
    await run(prepare)
}
_testStart()
init().then(_testFinish).catch(error => {status.textContent = String(error)})
