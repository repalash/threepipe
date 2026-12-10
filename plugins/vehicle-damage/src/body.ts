import {BeamSpec, buildShellLattice, KeyPointSpec, ShellLattice, ShellLatticeOptions, ShellSurface, Vec3, ZoneMaterial} from './lattice'

/**
 * Body descriptions: a car body as a three-box side profile (sections joined by ramps, a tumblehome, rounded edges,
 * crumple beads, hardpoints at the sills and suspension mounts), tessellated into the closed quad surface the lattice
 * is built from (`bodyLattice`), the cage beams and key points from a description (`bodyCage`), the stand-in body
 * (`standInBody`), and the description of panels that can come loose (`PartSpec`).
 *
 * Car frame: +z forward, +y up, +x left, the origin on the ground under the middle of the car.
 */

// ---------------------------------------------------------------------------------------------------------------------
// Stand-in body: an 80s three-box car, 4.2 m x 1.7 m x 1.3 m, floor at y = 0.3, pointing +z

/** One box of the side profile. Consecutive boxes are joined by smooth ramps (windscreen, rear window). */
export interface BodySection {name: string, zMin: number, zMax: number, top: number}

export interface BodyDescription {
    length: number
    width: number
    floorY: number
    /** Ordered front (+z) to rear. */
    sections: BodySection[]
    /** Height where the greenhouse starts narrowing (tumblehome) and its half width at the roof. */
    beltY: number
    roofHalfWidth: number
    /** Plan-view rounding: the last `endTaper` m at each end narrow by `endNarrow` (fraction) and drop by `endDrop` m. */
    endTaper: number
    endNarrow: number
    endDrop: number
    /** Optional: the floor rises by `endLift` m over the same last `endTaper` m at each end (an overhang's underside
     * climbing to the bumper: the approach and departure angles). Without it the floor is flat to the ends. */
    endLift?: number
    /** Transverse crown of the top surfaces, m. */
    crown: number
    /** Radius of the rounded box edges, m (applied before the profile mapping). Sharp 90 degree edges make the mitred
     * inner layer pinch to sliver tets at the corners. */
    edgeRadius: number
    /** Zone boundaries: z > firewallZ is the nose, z < bulkheadZ the tail, the cabin in between. */
    firewallZ: number
    bulkheadZ: number
    /** Crumple beads: stations (z) with a yield multiplier and a ridge height (m, + out, - in) across the panels, as
     * stamped beads on real rails and aprons. Under axial load the ridge turns compression into an out-of-plane push,
     * so the panel folds there instead of shortening uniformly. */
    beads: {z: number, scale: number, height: number}[]
    /** Axle positions (z) and track half width for the suspension-mount hardpoints. */
    axles: number[]
    mountHalfWidth: number
}

export const ZONE_NOSE = 0, ZONE_CABIN = 1, ZONE_TAIL = 2, ZONE_DOOR = 3

/** The four zone materials (nose, cabin, tail, door skins), indexed by ZONE_NOSE..ZONE_DOOR, tuned on the stand-in
 * body. Started from steel treated as rigid-plastic (see {@link DamageSolverOptions.compliance}): a crumple zone yields
 * early (0.3-1 % strain, hardening 2, down to 35 % of its length), a safety cell late (3-6 %, hardening 10, 70 %). */
export function standInZones(): ZoneMaterial[] {
    // Deviations from the report's table, measured on this lattice (see tests/unit/vehicle-damage-lattice.test.ts):
    // - compliance 5e-7 m/N instead of ~0: with near-rigid edges the 1-iteration solver never converges inside a step,
    //   so the end-of-step strain measures the solver's lag behind the impact rather than load, and dent depth stopped
    //   tracking impact energy (pole dent 7 mm at both 12 and 30 m/s with a slow piston). With alpha / dt_sub^2 ~ 1/m the
    //   strain is the elastic strain F alpha / L, so yieldStrain is a yield force (beamDeform), here 0.01 x 0.25 m /
    //   5e-7 = 5 kN per edge, about 350 kN over a nose cross-section. Zones still differ only by yield.
    // - yieldStrain 1 % (report 0.3-1 %): 0.6 % gave about 100 kN per section, too soft (a 30 m/s pole crushed for 0.7 s
    //   until the nose bottomed out and tets inverted); 2 % stored so much elastic energy that the struck patch bounced.
    // - volumeYield equal to yieldStrain (report 2-5 %): stiffer tets restored the crushed prisms' volume while the
    //   edges gave in (12 m/s wall: 68 % of the peak dent kept at 3 %, 74 % at 0.6 %; 0 % lost anti-inversion).
    const C = 5e-7
    return [
        {name: 'nose', yieldStrain: 0.01, hardening: 2, compressionLimit: 0.35, expansionLimit: 1.15, compliance: C, volumeYield: 0.01, breakStrain: 0.3},
        // safety cell: stiffer (1e-7) with 3 % yield = 75 kN per edge; at 5e-7 and 4 % its elastic store threw a 30 m/s
        // side hit back from 16.9 cm to 4.6 cm
        {name: 'cabin', yieldStrain: 0.03, hardening: 10, compressionLimit: 0.7, expansionLimit: 1.05, compliance: 1e-7, volumeYield: 0.05, breakStrain: Infinity},
        {name: 'tail', yieldStrain: 0.01, hardening: 2, compressionLimit: 0.35, expansionLimit: 1.15, compliance: C, volumeYield: 0.01, breakStrain: 0.3},
        // door skins: outer-panel row of the report, over the cage (sills, pillars and roof stay 'cabin')
        {name: 'door', yieldStrain: 0.015, hardening: 4, compressionLimit: 0.4, expansionLimit: 1.1, compliance: C, volumeYield: 0.015, breakStrain: 0.3},
    ]
}

export const STAND_IN_BODY: BodyDescription = {
    length: 4.2, width: 1.7, floorY: 0.3,
    sections: [
        {name: 'nose', zMin: 1.05, zMax: 2.1, top: 0.92},
        {name: 'cabin', zMin: -0.55, zMax: 0.45, top: 1.3},
        {name: 'tail', zMin: -2.1, zMax: -1.1, top: 0.98},
    ],
    beltY: 0.95, roofHalfWidth: 0.66,
    endTaper: 0.3, endNarrow: 0.06, endDrop: 0.06,
    crown: 0.03,
    edgeRadius: 0.12,
    firewallZ: 1.0, bulkheadZ: -1.05,
    beads: [{z: 1.75, scale: 0.6, height: 0.015}, {z: 1.4, scale: 0.75, height: -0.015}, {z: -1.75, scale: 0.6, height: 0.015}, {z: -1.4, scale: 0.75, height: -0.015}],
    axles: [1.3, -1.3], mountHalfWidth: 0.62,
}

const roofY = (d: BodyDescription) => Math.max(...d.sections.map(s => s.top))
const smooth01 = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t) }

/** Roof line of the side profile at z: the sections' tops joined by smoothstep ramps, with the end drop. */
export function profileTop(d: BodyDescription, z: number) {
    const S = d.sections
    let top = S[S.length - 1].top
    if (z >= S[0].zMin) top = S[0].top
    else for (let i = 0; i < S.length - 1; i++) {
        const a = S[i], b = S[i + 1]
        if (z < a.zMin && z > b.zMax) { top = b.top + (a.top - b.top) * smooth01((z - b.zMax) / (a.zMin - b.zMax)); break }
        if (z <= b.zMax && z >= b.zMin) { top = b.top; break }
    }
    const end = d.length / 2 - d.endTaper
    return top - d.endDrop * smooth01((Math.abs(z) - end) / d.endTaper)
}

/** Moves a point on the parameter box surface onto the same box with rounded edges (radius d.edgeRadius in metres of the
 * nominal extents: half width, full height, half length). */
export function roundBoxParam(d: BodyDescription, xn: number, yn: number, zn: number): Vec3 {
    const ex = d.width / 2, ey = (roofY(d) - d.floorY) / 2, ez = d.length / 2, R = d.edgeRadius
    if (!(R > 0)) return [xn, yn, zn]
    const q = [xn * ex, (yn - 0.5) * 2 * ey, zn * ez], e = [ex - R, ey - R, ez - R]
    const c = q.map((x, i) => Math.max(-e[i], Math.min(e[i], x)))
    const dx = q[0] - c[0], dy = q[1] - c[1], dz = q[2] - c[2], l = Math.hypot(dx, dy, dz) || 1
    return [(c[0] + R * dx / l) / ex, (c[1] + R * dy / l) / (2 * ey) + 0.5, (c[2] + R * dz / l) / ez]
}

/** Maps box parameters (xn in [-1,1], yn in [0,1], zn in [-1,1]) to the body surface/volume in local space. */
export function bodyPoint(d: BodyDescription, xn: number, yn: number, zn: number): Vec3 {
    const z = zn * d.length / 2
    const top = profileTop(d, z)
    const end = d.length / 2 - d.endTaper
    const floor = d.endLift ? d.floorY + d.endLift * smooth01((Math.abs(z) - end) / d.endTaper) : d.floorY
    let y = floor + yn * (top - floor)
    let hw = d.width / 2 * (1 - d.endNarrow * smooth01((Math.abs(z) - end) / d.endTaper))
    if (y > d.beltY) hw -= (hw - d.roofHalfWidth) * Math.min(1, (y - d.beltY) / (roofY(d) - d.beltY))
    y += d.crown * (1 - xn * xn) * yn
    return [xn * hw, y, z]
}

/**
 * Tessellates the stand-in body's closed outer surface as a welded quad grid (a box surface with nx x ny x nz cells
 * mapped through bodyPoint) at about `spacing` m, with zones, hardpoints, beads. Also usable for the render mesh.
 */
export function tessellateBody(d: BodyDescription, spacing: number): ShellSurface & {counts: Vec3} {
    const nx = Math.max(2, Math.round(d.width / spacing))
    const ny = Math.max(2, Math.round((roofY(d) - d.floorY) / spacing))
    const nz = Math.max(2, Math.round(d.length / spacing))
    const idx = new Int32Array((nx + 1) * (ny + 1) * (nz + 1)).fill(-1)
    const at = (i: number, j: number, k: number) => (k * (ny + 1) + j) * (nx + 1) + i
    const pos: number[] = [], zone: number[] = [], hard: number[] = [], ys: number[] = []
    for (let k = 0; k <= nz; k++) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
        if (i > 0 && i < nx && j > 0 && j < ny && k > 0 && k < nz) continue
        idx[at(i, j, k)] = pos.length / 3
        const [xn, yn, zn] = roundBoxParam(d, -1 + 2 * i / nx, j / ny, -1 + 2 * k / nz)
        const p = bodyPoint(d, xn, yn, zn)
        // bead ridges on the side, top and bottom faces (not the end faces), cos^2 profile one spacing wide
        if (k > 0 && k < nz) for (const b of d.beads) {
            const t = Math.abs(p[2] - b.z) / spacing
            if (t >= 1) continue
            const hgt = b.height * Math.cos(t * Math.PI / 2) ** 2
            if (i === 0) p[0] -= hgt
            if (i === nx) p[0] += hgt
            if (j === ny) p[1] += hgt
            if (j === 0) p[1] -= hgt
        }
        pos.push(...p)
        const door = (i === 0 || i === nx) && j > 0 && p[1] < d.beltY && p[2] < d.firewallZ - spacing * 0.5 && p[2] > d.bulkheadZ + spacing * 0.5
        zone.push(p[2] > d.firewallZ ? ZONE_NOSE : p[2] < d.bulkheadZ ? ZONE_TAIL : door ? ZONE_DOOR : ZONE_CABIN)
        // hardpoints: floor along the cabin sills, and suspension mounts around each axle
        const floor = j === 0
        const sill = floor && Math.abs(p[0]) > d.width / 2 - spacing * 1.01 && p[2] <= d.firewallZ && p[2] >= d.bulkheadZ
        const mount = floor && d.axles.some(az => Math.abs(p[2] - az) < spacing * 0.75) && Math.abs(Math.abs(p[0]) - d.mountHalfWidth) < spacing * 0.75
        hard.push(sill || mount ? 1 : 0)
        let sc = 1
        for (const b of d.beads) if (Math.abs(p[2] - b.z) < spacing * 0.5) sc = Math.min(sc, b.scale)
        ys.push(sc)
    }
    const quads: number[] = []
    const face = (cells: number[][], axis: number, sign: number) => {
        // orient each quad outward: its normal must point along +-axis (true for this mapping, see bodyPoint)
        for (const c of cells) {
            const [a, b, cc, dd] = c
            const P = (v: number) => [pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]]
            const pa = P(a), pc = P(cc), pb = P(b), pd = P(dd)
            const u = [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]], v = [pd[0] - pb[0], pd[1] - pb[1], pd[2] - pb[2]]
            const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
            if (n[axis] * sign >= 0) quads.push(a, b, cc, dd)
            else quads.push(a, dd, cc, b)
        }
    }
    const cells: number[][][] = [[], [], [], [], [], []]
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) {
        cells[0].push([idx[at(0, j, k)], idx[at(0, j + 1, k)], idx[at(0, j + 1, k + 1)], idx[at(0, j, k + 1)]])
        cells[1].push([idx[at(nx, j, k)], idx[at(nx, j + 1, k)], idx[at(nx, j + 1, k + 1)], idx[at(nx, j, k + 1)]])
    }
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
        cells[2].push([idx[at(i, 0, k)], idx[at(i + 1, 0, k)], idx[at(i + 1, 0, k + 1)], idx[at(i, 0, k + 1)]])
        cells[3].push([idx[at(i, ny, k)], idx[at(i + 1, ny, k)], idx[at(i + 1, ny, k + 1)], idx[at(i, ny, k + 1)]])
    }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        cells[4].push([idx[at(i, j, 0)], idx[at(i + 1, j, 0)], idx[at(i + 1, j + 1, 0)], idx[at(i, j + 1, 0)]])
        cells[5].push([idx[at(i, j, nz)], idx[at(i + 1, j, nz)], idx[at(i + 1, j + 1, nz)], idx[at(i, j + 1, nz)]])
    }
    face(cells[0], 0, -1); face(cells[1], 0, 1); face(cells[2], 1, -1); face(cells[3], 1, 1); face(cells[4], 2, -1); face(cells[5], 2, 1)
    return {
        positions: Float32Array.from(pos), quads: Uint32Array.from(quads), zone: Uint8Array.from(zone),
        hardpoint: Uint8Array.from(hard), group: new Uint16Array(pos.length / 3), yieldScale: Float32Array.from(ys),
        counts: [nx, ny, nz],
    }
}

/** The lattice options of {@link bodyLattice}: the grid's spacing (m, default 0.25), the shell's thickness (m, default
 * 0.08), the seed of the yield jitter (default 1), and the mass the nodes carry (kg, default 800). */
export interface BodyLatticeOptions {spacing?: number, thickness?: number, seed?: number, totalMass?: number}

/**
 * A body lattice from a description, cage beams and key points (any car whose shape the three-box description can
 * follow; `bodyCage` gives the beams and key points from the description). `standInBody` is this with the stand-in's
 * own beams and key points. Returns the lattice build options (`buildShellLattice(result.lattice)`), the description,
 * the grid's cell counts and the surface (for a render mesh: `surface.tessellate(0.04)`, or sample `surface.point`).
 */
export function bodyLattice(d: BodyDescription, beams: BeamSpec[], keyPoints: KeyPointSpec[], opts: BodyLatticeOptions = {}) {
    const spacing = opts.spacing ?? 0.25
    const surface = tessellateBody(d, spacing)
    const lattice: ShellLatticeOptions = {
        surface, thickness: opts.thickness ?? 0.08, zones: standInZones(), totalMass: opts.totalMass ?? 800,
        beams, keyPoints, yieldJitter: 0.15, seed: opts.seed ?? 1,
    }
    return {
        lattice,
        description: d,
        counts: surface.counts,
        surface: {
            point: (xn: number, yn: number, zn: number) => bodyPoint(d, xn, yn, zn),
            tessellate: (s: number) => tessellateBody(d, s),
        },
    }
}

/** The stand-in body (an 80s three-box car, 4.2 x 1.7 x 1.3 m) with its own cage beams and key points, see
 * {@link bodyLattice}. */
export function standInBody(opts: {spacing?: number, thickness?: number, seed?: number, totalMass?: number} = {}) {
    const d = STAND_IN_BODY
    const spacing = opts.spacing ?? 0.25
    const surface = tessellateBody(d, spacing)
    const halfW = d.width / 2, sill = 0.3
    const beams: BeamSpec[] = [
        // cabin cage: cross-car diagonals at the A, B and C pillars, roof-to-floor
        {a: [-halfW, sill, 0.95], b: [halfW, 1.25, 0.45], zone: ZONE_CABIN},
        {a: [halfW, sill, 0.95], b: [-halfW, 1.25, 0.45], zone: ZONE_CABIN},
        {a: [-halfW, sill, 0], b: [halfW, 1.3, 0], zone: ZONE_CABIN},
        {a: [halfW, sill, 0], b: [-halfW, 1.3, 0], zone: ZONE_CABIN},
        {a: [-halfW, sill, -1.0], b: [halfW, 1.25, -0.55], zone: ZONE_CABIN},
        {a: [halfW, sill, -1.0], b: [-halfW, 1.25, -0.55], zone: ZONE_CABIN},
        // longitudinal roof-to-sill diagonals on each side (keep the greenhouse from shearing)
        {a: [-halfW, sill, 0.95], b: [-0.66, 1.3, -0.5], zone: ZONE_CABIN},
        {a: [halfW, sill, 0.95], b: [0.66, 1.3, -0.5], zone: ZONE_CABIN},
    ]
    const keyPoints: KeyPointSpec[] = [
        {name: 'engine', point: [0, 0.6, 1.6], radius: 0.6},
        {name: 'trunk', point: [0, 0.65, -1.6], radius: 0.6},
        // left is +x (car frame: +z forward, +y up)
        {name: 'cabinFL', point: [0.66, 1.28, 0.45], radius: 0.35},
        {name: 'cabinFR', point: [-0.66, 1.28, 0.45], radius: 0.35},
        {name: 'cabinRL', point: [0.66, 1.28, -0.55], radius: 0.35},
        {name: 'cabinRR', point: [-0.66, 1.28, -0.55], radius: 0.35},
        {name: 'doorL', point: [halfW, 0.65, 0], radius: 0.4},
        {name: 'doorR', point: [-halfW, 0.65, 0], radius: 0.4},
    ]
    const lattice: ShellLatticeOptions = {
        surface, thickness: opts.thickness ?? 0.08, zones: standInZones(), totalMass: opts.totalMass ?? 800,
        beams, keyPoints, yieldJitter: 0.15, seed: opts.seed ?? 1,
    }
    return {
        lattice,
        description: d,
        /** Cells of the lattice's box grid (x, y, z). */
        counts: surface.counts,
        surface: {
            point: (xn: number, yn: number, zn: number) => bodyPoint(d, xn, yn, zn),
            tessellate: (s: number) => tessellateBody(d, s),
        },
    }
}

/**
 * A description scaled to a size (m): x by the width, z by the length, y (from the ground) by the roof height, so a
 * stand-in can be fitted to a model's bounds (`fitBody(STAND_IN_BODY, {length: 4.5, width: 1.8, height: 1.45})`).
 * Fractions (`endNarrow`, the beads' yield multipliers and ridge heights) stay; the edge radius scales with the
 * smallest factor.
 */
export function fitBody(d: BodyDescription, size: {length: number, width: number, height: number}): BodyDescription {
    const sx = size.width / d.width, sz = size.length / d.length, sy = size.height / roofY(d)
    const fitted: BodyDescription = {
        ...d,
        length: size.length, width: size.width, floorY: d.floorY * sy,
        sections: d.sections.map(s => ({name: s.name, zMin: s.zMin * sz, zMax: s.zMax * sz, top: s.top * sy})),
        beltY: d.beltY * sy, roofHalfWidth: d.roofHalfWidth * sx,
        endTaper: d.endTaper * sz, endDrop: d.endDrop * sy,
        crown: d.crown * sy, edgeRadius: d.edgeRadius * Math.min(sx, sy, sz),
        firewallZ: d.firewallZ * sz, bulkheadZ: d.bulkheadZ * sz,
        beads: d.beads.map(b => ({...b, z: b.z * sz})),
        axles: d.axles.map(z => z * sz), mountHalfWidth: d.mountHalfWidth * sx,
    }
    // only when it has one: a key set to undefined is not data (threepipe's component state refuses an object with one)
    if (d.endLift !== undefined) fitted.endLift = d.endLift * sy
    return fitted
}

/**
 * A description in other units: every length times `k` (sizes, heights, stations, radii, the beads' ridge heights), the
 * ratios kept (`endNarrow`, the beads' yield scales). Not {@link fitBody}, which fits a description to another car's
 * size and keeps the beads' ridges at their size (a stamped bead is the same on a bigger car).
 */
export function scaleBody(d: BodyDescription, k: number): BodyDescription {
    const scaled: BodyDescription = {
        ...d,
        length: d.length * k, width: d.width * k, floorY: d.floorY * k,
        sections: d.sections.map(s => ({name: s.name, zMin: s.zMin * k, zMax: s.zMax * k, top: s.top * k})),
        beltY: d.beltY * k, roofHalfWidth: d.roofHalfWidth * k,
        endTaper: d.endTaper * k, endDrop: d.endDrop * k,
        crown: d.crown * k, edgeRadius: d.edgeRadius * k,
        firewallZ: d.firewallZ * k, bulkheadZ: d.bulkheadZ * k,
        beads: d.beads.map(b => ({z: b.z * k, scale: b.scale, height: b.height * k})),
        axles: d.axles.map(z => z * k), mountHalfWidth: d.mountHalfWidth * k,
    }
    // only when it has one: a key set to undefined is not data (as in fitBody)
    if (d.endLift !== undefined) scaled.endLift = d.endLift * k
    return scaled
}

/** What {@link bodyLattice} and {@link standInBody} return. */
export type BodyLattice = ReturnType<typeof bodyLattice>

/** What {@link buildBodyLattice} returns: the built lattice and the body it was built from. */
export interface BuiltBodyLattice {
    lattice: ShellLattice
    body: BodyLattice
}

/**
 * A description's lattice, built: the cage of {@link bodyCage} (or `cage`), {@link bodyLattice}, then
 * `buildShellLattice`, in one call.
 */
export function buildBodyLattice(d: BodyDescription, opts: BodyLatticeOptions & {cage?: {beams: BeamSpec[], keyPoints: KeyPointSpec[]}} = {}): BuiltBodyLattice {
    const cage = opts.cage ?? bodyCage(d)
    const body = bodyLattice(d, cage.beams, cage.keyPoints, opts)
    return {lattice: buildShellLattice(body.lattice), body}
}

/**
 * Cage beams and key points from a description: cross-car diagonals at the A, B and C pillars (the firewall, the middle
 * of the cabin, the bulkhead), roof-to-sill diagonals along each side, and the key points `engine`, `trunk`,
 * `cabinFL/FR/RL/RR` and `doorL/R`. The description must have a section named 'cabin'.
 */
export function bodyCage(d: BodyDescription) {
    const halfW = d.width / 2, sill = d.floorY
    const cab = d.sections.find(s => s.name === 'cabin')
    if (!cab) throw new Error('bodyCage: the description has no section named \'cabin\'')
    const roof = cab.top, r0 = roof - 0.05
    const aZ = d.firewallZ - 0.05, cZ = d.bulkheadZ + 0.05, bZ = (cab.zMin + cab.zMax) / 2
    const beams: BeamSpec[] = [
        {a: [-halfW, sill, aZ], b: [halfW, r0, cab.zMax], zone: 1},
        {a: [halfW, sill, aZ], b: [-halfW, r0, cab.zMax], zone: 1},
        {a: [-halfW, sill, bZ], b: [halfW, roof, bZ], zone: 1},
        {a: [halfW, sill, bZ], b: [-halfW, roof, bZ], zone: 1},
        {a: [-halfW, sill, cZ], b: [halfW, r0, cab.zMin], zone: 1},
        {a: [halfW, sill, cZ], b: [-halfW, r0, cab.zMin], zone: 1},
        {a: [-halfW, sill, aZ], b: [-d.roofHalfWidth, roof, cab.zMin + 0.05], zone: 1},
        {a: [halfW, sill, aZ], b: [d.roofHalfWidth, roof, cab.zMin + 0.05], zone: 1},
    ]
    const front = d.sections[0], rear = d.sections[d.sections.length - 1]
    const keyPoints: KeyPointSpec[] = [
        {name: 'engine', point: [0, (d.floorY + front.top) / 2 + 0.05, (d.firewallZ + d.length / 2) / 2 + 0.05], radius: 0.6},
        {name: 'trunk', point: [0, (d.floorY + rear.top) / 2 + 0.05, (d.bulkheadZ - d.length / 2) / 2], radius: 0.5},
        // left is +x (car frame: +z forward, +y up)
        {name: 'cabinFL', point: [d.roofHalfWidth, roof - 0.02, cab.zMax], radius: 0.35},
        {name: 'cabinFR', point: [-d.roofHalfWidth, roof - 0.02, cab.zMax], radius: 0.35},
        {name: 'cabinRL', point: [d.roofHalfWidth, roof - 0.02, cab.zMin], radius: 0.35},
        {name: 'cabinRR', point: [-d.roofHalfWidth, roof - 0.02, cab.zMin], radius: 0.35},
        {name: 'doorL', point: [halfW, (d.floorY + d.beltY) / 2, bZ + 0.1], radius: 0.4},
        {name: 'doorR', point: [-halfW, (d.floorY + d.beltY) / 2, bZ + 0.1], radius: 0.4},
    ]
    return {beams, keyPoints}
}

// ---------------------------------------------------------------------------------------------------------------------
// Loose panels

interface P3 {x: number, y: number, z: number}

/**
 * A panel that can come loose, in the car frame. Hinged parts (hood, doors, tailgate) swing on a hinge line once their
 * latch region is crushed past `unlatch`, and tear off past `detach`. Mounted parts (bumpers) hang from one mount when
 * the other's region is crushed past `unlatch`, and fall off when both are. The runtime is the physics adapter's
 * (`RapierDamageParts` in `@threepipe/vehicle-damage/rapier`).
 */
export interface PartSpec {
    /** The model group it is (its meshes follow the part once it comes loose). */
    id: string
    mass: number
    /** Collider: a box in the car frame. */
    box: {center: P3, half: P3}
    hinge?: {point: P3, axis: P3, /** Direction the part's centre moves as it opens. */ open: P3, maxAngle: number}
    mounts?: P3[]
    /** The region whose crush releases the latch (hinged parts). */
    latch?: P3
    unlatch: number
    detach: number
    /** Tearing a loose part off by load: its joint wears by (load - yield) dt and lets go past `limit` (N s).
     * Defaults {@link HINGE_TEAR} and {@link MOUNT_TEAR}. */
    tear?: {yield: number, limit: number}
}

/**
 * Default tear limits: a hinged part 1 kN / 40 N s, a hanging one (a bumper on its last clip) 0.5 kN / 20 N s.
 * Measured on a Golf Mk1 in the wreck-arena game: a second hit on a loose door by a car-sized block wears 8 N s at
 * 14 km/h, 31 at 22, 58 at 29 (from about 25 km/h it tears); driving, knocks and a respawn's drop wear 0-6.
 */
export const HINGE_TEAR = {yield: 1000, limit: 40}, MOUNT_TEAR = {yield: 500, limit: 20}
