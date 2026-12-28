import {type BufferGeometry, Vector2, Vector3} from 'threepipe'
import {gaussian, periodicNoise, seededRandom} from '../utils/random'
import type {HairStrands} from './HairPlugin'

export interface GrowHairOptions {
    /** Number of strands on the whole mesh, before {@link where} leaves some out */
    count?: number
    /** Share of the strands that grow at a place, 0 to 1. The place and the normal are in the space of the geometry */
    where?: (position: Vector3, normal: Vector3, uv: Vector2) => number
    /** Name of an attribute of the geometry with that share for each vertex, like a painted hairline. Together with {@link where} */
    mask?: string
    /** Length of a strand, in the unit of the geometry; or a function of the place */
    length?: number | ((position: Vector3, normal: Vector3) => number)
    /** Share of the length that differs from strand to strand */
    lengthVariation?: number
    /** Radius of a strand, in the unit of the geometry. A human hair: 0.025 to 0.05 mm */
    radius?: number
    /** Points of each strand */
    points?: number
    /** The way the hair is combed, at a place. Its length says how flat it lies: 0 stands up, 1 is at 45 degrees */
    comb?: Vector3 | ((position: Vector3, normal: Vector3) => Vector3)
    /** How much strands bend down along their length (the pull of -y), 0 to 2 */
    gravity?: number
    /** Width of the waves, as a share of the length */
    curl?: number
    /** Waves along a strand */
    curls?: number
    /** Eumelanin (0.3 blond, 1.3 brown, 8 black) and pheomelanin (red, 0 to 2) */
    pigment?: [number, number]
    /** Share of white strands */
    grey?: number
    seed?: number
}

/** Grows strands of hair on a mesh, for {@link HairPlugin.CreateHair}: evenly by area, in the space of the geometry. */
export function growHair(geometry: BufferGeometry, options: GrowHairOptions = {}): HairStrands {
    const {count = 50000, where, mask, length = 0.1, lengthVariation = 0.25, radius = 0.0002, points = 8, comb, gravity = 0.4, curl = 0, curls = 3, pigment = [1.3, 0.1], grey = 0, seed = 1} = options
    const random = seededRandom(seed), position = geometry.attributes.position, normal = geometry.attributes.normal, uv = geometry.attributes.uv, share = mask ? geometry.attributes[mask] : undefined, index = geometry.index
    if (mask && !share) throw new Error(`growHair: the geometry has no attribute ${mask}`)
    const triangles = (index ? index.count : position.count) / 3, corner = (t: number, k: number) => index ? index.getX(3 * t + k) : 3 * t + k
    const a = new Vector3(), b = new Vector3(), c = new Vector3()
    const area = new Float64Array(triangles + 1)
    for (let t = 0; t < triangles; t++) {
        a.fromBufferAttribute(position, corner(t, 0))
        b.fromBufferAttribute(position, corner(t, 1)).sub(a)
        c.fromBufferAttribute(position, corner(t, 2)).sub(a)
        area[t + 1] = area[t] + b.cross(c).length() / 2
    }
    const out: number[] = [], tint: number[] = [], taper: number[] = [], roots: number[] = []
    const p = new Vector3(), n = new Vector3(), st = new Vector2(), dir = new Vector3(), side = new Vector3(), up = new Vector3(), q = new Vector3(), way = new Vector3(), v = new Vector3()
    // neighbours lean the same way, in tufts
    const size = geometry.boundingSphere?.radius || (geometry.computeBoundingSphere(), geometry.boundingSphere!.radius)
    const lean = [periodicNoise(random, 64, 64), periodicNoise(random, 64, 64)]
    let strands = 0
    for (let i = 0; i < count; i++) {
        // evenly spread over the area, a random place in each part
        const at = (i + random()) / count * area[triangles]
        let lo = 0, hi = triangles
        while (hi - lo > 1) {
            const mid = lo + hi >> 1
            if (area[mid] <= at) lo = mid
            else hi = mid
        }
        const r = Math.sqrt(random()), s = random(), w = [1 - r, r * (1 - s), r * s]
        p.setScalar(0)
        n.setScalar(0)
        st.set(0, 0)
        let grows = share ? 0 : 1
        for (let k = 0; k < 3; k++) {
            const j = corner(lo, k)
            if (share) grows += share.getX(j) * w[k]
            p.addScaledVector(v.fromBufferAttribute(position, j), w[k])
            if (normal) n.addScaledVector(v.fromBufferAttribute(normal, j), w[k])
            if (uv) st.set(st.x + uv.getX(j) * w[k], st.y + uv.getY(j) * w[k])
        }
        n.normalize()
        if (where) grows *= where(p, n, st)
        if ((share || where) && random() >= grows) continue
        const L = (typeof length === 'function' ? length(p, n) : length) * (1 - lengthVariation * random())
        if (!(L > 0)) continue
        way.copy(typeof comb === 'function' ? comb(p, n) : comb ?? v.setScalar(0))
        way.addScaledVector(n, -way.dot(n)) // along the skin
        side.set(n.y, n.z, n.x).cross(n).normalize()
        up.crossVectors(n, side)
        const f = 24 / size, x = p.x * f + p.z * f * 0.37, y = p.y * f - p.z * f * 0.61
        dir.copy(n).add(way).addScaledVector(side, 0.25 * lean[0](x, y) + 0.08 * gaussian(random)).addScaledVector(up, 0.25 * lean[1](x, y) + 0.08 * gaussian(random)).normalize()
        const phase = 6 * lean[0](x * 0.5, y * 0.5) + 0.6 * random(), step = L / (points - 1)
        q.copy(p)
        for (let j = 0; j < points; j++) {
            const t = j / (points - 1), wave = curl * L * t * 0.5, angle = phase + t * curls * 2 * Math.PI
            out.push(q.x + wave * (Math.cos(angle) - Math.cos(phase)) * side.x + wave * (Math.sin(angle) - Math.sin(phase)) * up.x,
                q.y + wave * (Math.cos(angle) - Math.cos(phase)) * side.y + wave * (Math.sin(angle) - Math.sin(phase)) * up.y,
                q.z + wave * (Math.cos(angle) - Math.cos(phase)) * side.z + wave * (Math.sin(angle) - Math.sin(phase)) * up.z)
            taper.push(1 - 0.7 * t * t * t)
            dir.y -= gravity * 1.5 / points
            // it does not grow back into the skin
            const inward = dir.dot(n)
            if (inward < 0.02) dir.addScaledVector(n, 0.02 - inward)
            dir.normalize()
            q.addScaledVector(dir, step)
        }
        const white = random() < grey, k = Math.exp(0.35 * gaussian(random))
        tint.push(white ? 0.03 : pigment[0] * k, white ? 0 : pigment[1] * k)
        roots.push(lo)
        strands++
    }
    return {
        triangles: new Uint32Array(roots), points: new Float32Array(out), counts: new Uint16Array(strands).fill(points), taper: new Float32Array(taper), pigment: new Float32Array(tint),
        radius: Float32Array.from({length: strands}, () => radius * (0.8 + 0.4 * random())),
    }
}
