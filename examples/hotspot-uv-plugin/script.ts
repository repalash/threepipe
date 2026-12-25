import {
    _testFinish,
    _testStart,
    BoxGeometry,
    BufferGeometry,
    DirectionalLight2,
    CanvasTexture,
    ExtrudeGeometry,
    HotspotLayout,
    isTilingRow,
    hotspotGuideSVG,
    hotspotLayoutPresets,
    HotspotUVPlugin,
    IGeometry,
    LatheGeometry,
    LoadingScreenPlugin,
    Mesh2,
    PhysicalMaterial,
    PickingPlugin,
    RepeatWrapping,
    Shape,
    SRGBColorSpace,
    ThreeViewer,
    UndoManagerPlugin,
    Vector2,
    Vector3,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {createExampleCard} from '../examples-utils/example-card.js'

// The atlas is drawn in code from a hotspot layout, a texture of 1024 x 1024
const SIZE = 1024

async function init() {

    const viewer = new ThreeViewer({
        renderScale: 'auto',
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        plugins: [PickingPlugin, UndoManagerPlugin, LoadingScreenPlugin],
    })
    const hotspot = viewer.addPluginSync(HotspotUVPlugin)

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
    viewer.scene.setBackgroundColor('#30343b')
    const sun = new DirectionalLight2(0xffffff, 2.5)
    sun.position.set(-4, 8, 6)
    viewer.scene.addObject(sun)

    // One material for every mesh: the atlas maps, and the layout of the atlas (a ready made one of the plugin)
    const material = new PhysicalMaterial({name: 'Concrete hotspot', roughness: 1, metalness: 0})
    const state = {preset: 'trims-and-panels', labels: false}
    let maps: ReturnType<typeof createConcreteAtlas> | undefined
    let labels: CanvasTexture | undefined
    const showMaps = () => {
        material.map = state.labels ? labels! : maps!.color
        material.normalMap = state.labels ? null : maps!.normal
        material.roughnessMap = maps!.roughness
        material.setDirty()
    }
    async function useLayout(name: string) {
        state.preset = hotspot.preset = name
        const layout = hotspot.getPreset(name)
        const old = [maps?.color, maps?.normal, maps?.roughness, labels]
        maps = createConcreteAtlas(layout)
        labels = await createLabelAtlas(layout)
        showMaps()
        old.forEach(t => t?.dispose())
        hotspot.setLayout(material, layout)
        hotspot.applyAll()
    }

    // Blockout geometry, with UVs of no use for the atlas
    const add = (geometry: BufferGeometry, x: number, y: number, z: number, rotation = new Vector3()) => {
        const mesh = new Mesh2(geometry as IGeometry, material) // Mesh2 upgrades a three.js geometry to an IGeometry
        mesh.position.set(x, y, z)
        mesh.rotation.set(rotation.x, rotation.y, rotation.z)
        mesh.castShadow = mesh.receiveShadow = true
        viewer.scene.addObject(mesh)
        return mesh
    }
    // floor plates
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) add(new BoxGeometry(1.96, 0.3, 1.96), (i - 1.5) * 2, -0.15, (j - 1) * 2)
    // a frame: two posts, a beam and a sill
    add(new BoxGeometry(0.6, 3, 0.6), -3.2, 1.5, -1.2)
    add(new BoxGeometry(0.6, 3, 0.6), -0.2, 1.5, -1.2)
    add(new BoxGeometry(2.4, 1.4, 0.3), -1.7, 2.1, -1.2)
    add(new BoxGeometry(2.4, 0.4, 0.5), -1.7, 0.2, -1.2)
    // a leaning slab
    add(new BoxGeometry(1.2, 3, 0.5), 1.4, 1.3, -1.4, new Vector3(0, 0.3, -0.25))
    // steps
    for (let k = 0; k < 3; k++) add(new BoxGeometry(2, 0.3, 1.2 - k * 0.4), 2.6, 0.15 + k * 0.3, 1.6 - k * 0.2)
    // a chamfered ring (16 facets: each facet and bevel gets its own panel)
    const profile = [[1.0, 0], [1.45, 0], [1.5, 0.05], [1.5, 0.35], [1.45, 0.4], [1.05, 0.4], [1.0, 0.35], [1.0, 0]].map(([x, y]) => new Vector2(x, y))
    add(new LatheGeometry(profile, 16), -1.2, 0, 1.6)
    // a chamfered pillar
    const square = new Shape().moveTo(-0.3, -0.3).lineTo(0.3, -0.3).lineTo(0.3, 0.3).lineTo(-0.3, 0.3).closePath()
    add(new ExtrudeGeometry(square, {depth: 2.2, bevelEnabled: true, bevelSegments: 1, bevelSize: 0.06, bevelThickness: 0.06}), 3.4, 0.06, -1.6, new Vector3(-Math.PI / 2, 0, 0))

    await useLayout(state.preset)

    const camera = viewer.scene.mainCamera
    camera.position.set(-5.5, 4.2, 8.5)
    camera.target = new Vector3(0, 0.8, 0)
    camera.setDirty?.()

    createExampleCard(viewer, {
        description: [
            'Hotspot UV mapping: every flat face of the blockout is mapped to the panel of the atlas that matches its shape and size, so each one gets chamfered, worn edges. No unwrapping and no unique textures.',
            'Shuffle picks other panels among equal ones. "Show rectangles" shows which panel each face got. Layout switches between the ready made layouts of the plugin; Download guide gives its guide image, to paint over or to give to an image model, and Download layout its JSON. The panel on the right has the settings, and applies to the selected object.',
        ],
        actions: [
            {type: 'button', label: 'Shuffle', icon: 'refresh-cw', value: () => {
                hotspot.seed++
                hotspot.applyAll()
            }},
            {type: 'checkbox', label: 'Random rotation', icon: 'rotate-cw', property: [hotspot, 'randomRotation'], onChange: () => hotspot.applyAll()},
            {type: 'checkbox', label: 'Show rectangles', icon: 'grid-3x3', property: [state, 'labels'], onChange: showMaps},
            {type: 'dropdown', label: 'Layout', property: [state, 'preset'], children: Object.keys(hotspotLayoutPresets).map(label => ({label, value: label})), onChange: () => useLayout(state.preset)},
            {type: 'button', label: 'Download guide', icon: 'image', value: () => hotspot.downloadGuide()},
            {type: 'button', label: 'Download layout', icon: 'layers', value: () => hotspot.downloadLayout()},
        ],
    })

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin())
    ui.setupPluginUi(HotspotUVPlugin)
    ui.setupPluginUi(PickingPlugin)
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

/** Smooth value noise of a grid of `cells` cells over the texture */
function valueNoise(cells: number, rand: () => number) {
    const values = new Float32Array((cells + 1) * (cells + 1)).map(() => rand())
    return (x: number, y: number) => {
        const fx = x * cells, fy = y * cells
        const ix = Math.min(Math.floor(fx), cells - 1), iy = Math.min(Math.floor(fy), cells - 1)
        const tx = fx - ix, ty = fy - iy
        const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty)
        const at = (i: number, j: number) => values[j * (cells + 1) + i % cells] // repeats along x, for the tiling rows
        const top = at(ix, iy) * (1 - sx) + at(ix + 1, iy) * sx
        const bottom = at(ix, iy + 1) * (1 - sx) + at(ix + 1, iy + 1) * sx
        return top * (1 - sy) + bottom * sy
    }
}

/**
 * A concrete atlas drawn from a height field: every rectangle is a panel, lower towards its edges (a chamfer), with
 * noise, chips on the edges and tie holes. Color, roughness and normal map come from the same height.
 */
function createConcreteAtlas(layout: HotspotLayout) {
    const rand = random(7)
    const noises = [valueNoise(8, rand), valueNoise(32, rand), valueNoise(128, rand)]
    const chips = valueNoise(64, rand)
    const height = new Float32Array(SIZE * SIZE)
    const tone = new Float32Array(SIZE * SIZE)
    const worldSize = typeof layout.worldSize === 'number' ? layout.worldSize : layout.worldSize?.[0] ?? 1
    const pixelsPerMeter = SIZE / worldSize
    const bevel = 0.04 * pixelsPerMeter // a 4 cm chamfer
    const holeSpacing = 0.6 * pixelsPerMeter, holeRadius = 0.028 * pixelsPerMeter

    for (const r of layout.rects) {
        const x0 = Math.round(r.x * SIZE), y0 = Math.round(r.y * SIZE)
        const x1 = Math.round((r.x + r.w) * SIZE), y1 = Math.round((r.y + r.h) * SIZE)
        const panelTone = 0.9 + rand() * 0.2
        const row = isTilingRow(r) // a trim: it repeats along x, so no edges at its ends
        // tie holes in a grid of about 0.6 m, on panels at least 0.4 m wide
        const holesX = Math.max(1, Math.round((x1 - x0) / holeSpacing)), holesY = Math.max(1, Math.round((y1 - y0) / holeSpacing))
        const holes: [number, number][] = []
        if (Math.min(x1 - x0, y1 - y0) > holeSpacing * 2 / 3) {
            for (let i = 0; i < holesX; i++) for (let j = 0; j < holesY; j++) {
                holes.push([x0 + (i + 0.5) * (x1 - x0) / holesX, y0 + (j + 0.5) * (y1 - y0) / holesY])
            }
        }
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
            const u = x / SIZE, v = y / SIZE
            const edge = row ? Math.min(y - y0, y1 - 1 - y) : Math.min(x - x0, x1 - 1 - x, y - y0, y1 - 1 - y)
            // chips: the bevel is deeper where the noise is high
            const chipDepth = Math.max(0, chips(u, v) - 0.55) * 2.2
            const bevelWidth = bevel * (1 + chipDepth * 1.5)
            let h = edge < bevelWidth ? edge / bevelWidth : 1
            h -= chipDepth * 0.15 * (edge < bevelWidth * 1.6 ? 1 : 0)
            const n = noises[0](u, v) * 0.5 + noises[1](u, v) * 0.3 + noises[2](u, v) * 0.2
            h += (n - 0.5) * 0.06
            for (const [hx, hy] of holes) {
                const d = Math.hypot(x - hx, y - hy)
                if (d < holeRadius) h -= (1 - d / holeRadius) * 0.5
            }
            if (edge < 1) h = 0 // the seam between panels
            const i = y * SIZE + x
            height[i] = h
            tone[i] = panelTone * (0.82 + n * 0.3) * (edge < bevelWidth ? 0.9 + 0.1 * edge / bevelWidth : 1)
        }
    }

    const canvas = (draw: (data: Uint8ClampedArray) => void) => {
        const c = document.createElement('canvas')
        c.width = c.height = SIZE
        const ctx = c.getContext('2d')!
        const image = ctx.createImageData(SIZE, SIZE)
        draw(image.data)
        ctx.putImageData(image, 0, 0)
        return c
    }
    const at = (x: number, y: number) => height[Math.min(SIZE - 1, Math.max(0, y)) * SIZE + (x + SIZE) % SIZE] // x wraps, as the rows repeat

    const color = new CanvasTexture(canvas(data => {
        for (let i = 0; i < SIZE * SIZE; i++) {
            const g = Math.min(1, tone[i] * (0.55 + 0.45 * Math.min(1, Math.max(0, height[i]))))
            data[i * 4] = g * 182; data[i * 4 + 1] = g * 178; data[i * 4 + 2] = g * 170; data[i * 4 + 3] = 255
        }
    }))
    color.colorSpace = SRGBColorSpace
    // roughness in green (as three.js reads it), smoother on the worn edges
    const roughness = new CanvasTexture(canvas(data => {
        for (let i = 0; i < SIZE * SIZE; i++) {
            const r = Math.min(1, 0.7 + 0.25 * Math.min(1, Math.max(0, height[i])))
            data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = r * 255; data[i * 4 + 3] = 255
        }
    }))
    // tangent space normals, +y up in the texture (image y goes down)
    const strength = 3
    const normal = new CanvasTexture(canvas(data => {
        for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
            const nx = -(at(x + 1, y) - at(x - 1, y)) * strength
            const ny = (at(x, y + 1) - at(x, y - 1)) * strength
            const len = Math.hypot(nx, ny, 1)
            const i = (y * SIZE + x) * 4
            data[i] = (nx / len * 0.5 + 0.5) * 255; data[i + 1] = (ny / len * 0.5 + 0.5) * 255; data[i + 2] = (1 / len * 0.5 + 0.5) * 255; data[i + 3] = 255
        }
    }))
    for (const t of [color, roughness, normal]) {
        t.anisotropy = 8
        t.wrapS = RepeatWrapping // drawn to repeat along x, for the tiling rows
    }
    return {color, roughness, normal}
}

/** The rectangles of the layout, each in its own color with its name and an arrow to its top (the guide image of the plugin, with labels) */
async function createLabelAtlas(layout: HotspotLayout) {
    const image = new Image()
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(hotspotGuideSVG(layout, {
        size: SIZE, lineWidth: 4, labels: true, line: '#222', fill: (_, i) => `hsl(${i * 137.5 % 360}, 55%, 60%)`,
    }))
    await image.decode()
    const c = document.createElement('canvas')
    c.width = c.height = SIZE
    c.getContext('2d')!.drawImage(image, 0, 0)
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    t.anisotropy = 8
    t.wrapS = RepeatWrapping // the tiling rows repeat along u (the plugin sets it on the maps the material has when applied)
    return t
}

_testStart()
init().finally(_testFinish)
