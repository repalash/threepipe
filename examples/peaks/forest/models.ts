import {BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, LatheGeometry, Mesh, Object3D, PhysicalMaterial, SphereGeometry, ThreeViewer, TorusGeometry, Vector2, Vector3} from 'threepipe'
import {phMaterial} from '../kit/phTexture.js'
import {Noise2, smoothstep} from '../kit/noise.js'
import {Batch, palette} from '../vehicle/geo.js'
import {rng} from '../track/procedural.js'

const pal = palette()
const n = new Noise2(91)

/** A tube along points with a radius per point, lumpy like wood, uv in the bark's tile (u around, v along). */
export function limb(pts: Vector3[], radius: (t: number) => number, seg: number, sides: number, lump: number, seed: number, tile = 2.4) {
    const curve = new CatmullRomCurve3(pts), frames = curve.computeFrenetFrames(seg, false)
    const pos: number[] = [], uv: number[] = [], index: number[] = []
    const len = curve.getLength(), p = new Vector3()
    for (let i = 0; i <= seg; i++) {
        const t = i / seg
        curve.getPointAt(t, p)
        const r0 = radius(t)
        for (let j = 0; j <= sides; j++) {
            const a = (j % sides) / sides * Math.PI * 2, c = Math.cos(a), s = Math.sin(a)
            const r = r0 * (1 + lump * n.fbm(c * 1.3 + seed * 7, s * 1.3 + t * len * 0.55, 3) + lump * 0.5 * n.ridged(c * 3 + seed, s * 3 + t * len * 0.25, 2))
            pos.push(p.x + r * (c * frames.normals[i].x + s * frames.binormals[i].x), p.y + r * (c * frames.normals[i].y + s * frames.binormals[i].y), p.z + r * (c * frames.normals[i].z + s * frames.binormals[i].z))
            uv.push(j / sides * Math.max(1, Math.round(radius(0) * 2 * Math.PI / tile)), t * len / tile)
            if (i < seg && j < sides) {
                const q = i * (sides + 1) + j
                index.push(q, q + 1, q + sides + 1, q + 1, q + sides + 2, q + sides + 1)
            }
        }
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
    g.setIndex(index)
    g.computeVertexNormals()
    return g
}

const barks = new Map<string, Promise<PhysicalMaterial>>()
export function bark(viewer: ThreeViewer, id: string, tint: [number, number, number], normal = 1.5) {
    const key = id + tint
    if (!barks.has(key)) barks.set(key, phMaterial(viewer, id, {tint, normal, name: 'Bark ' + id}))
    return barks.get(key)!
}

const holder = (g: BufferGeometry, m: PhysicalMaterial, name: string) => {
    const o = new Object3D()
    o.name = name
    o.add(new Mesh(g, m))
    o.updateMatrixWorld(true)
    return o
}

/** A forest trunk, 1 m in radius at breast height and 46 m tall (only its foot is ever in view), with root flares. */
export const trunk = (seed: number) => async(viewer: ThreeViewer) => {
    const m = await bark(viewer, seed % 2 ? 'bark_brown_02' : 'pine_bark', [0.5, 0.46, 0.4])
    const g = new CylinderGeometry(0.72, 1, 46, 40, 60, true)
    const P = g.attributes.position, U = g.attributes.uv
    for (let i = 0; i < P.count; i++) {
        // rows crowd toward the foot
        const t = (P.getY(i) + 23) / 46, y = 46 * t * t
        const a = Math.atan2(P.getZ(i), P.getX(i)), r0 = 1 - 0.28 * t
        const flare = Math.exp(-y / 1.5)
        const lobes = 0.5 + 0.5 * Math.cos(a * 5 + seed * 2.1 + 0.9 * Math.sin(a * 2 + seed))
        const r = r0 * (1 + flare * (0.25 + 1.5 * lobes * lobes) + 0.06 * n.fbm(Math.cos(a) * 2 + seed * 3, Math.sin(a) * 2 + y * 0.3, 3))
        P.setXYZ(i, Math.cos(a) * r + 0.25 * Math.sin(y * 0.11 + seed), y - 0.6, Math.sin(a) * r)
        U.setXY(i, U.getX(i) * 3, y / 2.4)
    }
    g.computeVertexNormals()
    return holder(g, m, 'Trunk')
}

/** A surface root: it leaves the ground, arches over it and dives back in, with a fork. About 6 m long, along x. */
export const root = (seed: number) => async(viewer: ThreeViewer) => {
    const m = await bark(viewer, 'bark_brown_02', [0.62, 0.5, 0.4], 1.8)
    const r = rng(seed * 97 + 3), pts: Vector3[] = [], fork: Vector3[] = []
    for (let i = 0; i <= 8; i++) {
        const t = i / 8
        pts.push(new Vector3(-3 + 6 * t, 0.34 * Math.sin(t * Math.PI) - 0.2 - 1.1 * Math.abs(2 * t - 1) ** 5 + 0.16 * (r() - 0.5), 1.1 * Math.sin(t * 3 + seed) + 0.4 * (r() - 0.5)))
    }
    const b = pts[3]
    for (let i = 0; i <= 5; i++) fork.push(new Vector3(b.x + i * 0.55, b.y - i * 0.05 - 0.02 * i ** 3 / 2 + 0.08 * (r() - 0.5), b.z + i * 0.38 + 0.2 * (r() - 0.5)))
    const o = holder(limb(pts, t => 0.3 * (1 - 0.6 * t) * Math.min(1, 0.35 + 9 * t, 0.06 + 7 * (1 - t)), 56, 14, 0.3, seed, 1.5), m, 'Root')
    o.add(new Mesh(limb(fork, t => 0.17 * (1 - 0.95 * t), 30, 10, 0.3, seed + 5, 1.5), m))
    o.updateMatrixWorld(true)
    return o
}

/** A pair of bonnet mushrooms (Mycena): thin pale stems and bell caps with radial lines. 1 m tall. */
export function bonnets(): Object3D {
    const b = new Batch()
    const one = (x: number, z: number, h: number, lean: number, r: number) => {
        const pts: Vector3[] = []
        for (let i = 0; i <= 6; i++) pts.push(new Vector3(x + lean * (i / 6) ** 2, h * i / 6, z))
        b.add(limb(pts, t => 0.022 * (1.25 - 0.4 * t), 14, 8, 0.05, x), {mat: pal.matte, color: '#d9cdb8'})
        const prof: Vector2[] = []
        for (let i = 0; i <= 12; i++) { const t = i / 12; prof.push(new Vector2(r * Math.sin(t * 1.5) ** 0.8, 0.95 * r * Math.cos(t * 1.5))) }
        for (let i = 0; i <= 5; i++) prof.push(new Vector2(r * (1 - i / 5) + 0.02, 0.06 * r + 0.34 * r * (i / 5))) // the gills' side
        const cap = new LatheGeometry(prof, 56)
        const P = cap.attributes.position, C = new Float32Array(P.count * 3), top = new Color('#a58a68'), edge = new Color('#efe4d0'), c = new Color()
        for (let i = 0; i < P.count; i++) {
            const a = Math.atan2(P.getZ(i), P.getX(i)), d = Math.hypot(P.getX(i), P.getZ(i)) / r
            const line = 0.5 + 0.5 * Math.cos(a * 28), k = 1 - 0.035 * line * smoothstep(0.3, 1, d)
            P.setXYZ(i, P.getX(i) * k, P.getY(i), P.getZ(i) * k)
            c.copy(top).lerp(edge, smoothstep(0.05, 0.9, d)).multiplyScalar(1 - 0.22 * line * smoothstep(0.25, 0.8, d))
            C.set([c.r, c.g, c.b], i * 3)
        }
        cap.setAttribute('color', new BufferAttribute(C, 3))
        cap.computeVertexNormals()
        b.add(cap, pal.matte, [x + lean, h - 0.3 * r, z], [0, 0, -lean * 0.6])
    }
    one(0, 0, 1, 0.07, 0.2)
    one(0.2, 0.08, 0.68, 0.1, 0.15)
    const o = b.build('Bonnets') as any as Object3D
    o.updateMatrixWorld(true)
    return o
}

/** An acorn of 1 m: a glossy nut in a cup of overlapping scales, with its stem, on its side for a truck's bed. */
export function acorn(): Object3D {
    const nutMat = new PhysicalMaterial({color: '#7a4a22', roughness: 0.34, clearcoat: 0.35, clearcoatRoughness: 0.35} as any), cupMat = new PhysicalMaterial({color: '#4f3a26', roughness: 0.85})
    nutMat.name = 'Acorn nut'; cupMat.name = 'Acorn cup'
    const prof: Vector2[] = []
    for (let i = 0; i <= 28; i++) { const t = i / 28, a = t * Math.PI; prof.push(new Vector2(0.36 * Math.sin(a) ** 0.86, -0.42 * Math.cos(a) - (t < 0.08 ? 0.05 * (1 - t / 0.08) : 0))) }
    const nut = new LatheGeometry(prof, 48)
    const b = new Batch()
    b.add(nut, nutMat)
    b.add(new SphereGeometry(0.4, 40, 14, 0, Math.PI * 2, 0, Math.PI * 0.46), cupMat, [0, 0.1, 0], [0, 0, 0], [1, 0.95, 1])
    const scale = new SphereGeometry(0.05, 7, 5)
    for (let row = 0; row < 9; row++) {
        const a = 0.14 + row * 0.155, R = 0.4 * Math.sin(a), y = 0.1 + 0.38 * Math.cos(a), k = Math.max(5, Math.round(R * 2 * Math.PI / 0.075))
        for (let i = 0; i < k; i++) {
            const f = (i + (row % 2) / 2) / k * Math.PI * 2
            b.add(scale, cupMat, [R * Math.cos(f), y, R * Math.sin(f)], [0, -f, -a * 0.9], [1.15, 0.5, 0.85])
        }
    }
    b.add(new CylinderGeometry(0.025, 0.04, 0.16, 8), cupMat, [0, 0.53, 0], [0, 0, 0.2])
    b.add(new TorusGeometry(0.385, 0.014, 6, 48), new PhysicalMaterial({color: '#a98a5a', roughness: 0.95}), [0, 0.02, 0], [0, 0.1, 0.05])
    return b.build('Acorn') as any as Object3D
}

/** What lies on a forest floor: pine needles, bits of bark and small stones over a disc of 1 m radius. Vertex colours. */
export function litter(): Object3D {
    const r = rng(77), pos: number[] = [], nor: number[] = [], col: number[] = [], c = new Color()
    const tri = (p: number[][], color: string, k: number) => {
        c.set(color).multiplyScalar(k)
        const u = new Vector3(p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]), v = new Vector3(p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]), m = u.cross(v).normalize()
        for (const q of p) { pos.push(...q); nor.push(m.x, m.y, m.z); col.push(c.r, c.g, c.b) }
    }
    for (let i = 0; i < 130; i++) {
        // pairs of needles, a little arched
        const a = r() * 6.283, d = Math.sqrt(r()), x = Math.cos(a) * d, z = Math.sin(a) * d, y = 0.006 + 0.03 * r()
        for (const f of r() < 0.6 ? [-0.1, 0.12] : [0]) {
            const b = a * 3 + i + f, L = 0.13 + 0.14 * r(), w = 0.0045, dx = Math.cos(b), dz = Math.sin(b), up = 0.015 * r(), k = 0.5 + 0.7 * r(), color = r() < 0.7 ? '#8a5a30' : '#a98252'
            const p0 = [x - dz * w, y, z + dx * w], p1 = [x + dz * w, y, z - dx * w], m0 = [x + dx * L / 2 - dz * w, y + up, z + dz * L / 2 + dx * w], m1 = [x + dx * L / 2 + dz * w, y + up, z + dz * L / 2 - dx * w], e = [x + dx * L, y * 0.5, z + dz * L]
            tri([p0, m0, p1], color, k); tri([p1, m0, m1], color, k); tri([m0, e, m1], color, k)
        }
    }
    for (let i = 0; i < 26; i++) {
        // flakes of bark and crumbs of earth: low cones of 5 sides
        const a = r() * 6.283, d = Math.sqrt(r()), x = Math.cos(a) * d, z = Math.sin(a) * d, s = 0.014 + 0.045 * r() * r(), h = s * (0.35 + 0.5 * r()), long = 1 + 1.4 * r(), turn = r() * 6.283
        const ring = Array.from({length: 5}, (_, j) => { const t = j / 5 * 6.283, px = Math.cos(t) * s * long * (0.8 + 0.4 * r()), pz = Math.sin(t) * s; return [x + px * Math.cos(turn) - pz * Math.sin(turn), 0, z + px * Math.sin(turn) + pz * Math.cos(turn)] })
        const top = [x + s * 0.2, h, z], color = r() < 0.6 ? '#5a3d28' : '#857766', k = 0.5 + 0.5 * r()
        for (let j = 0; j < 5; j++) tri([ring[(j + 1) % 5], ring[j], top], color, k * (0.8 + 0.3 * r()))
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
    g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3))
    g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3))
    const m = new PhysicalMaterial({roughness: 0.9, side: 2} as any)
    m.vertexColors = true
    m.name = 'Litter'
    return holder(g, m, 'Litter')
}
