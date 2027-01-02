import {
    captureVisualFrame, Color, DirectionalLight2, Euler, HemisphereLight2, IObject3D,
    PerspectiveCamera, Quaternion, RuntimeGeneratorPlugin, ThreeViewer, VisualFrame,
} from 'threepipe'
import {Pose} from '../reference-fit/camera-fit.js'
import {Picture} from './match.js'
import {photos, scanFolder} from './photos.js'

const here = import.meta.url
const folder = new URL('../../generators/dist/', here).href
export const size = {width: 640, height: 480}
export const near = 0.1, far = 160
export const experiments = [
    ...['Hall', 'House'].flatMap(name => ['Original', 'Relit', 'Recoloured', 'JPEG', 'Combined'].map(mode => name + ' · ' + mode)),
    ...photos.map(p => p.label), 'Hall · Blank image', 'Hall · Wrong model',
]

export function rotation(p: Pose) {
    return new Quaternion().setFromEuler(new Euler(...p.rotation, 'YXZ'))
}
function pose(c: PerspectiveCamera): Pose {
    const e = new Euler().setFromQuaternion(c.quaternion, 'YXZ')
    return {position: c.position.toArray(), rotation: [e.x, e.y, e.z], fov: c.fov}
}
export function target(house: boolean) {
    const c = new PerspectiveCamera(30, 4 / 3)
    if (house) c.position.set(-21, 13, 31)
    else c.position.set(31, 24, 40)
    c.lookAt(0, house ? 3 : 7, 0)
    return pose(c)
}

// This perturbation is only for constructing the benchmark input.
export function start(truth: Pose, scan: boolean, scale: number) {
    const c = new PerspectiveCamera(truth.fov, 4 / 3)
    c.position.fromArray(truth.position)
    c.quaternion.copy(rotation(truth))
    c.translateX((scan ? 0.24 : 1.3) * scale)
    c.translateY((scan ? -0.12 : -0.45) * scale)
    c.translateZ((scan ? 0.16 : 0.6) * scale)
    c.rotateY((scan ? 0.021 : -0.045) * scale)
    c.rotateZ(0.025 * scale)
    return pose(c)
}

export async function decode(file: Blob) {
    const bitmap = await createImageBitmap(file)
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    return ctx.getImageData(0, 0, canvas.width, canvas.height)
}

async function compress(image: Picture) {
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0)
    const jpeg = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('JPEG encoding failed')), 'image/jpeg', 0.45))
    return decode(jpeg)
}

export function fixtures(viewer: ThreeViewer) {
    const generators = viewer.addPluginSync(RuntimeGeneratorPlugin)
    generators.trustedUrls.push(folder)
    const hemi = new HemisphereLight2(0xffffff, 0xc8c7d9, 1.9)
    const sun = new DirectionalLight2(0xffefd1, 2.5)
    viewer.scene.addObject(hemi)
    viewer.scene.addObject(sun)
    viewer.scene.backgroundColor = new Color('#26323b')
    viewer.renderManager.stableNoise = true
    const camera = viewer.scene.mainCamera
    camera.controlsMode = ''
    camera.userData.autoLookAtTarget = false
    camera.autoNearFar = false
    camera.minNearPlane = camera.near = near
    camera.maxFarPlane = camera.far = far
    const models = new Map<string, IObject3D>()
    async function show(name: string) {
        for (const [key, model] of models) model.visible = key === name
        if (models.has(name)) return
        const object = name === 'scan' ? await viewer.import<IObject3D>(scanFolder + 'flat-roof.glb') :
            await viewer.import<IObject3D>(folder + 'model-grammar-' + name + '.js', {
                fileExtension: 'tpgen', forceImport: true, params: name === 'house' ? {show: 'sketch'} : {},
            })
        if (!object) throw new Error('Failed to load ' + name)
        models.set(name, object)
        viewer.scene.addObject(object, {addToRoot: true})
    }
    async function render(p: Pose, relight = false) {
        camera.position.fromArray(p.position)
        camera.rotation.set(...p.rotation, 'YXZ')
        camera.fov = p.fov
        camera.updateProjectionMatrix()
        camera.setDirty()
        if (relight) sun.position.set(-6, 3, -2)
        else sun.position.set(4, 7, 2)
        hemi.intensity = relight ? 1.15 : 1.9
        sun.color.setHex(relight ? 0xffc189 : 0xffefd1)
        return captureVisualFrame(viewer, {gbuffer: true})
    }
    async function prepare(label: string, scale: number, file?: Blob) {
        const scan = photos.find(p => p.label === label), house = label.startsWith('House')
        const name = scan ? 'scan' : house ? 'house' : 'parametric-hall'
        const truth = scan?.pose ?? target(house)
        const initial = start(truth, !!scan, scale)
        const wrong = label.endsWith('Wrong model')
        await show(wrong ? 'house' : name)
        let image: Picture
        if (file) image = await decode(file)
        else if (scan) {
            const response = await fetch(scanFolder + scan.file)
            if (!response.ok) throw new Error('Photo download failed')
            image = await decode(await response.blob())
        } else {
            const combined = label.endsWith('Combined')
            const frame = await render(truth, combined || label.endsWith('Relit'))
            const {width, height, data} = frame
            if (combined || label.endsWith('Recoloured')) recolour(frame)
            if (label.endsWith('Blank image')) data.fill(255)
            image = combined || label.endsWith('JPEG') ? await compress(frame) : {width, height, data}
        }
        await show(name)
        const model = await render(initial)
        return {model, image, initial, truth: file || wrong || label.endsWith('Blank image') ? undefined : truth}
    }
    return {render, prepare}
}

// Change only foreground RGB. Never supply the target mask to the matcher.
function recolour({data, mask}: VisualFrame) {
    for (let i = 0; i < mask!.length; i++) {
        if (!mask![i]) continue
        const j = i * 4, r = data[j], b = data[j + 2]
        data[j] = b * 0.68
        data[j + 1] = data[j + 1] * 0.84 + 16
        data[j + 2] = 0.8 * r + 48
    }
}
