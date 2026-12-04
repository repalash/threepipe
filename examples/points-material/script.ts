import {
    _testFinish,
    _testStart,
    IObject3D,
    LoadingScreenPlugin,
    PointsMaterial2,
    PointsShape,
    PointsSizeMode,
    GBufferPlugin,
    ThreeViewer,
} from 'threepipe'
import {PCDLoadPlugin, XYZLoadPlugin} from '@threepipe/plugins-extra-importers'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {createExampleCard} from '../examples-utils/example-card.js'

async function init() {

    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        renderScale: 'auto',
        msaa: true,
        plugins: [LoadingScreenPlugin, PCDLoadPlugin, XYZLoadPlugin],
    })
    // the points are drawn into the GBuffer (normal, depth) at their size and shape too, for effects that read it
    const gbuffer = viewer.addPluginSync(GBufferPlugin)
    viewer.scene.setBackgroundColor('#202124')

    // a head scan (PCD) and a helix of 201 points (XYZ); the loaders size the points to each cloud (estimatePointSize)
    const options = {autoScale: true, autoCenter: true}
    const [head, helix] = await Promise.all([
        viewer.load<IObject3D>('https://threejs.org/examples/models/pcd/binary/Zaghetto.pcd', options),
        viewer.load<IObject3D>('https://threejs.org/examples/models/xyz/helix_201.xyz', options),
    ])
    head!.position.x = -1.2
    helix!.position.x = 1.2
    head!.setDirty?.()
    helix!.setDirty?.()

    const materials: PointsMaterial2[] = []
    for (const o of [head, helix]) o?.traverse((c: any) => c.material?.isPointsMaterial2 && materials.push(c.material))
    const sizes = materials.map(m => m.size)

    // the card's controls change both clouds
    const settings = {
        get sizeMode() {return materials[0].sizeMode},
        set sizeMode(v: PointsSizeMode) {
            // the loaders' sizes are in world units; in pixels mode, 3 px
            materials.forEach((m, i) => {
                m.sizeMode = v
                m.size = v === 'pixels' ? 3 * this.sizeScale : sizes[i] * this.sizeScale
                m.setDirty()
            })
        },
        get shape() {return materials[0].shape},
        set shape(v: PointsShape) {materials.forEach(m => {m.shape = v; m.setDirty()})},
        sizeScale: 1,
        get size() {return this.sizeScale},
        set size(v: number) {
            this.sizeScale = v
            materials.forEach((m, i) => {m.size = (m.sizeMode === 'pixels' ? 3 : sizes[i]) * v; m.setDirty()})
        },
        get minPixelSize() {return materials[0].minPixelSize},
        set minPixelSize(v: number) {materials.forEach(m => {m.minPixelSize = v; m.setDirty()})},
        get maxPixelSize() {return materials[0].maxPixelSize},
        set maxPixelSize(v: number) {materials.forEach(m => {m.maxPixelSize = v; m.setDirty()})},
        // the object's scale applies to world sizes: the points stay the same size compared to the cloud
        bigger: false,
    }
    const setBigger = (v: boolean) => {
        settings.bigger = v
        for (const o of [head, helix]) {
            o!.scale.multiplyScalar(v ? 10 : 0.1)
            o!.position.multiplyScalar(v ? 10 : 0.1)
            o!.setDirty?.()
        }
        viewer.scene.mainCamera.position.multiplyScalar(v ? 10 : 0.1)
        viewer.scene.mainCamera.setDirty()
    }

    createExampleCard(viewer, {
        description: 'PointsMaterial2 draws point clouds: in world units (scaled with the object, kept between the pixel limits), in pixels, or as three.js does (attenuated); square or round. Zoom in and out, and scale the clouds ten times: world-sized points keep their size compared to the cloud.',
        actions: [
            {type: 'dropdown', label: 'Size mode', property: [settings, 'sizeMode'], children: ['world', 'pixels', 'attenuated'].map(label => ({label}))},
            {type: 'dropdown', label: 'Shape', property: [settings, 'shape'], children: ['circle', 'square'].map(label => ({label}))},
            {type: 'slider', label: 'Size ×', property: [settings, 'size'], bounds: [0.25, 4], stepSize: 0.05},
            {type: 'slider', label: 'Min pixels', property: [settings, 'minPixelSize'], bounds: [0, 20], stepSize: 0.5},
            {type: 'slider', label: 'Max pixels', property: [settings, 'maxPixelSize'], bounds: [1, 200], stepSize: 1},
            {type: 'checkbox', label: 'Scale ×10', property: [settings, 'bigger'], onChange: () => setBigger(settings.bigger)},
            {type: 'button', label: 'Show the GBuffer (normal and depth)', icon: 'layers', value: () => {
                const screenPass = viewer.renderManager.screenPass
                const texture = gbuffer.normalDepthTexture
                screenPass.overrideReadBuffer = screenPass.overrideReadBuffer?.texture === texture ? null : {texture}
                viewer.setDirty()
            }},
        ],
    })

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true))
    ui.appendChild(materials[0].uiConfig)

}

_testStart()
init().finally(_testFinish)
