/**
 * The corner unit (town-set.spec.md 1.2 shop-corner; 1.3 pub uses it too): a terrace plot whose corner side has no
 * neighbour. Its corner is cut by a 1.5 m splay through all storeys; the street walls (front, splay, side) are one and
 * a half bricks, mitred at the splay's angles; the shopfront runs round the front, the splay (the shop door, in a
 * lobby) and the side; fascia, cornices, string course and gutter turn both angles; the roof is hipped round the
 * corner (front, splay facet, side hip, back) and meets the terrace at the party line like the shop's.
 *
 * `corner` +1 puts the corner at +x, -1 at -x (made as built: every handed part is placed for its side).
 */
import {MM, STEP, GROUND, UPPER, BRICK, GROOVE_MEAN, HALF, Parts, WallFrame, brickWall, corniceProfile, onFace, bandProfile} from './common.mjs'
import {sashWindow, trimShare0} from './sash.mjs'
import {Shopfront, SF} from './shopfront.mjs'
import {sub, add, mul, dot, unit, inset, turn2, angleFor, turnParts, hipRoof, aboveRoof, roll, eavePlanes, underAt} from './plan.mjs'
import {PITCH, ROOF_T, SLATE_GAUGE, SLATE_STEP, CORNICE_H, CORNICE_P, RECESS, F1, F2, WIN1, WIN2, BACKWIN, STACK, STRING, DOOR} from './terrace.mjs'
import * as kitDoor from '../door/door.mjs'
import {DOOR as KIT_DOOR, T as KIT_T} from '../kit/kit.mjs'

const J = 'door-paint'
const SPLAY = 1.5, PIER = {face: 0.4, splay: 0.2} // the splay (chosen); the angle piers' lengths along the faces (chosen)

/** solve n1·p = c1, n2·p = c2 */
const meet = (n1, c1, n2, c2) => { const d = n1[0] * n2[1] - n1[1] * n2[0]; return [(c1 * n2[1] - n1[1] * c2) / d, (n1[0] * c2 - c1 * n2[0]) / d] }

export function buildCorner(b, o = {}) {
    const lod = b.lod, R = new Parts(b)
    const pub = o.kind === 'pub', tavern = !!o.tavern, parapet = pub && !tavern
    const uppers = tavern ? 1 : 2
    const s = o.corner ?? 1, W = o.W ?? 6.0, D = o.D ?? 10.0, eaves = o.eaves ?? (STEP + GROUND + uppers * UPPER)
    const pitch = o.pitch ?? PITCH, roofSlot = o.roofSlot ?? 'slate', gauge = o.gauge ?? SLATE_GAUGE
    const wallSlot = o.render ? 'plaster' : 'brick', grooved = !o.render, dress = pub ? 'plaster' : 'stone', faceOpts = undefined, MEAN = GROOVE_MEAN
    const CH = eaves / 30, PAR = 0.9, yPar = eaves + PAR // the eaves cornice (Benjamin: 1/30); the pub's parapet (chosen)
    const wins = uppers === 2 ? [[1, WIN1], [2, WIN2]] : [[1, WIN1]]
    const X = v => s * v // a distance towards the corner side
    const xs = X(W / 2), xp = -xs, zF = D / 2, zB = -D / 2, g = SPLAY / Math.SQRT2
    const Pf = [xs - X(g), zF], Ps = [xs, zF - g], tS = BRICK.oneHalf, tB = BRICK.one
    const nF = [0, 1], nS = [s, 0], nP = unit([s, 1]), dP = unit(sub(Ps, Pf)) // outward normals; the splay's direction from Pf to Ps
    const M = mul(add(Pf, Ps), 0.5), fP = angleFor(nP) // the splay's centre; the turn that takes local +z onto it
    const lx = turn2([1, 0], fP) // the splay frame's local +x in the world
    const sgnL = dot(lx, dP) > 0 ? 1 : -1 // +1 if local +x runs from Pf to Ps
    const xi = xp + X(HALF) // the party wall's inside face
    const lo = (a, c) => Math.min(a, c), hi = (a, c) => Math.max(a, c)
    const box = (n, slot, p, q, op) => R.box(n, slot, [lo(p[0], q[0]), lo(p[1], q[1]), lo(p[2], q[2])], [hi(p[0], q[0]), hi(p[1], q[1]), hi(p[2], q[2])], op)
    const E = 0.6 // runs overshoot an angle by this before the mitre cut
    const yCor = eaves - CH, yBC = eaves - 0.2
    const frontRec = [[SF.fascia1, SF.top + 5 * MM], [STRING.y0, STRING.y0 + STRING.h], [yCor, eaves]]
    const names = {}

    // ---- the plan: outer outline, the inside outline (floors), the roof ----
    const outer = [[xp, zB], [xp, zF], Pf, Ps, [xs, zB]]
    const inner = inset(outer, [HALF, tS, tS, tS, tB])
    // behind a parapet the roof's eaves are the street walls' inside faces (a gutter behind the parapet)
    const roofPoly = parapet ? inset(outer, [0, tS, tS, tS, 0]) : outer
    const onParty = p => Math.abs(p[0] - xp) < 1e-6
    const roofEdges = roofPoly.map((p, i) => [p, roofPoly[(i + 1) % roofPoly.length]]).filter(([p, q]) => !(onParty(p) && onParty(q)))
    const roof = {poly: roofPoly, edges: roofEdges, inside: [0, 0], y0: eaves, pitch}
    const planes = eavePlanes(roof.edges, roof.inside, roof.y0, roof.pitch)
    const zMid = parapet ? (zF - tS + zB) / 2 : 0 // the ridge line
    const yRidge = underAt(planes, [xp, zMid])
    const roofCut = tag => aboveRoof(b, tag, planes)
    const yStackTop = yRidge + ROOF_T / Math.cos(pitch) + 0.12 + 0.61 + 0.1 // the ridge roll's top + 2 ft, then the cap

    // ---- the slab and floor finish: inside the walls, out to the stallrisers' backs on the front and the side ----
    const zr = zF - SF.riserU[1], xr = xs - X(HALF) // the side's stallrisers stand 107.5 deep (the slab is then centred on the plot)
    const zP = Ps[1] - PIER.face - (o.sideRun ?? 3.6) // the side shopfront's back end (the solid ground wall behind it)
    const slabA = inset([[xp, zP], [xp, zF], Pf, Ps, [xs, zP]], [HALF, SF.riserU[1], tS, HALF, 0])
    const yS0 = STEP - 0.02
    b.prismY('slab-a', 'concrete', slabA, 0, yS0); R.add('slab-a', [lo(xi, xr), 0, zP], [hi(xi, xr), yS0, zr])
    box('slab-b', 'concrete', [xi, 0, zB + tB], [xs - X(tS), yS0, zP])
    R.join('slab', ['slab-a', 'slab-b'])
    // ---- party half (to the plot line), notched for the courses' tails, cut to the roof ----
    {
        const n = 'party', x0 = xp, x1 = xi
        box(n, wallSlot, [x0, 0, zB], [x1, yRidge + 1, zF])
        const rc = [...frontRec.map(([ya, yb], i) => R.cutter(`${n}-rf${i}`, [lo(x0, x1) - 0.002, ya, zF - RECESS], [hi(x0, x1) + 0.002, yb + (yb >= eaves && !parapet ? 0.5 : 0), zF + 0.002])),
            ...(parapet ? [R.cutter(`${n}-par`, [lo(x0, x1) - 0.002, yPar, zF - tS - 0.002], [hi(x0, x1) + 0.002, yRidge + 2, zF + 0.002])] : []),
            R.cutter(`${n}-rb`, [lo(x0, x1) - 0.002, yBC, zB - 0.002], [hi(x0, x1) + 0.002, eaves + 0.5, zB + RECESS])]
        const st = stackCut(`${n}-st`)
        b.cut(n, [...rc, st]); cutWith(n, roofCut(n))
        names.party = n
    }
    function stackCut(n) { const a = xp, c = xp + X(STACK.w / 2); return R.cutter(n, [lo(a, c) - 0.002, eaves, zMid - STACK.d / 2], [hi(a, c) + 0.002, yStackTop + 1, zMid + STACK.d / 2]) }

    // ---- upper street walls: front, splay, side (one and a half bricks), mitred at the angles, cut to the roof ----
    const y0W = SF.fascia1
    const sashOpts = {panes: tavern ? {cols: 3, up: 2, down: 2} : {cols: o.bars ?? 1, up: 1, down: 1}, ...(pub ? {arch: false, sillSlot: dress} : {}), ...(tavern && lod === 2 ? {sillOn: false} : {})} // (the tavern's render sills on render: their colour is the wall's; gone at LOD 2)
    const fWins = [], sWins = []
    const frontBays = o.frontBays ?? [xp + X(1.5), xs - X(2.4)]
    const sideBays = o.sideBays ?? [Ps[1] - PIER.face - 0.9, Ps[1] - PIER.face - 2.7]
    const fcuts = [], scuts = [], pcuts = []
    const FXw = new WallFrame(R, 'x'), FZw = new WallFrame(R, 'z')
    for (const [st, win] of wins) {
        for (const [k, cx] of frontBays.entries()) { const w = sashWindow(R, `fw${st}${k}-`, {axis: 'x', cx, y0: win.sill, w: win.w, h: win.h, face: zF, dir: 1, lod, ...sashOpts}); fcuts.push(...w.cuts); fWins.push(w); if (parapet) fcuts.push(...surround(FXw, `fw${st}${k}-`, w, zF, 1, st === 1)) }
        for (const [k, cz] of sideBays.entries()) { const w = sashWindow(R, `sw${st}${k}-`, {axis: 'z', cx: cz, y0: win.sill, w: win.w, h: win.h, face: xs, dir: s, lod, ...sashOpts}); scuts.push(...w.cuts); sWins.push(w); if (parapet) scuts.push(...surround(FZw, `sw${st}${k}-`, w, xs, s, st === 1)) }
    }
    /** a stucco surround (architrave, a cornice hood, a pediment on the first floor), set 20 mm into the wall's face */
    function surround(F, p, w, face, dir, ped) {
        // the parts stand on the wall's face as built at this level (the brick faces at LOD 0, the joints' mean plane
        // beyond), so they touch it without a pocket. LOD 0: an architrave of three fasciae and a moulded hood; LOD 1:
        // plain; LOD 2: the head and the hood one box (their outline)
        const f0 = grooved && lod > 0 ? MEAN : 0
        const U = d => face - dir * d, A = 0.12, x0 = lo(w.a0, w.a1), x1 = hi(w.a0, w.a1), yT = w.yT, y0 = w.y0, yH = yT + A + 0.15
        const steps = lod === 0 ? [[0, 0.025], [0.04, 0.032], [0.08, 0.04]] : [[0, 0.04]] // [from the outer edge, out]
        const jamb = (n, edge, sgn) => { // edge: the outer edge's a; sgn: +1 if the jamb runs towards +a from it
            const pts = [[edge, U(f0)]]; steps.forEach(([d, out], i) => { pts.push([edge + sgn * d, U(-out)]); pts.push([edge + sgn * (i + 1 < steps.length ? steps[i + 1][0] : A), U(-out)]) })
            pts.push([edge + sgn * A, U(f0)])
            const poly = pts.map(([a, u]) => F.axis === 'x' ? [a, u] : [u, a])
            b.prismY(n, 'plaster', poly, y0, yT + (lod < 2 ? A : 0)); R.add(n, [Math.min(...poly.map(q => q[0])), y0, Math.min(...poly.map(q => q[1]))], [Math.max(...poly.map(q => q[0])), yT + A, Math.max(...poly.map(q => q[1]))])
        }
        jamb(`${p}sur-l`, x0 - A, 1); jamb(`${p}sur-r`, x1 + A, -1)
        const prof = corniceProfile(0.15, 0.12, lod, {curve: 3})
        if (lod < 2) {
            const hsec = [[U(f0), yT + A]]; steps.forEach(([d, out], i) => { hsec.push([U(-out), yT + A - d]); hsec.push([U(-out), yT + A - (i + 1 < steps.length ? steps[i + 1][0] : A)]) }); hsec.push([U(f0), yT])
            F.along(`${p}sur-h`, 'plaster', hsec, x0, x1)
            F.along(`${p}hood`, 'plaster', [[U(f0), yT + A], ...onFace(prof, face, dir, yT + A).slice(1, -1), [U(f0), yH]], x0 - A - 0.06, x1 + A + 0.06)
        } else F.box(`${p}hood`, 'plaster', x0 - A - 0.06, x1 + A + 0.06, yT, yH, U(f0), U(-0.12))
        if (ped) F.thru(`${p}ped`, 'plaster', [[x0 - A - 0.06, yH], [x1 + A + 0.06, yH], [(x0 + x1) / 2, yH + 0.28]], U(f0), U(-0.10))
        return []
    }
    const top = parapet ? yPar : yRidge + 1
    const wallRec = frontRec.map(r => [...r, RECESS])
    brickWall(R, 'wall-f', {axis: 'x', a0: lo(xi, Pf[0] + X(E)), a1: hi(xi, Pf[0] + X(E)), uIn: zF - tS, uOut: zF, y0: y0W, y1: top, lod, recesses: wallRec, slot: wallSlot, grooved, faceOpts}); cutWith('wall-f', fcuts)
    brickWall(R, 'wall-s', {axis: 'z', a0: zB, a1: Ps[1] + E, uIn: xs - X(tS), uOut: xs, y0: y0W, y1: top, lod, recesses: wallRec, slot: wallSlot, grooved, faceOpts}); cutWith('wall-s', scuts)
    // the splay wall: built along local x at the origin (outside +z), with a blind window a storey, then turned into place
    const spNames = []
    for (const [st, win] of wins) { const w = sashWindow(R, `pw${st}-`, {axis: 'x', cx: 0, y0: win.sill, w: win.w, h: win.h, face: 0, dir: 1, lod, blind: true, ...(pub ? {arch: false, sillSlot: dress} : {})}); pcuts.push(...w.cuts); spNames.push(...w.names) }
    if (parapet) { // a blank name panel on the parapet over the corner (chosen)
        const poly = [[-0.55, eaves + 0.12], [0.55, eaves + 0.12], [0.55, eaves + 0.72], [-0.55, eaves + 0.72]]
        FXw.thru('name-panel', 'plaster', poly, grooved && lod > 0 ? -MEAN : 0, 0.04); spNames.push('name-panel')
    }
    brickWall(R, 'wall-p', {axis: 'x', a0: -SPLAY / 2 - E, a1: SPLAY / 2 + E, uIn: -tS, uOut: 0, y0: y0W, y1: top, lod, recesses: wallRec, slot: wallSlot, grooved, faceOpts}); cutWith('wall-p', pcuts)
    turnParts(R, ['wall-p', ...spNames], fP, [M[0], 0, M[1]])
    // the mitres, then the roof, in two booleans: one DIFFERENCE with the mitre and roof cutters together leaves an
    // unsound mesh (kernel bug, scratch repro-multicut: closed and outward, but a union changes its volume)
    const rc = n => parapet ? [] : roofCut(n) // behind a parapet the walls stop flat at its top
    cutWith('wall-f', [...mit('wall-f', Pf, nF, nP, [xi, zF]), ...rc('wall-f')])
    cutWith('wall-s', [...mit('wall-s', Ps, nS, nP, [xs, zB]), ...rc('wall-s')])
    cutWith('wall-p', [...mit('wall-p', Pf, nP, nF, M, 'a'), ...mit('wall-p', Ps, nP, nS, M, 'b'), ...rc('wall-p')])
    // one cutter a boolean: a DIFFERENCE with several overlapping turned cutters can leave an unsound mesh (kernel bug,
    // scratch repro-multicut: closed and outward, but a later union changes its volume)
    function cutWith(n, cs) { if (cs.length) b.cut(n, cs) } // (one boolean for all the cutters: the multi-cutter DIFFERENCE bug is fixed in manifold-3d 4.0.0)
    function mit(n, c, na, nb, keep, tag = '') {
        let m = unit(sub(na, nb)); if (dot(m, sub(keep, c)) > 0) m = mul(m, -1)
        const name = `${n}-mitre${tag}`, f = Math.atan2(-m[1], m[0]), ctr = add(c, mul(m, 0.5))
        b.run({op: 'primitive', type: 'cube', name, width: 1, height: 60, depth: 2.4, position: [0, 20, 0]})
        b.run({op: 'transform', object: name, angle: f, axis: 'y', pivot: [0, 0, 0]})
        b.run({op: 'transform', object: name, move: [ctr[0], 0, ctr[1]]})
        return [name]
    }

    // ---- runs round the corner: a section along the front, the splay and the side, mitred at both angles ----
    // sec(face, dir) -> [u, y]; ends: front from xFrom to the angle, side from the angle to zTo
    function run3(n, slot, sec, {xFrom = xp, zTo = zB, front = true, side = true} = {}) {
        const out = []
        if (front) { const nm = `${n}-f`; R.b.prismX(nm, slot, sec(zF, 1), lo(xFrom, Pf[0] + X(E)), hi(xFrom, Pf[0] + X(E))); addBox(nm, 'x', sec(zF, 1), xFrom, Pf[0] + X(E)); cutWith(nm, mit(nm, Pf, nF, nP, [xFrom, zF])); out.push(nm) }
        if (side) { const nm = `${n}-s`; R.b.prismZ(nm, slot, sec(xs, s), lo(zTo, Ps[1] + E), hi(zTo, Ps[1] + E)); addBox(nm, 'z', sec(xs, s), zTo, Ps[1] + E); cutWith(nm, mit(nm, Ps, nS, nP, [xs, zTo])); out.push(nm) }
        const nm = `${n}-p`; R.b.prismX(nm, slot, sec(0, 1), -SPLAY / 2 - E, SPLAY / 2 + E); addBox(nm, 'x', sec(0, 1), -SPLAY / 2 - E, SPLAY / 2 + E)
        turnParts(R, [nm], fP, [M[0], 0, M[1]])
        cutWith(nm, [...mit(nm, Pf, nP, nF, M, 'a'), ...mit(nm, Ps, nP, nS, M, 'b')]); out.push(nm)
        for (const x of out) R.b.smooth.set(x, 5)
        return out
    }
    function addBox(nm, axis, sec, a0, a1) {
        const us = sec.map(p => p[0]), ys = sec.map(p => p[1])
        if (axis === 'x') R.add(nm, [lo(a0, a1), Math.min(...ys), Math.min(...us)], [hi(a0, a1), Math.max(...ys), Math.max(...us)])
        else R.add(nm, [Math.min(...us), Math.min(...ys), lo(a0, a1)], [Math.max(...us), Math.max(...ys), hi(a0, a1)])
    }
    // the string course and the eaves cornice (tails in the walls' recesses), modillions at LOD 0, the gutter on top
    run3('string', dress, (f, d) => [[f - d * RECESS, STRING.y0], ...onFace(bandProfile(STRING.h, STRING.out, lod), f, d, STRING.y0), [f - d * RECESS, STRING.y0 + STRING.h]])
    const prof = corniceProfile(CH, CORNICE_P, lod)
    run3('cornice', dress, (f, d) => [[f - d * RECESS, yCor], ...onFace(prof, f, d, yCor).slice(1, -1), [f - d * RECESS, eaves]])
    const gs = (f, d) => (lod === 2 ? [[0, 0], [0.25, 0], [0.25, 0.12], [0, 0.12]] : [[0, 0], [0.18, 0], [0.22, 0.03], [0.23, 0.07], [0.25, 0.12], [0.24, 0.12], [0.215, 0.07], [0.20, 0.03], [0.17, 0.015], [0.02, 0.015], [0.02, 0.12], [0, 0.12]]).map(([u, y]) => [f + d * u, eaves + y])
    if (!parapet) run3('gutter', 'steel-dark', gs)
    else run3('coping', 'stone', (f, d) => [[f - d * (tS + 0.05), yPar], [f + d * 0.05, yPar], [f + d * 0.05, yPar + 0.06], [f + d * 0.02, yPar + 0.09], [f - d * (tS + 0.02), yPar + 0.09], [f - d * (tS + 0.05), yPar + 0.06]])

    // ---- the roof: hipped round the corner, slate, with clay hip and ridge rolls and a half stack on the party wall ----
    const tileMode = lod === 0 || (lod === 1 && gauge >= 0.15) ? 'full' : 'mean' // 100 mm tile courses are 1.7 px at the LOD 1 distance: flat (spec 0.8)
    const rf = hipRoof(R, 'roof-', {...roof, t: ROOF_T, gauge, step: SLATE_STEP, mode: tileMode, slot: roofSlot})
    const rolls = []
    // a hip's roll stops short of the eave, clear of the gutter (0.35 m in plan)
    const trimHip = ([p, q]) => { const [lo3, hi3] = p[1] < q[1] ? [p, q] : [q, p], d = Math.hypot(hi3[0] - lo3[0], hi3[2] - lo3[2]), f = Math.min(0.5, 0.35 / d); return [lo3.map((v, i) => v + (hi3[i] - v) * f), hi3] }
    // (LOD 2 on a clay roof: the rolls are the roof's own colour and 0.1 m proud, under a pixel at 182 m: they go)
    if (!(lod === 2 && roofSlot === 'clay-tile')) for (const [k, seg] of [...rf.ridges, ...rf.hips.map(trimHip)].entries()) { const lift = rf.dy + (tileMode === 'full' ? 0 : SLATE_STEP / 2); rolls.push(roll(R, `roll-${k}`, 'clay-tile', seg.map(p => [p[0], p[1] + lift, p[2]]), {seg: [6, 4, 2][lod]})) }
    for (const r of rolls) R.overlap(r, 'roof-*', 'the rolls are bedded over the hips and ridge')
    for (const r of rolls) for (const q of rolls) if (r < q) R.overlap(r, q, 'the rolls meet at the hips\' heads')
    for (const fct of rf.facets) b.cut(fct.name, [stackCut(`${fct.name}-st`)])
    for (const r of rolls) b.cut(r, [stackCut(`${r}-st`)])
    {
        const a = xp, c = xp + X(STACK.w / 2), capY = yStackTop - STACK.cap
        box('stack', 'brick', [a, eaves, zMid - STACK.d / 2], [c, capY, zMid + STACK.d / 2])
        box('cap', dress, [a, capY, zMid - STACK.d / 2 - STACK.over], [c + X(STACK.over), yStackTop, zMid + STACK.d / 2 + STACK.over])
        for (const [k, z] of [[0, zMid - 0.15], [1, zMid + 0.15]]) R.cyl(`pot-${k}`, 'clay-tile', [(a + c) / 2, yStackTop, z], STACK.pot[0], STACK.pot[1], {segments: [16, 10, 6][lod], radiusTop: STACK.pot[0] * 0.8})
        b.contact('cap', 'stack')
    }

    // ---- the back wall: the kit door, a window, two windows a storey over; a corbelled eaves course and a gutter ----
    const bcuts = [], bWins = []
    const doorX = xp + X(1.5), ro = KIT_DOOR.ro
    bcuts.push(R.cutter('bw-door-ro', [doorX - ro[0] / 2, STEP, zB - 0.002], [doorX + ro[0] / 2, STEP + ro[1], zB + tB + 0.002]))
    const backBays = [xp + X(1.5), xs - X(1.5)]
    for (const [st, y0] of [[0, 1.05], [1, F1 + 0.85], [2, F2 + 0.85]].slice(0, uppers + 1)) for (const [k, cx] of backBays.entries()) {
        if (st === 0 && k === 0) continue
        const w = sashWindow(R, `bw${st}${k}-`, {axis: 'x', cx, y0, w: BACKWIN.w, h: BACKWIN.h, face: zB, dir: -1, lod, ...sashOpts}); bcuts.push(...w.cuts); bWins.push(w)
    }
    const xbe = xs - X(tS) // the back wall butts on the side wall
    brickWall(R, 'back-wall', {axis: 'x', a0: lo(xi, xbe), a1: hi(xi, xbe), uIn: zB + tB, uOut: zB, y0: 0, y1: yRidge + 1, lod, cuts: bcuts, recesses: [[yBC, eaves, RECESS]], slot: wallSlot, grooved, faceOpts})
    cutWith('back-wall', roofCut('back-wall'))
    const FX = new WallFrame(R, 'x')
    FX.along('corbel-b', wallSlot, lod < 2 ? [[zB + RECESS, yBC], [zB - 0.04, yBC], [zB - 0.04, yBC + 0.075], [zB - 0.08, yBC + 0.075], [zB - 0.08, eaves], [zB + RECESS, eaves]] : [[zB + RECESS, yBC], [zB - 0.08, yBC], [zB - 0.08, eaves], [zB + RECESS, eaves]], lo(xp, xbe), hi(xp, xbe)) // (LOD 2: its outline box)
    R.prismX('gutter-b', 'steel-dark', gs(zB, -1), lo(xp, xs), hi(xp, xs))
    b.place(kitDoor, 'back-door', {rotY: 2, move: [doorX, STEP, zB + KIT_T / 2]})
    R.group('back-door/*', [doorX - ro[0] / 2 - 0.06, 0, zB - 0.05], [doorX + ro[0] / 2 + 0.06, STEP + ro[1] + 0.06, zB + KIT_T + 0.01])

    // ---- floors and ceilings in the inside outline ----
    const fl = (n, slot, y0, y1) => { b.prismY(n, slot, inner, y0, y1); R.add(n, [Math.min(...inner.map(p => p[0])), y0, Math.min(...inner.map(p => p[1]))], [Math.max(...inner.map(p => p[0])), y1, Math.max(...inner.map(p => p[1]))]) }
    fl('ceiling-0', 'plaster', F1 - 0.27, F1 - 0.25); fl('floor-1', 'wood-raw', F1 - 0.25, F1)
    if (uppers > 1) { fl('ceiling-1', 'plaster', F2 - 0.27, F2 - 0.25); fl('floor-2', 'wood-raw', F2 - 0.25, F2) }
    fl('ceiling-2', 'plaster', eaves - 0.22, eaves - 0.20); fl('loft', 'wood-raw', eaves - 0.20, eaves)

    // ---- the ground storey: angle piers, the side's solid wall behind its shopfront, bressumers ----
    const pierPoly = (C, da, na, wa, db, nb, wb) => {
        const A = add(C, mul(da, wa)), B = add(C, mul(db, wb)), Ci = meet(na, dot(na, C) - tS, nb, dot(nb, C) - tS)
        return [A, C, B, sub(B, mul(nb, tS)), Ci, sub(A, mul(na, tS))]
    }
    const yB0 = SF.fascia0 + 0.15
    const pierCuts = {slab: [], 'floor-0-a': []}
    const pier = (n, poly) => { // (LOD 2: the piers stand on the step's floor, the slab and floor uncut: their 150 mm foot is a pixel)
        const yp = lod < 2 ? 0 : STEP
        if (lod < 2) for (const t of ['slab', 'floor-0-a']) { const c = `${t}-${n}`; b.prismY(c, null, poly, -0.01, STEP + 0.01); pierCuts[t].push(c) }
        b.prismY(n, wallSlot, poly, yp, y0W); R.add(n, [Math.min(...poly.map(p => p[0])), yp, Math.min(...poly.map(p => p[1]))], [Math.max(...poly.map(p => p[0])), y0W, Math.max(...poly.map(p => p[1]))]) }
    pier('pier-f', pierPoly(Pf, [-s, 0], nF, PIER.face, dP, nP, PIER.splay))
    pier('pier-s', pierPoly(Ps, [0, -1], nS, PIER.face, mul(dP, -1), nP, PIER.splay))
    brickWall(R, 'wall-s0', {axis: 'z', a0: zB, a1: zP, uIn: xs - X(tS), uOut: xs, y0: 0, y1: y0W, lod, slot: wallSlot, grooved, faceOpts})
    const xf0 = Pf[0] - X(PIER.face), zs0 = Ps[1] - PIER.face // the shopfronts' ends at the piers
    box('bressumer-f', 'steel-dark', [xi, yB0, zF - tS], [xf0, y0W, zF]); box('head-f', J, [xi, SF.fascia0, zF - tS], [xf0, yB0, zF])
    box('bressumer-s', 'steel-dark', [xs - X(tS), yB0, zP], [xs, y0W, zs0]); box('head-s', J, [xs - X(tS), SF.fascia0, zP], [xs, yB0, zs0])
    const spL = SPLAY / 2 - PIER.splay // the splay's opening, half
    const splPre = [R.box('bressumer-p', 'steel-dark', [-spL, yB0, -tS], [spL, y0W, 0]), R.box('head-p', J, [-spL, SF.fascia0, -tS], [spL, yB0, 0])] // local splay parts (turned with the rest)

    // ---- the ground storey's fronts ----
    const sfF = new Shopfront(R, {axis: 'x', face: zF, dir: 1, lod, riserKind: pub && !tavern ? 'none' : (o.stallriser ?? 'panel'), riserSlot: pub && !tavern ? 'stone' : o.stallriser === 'tile' ? 'brick' : J})
    const sfS = new Shopfront(R, {axis: 'z', face: xs, dir: s, lod, riserKind: pub && !tavern ? 'none' : (o.stallriser ?? 'panel'), riserSlot: pub && !tavern ? 'stone' : o.stallriser === 'tile' ? 'brick' : J})
    const sfStone = new Shopfront(R, {axis: 'x', face: zF, dir: 1, lod, joinery: pub ? 'stone' : J})
    const sfStoneS = new Shopfront(R, {axis: 'z', face: xs, dir: s, lod, joinery: pub ? 'stone' : J})
    const P = SF.post, yT = SF.transom, PJ = pub ? 'stone' : J // the pub's pilasters are polished stone
    const fa = (a, c) => [lo(a, c), hi(a, c)]
    // party pilaster (half) and the fascias round the corner
    sfStone.pilaster('pil-p-', lo(xp, xp + X(0.1)), hi(xp, xp + X(0.1)), {plinth: [lo(xp, xp + X(0.125)), hi(xp, xp + X(0.125))]})
    run3('fascia', J, (f, d) => [[f, SF.fascia0], [f + d * SF.fasciaOut, SF.fascia0], [f + d * SF.fasciaOut, SF.fascia1], [f, SF.fascia1]], {xFrom: xp + X(0.1), zTo: zP})
    run3('sf-cornice', J, (f, d) => { const pr = corniceProfile(SF.top - SF.fascia1, SF.corniceOut, lod, {curve: 3}); return [[f - d * RECESS, SF.fascia1], ...onFace(pr, f, d, SF.fascia1).slice(1, -1), [f - d * RECESS, SF.top]] })
    if (lod < 2) run3('sf-lead', 'steel-dark', (f, d) => [[f - d * RECESS, SF.top], [f + d * SF.corniceOut, SF.top], [f + d * SF.corniceOut, SF.top + 5 * MM], [f - d * RECESS, SF.top + 5 * MM]])
    // angle pilasters wrapping the piers, and one at the side front's back end
    const casing = (n, C, da, na, db, nb, w, out, y0, y1) => {
        const A = add(C, mul(da, w)), B = add(C, mul(db, w)), Co = meet(na, dot(na, C) + out, nb, dot(nb, C) + out)
        const poly = [C, A, add(A, mul(na, out)), Co, add(B, mul(nb, out)), B]
        b.prismY(n, PJ, poly, y0, y1); R.add(n, [Math.min(...poly.map(p => p[0])), y0, Math.min(...poly.map(p => p[1]))], [Math.max(...poly.map(p => p[0])), y1, Math.max(...poly.map(p => p[1]))])
    }
    for (const [k, C, da, na, db, nb] of [['f', Pf, [-s, 0], nF, dP, nP], ['s', Ps, [0, -1], nS, mul(dP, -1), nP]]) {
        if (lod < 2) { casing(`pil-${k}-plinth`, C, da, na, db, nb, 0.225, SF.plinthOut, 0, SF.riser); casing(`pil-${k}-shaft`, C, da, na, db, nb, 0.2, SF.pilOut, SF.riser, SF.fascia0) }
        else casing(`pil-${k}-shaft`, C, da, na, db, nb, 0.225, SF.plinthOut, 0, SF.fascia0) // LOD 2: the plinth and the shaft as their outline
    }
    sfStoneS.pilaster('pil-b-', zP - 0.2, zP, {plinth: [zP - 0.225, zP + 0.025]})
    const rB = {uBack: HALF} // the side's stallrisers stand 107.5 deep (the slab reaches them)
    if (!pub) {
        // the shop: a side door to the flats at the party end, display lights; the side street's two bays
        const side1 = xi + X(DOOR.w + 2 * 0.003 + 2 * 0.0575)
        sfF.riser('riser-0', ...fa(side1, xf0)); sfF.cill('cill-0', ...fa(side1, xf0))
        R.box('step-side', 'stone', [lo(xi, side1), 0, zr], [hi(xi, side1), STEP, zF])
        sfF.post('sd-jamb-l', ...fa(xi, xi + X(0.0575)), STEP, SF.head); sfF.post('sd-jamb-r', ...fa(side1 - X(0.0575), side1), STEP, SF.head)
        const midF = (side1 + xf0) / 2
        sfF.post('post-0', ...fa(side1, side1 + X(0.1)), SF.cill, SF.head); sfF.post('post-1', ...fa(midF - P / 2, midF + P / 2), SF.cill, SF.head)
        const fl1 = [[side1 + X(0.1), midF - X(P / 2)], [midF + X(P / 2), xf0]]
        fl1.forEach(([a, c], i) => { sfF.glass(`glass-f${i}`, ...fa(a, c), SF.cill, yT); sfF.post(`transom-f${i}`, ...fa(a, c), yT, SF.tBar); sfF.glass(`tlight-f${i}`, ...fa(a, c), SF.tBar, SF.head) })
        sfF.post('transom-sd', ...fa(xi + X(0.0575), side1 - X(0.0575)), yT, SF.tBar); sfF.glass('tlight-sd', ...fa(xi + X(0.0575), side1 - X(0.0575)), SF.tBar, SF.head)
        sfF.post('head-fr', ...fa(xi, xf0), SF.head, SF.fascia0)
        // the side door to the flats, hinged on its party-side jamb, opening inward
        const sdA = xi + X(0.0575 + 0.003), sdB = side1 - X(0.0575 + 0.003), sdu = [zF - SF.frameU[0] - 0.005 - DOOR.t, zF - SF.frameU[0] - 0.005]
        box('side-door', J, [sdA, STEP + 0.003, sdu[0]], [sdB, STEP + 0.003 + DOOR.h, sdu[1]])
        sfF.post('sd-head', ...fa(xi + X(0.0575), side1 - X(0.0575)), STEP + DOOR.h + 0.006, STEP + DOOR.h + 0.056)
        sfF.glass('sd-fan', ...fa(xi + X(0.0575), side1 - X(0.0575)), STEP + DOOR.h + 0.056, yT)
        b.moves('side-door', [sdA - X(0.003), 0, sdu[0]], 'y', s > 0 ? [30, 60, 90] : [-30, -60, -90])
        sfS.riser('riser-s', zP, zs0, rB); sfS.cill('cill-s', zP, zs0, rB)
        const midS = (zP + zs0) / 2
        sfS.post('post-s1', midS - P / 2, midS + P / 2, SF.cill, SF.head)
        ;[[zP, midS - P / 2], [midS + P / 2, zs0]].forEach(([a, c], i) => { sfS.glass(`glass-s${i}`, a, c, SF.cill, yT); sfS.post(`transom-s${i}`, a, c, yT, SF.tBar); sfS.glass(`tlight-s${i}`, a, c, SF.tBar, SF.head) })
        sfS.post('head-sr', zP, zs0, SF.head, SF.fascia0)
    } else {
        // the pub front (spec 1.3): bays under the upper bays between polished stone pilasters; windows with obscured
        // glass to eye level (1.2 m of glass) and clear glass over; a pair of half-glazed doors where a bay is a door
        const ETCH = SF.cill + 1.2
        const pilaster = (sf, n, a0, a1, face, dir, back) => sf.F.box(n, 'stone', a0, a1, 0, SF.fascia0, face - dir * back, face + dir * SF.pilOut)
        const windowBay = (sf, n, a0, a1, uBack) => {
            if (lod < 2) { sf.riser(`${n}-riser`, a0, a1, {uBack}); sf.cill(`${n}-cill`, a0, a1, {uBack}) }
            else sf.F.box(`${n}-riser`, sf.riserSlot, a0, a1, 0, SF.cill, sf.U(SF.riserU[0]), sf.U(uBack)) // LOD 2: the riser and its cill one box
            if (lod < 2) {
                sf.glass(`${n}-etch`, a0, a1, SF.cill, ETCH, 'glass-etched'); sf.post(`${n}-bar`, a0, a1, ETCH, ETCH + 0.04); sf.glass(`${n}-clear`, a0, a1, ETCH + 0.04, yT)
                sf.post(`${n}-tbar`, a0, a1, yT, SF.tBar); sf.glass(`${n}-tl`, a0, a1, SF.tBar, SF.head); sf.post(`${n}-head`, a0, a1, SF.head, SF.fascia0)
            } else {
                // LOD 2 (157 mm a pixel): the 40 and 50 mm bars go, their area kept in the head; the glass in two bands
                sf.glass(`${n}-etch`, a0, a1, SF.cill, ETCH + 0.02, 'glass-etched'); sf.glass(`${n}-clear`, a0, a1, ETCH + 0.02, SF.head - 0.09); sf.post(`${n}-head`, a0, a1, SF.head - 0.09, SF.fascia0)
            }
        }
        const doorBay = (sf, n, a0, a1, uBack, face, dir, axis) => {
            const U = d => face - dir * d
            sf.F.box(`${n}-step`, 'stone', a0, a1, 0, STEP, face, U(uBack))
            const ly1 = STEP + 0.013 + DOOR.h
            if (lod < 2) {
                sf.post(`${n}-dhead`, a0, a1, ly1 + 0.003, ly1 + 0.053); sf.glass(`${n}-fan`, a0, a1, ly1 + 0.053, yT)
                sf.post(`${n}-tbar`, a0, a1, yT, SF.tBar); sf.glass(`${n}-tl`, a0, a1, SF.tBar, SF.head); sf.post(`${n}-head`, a0, a1, SF.head, SF.fascia0)
            } else { sf.glass(`${n}-fan`, a0, a1, ly1 + 0.003, SF.head - 0.1); sf.post(`${n}-head`, a0, a1, SF.head - 0.1, SF.fascia0) } // (LOD 2: as the window bays: the bars' area in the head)
            leafPair(sf.F, n, a0, a1, U(SF.frameU[0] + 0.005 + DOOR.t), U(SF.frameU[0] + 0.005), axis === 'x' ? [0, -dir] : [-dir, 0])
        }
        const pubRun = (sf, tag, edges, types, face, dir, axis, uBack) => {
            types.forEach((t, i) => { const [a0, a1] = fa(...edges[i]); if (t === 'door') doorBay(sf, `${tag}${i}`, a0, a1, uBack, face, dir, axis); else windowBay(sf, `${tag}${i}`, a0, a1, uBack) })
        }
        // front: pilasters midway between the upper bays
        const mF = frontBays.slice(1).map((c, i) => (c + frontBays[i]) / 2)
        mF.forEach((m, i) => pilaster(sfF, `pil-f${i}`, ...fa(m - 0.1, m + 0.1), zF, 1, SF.frameU[1]))
        const eF = [xi, ...mF.flatMap(m => [m - X(0.1), m + X(0.1)]), xf0], edF = []; for (let i = 0; i < eF.length; i += 2) edF.push([eF[i], eF[i + 1]])
        pubRun(sfF, 'fb', edF, o.frontTypes ?? edF.map(() => 'window'), zF, 1, 'x', SF.riserU[1])
        const mS = sideBays.slice(1).map((c, i) => (c + sideBays[i]) / 2)
        mS.forEach((m, i) => pilaster(sfS, `pil-s${i}`, m - 0.1, m + 0.1, xs, s, HALF))
        const eS = [zs0, ...mS.flatMap(m => [m + 0.1, m - 0.1]), zP], edS = []; for (let i = 0; i < eS.length; i += 2) edS.push([eS[i], eS[i + 1]])
        pubRun(sfS, 'sb', edS, o.sideTypes ?? edS.map(() => 'window'), xs, s, 'z', HALF)
    }
    /** a pair of half-glazed leaves between a0 and a1 (along the wall frame F), u from uIn to uOut, swinging to `inward` */
    function leafPair(F, n, a0, a1, uIn, uOut, inward, defer) {
        const gap = 0.003, w = (a1 - a0 - 3 * gap) / 2, y0 = STEP + 0.013, y1 = y0 + DOOR.h
        for (const [k, la, lb, hingeA] of [[0, a0 + gap, a0 + gap + w, a0], [1, a1 - gap - w, a1 - gap, a1]]) {
            const nm = `${n}-leaf${k}`
            F.box(nm, J, la, lb, y0, y1, uIn, uOut)
            const g = [la + 0.09, SF.cill + 0.3, lb - 0.09, y1 - 0.15], um = (uIn + uOut) / 2
            if (lod < 2) { b.cut(nm, [F.box(`${nm}-light`, null, g[0], g[2], g[1], g[3], uIn - Math.sign(uOut - uIn) * 0.002, uOut + Math.sign(uOut - uIn) * 0.002)]); F.box(`${nm}-glass`, 'glass', g[0], g[2], g[1], g[3], um - 0.003, um + 0.003) }
            else F.box(`${nm}-glass`, 'glass', g[0], g[2], g[1], g[3], uOut - Math.sign(uOut - uIn) * 0.0, uOut + Math.sign(uOut - uIn) * 0.004) // LOD 2: the light on the leaf's face (the cut costs more than it shows)
            // the leaf turns on its outer edge; a positive turn of its run must go inward
            const run = F.axis === 'x' ? [k ? -1 : 1, 0] : [0, k ? -1 : 1], pv = F.w(hingeA, 0, uIn)
            if (defer) { defer.push({nm, pv: [pv[0], pv[2]], run}); continue }
            const sg = dot(turn2(run, 0.3), inward) > 0 ? 1 : -1
            b.moves(nm, [pv[0], 0, pv[2]], 'y', [30, 60, 90].map(a => sg * a)); b.attach(`${nm}-glass`, nm); if (lod === 2) b.touches(`${nm}-glass`, nm, 'on the leaf\'s face')
        }
    }

    // ---- the splay (local frame: x along the splay, z out): the corner door in a lobby, or a window (the tavern) ----
    const sfP = new Shopfront(R, {axis: 'x', face: 0, dir: 1, lod, riserKind: pub && !tavern ? 'none' : 'panel', riserSlot: pub && !tavern ? 'stone' : J})
    const LD = 0.6, dj = [-0.51, 0.51]
    const splayDoor = tavern ? 'window' : pub ? 'pair' : 'single'
    const lxD = [-DOOR.w / 2, DOOR.w / 2], ly = [STEP + 0.013, STEP + 0.013 + DOOR.h], fz = [-LD - 0.1, -LD], lz = [fz[0] + 0.005, fz[0] + 0.005 + DOOR.t]
    const before = new Set(R.boxes.keys())
    if (splayDoor === 'window' && lod === 2) { // (LOD 2: as the bays)
        sfP.F.box('sp-riser', sfP.riserSlot, -spL, spL, 0, SF.cill, sfP.U(SF.riserU[0]), sfP.U(SF.riserU[1]))
        sfP.glass('sp-etch', -spL, spL, SF.cill, SF.cill + 1.22, 'glass-etched'); sfP.glass('sp-clear', -spL, spL, SF.cill + 1.22, SF.head - 0.09); sfP.post('head-p2', -spL, spL, SF.head - 0.09, SF.fascia0)
    } else if (splayDoor === 'window') {
        sfP.riser('sp-riser', -spL, spL); sfP.cill('sp-cill', -spL, spL)
        sfP.glass('sp-etch', -spL, spL, SF.cill, SF.cill + 1.2, 'glass-etched'); sfP.post('sp-bar', -spL, spL, SF.cill + 1.2, SF.cill + 1.24); sfP.glass('sp-clear', -spL, spL, SF.cill + 1.24, yT)
        sfP.post('transom-p', -spL, spL, yT, SF.tBar); sfP.glass('tlight-p', -spL, spL, SF.tBar, SF.head); sfP.post('head-p2', -spL, spL, SF.head, SF.fascia0)
    } else {
        R.box('lobby-tiles', 'stone', [-spL, STEP - 0.02, -LD - 0.1], [spL, STEP, -tS]); R.box('lobby-step', 'stone', [-spL, 0, -tS], [spL, STEP, 0])
        for (const [k, x0, x1] of [[0, -spL, dj[0]], [1, dj[1], spL]]) {
            R.box(`ret-riser-${k}`, pub ? 'stone' : J, [x0, STEP, -LD], [x1, SF.cill, 0])
            R.box(`ret-glass-${k}`, 'glass', [(x0 + x1) / 2 - 0.003, SF.cill, -LD], [(x0 + x1) / 2 + 0.003, yT, -SF.frameU[1]])
            sfP.post(`ret-post-${k}`, x0, x1, SF.cill, yT)
        }
        R.box('lobby-ceiling', J, [-spL, yT, -LD - 0.1], [spL, SF.tBar, -SF.frameU[1]])
        sfP.post('transom-p', -spL, spL, yT, SF.tBar); sfP.glass('tlight-p', -spL, spL, SF.tBar, SF.head); sfP.post('head-p2', -spL, spL, SF.head, SF.fascia0)
        R.box('dj-l', J, [dj[0], STEP, fz[0]], [dj[0] + 0.05, yT, fz[1]]); R.box('dj-r', J, [dj[1] - 0.05, STEP, fz[0]], [dj[1], yT, fz[1]])
        R.box('threshold', 'aluminium', [dj[0] + 0.05, STEP, fz[0]], [dj[1] - 0.05, STEP + 0.010, fz[1]])
        R.box('door-head', J, [dj[0] + 0.05, ly[1] + 0.003, fz[0]], [dj[1] - 0.05, ly[1] + 0.053, fz[1]])
        R.box('fanlight', 'glass', [dj[0] + 0.05, ly[1] + 0.053, (fz[0] + fz[1]) / 2 - 0.003], [dj[1] - 0.05, yT, (fz[0] + fz[1]) / 2 + 0.003])
        if (splayDoor === 'single') {
            R.box('door', J, [lxD[0], ly[0], lz[0]], [lxD[1], ly[1], lz[1]])
            const gl = [lxD[0] + 0.11, SF.cill, lxD[1] - 0.11, ly[1] - 0.2]
            b.cut('door', [R.cutter('door-light', [gl[0], gl[1], lz[0] - 0.002], [gl[2], gl[3], lz[1] + 0.002])])
            R.box('door-glass', 'glass', [gl[0], gl[1], (lz[0] + lz[1]) / 2 - 0.003], [gl[2], gl[3], (lz[0] + lz[1]) / 2 + 0.003])
            if (lod < 2) { R.box('pull-o', 'brass', [lxD[1] - 0.09, STEP + 0.85, lz[1]], [lxD[1] - 0.07, STEP + 1.15, lz[1] + 0.05]); R.box('pull-i', 'brass', [lxD[1] - 0.09, STEP + 0.85, lz[0] - 0.05], [lxD[1] - 0.07, STEP + 1.15, lz[0]]) }
        }
    }
    const deferred = []
    if (splayDoor === 'pair') leafPair(new WallFrame(R, 'x'), 'cd', dj[0] + 0.05, dj[1] - 0.05, lz[0], lz[1], [0, -1], deferred)
    if (pub) lanternsAndSign()
    const spl = [...R.boxes.keys()].filter(n => !before.has(n)).concat(splPre)
    turnParts(R, spl, fP, [M[0], 0, M[1]])
    if (splayDoor === 'single') {
        // the door turns on its local -x edge, inward
        const hinge = add(M, turn2([lxD[0] - 0.003, lz[0]], fP))
        const sg = dot(turn2(turn2([1, 0], fP), 0.3), nP) < 0 ? 1 : -1 // a positive turn of the leaf's run must go inward
        b.moves('door', [hinge[0], 0, hinge[1]], 'y', [30, 60, 90].map(a => sg * a))
        b.attach('door-glass', 'door'); if (lod < 2) { b.attach('pull-o', 'door'); b.attach('pull-i', 'door') }
    }
    for (const {nm, pv, run} of deferred) { // the corner pair, turned with the splay: pivots and turns in the world
        const p = add(M, turn2(pv, fP)), rw = turn2(run, fP), sg = dot(turn2(rw, 0.3), mul(nP, -1)) > 0 ? 1 : -1
        b.moves(nm, [p[0], 0, p[1]], 'y', [30, 60, 90].map(a => sg * a)); b.attach(`${nm}-glass`, nm); if (lod === 2) b.touches(`${nm}-glass`, nm, 'on the leaf\'s face')
    }
    if (lod >= 2 && !pub) b.dropSlot('brass', 'handles and knobs are under 2 px at the LOD 2 distance (spec 0.8)')
    function lanternsAndSign() {
        // two lanterns on brackets either side of the corner door, their cages from 2.55 m (chosen), on the angle pilasters
        for (const [k, x] of [[0, -0.65], [1, 0.65]]) {
            const c = [x, 0.45], y0 = 2.55
            R.box(`lan-arm-${k}`, 'steel-dark', [x - 0.015, 2.96, lod < 2 ? SF.pilOut : SF.plinthOut], [x + 0.015, 3.0, c[1] - 0.12])
            R.box(`lan-cap-${k}`, 'steel-dark', [x - 0.12, 2.95, c[1] - 0.12], [x + 0.12, 3.0, c[1] + 0.12])
            if (lod < 2) R.box(`lan-base-${k}`, 'steel-dark', [x - 0.10, y0, c[1] - 0.10], [x + 0.10, y0 + 0.03, c[1] + 0.10]) // (LOD 2: the lit box to the cage's foot; the 30 mm base is a fifth of a pixel)
            const posts = lod === 2 ? [] : [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j], q) => R.box(`lan-post-${k}${q}`, 'steel-dark', [x + i * 0.10 - (i > 0 ? 0.015 : 0), y0 + 0.03, c[1] + j * 0.10 - (j > 0 ? 0.015 : 0)], [x + i * 0.10 + (i < 0 ? 0.015 : 0), 2.95, c[1] + j * 0.10 + (j < 0 ? 0.015 : 0)]))
            R.join(`lan-cage-${k}`, [`lan-cap-${k}`, ...(lod < 2 ? [`lan-base-${k}`] : []), ...posts]) // (LOD 2 keeps it: the lamps are identity at night, spec 0.8)
            if (lod < 2) {
                b.lathe(`lan-globe-${k}`, 'led', [[0, 0], [0.03, 0], [0.03, 0.04], [0.075, 0.09], [0.08, 0.16], [0.05, 0.25], [0, 0.26]], {center: [x, y0 + 0.03, c[1]], segments: [16, 8][lod]})
                R.add(`lan-globe-${k}`, [x - 0.08, y0 + 0.03, c[1] - 0.08], [x + 0.08, y0 + 0.29, c[1] + 0.08])
            } else R.box(`lan-globe-${k}`, 'led', [x - 0.10, y0, c[1] - 0.10], [x + 0.10, 2.95, c[1] + 0.10]) // LOD 2: the lit cage as one box (its posts are a tenth of a pixel)
        }
        // the hanging sign at the corner, first-floor level: a wall plate, an arm with a stay, a blank board on hooks
        const yA = 4.76, t = 0.02
        R.box('sign-plate', 'steel-dark', [-0.02, 4.34, -0.01], [0.02, 4.80, 0.01])
        R.box('sign-arm', 'steel-dark', [-0.02, yA, 0.01], [0.02, yA + 0.04, 1.0])
        if (lod < 2) { // (LOD 2: the 30 mm stay and strut are a fifth of a pixel)
            R.box('sign-stay', 'steel-dark', [-0.015, 4.36, 0.01], [0.015, 4.40, 0.30])
            R.box('sign-strut', 'steel-dark', [-0.015, 4.40, 0.26], [0.015, yA, 0.30])
        }
        if (lod < 2) for (const [k, z] of [[0, 0.45], [1, 0.85]]) R.box(`sign-hook-${k}`, 'steel-dark', [-0.005, 4.70, z - 0.005], [0.005, yA, z + 0.005])
        const yb = lod < 2 ? 4.70 : yA
        R.box('sign-board', J, [-t, yb - 0.55, 0.35], [t, yb, 0.95])
        R.overlap('sign-plate', 'wall-p', 'bolted into the brickwork')
    }
    // the floor finish (the slab's outline at the step's top) less the lobby
    b.prismY('floor-0-a', 'wood-raw', slabA, yS0, STEP); R.add('floor-0-a', [lo(xi, xr), yS0, zP], [hi(xi, xr), STEP, zr])
    box('floor-0-b', 'wood-raw', [xi, yS0, zB + tB], [xs - X(tS), STEP, zP])
    {
        const lc = 'floor-0-lobby'; R.b.run({op: 'primitive', type: 'cube', name: lc, width: 2 * spL, height: 0.024, depth: LD + 0.1 + 0.002, position: [0, STEP - 0.01, -(LD + 0.1) / 2 + 0.001]})
        turnParts(R, [lc], fP, [M[0], 0, M[1]], {all: true})
        b.cut('floor-0-a', [lc, ...pierCuts['floor-0-a']]); if (pierCuts.slab.length) b.cut('slab', pierCuts.slab)
    }
    R.join('floor-0', ['floor-0-a', 'floor-0-b'])
    void sgnL

    // ---- interior: linings on the party and back walls, a counter ----
    if (lod < 2) for (const [k, y0, y1] of (uppers > 1 ? [[0, STEP, F1 - 0.27], [1, F1, F2 - 0.27], [2, F2, eaves - 0.22]] : [[0, STEP, F1 - 0.27], [1, F1, eaves - 0.22]])) box(`lin-p${k}`, 'plaster', [xi, y0, zB + tB], [xi + X(0.0125), y1, zF - tS])
    if (lod < 2 && !pub) {
        box('counter', 'wood-raw', [xp + X(1.4), STEP, -0.5], [xp + X(3.4), STEP + 0.86, 0.05])
        box('counter-top', J, [xp + X(1.35), STEP + 0.86, -0.55], [xp + X(3.45), STEP + 0.90, 0.1])
        b.contact('counter-top', 'counter')
    }
    if (lod < 2 && pub) {
        // an L bar counter along the back and the party wall, a back bar with a mirror against the back wall (spec 0.6)
        const zb = zB + tB, xb = xi + X(2.5) // clear of the back door's swing
        box('bar-a', 'wood-raw', [xb, STEP, zb + 1.2], [xs - X(2.0), STEP + 1.02, zb + 1.8]); box('bar-b', 'wood-raw', [xb, STEP, zb + 1.8], [xb + X(0.6), STEP + 1.02, zb + 4.0])
        box('bar-top-a', J, [xb - X(0.05), STEP + 1.02, zb + 1.15], [xs - X(1.95), STEP + 1.07, zb + 1.85]); box('bar-top-b', J, [xb - X(0.05), STEP + 1.02, zb + 1.85], [xb + X(0.65), STEP + 1.07, zb + 4.05])
        box('back-bar', 'wood-raw', [xb, STEP, zb], [xs - X(2.0), STEP + 2.2, zb + 0.35]); box('back-bar-mirror', 'glass', [xb + X(0.1), STEP + 1.1, zb + 0.35], [xs - X(2.1), STEP + 2.0, zb + 0.356])
        b.contact('bar-top-a', 'bar-a'); b.contact('bar-top-b', 'bar-b')
    }

    // ---- checks ----
    b.landmark('plot: the party wall\'s outer face on the plot line', 'party', s > 0 ? 'min' : 'max', 'x', xp)
    b.landmark('plot: the side wall\'s face on the plot line (its joints\' mean plane from LOD 1)', 'wall-s', s > 0 ? 'max' : 'min', 'x', xs - X(grooved && lod > 0 ? MEAN : 0))
    b.landmark('half party wall 107.5', 'party', 'size', 'x', HALF)
    b.landmark('first floor at 4150', 'floor-1', 'max', 'y', F1, 1 * MM)
    if (uppers > 1) b.landmark('second floor at 7150', 'floor-2', 'max', 'y', F2, 1 * MM)
    b.landmark(`eaves at ${(eaves * 1000).toFixed(0)} (the cornice top)`, 'cornice-f', 'max', 'y', eaves, 1 * MM)
    b.landmark(`eaves cornice 1/30 (${(CH * 1000).toFixed(0)})`, 'cornice-f', 'size', 'y', CH, 2 * MM)
    if (parapet) b.landmark('parapet coping top (0.9 m parapet + 90 mm coping)', 'coping-f', 'max', 'y', yPar + 0.09, 1 * MM)
    b.landmark(pub && lod === 2 ? 'stallriser 600 and its cill to 660 (one box at LOD 2)' : 'stallriser 600', pub ? 'fb0-riser' : 'riser-0', 'size', 'y', pub && lod === 2 ? SF.cill : SF.riser, 1 * MM)
    b.landmark('fascia 600 (3250 to 3850)', 'fascia-f', 'size', 'y', SF.fascia1 - SF.fascia0, 1 * MM)
    b.landmark('pilaster 200 (the party pilaster is half: 100)', 'pil-p-shaft', 'size', 'x', 0.1, 1 * MM)
    b.landmark('display glass 114 behind the building line', pub ? 'fb0-clear' : 'glass-f0', 'max', 'z', zF - SF.glassU[0], 1 * MM)
    if (pub) b.landmark('obscured glass to eye level: 1.2 m of glass over the cill', 'fb0-etch', 'size', 'y', 1.2 + (lod < 2 ? 0 : 0.02), 1 * MM)
    if (!(tavern && lod === 2)) b.landmark('first-floor sill top (above the fascia top)', 'fw10-sill', 'max', 'y', WIN1.sill - (lod < 2 ? 0 : 0.0125), 1 * MM)
    if (!(tavern && lod === 2)) b.landmark('side windows on the front\'s sill line', 'sw10-sill', 'max', 'y', WIN1.sill - (lod < 2 ? 0 : 0.0125), 1 * MM)
    b.landmark('chimney cap top', 'cap', 'max', 'y', yStackTop, 1 * MM)
    b.verify('the splay: 1.5 m between the angles', [], () => { const d = Math.hypot(Pf[0] - Ps[0], Pf[1] - Ps[1]); return {got: `${(d / MM).toFixed(1)} mm`, want: '1500', ok: Math.abs(d - SPLAY) < 1e-6} })
    if (splayDoor === 'single') b.verify('shop door leaf 914 x 2134, clear width at 90° ≥ 815', [], () => { const c = (dj[1] - 0.05) - (lxD[0] - 0.003 + DOOR.t); return {got: `${DOOR.w * 1000} x ${DOOR.h * 1000}, clear ${(c / MM).toFixed(0)}`, want: '914 x 2134, ≥ 815', ok: c >= 0.815} })
    if (splayDoor === 'pair') b.verify('corner door pair: clear width with both leaves at 90° ≥ 815', [], () => { const c = (dj[1] - dj[0] - 0.1) - 2 * (DOOR.t + 0.003); return {got: `${(c / MM).toFixed(0)} mm`, want: '≥ 815', ok: c >= 0.815} })
    const s0 = trimShare0({w: WIN1.w, h: WIN1.h, ...sashOpts})
    b.verify('trim share of a first-floor window = LOD 0\'s (± 20%)', [], () => ({got: `${(fWins[0].trim * 100).toFixed(1)}%`, want: `${(s0 * 100).toFixed(1)}% ± 20%`, ok: Math.abs(fWins[0].trim - s0) <= 0.2 * s0}))
    // the envelope: to the side cornice, from the back gutter to the front cornice, and the lanterns' far corners
    const far = pub ? [[0.77, 0.57], [-0.77, 0.57]].map(p => add(M, turn2(p, fP))) : []
    const xMax = Math.max(W / 2 + CORNICE_P, ...far.map(p => s * p[0])), zMax = Math.max(zF + CORNICE_P, ...far.map(p => p[1]))
    const env = [W / 2 + xMax, yStackTop + STACK.pot[1], zMax - (zB - 0.25)]
    return {R, names, xp, xs, zF, zB, eaves, yStackTop, s, env}
}
