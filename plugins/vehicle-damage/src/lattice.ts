/**
 * Car body damage: a two-layer plastic XPBD shell lattice, solved in the car's local frame.
 *
 * Pure TypeScript (no three.js, threepipe or Rapier imports), so it runs in Node tests, a Worker or the page.
 * Design: a two-layer shell, Small Steps XPBD (one iteration per substep), a once-per-step return mapping on rest
 * lengths and rest volumes, a Gaussian velocity splat, and a tet-barycentric embedding with cofactor normals. A solid
 * tet lattice crushes like jelly, uniformly; a two-layer shell with beams folds like sheet metal. The measurements
 * quoted in the comments were taken on the stand-in body with the default solver.
 * Plastic parameters follow BeamNG beam semantics: `yieldStrain` is the strain form of `beamDeform`,
 * `compressionLimit`/`expansionLimit` are `deformLimit`/`deformLimitExpansion` (as fractions of the original length),
 * and `breakStrain` is the strain form of `beamStrength`.
 *
 * Ported code (soft body substep loop, edge and volume constraints, tet skinning, spatial hash) comes from
 * Ten Minute Physics, `tenMinutePhysics/10-softBodies.html`, `11-hashing.html` and `12-softBodySkinning.html`
 * (https://github.com/matthias-research/pages, commit bfc4b63), which carry this notice:
 *
 *   Copyright 2021, 2022 Matthias Müller - Ten Minute Physics, https://www.youtube.com/channel/UCTG_vrRdKYfrpqCv_WV4eyA
 *
 *   Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 *   documentation files (the "Software"), to deal in the Software without restriction, including without limitation
 *   the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and
 *   to permit persons to whom the Software is furnished to do so, subject to the following conditions:
 *
 *   The above copyright notice and this permission notice shall be included in all copies or substantial portions
 *   of the Software.
 *
 *   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO
 *   THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 *   AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
 *   CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
 *   DEALINGS IN THE SOFTWARE.
 *
 * Prism to tet split: Dompierre, Labbé, Vallet, Camarero, "How to Subdivide Pyramids, Prisms and Hexahedra into
 * Tetrahedra" (IMR 1999): every quad face is cut along the diagonal from its lowest-ranked vertex, which keeps the
 * diagonals of neighbouring prisms consistent. Ranks are a seeded shuffle, so diagonal directions are randomised (a
 * shell's folds follow its diagonals: in one direction everywhere, every dent would crease along the same lines) and
 * still deterministic.
 */

export type Vec3 = [number, number, number]
export interface XYZ {x: number, y: number, z: number}

// ---------------------------------------------------------------------------------------------------------------------
// Materials and build options

/** Plastic material of one zone. Strains are relative: 0.01 = 1 %. */
export interface ZoneMaterial {
    name: string
    /** Yield strain (beamDeform analogue). Strain beyond this w.r.t. the current rest length becomes permanent. */
    yieldStrain: number
    /** Linear hardening H: yieldStrain *= 1 + H * plasticIncrement after each yield. */
    hardening: number
    /** Rest length floor as a fraction of the original length (deformLimit, bottoming out). */
    compressionLimit: number
    /** Rest length ceiling as a fraction of the original length (deformLimitExpansion). */
    expansionLimit: number
    /** XPBD compliance of the edges in m/N (inverse stiffness); ~0 for steel. A lattice edge as a 0.8 mm sheet strip
     * one spacing wide is about 1.6e8 N/m (compliance 6e-9), effectively rigid at these substeps: the stiffness reached
     * is limited by convergence, not by this. So steel is rigid-plastic: softness comes from low yield strains in the
     * crumple zones, compliance only from cosmetic panel flex (doors, bonnet: 1e-6 to 1e-5). */
    compliance: number
    /** Yield of the tet rest volumes, as a relative volume change. */
    volumeYield: number
    /** Tension strain w.r.t. the original length at which an edge tears (beamStrength analogue). Infinity = never.
     * Only used when the solver option `breakable` is on. */
    breakStrain: number
    /** Yield multipliers by load case (default 1): in-layer ("membrane") edges in compression and in tension, and the
     * through-thickness edges (struts and layer-to-layer diagonals). The two-layer shell bends by straining its layers,
     * so with equal yields it shortens under axial load instead of folding; sheet steel resists membrane strain far
     * more than bending, which these emulate. */
    membraneCompressionScale?: number
    membraneTensionScale?: number
    throughThicknessScale?: number
}

/** Closed outer surface as a quad mesh, quads wound counter-clockwise seen from outside. */
export interface ShellSurface {
    positions: ArrayLike<number>
    quads: ArrayLike<number>
    /** Zone id per vertex (index into the zone material list). */
    zone: ArrayLike<number>
    /** 1 for vertices pinned to the rigid frame (floor rails, suspension mounts). */
    hardpoint?: ArrayLike<number>
    /** Panel group per vertex, used to keep embedded render vertices from bleeding across panel gaps. */
    group?: ArrayLike<number>
    /** Yield multiplier per vertex (crumple beads: < 1 seeds a fold). */
    yieldScale?: ArrayLike<number>
}

/** An extra structural edge between the lattice nodes nearest to `a` and `b` (cross-car struts, cage diagonals). */
export interface BeamSpec {a: Vec3, b: Vec3, zone: number}
/** A named gameplay dummy (engine, cabin corner): tracked by the weighted displacement of nodes within `radius`. */
export interface KeyPointSpec {name: string, point: Vec3, radius: number}

/**
 * A rigid, heavy part inside the body (the engine block), as a box in the body's frame (axis-aligned there). The
 * lattice cannot be crushed into it: its nodes are kept out of it (they fold around it), and a crush whose obstacle
 * reaches it is at its limit, as at a hardpoint (the rigid frame). Nodes inside it at rest are left alone (the box
 * of a model's part reaches into the coarse shell here and there). The part does not move in the body's frame.
 */
export interface RigidBlock {
    /** The model part it stands for (a deformer's rigid group of this name follows it). */
    name: string
    center: XYZ
    half: XYZ
}

export interface ShellLatticeOptions {
    surface: ShellSurface
    /** Rigid parts inside the body (see {@link RigidBlock}). */
    blocks?: RigidBlock[]
    /** Inward offset of the inner layer in m (6-10 cm: thick enough for non-planar node neighbourhoods, thin enough for
     * a panel's depth). */
    thickness: number
    zones: ZoneMaterial[]
    /** Mass carried by the lattice nodes in kg (about 70 % of the car; the rest is the rigid core: engine,
     * subframes). */
    totalMass: number
    beams?: BeamSpec[]
    keyPoints?: KeyPointSpec[]
    /** Seeded +- relative jitter of the edge yield strains (breaks the lattice's symmetry). */
    yieldJitter?: number
    /** Iterations (default 3) and step (default 0.5) of tangential Laplacian relaxation of the inner layer. The plain
     * offset pinches the inner layer at convex edges (inner spacing ~ outer spacing x (1 - thickness x curvature)),
     * giving short edges and flat tets that invert first. Measured on the stand-in: 0 iterations -> min edge 0.059 m,
     * min tet volume 0.13 of nominal; 3 -> 0.080 m, 0.23; 10 -> twisted prisms (rejected by the build). */
    innerSmoothing?: number
    innerSmoothingFactor?: number
    seed?: number
}

export const EDGE_OUTER = 0, EDGE_INNER = 1, EDGE_STRUT = 2, EDGE_DIAGONAL = 3, EDGE_BEAM = 4

/** The static lattice description produced by `buildShellLattice`. */
export interface ShellLattice {
    numNodes: number
    /** Outer nodes are 0..numOuter-1; inner node i + numOuter sits under outer node i. */
    numOuter: number
    numEdges: number
    numTets: number
    restPos: Float32Array
    /** Outward surface normal per node (inner nodes copy their outer node's). */
    normal: Float32Array
    nodeZone: Uint8Array
    nodeGroup: Uint16Array
    hardpoint: Uint8Array
    nodeMass: Float32Array
    edges: Uint32Array
    edgeKind: Uint8Array
    edgeZone: Uint8Array
    /** Initial yield strain per edge in compression and in tension (zone value with load-case scale, beads and
     * jitter applied). */
    edgeYieldCompression: Float32Array
    edgeYieldTension: Float32Array
    /** Tets with positive signed volume at rest. */
    tets: Uint32Array
    tetZone: Uint8Array
    tetGroup: Uint16Array
    zones: ZoneMaterial[]
    keyPoints: {name: string, nodes: Uint32Array, weights: Float32Array}[]
    /** Rigid parts inside the body (see {@link RigidBlock}). */
    blocks: RigidBlock[]
    /** The mass the nodes carry (kg, the build's `totalMass`): the solver's settings relative to the body's mass are
     * relative to it (see {@link DamageSolverOptions.minSpeedChange}). */
    totalMass: number
    /** The body's length (m): the outer nodes' extent along z (forward) at rest. The solver's settings relative to the
     * body's size are relative to it (see {@link DamageSolverOptions.maxDisplacementShare}). */
    length: number
}

// ---------------------------------------------------------------------------------------------------------------------
// Small helpers

/** Seeded PRNG (mulberry32), so builds and runs are reproducible. */
export function seededRandom(seed: number) {
    let a = seed >>> 0
    return () => {
        a = a + 0x6D2B79F5 >>> 0
        let t = a
        t = Math.imul(t ^ t >>> 15, t | 1)
        t ^= t + Math.imul(t ^ t >>> 7, t | 61)
        return ((t ^ t >>> 14) >>> 0) / 4294967296
    }
}

/** Inverse of a 3x3 matrix stored column-major (TMP layout); returns false (and zeros) if singular. */
function mat3Inverse(A: Float64Array | number[], out: Float64Array, o = 0): boolean {
    // ported from TMP 12-softBodySkinning.html matSetInverse/matGetDeterminant (the original's singular branch
    // writes `A[anr + i]` with an undefined `anr`; here it zeroes the output)
    const a11 = A[0], a12 = A[3], a13 = A[6]
    const a21 = A[1], a22 = A[4], a23 = A[7]
    const a31 = A[2], a32 = A[5], a33 = A[8]
    const det = a11 * a22 * a33 + a12 * a23 * a31 + a13 * a21 * a32 - a13 * a22 * a31 - a12 * a21 * a33 - a11 * a23 * a32
    if (det === 0 || !Number.isFinite(det)) { for (let i = 0; i < 9; i++) out[o + i] = 0; return false }
    const d = 1 / det
    out[o] = (a22 * a33 - a23 * a32) * d
    out[o + 3] = -(a12 * a33 - a13 * a32) * d
    out[o + 6] = (a12 * a23 - a13 * a22) * d
    out[o + 1] = -(a21 * a33 - a23 * a31) * d
    out[o + 4] = (a11 * a33 - a13 * a31) * d
    out[o + 7] = -(a11 * a23 - a13 * a21) * d
    out[o + 2] = (a21 * a32 - a22 * a31) * d
    out[o + 5] = -(a11 * a32 - a12 * a31) * d
    out[o + 8] = (a11 * a22 - a12 * a21) * d
    return true
}

/** 6 x signed volume of tet (p0..p3) read from `pos`. */
function tetVolume6(pos: ArrayLike<number>, i0: number, i1: number, i2: number, i3: number) {
    const x0 = pos[3 * i0], y0 = pos[3 * i0 + 1], z0 = pos[3 * i0 + 2]
    const ax = pos[3 * i1] - x0, ay = pos[3 * i1 + 1] - y0, az = pos[3 * i1 + 2] - z0
    const bx = pos[3 * i2] - x0, by = pos[3 * i2 + 1] - y0, bz = pos[3 * i2 + 2] - z0
    const cx = pos[3 * i3] - x0, cy = pos[3 * i3 + 1] - y0, cz = pos[3 * i3 + 2] - z0
    return ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)
}

// ---------------------------------------------------------------------------------------------------------------------
// Spatial hash, ported from TMP 11-hashing.html / 12-softBodySkinning.html (class Hash)

export class SpatialHash {
    readonly spacing: number
    readonly tableSize: number
    readonly cellStart: Int32Array
    readonly cellEntries: Int32Array
    readonly queryIds: Int32Array
    querySize = 0
    /** Per bucket, the last query that visited it (each bucket once per query, see {@link query}). */
    private readonly _visited: Int32Array
    private _queryStamp = 0

    constructor(spacing: number, maxNumObjects: number) {
        this.spacing = spacing
        this.tableSize = 2 * maxNumObjects
        this.cellStart = new Int32Array(this.tableSize + 1)
        this.cellEntries = new Int32Array(maxNumObjects)
        this.queryIds = new Int32Array(maxNumObjects)
        this._visited = new Int32Array(this.tableSize)
    }

    hashCoords(xi: number, yi: number, zi: number) {
        const h = (xi * 92837111) ^ (yi * 689287499) ^ (zi * 283923481) // fantasy function
        return Math.abs(h) % this.tableSize
    }

    intCoord(coord: number) { return Math.floor(coord / this.spacing) }

    hashPos(pos: ArrayLike<number>, nr: number) {
        return this.hashCoords(this.intCoord(pos[3 * nr]), this.intCoord(pos[3 * nr + 1]), this.intCoord(pos[3 * nr + 2]))
    }

    create(pos: ArrayLike<number>) {
        const numObjects = Math.min(pos.length / 3, this.cellEntries.length)
        this.cellStart.fill(0)
        this.cellEntries.fill(0)
        for (let i = 0; i < numObjects; i++) this.cellStart[this.hashPos(pos, i)]++
        let start = 0
        for (let i = 0; i < this.tableSize; i++) { start += this.cellStart[i]; this.cellStart[i] = start }
        this.cellStart[this.tableSize] = start // guard
        for (let i = 0; i < numObjects; i++) {
            const h = this.hashPos(pos, i)
            this.cellStart[h]--
            this.cellEntries[this.cellStart[h]] = i
        }
    }

    /**
     * Collects into queryIds[0..querySize) the objects in cells overlapping the box of half size maxDist (and others
     * sharing their buckets). Each bucket is visited once: distinct cells of the box can share a bucket, and a bucket
     * visited twice repeated its ids, which could fill queryIds (sized for every object once) and drop the objects of
     * the buckets after it. Distinct buckets hold distinct objects, so the result always fits.
     */
    query(pos: ArrayLike<number>, nr: number, maxDist: number) {
        const x0 = this.intCoord(pos[3 * nr] - maxDist), y0 = this.intCoord(pos[3 * nr + 1] - maxDist), z0 = this.intCoord(pos[3 * nr + 2] - maxDist)
        const x1 = this.intCoord(pos[3 * nr] + maxDist), y1 = this.intCoord(pos[3 * nr + 1] + maxDist), z1 = this.intCoord(pos[3 * nr + 2] + maxDist)
        this.querySize = 0
        const stamp = ++this._queryStamp, visited = this._visited
        for (let xi = x0; xi <= x1; xi++) for (let yi = y0; yi <= y1; yi++) for (let zi = z0; zi <= z1; zi++) {
            const h = this.hashCoords(xi, yi, zi)
            if (visited[h] === stamp) continue
            visited[h] = stamp
            const end = this.cellStart[h + 1]
            for (let i = this.cellStart[h]; i < end; i++) this.queryIds[this.querySize++] = this.cellEntries[i]
        }
    }
}

// ---------------------------------------------------------------------------------------------------------------------
// Lattice construction

/**
 * Builds the two-layer shell lattice from a closed outer quad surface: inner layer offset inward by `thickness`
 * (mitred least-squares offset, so box edges keep the shell thickness), every surface quad split into two triangles,
 * every triangle prism between the layers split into 3 tets (Dompierre), the tet edges as distance constraints,
 * plus extra structural beams. Masses come from the tet volume shares (as TMP `initPhysics`), scaled to totalMass.
 */
export function buildShellLattice(opts: ShellLatticeOptions): ShellLattice {
    const s = opts.surface
    const nOuter = s.positions.length / 3
    const nQuads = s.quads.length / 4
    const N = 2 * nOuter
    const rand = seededRandom(opts.seed ?? 1)
    const restPos = new Float32Array(3 * N)
    const normal = new Float32Array(3 * N)

    // per-vertex least-squares offset o with o . n_f = thickness for each adjacent face normal n_f
    const A = new Float64Array(9 * nOuter), B = new Float64Array(3 * nOuter), cnt = new Float64Array(nOuter)
    const P = s.positions, Q = s.quads
    const qn = new Float64Array(3)
    const quadNormal = (q: number) => {
        const a = Q[4 * q], b = Q[4 * q + 1], c = Q[4 * q + 2], d = Q[4 * q + 3]
        const ux = P[3 * c] - P[3 * a], uy = P[3 * c + 1] - P[3 * a + 1], uz = P[3 * c + 2] - P[3 * a + 2]
        const vx = P[3 * d] - P[3 * b], vy = P[3 * d + 1] - P[3 * b + 1], vz = P[3 * d + 2] - P[3 * b + 2]
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
        const l = Math.hypot(nx, ny, nz) || 1
        nx /= l; ny /= l; nz /= l
        qn[0] = nx; qn[1] = ny; qn[2] = nz
    }
    for (let q = 0; q < nQuads; q++) {
        quadNormal(q)
        for (let k = 0; k < 4; k++) {
            const v = Q[4 * q + k]
            for (let r = 0; r < 3; r++) { for (let c = 0; c < 3; c++) A[9 * v + 3 * c + r] += qn[r] * qn[c]; B[3 * v + r] += qn[r] }
            cnt[v]++
        }
    }
    const Ai = new Float64Array(9), Am = new Float64Array(9)
    for (let v = 0; v < nOuter; v++) {
        for (let i = 0; i < 9; i++) Am[i] = A[9 * v + i]
        const eps = 1e-3 * cnt[v]
        Am[0] += eps; Am[4] += eps; Am[8] += eps
        mat3Inverse(Am, Ai)
        let ox = (Ai[0] * B[3 * v] + Ai[3] * B[3 * v + 1] + Ai[6] * B[3 * v + 2]) * opts.thickness
        let oy = (Ai[1] * B[3 * v] + Ai[4] * B[3 * v + 1] + Ai[7] * B[3 * v + 2]) * opts.thickness
        let oz = (Ai[2] * B[3 * v] + Ai[5] * B[3 * v + 1] + Ai[8] * B[3 * v + 2]) * opts.thickness
        const ol = Math.hypot(ox, oy, oz)
        const maxO = 2 * opts.thickness // mitre clamp at very sharp corners
        if (ol > maxO) { ox *= maxO / ol; oy *= maxO / ol; oz *= maxO / ol }
        const nl = Math.hypot(B[3 * v], B[3 * v + 1], B[3 * v + 2]) || 1
        for (let r = 0; r < 3; r++) {
            restPos[3 * v + r] = P[3 * v + r]
            normal[3 * v + r] = normal[3 * (v + nOuter) + r] = B[3 * v + r] / nl
        }
        restPos[3 * (v + nOuter)] = P[3 * v] - ox
        restPos[3 * (v + nOuter) + 1] = P[3 * v + 1] - oy
        restPos[3 * (v + nOuter) + 2] = P[3 * v + 2] - oz
    }

    // The tet split of every prism, decided before the inner layer is placed (it depends only on the seeded ranks and
    // the seeded quad diagonals, not on positions; the random numbers are drawn in the same order as before): the
    // inner layer's placement can then keep every prism valid.
    // seeded node ranks for the Dompierre diagonal rule
    const rank = new Float64Array(N)
    for (let i = 0; i < N; i++) rank[i] = i
    for (let i = N - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); const t = rank[i]; rank[i] = rank[j]; rank[j] = t }
    // Dompierre prism rotations: which vertex goes to V1 when vertex k (0-based) has the smallest rank
    const ROT = [[0, 1, 2, 3, 4, 5], [1, 2, 0, 4, 5, 3], [2, 0, 1, 5, 3, 4], [3, 5, 4, 0, 2, 1], [4, 3, 5, 1, 0, 2], [5, 4, 3, 2, 1, 0]]
    const groupOf = (v: number) => s.group ? s.group[v % nOuter] : 0
    /** Per prism: its 3 tets (12 node ids), and its group. */
    const prismTets: number[] = [], prismGroup: number[] = []
    const prism = (a: number, b: number, c: number, g: number) => {
        const V = [a, b, c, a + nOuter, b + nOuter, c + nOuter]
        let m = 0
        for (let k = 1; k < 6; k++) if (rank[V[k]] < rank[V[m]]) m = k
        const R = ROT[m], v1 = V[R[0]], v2 = V[R[1]], v3 = V[R[2]], v4 = V[R[3]], v5 = V[R[4]], v6 = V[R[5]]
        if (Math.min(rank[v2], rank[v6]) < Math.min(rank[v3], rank[v5])) prismTets.push(v1, v2, v3, v6, v1, v2, v6, v5, v1, v5, v6, v4)
        else prismTets.push(v1, v2, v3, v5, v1, v5, v3, v6, v1, v5, v6, v4)
        prismGroup.push(g)
    }
    for (let q = 0; q < nQuads; q++) {
        const a = Q[4 * q], b = Q[4 * q + 1], c = Q[4 * q + 2], d = Q[4 * q + 3]
        const g = groupOf(a)
        if (rand() < 0.5) { prism(a, b, c, g); prism(a, c, d, g) } else { prism(a, b, d, g); prism(b, c, d, g) }
    }
    const numPrisms = prismGroup.length
    // the outer triangles are wound outward and the inner layer lies inward, so every tet of a valid prism has the same
    // orientation sign; a mixed sign (or a flat tet) means the prism is twisted (overlapping tets)
    const prismValid = (pr: number) => {
        const t = 12 * pr
        const v0 = tetVolume6(restPos, prismTets[t], prismTets[t + 1], prismTets[t + 2], prismTets[t + 3])
        const v1 = tetVolume6(restPos, prismTets[t + 4], prismTets[t + 5], prismTets[t + 6], prismTets[t + 7])
        const v2 = tetVolume6(restPos, prismTets[t + 8], prismTets[t + 9], prismTets[t + 10], prismTets[t + 11])
        return v0 !== 0 && v1 !== 0 && v2 !== 0 && (v0 > 0) === (v1 > 0) && (v0 > 0) === (v2 > 0)
    }

    // tangential relaxation of the inner layer: move each inner node toward the mean of its inner quad neighbours,
    // without the component along the outer normal (so the depth stays ~thickness). Where a pass twists a prism (a sharp
    // corner of the grid: the side of a windscreen ramp above the belt line, a steep end drop, where the relaxation
    // folded the inner layer), the moves of its nodes are halved, or undone; where no pass twists anything, the result
    // is the plain relaxation, bit for bit
    {
        const nbr: Set<number>[] = Array.from({length: nOuter}, () => new Set<number>())
        for (let q = 0; q < nQuads; q++) for (let k = 0; k < 4; k++) {
            const a = Q[4 * q + k], b = Q[4 * q + (k + 1) % 4]
            nbr[a].add(b); nbr[b].add(a)
        }
        const tmp = new Float64Array(3 * nOuter)
        for (let it = 0; it < (opts.innerSmoothing ?? 3); it++) {
            for (let v = 0; v < nOuter; v++) {
                let mx = 0, my = 0, mz = 0
                for (const u of nbr[v]) { mx += restPos[3 * (u + nOuter)]; my += restPos[3 * (u + nOuter) + 1]; mz += restPos[3 * (u + nOuter) + 2] }
                const c = nbr[v].size, o3 = 3 * (v + nOuter)
                const f = opts.innerSmoothingFactor ?? 0.5
                let dx = (mx / c - restPos[o3]) * f, dy = (my / c - restPos[o3 + 1]) * f, dz = (mz / c - restPos[o3 + 2]) * f
                const nx = normal[3 * v], ny = normal[3 * v + 1], nz = normal[3 * v + 2], dn = dx * nx + dy * ny + dz * nz
                dx -= dn * nx; dy -= dn * ny; dz -= dn * nz
                tmp[3 * v] = restPos[o3] + dx; tmp[3 * v + 1] = restPos[o3 + 1] + dy; tmp[3 * v + 2] = restPos[o3 + 2] + dz
            }
            // all nodes move together (as the plain relaxation); then the prisms this pass twisted (valid before it,
            // twisted after) get their inner nodes' moves halved, and undone where half still twists
            const before = Float64Array.from(restPos.subarray(3 * nOuter))
            const wasValid = new Uint8Array(numPrisms)
            for (let pr = 0; pr < numPrisms; pr++) wasValid[pr] = prismValid(pr) ? 1 : 0
            for (let v = 0; v < nOuter; v++) for (let r = 0; r < 3; r++) restPos[3 * (v + nOuter) + r] = tmp[3 * v + r]
            for (const f of [0.5, 0]) {
                const back = new Set<number>()
                for (let pr = 0; pr < numPrisms; pr++) {
                    if (!wasValid[pr] || prismValid(pr)) continue
                    for (let k = 0; k < 12; k++) back.add(prismTets[12 * pr + k] % nOuter)
                }
                if (!back.size) break
                for (const v of back) for (let r = 0; r < 3; r++) {
                    const b = before[3 * v + r]
                    restPos[3 * (v + nOuter) + r] = b + (tmp[3 * v + r] - b) * f
                }
            }
        }
    }

    // a prism still twisted (by the mitred offset itself: an inner node pushed past its neighbours at a sharp corner of
    // the grid, which the relaxation did not undo): the offsets of its inner nodes are shortened toward their outer
    // nodes, a quarter at a time
    {
        const offset = new Float64Array(3 * nOuter), scale = new Float64Array(nOuter).fill(1)
        for (let v = 0; v < nOuter; v++) for (let r = 0; r < 3; r++) offset[3 * v + r] = P[3 * v + r] - restPos[3 * (v + nOuter) + r]
        for (let round = 0; round < 8; round++) {
            const shorten = new Set<number>()
            for (let pr = 0; pr < numPrisms; pr++) {
                if (prismValid(pr)) continue
                for (let k = 0; k < 12; k++) shorten.add(prismTets[12 * pr + k] % nOuter)
            }
            if (!shorten.size) break
            for (const v of shorten) {
                scale[v] *= 0.75
                for (let r = 0; r < 3; r++) restPos[3 * (v + nOuter) + r] = P[3 * v + r] - offset[3 * v + r] * scale[v]
            }
        }
    }


    const tets: number[] = [], tetGroup: number[] = []
    for (let pr = 0; pr < numPrisms; pr++) {
        if (!prismValid(pr)) {
            const a = prismTets[12 * pr] % nOuter
            throw new Error(`buildShellLattice: twisted prism at node ${a} (${[0, 1, 2].map(k => restPos[3 * a + k].toFixed(2)).join(', ')}; reduce thickness)`)
        }
        for (let k = 0; k < 3; k++) {
            const t = 12 * pr + 4 * k
            const a = prismTets[t], b = prismTets[t + 1]
            let c = prismTets[t + 2], d = prismTets[t + 3]
            if (tetVolume6(restPos, a, b, c, d) < 0) { const tt = c; c = d; d = tt }
            tets.push(a, b, c, d); tetGroup.push(prismGroup[pr])
        }
    }
    const numTets = tets.length / 4

    // unique tet edges + beams
    const edgeKey = new Map<number, number>()
    const edges: number[] = [], edgeKind: number[] = [], edgeBeamZone: number[] = []
    const quadEdge = new Set<number>()
    for (let q = 0; q < nQuads; q++) for (let k = 0; k < 4; k++) {
        const a = Q[4 * q + k], b = Q[4 * q + (k + 1) % 4]
        quadEdge.add(Math.min(a, b) * N + Math.max(a, b))
    }
    const addEdge = (a: number, b: number, kind: number, beamZone = -1) => {
        const lo = Math.min(a, b), hi = Math.max(a, b), key = lo * N + hi
        if (lo === hi || edgeKey.has(key)) return
        edgeKey.set(key, edges.length / 2)
        edges.push(lo, hi); edgeKind.push(kind); edgeBeamZone.push(beamZone)
    }
    for (let t = 0; t < numTets; t++) for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
        const a = tets[4 * t + i], b = tets[4 * t + j]
        const lo = Math.min(a, b), hi = Math.max(a, b)
        let kind: number
        if (hi === lo + nOuter) kind = EDGE_STRUT
        else if (hi < nOuter) kind = quadEdge.has(lo * N + hi) ? EDGE_OUTER : EDGE_DIAGONAL
        else if (lo >= nOuter) kind = quadEdge.has((lo - nOuter) * N + hi - nOuter) ? EDGE_INNER : EDGE_DIAGONAL
        else kind = EDGE_DIAGONAL
        addEdge(a, b, kind)
    }
    const nearestNode = (p: Vec3, from: number, to: number) => {
        let best = from, bd = Infinity
        for (let i = from; i < to; i++) {
            const d = (restPos[3 * i] - p[0]) ** 2 + (restPos[3 * i + 1] - p[1]) ** 2 + (restPos[3 * i + 2] - p[2]) ** 2
            if (d < bd) { bd = d; best = i }
        }
        return best
    }
    for (const bm of opts.beams ?? []) addEdge(nearestNode(bm.a, nOuter, N), nearestNode(bm.b, nOuter, N), EDGE_BEAM, bm.zone)
    const numEdges = edges.length / 2

    // zones, yields
    const zones = opts.zones
    const nodeZone = new Uint8Array(N), nodeGroup = new Uint16Array(N), hardpoint = new Uint8Array(N)
    for (let v = 0; v < nOuter; v++) {
        nodeZone[v] = nodeZone[v + nOuter] = s.zone[v]
        nodeGroup[v] = nodeGroup[v + nOuter] = s.group ? s.group[v] : 0
        hardpoint[v] = hardpoint[v + nOuter] = s.hardpoint ? s.hardpoint[v] : 0
    }
    // an edge (or tet) between zones takes the weaker material: a skin panel is skin up to the frame nodes it is welded
    // to, while frame-to-frame edges keep the frame's. With "stronger wins" the 2-row door skin of the stand-in was
    // ringed by cabin edges and a 30 m/s side hit dented 3.6 cm.
    const weaker = (za: number, zb: number) => zones[za].yieldStrain <= zones[zb].yieldStrain ? za : zb
    const edgeZone = new Uint8Array(numEdges), edgeYieldCompression = new Float32Array(numEdges), edgeYieldTension = new Float32Array(numEdges)
    const jitter = opts.yieldJitter ?? 0
    for (let e = 0; e < numEdges; e++) {
        const a = edges[2 * e], b = edges[2 * e + 1]
        const z = edgeBeamZone[e] >= 0 ? edgeBeamZone[e] : weaker(nodeZone[a], nodeZone[b])
        edgeZone[e] = z
        const ys = s.yieldScale ? Math.min(s.yieldScale[a % nOuter], s.yieldScale[b % nOuter]) : 1
        const base = zones[z].yieldStrain * ys * (1 + jitter * (2 * rand() - 1)), zm = zones[z], k = edgeKind[e]
        const membrane = k === EDGE_OUTER || k === EDGE_INNER, through = k === EDGE_STRUT || k === EDGE_DIAGONAL
        edgeYieldCompression[e] = base * (membrane ? zm.membraneCompressionScale ?? 1 : through ? zm.throughThicknessScale ?? 1 : 1)
        edgeYieldTension[e] = base * (membrane ? zm.membraneTensionScale ?? 1 : through ? zm.throughThicknessScale ?? 1 : 1)
    }
    const tetZone = new Uint8Array(numTets)
    for (let t = 0; t < numTets; t++) {
        let z = nodeZone[tets[4 * t]]
        for (let k = 1; k < 4; k++) z = weaker(z, nodeZone[tets[4 * t + k]])
        tetZone[t] = z
    }

    // masses from tet volume shares (TMP initPhysics), scaled to totalMass
    const nodeMass = new Float32Array(N)
    let volSum = 0
    for (let t = 0; t < numTets; t++) {
        const v = tetVolume6(restPos, tets[4 * t], tets[4 * t + 1], tets[4 * t + 2], tets[4 * t + 3]) / 6
        if (!(v > 0)) throw new Error(`buildShellLattice: degenerate tet ${t} (volume ${v})`)
        volSum += v
        for (let k = 0; k < 4; k++) nodeMass[tets[4 * t + k]] += v / 4
    }
    for (let i = 0; i < N; i++) {
        if (!(nodeMass[i] > 0)) throw new Error(`buildShellLattice: node ${i} is in no tet`)
        nodeMass[i] *= opts.totalMass / volSum
    }

    const keyPoints = (opts.keyPoints ?? []).map(kp => {
        const ids: number[] = [], ws: number[] = []
        for (let i = 0; i < N; i++) {
            const d = Math.hypot(restPos[3 * i] - kp.point[0], restPos[3 * i + 1] - kp.point[1], restPos[3 * i + 2] - kp.point[2])
            if (d < kp.radius) { ids.push(i); ws.push((1 - d / kp.radius) ** 2) }
        }
        if (!ids.length) { ids.push(nearestNode(kp.point, 0, N)); ws.push(1) }
        return {name: kp.name, nodes: Uint32Array.from(ids), weights: Float32Array.from(ws)}
    })

    let zMin = Infinity, zMax = -Infinity
    for (let i = 0; i < nOuter; i++) { zMin = Math.min(zMin, restPos[3 * i + 2]); zMax = Math.max(zMax, restPos[3 * i + 2]) }

    return {
        totalMass: opts.totalMass, length: zMax - zMin,
        numNodes: N, numOuter: nOuter, numEdges, numTets, restPos, normal, nodeZone, nodeGroup, hardpoint, nodeMass,
        edges: Uint32Array.from(edges), edgeKind: Uint8Array.from(edgeKind), edgeZone, edgeYieldCompression, edgeYieldTension,
        tets: Uint32Array.from(tets), tetZone, tetGroup: Uint16Array.from(tetGroup), zones, keyPoints,
        blocks: (opts.blocks ?? []).map(b => ({name: b.name, center: {...b.center}, half: {...b.half}})),
    }
}

// ---------------------------------------------------------------------------------------------------------------------
// Solver

export interface DamageSolverOptions {
    /** XPBD substeps per step, one iteration each (Small Steps). Tune yields at a fixed count. */
    substeps: number
    /**
     * Substeps per step while an obstacle crushes ({@link DamageLattice.pressObstacle}). A crush sweeps the obstacle
     * through the lattice at the real closing speed, and the stiff edges converge only over many substeps: the stand-in's
     * nose pushed in by a wall at 2 m/s (lattice only) resisted with a mean 57, 127, 170, 193 and 220 kN (12-42 cm of
     * crush) at 8, 16, 24, 32 and 64 substeps. At 8 a crush was a quarter of its converged strength and every 50 km/h hit
     * ran to the crush's limit (the yields hardly mattered: 2.5x the nose's yield gave 14 % more). 24: the stand-in stops
     * from 50 km/h in about 54 cm at 15 g mean; 32 gave the same within 2 cm for 1.3x the cost. Impacts the body takes
     * rigidly keep `substeps` (their dents are tuned at it).
     */
    crushSubsteps: number
    /** Velocity damping per step while awake (fraction). */
    damping: number
    /** Velocity damping per step once the hit is over (plastic window closed, no pending momentum or intruder): what is
     * left is the elastic settle onto the plastic shape. Real sheet metal rings far above what this lattice resolves
     * and dies out within a fraction of a second; at `damping` the lattice rang for 2-3 s after a hit (1.5-2 ms per
     * step all that time). */
    settleDamping: number
    /** c_flow of the return mapping, (0, 1]: 1 = the whole excess strain becomes plastic in one step. Default 1 (the
     * report suggests < 1 against churn): with 0.7 the excess left elastic pushed dents back (12 m/s wall hit kept 47 %
     * of its peak vs 68 % at 1); churn is handled by the plastic window instead. */
    yieldFlow: number
    /** Fraction of the relative velocity along a yielding edge removed at the yield event (plastic dissipation). */
    yieldDamping: number
    /** Plastic window, s: rest lengths and volumes may only yield for this long after the latest impact momentum was
     * delivered (the impact's active window: elastic oscillation re-triggering yield, "plastic churn", was 116 k
     * yield events in 600 steps at 8 substeps without one). Without it the 1-iteration solver's
     * residual strain keeps being accepted as plastic flow after the hit: the shape creeps and tets end up inverted
     * (measured: 16 m/s wall hit, inversions from 0.58 s on, never asleep). After the window the lattice settles
     * elastically onto its plastic rest state and sleeps. */
    plasticWindow: number
    /** Rest volume floor as a fraction of the original volume. */
    volumeFloor: number
    /** A tet whose volume falls under compactionRatio x volumeFloor x V0 counts as bottomed out: its edges stop
     * yielding. */
    compactionRatio: number
    /** Rest volume ceiling as a fraction of the original volume. */
    volumeCeiling: number
    /** XPBD compliance of the tet volume constraints (C = 6V - 6V0, so m^3 per N m... per unit of 6V). At 0 the volume
     * constraints lock: one per flat tet over-constrains the shell, and as rigid, convergence-limited constraints they
     * absorbed the struck patch's momentum every substep without the end-of-step volume strain reaching its yield
     * (oblique 20 m/s corner hit: 0.5 cm dent at 0, 1.5 cm at 1e-8, 14.9 cm at 1e-7, 16.8 cm with volumes off).
     * Anti-inversion comes from the stiff one-sided floor part (see solveVolumes). */
    volumeCompliance: number
    /** XPBD compliance of the hardpoint attachments in m/N (soft pin to the rest pose). */
    pinCompliance: number
    /**
     * Backstop, as a share of the body's length ({@link ShellLattice.length}): no node may move further than this times
     * the length from its rest position (Jolt skin constraint; {@link DamageLattice.maxDisplacement} in metres). A share,
     * so a bike's front and a truck's crush in proportion: 0.85 m on the 4.2 m stand-in (0.6 m capped an 80 km/h wall
     * hit at the 50 km/h depth: the nose is about 1 m long).
     */
    maxDisplacementShare: number
    /** Enable edge tearing at the zones' breakStrain. */
    breakable: boolean
    /** Share of the contact impulse that goes into the lattice (the damage transfer share s, 0.3-0.8; the rigid body
     * has already taken the whole impulse, so this is not counted twice), for an impact the body takes
     * rigidly ({@link DamageLattice.addIntruder}, {@link DamageLattice.applyImpactPatch}: a light obstacle knocked away).
     * A crush ({@link DamageLattice.pressObstacle}) has no transfer share: the obstacle pushes the nodes where it is. */
    impactTransfer: number
    /** Peak node speed of a splat or of a rigid impact's intruder, m/s. Momentum beyond it is delivered over the next
     * steps as a piston that keeps the struck patch moving at this speed until the momentum is spent. Keeps per-substep
     * motion well under the shell thickness so tets cannot be jumped over. (A crush moves at the body's real closing
     * speed.) */
    maxSplatSpeed: number
    /**
     * Deadband of a rigid impact, as a speed change of the lattice's mass (m/s): the lattice's mass times this
     * ({@link DamageLattice.minImpulse}, N s) is subtracted from the transferred impulse (Wreckfest's minimum-momentum
     * gate, "reduced deform strength in minor impacts"); impulses below it do nothing. A speed change, so a light body
     * and a heavy one dent alike at the same severity: 600 N s on the stand-in's 800 kg lattice. (A crush is gated by the
     * adapter's closing speed, `CONTACT.crushSpeed`.)
     */
    minSpeedChange: number
    /** Region solve: an impact activates the nodes within this distance (m, at least 3 splat radii
     * + 0.5 m); the other nodes act as part of the rigid frame (kinematic) until the lattice sleeps. Besides the cost,
     * this is what keeps a nose hit from yielding the tail: the lattice's wave speed is a few hundred m/s (spacing x
     * sqrt(k/m), or spacing / substep when convergence-limited), so a wave of a few m/s through the whole shell is a
     * strain above the 1 % crumple-zone yield, where real steel (5 km/s) would stay elastic (measured: solving a 12 m/s
     * front hit on the whole lattice put 6.6 of crush into the tail, 0 with the region). Infinity solves everything. */
    activationRadius: number
    /** Sleep when the kinetic energy stays under 1/2 totalMass sleepVelocity^2 for sleepSteps steps. */
    sleepVelocity: number
    sleepSteps: number
}

export const DEFAULT_SOLVER: DamageSolverOptions = {
    substeps: 8,
    crushSubsteps: 24,
    damping: 0.01,
    settleDamping: 0.08,
    yieldFlow: 1,
    yieldDamping: 0.5,
    plasticWindow: 0.25,
    volumeFloor: 0.15,
    compactionRatio: 2,
    volumeCeiling: 2,
    volumeCompliance: 1e-7,
    pinCompliance: 1e-7,
    maxDisplacementShare: 0.85 / 4.2,
    breakable: false,
    impactTransfer: 0.45,
    maxSplatSpeed: 8,
    minSpeedChange: 0.75,
    activationRadius: 1.5,
    sleepVelocity: 0.01,
    sleepSteps: 12,
}

interface PendingImpact {nodes: Uint32Array, weights: Float32Array, dir: Vec3, remaining: number, speed: number}

/**
 * An obstacle's shape in the car's frame, for an intruder (see `addIntruder`). Box: centre, three unit axes and half
 * extents. Cylinder: centre, unit axis, half height and radius (Rapier's cylinder runs along its local y). Ball:
 * centre and radius. Plane: a point and the normal pointing out of the obstacle (towards the car). Hull: a convex
 * polyhedron posed as a box is (centre and three unit axes), its faces as planes in that frame, `planes` holding
 * `nx, ny, nz, d` per face (outward unit normal, the half-space `n . x <= d`; see hullPlanes in hull.ts), and its
 * bounds in that frame (`lo`, `hi`): another car's shape as it rests on this one after a crush (cut flat where the
 * crush left it, see the crush pair in crush.ts).
 */
export type IntruderShape =
    | {kind: 'box', center: XYZ, axes: [XYZ, XYZ, XYZ], half: XYZ}
    | {kind: 'hull', center: XYZ, axes: [XYZ, XYZ, XYZ], planes: ArrayLike<number>, lo: XYZ, hi: XYZ}
    | {kind: 'cylinder', center: XYZ, axis: XYZ, halfHeight: number, radius: number}
    | {kind: 'ball', center: XYZ, radius: number}
    | {kind: 'plane', point: XYZ, normal: XYZ}

interface Intruder {
    key: number
    shape: IntruderShape
    /** Direction it moves into the car (unit, car frame), its speed now and at the start, distance travelled. */
    dir: Vec3
    speed: number
    speed0: number
    offset: number
    /** Momentum still to deliver, and the total (N s). */
    remaining: number
    total: number
    done: boolean
    /** Time since it started (s): impulse merges into it only within MERGE_WINDOW. */
    age: number
}

/** Contacts with the same obstacle within this time of an intruder's start add to it (the solver spreads one hit
 * over a few steps); later ones are new hits, gated by the deadband. */
const MERGE_WINDOW = 0.1

/**
 * What an obstacle pressed into the lattice did to it in the last step ({@link DamageLattice.pressObstacle}), in the
 * car's frame. The impulse is the one the obstacle gave the nodes it pushed out of itself: the momentum of the
 * projections (node mass x correction / substep), summed over the substeps.
 */
export interface ObstacleReaction {
    /** The impulse on the lattice (N s), pointing into the car: the pushes and their friction. */
    impulse: XYZ
    /** The pushes alone, without their friction (N s): along the obstacle's surface normals, so their direction is the
     * contact's normal however fast the car slides along it (with friction, the impulse leans towards the slide by up to
     * atan(friction)). */
    normalImpulse: XYZ
    /** The pushes' moment alone, without their friction's (N m s, about the frame's origin). */
    normalMoment: XYZ
    /** Its moment about the frame's origin (N m s): the sum of each push's position x its impulse. */
    moment: XYZ
    /** The impulse-weighted point of the pushes (m), and their impulse-weighted displacement from rest (m). */
    point: XYZ
    displacement: XYZ
    /** The nodes pushed (counted once per substep). */
    pushes: number
    /** The largest displacement from rest of a pushed node (m). */
    maxDisplacement: number
    /** Whether it pushed a hardpoint (the rigid frame). */
    hardpoint: boolean
    /** How far the nearest hardpoint or rigid block is from it moved on by one more step of its motion in this step (m;
     * negative inside; Infinity without either): a crush whose obstacle would reach the rigid frame (or the engine
     * block) in the next step is at its limit. A hardpoint beside its path (a pole between the suspension mounts) stays
     * clear. */
    hardpointDistance: number
}

interface Obstacle {
    from: IntruderShape
    to: IntruderShape
    crushing: boolean
    friction: number
    /** Accumulators of the step (see ObstacleReaction). */
    jx: number, jy: number, jz: number
    nx: number, ny: number, nz: number
    nmx: number, nmy: number, nmz: number
    mx: number, my: number, mz: number
    px: number, py: number, pz: number
    dx: number, dy: number, dz: number
    w: number
    pushes: number
    maxDisp: number
    hardpoint: boolean
    hardDist: number
    /** How deep each node was inside it when the lattice fell asleep (m, negative inside, 0 outside; null: pressed since,
     * or never asleep): a sleeping lattice wakes when the obstacle presses a node deeper than that. */
    sleepDepth: Float32Array | null
}

/** A sleeping lattice wakes when a pressed obstacle is this much deeper inside one of its nodes than when it fell asleep
 * (m). */
const OBSTACLE_WAKE_DEPTH = 0.002
/** Nodes within this distance of a crushing obstacle (beyond its travel in the step) are activated before it reaches
 * them (m): a kinematic node it passes into would be thrown out with a step's worth of penetration at once. */
const OBSTACLE_AHEAD = 0.1

const lerp3 = (a: XYZ, b: XYZ, f: number): XYZ => ({x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f})
const unit3 = (a: XYZ): XYZ => { const l = Math.hypot(a.x, a.y, a.z) || 1; return {x: a.x / l, y: a.y / l, z: a.z / l} }
const dist3 = (a: XYZ, b: XYZ) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

/** A shape part way (f, 0..1) from `a` to `b` (the same kind; else `b`): centres and points linearly, axes and
 * normals by normalised linear interpolation, a box's axes orthonormalised again (small rotations between steps). */
function lerpShape(a: IntruderShape, b: IntruderShape, f: number): IntruderShape {
    if (f >= 1 || a.kind !== b.kind) return b
    switch (b.kind) {
    case 'ball': return {kind: 'ball', center: lerp3((a as typeof b).center, b.center, f), radius: b.radius}
    case 'plane': return {kind: 'plane', point: lerp3((a as typeof b).point, b.point, f), normal: unit3(lerp3((a as typeof b).normal, b.normal, f))}
    case 'cylinder': {
        const s = a as typeof b
        return {kind: 'cylinder', center: lerp3(s.center, b.center, f), axis: unit3(lerp3(s.axis, b.axis, f)), halfHeight: b.halfHeight, radius: b.radius}
    }
    case 'box': {
        const s = a as typeof b
        return {kind: 'box', center: lerp3(s.center, b.center, f), axes: orthonormal(s.axes.map((x, k) => lerp3(x, b.axes[k], f)) as [XYZ, XYZ, XYZ]), half: b.half}
    }
    case 'hull': {
        const s = a as typeof b
        return {...b, center: lerp3(s.center, b.center, f), axes: orthonormal(s.axes.map((x, k) => lerp3(x, b.axes[k], f)) as [XYZ, XYZ, XYZ])}
    }
    }
}

/** Three near-orthonormal axes made orthonormal (Gram-Schmidt, the first kept). */
function orthonormal([a, b, c]: [XYZ, XYZ, XYZ]): [XYZ, XYZ, XYZ] {
    const x = unit3(a), bx = b.x * x.x + b.y * x.y + b.z * x.z
    const y = unit3({x: b.x - bx * x.x, y: b.y - bx * x.y, z: b.z - bx * x.z})
    const cx = c.x * x.x + c.y * x.y + c.z * x.z, cy = c.x * y.x + c.y * y.y + c.z * y.z
    return [x, y, unit3({x: c.x - cx * x.x - cy * y.x, y: c.y - cx * x.y - cy * y.y, z: c.z - cx * x.z - cy * y.z})]
}

/** Pose `b` moved on by the motion from `a` to `b` (one more step of it; small rotations). */
function extrapolateShape(a: IntruderShape, b: IntruderShape): IntruderShape {
    if (a.kind !== b.kind) return b
    const ex = (p: XYZ, q: XYZ): XYZ => ({x: 2 * q.x - p.x, y: 2 * q.y - p.y, z: 2 * q.z - p.z})
    switch (b.kind) {
    case 'ball': return {...b, center: ex((a as typeof b).center, b.center)}
    case 'plane': return {...b, point: ex((a as typeof b).point, b.point), normal: unit3(ex((a as typeof b).normal, b.normal))}
    case 'cylinder': { const s = a as typeof b; return {...b, center: ex(s.center, b.center), axis: unit3(ex(s.axis, b.axis))} }
    case 'box': case 'hull': {
        const s = a as typeof b
        return {...b, center: ex(s.center, b.center), axes: orthonormal([ex(s.axes[0], b.axes[0]), ex(s.axes[1], b.axes[1]), ex(s.axes[2], b.axes[2])])}
    }
    }
}

/** Where a point fixed to a shape at pose `a` is at pose `b`, minus where it was (m): a box's and a hull's rotation is
 * followed (their axes), the other shapes translate (a cylinder's spin about its own axis does not move its surface). */
function shapeMotion(a: IntruderShape, b: IntruderShape, px: number, py: number, pz: number, out: Vec3) {
    out[0] = out[1] = out[2] = 0
    if (a.kind !== b.kind) return
    switch (b.kind) {
    case 'ball': case 'cylinder': { const c0 = (a as typeof b).center; out[0] = b.center.x - c0.x; out[1] = b.center.y - c0.y; out[2] = b.center.z - c0.z; return }
    case 'plane': { const p0 = (a as typeof b).point; out[0] = b.point.x - p0.x; out[1] = b.point.y - p0.y; out[2] = b.point.z - p0.z; return }
    case 'box': case 'hull': {
        const s = a as typeof b, dx = px - s.center.x, dy = py - s.center.y, dz = pz - s.center.z
        let x = b.center.x - px, y = b.center.y - py, z = b.center.z - pz
        for (let k = 0; k < 3; k++) {
            const l = dx * s.axes[k].x + dy * s.axes[k].y + dz * s.axes[k].z, ax = b.axes[k]
            x += l * ax.x; y += l * ax.y; z += l * ax.z
        }
        out[0] = x; out[1] = y; out[2] = z
    }
    }
}

/** How far any point of a shape moves from pose `a` to pose `b` at most (m, a bound). */
function shapeTravel(a: IntruderShape, b: IntruderShape): number {
    if (a.kind !== b.kind) return 0
    switch (b.kind) {
    case 'ball': return dist3((a as typeof b).center, b.center)
    case 'plane': return dist3((a as typeof b).point, b.point) + dist3((a as typeof b).normal, b.normal)
    case 'cylinder': { const s = a as typeof b; return dist3(s.center, b.center) + dist3(s.axis, b.axis) * (b.halfHeight + b.radius) }
    case 'box': {
        const s = a as typeof b, h = [b.half.x, b.half.y, b.half.z]
        return dist3(s.center, b.center) + s.axes.reduce((m, ax, k) => m + dist3(ax, b.axes[k]) * h[k], 0)
    }
    case 'hull': {
        const s = a as typeof b
        const h = [Math.max(-b.lo.x, b.hi.x), Math.max(-b.lo.y, b.hi.y), Math.max(-b.lo.z, b.hi.z)]
        return dist3(s.center, b.center) + s.axes.reduce((m, ax, k) => m + dist3(ax, b.axes[k]) * h[k], 0)
    }
    }
}

/** Signed distance from p to the shape (negative inside) and the outward normal at the nearest surface point. */
function shapeDistance(sh: IntruderShape, px: number, py: number, pz: number, out: Vec3): number {
    switch (sh.kind) {
    case 'plane': {
        const n = sh.normal
        out[0] = n.x; out[1] = n.y; out[2] = n.z
        return (px - sh.point.x) * n.x + (py - sh.point.y) * n.y + (pz - sh.point.z) * n.z
    }
    case 'ball': {
        const dx = px - sh.center.x, dy = py - sh.center.y, dz = pz - sh.center.z, l = Math.hypot(dx, dy, dz)
        // at the centre every way out is as short: up (any fixed one, so a node there is still pushed out)
        if (l < CENTRE_EPS) { out[0] = 0; out[1] = 1; out[2] = 0 } else { out[0] = dx / l; out[1] = dy / l; out[2] = dz / l }
        return l - sh.radius
    }
    case 'box': {
        // written out without temporary arrays (this runs for every node in every substep of a crush)
        const dx = px - sh.center.x, dy = py - sh.center.y, dz = pz - sh.center.z
        const a0 = sh.axes[0], a1 = sh.axes[1], a2 = sh.axes[2]
        const l0 = dx * a0.x + dy * a0.y + dz * a0.z, l1 = dx * a1.x + dy * a1.y + dz * a1.z, l2 = dx * a2.x + dy * a2.y + dz * a2.z
        const q0 = Math.abs(l0) - sh.half.x, q1 = Math.abs(l1) - sh.half.y, q2 = Math.abs(l2) - sh.half.z
        let n0: number, n1: number, n2: number, d: number
        if (q0 > 0 || q1 > 0 || q2 > 0) {
            const m0 = Math.max(q0, 0), m1 = Math.max(q1, 0), m2 = Math.max(q2, 0)
            d = Math.hypot(m0, m1, m2)
            n0 = m0 * Math.sign(l0) / d; n1 = m1 * Math.sign(l1) / d; n2 = m2 * Math.sign(l2) / d
        } else {
            // inside: out through the nearest face
            n0 = n1 = n2 = 0
            if (q0 > q1 ? q0 > q2 : false) {
                d = q0; n0 = Math.sign(l0) || 1
            } else if (q0 > q1 ? false : q1 > q2) {
                d = q1; n1 = Math.sign(l1) || 1
            } else {
                d = q2; n2 = Math.sign(l2) || 1
            }
        }
        out[0] = n0 * a0.x + n1 * a1.x + n2 * a2.x
        out[1] = n0 * a0.y + n1 * a1.y + n2 * a2.y
        out[2] = n0 * a0.z + n1 * a1.z + n2 * a2.z
        return d
    }
    case 'hull': {
        // the farthest face plane: inside (and on a face's own region outside) the exact signed distance; outside past an
        // edge or a corner, less than it (the plane's distance is a lower bound of the distance to the face)
        const dx = px - sh.center.x, dy = py - sh.center.y, dz = pz - sh.center.z
        const a0 = sh.axes[0], a1 = sh.axes[1], a2 = sh.axes[2], P = sh.planes
        const l0 = dx * a0.x + dy * a0.y + dz * a0.z, l1 = dx * a1.x + dy * a1.y + dz * a1.z, l2 = dx * a2.x + dy * a2.y + dz * a2.z
        let d = -Infinity, k = 0
        for (let i = 0; i < P.length; i += 4) {
            const e = P[i] * l0 + P[i + 1] * l1 + P[i + 2] * l2 - P[i + 3]
            if (e > d) { d = e; k = i }
        }
        out[0] = P[k] * a0.x + P[k + 1] * a1.x + P[k + 2] * a2.x
        out[1] = P[k] * a0.y + P[k + 1] * a1.y + P[k + 2] * a2.y
        out[2] = P[k] * a0.z + P[k + 1] * a1.z + P[k + 2] * a2.z
        return d
    }
    case 'cylinder': {
        const dx = px - sh.center.x, dy = py - sh.center.y, dz = pz - sh.center.z, ax = sh.axis
        const y = dx * ax.x + dy * ax.y + dz * ax.z
        const rx = dx - y * ax.x, ry = dy - y * ax.y, rz = dz - y * ax.z, rl = Math.hypot(rx, ry, rz) || 1e-9
        const qr = rl - sh.radius, qy = Math.abs(y) - sh.halfHeight
        if (qr > 0 || qy > 0) {
            const mr = Math.max(qr, 0), my = Math.max(qy, 0), d = Math.hypot(mr, my) || 1e-9
            const sy = Math.sign(y)
            out[0] = (mr * rx / rl + my * sy * ax.x) / d; out[1] = (mr * ry / rl + my * sy * ax.y) / d; out[2] = (mr * rz / rl + my * sy * ax.z) / d
            return d
        }
        if (qr > qy) { out[0] = rx / rl; out[1] = ry / rl; out[2] = rz / rl; return qr }
        const sy = Math.sign(y) || 1
        out[0] = ax.x * sy; out[1] = ax.y * sy; out[2] = ax.z * sy
        return qy
    }
    }
}

/** Closer than this (m) to a ball's centre, the way out is a fixed direction (the nearest surface point is any of
 * them). */
const CENTRE_EPS = 1e-9

/** A downward exit must end at least this far above the floor (m): a node can't get out under an obstacle that stands
 * on the ground (the floor is closer than this to its bottom face). */
const FLOOR_GAP = 0.02
/** An intruder's travel is sampled this often for the nodes it passes over (m: under half the shell's thickness and a
 * small obstacle's size). */
const SWEEP_STEP = 0.02

/** Points per side of the grid on each face of a rigid block for the crush limit (see DamageLattice._hardpointDistance). */
const BLOCK_SAMPLES = 5

/** Slack of a shape's bounding box (m): a point this much outside it is outside the shape whatever the rounding. */
const BOUNDS_SLACK = 1e-6

/**
 * An axis-aligned box (the car's frame) around a shape, into `out` as [minX, minY, minZ, maxX, maxY, maxZ]; false for a
 * plane (unbounded). A point outside it is outside the shape (with BOUNDS_SLACK to spare): the obstacle and wake passes
 * skip the shape test for it.
 */
function shapeBounds(sh: IntruderShape, out: Float64Array): boolean {
    let cx: number, cy: number, cz: number, ex: number, ey: number, ez: number
    switch (sh.kind) {
    case 'plane': return false
    case 'ball': cx = sh.center.x; cy = sh.center.y; cz = sh.center.z; ex = ey = ez = sh.radius; break
    case 'box': {
        const [a, b, c] = sh.axes, h = sh.half
        cx = sh.center.x; cy = sh.center.y; cz = sh.center.z
        ex = Math.abs(a.x) * h.x + Math.abs(b.x) * h.y + Math.abs(c.x) * h.z
        ey = Math.abs(a.y) * h.x + Math.abs(b.y) * h.y + Math.abs(c.y) * h.z
        ez = Math.abs(a.z) * h.x + Math.abs(b.z) * h.y + Math.abs(c.z) * h.z
        break
    }
    case 'hull': {
        // the box of its bounds in its frame
        const [a, b, c] = sh.axes, mx = (sh.lo.x + sh.hi.x) / 2, my = (sh.lo.y + sh.hi.y) / 2, mz = (sh.lo.z + sh.hi.z) / 2
        const hx = (sh.hi.x - sh.lo.x) / 2, hy = (sh.hi.y - sh.lo.y) / 2, hz = (sh.hi.z - sh.lo.z) / 2
        cx = sh.center.x + a.x * mx + b.x * my + c.x * mz; cy = sh.center.y + a.y * mx + b.y * my + c.y * mz; cz = sh.center.z + a.z * mx + b.z * my + c.z * mz
        ex = Math.abs(a.x) * hx + Math.abs(b.x) * hy + Math.abs(c.x) * hz
        ey = Math.abs(a.y) * hx + Math.abs(b.y) * hy + Math.abs(c.y) * hz
        ez = Math.abs(a.z) * hx + Math.abs(b.z) * hy + Math.abs(c.z) * hz
        break
    }
    case 'cylinder': {
        const ax = sh.axis, hh = sh.halfHeight, r = sh.radius
        cx = sh.center.x; cy = sh.center.y; cz = sh.center.z
        ex = Math.abs(ax.x) * hh + r; ey = Math.abs(ax.y) * hh + r; ez = Math.abs(ax.z) * hh + r
        break
    }
    }
    const k = 1 + 1e-9
    out[0] = cx - ex * k - BOUNDS_SLACK; out[1] = cy - ey * k - BOUNDS_SLACK; out[2] = cz - ez * k - BOUNDS_SLACK
    out[3] = cx + ex * k + BOUNDS_SLACK; out[4] = cy + ey * k + BOUNDS_SLACK; out[5] = cz + ez * k + BOUNDS_SLACK
    return true
}

const outsideBounds = (b: Float64Array, x: number, y: number, z: number) => x < b[0] || y < b[1] || z < b[2] || x > b[3] || y > b[4] || z > b[5]

/** False when {@link insideOnFloor} is surely false: both the points it tests (the point, and near the floor the point
 * lifted to FLOOR_GAP) outside the shape's bounds (see shapeBounds). */
function mayBeInsideOnFloor(b: Float64Array, px: number, py: number, pz: number, floor: {normal: XYZ, offset: number} | null) {
    if (!outsideBounds(b, px, py, pz)) return true
    if (!floor) return false
    const n = floor.normal, h = px * n.x + py * n.y + pz * n.z - floor.offset
    if (h >= FLOOR_GAP) return false
    const up = FLOOR_GAP - h
    return !outsideBounds(b, px + n.x * up, py + n.y * up, pz + n.z * up)
}

/**
 * Whether a point is inside a shape, where a shape standing on the floor reaches down through it: a point within
 * `FLOOR_GAP` of the floor counts as inside when that height above the floor is (a pole's or a wall's bottom face on the
 * ground is no boundary, as no way out, see shapeExit). A node on the floor under a pole's bottom face, at its height,
 * read as outside: kept up there by the floor, it stayed 5 cm inside the pole's footprint after a 50 km/h pole crush.
 * The ground itself (its top face is the floor) is unchanged: that height is above it.
 */
function insideOnFloor(sh: IntruderShape, px: number, py: number, pz: number, floor: {normal: XYZ, offset: number} | null, out: Vec3) {
    if (shapeDistance(sh, px, py, pz, out) < 0) return true
    if (!floor) return false
    const n = floor.normal, h = px * n.x + py * n.y + pz * n.z - floor.offset
    if (h >= FLOOR_GAP) return false
    const up = FLOOR_GAP - h
    return shapeDistance(sh, px + n.x * up, py + n.y * up, pz + n.z * up, out) < 0
}

/**
 * The shortest way out of a shape for a point inside it: the depth (m) along the unit direction written to `out`.
 * An exit downwards (against the floor's normal) counts only if it ends clear above the floor (`FLOOR_GAP`): a wall box
 * or a pole stands on the ground, and its bottom face is no way out. A node at the ground pushed out through it slid
 * under the wall and stayed in it (17 cm in a 50 km/h wall hit). Upward and sideways exits always count (the ground's
 * own top face is the floor: a test on the exit point alone refused it when the ground, swept between two poses of a
 * pitching car, sat a few cm off the floor plane, and threw the node out through a side 100 m away). With no exit left,
 * the nearest.
 */
function shapeExit(sh: IntruderShape, px: number, py: number, pz: number, floor: {normal: XYZ, offset: number} | null, out: Vec3): number {
    let best = Infinity, bx = 0, by = 0, bz = 0, any = Infinity, ax = 0, ay = 0, az = 0
    const tryExit = (depth: number, dx: number, dy: number, dz: number) => {
        if (depth < any) { any = depth; ax = dx; ay = dy; az = dz }
        if (floor) {
            const n = floor.normal
            if (dx * n.x + dy * n.y + dz * n.z < -0.1 && (px + dx * depth) * n.x + (py + dy * depth) * n.y + (pz + dz * depth) * n.z < floor.offset + FLOOR_GAP) return
        }
        if (depth < best) { best = depth; bx = dx; by = dy; bz = dz }
    }
    switch (sh.kind) {
    case 'plane': tryExit(-shapeDistance(sh, px, py, pz, out), sh.normal.x, sh.normal.y, sh.normal.z); break
    case 'ball': { const d = shapeDistance(sh, px, py, pz, out); tryExit(-d, out[0], out[1], out[2]); break }
    case 'box': {
        const dx = px - sh.center.x, dy = py - sh.center.y, dz = pz - sh.center.z, h = [sh.half.x, sh.half.y, sh.half.z]
        for (let k = 0; k < 3; k++) {
            const a = sh.axes[k], l = dx * a.x + dy * a.y + dz * a.z
            tryExit(h[k] - l, a.x, a.y, a.z)
            tryExit(h[k] + l, -a.x, -a.y, -a.z)
        }
        break
    }
    case 'hull': {
        // out through each face: its plane's distance, along its normal
        const dx = px - sh.center.x, dy = py - sh.center.y, dz = pz - sh.center.z
        const a0 = sh.axes[0], a1 = sh.axes[1], a2 = sh.axes[2], P = sh.planes
        const l0 = dx * a0.x + dy * a0.y + dz * a0.z, l1 = dx * a1.x + dy * a1.y + dz * a1.z, l2 = dx * a2.x + dy * a2.y + dz * a2.z
        for (let i = 0; i < P.length; i += 4) {
            const nx = P[i], ny = P[i + 1], nz = P[i + 2]
            tryExit(P[i + 3] - (nx * l0 + ny * l1 + nz * l2), nx * a0.x + ny * a1.x + nz * a2.x, nx * a0.y + ny * a1.y + nz * a2.y, nx * a0.z + ny * a1.z + nz * a2.z)
        }
        break
    }
    case 'cylinder': {
        const dx = px - sh.center.x, dy = py - sh.center.y, dz = pz - sh.center.z, a = sh.axis
        const y = dx * a.x + dy * a.y + dz * a.z
        let rx = dx - y * a.x, ry = dy - y * a.y, rz = dz - y * a.z
        const rl = Math.hypot(rx, ry, rz)
        if (rl > 1e-9) { rx /= rl; ry /= rl; rz /= rl } else {
            // on the axis: any radial direction
            const t = Math.abs(a.y) < 0.9 ? {x: 0, y: 1, z: 0} : {x: 1, y: 0, z: 0}
            rx = a.y * t.z - a.z * t.y; ry = a.z * t.x - a.x * t.z; rz = a.x * t.y - a.y * t.x
            const l = Math.hypot(rx, ry, rz); rx /= l; ry /= l; rz /= l
        }
        tryExit(sh.radius - rl, rx, ry, rz)
        tryExit(sh.halfHeight - y, a.x, a.y, a.z)
        tryExit(sh.halfHeight + y, -a.x, -a.y, -a.z)
        break
    }
    }
    if (best === Infinity) { best = any; bx = ax; by = ay; bz = az }
    out[0] = bx; out[1] = by; out[2] = bz
    return best
}

/**
 * A damage lattice's state, for {@link DamageLattice.snapshot} and {@link DamageLattice.restore}: the node positions
 * and everything plastic (rest lengths and volumes, hardening, tears, crease strain). The hardening is each edge's yield
 * over its zone's (1: not hardened), so a state restored on the same lattice with other zone yields (a stiffer nose) is
 * as hardened on those. Plain typed arrays and
 * numbers: structured-clone friendly (a Worker, IndexedDB); `Array.from` each for JSON. Take it asleep for the exact
 * state (awake, the positions carry the elastic motion of the moment).
 */
export interface DamageState {
    /** The lattice it belongs to: its counts and a hash of its rest positions, edges and tets. */
    fingerprint: string
    positions: Float64Array
    restLength: Float64Array
    plasticStrain: Float32Array
    edgeActive: Uint8Array
    restVolume6: Float64Array
    /** Each edge's compression yield over the lattice's ({@link ShellLattice.edgeYieldCompression}): 1 not hardened. */
    hardeningCompression: Float64Array
    /** Each edge's tension yield over the lattice's ({@link ShellLattice.edgeYieldTension}): 1 not hardened. */
    hardeningTension: Float64Array
    crush: Float32Array
    compressionTensor: Float32Array
    tetCompacted: Uint8Array
    brokenEdges: number
}

/** Each yield over its base (1 where they are equal, and for a zero base). */
function ratio(y: Float32Array, base: Float32Array) {
    const r = new Float64Array(y.length)
    for (let i = 0; i < y.length; i++) r[i] = y[i] === base[i] ? 1 : y[i] / base[i]
    return r
}

/** FNV-1a over the bytes of typed arrays, as hex. */
function hashArrays(...arrays: ArrayBufferView[]) {
    let h = 2166136261 >>> 0
    for (const a of arrays) {
        const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength)
        for (const x of b) { h ^= x; h = Math.imul(h, 16777619) >>> 0 }
    }
    return h.toString(16)
}

/**
 * The damage solver: a {@link ShellLattice} in the body's local frame, crushed by obstacles pressed into it
 * (`pressObstacle`), dented by impacts the body takes rigidly (`addIntruder`, `applyImpact`, `applyImpactPatch`), and
 * advanced by `step(dt)` once per physics step (a fixed `dt`). Asleep at rest
 * (a step costs nothing); an impact wakes the region around it. Out: `positions` (the deformed nodes), `crush`,
 * `plasticStrain`, `keyDisplacement` and the other read-outs, and `bindPoints` for a mesh that bends with it.
 * The adapters (`@threepipe/vehicle-damage/rapier`) feed it from a physics engine; see the package README for the contract.
 */
export class DamageLattice {
    readonly lattice: ShellLattice
    readonly options: DamageSolverOptions
    /** The backstop for this body (m): `maxDisplacementShare` of its length. */
    readonly maxDisplacement: number
    /** The deadband of a rigid impact for this body (N s): `minSpeedChange` times the lattice's mass. */
    readonly minImpulse: number
    readonly numNodes: number
    readonly numEdges: number
    readonly numTets: number

    /** Current node positions in the car's local frame (simulation state; Float64 measured 15-35 % faster per step than
     * Float32 here and has no rounding noise floor). `getPositions()` gives a Float32Array copy for upload. */
    readonly positions: Float64Array
    readonly velocities: Float64Array
    /** Accumulated compressive plastic strain per node, summed over its in-layer (membrane) edges, for crease shading.
     * Struts and layer-to-layer diagonals are left out: their compression is shell squash, not an in-surface crease
     * (a crease is compression in the surface's tangent plane). */
    readonly crush: Float32Array
    /** Per node symmetric tensor sum(dEp * d d^T) over compressive yields of its in-layer edges: xx, yy, zz, xy, xz, yz. */
    readonly compressionTensor: Float32Array
    /** Current plastic rest lengths and accumulated plastic strain per edge. */
    readonly restLength: Float64Array
    readonly plasticStrain: Float32Array
    readonly edgeActive: Uint8Array
    /** Current plastic rest volumes (6 V) per tet. */
    readonly restVolume6: Float64Array

    /**
     * The ground under the car, a half-space in the lattice's (car) frame: nodes stay where dot(normal, p) >= offset.
     * The car sets it each step from its pose. Without it a crumpling front buckles down through the floor (only
     * the undamaged car collider touched the ground during the hit) and the rebuilt collider then props the car up
     * on its own nose.
     */
    floor: {normal: XYZ, offset: number} | null = null
    yieldEvents = 0
    volumeYieldEvents = 0
    brokenEdges = 0
    kineticEnergy = 0
    stepsSimulated = 0

    /** 1 for nodes simulated in the current active window (region solve), 0 for nodes held as rigid frame. */
    readonly nodeActive: Uint8Array

    private readonly _prev: Float64Array
    private readonly _invMassFull: Float32Array
    /** Effective inverse mass: 1/m for active nodes, 0 for kinematic (inactive) ones. */
    private readonly _invMass: Float32Array
    private _activeNodes = new Uint32Array(0)
    private _activeEdges = new Uint32Array(0)
    private _activeTets = new Uint32Array(0)
    private _activeHardpoints = new Uint32Array(0)
    private _activeMass = 0
    private _regionDirty = false
    private readonly _origLength: Float64Array
    private readonly _origVolume6: Float64Array
    /** Current (hardened) yield strains per edge, compression and tension. */
    private readonly _yieldC: Float32Array
    private readonly _yieldT: Float32Array
    private readonly _edgeCompliance: Float32Array
    private readonly _hardpointIds: Uint32Array
    /** The rigid blocks as boxes (body frame), points on their faces (the crush limit, see _hardpointDistance), and
     * the nodes they keep out (1: outside every block at rest). See {@link RigidBlock}. */
    private readonly _blocks: Extract<IntruderShape, {kind: 'box'}>[]
    private readonly _blockPoints: Float64Array
    private readonly _blockFree: Uint8Array
    private readonly _totalMass: number
    private _pending: PendingImpact[] = []
    private _intruders: Intruder[] = []
    /** Scratch for a shape's bounds (see shapeBounds). */
    private readonly _bounds = new Float64Array(6)
    /** A spread obstacle's impulses under the deadband so far, by key, and when the last came (see addIntruder). */
    private readonly _spread = new Map<number, {x: number, y: number, z: number, t: number}>()
    /** Time stepped (s), asleep or not. */
    private _time = 0
    private readonly _obstacles = new Map<number, Obstacle>()
    private _asleep = true
    private _quietSteps = 0
    /** Seconds of plastic window left. */
    private _plasticTime = 0
    /** Edge -> tets adjacency (CSR) and per-tet compaction flag, for the volumetric compaction limit. */
    private readonly _edgeTetStart: Uint32Array
    private readonly _edgeTetIds: Uint32Array
    private readonly _tetCompacted: Uint8Array
    private readonly _nodeCompacted: Uint8Array
    /** Per tet inverse of the rest shape matrix [X0-X3, X1-X3, X2-X3] (column-major), for bindings and F. */
    readonly tetRestInv: Float64Array

    constructor(lattice: ShellLattice, options: Partial<DamageSolverOptions> = {}) {
        this.lattice = lattice
        this.options = {...DEFAULT_SOLVER, ...options}
        this.maxDisplacement = this.options.maxDisplacementShare * lattice.length
        this.minImpulse = this.options.minSpeedChange * lattice.totalMass
        const N = this.numNodes = lattice.numNodes
        const E = this.numEdges = lattice.numEdges
        const T = this.numTets = lattice.numTets
        this.positions = Float64Array.from(lattice.restPos)
        this._prev = new Float64Array(3 * N)
        this.velocities = new Float64Array(3 * N)
        this.crush = new Float32Array(N)
        this.compressionTensor = new Float32Array(6 * N)
        this._invMassFull = new Float32Array(N)
        this._invMass = new Float32Array(N)
        this.nodeActive = new Uint8Array(N)
        let m = 0
        for (let i = 0; i < N; i++) { this._invMassFull[i] = 1 / lattice.nodeMass[i]; m += lattice.nodeMass[i] }
        this._totalMass = m
        this._origLength = new Float64Array(E)
        const p = lattice.restPos, ed = lattice.edges
        for (let e = 0; e < E; e++) {
            // same arithmetic as solveEdges and Float64 storage, so the rest pose has exactly zero constraint error
            const a = 3 * ed[2 * e], b = 3 * ed[2 * e + 1]
            const dx = p[a] - p[b], dy = p[a + 1] - p[b + 1], dz = p[a + 2] - p[b + 2]
            this._origLength[e] = Math.sqrt(dx * dx + dy * dy + dz * dz)
        }
        this.restLength = Float64Array.from(this._origLength)
        this.plasticStrain = new Float32Array(E)
        this.edgeActive = new Uint8Array(E).fill(1)
        this._yieldC = Float32Array.from(lattice.edgeYieldCompression)
        this._yieldT = Float32Array.from(lattice.edgeYieldTension)
        this._edgeCompliance = new Float32Array(E)
        for (let e = 0; e < E; e++) this._edgeCompliance[e] = lattice.zones[lattice.edgeZone[e]].compliance
        this._origVolume6 = new Float64Array(T)
        this.tetRestInv = new Float64Array(9 * T)
        const M = new Float64Array(9), tt = lattice.tets
        for (let t = 0; t < T; t++) {
            const i0 = tt[4 * t], i1 = tt[4 * t + 1], i2 = tt[4 * t + 2], i3 = tt[4 * t + 3]
            this._origVolume6[t] = tetVolume6(p, i0, i1, i2, i3)
            for (let r = 0; r < 3; r++) {
                M[r] = p[3 * i0 + r] - p[3 * i3 + r]
                M[3 + r] = p[3 * i1 + r] - p[3 * i3 + r]
                M[6 + r] = p[3 * i2 + r] - p[3 * i3 + r]
            }
            mat3Inverse(M, this.tetRestInv, 9 * t)
        }
        this.restVolume6 = Float64Array.from(this._origVolume6)
        this._tetCompacted = new Uint8Array(T)
        this._nodeCompacted = new Uint8Array(N)
        {
            const key = new Map<number, number>()
            for (let e = 0; e < E; e++) key.set(ed[2 * e] * N + ed[2 * e + 1], e)
            const cnt = new Uint32Array(E + 1), pairs: number[] = []
            for (let t = 0; t < T; t++) for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
                const a = tt[4 * t + i], b = tt[4 * t + j], e = key.get(Math.min(a, b) * N + Math.max(a, b))
                if (e === undefined) throw new Error('DamageLattice: tet edge missing from the edge list')
                pairs.push(e, t); cnt[e]++
            }
            this._edgeTetStart = new Uint32Array(E + 1)
            for (let e = 0; e < E; e++) this._edgeTetStart[e + 1] = this._edgeTetStart[e] + cnt[e]
            const fill = this._edgeTetStart.slice(0, E)
            this._edgeTetIds = new Uint32Array(pairs.length / 2)
            for (let k = 0; k < pairs.length; k += 2) this._edgeTetIds[fill[pairs[k]]++] = pairs[k + 1]
        }
        const hp: number[] = []
        for (let i = 0; i < N; i++) if (lattice.hardpoint[i]) hp.push(i)
        this._hardpointIds = Uint32Array.from(hp)
        const axes: [XYZ, XYZ, XYZ] = [{x: 1, y: 0, z: 0}, {x: 0, y: 1, z: 0}, {x: 0, y: 0, z: 1}]
        this._blocks = (lattice.blocks ?? []).map(b => ({kind: 'box' as const, center: {...b.center}, axes, half: {...b.half}}))
        // a grid of BLOCK_SAMPLES x BLOCK_SAMPLES points on each face: an obstacle's nearest point to a box can be on a
        // face, not at a corner (a pole at the middle of the engine's front)
        const bp: number[] = [], g = BLOCK_SAMPLES
        for (const b of this._blocks) {
            const c = [b.center.x, b.center.y, b.center.z], h = [b.half.x, b.half.y, b.half.z]
            for (let a = 0; a < 3; a++) for (const side of [-1, 1]) for (let i = 0; i < g; i++) for (let j = 0; j < g; j++) {
                const u = (a + 1) % 3, v = (a + 2) % 3, q = [0, 0, 0]
                q[a] = c[a] + side * h[a]
                q[u] = c[u] + h[u] * (2 * i / (g - 1) - 1)
                q[v] = c[v] + h[v] * (2 * j / (g - 1) - 1)
                bp.push(q[0], q[1], q[2])
            }
        }
        this._blockPoints = Float64Array.from(bp)
        this._blockFree = new Uint8Array(N).fill(1)
        const tmp: Vec3 = [0, 0, 0], X = lattice.restPos
        for (const sh of this._blocks) for (let i = 0; i < N; i++) if (shapeDistance(sh, X[3 * i], X[3 * i + 1], X[3 * i + 2], tmp) < 0) this._blockFree[i] = 0
    }

    get asleep() { return this._asleep }
    get numHardpoints() { return this._hardpointIds.length }

    /** Wakes the lattice with every node active (applyImpact wakes only the region around the hit). */
    wake() { this.activate(null, Infinity) }

    /** Puts the lattice to sleep (at rest, no work per step). Pending impacts and intruders end; pressed obstacles stay
     * (they wake it when pressed into it). */
    sleep() {
        this._asleep = true
        this.velocities.fill(0)
        this._pending.length = 0
        this._intruders.length = 0
        this._quietSteps = 0
        this.nodeActive.fill(0)
        this._invMass.fill(0)
        this._plasticTime = 0
        this._nodeCompacted.fill(0)
        this._regionDirty = true
        // where the pressed obstacles are now: a node held inside one (a hardpoint pinned to the rigid frame, a node at the
        // backstop or on the floor) does not wake it again, only a press deeper does
        const p = this.positions, tmp: Vec3 = [0, 0, 0]
        for (const ob of this._obstacles.values()) {
            const d = ob.sleepDepth ??= new Float32Array(this.numNodes)
            for (let i = 0; i < this.numNodes; i++) d[i] = Math.min(0, shapeDistance(ob.to, p[3 * i], p[3 * i + 1], p[3 * i + 2], tmp))
        }
    }

    /** The lattice's identity ({@link DamageState.fingerprint}): counts and a hash of its rest shape and topology. */
    get fingerprint(): string {
        const l = this.lattice
        return this._fingerprint ??= `${this.numNodes}:${this.numEdges}:${this.numTets}:${hashArrays(l.restPos, l.edges, l.tets)}`
    }
    private _fingerprint?: string

    /** The state now (copies), see {@link DamageState}. */
    snapshot(): DamageState {
        return {
            fingerprint: this.fingerprint,
            positions: Float64Array.from(this.positions),
            restLength: Float64Array.from(this.restLength),
            plasticStrain: Float32Array.from(this.plasticStrain),
            edgeActive: Uint8Array.from(this.edgeActive),
            restVolume6: Float64Array.from(this.restVolume6),
            hardeningCompression: ratio(this._yieldC, this.lattice.edgeYieldCompression),
            hardeningTension: ratio(this._yieldT, this.lattice.edgeYieldTension),
            crush: Float32Array.from(this.crush),
            compressionTensor: Float32Array.from(this.compressionTensor),
            tetCompacted: Uint8Array.from(this._tetCompacted),
            brokenEdges: this.brokenEdges,
        }
    }

    /**
     * Puts the lattice in a {@link snapshot}'s state, asleep (no motion; pending impacts, intruders and pressed
     * obstacles end), its hardening on this lattice's yields. Throws for a state of another lattice (see
     * {@link DamageState.fingerprint}).
     */
    restore(state: DamageState) {
        if (state.fingerprint !== this.fingerprint) throw new Error(`DamageLattice.restore: the state is of another lattice (${state.fingerprint}, this one ${this.fingerprint})`)
        this.positions.set(state.positions)
        this._prev.set(state.positions)
        this.restLength.set(state.restLength)
        this.plasticStrain.set(state.plasticStrain)
        this.edgeActive.set(state.edgeActive)
        this.restVolume6.set(state.restVolume6)
        // the yield the edge hardened to, on this lattice's (the same to the bit when the yields are those of the snapshot:
        // a float32 times the double ratio of two float32s rounds back to it)
        const yc = this.lattice.edgeYieldCompression, yt = this.lattice.edgeYieldTension
        for (let e = 0; e < this.numEdges; e++) {
            this._yieldC[e] = yc[e] * state.hardeningCompression[e]
            this._yieldT[e] = yt[e] * state.hardeningTension[e]
        }
        this.crush.set(state.crush)
        this.compressionTensor.set(state.compressionTensor)
        this._tetCompacted.set(state.tetCompacted)
        this.brokenEdges = state.brokenEdges
        this._obstacles.clear()
        this._spread.clear()
        this.sleep()
    }

    /** The arrays of a {@link DamageState} and what each is on an undamaged lattice, in the encoding's order. */
    private _stateArrays(state: DamageState) {
        const l = this.lattice
        return [
            [state.positions, l.restPos], [state.restLength, this._origLength], [state.plasticStrain, 0],
            [state.edgeActive, 1], [state.restVolume6, this._origVolume6], [state.hardeningCompression, 1],
            [state.hardeningTension, 1], [state.crush, 0], [state.compressionTensor, 0], [state.tetCompacted, 0],
        ] as [Float64Array | Float32Array | Uint8Array, ArrayLike<number> | number][]
    }

    /**
     * A {@link DamageState} (default: the state now) as a compact string, for saving with a scene: only the values
     * that differ from an undamaged lattice, packed (positions, rest lengths and volumes at full precision), base64.
     * '' for an undamaged lattice. {@link decodeState} reads it back (on the same lattice).
     */
    encodeState(state: DamageState = this.snapshot()): string {
        const parts = this._stateArrays(state).map(([a, base]) => {
            const idx: number[] = []
            for (let i = 0; i < a.length; i++) if (a[i] !== (typeof base === 'number' ? base : base[i])) idx.push(i)
            return {a, idx}
        })
        if (parts.every(p => !p.idx.length)) return ''
        // per array: the count, the indices as gaps from the last (LEB128 varints: a dent's indices are mostly near
        // each other), then the values as stored
        const out: number[] = []
        const varint = (v: number) => { while (v > 0x7f) { out.push(v & 0x7f | 0x80); v >>>= 7 } out.push(v) }
        const scratch = new DataView(new ArrayBuffer(8))
        for (const {a, idx} of parts) {
            varint(idx.length)
            let last = -1
            for (const i of idx) { varint(i - last - 1); last = i }
            for (const i of idx) {
                if (a instanceof Float64Array) scratch.setFloat64(0, a[i], true)
                else if (a instanceof Float32Array) scratch.setFloat32(0, a[i], true)
                else scratch.setUint8(0, a[i])
                for (let k = 0; k < a.BYTES_PER_ELEMENT; k++) out.push(scratch.getUint8(k))
            }
        }
        let bin = ''
        for (let i = 0; i < out.length; i += 0x8000) bin += String.fromCharCode(...out.slice(i, i + 0x8000))
        return `vd2:${state.fingerprint}:${state.brokenEdges}:${btoa(bin)}`
    }

    /** The {@link DamageState} of an {@link encodeState} string ('' : undamaged). Throws for another lattice's. */
    decodeState(text: string): DamageState {
        const state = this._freshState()
        if (!text) return state
        const m = /^vd2:([^:]+:[^:]+:[^:]+:[^:]+):(\d+):(.*)$/s.exec(text)
        if (!m) throw new Error('DamageLattice.decodeState: not an encoded damage state')
        if (m[1] !== this.fingerprint) throw new Error(`DamageLattice.decodeState: the state is of another lattice (${m[1]}, this one ${this.fingerprint})`)
        state.brokenEdges = Number(m[2])
        const bin = atob(m[3])
        let o = 0
        const varint = () => {
            let v = 0, shift = 0, b
            do { b = bin.charCodeAt(o++); v += (b & 0x7f) * 2 ** shift; shift += 7 } while (b & 0x80)
            return v
        }
        const scratch = new DataView(new ArrayBuffer(8))
        for (const [a] of this._stateArrays(state)) {
            const n = varint()
            const idx = new Uint32Array(n)
            let last = -1
            for (let k = 0; k < n; k++) { last += varint() + 1; idx[k] = last }
            for (let k = 0; k < n; k++) {
                for (let b = 0; b < a.BYTES_PER_ELEMENT; b++) scratch.setUint8(b, bin.charCodeAt(o++))
                a[idx[k]] = a instanceof Float64Array ? scratch.getFloat64(0, true) : a instanceof Float32Array ? scratch.getFloat32(0, true) : scratch.getUint8(0)
            }
        }
        return state
    }

    /** The state of this lattice undamaged. */
    private _freshState(): DamageState {
        const l = this.lattice
        return {
            fingerprint: this.fingerprint, positions: Float64Array.from(l.restPos), restLength: Float64Array.from(this._origLength),
            plasticStrain: new Float32Array(this.numEdges), edgeActive: new Uint8Array(this.numEdges).fill(1),
            restVolume6: Float64Array.from(this._origVolume6), hardeningCompression: new Float64Array(this.numEdges).fill(1),
            hardeningTension: new Float64Array(this.numEdges).fill(1), crush: new Float32Array(this.numNodes),
            compressionTensor: new Float32Array(6 * this.numNodes), tetCompacted: new Uint8Array(this.numTets), brokenEdges: 0,
        }
    }

    /**
     * Repairs the damage within `radius` (m) of `center` (the car's frame), by `amount` (1: as new, 0.5: halfway
     * back): the nodes there move back toward their rest positions, and the edges and tets all inside lose their
     * plastic change (rest lengths and volumes, hardened yields, crease strain; tears mend at amount 1). The edges and
     * tets across the region's border take the new shape as their rest, so the seam carries no strain (woken, nothing
     * springs back). The lattice sleeps after. Returns the number of nodes moved.
     */
    repairRegion(center: XYZ, radius: number, amount = 1): number {
        const a = Math.min(1, Math.max(0, amount))
        const N = this.numNodes, X = this.lattice.restPos, p = this.positions, r2 = radius * radius
        const inside = new Uint8Array(N)
        let n = 0
        for (let i = 0; i < N; i++) {
            const dx = X[3 * i] - center.x, dy = X[3 * i + 1] - center.y, dz = X[3 * i + 2] - center.z
            if (dx * dx + dy * dy + dz * dz > r2) continue
            inside[i] = 1
            n++
            for (let k = 0; k < 3; k++) p[3 * i + k] += (X[3 * i + k] - p[3 * i + k]) * a
            this.crush[i] *= 1 - a
            for (let k = 0; k < 6; k++) this.compressionTensor[6 * i + k] *= 1 - a
        }
        if (!n || a === 0) return 0
        this._prev.set(p)
        const ed = this.lattice.edges, yc = this.lattice.edgeYieldCompression, yt = this.lattice.edgeYieldTension
        for (let e = 0; e < this.numEdges; e++) {
            const i = ed[2 * e], j = ed[2 * e + 1], k = inside[i] + inside[j]
            if (k === 2) {
                this.restLength[e] += (this._origLength[e] - this.restLength[e]) * a
                this.plasticStrain[e] *= 1 - a
                this._yieldC[e] += (yc[e] - this._yieldC[e]) * a
                this._yieldT[e] += (yt[e] - this._yieldT[e]) * a
                if (a === 1 && !this.edgeActive[e]) { this.edgeActive[e] = 1; this.brokenEdges-- }
            } else if (k === 1 && this.edgeActive[e]) {
                const dx = p[3 * i] - p[3 * j], dy = p[3 * i + 1] - p[3 * j + 1], dz = p[3 * i + 2] - p[3 * j + 2]
                this.restLength[e] = Math.sqrt(dx * dx + dy * dy + dz * dz)
            }
        }
        const tt = this.lattice.tets
        for (let t = 0; t < this.numTets; t++) {
            const i0 = tt[4 * t], i1 = tt[4 * t + 1], i2 = tt[4 * t + 2], i3 = tt[4 * t + 3]
            const k = inside[i0] + inside[i1] + inside[i2] + inside[i3]
            if (k === 4) {
                this.restVolume6[t] += (this._origVolume6[t] - this.restVolume6[t]) * a
                if (a === 1) this._tetCompacted[t] = 0
            } else if (k > 0) this.restVolume6[t] = tetVolume6(p, i0, i1, i2, i3)
        }
        this.sleep()
        return n
    }

    /** Marks the nodes within `radius` of `point` (all if point is null) active and wakes the lattice. */
    activate(point: XYZ | null, radius: number) {
        const p = this.positions, act = this.nodeActive, r2 = radius * radius
        for (let i = 0; i < this.numNodes; i++) {
            if (act[i]) continue
            if (point && (p[3 * i] - point.x) ** 2 + (p[3 * i + 1] - point.y) ** 2 + (p[3 * i + 2] - point.z) ** 2 > r2) continue
            act[i] = 1
            this._invMass[i] = this._invMassFull[i]
            this.velocities[3 * i] = this.velocities[3 * i + 1] = this.velocities[3 * i + 2] = 0
            this._regionDirty = true
        }
        this._asleep = false
        this._quietSteps = 0
    }

    /** Number of nodes in the current active window. */
    get numActiveNodes() { if (this._regionDirty) this._rebuildRegion(); return this._activeNodes.length }

    private _rebuildRegion() {
        const act = this.nodeActive, ed = this.lattice.edges, tt = this.lattice.tets, ea = this.edgeActive
        const nodes: number[] = [], edges: number[] = [], tets: number[] = [], hard: number[] = []
        let m = 0
        for (let i = 0; i < this.numNodes; i++) if (act[i]) { nodes.push(i); m += this.lattice.nodeMass[i]; if (this.lattice.hardpoint[i]) hard.push(i) }
        for (let e = 0; e < this.numEdges; e++) if (ea[e] && (act[ed[2 * e]] || act[ed[2 * e + 1]])) edges.push(e)
        for (let t = 0; t < this.numTets; t++) if (act[tt[4 * t]] || act[tt[4 * t + 1]] || act[tt[4 * t + 2]] || act[tt[4 * t + 3]]) tets.push(t)
        this._activeNodes = Uint32Array.from(nodes)
        this._activeEdges = Uint32Array.from(edges)
        this._activeTets = Uint32Array.from(tets)
        this._activeHardpoints = Uint32Array.from(hard)
        this._activeMass = m
        this._regionDirty = false
    }

    /**
     * An obstacle the car's body is pressed into, where it really is: the contact of a crush. The body's collider does
     * not touch it (the adapter turns that contact off); the lattice does. Call it every step, before {@link step},
     * with the obstacle's shape in the car's frame now (`shape`) and at the start of the step just simulated (`from`):
     * over the substeps it moves from one to the other, so the car's motion into it during the step is swept through
     * the lattice. Every substep, the nodes inside it are projected out to its surface, with Coulomb friction
     * (`friction`, default 0) against sliding along it, and the momentum this gives them is summed with its moment
     * ({@link obstacleReaction}): the adapter applies that impulse to the body (and its opposite to a moving obstacle),
     * so the structure's own resistance (the edges, their yield and hardening, the compression limits and the
     * hardpoints) decelerates the car through its crush. Without friction a pole slid between the nodes (a node ahead
     * of it slips around the cylinder and the edge across closes again behind it) and passed through the shell.
     *
     * `crushing`: the hit is in progress, so the plastic window stays open and the lattice stays awake. Off (the crush
     * has ended, the obstacle rests against the dented body): it keeps the nodes out of the obstacle and its elastic
     * push is still summed (the rebound), but the lattice may settle and sleep, and a sleeping lattice wakes when the
     * obstacle is pressed into one of its nodes. The obstacle stays until {@link releaseObstacle}.
     * The nodes it reaches this step (and those just ahead of it) are activated.
     */
    pressObstacle(key: number, shape: IntruderShape, o: {from?: IntruderShape, crushing?: boolean, friction?: number} = {}) {
        const from = o.from ?? shape, crushing = o.crushing ?? true, friction = o.friction ?? 0
        let ob = this._obstacles.get(key)
        if (!ob) {
            ob = {from, to: shape, crushing, friction, jx: 0, jy: 0, jz: 0, nx: 0, ny: 0, nz: 0, nmx: 0, nmy: 0, nmz: 0, mx: 0, my: 0, mz: 0, px: 0, py: 0, pz: 0, dx: 0, dy: 0, dz: 0, w: 0, pushes: 0, maxDisp: 0, hardpoint: false, hardDist: Infinity, sleepDepth: null}
            this._obstacles.set(key, ob)
        }
        ob.from = from; ob.to = shape; ob.crushing = crushing; ob.friction = friction
        // a resting obstacle wakes a sleeping lattice only when pressed into it (step); a crushing one activates what it
        // can reach in this step and the next
        if (!crushing && this._asleep) return
        const ahead = crushing ? 2 * shapeTravel(from, shape) + OBSTACLE_AHEAD : OBSTACLE_WAKE_DEPTH
        this._activateNear(shape, ahead, crushing ? 0.75 : 0)
    }

    /** Removes a pressed obstacle ({@link pressObstacle}). */
    releaseObstacle(key: number) { this._obstacles.delete(key) }

    /** Whether an obstacle is pressed with this key. */
    hasObstacle(key: number) { return this._obstacles.has(key) }

    /** What a pressed obstacle did in the last step (zero when nothing was pushed or the lattice slept), or null if no
     * obstacle has this key. */
    obstacleReaction(key: number): ObstacleReaction | null {
        const ob = this._obstacles.get(key)
        if (!ob) return null
        const w = ob.w || 1
        return {impulse: {x: ob.jx, y: ob.jy, z: ob.jz}, normalImpulse: {x: ob.nx, y: ob.ny, z: ob.nz}, normalMoment: {x: ob.nmx, y: ob.nmy, z: ob.nmz}, moment: {x: ob.mx, y: ob.my, z: ob.mz},
            point: {x: ob.px / w, y: ob.py / w, z: ob.pz / w}, displacement: {x: ob.dx / w, y: ob.dy / w, z: ob.dz / w},
            pushes: ob.pushes, maxDisplacement: ob.maxDisp, hardpoint: ob.hardpoint, hardpointDistance: ob.hardDist}
    }

    /**
     * Activates the region around the nodes within `ahead` of a shape (none: nothing), as wide as the activation radius
     * or the patch's extent plus `margin`, whichever is larger. Already active nodes stay as they are.
     */
    private _activateNear(shape: IntruderShape, ahead: number, margin: number) {
        const p = this.positions, tmp: Vec3 = [0, 0, 0]
        let cx = 0, cy = 0, cz = 0, n = 0, inactive = 0
        for (let i = 0; i < this.numNodes; i++) {
            if (shapeDistance(shape, p[3 * i], p[3 * i + 1], p[3 * i + 2], tmp) >= ahead) continue
            cx += p[3 * i]; cy += p[3 * i + 1]; cz += p[3 * i + 2]; n++
            if (!this.nodeActive[i]) inactive++
        }
        if (!inactive) return
        const c = {x: cx / n, y: cy / n, z: cz / n}
        let ext = 0
        for (let i = 0; i < this.numNodes; i++) {
            if (shapeDistance(shape, p[3 * i], p[3 * i + 1], p[3 * i + 2], tmp) < ahead) ext = Math.max(ext, Math.hypot(p[3 * i] - c.x, p[3 * i + 1] - c.y, p[3 * i + 2] - c.z))
        }
        this.activate(c, Math.max(this.options.activationRadius, ext + margin))
    }

    /**
     * One substep of the pressed obstacles, from `f0` to `f` (0..1] of the way through the step: each at its pose part
     * way from where it was to where it is, the nodes inside it projected out, then friction (Macklin et al. 2014,
     * "Unified Particle Physics for Real-Time Applications", 6.1): the node's slide along the surface in the substep,
     * relative to the obstacle, is removed while it is under friction x the push (static), else cut by that much
     * (kinetic). The pushes and their friction are summed as the obstacle's reaction.
     */
    private _solveObstacles(sdt: number, f0: number, f: number) {
        if (!this._obstacles.size) return
        const p = this.positions, q = this._prev, r = this.lattice.restPos, mass = this.lattice.nodeMass, hard = this.lattice.hardpoint
        const w = this._invMass, an = this._activeNodes, n: Vec3 = [0, 0, 0], m: Vec3 = [0, 0, 0], bb = this._bounds
        for (const ob of this._obstacles.values()) {
            const sh0 = lerpShape(ob.from, ob.to, f0), sh = lerpShape(ob.from, ob.to, f)
            // the nodes outside its bounds skip the shape test (most of the car, for a wall or a pole at the nose: the
            // test was the costliest part of a crush step)
            const bounded = shapeBounds(sh, bb)
            for (const i of an) {
                if (w[i] === 0) continue
                if (bounded && !mayBeInsideOnFloor(bb, p[3 * i], p[3 * i + 1], p[3 * i + 2], this.floor)) continue
                if (!insideOnFloor(sh, p[3 * i], p[3 * i + 1], p[3 * i + 2], this.floor, n)) continue
                const depth = shapeExit(sh, p[3 * i], p[3 * i + 1], p[3 * i + 2], this.floor, n)
                let ux = depth * n[0], uy = depth * n[1], uz = depth * n[2]
                if (ob.friction > 0) {
                    // the slide relative to the obstacle's surface, after the push
                    shapeMotion(sh0, sh, q[3 * i], q[3 * i + 1], q[3 * i + 2], m)
                    let tx = p[3 * i] + ux - q[3 * i] - m[0], ty = p[3 * i + 1] + uy - q[3 * i + 1] - m[1], tz = p[3 * i + 2] + uz - q[3 * i + 2] - m[2]
                    const tn = tx * n[0] + ty * n[1] + tz * n[2]
                    tx -= tn * n[0]; ty -= tn * n[1]; tz -= tn * n[2]
                    const tl = Math.hypot(tx, ty, tz), lim = ob.friction * depth
                    const cut = tl <= lim ? 1 : lim / tl
                    ux -= tx * cut; uy -= ty * cut; uz -= tz * cut
                }
                const x = p[3 * i] += ux, y = p[3 * i + 1] += uy, z = p[3 * i + 2] += uz
                // the push's impulse (XPBD: a correction u in a substep is a velocity change u / sdt) and its moment
                const k = mass[i] / sdt, jx = ux * k, jy = uy * k, jz = uz * k, jm = depth * k
                ob.jx += jx; ob.jy += jy; ob.jz += jz
                const nx = jm * n[0], ny = jm * n[1], nz = jm * n[2]
                ob.nx += nx; ob.ny += ny; ob.nz += nz
                ob.mx += y * jz - z * jy; ob.my += z * jx - x * jz; ob.mz += x * jy - y * jx
                ob.nmx += y * nz - z * ny; ob.nmy += z * nx - x * nz; ob.nmz += x * ny - y * nx
                const ex = x - r[3 * i], ey = y - r[3 * i + 1], ez = z - r[3 * i + 2]
                ob.px += x * jm; ob.py += y * jm; ob.pz += z * jm
                ob.dx += ex * jm; ob.dy += ey * jm; ob.dz += ez * jm; ob.w += jm
                ob.pushes++
                ob.maxDisp = Math.max(ob.maxDisp, Math.hypot(ex, ey, ez))
                if (hard[i]) ob.hardpoint = true
            }
        }
    }

    /** The distance from a shape to the nearest hardpoint or rigid block (m, negative inside; Infinity without
     * either). A block counts by the points on its faces (see _blockPoints): it does not move in the body's frame. */
    private _hardpointDistance(shape: IntruderShape) {
        const p = this.positions, tmp: Vec3 = [0, 0, 0], bp = this._blockPoints
        let d = Infinity
        for (const i of this._hardpointIds) d = Math.min(d, shapeDistance(shape, p[3 * i], p[3 * i + 1], p[3 * i + 2], tmp))
        for (let k = 0; k < bp.length; k += 3) d = Math.min(d, shapeDistance(shape, bp[k], bp[k + 1], bp[k + 2], tmp))
        return d
    }

    /** Rigid blocks: the nodes outside them at rest are pushed out through the nearest face (the block is rigid and
     * part of the body: no impulse is counted, the force is internal). See {@link RigidBlock}. */
    private _solveBlocks() {
        if (!this._blocks.length) return
        const p = this.positions, w = this._invMass, an = this._activeNodes, free = this._blockFree, n: Vec3 = [0, 0, 0], bb = this._bounds
        for (const sh of this._blocks) {
            shapeBounds(sh, bb)
            for (const i of an) {
                if (w[i] === 0 || !free[i]) continue
                const x = p[3 * i], y = p[3 * i + 1], z = p[3 * i + 2]
                if (outsideBounds(bb, x, y, z)) continue
                const d = shapeDistance(sh, x, y, z, n)
                if (d >= 0) continue
                p[3 * i] = x - d * n[0]; p[3 * i + 1] = y - d * n[1]; p[3 * i + 2] = z - d * n[2]
            }
        }
    }

    /**
     * Wakes the region around a pressed obstacle that is pressed into a node: deeper than the wake depth, and than the node
     * was inside it when the lattice fell asleep (a node the lattice's own constraints hold inside it, a hardpoint pinned to
     * the rigid frame, was pushed out and pulled back every substep: it woke the lattice each time it fell asleep, a side
     * hit's block resting against the sill never let it sleep). False if none.
     */
    private _wakeByObstacles() {
        const p = this.positions, tmp: Vec3 = [0, 0, 0]
        let woke = false
        const bb = this._bounds
        for (const ob of this._obstacles.values()) {
            const base = ob.sleepDepth
            // pressed means inside: a node outside the shape's bounds is not (an asleep car resting against a wall ran
            // the shape test for all its nodes every step)
            const bounded = shapeBounds(ob.to, bb)
            let pressed = false
            for (let i = 0; i < this.numNodes && !pressed; i++) {
                if (bounded && outsideBounds(bb, p[3 * i], p[3 * i + 1], p[3 * i + 2])) continue
                const d = shapeDistance(ob.to, p[3 * i], p[3 * i + 1], p[3 * i + 2], tmp)
                if (d < -OBSTACLE_WAKE_DEPTH && d < (base ? base[i] : 0) - OBSTACLE_WAKE_DEPTH) pressed = true
            }
            if (!pressed) continue
            this._activateNear(ob.to, OBSTACLE_WAKE_DEPTH, 0)
            woke = true
        }
        // awake: the depths at sleep are stale
        if (woke) for (const ob of this._obstacles.values()) ob.sleepDepth = null
        return woke
    }

    /**
     * An intruder for an impact the body took rigidly (a light obstacle the hull's contact knocked away): the shape
     * imprint the velocity splat can't give. The obstacle's shape, in the car's frame, moves into the car along `dir`
     * (unit, the impulse direction) at `speed` (the closing speed of the contact). Every substep, nodes inside the shape
     * are projected out to its surface; the momentum this gives them is counted against the lattice's share of the
     * impulse (impactTransfer x |J|, less the deadband), and the intruder slows in proportion and stops when it is spent
     * or has travelled maxDisplacement. The obstacle is not where the intruder is (the hull's contact already moved the
     * two apart); a crush, where the body moves on into the obstacle, is {@link pressObstacle}.
     * Calls with the same `key` (the same obstacle) within one hit add their impulse to that intruder.
     * `spread`: the obstacle gives way and spreads its hit over many steps, each below the deadband (a guard rail on
     * load-limited joints): those impulses add up while they keep coming within MERGE_WINDOW of each other, and the
     * hit dents once their sum passes the deadband (a rigid obstacle's hit passes it in one step).
     * Returns false if the impulse is below the deadband.
     */
    addIntruder(shape: IntruderShape, impulseLocal: XYZ, speed: number, key = 0, spread = false): boolean {
        const o = this.options
        if (spread) {
            const b = this._spread.get(key)
            if (b && this._time - b.t < MERGE_WINDOW) impulseLocal = {x: impulseLocal.x + b.x, y: impulseLocal.y + b.y, z: impulseLocal.z + b.z}
        }
        const jm = Math.hypot(impulseLocal.x, impulseLocal.y, impulseLocal.z)
        const old = this._intruders.find(x => x.key === key && !x.done && x.age < MERGE_WINDOW)
        if (old) {
            const add = jm * o.impactTransfer
            old.remaining += add; old.total += add
            // keep the first contact's pose: the intruder's offset is measured from it (a moving obstacle's new pose
            // plus the offset would count its penetration twice)
            return true
        }
        const J = jm * o.impactTransfer - this.minImpulse
        if (spread) {
            if (!(J > 0)) { this._spread.set(key, {x: impulseLocal.x, y: impulseLocal.y, z: impulseLocal.z, t: this._time}); return false }
            this._spread.delete(key)
        }
        if (!(J > 0) || !(speed > 0)) return false
        const dir: Vec3 = [impulseLocal.x / jm, impulseLocal.y / jm, impulseLocal.z / jm]
        // the crush front moves at most maxSplatSpeed (as the splat's piston): faster, the material compacts within one
        // step, before the once-per-step plasticity sees it, and springs back (an 80 km/h wall hit kept less crush
        // than a 50 km/h one); the momentum is then delivered over more steps
        const v0 = Math.min(speed, o.maxSplatSpeed)
        // activate the nodes near the shape (within the activation radius of any node it can reach); an intruder that
        // reaches no node is not added (a stale one would swallow the next real hit from the same obstacle)
        const p = this.positions, tmp: Vec3 = [0, 0, 0], reach = this.maxDisplacement + 0.1
        // the nodes the shape passes over on its way in: inside it at some point of its travel along dir, sampled every
        // SWEEP_STEP (only where it ends, a small ball crossing both layers of the shell ended in its empty cavity,
        // reached no node, and was dropped)
        const samples = Math.ceil(reach / SWEEP_STEP)
        const reached = (i: number) => {
            for (let k = 0; k <= samples; k++) {
                const t = reach * k / samples
                if (shapeDistance(shape, p[3 * i] - dir[0] * t, p[3 * i + 1] - dir[1] * t, p[3 * i + 2] - dir[2] * t, tmp) < 0) return true
            }
            return false
        }
        const hit: number[] = []
        let cx = 0, cy = 0, cz = 0, ext = 0
        for (let i = 0; i < this.numNodes; i++) if (reached(i)) { hit.push(i); cx += p[3 * i]; cy += p[3 * i + 1]; cz += p[3 * i + 2] }
        const n = hit.length
        if (!n) return false
        this._intruders.push({key, shape, dir, speed: v0, speed0: v0, offset: 0, remaining: J, total: J, done: false, age: 0})
        const c = {x: cx / n, y: cy / n, z: cz / n}
        for (const i of hit) ext = Math.max(ext, Math.hypot(p[3 * i] - c.x, p[3 * i + 1] - c.y, p[3 * i + 2] - c.z))
        this.activate(c, Math.max(o.activationRadius, ext + 0.75))
        this._plasticTime = o.plasticWindow
        return true
    }

    /** Intruders still moving (the page can show the hit is still crushing). */
    get numIntruders() { return this._intruders.filter(x => !x.done).length }
    /** Pressed obstacles ({@link pressObstacle}). */
    get numObstacles() { return this._obstacles.size }

    /** Keeps the nodes above the floor (a contact without friction or bounce: the projection's velocity is lost in
     * postSolve, like a node stopped by the ground). */
    private _solveFloor() {
        const f = this.floor
        if (!f) return
        const p = this.positions, w = this._invMass, an = this._activeNodes, {x: nx, y: ny, z: nz} = f.normal
        for (const i of an) {
            if (w[i] === 0) continue
            const d = p[3 * i] * nx + p[3 * i + 1] * ny + p[3 * i + 2] * nz - f.offset
            if (d >= 0) continue
            p[3 * i] -= d * nx; p[3 * i + 1] -= d * ny; p[3 * i + 2] -= d * nz
        }
    }

    /** One substep of the intruders: advance, project the nodes inside out to the surface, count the momentum. */
    private _solveIntruders(sdt: number) {
        if (!this._intruders.length) return
        const p = this.positions, mass = this.lattice.nodeMass, w = this._invMass, an = this._activeNodes, n: Vec3 = [0, 0, 0]
        const dmax = this.maxDisplacement
        for (const it of this._intruders) {
            if (!it.done) it.offset += it.speed * sdt
            const ox = it.dir[0] * it.offset, oy = it.dir[1] * it.offset, oz = it.dir[2] * it.offset
            let consumed = 0
            // the floor in the shape's frame (the shape is offset by the intruder's travel)
            const fl = this.floor ? {normal: this.floor.normal, offset: this.floor.offset - (this.floor.normal.x * ox + this.floor.normal.y * oy + this.floor.normal.z * oz)} : null
            for (const i of an) {
                if (w[i] === 0) continue
                if (shapeDistance(it.shape, p[3 * i] - ox, p[3 * i + 1] - oy, p[3 * i + 2] - oz, n) >= 0) continue
                const d = -shapeExit(it.shape, p[3 * i] - ox, p[3 * i + 1] - oy, p[3 * i + 2] - oz, fl, n)
                const dx = -d * n[0], dy = -d * n[1], dz = -d * n[2]
                p[3 * i] += dx; p[3 * i + 1] += dy; p[3 * i + 2] += dz
                const along = dx * it.dir[0] + dy * it.dir[1] + dz * it.dir[2]
                if (along > 0) consumed += mass[i] * along / sdt
            }
            if (it.done) continue
            it.remaining -= consumed
            it.speed = it.speed0 * Math.max(0, it.remaining) / it.total
            if (it.remaining <= 0 || it.offset >= dmax || it.speed < 0.05) it.done = true
        }
    }

    /**
     * Gaussian velocity splat (a pole gives a small radius, a wall a large one): nodes within 3 radius of
     * `pointLocal` on the side the impulse comes from get dv_i = s J n w_i / sum_j(w_j m_j), w_i = exp(-d^2 / 2 r^2),
     * so the momentum injected is exactly s J. If that would move the patch faster than maxSplatSpeed, the patch is
     * set to that speed and the remaining momentum is delivered over the following steps. Returns false if the impulse
     * is below the gate.
     */
    applyImpact(pointLocal: XYZ, impulseLocal: XYZ, radius: number): boolean {
        return this.applyImpactPatch([pointLocal], [1], impulseLocal, radius)
    }

    /**
     * The same splat over a contact patch: node weights are the sum of Gaussians around several points (each scaled by
     * its point weight), and the deadband applies once to the whole impulse. Used for the obstacle's footprint on the
     * car (a wall meets the whole front face, a pole a narrow strip), which a rigid hull's 1-4 contact points don't
     * give.
     */
    applyImpactPatch(points: XYZ[], pointWeights: ArrayLike<number>, impulseLocal: XYZ, radius: number): boolean {
        const o = this.options
        const jm = Math.hypot(impulseLocal.x, impulseLocal.y, impulseLocal.z)
        const J = jm * o.impactTransfer - this.minImpulse
        if (!(J > 0) || !(radius > 0) || !points.length) return false
        const dir: Vec3 = [impulseLocal.x / jm, impulseLocal.y / jm, impulseLocal.z / jm]
        const pos = this.positions, nrm = this.lattice.normal, mass = this.lattice.nodeMass
        const ids: number[] = [], ws: number[] = []
        const r2 = 2 * radius * radius, cut2 = 9 * radius * radius
        let mw = 0
        // centre and extent of the patch, for the activation window
        let pw = 0, cx = 0, cy = 0, cz = 0
        for (let k = 0; k < points.length; k++) { const w = pointWeights[k]; pw += w; cx += points[k].x * w; cy += points[k].y * w; cz += points[k].z * w }
        if (!(pw > 0)) return false
        const centre = {x: cx / pw, y: cy / pw, z: cz / pw}
        let spread = 0
        for (const q of points) spread = Math.max(spread, Math.hypot(q.x - centre.x, q.y - centre.y, q.z - centre.z))
        for (let i = 0; i < this.numNodes; i++) {
            if (this.lattice.hardpoint[i]) continue // hardpoints belong to the rigid frame (Rapier's share)
            // impacted side only: full weight where the surface faces the impulse, fading out by dot(n, dir) = 0.5
            const facing = nrm[3 * i] * dir[0] + nrm[3 * i + 1] * dir[1] + nrm[3 * i + 2] * dir[2]
            const side = Math.min(1, Math.max(0, 1 - 2 * facing))
            if (side <= 0) continue
            let g = 0
            for (let k = 0; k < points.length; k++) {
                const dx = pos[3 * i] - points[k].x, dy = pos[3 * i + 1] - points[k].y, dz = pos[3 * i + 2] - points[k].z
                const d2 = dx * dx + dy * dy + dz * dz
                if (d2 <= cut2) g += pointWeights[k] / pw * Math.exp(-d2 / r2)
            }
            // a single point keeps the plain Gaussian (weight 1 at the centre); a patch is normalised by its densest node
            const w = g * side
            if (w < 1e-4 / points.length) continue
            ids.push(i); ws.push(w); mw += w * mass[i]
        }
        if (!ids.length) return false
        if (points.length > 1) {
            const top = Math.max(...ws)
            for (let k = 0; k < ws.length; k++) ws[k] /= top
            mw /= top
        }
        const imp: PendingImpact = {nodes: Uint32Array.from(ids), weights: Float32Array.from(ws), dir, remaining: J, speed: o.maxSplatSpeed}
        this.activate(centre, Math.max(o.activationRadius, 3 * radius + 0.5 + spread))
        this._plasticTime = o.plasticWindow
        const u = J / mw
        if (u <= o.maxSplatSpeed) {
            const v = this.velocities
            for (let k = 0; k < ids.length; k++) {
                const i = ids[k]
                const dv = u * ws[k]
                v[3 * i] += dv * dir[0]; v[3 * i + 1] += dv * dir[1]; v[3 * i + 2] += dv * dir[2]
            }
        } else {
            this._pending.push(imp)
            this._deliverPending()
        }
        return true
    }

    /** Piston top-up: brings each struck node's speed along the impact direction up to speed * w_i while momentum lasts.
     * Compacted material is still pushed (an intruder drives the crushed stack into the next layer); the stiff volume
     * floor keeps it from inverting. (Skipping compacted nodes was tried: pole dents then stopped at 17 cm from 12 to
     * 30 m/s.) */
    private _deliverPending() {
        const v = this.velocities, mass = this.lattice.nodeMass
        for (let k = this._pending.length - 1; k >= 0; k--) {
            const p = this._pending[k], d = p.dir
            let need = 0
            for (let j = 0; j < p.nodes.length; j++) {
                const i = p.nodes[j]
                const vn = v[3 * i] * d[0] + v[3 * i + 1] * d[1] + v[3 * i + 2] * d[2]
                need += mass[i] * Math.max(0, p.speed * p.weights[j] - vn)
            }
            if (need > 0) {
                const f = Math.min(1, p.remaining / need)
                for (let j = 0; j < p.nodes.length; j++) {
                    const i = p.nodes[j]
                    const vn = v[3 * i] * d[0] + v[3 * i + 1] * d[1] + v[3 * i + 2] * d[2]
                    const dv = Math.max(0, p.speed * p.weights[j] - vn) * f
                    v[3 * i] += dv * d[0]; v[3 * i + 1] += dv * d[1]; v[3 * i + 2] += dv * d[2]
                }
                p.remaining -= need * f
            }
            if (p.remaining <= 1e-6 * this._totalMass) this._pending.splice(k, 1)
        }
    }

    /** Advances one physics step (substeps inside). Returns false when asleep (no work done). */
    step(dt: number): boolean {
        this._time += dt
        for (const ob of this._obstacles.values()) {
            ob.jx = ob.jy = ob.jz = ob.nx = ob.ny = ob.nz = ob.nmx = ob.nmy = ob.nmz = ob.mx = ob.my = ob.mz = ob.px = ob.py = ob.pz = ob.dx = ob.dy = ob.dz = ob.w = 0
            ob.pushes = 0; ob.maxDisp = 0; ob.hardpoint = false
            ob.hardDist = this._hardpointDistance(extrapolateShape(ob.from, ob.to))
        }
        // asleep: no work, unless a pressed obstacle has moved into a node
        if (this._asleep && !(this._obstacles.size && this._wakeByObstacles())) return false
        const o = this.options
        if (this._regionDirty) this._rebuildRegion()
        if (this._pending.length) { this._deliverPending(); this._plasticTime = o.plasticWindow }
        // a moving intruder or a crushing obstacle keeps the plastic window open; finished intruders are dropped (the
        // shape then springs back elastically onto its plastic rest state)
        for (const it of this._intruders) it.age += dt
        let crushing = false
        for (const ob of this._obstacles.values()) if (ob.crushing) crushing = true
        if (this._intruders.some(x => !x.done) || crushing) this._plasticTime = o.plasticWindow
        if (this._intruders.length && this._intruders.every(x => x.done)) this._intruders.length = 0
        const substeps = crushing ? o.crushSubsteps : o.substeps, sdt = dt / substeps
        for (let s = 0; s < substeps; s++) {
            this._preSolve(sdt)
            this._solveEdges(sdt)
            this._solveVolumes(sdt)
            this._solveIntruders(sdt)
            this._solveObstacles(sdt, s / substeps, (s + 1) / substeps)
            this._solveBlocks()
            this._solveFloor()
            this._solvePins(sdt)
            this._solveBackstop()
            this._postSolve(sdt)
        }
        const settling = this._plasticTime <= 0 && !this._pending.length && !this._intruders.length
        const v = this.velocities, keep = 1 - (settling ? o.settleDamping : o.damping), an = this._activeNodes
        for (const n of an) { const i = 3 * n; v[i] *= keep; v[i + 1] *= keep; v[i + 2] *= keep }
        if (this._plasticTime > 0) { this._plasticity(); this._plasticTime -= dt }
        this.stepsSimulated++

        let ke = 0
        const mass = this.lattice.nodeMass
        for (const i of an) { ke += mass[i] * (v[3 * i] * v[3 * i] + v[3 * i + 1] * v[3 * i + 1] + v[3 * i + 2] * v[3 * i + 2]) }
        this.kineticEnergy = ke *= 0.5
        if (ke < 0.5 * this._activeMass * o.sleepVelocity * o.sleepVelocity && !this._pending.length && !this._intruders.length && !crushing) {
            if (++this._quietSteps >= o.sleepSteps) this.sleep()
        } else this._quietSteps = 0
        return true
    }

    // TMP 10-softBodies.html preSolve (no gravity: the lattice lives in the car's frame) and postSolve
    private _preSolve(sdt: number) {
        const p = this.positions, q = this._prev, v = this.velocities, an = this._activeNodes
        for (const n of an) {
            const i = 3 * n
            q[i] = p[i]; p[i] += v[i] * sdt
            q[i + 1] = p[i + 1]; p[i + 1] += v[i + 1] * sdt
            q[i + 2] = p[i + 2]; p[i + 2] += v[i + 2] * sdt
        }
    }

    private _postSolve(sdt: number) {
        const p = this.positions, q = this._prev, v = this.velocities, inv = 1 / sdt, an = this._activeNodes
        for (const n of an) {
            const i = 3 * n
            v[i] = (p[i] - q[i]) * inv; v[i + 1] = (p[i + 1] - q[i + 1]) * inv; v[i + 2] = (p[i + 2] - q[i + 2]) * inv
        }
    }

    // TMP solveEdges with per-edge compliance and plastic rest length. Fixed sweep order: alternating the sweep
    // direction between substeps (symmetric Gauss-Seidel) was measured to blow up this over-constrained lattice
    // (kinetic energy 0.17 J -> 1e7 J within 5 steps after a 0.5 m/s nudge, compliance 0 to 1e-6).
    private _solveEdges(sdt: number) {
        const p = this.positions, w = this._invMass, ed = this.lattice.edges, rest = this.restLength
        // (broken edges leave the active list at the next region rebuild; they only break in the plastic pass)
        const comp = this._edgeCompliance, idt2 = 1 / (sdt * sdt), list = this._activeEdges
        for (const e of list) {
            const ia = ed[2 * e], ib = ed[2 * e + 1], a = 3 * ia, b = 3 * ib
            const wa = w[ia], wb = w[ib]
            const dx = p[a] - p[b], dy = p[a + 1] - p[b + 1], dz = p[a + 2] - p[b + 2]
            const len = Math.sqrt(dx * dx + dy * dy + dz * dz)
            if (len < 1e-9) continue
            const sc = -(len - rest[e]) / (wa + wb + comp[e] * idt2) / len
            p[a] += dx * sc * wa; p[a + 1] += dy * sc * wa; p[a + 2] += dz * sc * wa
            p[b] -= dx * sc * wb; p[b + 1] -= dy * sc * wb; p[b + 2] -= dz * sc * wb
        }
    }

    // Signed tet volume constraint C = 6V - 6V0 with the gradients of 6V (Jolt / TMP-consistent form; no abs(), so an
    // inverted tet is pushed back to positive orientation; Jolt's abs() lets crushed tets settle mirrored)
    // Below the volume floor the constraint switches to a stiff (compliance 0) one-sided floor constraint: the soft
    // bilateral part carries volume plasticity without locking, the floor part does the anti-inversion.
    private _solveVolumes(sdt: number) {
        const p = this.positions, w = this._invMass, tt = this.lattice.tets, rest = this.restVolume6, ov = this._origVolume6
        const alpha = this.options.volumeCompliance / (sdt * sdt), list = this._activeTets, floor = this.options.volumeFloor
        for (const t of list) {
            const n0 = tt[4 * t], n1 = tt[4 * t + 1], n2 = tt[4 * t + 2], n3 = tt[4 * t + 3]
            const i0 = 3 * n0, i1 = 3 * n1, i2 = 3 * n2, i3 = 3 * n3
            const x0 = p[i0], y0 = p[i0 + 1], z0 = p[i0 + 2]
            const ax = p[i1] - x0, ay = p[i1 + 1] - y0, az = p[i1 + 2] - z0
            const bx = p[i2] - x0, by = p[i2 + 1] - y0, bz = p[i2 + 2] - z0
            const cx = p[i3] - x0, cy = p[i3 + 1] - y0, cz = p[i3 + 2] - z0
            const g1x = by * cz - bz * cy, g1y = bz * cx - bx * cz, g1z = bx * cy - by * cx
            const g2x = cy * az - cz * ay, g2y = cz * ax - cx * az, g2z = cx * ay - cy * ax
            const g3x = ay * bz - az * by, g3y = az * bx - ax * bz, g3z = ax * by - ay * bx
            const g0x = -(g1x + g2x + g3x), g0y = -(g1y + g2y + g3y), g0z = -(g1z + g2z + g3z)
            const w0 = w[n0], w1 = w[n1], w2 = w[n2], w3 = w[n3]
            const den = w0 * (g0x * g0x + g0y * g0y + g0z * g0z) + w1 * (g1x * g1x + g1y * g1y + g1z * g1z) +
                w2 * (g2x * g2x + g2y * g2y + g2z * g2z) + w3 * (g3x * g3x + g3y * g3y + g3z * g3z) + alpha
            const V6 = ax * g1x + ay * g1y + az * g1z, fl = floor * ov[t]
            // a tet collapsed to a line has zero gradients: skip it (the floor branch divides by den without compliance)
            if (den - alpha < 1e-20) continue
            const s = V6 < fl ? -(V6 - fl) / (den - alpha) : -(V6 - rest[t]) / den
            p[i0] += s * w0 * g0x; p[i0 + 1] += s * w0 * g0y; p[i0 + 2] += s * w0 * g0z
            p[i1] += s * w1 * g1x; p[i1 + 1] += s * w1 * g1y; p[i1 + 2] += s * w1 * g1z
            p[i2] += s * w2 * g2x; p[i2 + 1] += s * w2 * g2y; p[i2 + 2] += s * w2 * g2z
            p[i3] += s * w3 * g3x; p[i3 + 1] += s * w3 * g3y; p[i3 + 2] += s * w3 * g3z
        }
    }

    /** Hardpoints: XPBD attachment of the node to its rest position (C = |x - X|), soft by pinCompliance. */
    private _solvePins(sdt: number) {
        const p = this.positions, r = this.lattice.restPos, w = this._invMass, ids = this._activeHardpoints
        const alpha = this.options.pinCompliance / (sdt * sdt)
        for (const i of ids) {
            const f = w[i] / (w[i] + alpha)
            p[3 * i] -= (p[3 * i] - r[3 * i]) * f
            p[3 * i + 1] -= (p[3 * i + 1] - r[3 * i + 1]) * f
            p[3 * i + 2] -= (p[3 * i + 2] - r[3 * i + 2]) * f
        }
    }

    /** Max-displacement backstop (Jolt skin constraint with the rest pose as the skin). */
    private _solveBackstop() {
        const p = this.positions, r = this.lattice.restPos, dmax = this.maxDisplacement, d2max = dmax * dmax
        const an = this._activeNodes
        for (const i of an) {
            const dx = p[3 * i] - r[3 * i], dy = p[3 * i + 1] - r[3 * i + 1], dz = p[3 * i + 2] - r[3 * i + 2]
            const d2 = dx * dx + dy * dy + dz * dz
            if (d2 <= d2max) continue
            const f = dmax / Math.sqrt(d2)
            p[3 * i] = r[3 * i] + dx * f; p[3 * i + 1] = r[3 * i + 1] + dy * f; p[3 * i + 2] = r[3 * i + 2] + dz * f
        }
    }

    /**
     * Return mapping on edge rest lengths and tet rest volumes, once per step on end-of-step strain
     * (per substep the force under one impact was noisy and not monotonic in the substep count: 9.4, 24.6 and 13.2 kN
     * at 4, 8 and 16 substeps, so a yield based on it would depend on the substeps).
     */
    private _plasticity() {
        const o = this.options, p = this.positions, v = this.velocities, w = this._invMass
        const ed = this.lattice.edges, ez = this.lattice.edgeZone, zones = this.lattice.zones
        const rest = this.restLength, orig = this._origLength, yc = this._yieldC, yt = this._yieldT, act = this.edgeActive
        const crush = this.crush, ct = this.compressionTensor, flow = o.yieldFlow, ydamp = o.yieldDamping
        // 1. tet rest volumes; tets at the volume floor (or inverted) are "compacted"
        const tt = this.lattice.tets, tz = this.lattice.tetZone, rv = this.restVolume6, ov = this._origVolume6
        const floor = o.volumeFloor, ceil = o.volumeCeiling, tl = this._activeTets, compacted = this._tetCompacted
        const nc = this._nodeCompacted, an = this._activeNodes, cLimit = floor * o.compactionRatio
        for (const i of an) nc[i] = 0
        for (const t of tl) {
            const V = tetVolume6(p, tt[4 * t], tt[4 * t + 1], tt[4 * t + 2], tt[4 * t + 3])
            compacted[t] = V <= cLimit * ov[t] ? 1 : 0
            if (compacted[t]) { nc[tt[4 * t]] = nc[tt[4 * t + 1]] = nc[tt[4 * t + 2]] = nc[tt[4 * t + 3]] = 1 }
            const V0 = rv[t], eps = (V - V0) / V0, y = zones[tz[t]].volumeYield
            const ae = Math.abs(eps)
            if (ae <= y) continue
            let V1 = V0 * (1 + (eps < 0 ? -1 : 1) * (ae - y) * flow)
            if (V1 < floor * ov[t]) V1 = floor * ov[t]
            else if (V1 > ceil * ov[t]) V1 = ceil * ov[t]
            if (Math.abs(V1 - V0) > 1e-6 * ov[t]) { rv[t] = V1; this.volumeYieldEvents++ }
        }
        // 2. edge rest lengths. An edge of a compacted tet does not yield: the folds have bottomed out, and its rest
        // length is what pulls an inverted tet back. Without this, edges (floor 0.35 L each, so 4 % volume) kept
        // accepting compression past the 15 % volume floor and locked mirrored tets in (10 inverted after a 20 m/s
        // pole hit).
        const etStart = this._edgeTetStart, etIds = this._edgeTetIds
        const el = this._activeEdges
        for (const e of el) {
            if (!act[e]) continue
            const ia = ed[2 * e], ib = ed[2 * e + 1], a = 3 * ia, b = 3 * ib
            const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2]
            const len = Math.sqrt(dx * dx + dy * dy + dz * dz)
            const L0 = rest[e], eps = (len - L0) / L0, y = eps < 0 ? yc[e] : yt[e]
            const z = zones[ez[e]]
            if (o.breakable && len / orig[e] - 1 > z.breakStrain) { act[e] = 0; this.brokenEdges++; this._regionDirty = true; continue }
            const ae = Math.abs(eps)
            if (ae <= y) continue
            let locked = false
            for (let j = etStart[e]; j < etStart[e + 1]; j++) if (compacted[etIds[j]]) { locked = true; break }
            if (locked) continue
            const sign = eps < 0 ? -1 : 1
            const dEp = (ae - y) * flow
            let L1 = L0 * (1 + sign * dEp)
            const lo = z.compressionLimit * orig[e], hi = z.expansionLimit * orig[e]
            if (L1 < lo) L1 = lo
            else if (L1 > hi) L1 = hi
            const change = Math.abs(L1 - L0) / orig[e]
            if (change > 1e-6) {
                rest[e] = L1
                const hard = 1 + z.hardening * change // isotropic hardening
                yc[e] *= hard; yt[e] *= hard
                this.plasticStrain[e] += change
                this.yieldEvents++
                const kind = this.lattice.edgeKind[e]
                if (sign < 0 && (kind === EDGE_OUTER || kind === EDGE_INNER)) {
                    crush[ia] += change; crush[ib] += change
                    const il = 1 / (len || 1), ux = dx * il, uy = dy * il, uz = dz * il
                    for (let c = 6 * ia, side = 0; side < 2; side++, c = 6 * ib) {
                        ct[c] += change * ux * ux; ct[c + 1] += change * uy * uy; ct[c + 2] += change * uz * uz
                        ct[c + 3] += change * ux * uy; ct[c + 4] += change * ux * uz; ct[c + 5] += change * uy * uz
                    }
                }
            }
            // plastic dissipation: damp the relative velocity along the yielding edge (momentum conserving)
            if (len > 1e-9 && ydamp > 0) {
                const il = 1 / len, ux = dx * il, uy = dy * il, uz = dz * il
                const vr = (v[b] - v[a]) * ux + (v[b + 1] - v[a + 1]) * uy + (v[b + 2] - v[a + 2]) * uz
                const wa = w[ia], wb = w[ib], ws = wa + wb
                const dv = ws > 0 ? vr * ydamp / ws : 0
                v[a] += ux * dv * wa; v[a + 1] += uy * dv * wa; v[a + 2] += uz * dv * wa
                v[b] -= ux * dv * wb; v[b + 1] -= uy * dv * wb; v[b + 2] -= uz * dv * wb
            }
        }
    }

    // ---------------------------------------------------------------------------------------------------------------
    // Read-outs

    /** Node positions as a Float32Array (3 per node), e.g. for a node texture upload. */
    getPositions(out = new Float32Array(3 * this.numNodes)) {
        const p = this.positions
        for (let i = 0; i < p.length; i++) out[i] = p[i]
        return out
    }

    /** Displacement (m) of a named key point: length of the weighted mean node displacement from rest. */
    keyDisplacement(name: string): number {
        const kp = this.lattice.keyPoints.find(k => k.name === name)
        if (!kp) throw new Error(`DamageLattice: no key point '${name}'`)
        const p = this.positions, r = this.lattice.restPos
        let sx = 0, sy = 0, sz = 0, sw = 0
        for (let k = 0; k < kp.nodes.length; k++) {
            const i = kp.nodes[k], wt = kp.weights[k]
            sx += wt * (p[3 * i] - r[3 * i]); sy += wt * (p[3 * i + 1] - r[3 * i + 1]); sz += wt * (p[3 * i + 2] - r[3 * i + 2]); sw += wt
        }
        return Math.hypot(sx, sy, sz) / sw
    }

    keyDisplacements(): Record<string, number> {
        const out: Record<string, number> = {}
        for (const kp of this.lattice.keyPoints) out[kp.name] = this.keyDisplacement(kp.name)
        return out
    }

    /** Node displacement magnitude from rest. */
    displacement(i: number) {
        const p = this.positions, r = this.lattice.restPos
        return Math.hypot(p[3 * i] - r[3 * i], p[3 * i + 1] - r[3 * i + 1], p[3 * i + 2] - r[3 * i + 2])
    }

    /** Principal compression direction per node (unit vector, zero where nothing yielded in compression). */
    compressionDirections(out = new Float32Array(3 * this.numNodes)) {
        const ct = this.compressionTensor
        for (let i = 0; i < this.numNodes; i++) {
            const c = 6 * i
            if (ct[c] + ct[c + 1] + ct[c + 2] <= 0) { out[3 * i] = out[3 * i + 1] = out[3 * i + 2] = 0; continue }
            principalAxis(ct[c], ct[c + 1], ct[c + 2], ct[c + 3], ct[c + 4], ct[c + 5], out, 3 * i)
        }
        return out
    }

    /** Signed volume ratio V / V_original per tet into `out`; returns the count of tets with V <= 0. */
    volumeRatios(out = new Float32Array(this.numTets)) {
        const p = this.positions, tt = this.lattice.tets
        let inverted = 0
        for (let t = 0; t < this.numTets; t++) {
            out[t] = tetVolume6(p, tt[4 * t], tt[4 * t + 1], tt[4 * t + 2], tt[4 * t + 3]) / this._origVolume6[t]
            if (out[t] <= 0) inverted++
        }
        return inverted
    }

    // ---------------------------------------------------------------------------------------------------------------
    // Embedding

    /**
     * Binds external points (render-mesh vertices in the car's local frame, rest pose) to the lattice: each point
     * gets the tet that contains it, or the nearest one by largest negative barycentric (TMP computeSkinningInfo).
     * `pointGroups` restricts each point to tets of the same panel group.
     */
    bindPoints(points: ArrayLike<number>, pointGroups?: ArrayLike<number>): LatticeBinding {
        return new LatticeBinding(this, points, pointGroups)
    }

    /**
     * Per-node deformation gradient F_i by least squares over the node's lattice neighbours (Müller 2005 A_pq A_qq^-1,
     * Sumner 2007 embedded deformation), column-major, 9 floats per node. Smooth across tets, for normals.
     */
    nodeGradients(out = new Float32Array(9 * this.numNodes)) {
        const adj = this._adjacency()
        const p = this.positions, r = this.lattice.restPos
        for (let i = 0; i < this.numNodes; i++) {
            let a00 = 0, a01 = 0, a02 = 0, a10 = 0, a11 = 0, a12 = 0, a20 = 0, a21 = 0, a22 = 0 // A_pq = sum d D^T
            for (let k = adj.start[i]; k < adj.start[i + 1]; k++) {
                const j = adj.ids[k]
                const Dx = r[3 * j] - r[3 * i], Dy = r[3 * j + 1] - r[3 * i + 1], Dz = r[3 * j + 2] - r[3 * i + 2]
                const dx = p[3 * j] - p[3 * i], dy = p[3 * j + 1] - p[3 * i + 1], dz = p[3 * j + 2] - p[3 * i + 2]
                a00 += dx * Dx; a01 += dx * Dy; a02 += dx * Dz
                a10 += dy * Dx; a11 += dy * Dy; a12 += dy * Dz
                a20 += dz * Dx; a21 += dz * Dy; a22 += dz * Dz
            }
            const q = adj.aqqInv, c = 9 * i
            // F = A_pq * A_qq^-1, both column-major (A_qq^-1 symmetric)
            for (let col = 0; col < 3; col++) {
                const q0 = q[c + 3 * col], q1 = q[c + 3 * col + 1], q2 = q[c + 3 * col + 2]
                out[c + 3 * col] = a00 * q0 + a01 * q1 + a02 * q2
                out[c + 3 * col + 1] = a10 * q0 + a11 * q1 + a12 * q2
                out[c + 3 * col + 2] = a20 * q0 + a21 * q1 + a22 * q2
            }
        }
        return out
    }

    private _adj?: {start: Uint32Array, ids: Uint32Array, aqqInv: Float64Array}

    private _adjacency() {
        if (this._adj) return this._adj
        const N = this.numNodes, ed = this.lattice.edges, kind = this.lattice.edgeKind, r = this.lattice.restPos
        const count = new Uint32Array(N + 1)
        for (let e = 0; e < this.numEdges; e++) if (kind[e] !== EDGE_BEAM) { count[ed[2 * e]]++; count[ed[2 * e + 1]]++ }
        const start = new Uint32Array(N + 1)
        for (let i = 0; i < N; i++) start[i + 1] = start[i] + count[i]
        const fill = start.slice(0, N), ids = new Uint32Array(start[N])
        for (let e = 0; e < this.numEdges; e++) if (kind[e] !== EDGE_BEAM) {
            const a = ed[2 * e], b = ed[2 * e + 1]
            ids[fill[a]++] = b; ids[fill[b]++] = a
        }
        const aqqInv = new Float64Array(9 * N), M = new Float64Array(9)
        for (let i = 0; i < N; i++) {
            M.fill(0)
            for (let k = start[i]; k < start[i + 1]; k++) {
                const j = ids[k], D = [r[3 * j] - r[3 * i], r[3 * j + 1] - r[3 * i + 1], r[3 * j + 2] - r[3 * i + 2]]
                for (let cc = 0; cc < 3; cc++) for (let rr = 0; rr < 3; rr++) M[3 * cc + rr] += D[rr] * D[cc]
            }
            mat3Inverse(M, aqqInv, 9 * i)
        }
        return this._adj = {start, ids, aqqInv}
    }
}

// ---------------------------------------------------------------------------------------------------------------------
// Binding of external points (render mesh) to the lattice

export class LatticeBinding {
    /** The lattice the points follow; see `retarget`. */
    lattice: DamageLattice
    readonly numPoints: number
    /** Rest positions of the bound points. */
    readonly restPoints: Float32Array
    /** Containing (or nearest) tet per point. */
    readonly tet: Int32Array
    /** Node ids and barycentric weights per point (4 each): GPU skinIndex / skinWeight. */
    readonly nodeIds: Uint32Array
    readonly weights: Float32Array
    /** Largest negative barycentric per point: 0 inside the tet, > 0 outside (extrapolated). */
    readonly outside: Float32Array

    constructor(lattice: DamageLattice, points: ArrayLike<number>, pointGroups?: ArrayLike<number>) {
        this.lattice = lattice
        const n = this.numPoints = points.length / 3
        this.restPoints = Float32Array.from(points)
        this.tet = new Int32Array(n).fill(-1)
        this.nodeIds = new Uint32Array(4 * n)
        this.weights = new Float32Array(4 * n)
        this.outside = new Float32Array(n).fill(Infinity)
        this._compute(pointGroups)
    }

    /** Ported from TMP 12-softBodySkinning.html computeSkinningInfo: hash the points, every tet queries its bounding
     * sphere (+ border) and keeps, per point, the tet with the smallest max(-barycentric). Points still unbound get a
     * second pass with a growing border, then a brute-force pass (TMP leaves them unbound). */
    private _compute(pointGroups?: ArrayLike<number>) {
        const L = this.lattice, lat = L.lattice, X = lat.restPos, tt = lat.tets, inv = L.tetRestInv
        const pts = this.restPoints, n = this.numPoints
        const minDist = this.outside
        const bestB = new Float64Array(3 * n)
        let spacing = 0
        for (let e = 0; e < lat.numEdges; e++) {
            if (lat.edgeKind[e] === EDGE_BEAM) continue
            const a = 3 * lat.edges[2 * e], b = 3 * lat.edges[2 * e + 1]
            spacing = Math.max(spacing, Math.hypot(X[a] - X[b], X[a + 1] - X[b + 1], X[a + 2] - X[b + 2]))
        }
        const hash = new SpatialHash(spacing, Math.max(1, n))
        hash.create(pts)
        const center = new Float64Array(3)
        const tryTet = (t: number, id: number) => {
            if (pointGroups && pointGroups[id] !== lat.tetGroup[t]) return
            const i3 = tt[4 * t + 3], c = 9 * t
            const px = pts[3 * id] - X[3 * i3], py = pts[3 * id + 1] - X[3 * i3 + 1], pz = pts[3 * id + 2] - X[3 * i3 + 2]
            const b0 = inv[c] * px + inv[c + 3] * py + inv[c + 6] * pz
            const b1 = inv[c + 1] * px + inv[c + 4] * py + inv[c + 7] * pz
            const b2 = inv[c + 2] * px + inv[c + 5] * py + inv[c + 8] * pz
            const b3 = 1 - b0 - b1 - b2
            const dist = Math.max(0, -b0, -b1, -b2, -b3)
            if (dist < minDist[id]) { minDist[id] = dist; this.tet[id] = t; bestB[3 * id] = b0; bestB[3 * id + 1] = b1; bestB[3 * id + 2] = b2 }
        }
        const pass = (border: number) => {
            for (let t = 0; t < lat.numTets; t++) {
                center.fill(0)
                for (let j = 0; j < 4; j++) for (let r = 0; r < 3; r++) center[r] += 0.25 * X[3 * tt[4 * t + j] + r]
                let rMax = 0
                for (let j = 0; j < 4; j++) {
                    const k = 3 * tt[4 * t + j]
                    rMax = Math.max(rMax, Math.hypot(center[0] - X[k], center[1] - X[k + 1], center[2] - X[k + 2]))
                }
                rMax += border
                hash.query(center, 0, rMax)
                for (let j = 0; j < hash.querySize; j++) {
                    const id = hash.queryIds[j]
                    if (minDist[id] <= 0) continue // already inside a tet
                    if ((pts[3 * id] - center[0]) ** 2 + (pts[3 * id + 1] - center[1]) ** 2 + (pts[3 * id + 2] - center[2]) ** 2 > rMax * rMax) continue
                    tryTet(t, id)
                }
            }
        }
        let border = 0.05
        pass(border)
        const unbound = () => { let c = 0; for (let i = 0; i < n; i++) if (this.tet[i] < 0) c++; return c }
        for (let k = 0; k < 3 && unbound() > 0; k++) { border *= 4; pass(border) }
        if (unbound() > 0) for (let id = 0; id < n; id++) if (this.tet[id] < 0) for (let t = 0; t < lat.numTets; t++) tryTet(t, id)
        for (let id = 0; id < n; id++) {
            const t = this.tet[id]
            if (t < 0) throw new Error(`LatticeBinding: point ${id} has no tet in its group`)
            const b0 = bestB[3 * id], b1 = bestB[3 * id + 1], b2 = bestB[3 * id + 2]
            const ws = [b0, b1, b2, 1 - b0 - b1 - b2]
            for (let k = 0; k < 4; k++) { this.nodeIds[4 * id + k] = tt[4 * t + k]; this.weights[4 * id + k] = ws[k] }
        }
        // points outside their tet: clamped (non-negative, renormalised) weights and a fixed offset from the clamped
        // point, instead of extrapolating the barycentrics. Extrapolated weights magnify the tet's deformation (parts
        // of a real model that stick out of the fitted lattice, like a grille or a radiator, shot out of a crushed
        // front as spikes). Points inside their tet are unchanged (offset 0, same weights).
        const rp = this.lattice.lattice.restPos
        this.offsets = new Float32Array(3 * n)
        for (let id = 0; id < n; id++) {
            const w = this.weights, o = 4 * id
            if (w[o] >= 0 && w[o + 1] >= 0 && w[o + 2] >= 0 && w[o + 3] >= 0) continue
            let sum = 0
            for (let k = 0; k < 4; k++) { w[o + k] = Math.max(0, w[o + k]); sum += w[o + k] }
            for (let k = 0; k < 4; k++) w[o + k] /= sum
            let x = 0, y = 0, z = 0
            for (let k = 0; k < 4; k++) { const nn = 3 * this.nodeIds[o + k]; x += w[o + k] * rp[nn]; y += w[o + k] * rp[nn + 1]; z += w[o + k] * rp[nn + 2] }
            this.offsets[3 * id] = pts[3 * id] - x; this.offsets[3 * id + 1] = pts[3 * id + 1] - y; this.offsets[3 * id + 2] = pts[3 * id + 2] - z
        }
    }

    /** Per point: rest position minus its (clamped) barycentric point; 0 inside the tet. */
    offsets!: Float32Array

    /**
     * Follow another lattice built from the same ShellLattice (a fresh, undamaged one): the binding (tets, weights)
     * depends only on the rest geometry, so it carries over without the bind search.
     */
    retarget(lattice: DamageLattice) {
        if (lattice.lattice !== this.lattice.lattice) throw new Error('LatticeBinding.retarget: a different lattice build')
        this.lattice = lattice
    }

    /** Deformed point positions: x = sum_k w_k x_k (TMP updateVisMesh), plus the point's offset (0 inside its tet). */
    deformPoints(out = new Float32Array(3 * this.numPoints)) {
        const p = this.lattice.positions, ids = this.nodeIds, w = this.weights
        for (let i = 0; i < this.numPoints; i++) {
            let x = 0, y = 0, z = 0
            for (let k = 0; k < 4; k++) {
                const n = 3 * ids[4 * i + k], wk = w[4 * i + k]
                x += wk * p[n]; y += wk * p[n + 1]; z += wk * p[n + 2]
            }
            const of = this.offsets
            out[3 * i] = x + of[3 * i]; out[3 * i + 1] = y + of[3 * i + 1]; out[3 * i + 2] = z + of[3 * i + 2]
        }
        return out
    }

    /**
     * Deformation gradient per point, column-major 3x3 (9 floats each).
     * mode 'tet': F = Ds Dm^-1 of the point's tet (exact for the linear embedding, constant per tet, faceted).
     * mode 'smooth': F = sum_k w_k F_k of the per-node least-squares gradients (Müller 2005's A_pq A_qq^-1; C0 across
     * tets, so normals don't facet).
     * `nodeGradients`: the lattice's per-node gradients if already computed for this state (shared by many bindings).
     */
    gradients(out = new Float32Array(9 * this.numPoints), mode: 'tet' | 'smooth' = 'tet', nodeGradients?: Float32Array) {
        const L = this.lattice
        if (mode === 'smooth') {
            const Fn = nodeGradients ?? L.nodeGradients(), ids = this.nodeIds, w = this.weights
            for (let i = 0; i < this.numPoints; i++) for (let c = 0; c < 9; c++) {
                let s = 0
                for (let k = 0; k < 4; k++) s += w[4 * i + k] * Fn[9 * ids[4 * i + k] + c]
                out[9 * i + c] = s
            }
            return out
        }
        const p = L.positions, tt = L.lattice.tets, inv = L.tetRestInv
        for (let i = 0; i < this.numPoints; i++) {
            const t = this.tet[i], c = 9 * t
            const n0 = 3 * tt[4 * t], n1 = 3 * tt[4 * t + 1], n2 = 3 * tt[4 * t + 2], n3 = 3 * tt[4 * t + 3]
            // Ds columns: x0 - x3, x1 - x3, x2 - x3
            const d00 = p[n0] - p[n3], d10 = p[n0 + 1] - p[n3 + 1], d20 = p[n0 + 2] - p[n3 + 2]
            const d01 = p[n1] - p[n3], d11 = p[n1 + 1] - p[n3 + 1], d21 = p[n1 + 2] - p[n3 + 2]
            const d02 = p[n2] - p[n3], d12 = p[n2 + 1] - p[n3 + 1], d22 = p[n2 + 2] - p[n3 + 2]
            for (let col = 0; col < 3; col++) {
                const m0 = inv[c + 3 * col], m1 = inv[c + 3 * col + 1], m2 = inv[c + 3 * col + 2]
                out[9 * i + 3 * col] = d00 * m0 + d01 * m1 + d02 * m2
                out[9 * i + 3 * col + 1] = d10 * m0 + d11 * m1 + d12 * m2
                out[9 * i + 3 * col + 2] = d20 * m0 + d21 * m1 + d22 * m2
            }
        }
        return out
    }

    /** Transforms rest normals by the cofactor of F (det(F) F^-T, columns f2 x f3, f3 x f1, f1 x f2) and normalises. */
    transformNormals(restNormals: ArrayLike<number>, out = new Float32Array(3 * this.numPoints), mode: 'tet' | 'smooth' = 'smooth', F = this.gradients(undefined, mode)) {
        for (let i = 0; i < this.numPoints; i++) {
            const c = 9 * i
            const f1x = F[c], f1y = F[c + 1], f1z = F[c + 2], f2x = F[c + 3], f2y = F[c + 4], f2z = F[c + 5], f3x = F[c + 6], f3y = F[c + 7], f3z = F[c + 8]
            const c1x = f2y * f3z - f2z * f3y, c1y = f2z * f3x - f2x * f3z, c1z = f2x * f3y - f2y * f3x
            const c2x = f3y * f1z - f3z * f1y, c2y = f3z * f1x - f3x * f1z, c2z = f3x * f1y - f3y * f1x
            const c3x = f1y * f2z - f1z * f2y, c3y = f1z * f2x - f1x * f2z, c3z = f1x * f2y - f1y * f2x
            const nx = restNormals[3 * i], ny = restNormals[3 * i + 1], nz = restNormals[3 * i + 2]
            const x = c1x * nx + c2x * ny + c3x * nz, y = c1y * nx + c2y * ny + c3y * nz, z = c1z * nx + c2z * ny + c3z * nz
            const l = Math.hypot(x, y, z) || 1
            out[3 * i] = x / l; out[3 * i + 1] = y / l; out[3 * i + 2] = z / l
        }
        return out
    }
}

/**
 * A lattice's build options moved by `at` (metres): its surface, beams and key points (a description's lattice, centred
 * under the middle of its body, onto a model whose origin is elsewhere). A copy; the same options for no move.
 */
export function movedLattice(l: ShellLatticeOptions, at: XYZ | null): ShellLatticeOptions {
    if (!at || at.x === 0 && at.y === 0 && at.z === 0) return {...l}
    const p = l.surface.positions, positions = new Float64Array(p.length)
    for (let i = 0; i + 2 < p.length; i += 3) {
        positions[i] = p[i] + at.x
        positions[i + 1] = p[i + 1] + at.y
        positions[i + 2] = p[i + 2] + at.z
    }
    const move = (v: Vec3): Vec3 => [v[0] + at.x, v[1] + at.y, v[2] + at.z]
    return {
        ...l,
        surface: {...l.surface, positions},
        beams: l.beams?.map(b => ({...b, a: move(b.a), b: move(b.b)})),
        keyPoints: l.keyPoints?.map(k => ({...k, point: move(k.point)})),
        blocks: l.blocks?.map(b => ({...b, center: {x: b.center.x + at.x, y: b.center.y + at.y, z: b.center.z + at.z}})),
    }
}

/**
 * The eigenvector of the largest eigenvalue of a symmetric 3x3 matrix [xx xy xz; xy yy yz; xz yz zz], written to
 * out[o..o+2] (unit length). The eigenvalue in closed form (Smith, "Eigenvalues of a symmetric 3 x 3 matrix", CACM
 * 4(4), 1961, as in Wikipedia's "Eigenvalue algorithm"), the eigenvector as the largest cross product of two rows of
 * A - lambda I (as Eigen's SelfAdjointEigenSolver::computeDirect). A power iteration from a fixed start returned zero
 * when the start was in the matrix's nullspace (a load along (1, -1, 0) from (1, 1, 1)). With the largest eigenvalue
 * repeated, any unit vector in its eigenspace. The sign: a non-negative dot with (1, 1, 1).
 */
export function principalAxis(xx: number, yy: number, zz: number, xy: number, xz: number, yz: number, out: Float32Array | number[], o = 0) {
    let x: number, y: number, z: number
    const p1 = xy * xy + xz * xz + yz * yz
    if (p1 <= 1e-30 * (xx * xx + yy * yy + zz * zz)) {
        // diagonal: the axis of the largest entry
        x = xx >= yy && xx >= zz ? 1 : 0; y = !x && yy >= zz ? 1 : 0; z = x || y ? 0 : 1
    } else {
        const q = (xx + yy + zz) / 3
        const p = Math.sqrt(((xx - q) ** 2 + (yy - q) ** 2 + (zz - q) ** 2 + 2 * p1) / 6)
        // det(B) / 2, B = (A - q I) / p
        const bx = (xx - q) / p, by = (yy - q) / p, bz = (zz - q) / p, bxy = xy / p, bxz = xz / p, byz = yz / p
        const r = Math.min(1, Math.max(-1, (bx * (by * bz - byz * byz) - bxy * (bxy * bz - byz * bxz) + bxz * (bxy * byz - by * bxz)) / 2))
        const lambda = q + 2 * p * Math.cos(Math.acos(r) / 3)
        // rows of A - lambda I; the largest cross product of two of them is along the eigenvector
        const a0 = xx - lambda, a1 = yy - lambda, a2 = zz - lambda
        const c01x = xy * yz - xz * a1, c01y = xz * xy - a0 * yz, c01z = a0 * a1 - xy * xy
        const c02x = xy * a2 - xz * yz, c02y = xz * xz - a0 * a2, c02z = a0 * yz - xy * xz
        const c12x = a1 * a2 - yz * yz, c12y = yz * xz - xy * a2, c12z = xy * yz - a1 * xz
        const n01 = c01x * c01x + c01y * c01y + c01z * c01z, n02 = c02x * c02x + c02y * c02y + c02z * c02z, n12 = c12x * c12x + c12y * c12y + c12z * c12z
        if (n01 >= n02 && n01 >= n12 && n01 > 0) {
            x = c01x; y = c01y; z = c01z
        } else if (n02 >= n12 && n02 > 0) {
            x = c02x; y = c02y; z = c02z
        } else if (n12 > 0) {
            x = c12x; y = c12y; z = c12z
        } else {
            // A - lambda I of rank 1 or 0 (the largest eigenvalue repeated): a vector across its largest row
            const rows = [[a0, xy, xz], [xy, a1, yz], [xz, yz, a2]]
            const row = rows.reduce((m, rw) => rw[0] ** 2 + rw[1] ** 2 + rw[2] ** 2 > m[0] ** 2 + m[1] ** 2 + m[2] ** 2 ? rw : m)
            if (row[0] ** 2 + row[1] ** 2 + row[2] ** 2 === 0) { x = 1; y = 0; z = 0 } else {
                // crossed with the axis least along it
                const ax = Math.abs(row[0]) <= Math.abs(row[1]) && Math.abs(row[0]) <= Math.abs(row[2]) ? [1, 0, 0] : Math.abs(row[1]) <= Math.abs(row[2]) ? [0, 1, 0] : [0, 0, 1]
                x = row[1] * ax[2] - row[2] * ax[1]; y = row[2] * ax[0] - row[0] * ax[2]; z = row[0] * ax[1] - row[1] * ax[0]
            }
        }
    }
    let l = Math.hypot(x, y, z)
    if (x + y + z < 0) l = -l
    out[o] = x / l; out[o + 1] = y / l; out[o + 2] = z / l
}
