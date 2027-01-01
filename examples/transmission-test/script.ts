import {
    _testFinish,
    _testStart,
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
    TRANSMISSION_REFRACTION_MODELS,
    TransmissionBlurMode,
    TransmissionPlugin,
    TransmissionRefractionModel,
    UnlitMaterial,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {createExampleCard} from '../examples-utils/example-card.js'

// Rows: roughness, columns: index of refraction. ?mode= and ?model= set the plugin's blur mode and refraction model.
const roughnesses = [0, 0.1, 0.25, 0.5]
const iors = [1.1, 1.3, 1.5, 2]
const params = new URLSearchParams(location.search)

async function init() {

    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: false,
        // ProgressivePlugin: frames keep coming while the camera is still, so the denoised rough glass converges
        plugins: [new LoadingScreenPlugin({preset: 'Sticker', colors: ['#e05a2b', '#e8b53a', '#3aa0c0']}), GBufferPlugin, ProgressivePlugin],
    })
    // three-mesh-bvh for the 'traced' refraction model: threepipe does not depend on it, the bundler loads it when needed
    const transmission = viewer.addPluginSync(new TransmissionPlugin(true, {load: async() => import('three-mesh-bvh')}))
    transmission.mode = (params.get('mode') as TransmissionBlurMode) ?? 'depth-aware'
    transmission.refractionModel = (params.get('model') as TransmissionRefractionModel) ?? 'backface'

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr', {setBackground: false})

    // a backdrop with sharp edges of every size, to see the refraction and the blur
    const backdrop = new Mesh(new PlaneGeometry(14, 10), new UnlitMaterial({map: checkerTexture()}))
    backdrop.position.z = -2.5
    viewer.scene.addObject(backdrop, {autoScale: false, autoCenter: false})

    const geometry = new SphereGeometry(0.4, 128, 96) // fine, so the back faces of the backface model are smooth too
    roughnesses.forEach((roughness, row) => iors.forEach((ior, column) => {
        const ball = new Mesh(geometry, new PhysicalMaterial({
            color: 0xffffff,
            roughness,
            metalness: 0,
            ior,
            transmission: 1,
            thickness: 0.8, // the diameter
        }))
        ball.name = `roughness ${roughness}, ior ${ior}`
        ball.position.set((column - 1.5) * 1.05, (1.5 - row) * 1.05, 0)
        viewer.scene.addObject(ball, {autoScale: false, autoCenter: false})
    }))

    viewer.scene.mainCamera.position.set(0, 0, 6.5)
    viewer.scene.mainCamera.target.set(0, 0, 0)
    viewer.scene.mainCamera.setDirty()

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true))
    ui.setupPluginUi(TransmissionPlugin, {expanded: true})

    createExampleCard(viewer, {
        description: 'Glass balls: roughness 0, 0.1, 0.25, 0.5 from the top row down, index of refraction 1.1, 1.3, 1.5, 2 from left to right. Switch the blur mode and the refraction model to compare.',
        actions: [
            {type: 'dropdown', label: 'Blur mode', property: [transmission, 'mode'], children: ['mipmap', 'gaussian', 'depth-aware'].map(label => ({label}))},
            {type: 'dropdown', label: 'Refraction model', property: [transmission, 'refractionModel'], children: TRANSMISSION_REFRACTION_MODELS.map(label => ({label}))},
        ],
    })
}

/** A checker of 8 x 6 squares with thin lines of colour, drawn on a canvas */
function checkerTexture() {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 768
    const ctx = canvas.getContext('2d')!
    const size = 128
    for (let y = 0; y < 6; y++) for (let x = 0; x < 8; x++) {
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
