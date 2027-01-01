import {
    _testFinish,
    _testStart,
    IObject3D,
    LoadingScreenPlugin,
    PhysicalMaterial,
    SSAAPlugin,
    ThreeViewer,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {BloomPlugin, TemporalAAPlugin} from '@threepipe/webgi-plugins'
import {createExampleCard} from '../examples-utils/example-card.js'

async function init() {
    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: false,
        rgbm: false,
        zPrepass: false,
        renderScale: 1,
        // rgbm: false,
        maxHDRIntensity: 8,
        dropzone: {
            addOptions: {
                disposeSceneObjects: true,
            },
        },
        plugins: [new LoadingScreenPlugin({preset: 'XYZ', colors: ['#37c5d1', '#8df6ff', '#ffd27a']}), SSAAPlugin, TemporalAAPlugin],
    })

    const bloom = viewer.addPluginSync(BloomPlugin)
    const ui = viewer.addPluginSync(new TweakpaneUiPlugin())

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr', {
        setBackground: true,
    })
    const result = await viewer.load<IObject3D>('https://samples.threepipe.org/minimal/DamagedHelmet/glTF/DamagedHelmet.gltf', {
        autoCenter: true,
        autoScale: true,
    })
    const model = result?.getObjectByName('node_damagedHelmet_-6514')
    const materials = (model?.materials || []) as PhysicalMaterial[]

    ui.setupPluginUi(bloom, {expanded: true})

    for (const material of materials) {
        ui.appendChild(material.uiConfig)
    }

    bloom.pass!.intensity = 3

    createExampleCard(viewer, {
        description: 'BloomPlugin (webgi-plugins) makes the brightest parts of the HDR render glow: here the lamps, the eyes and the visor ring of the helmet. Turn it off to compare; Threshold sets how bright a pixel must be to glow. The material panels set how strongly the helmet emits light.',
        actions: [
            {type: 'checkbox', label: 'Bloom', icon: 'sparkles', property: [bloom, 'enabled']},
            {type: 'slider', label: 'Intensity', bounds: [0, 3], stepSize: 0.01, property: [bloom.pass!, 'intensity']},
            {type: 'slider', label: 'Threshold', bounds: [0, 2], stepSize: 0.01, property: [bloom.pass!, 'threshold']},
        ],
    })
    bloom.pass!.threshold = 1

    // viewer.scene.background = null
    // bloom.pass!.bloomDebug = true

}

_testStart()
init().finally(_testFinish)
