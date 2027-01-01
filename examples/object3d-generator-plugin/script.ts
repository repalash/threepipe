import {
    _testFinish,
    _testStart,
    LoadingScreenPlugin,
    Object3DGeneratorPlugin,
    Object3DWidgetsPlugin,
    PickingPlugin,
    ThreeViewer, UndoManagerPlugin,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {HierarchyUiPlugin} from '@threepipe/plugin-tweakpane-editor'

async function init() {

    const viewer = new ThreeViewer({
        renderScale: 'auto',
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        plugins: [PickingPlugin, Object3DWidgetsPlugin, HierarchyUiPlugin, new LoadingScreenPlugin({preset: 'XYZ', colors: ['#0f6a80', '#37c5d1', '#d08a35']}), UndoManagerPlugin],
    })
    const generator = viewer.addPluginSync(Object3DGeneratorPlugin)

    viewer.scene.setBackgroundColor('#444466')

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    await viewer.load('https://samples.threepipe.org/minimal/DamagedHelmet/glTF/DamagedHelmet.gltf', {
        autoCenter: true,
        autoScale: true,
    })

    console.log(generator.generators)

    const object = generator.generate('light-directional', {color: 0x00ff00})
    console.log(object)

    viewer.getPlugin(PickingPlugin)?.setSelectedObject(object)

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin())
    ui.setupPluginUi(Object3DGeneratorPlugin)!.expanded = true
    ui.setupPluginUi(HierarchyUiPlugin)
    ui.setupPluginUi(PickingPlugin)

}

_testStart()
init().finally(_testFinish)

