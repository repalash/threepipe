import {
    _testFinish,
    _testStart,
    Box3,
    GBufferPlugin,
    HDRiGroundPlugin,
    IObject3D,
    LoadingScreenPlugin,
    MathUtils,
    ProgressivePlugin,
    SSAAPlugin,
    ThreeViewer,
    TRANSMISSION_REFRACTION_MODELS,
    TransmissionPlugin,
    Vector3,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {createExampleCard} from '../examples-utils/example-card.js'

// Glass models in a room, in real time with TransmissionPlugin: glassware with thick walls and bottoms, liquids and
// ice, coloured and rough glass, glass in amber, a vase, lenses. Turn "Better glass" off to see three.js's own
// transmission on the same model. Query params: model=<id>.

interface GalleryModel {
    id: string
    label: string
    url: string
    credit: string
    view: [number, number, number] // direction of the camera from the centre of the model
    fit?: number // camera distance multiplier, default 1.15
}

const khronos = (name: string, label: string, credit: string, view: [number, number, number], fit?: number): GalleryModel => ({
    id: name, label, url: `https://samples.threepipe.org/khronos/${name}.glb`, view, fit,
    credit: `${label}, Khronos glTF sample assets, ${credit}.`,
})
// made with three.js for these examples: closed lathe glassware with real wall and bottom thickness, CC0
const glassScene = (id: string, label: string, view: [number, number, number], fit?: number): GalleryModel => ({
    id, label, url: `https://files.threepipe.org/p/glass-scenes/${id}.glb`, view, fit,
    credit: `${label}: glass test scene made for threepipe, CC0.`,
})

const MODELS: GalleryModel[] = [
    glassScene('wine-glass', 'Wine glass with red wine', [0, 0.1, 1]),
    glassScene('glass-of-water', 'Glass of water with ice', [0, 0.15, 1]),
    glassScene('soda-bottle', 'Soda bottle with cola', [0, 0.1, 1]),
    glassScene('tumbler', 'Tumbler with a thick bottom', [0, 0.15, 1]),
    glassScene('rough-block', 'Rough glass block', [0, 0.1, 1]),
    khronos('GlassVaseFlowers', 'Glass vase with flowers', 'CC0 (2023, public domain)', [0, 0.15, 1]),
    khronos('GlassHurricaneCandleHolder', 'Hurricane candle holder', 'CC-BY 4.0, © 2021 Wayfair, LLC', [0, 0.2, 1]),
    khronos('DragonAttenuation', 'Dragon in coloured glass', 'Dragon © 1996 Stanford University Computer Graphics Laboratory, scene CC0 (2021)', [0, 0.2, 1]),
    khronos('MosquitoInAmber', 'Mosquito in amber', 'CC-BY 4.0, © 2018, 2019 Sketchfab', [0.3, 0.2, 1]),
    khronos('SunglassesKhronos', 'Sunglasses', 'CC-BY 4.0, © 2023 Khronos Group', [0.4, 0.15, 1]),
    khronos('IridescentDishWithOlives', 'Iridescent dish with olives', 'CC-BY 4.0, © 2022 Wayfair, LLC', [0, 0.5, 1]),
    khronos('ChronographWatch', 'Chronograph watch', 'CC-BY 4.0, © 2020, 2025 Darmstadt Graphics Group GmbH', [0, 0.3, 1]),
]

const state = {
    model: MODELS[0].id,
}

async function init() {
    const params = new URLSearchParams(location.search)
    state.model = MODELS.find(m => m.id === params.get('model'))?.id ?? state.model

    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        renderScale: 'auto',
        // GBufferPlugin: the depth of the opaque scene, for the depth-aware blur and the refraction models
        // ProgressivePlugin and SSAAPlugin: jittered frames that add up while the camera is still (sampled rough glass)
        plugins: [new LoadingScreenPlugin({preset: 'Black glass'}), GBufferPlugin, ProgressivePlugin, SSAAPlugin],
    })
    // three-mesh-bvh for the 'traced' refraction model: threepipe does not depend on it, the bundler loads it when needed
    const transmission = viewer.addPluginSync(new TransmissionPlugin(true, {load: async() => import('three-mesh-bvh')}))

    // the room around the glass: the environment map is the background, and HDRiGroundPlugin projects it on a ground,
    // so the models stand on its floor
    const ground = viewer.addPluginSync(HDRiGroundPlugin)
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/empty_warehouse_01_1k.hdr', {setBackground: true})
    // the room in metres: the camera of the photo about 1.6 m above its floor, the walls about 20 m away
    ground.worldRadius = 20
    ground.tripodHeight = 1.6
    ground.enabled = true

    const camera = viewer.scene.mainCamera
    camera.fov = 35
    const controls = camera.controls as any
    if (controls) {
        controls.maxPolarAngle = Math.PI / 2 - 0.05 // above the floor
        controls.autoRotateSpeed = 0.6
    }

    let loadToken = 0
    async function loadModel() {
        const token = ++loadToken
        const entry = MODELS.find(m => m.id === state.model) ?? MODELS[0]
        viewer.scene.clearSceneModels(true)
        // real size (glTF is in metres): the thickness and the absorption of the glass are lengths, a scaled model
        // would absorb as a bigger one
        const root = await viewer.load<IObject3D>(entry.url, {autoScale: false, autoCenter: true})
        // another model was picked while this one loaded
        if (token !== loadToken) {
            root?.dispose?.(true)
            return
        }
        const box = new Box3().setFromObject(viewer.scene.modelRoot)
        const center = box.getCenter(new Vector3())
        const radius = Math.max(box.getSize(new Vector3()).length() / 2, 1e-3)
        // the floor of the room at the bottom of the model
        ground.originPosition.set(center.x, box.min.y, center.z)
        ground.setDirty()
        // from the direction of the model's view, at the distance that fits its bounding sphere in the narrower field of view
        const vFov = MathUtils.degToRad(camera.fov ?? 35)
        const fov = Math.min(vFov, 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect))
        const distance = radius / Math.sin(fov / 2) * (entry.fit ?? 1.15)
        camera.position.copy(new Vector3(...entry.view).normalize().multiplyScalar(distance).add(center))
        camera.target.copy(center)
        camera.setDirty()
        if (controls) {
            controls.minDistance = radius * 0.6
            // past the fitted distance (a narrow portrait canvas fits from farther), with room to zoom out
            controls.maxDistance = Math.max(radius * 6, distance * 1.5)
        }
        creditElement.textContent = entry.credit
    }

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(false))
    ui.setupPluginUi(TransmissionPlugin, {expanded: true})

    const creditElement = document.createElement('div')
    creditElement.style.cssText = 'font-size: 11px; line-height: 1.45; opacity: 0.7;'

    createExampleCard(viewer, {
        description: [
            'Glass models in a room, in real time: thick walls and bottoms bend what is behind them, liquids and ice show through the glass, rough glass blurs by the distance behind it.',
            'Turn Better glass off to see three.js\'s own transmission on the same model.',
        ],
        actions: [
            {type: 'dropdown', label: 'Model', property: [state, 'model'], children: MODELS.map(m => ({label: m.label, value: m.id})), onChange: loadModel},
            {type: 'checkbox', label: 'Better glass', icon: 'sparkles', property: [transmission, 'enabled']},
            {type: 'dropdown', label: 'Refraction', property: [transmission, 'refractionModel'], hidden: () => !transmission.enabled, children: TRANSMISSION_REFRACTION_MODELS.map(label => ({label}))},
            {type: 'checkbox', label: 'Auto rotate', icon: 'rotate-3d', property: [controls ?? {}, 'autoRotate']},
        ],
        content: creditElement,
    })

    await loadModel()
}

_testStart()
init().finally(_testFinish)
