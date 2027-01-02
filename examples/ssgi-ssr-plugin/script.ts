import {
    _testFinish, _testStart,
    AssetExporterPlugin,
    GBufferPlugin,
    getUrlQueryParam,
    IObject3D,
    LoadingScreenPlugin,
    Object3DWidgetsPlugin,
    PickingPlugin,
    RenderTargetPreviewPlugin,
    SSAAPlugin,
    ThreeViewer,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {BloomPlugin, SSGIPlugin, SSReflectionPlugin, TemporalAAPlugin, OutlinePlugin} from '@threepipe/webgi-plugins'

async function init() {

    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        rgbm: true,
        zPrepass: false,
        renderScale: 'auto',
        maxRenderScale: 1.5,
        dropzone: {
            addOptions: {
                disposeSceneObjects: true,
            },
        },
        plugins: [new LoadingScreenPlugin({preset: 'Gold'}), GBufferPlugin, BloomPlugin, PickingPlugin, SSAAPlugin, TemporalAAPlugin, OutlinePlugin, Object3DWidgetsPlugin, AssetExporterPlugin, new SSReflectionPlugin(ssrInline), SSGIPlugin],
        // rgbm: false,
    })
    viewer.renderManager.stableNoise = true

    viewer.getPlugin(SSReflectionPlugin)!.enabled = false

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin())
    const model = await viewer.load<IObject3D>('https://samples.threepipe.org/demos/sponza-ssgi-ssr.glb')
    viewer.scene.environmentIntensity = 0.0
    viewer.getPlugin(SSGIPlugin)!.pass!.stepCount = 8

    ui.setupPluginUi(SSGIPlugin)
    ui.setupPluginUi(SSReflectionPlugin)
    model?.traverse((obj) => {
        if (obj.isLight) {
            ui.appendChild(obj.uiConfig)
        }
    })
    ui.setupPluginUi(PickingPlugin)
    ui.setupPluginUi(BloomPlugin)
    ui.setupPluginUi(TemporalAAPlugin)

    if (!window.TESTING) {
        const targetPreview = viewer.addPluginSync(RenderTargetPreviewPlugin)
        targetPreview.addTarget(() => viewer.getPlugin(SSGIPlugin)!.target, 'ssgi')
        if (!ssrInline) {
            targetPreview.addTarget(() => viewer.getPlugin(SSReflectionPlugin)!.target, 'ssr')
            targetPreview.addTarget(() => viewer.getPlugin(SSReflectionPlugin)!.rawTarget, 'ssr raw')
        }
    }

}

// The trace pass mode (denoised reflections, steady in motion); ?ssr=inline traces in the material shaders instead.
const ssrInline = getUrlQueryParam('ssr') === 'inline'

_testStart()
init().finally(_testFinish)
