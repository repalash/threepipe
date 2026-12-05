import {
    _testFinish,
    _testStart,
    BufferGeometry,
    Color,
    DepthBufferPlugin,
    DirectionalLight2,
    estimatePointSize,
    Float32BufferAttribute,
    GBufferPlugin,
    LoadingScreenPlugin,
    Mesh,
    NormalBufferPlugin,
    PhysicalMaterial,
    PlaneGeometry,
    Points,
    PointsMaterial2,
    RenderTargetPreviewPlugin,
    ThreeViewer,
    TorusKnotGeometry,
    SphereGeometry,
    ViewOverrideMaterialType,
    ViewOverridesPlugin,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {createExampleCard} from '../examples-utils/example-card.js'

async function init() {

    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        renderScale: 'auto',
        msaa: true,
        plugins: [LoadingScreenPlugin],
    })
    const views = viewer.addPluginSync(ViewOverridesPlugin)
    const depthBuffer = viewer.addPluginSync(DepthBufferPlugin)
    const normalBuffer = viewer.addPluginSync(NormalBufferPlugin)
    const gbuffer = viewer.addPluginSync(GBufferPlugin)
    viewer.scene.setBackgroundColor('#15161a')
    const camera = viewer.scene.mainCamera
    camera.position.set(0, 3.2, 7.5)
    camera.target.set(0, 0, 0)
    camera.setDirty()

    // two clouds in world units: points on a torus knot (coloured along it) and a sphere of round points with normals
    const knot = viewer.scene.addObject(new Points(knotCloud(), new PointsMaterial2({vertexColors: true})))
    const knotMaterial = knot.material as PointsMaterial2
    knotMaterial.size = estimatePointSize(knot.geometry)
    knot.position.set(-1.6, 0.2, 0)
    const sphereGeometry = new SphereGeometry(1, 64, 32)
    const sphere = viewer.scene.addObject(new Points(sphereGeometry, new PointsMaterial2({color: '#ffb35c', size: 0.07})))
    sphere.position.set(1.8, 0.1, 0)
    const clouds = [knot, sphere]

    // a ground for the shadows, and a light that casts them
    const ground = viewer.scene.addObject(new Mesh(new PlaneGeometry(12, 7), new PhysicalMaterial({color: '#a7acb4', roughness: 1})))
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -1.5
    ground.castShadow = false
    ground.receiveShadow = true
    const light = new DirectionalLight2('#ffffff', 3)
    light.position.set(2, 7, 3)
    light.lookAt(0, 0, 0) // the light points at its target, a child at (0, 0, -1)
    light.castShadow = true
    light.shadow.mapSize.set(2048, 2048)
    light.shadow.bias = -0.0005
    const shadowCamera = light.shadow.camera
    Object.assign(shadowCamera, {left: -6, right: 6, top: 4, bottom: -4, near: 0.5, far: 20})
    shadowCamera.updateProjectionMatrix()
    viewer.scene.addObject(light)
    viewer.scene.environmentIntensity = 0.3

    const view = {mode: 'color' as 'color' | ViewOverrideMaterialType | 'depthBuffer' | 'normalBuffer'}
    const settings = {
        get view() {return view.mode},
        set view(v: typeof view.mode) {
            view.mode = v
            views.setMaterial(v === 'color' || v === 'depthBuffer' || v === 'normalBuffer' ? null : v)
            const screenPass = viewer.renderManager.screenPass
            const target = v === 'depthBuffer' ? depthBuffer.target : v === 'normalBuffer' ? normalBuffer.target : undefined
            screenPass.overrideReadBuffer = target ? {texture: target.texture} : null
            viewer.setDirty()
        },
        get shadows() {return clouds[0].castShadow},
        set shadows(v: boolean) {clouds.forEach(c => {c.castShadow = v; c.setDirty?.()})},
        get size() {return knotMaterial.size / estimatePointSize(knot.geometry)},
        set size(v: number) {
            knotMaterial.size = estimatePointSize(knot.geometry) * v
            ;(sphere.material as PointsMaterial2).size = 0.07 * v
            clouds.forEach(c => (c.material as PointsMaterial2).setDirty())
        },
        get shape() {return knotMaterial.shape},
        set shape(v: 'circle' | 'square') {clouds.forEach(c => {(c.material as PointsMaterial2).shape = v; (c.material as PointsMaterial2).setDirty()})},
    }
    settings.shadows = true

    createExampleCard(viewer, {
        description: [
            'Point clouds keep their size and shape where other materials draw them: the debug views (ViewOverridesPlugin), the GBuffer, the depth and normal buffers (the previews at the bottom), and the shadow maps. three.js\' own materials draw them 1 px big there.',
            'Pick a view, change the size and the shape, and turn the shadows on and off. The sphere has normals; the knot has none, so its points face the camera in the normal views.',
        ],
        actions: [
            {type: 'dropdown', label: 'View', icon: 'eye', property: [settings, 'view'], children: [
                {label: 'Colour', value: 'color'}, {label: 'Depth', value: 'depth'}, {label: 'Normal', value: 'normal'},
                {label: 'World normal', value: 'normalWorld'}, {label: 'Material ID', value: 'materialId'}, {label: 'UV', value: 'uv'},
                {label: 'Unlit', value: 'unlit'}, {label: 'Depth buffer', value: 'depthBuffer'}, {label: 'Normal buffer', value: 'normalBuffer'},
            ]},
            {type: 'checkbox', label: 'Shadows', icon: 'sun', property: [settings, 'shadows']},
            {type: 'slider', label: 'Point size ×', property: [settings, 'size'], bounds: [0.25, 4], stepSize: 0.05},
            {type: 'dropdown', label: 'Shape', icon: 'shapes', property: [settings, 'shape'], children: ['circle', 'square'].map(label => ({label}))},
        ],
    })

    // the buffers, always on screen, as in the fat-lines example: the points are in each at their size and shape
    const previews = viewer.addPluginSync(RenderTargetPreviewPlugin)
    previews.addTarget(() => gbuffer.target, 'normalDepth')
    previews.addTarget(() => ({texture: depthBuffer.texture}), 'depthTexture')
    previews.addTarget(() => ({texture: normalBuffer.texture}), 'normalBuffer')

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true))
    ui.setupPluginUi(ViewOverridesPlugin)
    ui.appendChild(knotMaterial.uiConfig)

}

/** Points on the surface of a torus knot (its vertices), with a colour that changes along the knot */
function knotCloud() {
    const knot = new TorusKnotGeometry(1, 0.32, 300, 40)
    const position = knot.getAttribute('position')
    const colors: number[] = []
    const color = new Color()
    for (let i = 0; i < position.count; i++) {
        color.setHSL(Math.floor(i / 41) / 300, 0.75, 0.6)
        colors.push(color.r, color.g, color.b)
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', position)
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
    knot.dispose()
    return geometry
}

_testStart()
init().finally(_testFinish)
