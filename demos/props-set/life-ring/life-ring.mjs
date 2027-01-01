/**
 * life-ring: a SOLAS lifebuoy with its grabline (boats-set.spec.md 1.13), lying flat on the ground.
 *
 * Truth: IMO LSA Code (MSC.48(66)) 2.1.1: outer diameter not more than 800 mm, inner not less than 400 mm; "a grabline not
 * less than 9.5 mm in diameter and not less than 4 times the outside diameter of the body of the buoy in length ...
 * secured at four equidistant points around the circumference of the buoy to form four equal loops". Chosen within it:
 * 750 / 440 mm, a round section 155 mm, the grabline 9.5 mm and 3.0 m (4 x 0.75 m), four retro-reflective bands 50 mm
 * wide, proud 0.5 mm.
 *
 * Built as the ring is made and worn: the foam body as a chain of sectors round its circle (orange body, the four bands
 * 0.5 mm proud of it, the four seizings 4 mm proud where the line is secured), each sector a closed solid sharing its
 * end faces with the next; the grabline one closed line lying on the ground in four loops, passing over each seizing.
 */
import {MM} from '../lib.mjs'
import {grid, outward, tube, importMesh, len, sub} from '../hull-kit/mesh.mjs'

const OD = 0.750, ID = 0.440, R0 = (OD + ID) / 4, RS = (OD - ID) / 4 // the section's centre radius and radius
const BAND_W = 0.050, BAND_T = 0.5 * MM, SEIZE_W = 0.020, SEIZE_T = 4 * MM
const LINE_R = 9.5 * MM / 2, LINE_L = 4 * 0.750 // the grabline: four outside diameters

export const meta = {id: 'life-ring', label: 'Lifebuoy (SOLAS, 750 mm)', colors: {}}

/** the section polygon at radius rho about the section centre: [radial, y] points (a circle, or LOD 2's hexagon with exact extents) */
function section(rho, sides) {
    if (sides === 6) return [[rho, 0], [rho / 2, rho], [-rho / 2, rho], [-rho, 0], [-rho / 2, -rho], [rho / 2, -rho]]
    return Array.from({length: sides}, (_, j) => { const a = 2 * Math.PI * j / sides; return [rho * Math.cos(a), rho * Math.sin(a)] })
}
let YC = RS + SEIZE_T // the section centre's height: the ring lies on its four seizings (LOD 2: on its bands)

/** a sector of the ring from angle a0 to a1 (about +y, from +x), its section radius rho, capped at both ends */
function sector(a0, a1, rho, sides, step, even = false) {
    let n = Math.max(1, Math.ceil((a1 - a0) / step - 1e-9))
    if (even && n % 2) n++ // a ring of vertices at the middle (a band on an axis gives the true diameter)
    const sec = section(rho, sides), rings = []
    for (let k = 0; k <= n; k++) {
        const a = a0 + (a1 - a0) * k / n
        rings.push(sec.map(([u, v]) => [(R0 + u) * Math.cos(a), YC + v, -(R0 + u) * Math.sin(a)]))
    }
    return outward(grid(rings, {closed: true, capStart: true, capEnd: true}))
}

/**
 * The grabline's path in one loop, s from 0 (a seizing, at 45°) to 1 (the next, at 135°): it hangs from the seizing
 * round the body's outer lower quarter (0.2 mm clear of the seizing's radius) to the ground, then lies on the ground in
 * an arc out to `reach` at the loop's middle and back. Returns [x, y, z].
 */
const D = RS + SEIZE_T + LINE_R + 0.2 * MM, S_WRAP = 0.12
const psi1 = () => Math.asin((LINE_R - YC) / D)
function linePoint(s, reach) {
    const PSI1 = psi1()
    const h = s <= 0.5 ? s : 1 - s // symmetric about the loop's middle
    let u, v
    if (h <= S_WRAP) { const psi = PSI1 * h / S_WRAP; u = D * Math.cos(psi); v = D * Math.sin(psi) }
    else { const u1 = D * Math.cos(PSI1); u = u1 + (reach - u1) * Math.sin(Math.PI / 2 * (h - S_WRAP) / (0.5 - S_WRAP)); v = LINE_R - YC }
    const a = Math.PI / 4 + Math.PI / 2 * s, r = R0 + u
    return [r * Math.cos(a), YC + v, -r * Math.sin(a)]
}

export function build(b) {
    const lod = b.lod
    YC = RS + (lod < 2 ? SEIZE_T : BAND_T)
    const sides = [16, 8, 6][lod], step = 2 * Math.PI / [40, 24, 8][lod]
    const hb = BAND_W / 2 / (R0 + RS), hs = SEIZE_W / 2 / (R0 + RS) // half-angles on the outer circumference
    // bands at 0, 90, 180, 270 degrees (the loops' middles); seizings at 45 + k 90 (the line's four securing points).
    // LOD 2: the seizings (20 mm, 1.1 px at 18 m) join the body's sectors
    const cuts = []
    for (let k = 0; k < 4; k++) {
        const ab = k * Math.PI / 2, as = ab + Math.PI / 4
        cuts.push([ab - hb, ab + hb, 'band', k])
        if (lod < 2) cuts.push([ab + hb, as - hs, 'ring', 2 * k], [as - hs, as + hs, 'seize', k], [as + hs, ab + Math.PI / 2 - hb, 'ring', 2 * k + 1])
        else cuts.push([ab + hb, ab + Math.PI / 2 - hb, 'ring', 2 * k])
    }
    const ringParts = []
    for (const [a0, a1, kind, k] of cuts) {
        const rho = RS + (kind === 'band' ? BAND_T : kind === 'seize' ? SEIZE_T : 0)
        const name = `${kind === 'seize' ? 'seizing' : kind}-${k}`
        importMesh(b, name, kind === 'band' ? 'reflective' : kind === 'seize' ? 'rope' : 'plastic-orange', sector(a0, a1, rho, sides, step, kind === 'band' && lod < 2), {smooth: 50})
        ringParts.push(name)
    }
    // neighbouring sectors share their end faces
    for (let i = 0; i < ringParts.length; i++) b.touches(ringParts[i], ringParts[(i + 1) % ringParts.length], 'neighbouring sectors of the ring: they meet face to face')
    b.allowOverlap('ring-*', 'ring-*', 'boxes only: sectors round one circle'); b.allowOverlap('band-*', 'ring-*', 'boxes only')
    b.allowOverlap('band-*', 'band-*', 'boxes only'); b.allowOverlap('seizing-*', '*', 'boxes only (checked as touches with its neighbours and the line)')
    for (const p of ['ring-*', 'band-*']) b.allowOverlap(p, 'seizing-*', 'boxes only')

    // the grabline: its loops' reach solved so each loop is 0.75 m (on a fine polyline)
    const fineLoop = reach => Array.from({length: 401}, (_, i) => linePoint(i / 400, reach))
    const plen = pts => pts.slice(1).reduce((s, p, i) => s + len(sub(p, pts[i])), 0)
    // (solved with the ring on its seizings, as at LOD 0, so every level reaches as far)
    const yc = YC; YC = RS + SEIZE_T
    let lo = D * Math.cos(psi1()), hi = 0.5 // the reach: the radial offset of the loop's middle from the section centre
    for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (plen(fineLoop(m)) < LINE_L / 4) lo = m; else hi = m }
    const reach = (lo + hi) / 2, solvedL = 4 * plen(fineLoop(reach))
    YC = yc
    // this level's samples along one loop (dense on the hanging part, so a chord never cuts into the body)
    const half = [[0, 0.03, 0.06, 0.09, 0.12, 0.18, 0.25, 0.33, 0.41], [0, 0.04, 0.08, 0.12, 0.25, 0.38], [0]][lod]
    const ss = [...half, ...[...half].reverse().map(h => 1 - h).filter(s => s < 1)]
    if (lod === 2) ss.splice(1, 0, 0.5)
    else ss.splice(half.length, 0, 0.5)
    const pts = []
    for (let k = 0; k < 4; k++) for (const s of ss) { const p = linePoint(s, reach), a = k * Math.PI / 2; pts.push([p[0] * Math.cos(a) + p[2] * Math.sin(a), p[1], -p[0] * Math.sin(a) + p[2] * Math.cos(a)]) }
    const lineSides = [6, 4, 3][lod], phase = [0.5, 0, 0.75][lod] // a vertex straight down where the line lies on the ground
    const line = tube(pts, LINE_R, lineSides, {closed: true, phase})
    const lift = -Math.min(...line.V.map(v => v[1])) // the polygon's lowest corner onto the ground (under 0.5 mm)
    line.V.forEach(v => { v[1] += lift })
    importMesh(b, 'grabline', 'rope', line, {smooth: 50})
    b.allowOverlap('grabline', 'ring-*', 'boxes only: the loops lie round the ring'); b.allowOverlap('grabline', 'band-*', 'boxes only')
    for (const p of ['ring-*', 'band-*']) b.touches('grabline', p, 'the line lies round the ring, clear of it')
    for (let k = 0; k < (lod < 2 ? 4 : 0); k++) b.touches('grabline', `seizing-${k}`, 'the line hangs from its seizing')

    // ---- checks ----
    const all = ringParts
    b.verify('outer diameter (LSA Code: not more than 800 mm): the bands\' extent less their 0.5 mm', [{op: 'measure', mode: 'bounds', object: all.filter(n => n.startsWith('band'))}], r => {
        const bs = r[0].data, min = Math.min(...bs.map(x => x.min[0])), max = Math.max(...bs.map(x => x.max[0])), d = max - min - 2 * BAND_T
        const tol = [0.5 * MM, 0.000863 * 6, 0.000863 * 18][lod] // LOD 1 and 2: one pixel at their switch distances
        return {got: `${(d / MM).toFixed(1)} mm`, want: `750.0 ±${(tol / MM).toFixed(1)} (<= 800)`, ok: Math.abs(d - OD) <= tol}
    })
    // the hole: a cylinder 2 mm under the inner diameter is clear of the body (the sectors and bands made one), one 2 mm
    // over meets it
    const dtol = [1 * MM, 0.000863 * 6, 0.000863 * 18][lod] // LOD 1 and 2: their facets, within a pixel at the switch distance
    const body = all.filter(n => n.startsWith('ring') || n.startsWith('band'))
    const probe = (tag, d) => [
        {op: 'primitive', type: 'cylinder', name: `__hole-${tag}`, radius: d / 2, height: 0.4, axis: 'y', segments: 256, position: [0, 0.1, 0]},
        {op: 'boolean', object: `__hole-${tag}`, with: '__body', operation: 'INTERSECT', cutters: 'keep'}]
    b.verify('inner diameter (LSA Code: not less than 400 mm): a probe 1 mm (LOD 1, 2: 1 px) under it clear of the body, one over it meets it (at the seizings 432 mm)', [
        {op: 'duplicate', object: body[0], name: '__body'}, {op: 'boolean', object: '__body', with: body.slice(1), operation: 'UNION', cutters: 'keep'},
        ...probe('in', ID - 2 * dtol), ...probe('out', ID + 2 * dtol),
        {op: 'measure', mode: 'topology', object: ['__hole-in', '__hole-out', '__body', ...body]},
        {op: 'delete', object: ['__hole-in', '__hole-out', '__body']},
    ], r => { // the union keeps every part's volume (no part dropped)
        const t = r.at(-2).data, tris = tag => t.filter(x => x.name === `__hole-${tag}`).reduce((s, x) => s + (x.tris ?? 0), 0)
        const vU = t.find(x => x.name === '__body').volume, vS = t.filter(x => body.includes(x.name)).reduce((s, x) => s + x.volume, 0), okU = Math.abs(vU / vS - 1) < 1e-3
        return {got: `${((ID - 2 * dtol) / MM).toFixed(0)} probe ${tris('in') ? 'meets' : 'clear'}, ${((ID + 2 * dtol) / MM).toFixed(0)} probe ${tris('out') ? 'meets' : 'clear'}; the union ${okU ? 'keeps' : 'loses'} the parts' volume`, want: 'clear, meets, keeps', ok: !tris('in') && tris('out') > 0 && okU}
    })
    const loops = [0, 1, 2, 3].map(k => { const n = ss.length; let s = 0; for (let i = 0; i < n; i++) s += len(sub(pts[(k * n + i + 1) % pts.length], pts[k * n + i])); return s })
    const L = loops.reduce((a, v) => a + v, 0)
    b.verify('grabline length (LSA Code: not less than 4 x the outer diameter, 3.000 m)', [], () => ({got: `${L.toFixed(3)} m on this level's line (solved: ${solvedL.toFixed(3)} m)`, want: '>= 2.990 (LOD 0; chords at LOD 1 and 2)', ok: lod > 0 || L >= LINE_L - 0.010}))
    b.verify('four equal loops', [], () => { const d = Math.max(...loops) - Math.min(...loops); return {got: `${loops.map(v => v.toFixed(3)).join(', ')} m`, want: 'equal ±1 mm', ok: d <= 1 * MM} })
    b.verify('grabline diameter (LSA Code: not less than 9.5 mm)', [], () => ({got: `${(2 * LINE_R / MM).toFixed(1)} mm`, want: '>= 9.5', ok: 2 * LINE_R >= 9.5 * MM - 1e-9}))
    b.budget([3000, 1200, 300][lod])
    return b
}
