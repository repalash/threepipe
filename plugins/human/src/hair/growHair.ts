import {Box3, type BufferAttribute, type BufferGeometry, type Sphere, Vector2, Vector3} from 'threepipe'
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
    /** Long hair: it falls, and lies on these spheres, in the space of the geometry: first the skull, then others like neck and shoulders */
    lieOn?: Sphere[]
    /** Combed hair: it goes along the skin, up to this far from it, in the unit of the geometry. Not together with {@link lieOn} */
    hug?: number
    /** Moves the points of long hair to where they may be, like beside a face. It gets the point to change and the root of the strand */
    steer?: (point: Vector3, root: Vector3) => void
    /** How thick long hair lies on {@link lieOn}, in the unit of the geometry */
    volume?: number
    /** How much strands come together in wisps towards their tips, 0 to 1 */
    clump?: number
    /** Number of wisps */
    clumps?: number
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
    const {count = 50000, where, mask, length = 0.1, lengthVariation = 0.25, radius = 0.0002, points = 8, comb, gravity = 0.4, lieOn, steer, hug = 0, volume = 0, clump = 0, clumps = 1500, curl = 0, curls = 3, pigment = [1.3, 0.1], grey = 0, seed = 1} = options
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
    const skin = hug > 0 && normal ? skinGrid(geometry, Math.max(size / 60, 1.6 * Math.sqrt(area[triangles] / position.count))) : undefined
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
        const layer = lieOn ? volume * random() : hug * (0.15 + 0.85 * random())
        for (let j = 0; j < points; j++) {
            const t = j / (points - 1), wave = curl * L * t * 0.5, angle = phase + t * curls * 2 * Math.PI
            out.push(q.x + wave * (Math.cos(angle) - Math.cos(phase)) * side.x + wave * (Math.sin(angle) - Math.sin(phase)) * up.x,
                q.y + wave * (Math.cos(angle) - Math.cos(phase)) * side.y + wave * (Math.sin(angle) - Math.sin(phase)) * up.y,
                q.z + wave * (Math.cos(angle) - Math.cos(phase)) * side.z + wave * (Math.sin(angle) - Math.sin(phase)) * up.z)
            taper.push(1 - 0.7 * t * t * t)
            dir.y -= gravity * (lieOn ? 5 * step / size : 1.5 / points)
            // it does not grow back into the skin
            const inward = dir.dot(n)
            if (inward < 0.02 && (!lieOn && !skin || j < 2)) dir.addScaledVector(n, 0.02 - inward)
            dir.normalize()
            v.copy(q)
            q.addScaledVector(dir, step)
            if (skin) {
                const near = skin(q)
                if (!near) continue
                // as high as its layer, and on along the skin
                const high = v.copy(q).sub(near.position).dot(near.normal), want = layer * Math.min(1, 3.5 * (t + 1 / points))
                q.addScaledVector(near.normal, (want - high) * (high < want ? 1 : 0.6))
                dir.addScaledVector(near.normal, -dir.dot(near.normal)).normalize()
                const comb1 = typeof comb === 'function' ? comb(q, near.normal) : comb
                if (comb1) dir.addScaledVector(comb1, 0.12)
                dir.addScaledVector(near.normal, -dir.dot(near.normal)).normalize()
                continue
            }
            if (!lieOn || j < 1) continue
            for (const body of lieOn) {
                const {center} = body, d = q.distanceTo(center), far = body.radius + layer * Math.min(1, 3 * t)
                if (d < far) q.sub(center).multiplyScalar(far / d).add(center)
            }
            // on top of the head it lies down, and makes no loops
            const top = lieOn[0], high = q.distanceTo(top.center), most = top.radius + layer + 0.04 * top.radius
            if (q.y > top.center.y && high > most) q.sub(top.center).multiplyScalar(most / high).add(top.center)
            // and none stands off to the side
            const wide = Math.hypot(q.x - top.center.x, q.z - top.center.z), widest = 2 * top.radius
            if (wide > widest) q.set(top.center.x + (q.x - top.center.x) * widest / wide, q.y, top.center.z + (q.z - top.center.z) * widest / wide)
            steer?.(q, p)
            // on along the way it was pushed
            dir.copy(q).sub(v).normalize()
        }
        const white = random() < grey, k = Math.exp(0.35 * gaussian(random))
        tint.push(white ? 0.03 : pigment[0] * k, white ? 0 : pigment[1] * k)
        roots.push(lo)
        strands++
    }
    const all = new Float32Array(out)
    if (clump > 0) gather(all, points, clump, clumps, random)
    return {
        triangles: new Uint32Array(roots), points: all, counts: new Uint16Array(strands).fill(points), taper: new Float32Array(taper), pigment: new Float32Array(tint),
        radius: Float32Array.from({length: strands}, () => radius * (0.8 + 0.4 * random())),
    }
}

/** Finds the skin near a point: the mean place and normal of the vertices in the nearest cell */
function skinGrid(geometry: BufferGeometry, size: number) {
    const {position, normal} = geometry.attributes, box = new Box3().setFromBufferAttribute(position as BufferAttribute), span = box.getSize(new Vector3()), {min} = box
    // not more cells than fit well into memory
    const cell = Math.max(size, Math.cbrt(span.x * span.y * span.z / 4e6)), nx = Math.floor(span.x / cell) + 1, ny = Math.floor(span.y / cell) + 1, nz = Math.floor(span.z / cell) + 1
    const slot = new Int32Array(nx * ny * nz), sums: number[] = [], v = new Vector3()
    const at = (x: number, y: number, z: number) => (Math.floor((x - min.x) / cell) * ny + Math.floor((y - min.y) / cell)) * nz + Math.floor((z - min.z) / cell)
    for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position, i)
        const k = at(v.x, v.y, v.z)
        if (!slot[k]) {
            slot[k] = sums.length / 7 + 1
            sums.push(0, 0, 0, 0, 0, 0, 0)
        }
        const o = 7 * (slot[k] - 1)
        sums[o] += v.x
        sums[o + 1] += v.y
        sums[o + 2] += v.z
        v.fromBufferAttribute(normal, i)
        sums[o + 3] += v.x
        sums[o + 4] += v.y
        sums[o + 5] += v.z
        sums[o + 6]++
    }
    const mean = new Float32Array(sums), found = {position: new Vector3(), normal: new Vector3()}
    for (let o = 0; o < mean.length; o += 7) for (let k = 0; k < 3; k++) mean[o + k] /= mean[o + 6]
    return (p: Vector3) => {
        const x = Math.floor((p.x - min.x) / cell), y = Math.floor((p.y - min.y) / cell), z = Math.floor((p.z - min.z) / cell)
        let best = -1, near = Infinity
        for (let reach = 1; reach < 5 && best < 0; reach++) {
            for (let a = Math.max(0, x - reach); a <= Math.min(nx - 1, x + reach); a++) {
                for (let b = Math.max(0, y - reach); b <= Math.min(ny - 1, y + reach); b++) {
                    for (let c = Math.max(0, z - reach), k = (a * ny + b) * nz + c; c <= Math.min(nz - 1, z + reach); c++, k++) {
                        if (!slot[k]) continue
                        const o = 7 * (slot[k] - 1), l = (mean[o] - p.x) ** 2 + (mean[o + 1] - p.y) ** 2 + (mean[o + 2] - p.z) ** 2
                        if (l < near) {
                            near = l
                            best = o
                        }
                    }
                }
            }
        }
        if (best < 0) return undefined
        found.position.fromArray(mean, best)
        found.normal.fromArray(mean, best + 3).normalize()
        return found
    }
}

/** Draws strands to the nearest one of some of them, more towards the tips */
function gather(p: Float32Array, points: number, amount: number, count: number, random: () => number) {
    const row = 3 * points, strands = p.length / row
    if (strands < 2) return
    const guides = Array.from({length: Math.min(count, strands)}, () => row * Math.floor(random() * strands))
    // a grid of the roots of the guides, with about one in each cell of the surface
    let low = Infinity, high = -Infinity
    for (const g of guides) {
        for (let k = 0; k < 3; k++) {
            low = Math.min(low, p[g + k])
            high = Math.max(high, p[g + k])
        }
    }
    const n = Math.max(1, Math.floor(Math.sqrt(guides.length / 4))), cell = (v: number) => Math.min(n - 1, Math.max(0, Math.floor((v - low) / (high - low || 1) * n)))
    const grid = new Map<number, number[]>()
    for (const g of guides) {
        const key = (cell(p[g]) * n + cell(p[g + 1])) * n + cell(p[g + 2]), list = grid.get(key)
        if (list) list.push(g)
        else grid.set(key, [g])
    }
    const from = Float32Array.from(p)
    for (let s = 0; s < p.length; s += row) {
        const x = cell(p[s]), y = cell(p[s + 1]), z = cell(p[s + 2])
        let best = -1, near = Infinity
        for (let k = 0; k < 27; k++) {
            const a = x + k % 3 - 1, b = y + Math.floor(k / 3) % 3 - 1, c = z + Math.floor(k / 9) - 1
            if (Math.min(a, b, c) < 0 || Math.max(a, b, c) >= n) continue
            for (const g of grid.get((a * n + b) * n + c) ?? []) {
                const d = (from[g] - from[s]) ** 2 + (from[g + 1] - from[s + 1]) ** 2 + (from[g + 2] - from[s + 2]) ** 2
                if (d < near) {
                    near = d
                    best = g
                }
            }
        }
        if (best < 0 || best === s) continue
        // not to one that goes another way, like across a parting
        const end = row - 3, apart = Math.hypot(from[best + end] - from[s + end], from[best + end + 1] - from[s + end + 1], from[best + end + 2] - from[s + end + 2])
        const long = Math.hypot(from[s + end] - from[s], from[s + end + 1] - from[s + 1], from[s + end + 2] - from[s + 2])
        if (apart > 0.35 * long) continue
        const own = amount * (0.55 + 0.45 * random())
        for (let j = 1; j < points; j++) {
            const w = own * (j / (points - 1)) ** 1.3
            for (let k = 3 * j; k < 3 * j + 3; k++) p[s + k] += w * (from[best + k] - from[s + k])
        }
    }
}
