import {_testFinish, _testStart, Color, LoadingScreenPlugin, Mesh, PhysicalMaterial, SphereGeometry, ThreeViewer} from 'threepipe'
import {CompactEnvMapLoadPlugin, GGXEnvMapPlugin} from '@threepipe/plugin-env-map'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'

async function init() {
    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        plugins: [LoadingScreenPlugin, CompactEnvMapLoadPlugin],
    })
    const ggx = viewer.addPluginSync(new GGXEnvMapPlugin())

    // a 2k map of Poly Haven (CC0): with the plugin the browser downloads the first 69 kB of this 4.7 MB file
    await viewer.setEnvironmentMap('https://files.threepipe.org/a/b49753c06fcb1d02/blocky_photo_studio_2k.exr?ijhdr=69555')
    viewer.scene.environmentIntensity = 0.7
    viewer.scene.backgroundColor = new Color('#22242a')

    // roughness 0.1 to 0.9 from left to right: gold, steel and black plastic
    const sphere = new SphereGeometry(0.47, 128, 64)
    const columns = 6
    const rows = [
        {metalness: 1, color: '#ffc56b'},
        {metalness: 1, color: '#d8dadf'},
        {metalness: 0, color: '#101114'},
    ]
    rows.forEach((row, y) => {
        for (let x = 0; x < columns; x++) {
            const mesh = new Mesh(sphere, new PhysicalMaterial({...row, roughness: 0.1 + 0.8 * x / (columns - 1)}))
            mesh.position.set(x - (columns - 1) / 2, 1 - y, 0)
            viewer.scene.addObject(mesh)
        }
    })
    viewer.scene.mainCamera.position.set(0, 0, 6)
    viewer.scene.mainCamera.target.set(0, 0, 0)
    viewer.scene.mainCamera.setDirty()

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true))
    ui.setupPluginUi(ggx, {expanded: true})
}

_testStart()
init().finally(_testFinish)
