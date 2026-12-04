import {
    _testFinish,
    _testStart,
    IObject3D,
    LoadingScreenPlugin,
    PLYLoadPlugin,
    PointsMaterial2,
    PointsShape,
    ThreeViewer,
} from 'threepipe'
import {PCDLoadOptions, PCDLoadPlugin, XYZLoadPlugin} from '@threepipe/plugins-extra-importers'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {createExampleCard} from '../examples-utils/example-card.js'

interface Cloud {
    name: string
    url: string
    pcd?: boolean
    object?: IObject3D
    material?: PointsMaterial2
    estimate?: number
}

async function init() {

    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        renderScale: 'auto',
        msaa: true,
        plugins: [LoadingScreenPlugin, PLYLoadPlugin, PCDLoadPlugin, XYZLoadPlugin],
    })
    viewer.scene.setBackgroundColor('#17181c')
    // the four clouds in a row, looked at from a little to their left, so they are clear of the card
    const camera = viewer.scene.mainCamera
    camera.position.set(-2.4, 0.3, 13)
    camera.target.set(-2.4, 0, 0)
    camera.setDirty()

    const clouds: Cloud[] = [
        {name: 'Zaghetto.pcd (a head scan)', url: 'https://threejs.org/examples/models/pcd/binary/Zaghetto.pcd', pcd: true},
        {name: 'pcl_logo.pcd (colours, compressed)', url: 'https://threejs.org/examples/models/pcd/binary_compressed/pcl_logo.pcd', pcd: true},
        {name: 'helix_201.xyz (a line of points)', url: 'https://threejs.org/examples/models/xyz/helix_201.xyz'},
        {name: 'spiral.ply (points only, made here)', url: 'data:text/plain+ply;base64,' + btoa(spiralPly())},
    ]

    const settings = {
        // which way is up in the PCD files: they don't say. PCL's camera frame (Y down) is the default
        pcdUpAxis: '-y' as NonNullable<PCDLoadOptions['pcdUpAxis']>,
        sizeScale: 1,
        get size() {return this.sizeScale},
        set size(v: number) {
            this.sizeScale = v
            for (const c of clouds) if (c.material && c.estimate) {
                c.material.size = c.estimate * v
                c.material.setDirty()
            }
        },
        shape: 'circle' as PointsShape,
    }

    // load (or load again with another up axis): each file is centred and scaled to a radius of 1, then placed in a row
    async function load(cloud: Cloud, index: number) {
        if (cloud.object) {
            cloud.object.dispose?.()
            cloud.object.removeFromParent()
        }
        const options: PCDLoadOptions & {autoCenter: boolean, autoScale: boolean} = {autoCenter: true, autoScale: true, pcdUpAxis: settings.pcdUpAxis}
        const object = await viewer.load<IObject3D>(cloud.url, {...options, fileExtension: cloud.url.startsWith('data:') ? 'ply' : undefined})
        if (!object) return
        object.position.x = (index - 1.5) * 3.2
        object.setDirty?.()
        cloud.object = object
        object.traverse((o: any) => {
            if (!o.material?.isPointsMaterial2) return
            cloud.material = o.material
            // the size the loader picked (estimatePointSize), before the size slider
            cloud.estimate = o.material.size
            o.material.size = o.material.size * settings.sizeScale
            o.material.shape = settings.shape
            o.material.setDirty()
        })
    }
    await Promise.all(clouds.map(load))

    const ms = (v?: number) => v === undefined ? '–' : v.toPrecision(2)
    createExampleCard(viewer, {
        description: [
            'Point cloud files load as Points with a PointsMaterial2 in world units. Each loader sizes the points to the cloud (estimatePointSize: the spacing of the points), so a scan reads as a surface whatever its units; the `pointSize` load option sets it instead.',
            'PCD files don\'t say which way is up: `pcdUpAxis` turns them upright (PCL\'s camera frame by default, z for lidar scans). PLY files without faces and XYZ files load as point clouds too.',
        ],
        actions: [
            {type: 'folder', label: 'Size from the loader (estimatePointSize)', children: clouds.map(c => (
                {type: 'monitor', label: c.name, getValue: () => ms(c.estimate)}
            ))},
            {type: 'slider', label: 'Size × estimate', property: [settings, 'size'], bounds: [0.25, 4], stepSize: 0.05},
            {type: 'dropdown', label: 'Shape', property: [settings, 'shape'], children: ['circle', 'square'].map(label => ({label})), onChange: () => {
                for (const c of clouds) if (c.material) {
                    c.material.shape = settings.shape
                    c.material.setDirty()
                }
            }},
            {type: 'dropdown', label: 'PCD up axis', property: [settings, 'pcdUpAxis'], children: [
                {label: '-y (PCL camera frame)', value: '-y'}, {label: 'z (lidar, surveys)', value: 'z'}, {label: 'y (as it is)', value: 'y'},
            ], onChange: () => Promise.all(clouds.map((c, i) => c.pcd ? load(c, i) : undefined))},
        ],
    })

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true))
    if (clouds[0].material) ui.appendChild(clouds[0].material.uiConfig)

}

/** An ASCII PLY file with only vertices: a spiral on a sphere, coloured from bottom to top */
function spiralPly() {
    const n = 4000
    const lines: string[] = []
    for (let i = 0; i < n; i++) {
        const t = i / (n - 1)
        const y = 1 - 2 * t // from the top to the bottom
        const r = Math.sqrt(1 - y * y)
        const a = i * 2.399963 // the golden angle: evenly spread
        const x = Math.cos(a) * r, z = Math.sin(a) * r
        const c = [255 * t, 120 + 100 * (1 - t), 255 * (1 - t)].map(v => Math.round(v))
        lines.push(`${x.toFixed(4)} ${y.toFixed(4)} ${z.toFixed(4)} ${c.join(' ')}`)
    }
    return ['ply', 'format ascii 1.0', `element vertex ${n}`, 'property float x', 'property float y', 'property float z',
        'property uchar red', 'property uchar green', 'property uchar blue', 'end_header', ...lines, ''].join('\n')
}

_testStart()
init().finally(_testFinish)
