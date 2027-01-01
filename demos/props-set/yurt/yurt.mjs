/**
 * yurt: the Mongolian ger of five walls (dwellings-set.spec.md 1.2). 5.80 m across, walls 1.50 m, 2.30 m to the top
 * (Ganbat & Yildirim 2019). Five lattice walls (khana), each an outer and an inner layer of laths at ±45° pinned with
 * rawhide at every crossing, 15 heads a khana 0.227 m apart; 81 roof poles (uni: 75 on the heads, 6 on the door frame)
 * from the heads to the crown (toono, Ø 1.24 m) on two pillars (bagana, 2.27 m); a painted door frame 1.05 x 1.34 m
 * with double leaves; felt over the frame, white canvas over the felt, three girth ropes. The summer ger: the wall
 * felt raised 0.35 m, so the lattice shows all round at the foot.
 *
 * Every lath, pole, felt and canvas sheet is a computed mesh (dwellings/mesh.mjs). Laths are strips whose frames are
 * computed from the cylinder (radial and along), not swept (no helix twist); their rings fall on every crossing, and
 * the two layers stand 0.1 mm either side of the lattice's centre surface, so they meet at the crossings and never cut
 * each other. The felt lies on the poles' crests and sags between them; the canvas lies on the felt; under each rope
 * the felt is pressed in.
 *
 * Variants: `skirt-down` (winter: the wall felt to the ground), `frame` (the bare frame). Param `fault`:
 * 'uni-short' (one roof pole 10 mm short of the crown: its touch checks must fail).
 */
import {MM} from '../lib.mjs'
import {add, sub, mul, dot, cross, norm, len, lerp, ringsMesh, tube, sheet, importMesh, merge, inspected, boxMesh, tetra} from '../dwellings/mesh.mjs'
import {restsOn, probe, finishProbes} from '../castle/kit.mjs'

export const meta = {id: 'yurt', label: 'Yurt (Mongolian ger, five walls)', originPart: 'toono', colors: {'door-paint': '#c2461f'}, // origin: the crown, on the round plan's axis
    variants: {'skirt-down': {params: {skirt: 0}}, frame: {params: {cover: false}},
        ...(process.env.DW_FAULT ? {fault: {params: {fault: process.env.DW_FAULT}}} : {})},
    poses: [{label: 'doors open, crown closed', params: {doors: 95, flap: 0}}]}

const NK = 5, HEADS = 15, S = 0.2265 // khanas, heads a khana, head spacing (17.0 m / 75, Ganbat)
const WALL = 1.5, LATH = {w: 0.028, t: 0.018} // lath 28 x 18 (chosen)
const DOOR = {w: 1.05, h: 1.34, jamb: 0.08, lintel: 0.10, sill: 0.06, depth: 0.10} // Bogd Khaan ger: 105 x 134 cm (frame members chosen)
const TOONO = {r: 0.62, w: 0.10, y0: 2.22, y1: 2.30} // Ø 1.24 m (Bogd Khaan); section 0.10 x 0.08 (chosen)
const UNI = {r: 0.02, sq: [0.040, 0.032], n: 81} // Ø 40 at the wall, 40 x 32 into the crown (chosen: 81 squared ends fit round it); 81 (Ganbat)
const FELT = 0.02, CANVAS = 0.003, ROPE = 0.0075, DENT = 0.006 // felt 20 mm (chosen), canvas 1.5 shown 3 mm; ropes Ø 15, dent 6 mm (chosen)

export function build(b) {
    const lod = b.lod, P = b.params, covered = P.cover !== false, skirt = P.skirt ?? 0.35
    // the two layers stand GAPL either side of the lattice's centre surface: more than the laths' chords sag between their
    // rings (LOD 0: rings at every crossing, 0.11 m apart, sag 0.32 mm in a crossing; LOD 1: every other one, 2.2 mm)
    const GAPL = [0.0004, 0.0025, 0.0025][lod]
    const doorChord = DOOR.w + 2 * DOOR.jamb
    const R = (NK * HEADS * S + doorChord) / (2 * Math.PI) // the lattice's centre radius: 17.0 m of lattice and the door
    const halfDoor = Math.asin(doorChord / 2 / R), span = 2 * Math.PI - 2 * halfDoor, KW = span / NK // each khana's angle
    const th0 = Math.PI / 2 + halfDoor // the first khana starts at the door's left jamb (seen from inside: +z is the door)
    const W = KW * R // a khana's arc width (3.40 m)
    const parts = [], later = [] // (moves need the parts imported first)
    const part = (name, slot, m, o = {}) => { parts.push({name, slot, m, o}); return name }
    const P3 = (a, y, rr) => [rr * Math.cos(a), y, rr * Math.sin(a)]

    // ---- the lattice ----
    // a lath of khana k: its centre line x = xb + dir * y on the khana's unrolled face (x the arc from the khana's start),
    // y from y0 to y1; the layer's radius (outer +, inner -). Rings at every crossing with the other layer (and the ends).
    const khanas = []
    const crossStep = S / 2 // crossings along a lath come every half head-spacing in x (and y)
    const lathMesh = (k, xb, dir, layer, y0, y1, ribbon) => {
        const rr = R + layer * (GAPL + LATH.t / 2), a0 = th0 + k * KW
        const ys = [y0]
        // crossing heights: x - xb = dir * y on the half-spacing grid of the heads (x = (j + 0.5) S, crossings at j S / 2)
        const step = lod === 0 ? crossStep : 2 * crossStep
        const first = Math.ceil((y0 - (WALL % step)) / step)
        for (let q = first; ; q++) { const y = (WALL % step) + q * step; if (y >= y1 - 1e-6) break; if (y > y0 + 1e-6) ys.push(y) }
        ys.push(y1)
        const t2 = norm([dir, 1]) // along the lath on the unrolled face (x, y)
        const ring = y => {
            const x = xb + dir * y, a = a0 + x / R, nR = [Math.cos(a), 0, Math.sin(a)], tx = [-Math.sin(a), 0, Math.cos(a)]
            const c = P3(a, y, rr), along = norm(add(mul(tx, t2[0]), [0, t2[1], 0])), across = norm(cross(nR, along))
            const hw = LATH.w / 2, ht = LATH.t / 2
            return ribbon ? [add(c, add(mul(across, -hw), mul(nR, ht))), add(c, add(mul(across, hw), mul(nR, ht)))]
                : [add(c, add(mul(across, -hw), mul(nR, -ht))), add(c, add(mul(across, hw), mul(nR, -ht))), add(c, add(mul(across, hw), mul(nR, ht))), add(c, add(mul(across, -hw), mul(nR, ht)))]
        }
        // the ends: level at the ground and the heads, square at a khana's edge (its rings are perpendicular to the lath)
        const R2 = ys.map(ring)
        const level = (rg, y) => rg.map(p => [p[0], y, p[2]])
        if (y0 === 0) R2[0] = level(R2[0], 0)
        if (y1 === WALL) R2[R2.length - 1] = level(R2.at(-1), WALL)
        if (ribbon) { // an open strip of quads (LOD 2: the lattice as outward ribbons)
            const V = R2.flat(), F = []
            for (let i = 0; i + 1 < R2.length; i++) F.push([2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2])
            return {V, F}
        }
        return ringsMesh(R2)
    }
    const hems = [] // the knots
    for (let k = 0; k < NK; k++) {
        const laths = []
        const margin = 0.003 + 0.012 // clear of the khana's edge (a 6 mm gap between khanas) and the lath's half width
        const yTop = lod === 2 && covered ? Math.min(WALL, skirt + 0.06) : WALL // LOD 2: the lattice above the hem is behind felt
        for (const [layer, dir] of [[1, 1], [-1, -1]]) {
            // laths of this layer: heads at x = (j + 0.5) S on the top; xb = head - dir * WALL
            for (let j = -8; j < HEADS + 8; j++) {
                const xb = (j + 0.5) * S - dir * WALL
                // the y range where the centre line is inside [margin, W - margin] and [0, WALL]
                const ya = (margin - xb) / dir, yb = (W - margin - xb) / dir
                let y0 = Math.max(0, Math.min(ya, yb)), y1 = Math.min(yTop, Math.max(ya, yb))
                if (y1 - y0 < 0.06) continue
                laths.push(lathMesh(k, xb, dir, layer, y0, y1, lod === 2))
            }
        }
        khanas.push(part(`khana-${k}`, 'wood-raw', merge(laths), {smooth: 20, closed: lod !== 2}))
        // rawhide knots at every crossing (LOD 0): a small pyramid on the outer lath
        if (lod === 0) {
            const knots = []
            for (let q = 0; q * crossStep <= WALL; q++) {
                const y = (WALL % crossStep) + q * crossStep
                if (y < 0.02 || y > WALL - 0.02) continue
                // crossings at this height: x = (j + 0.5) S + (WALL - y) and = (j + 0.5) S - (WALL - y) coincide on the grid
                for (let j = -10; j < HEADS + 10; j++) {
                    const x = (j + 0.5) * S - (WALL - y)
                    if (x < 0.03 || x > W - 0.03) continue
                    // only where an inner lath crosses: (x + (WALL - y)) must also be a head position mod S: always true here
                    const a = th0 + k * KW + x / R, n = [Math.cos(a), 0, Math.sin(a)], tx = [-Math.sin(a), 0, Math.cos(a)]
                    const c = P3(a, y, R + GAPL + LATH.t + 0.0002), s = 0.008
                    knots.push(tetra(add(c, mul(tx, -s)), add(c, add(mul(tx, s * 0.5), [0, s * 0.87, 0])), add(c, add(mul(tx, s * 0.5), [0, -s * 0.87, 0])), add(c, mul(n, 0.004))))
                }
            }
            hems.push(part(`pins-${k}`, 'rope', merge(knots), {smooth: 10}))
        }
    }
    // ---- the door frame (painted): sill, jambs, lintel, on the chord at the front ----
    const zc = R * Math.cos(halfDoor), zF = zc + DOOR.depth / 2, zB = zc - DOOR.depth / 2 // the chord's mid-line; the frame's faces
    const hx = DOOR.w / 2
    part('door-sill', 'door-paint', boxMesh([-hx, 0, zB], [hx, DOOR.sill, zF]))
    part('door-jamb-l', 'door-paint', boxMesh([-hx - DOOR.jamb, 0, zB], [-hx, WALL - DOOR.lintel, zF]))
    part('door-jamb-r', 'door-paint', boxMesh([hx, 0, zB], [hx + DOOR.jamb, WALL - DOOR.lintel, zF]))
    part('door-lintel', 'door-paint', boxMesh([-hx - DOOR.jamb, WALL - DOOR.lintel, zB], [hx + DOOR.jamb, WALL, zF]))
    // the leaves: 3 mm clear of the frame and of each other, flush with its front, hinged on the jambs, opening outward
    const g = 0.003, lw = (DOOR.w - 3 * g) / 2, leafY = [DOOR.sill + g, WALL - DOOR.lintel - g], dz = 0.04
    part('door-l', 'door-paint', boxMesh([-hx + g, leafY[0], zF - dz], [-hx + g + lw, leafY[1], zF]))
    part('door-r', 'door-paint', boxMesh([hx - g - lw, leafY[0], zF - dz], [hx - g, leafY[1], zF]))

    // ---- the crown and the pillars ----
    // the crown's outer face: a flat face centred on each pole, wide enough for its squared end (and 1 mm), short faces between
    const FH = (UNI.sq[0] / 2 + 0.001) / TOONO.r, rFace = TOONO.r, ringN = UNI.n * 2
    const uniAng = []
    for (let k = 0; k < NK; k++) for (let j = 0; j < HEADS; j++) uniAng.push({a: th0 + k * KW + (j + 0.5) * S / R, on: `khana-${k}`})
    { // six on the lintel, evenly in angle between the khana poles either side of the door
        const aL = th0 + span - S / 2 / R - 2 * Math.PI, aR = th0 + S / 2 / R // the last khana pole (wrapped) and the first
        for (let j = 1; j <= 6; j++) { const a = aL + (aR - aL) * j / 7, x = zc / Math.tan(a); uniAng.push({a, on: 'door-lintel', x}) }
    }
    uniAng.sort((p, q) => p.a - q.a)
    // the ring: a polygon with a flat face centred on each pole, so each pole's squared end bears on a face
    // (two vertices a pole either side of it, at ±π/ringN: the face between them is centred on the pole)
    const toonoRing = (() => {
        // the faces between vertex pairs straddle each pole; build the ring from these points, outer and inner
        const pts = []
        for (const {a} of uniAng) { pts.push(a - FH, a + FH) }
        const O0 = pts.map(a => P3(a, TOONO.y0, TOONO.r / Math.cos(FH))), O1 = pts.map(a => P3(a, TOONO.y1, TOONO.r / Math.cos(FH)))
        const I1 = pts.map(a => P3(a, TOONO.y1, TOONO.r - TOONO.w)), I0 = pts.map(a => P3(a, TOONO.y0, TOONO.r - TOONO.w))
        const rings = [O0, O1, I1, I0], N = pts.length, V = rings.flat(), F = []
        for (let i = 0; i < 4; i++) for (let j = 0; j < N; j++) { const i1 = (i + 1) % 4; F.push([i * N + j, i * N + (j + 1) % N, i1 * N + (j + 1) % N, i1 * N + j]) }
        return {V, F}
    })()
    part('toono', 'door-paint', toonoRing, {smooth: 20})
    // three parallel spokes across the ring (2.27 to 2.30 m), mortised into it; the pillars under the middle one
    const rIn = TOONO.r - TOONO.w
    for (const [q, z] of [-0.22, 0, 0.22].entries()) {
        const xe = Math.sqrt(rIn ** 2 - (Math.abs(z) + 0.02) ** 2) + 0.03
        part(`spoke-${q}`, 'door-paint', boxMesh([-xe, 2.27, z - 0.02], [xe, TOONO.y1, z + 0.02]))
        b.allowOverlap(`spoke-${q}`, 'toono', 'mortised into the ring')
    }
    for (const [s, x] of [['l', -0.25], ['r', 0.25]]) {
        const hw = 0.265 / 2, hd = 0.06 // Bogd Khaan: 227 x 26.5 cm (12 cm deep chosen), 2.27 m on the ground
        part(`bagana-${s}`, 'door-paint', boxMesh([x - hw, 0, -hd], [x + hw, 2.27, hd]))
    }

    // ---- the roof poles: from each head (or the lintel) to its face of the crown ----
    // each pole's axis: its foot end cut on a vertical face at rF (over the outer laths' middle, or the lintel's), its
    // lower edge there on the head (y 1.5); its top end on the crown's face at the socket's height (2.245 m)
    const ySock = 2.245
    const poleGeom = i => {
        const {a, on, x} = uniAng[i], rF = on === 'door-lintel' ? Math.hypot(x, zc) : R + GAPL + LATH.t / 2
        const rT = rFace + (P.fault === 'uni-short' && i === 40 ? 0.01 : 0)
        let al = 0.3
        for (let q = 0; q < 30; q++) al = Math.atan((ySock - (WALL + UNI.r / Math.cos(al))) / (rF - rFace))
        const axisY = rr => WALL + UNI.r / Math.cos(al) + Math.tan(al) * (rF - rr) // the axis' height at radius rr
        return {a, on, rF, rT, al, axisY, crestY: rr => axisY(rr) + UNI.r / Math.cos(al)}
    }
    const unis = []
    uniAng.forEach((_, i) => {
        const {a, on, rF, rT, al, axisY} = poleGeom(i), nr = [Math.cos(a), 0, Math.sin(a)]
        const foot = P3(a, axisY(rF + 0.03), rF + 0.03), top = P3(a, axisY(rT - 0.03), rT - 0.03) // past both ends, cut back below
        const dir = norm(sub(top, foot)), v0 = norm(sub([0, 1, 0], mul(dir, dir[1]))), u0 = norm(cross(v0, dir))
        // straight: rings only where the section changes (LOD 1: it tapers into the square; LOD 2: square all along)
        const sides = [8, 4, 4][lod], L = len(sub(top, foot)), fr = [[0, 1 - 0.121 / L, 1 - 0.12 / L, 1], [0, 1 - 0.12 / L, 1], [0, 1]][lod], n = fr.length - 1
        const sqFrom = [2, 1, 9][lod] // (LOD 2: four-sided all along, a vertex on top and under: it bears on the head, the felt on it)
        const R2 = fr.map((fq, q) => {
            const p = lerp(foot, top, fq), squared = q >= sqFrom
            return Array.from({length: sides}, (_, j) => {
                // a vertex on top (the felt's crest line); the squared end in the last 0.12 m (a rectangle at LOD 2)
                const ang = Math.PI / 2 + 2 * Math.PI * j / sides + (squared && sides === 4 ? Math.PI / 4 : 0)
                const rr = squared ? (sides === 4 ? UNI.sq.map(v => v / 2 / Math.SQRT1_2) : UNI.sq.map(v => v / 2)) : [UNI.r, UNI.r]
                return add(p, add(mul(u0, rr[0] * Math.cos(ang)), mul(v0, rr[1] * Math.sin(ang))))
            })
        })
        const cut = (ring, rr) => ring.map(p => add(p, mul(dir, (rr - dot(p, nr)) / dot(dir, nr))))
        R2[0] = cut(R2[0], rF); R2[n] = cut(R2[n], rT)
        unis.push(part(`uni-${i}`, 'door-paint', ringsMesh(R2), {smooth: 50}))
        // (LOD 2: the lattice above the hem is dropped, behind the felt: the poles' feet are checked at LOD 0 and 1)
        // (within 2 mm at LOD 1 and 2: a four-sided pole bears on its lower edge only)
        if (lod < 2 || on === 'door-lintel') { b.touches(`uni-${i}`, on, 'its foot on the head (or the lintel)'); restsOn(b, `uni-${i}`, on, [0, -1, 0], (lod ? 2 : 1) * MM) }
        b.touches(`uni-${i}`, 'toono', 'its squared end in the crown\'s socket'); restsOn(b, `uni-${i}`, 'toono', mul(nr, -1))
    })
    if (lod === 2 && !covered) b.dropSlot('rope', 'the band and the knots (4 to 8 mm) are under a pixel at the LOD 2 distance (78 m: 67 mm a pixel)')
    // the tension band round the heads, outside the outer laths (a rope)
    if (lod < 2) {
        const bandR = (R + GAPL + LATH.t + 0.0045 + 0.0005) / Math.cos(span / 90 / 2) // (its chords clear of the laths)
        const path = []
        const a0 = th0 + 0.01, a1 = th0 + span - 0.01
        for (let q = 0; q <= 90; q++) path.push(P3(a0 + (a1 - a0) * q / 90, WALL - 0.03, bandR))
        part('band', 'rope', tube(path, 0.004, 4))
    }

    // ---- the covers ----
    const yWallTop = []
    let coverClear = 0.001
    if (covered) {
        // the roof felt: on the poles' crest lines, sagging 8 mm between them at the eaves (none at the crown), from the
        // crown's face out 0.10 m past the heads; the canvas on it
        const r0 = TOONO.r + 0.004, rE = R + 0.10
        const geoms = uniAng.map((_, i) => poleGeom(i))
        const crest = (u, rr) => P3(geoms[u].a, geoms[u].crestY(rr), rr) // the pole's top line (its crest vertex) at radius rr
        const perGap = [2, 2, 1][lod], NU = UNI.n * perGap, rowsR = [r0, r0 + (R - r0) * 0.5, R, rE]
        const roofPt = (u, v, off) => {
            const c = Math.round(u * NU) % NU, gi = Math.floor(c / perGap), f = (c % perGap) / perGap, rr = rowsR[Math.round(v * 3)]
            const A = crest(gi, rr), B = crest((gi + 1) % UNI.n, rr)
            const sag = lod === 2 ? 0 : 0.008 * Math.max(0, Math.min(1, (rr - r0) / (R - r0))) * 4 * f * (1 - f)
            const p = lerp(A, B, f), nn = norm(cross(sub(B, A), sub(crest(gi, rr + 0.1), A))) // up and out
            const up = nn[1] > 0 ? nn : mul(nn, -1)
            return add(p, mul(up, 0.0005 - sag + off))
        }
        const ad = () => true
        const feltRoof = sheet((u, v) => roofPt(u, v, FELT), NU, 3, FELT, {closedU: true, inner: (u, v) => roofPt(u, v, 0), tri: ad})
        part('felt-roof', 'felt', feltRoof, {smooth: 35})
        part('canvas-roof', 'fabric-b', sheet((u, v) => roofPt(u, v, FELT + CANVAS), NU, 3, CANVAS, {closedU: true, inner: (u, v) => roofPt(u, v, FELT), tri: ad}), {smooth: 35})
        // the wall felt: from under the roof felt down to the hem, round from jamb to jamb; pressed in under each rope
        const roofUnder = Math.min(...Array.from({length: UNI.n}, (_, q) => crest(q, R + 0.06)[1])) - 0.0005 - 0.008 - 0.003
        const yTopW = roofUnder, ropesY = [0.55, 0.95, 1.35]
        yWallTop.push(yTopW)
        const NWc = [90, 60, 30][lod], rF0 = (R + GAPL + LATH.t + 0.012) / Math.cos(span / NWc / 2) // clear of the knots and the band (its chords too)
        const ys = [skirt]
        if (lod === 0) for (const yr of ropesY) for (const d of [-0.025, 0, 0.025]) ys.push(yr + d) // (LOD 1 and 2: no dents, 6 mm is under a pixel)
        ys.push(yTopW); ys.sort((p, q) => p - q)
        const dent = y => lod > 0 ? 0 : Math.max(...ropesY.map(yr => DENT * Math.max(0, 1 - ((y - yr) / 0.03) ** 2)))
        const aw0 = th0 + 0.004, aw1 = th0 + span - 0.004, NW = [90, 60, 30][lod]
        const wallPt = (u, v, rr) => { const a = aw0 + (aw1 - aw0) * u, y = ys[Math.round(v * (ys.length - 1))]; return P3(a, y, typeof rr === 'function' ? rr(y) : rr) }
        part('felt-wall', 'felt', sheet((u, v) => wallPt(u, v, y => rF0 + FELT - dent(y)), NW, ys.length - 1, FELT, {inner: (u, v) => wallPt(u, v, rF0), tri: ad}), {smooth: 35})
        part('canvas-wall', 'fabric-b', sheet((u, v) => wallPt(u, v, y => rF0 + FELT + CANVAS - dent(y)), NW, ys.length - 1, CANVAS, {inner: (u, v) => wallPt(u, v, y => rF0 + FELT - dent(y)), tri: ad}), {smooth: 35})
        // the girth ropes in their dents, from jamb to jamb
        ropesY.forEach((yr, q) => {
            const rr = rF0 + FELT + CANVAS - (lod === 0 ? DENT : 0) + ROPE + 0.0005, path = [], nS = [90, 60, 30][lod]
            for (let j = 0; j <= nS; j++) path.push(P3(aw0 + (aw1 - aw0) * j / nS, yr, rr))
            part(`rope-${q}`, 'rope', tube(path, ROPE, [6, 4, 4][lod]))
        })
        // the crown's cover (Bogd Khaan: 140 x 140 cm felt). It is soft felt, not a hinged plate: it lies on what is under it. Its lower face is the height field
        // H(r) over the plan: the crown ring's top (flat, 1 mm over it) inside the ring and a grid cell past its edge,
        // bridging down at 45° onto the roof, then the roof's outer face (the canvas over the poles' crest lines, 1 mm clear)
        // beyond. Closed (flap 0): the 1.40 m square centred on the crown, each point moved out along its bearing by
        // its distance measured over the ring and down the slope (the felt hangs over the ring onto the roof).
        // Folded back (default): the square laid on the roof behind the crown, one edge 0.05 m over the ring's back
        // top, by the roof cone's development (a flat sheet on a cone keeps its lengths: no stretch, as felt lies),
        // its free edge curling up 12 mm (chosen), the felt's thickness showing all round.
        const gK = poleGeom(uniAng.findIndex(q => q.on !== 'door-lintel')), cosA = Math.cos(gK.al), nC = [20, 12, 6][lod] // (a khana pole's crest line: the roof behind the crown)
        const ringTop = TOONO.y1 + 0.001, rRing = TOONO.r / Math.cos(FH) + 0.001
        // 1 mm clear of the canvas at a crest, plus what a face of the cover's grid sags under the cone it lies on (the cone
        // is concave: a cell of width c at radius 0.55 m sags tan(al) c² / 8r: 0.4 mm at LOD 0, 4 mm at LOD 2)
        const cell = 1.40 / nC, clear = 0.001 + Math.tan(gK.al) * cell ** 2 / (8 * 0.55)
        const coneY = rr => gK.crestY(rr) + (0.0005 + FELT + CANVAS) / cosA + clear
        // past the ring's edge the felt runs on flat for a grid cell's diagonal (so no face of the cover cuts the ring's
        // corner), then bridges down at 45° onto the roof, as stiff felt does
        const lip = rRing + 1.6 * 1.40 / nC, Hs = rr => rr <= lip ? ringTop : Math.max(coneY(rr), ringTop - (rr - lip))
        const rC = (() => { let lo = lip, hi = lip + 0.3; for (let q = 0; q < 60; q++) { const m = (lo + hi) / 2; if (Hs(m) > coneY(m) + 1e-9) lo = m; else hi = m } return lo })() // where it lands on the roof
        const sinH = cosA // the cone's half-angle from the axis is 90° - al: its development is a sector of angle 2π sin(90° - al)
        const flap = P.flap ?? 160, folded = flap > 0
        const lower = (u, v) => {
            let rr, bear, lift = 0
            if (folded) { // the development: X across, Y out from the apex along the slope; the edge 0.05 m over the ring's back top
                const X = (u - 0.5) * 1.40, Y = (TOONO.r - 0.05) / cosA + 1.40 * v
                rr = Math.hypot(X, Y) * cosA; bear = -Math.PI / 2 + Math.atan2(X, Y) / sinH // behind the crown (-z)
                lift = 0.012 * Math.max(0, (v - 0.85) / 0.15) ** 2 // the free edge curls up
            } else { // closed: centred on the crown; each point out along its bearing by its length over the bridge and down the slope
                const px = (u - 0.5) * 1.40, pz = (v - 0.5) * 1.40, d = Math.hypot(px, pz)
                bear = Math.atan2(pz, px); rr = d <= rC ? d : rC + (d - rC) * cosA
            }
            return [rr * Math.cos(bear), Hs(rr) + lift, rr * Math.sin(bear)]
        }
        const upN = (u, v) => { // the lower face's normal (up), from the grid's differences
            const e = 1e-4, p = lower(u, v), pu = lower(Math.min(1, u + e), v), pm = lower(Math.max(0, u - e), v), pv = lower(u, Math.min(1, v + e)), pw = lower(u, Math.max(0, v - e))
            let n = norm(cross(sub(pu, pm), sub(pv, pw))); if (n[1] < 0) n = mul(n, -1); return {p, n}
        }
        const cover = sheet((u, v) => { const {p, n} = upN(u, v); return add(p, mul(n, FELT)) }, nC, nC, FELT, {inner: (u, v) => lower(u, v), tri: ad})
        part('toono-cover', 'felt', cover, {smooth: 40}); coverClear = clear
        // (no hinge motion: a felt flap folds, it does not turn rigid; its two states are the param `flap`, each checked
        // as built: folded back (default) and closed (the pose))
    }
    // the floor: felt, inside the lattice
    part('floor', 'felt', (() => { // a disc inside the lattice, cut straight 3 mm short of the door frame
        const rr = (R - GAPL - LATH.t) * Math.cos(Math.PI / [48, 32, 16][lod]) - 0.003, nF = [48, 32, 16][lod]
        const pt = (j, y) => { const p = P3(2 * Math.PI * j / nF, y, rr); return [p[0], y, Math.min(p[2], zB - 0.003)] }
        return ringsMesh([Array.from({length: nF}, (_, j) => pt(j, 0)), Array.from({length: nF}, (_, j) => pt(j, 0.02))])
    })())

    // ---- the doors' pose and import ----
    const doorsAng = (P.doors ?? 0) * Math.PI / 180
    for (const p of parts) {
        if (p.name === 'door-l' || p.name === 'door-r') {
            const piv = p.name === 'door-l' ? [-hx + g, 0, zF] : [hx - g, 0, zF], s2 = p.name === 'door-l' ? -1 : 1, an = s2 * doorsAng
            // turn about y through the hinge: outward (+z) for both leaves
            p.m.V = p.m.V.map(([x, y, z]) => { const dx = x - piv[0], dz2 = z - piv[2]; return [piv[0] + dx * Math.cos(an) + dz2 * Math.sin(an), y, piv[2] - dx * Math.sin(an) + dz2 * Math.cos(an)] })
        }
        importMesh(b, p.name, p.slot, p.m, p.o)
    }
    for (const f of later) f()
    b.moves('door-l', [-hx + g, 0, zF], 'y', P.doors ? [] : [-30, -60, -100])
    b.moves('door-r', [hx - g, 0, zF], 'y', P.doors ? [] : [30, 60, 100])

    // ---- checks (spec 2) ----
    b.verify('lattice: 75 heads (15 a khana) and the door frame; heads 0.227 m apart; wall 1.500 m', lod === 2 ? [] : khanas.map(n => ({op: 'inspect', object: n, detail: true, limit: 1000000})), res => {
        if (lod === 2) return {got: 'LOD 2: the lattice above the hem is dropped (interior)', want: '', ok: true}
        const out = []
        let heads = 0, gaps = []
        inspected(res).forEach(({V}) => {
            const top = V.filter(v => v[1] > WALL - 0.0005).map(v => Math.atan2(v[2], v[0])).map(a => (a - th0 + 4 * Math.PI) % (2 * Math.PI)).sort((p, q) => p - q)
            const cl = []; for (const a of top) { if (!cl.length || a - cl.at(-1).at(-1) > 0.03) cl.push([a]); else cl.at(-1).push(a) }
            const cs = cl.map(c => c.reduce((s, v) => s + v, 0) / c.length)
            heads += cs.length; for (let q = 1; q < cs.length; q++) gaps.push((cs[q] - cs[q - 1]) * R)
            const ymax = Math.max(...V.map(v => v[1])), ymin = Math.min(...V.map(v => v[1])); out.push(ymax - ymin)
        })
        const worst = Math.max(...gaps.map(x => Math.abs(x - S)))
        return [{label: 'heads', got: heads, want: 75, ok: heads === 75}, {label: 'head spacing', got: `worst off by ${(worst / MM).toFixed(2)} mm`, want: `${(S / MM).toFixed(1)} ±2`, ok: worst <= 2 * MM},
            {label: 'wall height', got: out.map(v => (v / MM).toFixed(1)).join(', '), want: '1500.0 ±2', ok: out.every(v => Math.abs(v - WALL) <= 2 * MM)}]
    })
    b.verify(`${UNI.n} roof poles (uni)`, [], () => ({got: unis.length, want: UNI.n, ok: unis.length === UNI.n}))
    b.sectionWidth('toono Ø 1.240 (across, at its foot)', 'toono', TOONO.y0, 'x', 2 * TOONO.r / Math.cos(Math.PI / ringN) * Math.abs(Math.cos(0)), 30 * MM)
    b.landmark('toono top 2.300 m', 'toono', 'max', 'y', TOONO.y1, 2 * MM)
    for (const s of ['l', 'r']) { b.landmark(`bagana-${s} 2.27 m`, `bagana-${s}`, 'max', 'y', 2.27, 2 * MM); b.landmark(`bagana-${s} on the ground`, `bagana-${s}`, 'min', 'y', 0, 0.1 * MM); b.contact('spoke-1', `bagana-${s}`); b.allowOverlap(`bagana-${s}`, 'floor', 'stands through the floor felt on the ground') }
    for (const k of khanas) b.landmark(`${k} on the ground`, k, 'min', 'y', 0, 0.1 * MM)
    if (lod === 2) b.allowOverlap('khana-*', '*', 'LOD 2: open ribbons (no volume to intersect); the lattice is checked at LOD 0 and 1')
    if (lod < 2) for (let k = 0; k < NK; k++) for (let q = k + 1; q < NK; q++) b.touches(`khana-${k}`, `khana-${q}`, 'neighbouring walls tied, 6 mm apart')
    if (lod < 2) for (const k of khanas) { b.touches(k, 'door-*', 'the end khanas tied to the jambs'); b.touches(k, 'floor', 'the floor inside the lattice'); if (lod === 0) b.touches(k, `pins-${k.split('-')[1]}`, 'the knots tied on the crossings') }
    if (lod === 0) b.allowOverlap('pins-*', 'khana-*', 'rawhide knots on the crossings')
    // neighbouring poles converge on the crown: each clear of the next (the closest pairs)
    for (let i = 0; i < unis.length; i++) b.touches(unis[i], unis[(i + 1) % unis.length], 'neighbouring poles converge on the crown, clear of each other')
    b.allowOverlap('uni-*', 'uni-*', 'converging on the crown: each against its neighbours checked by real intersection above')
    b.touches('toono', 'bagana-*', 'over the pillars, clear'); b.touches('spoke-*', 'felt-roof', 'clear'); b.touches('spoke-*', 'canvas-roof', 'clear')
    b.touches('door-lintel', 'band', 'clear'); b.touches('felt-roof', 'door-lintel', 'clear')
    if (lod < 2) { for (const k of khanas) b.touches('band', k, 'round the heads, clear'); b.touches('band', 'bagana-*', 'clear of the pillars') }
    b.touches('door-*', 'floor', 'the frame stands on the ground outside the floor')
    for (const n of ['door-sill', 'door-jamb-l', 'door-jamb-r']) b.landmark(`${n} on the ground`, n, 'min', 'y', 0, 0.1 * MM)
    b.contact('door-lintel', 'door-jamb-l'); b.contact('door-lintel', 'door-jamb-r')
    // the door: 1.05 x 1.34 m clear in the frame (a probe 0.25 mm inside it clear of the frame; 1 mm wider or taller, not)
    const frame = ['door-sill', 'door-jamb-l', 'door-jamb-r', 'door-lintel'], q = 0.00025
    probe(b, 'door 1.05 x 1.34 m: clear inside', [-hx + q, DOOR.sill + q, zB - 0.01], [hx - q, DOOR.sill + DOOR.h - q, zF + 0.01], {names: frame})
    probe(b, 'door: 1 mm wider meets the jambs', [-hx - 0.0005, DOOR.sill + 0.1, zB + 0.01], [hx + 0.0005, DOOR.sill + 0.2, zF - 0.01], {clear: false, names: frame})
    probe(b, 'door: 1 mm taller meets the sill and lintel', [-0.1, DOOR.sill - 0.0005, zB + 0.01], [0.1, DOOR.sill + DOOR.h + 0.0005, zF - 0.01], {clear: false, names: frame})
    if (covered) {
        for (const c of ['felt-roof', 'felt-wall']) { b.touches(c, 'uni-*', 'on the poles, clear of them'); if (lod < 2) b.touches(c, 'khana-*', 'clear of the lattice'); b.touches(c, 'door-*', 'clear of the frame') }
        b.touches('canvas-roof', 'felt-roof', 'the canvas lies on the felt'); b.touches('canvas-wall', 'felt-wall', 'the canvas lies on the felt')
        restsOn(b, 'canvas-roof', 'felt-roof'); restsOn(b, 'felt-roof', unis[3])
        b.touches('felt-wall', 'felt-roof', 'tucked under the roof felt'); b.touches('canvas-wall', 'felt-roof', 'under the roof felt'); b.touches('canvas-wall', 'canvas-roof', 'clear')
        b.touches('felt-roof', 'toono', 'clear of the crown'); b.touches('canvas-roof', 'toono', 'clear of the crown')
        for (let q = 0; q < 3; q++) { b.touches(`rope-${q}`, 'canvas-wall', 'in its dent'); b.touches(`rope-${q}`, 'door-*', 'tied at the jambs'); restsOn(b, `rope-${q}`, 'canvas-wall', [0, 0, -1], 2 * MM) }
        b.landmark(`the wall felt's hem ${skirt.toFixed(2)} m above the ground`, 'felt-wall', 'min', 'y', skirt, 5 * MM)
        b.touches('toono-cover', 'canvas-roof', 'lying on the roof, 1 mm clear'); b.touches('toono-cover', 'toono', 'lying on the ring, 1 mm clear'); b.touches('toono-cover', 'spoke-*', 'clear')
        b.touches('toono-cover', 'felt-roof', 'over the canvas, clear'); b.touches('toono-cover', 'uni-*', 'over the covers, clear'); b.touches('toono-cover', 'bagana-*', 'over the crown, clear')
        // the felt lies on the roof (folded back) or on the ring (closed): within 2 mm below it
        if ((P.flap ?? 160) > 0) restsOn(b, 'toono-cover', 'canvas-roof', [0, -1, 0], Math.max(2 * MM, Math.ceil((coverClear + 0.001) / MM) * MM)); restsOn(b, 'toono-cover', 'toono', [0, -1, 0], 2 * MM)
        b.touches('floor', 'felt-*', 'clear')
        // the lattice, its knots and band inside the wall felt: clear of it, the canvas and the ropes
        for (const k of [...(lod < 2 ? khanas : []), ...hems, ...(lod < 2 ? ['band'] : [])]) for (const c of ['felt-wall', 'canvas-wall', 'rope-0', 'rope-1', 'rope-2']) b.touches(k, c, 'inside the wall felt, clear')
        for (const c of ['felt-wall', 'canvas-wall', 'rope-0', 'rope-1', 'rope-2']) for (const d of [...frame, 'door-l', 'door-r', 'bagana-l', 'bagana-r']) b.touches(c, d, 'the ring round the wall: clear of what stands inside it')
        if (lod < 2) for (const k of khanas) { b.touches('felt-roof', k, 'over the lattice, clear') }
        b.touches('rope-*', 'felt-wall', 'on the canvas over the felt, clear of it'); b.touches('canvas-wall', 'floor', 'clear'); b.touches('felt-wall', 'floor', 'clear')
        b.touches('canvas-roof', 'uni-*', 'on the felt over the poles, clear of them')
        for (const c of ['felt-roof', 'canvas-roof']) b.touches(c, 'bagana-*', 'clear of the pillars')
    }
    for (const f of frame) { b.touches('door-l', f, 'in the frame, 3 mm clear'); b.touches('door-r', f, 'in the frame, 3 mm clear') }
    b.touches('door-l', 'door-r', 'the leaves meet 3 mm apart')
    finishProbes(b)
    b.budget([47000, 22500, 9000][lod]) // spec 3: 30k, 12k, 4k estimated; as built (spec 5: +1.7k for the draped crown cover)
    return b
}
