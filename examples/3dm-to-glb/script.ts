import {
    _testFinish,
    _testStart,
    downloadBlob,
    IObject3D,
    LoadingScreenPlugin,
    Rhino3dmLoadPlugin,
    ThreeViewer,
} from 'threepipe'
import {createExampleCard} from '../examples-utils/example-card.js'
import {dressPistons} from '../examples-utils/pistons.js'
import {arrange, frame, setupStage} from '../examples-utils/stage.js'

const viewer = new ThreeViewer({
    renderScale: 'auto',
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    msaa: true,
    plugins: [new LoadingScreenPlugin({preset: 'XYZ', colors: ['#dfe4ea', '#9aa4b0', '#5f6b78']}), Rhino3dmLoadPlugin],
})

async function init() {

    setupStage(viewer, {background: '#26282c', shadow: '#000000'})
    // metals reflect their surroundings: a studio environment
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/studio_small_03_1k.hdr')

    // load a 3dm file
    const result = await viewer.load<IObject3D>('https://samples.threepipe.org/minimal/Pistons.3dm', {
        autoCenter: true,
        autoScale: true,
    })
    if (!result) return
    // the file has no materials: give its parts metals before the export, so the GLB has them
    dressPistons(result)

    // export to glb
    const blob = await viewer.export(result)
    // const blob = await viewer.exportScene(); // its possible to export the whole scene also

    if (!blob || blob.ext !== 'glb') {
        console.error('Unable to export scene')
        return
    }

    // clear scene
    viewer.scene.disposeSceneModels()

    // load the glb
    const glb = await viewer.load<IObject3D>({path: 'Pistons.glb', file: blob}, {autoCenter: false, autoScale: false})
    arrange([glb], {size: 2}) // standing on the ground

    viewer.scene.mainCamera.position.set(3.2, 1.8, 3.6)
    viewer.scene.mainCamera.target.set(0, 0.4, 0)
    viewer.scene.mainCamera.setDirty()
    frame(viewer, 1)

    createExampleCard(viewer, {
        description: [
            'Loads a Rhino .3dm file (Rhino3dmLoadPlugin), converts it to GLB in the browser and shows the GLB: the pistons, rods and crankshaft of an engine.',
            'The example gives the parts metals before the export, so the GLB keeps them as glTF materials. Download the converted file.',
        ],
        actions: [
            {type: 'button', label: 'Download .glb', icon: 'download', value: () => downloadBlob(blob, 'file.glb')},
            {type: 'monitor', label: 'GLB', getValue: () => `${(blob.size / 1024).toFixed(1)} KB`},
        ],
    })

}

_testStart()
init().finally(_testFinish)
