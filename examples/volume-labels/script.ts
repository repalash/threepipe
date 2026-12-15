import {
    _testFinish,
    _testStart,
    AgXToneMapping,
    DirectionalLight2,
    LoadingScreenPlugin,
    ProgressivePlugin,
    ThreeViewer,
    TonemapPlugin,
    UiObjectConfig,
} from 'threepipe'
import {NIfTILoadPlugin, VolumeData, VolumeObject} from '@threepipe/plugin-volume'
import {createExampleCard} from '../examples-utils/example-card.js'

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    msaa: false,
    renderScale: window.TESTING ? 0.5 : 'auto',
    plugins: [LoadingScreenPlugin, ProgressivePlugin, NIfTILoadPlugin],
})

// The Allen Human Reference Atlas (Ding et al. 2016, CC BY 4.0): 141 brain structures, one label per voxel, on the
// ICBM 2009b symmetric template (0.5 mm), hosted on threepipe cloud as NIfTI files with NiiVue's colour map
const base = 'https://files.threepipe.org/p/volume-samples/allen/'

// groups of structures, by the label ids of the atlas
const range = (a: number, b: number) => Array.from({length: b - a + 1}, (_, i) => a + i)
const groups: Record<string, number[] | undefined> = {
    'All': undefined,
    'Deep nuclei': [...range(6, 12), ...range(16, 50), ...range(105, 107), ...range(112, 116)],
    'Ventricles': [...range(57, 62), 119, 129, 141],
    'White matter': [...range(51, 56), 64, 65, 117, 118, 127, 128, 130, 140],
    'Cerebellum and brainstem': [63, 120, 121, ...range(122, 126), 131],
}

const state = {show: 'All', cut: true, scan: true}
let brain: VolumeObject

function apply() {
    const m = brain.material
    const ids = groups[state.show]
    if (ids) m.labels.showOnly(ids)
    else m.labels.showAll()
    // the labels over the scan, or alone (the label map is then the field shown)
    m.sourceField = state.scan ? 'density' : 'labels'
    m.cropMin.set(state.cut && !ids ? 0.5 : 0, 0, 0)
    m.setDirty()
    viewer.setDirty()
}

async function init() {
    if (window.TESTING) VolumeData.defaultMaxGpuBytes = 6 * 2 ** 20 // lighter for the software renderer of the tests
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/studio_small_09_1k.hdr', {setBackground: false})
    viewer.scene.environmentIntensity = 0.4
    viewer.scene.setBackgroundColor('#0d0f14')
    viewer.getPlugin(TonemapPlugin)!.toneMapping = AgXToneMapping
    const key = new DirectionalLight2('#fff3e6', 4)
    key.castShadow = true
    key.position.set(2, 2.5, 2.5)
    key.lookAt(0, 0, 0)
    viewer.scene.addObject(key)

    // the template scan, then the atlas as a second field of the same volume: one ray march draws both
    brain = (await viewer.load<VolumeObject>(base + 'ICBM2009sym.nii.gz', {autoCenter: true, autoScale: true}))!
    const atlas = await viewer.load(base + 'AllenAtlas.nii.gz', {volumeDataOnly: true} as any) as unknown as VolumeData | undefined
    if (!brain || !atlas) throw new Error('The volumes did not load')
    // fields by name: the scan loaded as 'density', the atlas as 'labels'
    atlas.name = 'labels'
    brain.addField(atlas)

    const m = brain.material
    // the colour and name of each structure: NiiVue's colour map of the atlas
    m.importLabelTable(await (await fetch(base + 'AllenAtlas.json')).text(), 'Allen Human Reference Atlas')
    m.labelField = 'labels'
    // the scan around the labels: faint, grey
    m.range.set(0, 255)
    m.transferFunction.colorPoints = [[0, 0.3, 0.3, 0.32], [1, 0.95, 0.95, 0.95]]
    m.transferFunction.opacityPoints = [[0, 0], [0.2, 0], [0.45, 0.04], [1, 0.08]]
    m.transferFunction.setDirty()
    m.density = 2
    m.shading = 'hybrid'
    m.shadows = true
    m.ambientOcclusion = !window.TESTING
    m.samplingRate = window.TESTING ? 1 : 1.5
    apply()

    const camera = viewer.scene.mainCamera
    camera.position.set(3, 0.6, 1.4) // on the patient's left, where the cut is
    camera.target.set(0, 0.02, 0)
    camera.setDirty()

    const actions: UiObjectConfig[] = [
        {type: 'dropdown', label: 'Show', property: [state, 'show'], children: Object.keys(groups).map(label => ({label})), onChange: apply},
        {type: 'slider', label: 'Label opacity', property: [m, 'labelOpacity'], bounds: [0, 1], stepSize: 0.01, onChange: () => viewer.setDirty()},
        {type: 'checkbox', label: 'Scan around', icon: 'scan', property: [state, 'scan'], onChange: apply},
        {type: 'checkbox', label: 'Cut in half', icon: 'scissors', property: [state, 'cut'], onChange: apply},
    ]
    createExampleCard(viewer, {
        description: 'A brain atlas: 141 structures of the Allen Human Reference Atlas, each a label of a NIfTI label map with its own colour, drawn as smooth lit surfaces over the brain scan it was made on. Show a group of structures, fade the labels, or turn off the scan around them.',
        actions,
    })
}

_testStart()
init().finally(_testFinish)
