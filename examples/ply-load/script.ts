import {
    _testFinish,
    _testStart,
    DropzonePlugin,
    IObject3D,
    LoadingScreenPlugin,
    Mesh,
    PhysicalMaterial,
    PLYLoadPlugin,
    Points,
    PointsMaterial,
    ThreeViewer,
} from 'threepipe'
import {createExampleCard} from '../examples-utils/example-card.js'
import {modelStats} from '../examples-utils/model-stats.js'
import {arrange, frame, setupStage} from '../examples-utils/stage.js'

// Scans of primate skulls from the Smithsonian's National Museum of Natural History (CC0), as binary PLY
const base = 'https://samples.threepipe.org/loaders/ply/'
const skulls = [
    {name: 'Western gorilla', file: 'smithsonian-gorilla-cranium.ply'},
    {name: 'Chimpanzee', file: 'smithsonian-chimpanzee-cranium.ply'},
    {name: 'Mantled howler monkey', file: 'smithsonian-howler-cranium.ply'},
    {name: 'Gibbon', file: 'smithsonian-gibbon-cranium.ply'},
]

async function init() {

    const viewer = new ThreeViewer({
        renderScale: 'auto',
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        dropzone: {
            allowedExtensions: ['ply', 'hdr'],
            addOptions: {disposeSceneObjects: true, autoSetEnvironment: true},
        },
        plugins: [new LoadingScreenPlugin({preset: 'XYZ', colors: ['#efe6d6', '#cfc2ab', '#a8987d']}), PLYLoadPlugin],
    })
    setupStage(viewer, {background: '#2a2724', shadow: '#000000'})

    const loadStart = performance.now()
    const [, ...loaded] = await Promise.all([
        viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr'),
        ...skulls.map(async s => viewer.load<IObject3D>(base + s.file, {autoCenter: false, autoScale: false})),
    ])
    const loadMs = Math.round(performance.now() - loadStart)

    // bone: PLY from a scanner has positions (and here normals) but no material
    const meshes: Mesh[] = []
    loaded.forEach((o, i) => {
        if (!o) return
        o.name = skulls[i].name
        o.rotation.y = -0.5 // a three-quarter view
        o.traverse((m: any) => m.isMesh && meshes.push(m))
    })
    meshes.forEach(m => {
        const material = m.material as PhysicalMaterial
        material.color.set('#e9dcc3')
        material.roughness = 0.55
        material.setDirty?.()
    })
    arrange(loaded, {size: 1, gap: 0.45, columns: 2})

    // the same vertices as a point cloud, which is what a scanner records first
    const points = meshes.map(m => {
        const p = new Points(m.geometry, new PointsMaterial({color: '#f3e6c8', size: 0.006, sizeAttenuation: true}))
        p.visible = false
        m.add(p)
        return p
    })

    const state = {spin: !window.TESTING, points: false} // still in the screenshot tests
    viewer.addEventListener('preFrame', (e: any) => {
        if (!state.spin) return
        loaded.forEach(o => o && (o.rotation.y += 0.0004 * (e.deltaTime ?? 16)))
        viewer.setDirty()
    })

    viewer.scene.mainCamera.position.set(0, 1.3, 2.6)
    viewer.scene.mainCamera.target.set(0, 0.3, 0)
    viewer.scene.mainCamera.setDirty()
    frame(viewer, 1)

    const stats = modelStats(viewer)
    createExampleCard(viewer, {
        description: [
            'PLYLoadPlugin loads PLY files, the format of 3D scanners. Four primate skulls scanned at the Smithsonian\'s natural history museum: a gorilla and a chimpanzee at the back, a howler monkey and a gibbon at the front.',
            'Each file has 90,000 triangles with normals (binary PLY). PLY has no materials: the example gives them bone. Turn on Points to see the vertices alone, as a scanner records them.',
        ],
        actions: [
            {type: 'checkbox', label: 'Turntable', icon: 'rotate-ccw', getValue: () => state.spin, setValue: (v: boolean) => state.spin = v},
            {
                type: 'checkbox', label: 'Points', icon: 'sparkles', getValue: () => state.points,
                setValue: (v: boolean) => {
                    state.points = v
                    meshes.forEach(m => (m.material as PhysicalMaterial).visible = !v)
                    points.forEach(p => p.visible = v)
                    viewer.setDirty()
                },
            },
            {type: 'button', label: 'Open file…', icon: 'file-code', value: () => viewer.getPlugin(DropzonePlugin)?.promptForFile()},
            {type: 'monitor', label: 'Triangles', getValue: () => stats.triangles.toLocaleString()},
            {type: 'monitor', label: 'Load time', getValue: () => `${loadMs} ms`},
        ],
    })

}

_testStart()
init().finally(_testFinish)
