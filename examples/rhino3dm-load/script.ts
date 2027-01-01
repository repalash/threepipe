import {_testFinish, _testStart, DropzonePlugin, IObject3D, LoadingScreenPlugin, Rhino3dmLoadPlugin, ThreeViewer} from 'threepipe'
import {createExampleCard} from '../examples-utils/example-card.js'
import {modelStats} from '../examples-utils/model-stats.js'
import {dressPistons, explodeParts} from '../examples-utils/pistons.js'
import {frame, setupStage} from '../examples-utils/stage.js'

async function init() {

    const viewer = new ThreeViewer({
        renderScale: 'auto',
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        dropzone: {
            allowedExtensions: ['3dm', 'hdr'],
            addOptions: {
                disposeSceneObjects: true,
                autoSetEnvironment: true, // when hdr is dropped
            },
        },
        plugins: [new LoadingScreenPlugin({preset: 'XYZ', colors: ['#dfe4ea', '#9aa4b0', '#5f6b78']}), Rhino3dmLoadPlugin],
    })
    setupStage(viewer, {background: '#26282c', shadow: '#000000'})

    const loadStart = performance.now()
    const [, result] = await Promise.all([
        // metals reflect their surroundings: a studio environment
        viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/studio_small_03_1k.hdr'),
        viewer.load<IObject3D>('https://samples.threepipe.org/minimal/Pistons.3dm', {autoCenter: true, autoScale: true}),
    ])
    const loadMs = Math.round(performance.now() - loadStart)
    if (!result) return

    // the parts of the engine, by the names of the Rhino objects: metals for each, then an exploded view
    const parts = dressPistons(result)
    result.position.y += 0.6
    const explode = explodeParts(parts)
    const state = {explode: 0, spin: !window.TESTING} // still in the screenshot tests

    viewer.addEventListener('preFrame', (e: any) => {
        if (!state.spin) return
        result.rotation.y += 0.0002 * (e.deltaTime ?? 16)
        result.setDirty?.()
        viewer.setDirty()
    })

    viewer.scene.mainCamera.position.set(3.2, 1.8, 3.6)
    viewer.scene.mainCamera.target.set(0, 0.5, 0)
    viewer.scene.mainCamera.setDirty()
    frame(viewer, 1)

    const stats = modelStats(viewer)
    createExampleCard(viewer, {
        description: [
            'Rhino3dmLoadPlugin loads Rhino .3dm files with the rhino3dm library: the pistons, rods and crankshaft of an engine.',
            'The file names each part but gives it no material: the example dresses them by name in aluminium, steel and brass. Drag Explode to pull the engine apart.',
        ],
        actions: [
            {
                type: 'slider', label: 'Explode', icon: 'layers', bounds: [0, 1], stepSize: 0.01,
                getValue: () => state.explode,
                setValue: (v: number) => {
                    state.explode = v
                    explode(v)
                    viewer.setDirty()
                },
            },
            {type: 'checkbox', label: 'Turntable', icon: 'rotate-ccw', getValue: () => state.spin, setValue: (v: boolean) => state.spin = v},
            {type: 'button', label: 'Open file…', icon: 'file-code', value: () => viewer.getPlugin(DropzonePlugin)?.promptForFile()},
            {type: 'monitor', label: 'Parts', getValue: () => parts.length.toLocaleString()},
            {type: 'monitor', label: 'Triangles', getValue: () => stats.triangles.toLocaleString()},
            {type: 'monitor', label: 'Load time', getValue: () => `${loadMs} ms`},
        ],
    })

}

_testStart()
init().finally(_testFinish)
