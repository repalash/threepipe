import {
    _testFinish,
    _testStart,
    Box3,
    ContactShadowGroundPlugin,
    IMaterial,
    IObject3D,
    ITexture,
    LoadingScreenPlugin,
    Mesh,
    PhysicalMaterial,
    PickingPlugin,
    PlaneGeometry,
    RuntimeGeneratorPlugin,
    SphereGeometry,
    ThreeViewer,
    Vector3,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {createExampleCard} from '../examples-utils/example-card.js'

// threepipe's procedural models, the generator modules of the asset catalog. Importing a module runs its code: only
// modules under RuntimeGeneratorPlugin.trustedUrls run (by default the page's own origin), so this folder is trusted below.
const GENERATORS = 'https://files.threepipe.org/p/generators/v1/'

async function init() {
    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        renderScale: 'auto',
        msaa: true,
        plugins: [new LoadingScreenPlugin({preset: 'Enamel pin'}), ContactShadowGroundPlugin],
    })
    const generators = viewer.addPluginSync(RuntimeGeneratorPlugin)
    generators.trustedUrls.push(GENERATORS)
    const picking = viewer.addPluginSync(PickingPlugin)

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')

    // a generator loads like a file: its module URL, the parameters to change and a seed. The others keep their defaults
    const house = await viewer.load<IObject3D>(GENERATORS + 'model-house.js', {fileExtension: 'tpgen', seed: 3})
    const barrel = await viewer.load<IObject3D>(GENERATORS + 'model-barrel.js', {fileExtension: 'tpgen', params: {staves: 18}})
    // its sails turn on the viewer's timeline, started below
    const windmill = await viewer.load<IObject3D>(GENERATORS + 'model-windmill.js', {fileExtension: 'tpgen'})
    // textures and materials come from generators too: two small modules in this example's folder (generators/). A page
    // on a file host has no origin of its own to trust, so their folder is trusted here
    const LOCAL = new URL('./generators/', location.href).href
    generators.trustedUrls.push(LOCAL)
    // a material generator: tiles, their grout and shades (by the seed); the same material stays in use from build to build
    const tiles = await viewer.load<IMaterial>(LOCAL + 'tiles-material.mjs', {fileExtension: 'tpgen', seed: 2})
    // a texture generator: a checker board, here the map of a panel's material
    const checker = await viewer.load<ITexture>(LOCAL + 'checker-texture.mjs', {fileExtension: 'tpgen'})
    const ball = tiles ? new Mesh(new SphereGeometry(0.8, 64, 32), tiles) as unknown as IObject3D : undefined
    const panel = checker ? new Mesh(new PlaneGeometry(1.6, 1.6), new PhysicalMaterial({map: checker, roughness: 0.6})) as unknown as IObject3D : undefined
    if (ball) { ball.name = 'Tiles (a material generator)'; ball.position.set(0, 0.8, 0); viewer.scene.addObject(ball) }
    if (panel) { panel.name = 'Checker (a texture generator)'; panel.position.set(0, 0.8, 0); viewer.scene.addObject(panel) }
    const models = [barrel, house, windmill].filter((m): m is IObject3D => !!m)

    // the house and the windmill side by side, the barrel in front of the house
    const sizeOf = (m?: IObject3D) => m ? new Box3().setFromObject(m).getSize(new Vector3()) : new Vector3()
    const houseSize = sizeOf(house), millSize = sizeOf(windmill)
    house?.position.set(-houseSize.x / 2 - 1, 0, 0)
    windmill?.position.set(millSize.x / 2 + 1, 0, 0)
    barrel?.position.set(-houseSize.x * 0.3, 0, houseSize.z / 2 + 1.5)
    // the tiled ball and the checker panel in front of the windmill
    ball?.position.set(millSize.x / 2 - 0.2, 0.8, millSize.z / 2 + 1.6)
    panel?.position.set(millSize.x / 2 + 1.8, 0.8, millSize.z / 2 + 1.2)
    for (const m of [...models, ball, panel]) m?.setDirty?.()

    // the ground under all of them, and a three-quarter view from the front, a little above
    const box = new Box3()
    for (const m of models) box.expandByObject(m)
    const size = box.getSize(new Vector3()), center = box.getCenter(new Vector3())
    const ground = viewer.getPlugin(ContactShadowGroundPlugin)
    if (ground) {
        ground.size = Math.max(size.x, size.z) * 2
        ground.refresh()
    }
    const camera = viewer.scene.mainCamera
    camera.target.copy(center)
    camera.position.copy(center).add(new Vector3(0.35, 0.3, 1).multiplyScalar(size.length() * 0.95))
    camera.setDirty()

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true))
    ui.setupPluginUi(PickingPlugin, {expanded: true})
    ui.setupPluginUi(RuntimeGeneratorPlugin)
    // the checker texture's parameters (a material's are in its panel, under the selected object: select the ball)
    if (checker) ui.appendChild({type: 'folder', label: 'Checker texture', expanded: false, children: [generators.generatorUi(checker)]})
    // the selected object's panel has its parameters (Generator), the seed and the presets
    picking.setSelectedObject(house ?? null)

    const state = {
        get selected() {
            return picking.getSelectedObject<IObject3D>()?.userData.generator ? picking.getSelectedObject<IObject3D>()!.name : 'none'
        },
    }
    createExampleCard(viewer, {
        description: [
            'Procedural models from the asset catalog, built live by RuntimeGeneratorPlugin from their generator modules. Click a model: its panel on the right has a control for each parameter, its presets and the seed; a change builds it again.',
            'Saved to GLB, a model keeps its geometry and its recipe (userData.generator): loaded back with the plugin, it is live again.',
            'The tiled ball and the checker panel come from a material generator and a texture generator (generators/ in this example): select the ball for the material\'s parameters, and open Checker texture on the right for the texture\'s.',
        ],
        actions: [
            {type: 'monitor', label: 'Selected', property: [state, 'selected']},
            {type: 'button', label: 'Play or pause the timeline', icon: 'play', value: () => viewer.timeline.running ? viewer.timeline.stop() : viewer.timeline.start()},
            {type: 'button', label: 'New seed', icon: 'sparkles', value: async() => {
                const o = picking.getSelectedObject<IObject3D>()
                if (o?.userData.generator) await generators.regenerate(o, {seed: Math.floor(Math.random() * 1e6)})
            }},
            {type: 'button', label: 'Save the barrel as GLB and load it back', icon: 'refresh-cw', value: async() => {
                if (!barrel) return
                const blob = await viewer.export(barrel, {exportExt: 'glb'})
                if (!blob) return
                const loaded = await viewer.load<IObject3D>({file: new File([blob], 'barrel.glb'), path: 'barrel.glb'} as any)
                if (!loaded) return
                loaded.position.copy(barrel.position).add(new Vector3(0, 0, 2.5))
                loaded.setDirty?.()
                picking.setSelectedObject(loaded)
            }},
        ],
    })

    // what moves follows the timeline: no end, so it does not loop back
    viewer.timeline.endTime = 0
    viewer.timeline.start()

    // for checks (tests, agents): the viewer, the plugin and the models
    ;(window as any).generatorExample = {viewer, generators, models, tiles, checker}
}

_testStart()
init().finally(_testFinish)
