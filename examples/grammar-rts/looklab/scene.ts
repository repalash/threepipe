import {
    BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, IcosahedronGeometry, type IMaterial, InstancedMesh, LatheGeometry, Matrix4, Mesh, Object3D,
    PhysicalMaterial, PlaneGeometry, Quaternion, RepeatWrapping, SRGBColorSpace, TextureLoader, Vector2, Vector3,
} from 'threepipe'
import {Ground} from '../sim/map.js'
import type {Building, World} from '../sim/world.js'
import {buildKit} from '../keyart/kit.js'
import {GardenPlants, KeyartMeadow, meadowMaterials} from '../keyart/meadow.js'
import {bit, ITEM} from '../view/figure-rig.js'
import {FigureCrowds} from '../view/figures.js'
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

function random(seed: number) {
    let a = seed >>> 0
    return () => {
        a = (a + 0x6D2B79F5) >>> 0
        let t = Math.imul(a ^ (a >>> 15), a | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}
const {sin, cos, PI, min, max} = Math
const tau = PI * 2

function patch(): World {
    const heights = new Float32Array((N + 1) * (N + 1))
    const ground = new Uint8Array(N * N)
    for (let z = 0; z <= N; z++) for (let x = 0; x <= N; x++) heights[z * (N + 1) + x] = z * T < 13 ? -0.9 : 0
    for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) ground[z * N + x] = z * T < 14 ? Ground.Water : Ground.Grass
    return {map: {w: N, h: N, seed: 1, heights, ground, waterLevel: -0.42, starts: [], nodes: []}, buildings: new Map(), players: [{colour: 1}]} as unknown as World
}

/** Triangles with a colour and a normal a corner */
class Tris {
    p: number[] = []
    n: number[] = []
    c: number[] = []
    tri(a: number[], b: number[], c: number[], col: number[], n: number[]) {
        this.p.push(...a, ...b, ...c)
        for (let i = 0; i < 3; i++) { this.n.push(...n); this.c.push(...col) }
    }
    mesh(name: string, m: PhysicalMaterial, shadows = true) {
        const g = new BufferGeometry()
        g.setAttribute('position', new Float32BufferAttribute(this.p, 3))
        g.setAttribute('normal', new Float32BufferAttribute(this.n, 3))
        g.setAttribute('color', new Float32BufferAttribute(this.c, 3))
        g.computeBoundingSphere()
        const mesh = new Mesh(g, m)
        mesh.name = name
        mesh.castShadow = shadows
        mesh.receiveShadow = true
        return mesh
    }
}

/** A thick bush: oval leaves in a shell over a few round lobes, lit as the round mass they make (not leaf by leaf) */
function bush(out: Tris, rand: () => number, x: number, y: number, z: number, r: number, squash = 0.85) {
    const lobes = [[0, 0, 0, 0.8]]
    // (uneven: some lobes low and wide, some up, so it is a bush and not a ball)
    const way = rand() * tau
    for (let i = 0; i < 9; i++) {
        const a = i * 2.4 + rand(), d = r * (0.55 + rand() * 0.6)
        lobes.push([cos(a) * d * (1 + 0.35 * cos(a - way)), (rand() - 0.5) * r * 1.0, sin(a) * d, 0.34 + rand() * 0.28])
    }
    const cy = y + r * 0.62, V = new Vector3(), A = new Vector3(), B = new Vector3(), up = new Vector3(0, 1, 0)
    for (const [lx, ly, lz, k] of lobes) {
        const R = r * k, n = Math.round(330 * R * R / 0.35) + 60
        for (let i = 0; i < n; i++) {
            const h = 2 * rand() - 1, a = rand() * tau, s = Math.sqrt(1 - h * h)
            V.set(cos(a) * s, h, sin(a) * s)
            const q = R * (0.84 + rand() * 0.2)
            const p = [x + lx + V.x * q, max(y + 0.02, cy + (ly + V.y * q) * squash), z + lz + V.z * q]
            // the leaf lies on the mass, tilted a little: its long way and its width
            A.set(rand() - 0.5, rand() - 0.5, rand() - 0.5).cross(V).normalize().addScaledVector(V, (rand() - 0.35) * 0.9).normalize()
            B.crossVectors(V, A).normalize()
            const l = 0.075 + rand() * 0.04, w = l * 0.56
            const at = (u: number, v: number) => [p[0] + A.x * u * l + B.x * v * w, p[1] + A.y * u * l + B.y * v * w, p[2] + A.z * u * l + B.z * v * w]
            const whole = new Vector3(lx + V.x * q, (ly + V.y * q) * 1.1, lz + V.z * q).normalize().lerp(V, 0.45).addScaledVector(up, 0.12).normalize()
            const tone = 0.78 + rand() * 0.4 + 0.12 * h, col = [0.09 * tone, 0.24 * tone, 0.05 * tone], nn = whole.toArray()
            const t0 = at(-1, 0), a1 = at(-0.3, 1), a2 = at(0.5, 0.75), t1 = at(1, 0), b2 = at(0.5, -0.75), b1 = at(-0.3, -1)
            out.tri(t0, b1, a1, col, nn); out.tri(b1, b2, a1, col, nn); out.tri(b2, a2, a1, col, nn); out.tri(b2, t1, a2, col, nn)
        }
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

export async function buildScene(phone: boolean): Promise<Lab> {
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
    const [turfMap, soilMap, rockMap] = await Promise.all([
        image(new URL('../textures/meadow.jpg', import.meta.url).href, 1 / 3.2), image(new URL('../textures/soil.jpg', import.meta.url).href, 1 / 3.2),
        image('https://files.threepipe.org/a/97e6f932f45220c1/rock_boulder_dry_diff_2k.jpg', 1),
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
    add(new Mesh(bed, mat('Lane bed', {color: '#b7a894', map: soilMap}, {kind: KIND.plain, clean: '#8f8390'})), false)
    const water = new PlaneGeometry(size, 16).rotateX(-PI / 2).translate(size / 2, m.waterLevel, 7)
    add(new Mesh(water, mat('Stream', {color: new Color(0.03, 0.06, 0.06), roughness: 0.12}, {kind: KIND.water})), false)

    // ── the lane's flagstones: rows of uneven slabs with chamfered tops
    const slab = new CylinderGeometry(0.66, 0.7071, 1, 4, 1).rotateY(PI / 4)
    slab.computeVertexNormals()
    const Q = new Quaternion(), P = new Vector3(), S = new Vector3(), Y = new Vector3(0, 1, 0), flags: Matrix4[] = []
    for (let row = 0, z = LANE[0] + 0.05; z < LANE[1] - 0.2; row++) {
        const d = 0.38 + rand() * 0.08
        for (let x = rand() * 0.4; x < size;) {
            const w = 0.4 + rand() * 0.34
            if (rand() > 0.03) flags.push(new Matrix4().compose(P.set(x + w / 2, 0.035 + rand() * 0.018, z + d / 2), Q.setFromAxisAngle(Y, (rand() - 0.5) * 0.05), S.set(w - 0.025, 0.09, d - 0.025)))
            x += w
        }
        z += d
    }
    const flagMap = rockMap.clone()
    flagMap.repeat.setScalar(0.3)
    const lane = new InstancedMesh(slab, mat('Lane flags', {color: '#ead9be', map: flagMap}, {kind: KIND.paving, clean: '#aca2ac'}), flags.length)
    const grey = new Color()
    flags.forEach((x, i) => { lane.setMatrixAt(i, x); lane.setColorAt(i, grey.setScalar(0.72 + rand() * 0.42)) })
    add(lane)

    // ── the cottage and its yard: the kit, as the key art loads it
    const home = {id: 6, kind: 'building', type: 'house', owner: 0, tx: 9, tz: 9, w: 7, h: 7, rot: 0, x: HOME.x, z: HOME.z, y: 0, done: true} as unknown as Building
    const kit = await buildKit(world, [home])
    root.add(kit.object, kit.yards)
    const surfaces: Record<string, Surface> = {
        lime: {kind: KIND.plaster, clean: '#f3e6cc'}, thatch: {kind: KIND.painted, clean: '#d3ad72'}, oak: {kind: KIND.painted, clean: '#96705a'},
        stone: {kind: KIND.painted, clean: '#b3aab4'}, brick: {kind: KIND.painted, clean: '#cc7a5c'}, slate: {kind: KIND.painted, clean: '#7d84a0'},
        paint: {kind: KIND.painted, accent: '#f27f66'}, iron: {kind: KIND.plain}, Glass: {kind: KIND.plain},
        'Yard fence': {kind: KIND.painted, clean: '#bd8a68'}, 'Yard pavers': {kind: KIND.paving, clean: '#aca2ac'},
    }
    for (const o of [kit.object, kit.yards]) o.traverse((c: any) => { if (c.material) dressMaterial(c.material, surfaces[c.material.name] ?? {kind: KIND.plain}) })

    // ── the key art's meadow and shrubs (the "before" planting)
    const mats = meadowMaterials()
    dressMaterial(mats.Blades as unknown as IMaterial, {kind: KIND.green, ref: 0.2})
    dressMaterial(mats.Leaves as unknown as IMaterial, {kind: KIND.leaf, ref: 0.2})
    dressMaterial(mats.Bloom as unknown as IMaterial, {kind: KIND.flower})
    dressMaterial(mats.Oak as unknown as IMaterial, {kind: KIND.painted, clean: '#8d6a72'})
    const laneBox = {x0: 0, x1: size, z0: LANE[0], z1: LANE[1], kind: 'wall' as const}
    const meadow = new KeyartMeadow(world, mats, {areas: [[HOME.x, HOME.z - 2, 18]], obstacles: [...kit.obstacles, laneBox], skip: new Set()})
    meadow.build()
    root.add(meadow.root)
    const plants = new GardenPlants(mats, 5)
    for (const [x, z, r] of [[21.6, 21.8, 0.6], [28.4, 21.9, 0.65], [30.3, 20.0, 0.6], [19.8, 24, 0.6]]) plants.shrub(x, 0, z, r)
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
    cloth(28.6, 18.25, 0.95, 'Cloth yellow', '#a08a5a', '#ffd02e')
    cloth(20.6, 18.25, 0.8, 'Cloth coral', '#84604e', '#ff8a70')

    // ── people: the game's period figures, standing about
    const crowd = new FigureCrowds(x => dressMaterial(x as unknown as IMaterial, {kind: KIND.figure}), 8)
    for (const x of crowd.meshes) root.add(x)
    const folk: ['folkMan' | 'folkWoman', number, number, number, string, number, string, string, string][] = [
        ['folkWoman', 27.0, 17.0, 2.5, 'idle', bit(ITEM.bonnet) + bit(ITEM.basket), '#6b604f', '#f7c62f', '#fbf3ea'],
        ['folkMan', 26.0, 16.6, -1.0, 'gather', bit(ITEM.felt), '#5a5e42', '#5d7fd0', '#f4e8dc'],
        ['folkMan', 22.0, 20.4, 0.6, 'hoe', bit(ITEM.cap) + bit(ITEM.hoe), '#7d6a55', '#f28468', '#efe6e4'],
        ['folkWoman', 31.6, 16.9, -1.5, 'walk', bit(ITEM.bonnet), '#4f4a44', '#f58f78', '#fdf6ee'],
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
    // turf: short blades lit like the ground they stand on, in the ground's own colour
    const turf = new Tris(), blades = phone ? 100000 : 420000
    for (let i = 0; i < blades; i++) {
        const x = HOME.x + (rand() - 0.5) * 40, z = 13.6 + rand() * 29
        if (!free(x, z)) continue
        const lush = 0.5 + 0.5 * sin(x * 1.7 + sin(z * 1.3)) * sin(z * 1.1), h = 0.07 + rand() * 0.09 + lush * 0.07, a = rand() * tau, w = 0.012 + rand() * 0.01, lean = h * 0.5
        const y = 0.02 * sin(x * 0.9) * sin(z * 0.7), t = 0.85 + rand() * 0.3
        turf.tri([x - cos(a) * w, y, z - sin(a) * w], [x + cos(a) * w, y, z + sin(a) * w], [x + (rand() - 0.5) * lean, y + h, z + (rand() - 0.5) * lean], [0.12 * t, 0.2 * t, 0.05 * t], [0, 1, 0])
    }
    const turfMesh = turf.mesh('Turf', mat('Turf', {vertexColors: true, side: DoubleSide, roughness: 1}, {kind: KIND.green, ref: 0.17}), false)
    dense.add(turfMesh)
    // bushes along the walls, the fence, the lane and the stream, in a shuffled order (a lower strength plants fewer)
    const spots: [number, number, number][] = [
        [21.9, 21.6, 0.75], [23.2, 21.7, 0.55], [27.0, 21.6, 0.6], [28.4, 21.7, 0.8], [29.6, 23.0, 0.7], [29.7, 25.4, 0.85], [30.2, 28.0, 0.9],
        [31.0, 19.2, 0.75], [30.9, 21.4, 0.6], [19.2, 19.4, 0.8], [18.9, 21.6, 0.7], [20.2, 22.9, 0.7], [19.6, 25.6, 0.9], [20.4, 28.6, 0.95],
        [33.0, 19.4, 0.95], [33.4, 22.4, 1.1], [34.4, 25.6, 1.2], [33.6, 29, 1.2], [16.4, 20.2, 1.0], [15.6, 23, 1.2], [16, 27, 1.3], [24, 32.8, 1.2], [28, 33.2, 1.3], [20.5, 33.4, 1.3], [32, 33, 1.3],
        [28.9, 15.1, 0.5], [24.6, 15.0, 0.42], [20.8, 14.9, 0.55], [33.2, 14.9, 0.55], [17.6, 15, 0.5], [36.2, 18.8, 1.0], [38, 22, 1.3], [13, 20, 1.2], [36.5, 15, 0.6],
    ]
    const leafMat = mat('Bush leaves', {vertexColors: true, side: DoubleSide}, {kind: KIND.leaf, ref: 0.19})
    const bushes: Mesh[] = spots.map(([x, z, r]) => { const t = new Tris(); bush(t, rand, x, 0, z, r); return t.mesh('Bush', leafMat) })
    // a small tree by the gable: its shade falls over the garden
    const crown = new Tris()
    for (const [x, y, z, r] of [[18.1, 2.5, 18.9, 0.95], [18.9, 3.0, 19.5, 0.9], [17.5, 3.1, 19.8, 0.95], [18.3, 3.7, 19.3, 0.85]]) bush(crown, rand, x, y, z, r)
    bushes.splice(6, 0, crown.mesh('Tree crown', leafMat))
    const trunk = add(new Mesh(new CylinderGeometry(0.08, 0.14, 3.2, 8).translate(18.2, 1.6, 19.3), mats.Oak), true, dense)
    for (const b of bushes) dense.add(b)
    // flowers in drifts, on stems
    const petals = new Tris()
    for (let i = 0; i < 64; i++) {
        const cx = HOME.x + (rand() - 0.5) * 24, cz = 14.3 + rand() * 12
        for (let j = 0; j < 16; j++) {
            const a = rand() * tau, d = Math.sqrt(rand()) * 0.75, x = cx + cos(a) * d, z = cz + sin(a) * d, y = 0.15 + rand() * 0.16, r = 0.035 + rand() * 0.02
            if (!free(x, z)) continue
            for (let k = 0; k < 5; k++) {
                const q = k * tau / 5 + a
                petals.tri([x, y, z], [x + cos(q + 0.5) * r, y + 0.012, z + sin(q + 0.5) * r], [x + cos(q - 0.5) * r, y + 0.012, z + sin(q - 0.5) * r], [0.9, 0.82, 0.6], [0, 1, 0])
            }
        }
    }
    const flowers = petals.mesh('Flower drifts', mats.Bloom, false)
    dense.add(flowers)
    // pots with plants, barrels, a woodpile, stones at the bank
    const props: Object3D[] = []
    const prop = (geometry: BufferGeometry, material: PhysicalMaterial) => { const o = add(new Mesh(geometry, material), true, dense); props.push(o); return o }
    const clay = mat('Clay pots', {color: '#a5694a', side: DoubleSide}, {kind: KIND.painted, clean: '#dc9a72'}), yellow = mat('Glazed pots', {color: '#97854d', side: DoubleSide}, {kind: KIND.painted, accent: '#ffce2b'})
    const barrel = mat('Barrels', {color: '#8a6040'}, {kind: KIND.painted, clean: '#b06c46'}), pale = mat('Bank stones', {color: '#a8a095', map: rockMap}, {kind: KIND.painted, clean: '#a59cb4'})
    const potted = new Tris()
    for (const [x, z, s, y] of [[24.0, 21.35, 1, 0], [26.0, 21.3, 0.85, 1], [23.4, 18.8, 1.1, 0], [26.7, 18.8, 0.9, 1], [29.2, 21.0, 0.8, 0], [30.2, 18.75, 1, 1], [22.3, 18.8, 0.7, 0]]) {
        prop(new LatheGeometry([[0.12, 0], [0.2, 0.12], [0.23, 0.3], [0.17, 0.42], [0.2, 0.46], [0.16, 0.44], [0.12, 0.36]].map(([a, b]) => new Vector2(a * s, b * s)), 18).translate(x, 0, z), y ? yellow : clay)
        bush(potted, rand, x, 0.36 * s, z, 0.24 * s, 1)
    }
    const pottedMesh = potted.mesh('Potted plants', leafMat)
    dense.add(pottedMesh)
    props.push(pottedMesh)
    for (const [x, z] of [[21.3, 23.3], [21.2, 24.1], [28.9, 23.6]]) prop(new LatheGeometry([[0, 0], [0.24, 0], [0.31, 0.4], [0.25, 0.82], [0.22, 0.82], [0.2, 0.76], [0, 0.76]].map(([a, b]) => new Vector2(a, b)), 16).translate(x, 0, z), barrel)
    for (let i = 0; i < 15; i++) prop(new CylinderGeometry(0.09, 0.09, 1.1, 9).rotateX(PI / 2).translate(29.1 + (i % 5) * 0.185 + (i > 9 ? 0.18 : i > 4 ? 0.09 : 0), 0.1 + Math.floor(i / 5) * 0.16, 26.9), barrel)
    for (let i = 0; i < 26; i++) {
        const x = 12 + i * 1.02 + rand() * 0.5, r = 0.2 + rand() * 0.34, s = new IcosahedronGeometry(1, 2), sp = s.attributes.position
        for (let k = 0; k < sp.count; k++) { const q = 0.86 + 0.16 * sin(sp.getX(k) * 2.7 + i) * cos(sp.getZ(k) * 3.1 + i * 2); sp.setXYZ(k, sp.getX(k) * q, sp.getY(k) * q, sp.getZ(k) * q) }
        s.computeVertexNormals()
        prop(s.scale(r * 1.2, r * 0.7, r).translate(x, -0.15 + r * 0.25, bank(x) - 0.12 + rand() * 0.2), pale)
    }
    const density = (k: number) => {
        dense.visible = k > 0
        turfMesh.geometry.setDrawRange(0, Math.floor(turf.p.length / 9 * k) * 3)
        flowers.geometry.setDrawRange(0, Math.floor(petals.p.length / 45 * k) * 15)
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
