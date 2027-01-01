/**
 * The turnout's parts (roads-set.spec.md 1.9): a DB-style EW 60-300-1:9 left-hand turnout in its own frame (the through
 * route along +x on z = 0, the switch's start WA, the diverging route an arc of R 300 to the left through
 * alpha = 6.3402°, a curved frog; Weiche (Bahn), Regelweichen table). Rails inclined 1:40 on wedge pads on flat-topped
 * bearers (as DB's inclined baseplates); the blades and frog in the same leaning frame.
 *
 * Rails: the two stock rails (the right one straight, the left one curving with the diverging route), the straight and
 * the curved blade (15 m, planed to their stock rails: each is a solid switch-rail section cut by its stock rail's head
 * plane), the closure rails running on into the wing rails (which flare at the throat to keep 41 mm from the nose), the
 * V nose (the through and the diverging rail after the crossing, each cut back to the other's gauge face, the nose's
 * point where the gauge faces are 10 mm apart), and a check rail opposite the nose on each outer rail (6 m, 41 mm).
 */
import {MM} from '../lib.mjs'
import {Mesh, line, arc, chain, stations, at, prismMesh, importMesh, boxMesh, area2, loft} from './mesh.mjs'
import {along, alongUnit} from './kit.mjs'
import {rail60E1, clipH, toTrack, railOffset, FOOT_Y, PAD, BALLAST, SLEEPER, GAUGE, INCL} from './rail.mjs'

export const TO = {R: 300, alpha: 6.3402 * Math.PI / 180, blade: 15.0, throw: 0.160, fw: 0.041, nose: 0.010, wingPast: 2.5, check: 6.0, checkUp: 0.020}
TO.a = TO.R * Math.tan(TO.alpha / 2) // 16.6155: a = b
export const G2 = GAUGE / 2
export const BEARER_TOP = BALLAST + SLEEPER.seat // 0.514

/** a route through points (a polyline), frames along its segments; s from 0 */
export function poly(pts) {
    const segs = []
    for (let i = 0; i + 1 < pts.length; i++) { const [a, c] = [pts[i], pts[i + 1]]; const l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (l > 1e-9) segs.push(line(a, [c[0] - a[0], c[1] - a[1]], l)) }
    const r = chain(...segs)
    r.pts = pts
    return r
}

/** the rail sections, placed on a centre route (u = 0) with side sg: body and head band */
export function railSecs(lod, sg) {
    const P = rail60E1(lod), T = toTrack(0, sg)
    return {body: clipH(P, 0.162, false).map(T), head: clipH(P, 0.162, true).map(T)}
}
/** a switch-rail (blade) section: a solid section (the head 72 on a body widening to a 100 mm base 38 mm up, on slide
 *  plates; chosen), leaning in like the rails; `out` (+1) is the side toward its stock rail */
export const BLADE = [[-0.050, 0.038], [0.050, 0.038], [0.040, 0.120], [0.036, 0.138], [0.036, 0.1581], [0.0322, 0.1673], [0.023, 0.17112], [0, 0.172],
        [-0.023, 0.17112], [-0.0322, 0.1673], [-0.036, 0.1581], [-0.036, 0.138], [-0.040, 0.120]]
export function bladeSecs(sg) {
    const T = toTrack(0, sg), P = BLADE
    return {body: clipH(P, 0.162, false).map(T), head: clipH(P, 0.162, true).map(T)}
}
/** the stock rail's planing cutter: its head and everything beyond it (local w >= -36 mm on its inner side), long */
export const stockCutter = sg => [[-0.036, -0.1], [0.4, -0.1], [0.4, 0.4], [-0.036, 0.4]].map(([w, h]) => toTrack(0, sg)([sg * w, h]))

/**
 * One left-hand turnout's geometry in its frame (no parts made): its routes and rail lines, and the frog's numbers.
 * WA: the switch's start on the through route.
 */
export function geometry(WA, uc) {
    const {R, alpha} = TO
    const C = [WA, R] // the diverging arc's centre
    const div = arc(C, R, -Math.PI / 2, alpha) // the diverging route's centreline
    const rgd = R + G2 // the diverging right rail's gauge face (toward C)
    const gd = x => R - Math.sqrt(rgd * rgd - (x - WA) ** 2) // its z at x
    const xAt = (g, z0) => { let lo = WA, hi = WA + R * Math.sin(alpha); for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (g(m) < z0) lo = m; else hi = m } return (lo + hi) / 2 }
    const xp = xAt(gd, G2) // the gauge faces cross (the frog's theoretical point)
    const xn = xAt(gd, G2 + TO.nose) // the nose's point (10 mm across)
    const xt = xAt(gd, G2 - TO.fw) // the throat: the diverging flange's path meets the wing's flare
    const end = WA + 2 * TO.a // the through end
    const divEnd = [WA + R * Math.sin(alpha), R * (1 - Math.cos(alpha))]
    const stockL = arc(C, R - uc, -Math.PI / 2, alpha), outerD = arc(C, R + uc, -Math.PI / 2, alpha)
    const angAt = x => Math.asin((x - WA) / (R + uc)) // the outer diverging rail's angle at x
    return {WA, R, alpha, C, div, rgd, gd, xp, xn, xt, end, divEnd, stockL, outerD, angAt, uc}
}

/** the s on an arc route (about C, from -90°) where x = x0 */
export const sAtX = (r, x0) => Math.asin(Math.max(-1, Math.min(1, (x0 - r.c[0]) / r.r))) * r.r

/**
 * Make one turnout's parts (left-hand, in its frame). `pre` prefixes names; `xf(mesh)` maps a mesh into the piece
 * (mirror for a right hand, the second turnout's half turn); `bearers`: the bearers' x. `points`: 'normal' (the through
 * route set: straight blade closed) or 'reverse'. Returns the part list and what the checks need.
 */
export function turnout(b, pre, g, {bearers, points = 'normal', xf = m => m, pivotXf = p => p, angleSign = 1}) {
    const lod = b.lod, {WA, uc, C, R, alpha, xn, xt, end, gd, rgd} = g
    const parts = [], pads = [], info = {pre}
    const imp = (name, slot, m, opts) => { importMesh(b, `${pre}${name}`, slot, xf(m).orient(), opts); parts.push(`${pre}${name}`); return `${pre}${name}` }
    const bodyHead = (name, route, st, secs) => {
        imp(`${name}`, 'rust', along(secs.body, route, st))
        imp(`${name}-head`, 'steel-galv', along(secs.head, route, st))
        return [`${pre}${name}`, `${pre}${name}-head`]
    }
    const S = sg => railSecs(lod, sg)
    // the stations of a rail: its ends and every bearer it crosses (x on a near-x route)
    const xsOn = (x0, x1) => [x0, ...bearers.filter(x => x > x0 + 1e-6 && x < x1 - 1e-6), x1]
    // 1. the stock rails
    const rSR = line([WA, -uc], [1, 0], end - WA)
    info.stockR = bodyHead('stock-r', rSR, xsOn(WA, end).map(x => x - WA), S(-1))
    const rSL = g.stockL
    const sSL = [...new Set([0, ...bearers.filter(x => x > WA && x < rSL.at(rSL.len).p[0] - 0.05).map(x => sAtX(rSL, x)), rSL.len])].sort((a, c) => a - c)
    info.stockL = bodyHead('stock-l', rSL, sSL, S(1))
    // 2. the blades, planed to their stock rails (a DIFFERENCE with the stock's head plane swept along it)
    const blade = (name, route, s1, sg, stockRoute, stockS, stockSt) => {
        const sec = bladeSecs(sg), st = stations(0, s1, lod < 2 ? 0.6 : 1.5) // 0.6 m chords: 0.15 mm sag on R 300, inside the flange path's margin
        imp(`${name}`, 'rust', along(sec.body, route, st))
        imp(`${name}-head`, 'steel-galv', along(sec.head, route, st))
        for (const part of [name, `${name}-head`]) {
            // the cutter on the stock rail's own stations, so its plane follows the stock's chords exactly
            const cut = along(stockCutter(sg), stockRoute, [stockS[0], ...stockSt.filter(x => x > stockS[0] && x < stockS[1]), stockS[1]])
            b.run({op: 'import', data: Buffer.from(xf(cut).orient().obj()).toString('base64'), format: 'obj', name: `__plane-${pre}${part}`, weld: 1e-5})
            b.run({op: 'boolean', object: `${pre}${part}`, with: `__plane-${pre}${part}`, operation: 'DIFFERENCE'})
        }
        return [`${pre}${name}`, `${pre}${name}-head`]
    }
    const ucB = railOffset(lod, BLADE).uc // the blade's own section sets its gauge face on the route's
    const rBS = line([WA, ucB], [1, 0], TO.blade)
    info.bladeS = blade('blade-s', rBS, TO.blade, 1, rSL, [0, sAtX(rSL, WA + TO.blade + 0.1)], sSL)
    const rBC = arc(C, R + uc, -Math.PI / 2, alpha), rBCb = arc(C, R + ucB, -Math.PI / 2, alpha)
    info.bladeC = blade('blade-c', rBCb, TO.blade, -1, line([WA, -uc], [1, 0], TO.blade + 0.5), [0, TO.blade + 0.5], [])
    info.heelS = [WA + TO.blade, ucB]; info.heelC = (() => { const f = rBCb.at(TO.blade); return f.p })()
    // the open blade turns about its heel by throw / length, away from its stock rail
    const th = Math.atan(TO.throw / TO.blade)
    const open = points === 'normal' ? 'blade-c' : 'blade-s'
    const heel = open === 'blade-c' ? info.heelC : info.heelS
    const ang = (open === 'blade-c' ? 1 : -1) * th // about +y: blade-c's tip turns to +z (off its stock), blade-s's to -z
    info.open = {name: `${pre}${open}`, heel, ang, closed: points === 'normal' ? `${pre}blade-s` : `${pre}blade-c`}
    // 3. the closure rails and wings: gauge-face lines as functions of x, the rail centre 36 mm (+ lean) beyond
    const gfOff = uc - G2 // the gauge face to the rail centre
    const wingEnd = xn + TO.wingPast
    const polyFrom = (xs, gz, side) => {
        const pts = xs.map(x => [x, gz(x)])
        // offset the gauge line along its normal by gfOff to the rail centres
        return pts.map((p, i) => {
            const a = pts[Math.max(0, i - 1)], c = pts[Math.min(pts.length - 1, i + 1)]
            const t = [c[0] - a[0], c[1] - a[1]], l = Math.hypot(...t)
            return [p[0] - side * t[1] / l * gfOff, p[1] + side * t[0] / l * gfOff]
        })
    }
    const xsW = (x0) => {
        const xs = [...new Set([x0, ...bearers.filter(x => x > x0 && x < wingEnd), ...stations(xt - 0.5, xt + 0.5, 0.05), ...stations(xt, wingEnd, 0.5), wingEnd])].sort((a, c) => a - c)
        // no sliver segments: a station within 0.1 m of the next one gives way (the ends stay)
        return xs.filter((x, i) => i === 0 || i === xs.length - 1 || (x - xs[i - 1] >= 0.04 && xs[i + 1] - x >= 0.1))
    }
    // the wings' gauge lines: 41 mm clear of the nose at the heads' widest points (each head bulges past its gauge
    // point), the knuckle at the throat rounded (a polynomial smooth min over about 0.3 m: chosen)
    const bu = railOffset(lod).bulge, fwG = TO.fw + 2 * bu
    const smin = (a, c, k = 0.03) => { const h = Math.max(k - Math.abs(a - c), 0) / k; return Math.min(a, c) - h * h * k / 4 }
    const gT = x => -smin(-G2, -(gd(x) + fwG)), gD = x => smin(gd(x), G2 - fwG)
    info.fwG = fwG; info.bulge = bu
    const HEEL_GAP = 0.006 // the heel joint: the open blade turns on its heel without touching its closure rail
    const rWT = poly(polyFrom(xsW(WA + TO.blade + HEEL_GAP), gT, 1))
    const sW = r => r.pts.map((_, i) => r.pts.slice(0, i + 1).reduce((s, p, k) => k ? s + Math.hypot(p[0] - r.pts[k - 1][0], p[1] - r.pts[k - 1][1]) : 0, 0))
    info.wingT = bodyHead('wing-t', rWT, sW(rWT), S(1))
    const rWD = poly(polyFrom(xsW(info.heelC[0] + HEEL_GAP), gD, -1))
    info.wingD = bodyHead('wing-d', rWD, sW(rWD), S(-1))
    // 4. the nose: the through rail and the diverging rail beyond the crossing
    const rNT = line([xn, uc], [1, 0], end - xn)
    // the nose's legs as whole rails (body and band in one): they are joined into one V and split level below
    const full = sg => ({body: toTrack(0, sg) && rail60E1(lod).map(toTrack(0, sg))})
    const one = (name, route, st, sg) => { imp(name, 'rust', along(full(sg).body, route, st)); return `${pre}${name}` }
    const nt = [one('nose-t', rNT, xsOn(xn, end).map(x => x - xn), 1)]
    const sN0 = sAtX(rBC, xn)
    const sND = [sN0, ...bearers.filter(x => x > xn && x < rBC.at(rBC.len).p[0] - 0.05).map(x => sAtX(rBC, x)), rBC.len]
    const nd = [one('nose-d', rBC, [...new Set(sND)].sort((a, c) => a - c), -1)]
    // the frog's cuts: keep each part on its own side of the flangeways (prisms, then INTERSECT)
    const X0 = xt - 3, X1 = Math.max(end, g.divEnd[0]) + 1
    const grid = (x0, x1) => { const k0 = Math.ceil((x0 - WA) / 0.25), k1 = Math.floor((x1 - WA) / 0.25), xs = [x0]; for (let k = k0; k <= k1; k++) xs.push(WA + k * 0.25); xs.push(x1); return [...new Set(xs)] }
    const arcPts = (r, x0, x1) => grid(x0, x1).map(x => [x, R - Math.sqrt(r * r - (x - WA) ** 2)]) // on one x grid: the cuts' chords agree
    // before the throat the two wings' feet meet: split them on the line halfway between their gauge faces
    const midPts = (x0, x1) => grid(x0, x1).map(x => [x, (Math.min(gd(x), G2) + G2) / 2 - (gd(x) >= G2 - TO.fw ? 0 : 0)])
    const midAbove = (x0, x1) => [...midPts(x0, x1), [x1, 6], [x0, 6]], midBelow = (x0, x1) => [...midPts(x0, x1), [x1, -6], [x0, -6]]
    const above = (r, x0, x1) => [...arcPts(r, x0, x1), [x1, 6], [x0, 6]] // inside the circle (toward C)
    const below = (r, x0, x1) => [...arcPts(r, x0, x1), [x1, -6], [x0, -6]]
    const zAbove = (z, x0, x1) => [[x0, z], [x1, z], [x1, 6], [x0, 6]], zBelow = (z, x0, x1) => [[x0, z], [x1, z], [x1, -6], [x0, -6]]
    let kc = 0
    const keep = (names, polys) => { for (const n of names) for (const P of polys) { const c = `__keep-${pre}${kc++}`; b.run({op: 'import', data: Buffer.from(xf(prismMesh(P, -1, 2)).orient().obj()).toString('base64'), format: 'obj', name: c, weld: 1e-5}); b.run({op: 'boolean', object: n, with: c, operation: 'INTERSECT'}) } }
    const XW0 = WA + TO.blade - 1
    keep(info.wingT, [above(rgd - TO.fw / 2, XW0, X1), midAbove(XW0, X1)])
    keep(info.wingD, [zBelow(G2 - TO.fw / 2, XW0, X1), midBelow(XW0, X1)])
    keep(nt, [below(rgd, X0, X1), zAbove(G2 - TO.fw / 2, X0, X1)])
    keep(nd, [zAbove(G2, X0, X1), below(rgd - TO.fw / 2, X0, X1)])
    // the V: one nose of the two (body with body, band with band)
    // the V as one solid (both legs, body and band), then split again on one level plane 10 mm under the running top:
    // the two legs lean opposite ways, so their own bands' planes would cut into each other's bodies
    b.run({op: 'boolean', object: nt[0], with: nd[0], operation: 'UNION'})
    nt.push(`${pre}nose-t-head`)
    b.run({op: 'duplicate', object: nt[0], name: nt[1]})
    b.add(nt[1], 'steel-galv'); parts.push(nt[1]); b._meshes.set(nt[1], b._meshes.get(nt[0])) // its box: set below
    const yb = railOffset(lod).top - 0.010, big = [X0 - 1, X1 + 1]
    const half = (n, lo, hi, name) => { b.run({op: 'import', data: Buffer.from(xf(boxMesh([big[0], lo, -8], [big[1], hi, 8])).orient().obj()).toString('base64'), format: 'obj', name, weld: 1e-5}); b.run({op: 'boolean', object: n, with: name, operation: 'INTERSECT'}) }
    half(nt[0], -1, yb, `__lo-${pre}`); half(nt[1], yb, 2, `__hi-${pre}`)
    for (const n of nd) { parts.splice(parts.indexOf(n), 1); b.objects.splice(b.objects.indexOf(n), 1); for (const [, l] of b.slots) { const i = l.indexOf(n); if (i >= 0) l.splice(i, 1) } b.checks.closed.splice(b.checks.closed.indexOf(n), 1); b._meshes.delete(n) }
    // the union's box: the two legs' boxes together (for the probes' and touches' part filters)
    const bxN = (() => { const A = b._meshes.get(nt[0]).bounds(), Bm = xf(along(S(-1).body, rBC, [sN0, rBC.len])).bounds(); return {min: A.min.map((v, i) => Math.min(v, Bm.min[i])), max: A.max.map((v, i) => Math.max(v, Bm.max[i]))} })()
    ;(b._bx ??= new Map()).set(nt[0], bxN); b._bx.set(nt[1], bxN)
    info.nose = nt
    // 5. check rails: 6 m opposite the nose, their faces 41 mm inside each outer rail's gauge face, 20 mm over its top
    const top = railOffset(lod).top
    const chk = (fw) => [[0, BEARER_TOP], [0.070, BEARER_TOP], [0.070, top + TO.checkUp], [0.005, top + TO.checkUp], [0, top + TO.checkUp - 0.005]].map(([w, v]) => [fw * w, v])
    const rCR = line([xn - TO.check / 2, -G2 + TO.fw + bu], [1, 0], TO.check) // 41 clear of the stock's widest point
    info.checkR = imp('check-r', 'steel-dark', along(chk(1), rCR, xsOn(xn - TO.check / 2, xn + TO.check / 2).map(x => x - (xn - TO.check / 2))))
    const rCL = arc(C, R - G2 + TO.fw + bu, -Math.PI / 2, alpha), sc = sAtX(rCL, xn)
    info.checkL = imp('check-l', 'steel-dark', along(chk(-1), rCL, [sc - TO.check / 2, ...bearers.map(x => sAtX(rCL, x)).filter(s => s > sc - TO.check / 2 && s < sc + TO.check / 2), sc + TO.check / 2]))
    // 6. pads under every rail on every bearer it crosses (wedges: flat on the bearer, under the leaning foot), cut with
    // their rails at the frog; slide plates under the blades
    // a pad under a rail at s: its wedge section swept along the rail's own stations (so on a bent rail, the wing's
    // knuckle, the pad's top follows the same chords as the rail's foot)
    const padUnder = (route, sg, s, railSt) => {
        const T = toTrack(0, sg), lo = [[-0.075, 0], [0.075, 0]].map(([w, h]) => T([w, h]))
        const sec = [[lo[0][0], BEARER_TOP], [lo[1][0], BEARER_TOP], lo[1], lo[0]]
        return alongUnit(() => sec, route, railSt ?? [s - SLEEPER.top / 2, s + SLEEPER.top / 2], s - SLEEPER.top / 2, s + SLEEPER.top / 2)
    }
    const padsOn = (name, route, xs, sg, sOf, railSt) => { const m = new Mesh(); for (const x of xs) m.merge(padUnder(route, sg, sOf(x), railSt)); return m.V.length ? imp(name, 'rubber', m) : null }
    const inX = (x0, x1) => bearers.filter(x => x > x0 + 0.12 && x < x1 - 0.12)
    if (lod < 2) {
        pads.push(padsOn('pad-stock-r', rSR, inX(WA, end), -1, x => x - WA))
        pads.push(padsOn('pad-stock-l', rSL, inX(WA, rSL.at(rSL.len).p[0]), 1, x => sAtX(rSL, x)))
        const sOnPoly = r => x => { const p = r.pts; let s = 0; for (let i = 1; i < p.length; i++) { const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); if (x <= p[i][0] + 1e-9) return s + l * (x - p[i - 1][0]) / (p[i][0] - p[i - 1][0]); s += l } return s }
        const pwT = padsOn('pad-wing-t', rWT, inX(WA + TO.blade, wingEnd), 1, sOnPoly(rWT), sW(rWT)), pwD = padsOn('pad-wing-d', rWD, inX(info.heelC[0], wingEnd), -1, sOnPoly(rWD), sW(rWD))
        const pnT = padsOn('pad-nose-t', rNT, inX(xn, end), 1, x => x - xn), pnD = padsOn('pad-nose-d', rBC, inX(xn, rBC.at(rBC.len).p[0]), -1, x => sAtX(rBC, x))
        keep([pwT], [above(rgd - TO.fw / 2, XW0, X1), midAbove(XW0, X1)]); keep([pwD], [zBelow(G2 - TO.fw / 2, XW0, X1), midBelow(XW0, X1)])
        keep([pnT], [below(rgd, X0, X1), zAbove(G2 - TO.fw / 2, X0, X1)]); keep([pnD], [zAbove(G2, X0, X1), below(rgd - TO.fw / 2, X0, X1)])
        b.run({op: 'boolean', object: pnT, with: pnD, operation: 'UNION'})
        // and the pads under the V give way to the nose's feet
        for (const n of info.nose) { b.run({op: 'duplicate', object: n, name: `__nf-${pre}${n}`}); b.run({op: 'boolean', object: pnT, with: `__nf-${pre}${n}`, operation: 'DIFFERENCE'}) }
        { const n = pnD; parts.splice(parts.indexOf(n), 1); b.objects.splice(b.objects.indexOf(n), 1); for (const [, l] of b.slots) { const i = l.indexOf(n); if (i >= 0) l.splice(i, 1) } b.checks.closed.splice(b.checks.closed.indexOf(n), 1); b._meshes.delete(n) }
        pads.push(pwT, pwD, pnT)
        info.pads = {stockR: `${pre}pad-stock-r`, stockL: `${pre}pad-stock-l`, wingT: pwT, wingD: pwD, nose: pnT}
    }
    // slide plates (48 mm, steel) under each blade on its bearers, from 5 mm off the stock rail's foot, 320 wide
    const plates = new Mesh()
    for (const x of bearers.filter(x => x > WA + 0.15 && x < WA + TO.blade - 0.15)) {
        const zL = rSL.at(sAtX(rSL, x)).p[1], ySP = FOOT_Y + 0.038 - 0.050 * Math.sin(INCL)
        for (const [z0, z1] of [[zL - 0.087 - 0.32, zL - 0.087], [-uc + 0.080, -uc + 0.080 + 0.32]]) plates.merge(boxMesh([x - SLEEPER.top / 2, BEARER_TOP, z0], [x + SLEEPER.top / 2, ySP, z1]))
    }
    info.plates = imp('slide-plates', 'steel-dark', plates)
    // the point machine beside the toe, outside the structure gauge, on two long bearers (chosen: 1.2 x 0.4 x 0.3)
    info.machine = imp('point-machine', 'steel-dark', boxMesh([WA - 0.9, BEARER_TOP, -2.0], [WA + 0.3, BEARER_TOP + 0.30, -1.6]))
    info.parts = parts
    return info
}
