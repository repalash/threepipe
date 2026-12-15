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
import {NIfTILoadPlugin, VolumeObject} from '@threepipe/plugin-volume'
import {createExampleCard} from '../examples-utils/example-card.js'

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    msaa: false,
    renderScale: window.TESTING ? 0.5 : 'auto',
    plugins: [LoadingScreenPlugin, ProgressivePlugin, NIfTILoadPlugin],
})

const state = {cut: true}
let brain: VolumeObject

function applyCut() {
    // cut away the left half, to see inside
    const m = brain.material
    m.cropMin.set(0, 0, 0)
    m.cropMax.set(1, 1, 1)
    if (state.cut) {
        // the crop box is in voxel axes: find the one that runs between the patient's left and right (RAS: +x is right)
        const d = brain.data!.direction!.elements
        const axis = [0, 1, 2].reduce((a, i) => Math.abs(d[i * 3]) > Math.abs(d[a * 3]) ? i : a, 0)
        if (d[axis * 3] > 0) m.cropMin.setComponent(axis, 0.5)
        else m.cropMax.setComponent(axis, 0.5)
    }
    m.setDirty()
    viewer.setDirty()
}

async function init() {
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/studio_small_09_1k.hdr', {setBackground: false})
    viewer.scene.environmentIntensity = 0.35
    viewer.scene.setBackgroundColor('#0d0f14')
    viewer.getPlugin(TonemapPlugin)!.toneMapping = AgXToneMapping
    const key = new DirectionalLight2('#fff3e6', 4.5)
    key.castShadow = true
    key.position.set(2, 2.5, 2.5)
    key.lookAt(0, 0, 0)
    viewer.scene.addObject(key)

    // The MNI ICBM 152 brain (2009 nonlinear template, T1 weighted MRI, 0.74 mm voxels), a NIfTI file hosted on threepipe
    // cloud. NIfTI gives the patient space of the grid: the brain loads upright, the face toward +z, and the
    // Orientation menu of the object (or brain.setOrientation('data')) shows it in its voxel axes instead.
    brain = (await viewer.load<VolumeObject>('https://files.threepipe.org/p/volume-samples/mni152.nii.gz', {autoCenter: true, autoScale: true}))!
    if (!brain) throw new Error('The volume did not load')
    const m = brain.material
    const [lo, hi] = brain.data!.valueRange
    m.range.set(lo, hi)
    // T1 values: dark fluid, then grey matter, then white matter
    m.transferFunction.colorPoints = [[0, 0.1, 0.05, 0.04], [0.2, 0.55, 0.32, 0.26], [0.4, 0.84, 0.62, 0.54], [0.62, 0.96, 0.9, 0.84], [1, 1, 0.96, 0.86]]
    m.transferFunction.opacityPoints = [[0, 0], [0.12, 0], [0.22, 0.25], [0.45, 0.6], [1, 0.9]]
    m.transferFunction.setDirty()
    m.density = 3
    m.shading = 'hybrid'
    m.shadows = true
    m.ambientOcclusion = true
    m.samplingRate = window.TESTING ? 1 : 1.5
    applyCut()

    const camera = viewer.scene.mainCamera
    camera.position.set(3, 0.55, 1.35) // on the patient's left, where the cut is
    camera.target.set(0, 0.02, 0)
    camera.setDirty()

    const actions: UiObjectConfig[] = [
        // the same setting as the Orientation menu of the object's own UI; in code: brain.setOrientation('data')
        {type: 'dropdown', label: 'Orientation', property: [brain, 'orientation'], children: [['anatomical', 'Anatomical'], ['data', 'Voxel axes']].map(([value, label]) => ({label, value})), onChange: () => {
            brain.applyOrientation()
            viewer.setDirty()
        }},
        {type: 'checkbox', label: 'Cut in half', icon: 'scissors', property: [state, 'cut'], onChange: applyCut},
    ]
    createExampleCard(viewer, {
        description: 'A brain MRI (the MNI 152 template) from a NIfTI file. The file places the scan in patient space, so the brain loads upright, facing forward. Switch to the voxel axes of the file, or close the cut down the middle.',
        actions,
    })
}

_testStart()
init().finally(_testFinish)
