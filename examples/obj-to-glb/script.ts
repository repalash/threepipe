import {
    _testFinish,
    _testStart,
    DirectionalLight,
    downloadBlob,
    HemisphereLight,
    IObject3D,
    LoadingScreenPlugin,
    ThreeViewer,
} from 'threepipe'
import {createExampleCard} from '../examples-utils/example-card.js'
import {arrange, frame, setupStage} from '../examples-utils/stage.js'

const viewer = new ThreeViewer({renderScale: 'auto', canvas: document.getElementById('mcanvas') as HTMLCanvasElement, msaa: true,
    plugins: [LoadingScreenPlugin],
})

// The dragon of the Animated Monster pack by Quaternius (CC0), as OBJ with its MTL
const objUrl = 'https://samples.threepipe.org/loaders/obj/Dragon.obj'

async function init() {

    setupStage(viewer, {background: '#3a2f52', shadow: '#120d1f'})
    // the OBJ's MTL materials are Phong materials, lit by lights. In the root: they stay when the models are replaced
    viewer.scene.addObject(new HemisphereLight(0xfff4e8, 0x3a2f52, 2.5), {addToRoot: true})
    const sun = new DirectionalLight(0xffffff, 2.5)
    sun.position.set(2, 4, 3)
    viewer.scene.addObject(sun, {addToRoot: true})
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')

    // load obj + mtl
    const result = await viewer.load<IObject3D>(objUrl, {autoCenter: true, autoScale: true})
    // the size of what was downloaded: the .obj and the .mtl it names
    const objBytes = (await Promise.all([objUrl, objUrl.replace(/\.obj$/, '.mtl')].map(async u => (await fetch(u)).blob())))
        .reduce((n, b) => n + b.size, 0)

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
    const glb = await viewer.load<IObject3D>({path: 'Dragon.glb', file: blob}, {autoCenter: false, autoScale: false})
    if (glb) glb.rotation.y = -0.6
    arrange([glb]) // standing on the ground
    viewer.scene.mainCamera.position.set(0, 0.7, 3)
    viewer.scene.mainCamera.target.set(0, 0.35, 0)
    viewer.scene.mainCamera.setDirty()
    frame(viewer, 1)

    const kb = (n: number) => `${(n / 1024).toFixed(1)} KB`
    createExampleCard(viewer, {
        description: [
            'Loads an OBJ file with its MTL materials (a dragon by Quaternius), converts it to GLB in the browser and shows the GLB.',
            'The GLB holds the meshes and the materials in one binary file. Download the converted file.',
        ],
        actions: [
            {type: 'button', label: 'Download .glb', icon: 'download', value: () => downloadBlob(blob, 'Dragon.glb')},
            {type: 'monitor', label: 'OBJ + MTL', getValue: () => kb(objBytes)},
            {type: 'monitor', label: 'GLB', getValue: () => kb(blob.size)},
        ],
    })

}

_testStart()
init().finally(_testFinish)
