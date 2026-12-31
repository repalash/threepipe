import {type BufferGeometry, MathUtils, type Sphere, Vector2, Vector3} from 'threepipe'
import {gaussian, periodicNoise, seededRandom} from '../utils/random'
import {finish, type Steps} from '../utils/steps'
import type {HairStrands} from './HairPlugin'
import {coilHairSteps, type HairCoils} from './hairCoils'
import {gatherTuftsSteps} from './hairTufts'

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
    /** Hair begins with short and fine strands where only few grow, like at a hairline: the share of the length that they have there. 1 is as long as everywhere */
    edge?: number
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
    /** Short hair: how much strands lean together in small tufts, 0 to 1. Their size follows from the length and the radius */
    tufts?: number
    /** Width of the waves, as a share of the length */
    curl?: number
    /** Waves along a strand */
    curls?: number
    /** Curly hair: locks of strands that share one spring, in place of {@link curl}, where each has its own */
    coils?: HairCoils
    /** Eumelanin (0.3 blond, 1.3 brown, 8 black) and pheomelanin (red, 0 to 2) */
    pigment?: [number, number]
    /** Share of white strands */
    grey?: number
    seed?: number
}

/** Grows strands of hair on a mesh, for {@link HairPlugin.CreateHair}: evenly by area, in the space of the geometry. */
export function growHair(geometry: BufferGeometry, options: GrowHairOptions = {}): HairStrands { return finish(growHairSteps(geometry, options)) }

/** {@link growHair} in small pieces */
export function *growHairSteps(geometry: BufferGeometry, options: GrowHairOptions = {}): Steps<HairStrands> {
    const {count = 50000, where, mask, length = 0.1, lengthVariation = 0.25, radius = 0.0002, points = 8, comb, gravity = 0.4, lieOn, steer, hug = 0, volume = 0, clump = 0, clumps = 1500, tufts = 0, curl = 0, curls = 3, coils, edge = 1, pigment = [1.3, 0.1], grey = 0, seed = 1} = options
    const random = seededRandom(seed), position = geometry.attributes.position, normal = geometry.attributes.normal, uv = geometry.attributes.uv, share = mask ? geometry.attributes[mask] : undefined, index = geometry.index
    if (mask && !share) throw new Error(`growHair: the geometry has no attribute ${mask}`)
    const vertices = position.count, triangles = (index ? index.count : vertices) / 3
    // plain numbers in place of attributes and vectors: there are millions of points to go through
    const corners = new Uint32Array(3 * triangles), P = new Float64Array(3 * vertices), N = normal ? new Float64Array(3 * vertices) : undefined, shares = share ? new Float64Array(vertices) : undefined
    for (let k = 0; k < corners.length; k++) corners[k] = index ? index.getX(k) : k
    for (let k = 0; k < vertices; k++) {
        P[3 * k] = position.getX(k)
        P[3 * k + 1] = position.getY(k)
        P[3 * k + 2] = position.getZ(k)
        if (N) {
            N[3 * k] = normal.getX(k)
            N[3 * k + 1] = normal.getY(k)
            N[3 * k + 2] = normal.getZ(k)
        }
        if (shares) shares[k] = share!.getX(k)
    }
    const area = new Float64Array(triangles + 1)
    for (let t = 0; t < triangles; t++) {
        const a = 3 * corners[3 * t], b = 3 * corners[3 * t + 1], c = 3 * corners[3 * t + 2]
        const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]
        const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
        area[t + 1] = area[t] + Math.sqrt(x * x + y * y + z * z) / 2
    }
    // room for the strands, more when they need it
    let room = Math.min(count, 4096), out = new Float32Array(3 * points * room), tint = new Float32Array(2 * room), roots = new Uint32Array(room), fine = new Float32Array(room)
    const grow = <T extends Float32Array | Uint32Array>(a: T, many: number): T => {
        const b = new (a.constructor as any)(many)
        b.set(a)
        return b
    }
    const p = new Vector3(), n = new Vector3(), st = new Vector2(), q = new Vector3(), toward = new Vector3()
    // neighbours lean the same way, in tufts
    const size = geometry.boundingSphere?.radius || (geometry.computeBoundingSphere(), geometry.boundingSphere!.radius)
    const skin = hug > 0 && N ? skinGrid(P, N, Math.max(size / 60, 1.6 * Math.sqrt(area[triangles] / vertices))) : undefined
    const lean = [periodicNoise(random, 64, 64), periodicNoise(random, 64, 64)]
    const last = points - 1, thin = Float32Array.from({length: points}, (_, j) => 1 - 0.7 * (j / last) * (j / last) * (j / last))
    const top = lieOn?.[0]
    let strands = 0, lo = 0
    yield
    for (let i = 0; i < count; i++) {
        if (i % 4096 === 4095) yield
        // evenly spread over the area, a random place in each part
        const at = (i + random()) / count * area[triangles]
        while (lo + 1 < triangles && area[lo + 1] <= at) lo++
        const r = Math.sqrt(random()), s = random(), w0 = 1 - r, w1 = r * (1 - s), w2 = r * s
        const a = corners[3 * lo], b = corners[3 * lo + 1], c = corners[3 * lo + 2]
        let grows = shares ? shares[a] * w0 + shares[b] * w1 + shares[c] * w2 : 1
        // most of them are not where hair grows
        if (grows <= 0) {
            random()
            continue
        }
        p.set(P[3 * a] * w0 + P[3 * b] * w1 + P[3 * c] * w2, P[3 * a + 1] * w0 + P[3 * b + 1] * w1 + P[3 * c + 1] * w2, P[3 * a + 2] * w0 + P[3 * b + 2] * w1 + P[3 * c + 2] * w2)
        if (N) n.set(N[3 * a] * w0 + N[3 * b] * w1 + N[3 * c] * w2, N[3 * a + 1] * w0 + N[3 * b + 1] * w1 + N[3 * c + 1] * w2, N[3 * a + 2] * w0 + N[3 * b + 2] * w1 + N[3 * c + 2] * w2).normalize()
        else n.set(0, 0, 0)
        if (where) {
            if (uv) st.set(uv.getX(a) * w0 + uv.getX(b) * w1 + uv.getX(c) * w2, uv.getY(a) * w0 + uv.getY(b) * w1 + uv.getY(c) * w2)
            else st.set(0, 0)
            grows *= where(p, n, st)
        }
        if ((share || where) && random() >= grows) continue
        const inside = edge < 1 ? MathUtils.smoothstep(grows, 0, 0.95) : 1
        const L = (typeof length === 'function' ? length(p, n) : length) * (1 - lengthVariation * random()) * (edge + (1 - edge) * inside)
        if (!(L > 0)) continue
        const px = p.x, py = p.y, pz = p.z, nx = n.x, ny = n.y, nz = n.z
        const way = typeof comb === 'function' ? comb(p, n) : comb
        let wx = way ? way.x : 0, wy = way ? way.y : 0, wz = way ? way.z : 0
        const off = wx * nx + wy * ny + wz * nz // along the skin
        wx -= off * nx
        wy -= off * ny
        wz -= off * nz
        let sx = nz * nz - nx * ny, sy = nx * nx - ny * nz, sz = ny * ny - nz * nx
        const sl = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1
        sx /= sl
        sy /= sl
        sz /= sl
        const ux = ny * sz - nz * sy, uy = nz * sx - nx * sz, uz = nx * sy - ny * sx
        const f = 24 / size, x = px * f + pz * f * 0.37, y = py * f - pz * f * 0.61
        const l0 = 0.25 * lean[0](x, y) + 0.08 * gaussian(random), l1 = 0.25 * lean[1](x, y) + 0.08 * gaussian(random)
        let dx = nx + wx + sx * l0 + ux * l1, dy = ny + wy + sy * l0 + uy * l1, dz = nz + wz + sz * l0 + uz * l1
        let dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1
        dx /= dl
        dy /= dl
        dz /= dl
        const phase = 6 * lean[0](x * 0.5, y * 0.5) + 0.6 * random(), step = L / last, cos0 = Math.cos(phase), sin0 = Math.sin(phase)
        const layer = lieOn ? volume * random() : hug * (0.15 + 0.85 * random()), fall = gravity * (lieOn ? 5 * step / size : 1.5 / points)
        if (strands === room) {
            room = Math.min(count, 2 * room)
            out = grow(out, 3 * points * room)
            tint = grow(tint, 2 * room)
            roots = grow(roots, room)
            fine = grow(fine, room)
        }
        let qx = px, qy = py, qz = pz, o = 3 * points * strands
        for (let j = 0; j < points; j++, o += 3) {
            const t = j / last
            if (curl) {
                const wave = curl * L * t * 0.5, angle = phase + t * curls * 2 * Math.PI, wc = wave * (Math.cos(angle) - cos0), ws = wave * (Math.sin(angle) - sin0)
                out[o] = qx + wc * sx + ws * ux
                out[o + 1] = qy + wc * sy + ws * uy
                out[o + 2] = qz + wc * sz + ws * uz
            } else {
                out[o] = qx
                out[o + 1] = qy
                out[o + 2] = qz
            }
            if (j === last) break
            dy -= fall
            // it does not grow back into the skin
            const inward = dx * nx + dy * ny + dz * nz
            if (inward < 0.02 && (!lieOn && !skin || j < 2)) {
                dx += nx * (0.02 - inward)
                dy += ny * (0.02 - inward)
                dz += nz * (0.02 - inward)
            }
            dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1
            dx /= dl
            dy /= dl
            dz /= dl
            const vx = qx, vy = qy, vz = qz
            qx += dx * step
            qy += dy * step
            qz += dz * step
            if (skin) {
                const near = skin.find(qx, qy, qz)
                if (near < 0) continue
                const {mean} = skin, ax = mean[near + 3], ay = mean[near + 4], az = mean[near + 5]
                // as high as its layer, and on along the skin
                const high = (qx - mean[near]) * ax + (qy - mean[near + 1]) * ay + (qz - mean[near + 2]) * az, want = layer * Math.min(1, 3.5 * (t + 1 / points)), lift = (want - high) * (high < want ? 1 : 0.6)
                qx += ax * lift
                qy += ay * lift
                qz += az * lift
                let d = dx * ax + dy * ay + dz * az
                dx -= ax * d
                dy -= ay * d
                dz -= az * d
                dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1
                dx /= dl
                dy /= dl
                dz /= dl
                const comb1 = typeof comb === 'function' ? comb(q.set(qx, qy, qz), toward.set(ax, ay, az)) : comb
                if (comb1) {
                    dx += comb1.x * 0.12
                    dy += comb1.y * 0.12
                    dz += comb1.z * 0.12
                }
                d = dx * ax + dy * ay + dz * az
                dx -= ax * d
                dy -= ay * d
                dz -= az * d
                dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1
                dx /= dl
                dy /= dl
                dz /= dl
                continue
            }
            if (!lieOn || j < 1) continue
            const lies = layer * Math.min(1, 3 * t)
            for (const {center, radius: around} of lieOn) {
                const cx = qx - center.x, cy = qy - center.y, cz = qz - center.z, d = Math.sqrt(cx * cx + cy * cy + cz * cz), far = around + lies
                if (d < far) {
                    qx = center.x + cx * (far / d)
                    qy = center.y + cy * (far / d)
                    qz = center.z + cz * (far / d)
                }
            }
            // on top of the head it lies down, and makes no loops
            const {x: tx, y: ty, z: tz} = top!.center, hx = qx - tx, hy = qy - ty, hz = qz - tz
            const high = Math.sqrt(hx * hx + hy * hy + hz * hz), most = top!.radius + layer + 0.04 * top!.radius
            if (qy > ty && high > most) {
                qx = tx + hx * (most / high)
                qy = ty + hy * (most / high)
                qz = tz + hz * (most / high)
            }
            // and none stands off to the side
            const wide = Math.sqrt((qx - tx) * (qx - tx) + (qz - tz) * (qz - tz)), widest = 2 * top!.radius
            if (wide > widest) {
                qx = tx + (qx - tx) * widest / wide
                qz = tz + (qz - tz) * widest / wide
            }
            if (steer) {
                steer(q.set(qx, qy, qz), p)
                qx = q.x
                qy = q.y
                qz = q.z
            }
            // on along the way it was pushed
            dx = qx - vx
            dy = qy - vy
            dz = qz - vz
            dl = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1
            dx /= dl
            dy /= dl
            dz /= dl
        }
        fine[strands] = 0.6 + 0.4 * inside
        const white = random() < grey, k = Math.exp(0.35 * gaussian(random))
        tint[2 * strands] = white ? 0.04 : pigment[0] * k
        tint[2 * strands + 1] = white ? 0 : pigment[1] * k
        roots[strands++] = lo
    }
    const all = out.slice(0, 3 * points * strands), taper = new Float32Array(points * strands)
    for (let i = 0; i < strands; i++) taper.set(thin, points * i)
    yield
    if (clump > 0) yield *gather(all, points, clump, clumps, random)
    yield
    const grown: HairStrands = {
        triangles: roots.slice(0, strands), points: all, counts: new Uint16Array(strands).fill(points), taper, pigment: tint.slice(0, 2 * strands),
        radius: Float32Array.from({length: strands}, (_, i) => radius * fine[i] * (0.8 + 0.4 * random())),
    }
    if (tufts > 0) yield *gatherTuftsSteps(grown, tufts)
    if (coils) yield *coilHairSteps(grown, {seed, ...coils})
    return grown
}

/** Finds the skin near a point: the mean place and normal of the vertices in the nearest cell */
function skinGrid(P: Float64Array, N: Float64Array, size: number) {
    const low = [Infinity, Infinity, Infinity], span = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < P.length; i++) {
        low[i % 3] = Math.min(low[i % 3], P[i])
        span[i % 3] = Math.max(span[i % 3], P[i])
    }
    for (let k = 0; k < 3; k++) span[k] -= low[k]
    const [ox, oy, oz] = low
    // not more cells than fit well into memory
    const cell = Math.max(size, Math.cbrt(span[0] * span[1] * span[2] / 4e6)), nx = Math.floor(span[0] / cell) + 1, ny = Math.floor(span[1] / cell) + 1, nz = Math.floor(span[2] / cell) + 1
    const slot = new Int32Array(nx * ny * nz), sums = new Float64Array(7 * Math.min(P.length / 3, slot.length))
    let cells = 0
    for (let i = 0; i < P.length; i += 3) {
        const k = (Math.floor((P[i] - ox) / cell) * ny + Math.floor((P[i + 1] - oy) / cell)) * nz + Math.floor((P[i + 2] - oz) / cell)
        const o = 7 * ((slot[k] ||= ++cells) - 1)
        for (let c = 0; c < 3; c++) {
            sums[o + c] += P[i + c]
            sums[o + 3 + c] += N[i + c]
        }
        sums[o + 6]++
    }
    const mean = new Float64Array(7 * cells)
    for (let o = 0; o < mean.length; o += 7) {
        const l = Math.hypot(sums[o + 3], sums[o + 4], sums[o + 5]) || 1
        for (let k = 0; k < 3; k++) {
            mean[o + k] = sums[o + k] / sums[o + 6]
            mean[o + 3 + k] = sums[o + 3 + k] / l
        }
    }
    // for each cell that is asked for: how many cells with skin are around it, and which
    const known = new Int32Array(slot.length), around = [0]
    const look = (x: number, y: number, z: number) => {
        const at = around.length
        around.push(0)
        for (let reach = 1; reach < 5 && around.length === at + 1; reach++) {
            for (let a = Math.max(0, x - reach); a <= Math.min(nx - 1, x + reach); a++) {
                for (let b = Math.max(0, y - reach); b <= Math.min(ny - 1, y + reach); b++) {
                    for (let c = Math.max(0, z - reach); c <= Math.min(nz - 1, z + reach); c++) {
                        const v = slot[(a * ny + b) * nz + c]
                        if (v) around.push(7 * (v - 1))
                    }
                }
            }
        }
        around[at] = around.length - at - 1
        return at
    }
    /** @returns where it is in `mean`: place, normal. -1 for none */
    const find = (px: number, py: number, pz: number) => {
        const x = Math.floor((px - ox) / cell), y = Math.floor((py - oy) / cell), z = Math.floor((pz - oz) / cell)
        const inside = x >= 0 && y >= 0 && z >= 0 && x < nx && y < ny && z < nz, k = (x * ny + y) * nz + z
        const at = inside ? known[k] ||= look(x, y, z) : look(x, y, z), end = at + around[at]
        let best = -1, near = Infinity
        for (let i = at + 1; i <= end; i++) {
            const o = around[i], dx = mean[o] - px, dy = mean[o + 1] - py, dz = mean[o + 2] - pz, l = dx * dx + dy * dy + dz * dz
            if (l < near) {
                near = l
                best = o
            }
        }
        if (!inside) around.length = at // not kept
        return best
    }
    return {mean, find}
}

/** Draws strands to the nearest one of some of them, more towards the tips */
function *gather(p: Float32Array, points: number, amount: number, count: number, random: () => number): Steps<void> {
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
    // the guides of each cell, one after the other
    const cellOf = (g: number) => (cell(p[g]) * n + cell(p[g + 1])) * n + cell(p[g + 2]), begin = new Uint32Array(n * n * n + 1), list = new Uint32Array(guides.length)
    for (const g of guides) begin[cellOf(g) + 1]++
    for (let k = 1; k < begin.length; k++) begin[k] += begin[k - 1]
    const put = begin.slice()
    for (const g of guides) list[put[cellOf(g)]++] = g
    const rise = Float64Array.from({length: points}, (_, j) => (j / (points - 1)) ** 1.3)
    const from = p.slice()
    for (let s = 0, turn = 0; s < p.length; s += row) {
        if (++turn % 4096 === 0) yield
        const x = cell(p[s]), y = cell(p[s + 1]), z = cell(p[s + 2])
        let best = -1, near = Infinity
        const x0 = from[s], y0 = from[s + 1], z0 = from[s + 2]
        for (let k = 0; k < 27; k++) {
            const a = x + k % 3 - 1, b = y + (k / 3 | 0) % 3 - 1, c = z + (k / 9 | 0) - 1
            if (a < 0 || b < 0 || c < 0 || a >= n || b >= n || c >= n) continue
            const key = (a * n + b) * n + c
            for (let l = begin[key]; l < begin[key + 1]; l++) {
                const g = list[l], dx = from[g] - x0, dy = from[g + 1] - y0, dz = from[g + 2] - z0, d = dx * dx + dy * dy + dz * dz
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
            const w = own * rise[j]
            for (let k = 3 * j; k < 3 * j + 3; k++) p[s + k] += w * (from[best + k] - from[s + k])
        }
    }
}
