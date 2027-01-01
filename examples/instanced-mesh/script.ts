import {
    _testFinish,
    _testStart,
    DepthBufferPlugin,
    Euler,
    GBufferPlugin,
    InstancedMesh2,
    IObject3D,
    LoadingScreenPlugin,
    Matrix4,
    PickingPlugin,
    Quaternion,
    RenderTargetPreviewPlugin,
    ThreeViewer,
    Vector3,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'

async function init() {

    const viewer = new ThreeViewer({
        renderScale: 'auto',
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: false,
        rgbm: false,
        debug: true,
        plugins: [new LoadingScreenPlugin({preset: 'XYZ', colors: ['#e0202a', '#9a9a9a', '#f2f2f2']}), DepthBufferPlugin, PickingPlugin],
    })

    viewer.scene.mainCamera.autoNearFar = false
    viewer.scene.mainCamera.minNearPlane = 0.1
    viewer.scene.mainCamera.maxFarPlane = 100
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    const object = await viewer.load<IObject3D>('https://samples.threepipe.org/minimal/DamagedHelmet/glTF/DamagedHelmet.gltf', {
        autoCenter: true,
        autoScale: true,
    })

    const mesh = object?.getObjectByName('node_damagedHelmet_-6514')
    if (mesh) {
        const instancedMesh = new InstancedMesh2(mesh.geometry, mesh.material, 20)
        mesh.parent!.add(instancedMesh)
        mesh.removeFromParent()
        for (let i = 0; i < instancedMesh.count; i++) {
            const position = new Vector3(
                (Math.random() - 0.5) * 6,
                (Math.random() - 0.5) * 6,
                (Math.random() - 0.5) * 6,
            )
            const scale = 0.7 + Math.random() * 0.3
            const quat = new Quaternion().setFromEuler(new Euler(
                Math.random() * Math.PI,
                Math.random() * Math.PI,
                Math.random() * Math.PI,
            ))
            const matrix = new Matrix4().compose(position, quat, new Vector3(scale, scale, scale))
            instancedMesh.setMatrixAt(i, matrix)
        }
        viewer.getPlugin(PickingPlugin)?.setSelectedObject(instancedMesh)
    }

    viewer.scene.backgroundColor?.set(0x222222)

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin())
    // ui.appendChild(obj.uiConfig)
    ui.setupPluginUi(PickingPlugin)

    // todo bounding box is not correct for instanced mesh
    // duration=0 for instant fit on load (no animation)
    viewer.fitToView(undefined, 4, 0)

    const gbufferPlugin = viewer.getOrAddPluginSync(GBufferPlugin)!

    const targetPreview = viewer.addPluginSync(RenderTargetPreviewPlugin)
    targetPreview.addTarget(()=> gbufferPlugin.target, 'normalDepth')
    targetPreview.addTarget(()=> gbufferPlugin.target, 'gBufferFlags', false, false, true, undefined, 1)
    targetPreview.addTarget(()=>({texture: viewer.getPlugin(DepthBufferPlugin)?.texture}), 'depthTexture')
}

_testStart()
init().finally(_testFinish)

