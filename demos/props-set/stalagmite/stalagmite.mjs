/**
 * stalagmite (rocks-set.spec.md 1.8): speleothems from their growth laws.
 * - `stalagmite`: Dreybrodt & Romanov 2008 (Acta Carsologica 37/2-3): under constant drip a stalagmite grows into a
 *   cylinder of radius Req = sqrt(Vdrop / (pi alpha tau)) (their example 0.1 cm³, 1.3e-5 cm/s, 30 s: 9 cm) with a
 *   rounded top. The top's profile here integrates the film's mass balance: x'(l) = exp(-(2 / Req²) int x dl),
 *   y'(l) = -sqrt(1 - x'²) from the apex (my reading of their eqs. 8-15, which are images; it gives R = Req far down,
 *   their mass balance). Drip-interval changes (+-20%, chosen, slow noise up the height) move Req as tau^-1/2: the bands.
 * - `stalactite`: Short, Baygents & Goldstein 2006 (Phys. Fluids 18 083101, eq. 10), the shape that natural stalactites
 *   and icicles share: rho = (4/3)(zeta^1/2 + 2)(zeta^1/2 - 1)^1/2, scaled to its length and aspect (length / width 6,
 *   chosen). Its origin is the ceiling mount; it hangs to -y.
 * - `column`: a stalactite grown into a stalagmite (Manifold union), floor to a 3.0 m ceiling.
 * - `cluster`: stalagmites of different Req on a low flowstone mound (union).
 */
import {MM} from '../lib.mjs'
import {columnBody, addBody, inspectAll, detailOf, rng, subSeed, range, toOBJ, fit} from '../rock-kit/rock-kit.mjs'
import {perlinFbm} from '../rock-kit/noise.mjs'

const v = (variant, seed) => ({params: {variant, seed}})
export const meta = {
    id: 'stalagmite', label: 'Stalagmite and stalactite', ground: false, colors: {},
    variants: {
        stalagmite: v('stalagmite', 1), 'stalagmite-s2': v('stalagmite', 2), stalactite: v('stalactite', 1), 'stalactite-s2': v('stalactite', 2),
        column: v('column', 1), 'column-s2': v('column', 2), cluster: v('cluster', 1), 'cluster-s2': v('cluster', 2),
    },
}

export const REQ = 0.09, HEIGHT = 1.5, EMBED = 0.02, DRIP = 0.2 // m, m, m (chosen), drip-interval swing (chosen)
export const STALACTITE = {length: 0.8, aspect: 6}, CEILING = 3.0

/** The equilibrium cap, normalised to Req = 1: radius at a depth below the apex (table, then 1). */
const CAP = (() => {
    let x = 0, y = 0, I = 0
    const dl = 0.002, pts = [[0, 0]]
    for (let l = 0; l < 20; l += dl) {
        const xp = Math.exp(-2 * I), yp = -Math.sqrt(Math.max(0, 1 - xp * xp))
        x += xp * dl; y += yp * dl; I += x * dl
        pts.push([x, -y])
        if (xp < 1e-4) break
    }
    return pts
})()
export function capRadius(depth) {
    if (depth <= 0) return 0
    for (let i = 1; i < CAP.length; i++) if (CAP[i][1] >= depth) { const [x0, d0] = CAP[i - 1], [x1, d1] = CAP[i]; return x0 + (x1 - x0) * (depth - d0) / (d1 - d0 || 1) }
    return 1
}
/** The ideal stalactite (Short et al. 2006, eq. 10): radius at a distance s up from the tip, for length L, aspect A. */
export function stalactiteRadius(s, L, A) {
    const zmax = Math.pow(8 * A / 3, 4) // far from the tip rho ~ (4/3) zeta^(3/4), so L / W = (3/8) zeta^(1/4)
    const scale = L / (zmax - 1), z = 1 + s / scale
    return scale * (4 / 3) * (Math.sqrt(z) + 2) * Math.sqrt(Math.max(0, Math.sqrt(z) - 1))
}

const LV = {stalagmite: [[80, 32], [40, 16], [20, 8]], stalactite: [[48, 24], [24, 12], [12, 6]]}

/** A stalagmite body: base at y0 (cut flat EMBED below it), height h, equilibrium radius req, drip bands from `seed`. */
function stalagmiteBody(lod, seed, {h = HEIGHT, req = REQ, at = [0, 0], table = LV.stalagmite} = {}) {
    const r = rng(subSeed(seed, 1)), off = [range(r, -50, 50), range(r, -50, 50), range(r, -50, 50)]
    const [rings, segs] = table[lod]
    const H = h + EMBED
    const bandAt = y => { const tau = 1 + DRIP * perlinFbm([off[0], y / 0.25 + off[1], off[2]], 2, 0.5, 2, false); return req / Math.sqrt(Math.max(0.5, tau)) }
    const body = columnBody({rings, segs, y: t => t * H - EMBED, radius: (t, a) => {
        const y = t * H - EMBED, depth = h - y
        const p = [Math.cos(a) * 1.5 + off[0], y * 4 + off[1], Math.sin(a) * 1.5 + off[2]]
        return bandAt(y) * capRadius(depth / req) * (1 + 0.01 * perlinFbm(p, 2, 0.5, 2, false))
    }})
    body.pos = body.pos.map(p => [p[0] + at[0], p[1], p[2] + at[1]])
    body.move = [at[0], 0, at[1]]
    return {...body, bandAt}
}

/** A stalactite body: mount at y = top, tip at top - length. */
function stalactiteBody(lod, seed, {length = STALACTITE.length, aspect = STALACTITE.aspect, top = 0, at = [0, 0]} = {}) {
    const r = rng(subSeed(seed, 2)), off = [range(r, -50, 50), range(r, -50, 50), range(r, -50, 50)]
    const [rings, segs] = LV.stalactite[lod]
    const body = columnBody({rings, segs, y: t => top - length * (1 - t), radius: (t, a) => {
        const s = length * t
        const p = [Math.cos(a) * 1.5 + off[0], s * 5 + off[1], Math.sin(a) * 1.5 + off[2]]
        return stalactiteRadius(s, length, aspect) * (1 + 0.01 * perlinFbm(p, 2, 0.5, 2, false))
    }})
    body.pos = body.pos.map(p => [p[0] + at[0], p[1], p[2] + at[1]])
    body.move = [at[0], 0, at[1]]
    return body
}

const boxOf = pos => ({mn: [0, 1, 2].map(i => Math.min(...pos.map(p => p[i]))), mx: [0, 1, 2].map(i => Math.max(...pos.map(p => p[i])))})
/**
 * A body at this level fitted into the LOD 0 body's box: a coarser ring (6 to 16 segments) is narrower than the fine
 * one across its flats (13% at 6), so the levels' bounds moved by more than a pixel; `centre` also centres the box on
 * the body's axis (x = z = 0 there), which the noise had moved by a few mm.
 */
function levelled(make, lod, centre = null) {
    const b0 = boxOf(make(0).pos), body = make(lod)
    if (centre) { const hx = Math.max(Math.abs(b0.mn[0] - centre[0]), Math.abs(b0.mx[0] - centre[0])), hz = Math.max(Math.abs(b0.mn[2] - centre[1]), Math.abs(b0.mx[2] - centre[1])); b0.mn[0] = centre[0] - hx; b0.mx[0] = centre[0] + hx; b0.mn[2] = centre[1] - hz; b0.mx[2] = centre[1] + hz }
    return fit(body, body.planes ?? [], b0.mn, b0.mx)
}

/** The mean distance from the axis of an object's vertices lying at height y (within 0.5 mm). */
function ringRadius(V, y, axis = [0, 0]) {
    const at = V.filter(p => Math.abs(p[1] - y) < 0.5 * MM)
    return at.length ? at.reduce((s, p) => s + Math.hypot(p[0] - axis[0], p[2] - axis[1]), 0) / at.length : NaN
}

export function build(b) {
    const {variant = 'stalagmite', seed = 1} = b.params
    const L = b.lod
    if (variant === 'stalagmite' || variant === 'column') {
        const opts = variant === 'column' ? {h: 1.6, req: 0.12} : {}
        const g = levelled(l => stalagmiteBody(l, seed, opts), L, [0, 0])
        g.bandAt = stalagmiteBody(0, seed, opts).bandAt
        if (variant === 'stalagmite') {
            addBody(b, 'stalagmite', 'calcite', g)
            // the profile: sampled at five ring heights against Req(y) x cap(depth), the drip bands included
            const [rings] = LV.stalagmite[L], H = HEIGHT + EMBED
            const ys = [0.2, 0.5, 0.75, 0.9, 0.97].map(f => { const j = Math.round(f * (rings + 1)); return j / (rings + 1) * H - EMBED })
            if (L === 0) b.verify('profile: Dreybrodt-Romanov equilibrium shape with drip bands (5 heights)', [inspectAll('stalagmite')], ([res]) => {
                const {V} = detailOf(res, 'stalagmite')
                const rows = ys.map(y => { const want = g.bandAt(y) * capRadius((HEIGHT - y) / REQ), got = ringRadius(V, y); return {y, got, want} })
                const worst = Math.max(...rows.map(x => Math.abs(x.got / x.want - 1)))
                return {got: rows.map(x => `${(x.y / MM).toFixed(0)}: ${(x.got / MM).toFixed(1)}`).join(', '), want: `within 2% (worst ${(worst * 100).toFixed(1)}%)`, ok: worst <= 0.02}
            })
            b.landmark('1.5 m tall above the floor', 'stalagmite', 'max', 'y', HEIGHT, 1 * MM)
            b.landmark('buried 20 mm (min y)', 'stalagmite', 'min', 'y', -EMBED)
            b.budget([5200, 1350, 360][L])
            return b
        }
        // column: a stalactite from the 3.0 m ceiling down into the stalagmite's top
        const t = levelled(l => stalactiteBody(l, seed, {length: 1.6, aspect: 3.5, top: CEILING}), L, [0, 0]) // aspect 3.5 (chosen): a column's upper part has thickened since it met the stalagmite
        addBody(b, 'column', 'calcite', g, {star: false})
        b.run({op: 'import', format: 'obj', data: Buffer.from(toOBJ(t.pos, t.faces)).toString('base64'), name: 'upper', weld: 1e-7})
        b.run({op: 'boolean', object: 'column', with: 'upper', operation: 'UNION'})
        b.verify('one column: the stalactite and the stalagmite grown together', [{op: 'measure', mode: 'topology', object: 'column'}], ([res]) => {
            const x = Array.isArray(res.data) ? res.data[0] : res.data
            return {got: `${x.components} component(s)`, want: '1', ok: x.components === 1}
        })
        b.landmark('floor to ceiling 3.0 m', 'column', 'max', 'y', CEILING, 1 * MM)
        b.landmark('buried 20 mm (min y)', 'column', 'min', 'y', -EMBED)
        b.budget([7600, 2000, 560][L])
        return b
    }
    if (variant === 'stalactite') {
        const t = levelled(l => stalactiteBody(l, seed), L, [0, 0])
        addBody(b, 'stalactite', 'calcite', t)
        const [rings] = LV.stalactite[L], Lg = STALACTITE.length
        const ss = [0.1, 0.3, 0.5, 0.75, 0.95].map(f => Math.round(f * (rings + 1)) / (rings + 1) * Lg)
        if (L === 0) b.verify('profile: Short et al. 2006 ideal shape, length / width 6 (5 heights)', [inspectAll('stalactite')], ([res]) => {
            const {V} = detailOf(res, 'stalactite')
            const rows = ss.map(s => ({s, got: ringRadius(V, s - Lg), want: stalactiteRadius(s, Lg, STALACTITE.aspect)}))
            const worst = Math.max(...rows.map(x => Math.abs(x.got / x.want - 1)))
            return {got: rows.map(x => `${(x.s / MM).toFixed(0)}: ${(x.got / MM).toFixed(1)}`).join(', '), want: `within 2% (worst ${(worst * 100).toFixed(1)}%)`, ok: worst <= 0.02}
        })
        b.landmark('mounted at the ceiling (max y = 0)', 'stalactite', 'max', 'y', 0)
        b.landmark('0.8 m long (tip)', 'stalactite', 'min', 'y', -Lg)
        b.budget([2400, 640, 170][L])
        return b
    }
    if (variant === 'cluster') {
        // a flowstone mound (a flat dome, chosen 1.6 x 1.2 m, 0.15 m high) and 4 stalagmites of different Req on it
        const r = rng(subSeed(seed, 3))
        const moundAt = l => { const [rr, ss] = [[12, 48], [6, 24], [4, 12]][l]; return columnBody({rings: rr, segs: ss, y: t => -EMBED + (0.15 + EMBED) * Math.sin(t * Math.PI / 2), radius: (t, a) => {
            const e = 1 / Math.hypot(Math.cos(a) / 0.8, Math.sin(a) / 0.6)
            return e * Math.cos(t * Math.PI / 2) * (1 + 0.04 * perlinFbm([Math.cos(a) * 2 + seed, t * 3, Math.sin(a) * 2], 2, 0.5, 2, false))
        }}) }
        const mound = levelled(moundAt, L, [0, 0])
        addBody(b, 'cluster', 'calcite', mound, {star: false})
        const n = 4, spots = []
        for (let i = 0; i < n; i++) {
            const a = 2 * Math.PI * i / n + range(r, -0.5, 0.5), d = range(r, 0.1, 0.4)
            spots.push({at: [Math.cos(a) * d * 1.2, Math.sin(a) * d * 0.9], h: range(r, 0.4, 1.4), req: range(r, 0.035, 0.09), seed: Math.floor(r() * 1e9)})
        }
        spots.forEach((s, i) => {
            // the cluster's stalagmites one ring table coarser than a lone one (budget)
            const g = levelled(l => stalagmiteBody(l, s.seed, {h: s.h, req: s.req, at: s.at, table: [[40, 16], [20, 8], [10, 6]]}), L)
            b.run({op: 'import', format: 'obj', data: Buffer.from(toOBJ(g.pos, g.faces)).toString('base64'), name: `s${i}`, weld: 1e-7})
        })
        b.run({op: 'boolean', object: 'cluster', with: spots.map((_, i) => `s${i}`), operation: 'UNION'})
        b.verify('one formation: the stalagmites grown from the flowstone', [{op: 'measure', mode: 'topology', object: 'cluster'}], ([res]) => {
            const x = Array.isArray(res.data) ? res.data[0] : res.data
            return {got: `${x.components} component(s)`, want: '1', ok: x.components === 1}
        })
        b.landmark('buried 20 mm (min y)', 'cluster', 'min', 'y', -EMBED)
        b.budget([7000, 2000, 700][L])
        return b
    }
    throw new Error(`stalagmite: unknown variant ${variant}`)
}
