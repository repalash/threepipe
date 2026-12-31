/**
 * coin: a struck coin at true size (gameplay-set.spec.md 1.1). Default the 1 oz gold bullion class: Ø 32.70 mm, 2.87 mm
 * at the rim, 33.931 g of 22 kt gold (17.73 g/cm³) = 1.914 cm³, 180 reeds on the edge (Krugerrand). Variants `silver`
 * (Ø 40.6, 2.98 mm, 31.103 g of 0.999 silver: 2.965 cm³), `token` (Ø 26.49, 2.00 mm, 8.1 g of brass, plain edge),
 * `holed` (the token with a 5 mm centre hole), `edge` (standing on its edge, for spinning pickups). Generic design: an
 * eight-pointed star in a ring on the obverse, a wreath of 2 x 9 leaves on the reverse, a border of 120 beads inside
 * the rim on both faces; no text, no portrait, no real coin's device.
 *
 * One blank (a coin is struck from one blank): a computed mesh of the half section (rim, sunk field, edge) turned
 * round, its outer edge a ring of 180 grooves 0.3 mm deep. The fields are sunk so far that the coin holds its metal:
 * the depth is solved from the volume (mass / density) at each level, and the check measures the union's volume.
 */
import {MM} from '../lib.mjs'
import {Mesh, put, loft, offset, boundsOf, verts} from '../gameplay-kit/kit.mjs'

export const meta = {id: 'coin', label: 'Coin (1 oz gold class)', variants: {
    silver: {params: {metal: 'silver'}}, token: {params: {metal: 'token'}}, holed: {params: {metal: 'token', holed: true}}, edge: {params: {rest: 'edge'}}}}

// [diameter, rim thickness, mass g, density g/cm³, reeds, slot] (spec 1.1)
const METAL = {gold: [32.70, 2.87, 33.931, 17.73, 180, 'gold'], silver: [40.6, 2.98, 31.103, 10.49, 180, 'silver'], token: [26.49, 2.00, 8.1, 8.5, 0, 'brass']}

/** the blank: rim (rimW wide) and sunk field (depth f) on both faces, the edge reeded (nReeds grooves 0.3 mm deep) */
function blank(R, h, f, nReeds, nIn, nOut) {
    const rimW = 1.2 * MM, slope = 0.3 * MM, Rr = R - rimW, Rf = Rr - slope, depth = 0.3 * MM
    const m = new Mesh()
    const ringAt = (r, y, n, reeded) => Array.from({length: n}, (_, j) => {
        const a = 2 * Math.PI * j / n, rr = reeded && j % 2 ? r - depth : r // crest, groove, crest...
        return m.v([rr * Math.cos(a), y, rr * Math.sin(a)])
    })
    const reeded = nReeds > 0 && nOut === 2 * nReeds // the reeds at LOD 0 only
    // top: centre, field edge, rim inner foot... ; the edge rings carry the reeds (nOut = 2 x reeds samples)
    const cT = m.v([0, h - f, 0]), cB = m.v([0, f, 0])
    const fT = ringAt(Rf, h - f, nIn), rT = ringAt(Rr, h, nIn), eT = ringAt(R, h, nOut, reeded)
    const eB = ringAt(R, 0, nOut, reeded), rB = ringAt(Rr, 0, nIn), fB = ringAt(Rf, f, nIn)
    const fan = (c, A, rev) => A.forEach((_, j) => rev ? m.f(c, A[(j + 1) % A.length], A[j]) : m.f(c, A[j], A[(j + 1) % A.length]))
    const strip = (A, B) => { // two loops starting at angle 0; counts may differ (stitched by angle)
        let i = 0, j = 0
        const na = A.length, nb = B.length
        while (i < na || j < nb) {
            const ta = (i + 1) / na, tb = (j + 1) / nb
            if (j >= nb || (i < na && ta <= tb)) { m.f(A[i % na], A[(i + 1) % na], B[j % nb]); i++ } else { m.f(A[i % na], B[(j + 1) % nb], B[j % nb]); j++ }
        }
    }
    fan(cT, fT, true); strip(fT, rT); strip(rT, eT); strip(eT, eB); strip(eB, rB); strip(rB, fB); fan(cB, fB)
    return {m, Rf}
}

/** a low relief piece: a polygon footprint (2D, in the face plane) sunk 0.05 mm into the field, its top bevelled in */
function relief(poly, y0, up, h, bevel) {
    const s = up ? 1 : -1, lift = (p, y) => [p[0], y, p[1]]
    return loft([poly.map(p => lift(p, y0 - s * 0.05 * MM)), offset(poly, -bevel).map(p => lift(p, y0 + s * h))])
}

export function build(b) {
    const lod = b.lod, metal = b.params.metal ?? 'gold', [dmm, hmm, g, rho, reeds, slot] = METAL[metal]
    const R = dmm / 2 * MM, h = hmm * MM, edge = b.params.rest === 'edge', holed = !!b.params.holed
    const target = g / rho * 1e-6 // m³
    const nIn = [120, 32, 12][lod], nOut = lod === 0 && reeds ? 2 * reeds : nIn
    const scale = R / (16.35 * MM) // the design scales with the coin
    // the devices (LOD 0): obverse star in a ring, reverse wreath, beads round both fields
    const devices = []
    const Rr = R - 1.2 * MM, RfIn = Rr - 0.3 * MM
    const field = (f, top) => top ? h - f : f
    const parts = f => {
        const obv = [], rev = []
        if (lod > 0) return {obv, rev}
        const yT = field(f, true), yB = field(f, false)
        const kr = Math.min(1, 0.7 * f / (0.25 * MM)) // the relief never stands above the rim (the token's field is shallow)
        // the eight-pointed star (outer 6.0, inner 2.6 mm at the gold coin's size) and the beads
        if (!holed) {
            const star = []
            for (let k = 0; k < 16; k++) { const a = Math.PI * k / 8 + Math.PI / 2, r = (k % 2 ? 2.6 : 6.0) * MM * scale; star.push([r * Math.cos(a), r * Math.sin(a)]) }
            obv.push(relief(star, yT, true, 0.22 * MM * kr, 0.12 * MM))
        }
        const bead = (a, y, up) => { const r0 = RfIn - 0.3 * MM, c = [r0 * Math.cos(a), r0 * Math.sin(a)], tri = [0, 1, 2].map(k => { const t = a + 2 * Math.PI * k / 3; return [c[0] + 0.17 * MM * Math.cos(t), c[1] + 0.17 * MM * Math.sin(t)] }); const m = new Mesh(); const s = up ? 1 : -1; const ids = tri.map(p => m.v([p[0], y - s * 0.05 * MM, p[1]])); const ap = m.v([c[0], y + s * 0.2 * MM * kr, c[1]]); m.f(ids[2], ids[1], ids[0]).f(ids[0], ids[1], ap).f(ids[1], ids[2], ap).f(ids[2], ids[0], ap); return m }
        for (let k = 0; k < 120; k++) { obv.push(bead(2 * Math.PI * (k + 0.5) / 120, yT, true)); rev.push(bead(2 * Math.PI * (k + 0.5) / 120, yB, false)) }
        // the wreath on the reverse: two stems from the bottom up either side, 9 leaves each, alternating out and in
        const rw = 0.62 * RfIn
        for (const side of [-1, 1]) {
            const stem = []
            for (let k = 0; k <= 16; k++) { const a = -Math.PI / 2 + side * (0.12 + 2.35 * k / 16); stem.push(a) }
            // the stem: a thin bar 0.35 mm wide (a ribbon of quads, closed as a low prism)
            const inner = stem.map(a => [(rw - 0.17 * MM * scale) * Math.cos(a), (rw - 0.17 * MM * scale) * Math.sin(a)])
            const outer = stem.map(a => [(rw + 0.17 * MM * scale) * Math.cos(a), (rw + 0.17 * MM * scale) * Math.sin(a)])
            rev.push(relief([...inner, ...outer.reverse()], yB, false, 0.12 * MM * kr, 0.04 * MM))
            for (let k = 0; k < 9; k++) {
                const a = -Math.PI / 2 + side * (0.30 + 2.1 * k / 8.5), io = k % 2 ? -1 : 1
                const base = [rw * Math.cos(a), rw * Math.sin(a)], tang = [-Math.sin(a) * side, Math.cos(a) * side], nrm = [Math.cos(a) * io, Math.sin(a) * io]
                const dir = [0.82 * tang[0] + 0.57 * nrm[0], 0.82 * tang[1] + 0.57 * nrm[1]] // 35° off the stem
                const Ln = 2.4 * MM * scale, Wd = 0.9 * MM * scale, side2 = [-dir[1], dir[0]]
                const lens = []
                for (let q = 0; q < 8; q++) { const t = q / 8 * 2 * Math.PI, u = (1 - Math.cos(t)) / 2 * Ln, w = Math.sin(t) * Wd / 2 * Math.sin(Math.PI * u / Ln) ** 0.6 * (q % 4 ? 1 : 0); lens.push([base[0] + dir[0] * (u - 0.2 * MM) + side2[0] * w, base[1] + dir[1] * (u - 0.2 * MM) + side2[1] * w]) }
                rev.push(relief(lens.filter((p, i) => i === 0 || Math.hypot(p[0] - lens[i - 1][0], p[1] - lens[i - 1][1]) > 1e-6), yB, false, 0.18 * MM * kr, 0.10 * MM))
            }
        }
        return {obv, rev}
    }
    // the field depth that holds the metal (blank + relief above the field = mass / density), on this level's mesh
    let f = 0.35 * MM, bl, P
    for (let it = 0; it < 30; it++) {
        bl = blank(R, h, f, reeds, nIn, nOut)
        P = parts(f)
        const dev = [...P.obv, ...P.rev].reduce((s, m) => s + Math.abs(m.volume()), 0)
        const hole = holed ? Math.PI * (2.5 * MM) ** 2 * (h - 2 * f) : 0
        const v = Math.abs(bl.m.volume()) + 0.8 * dev - hole // the relief's sunk 0.05 mm taken off roughly; the check measures the union
        const area = 2 * Math.PI * bl.Rf ** 2 // both fields
        f += (v - target) / area
    }
    put(b, 'blank', slot, bl.m, {smooth: 20})
    const dev = []
    for (const [name, pieces] of [['device-obv', P.obv], ['device-rev', P.rev]]) {
        if (!pieces.length) continue
        const names = pieces.map((m, k) => put(b, `${name}-${k}`, null, m))
        b.run({op: 'boolean', object: names[0], with: names.slice(1), operation: 'UNION'})
        b.run({op: 'rename', object: names[0], name})
        b.add(name, slot); b.smooth.set(name, 30); dev.push(name)
        b.allowOverlap(name, 'blank', 'struck into the field: the relief stands on it from 0.05 mm below')
    }
    if (holed) {
        b.cyl('hole', null, [0, -2 * MM, 0], 2.5 * MM, h + 4 * MM, {segments: [32, 20, 12][lod]})
        b.cut('blank', ['hole'])
    }
    const all = ['blank', ...dev]
    if (edge) { // standing on its edge: a quarter turn about x (the obverse to +z), then up by the radius
        b.run({op: 'transform', object: all, angle: Math.PI / 2, axis: 'x', pivot: [0, 0, 0]})
        b.run({op: 'applyTransform', object: all})
        b.run({op: 'transform', object: all, move: [0, R, -h / 2]})
        b.run({op: 'applyTransform', object: all})
    }
    // checks
    const [ax, ay, az] = edge ? ['x', 'z', 'y'] : ['x', 'y', 'z'] // across, through the thickness, across
    b.landmark('diameter', 'blank', 'size', ax, 2 * R, 0.05 * MM)
    b.landmark('diameter (the other way)', 'blank', 'size', az, 2 * R, 0.05 * MM)
    b.landmark('thickness at the rim', 'blank', 'size', ay, h, 0.02 * MM)
    const cmds = [...all.map(n => ({op: 'duplicate', object: n, name: `__vol-${n}`})),
        ...(dev.length ? [{op: 'boolean', object: '__vol-blank', with: dev.map(n => `__vol-${n}`), operation: 'UNION'}] : []),
        {op: 'measure', mode: 'topology', object: '__vol-blank'}, {op: 'delete', object: '__vol-blank'}]
    b.verify(`holds its metal: ${g} g / ${rho} g/cm³ = ${(target * 1e6).toFixed(3)} cm³ ±3%`, cmds, r => {
        const v = r.find(x => x.op === 'measure')?.data?.[0]?.volume ?? 0
        return {got: `${(v * 1e6).toFixed(3)} cm³ (${(v * 1e6 * rho).toFixed(2)} g)`, want: `${(target * 1e6).toFixed(3)} ±3%`, ok: Math.abs(v - target) <= 0.03 * target}
    })
    if (dev.length) boundsOf(b, 'the relief stays below the rim on both faces', all, B => {
        const i = {x: 0, y: 1, z: 2}[ay], hiRim = B.blank.max[i], loRim = B.blank.min[i]
        const top = B['device-obv'] ? B['device-obv'].max[i] : -Infinity, bot = B['device-rev'] ? B['device-rev'].min[i] : Infinity
        return {got: `obverse ${((hiRim - top) / MM).toFixed(2)} mm under the rim, reverse ${((bot - loRim) / MM).toFixed(2)} mm`, want: '> 0 both', ok: top < hiRim && bot > loRim}
    })
    if (lod === 0 && reeds) verts(b, `${reeds} reeds on the edge`, 'blank', V => {
        const rad = v => edge ? Math.hypot(v[0], v[1] - R) : Math.hypot(v[0], v[2])
        const yy = v => edge ? v[2] : v[1]
        const top = V.filter(v => Math.abs(yy(v) - (edge ? (edge ? h / 2 : h) : h)) < 1e-5 && rad(v) > R - 0.45 * MM)
        const grooves = top.filter(v => rad(v) < R - 0.2 * MM).length, crests = top.filter(v => rad(v) > R - 0.05 * MM).length
        return {got: `${grooves} grooves, ${crests} crests`, want: `${reeds} each`, ok: grooves === reeds && crests === reeds}
    })
    if (holed) b.opening('the centre hole (5 mm)', 'blank', [-1.75 * MM, 0, -1.75 * MM], [1.75 * MM, h, 1.75 * MM], 'y')
    if (edge) b.landmark('stands on its edge', 'blank', 'min', 'y', 0, 0.02 * MM)
    else b.landmark('lies on its rim', 'blank', 'min', 'y', 0, 0.01 * MM)
    b.budget([5200, holed ? 640 : 400, holed ? 260 : 150][lod]) // the hole adds its walls
    return b
}
