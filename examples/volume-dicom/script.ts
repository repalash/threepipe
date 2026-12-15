import {
    _testFinish,
    _testStart,
    AgXToneMapping,
    DirectionalLight2,
    IFile,
    LoadingScreenPlugin,
    ProgressivePlugin,
    ThreeViewer,
    TonemapPlugin,
    UiObjectConfig,
} from 'threepipe'
import {DICOMLoadPlugin, VolumeObject} from '@threepipe/plugin-volume'
import {createExampleCard} from '../examples-utils/example-card.js'

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    msaa: false,
    renderScale: window.TESTING ? 0.5 : 'auto',
    // drop a folder or a zip of DICOM files on the page: it replaces the scan
    dropzone: {addOptions: {disposeSceneObjects: true, autoCenter: true, autoScale: true}},
    plugins: [LoadingScreenPlugin, ProgressivePlugin, DICOMLoadPlugin],
})

const state = {preset: 'CT-Bone'}
let scan: VolumeObject | undefined

// the look of a scan: a preset for its modality, lit
function style(v: VolumeObject) {
    scan = v
    const m = v.material
    // the modality of the DICOM series
    const modality = (v.data as any)?.dicomSeries?.modality
    state.preset = modality === 'MR' ? 'MR-Default' : 'CT-Bone'
    m.setPreset(state.preset)
    m.shading = 'hybrid'
    m.shadows = true
    m.ambientOcclusion = !window.TESTING
    m.samplingRate = window.TESTING ? 1 : 1.5
    viewer.setDirty()
}

async function openFolder() {
    // a folder picker, for phones and tablets where nothing can be dropped
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = true
    input.webkitdirectory = true
    input.addEventListener('change', async() => {
        const files = new Map<string, IFile>()
        for (const f of Array.from(input.files ?? [])) files.set(f.webkitRelativePath || f.name, f)
        if (!files.size) return
        const imported = await viewer.assetManager.importer.importFiles(files)
        const objects = [...imported?.values() ?? []].flat(2).filter(Boolean)
        if (!objects.length) return
        scan?.dispose()
        await viewer.assetManager.loadImported(objects as any, {autoCenter: true, autoScale: true})
    })
    input.click()
}

async function init() {
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/studio_small_09_1k.hdr', {setBackground: false})
    viewer.scene.environmentIntensity = 0.3
    viewer.scene.setBackgroundColor('#0b0c10')
    viewer.getPlugin(TonemapPlugin)!.toneMapping = AgXToneMapping
    const key = new DirectionalLight2('#fff1e0', 5)
    key.castShadow = true
    key.position.set(-2.5, 2.5, 2)
    key.lookAt(0, 0, 0)
    viewer.scene.addObject(key)

    // every new volume (the sample, a dropped or opened series) gets the look
    viewer.assetManager.addEventListener('loadAsset', (e: any) => {
        const o = e.data as VolumeObject
        if (o?.isVolumeObject) style(o)
    })

    // a CT angiography of the head and neck as a DICOM series: 295 slices, JPEG-LS lossless, in a zip on threepipe
    // cloud (VolView sample data, written as DICOM). The slices are sorted by position, in Hounsfield units, and the
    // head stands up from the patient orientation of the files.
    const loaded = await viewer.load<VolumeObject>('https://files.threepipe.org/p/volume-samples/cta-head-neck-dicom.zip', {autoCenter: true, autoScale: true})
    if (!loaded) throw new Error('The series did not load')
    if (!scan) style(loaded)
    scan!.material.cropMin.set(0.16, 0, 0) // the head holder of the scanner
    scan!.material.cropMax.set(0.82, 0.88, 1)

    viewer.scene.mainCamera.position.set(1.7, 0.55, 3.1)
    viewer.scene.mainCamera.target.set(0, 0.3, 0)
    viewer.scene.mainCamera.setDirty()

    const presets = ['CT-Bone', 'CT-AAA', 'CT-Muscle', 'CT-Soft-Tissue', 'CT-MIP', 'MR-Default', 'MR-Angio']
    const actions: UiObjectConfig[] = [
        {type: 'dropdown', label: 'Preset', property: [state, 'preset'], children: presets.map(label => ({label})), onChange: () => {
            scan?.material.setPreset(state.preset)
            viewer.setDirty()
        }},
        {type: 'button', label: 'Open a DICOM folder', value: openFolder},
    ]
    createExampleCard(viewer, {
        description: 'A CT series from DICOM files: 295 JPEG-LS slices in a zip, sorted by position, in Hounsfield units, standing up from their patient orientation. Drop a folder or a zip of your own DICOM files on the page, or open a folder: it stays in your browser.',
        actions,
    })
}

_testStart()
init().finally(_testFinish)
