import {
    _testFinish,
    _testStart,
    BoxGeometry,
    BufferGeometry,
    Color,
    ContactShadowGroundPlugin,
    IcosahedronGeometry,
    ITexture,
    LoadingScreenPlugin,
    Mesh,
    PhysicalMaterial,
    RepeatWrapping,
    ThreeViewer,
    TorusKnotGeometry,
} from 'threepipe'
import {TriplanarUVMappingPlugin} from '@threepipe/webgi-plugins'
import {createExampleCard} from '../examples-utils/example-card.js'

async function init() {
    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        renderScale: 'auto',
        plugins: [new LoadingScreenPlugin({preset: 'Clay'}), ContactShadowGroundPlugin, TriplanarUVMappingPlugin],
    })
    viewer.scene.backgroundColor = new Color('#dfe3e6')
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')

    const bricks = await viewer.load<ITexture>('https://samples.threepipe.org/minimal/brick_bump.webp')
    if (!bricks) throw new Error('The texture did not load')
    bricks.wrapS = bricks.wrapT = RepeatWrapping

    // one material on three shapes of different sizes: the bricks have the same size on all of them
    const material = new PhysicalMaterial({color: '#b4553c', roughness: 0.75, metalness: 0, map: bricks, bumpMap: bricks, bumpScale: 4})
    const geometries: [BufferGeometry, number][] = [
        [new BoxGeometry(1.5, 1.5, 1.5), -2.3],
        [new TorusKnotGeometry(0.62, 0.24, 220, 40), 0],
        [new IcosahedronGeometry(0.85, 24), 2.2],
    ]
    const meshes = geometries.map(([geometry, x]) => {
        geometry.deleteAttribute('uv') // the shapes have no UVs
        const mesh = viewer.scene.addObject(new Mesh(geometry, material))
        mesh.position.set(x, 1, 0)
        return mesh
    })
    TriplanarUVMappingPlugin.AddTriplanarMapping(material, {scaleFactor: 0.4, blendFactor: 6})

    const camera = viewer.scene.mainCamera
    camera.position.set(1.5, 2.4, 7)
    camera.target.set(0, 0.9, 0)
    camera.setDirty()

    const state = {turn: false}
    viewer.addEventListener('preFrame', (e) => {
        if (!state.turn) return
        for (const mesh of meshes) {
            mesh.rotation.y += (e.deltaTime ?? 16) * 0.0005
            mesh.setDirty?.()
        }
    })

    const settings = material.userData._triplanarMapping!
    const onChange = () => material.setDirty()
    createExampleCard(viewer, {
        description: 'A brick texture on three shapes without UVs: it is projected from the three axes and blended. Turn the shapes to see the difference between a projection fixed to the world and one fixed to the object.',
        actions: [
            {type: 'checkbox', label: 'Triplanar mapping', icon: 'grid-3x3', property: [settings, 'enable'], onChange},
            {type: 'checkbox', label: 'Turn the shapes', icon: 'rotate-3d', property: [state, 'turn'], onChange: () => viewer.setDirty()},
            {type: 'checkbox', label: 'Fix to object', property: [settings, 'fixToObject'], onChange},
            {type: 'slider', label: 'Scale', bounds: [0.1, 2], stepSize: 0.01, property: [settings, 'scaleFactor'], onChange},
            {type: 'slider', label: 'Blend', bounds: [1, 10], stepSize: 0.1, property: [settings, 'blendFactor'], onChange},
        ],
    })
}

_testStart()
init().finally(_testFinish)
