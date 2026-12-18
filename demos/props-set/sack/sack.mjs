/**
 * sack: a filled grain sack (medieval-set.spec.md 1.9). A sack of 94 x 57 cm (IS 12650: the jute bag for 50 kg of
 * grain) holding 50 kg of wheat = 64.8 L (60 lb per 35.239 L bushel). Standing, the grain settles into a flat-bottomed
 * body that bulges as far as the cloth allows (its girth never more than the sack's 1.14 m round), and the mouth, sewn
 * shut across, pulls the top into a straight seam with two "ears". Presets: `grain` (this), `flour` (the neck gathered
 * and tied with a cord), `lying` (on its side).
 *
 * Cloth as real geometry without a cloth simulation: the body is a mesh of rings (computed here: each ring a rounded
 * section whose perimeter is held to the cloth's girth, flattening into the seam at the top, with seeded folds below the
 * mouth), brought in with the `import` command (OBJ), then checked like any part: its measured volume is the fill.
 */
import {MM} from '../lib.mjs'

const W = 0.57, L = 0.94, GIRTH = 2 * W // the flat sack, outside (IS 12650:2003)
const FILL = 50 / (27.2155 / 35.239) / 1000 // 50 kg of wheat at 60 lb (27.2155 kg) per 35.239 L bushel: 0.0648 m³
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }

export const meta = {id: 'sack', label: 'Grain sack (50 kg)', colors: {cloth: '#a68a5b'}, originPart: 'body', // placed by its body (the seam cord rides on top)
    variants: {flour: {params: {mouth: 'tied'}}, lying: {params: {rest: 'side'}}}}

/** the body's rings: [y, a, c, squash] for t from the base to the top; `tied` gathers the neck instead of a flat seam */
function rings(n, H, tied) {
    const out = []
    for (let i = 0; i <= n; i++) {
        const t = i / n
        if (!tied) {
            // the filled body: a rounded bottom edge, a belly low down where the grain presses out, drawn in towards the
            // shoulder; then, over the last 28%, the unfilled cloth flattening into the sewn seam (c to 0, a to the
            // half flat width: the perimeter becomes 2 x 0.57 = 1.14)
            const foot = t < 0.06 ? 0.86 + 0.14 * Math.sin(Math.PI / 2 * t / 0.06) : 1 // the bottom edge rounds under
            const belly = 1 + 0.10 * Math.sin(Math.PI * Math.min(1, t / 0.72)) - 0.06 * Math.max(0, (t - 0.45) / 0.27) ** 2
            let a = 0.195 * belly * foot, c = 0.155 * belly * foot
            const k = t < 0.72 ? 0 : (t - 0.72) / 0.28, e = k * k * (3 - 2 * k)
            a = a + (W / 2 - a) * e; c = c * (1 - e)
            out.push([t * H, a, c])
        } else {
            // the flour sack: full to 70%, then gathered into a neck (tied at 85%) and a frill above it
            const k = t < 0.7 ? 0 : Math.min(1, (t - 0.7) / 0.15)
            const e = k * k * (3 - 2 * k)
            let a = 0.20 * (1 - e) + 0.045 * e, c = 0.16 * (1 - e) + 0.040 * e
            if (t > 0.85) { const f = (t - 0.85) / 0.15; a = 0.045 + 0.05 * Math.sin(Math.PI / 2 * f); c = 0.04 + 0.03 * Math.sin(Math.PI / 2 * f) }
            out.push([t * H, a, c])
        }
    }
    return out
}

/** a closed mesh's volume (the divergence theorem over its faces, fanned into triangles) */
function meshVolume({V, F}) {
    let v = 0
    for (const f of F) for (let i = 1; i + 1 < f.length; i++) {
        const [a, b, c] = [V[f[0]], V[f[i]], V[f[i + 1]]]
        v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6
    }
    return v
}

/** the mesh as OBJ: a centre vertex on the base, rings of N points (with folds), the top ring a seam or a closed frill */
function mesh(rs, N, seed, tied) {
    const r = rng(seed), folds = Array.from({length: 7}, () => [r() * 2 * Math.PI, 0.5 + r()])
    const V = [], F = []
    V.push([0, 0, 0]) // the base's centre
    const top = rs.length - 1
    rs.forEach(([y, a, c], i) => {
        const t = i / top, ringPts = []
        for (let j = 0; j < N; j++) {
            const u = 2 * Math.PI * j / N
            // a rounded section: an ellipse, squared off a little low down where the grain presses out (superellipse)
            const p = 2.4 - 0.4 * t, cu = Math.cos(u), su = Math.sin(u)
            let x = a * Math.sign(cu) * Math.abs(cu) ** (2 / p), z = c * Math.sign(su) * Math.abs(su) ** (2 / p)
            // folds under the mouth (seeded), fading out at the base and at the seam itself
            const w = Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 0.55) / 0.45))))
            const fold = folds.reduce((s, [ph, f]) => s + 0.006 * f * Math.sin(5 * u + ph * 3 + f * t * 6), 0) * w
            const s = 1 + fold / Math.max(0.05, Math.hypot(a, c) / Math.SQRT2)
            x *= s; z *= s
            let yy = y
            // the seam's ears: its ends ride up a little, its middle sags (the grain under it)
            if (i === top && !tied) yy = y - 0.03 * (Math.abs(cu) ** 4) - 0.01 * (1 - Math.abs(cu)) // the ears flop down a little, the seam sags
            if (i === 0) yy = 0 // the base lies flat
            ringPts.push([x, yy, z])
        }
        // the cloth does not stretch: a ring longer round than the sack's girth is drawn in to it
        const P = ringPts.reduce((s, q, j) => { const o = ringPts[(j + 1) % N]; return s + Math.hypot(q[0] - o[0], q[2] - o[2]) }, 0)
        const k = P > GIRTH ? GIRTH / P : 1, lean = 0.035 * t * t // the sack leans a little as it settles (chosen)
        for (const q of ringPts) V.push([q[0] * k + lean, q[1], q[2] * k])
    })
    const ring = i => 1 + i * N
    // the base: a fan from the centre (facing down)
    for (let j = 0; j < N; j++) F.push([0, ring(0) + (j + 1) % N, ring(0) + j])
    for (let i = 0; i < top; i++) for (let j = 0; j < N; j++) {
        const a = ring(i) + j, b = ring(i) + (j + 1) % N, c = ring(i + 1) + (j + 1) % N, d = ring(i + 1) + j
        F.push([a, b, c, d])
    }
    if (tied) { // the frill's top: a fan to a centre point a little lower (the cloth turns in)
        V.push([0, rs[top][0] - 0.02, 0]); const ci = V.length - 1
        for (let j = 0; j < N; j++) F.push([ci, ring(top) + j, ring(top) + (j + 1) % N])
    } else {
        // the seam: front and back of the top ring meet (j and N - j) as quads across it, closing the sack flat
        for (let j = 1; j < N / 2 - 1; j++) F.push([ring(top) + j, ring(top) + j + 1, ring(top) + N - j - 1, ring(top) + N - j])
        F.push([ring(top) + 0, ring(top) + 1, ring(top) + N - 1]) // the ears' ends
        F.push([ring(top) + N / 2 - 1, ring(top) + N / 2, ring(top) + N / 2 + 1])
    }
    // outward winding (the base fan above was written facing up): reverse every face
    for (const f of F) f.reverse()
    // centre the footprint on the origin (the seeded folds are not symmetric)
    const xs = V.map(v => v[0]), zs = V.map(v => v[2]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2
    for (const v of V) { v[0] -= cx; v[2] -= cz }
    return {V, F, obj: V.map(v => `v ${v.map(x => x.toFixed(6)).join(' ')}`).join('\n') + '\n' + F.map(f => `f ${f.map(k => k + 1).join(' ')}`).join('\n') + '\n'}
}

export function build(b) {
    const lod = b.lod, tied = b.params.mouth === 'tied', side = b.params.rest === 'side'
    const N = [32, 16, 12][lod], n = [24, 12, 8][lod]
    // the height that holds 64.8 L, solved on the mesh itself (its girth drawn in to the cloth's)
    // (on the LOD 0 mesh, so every level has the same height)
    let H = 0.7, rs, m
    for (let k = 0; k < 12; k++) { rs = rings(24, H, tied); m = mesh(rs, 32, b.params.seed ?? 3, tied); H *= FILL / meshVolume(m) }
    rs = rings(n, H, tied); m = mesh(rs, N, b.params.seed ?? 3, tied)
    b.run({op: 'import', data: Buffer.from(m.obj).toString('base64'), format: 'obj'})
    b.run({op: 'rename', object: 'object', name: 'body'})
    b.add('body', 'cloth')
    b.smooth.set('body', 50)
    const parts = ['body']
    // the seam: a stitched ridge along the sewn mouth (a thin cord of the cloth), or the cord tying the neck
    if (lod < 2) {
        if (!tied) {
            const top = rs.at(-1), pts = []
            for (let j = 0; j <= N / 2; j++) { const v = m.V[1 + (rs.length - 1) * N + j]; pts.push([v[0], v[1] + 0.003, 0]) }
            // the stitching stops 10 mm short of each ear's tip (so the cord stays inside the sack's outline)
            pts[0][0] -= Math.sign(pts[0][0]) * 0.010; pts.at(-1)[0] -= Math.sign(pts.at(-1)[0]) * 0.010
            b.run({op: 'sweep', name: 'seam', path: pts, radius: 0.005, steps: [8, 5][lod], capEnds: true})
            b.add('seam', 'cloth'); b.allowOverlap('seam', 'body', 'sewn along the mouth: the stitched edge stands on the seam'); parts.push('seam')
            void top
        } else {
            const y = 0.85 * H, R = 0.046
            b.run({op: 'primitive', type: 'torus', name: 'cord', radius: R, tubeRadius: 0.006, segments: [20, 12][lod], tubeSegments: [6, 4][lod], position: [0, y, 0]})
            b.add('cord', 'rope'); b.allowOverlap('cord', 'body', 'tied round the neck, pulled into the cloth'); parts.push('cord')
        }
    } else if (tied) b.dropSlot('rope', 'the 12 mm cord is under a pixel at 18 m')
    if (side) {
        // lying on its side: a quarter turn about z, onto its front (the seam to +x); then down to the ground
        b.run({op: 'transform', object: parts, angle: -Math.PI / 2, axis: 'z', pivot: [0, 0, 0]})
        b.run({op: 'applyTransform', object: parts})
        // after the turn x' = y and y' = -x: down onto its lowest point, centred along x
        const xs = m.V.map(v => v[0]), ys = m.V.map(v => v[1]) // the body's: the origin part
        b.run({op: 'transform', object: parts, move: [-(Math.min(...ys) + Math.max(...ys)) / 2, Math.max(...xs), 0]})
    }
    // checks: the fill, the girth, the base
    const ringPerim = i => { let p = 0; for (let j = 0; j < N; j++) { const q = m.V[1 + i * N + j], o = m.V[1 + i * N + (j + 1) % N]; p += Math.hypot(q[0] - o[0], q[2] - o[2]) } return p }
    const maxPerim = Math.max(...rs.slice(0, -1).map((_, i) => ringPerim(i))) // the built rings, the seam aside
    b.verify('the girth never more than the cloth (1.14 m round)', [], () => ({got: `${maxPerim.toFixed(3)} m`, want: `<= ${GIRTH.toFixed(3)}`, ok: maxPerim <= GIRTH + 0.01}))
    b.verify(`holds 50 kg of wheat: ${(FILL * 1000).toFixed(1)} L ±10%`, [{op: 'measure', mode: 'topology', object: 'body'}], r => {
        const v = r[0]?.data?.[0]?.volume ?? 0
        return {got: `${(v * 1000).toFixed(1)} L`, want: `${(FILL * 900).toFixed(1)} to ${(FILL * 1100).toFixed(1)}`, ok: Math.abs(v - FILL) <= 0.1 * FILL}
    })
    b.verify('the sack is no longer than the cloth (0.94 m)', [], () => ({got: `${H.toFixed(3)} m standing`, want: `<= ${L}`, ok: H <= L}))
    if (!side) {
        // the base lies flat on the ground over at least 0.15 m: a thin probe under it is filled
        b.verify('the base is flat on the ground over 0.15 m', [
            {op: 'primitive', type: 'cube', name: '__base', width: 0.15, height: 0.0005, depth: 0.15, position: [0, 0.0005, 0]},
            {op: 'duplicate', object: '__base', name: '__base-left'},
            {op: 'boolean', object: '__base-left', with: 'body', operation: 'DIFFERENCE', cutters: 'keep'},
            {op: 'measure', mode: 'topology', object: '__base-left'},
            {op: 'delete', object: ['__base', '__base-left']},
        ], r => { const left = r[3]?.data?.[0]?.volume ?? 0; return {got: `${(left * 1e9).toFixed(0)} mm³ of the probe outside the sack`, want: '0', ok: left < 1e-9} })
        b.landmark('stands on its base', 'body', 'min', 'y', 0)
    }
    b.budget([4000, 1200, 450][lod])
    return b
}
