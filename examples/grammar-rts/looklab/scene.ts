import {
    type BufferGeometry, Color, CylinderGeometry, DoubleSide, IcosahedronGeometry, type IMaterial, type InstancedMesh, LatheGeometry, Matrix4, Mesh, Object3D, PhysicalMaterial, PlaneGeometry,
    RepeatWrapping, SRGBColorSpace, TextureLoader, Vector2, Vector3,
} from 'threepipe'
import {Ground} from '../sim/map.js'
import type {Building, World} from '../sim/world.js'
import {buildKit} from '../keyart/kit.js'
import {GardenPlants, KeyartMeadow, meadowMaterials} from '../keyart/meadow.js'
import {bit, ITEM} from '../view/figure-rig.js'
import {FigureCrowds} from '../view/figures.js'
import {blossom, bush, type BushKind, random, Tris, tuft} from './plants.js'
import {dressMaterial, KIND, type Surface} from './style.js'

// The look lab's one scene: a cottage of the architecture kit in a fenced garden, a paved lane before it, a stream
// along the near edge, a few people. The key art's own parts (the kit's loader and yard, the ported meadow and its
// shrubs, the period figures) on a small patch of made-up map. The last ingredient's planting (turf, thick bushes,
// flowers, pots and barrels) is a group of its own, drawn as far as its strength.

const T = 2, N = 26
/** the cottage's place, the lane and the stream's bank (metres; the cottage's front faces -z, toward the lane) */
export const HOME = {x: 25, z: 25}
const LANE: [number, number] = [15.7, 17.9]
const bank = (x: number) => 14.0 + 0.5 * Math.sin(x * 0.42) + 0.25 * Math.sin(x * 1.1 + 1)

const {sin, cos, PI, min} = Math
const tau = PI * 2

function patch(): World {
    const heights = new Float32Array((N + 1) * (N + 1))
    const ground = new Uint8Array(N * N)
    for (let z = 0; z <= N; z++) for (let x = 0; x <= N; x++) heights[z * (N + 1) + x] = z * T < 13 ? -0.9 : 0
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) ground[z * N + x] = z * T < 14 ? Ground.Water : Ground.Grass
    return {map: {w: N, h: N, seed: 1, heights, ground, waterLevel: -0.42, starts: [], nodes: []}, buildings: new Map(), players: [{colour: 1}]} as unknown as World
}

type V3 = [number, number, number]

/** A hewn board or post from a to b, w wide and h thick: worn edges lighter than its faces, never quite straight (UVs in metres) */
export function board(out: Tris, rand: () => number, a: Vector3, b: Vector3, w: number, h: number, up = new Vector3(0, 1, 0)) {
    const d = b.clone().sub(a), len = d.length()
    d.divideScalar(len)
    const side = new Vector3().crossVectors(d, up).normalize(), top = new Vector3().crossVectors(side, d), e = min(w, h) * 0.2, steps = Math.max(2, Math.round(len / 0.4)), v0 = rand() * 5, tone = 0.86 + rand() * 0.28
    // the section: a rectangle with its corners cut
    const ring = [[-w / 2 + e, -h / 2], [w / 2 - e, -h / 2], [w / 2, -h / 2 + e], [w / 2, h / 2 - e], [w / 2 - e, h / 2], [-w / 2 + e, h / 2], [-w / 2, h / 2 - e], [-w / 2, -h / 2 + e]]
    const rings: V3[][] = []
    for (let i = 0; i <= steps; i++) {
        const t = i / steps * len, k = 1 + (rand() - 0.5) * 0.16, ox = (rand() - 0.5) * 0.014, oy = (rand() - 0.5) * 0.014
        rings.push(ring.map(([x, y]) => a.clone().addScaledVector(d, t).addScaledVector(side, x * k + ox).addScaledVector(top, y * k + oy).toArray() as V3))
    }
    for (let i = 0; i < steps; i++) for (let j = 0; j < 8; j++) {
        const q = (j + 1) % 8, u0 = i / steps * len / 1.2, u1 = (i + 1) / steps * len / 1.2, y0 = v0 + j * 0.06, y1 = y0 + 0.07
        out.quad(rings[i][q], rings[i][j], rings[i + 1][j], rings[i + 1][q], tone * (j % 2 ? 1.28 : 1), [[y1, u0], [y0, u0], [y0, u1], [y1, u1]])
    }
    // the sawn ends, pale
    for (const [c, flip] of [[rings[0], false], [rings[steps], true]] as const) for (let j = 1; j < 7; j++) {
        const f = flip ? [c[0], c[j + 1], c[j]] : [c[0], c[j], c[j + 1]]
        out.quad(f[0], f[1], f[2], f[2], 1.3, [[0, 0], [0.05, 0], [0.05, 0.05], [0.05, 0.05]])
    }
}

/** A laid stone: four uneven corners, a chamfer that catches the light, its sides into the ground */
export function flag(out: Tris, rand: () => number, x: number, z: number, w: number, d: number, y: number) {
    const j = () => (rand() - 0.5) * 0.045, c = [[x + j(), z + j()], [x + j(), z + d + j()], [x + w + j(), z + d + j()], [x + w + j(), z + j()]], tone = 0.68 + rand() * 0.5
    const mx = x + w / 2, mz = z + d / 2, inn = c.map(([a, b]) => [a + Math.sign(mx - a) * 0.028, b + Math.sign(mz - b) * 0.028]), tilt = c.map(() => y + (rand() - 0.5) * 0.012)
    const uv = (a: number[]): [number, number] => [a[0] * 0.8 + tone * 7, a[1] * 0.8], top = inn.map((a, i): V3 => [a[0], tilt[i], a[1]])
    out.quad(top[0], top[1], top[2], top[3], tone, inn.map(uv))
    for (let i = 0; i < 4; i++) {
        const k = (i + 1) % 4, e0: V3 = [c[i][0], tilt[i] - 0.022, c[i][1]], e1: V3 = [c[k][0], tilt[k] - 0.022, c[k][1]]
        out.quad(top[k], top[i], e0, e1, tone * 1.3, [uv(inn[k]), uv(inn[i]), uv(c[i]), uv(c[k])])
        out.quad(e1, e0, [c[i][0], y - 0.09, c[i][1]], [c[k][0], y - 0.09, c[k][1]], tone * 0.7, [uv(c[k]), uv(c[i]), uv(c[i]), uv(c[k])])
    }
}

export interface Lab {
    root: Object3D
    /** the last ingredient's planting drawn up to `k` (0..1) */
    density(k: number): void
    /** the people in their dull or their bright clothes */
    clothes(k: number): void
    triangles: number
}

/** `house`: its cottage too (22 MB of photos); without it all else is the same */
export async function buildScene(phone: boolean, house = true, /** its lawn and its bushes too: 70 MB. Without them all else stands where it stood */ planted = true): Promise<Lab> {
    const root = new Object3D(), world = patch(), m = world.map, rand = random(11)
    root.name = 'Look lab'
    const image = async(url: string, repeat: number) => {
        const t = await new TextureLoader().loadAsync(url)
        t.colorSpace = SRGBColorSpace
        t.wrapS = t.wrapT = RepeatWrapping
        t.anisotropy = 8
        t.repeat.setScalar(repeat)
        return t
    }
    const mat = (name: string, o: ConstructorParameters<typeof PhysicalMaterial>[0], s: Surface) => {
        const x = new PhysicalMaterial({roughness: 0.9, ...o})
        x.name = name
        dressMaterial(x as unknown as IMaterial, s)
        return x
    }
    const add = (o: Mesh | InstancedMesh, cast = true, to = root) => { o.castShadow = cast; o.receiveShadow = true; to.add(o); return o }
    const [turfMap, soilMap, rockMap, woodMap] = await Promise.all([
        image(new URL('../textures/meadow.jpg', import.meta.url).href, 1 / 3.2), image(new URL('../textures/soil.jpg', import.meta.url).href, 1 / 3.2),
        image(new URL('../photos/rock-boulder-dry-colour.webp', import.meta.url).href, 1),
        image(new URL('../photos/rough-wood-colour.webp', import.meta.url).href, 1),
    ])

    // ── the ground (its bank sloping under the stream), the lane's bed, the stream
    const size = N * T, g = new PlaneGeometry(size, size, 208, 208).rotateX(-PI / 2).translate(size / 2, 0, size / 2)
    const pos = g.attributes.position, uv = g.attributes.uv
    for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i), d = bank(x) - z
        pos.setY(i, d > 0 ? -min(1.1, d * 0.9) : 0.02 * sin(x * 0.9) * sin(z * 0.7))
        uv.setXY(i, x, z)
    }
    g.computeVertexNormals()
    add(new Mesh(g, mat('Lawn', {color: '#c6d2bc', map: turfMap, roughness: 1}, {kind: KIND.green, ref: 0.15})), false)
    const bed = new PlaneGeometry(size, LANE[1] - LANE[0] + 0.1).rotateX(-PI / 2).translate(size / 2, 0.03, (LANE[0] + LANE[1]) / 2)
    const buv = bed.attributes.uv, bp = bed.attributes.position
    for (let i = 0; i < buv.count; i++) buv.setXY(i, bp.getX(i), bp.getZ(i))
    add(new Mesh(bed, mat('Lane bed', {color: '#b7a894', map: soilMap}, {kind: KIND.plain, clean: '#7f8a72'})), false)
    const water = new PlaneGeometry(size, 16).rotateX(-PI / 2).translate(size / 2, m.waterLevel, 7)
    add(new Mesh(water, mat('Stream', {color: new Color(0.03, 0.06, 0.06), roughness: 0.12}, {kind: KIND.water, shore: 14.2})), false)

    // ── the flagstones of the lane, in rows, and of the path from the gate to the door
    const stones = new Tris()
    for (let z = LANE[0] + 0.05; z < LANE[1] - 0.2;) {
        const d = 0.36 + rand() * 0.12
        for (let x = rand() * 0.4; x < size;) {
            const w = 0.38 + rand() * 0.4
            if (rand() > 0.02) flag(stones, rand, x, z, w - 0.035, d - 0.035, 0.075 + rand() * 0.02)
            x += w
        }
        z += d
    }
    for (let z = LANE[1] + 0.05, row = 0; z < 22.55; row++) {
        const d = 0.36 + rand() * 0.14, split = row % 2 ? 0.42 + rand() * 0.12 : 0.6 + rand() * 0.12
        flag(stones, rand, HOME.x - 0.56, z, split - 0.035, d - 0.035, 0.06 + rand() * 0.02)
        flag(stones, rand, HOME.x - 0.56 + split, z, 1.12 - split - 0.035, d - 0.035, 0.06 + rand() * 0.02)
        z += d
    }
    add(stones.mesh('Flagstones', mat('Flagstones', {color: '#ead9be', map: rockMap, vertexColors: true}, {kind: KIND.paving, clean: '#aca2ac'})))

    // ── the cottage: the kit, as the key art loads it (the lab has its own fence and path, made to be seen close)
    const home = {id: 6, kind: 'building', type: 'house', owner: 0, tx: 9, tz: 9, w: 7, h: 7, rot: 0, x: HOME.x, z: HOME.z, y: 0, done: true} as unknown as Building
    const kit = await buildKit(world, [home], [], !house)
    root.add(kit.object)
    const surfaces: Record<string, Surface> = {
        lime: {kind: KIND.plaster, clean: '#f3e6cc'}, thatch: {kind: KIND.thatch}, oak: {kind: KIND.painted, clean: '#ae8062'},
        stone: {kind: KIND.painted, clean: '#b3aab4'}, brick: {kind: KIND.painted, clean: '#cc7a5c'}, slate: {kind: KIND.painted, clean: '#7d84a0'},
        paint: {kind: KIND.painted, accent: '#f27f66'}, iron: {kind: KIND.painted, clean: '#6a6e74'}, Glass: {kind: KIND.glass},
    }
    // (iron as worn grey iron: a bare metal has nothing to shine with here, and was black)
    kit.object.traverse((c: any) => { if (c.material?.name === 'iron') c.material.metalness = 0.1 })
    kit.object.traverse((c: any) => { if (c.material) dressMaterial(c.material, surfaces[c.material.name] ?? {kind: KIND.plain}) })

    // ── the fence: hewn posts and two split rails, the gate's gap at the path
    const timber = mat('Fence wood', {color: '#9c7d62', map: woodMap, vertexColors: true}, {kind: KIND.painted, clean: '#bd8a68'}), fence = new Tris()
    const F = {x0: 18.4, x1: 31.6, z0: 18.5, z1: 31.6}, V = (x: number, y: number, z: number) => new Vector3(x, y, z)
    const run = (ax: number, az: number, bx: number, bz: number) => {
        const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 1.9))
        for (let i = 0; i <= n; i++) {
            const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n, lean = (rand() - 0.5) * 0.07
            board(fence, rand, V(x, -0.1, z), V(x + lean, 1.02 + rand() * 0.14, z + lean), 0.125, 0.115, V(1, 0, 0.2))
            if (i < n) for (const y of [0.42, 0.8]) board(fence, rand, V(x - (bx - ax) / n * 0.04, y + (rand() - 0.5) * 0.09, z - (bz - az) / n * 0.04), V(ax + (bx - ax) * (i + 1.04) / n, y + (rand() - 0.5) * 0.09, az + (bz - az) * (i + 1.04) / n), 0.05, 0.12)
        }
    }
    run(F.x0, F.z0, HOME.x - 0.85, F.z0); run(HOME.x + 0.85, F.z0, F.x1, F.z0); run(F.x1, F.z0, F.x1, F.z1); run(F.x1, F.z1, F.x0, F.z1); run(F.x0, F.z1, F.x0, F.z0)
    add(fence.mesh('Fence', timber))

    // ── the key art's meadow and shrubs (the "before" planting)
    const mats = meadowMaterials()
    dressMaterial(mats.Blades as unknown as IMaterial, {kind: KIND.green, ref: 0.2})
    dressMaterial(mats.Leaves as unknown as IMaterial, {kind: KIND.leaf, ref: 0.2})
    dressMaterial(mats.Bloom as unknown as IMaterial, {kind: KIND.flower})
    dressMaterial(mats.Oak as unknown as IMaterial, {kind: KIND.painted, clean: '#a07a62'})
    const laneBox = {x0: 0, x1: size, z0: LANE[0], z1: LANE[1], kind: 'wall' as const}
    const meadow = new KeyartMeadow(world, mats, {areas: [[HOME.x, HOME.z - 2, 18]], obstacles: [...kit.obstacles.filter(o => o.kind === 'wall'), laneBox, {x0: F.x0, x1: F.x1, z0: F.z0, z1: F.z1, kind: 'lot' as const}], skip: new Set()})
    meadow.build()
    root.add(meadow.root)
    const plants = new GardenPlants(mats, 5)
    for (const [x, z, r] of [[21.6, 21.8, 0.6], [28.4, 21.9, 0.65], [30.3, 20.0, 0.6]]) plants.shrub(x, 0, z, r)
    plants.tree(30.4, 0, 27.4, 1.8)
    plants.finish()
    root.add(plants.root)

    // ── two cloths over the fence and a bucket: dull now, the accents' place
    const cloth = (x: number, z: number, w: number, name: string, dull: string, accent: string) => {
        const c = new PlaneGeometry(w, 1.1, 12, 10), cp = c.attributes.position
        for (let i = 0; i < cp.count; i++) {
            const u = cp.getX(i), v = cp.getY(i), side = v > 0 ? 1 : -1
            cp.setXYZ(i, x + u, 0.93 - Math.abs(v) * 0.98 + 0.012 * sin(u * 9), z + side * min(0.07, Math.abs(v) * 0.6) + 0.03 * sin(u * 11) * Math.abs(v))
        }
        c.computeVertexNormals()
        add(new Mesh(c, mat(name, {color: dull, side: DoubleSide}, {kind: KIND.painted, accent})))
    }
    cloth(28.4, 18.5, 0.95, 'Cloth yellow', '#a08a5a', '#ffd02e')
    cloth(21.4, 18.5, 0.8, 'Cloth coral', '#84604e', '#ff8a70')

    // ── people: the game's period figures, standing about
    const crowd = new FigureCrowds(x => dressMaterial(x as unknown as IMaterial, {kind: KIND.figure}), 8)
    for (const x of crowd.meshes) root.add(x)
    const folk: ['folkMan' | 'folkWoman', number, number, number, string, number, string, string, string][] = [
        ['folkWoman', 27.0, 17.0, 2.5, 'idle', bit(ITEM.bonnet) + bit(ITEM.basket), '#6b604f', '#f7c62f', '#fbf3ea'],
        ['folkMan', 26.0, 16.6, -1.0, 'gather', bit(ITEM.felt), '#5a5e42', '#5d7fd0', '#f4e8dc'],
        ['folkMan', 23.0, 21.5, -1.2, 'hoe', bit(ITEM.cap) + bit(ITEM.hoe), '#7d6a55', '#f28468', '#efe6e4'],
        ['folkWoman', 30.5, 17.3, -1.5, 'walk', bit(ITEM.bonnet), '#4f4a44', '#f58f78', '#fdf6ee'],
    ]
    const clothes = (k: number) => {
        for (const [kind, x, z, turn, clip, mask, dull, bright, linen] of folk) {
            crowd.push(kind, new Matrix4().makeRotationY(turn).setPosition(x, 0.08, z), crowd.row(clip, 0.35), {
                mask, coat: new Color(dull).lerp(new Color(bright), k), skin: new Color('#c98f6b'), hair: new Color('#5a3a26'), cloth: new Color('#8a7f6c').lerp(new Color(linen), k),
            })
        }
        crowd.flush()
    }
    clothes(0)

    // ── the last ingredient: hardly any bare ground
    const dense = new Object3D()
    dense.name = 'Dense planting'
    root.add(dense)
    const inHouse = (x: number, z: number) => Math.abs(x - HOME.x) < 3.9 && Math.abs(z - HOME.z - 0.9) < 3.1
    const onPath = (x: number, z: number) => z > LANE[0] - 0.05 && z < LANE[1] + 0.05 || Math.abs(x - HOME.x) < 0.62 && z < HOME.z && z > LANE[1] - 0.1
    const free = (x: number, z: number) => !inHouse(x, z) && !onPath(x, z) && z > bank(x) + 0.1
    const inBed = (x: number, z: number) => x > 19.7 && x < 22.5 && z > 19.6 && z < 21.3
    const leafMat = mat('Bush leaves', {vertexColors: true, side: DoubleSide}, {kind: KIND.leaf, ref: 0.19})
    const grassMat = mat('Turf', {vertexColors: true, side: DoubleSide, roughness: 1}, {kind: KIND.green, ref: 0.17})
    const petals = new Tris(), UP = new Vector3(0, 1, 0)
    // turf over all the ground in sight: dark at the foot, light at the tip, longer in the lush patches
    const turf = new Tris(), blades = phone ? 120000 : 520000
    for (let i = 0; i < blades; i++) {
        // (thinner toward the far edge)
        const x = HOME.x + (rand() - 0.5) * 44, z = 13.6 + (rand() < 0.62 ? rand() * 14 : rand() * 32)
        if (!free(x, z) || inBed(x, z)) continue
        const lush = 0.5 + 0.5 * sin(x * 1.7 + sin(z * 1.3)) * sin(z * 1.1), h = 0.06 + rand() * 0.08 + lush * lush * 0.12, a = rand() * tau, w = 0.012 + rand() * 0.01, lean = h * 0.9
        const y = 0.02 * sin(x * 0.9) * sin(z * 0.7), t = 0.72 + rand() * 0.5
        turf.tri([x - cos(a) * w, y, z - sin(a) * w], [x + cos(a) * w, y, z + sin(a) * w], [x + (rand() - 0.5) * lean, y + h, z + (rand() - 0.5) * lean],
            [0.066 * t, 0.11 * t, 0.028 * t], [0.066 * t, 0.11 * t, 0.028 * t], [0.18 * t, 0.3 * t, 0.075 * t], [0, 1, 0])
    }
    const turfMesh = (planted ? turf : new Tris()).mesh('Turf', grassMat, false)
    dense.add(turfMesh)
    // tufts of long grass: against the fence and the bank, and about the lawn
    const tufts = new Tris()
    for (let i = 0; i < 620; i++) {
        const k = i % 5
        const [x, z] = k === 0 ? [F.x0 + rand() * 13.2, F.z0 + (rand() - 0.5) * 0.4] : k === 1 ? [rand() < 0.5 ? F.x0 : F.x1, F.z0 + rand() * 13] : k === 2 ? [12 + rand() * 26, 14.3 + rand() * 0.5] : [6 + rand() * 38, 18 + rand() * 26]
        if (free(x, z) && !inBed(x, z)) tuft(tufts, rand, x, 0, z, 0.2 + rand() * 0.22)
    }
    const tuftMesh = (planted ? tufts : new Tris()).mesh('Tufts', grassMat)
    dense.add(tuftMesh)

    // bushes of three kinds, in a shuffled order (a lower strength plants fewer)
    const spots: [BushKind, number, number, number][] = [
        ['flowering', 26.5, 19.2, 0.55], ['round', 30.6, 20.0, 0.75], ['tall', 28.0, 22.85, 0.5], ['flowering', 19.3, 23.3, 0.75], ['round', 29.9, 24.2, 0.8], ['tall', 22.0, 22.85, 0.5],
        ['round', 33.2, 19.7, 0.9], ['flowering', 32.8, 22.6, 0.85], ['round', 30.2, 27.4, 0.95], ['round', 19.4, 26.4, 0.95], ['tall', 29.2, 22.7, 0.45], ['flowering', 16.9, 20.4, 0.8],
        ['round', 34.6, 24.6, 1.15], ['round', 34, 28.4, 1.2], ['tall', 30.9, 18.95, 0.5], ['round', 15.4, 24.6, 1.1], ['flowering', 16.5, 28.2, 1.0], ['round', 23.4, 33.4, 1.2], ['round', 28.6, 34, 1.3], ['flowering', 19.8, 34, 1.1],
        ['round', 32.6, 34, 1.2], ['tall', 28.8, 14.75, 0.5], ['tall', 24.6, 14.7, 0.42], ['round', 20.6, 14.95, 0.5], ['tall', 33, 14.7, 0.5], ['flowering', 17.4, 15, 0.45], ['round', 36.6, 18.9, 0.9], ['round', 38, 22.6, 1.2],
        ['round', 12.6, 20.4, 1.1], ['tall', 36.4, 14.8, 0.5], ['tall', 21.1, 22.85, 0.42], ['round', 12, 28, 1.3], ['round', 14.5, 34, 1.3], ['round', 38.5, 29, 1.3], ['tall', 19.0, 19.1, 0.4],
    ]
    const bushes: Mesh[] = spots.map(([kind, x, z, r]) => { const t = new Tris(); bush(t, petals, rand, kind, x, 0, z, r); const m0 = (planted ? t : new Tris()).mesh('Bush ' + kind, leafMat); return m0 })
    // a small tree off the garden's corner, its shade over the grass
    const crown = new Tris(), none = new Tris()
    for (const [x, y, z, r] of [[15.7, 2.2, 23.0, 0.95], [16.7, 2.6, 23.5, 0.9], [15.2, 2.8, 24.0, 0.95], [16.1, 3.4, 23.4, 0.9]]) bush(crown, none, rand, 'round', x, y, z, r)
    bushes.splice(6, 0, crown.mesh('Tree crown', leafMat))
    const trunk = add(new Mesh(new CylinderGeometry(0.08, 0.15, 3.0, 9).translate(15.9, 1.5, 23.4), mats.Oak), true, dense)
    for (const b of bushes) dense.add(b)

    // flower beds along the front wall and inside the fence, thick with blossom; drifts over the lawn, behind the house too
    const flower = (x: number, z: number, h: number, r: number) => blossom(petals, new Vector3(x, h, z), new Vector3((rand() - 0.5) * 0.7, 1, -rand() * 0.7).normalize(), r, rand() * tau), beds = new Tris()
    for (const [x0, x1, z0, z1, n] of [[21.5, 24.0, 22.35, 22.95, 95], [25.95, 28.5, 22.35, 22.95, 95], [F.x0 + 0.2, 24.0, 18.75, 19.25, 110], [26.0, F.x1 - 0.2, 18.75, 19.25, 110], [18.7, 24, 18.02, 18.35, 60], [26.2, 34, 18.02, 18.35, 80]]) {
        for (let i = 0; i < n; i++) { const x = x0 + rand() * (x1 - x0), z = z0 + rand() * (z1 - z0), h = 0.16 + rand() * 0.2; flower(x, z, h, 0.05 + rand() * 0.03); if (i % 2) tuft(beds, rand, x, 0, z, h * 0.95, 6) }
    }
    for (let i = 0; i < 90; i++) {
        const cx = HOME.x + (rand() - 0.5) * 36, cz = 14.4 + rand() * 27
        for (let j = 0; j < 13; j++) { const a = rand() * tau, d = Math.sqrt(rand()) * 0.8, x = cx + cos(a) * d, z = cz + sin(a) * d; if (free(x, z) && !inBed(x, z)) flower(x, z, 0.14 + rand() * 0.12, 0.04 + rand() * 0.025) }
    }
    const bedMesh = beds.mesh('Bed leaves', grassMat), flowers = petals.mesh('Blossom', mats.Bloom, false)
    dense.add(bedMesh, flowers)

    // the props: pots, barrels, a woodpile, a kitchen bed, a bench, a line of washing, stones at the bank
    const props: Object3D[] = []
    const prop = (o: BufferGeometry | Mesh, material?: PhysicalMaterial) => { const x = add(o instanceof Mesh ? o : new Mesh(o, material), true, dense); props.push(x); return x }
    const clay = mat('Clay pots', {color: '#a5694a', map: rockMap, side: DoubleSide}, {kind: KIND.painted, clean: '#dc9a72'}), yellow = mat('Glazed pots', {color: '#97854d', side: DoubleSide}, {kind: KIND.painted, accent: '#ffce2b'})
    const barrel = mat('Barrels', {color: '#8a6040', map: woodMap}, {kind: KIND.painted, clean: '#b9794f'}), pale = mat('Bank stones', {color: '#a8a095', map: rockMap}, {kind: KIND.painted, clean: '#a59cb4'})
    const potted = new Tris(), potBlossom = new Tris()
    for (const [x, z, s, y] of [[24.05, 22.2, 1.25, 1], [25.95, 22.2, 1.25, 0], [23.95, 19.35, 1.35, 1], [26.1, 20.4, 1.0, 0], [28.95, 22.1, 1.1, 1], [30.6, 21.4, 1.2, 0], [22.9, 18.25, 0.9, 1]]) {
        prop(new LatheGeometry([[0.12, 0], [0.2, 0.12], [0.23, 0.3], [0.17, 0.42], [0.2, 0.46], [0.16, 0.44], [0.12, 0.36]].map(([a, b]) => new Vector2(a * s, b * s)), 20).translate(x, 0, z), y ? yellow : clay)
        bush(potted, potBlossom, rand, 'flowering', x, 0.34 * s, z, 0.27 * s)
    }
    prop(potted.mesh('Potted plants', leafMat))
    prop(potBlossom.mesh('Potted blossom', mats.Bloom, false))
    for (const [x, z] of [[21.1, 23.4], [20.95, 24.2]]) prop(new LatheGeometry([[0, 0], [0.24, 0], [0.31, 0.4], [0.25, 0.82], [0.22, 0.82], [0.2, 0.76], [0, 0.76]].map(([a, b]) => new Vector2(a, b)), 18).translate(x, 0, z), barrel)
    const wood = new Tris()
    for (let i = 0; i < 18; i++) board(wood, rand, V(29.0 + (i % 6) * 0.17 + (i > 11 ? 0.17 : i > 5 ? 0.085 : 0), 0.1 + Math.floor(i / 6) * 0.15, 25.3), V(29.0 + (i % 6) * 0.17 + (i > 11 ? 0.17 : i > 5 ? 0.085 : 0), 0.1 + Math.floor(i / 6) * 0.15, 26.4), 0.15, 0.14)
    // the kitchen bed's edge boards and the washing line's posts
    for (const [a, b] of [[V(19.7, 0.1, 19.6), V(22.5, 0.1, 19.6)], [V(22.5, 0.1, 19.6), V(22.5, 0.1, 21.3)], [V(22.5, 0.1, 21.3), V(19.7, 0.1, 21.3)], [V(19.7, 0.1, 21.3), V(19.7, 0.1, 19.6)]]) board(wood, rand, a, b, 0.06, 0.26)
    const L0 = V(26.9, 0, 21.4), L1 = V(30.3, 0, 21.0)
    for (const p of [L0, L1]) board(wood, rand, p, p.clone().setY(1.95), 0.1, 0.1, V(1, 0, 0))
    prop(wood.mesh('Hewn wood', timber))
    const soil = new PlaneGeometry(2.7, 1.6, 27, 40).rotateX(-PI / 2), sp0 = soil.attributes.position
    for (let i = 0; i < sp0.count; i++) sp0.setY(i, 0.12 + 0.05 * cos(sp0.getZ(i) * tau / 0.53) + rand() * 0.015)
    soil.computeVertexNormals()
    prop(soil.translate(21.1, 0, 20.45), mat('Bed soil', {color: '#7a5a48', map: soilMap}, {kind: KIND.painted, clean: '#8d6157'}))
    const greens = new Tris(), heads = new Tris()
    for (let row = 0; row < 3; row++) for (let i = 0; i < 8; i++) {
        const x = 19.95 + i * 0.33 + rand() * 0.05, z = 19.92 + row * 0.53
        if (row === 1) for (let k = 0; k < 4; k++) blossom(heads, V(x + (rand() - 0.5) * 0.16, 0.3 + rand() * 0.12, z + (rand() - 0.5) * 0.16), UP.clone(), 0.07, rand() * tau)
        bush(greens, none, rand, 'round', x, 0.12, z, row === 1 ? 0.1 : 0.15)
    }
    const cabbages = greens.mesh('Kitchen greens', leafMat)
    cabbages.geometry.userData.leaf = 36
    prop(cabbages)
    prop(heads.mesh('Kitchen blossom', mats.Bloom, false))
    // the washing: the line sags, each cloth hangs in folds
    const rope = (t: number) => L0.clone().lerp(L1, t).setY(1.86 - 0.5 * t * (1 - t)), along = L1.clone().sub(L0).setY(0).normalize(), across = V(-along.z, 0, along.x)
    const line = new Tris()
    for (let i = 0; i < 12; i++) board(line, rand, rope(i / 12), rope((i + 1) / 12), 0.016, 0.016)
    prop(line.mesh('Line', timber))
    const washing: [number, number, number, Surface, string][] = [
        [0.06, 0.3, 1.0, {kind: KIND.plaster, clean: '#f6efe6'}, '#b5ab9b'], [0.36, 0.58, 0.82, {kind: KIND.painted, accent: '#ff8a70'}, '#84604e'], [0.64, 0.92, 0.95, {kind: KIND.painted, accent: '#ffd02e'}, '#a08a5a'],
    ]
    washing.forEach(([t0, t1, drop, surface, dull], i) => {
        const g0 = new PlaneGeometry(1, 1, 18, 10), cp = g0.attributes.position
        for (let k = 0; k < cp.count; k++) {
            const u = cp.getX(k) + 0.5, v = 0.5 - cp.getY(k), q = rope(t0 + (t1 - t0) * u), fold = 0.055 * sin(u * 21 + i) * (0.3 + v)
            q.addScaledVector(across, fold + 0.05 * v).setY(q.y - v * drop * (1 + 0.03 * sin(u * 6)))
            cp.setXYZ(k, q.x, q.y, q.z)
        }
        g0.computeVertexNormals()
        prop(g0, mat('Washing ' + i, {color: dull, side: DoubleSide}, surface))
    })
    // a bench by the door
    const seat = new Tris(), bx = 26.75
    board(seat, rand, V(bx, 0.45, 22.15), V(bx + 1.5, 0.45, 22.15), 0.18, 0.05); board(seat, rand, V(bx, 0.45, 21.95), V(bx + 1.5, 0.45, 21.95), 0.18, 0.05)
    for (const x of [bx + 0.15, bx + 1.35]) for (const z of [21.93, 22.17]) board(seat, rand, V(x, 0, z), V(x, 0.43, z), 0.07, 0.07, V(1, 0, 0))
    prop(seat.mesh('Bench', mat('Bench paint', {color: '#5c6f86', vertexColors: true}, {kind: KIND.painted, accent: '#5f8fe0'})))
    for (let i = 0; i < 26; i++) {
        const x = 12 + i * 1.02 + rand() * 0.5, r = 0.2 + rand() * 0.34, s = new IcosahedronGeometry(1, 3), sp = s.attributes.position
        for (let k = 0; k < sp.count; k++) { const q = 0.86 + 0.16 * sin(sp.getX(k) * 2.7 + i) * cos(sp.getZ(k) * 3.1 + i * 2); sp.setXYZ(k, sp.getX(k) * q, sp.getY(k) * q, sp.getZ(k) * q) }
        s.computeVertexNormals()
        prop(s.scale(r * 1.2, r * 0.7, r).translate(x, -0.15 + r * 0.25, bank(x) - 0.12 + rand() * 0.2), pale)
    }
    const density = (k: number) => {
        dense.visible = k > 0
        turfMesh.geometry.setDrawRange(0, Math.floor(turf.p.length / 9 * k) * 3)
        tuftMesh.geometry.setDrawRange(0, Math.floor(tufts.triangles * k) * 3)
        bushes.forEach((b, i) => { b.visible = i < bushes.length * k })
        trunk.visible = bushes.findIndex(b => b.name === 'Tree crown') < bushes.length * k
        props.forEach((p, i) => { p.visible = i < props.length * k })
        // the key art's soft shrubs give way to the thick ones
        plants.root.children.forEach(c => { if (c.name === 'Leaves') c.visible = k < 0.5 })
        for (const c of plants.root.children) if (c.name === 'Branches') c.visible = k < 0.5
    }
    density(0)
    let triangles = 0
    root.traverse((o: any) => { if (o.isMesh && o.geometry) triangles += (o.geometry.index?.count ?? o.geometry.attributes.position?.count ?? 0) / 3 * (o.isInstancedMesh ? o.count : 1) })
    return {root, density, clothes, triangles: Math.round(triangles)}
}
