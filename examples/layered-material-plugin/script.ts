import {
    _testFinish,
    _testStart,
    Color,
    ContactShadowGroundPlugin,
    IObject3D,
    LoadingScreenPlugin,
    PhysicalMaterial,
    ThreeViewer,
} from 'threepipe'
import {LayeredMaterialPlugin} from '@threepipe/webgi-plugins'
import {createExampleCard} from '../examples-utils/example-card.js'

async function init() {
    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        renderScale: 'auto',
        plugins: [new LoadingScreenPlugin({preset: 'Cardboard'}), ContactShadowGroundPlugin, LayeredMaterialPlugin],
    })
    viewer.scene.backgroundColor = new Color('#dfe3e6')
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')

    // Marble Bust 01 by Rico Cilliers, Poly Haven, CC0, here in bronze
    const bust = await viewer.load<IObject3D>('https://samples.threepipe.org/poly-haven/marble_bust_01_2k.glb', {
        autoCenter: true,
        autoScale: true,
        autoScaleRadius: 1.6,
    })
    const material = new PhysicalMaterial({color: '#c58b4e', roughness: 0.28, metalness: 1})
    bust?.traverse((o) => {
        if (!o.isMesh || !o.material) return
        material.normalMap = (o.material as PhysicalMaterial).normalMap
        o.material = material
    })
    LayeredMaterialPlugin.AddLayeredMaterial(material, {
        cutoff: -0.2, cavityColor: new Color('#2f7a6a'), cavityRoughness: 0.8, cavityMetalness: 0.2, stepSize: 10,
    })

    const camera = viewer.scene.mainCamera
    camera.position.set(0.9, 0.6, 2.6)
    camera.target.set(0, 0.35, 0)
    camera.setDirty()

    const settings = material.userData._layeredMaterial!
    const onChange = () => material.setDirty()
    createExampleCard(viewer, {
        description: 'Patina in the recesses of a bronze bust. The cavities are found from the curvature on screen, without a texture, so the layer follows the zoom.',
        actions: [
            {type: 'checkbox', label: 'Cavity layer', icon: 'layers', property: [settings, 'enable'], onChange},
            {type: 'color', label: 'Cavity color', property: [settings, 'cavityColor'], onChange},
            {type: 'slider', label: 'Cutoff', bounds: [-1, 1], stepSize: 0.01, property: [settings, 'cutoff'], onChange},
            {type: 'slider', label: 'Strength', bounds: [0.1, 30], stepSize: 0.1, property: [settings, 'stepSize'], onChange},
            {type: 'slider', label: 'Cavity roughness', bounds: [0, 1], stepSize: 0.01, property: [settings, 'cavityRoughness'], onChange},
            {type: 'slider', label: 'Cavity metalness', bounds: [0, 1], stepSize: 0.01, property: [settings, 'cavityMetalness'], onChange},
        ],
    })
}

_testStart()
init().finally(_testFinish)
