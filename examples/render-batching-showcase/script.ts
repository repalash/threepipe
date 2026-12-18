import {
    _testFinish, _testStart,
    Box3,
    BufferAttribute,
    CascadedShadowsPlugin,
    CircleGeometry,
    DataUtils,
    ITexture,
    RepeatWrapping,
    Color,
    DirectionalLight2,
    FogExp2,
    GBufferPlugin,
    getUrlQueryParam,
    GLTFMeshOptDecodePlugin,
    IObject3D,
    ImpostorPlugin,
    LOD,
    LoadingScreenPlugin,
    Mesh,
    Object3D,
    PerfPanelPlugin,
    PhysicalMaterial,
    PickingPlugin,
    PlaneGeometry,
    ProgressivePlugin,
    RenderBatchingPlugin,
    SSAAPlugin,
    SSAOPlugin,
    ThreeViewer,
    TonemapPlugin,
    Vector3,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {BloomPlugin, SSReflectionPlugin, TemporalAAPlugin} from '@threepipe/webgi-plugins'
import {createExampleCard} from '../examples-utils/example-card.js'

// Scenes in the manner of the engine demos of dense scanned geometry: photogrammetry scans of millions of triangles,
// placed thousands of times, cliffs scaled up into whole coastlines and canyon walls. Each scan is a three.js LOD of four
// levels made from Poly Haven's full scan (npm run assets -- scan-lods: 600k, 120k, 24k and 5k triangles, foliage
// thinned): RenderBatchingPlugin draws the copies of a level as one instanced draw per chunk, each copy at the level of
// its distance. The props do not move: their groups are static (matrixWorldStatic).
// ?scene=cove|forest|canyon (default cove), ?batching=0, ?post=0, ?density=0.01..1, ?manifest=<url>, ?shadowLevels=0..4 (impostors cast from 1),
// ?impostors=0 (no impostor level), ?impostorRadius=<m>, ?impostorFrames=<per side>, ?impostorAtlas=<px>

type SceneName = 'cove' | 'forest' | 'canyon'
const sceneNames: SceneName[] = ['cove', 'forest', 'canyon']
const sceneName: SceneName = sceneNames.find(s => s === getUrlQueryParam('scene')) ?? 'cove'
const startBatching = getUrlQueryParam('batching') !== '0'
const startPost = getUrlQueryParam('post') !== '0' && !window.TESTING
// the share of the scattered copies (rocks, plants, trees); the walls and landmarks are always placed
const density = Math.min(1, Math.max(0.01, parseFloat(getUrlQueryParam('density') ?? '') || (window.TESTING ? 0.05 : 1)))
const many = (count: number) => Math.round(count * density)
// the levels that cast shadows: the far ones (lod2, lod3) cast none, as in many games: the far cascades are drawn with
// fewer triangles (the shadow maps cost more than the scene: every cascade draws its casters)
// far copies of the scans up to this radius (as placed, scale included) as octahedral impostors (ImpostorPlugin):
// baked from lod1, in place of the levels past where the copy is smaller on the screen than a frame; the cliffs and
// canyon walls (scans scaled to tens or hundreds of metres, seen up close) keep their meshes
// (and from 2 m: the grass, moss and pebbles are gone before their impostor would show, and each impostor is about 6 MB
// of textures)
const impostorState = {
    on: getUrlQueryParam('impostors') !== '0',
    radius: parseFloat(getUrlQueryParam('impostorRadius') ?? '') || 15,
    minRadius: 2,
    // frames per side and atlas size (ImpostorPlugin defaults: 12, 1024): bigger frames switch nearer
    frames: parseInt(getUrlQueryParam('impostorFrames') ?? '', 10) || undefined,
    atlasSize: parseInt(getUrlQueryParam('impostorAtlas') ?? '', 10) || undefined,
}
const shadowParam = parseInt(getUrlQueryParam('shadowLevels') ?? '', 10)
const shadowState = {levels: isNaN(shadowParam) ? 2 : Math.min(4, Math.max(0, shadowParam))}
// the levels of the scans: their folders on threepipe cloud (assets.json, made by npm run assets -- scan-lods-publish),
// or ?manifest=<url> for another manifest (local files)
const manifestUrl = getUrlQueryParam('manifest') || new URL('./assets.json', location.href).href

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    msaa: false,
    rgbm: true,
    renderScale: 'auto',
    maxRenderScale: 1.5,
    plugins: [LoadingScreenPlugin, GLTFMeshOptDecodePlugin, GBufferPlugin, ProgressivePlugin, SSAAPlugin, PickingPlugin, CascadedShadowsPlugin, ImpostorPlugin],
})

// region helpers

const rng = (() => {
    let s = 0x2545f491
    return () => {
        s = s + 0x6d2b79f5 | 0
        let t = Math.imul(s ^ s >>> 15, 1 | s)
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
        return ((t ^ t >>> 14) >>> 0) / 4294967296
    }
})()
const rand = (a: number, b: number) => a + rng() * (b - a)
const pick = <T>(a: T[]) => a[Math.floor(rng() * a.length)]

function hash(x: number, y: number) {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
    return s - Math.floor(s)
}
function noise(x: number, y: number) {
    const ix = Math.floor(x), iy = Math.floor(y)
    const fx = x - ix, fy = y - iy
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy)
    const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1)
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
}
function fbm(x: number, y: number, octaves = 5) {
    let v = 0, amp = 0.5, f = 1
    for (let i = 0; i < octaves; i++) {
        v += amp * noise(x * f, y * f)
        f *= 2.03
        amp *= 0.5
    }
    return v
}
const smooth = (e0: number, e1: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)
}

/**
 * The direction of the brightest pixel of an equirectangular HDR sky (its sun), as three.js maps it (equirectUv:
 * u = atan2(z, x) / 2π + 0.5, v = asin(y) / π + 0.5, the image's first row at v = 1), above the horizon
 */
function brightestDirection(tex: any): Vector3 | undefined {
    const img = tex?.image
    const data = img?.data as ArrayLike<number> | undefined
    if (!data || !img.width || !img.height) return undefined
    const w = img.width as number, h = img.height as number
    const ch = Math.round(data.length / (w * h))
    const half = data instanceof Uint16Array
    const f = (i: number) => half ? DataUtils.fromHalfFloat(data[i]) : data[i]
    let best = -1, bi = 0
    // the upper half only: the sun is above the horizon
    for (let r = 0; r < h / 2; r++) for (let c = 0; c < w; c++) {
        const i = (r * w + c) * ch
        const l = 0.2126 * f(i) + 0.7152 * f(i + 1) + 0.0722 * f(i + 2)
        if (l > best) {
            best = l
            bi = r * w + c
        }
    }
    const u = (bi % w + 0.5) / w, v = 1 - (Math.floor(bi / w) + 0.5) / h
    const phi = (u - 0.5) * Math.PI * 2, theta = (v - 0.5) * Math.PI
    return new Vector3(Math.cos(theta) * Math.cos(phi), Math.sin(theta), Math.cos(theta) * Math.sin(phi))
}

// endregion

// region scans as LODs

interface AssetEntry {url: string, from: string, authors: string[], triangles: number, levels: number[]}
let manifest: Record<string, AssetEntry> = {}

/** A scan's four levels as a LOD, and its size (from its farthest level) */
interface Kit {name: string, lod: LOD, box: Box3, size: Vector3, radius: number}
const kits = new Map<string, Promise<Kit>>()
const counts = {objects: 0, triangles0: 0}

function kit(name: string): Promise<Kit> {
    let k = kits.get(name)
    if (!k) kits.set(name, k = (async() => {
        const base = manifest[name]?.url
        if (!base) throw new Error(`no folder for ${name}`)
        const levels = await Promise.all([0, 1, 2, 3].map(async l => {
            const o = (await viewer.load<IObject3D>(`${base}${name}-lod${l}.glb`, {autoScale: false, autoCenter: false}))!
            o.removeFromParent()
            return o
        }))
        const box = new Box3().setFromObject(levels[3])
        const size = box.getSize(new Vector3())
        const radius = size.length() / 2
        const lod = new LOD()
        lod.name = name
        // each level from where its triangles would be about 2 pixels on screen (their edge: the square root of the
        // surface over the triangles), and not before a few times the scan's size
        // the surface the triangles cover, at most the scan's box: foliage cards add up to many times its silhouette
        const boxArea = 2 * (size.x * size.y + size.y * size.z + size.z * size.x)
        const area = Math.min(surfaceArea(levels[3]), boxArea)
        const tris = manifest[name]?.levels ?? [600000, 120000, 24000, 5000]
        // three.js measures from the LOD's origin: plus the radius, so the nearest part of a wide scan (a cliff scaled to
        // hundreds of metres) is at that distance at least
        const distances = [0, 4, 12, 30].map((f, l) => l ? radius + Math.max(f * radius, Math.sqrt(area / tris[l]) * PIXEL_DISTANCE) : 0)
        levels.forEach((o, l) => lod.addLevel(o, distances[l], 0.1))
        // small scans (grass, moss, ferns, pebbles) cast no shadow, as in games: thousands of them in every cascade
        levels.forEach((o, l) => o.traverse(m => {
            if (!m.isMesh) return
            m.userData.shadowLevel = radius > 1.2 ? l : -1 // the copies keep it (setShadowLevels)
            m.receiveShadow = true
        }))
        setShadowLevels(lod, shadowState.levels)
        return {name, lod, box, size, radius}
    })())
    return k
}

/**
 * The LOD of a kit for copies of a scale: three.js picks a level by distance alone, so a copy scaled up keeps its
 * detail farther away. One prototype per step of scale (the steps are in the LOD batches' keys).
 */
/** The focal length of the view in pixels over the pixels a triangle may cover: fov 45° on about 1000 px, 2 px */
const PIXEL_DISTANCE = 1200 / 2

/** The surface of an object's triangles, in its own units */
function surfaceArea(o: Object3D) {
    let area = 0
    const a = new Vector3(), b = new Vector3(), c = new Vector3()
    o.updateMatrixWorld(true)
    o.traverse(m => {
        const g = (m as Mesh).geometry
        if (!(m as Mesh).isMesh || !g) return
        const pos = g.attributes.position, idx = g.index
        const n = idx ? idx.count : pos.count
        for (let i = 0; i < n; i += 3) {
            a.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(m.matrixWorld)
            b.fromBufferAttribute(pos, idx ? idx.getX(i + 1) : i + 1).applyMatrix4(m.matrixWorld)
            c.fromBufferAttribute(pos, idx ? idx.getX(i + 2) : i + 2).applyMatrix4(m.matrixWorld)
            area += b.sub(a).cross(c.sub(a)).length() / 2
        }
    })
    return area
}

/** The levels below `levels` cast shadows (the meshes of scans big enough to cast one) */
function setShadowLevels(root: Object3D, levels: number) {
    root.traverse(m => {
        const l = m.userData.shadowLevel
        if ((m as Mesh).isMesh && typeof l === 'number') m.castShadow = l >= 0 && l < levels
    })
}

/** A scan's kits: its variants (fir_tree_01_a, _b, _c from fir_tree_01), or itself */
function kitsOf(name: string): Promise<Kit[]> {
    const variants = Object.keys(manifest).filter(n => n !== name && manifest[n].from === name).sort()
    return Promise.all((variants.length ? variants : [name]).map(kit))
}

const scaled = new Map<string, LOD>()
const STEPS = [0.5, 0.7, 1, 1.4, 2, 2.8, 4, 5.6, 8, 11, 16, 22, 32]
function protoFor(k: Kit, scale: number) {
    const step = STEPS.reduce((a, b) => Math.abs(Math.log(b / scale)) < Math.abs(Math.log(a / scale)) ? b : a)
    const key = k.name + '@' + step
    let lod = scaled.get(key)
    if (!lod) {
        lod = k.lod.clone()
        lod.levels.forEach((l, i) => l.distance = k.lod.levels[i].distance * step)
        // the far copies as an impostor, for copies this size as placed: one bake per scan, shared by its steps of scale
        const r = k.radius * step
        if (impostorState.on && r >= impostorState.minRadius && r <= impostorState.radius) {
            const impostor = viewer.getPlugin(ImpostorPlugin)!.addImpostorLevel(lod, {
                source: 1, scale: step, frames: impostorState.frames,
                // big trees in 2048² (frames of 170 px: the impostor from about 100 m), the rest in 1024² (about 28 and 7 MB)
                atlasSize: impostorState.atlasSize ?? (k.radius >= 6 ? 2048 : 1024),
            })
            if (impostor) {
                // an impostor's shadow is 16 triangles: it casts whenever the scan does, so a tree keeps its shadow far
                // away (and at the switch, where the level before it may cast)
                impostor.userData.shadowLevel = k.radius > 1.2 ? 0 : -1
                setShadowLevels(lod, shadowState.levels)
            }
        }
        scaled.set(key, lod)
    }
    return lod
}

/** A copy of a scan: placed, turned about y, scaled, in a group */
function place(group: Object3D, k: Kit, x: number, y: number, z: number, rotY: number, scale: number, tilt = 0) {
    const o = protoFor(k, scale).clone()
    o.position.set(x, y, z)
    o.rotation.set(tilt * (rng() - 0.5), rotY, tilt * (rng() - 0.5))
    o.scale.setScalar(scale)
    group.add(o)
    counts.objects++
    return o
}

// endregion

// region terrain and water

/** A Poly Haven ground texture's relief (its normal map), tiled every `tile` metres: detail under the terrain's colours */
async function groundRelief(id: string, size: number, tile: number) {
    const t = (await viewer.load<ITexture>(`https://dl.polyhaven.org/file/ph-assets/Textures/jpg/2k/${id}/${id}_nor_gl_2k.jpg`))!
    t.wrapS = t.wrapT = RepeatWrapping
    t.repeat.set(size / tile, size / tile)
    t.anisotropy = 8
    t.needsUpdate = true
    return t
}

function terrain(size: number, segments: number, height: (x: number, z: number) => number, color: (x: number, y: number, z: number, slope: number, c: Color) => void, roughness = 0.95) {
    const g = new PlaneGeometry(size, size, segments, segments).rotateX(-Math.PI / 2)
    const pos = g.attributes.position
    for (let i = 0; i < pos.count; i++) pos.setY(i, height(pos.getX(i), pos.getZ(i)))
    g.computeVertexNormals()
    const nor = g.attributes.normal
    const colors = new Float32Array(pos.count * 3)
    const c = new Color()
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
        color(x, y, z, 1 - nor.getY(i), c)
        const v = (0.85 + 0.3 * fbm(x / 25, z / 25, 3)) * (0.93 + 0.14 * hash(Math.floor(x / 1.5), Math.floor(z / 1.5)))
        colors[i * 3] = c.r * v
        colors[i * 3 + 1] = c.g * v
        colors[i * 3 + 2] = c.b * v
    }
    g.setAttribute('color', new BufferAttribute(colors, 3))
    const m = new Mesh(g, new PhysicalMaterial({vertexColors: true, roughness, metalness: 0}))
    m.name = 'Terrain'
    m.userData.size = size
    m.castShadow = true
    m.receiveShadow = true
    return m
}

function water(radius: number, y: number, color: string) {
    // deep water: dark, a little rough (sky reflections without a mirror's sharpness; SSR adds the shore)
    const m = new Mesh(new CircleGeometry(radius, 128).rotateX(-Math.PI / 2), new PhysicalMaterial({color, roughness: 0.12, metalness: 0}))
    m.position.y = y
    m.name = 'Water'
    m.receiveShadow = true
    return m
}

// endregion

// region scenes

interface Built {
    groups: Object3D[]
    ground: Mesh[]
    views: Record<string, {position: number[], target: number[]}>
    /** The benchmark's path, as points */
    path: number[][]
    sky: string
    /** The ground's relief: a Poly Haven texture id and its tile in metres */
    relief: [string, number]
    /** The sun's direction; none: the brightest point of the sky */
    sun?: Vector3
    sunColor: string
    sunIntensity: number
    fog: [string, number]
    /** Shadows: how far (m) and in how many cascades; a forest's trees fill every cascade */
    shadows?: [number, number]
    exposure: number
}

/** A sheltered cove at sunset: a ring of sea cliffs (scans of 1 to 3 million triangles) around a beach, ships at anchor */
async function buildCove(): Promise<Built> {
    const R = 160 // the water inside the cove
    const open = (x: number, z: number) => smooth(0.35, 0.75, (z / Math.hypot(x, z || 1e-6) + 1) / 2) // toward +z, the sea
    const height = (x: number, z: number) => {
        const r = Math.hypot(x, z) * (0.92 + 0.16 * fbm(x / 90 + 4, z / 90 + 1, 3))
        const o = open(x, z)
        const beach = smooth(R - 25, R + 25, r) * 3.2
        const cliff = smooth(R + 35, R + 80, r) * (42 + 14 * fbm(x / 70, z / 70, 4))
        const land = -7 * (1 - smooth(R * 0.2, R - 10, r)) + beach + cliff
        return land * (1 - o) + (-9 + 2 * fbm(x / 40, z / 40, 3)) * o
    }
    const ground = terrain(1400, 300, height, (_x, y, _z, slope, c) => {
        c.set('#a8936f') // sand
        c.lerp(new Color('#8a8a6a'), smooth(6, 12, y)) // above the beach
        c.lerp(new Color('#5f7040'), smooth(30, 40, y) * (1 - smooth(0.35, 0.6, slope))) // grass on the top
        c.lerp(new Color('#6e6458'), smooth(0.35, 0.6, slope)) // rock
        c.lerp(new Color('#8d7f63'), 1 - smooth(-1, 0.5, y)) // wet sand
    })
    const sea = water(3000, 0, '#0e2f38')
    const cliffs = new Object3D(), shore = new Object3D(), cove = new Object3D(), top = new Object3D()
    cliffs.name = 'Cliffs'
    shore.name = 'Shore'
    cove.name = 'Ships and pier'
    top.name = 'Clifftop'
    const [c4, c2, c1, r1, r2, r3, r5, l2, l3, l4, line1, line2, sand] = await Promise.all([
        'coastal_cliff_04', 'coastal_cliff_02', 'coastal_cliff_01', 'coast_rocks_01', 'coast_rocks_02', 'coast_rocks_03', 'coast_rocks_05',
        'coast_land_rocks_02', 'coast_land_rocks_03', 'coast_land_rocks_04', 'coast_line_01', 'coast_line_02', 'sand_rocks_small_01'].map(kit))
    // the walls: the cliff scans (wide, about 10 m tall, facing +z) scaled 3.5 to 5 times, turned to face the cove,
    // overlapping in two rows up the slope
    const walls = [c4, c2, c1, c4]
    // the first row's faces at the back of the beach, tall (scaled 5 to 6.5: faces of 55 to 70 m), the second row's
    // behind it, sunk deeper. A scan is placed by its face (its +z side), the rest of it reaching back into the land
    for (const [front, pieces, y0, s0, s1] of [[R + 22, 30, 0.05, 5, 6.5], [R + 60, 26, 0.35, 3.5, 5]] as const) {
        for (let i = 0; i < pieces; i++) {
            const a = (i + rand(-0.3, 0.3)) / pieces * Math.PI * 2
            const fx = Math.sin(a) * front, fz = Math.cos(a) * front
            if (open(fx, fz) > 0.55) continue
            const k = pick(walls)
            const scale = rand(s0, s1)
            const back = front + k.box.max.z * scale
            const x = Math.sin(a) * back, z = Math.cos(a) * back
            place(cliffs, k, x, height(fx, fz) - k.box.min.y * scale - k.size.y * scale * y0, z, a + Math.PI + rand(-0.15, 0.15), scale)
        }
    }
    // the shore: flat rock shelves at the waterline, rocks on the beach
    for (let i = 0; i < many(46); i++) {
        const a = rng() * Math.PI * 2, r = R + rand(-12, 6)
        const x = Math.sin(a) * r, z = Math.cos(a) * r
        if (open(x, z) > 0.6) continue
        place(shore, pick([r1, r2, r3, line1, line2]), x, Math.min(height(x, z), 0.4) - 0.6, z, rng() * Math.PI * 2, rand(0.5, 0.9))
    }
    for (let i = 0; i < many(900); i++) {
        const a = rng() * Math.PI * 2, r = R + rand(-15, 40)
        const x = Math.sin(a) * r, z = Math.cos(a) * r
        if (open(x, z) > 0.7) continue
        const y = height(x, z)
        if (y > 9) continue
        const k = pick([r5, l2, l3, l4, sand, sand, r5])
        place(shore, k, x, y - k.size.y * 0.25, z, rng() * Math.PI * 2, rand(0.5, 1.8), 0.3)
    }
    // the ships, the pier and the cargo
    const [ship1, ship2, shipM, pinnace, pier, barrels, crate, chest, cannon, fort] = await Promise.all([
        'dutch_ship_large_01', 'dutch_ship_large_02', 'dutch_ship_medium', 'ship_pinnace', 'modular_wooden_pier', 'wooden_barrels_01',
        'wooden_crate_01', 'treasure_chest', 'cannon_01', 'modular_fort_01'].map(kit))
    const grasses = [...await kitsOf('grass_medium_01'), ...await kitsOf('grass_medium_02')]
    place(cove, ship1, -45, 0, 40, 0.6, 1)
    place(cove, ship2, 70, 0, 95, -0.9, 1)
    place(cove, shipM, 10, 0, -60, 2.2, 1)
    place(cove, pinnace, 25, 0, 250, 0.2, 1)
    const pierAngle = Math.PI * 1.25
    const px = Math.sin(pierAngle) * (R + 10), pz = Math.cos(pierAngle) * (R + 10)
    place(cove, pier, px, 0, pz, pierAngle, 1)
    for (let i = 0; i < many(40); i++) {
        const a = pierAngle + rand(-0.15, 0.15), r = R + rand(14, 30)
        const x = Math.sin(a) * r, z = Math.cos(a) * r
        place(cove, pick([barrels, crate, crate, chest]), x, height(x, z), z, rng() * Math.PI * 2, 1)
    }
    // a fort on the clifftop, its cannons toward the sea, and grass
    const fa = Math.PI * 0.62, fr = R + 120
    const fx = Math.sin(fa) * fr, fz = Math.cos(fa) * fr
    place(top, fort, fx, height(fx, fz) - 2, fz, fa + Math.PI, 1)
    for (let i = 0; i < 8; i++) {
        const a = fa + rand(-0.12, 0.12), r = R + 92
        const x = Math.sin(a) * r, z = Math.cos(a) * r
        place(top, cannon, x, height(x, z), z, a + Math.PI, 1)
    }
    for (let i = 0; i < many(6000); i++) {
        const a = rng() * Math.PI * 2, r = rand(R + 90, R + 420)
        const x = Math.sin(a) * r, z = Math.cos(a) * r
        if (open(x, z) > 0.2 || Math.abs(x) > 690 || Math.abs(z) > 690) continue
        place(top, pick(grasses), x, height(x, z), z, rng() * Math.PI * 2, rand(0.8, 1.6))
    }
    return {
        groups: [cliffs, shore, cove, top], ground: [ground, sea],
        views: {
            'Cove': {position: [0, 70, 330], target: [0, 10, -40]},
            'Beach': {position: [px * 0.92, 6, pz * 0.92], target: [0, 4, 60]},
            'Cliffs': {position: [-20, 4, -40], target: [-150, 35, -170]},
            'Fort': {position: [fx * 1.25, height(fx * 1.25, fz * 1.25) + 25, fz * 1.25], target: [0, 0, 60]},
        },
        path: [[0, 70, 360], [60, 30, 180], [80, 8, 40], [20, 5, -80], [-100, 6, -100], [-150, 20, 40], [-60, 60, 180], [0, 90, 300]],
        sky: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/belfast_sunset_puresky_2k.hdr', relief: ['coast_sand_01', 4],
        sunColor: '#ffc48a', sunIntensity: 3.4,
        fog: ['#c6b2a0', 0.0012], exposure: 0.85,
    }
}

/** A scanned conifer forest in the morning: firs and pines of millions of triangles, deadwood, roots, moss and ferns */
async function buildForest(): Promise<Built> {
    const height = (x: number, z: number) => 30 * fbm(x / 300 + 3, z / 300 + 7, 5) + 6 * fbm(x / 40, z / 40, 3)
    const ground = terrain(900, 300, height, (x, _y, z, slope, c) => {
        c.set('#2e261d') // needles and soil
        c.lerp(new Color('#3f4f22'), smooth(0.4, 0.6, fbm(x / 18, z / 18, 3)) * 0.9) // moss
        c.lerp(new Color('#6a655a'), smooth(0.3, 0.5, slope))
    })
    const trees = new Object3D(), under = new Object3D(), floor = new Object3D()
    trees.name = 'Trees'
    under.name = 'Undergrowth'
    floor.name = 'Forest floor'
    const [firs, pines, saplings] = await Promise.all([kitsOf('fir_tree_01'), kitsOf('pine_tree_01'),
        Promise.all(['fir_sapling', 'fir_sapling_medium', 'pine_sapling_medium', 'pine_sapling_small'].map(kitsOf)).then(a => a.flat())])
    const clearing = (x: number, z: number) => Math.hypot(x - 20, z - 30) < 22
    for (let i = 0; i < many(2600); i++) {
        const x = rand(-340, 340), z = rand(-340, 340)
        if (clearing(x, z)) continue
        place(trees, pick(rng() < 0.6 ? firs : pines), x, height(x, z) - 0.3, z, rng() * Math.PI * 2, rand(0.8, 1.3), 0.06)
    }
    for (let i = 0; i < many(1200); i++) {
        const x = rand(-200, 200), z = rand(-200, 200)
        place(under, pick(saplings), x, height(x, z), z, rng() * Math.PI * 2, rand(0.7, 1.4))
    }
    const [stump1, stump2, dead, roots, rock1, rock2] = await Promise.all(['tree_stump_01', 'tree_stump_02',
        'dead_tree_trunk', 'pine_roots', 'rock_moss_set_01', 'rock_moss_set_02'].map(kit))
    const [mosses, ferns, grass1s, grass2s, branchess] = await Promise.all(['moss_01', 'fern_02', 'grass_medium_01', 'grass_medium_02', 'dry_branches_medium_01'].map(kitsOf))
    const [moss, fern, grass1, grass2, branches] = [mosses, ferns, grass1s, grass2s, branchess].map(ks => () => pick(ks))
    for (let i = 0; i < many(450); i++) {
        const x = rand(-180, 180), z = rand(-180, 180)
        place(floor, pick([stump1, stump2, dead, roots, rock1, rock2]), x, height(x, z) - 0.2, z, rng() * Math.PI * 2, rand(0.7, 1.5), 0.2)
    }
    for (let i = 0; i < many(9000); i++) {
        const r = Math.sqrt(rng()) * 100, a = rng() * Math.PI * 2
        const x = 20 + Math.sin(a) * r, z = 30 + Math.cos(a) * r
        const k = (clearing(x, z) ? pick([grass1, grass2, grass2, fern]) : pick([moss, moss, fern, fern, branches, grass1]))()
        place(floor, k, x, height(x, z), z, rng() * Math.PI * 2, rand(0.7, 1.4))
    }
    const y = (x: number, z: number) => height(x, z)
    return {
        groups: [trees, under, floor], ground: [ground],
        views: {
            'Clearing': {position: [-2, y(-2, 18) + 1.7, 18], target: [40, y(40, 45) + 3, 45]},
            'Deep forest': {position: [-120, y(-120, -90) + 1.8, -90], target: [-160, y(-160, -140) + 6, -140]},
            'Canopy': {position: [120, y(120, 160) + 45, 160], target: [0, 10, 0]},
            'Hill': {position: [300, y(300, 300) + 25, 300], target: [0, 0, 0]},
        },
        path: [[300, y(300, 300) + 30, 300], [150, y(150, 150) + 8, 150], [60, y(60, 70) + 2, 70], [20, y(20, 30) + 1.8, 30], [-40, y(-40, -30) + 2, -30], [-130, y(-130, -100) + 2, -100], [-250, y(-250, -200) + 25, -200]],
        sky: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/kloofendal_48d_partly_cloudy_puresky_2k.hdr', relief: ['forest_leaves_02', 2.5],
        sunColor: '#ffe2b8', sunIntensity: 3.2,
        fog: ['#aebfc8', 0.004], exposure: 1.15, shadows: [250, 3],
    }
}

/** A desert canyon at noon: walls of rock scans scaled 6 to 30 times, boulders, quiver trees and succulents, a ruined fort */
async function buildCanyon(): Promise<Built> {
    const W = 50 // half width of the floor
    const bend = (x: number) => 50 * Math.sin(x / 220) + 20 * Math.sin(x / 75)
    const height = (x: number, z: number) => {
        const d = Math.abs(z - bend(x))
        const floor = 2.5 * fbm(x / 60, z / 60, 3)
        const wall = smooth(W - 5, W + 90, d) * (120 + 60 * fbm(x / 150, z / 150, 4))
        return floor + wall
    }
    const ground = terrain(1600, 320, height, (_x, y, _z, slope, c) => {
        c.set('#a3845f') // sand on the floor
        c.lerp(new Color('#5f5852'), smooth(3, 12, y)) // grey rock up the walls, as the scans
        c.lerp(new Color('#4c4641'), smooth(0.35, 0.7, slope) * 0.6)
        c.lerp(new Color('#a08a6c'), smooth(150, 180, y)) // the plateau
    })
    const walls = new Object3D(), floor = new Object3D(), plants = new Object3D(), ruins = new Object3D()
    walls.name = 'Walls'
    floor.name = 'Boulders'
    plants.name = 'Plants'
    ruins.name = 'Ruins'
    const [nc1, nc2, mount, face2, r7, r9, b2, b3, b4, b6, bs, rocks, stones] = await Promise.all(['namaqualand_cliff_01', 'namaqualand_cliff_02',
        'mountainside', 'rock_face_02', 'rock_07', 'rock_09', 'namaqualand_boulder_02', 'namaqualand_boulder_03',
        'namaqualand_boulder_04', 'namaqualand_boulder_06', 'namaqualand_boulders_01', 'namaqualand_rocks_01', 'namaqualand_stones_01'].map(kit))
    // the walls: the rock face scans (facing +z) scaled 3 to 9 times, facing the floor, sunk half into the slope,
    // scattered over its whole band about three deep: the slope does not show between them
    for (let i = 0; i < 900; i++) {
        const side = i % 2 ? 1 : -1
        const x = rand(-830, 830)
        // more near the foot, where the camera looks
        const off = W - 2 + Math.pow(rng(), 1.4) * 115
        const z = bend(x) + side * off
        const k = pick([mount, mount, nc2, nc2, nc1])
        const scale = (30 + off * 0.45) / k.size.y * rand(0.8, 1.2)
        const facing = side > 0 ? Math.PI : 0
        place(walls, k, x, height(x, z) - k.size.y * scale * 0.5, z, facing + rand(-0.35, 0.35), scale, 0.12)
    }
    // the floor: fields of boulders and rubble (noise), fallen blocks at the foot of the walls
    const field = (x: number, z: number) => fbm(x / 70 + 13, z / 70 + 5, 3)
    for (let i = 0; i < many(4000); i++) {
        const x = rand(-780, 780), z = bend(x) + rand(-W, W)
        const foot = Math.abs(z - bend(x)) > W - 12
        if (!foot && field(x, z) < 0.52 && rng() > 0.08) continue
        const k = foot ? pick([b2, b3, b4, face2, r7, r9]) : pick([b2, b3, b4, b6, bs, rocks, stones, stones, rocks, r7])
        // pebbles (rock_07, rock_09) and gravel scaled up into rocks
        const scale = k === r7 || k === r9 ? rand(10, foot ? 40 : 20) : k === rocks || k === stones || k === bs ? rand(2, 5) : rand(0.8, foot ? 4 : 2.2)
        place(floor, k, x, height(x, z) - 0.25 * k.size.y * scale, z, rng() * Math.PI * 2, scale, 0.3)
    }
    // plants in patches, each plant's variants
    const plantKits = await Promise.all(['quiver_tree_01', 'quiver_tree_02', 'searsia_burchellii', 'searsia_lucida', 'othonna_cerarioides',
        'cheiridopsis_succulent', 'cheiridopsis_succulent', 'wild_rooibos_bush', 'leipoldtia_schultzei', 'leipoldtia_schultzei', 'didelta_spinosa'].map(kitsOf))
    const patch = (x: number, z: number) => fbm(x / 45 + 3, z / 45 + 9, 3)
    for (let i = 0; i < many(9000); i++) {
        const x = rand(-760, 760), z = bend(x) + rand(-W + 3, W - 3)
        if (patch(x, z) < 0.5) continue
        place(plants, pick(pick(plantKits)), x, height(x, z), z, rng() * Math.PI * 2, rand(0.8, 1.5))
    }
    const [fort] = await Promise.all(['modular_fort_01'].map(kit))
    place(ruins, fort, 150, height(150, bend(150) - 10) - 1.5, bend(150) - 10, Math.PI / 2, 1)
    const y = (x: number) => height(x, bend(x)) + 2
    return {
        groups: [walls, floor, plants, ruins], ground: [ground],
        views: {
            'Canyon': {position: [-260, y(-260) + 14, bend(-260)], target: [0, 30, bend(0)]},
            'Floor': {position: [40, y(40) + 0.5, bend(40) - 15], target: [140, 8, bend(140)]},
            // above the middle of the floor, higher than the walls, looking down the canyon
            'Above': {position: [-60, 210, bend(-60)], target: [220, 10, bend(220)]},
            'Ruins': {position: [90, y(90) + 3, bend(90) + 20], target: [150, 10, bend(150) - 10]},
        },
        path: [-500, -350, -200, -80, 40, 160, 300, 450].map((x, i) => [x, y(x) + (i === 0 || i === 7 ? 60 : 10), bend(x)]),
        // Goegap, Namaqualand: where the rock and plant scans were made
        sky: 'https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/goegap_2k.hdr', relief: ['gravelly_sand', 4],
        sunColor: '#fff0dc', sunIntensity: 4.2,
        fog: ['#d8c6aa', 0.0013], exposure: 0.88,
    }
}

const builders: Record<SceneName, () => Promise<Built>> = {cove: buildCove, forest: buildForest, canyon: buildCanyon}

// endregion

// region post-processing and benchmark

const postPlugins: {enabled: boolean}[] = []
const postState = {on: true}
function setPost(on: boolean) {
    postState.on = on
    for (const p of postPlugins) p.enabled = on
    viewer.setDirty()
}

interface BenchRow {config: string, draws: number, triangles: number, cpu: number, gpu?: number, frame: number}

async function benchmark(path: number[][], frames: number, onProgress: (s: string) => void): Promise<BenchRow[]> {
    const rm = viewer.renderManager
    const gl = rm.renderer.getContext() as WebGL2RenderingContext
    const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2') as {TIME_ELAPSED_EXT: number, GPU_DISJOINT_EXT: number} | null
    const batching = viewer.getPlugin(RenderBatchingPlugin)!
    const perf = viewer.getPlugin(PerfPanelPlugin)!
    const cam = viewer.scene.mainCamera
    const pts = path.map(p => new Vector3(...p))
    const at = (t: number) => {
        const f = t * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(f))
        return pts[i].clone().lerp(pts[i + 1], f - i)
    }
    const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
    const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]
    const rows: BenchRow[] = []
    const before = {batching: batching.enabled, post: postState.on}
    for (const [b, p] of [[true, true], [true, false], [false, true]] as const) {
        const config = `batching ${b ? 'on' : 'off'}, post ${p ? 'on' : 'off'}`
        onProgress(config + '…')
        batching.enabled = b
        setPost(p)
        for (let i = 0; i < 6; i++) {
            viewer.setDirty()
            await sleep(60)
        }
        const cpu: number[] = [], frame: number[] = [], gpu: number[] = [], draws: number[] = [], tris: number[] = []
        // the GPU time of a frame: a query around each render call (shadow maps, scene passes, post), added up. One query
        // around the whole frame counts the GPU's idle time between the calls in some browsers (Chrome on macOS)
        const frameQueries: WebGLQuery[][] = []
        let current: WebGLQuery[] | null = null
        const renderer = rm.renderer
        const render = renderer.render
        renderer.render = function(...args: Parameters<typeof render>) {
            if (!current || !timer) return render.apply(this, args)
            const q = gl.createQuery()!
            gl.beginQuery(timer.TIME_ELAPSED_EXT, q)
            try {
                return render.apply(this, args)
            } finally {
                gl.endQuery(timer.TIME_ELAPSED_EXT)
                current.push(q)
            }
        }
        const pixel = new Uint8Array(4)
        // reading a pixel waits for the GPU (gl.finish returns at once in some browsers): the frame's CPU and GPU time
        const sync = () => {
            gl.bindFramebuffer(gl.FRAMEBUFFER, null)
            gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
        }
        const count = b ? frames : Math.min(frames, 20)
        try {
            for (let i = -3; i < count; i++) {
                const t = Math.max(0, i) / count
                cam.position.copy(at(t))
                cam.target.copy(at(Math.min(1, t + 0.03)))
                cam.setDirty()
                rm.reset()
                current = i >= 0 ? [] : null
                const t0 = performance.now()
                viewer.dispatchEvent({type: 'preRender', target: viewer})
                rm.render(viewer.scene, true)
                viewer.dispatchEvent({type: 'postRender', target: viewer})
                const t1 = performance.now()
                sync()
                const t2 = performance.now()
                if (current) frameQueries.push(current)
                current = null
                if (i < 0) continue
                cpu.push(t1 - t0)
                frame.push(t2 - t0)
                draws.push(perf.stats.drawCalls)
                tris.push(perf.stats.triangles)
                if (i % 5 === 4) await sleep(0)
            }
        } finally {
            current = null
            renderer.render = render
        }
        if (timer) {
            const all = frameQueries.flat()
            const t0 = performance.now()
            while (all.length && !gl.getQueryParameter(all[all.length - 1], gl.QUERY_RESULT_AVAILABLE) && performance.now() - t0 < 10000) await sleep(20)
            const disjoint = gl.getParameter(timer.GPU_DISJOINT_EXT)
            for (const qs of frameQueries) {
                let ms = 0, ok = !disjoint
                for (const q of qs) {
                    if (ok && gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) ms += gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6
                    else ok = false
                    gl.deleteQuery(q)
                }
                if (ok) gpu.push(ms)
            }
        }
        const g = gpu.length ? median(gpu) : undefined
        // frame: the CPU, then the GPU, waited for in each frame (a browser overlaps them: a frame there takes at least the
        // longer of the two)
        rows.push({config, draws: Math.round(median(draws)), triangles: Math.round(median(tris)), cpu: median(cpu), gpu: g, frame: median(frame)})
    }
    batching.enabled = before.batching
    setPost(before.post)
    return rows
}

// endregion

async function init() {
    viewer.addPluginSync(new PerfPanelPlugin({position: 'bottom-left', collapsed: false,
        container: window.TESTING ? document.body.appendChild(Object.assign(document.createElement('div'), {hidden: true})) : undefined}))
    const batching = viewer.addPluginSync(new RenderBatchingPlugin(startBatching))
    // every level of the scans in the batches, the first (600k triangles) too: the heavy levels (cullTriangles, 4k) are
    // culled copy by copy for each camera, the light ones by chunk
    batching.maxTriangles = 1000000
    postPlugins.push(viewer.getPlugin(GBufferPlugin)!, viewer.addPluginSync(SSAOPlugin), viewer.addPluginSync(SSReflectionPlugin), viewer.addPluginSync(BloomPlugin), viewer.addPluginSync(TemporalAAPlugin))
    viewer.getPlugin(BloomPlugin)!.pass!.intensity = 0.12
    setPost(startPost)
    await viewer.getPlugin(GLTFMeshOptDecodePlugin)!.initialize()

    manifest = await (await fetch(manifestUrl)).json()

    const cam = viewer.scene.mainCamera
    cam.autoNearFar = false
    cam.near = 0.3
    cam.far = 4000
    cam.fov = 45
    cam.setDirty()

    const t0 = performance.now()
    const built = await builders[sceneName]()
    const loadMs = performance.now() - t0

    const env = await viewer.setEnvironmentMap(built.sky, {setBackground: true})
    viewer.scene.fog = new FogExp2(...built.fog)
    // the tonemap pass sets the renderer's exposure from its own
    const tonemap = viewer.getPlugin(TonemapPlugin)
    if (tonemap) tonemap.exposure = built.exposure
    else viewer.renderManager.renderer.toneMappingExposure = built.exposure
    const sun = new DirectionalLight2(built.sunColor, built.sunIntensity)
    // the light where the sky's sun is, so the shadows fall the way the sky says
    sun.position.copy(built.sun ?? brightestDirection(env) ?? new Vector3(0.4, 0.6, 0.5)).normalize().multiplyScalar(600)
    sun.lookAt(0, 0, 0)
    sun.castShadow = true
    sun.name = 'Sun'
    viewer.scene.addObject(sun)
    const csm = viewer.getPlugin(CascadedShadowsPlugin)!
    const [shadowFar, cascades] = built.shadows ?? [600, 4]
    csm.maxFar = shadowFar
    csm.setLightParams({cascades, shadowMapSize: 2048, lightMargin: 300, lightFar: 2500})

    const terrainMesh = built.ground.find(g => g.name === 'Terrain')
    if (terrainMesh) {
        const mat = terrainMesh.material as PhysicalMaterial
        mat.normalMap = await groundRelief(built.relief[0], terrainMesh.userData.size, built.relief[1])
        mat.normalScale.set(0.9, 0.9)
        mat.needsUpdate = true
    }
    for (const g of built.ground) viewer.scene.addObject(g)
    for (const g of built.groups) {
        ;(g as IObject3D).matrixWorldStatic = true
        viewer.scene.addObject(g, {autoScale: false, autoCenter: false})
    }
    // triangles of the finest levels, as placed
    for (const g of built.groups) g.traverse(o => {
        const lod = o as LOD
        if (!lod.isLOD) return
        lod.levels[0].object.traverse(m => {
            const g2 = (m as Mesh).geometry
            if (g2) counts.triangles0 += (g2.index ? g2.index.count : g2.attributes.position.count) / 3
        })
    })

    const setView = (v: {position: number[], target: number[]}) => {
        cam.position.set(...v.position as [number, number, number])
        cam.target.set(...v.target as [number, number, number])
        cam.setDirty()
    }
    setView(Object.values(built.views)[0])
    // for scripts and tests: the views and a way to show one
    const applyShadowLevels = () => {
        for (const g of built.groups) setShadowLevels(g, shadowState.levels)
        // as the object UI does for castShadow: the shadow maps are drawn again, the batches built again (a key has it)
        viewer.scene.refreshScene({change: 'castShadow'})
    }
    ;(window as any).showcase = {views: built.views, setView, setShadowLevels: (n: number) => {
        shadowState.levels = n
        applyShadowLevels()
    }}

    const stats = {scene: sceneName, objects: counts.objects, triangles0: counts.triangles0, scans: kits.size, load: Math.round(loadMs)}
    ;(window as any).showcaseStats = stats

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true))
    ui.setupPluginUi(RenderBatchingPlugin, {expanded: true})
    ui.setupPluginUi(PerfPanelPlugin)

    const results = document.createElement('div')
    const style = document.createElement('style')
    style.textContent = `.rbs table{border-collapse:collapse;font:11px/1.35 system-ui,sans-serif;width:100%;margin-top:4px}
        .rbs th,.rbs td{padding:2px 4px;text-align:right;border-bottom:1px solid #8883}.rbs th:first-child,.rbs td:first-child{text-align:left}
        .rbs p{font:11px/1.4 system-ui,sans-serif;margin:4px 0;opacity:.85}.rbs a{color:inherit}`
    document.head.appendChild(style)
    results.className = 'rbs'
    const info = document.createElement('p')
    info.textContent = `${stats.objects.toLocaleString()} copies of ${stats.scans} scans, ${(stats.triangles0 / 1e9).toFixed(2)} billion triangles at full detail. Loaded in ${(stats.load / 1000).toFixed(1)} s.`
    results.appendChild(info)
    const table = document.createElement('div')
    results.appendChild(table)
    const authors = new Set<string>()
    for (const name of kits.keys()) for (const a of manifest[name]?.authors ?? []) authors.add(a)
    const credits = document.createElement('p')
    credits.innerHTML = `Scans: <a href="https://polyhaven.com/models" target="_blank" rel="noopener">Poly Haven</a> (CC0)${authors.size ? ', by ' + [...authors].join(', ') : ''}. Levels of detail made with meshoptimizer.`
    const state = {scene: sceneName, running: false}
    createExampleCard(viewer, {
        description: [
            'Scenes in the manner of the engine demos of dense scanned geometry: Poly Haven scans of up to 17 million triangles, placed thousands of times, cliffs scaled into whole coastlines and canyon walls.',
            'Each scan is a LOD of four levels; RenderBatchingPlugin draws each level of each scan as one instanced draw per chunk.',
        ],
        actions: [
            {type: 'dropdown', label: 'Scene', property: [state, 'scene'], children: sceneNames.map(s => ({label: s, value: s})), onChange: () => {
                const url = new URL(location.href)
                url.searchParams.set('scene', state.scene)
                location.href = url.toString()
            }},
            {type: 'checkbox', label: 'Batching', property: [batching, 'enabled']},
            {type: 'checkbox', label: 'Post-processing', property: [postState, 'on'], onChange: () => setPost(postState.on)},
            {type: 'checkbox', label: 'Impostors (reloads)', property: [impostorState, 'on'], onChange: () => {
                const url = new URL(location.href)
                url.searchParams.set('impostors', impostorState.on ? '1' : '0')
                location.href = url.toString()
            }},
            {type: 'dropdown', label: 'Shadows from', property: [shadowState, 'levels'], children: [
                {label: 'no level', value: 0}, {label: 'lod0', value: 1}, {label: 'lod0, lod1', value: 2}, {label: 'lod0–2', value: 3}, {label: 'all levels', value: 4},
            ], onChange: applyShadowLevels},
            {type: 'folder', label: 'Views', children: Object.entries(built.views).map(([name, v]) => ({type: 'button', label: name, value: () => setView(v)}))},
            {type: 'button', label: 'Benchmark', value: async() => {
                if (state.running) return
                state.running = true
                try {
                    const rows = await benchmark(built.path, 40, s => table.textContent = 'Running: ' + s)
                    const f = (x: number | undefined) => x === undefined ? '–' : x.toFixed(1)
                    table.innerHTML = `<table><tr><th></th><th>draws</th><th>tris</th><th>CPU ms</th><th>GPU ms</th><th>frame ms</th></tr>${
                        rows.map(r => `<tr><td>${r.config}</td><td>${r.draws.toLocaleString()}</td><td>${(r.triangles / 1e6).toFixed(1)} M</td><td>${f(r.cpu)}</td><td>${f(r.gpu)}</td><td>${f(r.frame)}</td></tr>`).join('')
                    }</table><p>Median of the frames along the scene's path. GPU: the render calls of a frame, timed one by one. Frame: CPU, then GPU, waited for in each frame.</p>`
                    ;(window as any).benchmarkRows = rows
                } finally {
                    state.running = false
                    setView(Object.values(built.views)[0])
                }
            }},
        ],
        content: [results, credits],
    })
}

_testStart()
init().finally(_testFinish)
