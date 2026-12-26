import {
    _testFinish,
    _testStart,
    GBufferPlugin,
    IMaterial,
    IObject3D,
    LoadingScreenPlugin,
    ProgressivePlugin,
    SpotLight2,
    SSAAPlugin,
    ThreeViewer,
    TRANSMISSION_REFRACTION_MODELS,
    TransmissionRefractionModel,
    TransmissionPlugin,
} from 'threepipe'
import {ThreeGpuPathTracerPlugin} from '@threepipe/plugin-path-tracing'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {createExampleCard} from '../examples-utils/example-card.js'

// Real glass in a Cornell box, rendered in real time with TransmissionPlugin: thick walls and bottoms that bend what is
// behind them, liquids and ice inside, frosted glass from the Frost slider. "Path traced" renders the same scene with
// the path tracer, as a reference to compare with.
// The boxes are 1 m, open at the front, with a square light in the ceiling (an emissive panel). The rasterizer does not
// light the scene from emissive surfaces, so a spot light sits under the panel, in both renders.

const SCENES = [
    {
        id: 'glassware', label: 'Glass of water with ice, red wine, soda bottle',
        url: 'https://files.threepipe.org/p/glass-scenes/cornell-glassware.glb',
    },
    {
        id: 'solids', label: 'Glass sphere, cube and prism',
        url: 'https://files.threepipe.org/p/glass-scenes/cornell-solids.glb',
    },
]

const state = {
    scene: SCENES[0].id,
    frost: 0,
    pathTraced: false,
}

async function init() {
    const params = new URLSearchParams(location.search)
    state.scene = SCENES.find(s => s.id === params.get('scene'))?.id ?? state.scene

    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        renderScale: 'auto',
        // GBufferPlugin: the depth of the opaque scene, for the depth-aware blur and the refraction models
        // SSAAPlugin: jittered frames that add up to a smooth image while the camera is still (with ProgressivePlugin)
        plugins: [new LoadingScreenPlugin({preset: 'Black glass'}), GBufferPlugin, ProgressivePlugin, SSAAPlugin, new ThreeGpuPathTracerPlugin(false)],
    })
    // three-mesh-bvh for the 'traced' refraction model: threepipe does not depend on it, the bundler loads it when needed
    const transmission = viewer.addPluginSync(new TransmissionPlugin(true, {load: async() => import('three-mesh-bvh')}))
    const model = params.get('model') as TransmissionRefractionModel | null
    if (model && TRANSMISSION_REFRACTION_MODELS.includes(model)) transmission.refractionModel = model
    state.frost = Math.min(0.6, Math.max(0, parseFloat(params.get('frost') ?? '0') || 0))
    const pathTracer = viewer.getPlugin(ThreeGpuPathTracerPlugin)!
    viewer.getPlugin(ProgressivePlugin)!.maxFrameCount = 256

    // reflections on the glass come from the environment; the background stays dark
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr', {setBackground: false})
    viewer.scene.envMapIntensity = 0.35
    viewer.scene.backgroundColor?.set(0x050505)

    // the light of the box: under the ceiling panel (0.25 m square at 1 m), pointing down, warm like the panel
    const light = new SpotLight2(0xffc773, 6)
    light.name = 'ceiling light'
    light.position.set(0, 0.97, 0)
    light.target.position.set(0, 0, 0)
    light.angle = 1.25
    light.penumbra = 1
    light.decay = 2
    light.castShadow = true
    light.shadow.mapSize.set(2048, 2048)
    light.shadow.radius = 6
    light.shadow.bias = -0.0005
    light.shadow.camera.near = 0.02
    light.shadow.camera.far = 2
    viewer.scene.addObject(light, {autoScale: false, autoCenter: false})
    viewer.scene.addObject(light.target, {autoScale: false, autoCenter: false})

    const camera = viewer.scene.mainCamera
    camera.fov = 38
    camera.position.set(0, 0.5, 2.05)
    camera.target.set(0, 0.48, 0)
    camera.setDirty()
    const controls = camera.controls as any
    if (controls) {
        // stay in front of the open side of the box
        controls.minAzimuthAngle = -0.6
        controls.maxAzimuthAngle = 0.6
        controls.minPolarAngle = 1
        controls.maxPolarAngle = 2
        controls.minDistance = 0.8
        controls.maxDistance = 3
    }

    const glass: IMaterial[] = []
    const roughness = new Map<IMaterial, number>()

    let loadToken = 0
    async function loadScene() {
        const token = ++loadToken
        const entry = SCENES.find(s => s.id === state.scene) ?? SCENES[0]
        viewer.scene.clearSceneModels(true)
        // real size in metres: the light is placed for a 1 m box
        const root = await viewer.load<IObject3D>(entry.url, {autoScale: false, autoCenter: false})
        if (token !== loadToken) {
            root?.dispose?.(true)
            return
        }
        glass.length = 0
        roughness.clear()
        viewer.scene.modelRoot.traverse((mesh: IObject3D) => {
            if (!mesh.isMesh) return
            const material = mesh.material as IMaterial
            const transmissive = ((material as any).transmission ?? 0) > 0
            // three.js shadow maps are opaque: glass would cast black shadows, so only the opaque objects cast them
            mesh.castShadow = !transmissive
            mesh.receiveShadow = true
            if (transmissive && !roughness.has(material)) {
                glass.push(material)
                roughness.set(material, (material as any).roughness ?? 0)
            }
        })
        applyFrost()
    }

    // Frost adds roughness to every glass material, from the roughness it was loaded with
    function applyFrost() {
        for (const material of glass) {
            (material as any).roughness = Math.min(1, (roughness.get(material) ?? 0) + state.frost)
            material.setDirty?.()
        }
    }

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(false))
    ui.setupPluginUi(TransmissionPlugin, {expanded: true})
    ui.setupPluginUi(ThreeGpuPathTracerPlugin)

    createExampleCard(viewer, {
        description: [
            'Real glass in a Cornell box, in real time: thick walls and bottoms bend what is behind them, with water, ice and wine inside. Frost makes all the glass rough.',
            'Path traced renders the same scene with the path tracer, to compare (it needs a few seconds to clear up).',
        ],
        actions: [
            {type: 'dropdown', label: 'Scene', property: [state, 'scene'], children: SCENES.map(s => ({label: s.label, value: s.id})), onChange: loadScene},
            {type: 'slider', label: 'Frost', property: [state, 'frost'], bounds: [0, 0.6], stepSize: 0.01, onChange: applyFrost},
            {type: 'checkbox', label: 'Path traced', icon: 'sparkles', property: [pathTracer, 'enabled']},
            {type: 'dropdown', label: 'Blur mode', property: [transmission, 'mode'], hidden: () => pathTracer.enabled, children: ['mipmap', 'gaussian', 'depth-aware'].map(label => ({label}))},
            {type: 'dropdown', label: 'Refraction', property: [transmission, 'refractionModel'], hidden: () => pathTracer.enabled, children: TRANSMISSION_REFRACTION_MODELS.map(label => ({label}))},
        ],
        content: credit('Scenes made for threepipe, CC0. The glassware is at real proportions, scaled 4× to fill the box.'),
    })

    await loadScene()
}

function credit(text: string) {
    const element = document.createElement('div')
    element.style.cssText = 'font-size: 11px; line-height: 1.45; opacity: 0.7;'
    element.textContent = text
    return element
}

_testStart()
init().finally(_testFinish)
