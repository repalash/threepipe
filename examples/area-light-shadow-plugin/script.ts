import {
    _testFinish, _testStart,
    IObject3D,
    ITexture,
    LoadingScreenPlugin,
    Mesh,
    Mesh2,
    PhysicalMaterial,
    PlaneGeometry,
    ProgressivePlugin,
    RectAreaLight2,
    SRGBColorSpace,
    SSAAPlugin,
    ThreeViewer,
    Vector3,
} from 'threepipe'
import {SkinPlugin} from '@threepipe/plugin-human'
import {AreaLightShadowPlugin, PortraitCameraPlugin} from '@threepipe/webgi-plugins'
import {createExampleCard} from '../examples-utils/example-card.js'

// Infinite, 3D Head Scan by Lee Perry-Smith (CC BY 3.0, http://www.ir-ltd.net), based on a work at triplegangers.com
const HEAD = 'https://files.threepipe.org/a/79b835ab9a88604d/'

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    renderScale: 'auto',
    msaa: true,
    tonemap: false, // the portrait camera has its own curve
    plugins: [LoadingScreenPlugin, new ProgressivePlugin(64), SSAAPlugin, AreaLightShadowPlugin, SkinPlugin, new PortraitCameraPlugin(1)],
})

async function init() {
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    viewer.scene.environmentIntensity = 0.12
    viewer.scene.setBackgroundColor('#0d0e10')

    const [head, map, normalMap] = await Promise.all([
        viewer.load<IObject3D>(HEAD + 'LeePerrySmith.glb', {autoCenter: true, autoScale: true, autoScaleRadius: 2}),
        viewer.load<ITexture>(HEAD + 'Map-COL.jpg'),
        viewer.load<ITexture>(HEAD + 'Infinite-Level_02_Tangent_SmoothUV.jpg'),
    ])
    map!.colorSpace = SRGBColorSpace
    const material = new PhysicalMaterial({name: 'skin', map, normalMap, roughness: 0.42})
    material.normalScale.setScalar(0.8)
    head!.traverse(o => {
        if (!(o as any as Mesh).isMesh) return
        o.material = material
        o.castShadow = o.receiveShadow = true
    })
    SkinPlugin.EnableSkin(material, {realSize: 370})

    // the wall behind, which gets the shadow of the head
    const wall = new Mesh2(new PlaneGeometry(14, 8) as any, new PhysicalMaterial({color: '#8b8f96', roughness: 0.9}) as any)
    wall.position.set(0, 0.5, -1.6)
    wall.castShadow = false
    wall.receiveShadow = true
    viewer.scene.addObject(wall)

    const key = new RectAreaLight2(0xfff3e6, 1, 1, 1)
    viewer.scene.addObject(key)

    viewer.scene.mainCamera.position.set(0.3, 0.75, 4.4)
    viewer.scene.mainCamera.target.set(0, 0.5, 0)
    viewer.scene.mainCamera.setDirty()

    const shadows = viewer.getPlugin(AreaLightShadowPlugin)!, camera = viewer.getPlugin(PortraitCameraPlugin)!
    const state = {size: 1, angle: 45}
    const update = () => {
        const a = state.angle * Math.PI / 180
        key.width = key.height = state.size
        key.intensity = 26 / (state.size * state.size) // the same light from a lamp of any size
        key.position.set(Math.sin(a) * 3, 2.2, Math.cos(a) * 3)
        key.lookAt(new Vector3(0, 0.4, 0))
        key.setDirty()
    }
    update()

    createExampleCard(viewer, {
        description: 'A square lamp with real soft shadows: a small one gives hard edges, a large one soft ones. The skin and the wall both get them. Turn the shadows off to see what an area light looks like without.',
        actions: [
            {type: 'checkbox', label: 'Shadows', property: [shadows, 'enabled'], onChange: () => shadows.setDirty()},
            {type: 'slider', label: 'Lamp size', bounds: [0.15, 3], property: [state, 'size'], onChange: update},
            {type: 'slider', label: 'Lamp angle', bounds: [-180, 180], property: [state, 'angle'], onChange: update},
            {type: 'slider', label: 'Aperture', bounds: [0, 0.08], property: [camera, 'aperture']},
            {type: 'slider', label: 'Exposure', bounds: [0.2, 3], property: [camera, 'exposure']},
        ],
    })
}

_testStart()
init().finally(_testFinish)
