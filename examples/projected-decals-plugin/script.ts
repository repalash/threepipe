import {
    _testFinish,
    _testStart,
    BoxGeometry,
    BufferGeometry,
    CanvasTexture,
    CylinderGeometry,
    DirectionalLight2,
    HotspotLayout,
    IGeometry,
    IObject3D,
    LoadingScreenPlugin,
    Mesh2,
    Object3DWidgetsPlugin,
    PhysicalMaterial,
    PickingPlugin,
    ProjectedDecalsPlugin,
    ScreenSpaceDecalsPlugin,
    UnlitMaterial,
    SphereGeometry,
    SRGBColorSpace,
    ThreeViewer,
    TorusKnotGeometry,
    TransformControlsPlugin,
    UndoManagerPlugin,
    Vector3,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {createExampleCard} from '../examples-utils/example-card.js'

const SIZE = 1024

// The decal atlas: stamps, each in its rectangle (0–1 from the top left of the image)
const layout: HotspotLayout = {
    rects: [
        {name: 'splat', x: 0, y: 0, w: 0.5, h: 0.5},
        {name: 'target', x: 0.5, y: 0, w: 0.5, h: 0.5},
        {name: 'hazard', x: 0, y: 0.5, w: 1, h: 0.25},
        {name: 'number', x: 0, y: 0.75, w: 0.25, h: 0.25},
        {name: 'arrow', x: 0.25, y: 0.75, w: 0.25, h: 0.25},
        {name: 'label', x: 0.5, y: 0.75, w: 0.5, h: 0.25},
    ],
}

async function init() {

    const viewer = new ThreeViewer({
        renderScale: 'auto',
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        plugins: [PickingPlugin, UndoManagerPlugin, TransformControlsPlugin, Object3DWidgetsPlugin, new LoadingScreenPlugin({preset: 'Sticker'})],
    })
    viewer.scene.setBackgroundColor('#2d3038') // first, the loading screen has it too
    const decals = viewer.addPluginSync(ProjectedDecalsPlugin)
    viewer.addPluginSync(ScreenSpaceDecalsPlugin) // draws the projectors in screen mode over the lit image
    decals.setAtlas(createAtlas(), layout)

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    const sun = new DirectionalLight2(0xffffff, 2)
    sun.position.set(-3, 6, 4)
    viewer.scene.addObject(sun)

    // Objects with their own materials: the decals are drawn in them, no decal geometry
    const add = (geometry: BufferGeometry, color: string, x: number, y: number, z: number, roughness = 0.5) => {
        const mesh = new Mesh2(geometry as IGeometry, new PhysicalMaterial({color, roughness, metalness: 0})) // Mesh2 upgrades a three.js geometry to an IGeometry
        mesh.position.set(x, y, z)
        viewer.scene.addObject(mesh)
        return mesh
    }
    add(new BoxGeometry(8, 0.2, 6), '#9aa0a8', 0, -0.1, 0, 0.8)
    add(new SphereGeometry(0.7, 48, 24), '#d8d2c4', 0.9, 0.7, 0.6, 0.35)
    add(new BoxGeometry(1.6, 1.2, 1.2), '#7d8fa3', -1.9, 0.6, -0.8)
    add(new CylinderGeometry(0.6, 0.6, 1.6, 48), '#b48a6a', 2.4, 0.8, -1.4)
    add(new TorusKnotGeometry(0.4, 0.14, 160, 24), '#6f8f6f', -0.6, 0.9, -1.7, 0.3)
    // an unlit box: the material extension does not reach it, a screen space decal does
    const unlit = new Mesh2(new BoxGeometry(1, 0.8, 1) as BufferGeometry as IGeometry, new UnlitMaterial({color: '#e9c46a'}))
    unlit.position.set(2.6, 0.4, 1.4)
    viewer.scene.addObject(unlit)

    // Projectors: a box each, its +z out of the surface
    const at = (rect: string, point: Vector3, normal: Vector3, size: number, rotation = 0) =>
        decals.addProjector(point, normal, {rect: layout.rects.findIndex(r => r.name === rect), size, rotation, trackUndo: false})
    const splat = at('splat', new Vector3(0.6, 0.3, 0.4), new Vector3(0, 1, 0), 2.6, 0.4) // over the floor and the sphere
    at('hazard', new Vector3(-1.9, 0.75, -0.2), new Vector3(0, 0, 1), 1.5)
    at('number', new Vector3(2.4, 0.9, -0.8), new Vector3(0, 0, 1), 0.7)
    at('target', new Vector3(-0.6, 0.9, -1.3), new Vector3(0, 0, 1), 0.9)
    at('arrow', new Vector3(-2.6, 0, 1.6), new Vector3(0, 1, 0), 1.2, -Math.PI / 2)
    at('label', new Vector3(-1.9, 1.2, -0.8), new Vector3(0, 1, 0), 1.4)
    // screen space: a stain multiplied over the unlit box and the floor around it
    decals.addProjector(new Vector3(2.6, 0.8, 1.4), new Vector3(0, 1, 0), {rect: layout.rects.findIndex(r => r.name === 'splat'), size: 2, screen: true, blend: 'multiply', trackUndo: false})
    decals.decalRect = layout.rects.findIndex(r => r.name === 'target')

    const camera = viewer.scene.mainCamera
    camera.position.set(-3.6, 4.2, 6.2)
    camera.target = new Vector3(0, 0.4, -0.3)
    camera.setDirty?.()

    // Move: the splat slides over the sphere and the floor, nothing is rebuilt
    const state = {
        move: false,
        get screenSplat() { return !!splat.userData.projectedDecal.screen },
        set screenSplat(v: boolean) { // the same projector in the materials (lit) or over the image (not lit)
            splat.userData.projectedDecal.screen = v
            viewer.setDirty()
        },
    }
    const start = splat.position.clone()
    viewer.addEventListener('preFrame', () => {
        if (!state.move) return
        const t = performance.now() / 1000
        splat.position.set(start.x + Math.sin(t * 0.8) * 1.2, start.y, start.z + Math.cos(t * 0.6) * 0.8)
        splat.setDirty?.()
    })
    const widgets = viewer.getPlugin(Object3DWidgetsPlugin)!

    createExampleCard(viewer, {
        description: [
            'Projected decals: each orange box is a projector, and every material inside it shows a stamp of the atlas, mixed into its color before the lighting. One projector covers the floor and the sphere at once; no decal geometry is made.',
            'Click a box to select it and move, turn or scale it with the gizmo: the decal follows for free. Place projectors adds one where you click.',
            'Screen space decals (ScreenSpaceDecalsPlugin) are drawn over the lit image from the G-buffer: they reach any surface, like the unlit yellow box with its stain, but are not lit. "Splat in screen space" switches the red splat to compare.',
        ],
        actions: [
            {type: 'checkbox', label: 'Place projectors (click)', icon: 'sparkles', property: [decals, 'placing']},
            {type: 'dropdown', label: 'Decal', property: [decals, 'decalRect'], children: layout.rects.map((r, i) => ({label: r.name!, value: i}))},
            {type: 'checkbox', label: 'Move the splat', icon: 'refresh-cw', property: [state, 'move']},
            {type: 'checkbox', label: 'Splat in screen space', icon: 'layers', property: [state, 'screenSplat']},
            {type: 'checkbox', label: 'Show boxes', icon: 'box', property: [widgets, 'enabled']},
            {type: 'checkbox', label: 'Decals', icon: 'image', property: [decals, 'enabled']},
        ],
    })

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin())
    ui.setupPluginUi(ProjectedDecalsPlugin)
    ui.setupPluginUi(TransformControlsPlugin)
    ui.setupPluginUi(PickingPlugin)
    return splat as IObject3D
}

/** Seeded random numbers, so the texture is the same every time */
function random(seed: number) {
    return () => {
        seed = seed + 0x6D2B79F5 >>> 0
        let t = Math.imul(seed ^ seed >>> 15, seed | 1)
        t ^= t + Math.imul(t ^ t >>> 7, t | 61)
        return ((t ^ t >>> 14) >>> 0) / 4294967296
    }
}

/** The atlas, drawn: transparent, a stamp in each rectangle of the layout */
function createAtlas() {
    const c = document.createElement('canvas')
    c.width = c.height = SIZE
    const ctx = c.getContext('2d')!
    const rand = random(5)
    const draw = (name: string, fn: (x: number, y: number, w: number, h: number) => void) => {
        const r = layout.rects.find(q => q.name === name)!
        ctx.save()
        ctx.beginPath()
        ctx.rect(r.x * SIZE, r.y * SIZE, r.w * SIZE, r.h * SIZE)
        ctx.clip()
        fn(r.x * SIZE, r.y * SIZE, r.w * SIZE, r.h * SIZE)
        ctx.restore()
    }
    draw('splat', (x, y, w, h) => {
        const cx = x + w / 2, cy = y + h / 2
        ctx.fillStyle = 'rgba(120, 20, 30, 0.9)'
        ctx.beginPath()
        for (let k = 0; k <= 48; k++) {
            const a = k / 48 * Math.PI * 2, radius = w * (0.22 + rand() * 0.12)
            ctx.lineTo(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius)
        }
        ctx.fill()
        for (let k = 0; k < 30; k++) {
            const a = rand() * Math.PI * 2, d = w * (0.3 + rand() * 0.17)
            ctx.beginPath()
            ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 3 + rand() * 9, 0, Math.PI * 2)
            ctx.fill()
        }
    })
    draw('target', (x, y, w, h) => {
        const cx = x + w / 2, cy = y + h / 2
        ;['#e8e4da', '#c8342c', '#e8e4da', '#c8342c', '#e8e4da'].forEach((color, k) => {
            ctx.fillStyle = color
            ctx.beginPath()
            ctx.arc(cx, cy, w * 0.45 * (1 - k * 0.19), 0, Math.PI * 2)
            ctx.fill()
        })
    })
    draw('hazard', (x, y, w, h) => {
        ctx.fillStyle = '#e8b620'
        ctx.fillRect(x, y + 12, w, h - 24)
        ctx.fillStyle = '#1c1c1c'
        for (let sx = x - h; sx < x + w; sx += 96) {
            ctx.beginPath()
            ctx.moveTo(sx, y + h - 12)
            ctx.lineTo(sx + 48, y + h - 12)
            ctx.lineTo(sx + 48 + h - 24, y + 12)
            ctx.lineTo(sx + h - 24, y + 12)
            ctx.fill()
        }
    })
    draw('number', (x, y, w, h) => {
        ctx.fillStyle = 'rgba(245, 242, 232, 0.95)'
        ctx.font = `bold ${h * 0.75}px sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText('42', x + w / 2, y + h / 2)
    })
    draw('arrow', (x, y, w, h) => {
        ctx.fillStyle = 'rgba(245, 242, 232, 0.95)'
        const cx = x + w / 2, s = w * 0.4
        ctx.beginPath()
        ctx.moveTo(cx, y + h * 0.1)
        ctx.lineTo(cx + s, y + h * 0.5)
        ctx.lineTo(cx + s * 0.4, y + h * 0.5)
        ctx.lineTo(cx + s * 0.4, y + h * 0.9)
        ctx.lineTo(cx - s * 0.4, y + h * 0.9)
        ctx.lineTo(cx - s * 0.4, y + h * 0.5)
        ctx.lineTo(cx - s, y + h * 0.5)
        ctx.fill()
    })
    draw('label', (x, y, w, h) => {
        ctx.fillStyle = 'rgba(20, 22, 26, 0.85)'
        ctx.fillRect(x + 16, y + 16, w - 32, h - 32)
        ctx.fillStyle = '#f2efe6'
        ctx.font = `bold ${h * 0.32}px sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText('threepipe', x + w / 2, y + h / 2)
    })
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    t.anisotropy = 8
    return t
}

_testStart()
init().finally(_testFinish)
