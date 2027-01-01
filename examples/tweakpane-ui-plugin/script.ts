import {_testFinish, _testStart, IObject3D, LoadingScreenPlugin, ThreeViewer, TonemapPlugin} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'

async function init() {

    const viewer = new ThreeViewer({
        renderScale: 'auto',
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        plugins: [new LoadingScreenPlugin({preset: 'XYZ', colors: ['#0f6a80', '#37c5d1', '#d08a35']})],
    })

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin())
    ui.appendChild(viewer.uiConfig)
    ui.setupPluginUi(TonemapPlugin)
    ui.setupPluginUi(TweakpaneUiPlugin) // to change the color scheme

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    const result = await viewer.load<IObject3D>('https://samples.threepipe.org/minimal/DamagedHelmet/glTF/DamagedHelmet.gltf', {
        autoCenter: true,
        autoScale: true,
    })
    const mesh = result?.getObjectByName('node_damagedHelmet_-6514')
    ui.appendChild(mesh?.uiConfig)

}

_testStart()
init().finally(_testFinish)
