import {
    _testFinish,
    _testStart,
    ContactShadowGroundPlugin,
    IObject3D,
    LoadingScreenPlugin,
    ThreeViewer,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'

async function init() {

    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        renderScale: 'auto',
        plugins: [new LoadingScreenPlugin({preset: 'Blue', colors: ['#0f6a80', '#37c5d1', '#d08a35']})],
    })

    viewer.addPluginSync(ContactShadowGroundPlugin)

    await Promise.all([
        viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr'),
        viewer.load<IObject3D>('https://samples.threepipe.org/minimal/DamagedHelmet/glTF/DamagedHelmet.gltf'),
    ])

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin())
    ui.setupPluginUi(ContactShadowGroundPlugin, {expanded: true})

}

_testStart()
init().finally(_testFinish)
