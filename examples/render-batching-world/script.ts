import {
    _testFinish, _testStart,
    BufferAttribute,
    CascadedShadowsPlugin,
    CatmullRomCurve3,
    CircleGeometry,
    Color,
    DirectionalLight2,
    FogExp2,
    GBufferPlugin,
    getUrlQueryParam,
    IObject3D,
    ITexture,
    LOD,
    RepeatWrapping,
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
    Vector3,
} from 'threepipe'
import {TweakpaneUiPlugin} from '@threepipe/plugin-tweakpane'
import {BloomPlugin, SSReflectionPlugin, TemporalAAPlugin} from '@threepipe/webgi-plugins'
import {createExampleCard} from '../examples-utils/example-card.js'

// An open world assembled at runtime, as a level editor or a game spawns it: a 1.2 km valley with a lake, a village, a
// road and a forest, every tree, rock, plant and house a separate copy of a catalog model (clone: they share its
// geometries and materials). RenderBatchingPlugin draws the copies of each part as one instanced draw per chunk.
// The card's Benchmark flies a fixed path four times (batching on/off × post-processing on/off) and lists the
// CPU, GPU and frame times, draw calls and triangles of each.
// The trees, rocks and plants are three.js LODs of the catalog's three levels of detail (lod0, lod1, lod2; the ground
// cover is not drawn past 160 m): RenderBatchingPlugin batches the copies of a LOD, each copy at its own level.
// The placed props do not move: their groups are static (matrixWorldStatic), so the scene does not update their
// matrices every frame and the batches do not check them for moves (setDirty() on a prop still moves it).
// ?size=small|medium|large|huge (default large), ?batching=0, ?post=0, ?lod=0 (lod0 only, no LOD), ?static=0

const sizes = {
    small: 0.15,
    medium: 0.4,
    large: 1,
    huge: 2,
} as const
type SizeName = keyof typeof sizes
const sizeName: SizeName = (Object.keys(sizes) as SizeName[]).find(s => s === getUrlQueryParam('size')) ?? (window.TESTING ? 'small' : 'large')
const density = sizes[sizeName]
const startBatching = getUrlQueryParam('batching') !== '0'
const startPost = getUrlQueryParam('post') !== '0' && !window.TESTING
const useLod = getUrlQueryParam('lod') !== '0'
const useStatic = getUrlQueryParam('static') !== '0'

const viewer = new ThreeViewer({
    canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
    msaa: false,
    rgbm: true,
    renderScale: 'auto',
    maxRenderScale: 1.5,
    plugins: [LoadingScreenPlugin, GBufferPlugin, ProgressivePlugin, SSAAPlugin, PickingPlugin, CascadedShadowsPlugin],
})

// region terrain

const WORLD = 1200 // m, side of the terrain
const WATER = 4 // m, the lake's level
const LAKE = new Vector3(-170, 0, 140) // centre, radius in y
const LAKE_R = 190
const VILLAGE = new Vector3(150, 0, -60)
const VILLAGE_R = 120

/** A random number from 0 to 1, the same for the same inputs */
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

// the road: from the village, past the lake, into the forest
const road = new CatmullRomCurve3([
    new Vector3(260, 0, -180), new Vector3(150, 0, -60), new Vector3(40, 0, 20), new Vector3(-40, 0, -20),
    new Vector3(-120, 0, -140), new Vector3(-260, 0, -230), new Vector3(-420, 0, -200),
])
const roadPoints = road.getSpacedPoints(400)
function roadDistance(x: number, z: number) {
    let d = Infinity
    for (let i = 0; i < roadPoints.length; i += 2) {
        const p = roadPoints[i]
        const dd = (p.x - x) ** 2 + (p.z - z) ** 2
        if (dd < d) d = dd
    }
    return Math.sqrt(d)
}

/** Ground height in m: hills from noise, mountains at the edge, a lake basin and a flat village */
function rawHeight(x: number, z: number) {
    const n = fbm(x / 260 + 7, z / 260 + 3)
    const ridge = 1 - Math.abs(fbm(x / 520 + 11, z / 520 + 5) * 2 - 1)
    const edge = smooth(WORLD * 0.3, WORLD * 0.5, Math.max(Math.abs(x), Math.abs(z)))
    let h = 10 + n * 38 + ridge * ridge * 45 * (0.4 + edge) + edge * 70
    // the shore: the lake's radius changes with the direction (noise), so it is not a circle
    const lake = Math.hypot(x - LAKE.x, z - LAKE.z) / (0.75 + 0.5 * fbm(x / 110 + 3, z / 110 + 9, 3))
    const shore = smooth(LAKE_R * 0.5, LAKE_R * 1.3, lake)
    h = h * shore + (WATER - 7) * (1 - shore)
    return h
}
const villageLevel = rawHeight(VILLAGE.x, VILLAGE.z)
function height(x: number, z: number) {
    let h = rawHeight(x, z)
    const v = 1 - smooth(VILLAGE_R * 0.7, VILLAGE_R * 1.5, Math.hypot(x - VILLAGE.x, z - VILLAGE.z))
    h = h + (villageLevel - h) * v
    return h
}

function makeTerrain(detail: {normalMap: ITexture}) {
    const seg = 320
    const g = new PlaneGeometry(WORLD, WORLD, seg, seg).rotateX(-Math.PI / 2)
    const pos = g.attributes.position
    for (let i = 0; i < pos.count; i++) pos.setY(i, height(pos.getX(i), pos.getZ(i)))
    g.computeVertexNormals()
    const nor = g.attributes.normal
    const colors = new Float32Array(pos.count * 3)
    const grass = new Color('#6b8a3a'), dry = new Color('#9a944e'), forest = new Color('#46592a'), alpine = new Color('#7f8452'),
        rock = new Color('#8a837a'), sand = new Color('#c2ae84'), dirt = new Color('#86684a')
    const c = new Color()
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
        const slope = 1 - nor.getY(i)
        c.copy(grass).lerp(dry, smooth(0.35, 0.75, fbm(x / 60, z / 60, 3)) * 0.7)
        c.lerp(forest, forestMask(x, z) * 0.85)
        c.lerp(sand, 1 - smooth(WATER + 0.5, WATER + 3, y))
        c.lerp(rock, smooth(0.18, 0.32, slope))
        c.lerp(alpine, smooth(70, 110, y) * 0.8)
        c.lerp(rock, smooth(120, 150, y) * 0.7)
        c.lerp(dirt, 1 - smooth(3, 6, roadDistance(x, z)))
        // large patches and small speckle, so the ground does not read as one flat colour
        const v = (0.8 + 0.35 * fbm(x / 30, z / 30, 3)) * (0.92 + 0.16 * hash(Math.floor(x / 2), Math.floor(z / 2)))
        colors[i * 3] = c.r * v
        colors[i * 3 + 1] = c.g * v
        colors[i * 3 + 2] = c.b * v
    }
    g.setAttribute('color', new BufferAttribute(colors, 3))
    const terrain = new Mesh(g, new PhysicalMaterial({vertexColors: true, roughness: 0.95, metalness: 0, normalMap: detail.normalMap}))
    terrain.material.normalScale.set(0.8, 0.8)
    terrain.name = 'Terrain'
    terrain.receiveShadow = true
    terrain.castShadow = true
    const water = new Mesh(new CircleGeometry(LAKE_R * 1.25, 96).rotateX(-Math.PI / 2), new PhysicalMaterial({color: '#2b4f5e', roughness: 0.04, metalness: 0}))
    water.position.set(LAKE.x, WATER, LAKE.z)
    water.name = 'Lake'
    water.receiveShadow = true
    return [terrain, water]
}

/** Where the forest is: 0 to 1 */
function forestMask(x: number, z: number) {
    const n = fbm(x / 200 + 31, z / 200 + 17, 4)
    return smooth(0.36, 0.52, n) * smooth(VILLAGE_R * 1.1, VILLAGE_R * 1.6, Math.hypot(x - VILLAGE.x, z - VILLAGE.z))
}

// endregion

// region models

const PROPS = 'https://files.threepipe.org/p/ssgi-worlds/props/'
const V1 = 'https://files.threepipe.org/p/ssgi-worlds/v1/'
const prop = (name: string, lod = 0) => `${PROPS}${name}/${name}-lod${lod}.glb`
const models = {
    fir: prop('fir'), spruce: prop('spruce'), larch: prop('larch'), maple: prop('sugar_maple'), cypress: prop('bald_cypress'),
    cherry: prop('cherry'), birch: prop('birch'), oak: prop('oak'), pine: prop('pine'),
    boulder: prop('boulder'), rubble: prop('rubble_heap'), bigBoulder: V1 + 'namaqualand_boulder_03.glb', mossRocks: V1 + 'rock_moss_set_01.glb',
    grass: prop('grass_tuft'), fern: prop('fern'), moss: prop('moss_cushion'), cattail: prop('cattail'),
    house: prop('house'), diner: prop('diner'), motel: prop('motel'), pizza: prop('pizza_place'), shed: prop('corrugated_shed'),
    tower: prop('water_tower'), cart: prop('cart'), bridge: prop('plank_bridge'), car: V1 + 'covered_car.glb',
} as const
type ModelName = keyof typeof models

/**
 * The models drawn as LODs: the distances (m from the camera) of lod1, lod2 and, for the ground cover, of an empty
 * level (not drawn farther away). Trees are 10 to 25 m tall, rocks 1 to 8 m, plants under 1.5 m.
 */
const lodDistances: Partial<Record<ModelName, number[]>> = {
    fir: [70, 170], spruce: [70, 170], larch: [70, 170], maple: [60, 150], cypress: [60, 150], cherry: [50, 130],
    birch: [50, 130], oak: [60, 150], pine: [70, 170],
    boulder: [40, 110], rubble: [35, 90],
    grass: [15, 40, 160], fern: [15, 40, 160], moss: [12, 35, 160], cattail: [15, 40, 160],
}
const lodCatalogName: Partial<Record<ModelName, string>> = {maple: 'sugar_maple', cypress: 'bald_cypress', rubble: 'rubble_heap', grass: 'grass_tuft', moss: 'moss_cushion'}

const credits = [
    ['Trees, rocks, plants, buildings and props', 'threepipe', 'https://cloud.threepipe.org/samples', 'CC BY 4.0'],
    ['Namaqualand Boulder 03', 'Jenelle van Heerden, Dario Barresi (Poly Haven)', 'https://polyhaven.com/a/namaqualand_boulder_03', 'CC0'],
    ['Rock Moss Set 01', 'Kless Gyzen (Poly Haven)', 'https://polyhaven.com/a/rock_moss_set_01', 'CC0'],
    ['Covered Car', 'MP (Poly Haven)', 'https://polyhaven.com/a/covered_car', 'CC0'],
    ['Hilly Terrain 01 (Pure Sky)', 'Poly Haven', 'https://polyhaven.com/a/hilly_terrain_01_puresky', 'CC0'],
    ['Aerial Grass Rock', 'Poly Haven', 'https://polyhaven.com/a/aerial_grass_rock', 'CC0'],
]

const rng = (() => {
    let s = 0x9e3779b9
    return () => {
        s = s + 0x6d2b79f5 | 0
        let t = Math.imul(s ^ s >>> 15, 1 | s)
        t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
        return ((t ^ t >>> 14) >>> 0) / 4294967296
    }
})()

const counts = {objects: 0, meshes: 0, lods: 0}

/** Copies of a model at positions: a clone each (shared geometries and materials), on the ground, turned and scaled */
function scatter(group: Object3D, proto: IObject3D, n: number, accept: (x: number, z: number) => boolean, scale: [number, number], area = WORLD * 0.48, sink = 0) {
    let placed = 0
    for (let tries = 0; placed < n && tries < n * 30; tries++) {
        const x = (rng() * 2 - 1) * area, z = (rng() * 2 - 1) * area
        if (!accept(x, z)) continue
        const o = proto.clone()
        const s = scale[0] + rng() * (scale[1] - scale[0])
        o.scale.setScalar(s)
        o.rotation.y = rng() * Math.PI * 2
        o.position.set(x, height(x, z) - sink * s, z)
        group.add(o)
        placed++
    }
    counts.objects += placed
    return placed
}

/** Places kept free of trees, rocks and plants: the lake view's spot, so the camera sees the water */
const clearings: {x: number, z: number, r: number}[] = []
const dry = (x: number, z: number) => height(x, z) > WATER + 1.5 && roadDistance(x, z) > 6 && !clearings.some(c => Math.hypot(c.x - x, c.z - z) < c.r)
const inVillage = (x: number, z: number) => Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < VILLAGE_R
const slope = (x: number, z: number) => Math.abs(height(x + 2, z) - height(x - 2, z)) + Math.abs(height(x, z + 2) - height(x, z - 2))

async function buildWorld(protos: Record<ModelName, IObject3D>) {
    const d = density
    const forest = new Object3D(), rocks = new Object3D(), plants = new Object3D(), village = new Object3D()
    forest.name = 'Forest'
    rocks.name = 'Rocks'
    plants.name = 'Plants'
    village.name = 'Village'
    const inForest = (x: number, z: number) => dry(x, z) && !inVillage(x, z) && rng() < forestMask(x, z) && slope(x, z) < 3.5
    const mixed = (x: number, z: number) => dry(x, z) && !inVillage(x, z) && slope(x, z) < 2.5 && rng() < 0.25 + forestMask(x, z) * 0.3
    // about 400 trees a hectare in the forest at the large size, as a managed conifer forest
    scatter(forest, protos.fir, 4200 * d, inForest, [0.8, 1.5])
    scatter(forest, protos.spruce, 3800 * d, inForest, [0.9, 1.6])
    scatter(forest, protos.larch, 1800 * d, inForest, [0.8, 1.4])
    scatter(forest, protos.maple, 900 * d, mixed, [0.7, 1.2])
    scatter(forest, protos.cypress, 220 * d, (x, z) => dry(x, z) && Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE_R * 1.6, [0.8, 1.3])
    scatter(forest, protos.cherry, 160 * d, mixed, [0.8, 1.2])
    // big trees near the village and the road
    scatter(forest, protos.oak, 50 * d, (x, z) => dry(x, z) && !inVillage(x, z) && Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < VILLAGE_R * 2.2, [0.8, 1.1])
    scatter(forest, protos.birch, 50 * d, (x, z) => dry(x, z) && roadDistance(x, z) < 30, [0.7, 1.0])
    scatter(forest, protos.pine, 40 * d, inForest, [0.8, 1.1])

    scatter(rocks, protos.boulder, 1600 * d, (x, z) => dry(x, z) && slope(x, z) > 1.2, [1, 4], undefined, 0.15)
    scatter(rocks, protos.rubble, 250 * d, (x, z) => dry(x, z) && slope(x, z) > 2, [0.8, 2])
    scatter(rocks, protos.bigBoulder, 140 * d, (x, z) => dry(x, z) && !inVillage(x, z), [0.8, 2.2], undefined, 0.2)
    scatter(rocks, protos.mossRocks, 40 * d, (x, z) => inForest(x, z), [0.8, 1.2], undefined, 0.2)

    // ground cover, near the middle of the valley where the camera goes
    const near = WORLD * 0.3
    scatter(plants, protos.grass, 2500 * d, (x, z) => dry(x, z) && forestMask(x, z) < 0.5, [0.8, 1.6], near)
    scatter(plants, protos.fern, 4000 * d, (x, z) => dry(x, z) && forestMask(x, z) > 0.3, [1, 2], near)
    scatter(plants, protos.moss, 2000 * d, (x, z) => dry(x, z) && forestMask(x, z) > 0.4, [1, 3], near)
    scatter(plants, protos.cattail, 600 * d, (x, z) => {
        const r = Math.hypot(x - LAKE.x, z - LAKE.z)
        return r > LAKE_R * 0.6 && r < LAKE_R * 1.05 && height(x, z) < WATER + 2 && height(x, z) > WATER - 1
    }, [0.8, 1.3], WORLD * 0.45)

    // the village: two rows of buildings on each side of the road, facing it, the shops by the middle; sheds behind
    const taken: {x: number, z: number, r: number}[] = []
    const place = (proto: IObject3D, x: number, z: number, facing: number, size: number) => {
        if (taken.some(t => Math.hypot(t.x - x, t.z - z) < (t.r + size) * 0.62)) return false
        if (roadDistance(x, z) < size * 0.45 + 4 || height(x, z) < WATER + 1) return false
        taken.push({x, z, r: size})
        const o = proto.clone()
        o.position.set(x, height(x, z), z)
        o.rotation.y = facing
        village.add(o)
        counts.objects++
        return true
    }
    const shops = [protos.diner, protos.pizza, protos.motel, protos.diner, protos.pizza, protos.tower]
    const rows = d >= 0.4 ? [16, 34] : [16]
    let shop = 0
    for (let i = 0; i < roadPoints.length; i += 3) {
        const p = roadPoints[i], q = roadPoints[Math.min(i + 1, roadPoints.length - 1)]
        const fromCentre = Math.hypot(p.x - VILLAGE.x, p.z - VILLAGE.z)
        if (fromCentre > VILLAGE_R * 1.15) continue
        const dx = q.x - p.x, dz = q.z - p.z, len = Math.hypot(dx, dz) || 1
        const nx = -dz / len, nz = dx / len
        for (const side of [1, -1]) for (const off of rows) {
            const x = p.x + nx * side * off, z = p.z + nz * side * off
            // face the road
            const facing = Math.atan2(-nx * side, -nz * side)
            const isShop = fromCentre < VILLAGE_R * 0.45 && off === rows[0] && shop < shops.length
            if (isShop) {
                if (place(shops[shop], x + nx * side * 4, z + nz * side * 4, facing, 16)) shop++
            } else if (place(protos.house, x, z, facing + (rng() - 0.5) * 0.2, 10)) {
                if (rng() < 0.55) place(protos.shed, x + nx * side * 9 + dx / len * 4, z + nz * side * 9 + dz / len * 4, facing + Math.PI / 2, 5)
            }
        }
    }
    scatter(village, protos.cart, 30 * Math.max(d, 0.3), (x, z) => roadDistance(x, z) < 12 && roadDistance(x, z) > 5, [1, 1], WORLD * 0.45)
    scatter(village, protos.car, 24 * Math.max(d, 0.3), (x, z) => inVillage(x, z) && roadDistance(x, z) < 11 && roadDistance(x, z) > 5, [1, 1])
    // bridges where the road crosses the lake shore
    for (const t of [0.42, 0.46]) {
        const p = road.getPointAt(t), q = road.getPointAt(t + 0.01)
        const o = protos.bridge.clone()
        o.position.set(p.x, Math.max(height(p.x, p.z), WATER + 0.6), p.z)
        o.rotation.y = Math.atan2(q.x - p.x, q.z - p.z) + Math.PI / 2
        village.add(o)
        counts.objects++
    }
    for (const g of [forest, rocks, plants, village]) g.traverse(o => {
        const m = o as Mesh
        if ((o as LOD).isLOD) counts.lods++
        if (!m.isMesh) return
        m.castShadow = true
        m.receiveShadow = true
        // the meshes of the finest level (a LOD draws one level at a time)
        let level0 = true
        for (let p: Object3D | null = o; p && p !== g; p = p.parent) if ((p.parent as LOD | null)?.isLOD && (p.parent as LOD).levels[0].object !== p) level0 = false
        if (level0) counts.meshes++
    })
    return [forest, rocks, plants, village]
}

// endregion

// region views and benchmark

const views: Record<'Valley' | 'Village' | 'Forest' | 'Lake', {position: number[], target: number[]}> = {
    'Valley': {position: [420, 190, 470], target: [-40, 20, -40]},
    'Village': {position: [205, villageLevel + 12, 10], target: [140, villageLevel + 4, -70]},
    'Forest': {position: [-300, 0, -120], target: [-380, 0, -240]},
    'Lake': {position: [-30, 0, 260], target: [-200, 0, 120]},
}
type ViewName = keyof typeof views

/** The Village view: on the road at the edge of the village, looking along it to the middle */
function findVillageView() {
    let best = 0, bd = Infinity
    roadPoints.forEach((p, i) => {
        const d = Math.abs(Math.hypot(p.x - VILLAGE.x, p.z - VILLAGE.z) - VILLAGE_R * 0.9)
        if (d < bd && Math.hypot(p.x - LAKE.x, p.z - LAKE.z) > Math.hypot(VILLAGE.x - LAKE.x, VILLAGE.z - LAKE.z)) {
            bd = d
            best = i
        }
    })
    const p = roadPoints[best]
    views.Village = {position: [p.x, height(p.x, p.z) + 7, p.z], target: [VILLAGE.x, villageLevel + 4, VILLAGE.z]}
}

/** The Lake view: on the shore, a little above it, looking across the water */
function findLakeView() {
    let best = {score: -Infinity, x: 0, z: 0}
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 24) for (let r = LAKE_R * 0.8; r < LAKE_R * 1.4; r += 8) {
        const x = LAKE.x + Math.cos(a) * r, z = LAKE.z + Math.sin(a) * r
        if (height(x, z) < WATER + 1.5) continue
        // little forest and the sun behind the camera (the sun is to -x, +z): reflections of the lit side
        const score = -forestMask(x, z) * 2 - Math.abs(height(x, z) - WATER - 4) * 0.05 + (x - LAKE.x) / LAKE_R * 0.3
        if (score > best.score) best = {score, x, z}
        break
    }
    views.Lake = {position: [best.x, height(best.x, best.z) + 8, best.z], target: [LAKE.x, WATER + 2, LAKE.z]}
    // a clearing from the camera to the water
    for (let t = 0; t <= 1; t += 0.25) clearings.push({x: best.x + (LAKE.x - best.x) * t * 0.5, z: best.z + (LAKE.z - best.z) * t * 0.5, r: 28})
}

/** The Forest view: a dry, gentle spot deep in the forest, looking towards more of it */
function findForestView() {
    let best = {score: -1, x: 0, z: 0}
    for (let x = -460; x <= 460; x += 20) for (let z = -460; z <= 460; z += 20) {
        if (!dry(x, z) || inVillage(x, z) || slope(x, z) > 2) continue
        let around = 0
        for (let a = 0; a < 8; a++) around += forestMask(x + Math.cos(a) * 40, z + Math.sin(a) * 40)
        const score = forestMask(x, z) + around / 8
        if (score > best.score) best = {score, x, z}
    }
    let dir = 0, most = -1
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
        const m = forestMask(best.x + Math.cos(a) * 80, best.z + Math.sin(a) * 80)
        if (m > most) {
            most = m
            dir = a
        }
    }
    views.Forest = {position: [best.x, 0, best.z], target: [best.x + Math.cos(dir) * 60, 0, best.z + Math.sin(dir) * 60]}
}

function setView(name: ViewName) {
    const v = views[name]
    const cam = viewer.scene.mainCamera
    const p = new Vector3(...v.position), t = new Vector3(...v.target)
    // views given at ground level stand on it
    if (v.position[1] === 0) p.y = height(p.x, p.z) + 3
    if (v.target[1] === 0) t.y = height(t.x, t.z) + 4
    cam.position.copy(p)
    cam.target.copy(t)
    cam.setDirty()
}

/** The benchmark's path: over the valley, down the road through the village, along the lake, into the forest */
function flightPath() {
    const pts = [[420, 190, 470], [250, 60, 120], [190, 0, -10], [80, 0, 10], [-40, 0, 80], [-120, 0, 260], [-260, 0, -40], [-380, 0, -200], [-250, 140, -420]]
    return new CatmullRomCurve3(pts.map(([x, y, z]) => new Vector3(x, y === 0 ? height(x, z) + 6 : y, z)))
}

interface BenchRow {
    config: string
    batches: number
    draws: number
    triangles: number
    cpu: number
    gpu?: number
    frame: number
    fps: number
}

async function benchmark(frames: number, onProgress: (s: string) => void): Promise<BenchRow[]> {
    const rm = viewer.renderManager
    const renderer = rm.renderer
    const gl = renderer.getContext() as WebGL2RenderingContext
    const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2') as {TIME_ELAPSED_EXT: number, GPU_DISJOINT_EXT: number} | null
    const batching = viewer.getPlugin(RenderBatchingPlugin)!
    const perf = viewer.getPlugin(PerfPanelPlugin)!
    const path = flightPath()
    const cam = viewer.scene.mainCamera
    const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
    const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]
    const rows: BenchRow[] = []
    const before = {batching: batching.enabled, post: postEnabled}
    for (const [b, p] of [[true, true], [false, true], [true, false], [false, false]] as const) {
        const config = `batching ${b ? 'on' : 'off'}, post ${p ? 'on' : 'off'}`
        onProgress(config + '…')
        batching.enabled = b
        setPost(p)
        for (let i = 0; i < 6; i++) {
            viewer.setDirty()
            await sleep(60)
        }
        const cpu: number[] = [], frame: number[] = [], gpu: number[] = [], draws: number[] = [], tris: number[] = []
        const queries: WebGLQuery[] = []
        for (let i = -5; i < frames; i++) {
            const t = Math.max(0, i) / frames
            cam.position.copy(path.getPointAt(t))
            cam.target.copy(path.getPointAt(Math.min(1, t + 0.02)))
            cam.target.y -= 2
            cam.setDirty()
            rm.reset()
            const q = timer && i >= 0 ? gl.createQuery() : null
            if (q) gl.beginQuery(timer!.TIME_ELAPSED_EXT, q)
            const t0 = performance.now()
            viewer.dispatchEvent({type: 'preRender', target: viewer})
            rm.render(viewer.scene, true)
            viewer.dispatchEvent({type: 'postRender', target: viewer})
            const t1 = performance.now()
            if (q) {
                gl.endQuery(timer!.TIME_ELAPSED_EXT)
                queries.push(q)
            }
            gl.finish()
            const t2 = performance.now()
            if (i < 0) continue
            cpu.push(t1 - t0)
            frame.push(t2 - t0)
            draws.push(perf.stats.drawCalls)
            tris.push(perf.stats.triangles)
            // let the page breathe every 10 frames
            if (i % 10 === 9) await sleep(0)
        }
        if (timer) {
            await sleep(100)
            const disjoint = gl.getParameter(timer.GPU_DISJOINT_EXT)
            for (const q of queries) {
                if (!disjoint && gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6)
                gl.deleteQuery(q)
            }
        }
        // gl.finish() does not wait for the GPU everywhere (Chrome on macOS returns at once): with a GPU time, a frame
        // takes at least the longer of the two
        const g = gpu.length ? median(gpu) : undefined
        const f = Math.max(median(frame), median(cpu), g ?? 0)
        rows.push({config, batches: batching.batchCount, draws: Math.round(median(draws)), triangles: Math.round(median(tris)), cpu: median(cpu), gpu: g, frame: f, fps: 1000 / f})
    }
    batching.enabled = before.batching
    setPost(before.post)
    setView('Valley')
    return rows
}

// endregion

let postEnabled = true
/** The card's Post-processing checkbox */
const postState = {on: true}
const postPlugins: {enabled: boolean}[] = []
function setPost(on: boolean) {
    postEnabled = on
    postState.on = on
    for (const p of postPlugins) p.enabled = on
    viewer.setDirty()
}

async function init() {
    viewer.addPluginSync(new PerfPanelPlugin({position: 'bottom-left', collapsed: false,
        // in the e2e test the card measures out of sight: its numbers change every frame
        container: window.TESTING ? document.body.appendChild(Object.assign(document.createElement('div'), {hidden: true})) : undefined}))
    const batching = viewer.addPluginSync(new RenderBatchingPlugin(startBatching))
    postPlugins.push(viewer.getPlugin(GBufferPlugin)!, viewer.addPluginSync(SSAOPlugin), viewer.addPluginSync(SSReflectionPlugin), viewer.addPluginSync(BloomPlugin), viewer.addPluginSync(TemporalAAPlugin))
    const bloom = viewer.getPlugin(BloomPlugin)!
    bloom.pass!.intensity = 0.15
    setPost(startPost)

    const cam = viewer.scene.mainCamera
    cam.autoNearFar = false
    cam.near = 0.5
    cam.far = 3000
    cam.fov = 50
    cam.setDirty()

    await viewer.setEnvironmentMap('https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/2k/hilly_terrain_01_puresky_2k.hdr', {setBackground: true})
    viewer.scene.environmentIntensity = 0.9
    viewer.scene.fog = new FogExp2('#b9c9d8', 0.0011)

    const sun = new DirectionalLight2('#fff1dc', 3.2)
    sun.position.set(-0.55, 0.62, 0.45).multiplyScalar(500)
    sun.lookAt(0, 0, 0)
    sun.castShadow = true
    sun.name = 'Sun'
    viewer.scene.addObject(sun)
    const csm = viewer.getPlugin(CascadedShadowsPlugin)!
    csm.maxFar = 700
    csm.setLightParams({cascades: 4, shadowMapSize: 2048, lightMargin: 250, lightFar: 2000})

    const t0 = performance.now()
    const names = Object.keys(models) as ModelName[]
    const load = async(url: string) => {
        const o = (await viewer.load<IObject3D>(url, {autoScale: false, autoCenter: false}))!
        o.removeFromParent()
        return o
    }
    const protos = {} as Record<ModelName, IObject3D>
    await Promise.all(names.map(async n => {
        const distances = useLod ? lodDistances[n] : undefined
        if (!distances) {
            protos[n] = await load(models[n])
            return
        }
        // a LOD of the catalog's levels of detail; the last distance of the ground cover: an empty level
        const name = lodCatalogName[n] ?? n
        const levels = await Promise.all([0, 1, 2].map(l => load(prop(name, l))))
        const lod = new LOD()
        lod.name = n
        levels.forEach((o, l) => lod.addLevel(o, l ? distances[l - 1] : 0, 0.1))
        if (distances[2]) lod.addLevel(new Object3D(), distances[2], 0.1)
        protos[n] = lod as any as IObject3D
    }))
    const loadMs = performance.now() - t0

    const t1 = performance.now()
    // the relief of a ground texture, tiled, for detail under the colours of the terrain (Poly Haven, CC0); its colour map
    // would show the tiling from above
    const normalMap = (await viewer.load<ITexture>('https://dl.polyhaven.org/file/ph-assets/Textures/jpg/2k/aerial_grass_rock/aerial_grass_rock_nor_gl_2k.jpg'))!
    normalMap.wrapS = normalMap.wrapT = RepeatWrapping
    normalMap.repeat.set(WORLD / 6, WORLD / 6)
    normalMap.anisotropy = 8
    normalMap.needsUpdate = true
    for (const o of makeTerrain({normalMap})) viewer.scene.addObject(o)
    findVillageView()
    findLakeView()
    const groups = await buildWorld(protos)
    const buildMs = performance.now() - t1
    const t2 = performance.now()
    for (const g of groups) {
        // the props stay where they are placed
        ;(g as IObject3D).matrixWorldStatic = useStatic
        viewer.scene.addObject(g, {autoScale: false, autoCenter: false})
    }
    const addMs = performance.now() - t2
    findForestView()
    setView('Valley')

    const stats = {
        objects: counts.objects, meshes: counts.meshes, lods: counts.lods, load: Math.round(loadMs), build: Math.round(buildMs), add: Math.round(addMs),
    }
    ;(window as any).worldStats = stats

    const ui = viewer.addPluginSync(new TweakpaneUiPlugin(true))
    ui.setupPluginUi(RenderBatchingPlugin, {expanded: true})
    ui.setupPluginUi(PerfPanelPlugin)
    ui.setupPluginUi(CascadedShadowsPlugin)

    // the card: settings, views, the benchmark and its results, credits
    const results = document.createElement('div')
    results.className = 'rbw-results'
    const style = document.createElement('style')
    style.textContent = `.rbw-results table{border-collapse:collapse;font:11px/1.35 system-ui,sans-serif;width:100%;margin-top:4px}
        .rbw-results th,.rbw-results td{padding:2px 4px;text-align:right;border-bottom:1px solid #8883}.rbw-results th:first-child,.rbw-results td:first-child{text-align:left}
        .rbw-results p,.rbw-credits{font:11px/1.4 system-ui,sans-serif;margin:4px 0;opacity:.85}.rbw-credits a{color:inherit}`
    document.head.appendChild(style)
    const info = document.createElement('p')
    info.textContent = `${stats.objects.toLocaleString()} objects, ${stats.meshes.toLocaleString()} meshes (size ${sizeName}), ${
        useLod ? `${stats.lods.toLocaleString()} of them LODs` : 'no LOD'}${useStatic ? ', static' : ''}. Loaded in ${stats.load} ms, placed in ${stats.build} ms, added in ${stats.add} ms.`
    results.appendChild(info)
    const table = document.createElement('div')
    results.appendChild(table)
    const creditsEl = document.createElement('div')
    creditsEl.className = 'rbw-credits'
    creditsEl.innerHTML = 'Assets: ' + credits.map(([what, who, url, lic]) => `<a href="${url}" target="_blank" rel="noopener">${what}</a> by ${who}, ${lic}`).join('; ')
    const state = {size: sizeName, lod: useLod, static: useStatic, frames: 60, running: false}
    const reload = (key: string, value: string) => {
        const url = new URL(location.href)
        url.searchParams.set(key, value)
        location.href = url.toString()
    }
    const showRows = (rows: BenchRow[]) => {
        const f = (x: number | undefined, d = 1) => x === undefined ? '–' : x.toFixed(d)
        table.innerHTML = `<table><tr><th></th><th>draws</th><th>tris</th><th>CPU ms</th><th>GPU ms</th><th>frame ms</th><th>fps</th></tr>${
            rows.map(r => `<tr><td>${r.config}</td><td>${r.draws.toLocaleString()}</td><td>${(r.triangles / 1e6).toFixed(1)} M</td><td>${f(r.cpu)}</td><td>${f(r.gpu)}</td><td>${f(r.frame)}</td><td>${f(r.fps, 0)}</td></tr>`).join('')
        }</table><p>Median of ${state.frames} frames along the same path. CPU: preRender to postRender, without waiting for the GPU. GPU: timer query (Chrome, where available). Frame: until the GPU is done (gl.finish), and at least the longer of CPU and GPU (gl.finish returns at once in some browsers).</p>`
        ;(window as any).benchmarkRows = rows
    }
    createExampleCard(viewer, {
        description: [
            'An open world assembled at runtime from separate copies of catalog models, as a level editor or a game spawns it. RenderBatchingPlugin draws the copies of each part as one instanced draw per chunk.',
            'Trees, rocks and plants are three.js LODs of the catalog\'s three levels of detail: each copy is drawn at its own level, in the batch of that level.',
            'Benchmark flies the same path four times, with batching and post-processing (SSAO, SSR, bloom, TAA) on and off.',
        ],
        actions: [
            {type: 'dropdown', label: 'Size', property: [state, 'size'], children: Object.keys(sizes).map(s => ({label: s, value: s})), onChange: () => reload('size', state.size)},
            {type: 'checkbox', label: 'LOD (reload)', property: [state, 'lod'], onChange: () => reload('lod', state.lod ? '1' : '0')},
            {type: 'checkbox', label: 'Static props (reload)', property: [state, 'static'], onChange: () => reload('static', state.static ? '1' : '0')},
            {type: 'checkbox', label: 'Batching', property: [batching, 'enabled']},
            {type: 'checkbox', label: 'Post-processing', property: [postState, 'on'], onChange: () => setPost(postState.on)},
            {type: 'folder', label: 'Views', children: (Object.keys(views) as ViewName[]).map(v => ({type: 'button', label: v, value: () => setView(v)}))},
            {type: 'button', label: 'Benchmark', value: async() => {
                if (state.running) return
                state.running = true
                try {
                    showRows(await benchmark(state.frames, s => table.textContent = 'Running: ' + s))
                } finally {
                    state.running = false
                }
            }},
        ],
        content: [results, creditsEl],
    })
}

_testStart()
init().finally(_testFinish)
