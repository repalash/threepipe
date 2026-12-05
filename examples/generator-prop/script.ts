// PROTOTYPE (2026-12-05): catalog generators. issues/open/catalog-generators-plan-2026-12-05.md
import {_testFinish, _testStart, IObject3D, LoadingScreenPlugin, PickingPlugin, ThreeViewer} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {GeneratorPlugin} from '../../plugins/generators/src'

async function init() {
    const viewer = new ThreeViewer({
        renderScale: 'auto',
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        plugins: [LoadingScreenPlugin],
    })
    const generators = viewer.addPluginSync(GeneratorPlugin)
    // generator modules built from threepipe-webgi's props (scripts/build-generators.mjs), served next to this page
    const gen = new URL('./gen/', location.href).href
    generators.known = {barrel: gen + 'barrel.js', windmill: gen + 'windmill.js'}

    const picking = viewer.addPluginSync(PickingPlugin)
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')

    // a generator loads like any file; params and seed are the recipe
    const barrel = await viewer.load<IObject3D>(gen + 'barrel.js', {fileExtension: 'tpgen', params: {staves: 18}, seed: 3})
    const mill = await viewer.load<IObject3D>(gen + 'windmill.js', {fileExtension: 'tpgen'})
    mill?.position.set(5, 0, -2)
    mill?.setDirty?.()
    await viewer.fitToView(undefined, 1.2)

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true))
    ui.setupPluginUi(PickingPlugin)
    ui.appendChild({
        type: 'folder', label: 'Save and load (recipe)', expanded: true, children: [
            {type: 'button', label: 'Export the barrel as GLB, then load it back', value: async() => {
                if (!barrel) return
                const blob = await viewer.export(barrel, {exportExt: 'glb'})
                if (!blob) return
                const file = new File([blob], 'barrel.glb')
                const loaded = await viewer.load<IObject3D>({file, path: 'barrel.glb'} as any)
                loaded?.position.set(-2.5, 0, 0)
                loaded?.setDirty?.()
                ;(window as any).reloaded = loaded
            }},
        ],
    })
    picking.setSelectedObject(barrel)
    ;(window as any).viewer = viewer
    ;(window as any).barrel = barrel
}

_testStart()
init().finally(_testFinish)
