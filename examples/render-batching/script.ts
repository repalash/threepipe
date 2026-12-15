import {
    _testFinish, _testStart,
    BoxGeometry,
    Color,
    DirectionalLight2,
    GBufferPlugin,
    getUrlQueryParam,
    GPUPickingPlugin,
    IObject3D,
    LoadingScreenPlugin,
    Mesh,
    Object3D,
    PerfPanelPlugin,
    PickingPlugin,
    PhysicalMaterial,
    PlaneGeometry,
    ProgressivePlugin,
    RenderBatchingPlugin,
    SSAAPlugin,
    SSAOPlugin,
    ThreeViewer,
    TorusKnotGeometry,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {SSGIPlugin, SSReflectionPlugin, TemporalAAPlugin} from '@threepipe/webgi-plugins'

// Test scenes for draw call batching, with the draws of each pass in the performance card (Draws by pass).
// ?scene=copies (default): one mesh and 999 copies of it (clone: they share the geometry and the material).
// ?scene=city: 400 buildings, each its own box geometry, in 3 materials, with 24 transparent glass panels.
// ?scene=sponza: the Sponza model.
// ?effects=0 turns SSAO, SSR and SSGI off (they do not change the draw count of the scene passes).
// ?batching=0 starts with RenderBatchingPlugin off (the Enabled checkbox in its panel turns it on and off).
const scenes = ['copies', 'city', 'sponza'] as const
type SceneName = typeof scenes[number]
const sceneName: SceneName = scenes.find(s => s === getUrlQueryParam('scene')) ?? 'copies'
// in the e2e test (window.TESTING) the effects are off: they take minutes to converge with software WebGL
const effects = getUrlQueryParam('effects') !== '0' && !window.TESTING
const batching = getUrlQueryParam('batching') !== '0'

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    msaa: true,
    rgbm: true,
    renderScale: 'auto',
    maxRenderScale: 1.5,
    plugins: [LoadingScreenPlugin, GBufferPlugin, ProgressivePlugin, SSAAPlugin, TemporalAAPlugin, PickingPlugin, GPUPickingPlugin],
})

/** A number from 0 to 1 for i, the same on every load (the scenes are deterministic) */
const rand = (i: number) => {
    const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453
    return x - Math.floor(x)
}

function ground(size: number) {
    const mesh = new Mesh(new PlaneGeometry(size, size).rotateX(-Math.PI / 2), new PhysicalMaterial({color: '#d8d8d8', roughness: 0.6}))
    mesh.name = 'Ground'
    mesh.receiveShadow = true
    return mesh
}

/** One mesh and 999 copies of it in a 40 × 25 grid */
function copiesScene() {
    const root = new Object3D()
    root.name = 'Copies'
    const original = new Mesh(new TorusKnotGeometry(0.3, 0.1, 64, 8), new PhysicalMaterial({color: '#4a7bd0', roughness: 0.3, metalness: 0.2}))
    original.castShadow = original.receiveShadow = true
    for (let i = 0; i < 1000; i++) {
        const m = i === 0 ? original : original.clone()
        m.name = 'Knot ' + i
        m.position.set((i % 40 - 19.5) * 1, 0.45, (Math.floor(i / 40) - 12) * 1)
        m.rotation.set(rand(i) * Math.PI, rand(i + 1000) * Math.PI, 0)
        root.add(m)
    }
    root.add(ground(60))
    return root
}

/** 400 buildings of different sizes (a box geometry each) in 3 materials, and 24 transparent glass panels */
function cityScene() {
    const root = new Object3D()
    root.name = 'City'
    const materials = ['#c9b79c', '#8e9aa6', '#b45f4c'].map(color => new PhysicalMaterial({color, roughness: 0.8}))
    for (let i = 0; i < 400; i++) {
        const w = 0.6 + rand(i) * 0.8, d = 0.6 + rand(i + 400) * 0.8, h = 0.5 + rand(i + 800) * 4
        const m = new Mesh(new BoxGeometry(w, h, d).translate(0, h / 2, 0), materials[i % 3])
        m.name = 'Building ' + i
        m.position.set((i % 20 - 9.5) * 2, 0, (Math.floor(i / 20) - 9.5) * 2)
        m.castShadow = m.receiveShadow = true
        root.add(m)
    }
    const glass = new PhysicalMaterial({color: new Color('#9fd0ff'), transparent: true, opacity: 0.35, roughness: 0.1})
    for (let i = 0; i < 24; i++) {
        const m = new Mesh(new PlaneGeometry(1.6, 2.4), glass)
        m.name = 'Glass ' + i
        m.position.set((i % 6 - 2.5) * 6 + 1, 1.2, (Math.floor(i / 6) - 1.5) * 8 + 1)
        m.rotation.y = rand(i + 2000) * Math.PI
        root.add(m)
    }
    root.add(ground(60))
    return root
}

async function init() {
    // in the e2e test the card measures out of sight: its numbers change every frame, the screenshots would not settle
    const hidden = window.TESTING ? document.body.appendChild(Object.assign(document.createElement('div'), {hidden: true})) : undefined
    viewer.addPluginSync(new PerfPanelPlugin({position: 'bottom-left', collapsed: false, container: hidden}))
    // Meshes with the same geometry and material are drawn as one InstancedMesh per chunk of the scene. The scene keeps
    // its meshes (picking, editing, saving); the batches are drawn in their place. Click a mesh: the selected one is
    // drawn on its own (for the outline), and Batched meshes counts one less.
    viewer.addPluginSync(new RenderBatchingPlugin(batching))
    if (effects) {
        viewer.addPluginSync(SSAOPlugin)
        viewer.addPluginSync(SSReflectionPlugin)
        viewer.addPluginSync(SSGIPlugin)
    }

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')

    if (sceneName === 'sponza') {
        await viewer.load<IObject3D>('https://samples.threepipe.org/demos/sponza-ssgi-ssr.glb')
    } else {
        viewer.scene.addObject(sceneName === 'city' ? cityScene() : copiesScene())
        const light = viewer.scene.addObject(new DirectionalLight2(0xffffff, 3))
        light.position.set(10, 15, 8)
        light.lookAt(0, 0, 0)
        light.castShadow = true
        light.shadowMapSize.setScalar(2048)
        light.shadowNear = 0.1
        light.shadowFar = 60
        light.shadowFrustum = 50
        viewer.scene.mainCamera.position.set(14, 12, 18)
        viewer.scene.mainCamera.target.set(0, 0, 0)
        viewer.scene.mainCamera.setDirty()
    }

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true))
    ui.appendChild({
        type: 'dropdown',
        label: 'Scene',
        value: sceneName,
        children: scenes.map(s => ({label: s, value: s})),
        onChange: (ev: any) => {
            const url = new URL(location.href)
            url.searchParams.set('scene', ev.value)
            location.href = url.toString()
        },
    })
    ui.setupPluginUi(RenderBatchingPlugin, {expanded: true})
    ui.setupPluginUi(PerfPanelPlugin, {expanded: true})
}

_testStart()
init().finally(_testFinish)
