import {
    _testFinish,
    _testStart,
    Box3,
    GBufferPlugin,
    ICamera,
    IObject3D,
    LoadingScreenPlugin,
    ProgressivePlugin,
    SSAAPlugin,
    ThreeViewer,
    TRANSMISSION_REFRACTION_MODELS,
    TransmissionPlugin,
    Vector3,
} from 'threepipe'
import {ThreeGpuPathTracerPlugin} from '@threepipe/plugin-path-tracing'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {createExampleCard} from '../examples-utils/example-card.js'

// Rendering research scenes with glass, in real time with TransmissionPlugin, from the camera of each scene. The
// scenes are Benedikt Bitterli's rendering resources as glTF (gltf-research-scenes): made for path tracers, so
// "Path traced" renders the same view as the reference to compare with. Query params: scene=<id>.

interface ResearchScene {
    /** its name in the threepipe sample catalog: gltf-research-scenes/<id> */
    id: string
    label: string
    license: string
    author?: string
    size: string
}

// authors, licences and sizes from the threepipe sample catalog (website/guide/asset-catalog.md)
const SCENES: ResearchScene[] = [
    {id: 'glass-of-water', label: 'Glass of water', license: 'CC0', size: '14 MB'},
    {id: 'cornell-caustic', label: 'Cornell box with water', license: 'CC0', size: '3 MB'},
    {id: 'teapot-full', label: 'Glass teapot with tea', license: 'CC0', size: '3 MB'},
    {id: 'veach-bidir', label: 'Veach bidirectional (glass egg, lamp)', license: 'CC0', size: '0.3 MB'},
    {id: 'lamp', label: 'Lamp with a glass bulb', license: 'CC0', author: 'UP3D', size: '31 MB'},
    {id: 'bathroom', label: 'Bathroom (glass shower, bottles)', license: 'CC0', author: 'Mareck', size: '60 MB'},
    {id: 'kitchen', label: 'Kitchen (glasses, bottles, windows)', license: 'CC-BY 3.0', author: 'Jay-Artist', size: '49 MB'},
    {id: 'living-room', label: 'Living room (glass, mirrors)', license: 'CC-BY 3.0', author: 'Wig42', size: '18 MB'},
]

const state = {
    scene: SCENES[0].id,
}

async function init() {
    const params = new URLSearchParams(location.search)
    state.scene = SCENES.find(s => s.id === params.get('scene'))?.id ?? state.scene

    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        renderScale: 'auto',
        // GBufferPlugin: the depth of the opaque scene, for the depth-aware blur and the refraction models
        // ProgressivePlugin and SSAAPlugin: jittered frames that add up while the camera is still (sampled rough glass)
        plugins: [new LoadingScreenPlugin({preset: 'Black glass'}), GBufferPlugin, ProgressivePlugin, SSAAPlugin, new ThreeGpuPathTracerPlugin(false)],
    })
    // three-mesh-bvh for the 'traced' refraction model: threepipe does not depend on it, the bundler loads it when needed
    const transmission = viewer.addPluginSync(new TransmissionPlugin(true, {load: async() => import('three-mesh-bvh')}))
    const pathTracer = viewer.getPlugin(ThreeGpuPathTracerPlugin)!
    viewer.getPlugin(ProgressivePlugin)!.maxFrameCount = 256

    // the scenes are lit by their lights and emissive surfaces; the environment adds reflections and some fill light
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr', {setBackground: false})
    viewer.scene.envMapIntensity = 0.5
    viewer.scene.backgroundColor?.set(0x000000)

    const camera = viewer.scene.mainCamera

    let loadToken = 0
    async function loadScene() {
        const token = ++loadToken
        const entry = SCENES.find(s => s.id === state.scene) ?? SCENES[0]
        viewer.scene.clearSceneModels(true)
        // real size: the lights, the cameras and the absorption of the glass are in the units of the scene
        // the catalog's stable link to the scene's file (a redirect to wherever it is hosted): its glass has the
        // volumes (thickness, attenuation) of the glTF research scenes since v1.3.0
        const root = await viewer.load<IObject3D>(`https://cloud.threepipe.org/api/v1/assets/gltf-research-scenes/${entry.id}`, {fileExtension: 'glb', autoScale: false, autoCenter: false})
        // another scene was picked while this one loaded
        if (token !== loadToken) {
            root?.dispose?.(true)
            return
        }
        viewer.scene.modelRoot.traverse((mesh: IObject3D) => {
            if (!mesh.isMesh) return
            // three.js shadow maps are opaque: glass would cast black shadows, so only the opaque objects cast them
            mesh.castShadow = ((mesh.material as any)?.transmission ?? 0) === 0
            mesh.receiveShadow = true
        })
        // the view of the scene: its first camera, else from the front of its bounds
        let fileCamera: ICamera | undefined
        viewer.scene.modelRoot.traverse((o: any) => {
            if (!fileCamera && o.isCamera) fileCamera = o
        })
        const box = new Box3().setFromObject(viewer.scene.modelRoot)
        const center = box.getCenter(new Vector3())
        if (fileCamera) {
            fileCamera.updateMatrixWorld(true)
            const position = fileCamera.getWorldPosition(new Vector3())
            const forward = fileCamera.getWorldDirection(new Vector3())
            // orbit around the point in front of the camera at the distance of the centre of the scene
            const distance = Math.max(center.clone().sub(position).dot(forward), box.getSize(new Vector3()).length() * 0.05)
            camera.position.copy(position)
            camera.target.copy(position).addScaledVector(forward, distance)
            if ((fileCamera as any).fov) camera.fov = (fileCamera as any).fov
        } else {
            const radius = box.getSize(new Vector3()).length() / 2
            camera.position.copy(center).add(new Vector3(0, 0.2, 1).normalize().multiplyScalar(radius * 2))
            camera.target.copy(center)
        }
        camera.setDirty()
        creditElement.textContent = `${entry.label}: ${entry.author ? entry.author + ', ' : ''}${entry.license}, from Benedikt Bitterli's rendering resources, as glTF by gltf-research-scenes (${entry.size}).`
    }

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(false))
    ui.setupPluginUi(TransmissionPlugin, {expanded: true})
    ui.setupPluginUi(ThreeGpuPathTracerPlugin)

    const creditElement = document.createElement('div')
    creditElement.style.cssText = 'font-size: 11px; line-height: 1.45; opacity: 0.7;'

    createExampleCard(viewer, {
        description: [
            'Rendering research scenes with glass, in real time, from the camera of each scene.',
            'They were made for path tracers: Path traced renders the same view as the reference (it needs a few seconds to clear up).',
        ],
        actions: [
            {type: 'dropdown', label: 'Scene', property: [state, 'scene'], children: SCENES.map(s => ({label: `${s.label} (${s.size})`, value: s.id})), onChange: loadScene},
            {type: 'checkbox', label: 'Path traced', icon: 'sparkles', property: [pathTracer, 'enabled']},
            {type: 'checkbox', label: 'Better glass', property: [transmission, 'enabled'], hidden: () => pathTracer.enabled},
            {type: 'dropdown', label: 'Refraction', property: [transmission, 'refractionModel'], hidden: () => pathTracer.enabled || !transmission.enabled, children: TRANSMISSION_REFRACTION_MODELS.map(label => ({label}))},
        ],
        content: creditElement,
    })

    await loadScene()
}

_testStart()
init().finally(_testFinish)
