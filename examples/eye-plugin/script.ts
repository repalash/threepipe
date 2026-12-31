import {
    _testFinish, _testStart,
    LoadingScreenPlugin,
    ProgressivePlugin,
    RectAreaLight2,
    SSAAPlugin,
    ThreeViewer,
    Vector3,
} from 'threepipe'
import {createIrisMaps, EyePlugin, IRIS_COLORS} from '@threepipe/plugin-human'
import {createExampleCard} from '../examples-utils/example-card.js'

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    renderScale: 'auto',
    msaa: true,
    plugins: [LoadingScreenPlugin, ProgressivePlugin, SSAAPlugin, EyePlugin],
})

async function init() {
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    viewer.scene.environmentIntensity = 0.5
    viewer.scene.setBackgroundColor('#3a3f47')

    // eyes of 1 unit, 2.7 apart: as far as in a face
    const eyes = [-1.35, 1.35].map(x => {
        const eye = EyePlugin.CreateEye(1, createIrisMaps(IRIS_COLORS.green))
        eye.position.x = x
        viewer.scene.addObject(eye)
        return eye
    })

    const softbox = new RectAreaLight2(0xffffff, 3, 2.5, 3.5)
    softbox.position.set(-4, 3.5, 6)
    softbox.lookAt(0, 0, 0)
    viewer.scene.addObject(softbox)

    const camera = viewer.scene.mainCamera
    camera.position.set(0, 0, 6.5)
    camera.target.set(0, 0, 0)
    camera.setDirty()

    // the eyes look at the pointer
    const state = {color: 'green' as keyof typeof IRIS_COLORS, seed: 1, follow: true}
    const target = new Vector3(0, 0, 9)
    const look = () => {
        for (const eye of eyes) {
            eye.lookAt(target)
            eye.setDirty()
        }
    }
    look()
    viewer.canvas.addEventListener('pointermove', e => {
        if (!state.follow) return
        const box = viewer.canvas.getBoundingClientRect()
        // a point under the pointer, between the eyes and the camera
        target.set((e.clientX - box.left) / box.width * 2 - 1, 1 - (e.clientY - box.top) / box.height * 2, 0.5).unproject(camera)
        target.sub(camera.position).setLength(camera.position.length() * 0.45).add(camera.position)
        look()
    })

    const settings = eyes.map(e => e.material as any).map(m => m.userData._eye)
    const update = () => eyes.forEach(e => (e.material as any).setDirty())
    const paint = () => {
        const maps = createIrisMaps({...IRIS_COLORS[state.color], seed: state.seed})
        const old = settings[0]
        old.irisMap.dispose()
        old.irisHeightMap.dispose()
        settings.forEach(s => Object.assign(s, maps))
        update()
    }
    const both = (key: string) => ({
        getValue: () => settings[0][key],
        setValue: (v: number) => {
            settings.forEach(s => s[key] = v)
            update()
        },
    })
    createExampleCard(viewer, {
        description: 'The cornea bends the view to an iris that lies behind it: turn around the eyes and watch the pupil. The eyes follow the pointer. The iris is made in the browser, each number is another one.',
        actions: [
            {type: 'dropdown', label: 'Colour', property: [state, 'color'], children: Object.keys(IRIS_COLORS).map(label => ({label})), onChange: paint},
            {type: 'slider', label: 'Iris number', bounds: [1, 50], stepSize: 1, property: [state, 'seed'], onChange: paint},
            {type: 'slider', label: 'Pupil', bounds: [0.8, 4], ...both('pupil')},
            {type: 'slider', label: 'Dark ring', bounds: [0, 1], ...both('limbus')},
            {type: 'checkbox', label: 'Follow the pointer', property: [state, 'follow']},
        ],
    })
}

_testStart()
init().finally(_testFinish)
