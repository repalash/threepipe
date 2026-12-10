import type {Vec3} from './lattice'
import {BodyDescription, BodySection, scaleBody} from './body'

/**
 * Auto-fit: a {@link BodyDescription} fitted to a car mesh, so a lattice can be built for any car without a hand-written
 * description. It ports the way the wreck-arena game's descriptions were measured by hand: the profile is sampled along
 * the car ({@link sampleBodyProfile}: the top height, the underside and the half width at each height, every 5 cm),
 * and each field is derived from it by a rule ({@link bodyFromProfile}), calibrated on eight hand-measured cars.
 *
 * Car frame: +z forward, +y up, +x left, the origin on the ground under the middle of the car; in metres (or pass
 * `unit`). The wheels are not part of the body: pass them apart (`wheels`), they give the axles and the track.
 */

/** A mesh for the fit, in the car frame: vertex positions (x, y, z per vertex) and triangles by `index`; without an
 * index, every three vertices are a triangle (three.js's convention). Large triangles are sampled inside, so a flat panel
 * with vertices only at its edges still shows in the profile. */
export interface FitMesh {
    positions: ArrayLike<number>
    index?: ArrayLike<number> | null
}

/** A wheel in the car frame: its centre and radius, or its bounds (the centre is the middle of the bounds, the radius
 * half their height). */
export type FitWheel = {center: Vec3, radius: number, halfWidth?: number} | {min: Vec3, max: Vec3}

/** The profile's default bin length along the car (m), see {@link ProfileOptions.step}. */
export const PROFILE_STEP = 0.05
/** The profile's default height and width resolution (m), see {@link ProfileOptions.cell}. */
export const PROFILE_CELL = 0.025

export interface ProfileOptions {
    /** Bin length along the car (m, default 0.05). */
    step?: number
    /** Height and width resolution (m, default 0.025): the cells the half widths are kept in, and the spacing triangles
     * are sampled at. */
    cell?: number
    /** Model units per metre (default 1; a model in centimetres is 100): the rules' lengths are in metres. */
    unit?: number
}

/**
 * The side profile of a car body, in metres, sampled in bins along z (front to rear) and cells up y and across |x|.
 * Empty cells hold NaN. See {@link sampleBodyProfile}.
 */
export interface BodyProfile {
    step: number
    cell: number
    /** Number of bins along z, of cells up y (from y = 0), of cells across |x| (from x = 0). */
    bins: number
    ny: number
    nx: number
    /** The front end (largest z) and the rear end of the body; bin i spans [front - (i + 1) step, front - i step]. */
    front: number
    rear: number
    /** The highest point of each bin, and the lowest. */
    top: Float64Array
    bottom: Float64Array
    /** The largest |x| in each bin and height cell: `halfWidth[bin * ny + j]` for heights [j cell, (j + 1) cell]. */
    halfWidth: Float64Array
    /** The highest and the lowest point of each bin and |x| cell: `topAt[bin * nx + i]` for |x| in [i cell, (i + 1) cell]. */
    topAt: Float64Array
    bottomAt: Float64Array
    /** The bounds of the body's points (m). */
    min: Vec3
    max: Vec3
}

/** The centre z of a profile bin. */
export const profileZ = (p: BodyProfile, bin: number) => p.front - (bin + 0.5) * p.step

/**
 * Samples a car body's profile: every vertex, and points on each triangle larger than the cell, binned along the car.
 * The meshes are the body without its wheels, in the car frame.
 */
export function sampleBodyProfile(meshes: FitMesh[], options: ProfileOptions = {}): BodyProfile {
    const step = options.step ?? PROFILE_STEP, cell = options.cell ?? PROFILE_CELL, s = 1 / (options.unit ?? 1)
    const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity]
    for (const m of meshes) {
        const p = m.positions
        for (let i = 0; i + 2 < p.length; i += 3) for (let r = 0; r < 3; r++) {
            const v = p[i + r] * s
            if (v < min[r]) min[r] = v
            if (v > max[r]) max[r] = v
        }
    }
    if (!(max[2] > min[2])) throw new Error('sampleBodyProfile: no vertices')
    const front = max[2], rear = min[2]
    const bins = Math.max(1, Math.ceil((front - rear) / step - 1e-9))
    const ny = Math.max(1, Math.ceil(Math.max(0, max[1]) / cell) + 1)
    const nx = Math.max(1, Math.ceil(Math.max(-min[0], max[0]) / cell) + 1)
    const top = new Float64Array(bins).fill(NaN), bottom = new Float64Array(bins).fill(NaN)
    const halfWidth = new Float64Array(bins * ny).fill(NaN)
    const topAt = new Float64Array(bins * nx).fill(NaN), bottomAt = new Float64Array(bins * nx).fill(NaN)
    const add = (x: number, y: number, z: number) => {
        const b = Math.min(bins - 1, Math.max(0, Math.floor((front - z) / step)))
        const ax = Math.abs(x)
        const j = Math.min(ny - 1, Math.max(0, Math.floor(y / cell)))
        const i = Math.min(nx - 1, Math.floor(ax / cell))
        const h = b * ny + j, c = b * nx + i
        // NaN fails every comparison: !(a >= b) is true for an empty cell
        if (!(top[b] >= y)) top[b] = y
        if (!(bottom[b] <= y)) bottom[b] = y
        if (!(halfWidth[h] >= ax)) halfWidth[h] = ax
        if (!(topAt[c] >= y)) topAt[c] = y
        if (!(bottomAt[c] <= y)) bottomAt[c] = y
    }
    for (const m of meshes) {
        const p = m.positions, nv = Math.floor(p.length / 3)
        for (let v = 0; v < nv; v++) add(p[3 * v] * s, p[3 * v + 1] * s, p[3 * v + 2] * s)
        const idx = m.index, nt = idx ? Math.floor(idx.length / 3) : Math.floor(nv / 3)
        for (let t = 0; t < nt; t++) {
            const a = 3 * (idx ? idx[3 * t] : 3 * t), b = 3 * (idx ? idx[3 * t + 1] : 3 * t + 1), c = 3 * (idx ? idx[3 * t + 2] : 3 * t + 2)
            const ax = p[a] * s, ay = p[a + 1] * s, az = p[a + 2] * s
            const ux = p[b] * s - ax, uy = p[b + 1] * s - ay, uz = p[b + 2] * s - az
            const vx = p[c] * s - ax, vy = p[c + 1] * s - ay, vz = p[c + 2] * s - az
            const e = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz))
            // the vertices are in; a triangle larger than a cell gets a barycentric grid of points about a cell apart
            const n = Math.min(400, Math.ceil(e / cell))
            if (!(n >= 2)) continue
            for (let k = 0; k <= n; k++) for (let l = 0; l <= n - k; l++) {
                if ((k === 0 && (l === 0 || l === n)) || (k === n && l === 0)) continue
                const u = k / n, w = l / n
                add(ax + u * ux + w * vx, ay + u * uy + w * vy, az + u * uz + w * vz)
            }
        }
    }
    return {step, cell, bins, ny, nx, front, rear, top, bottom, halfWidth, topAt, bottomAt, min, max}
}

// ---------------------------------------------------------------------------------------------------------------------
// Rules

/** The rules' parameters ({@link bodyFromProfile}), in metres. Calibrated on the eight hand-measured cars of the
 * wreck-arena game (the package's AGENT_GUIDE.md has the comparison). */
export const FIT_RULES = {
    /** The roof: the run of bins within this of the highest top in the middle half of the car. */
    roofTolerance: 0.04,
    /** A roof shorter than this is reported (no roof: an open car, whose highest part is its windscreen). */
    minRoofLength: 0.5,
    /** Outside the roof, a part above an empty gap at least this tall, and shorter than the body under the gap, is not
     * the body (a wing on struts). */
    gap: 0.1,
    /** The top profile is a running median over this either side (m): what is shorter than it along the car (a wing's
     * struts, a mirror, an antenna) is not the body's top. */
    spike: 0.2,
    /** The ends' zone: the end drop and narrowing are measured in it, the section tops leave it out. */
    endTaper: 0.3,
    /** The steepest ramp between sections, rise over run (1: 45 degrees; steeper twists the lattice's inner prisms). */
    maxRampSlope: 1,
    /** The steepest a hood, a trunk lid or a bed top may slope in the two-segment fit of each side (rise over run). */
    maxSectionSlope: 0.2,
    /** The shortest nose or tail left when a ramp is widened to the end, and the shortest cabin. */
    minSection: 0.05,
    minCabin: 0.3,
    /** The belt line: the highest height of a roof bin still within this share of the way in from its lower body's half
     * width to its roof's (the tumblehome starts). */
    beltFraction: 0.2,
    /** The roof's half width is measured this far under the roof. */
    roofWidthDepth: 0.05,
    /** The firewall: this far behind the windscreen's base, the nose zone kept between these fractions of the length
     * (the hand-measured cars' range but for a long-hood roadster's 0.45: a van's sloping hood or a curved windscreen's
     * foot puts the base off). */
    firewallSetback: 0.05,
    noseZone: [0.24, 0.36] as [number, number],
    /** The bulkhead: in the middle of the rear ramp, at least this far from the rear end (a hatchback, a van). */
    minTailZone: 0.45,
    /** The rounded box edges (the lattice needs them: sharp edges pinch its inner layer). */
    edgeRadius: 0.1,
    /** Wheel centres closer than this along the car are one axle. */
    axleMerge: 0.3,
}

/** The result of {@link bodyFromProfile} and {@link fitBodyToMesh}. */
export interface BodyFit {
    /** The fitted description, in the car frame (metres, or the input's units with `unit`). */
    description: BodyDescription
    /** The profile it was fitted to (metres). */
    profile: BodyProfile
    /** The wheels as the fit read them (metres): centre, radius and half width each. */
    wheels: {center: Vec3, radius: number, halfWidth: number}[]
    /** Where the axles came from: the wheels, the wheel arches in the underside, or a default share of the length. */
    axlesFrom: 'wheels' | 'arches' | 'default'
    /** The top profile the sections were fitted to (m, per profile bin): the profile's, a part above a gap left out,
     * a running median over `spike` either side. */
    top: number[]
    /** What the fit could not follow, and what it assumed (no roof, a body off centre, no wheels). */
    notes: string[]
}

export interface FitOptions extends ProfileOptions {
    /** The wheels, in the car frame and the input's units: they give the axles, the track and the suspension mounts.
     * Without them, the axles are found at the wheel arches (the underside near the sides rising above the sills), else
     * put 31 % of the length either side of the middle, and the mounts at 3/4 of the half width. */
    wheels?: FitWheel[]
    /** Fields that replace the fitted ones (hand-measured values; `sections` replaces all three). */
    overrides?: Partial<BodyDescription>
    /** The rules' parameters, see {@link FIT_RULES}. */
    rules?: Partial<typeof FIT_RULES>
}

const median = (a: number[]) => {
    const s = a.filter(v => v === v).sort((x, y) => x - y)
    if (!s.length) return NaN
    const m = s.length >> 1
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
const mean = (a: number[]) => { const s = a.filter(v => v === v); return s.length ? s.reduce((x, y) => x + y, 0) / s.length : NaN }
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const round = (v: number) => Math.round(v * 1000) / 1000

/** The wheels in metres: centre, radius, half width (from bounds: the middle, half the height, half the width). */
function readWheels(wheels: FitWheel[], s: number) {
    return wheels.map(w => {
        if ('min' in w) {
            const c: Vec3 = [(w.min[0] + w.max[0]) / 2 * s, (w.min[1] + w.max[1]) / 2 * s, (w.min[2] + w.max[2]) / 2 * s]
            return {center: c, radius: (w.max[1] - w.min[1]) / 2 * s, halfWidth: (w.max[0] - w.min[0]) / 2 * s}
        }
        return {center: w.center.map(v => v * s) as Vec3, radius: w.radius * s, halfWidth: (w.halfWidth ?? w.radius * 0.35) * s}
    })
}

/** One side of the roof in the two-segment fit: the ramp's foot (bin), the section's top, and the fit's error. */
interface SideFit {foot: number, top: number}

/**
 * The rules: a description from a body profile, as the wreck-arena cars' descriptions were measured by hand.
 *
 * - **Length**: the body's, the lattice centred on z = 0 (a body off centre is noted). **Width**: twice the median half
 *   width along the wheelbase (a mirror or a flare is short). **Floor**: the median underside along the wheelbase.
 * - **Sections**: the roof is the run of bins within `roofTolerance` of the highest top in the middle half of the car,
 *   at their mean height (less the crown, which the lattice adds on top). Either side of it, a continuous two-segment least-squares fit of the top profile: a line down
 *   from the roof's edge to the ramp's foot, then the lower section (a hood, a trunk lid, a bed's sides) as a line no
 *   steeper than `maxSectionSlope`; the section's top is that line's mean outside the ends' zone. A ramp steeper than
 *   `maxRampSlope` is widened by moving its foot out, and the roof's edge in only when the foot reaches the car's end.
 *   The top profile leaves out a part above an empty gap outside the roof (a wing), and what is shorter than `spike`
 *   along the car (a running median: a wing's struts, an antenna). A roof that reaches the end zone has no
 *   ramp on that side (a van): the end section is a sliver at the roof's height.
 * - **Roof half width**: the median over the roof's bins of the half width `roofWidthDepth` under the roof. **Belt**:
 *   the median of the highest height still within `beltFraction` of the way in from a bin's lower body half width to
 *   its roof's (where the tumblehome starts).
 * - **Ends**: over `endTaper`; the drop of the top and the narrowing over its outer half (the mean of both ends), the
 *   underside's lift over all of it (kept when over 3 cm); the crown from the roof's top at the middle and at half its
 *   half width; the edge radius `edgeRadius`.
 * - **Zones**: the firewall `firewallSetback` behind the windscreen's base (the front ramp's foot), the nose zone kept
 *   within `noseZone` of the length; the bulkhead in the middle of the rear ramp, at least `minTailZone` from the end.
 * - **Axles** from the wheels (their centres, merged within `axleMerge`); the mounts at the tyres' inner faces.
 * - **Beads** (the crumple seeds) 0.27 and 0.57 m from the front and 0.25 m from the rear, inside the crumple zones.
 */
export function bodyFromProfile(p: BodyProfile, options: FitOptions = {}): BodyFit {
    const R = {...FIT_RULES, ...options.rules}
    const unit = options.unit ?? 1
    const notes: string[] = []
    const B = p.bins, ny = p.ny, nx = p.nx, cell = p.cell, step = p.step
    const z = (b: number) => profileZ(p, b)
    const range = (a: number, e: number) => Array.from({length: Math.max(0, e - a + 1)}, (_, k) => a + k)
    const length = p.front - p.rear, mid = (p.front + p.rear) / 2, halfL = length / 2
    if (Math.abs(mid) > 0.03) notes.push(`the body's middle is at z = ${mid.toFixed(2)}: the description is centred on z = 0 (fit the meshes moved under their middle, and move the lattice back with movedLattice)`)
    const hwCell = (b: number, j: number) => p.halfWidth[b * ny + j]
    const hwAt = (b: number, y0: number, y1: number) => {
        let m = NaN
        for (let j = Math.max(0, Math.floor(y0 / cell)); j <= Math.min(ny - 1, Math.floor(y1 / cell)); j++) { const v = hwCell(b, j); if (v === v && !(m >= v)) m = v }
        return m
    }
    const binHw = (b: number) => hwAt(b, -Infinity, Infinity)

    // ---- the axles
    const wheels = readWheels(options.wheels ?? [], 1 / unit)
    let axles: number[], mount = NaN, axlesFrom: BodyFit['axlesFrom']
    if (wheels.length) {
        const zs = wheels.map(w => w.center[2]).sort((a, b) => b - a)
        axles = []
        let group: number[] = []
        for (const v of zs) {
            if (group.length && group[group.length - 1] - v > R.axleMerge) { axles.push(mean(group)); group = [] }
            group.push(v)
        }
        axles.push(mean(group))
        // the tyres' inner faces (the narrowest wheel: a steered wheel's bounds are wider than the tyre)
        mount = median(wheels.map(w => Math.abs(w.center[0]))) - Math.min(...wheels.map(w => w.halfWidth))
        axlesFrom = 'wheels'
    } else {
        // the wheel arches: runs of bins where the underside near the sides is well above the sills
        const side = range(0, B - 1).map(b => {
            let m = NaN
            for (let i = Math.floor(0.75 * binHw(b) / cell); i < nx; i++) { const v = p.bottomAt[b * nx + i]; if (v === v && !(m <= v)) m = v }
            return m
        })
        const sill = median(side.slice(Math.floor(B / 4), Math.ceil(3 * B / 4)))
        const runs: number[][] = []
        side.forEach((v, b) => { if (v > sill + 0.15) { if (b > 0 && side[b - 1] > sill + 0.15) runs[runs.length - 1].push(b); else runs.push([b]) } })
        const longest = (rs: number[][]) => rs.reduce((a, r) => r.length > a.length ? r : a, [] as number[])
        const fa = longest(runs.filter(r => z(r[0]) > mid)), ra = longest(runs.filter(r => z(r[0]) < mid))
        if (fa.length * step >= 0.3 && ra.length * step >= 0.3) {
            axles = [fa, ra].map(r => (z(r[0]) + z(r[r.length - 1])) / 2)
            axlesFrom = 'arches'
            notes.push('no wheels given: the axles are at the wheel arches')
        } else {
            axles = [mid + 0.31 * length, mid - 0.31 * length]
            axlesFrom = 'default'
            notes.push('no wheels given and no wheel arches found: the axles are 31 % of the length either side of the middle')
        }
    }
    const zLo = Math.min(...axles), zHi = Math.max(...axles)
    let base = range(0, B - 1).filter(b => z(b) >= zLo && z(b) <= zHi)
    if (base.length < 3) base = range(0, B - 1).filter(b => Math.abs(z(b) - mid) < length / 4)

    // ---- the width and the floor
    const halfW = median(base.map(binHw))
    const floorY = median(base.map(b => p.bottom[b]))
    if (!(mount === mount)) mount = 0.75 * halfW
    mount = clamp(mount, 0.3 * halfW, halfW - 0.05)

    // ---- the top profile and the roof
    // a running median over +-spike: keeps ramps and steps, leaves out what is shorter than spike along the car
    const spikeBins = Math.max(1, Math.round(R.spike / step))
    // (the window shrinks at the ends, so an end bin is not outvoted by copies of the bumper's)
    const medSpike = (a: ArrayLike<number>) => range(0, B - 1).map(b => {
        const w = Math.min(spikeBins, b, B - 1 - b)
        return median(range(b - w, b + w).map(k => a[k]))
    })
    const roofRun = (t: number[]) => {
        let best = -1
        for (let b = 0; b < B; b++) if (Math.abs(z(b) - mid) <= length / 4 && t[b] === t[b] && (best < 0 || t[b] > t[best])) best = b
        if (best < 0) best = B >> 1
        let a = best, e = best
        while (a > 0 && t[a - 1] >= t[best] - R.roofTolerance) a--
        while (e < B - 1 && t[e + 1] >= t[best] - R.roofTolerance) e++
        return [a, e]
    }
    const [pa0, pe0] = roofRun(medSpike(p.top))
    // outside the roof: a part above an empty gap, shorter than the body under it, is not the body (a wing on struts)
    const top = Array.from(p.top)
    const gapCells = Math.max(1, Math.round(R.gap / cell))
    const filled = (b: number, j: number) => hwCell(b, j) === hwCell(b, j)
    // (not in the outer half of the ends' zone either: a slice there cuts through overhangs, a hatch's lip over a
    // bumper set further in; the running median takes a wing's end there)
    const endGap = Math.round(R.endTaper / 2 / step)
    for (let b = endGap; b < B - endGap; b++) {
        if (b >= pa0 && b <= pe0) continue
        let lo = -1, j = -1
        for (let k = 0; k < ny; k++) if (filled(b, k)) { if (lo < 0) lo = k; j = k }
        while (j > lo) {
            let k = j
            while (k > lo && filled(b, k)) k-- // the part above: cells (k, j]
            if (k <= lo) break
            let e = k
            while (e > lo && !filled(b, e)) e-- // the gap: cells (e, k]
            if (k - e >= gapCells && j - k < e - lo + 1) { top[b] = Math.min(top[b], (e + 1) * cell); j = e } else break
        }
    }
    const tm = medSpike(top)
    const [pa, pe] = roofRun(tm)
    const roof = mean(tm.slice(pa, pe + 1))
    let cabMax = z(pa) + step / 2, cabMin = z(pe) - step / 2
    if (cabMax - cabMin < R.minRoofLength) notes.push(`no roof: the highest part in the middle is ${(cabMax - cabMin).toFixed(2)} m long (an open car's windscreen?); the cabin is fitted to it, at its height`)

    // ---- either side of the roof: the ramp and the lower section, a continuous two-segment least-squares fit
    const fitSide = (dir: -1 | 1): SideFit | null => {
        const z0 = dir < 0 ? cabMax : cabMin
        // a roof reaching the ends' zone: no ramp on this side
        if (dir < 0 ? z0 >= p.front - R.endTaper : z0 <= p.rear + R.endTaper) return null
        // the end bin (a bumper's face) is left out
        const bins = (dir < 0 ? range(1, pa - 1).reverse() : range(pe + 1, B - 2)).filter(b => tm[b] === tm[b])
        if (bins.length < 2) return null
        const edge = dir < 0 ? p.front - R.endTaper : p.rear + R.endTaper
        let best: SideFit & {err: number} = {err: Infinity, foot: bins[0], top: roof}
        for (let fi = 0; fi < bins.length; fi++) {
            const zf = z(bins[fi])
            // unknowns: the height at the foot (t) and the lower section's slope (s, per metre outward):
            // the ramp's bins predict roof (1 - u) + t u, the lower section's t + s d (d: the distance out from the foot)
            let a11 = 0, a12 = 0, a22 = 0, b1 = 0, b2 = 0
            for (let k = 0; k < bins.length; k++) {
                const y = tm[bins[k]], zb = z(bins[k])
                if (k < fi) { const u = (zb - z0) / (zf - z0); a11 += u * u; b1 += u * (y - roof * (1 - u)) } else { const d = Math.abs(zb - zf); a11 += 1; a12 += d; a22 += d * d; b1 += y; b2 += d * y }
            }
            const det = a11 * a22 - a12 * a12
            let s = det > 1e-12 ? (a11 * b2 - a12 * b1) / det : 0
            s = clamp(s, -R.maxSectionSlope, R.maxSectionSlope)
            const t = (b1 - a12 * s) / a11
            let err = 0
            for (let k = 0; k < bins.length; k++) {
                const y = tm[bins[k]], zb = z(bins[k])
                const pred = k < fi ? roof + (t - roof) * (zb - z0) / (zf - z0) : t + s * Math.abs(zb - zf)
                err += (y - pred) ** 2
            }
            if (err < best.err) {
                // the section's top: the lower line's mean outside the ends' zone (its height at the foot when the foot is
                // in the zone)
                const out = Math.max(0, (edge - zf) * -dir)
                best = {err, foot: bins[fi], top: t + s * out / 2}
            }
        }
        return {foot: best.foot, top: Math.min(best.top, roof)}
    }
    const front = fitSide(-1), rear = fitSide(1)
    const noseTop = front ? front.top : roof, tailTop = rear ? rear.top : roof
    // the sections in the lattice's frame: the model's z, the outer ends at +-length / 2
    // (inside the lattice's ends: a body off centre reaches past one of them)
    let noseMin = Math.min(halfL - R.minSection, front ? z(front.foot) : cabMax + R.minSection)
    let tailMax = Math.max(-halfL + R.minSection, rear ? z(rear.foot) : cabMin - R.minSection)
    cabMax = Math.min(cabMax, noseMin); cabMin = Math.max(cabMin, tailMax)
    const screenBase = noseMin, rearRampMid = rear ? (cabMin + z(rear.foot)) / 2 : cabMin
    // widen the ramps to maxRampSlope: the foot moves out first, then the roof's edge in
    const need = (rise: number) => rise / R.maxRampSlope
    if (noseMin - cabMax < need(roof - noseTop)) {
        noseMin = Math.min(halfL - R.minSection, cabMax + need(roof - noseTop))
        cabMax = Math.min(cabMax, noseMin - need(roof - noseTop))
    }
    if (cabMin - tailMax < need(roof - tailTop)) {
        tailMax = Math.max(-halfL + R.minSection, cabMin - need(roof - tailTop))
        cabMin = Math.max(cabMin, tailMax + need(roof - tailTop))
    }
    if (cabMax - cabMin < R.minCabin) {
        const c = (cabMax + cabMin) / 2
        cabMax = c + R.minCabin / 2; cabMin = c - R.minCabin / 2
        noseMin = Math.max(noseMin, cabMax); tailMax = Math.min(tailMax, cabMin)
        notes.push(`the ramps left no cabin: it is kept ${R.minCabin} m long`)
    }

    // ---- the belt line and the roof's width, over the roof's bins: the roof's half width `roofWidthDepth` under the roof;
    // the belt, the highest height still within `beltFraction` of the way in from the lower body's half width to it
    const roofBins = range(pa, pe)
    const sides = roofBins.map(b => {
        const lower = hwAt(b, floorY + 0.1, floorY + 0.5)
        let rt = NaN
        for (let j = Math.min(ny - 1, Math.floor((roof - R.roofWidthDepth) / cell)); j >= 0 && !(rt === rt); j--) rt = hwCell(b, j)
        let belt = NaN
        const limit = lower - R.beltFraction * (lower - rt)
        for (let j = Math.min(ny - 1, Math.floor((roof - R.roofWidthDepth) / cell)); j >= Math.ceil((floorY + 0.2) / cell); j--) {
            const v = hwCell(b, j)
            if (v === v && v >= limit) { belt = (j + 1) * cell; break }
        }
        return {belt, rt}
    })
    let beltY = median(sides.map(f => f.belt))
    if (!(beltY === beltY)) beltY = floorY + 0.6 * (roof - floorY)
    beltY = clamp(beltY, floorY + 0.1, roof - 0.1)
    let roofHalfWidth = median(sides.map(f => f.rt))
    if (!(roofHalfWidth === roofHalfWidth)) roofHalfWidth = 0.75 * halfW
    roofHalfWidth = clamp(roofHalfWidth, 0.2 * halfW, halfW)

    // the crown: bodyPoint lifts every top by crown (1 - xn^2), so the top at xn = 1/2 (clear of the roof's rounded edges)
    // is 1/4 of it under the middle, and the profile's tops (at the middle) are the sections' tops plus the crown
    const ci = Math.min(nx - 1, Math.floor(0.5 * roofHalfWidth / cell))
    // (no bin with both points, an open top whose highest parts are side rails: no crown, as the belt and roof width
    // above default for what isn't there)
    const crownDrop = median(roofBins.map(b => p.topAt[b * nx] - p.topAt[b * nx + ci]))
    const crown = crownDrop === crownDrop ? clamp(crownDrop / 0.25, 0, 0.06) : 0
    const sections: BodySection[] = [
        {name: 'nose', zMin: round(noseMin), zMax: round(halfL), top: round(noseTop - crown)},
        {name: 'cabin', zMin: round(cabMin), zMax: round(cabMax), top: round(roof - crown)},
        {name: 'tail', zMin: round(-halfL), zMax: round(tailMax), top: round(tailTop - crown)},
    ]

    // ---- the ends: the drop of the top and the narrowing over the last half of the ends' zone (the highest top and the
    // widest half width there, so a bumper sticking out of a tailgate does not count as the end)
    const endTaper = Math.min(R.endTaper, length / 4)
    const nEnd = Math.max(1, Math.round(endTaper / 2 / step))
    const endF = range(0, nEnd - 1), endR = range(B - nEnd, B - 1)
    const maxOf = (bs: number[], f: (b: number) => number) => Math.max(...bs.map(f).filter(v => v === v))
    const endNarrow = clamp(mean([1 - maxOf(endF, binHw) / halfW, 1 - maxOf(endR, binHw) / halfW]), 0, 0.3)
    // no steeper than half the taper on average (the hand-measured cars' steepest is 0.47): a steeper drop twists the
    // lattice's inner layer at the ends
    const endDrop = clamp(mean([noseTop - maxOf(endF, b => top[b]), tailTop - maxOf(endR, b => top[b])]), 0, endTaper / 2)
    const endBins = Math.max(1, Math.round(endTaper / step))
    const lift = mean([median(range(0, endBins - 1).map(b => p.bottom[b])), median(range(B - endBins, B - 1).map(b => p.bottom[b]))]) - floorY
    const edgeRadius = Math.min(R.edgeRadius, (roof - floorY) / 4, halfW / 2)

    // ---- the zones
    const firewallZ = clamp(screenBase - R.firewallSetback, halfL - R.noseZone[1] * length, halfL - R.noseZone[0] * length)
    const bulkheadZ = Math.min(Math.max(rearRampMid, -halfL + R.minTailZone), firewallZ - 0.3)
    const beads = [{z: halfL - 0.27, scale: 0.6, height: 0.015}, {z: halfL - 0.57, scale: 0.75, height: -0.015}, {z: -(halfL - 0.25), scale: 0.6, height: 0.015}]
        .filter(b => b.z > 0 ? b.z > firewallZ : b.z < bulkheadZ).map(b => ({...b, z: round(b.z)}))

    let d: BodyDescription = {
        length: round(length), width: round(2 * halfW), floorY: round(floorY),
        sections,
        beltY: round(beltY), roofHalfWidth: round(roofHalfWidth),
        endTaper: round(endTaper), endNarrow: round(endNarrow), endDrop: round(endDrop),
        ...lift > 0.03 ? {endLift: round(Math.min(lift, (roof - floorY) / 3))} : {},
        crown: round(crown), edgeRadius: round(edgeRadius),
        firewallZ: round(firewallZ), bulkheadZ: round(bulkheadZ),
        beads,
        axles: axles.map(round), mountHalfWidth: round(mount),
    }
    // back to the model's units: every length, the beads' ridges included (fitBody would keep them at their metre size)
    if (unit !== 1) d = scaleBody(d, unit)
    if (options.overrides) d = {...d, ...options.overrides}
    return {description: d, profile: p, wheels, axlesFrom, top: tm, notes}
}

/**
 * A body description fitted to a car mesh: {@link sampleBodyProfile}, then {@link bodyFromProfile}. The meshes are the
 * body without its wheels, in the car frame (+z forward, +y up, the origin on the ground under the middle of the body);
 * the wheels go in `options.wheels`. Build the lattice with `bodyCage` and `bodyLattice`, as for a hand-written one.
 *
 * ```ts
 * const fit = fitBodyToMesh([{positions, index}], {wheels: [{min: [0.6, 0, 1], max: [0.85, 0.6, 1.6]}, ...]})
 * const cage = bodyCage(fit.description)
 * const lattice = buildShellLattice(bodyLattice(fit.description, cage.beams, cage.keyPoints).lattice)
 * ```
 */
export function fitBodyToMesh(meshes: FitMesh[], options: FitOptions = {}): BodyFit {
    return bodyFromProfile(sampleBodyProfile(meshes, options), options)
}
