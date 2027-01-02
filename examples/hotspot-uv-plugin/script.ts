import {
    _testFinish,
    _testStart,
    BoxGeometry,
    BufferGeometry,
    DecalsPlugin,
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
        plugins: [PickingPlugin, UndoManagerPlugin, new LoadingScreenPlugin({preset: 'Enamel pin'})],
    })
    viewer.scene.setBackgroundColor('#30343b') // first, the loading screen has it too
    const hotspot = viewer.addPluginSync(HotspotUVPlugin)
    const decals = viewer.addPluginSync(DecalsPlugin)

    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr')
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
    const props: Mesh2[] = [] // everything but the floor plates: these get edge decals
    const add = (geometry: BufferGeometry, x: number, y: number, z: number, rotation = new Vector3(), prop = true) => {
        const mesh = new Mesh2(geometry as IGeometry, material) // Mesh2 upgrades a three.js geometry to an IGeometry
        mesh.position.set(x, y, z)
        mesh.rotation.set(rotation.x, rotation.y, rotation.z)
        mesh.castShadow = mesh.receiveShadow = true
        viewer.scene.addObject(mesh)
        if (prop) props.push(mesh)
        return mesh
    }
    // floor plates
    const plates: Mesh2[] = []
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) plates.push(add(new BoxGeometry(1.96, 0.3, 1.96), (i - 1.5) * 2, -0.15, (j - 1) * 2, undefined, false))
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

    // Decals: a drawn atlas with rows for edge decals (leaks under the top edges, dirt at the bottom) and stamps to place
    decals.material = decals.createMaterial(createDecalAtlas(), decalLayout)
    const edgeDecals: Record<'leaks' | 'grime', Mesh2[]> = {leaks: [], grime: []}
    const decalState = {
        get leaks() { return edgeDecals.leaks.length > 0 },
        set leaks(v: boolean) { setEdgeDecals('leaks', v) },
        get grime() { return edgeDecals.grime.length > 0 },
        set grime(v: boolean) { setEdgeDecals('grime', v) },
    }
    function setEdgeDecals(kind: 'leaks' | 'grime', on: boolean) {
        edgeDecals[kind].forEach(d => d.removeFromParent())
        edgeDecals[kind] = []
        if (on) for (const mesh of props) {
            edgeDecals[kind].push(...decals.addEdgeDecals(mesh, kind === 'leaks' ?
                {edge: 'top', row: 0, height: 0.9, trackUndo: false} :
                {edge: 'bottom', row: 1, height: 0.5, trackUndo: false}))
        }
        viewer.setDirty()
    }
    decalState.leaks = true
    decalState.grime = true
    // a few stamps, as a click with Place decals would put them
    const stamp = (target: Mesh2, point: Vector3, normal: Vector3, rect: string, size: number, rotation = 0) =>
        decals.placeDecal(target, point, normal, {rect: decalLayout.rects.findIndex(r => r.name === rect), size, rotation, trackUndo: false})
    stamp(props[2], new Vector3(-1.7, 2.45, -1.04), new Vector3(0, 0, 1), 'hazard', 2.2)
    stamp(props[1], new Vector3(-0.2, 1.1, -0.89), new Vector3(0, 0, 1), 'stencil', 0.5)
    const plateAt = (x: number, z: number) => plates.find(p => Math.abs(p.position.x - x) < 0.98 && Math.abs(p.position.z - z) < 0.98)!
    for (const [x, z, rect, size, rotation] of [[0.4, 0.9, 'splat', 1.2, 0.6], [2.4, -1.1, 'arrow', 0.8, Math.PI / 2], [-2.8, 1.6, 'crack', 1.4, 0]] as const) {
        stamp(plateAt(x, z), new Vector3(x, 0, z), new Vector3(0, 1, 0), rect, size, rotation)
    }
    decals.decalRect = decalLayout.rects.findIndex(r => r.name === 'splat')

    const camera = viewer.scene.mainCamera
    camera.position.set(-5.5, 4.2, 8.5)
    camera.target = new Vector3(0, 0.8, 0)
    camera.setDirty?.()

    createExampleCard(viewer, {
        description: [
            'Hotspot UV mapping: every flat face of the blockout is mapped to the panel of the atlas that matches its shape and size, so each one gets chamfered, worn edges. No unwrapping and no unique textures.',
            'Decals: Leaks and Dirt are edge decals, a band under the top edges and over the bottom of the walls laid along a row of the decal atlas around each object. Place decals puts the chosen stamp where you click.',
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
            {type: 'checkbox', label: 'Leaks', property: [decalState, 'leaks']},
            {type: 'checkbox', label: 'Dirt', property: [decalState, 'grime']},
            {type: 'checkbox', label: 'Place decals (click)', icon: 'sparkles', property: [decals, 'placing']},
            {type: 'dropdown', label: 'Decal', property: [decals, 'decalRect'], children: decalLayout.rects.map((r, i) => ({label: r.name!, value: i})).filter(o => o.value > 1)},
        ],
    })

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin())
    ui.setupPluginUi(HotspotUVPlugin)
    ui.setupPluginUi(DecalsPlugin)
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

// The decal atlas: two rows as wide as the texture (they repeat along x) for edge decals, and stamps
const decalLayout: HotspotLayout = {
    worldSize: 4,
    rects: [
        {name: 'leaks', x: 0, y: 0, w: 1, h: 1 / 8},
        {name: 'grime', x: 0, y: 1 / 8, w: 1, h: 1 / 8},
        {name: 'hazard', x: 0, y: 0.25, w: 0.5, h: 1 / 8},
        {name: 'stencil', x: 0, y: 0.375, w: 0.25, h: 0.25},
        {name: 'arrow', x: 0.25, y: 0.375, w: 0.25, h: 0.25},
        {name: 'crack', x: 0.5, y: 0.25, w: 0.25, h: 0.25},
        {name: 'splat', x: 0.75, y: 0.25, w: 0.25, h: 0.25},
    ],
}

/** The decal atlas, drawn: transparent, with leaks, dirt and stamps where the layout has them */
function createDecalAtlas() {
    const c = document.createElement('canvas')
    c.width = c.height = SIZE
    const ctx = c.getContext('2d')!
    const rand = random(11)
    const px = (name: string) => {
        const r = decalLayout.rects.find(q => q.name === name)!
        return {x: r.x * SIZE, y: r.y * SIZE, w: r.w * SIZE, h: r.h * SIZE}
    }
    // leaks: streaks hanging from the top of the row, drawn at x and x ± the width so the row repeats
    const leaks = px('leaks')
    const top = ctx.createLinearGradient(0, leaks.y, 0, leaks.y + 14)
    top.addColorStop(0, 'rgba(38, 32, 26, 0.55)')
    top.addColorStop(1, 'rgba(38, 32, 26, 0)')
    ctx.fillStyle = top
    ctx.fillRect(0, leaks.y, SIZE, 14)
    for (let k = 0; k < 90; k++) {
        const x = rand() * SIZE, w = 2 + rand() * 9, length = leaks.h * (0.25 + rand() * 0.75), a = 0.2 + rand() * 0.45
        const g = ctx.createLinearGradient(0, leaks.y, 0, leaks.y + length)
        g.addColorStop(0, `rgba(40, 33, 26, ${a})`)
        g.addColorStop(1, 'rgba(40, 33, 26, 0)')
        ctx.fillStyle = g
        for (const dx of [-SIZE, 0, SIZE]) ctx.fillRect(x + dx, leaks.y, w, length)
    }
    // grime: dirt rising from the bottom of the row, with splashes
    const grime = px('grime')
    const rise = ctx.createLinearGradient(0, grime.y + grime.h, 0, grime.y + grime.h * 0.2)
    rise.addColorStop(0, 'rgba(52, 44, 34, 0.75)')
    rise.addColorStop(1, 'rgba(52, 44, 34, 0)')
    ctx.fillStyle = rise
    ctx.fillRect(0, grime.y, SIZE, grime.h)
    for (let k = 0; k < 160; k++) {
        const x = rand() * SIZE, y = grime.y + grime.h * (0.45 + rand() * 0.55), radius = 1 + rand() * 6
        ctx.fillStyle = `rgba(48, 40, 30, ${0.15 + rand() * 0.35})`
        for (const dx of [-SIZE, 0, SIZE]) {
            ctx.beginPath()
            ctx.arc(x + dx, y, radius, 0, Math.PI * 2)
            ctx.fill()
        }
    }
    const inRect = (name: string, draw: (r: {x: number, y: number, w: number, h: number}) => void) => {
        const r = px(name)
        ctx.save()
        ctx.beginPath()
        ctx.rect(r.x, r.y, r.w, r.h)
        ctx.clip()
        draw(r)
        ctx.restore()
    }
    // hazard stripes, worn
    inRect('hazard', r => {
        ctx.fillStyle = 'rgba(232, 182, 32, 0.95)'
        ctx.fillRect(r.x, r.y + 8, r.w, r.h - 16)
        ctx.fillStyle = 'rgba(25, 25, 25, 0.95)'
        for (let x = r.x - r.h; x < r.x + r.w; x += 64) {
            ctx.beginPath()
            ctx.moveTo(x, r.y + r.h - 8)
            ctx.lineTo(x + 32, r.y + r.h - 8)
            ctx.lineTo(x + 32 + r.h - 16, r.y + 8)
            ctx.lineTo(x + r.h - 16, r.y + 8)
            ctx.fill()
        }
        ctx.globalCompositeOperation = 'destination-out'
        for (let k = 0; k < 260; k++) {
            ctx.fillStyle = `rgba(0, 0, 0, ${0.3 + rand() * 0.7})`
            ctx.beginPath()
            ctx.arc(r.x + rand() * r.w, r.y + rand() * r.h, 1 + rand() * 4, 0, Math.PI * 2)
            ctx.fill()
        }
    })
    // a stencilled number
    inRect('stencil', r => {
        ctx.fillStyle = 'rgba(236, 230, 210, 0.85)'
        ctx.font = `bold ${r.h * 0.8}px sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText('07', r.x + r.w / 2, r.y + r.h / 2)
    })
    // an arrow
    inRect('arrow', r => {
        ctx.fillStyle = 'rgba(240, 240, 235, 0.85)'
        const cx = r.x + r.w / 2, s = r.w * 0.4
        ctx.beginPath()
        ctx.moveTo(cx, r.y + r.h * 0.1)
        ctx.lineTo(cx + s, r.y + r.h * 0.5)
        ctx.lineTo(cx + s * 0.4, r.y + r.h * 0.5)
        ctx.lineTo(cx + s * 0.4, r.y + r.h * 0.9)
        ctx.lineTo(cx - s * 0.4, r.y + r.h * 0.9)
        ctx.lineTo(cx - s * 0.4, r.y + r.h * 0.5)
        ctx.lineTo(cx - s, r.y + r.h * 0.5)
        ctx.fill()
    })
    // a crack: a branching dark line
    inRect('crack', r => {
        ctx.strokeStyle = 'rgba(20, 18, 16, 0.85)'
        ctx.lineCap = 'round'
        const branch = (x: number, y: number, angle: number, length: number, width: number) => {
            if (length < 6 || width < 0.6) return
            ctx.lineWidth = width
            ctx.beginPath()
            ctx.moveTo(x, y)
            const x2 = x + Math.cos(angle) * length, y2 = y + Math.sin(angle) * length
            ctx.lineTo(x2, y2)
            ctx.stroke()
            branch(x2, y2, angle + (rand() - 0.5) * 0.9, length * 0.8, width * 0.85)
            if (rand() < 0.35) branch(x2, y2, angle + (rand() < 0.5 ? -1 : 1) * (0.5 + rand() * 0.6), length * 0.6, width * 0.6)
        }
        branch(r.x + r.w * 0.1, r.y + r.h * 0.5, -0.2, 26, 4)
    })
    // a splat of dark water
    inRect('splat', r => {
        const cx = r.x + r.w / 2, cy = r.y + r.h / 2
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r.w * 0.42)
        g.addColorStop(0, 'rgba(30, 26, 22, 0.75)')
        g.addColorStop(0.7, 'rgba(30, 26, 22, 0.45)')
        g.addColorStop(1, 'rgba(30, 26, 22, 0)')
        ctx.fillStyle = g
        ctx.beginPath()
        for (let k = 0; k <= 40; k++) {
            const a = k / 40 * Math.PI * 2, radius = r.w * (0.28 + rand() * 0.14)
            ctx.lineTo(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius)
        }
        ctx.fill()
        for (let k = 0; k < 24; k++) {
            const a = rand() * Math.PI * 2, d = r.w * (0.3 + rand() * 0.17)
            ctx.beginPath()
            ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 2 + rand() * 6, 0, Math.PI * 2)
            ctx.fill()
        }
    })
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    t.anisotropy = 8
    t.wrapS = RepeatWrapping // the rows repeat along u
    return t
}

_testStart()
init().finally(_testFinish)
