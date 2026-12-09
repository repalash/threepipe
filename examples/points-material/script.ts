import {
    _testFinish,
    _testStart,
    BufferGeometry,
    Color,
    estimatePointSize,
    Float32BufferAttribute,
    GBufferPlugin,
    IObject3D,
    LoadingScreenPlugin,
    Points,
    PointsMaterial2,
    PointsShape,
    PointsSizeMode,
    ThreeViewer,
    TorusKnotGeometry,
    Vector3,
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
    // points are drawn into the GBuffer (normal, depth) at their size and shape too
    const gbuffer = viewer.addPluginSync(GBufferPlugin)
    viewer.scene.setBackgroundColor('#17181c')
    const camera = viewer.scene.mainCamera
    // far enough back that the three clouds fit between the card and the settings panel
    camera.position.set(0, 0.4, 11)
    camera.target.set(0, 0, 0)
    camera.setDirty()

    // the same cloud three times, one for each size mode: points on the surface of a torus knot, coloured along it
    const geometry = knotCloud()
    const worldSize = estimatePointSize(geometry) // the spacing of the points: neighbours about touch
    const modes: {mode: PointsSizeMode, label: string, baseSize: () => number, points?: IObject3D}[] = [
        {mode: 'world', label: 'world · world units', baseSize: () => worldSize},
        {mode: 'pixels', label: 'pixels · 4 px', baseSize: () => 4},
        // three.js' formula leaves out the field of view: this size looks like the world one at the starting field of view
        {mode: 'attenuated', label: 'attenuated · three.js', baseSize: () => worldSize * startProjection},
    ]
    const startProjection = camera.projectionMatrix.elements[5] // 1 / tan(fov / 2)
    modes.forEach((m, i) => {
        m.points = viewer.scene.addObject(new Points(geometry, new PointsMaterial2({sizeMode: m.mode, size: m.baseSize(), vertexColors: true})))
        m.points.position.x = (i - 1) * 3
        m.points.name = m.mode
    })
    const materials = modes.map(m => m.points!.material as PointsMaterial2)

    // a label above each cloud
    const labels = modes.map(m => {
        const el = document.createElement('div')
        el.textContent = m.label
        el.style.cssText = 'position:absolute;transform:translate(-50%,-100%);font:500 13px system-ui,sans-serif;color:#e8eaed;' +
            'background:#0009;padding:3px 8px;border-radius:6px;pointer-events:none;white-space:nowrap'
        document.getElementById('canvas-container')!.appendChild(el)
        return el
    })
    const top = new Vector3()
    viewer.addEventListener('postFrame', () => {
        const rect = viewer.canvas.getBoundingClientRect()
        modes.forEach((m, i) => {
            top.set(0, 1.7, 0).applyMatrix4(m.points!.matrixWorld).project(camera)
            labels[i].style.display = top.z < 1 ? '' : 'none'
            labels[i].style.left = (top.x * 0.5 + 0.5) * rect.width + 'px'
            labels[i].style.top = (-top.y * 0.5 + 0.5) * rect.height + 'px'
        })
    })

    const settings = {
        sizeScale: 1,
        get size() {return this.sizeScale},
        set size(v: number) {
            this.sizeScale = v
            modes.forEach((m, i) => materials[i].size = m.baseSize() * v)
            materials.forEach(mat => mat.setDirty())
        },
        get shape() {return materials[0].shape},
        set shape(v: PointsShape) {materials.forEach(m => {m.shape = v; m.setDirty()})},
        get minPixelSize() {return materials[0].minPixelSize},
        set minPixelSize(v: number) {materials.forEach(m => {m.minPixelSize = v; m.setDirty()})},
        get maxPixelSize() {return materials[0].maxPixelSize},
        set maxPixelSize(v: number) {materials.forEach(m => {m.maxPixelSize = v; m.setDirty()})},
        get fov() {return camera.fov ?? 50},
        set fov(v: number) {camera.fov = v; camera.setDirty()},
        get cloudScale() {return cloudScale},
        set cloudScale(v: number) {setCloudScale(v)},
    }
    // animations: a value from 0 to 1 over some seconds, applied each frame
    let animation: {t: number, seconds: number, apply: (t: number) => void} | undefined
    const animate = (seconds: number, apply: (t: number) => void) => {animation = {t: 0, seconds, apply}}
    viewer.addEventListener('preFrame', (ev) => {
        if (!animation) return
        animation.t = Math.min(1, animation.t + (ev.deltaTime ?? 16) / 1000 / animation.seconds)
        animation.apply(animation.t)
        if (animation.t >= 1) animation = undefined
    })
    const ease = (t: number) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
    // bigger or smaller clouds, the camera where it is: world (and attenuated) sizes follow the object's scale, so the
    // points grow with their cloud and it stays a surface; pixel points stay 4 px and gaps open between them
    let cloudScale = 1
    const setCloudScale = (v: number) => {
        cloudScale = v
        modes.forEach((m, i) => {
            m.points!.scale.setScalar(v)
            m.points!.position.set((i - 1) * 3 * v, 0, 0)
            m.points!.setDirty?.()
        })
    }
    // fly close to the clouds and back: world points grow on screen, pixel points stay 4 px
    const zoom = () => {
        const start = camera.position.clone()
        animate(4, t => {
            const k = 1 - 0.8 * Math.sin(Math.PI * ease(t)) // 1 → 0.2 → 1 of the distance
            camera.position.copy(start).multiplyScalar(k)
            camera.setDirty()
        })
    }

    createExampleCard(viewer, {
        description: [
            'PointsMaterial2 in its three size modes. World: a length in world units, so points grow as you come closer and keep their size compared to the cloud (change the cloud scale); pixels: the same on screen at any distance; attenuated: three.js\' own formula, which ignores the field of view.',
            'Zoom in and out, change the field of view, and show the GBuffer: the points are in its normal and depth at their size and shape.',
        ],
        actions: [
            {type: 'dropdown', label: 'Shape', icon: 'shapes', property: [settings, 'shape'], children: ['circle', 'square'].map(label => ({label}))},
            {type: 'slider', label: 'Size ×', property: [settings, 'size'], bounds: [0.25, 4], stepSize: 0.05},
            {type: 'slider', label: 'Field of view', property: [settings, 'fov'], bounds: [15, 100], stepSize: 1},
            {type: 'folder', label: 'Size on screen (world, attenuated)', children: [
                {type: 'slider', label: 'Min pixels', property: [settings, 'minPixelSize'], bounds: [0, 20], stepSize: 0.5},
                {type: 'slider', label: 'Max pixels', property: [settings, 'maxPixelSize'], bounds: [1, 200], stepSize: 1},
            ]},
            {type: 'button', label: 'Zoom in and out', icon: 'zoom-in', value: zoom},
            {type: 'slider', label: 'Cloud scale', property: [settings, 'cloudScale'], bounds: [0.5, 2], stepSize: 0.05},
            {type: 'button', label: 'Show the GBuffer (normal and depth)', icon: 'layers', value: () => {
                const screenPass = viewer.renderManager.screenPass
                const texture = gbuffer.normalDepthTexture
                screenPass.overrideReadBuffer = screenPass.overrideReadBuffer?.texture === texture ? null : {texture}
                viewer.setDirty()
            }},
        ],
    })

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true))
    materials.forEach(m => ui.appendChild(m.uiConfig))

}

/** Points on the surface of a torus knot (its vertices), with a colour that changes along the knot */
function knotCloud() {
    const knot = new TorusKnotGeometry(1, 0.32, 360, 48)
    const position = knot.getAttribute('position')
    const colors: number[] = []
    const color = new Color()
    const tubular = 360, radial = 49 // segments along the knot, vertices around it
    for (let i = 0; i < position.count; i++) {
        const along = Math.floor(i / radial) / tubular
        color.setHSL(along, 0.75, 0.6)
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
