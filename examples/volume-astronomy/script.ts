import {
    _testFinish,
    _testStart,
    AgXToneMapping,
    LoadingScreenPlugin,
    ProgressivePlugin,
    ThreeViewer,
    TonemapPlugin,
    UiObjectConfig,
} from 'threepipe'
import {FITSLoadPlugin, valueScales, VolumeObject, VolumeRenderMode, VolumeValueScale} from '@threepipe/plugin-volume'
import {createExampleCard} from '../examples-utils/example-card.js'

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    msaa: false,
    renderScale: window.TESTING ? 0.5 : 'auto',
    plugins: [LoadingScreenPlugin, ProgressivePlugin, FITSLoadPlugin],
})

const state = {scale: 'asinh' as VolumeValueScale, mode: 'composite' as VolumeRenderMode, noise: 0.4, rotate: !window.TESTING}
let cube: VolumeObject

function apply() {
    const m = cube.material
    m.valueScale = state.scale
    m.mode = state.mode
    // values below the noise level show nothing
    const [, hi] = cube.data!.valueRange
    m.range.set(state.noise, hi)
    m.setDirty()
    viewer.setDirty()
}

async function init() {
    viewer.getPlugin(TonemapPlugin)!.toneMapping = AgXToneMapping
    viewer.scene.setBackgroundColor('#020308')

    // The molecular cloud L1448 in Perseus, a spectral cube of the 13CO line (FCRAO, COMPLETE survey; the astropy
    // tutorial data): 105 x 105 positions on the sky by 53 velocity channels, brightness in kelvin. Stars form in its
    // dense cores. Hosted on threepipe cloud.
    cube = (await viewer.load<VolumeObject>('https://files.threepipe.org/p/volume-samples/l1448_13co.fits', {autoCenter: true, autoScale: true}))!
    if (!cube) throw new Error('The cube did not load')
    const m = cube.material
    m.setPreset('colormap:inferno')
    // brightness, not opacity, matters here: emission that adds up, as the gas glows
    m.transferFunction.opacityPoints = [[0, 0], [0.15, 0], [0.45, 0.06], [0.75, 0.3], [1, 0.8]]
    m.transferFunction.setDirty()
    m.density = 0.7
    m.intensity = 1.2
    m.samplingRate = window.TESTING ? 1 : 2
    apply()

    const camera = viewer.scene.mainCamera
    camera.position.set(1.3, 1.7, 3.6)
    camera.target.set(0, 0, 0)
    camera.setDirty()
    const controls = camera.controls as any
    controls.autoRotate = state.rotate
    controls.autoRotateSpeed = 0.5

    const actions: UiObjectConfig[] = [
        {type: 'dropdown', label: 'Scale', property: [state, 'scale'], children: valueScales.map(label => ({label})), onChange: apply},
        {type: 'dropdown', label: 'Mode', property: [state, 'mode'], children: [['composite', 'Glow'], ['mip', 'Brightest (MIP)']].map(([value, label]) => ({label, value})), onChange: apply},
        {type: 'slider', label: 'Noise cut (K)', property: [state, 'noise'], bounds: [-0.5, 1.5], stepSize: 0.05, onChange: apply},
        {type: 'checkbox', label: 'Turn', icon: 'rotate-3d', property: [state, 'rotate'], onChange: () => controls.autoRotate = state.rotate},
    ]
    createExampleCard(viewer, {
        description: 'A radio telescope cube from a FITS file: the molecular cloud L1448 in 13CO, two axes on the sky and one in velocity. The asinh scale brings out the faint gas around the bright cores; try linear to see the difference.',
        actions,
    })
}

_testStart()
init().finally(_testFinish)
