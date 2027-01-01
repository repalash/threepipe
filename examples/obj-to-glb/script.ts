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
    plugins: [new LoadingScreenPlugin({preset: 'Enamel pin', colors: ['#c0202a', '#2f9f98', '#d1a04a']})],
})

// Page's induction coil, scanned at the Smithsonian's National Museum of American History (CC0): an OBJ with its MTL and
// colour map
const objUrl = 'https://samples.threepipe.org/loaders/obj/smithsonian-page-induction-coil.obj'

async function init() {

    setupStage(viewer, {background: '#2c2a27', shadow: '#000000'})
    // the OBJ's MTL materials are Phong materials, lit by lights. In the root: they stay when the models are replaced
    viewer.scene.addObject(new HemisphereLight(0xfff4e8, 0x2c2a27, 2.5), {addToRoot: true})
    const sun = new DirectionalLight(0xffffff, 2.5)
    sun.position.set(2, 4, 3)
    viewer.scene.addObject(sun, {addToRoot: true})
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')

    // load obj + mtl
    const result = await viewer.load<IObject3D>(objUrl, {autoCenter: true, autoScale: true})
    // the size of what was downloaded: the .obj, the .mtl it names and the colour map the .mtl names
    const objBytes = (await Promise.all([objUrl, objUrl.replace(/\.obj$/, '.mtl'), objUrl.replace(/\.obj$/, '-diffuse.jpg')].map(async u => (await fetch(u)).blob())))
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
    const glb = await viewer.load<IObject3D>({path: 'file.glb', file: blob}, {autoCenter: false, autoScale: false})
    if (glb) glb.rotation.y = -0.6
    arrange([glb]) // standing on the ground
    viewer.scene.mainCamera.position.set(0, 0.7, 3)
    viewer.scene.mainCamera.target.set(0, 0.35, 0)
    viewer.scene.mainCamera.setDirty()
    frame(viewer, 1)

    const kb = (n: number) => n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(2)} MB` : `${(n / 1024).toFixed(1)} KB`
    createExampleCard(viewer, {
        description: [
            'Loads an OBJ file with its MTL material and texture (an induction coil from the 1850s, scanned at the Smithsonian), converts it to GLB in the browser and shows the GLB.',
            'The GLB holds the mesh, the material and its texture in one binary file. Download the converted file.',
        ],
        actions: [
            {type: 'button', label: 'Download .glb', icon: 'download', value: () => downloadBlob(blob, 'file.glb')},
            {type: 'monitor', label: 'OBJ + MTL + JPG', getValue: () => kb(objBytes)},
            {type: 'monitor', label: 'GLB', getValue: () => kb(blob.size)},
        ],
    })

}

_testStart()
init().finally(_testFinish)
