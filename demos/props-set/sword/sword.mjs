/**
 * sword: a longsword (default) and an arming sword (`arming`, the shortsword) (gameplay-set.spec.md 2.1). Sizes and
 * masses from the Met: 2006.564, hand-and-a-half sword, German ca. 1400-1430: 124.8 cm, blade 97.8 cm, 1560 g; cross
 * 25.4 cm from 14.25.1196; 07.53.2, Western European 12th-13th c.: 95.9 cm, blade 81.6 cm, cross 17.1 cm, 1158 g. Blade
 * forms from Oakeshott's typology: XVIa (a fuller over its upper third, then a ridged flattened diamond to an acute
 * point) and X (a wide shallow fuller nearly to a rounded point).
 *
 * Built as a sword is: blade and tang one forging (the tang a tapering bar through the guard, the grip's wooden core
 * and the pommel, peened over a block on the pommel's end), a square-section cross tapering to its tips, cord risers
 * under a leather cover, a wheel pommel (longsword) or a Brazil-nut pommel (arming). The blade is a loft of computed
 * sections: lenticular or ridged, the fuller and a 2 mm secondary edge bevel in the section itself, the edge left 0.3 mm
 * thick. The thickness is tapered (distal taper) and solved, with the base thickness, for the Met's mass and a point of
 * balance 90 mm from the guard (the replicas' 83 to 94 mm); the check measures both on the geometry.
 *
 * Held item (meta.origin 'grip'): the grip socket at the fist's centre (the middle finger, half a hand breadth below
 * the cross), +y up the blade, +z towards the true edge; `support` the second hand (longsword), `tip`, `rest` (lying on
 * the flat).
 */
import {MM, Builder} from '../lib.mjs'
import {Mesh, put, loft, loftClosed, smooth01, massBalance, rest} from '../gameplay-kit/kit.mjs'

export const meta = {id: 'sword', label: 'Longsword (Oakeshott XVIa)', origin: 'grip', colors: {rope: '#6b5a3e'},
    variants: {arming: {params: {type: 'arming'}}}}

const TYPES = {
    longsword: {L: 1.248, blade: 0.978, cross: 0.185, grip: 0.206, w0: 0.036, w85: 0.36, wheel: 0.024, mass: 1.560, guard: [12, 8], fuller: [0.32, 12, 1.5], pommel: 'wheel', risers: 3, point: 'acute', band: [0.070, 0.110]},
    arming: {L: 0.959, blade: 0.816, cross: 0.171, grip: 0.095, w0: 0.055, w85: 0.65, mass: 1.158, guard: [12, 8], fuller: [0.85, 22, 1.2], pommel: 'nut', risers: 2, point: 'round', band: null},
}
const RHO = {steel: 7.85, wood: 0.65, leather: 0.90, cord: 1.2} // g/cm³ (spec 2.2, chosen)
const TUNED = {} // the thickness solved once per type on the LOD 0 meshes, so every level has the same blade

/** the blade's width (m) at t (0 at the shoulders, 1 at the point) */
function width(T, t) {
    if (T.point === 'acute') { const w85 = (T.w85 ?? 0.44) * T.w0; if (t <= 0.85) return T.w0 + (w85 - T.w0) * t / 0.85; const s = (t - 0.85) / 0.15; return w85 * Math.sqrt(Math.max(0, 1 - s * s)) * (1 - 0.35 * s) }
    const w85 = (T.w85 ?? 0.84) * T.w0; if (t <= 0.85) return T.w0 + (w85 - T.w0) * t / 0.85; const s = (t - 0.85) / 0.15; return w85 * Math.sqrt(Math.max(0, 1 - s * s))
}
/** the blade's thickness at t: T0 at the shoulders tapering (exponent p) to T1 at 50 mm from the point, then to the point */
function thick(T, t, T0, p) {
    const tE = 1 - 0.05 / T.blade, T1 = T.point === 'acute' ? 2.5 * MM : 2.0 * MM
    if (t <= tE) return T1 + (T0 - T1) * (1 - t / tE) ** p
    return T1 * (1 - 0.8 * (t - tE) / (1 - tE))
}

/** the blade's section at t: points [z, x] round it, from the edge (+z) over the +x face and back under */
function section(T, t, T0, p, lod) {
    const w = width(T, t), th = thick(T, t, T0, p), hw = w / 2
    const [fEnd, fwmm, fdmm] = T.fuller
    const fw = Math.min(fwmm * MM, 0.55 * w), bev = Math.min(2 * MM, 0.22 * hw), ub = hw - bev
    // the fuller fades in over the first 1% and out over the last 0.06 of its length
    const fd = fdmm * MM * smooth01(0, 0.01, t) * (1 - smooth01(fEnd - 0.06, fEnd, t))
    // XVIa: lenticular (a hexagon-ish flat) with the fuller, turning into a ridged flattened diamond below it
    const dia = T.point === 'acute' ? smooth01(fEnd - 0.05, fEnd + 0.12, t) : 0
    const face = u => {
        const a = Math.abs(u) / hw
        const len = th / 2 * (1 - a * a) ** 0.75, dm = th / 2 * (1 - a)
        let v = len * (1 - dia) + dm * dia
        if (Math.abs(u) < fw / 2) v -= fd * (1 - (2 * u / fw) ** 2)
        return Math.max(v, 0.3 * MM)
    }
    const eh = 0.15 * MM // half the edge's 0.3 mm flat
    const us = lod === 0 ? [hw, ub, ub - 0.3 * (ub - fw / 2), ub - 0.7 * (ub - fw / 2), fw / 2, fw / 4, 0] : lod === 1 ? [hw, ub, (ub + fw / 2) / 2, fw / 2, 0] : [hw, 0.75 * hw, 0.4 * hw, 0]
    const half = [...us, ...us.slice(0, -1).reverse().map(u => -u)] // +edge to -edge
    const top = half.map((u, i) => [u, i === 0 || i === half.length - 1 ? eh : Math.max(eh, face(u))])
    const bot = [...top].reverse().map(([u, v]) => [u, -v])
    return [...top, ...bot]
}

export function build(b) {
    const lod = b.lod, type = b.params.type ?? 'longsword', T = TYPES[type], steel = 'steel-polished'
    // the layout along y (spec 2.1): the guard's grip side 45 mm above the fist's centre (half a 90 mm hand breadth)
    const gT = T.guard[0] * MM, yG0 = 0.045, yG1 = yG0 + gT, yB0 = yG1, yTip = yB0 + T.blade
    const yP0 = yTip - T.L + (T.pommel === 'wheel' ? 2 * T.wheel : 0.032) + 4 * MM // the pommel's top: the grip's length follows from the overall length
    const pommelH = T.pommel === 'wheel' ? 2 * T.wheel : 0.032, PEEN = 4 * MM
    const yPeen1 = yP0 - pommelH, yEnd = yPeen1 - PEEN
    // rings along the blade: dense at the shoulders, the fuller's end and the point
    const ts = []
    const nR = [48, 22, 8][lod]
    for (let i = 0; i <= nR; i++) ts.push(i / nR)
    // (rings where the fuller check reads the sections, and dense at the fuller's end and the point)
    const fT = [0.15, T.fuller[0] - 0.07, T.fuller[0] + 0.03]
    if (lod < 2) for (const extra of [...fT, T.fuller[0] - 0.06, T.fuller[0] - 0.03, T.fuller[0], 0.86, 0.9, 0.94, 0.97, 0.99]) if (extra < 1) ts.push(extra)
    ts.sort((a, c) => a - c)
    const tsU = ts.filter((t, i) => i === 0 || t - ts[i - 1] > 1e-4).filter(t => t < 0.999)
    // tune the thickness (T0 and the taper's exponent p) for the mass and a 90 mm point of balance, on the meshes
    const bladeMesh = (T0, p, L) => {
        const rings = tsU.map(t => section(T, t, T0, p, L).map(([z, x]) => [x, yB0 + t * T.blade, z]))
        return loft([...rings, [[0, yTip, 0]]])
    }
    const parts = {}
    // the hilt's meshes do not depend on the blade's thickness
    // tang: 14 -> 8 mm wide (z), 5 mm thick, from the shoulders to the peen block's top
    const tang = loft([yB0, yEnd + PEEN].map((y, i) => { const w = (i === 0 ? 14 : 8) * MM / 2; return [[2.5 * MM, y, w], [-2.5 * MM, y, w], [-2.5 * MM, y, -w], [2.5 * MM, y, -w]] }))
    // the guard: square section 14 (or 12) mm at the centre (flat where the blade sits), 9 (8) at the tips, faceted ends
    const half = T.cross / 2, g0 = T.guard[0] * MM / 2, g1 = T.guard[1] * MM / 2, yc = (yG0 + yG1) / 2
    const gz = [-half, -half + 1.5 * MM, -0.6 * half, -0.026, 0.026, 0.6 * half, half - 1.5 * MM, half]
    const gs = z => { const a = Math.abs(z); return a <= 0.026 ? g0 : g0 + (g1 - g0) * (a - 0.026) / (half - 0.026) }
    const guard = loft(gz.map((z, i) => { const s = gs(z) - (i === 0 || i === gz.length - 1 ? 1.5 * MM : 0); return [[s, yc - s, z], [-s, yc - s, z], [-s, yc + s, z], [s, yc + s, z]] }))
    // the grip: a wooden core (oval), cord risers, a leather cover 1.2 mm over them
    const nG = [16, 10, 8][lod], gl = yG0 - yP0
    const coreR = y => { // half-axes of the core [z, x] at y: an elongated barrel, waisted on the longsword
        const s = (y - yP0) / gl
        const swell = T.risers === 3 ? 1 + 0.04 * Math.sin(Math.PI * s) - 0.08 * Math.exp(-(((s - 0.5) / 0.22) ** 2)) : 1 + 0.06 * Math.sin(Math.PI * s)
        return [(15 - 1.2) * MM * swell, (12 - 1.2) * MM * swell]
    }
    const rY = Array.from({length: T.risers}, (_, k) => yP0 + gl * (k + 1) / (T.risers + 1))
    const bump = y => lod === 2 ? 0 : rY.reduce((s, r) => s + 1.5 * MM * Math.exp(-(((y - r) / (2.2 * MM)) ** 2)), 0)
    const gy = []
    const nY = [22, 10, 5][lod]
    for (let i = 0; i <= nY; i++) gy.push(yP0 + gl * i / nY)
    for (const r of lod === 0 ? rY : []) for (const d of [-3, -1.5, 0, 1.5, 3]) gy.push(r + d * MM)
    gy.sort((a, c) => a - c)
    const gyU = gy.filter((y, i) => i === 0 || y - gy[i - 1] > 0.2 * MM)
    const ell = (y, a, c, extra = () => 0) => Array.from({length: nG}, (_, j) => { const th = 2 * Math.PI * j / nG, e = extra(th); return [(c + e) * Math.sin(th), y, (a + e) * Math.cos(th)] })
    const core = loft(gyU.map(y => ell(y, ...coreR(y))))
    // the seam down the back (-z: away from the true edge) stands 0.5 mm (LOD 0)
    const seam = th => lod === 0 ? 0.5 * MM * Math.exp(-(((Math.abs(th) - Math.PI) / 0.12) ** 2)) : 0
    const wrapIn = gyU.map(y => { const [a, c] = coreR(y); return ell(y, a + bump(y), c + bump(y)) })
    const wrapOut = gyU.map(y => { const [a, c] = coreR(y); return ell(y, a + bump(y) + 1.2 * MM, c + bump(y) + 1.2 * MM, seam) })
    const wrap = loftClosed([...wrapOut, ...[...wrapIn].reverse()])
    // the pommel: a wheel (a disc in the blade's plane, faces recessed 3 mm, rim chamfered) or a Brazil nut
    let pommel
    if (T.pommel === 'wheel') {
        const R = T.wheel, H2 = 0.016, yc2 = yP0 - R, nW = [32, 16, 8][lod] // Ø 48 (the Met photo, solved camera), 32 mm thick (for the mass: chosen)
        const prof = lod === 2 ? [[0, -H2], [R, -H2], [R, H2], [0, H2]] : [[0, -H2 + 4 * MM], [R - 0.0095, -H2 + 4 * MM], [R - 0.0075, -H2], [R - 2 * MM, -H2], [R, -H2 + 2 * MM], [R, H2 - 2 * MM], [R - 2 * MM, H2], [R - 0.0075, H2], [R - 0.0095, H2 - 4 * MM], [0, H2 - 4 * MM]]
        pommel = loft(prof.map(([r, x]) => r === 0 ? [[x, yc2, 0]] : Array.from({length: nW}, (_, j) => { const a = 2 * Math.PI * j / nW; return [x, yc2 + r * Math.cos(a), r * Math.sin(a)] })))
    } else {
        const nW = [24, 12, 8][lod], ys = [0, 0.08, 0.25, 0.5, 0.75, 0.92, 1].filter((_, i) => lod < 2 || i % 2 === 0 || i === 6)
        // the nut's top is a small flat where it meets the grip; its end comes to a point under the peen
        pommel = loft(ys.map((s, i) => { const y = yP0 - s * pommelH, e = i === 0 ? 0.62 : i === ys.length - 1 ? 0 : Math.sin(Math.PI * s) ** 0.4; return e === 0 ? [[0, y, 0]] : ell(y, 0.025 * e, 0.012 * e) }))
    }
    // tune T0 and p (on the LOD 0 meshes: a coarser level takes the same numbers)
    if (lod !== 0 && !TUNED[type]) build(new Builder(0, {type}))
    const best = TUNED[type] ?? {err: Infinity}
    const tangKg = Math.abs(tang.volume()) * 1e6 * RHO.steel / 1000, tangC = tang.centroid()[1]
    const fixed = [[guard, RHO.steel], [pommel, RHO.steel], [core, RHO.wood], [wrap, RHO.leather]].map(([m, rho]) => [Math.abs(m.volume()) * 1e6 * rho / 1000, m.centroid()[1]])
    // the target balance: 90 mm (the replicas' 83 to 94 mm) for the longsword; the arming sword's is reported, aimed at
    // 140 mm (chosen: no source read)
    if (!TUNED[type]) {
        const aim = T.band ? 0.090 : 0.140
        // (the arming sword's base no thicker than 7 mm: X blades are flat)
        for (let T0 = 4 * MM; T0 <= (T.band ? 9.5 : 7) * MM; T0 += 0.25 * MM) for (let p = 0.3; p <= 4; p += 0.1) {
            const bm = bladeMesh(T0, p, 0), kg = Math.abs(bm.volume()) * 1e6 * RHO.steel / 1000, cy = bm.centroid()[1]
            const all = [[kg, cy], [tangKg, tangC], ...fixed], m = all.reduce((s, [k]) => s + k, 0), pob = all.reduce((s, [k, c]) => s + k * c, 0) / m - yB0
            const err = ((m - T.mass) / T.mass) ** 2 * 4 + ((pob - aim) / 0.02) ** 2 * (T.band ? 1 : 0.001)
            if (err < best.err) Object.assign(best, {err, T0, p, pob})
        }
        TUNED[type] = best
    }
    const blade = bladeMesh(best.T0, best.p, lod)
    put(b, 'blade', steel, blade, {smooth: 25})
    put(b, 'tang', steel, tang, {smooth: 20})
    b.touches('tang', 'blade', 'one forging: the tang runs on from the shoulders')
    put(b, 'guard', steel, guard, {smooth: 20})
    put(b, 'grip-core', 'wood-raw', core, {smooth: 40})
    put(b, 'grip-wrap', 'leather', wrap, {smooth: 40})
    put(b, 'pommel', steel, pommel, {smooth: 35})
    b.box('peen', steel, [-5 * MM, yEnd, -5 * MM], [5 * MM, yEnd + PEEN, 5 * MM], {round: 1 * MM})
    // the tang's way through the guard, the core and the pommel: cut with copies of the tang
    for (const p of ['guard', 'grip-core', 'pommel']) { b.run({op: 'duplicate', object: 'tang', name: `tang-cut-${p}`}); b.cut(p, [`tang-cut-${p}`]) }
    b.touches('blade', 'guard', 'the shoulders on the cross'); b.touches('tang', 'guard', 'through its slot'); b.touches('tang', 'grip-core', 'between the core\'s halves')
    b.touches('tang', 'pommel', 'through the pommel'); b.touches('tang', 'peen', 'peened over the block'); b.touches('peen', 'pommel', 'on the pommel\'s end')
    b.touches('grip-wrap', 'grip-core', 'the leather glued over the core'); b.touches('grip-wrap', 'guard', 'up to the cross'); b.touches('grip-wrap', 'pommel', 'down to the pommel')
    b.touches('grip-core', 'guard', 'against the cross'); b.touches('grip-core', 'pommel', 'on the pommel')
    b.allowOverlap('tang', 'grip-wrap', 'boxes only: inside the core'); b.allowOverlap('blade', 'grip-wrap', 'boxes only')
    const dens = {blade: RHO.steel, tang: RHO.steel, guard: RHO.steel, 'grip-core': RHO.wood, 'grip-wrap': RHO.leather, pommel: RHO.steel, peen: RHO.steel}
    const yb = {blade: [yB0, yTip], tang: [yEnd + PEEN, yB0], guard: [yG0, yG1], 'grip-core': [yP0, yG0], 'grip-wrap': [yP0, yG0], pommel: [yPeen1, yP0], peen: [yEnd, yPeen1]}
    if (lod === 0) for (const [k, r] of rY.entries()) {
        // a cord riser: a ring 1.5 mm proud of the core, sunk 1 mm into it (bound into a groove), under the leather
        const ys2 = [-3, -1.5, 0, 1.5, 3].map(d => r + d * MM)
        const out = ys2.map(y => { const [a, c] = coreR(y); return ell(y, a + bump(y), c + bump(y)) }), inn = ys2.map(y => { const [a, c] = coreR(y); return ell(y, a - 1 * MM, c - 1 * MM) })
        put(b, `riser-${k}`, 'rope', loftClosed([...out, ...[...inn].reverse()]), {smooth: 40})
        b.allowOverlap(`riser-${k}`, 'grip-core', 'bound into a groove of the core'); b.touches(`riser-${k}`, 'grip-wrap', 'under the leather')
        b.allowOverlap(`riser-${k}`, 'tang', 'boxes only'); dens[`riser-${k}`] = RHO.cord; yb[`riser-${k}`] = [r - 3.5 * MM, r + 3.5 * MM]
    }
    if (lod === 0) for (const [k, y] of [[0, yG0 - 3 * MM], [1, yP0 + 3 * MM]]) {
        // a thong binding twisted round each end of the cover
        const [a, c] = coreR(y), r0 = (a + c) / 2 + bump(y) + 1.2 * MM
        b.run({op: 'primitive', type: 'torus', name: `binding-${k}`, radius: r0 + 0.6 * MM, tubeRadius: 0.8 * MM, segments: nG, tubeSegments: 6, position: [0, y, 0]})
        b.run({op: 'transform', object: `binding-${k}`, scale: [c / a, 1, 1]}); b.run({op: 'applyTransform', object: `binding-${k}`})
        b.add(`binding-${k}`, 'leather'); b.smooth.set(`binding-${k}`, 50)
        b.allowOverlap(`binding-${k}`, 'grip-wrap', 'bound round the cover\'s end, pulled into it'); b.allowOverlap(`binding-${k}`, 'grip-core', 'boxes only'); b.allowOverlap(`binding-${k}`, 'tang', 'boxes only')
        dens[`binding-${k}`] = RHO.leather; yb[`binding-${k}`] = [y - 2 * MM, y + 2 * MM]
    }
    if (lod > 0) b.dropSlot('rope', 'the cord risers are inside the leather: at LOD 1 they are its shape only')
    // the fuller: a groove below the chord of its edges inside its length, none past its end (LOD 0 and 1)
    if (lod < 2) b.verify(`the fuller runs to ${T.fuller[0]} of the blade`, [{op: 'inspect', object: 'blade', detail: true, limit: 1000000}], r => {
        const V = r[0]?.data?.vertices ?? []
        return fT.map((t, i) => {
            const y = yB0 + t * T.blade, ring = V.filter(v => Math.abs(v[1] - y) < 0.05 * MM && v[0] > 0)
            const fw = Math.min(T.fuller[1] * MM, 0.55 * width(T, t)), at = z => ring.reduce((m, v) => Math.abs(Math.abs(v[2]) - z) < 0.02 * MM ? Math.max(m, v[0]) : m, -1)
            const g = (at(fw / 2) - at(0))
            const inside = i < 2
            return {label: `at ${t.toFixed(2)} of the blade`, got: `groove ${(g / MM).toFixed(2)} mm under its edges`, want: inside ? '> 0.5 (in the fuller)' : '< 0 (past it: the ridge)', ok: inside ? g > 0.5 * MM : g < 0}
        })
    })
    // sockets
    b.socket('grip', 'tang', [0, 0, 0])
    if (T.risers === 3) b.socket('support', 'tang', [0, yP0 + 0.045, 0])
    b.socket('tip', 'blade', [0, yTip - 4 * MM, 0])
    rest(b, [T.pommel === 'wheel' ? -0.016 : -0.011, (yEnd + yTip) / 2, 0], [1, 0, 0], [0, 1, 0])
    // checks
    b.landmark('overall length', 'blade', 'max', 'y', yTip, 0.5 * MM)
    b.landmark('overall length (the peen\'s end)', 'peen', 'min', 'y', yTip - T.L, 2 * MM)
    b.landmark('blade length (from the cross)', 'blade', 'size', 'y', T.blade, 2 * MM)
    b.landmark('cross width', 'guard', 'size', 'z', T.cross, 1 * MM)
    b.landmark('grip length (cross to pommel)', 'grip-wrap', 'size', 'y', T.grip, 0.5 * MM)
    b.sectionWidth('blade width at the shoulders', 'blade', yB0, 'z', T.w0, 0.5 * MM)
    b.landmark('the tang runs from the shoulders', 'tang', 'max', 'y', yB0, 0.05 * MM)
    b.landmark('... to under the peen', 'tang', 'min', 'y', yEnd + PEEN, 0.05 * MM)
    massBalance(b, `mass and balance (${T.band ? 'balance 70 to 110 mm' : 'balance reported'}; T0 ${(best.T0 / MM).toFixed(2)} mm, taper ${best.p.toFixed(1)})`, dens,
        {axis: 'y', lo: yEnd - 1 * MM, hi: yTip + 1 * MM, n: 40, ref: yB0, mass: T.mass, tol: 0.08, band: T.band, bounds: yb})
    b.budget([9000, 3600, 1200][lod])
    return b
}
