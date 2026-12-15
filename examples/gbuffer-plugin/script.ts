import {
    _testFinish, _testStart,
    downloadBlob,
    FloatType,
    GBufferPlugin,
    HalfFloatType,
    IObject3D,
    LoadingScreenPlugin,
    RenderTargetPreviewPlugin,
    ThreeViewer,
} from 'threepipe'
import {createExampleCard} from '../examples-utils/example-card.js'

const viewer = new ThreeViewer({
    renderScale: 'auto',
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    msaa: true,
    zPrepass: true,
    plugins: [LoadingScreenPlugin],
})

async function init() {

    const gbufferPlugin = viewer.addPluginSync(new GBufferPlugin(
        HalfFloatType,
        true, // isPrimaryGBuffer (used for zprepass etc)
        true, // enabled by default
        true, // render the flags buffer (used for eg selective tonemapping)
        true, // render depth texture
        FloatType)) // render depth texture as Float type. available - UnsignedShort(16 bits), UnsignedInt(24 bits) or Float(32 bits)

    // also the back faces: the nearest one behind each pixel (normal and depth), the thickness of the objects for
    // screen-space effects like SSReflectionPlugin. A second draw of the objects, done while someone asks for it.
    gbufferPlugin.requestBackfaces('gbuffer-plugin example')

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    const model = await viewer.load<IObject3D>('https://samples.threepipe.org/demos/kira.glb', {
        autoCenter: true,
        autoScale: true,
    })

    let id = 1
    model?.traverse((o) => {
        o.materials?.forEach(m=>{
            if (!m.userData.gBufferData) m.userData.gBufferData = {}
            if (!m.userData.gBufferData.materialId) m.userData.gBufferData.materialId = id += 10
        })
    })

    // Disable automatic near/far plane calculation based on scene bounding box
    viewer.scene.mainCamera.userData.autoNearFar = false
    viewer.scene.mainCamera.userData.minNearPlane = 1
    viewer.scene.mainCamera.userData.maxFarPlane = 10
    viewer.scene.refreshScene()

    const gbufferTarget = gbufferPlugin.target
    if (!gbufferTarget) {
        throw new Error('gbufferPlugin.target returned undefined')
    }

    // to render depth buffer to screen, uncomment this line:
    // viewer.renderManager.screenPass.overrideReadBuffer = gbufferTarget

    const targetPreview = viewer.addPluginSync(RenderTargetPreviewPlugin)
    targetPreview.addTarget(()=> gbufferPlugin.target, 'normalDepth')
    targetPreview.addTarget(()=> gbufferPlugin.target, 'gBufferFlags', false, false, true, undefined, 1)
    targetPreview.addTarget(()=>({texture: gbufferPlugin.depthTexture}), 'depthTexture')
    targetPreview.addTarget(()=> gbufferPlugin.backfaceTarget, 'backfaces')

    const screenPass = viewer.renderManager.screenPass

    createExampleCard(viewer, {
        description: 'Renders normals, depth and material flags in one pass (GBufferPlugin) for the post-processing effects, and here also the back faces (the nearest one behind each pixel). The previews at the bottom show the targets; toggle one on the canvas.',
        actions: [
            {type: 'folder', label: 'Show', children: [
                {type: 'button', label: 'Toggle Normal+Depth', icon: 'layers', value: () => {
                    const rt = gbufferPlugin.normalDepthTexture
                    screenPass.overrideReadBuffer = screenPass.overrideReadBuffer?.texture === rt ? null : {texture: rt}
                    viewer.setDirty()
                }},
                {type: 'button', label: 'Toggle Gbuffer Flags', icon: 'blend', value: () => {
                    const rt = gbufferPlugin.flagsTexture
                    screenPass.overrideReadBuffer = screenPass.overrideReadBuffer?.texture === rt ? null : {texture: rt}
                    viewer.setDirty()
                }},
                {type: 'button', label: 'Toggle Depth Texture', icon: 'layers', value: () => {
                    const rt = gbufferPlugin.depthTexture
                    screenPass.overrideReadBuffer = screenPass.overrideReadBuffer?.texture === rt ? null : {texture: rt}
                    viewer.setDirty()
                }},
                {type: 'button', label: 'Toggle Back Faces', icon: 'layers', value: () => {
                    const rt = gbufferPlugin.backfaceTexture
                    screenPass.overrideReadBuffer = screenPass.overrideReadBuffer?.texture === rt ? null : {texture: rt}
                    viewer.setDirty()
                }},
            ]},
            {type: 'button', label: 'Download snapshot', icon: 'camera', value: async() => {
                const blob = await viewer.getScreenshotBlob({mimeType: 'image/png'})
                if (blob) downloadBlob(blob, 'file.png')
                else console.error('Unable to get screenshot')
            }},
        ],
    })

}

_testStart()
init().finally(_testFinish)
