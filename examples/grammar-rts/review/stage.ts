import {
    Color, CylinderGeometry, DoubleSide, IcosahedronGeometry, type IMaterial, LatheGeometry, Mesh, Object3D, PhysicalMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace, type Texture,
    TextureLoader, Vector2, Vector3,
} from 'threepipe'
import {blossom, bush, type BushKind, random, Tris, tuft} from '../looklab/plants.js'
import {flag} from '../looklab/scene.js'
import {dressMaterial, KIND, type Surface} from '../looklab/style.js'

// The look lab's garden (looklab/scene.ts), made round a piece of any size: lawn, turf and flowers up to its lot, a
// path to a paved lane before it, bushes and a tree about it, a stream along the near edge.

const {sin, cos, PI, min, max, abs} = Math, tau = PI * 2

export class Stages {
    private _maps?: Promise<Texture[]>
    private _made: {key: string, root: Promise<Object3D>} | null = null
    private _mats = new Map<string, PhysicalMaterial>()

    constructor(private _phone: boolean) {}

    private _mat(name: string, o: ConstructorParameters<typeof PhysicalMaterial>[0], s: Surface) {
        let m = this._mats.get(name)
        if (!m) {
            m = new PhysicalMaterial({roughness: 0.9, ...o})
            m.name = name
            m.userData.disposeOnIdle = false
            dressMaterial(m as unknown as IMaterial, s)
            this._mats.set(name, m)
        }
        return m
    }

    /** the stone of a table for small parts */
    stone() { return this._mat('Table', {color: '#ded6de'}, {kind: KIND.paving, clean: '#cfc8d2'}) }

    /** the garden round a lot of w × d metres (its front at -z), or round something that stands in the grass (`open`); the same one while the lot's size is much the same */
    async for(w: number, d: number, open: boolean): Promise<{root: Object3D}> {
        // (lots in steps of two metres)
        const small = open, W = small ? 0.5 : Math.ceil(w / 2) * 2, D = small ? 0.5 : Math.ceil(d / 2) * 2, key = W + 'x' + D
        if (this._made?.key === key) return {root: await this._made.root}
        const root = this._build(W, D, small)
        this._made = {key, root}
        return {root: await root}
    }

    private async _build(W: number, D: number, small: boolean) {
        const load = async(url: string, repeat: number) => {
            const t = await new TextureLoader().loadAsync(url)
            t.colorSpace = SRGBColorSpace
            t.wrapS = t.wrapT = RepeatWrapping
            t.anisotropy = 8
            t.repeat.setScalar(repeat)
            t.userData.disposeOnIdle = false
            return t as Texture
        }
        const at = (p: string) => new URL(p, import.meta.url).href
        const [turfMap, soilMap, rockMap, woodMap] = await (this._maps ??= Promise.all([load(at('../textures/meadow.jpg'), 1 / 3.2), load(at('../textures/soil.jpg'), 1 / 3.2),
            load('https://files.threepipe.org/a/97e6f932f45220c1/rock_boulder_dry_diff_2k.jpg', 1), load('https://files.threepipe.org/a/9e545d3dff81db6b/rough_wood_diff_2k.jpg', 1)]))
        const root = new Object3D(), rand = random(11), phone = this._phone, hw = W / 2, hd = small ? 1.6 : D / 2
        root.name = 'Garden'
        const add = (o: Mesh, cast = true) => { o.castShadow = cast; o.receiveShadow = true; root.add(o); return o }
        // the lane before the lot, the bank beyond it
        const laneZ1 = -hd - (small ? 0.2 : 1.1), laneZ0 = laneZ1 - 2.2, bank = (x: number) => laneZ0 - 1.7 + 0.5 * sin(x * 0.42) + 0.25 * sin(x * 1.1 + 1)
        const reach = small ? 17 : 13 + max(hw, hd) * 1.6, size = reach * 2 + 150

        const g = new PlaneGeometry(size, size, 220, 220).rotateX(-PI / 2), pos = g.attributes.position, uv = g.attributes.uv
        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i), z = pos.getZ(i), under = bank(x) - z
            pos.setY(i, under > 0 ? -min(1.1, under * 0.9) - 0.03 : 0.02 * sin(x * 0.9) * sin(z * 0.7) - 0.03)
            uv.setXY(i, x, z)
        }
        g.computeVertexNormals()
        add(new Mesh(g, this._mat('Lawn', {color: '#c6d2bc', map: turfMap, roughness: 1}, {kind: KIND.green, ref: 0.15})), false)
        const bed = new PlaneGeometry(size, laneZ1 - laneZ0 + 0.1).rotateX(-PI / 2).translate(0, 0.02, (laneZ0 + laneZ1) / 2), bu = bed.attributes.uv, bp = bed.attributes.position
        for (let i = 0; i < bu.count; i++) bu.setXY(i, bp.getX(i), bp.getZ(i))
        add(new Mesh(bed, this._mat('Lane bed', {color: '#b7a894', map: soilMap}, {kind: KIND.plain, clean: '#7f8a72'})), false)
        // (open water: its material is one for every garden, and the bank's place is not the same in them)
        add(new Mesh(new PlaneGeometry(size, size / 2).rotateX(-PI / 2).translate(0, -0.42, laneZ0 - 1 - size / 4), this._mat('Stream', {color: new Color(0.03, 0.06, 0.06), roughness: 0.12}, {kind: KIND.water})), false)

        const stones = new Tris(), far = reach + 14
        for (let z = laneZ0 + 0.05; z < laneZ1 - 0.2;) {
            const d = 0.36 + rand() * 0.12
            for (let x = -far + rand() * 0.4; x < far;) {
                const w = 0.38 + rand() * 0.4
                if (rand() > 0.02) flag(stones, rand, x, z, w - 0.035, d - 0.035, 0.075 + rand() * 0.02)
                x += w
            }
            z += d
        }
        if (!small) for (let z = laneZ1 + 0.05, row = 0; z < -hd - 0.1; row++) {
            const d = 0.36 + rand() * 0.14, split = row % 2 ? 0.42 + rand() * 0.12 : 0.6 + rand() * 0.12
            flag(stones, rand, -0.56, z, split - 0.035, d - 0.035, 0.06 + rand() * 0.02)
            flag(stones, rand, -0.56 + split, z, 1.12 - split - 0.035, d - 0.035, 0.06 + rand() * 0.02)
            z += d
        }
        add(stones.mesh('Flagstones', this._mat('Flagstones', {color: '#ead9be', map: rockMap, vertexColors: true}, {kind: KIND.paving, clean: '#aca2ac'})))

        const inLot = small ? (x: number, z: number) => x * x + z * z < 0.01 : (x: number, z: number) => abs(x) < hw + 0.05 && abs(z) < hd + 0.05
        const onPath = (x: number, z: number) => z > laneZ0 - 0.05 && z < laneZ1 + 0.05 || !small && abs(x) < 0.62 && z < 0 && z > laneZ1 - 0.1
        const free = (x: number, z: number) => !inLot(x, z) && !onPath(x, z) && z > bank(x) + 0.1
        const leaf = this._mat('Bush leaves', {vertexColors: true, side: DoubleSide}, {kind: KIND.leaf, ref: 0.19}), grass = this._mat('Turf', {vertexColors: true, side: DoubleSide, roughness: 1}, {kind: KIND.green, ref: 0.17})
        const bloom = this._mat('Blossom', {vertexColors: true, side: DoubleSide}, {kind: KIND.flower})

        const turf = new Tris(), blades = phone ? 110000 : 430000, z0 = laneZ0 - 2.4
        for (let i = 0; i < blades; i++) {
            // (thick about the piece, thinner toward the far edge)
            const near = rand() < 0.6, x = (rand() - 0.5) * 2 * (near ? reach * 0.62 : reach + 8), z = near ? z0 + rand() * (hd + reach * 0.4 - z0) : z0 + rand() * (reach + 14 - z0)
            if (!free(x, z)) continue
            const lush = 0.5 + 0.5 * sin(x * 1.7 + sin(z * 1.3)) * sin(z * 1.1), big = 1 + max(0, max(hw, hd) - 5) * 0.09, h = 0.06 + rand() * 0.08 + lush * lush * 0.12, a = rand() * tau, w = (0.012 + rand() * 0.01) * big, lean = h * 0.9, t = 0.72 + rand() * 0.5
            turf.tri([x - cos(a) * w, -0.02, z - sin(a) * w], [x + cos(a) * w, -0.02, z + sin(a) * w], [x + (rand() - 0.5) * lean, h, z + (rand() - 0.5) * lean],
                [0.066 * t, 0.11 * t, 0.028 * t], [0.066 * t, 0.11 * t, 0.028 * t], [0.18 * t, 0.3 * t, 0.075 * t], [0, 1, 0])
        }
        add(turf.mesh('Turf', grass, false), false)

        // bushes behind and beside the lot, never before it
        const petals = new Tris(), leaves = new Tris(), none = new Tris(), kinds: BushKind[] = ['round', 'flowering', 'round', 'tall', 'flowering', 'round']
        const ring = small ? 5.2 : 0
        for (let i = 0; i < (small ? 15 : 24); i++) {
            const kind = kinds[i % 6], r = 0.55 + rand() * 0.6, side = i % 3, out = 1.4 + rand() * (i < 12 ? 2.2 : 7)
            const x = side === 0 ? (rand() - 0.5) * (W + 9 + ring) : (side === 1 ? -1 : 1) * (hw + ring * 0.8 + out), z = side === 0 ? hd + ring * 0.5 + out : -hd + 0.6 + rand() * (2 * hd + 5 + ring * 0.3)
            if (free(x, z)) bush(leaves, petals, rand, kind, x, 0, z, kind === 'tall' ? r * 0.6 : r)
        }
        for (const [x, r] of [[-hw - 2.5, 0.42], [hw * 0.6 + 1.5, 0.45], [hw + 4.4, 0.5], [-hw * 0.5 - 0.6, 0.4]]) bush(leaves, petals, rand, 'tall', x, 0, laneZ0 - 0.75, r)
        const tx = -hw - ring - 3.4, tz = hd * 0.35 + 1.5
        for (const [x, y, z, r] of [[-0.4, 2.2, -0.4, 0.95], [0.6, 2.6, 0.1, 0.9], [-0.9, 2.8, 0.6, 0.95], [0, 3.4, 0, 0.9]]) bush(leaves, none, rand, 'round', tx + x, y, tz + z, r)
        add(new Mesh(new CylinderGeometry(0.08, 0.15, 3.0, 9).translate(tx - 0.2, 1.5, tz), this._mat('Trunk', {color: '#876245', map: woodMap}, {kind: KIND.painted, clean: '#a07a62'})))

        // flowers: along the lane, along the lot's sides, in drifts over the lawn; tufts between them
        const flower = (x: number, z: number, h: number, r: number) => blossom(petals, new Vector3(x, h, z), new Vector3((rand() - 0.5) * 0.7, 1, -rand() * 0.7).normalize(), r, rand() * tau), tufts = new Tris()
        for (let i = 0; i < (small ? 180 : 330); i++) {
            const k = i % 3, x = k === 0 ? (rand() - 0.5) * (W + 16) : k === 1 ? (rand() < 0.5 ? -1 : 1) * (hw + 0.35 + rand() * 0.7 + ring * 0.5) : (rand() - 0.5) * (W + 16), z = k === 0 ? laneZ1 + 0.15 + rand() * 0.45 : k === 1 ? (rand() - 0.5) * (2 * hd + ring) : laneZ0 - 0.2 - rand() * 0.7
            if (!free(x, z)) continue
            const h = 0.14 + rand() * 0.2
            flower(x, z, h, 0.045 + rand() * 0.03)
            if (i % 2) tuft(tufts, rand, x, 0, z, h, 6)
        }
        for (let i = 0; i < 80; i++) {
            const cx = (rand() - 0.5) * reach * 1.9, cz = laneZ0 - 1 + rand() * (reach + hd + 6)
            for (let j = 0; j < 12; j++) { const a = rand() * tau, r = Math.sqrt(rand()) * 0.8, x = cx + cos(a) * r, z = cz + sin(a) * r; if (free(x, z) && (!small || x * x + z * z > 1.2)) flower(x, z, 0.14 + rand() * 0.12, 0.04 + rand() * 0.025) }
        }
        for (let i = 0; i < 420; i++) { const x = (rand() - 0.5) * reach * 1.9, z = i % 3 ? laneZ1 + rand() * (reach + hd) : bank(x) + 0.2 + rand() * 0.4; if (free(x, z) && (!small || x * x + z * z > 1)) tuft(tufts, rand, x, 0, z, 0.2 + rand() * 0.22) }
        add(tufts.mesh('Tufts', grass))
        // pots by the path, stones at the bank
        const clay = this._mat('Clay pots', {color: '#a5694a', map: rockMap, side: DoubleSide}, {kind: KIND.painted, clean: '#dc9a72'}), yellow = this._mat('Glazed pots', {color: '#97854d', side: DoubleSide}, {kind: KIND.painted, accent: '#ffce2b'})
        for (const [x, s, y] of small ? [[-3.2, 1.1, 1], [3.6, 1, 0]] : [[-1.1, 1.3, 1], [1.1, 1.2, 0]]) {
            const z = small ? 0.9 : -hd - 0.5
            add(new Mesh(new LatheGeometry([[0.12, 0], [0.2, 0.12], [0.23, 0.3], [0.17, 0.42], [0.2, 0.46], [0.16, 0.44], [0.12, 0.36]].map(([a, b]) => new Vector2(a * s, b * s)), 20).translate(x, 0, z), y ? yellow : clay))
            bush(leaves, petals, rand, 'flowering', x, 0.34 * s, z, 0.27 * s)
        }
        const pale = this._mat('Bank stones', {color: '#a8a095', map: rockMap}, {kind: KIND.painted, clean: '#a59cb4'})
        for (let x = -reach; x < reach; x += 0.9 + rand() * 1.5) {
            const r = 0.18 + rand() * 0.34, s = new IcosahedronGeometry(1, 2), sp = s.attributes.position
            for (let k = 0; k < sp.count; k++) { const q = 0.86 + 0.16 * sin(sp.getX(k) * 2.7 + x) * cos(sp.getZ(k) * 3.1 + x * 2); sp.setXYZ(k, sp.getX(k) * q, sp.getY(k) * q, sp.getZ(k) * q) }
            s.computeVertexNormals()
            add(new Mesh(s.scale(r * 1.2, r * 0.7, r).translate(x, -0.12 + r * 0.25, bank(x) - 0.12 + rand() * 0.2), pale))
        }
        add(leaves.mesh('Bushes', leaf))
        add(petals.mesh('Blossom', bloom, false), false)
        return root
    }
}
