import {
    _testFinish, _testStart,
    BaseGroundPlugin,
    Color,
    GBufferPlugin,
    getUrlQueryParam,
    LoadingScreenPlugin,
    PickingPlugin,
    RenderTargetPreviewPlugin,
    SSAAPlugin,
    ThreeViewer,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {BloomPlugin, SSReflectionPlugin, TemporalAAPlugin} from '@threepipe/webgi-plugins'

async function init() {

    const viewer = new ThreeViewer({
        renderScale: 'auto',
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        rgbm: true,
        dropzone: {
            addOptions: {
                disposeSceneObjects: true,
            },
        },
        plugins: [new LoadingScreenPlugin({preset: 'Chrome'}), GBufferPlugin, BloomPlugin, SSAAPlugin, TemporalAAPlugin],
        // rgbm: false,
    })
    viewer.renderManager.stableNoise = true

    // The trace pass mode (denoised reflections, steady in motion); ?ssr=inline traces in the material shaders instead.
    const inline = getUrlQueryParam('ssr') === 'inline'
    const ssrefl = viewer.addPluginSync(new SSReflectionPlugin(inline))
    const ground = viewer.addPluginSync(BaseGroundPlugin)
    viewer.addPluginSync(PickingPlugin)

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin())

    ui.setupPluginUi(ssrefl, {expanded: true})
    ui.setupPluginUi(BaseGroundPlugin)
    ui.setupPluginUi(PickingPlugin)
    ui.setupPluginUi(BloomPlugin)

    const targetPreview = viewer.addPluginSync(RenderTargetPreviewPlugin)
    if (!ssrefl.inlineShaderRayTrace) {
        targetPreview.addTarget(() => ssrefl.target, 'ssrefl')
        targetPreview.addTarget(() => ssrefl.rawTarget, 'ssrefl raw')
    }

    await viewer.load('https://samples.threepipe.org/demos/classic-watch.glb', {
        autoCenter: true,
        autoScale: false,
    })

    viewer.scene.backgroundColor = new Color(0x1B1B1F)
    ground.tonemapGround = false
    ground.material!.color!.set(0x1B1B1F)
    ground.material!.roughness = 0.2
    ground.material!.userData.separateEnvMapIntensity = true
    ground.material!.envMapIntensity = 0

}

_testStart()
init().finally(_testFinish)
