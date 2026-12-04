// The material studio, live: the same studio as the catalog's material stills (examples/_render-model/studio.ts), with
// orbit controls and panels for the material, the stand, the backdrop, the key light, the camera and every effect, to
// decide how the previews should look. ?material=<set>/<name> opens a catalog material.
import {
    _testFinish,
    _testStart,
    getUrlQueryParam,
    GBufferPlugin,
    LoadingScreenPlugin,
    ProgressivePlugin,
    SSAAPlugin,
    SSAOPlugin,
    ThreeViewer,
    UiObjectConfig,
} from 'threepipe'
import {AdvancedGroundPlugin, BloomPlugin, SSContactShadowsPlugin, SSGIPlugin, SSReflectionPlugin, TemporalAAPlugin, VelocityBufferPlugin} from '@threepipe/webgi-plugins'
import {extraImportPlugins} from '@threepipe/plugins-extra-importers'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {findSweep, frameBall, setupMaterialStudio} from '../_render-model/studio.js'

// Jesus Sandoval's shader ball with its parts named: Surface (the sphere), Stand_Body, Stand_Ring, Stand_Cap, Stand_Plate
const BALL = getUrlQueryParam('ball') || 'https://files.threepipe.org/s/catalog-review/shaderball-studio.glb'
const STUDIO_HDRI = 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/brown_photostudio_02_1k.hdr'
const CATALOG = 'https://cloud.threepipe.org/api/v1/table/threepipe_assets/select'
const SAMPLES = ['poly-haven/rusty_corrugated_iron', 'poly-haven/trident_maple_bark', 'poly-haven/rough_wood', 'ambientcg/Metal032',
    'ambientcg/AcousticFoam001', 'ambientcg/Fabric026', 'poly-haven/fabric_pattern_07', 'poly-haven/marble_01', 'ambientcg/Tiles074', 'ambientcg/Footsteps001']

async function init() {
    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: false, rgbm: false, renderScale: 'auto',
        plugins: [LoadingScreenPlugin, ProgressivePlugin, GBufferPlugin, SSAOPlugin, SSAAPlugin, VelocityBufferPlugin, TemporalAAPlugin,
            SSReflectionPlugin, SSGIPlugin, SSContactShadowsPlugin, BloomPlugin, AdvancedGroundPlugin, ...extraImportPlugins],
    })
    viewer.renderManager.stableNoise = true
    viewer.getPlugin(AdvancedGroundPlugin)!.visible = false
    await viewer.setEnvironmentMap(STUDIO_HDRI)

    // the ball: centred and scaled without its 4 m sweep, which is put back under the same root
    const ball = await viewer.load<any>(BALL)
    if (!ball) throw new Error('the shader ball did not load')
    const sweep = findSweep(ball), sweepParent = sweep?.parent
    sweep?.removeFromParent()
    ball.autoCenter?.(); ball.autoScale?.(1)
    if (sweep && sweepParent) sweepParent.add(sweep)
    const studio = setupMaterialStudio(viewer, ball, {stageColor: '#8f8f8f'})

    const state = {material: getUrlQueryParam('material') || SAMPLES[0], shape: 'ball', stageColor: '#8f8f8f'}
    let current: any
    // the shape: the ball's sphere (part Surface) or its cloth wears the material; the cloth shows alone (it sits apart
    // from the stand in the file); everything else keeps the studio's materials
    for (const m of ballMeshes()) m.userData.studioMaterial = m.material
    function ballMeshes() {
        const list: any[] = []
        ball.traverse((m: any) => { if (m.isMesh && /^shader[ _]ball/i.test(m.name)) list.push(m) })
        return list
    }
    function dress() {
        for (const m of ballMeshes()) {
            const cloth = /cloth/i.test(m.name), sphere = m.userData.studioMaterial?.name === 'Surface'
            m.visible = state.shape === 'cloth' ? cloth : !cloth
            m.material = (state.shape === 'cloth' ? cloth : sphere) && current ? current : m.userData.studioMaterial
        }
        viewer.setDirty()
    }
    async function loadMaterial() {
        const [set, name] = state.material.split('/')
        document.title = 'Loading ' + state.material + '…'
        const rows = await fetch(CATALOG + '?' + new URLSearchParams({where: `set_name == ${JSON.stringify(set)} & name == ${JSON.stringify(name)}`, limit: '1'})).then(r => r.json())
        const row = rows[0]
        if (!row) { document.title = 'Not in the catalog: ' + state.material; return }
        const file = JSON.parse(row.metadata || '{}').files?.[0] ?? {url: row.url}
        const loaded = await viewer.load<any>(file.url, {fileExtension: file.load_as})
        const material = Array.isArray(loaded) ? loaded.find(x => x?.isMaterial) : loaded
        if (!material?.isMaterial) { document.title = 'Could not load ' + state.material; return }
        current = material
        dress()
        materialUi.children = [current.uiConfig].filter(Boolean)
        materialUi.uiRefresh?.(true)
        document.title = state.material + ' (' + (row.license || 'licence unknown') + ') · Material studio'
    }
    function applyShape() {
        dress()
        frameBall(viewer, ball, 1.2, state.shape === 'cloth')
    }

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true))
    const materialUi: UiObjectConfig = {type: 'folder', label: 'Sphere material', expanded: false, children: []}
    ui.appendChild({
        type: 'folder', label: 'Studio', expanded: true, children: [
            {type: 'dropdown', label: 'Material', property: [state, 'material'], children: SAMPLES.map(s => ({label: s, value: s})), onChange: () => loadMaterial()},
            {type: 'input', label: 'Catalog id', property: [state, 'material'], onChange: () => loadMaterial()},
            {type: 'dropdown', label: 'Shape', property: [state, 'shape'], children: [{label: 'Shader ball', value: 'ball'}, {label: 'Cloth', value: 'cloth'}], onChange: applyShape},
            {type: 'color', label: 'Backdrop colour', property: [state, 'stageColor'], onChange: () => {
                studio.backdrop?.color.set(state.stageColor); studio.backdrop?.setDirty()
                viewer.scene.backgroundColor?.set(state.stageColor); viewer.setDirty()
            }},
            {type: 'button', label: 'Frame the ball', value: () => frameBall(viewer, ball, 1.2, state.shape === 'cloth')},
            {type: 'button', label: 'Save a 2048 px still', value: async() => {
                const blob = await viewer.getScreenshotBlob({mimeType: 'image/png'})
                if (!blob) return
                const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = state.material.replace('/', '__') + '-studio.png'; a.click()
            }},
        ],
    })
    ui.appendChild(materialUi)
    // each object's own panel (its uiConfig), under a name that says what it is in the studio
    const panels: [string, UiObjectConfig | undefined][] = [['Stand body', studio.stand.body.uiConfig], ['Stand rings', studio.stand.metal.uiConfig],
        ['Stand plate', studio.stand.rubber.uiConfig], ['Backdrop', studio.backdrop?.uiConfig],
        ['Key light', studio.key.uiConfig], ['Camera', viewer.scene.mainCamera.uiConfig]]
    for (const [label, config] of panels) if (config) ui.appendChild(config, {label, expanded: false})
    ui.setupPlugins(SSReflectionPlugin, SSAOPlugin, SSContactShadowsPlugin, SSGIPlugin, BloomPlugin, TemporalAAPlugin, ProgressivePlugin)

    await loadMaterial()
    await frameBall(viewer, ball, 1.2)
    ;(window as any).__viewer = viewer
}

_testStart()
init().finally(_testFinish)
