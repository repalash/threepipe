import {
    _testFinish,
    _testStart,
    Color,
    ContactShadowGroundPlugin,
    LoadingScreenPlugin,
    Mesh,
    PhysicalMaterial,
    SphereGeometry,
    ThreeViewer,
    TorusKnotGeometry,
} from 'threepipe'
import {ThinFilmLayerPlugin} from '@threepipe/webgi-plugins'
import {createExampleCard} from '../examples-utils/example-card.js'

async function init() {
    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        renderScale: 'auto',
        plugins: [new LoadingScreenPlugin({preset: 'Holographic'}), ContactShadowGroundPlugin, ThinFilmLayerPlugin],
    })
    viewer.scene.backgroundColor = new Color('#dfe3e6')
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')

    const material = new PhysicalMaterial({color: '#d8dde2', roughness: 0.16, metalness: 1})
    const knot = viewer.scene.addObject(new Mesh(new TorusKnotGeometry(0.65, 0.24, 260, 48), material))
    knot.position.set(-1.1, 1.05, 0)
    const sphere = viewer.scene.addObject(new Mesh(new SphereGeometry(0.95, 96, 64), material))
    sphere.position.set(1.25, 1.05, 0)
    ThinFilmLayerPlugin.AddThinFilmLayer(material, {filmFactor: 0.8})

    const camera = viewer.scene.mainCamera
    camera.position.set(0.6, 1.9, 5.6)
    camera.target.set(0.1, 0.95, 0)
    camera.setDirty()

    const settings = material.userData._thinFilmLayer!
    const base = settings.baseLayerFactors as number[]
    const noise = settings.noiseLayerFactors as number[]
    const pattern = settings.colorNoiseParams as number[]
    const onChange = () => material.setDirty()
    createExampleCard(viewer, {
        description: 'A film of changing colours on metal, like oil or heat-treated steel. Orbit to see the colours follow the view angle. The noise layer needs UVs.',
        actions: [
            {type: 'checkbox', label: 'Thin film', property: [settings, 'hasThinFilm'], onChange},
            {type: 'slider', label: 'Intensity', bounds: [0, 1], stepSize: 0.01, property: [settings, 'filmFactor'], onChange},
            {type: 'slider', label: 'Hue', bounds: [0, 1], stepSize: 0.01, property: [base, 0], onChange},
            {type: 'slider', label: 'Saturation', bounds: [0, 1], stepSize: 0.01, property: [base, 1], onChange},
            {type: 'slider', label: 'Noise amount', bounds: [0, 1], stepSize: 0.01, property: [noise, 3], onChange},
            {
                type: 'slider', label: 'Noise scale', bounds: [0.05, 2], stepSize: 0.01,
                getValue: () => pattern[0],
                setValue: (v: number) => { pattern[0] = pattern[1] = v },
                onChange,
            },
        ],
    })
}

_testStart()
init().finally(_testFinish)
