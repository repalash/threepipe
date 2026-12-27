import {
    _testFinish, _testStart,
    DirectionalLight2,
    IObject3D,
    ITexture,
    LoadingScreenPlugin,
    Mesh,
    PhysicalMaterial,
    SRGBColorSpace,
    SSAAPlugin,
    ThreeViewer,
    Vector3,
} from 'threepipe'
import {SkinPlugin} from '@threepipe/plugin-human'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {createExampleCard} from '../examples-utils/example-card.js'

// Infinite, 3D Head Scan by Lee Perry-Smith (CC BY 3.0, http://www.ir-ltd.net), based on a work at triplegangers.com
const HEAD = 'https://files.threepipe.org/a/79b835ab9a88604d/'

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    renderScale: 'auto',
    msaa: true,
    plugins: [LoadingScreenPlugin, SSAAPlugin, SkinPlugin],
})

async function init() {
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    viewer.scene.environmentIntensity = 0.35
    viewer.scene.setBackgroundColor('#15171a')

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
    // the longest side of the bust, across the shoulders, for a head of 23 cm
    SkinPlugin.EnableSkin(material, {realSize: 370})

    const key = new DirectionalLight2(0xfff1e0, 3.5)
    key.position.set(3, 2.5, 2.2)
    key.lookAt(0, 0.4, 0)
    key.castShadow = true
    key.shadowMapSize.set(2048, 2048)
    key.shadowFrustum = 5
    viewer.scene.addObject(key)

    viewer.scene.mainCamera.position.set(0.5, 0.75, 4)
    viewer.scene.mainCamera.target.set(0, 0.55, 0)
    viewer.scene.mainCamera.setDirty()

    const skin = material.userData._skin!
    const update = () => material.setDirty()
    let angle = Math.atan2(key.position.x, key.position.z) * 180 / Math.PI
    const radius = Math.hypot(key.position.x, key.position.z)
    createExampleCard(viewer, {
        description: 'Light that enters skin spreads in it, red the farthest. Turn the scattering off and on and watch the edge of the shadow beside the nose, then move the light around the head.',
        actions: [
            {type: 'checkbox', label: 'Skin', property: [skin, 'enable'], onChange: update},
            {type: 'slider', label: 'Scatter', bounds: [0, 3], property: [skin, 'scatter'], onChange: update},
            {type: 'slider', label: 'Wide highlight', bounds: [0, 1], property: [skin, 'wideShare'], onChange: update},
            {
                type: 'slider', label: 'Light angle', bounds: [-180, 180],
                getValue: () => angle,
                setValue: (v: number) => {
                    angle = v
                    key.position.set(Math.sin(v * Math.PI / 180) * radius, key.position.y, Math.cos(v * Math.PI / 180) * radius)
                    key.lookAt(new Vector3(0, 0.4, 0))
                    key.setDirty()
                },
            },
        ],
    })

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(false))
    ui.setupPluginUi(SkinPlugin, {expanded: true})
    ui.appendChild(material.uiConfig)
}

_testStart()
init().finally(_testFinish)
