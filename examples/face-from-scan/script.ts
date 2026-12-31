import {_testFinish, _testStart, AmbientLight2, LoadingScreenPlugin, ProgressivePlugin, RectAreaLight2, SSAAPlugin, ThreeViewer, Vector3} from 'threepipe'
import {EyePlugin, HairPlugin, SkinPlugin} from '@threepipe/plugin-human'
import {Face, FaceModel, type FaceRecipe} from '@threepipe/plugin-character-creator'
import {AreaLightShadowPlugin, PortraitCameraPlugin, SoftboxPlugin, TemporalAAPlugin} from '@threepipe/webgi-plugins'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {onPhone, saveMemory} from '../examples-utils/portrait-studio.js'

// Abraham Lincoln, rebuilt from the two casts that were made of his face, beside a photo of him. The colours, the hair and
// the beard are made up to go with the photo. Casts: Leonard Volk, 1860, and Clark Mills, 1865, scanned by the Smithsonian
// (CC0, https://3d.si.edu). Photo: Alexander Gardner, 8 November 1863, Library of Congress (public domain). Head mesh and
// skin: "nobody" by Ediz Ege Mercan (MIT). How heads differ: GNM by Google (Apache 2.0).
const MODEL = 'https://files.threepipe.org/a/658327264a497faf/', PERSON = 'https://files.threepipe.org/a/0045e14b23d6efd8/'

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    renderScale: 'auto',
    msaa: true,
    rgbm: false,
    tonemap: false,
    maxQueuedFrames: 2, // changes do not wait for many frames of the picture before
    plugins: [LoadingScreenPlugin, new ProgressivePlugin(64), SSAAPlugin, AreaLightShadowPlugin, SoftboxPlugin, HairPlugin, EyePlugin, new SkinPlugin(1024), new PortraitCameraPlugin(1.85)],
})
viewer.addPluginSync(new TemporalAAPlugin()).pass!.sharpHistory = true // hair does not flicker while the camera moves

const recipe: FaceRecipe & {hair: object, beard: object, skin: object, eyes: object} = {
    lines: null, // his own are in the casts
    age: 24, neck: 0.9, // the folds are in the surface of the casts
    skin: {age: 55, melanin: -0.05, blood: 0.28, unevenness: 0.9, moles: 0, spots: 0.25, clear: 0.4, lips: 0.05, shaved: 0.1, shine: 0.45, pores: 1, seed: 4},
    eyes: {color: 'grey', pupil: 1.9, open: 0.75},
    hair: {length: 62, sides: 16, curls: 0.05, color: 'black', grey: 0, comb: 'left', volume: 0.75, shine: 0.7},
    brows: {amount: 1.8, width: 1.8, length: 12, color: 'black'},
    beard: {amount: 0.8, length: 15, style: 'curtain', color: 'darkBrown'},
}
const state = {photo: 0, plate: true, angle: -40, height: 46, size: 0.6, key: 2.15, fill: 0.6, room: 1.1}

async function init() {
    const read = async(f: string) => fetch(PERSON + f).then(async r => {
        if (!r.ok) throw new Error(`${f}: ${r.status}`)
        return r.arrayBuffer()
    })
    const [model, info, moved] = await Promise.all([FaceModel.Load(MODEL), read('person.json').then(d => JSON.parse(new TextDecoder().decode(d))), read('surface.bin')])
    recipe.modes = info.modes
    if (onPhone) saveMemory(viewer)
    const face = await Face.Create(model, viewer.renderManager.webglRenderer, {...recipe, hair: {amount: 0}, beard: {amount: 0}}, onPhone ? {scale: 0.5, strands: 0.5} : {})
    face.surface = Float32Array.from(new Int16Array(moved), v => v / 32767 * info.surface)
    await face.set(recipe)
    viewer.scene.addObject(face.object)

    // as the camera of 1863 stood
    const {turn, shift, distance, fov} = info.camera, camera = viewer.scene.mainCamera, lens = viewer.getPlugin(PortraitCameraPlugin)!, axis = new Vector3().fromArray(turn)
    face.object.quaternion.setFromAxisAngle(axis.clone().normalize(), axis.length())
    face.object.position.set(shift[0], shift[1], 0)
    face.object.updateMatrixWorld(true)
    ;(camera as any).fov = fov
    camera.autoNearFar = false
    camera.near = 0.3
    camera.far = 20
    lens.aperture = 0
    const front = () => {
        camera.position.set(0, 0, distance)
        camera.target.set(0, 0, 0)
        camera.setDirty()
        face.lookAt(new Vector3(0.02, 0.01, distance))
    }
    front()

    const key = new RectAreaLight2(0xffffff, 1, 1, 1), fill = new RectAreaLight2(0xffffff, 1, 2.6, 2), room = new AmbientLight2(0xffffff, 1), center = new Vector3(0, 0, 0.05)
    const light = () => {
        const place = (l: RectAreaLight2, angle: number, height: number, d: number) => {
            const a = angle * Math.PI / 180, h = height * Math.PI / 180
            l.position.set(Math.sin(a) * Math.cos(h), Math.sin(h), Math.cos(a) * Math.cos(h)).multiplyScalar(d).add(center)
            l.lookAt(center)
            l.setDirty()
        }
        key.width = key.height = 1.3 * state.size
        key.intensity = 5.2 * state.key / state.size ** 2
        fill.intensity = 0.42 * state.fill
        room.intensity = 0.09 * state.room
        place(key, state.angle, state.height, 1.6)
        place(fill, 60, 5, 2)
        room.setDirty()
    }
    for (const l of [key, fill, room]) viewer.scene.addObject(l)
    light()
    viewer.scene.setBackgroundColor('#9c9994')

    // the photo over the picture, and the colours as a glass plate of that time saw them: mostly blue light
    const box = viewer.canvas.parentElement!, photo = document.createElement('img')
    photo.src = PERSON + 'photo.jpg'
    photo.style.cssText = 'position:absolute;top:0;height:100%;left:50%;transform:translateX(-50%);pointer-events:none;opacity:0'
    box.appendChild(photo)
    const filter = document.createElement('div')
    filter.innerHTML = '<svg width="0" height="0" style="position:absolute"><filter id="plate" color-interpolation-filters="linearRGB"><feColorMatrix values="0.1 0.35 0.55 0 0 0.1 0.35 0.55 0 0 0.1 0.35 0.55 0 0 0 0 0 1 0"/></filter></svg>'
    document.body.appendChild(filter)
    const show = () => {
        photo.style.opacity = String(state.photo)
        viewer.canvas.style.filter = state.plate ? 'url(#plate)' : ''
    }
    show()

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(!onPhone))
    const slider = (label: string, name: keyof typeof state, min: number, max: number, onChange: () => void) => ({type: 'slider', label, bounds: [min, max], property: [state, name], onChange})
    const panel: any = {
        type: 'folder', label: 'Lincoln, 1863', expanded: true, children: [
            slider('Photo', 'photo', 0, 1, show),
            {type: 'checkbox', label: 'As a photo of 1863', property: [state, 'plate'], onChange: show},
            {type: 'button', label: 'View of the photo', value: front},
            {type: 'folder', label: 'Light', children: [slider('Angle', 'angle', -90, 90, light), slider('Height', 'height', -10, 80, light), slider('Size', 'size', 0.2, 1.6, light), slider('Key', 'key', 0, 3, light), slider('Fill', 'fill', 0, 4, light), slider('Room', 'room', 0, 6, light)]},
        ],
    }
    ui.appendChild(panel)
    ;(window as any).scan = {face, recipe, state, light, show, front}
}

_testStart()
init().finally(_testFinish)
