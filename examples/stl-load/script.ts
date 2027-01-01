import {
    _testFinish,
    _testStart,
    Box3B,
    DropzonePlugin,
    IObject3D,
    LoadingScreenPlugin,
    Mesh,
    PhysicalMaterial,
    Plane,
    STLLoadPlugin,
    ThreeViewer,
    Vector3,
} from 'threepipe'
import {createExampleCard} from '../examples-utils/example-card.js'
import {modelStats} from '../examples-utils/model-stats.js'
import {arrange, frame, setupStage} from '../examples-utils/stage.js'

// Four NASA 3D-printing files (https://github.com/nasa/NASA-3D-Resources): two print plates as binary STL with
// colours, a capsule as ASCII STL and an asteroid as plain binary STL
const base = 'https://samples.threepipe.org/loaders/stl/'
const prints = [
    {name: 'Orion capsule', file: 'nasa-orion-capsule.stl'},
    {name: 'Asteroid Bennu', file: 'nasa-asteroid-bennu.stl'},
    {name: 'Hubble Space Telescope', file: 'nasa-hubble.stl'},
    {name: 'James Webb Space Telescope', file: 'nasa-james-webb.stl'},
]

const filaments: Record<string, string> = {
    'Signal orange': '#ff6a1a',
    'Galaxy blue': '#2f5bd8',
    'Mint': '#5fd1a5',
    'Bone white': '#ece6d8',
    'Silk gold': '#d8a23a',
    'Charcoal': '#3a3a3e',
}

async function init() {

    const viewer = new ThreeViewer({
        renderScale: 'auto',
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        dropzone: {
            allowedExtensions: ['stl', 'hdr'],
            addOptions: {disposeSceneObjects: true, autoSetEnvironment: true},
        },
        plugins: [new LoadingScreenPlugin({preset: 'Clay'}), STLLoadPlugin],
    })

    // a plain backdrop with the soft shadows of the prints
    setupStage(viewer)

    const loadStart = performance.now()
    const [, ...loaded] = await Promise.all([
        viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr'),
        ...prints.map(async p => viewer.load<IObject3D>(base + p.file, {autoCenter: false, autoScale: false})),
    ])
    const loadMs = Math.round(performance.now() - loadStart)

    // STL has no units, no up axis and no materials: lay each print on its flattest side (z is the up axis of most
    // slicers), then scale them to the same size and place them two by two
    const meshes: Mesh[] = []
    loaded.forEach((obj, i) => {
        if (!obj) return
        obj.name = prints[i].name
        const size = new Box3B().expandByObject(obj).getSize(new Vector3())
        const flat = size.toArray().indexOf(Math.min(size.x, size.y, size.z))
        if (flat === 2) obj.rotateX(-Math.PI / 2)
        else if (flat === 0) obj.rotateZ(Math.PI / 2)
        obj.traverse((o: any) => o.isMesh && meshes.push(o))
    })
    arrange(loaded, {size: 1, gap: 0.6, columns: 2})

    // filament colours, except for the prints whose STL has its own colours (the gold mirrors of Webb)
    const state = {filament: 'Signal orange', printing: false}
    const filamentNames = Object.keys(filaments)
    const applyFilament = () => {
        meshes.forEach(m => {
            const material = m.material as PhysicalMaterial
            const colored = !!m.geometry.attributes.color
            const name = colored ? 'Bone white' : state.filament
            material.color.set(filaments[name])
            material.roughness = name === 'Silk gold' ? 0.3 : 0.55
            material.metalness = name === 'Silk gold' ? 0.6 : 0
            material.setDirty?.()
        })
    }
    applyFilament()

    // "Print": a clipping plane rises through the prints, layer by layer, like the nozzle of a printer
    const top = Math.max(...loaded.map(o => o ? new Box3B().expandByObject(o).max.y : 0))
    const layer = new Plane(new Vector3(0, -1, 0), top)
    viewer.renderManager.renderer.localClippingEnabled = true
    meshes.forEach(m => {
        const material = m.material as PhysicalMaterial
        material.clippingPlanes = [layer]
        material.clipShadows = true
        material.setDirty?.()
    })
    const print = () => {
        if (state.printing) return
        state.printing = true
        const start = performance.now(), duration = 6000
        const step = () => {
            const t = Math.min(1, (performance.now() - start) / duration)
            layer.constant = top * t
            viewer.setDirty()
            if (t < 1) requestAnimationFrame(step)
            else state.printing = false
        }
        step()
    }

    viewer.scene.mainCamera.position.set(0, 2.4, 3.4)
    viewer.scene.mainCamera.target.set(0, 0.2, 0)
    viewer.scene.mainCamera.setDirty()
    frame(viewer, 1)

    const stats = modelStats(viewer)
    createExampleCard(viewer, {
        description: [
            'STLLoadPlugin loads STL files, the format of 3D printing. Four NASA 3D-print files on a print bed: Hubble and James Webb as print plates (binary STL with colours), the Orion capsule (ASCII STL) and asteroid Bennu.',
            'STL has only triangles: no units, no up axis, no materials. The example lays each print on its flattest side and gives it a filament colour. Press Print to print them again.',
        ],
        actions: [
            {type: 'button', label: 'Print', icon: 'play', value: print},
            {
                type: 'dropdown', label: 'Filament', icon: 'palette',
                children: filamentNames.map(label => ({label, value: label})),
                getValue: () => state.filament,
                setValue: (v: string) => {
                    state.filament = v
                    applyFilament()
                    viewer.setDirty()
                },
            },
            {type: 'button', label: 'Open file…', icon: 'file-code', value: () => viewer.getPlugin(DropzonePlugin)?.promptForFile()},
            {type: 'monitor', label: 'Triangles', getValue: () => stats.triangles.toLocaleString()},
            {type: 'monitor', label: 'Load time', getValue: () => `${loadMs} ms`},
        ],
    })

    // prints on load; the screenshot tests take the finished prints
    if (!window.TESTING) print()

}

_testStart()
init().finally(_testFinish)
