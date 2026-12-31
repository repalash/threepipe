import {
    _testFinish, _testStart,
    IObject3D,
    ITexture,
    LoadingScreenPlugin,
    MathUtils,
    Mesh,
    PhysicalMaterial,
    ProgressivePlugin,
    RectAreaLight2,
    SRGBColorSpace,
    SSAAPlugin,
    ThreeViewer,
    Vector3,
} from 'threepipe'
import {growHair, HairPlugin, SkinPlugin} from '@threepipe/plugin-human'
import {AreaLightShadowPlugin, SoftboxPlugin, TemporalAAPlugin} from '@threepipe/webgi-plugins'
import {createExampleCard} from '../examples-utils/example-card.js'

// Infinite, 3D Head Scan by Lee Perry-Smith (CC BY 3.0, http://www.ir-ltd.net), based on a work at triplegangers.com
const HEAD = 'https://files.threepipe.org/a/79b835ab9a88604d/'

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    renderScale: 'auto',
    msaa: true,
    plugins: [LoadingScreenPlugin, new ProgressivePlugin(64), SSAAPlugin, new AreaLightShadowPlugin(), SoftboxPlugin, SkinPlugin, HairPlugin],
})
viewer.addPluginSync(new TemporalAAPlugin()).pass!.sharpHistory = true // hair does not flicker while the camera moves

const PIGMENTS = {
    black: [6, 0],
    brown: [1.6, 0.2],
    auburn: [0.6, 1.4],
    blond: [0.2, 0.35],
} as Record<string, [number, number]>

async function init() {
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    viewer.scene.environmentIntensity = 0.35
    viewer.scene.setBackgroundColor('#3a3f47')

    const [head, map, normalMap] = await Promise.all([
        viewer.load<IObject3D>(HEAD + 'LeePerrySmith.glb', {autoCenter: true, autoScale: true, autoScaleRadius: 2}),
        viewer.load<ITexture>(HEAD + 'Map-COL.jpg'),
        viewer.load<ITexture>(HEAD + 'Infinite-Level_02_Tangent_SmoothUV.jpg'),
    ])
    map!.colorSpace = SRGBColorSpace
    const material = new PhysicalMaterial({name: 'skin', map, normalMap, roughness: 0.42})
    material.normalScale.setScalar(0.8)
    let mesh!: Mesh
    head!.traverse(o => {
        if (!(o as any as Mesh).isMesh) return
        mesh = o as any
        o.material = material
        o.castShadow = o.receiveShadow = true
    })
    SkinPlugin.EnableSkin(material, {realSize: 370})

    const key = new RectAreaLight2(0xfff4e8, 18, 1.6, 1.6)
    key.position.set(-2.5, 2.8, 3)
    key.lookAt(0, 0.4, 0)
    const rim = new RectAreaLight2(0xdfe9ff, 16, 0.6, 2.4)
    rim.position.set(3, 2, -2.2)
    rim.lookAt(0, 0.6, 0)
    viewer.scene.addObject(key)
    viewer.scene.addObject(rim)

    viewer.scene.mainCamera.position.set(0.9, 1.15, 2.7)
    viewer.scene.mainCamera.target.set(0, 0.75, 0)
    viewer.scene.mainCamera.setDirty()

    const state = {color: 'brown', length: 38, curl: 0.06, amount: 60000, grey: 0}
    // the scan is 8.55 units for 370 mm
    const mm = 8.55 / 370
    // from the forehead down to above the ears and to the neck, a little uneven
    const aboveHairline = (p: Vector3) => p.y - Math.max(0.7, 2.62 - 0.95 * Math.max(0, 0.9 - p.z)) - 0.12 * Math.sin(3.1 * p.x + 1) - 0.05 * Math.sin(17 * p.x)
    let hair: Mesh | undefined
    const grow = () => {
        hair?.removeFromParent()
        ;(hair as any)?.dispose()
        const way = new Vector3()
        const strands = growHair(mesh.geometry as any, {
            count: state.amount * 4, // most places have no hair
            // the scalp: above a line that goes down from the forehead to the neck
            where: p => Math.min(1, Math.max(0, aboveHairline(p) / (10 * mm))),
            // short at the sides and the back, long on top
            length: p => state.length * mm * (0.25 + 0.75 * MathUtils.smoothstep(p.y, 1.6, 3.2)),
            radius: 0.045 * mm,
            // to the back and a little to the side, flat at the edge
            comb: p => way.set(0.5 + p.x * 0.3, -0.4 * MathUtils.smoothstep(p.y, 3.2, 1.6), -1).multiplyScalar(1.7),
            points: 8, gravity: 0.5, curl: state.curl, curls: 2.5,
            pigment: PIGMENTS[state.color], grey: state.grey,
        })
        hair = HairPlugin.CreateHair(strands, {depth: 1.4, minWidth: 0.35}) as any
        mesh.add(hair as any)
        viewer.setDirty()
    }
    grow()

    createExampleCard(viewer, {
        description: 'Hair drawn strand by strand, grown on a head scan in the browser. The colour is melanin, as in real hair. The picture gets clean when it stands still.',
        actions: [
            {type: 'dropdown', label: 'Colour', property: [state, 'color'], children: Object.keys(PIGMENTS).map(label => ({label})), onChange: grow},
            {type: 'slider', label: 'Length (mm)', bounds: [5, 120], stepSize: 1, property: [state, 'length'], onChange: grow},
            {type: 'slider', label: 'Waves', bounds: [0, 0.3], property: [state, 'curl'], onChange: grow},
            {type: 'slider', label: 'White hair', bounds: [0, 1], property: [state, 'grey'], onChange: grow},
        ],
    })
}

_testStart()
init().finally(_testFinish)
