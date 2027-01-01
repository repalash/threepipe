import {
    _testFinish,
    _testStart,
    BoxGeometry,
    BufferGeometry,
    CanvasTexture,
    GBufferPlugin,
    LoadingScreenPlugin,
    Mesh,
    PhysicalMaterial,
    PlaneGeometry,
    ProgressivePlugin,
    SphereGeometry,
    SRGBColorSpace,
    ThreeViewer,
    TorusKnotGeometry,
    TRANSMISSION_REFRACTION_MODELS,
    TransmissionPlugin,
    UnlitMaterial,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {createExampleCard} from '../examples-utils/example-card.js'

// Columns: the refraction model of each material (userData.transmissionRefractionModel), rows: shapes, each with the
// thickness of its own size (the distance through it).
const shapes: {name: string, geometry: BufferGeometry, thickness: number}[] = [
    {name: 'sphere', geometry: new SphereGeometry(0.38, 96, 64), thickness: 0.76},
    {name: 'box', geometry: new BoxGeometry(0.6, 0.6, 0.6), thickness: 0.6},
    {name: 'torus knot', geometry: new TorusKnotGeometry(0.24, 0.09, 192, 24), thickness: 0.18},
    {name: 'lens', geometry: new SphereGeometry(0.38, 96, 64).scale(1, 1, 0.3), thickness: 0.23},
]
const params = {roughness: 0, ior: 1.5, thicknessScale: 1}

async function init() {

    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        // ProgressivePlugin: frames keep coming while the camera is still, so the denoised rough glass converges
        plugins: [new LoadingScreenPlugin({preset: 'Black glass'}), GBufferPlugin, ProgressivePlugin],
    })
    // three-mesh-bvh for the 'traced' refraction model: threepipe does not depend on it, the bundler loads it when needed
    const transmission = viewer.addPluginSync(new TransmissionPlugin(true, {load: async() => import('three-mesh-bvh')}))

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr', {setBackground: false})

    const backdrop = new Mesh(new PlaneGeometry(16, 10), new UnlitMaterial({map: checkerTexture()}))
    backdrop.position.z = -2
    viewer.scene.addObject(backdrop, {autoScale: false, autoCenter: false})

    const materials: PhysicalMaterial[] = []
    shapes.forEach((shape, row) => TRANSMISSION_REFRACTION_MODELS.forEach((model, column) => {
        const material = new PhysicalMaterial({
            color: 0xffffff,
            roughness: params.roughness,
            metalness: 0,
            ior: params.ior,
            transmission: 1,
            thickness: shape.thickness,
        })
        material.userData.transmissionRefractionModel = model
        material.userData.baseThickness = shape.thickness
        materials.push(material)
        const mesh = new Mesh(shape.geometry, material)
        mesh.name = `${shape.name}, ${model}`
        mesh.position.set((column - 2) * 1.05, (1.5 - row) * 1.05, 0)
        // a turn, so the box and the lens show their sides
        mesh.rotation.set(0.35, 0.6, 0)
        viewer.scene.addObject(mesh, {autoScale: false, autoCenter: false})
    }))
    const updateMaterials = () => materials.forEach(m => {
        m.roughness = params.roughness
        m.ior = params.ior
        m.thickness = m.userData.baseThickness * params.thicknessScale
        m.setDirty()
    })

    viewer.scene.mainCamera.position.set(0, 0, 7)
    viewer.scene.mainCamera.target.set(0, 0, 0)
    viewer.scene.mainCamera.setDirty()

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true))
    ui.setupPluginUi(TransmissionPlugin, {expanded: true})

    createExampleCard(viewer, {
        description: [
            `Refraction models by column (${TRANSMISSION_REFRACTION_MODELS.join(', ')}), set per material, on a sphere, a box, a torus knot and a lens. The thickness of each is the distance through it.`,
            'thin has no offset, sphere fits balls, slab fits flat faces, backface follows the real back surface of each object.',
        ],
        actions: [
            {type: 'dropdown', label: 'Blur mode', property: [transmission, 'mode'], children: ['mipmap', 'gaussian', 'depth-aware'].map(label => ({label}))},
            {type: 'slider', label: 'Roughness', property: [params, 'roughness'], bounds: [0, 1], stepSize: 0.01, onChange: updateMaterials},
            {type: 'slider', label: 'IOR', property: [params, 'ior'], bounds: [1, 2.4], stepSize: 0.01, onChange: updateMaterials},
            {type: 'slider', label: 'Thickness ×', property: [params, 'thicknessScale'], bounds: [0, 3], stepSize: 0.05, onChange: updateMaterials},
        ],
    })
}

/** A checker of 16 x 10 squares with thin lines of colour, drawn on a canvas */
function checkerTexture() {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 640
    const ctx = canvas.getContext('2d')!
    const size = 64
    for (let y = 0; y < 10; y++) for (let x = 0; x < 16; x++) {
        ctx.fillStyle = (x + y) % 2 ? '#1d2230' : '#e9e4d8'
        ctx.fillRect(x * size, y * size, size, size)
    }
    const colors = ['#e4572e', '#29335c', '#f3a712', '#669bbc']
    for (let i = 0; i < 24; i++) {
        ctx.fillStyle = colors[i % colors.length]
        ctx.fillRect(i * 43 + 8, 0, 4 + i % 3 * 2, canvas.height)
    }
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = 8
    return texture
}

_testStart()
init().finally(_testFinish)
