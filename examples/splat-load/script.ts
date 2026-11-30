import {
    _testFinish,
    _testStart,
    BoxGeometry,
    CameraView,
    CanvasTexture,
    CameraViewPlugin,
    EasingFunctions,
    IObject3D,
    LoadingScreenPlugin,
    Mesh,
    OrbitControls3,
    PhysicalMaterial,
    PickingPlugin,
    SRGBColorSpace,
    ThreeViewer,
    Vector3,
} from 'threepipe'
import {GaussianSplattingPlugin, ISplatObject} from '@threepipe/plugin-gaussian-splatting'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    renderScale: 'auto',
    plugins: [LoadingScreenPlugin, PickingPlugin],
})
// loads .spz, .splat, .ksplat, .sog, .ply and .rad splat files (add it before PLYLoadPlugin, if both are used)
viewer.addPluginSync(GaussianSplattingPlugin)

// a soft radial gradient behind the splats
viewer.scene.setBackgroundColor('#ffffff') // multiplies the background image
viewer.scene.background = gradientTexture('#2d3342', '#0d0e13')

const statSplats = document.getElementById('stat-splats')!
const statSelected = document.getElementById('stat-selected')!

async function init() {

    // the environment lights the box; splats carry their own lighting
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')

    // Bonsai, from the Mip-NeRF 360 dataset, trained with 3D Gaussian Splatting
    const splat = await viewer.load<ISplatObject>('https://samples.threepipe.org/splat/bonsai.splat', {
        autoCenter: true,
        autoScale: true,
        // splat: {flipY: false}, // files from 3DGS training are y-down, the loader turns them upright by default
    })
    if (!splat) return
    await splat._loadingPromise // the splats are decoded (autoCenter and autoScale wait for it too)
    statSplats.textContent = splat.numSplats.toLocaleString()

    // splats and meshes are sorted together: the box hides the splats behind it
    const box = new Mesh(new BoxGeometry(0.3, 0.3, 0.3), new PhysicalMaterial({color: '#d0603a', roughness: 0.4}))
    box.name = 'Box'
    box.position.set(0.3, -0.3, 0.3)
    viewer.scene.addObject(box)

    // click to select: the bonsai (Spark's raycast hits its splats) or the box
    const picking = viewer.getPlugin(PickingPlugin)!
    picking.addEventListener('selectedObjectChanged', (e) => {
        statSelected.textContent = (e.object as IObject3D | null)?.name || '–'
    })

    // R: auto rotation (the viewer renders while it rotates, and stops when it is off)
    const controls = viewer.scene.mainCamera.controls as OrbitControls3 | undefined
    window.addEventListener('keydown', (e) => {
        if (e.key !== 'r' && e.key !== 'R' || e.target instanceof HTMLInputElement) return
        if (controls) controls.autoRotate = !controls.autoRotate
        viewer.setDirty()
    })
    if (controls) {
        controls.autoRotateSpeed = 0.6
        controls.minDistance = 0.5
        controls.maxDistance = 6
    }

    // intro: from a distance to a three-quarter view of the tree
    const camera = viewer.scene.mainCamera
    camera.position.set(0.6, 1.4, 4.5)
    camera.target.set(0, 0, 0)
    camera.setDirty()
    viewer.getOrAddPluginSync(CameraViewPlugin).animateToView(
        portraitView('Bonsai', new Vector3(0.75, 0.55, 2.7), new Vector3(0, -0.1, 0)),
        1800, EasingFunctions.easeInOutSine,
    )

    const ui = viewer.addPluginSync(TweakpaneUiPlugin)
    ui.setupPluginUi(GaussianSplattingPlugin)
    ui.setupPluginUi(PickingPlugin, {expanded: false})
}

/**
 * A radial gradient image, for the scene background
 */
function gradientTexture(inner: string, outer: string) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 512
    const ctx = canvas.getContext('2d')!
    const g = ctx.createRadialGradient(256, 200, 0, 256, 256, 400)
    g.addColorStop(0, inner)
    g.addColorStop(1, outer)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 512, 512)
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    return texture
}

/**
 * A camera view that fits a portrait screen (a phone) too: the camera moves back so the subject fits the width, and
 * looks a little lower so the subject is above the card at the bottom of the page.
 */
function portraitView(name: string, position: Vector3, target: Vector3) {
    const aspect = viewer.canvas.clientWidth / Math.max(1, viewer.canvas.clientHeight)
    if (aspect < 1) {
        const k = Math.min(2.2, 1.15 / aspect)
        const offset = position.clone().sub(target)
        target = target.clone()
        target.y -= offset.length() * 0.12 * (k - 1)
        position = offset.multiplyScalar(k).add(target)
    }
    return new CameraView(name, position, target)
}

_testStart()
init().finally(_testFinish)
