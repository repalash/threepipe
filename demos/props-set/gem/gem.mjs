/**
 * gem: a cut gem (gameplay-set.spec.md 1.2). Default the round brilliant at Tolkowsky's best proportions (Diamond
 * Design, 1919): table 53.0% of the diameter, crown 16.2% (bezel angle 34°30′), pavilion 43.1% (40°45′), 57 facets
 * (33 on the crown: table, 8 stars, 8 bezel kites, 16 upper girdle; 24 on the pavilion: 8 mains, 16 lower girdle), the
 * culet cut to a point, plus a girdle of 2% faceted in 32 (chosen: Tolkowsky's ideal had none). Variant `emerald`: a
 * step cut (3 rows on the crown, 3 on the pavilion down to a keel, length / width 1.40, corners 15% of the width).
 * Colours: diamond (crystal), emerald, amethyst, ruby and sapphire (crystal with a colour). One computed mesh, every
 * facet a plane (flat shaded). Stands on its culet, origin under it.
 */
import {MM} from '../lib.mjs'
import {Mesh, put, verts} from '../gameplay-kit/kit.mjs'

const COLORS = {diamond: ['crystal'], emerald: ['emerald'], amethyst: ['amethyst'], ruby: ['crystal', '#9b111e'], sapphire: ['crystal', '#0f52ba']}

export const meta = {id: 'gem', label: 'Cut gem (round brilliant)', lods: [0], // 174 triangles: one level (spec 5)
    variants: {emerald: {params: {cut: 'emerald', color: 'emerald'}}, ruby: {params: {color: 'ruby'}}, sapphire: {params: {color: 'sapphire'}},
        amethyst: {params: {color: 'amethyst'}}}}

const D2R = Math.PI / 180

/** the brilliant (Tolkowsky): every facet a plane by construction */
function brilliant(D, gMain = 0.02 * D) {
    const R = D / 2, t = 0.265 * D, g = gMain
    const hc = (R - t) * Math.tan(34.5 * D2R), hp = R * Math.tan(40.75 * D2R)
    const yb = hp, yt = hp + g, ytab = yt + hc // girdle bottom and top (at its main points), the table
    const m = new Mesh()
    const at = (a, r, y) => [r * Math.cos(a), y, r * Math.sin(a)]
    // a point's height on the plane of a kite symmetric about the radial direction a0 (from radius r0 at height y0 to
    // radius r1 at height y1)
    const onKite = (p, a0, r0, y0, r1, y1) => { const rn = p[0] * Math.cos(a0) + p[2] * Math.sin(a0); return y0 + (y1 - y0) * (rn - r0) / (r1 - r0) }
    const A = [], S = [], P = [], GT = [], GB = []
    for (let i = 0; i < 8; i++) A.push(m.v(at(i * 45 * D2R, t, ytab)))
    // stars: on the meeting line of two bezel kites, halfway from the table's edge to the girdle
    const rs = t * Math.cos(22.5 * D2R) + 0.5 * (R - t * Math.cos(22.5 * D2R))
    for (let i = 0; i < 8; i++) { const a = (i * 45 + 22.5) * D2R, p = at(a, rs / Math.cos(22.5 * D2R) * Math.cos(22.5 * D2R), 0); p[1] = onKite(p, i * 45 * D2R, t, ytab, R, yt); S.push(m.v(p)) }
    // pavilion: the mains' meeting points at 78% of the radius (lower girdle facets 78% long, chosen)
    for (let i = 0; i < 8; i++) { const a = (i * 45 + 22.5) * D2R, p = at(a, 0.78 * R / Math.cos(22.5 * D2R), 0); p[1] = onKite(p, i * 45 * D2R, 0, yb - hp, R, yb); P.push(m.v(p)) }
    const C = m.v([0, 0, 0]) // the culet: a point
    // the girdle's 32 points: the 16 facet corners (mains and halves) at the full girdle; the 16 between them take their
    // height from the upper and lower girdle facets they lie on (the girdle line is scalloped, as on real stones)
    const plane3 = (p0, p1, p2) => { const u = p1.map((v, k) => v - p0[k]), w = p2.map((v, k) => v - p0[k]); const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; return p => p0[1] - (n[0] * (p[0] - p0[0]) + n[2] * (p[2] - p0[2])) / n[1] }
    for (let k = 0; k < 32; k++) {
        const a = k * 11.25 * D2R
        if (k % 2 === 0) { GT.push(m.v(at(a, R, yt))); GB.push(m.v(at(a, R, yb))); continue }
        const i = Math.floor(k / 4), first = k % 4 === 1 // between M_i and H_i, or between H_i and M_i+1
        const M0 = at(i * 45 * D2R, R, yt), H = at((i * 45 + 22.5) * D2R, R, yt), M1 = at((i + 1) * 45 * D2R, R, yt)
        const up = plane3(m.V[S[i]], first ? M0 : H, first ? H : M1)
        const lo = plane3(m.V[P[i]], [...(first ? M0 : H)].map((v, q) => q === 1 ? yb : v), [...(first ? H : M1)].map((v, q) => q === 1 ? yb : v))
        const p = at(a, R, 0)
        GT.push(m.v([p[0], up(p), p[2]])); GB.push(m.v([p[0], lo(p), p[2]]))
    }
    const G = k => GT[(k + 32) % 32], B = k => GB[(k + 32) % 32]
    m.f(...A) // the table
    for (let i = 0; i < 8; i++) {
        const j = (i + 1) % 8
        m.f(A[i], A[j], S[i]) // star
        m.f(A[i], S[(i + 7) % 8], G(4 * i), S[i]) // bezel kite
        m.f(S[i], G(4 * i), G(4 * i + 1), G(4 * i + 2)) // upper girdle facets
        m.f(S[i], G(4 * i + 2), G(4 * i + 3), G(4 * i + 4))
    }
    // the pavilion: mains and lower girdle facets
    for (let i = 0; i < 8; i++) {
        m.f(C, P[(i + 7) % 8], B(4 * i), P[i]) // main (kite)
        m.f(P[i], B(4 * i + 4), B(4 * i + 3), B(4 * i + 2)) // lower girdle facets
        m.f(P[i], B(4 * i + 2), B(4 * i + 1), B(4 * i))
    }
    for (let k = 0; k < 32; k++) m.f(G(k), B(k), B(k + 1), G(k + 1)) // the girdle's 32 facets
    const thinnest = Math.min(...GT.map((v, k) => m.V[v][1] - m.V[GB[k]][1]))
    return {m, hc, hp, g, t, R, ytab, yt, yb, thinnest}
}
/** the girdle 2% of the diameter at its thinnest (between the girdle facets' corners, as a girdle is graded) */
function brilliant2(D) { const first = brilliant(D); return brilliant(D, 0.02 * D + (0.02 * D - first.thinnest)) }

/** the emerald (step) cut: octagon rings, every edge parallel to its neighbour ring's, so every step is a plane */
function emerald(L) {
    const W = L / 1.40, k = 0.15 * W, g = 0.02 * W
    const oct = (l, w, c, y) => [[l / 2, y, w / 2 - c], [l / 2 - c, y, w / 2], [-l / 2 + c, y, w / 2], [-l / 2, y, w / 2 - c],
        [-l / 2, y, -w / 2 + c], [-l / 2 + c, y, -w / 2], [l / 2 - c, y, -w / 2], [l / 2, y, -w / 2 + c]].map(([x, yy, z]) => [x, yy, z])
    // crown: table 65% of the width (chosen), three rows at 45, 35 and 25° (chosen); pavilion three rows at 50, 42, 36°
    // (chosen) to a keel 2% of the width
    const crownD = (W - 0.65 * W) / 2 / 3, pavD = (W / 2 - 0.01 * W) / 3
    const crown = [45, 35, 25], pav = [50, 42, 36]
    const hp = pav.reduce((s, a) => s + pavD * Math.tan(a * D2R), 0)
    const rings = []
    let y = 0, d = W / 2 - 0.01 * W
    rings.unshift(oct(L - 2 * d, W - 2 * d, k * (W - 2 * d) / W, 0)) // the keel face
    for (const a of [...pav].reverse()) { y += pavD * Math.tan(a * D2R); d -= pavD; rings.push(oct(L - 2 * d, W - 2 * d, k * (W - 2 * d) / W, y)) }
    y += g; rings.push(oct(L, W, k, y))
    d = 0
    for (const a of crown) { y += crownD * Math.tan(a * D2R); d += crownD; rings.push(oct(L - 2 * d, W - 2 * d, k * (W - 2 * d) / W, y)) }
    const m = new Mesh(), ids = rings.map(r => r.map(p => m.v(p)))
    m.f(...[...ids[0]].reverse())
    for (let i = 0; i + 1 < ids.length; i++) for (let j = 0; j < 8; j++) m.f(ids[i][j], ids[i][(j + 1) % 8], ids[i + 1][(j + 1) % 8], ids[i + 1][j])
    m.f(...ids.at(-1))
    return {m, W, L, hp}
}

export function build(b) {
    const cut = b.params.cut ?? 'brilliant', D = b.params.size ?? 0.020
    const [slot, tint] = COLORS[b.params.color ?? (cut === 'emerald' ? 'emerald' : 'diamond')]
    if (tint) b.params.slotColors = {...(b.params.slotColors ?? {}), [slot]: tint}
    if (cut === 'emerald') {
        const {m, W, L} = emerald(D)
        put(b, 'stone', slot, m, {smooth: 1})
        b.landmark('length (the girdle)', 'stone', 'size', 'x', L, 0.05 * MM)
        b.landmark('width (length / 1.40)', 'stone', 'size', 'z', W, 0.05 * MM)
        verts(b, 'length / width', 'stone', V => { const xs = V.map(v => v[0]), zs = V.map(v => v[2]); const r = (Math.max(...xs) - Math.min(...xs)) / (Math.max(...zs) - Math.min(...zs)); return {got: r.toFixed(3), want: '1.40 ±0.01', ok: Math.abs(r - 1.4) <= 0.01} })
        b.landmark('stands on its keel', 'stone', 'min', 'y', 0)
        b.budget(130)
        return b
    }
    const {m, R, t} = brilliant2(D)
    put(b, 'stone', slot, m, {smooth: 1}) // flat shaded: every facet a plane, every edge hard
    b.landmark('girdle diameter', 'stone', 'size', 'x', D, 0.05 * MM)
    b.landmark('stands on its culet', 'stone', 'min', 'y', 0)
    verts(b, 'proportions (% of the diameter)', 'stone', V => {
        const ytab = Math.max(...V.map(v => v[1]))
        const table = V.filter(v => Math.abs(v[1] - ytab) < 1e-6), tw = Math.max(...table.map(v => v[0])) - Math.min(...table.map(v => v[0]))
        const rim = V.filter(v => Math.hypot(v[0], v[2]) > R - 2e-5), ygt = Math.max(...rim.map(v => v[1])), ygb = Math.min(...rim.filter(v => Math.abs(Math.atan2(v[2], v[0]) / D2R % 22.5) < 1e-3).map(v => v[1]))
        const ygbMain = Math.min(...rim.filter(v => Math.abs(v[2]) < 1e-9 && v[0] > 0).map(v => v[1]))
        const pct = v => (100 * v / D).toFixed(2)
        // the girdle's thickness at each of its 32 corners (top and bottom vertices at the same angle)
        const byA = new Map(); for (const v of rim) { const k = Math.round(Math.atan2(v[2], v[0]) / (11.25 * D2R)); byA.set(k, [...(byA.get(k) ?? []), v[1]]) }
        const thin = Math.min(...[...byA.values()].map(ys => Math.max(...ys) - Math.min(...ys)))
        return [
            {label: 'table', got: pct(tw), want: '53.0 ±0.5', ok: Math.abs(100 * tw / D - 53) <= 0.5},
            {label: 'crown height', got: pct(ytab - ygt), want: '16.2 ±0.3', ok: Math.abs(100 * (ytab - ygt) / D - 16.2) <= 0.3},
            {label: 'pavilion depth', got: pct(ygbMain), want: '43.1 ±0.3', ok: Math.abs(100 * ygbMain / D - 43.1) <= 0.3},
            {label: 'girdle at its thinnest', got: pct(thin), want: '2.0 ±0.05', ok: Math.abs(100 * thin / D - 2) <= 0.05},
            {label: 'girdle points', got: `${rim.length}`, want: '64', ok: rim.length === 64 && ygb <= ygbMain + 1e-9},
        ]
    })
    verts(b, 'facet angles from the vertices of a main facet each', 'stone', V => {
        const ytab = Math.max(...V.map(v => v[1]))
        const A0 = V.find(v => Math.abs(v[1] - ytab) < 1e-6 && v[0] > t - 2e-5 && Math.abs(v[2]) < 1e-6)
        const M0 = V.filter(v => Math.abs(v[2]) < 1e-6 && v[0] > R - 2e-5).sort((a, c) => c[1] - a[1])
        const crown = Math.atan2(A0[1] - M0[0][1], M0[0][0] - A0[0]) / D2R, pav = Math.atan2(M0[1][1], M0[1][0]) / D2R
        return [{label: 'crown (bezel)', got: crown.toFixed(3) + '°', want: '34.50 ±0.2', ok: Math.abs(crown - 34.5) <= 0.2},
            {label: 'pavilion (main)', got: pav.toFixed(3) + '°', want: '40.75 ±0.2', ok: Math.abs(pav - 40.75) <= 0.2}]
    })
    // the facet count: the stone's triangles grouped by plane (normal and offset); the girdle's upright facets apart
    b.verify('57 facets (planes of the crown and pavilion) and 32 girdle facets', [{op: 'inspect', object: 'stone', detail: true, limit: 1000000}], r => {
        const d = r[0]?.data, V = (d?.vertices ?? []).map(v => Array.isArray(v) ? v : v.co ?? v.position)
        const faces = d?.faceVerts ?? []
        // triangles joined across shared edges when their normals agree (inspect rounds vertices to 0.01 mm, so a
        // plane test on offsets is too fine; neighbouring facets here differ by 3° or more)
        const nrm = faces.map(f => { const [a, c, e] = [V[f[0]], V[f[1]], V[f[2]]]; const u = c.map((x, k) => x - a[k]), w = e.map((x, k) => x - a[k]); const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...n); return n.map(x => x / l) })
        const up = faces.map((_, i) => i), find = i => up[i] === i ? i : (up[i] = find(up[i]))
        const edges = new Map()
        faces.forEach((f, i) => f.forEach((v, k) => { const e = [v, f[(k + 1) % f.length]].sort((x, y) => x - y).join(','); if (edges.has(e)) { const j = edges.get(e); if (nrm[i].reduce((s, x, q) => s + x * nrm[j][q], 0) > Math.cos(0.03)) up[find(i)] = find(j) } else edges.set(e, i) }))
        const planes = [...new Set(faces.map((_, i) => find(i)))].map(i => ({n: nrm[i]}))
        const upright = planes.filter(p => Math.abs(p.n[1]) < 1e-3).length
        return {got: `${planes.length - upright} + ${upright} girdle`, want: '57 + 32', ok: planes.length - upright === 57 && upright === 32}
    })
    b.budget(180)
    return b
}
