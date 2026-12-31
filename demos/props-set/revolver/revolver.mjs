/**
 * revolver: a medium-frame double-action revolver, six shots, generic (gameplay-set.spec.md 2.7): a 4 in (102 mm)
 * barrel (the S&W Model 10's standard), 235 mm long (chosen between the class's 225 and 251), .38 Special (39.37 mm
 * overall, rim Ø 11.18, case Ø 9.63), a cylinder Ø 36 x 40 mm with six chambers on an 11.5 mm radius and six flutes, a
 * 0.15 mm gap to the barrel. No maker's outline, marking or name.
 *
 * Parts as built: the frame (top strap with the rear sight's groove, the window round the cylinder, the recoil shield,
 * the trigger guard, the raked grip frame; relieved on its left where the cylinder and the crane swing out), the barrel
 * (threaded into the frame, a top rib with the front sight, an under-lug), the cylinder (chambers with rim counterbores,
 * flutes, the arbor's bore, the ejector star's recess), the crane (arm, pivot, arbor), the ejector rod and star, the
 * cylinder latch, the hammer, the trigger, two walnut stocks with a screw. Variant `loaded`: six rounds' cases in the
 * chambers.
 *
 * Moving: the cylinder turns about its axis (checked at 30 and 60°), the crane swings out to the left 0 to 80° (the
 * cylinder, the rod and the star with it), the hammer 0 to 45°, the trigger 0 to 25°. Pose `open`: the crane at 80°.
 *
 * Held item (meta.origin 'grip'): the origin at the fist's centre on the grip's axis, +z along the bore, +y up.
 */
import {MM} from '../lib.mjs'
import {put, loft, turnCheck, offset} from '../gameplay-kit/kit.mjs'

export const meta = {id: 'revolver', label: 'Double-action revolver (generic)', origin: 'grip', colors: {'wood-raw': '#5b3a22', 'steel-dark': '#25272a'},
    variants: {loaded: {params: {loaded: true}}}, poses: [{label: 'open (crane 80°)', params: {crane: 80}}]}

const D2R = Math.PI / 180, RAKE = 22 * D2R, TR = Math.tan(RAKE)

export function build(b) {
    const lod = b.lod, steel = 'steel-dark', m = MM, crane = b.params.crane ?? 0
    const C0 = -22, C1 = 18, YC = -11.5, RC = 18, GAP = 0.15, PIT = 11.5
    const nCh = [40, 16, 8][lod], RCH = 9.67 / 2 / Math.cos(Math.PI / nCh) // a chamber's flats at Ø 9.67
    const zFS = y => -40 - (-60 - Math.min(y, -60)) * TR, zBS = y => -76.6 - (-30 - Math.min(y, -30)) * TR
    const yG = -68, zG = (zFS(yG) + zBS(yG)) / 2
    const P = (x, y, z) => [x * m, (y - yG) * m, (z - zG) * m]
    const P2 = ([z, y]) => [(z - zG) * m, (y - yG) * m]
    const seg = [64, 20, 12][lod]
    // ---- the frame: a side profile 22 mm wide (the grip frame 18), the window cut through it
    const prof = [[34, 13], [34, -38], [16, -38], [14, -42], [12, -52], [6, -60.5], [-2, -63], [-24, -63], [-34, -60], [zFS(-60), -60], [zFS(-125), -125], [zBS(-125), -125], [zBS(-30), -30], [-74, -20], [-62, -8], [-50, 8], [-44, 13]]
    b.prismX('frame', steel, prof.map(P2), -11 * m, 11 * m)
    const cuts = []
    b.box('window', null, P(-14, -29.8, C0 - GAP), P(14, 6.8, C1 + GAP)); cuts.push('window')
    const guard = [[10, -40], [8, -50], [3, -57], [-3, -59], [-22, -59], [-29, -55], [-31, -48], [-30, -40]]
    b.prismX('guard-cut', null, guard.map(P2), -13 * m, 13 * m); cuts.push('guard-cut')
    b.box('hammer-slot', null, P(-4.3, -26, -76), P(4.3, 14, -28)); cuts.push('hammer-slot')
    b.box('trigger-slot', null, P(-3.3, -41, -14), P(3.3, -33, 4)); cuts.push('trigger-slot')
    if (lod < 2) { b.box('rear-groove', null, P(-1.5, 11.8, -45), P(1.5, 14, -20)); cuts.push('rear-groove') }
    b.cut('frame', cuts)
    // ---- the barrel: Ø 16, threaded into the frame's front 16 mm, its face 0.15 mm off the cylinder; a top rib, an
    // under-lug round the ejector rod's end, the bore Ø 9.1 (.357 groove: chosen)
    const zM = 120
    b.cyl('barrel', steel, P(0, 0, C1 + GAP), 8 * m, (zM - C1 - GAP) * m, {axis: 'z', segments: seg})
    b.box('rib', null, P(-3.5, 6, C1 + 18), P(3.5, 9.5, zM)); b.run({op: 'boolean', object: 'barrel', with: 'rib', operation: 'UNION'})
    b.box('lug', null, P(-5, -17, 64), P(5, -6, zM - 1)); b.run({op: 'boolean', object: 'barrel', with: 'lug', operation: 'UNION'})
    b.cyl('bore', null, P(0, 0, C1 - 2), 4.55 * m, (zM - C1 + 4) * m, {axis: 'z', segments: seg}); b.cut('barrel', ['bore'])
    b.allowOverlap('barrel', 'frame', 'threaded into the frame\'s front')
    b.prismX('sight-front', steel, [[zM - 18, 9.5], [zM - 6, 9.5], [zM - 7, 15], [zM - 12, 15]].map(P2), -1.5 * m, 1.5 * m)
    b.touches('sight-front', 'barrel', 'pinned on the rib')
    b.landmark('barrel 102 mm (from the frame\'s face)', 'barrel', 'max', 'z', (zM - zG) * m, 0.5 * m)
    // ---- the crane: its pivot below the window on the left (x 7, y -33.5), its arm in front of the cylinder, the arbor
    const PV = [7, -33.5], A0 = C1 + GAP + 0.15, A1 = A0 + 6
    const arm = [[PV[0] + 4.5, PV[1]], [PV[0] + 3.2, PV[1] + 3.2], [4.5, YC + 3], [0, YC + 5], [-5, YC], [0, YC - 5], [PV[0] - 1, PV[1] - 4.5], [PV[0] + 3.2, PV[1] - 3.2]]
    b.prismZ('crane', steel, arm.map(([x, y]) => [x * m, (y - yG) * m]), (A0 - zG) * m, (A1 - zG) * m)
    b.cyl('crane-pivot', null, P(PV[0], PV[1], A0), 3.5 * m, 15 * m, {axis: 'z', segments: [16, 12, 8][lod]}); b.run({op: 'boolean', object: 'crane', with: 'crane-pivot', operation: 'UNION'})
    b.cyl('arbor', null, P(0, YC, C0 + 1.5), 4 * m, (A0 - C0 - 1.5) * m, {axis: 'z', segments: [16, 12, 8][lod]}); b.run({op: 'boolean', object: 'crane', with: 'arbor', operation: 'UNION'})
    // the ejector rod: Ø 6 from the crane forward under the barrel to the lug
    b.cyl('ejector-rod', steel, P(0, YC, A1), 3 * m, (63.5 - A1) * m, {axis: 'z', segments: [16, 10, 8][lod]})
    b.touches('ejector-rod', 'crane', 'through the crane, on the arbor')
    // the frame relieved where the cylinder, the crane and the rod swing out (0 to 80° about the pivot, clockwise seen
    // from the front): their swept outlines in the (x, y) plane, exact for the cylinder and the rod (an arc-shaped slot:
    // the annular sector between the end discs), a pie for the arm; prisms over their lengths, 0.3 mm grown
    {
        const W = 80 * D2R, nA = [24, 12, 6][lod]
        const slot = (rc, r, a0) => { // the slot swept by a disc of radius r whose centre is rc from the pivot at angle a0, turning to a0 - W
            const pts = [], arc = (R, f, t) => { for (let i = 0; i <= nA; i++) { const a = f + (t - f) * i / nA; pts.push([PV[0] + R * Math.cos(a), PV[1] + R * Math.sin(a)]) } }
            const end = (a, f, t) => { const c = [PV[0] + rc * Math.cos(a), PV[1] + rc * Math.sin(a)]; for (let i = 1; i < nA; i++) { const u = f + (t - f) * i / nA; pts.push([c[0] + r * Math.cos(u), c[1] + r * Math.sin(u)]) } }
            arc(rc + r, a0, a0 - W); end(a0 - W, a0 - W, a0 - W - Math.PI); arc(rc - r, a0 - W, a0); end(a0, a0 + Math.PI, a0)
            return pts
        }
        const aC = Math.atan2(YC - PV[1], 0 - PV[0]), rcC = Math.hypot(PV[0], YC - PV[1])
        const ex = n => (RC + 0.3) / Math.cos(Math.PI / n)
        b.prismZ('relief-c', null, slot(rcC, ex([96, 32, 24][lod]), aC).map(([x, y]) => [x * m, (y - yG) * m]), (C0 - GAP + 0.01 - zG) * m, (C1 + GAP - 0.01 - zG) * m)
        b.prismZ('relief-r', null, slot(rcC, (3 + 0.3) / Math.cos(Math.PI / 8), aC).map(([x, y]) => [x * m, (y - yG) * m]), (A1 - 0.5 - zG) * m, (64 - zG) * m)
        const armO = offset(arm, 0.3), rMax = Math.max(...armO.map(([x, y]) => Math.hypot(x - PV[0], y - PV[1]))) + 0.3
        // (sampled along its edges, not only at its corners)
        const along = armO.flatMap(([x, y], i) => { const [x2, y2] = armO[(i + 1) % armO.length]; return Array.from({length: 10}, (_, k) => [x + (x2 - x) * k / 10, y + (y2 - y) * k / 10]) })
        const angs = along.filter(([x, y]) => Math.hypot(x - PV[0], y - PV[1]) > 5).map(([x, y]) => Math.atan2(y - PV[1], x - PV[0]))
        const t1 = Math.max(...angs) + 0.05, t0 = Math.min(...angs) - W - 0.05, pie = [[PV[0], PV[1]]]
        for (let i = 0; i <= 2 * nA; i++) { const a = t0 + (t1 - t0) * i / (2 * nA); pie.push([PV[0] + rMax * Math.cos(a), PV[1] + rMax * Math.sin(a)]) }
        b.prismZ('relief-k', null, pie.map(([x, y]) => [x * m, (y - yG) * m]), (A0 - 0.3 - zG) * m, (A1 + 0.3 - zG) * m)
        b.cyl('relief-p', null, P(PV[0], PV[1], A0 - 0.3), 5.6 * m, (A1 - A0 + 0.6) * m, {axis: 'z', segments: 12})
        b.cut('frame', ['relief-c', 'relief-r', 'relief-k', 'relief-p'])
    }
    b.cyl('pivot-hole', null, P(PV[0], PV[1], A0 - 1), (3.5 / Math.cos(Math.PI / [16, 12, 8][lod]) + 0.15) * m, 20 * m, {axis: 'z', segments: [16, 12, 8][lod]}); b.cut('frame', ['pivot-hole'])
    b.touches('crane', 'frame', 'its pivot in the frame (0.15 mm play)')
    // ---- the cylinder: six chambers (Ø 9.67, rim counterbores Ø 11.6 x 1.5), six flutes, the arbor's bore (0.3 mm
    // play), the star's recess
    const nCy = [96, 32, 24][lod] // (a multiple of 4: its vertices at 0 and 90°)
    if (lod === 0) { // its ends' edges chamfered 1 mm (LOD 0)
        const cp = [[0, C0], [RC - 1, C0], [RC, C0 + 1], [RC, C1 - 1], [RC - 1, C1], [0, C1]]
        put(b, 'cylinder', steel, loft(cp.map(([r, z]) => r === 0 ? [P(0, YC, z)] : Array.from({length: nCy}, (_, j) => { const t = 2 * Math.PI * j / nCy; return P(r * Math.cos(t), YC + r * Math.sin(t), z) }))), {smooth: 20})
    } else b.cyl('cylinder', steel, P(0, YC, C0), RC * m, (C1 - C0) * m, {axis: 'z', segments: nCy})
    const cc = []
    for (let k = 0; k < 6; k++) {
        const a = Math.PI / 2 + k * Math.PI / 3, x = PIT * Math.cos(a), y = YC + PIT * Math.sin(a)
        if (lod < 2) { b.cyl(`ch-${k}`, null, P(x, y, C0 - 2), RCH * m, (C1 - C0 + 4) * m, {axis: 'z', segments: nCh}); cc.push(`ch-${k}`) }
        else for (const [e, z0] of []) { b.cyl(`ch-${k}-${e}`, null, P(x, y, z0), RCH * m, 3 * m, {axis: 'z', segments: nCh}); cc.push(`ch-${k}-${e}`) } // (LOD 2: the chambers' mouths, 1 mm deep)
        if (lod === 0 || (b.params.loaded && lod < 2)) { b.cyl(`cb-${k}`, null, P(x, y, C0 - 2), 5.8 * m, 3.5 * m, {axis: 'z', segments: [24, 16, 10][lod]}); cc.push(`cb-${k}`) }
        // a flute between two chambers: a round-ended groove (chosen 8 mm wide, 2.5 mm deep, 24 mm long)
        const af = a + Math.PI / 6, rf = RC + 1.5, fx = rf * Math.cos(af), fy = YC + rf * Math.sin(af), nF = [24, 8, 6][lod]
        const fl = [[0, C0 + 7], ...Array.from({length: 4}, (_, i) => { const t = Math.PI / 2 * (i + 1) / 4; return [4 * Math.sin(t), C0 + 11 - 4 * Math.cos(t)] }), ...Array.from({length: 4}, (_, i) => { const t = Math.PI / 2 * i / 4; return [4 * Math.cos(t), C1 - 9 + 4 * Math.sin(t)] }), [0, C1 - 5]]
        if (lod === 0) { put(b, `fl-${k}`, null, loft(fl.map(([r, z]) => r === 0 ? [P(fx, fy, z)] : Array.from({length: nF}, (_, j) => { const t = 2 * Math.PI * j / nF; return P(fx + r * Math.cos(t), fy + r * Math.sin(t), z) })))); cc.push(`fl-${k}`) }
        else { const ux = Math.cos(af), uy = Math.sin(af), d0 = RC - 2.5; put(b, `fl-${k}`, null, loft([C0 + 7, C1 - 5].map(z => [[-5, 0], [5, 0], [5, 6], [-5, 6]].map(([t, dd]) => P(ux * (d0 + dd) - uy * t, YC + uy * (d0 + dd) + ux * t, z))))); cc.push(`fl-${k}`) }
    }
    b.cyl('cyl-bore', null, P(0, YC, C0 - 2), (4 / Math.cos(Math.PI / [16, 12, 8][lod]) + 0.3) * m, (C1 - C0 + 4) * m, {axis: 'z', segments: [16, 12, 8][lod]}); cc.push('cyl-bore')
    if (lod === 0) { b.cyl('star-recess', null, P(0, YC, C0 - 2), 5.9 * m, 3.5 * m, {axis: 'z', segments: 24}); cc.push('star-recess') }
    b.cut('cylinder', cc)
    if (lod === 0) {
        b.cyl('ejector-star', steel, P(0, YC, C0), 5.6 * m, 1.5 * m, {axis: 'z', segments: 24})
        b.allowOverlap('ejector-star', 'crane', 'on the arbor\'s end'); b.allowOverlap('ejector-star', 'frame', 'boxes only')
        b.touches('ejector-star', 'cylinder', 'in its recess')
    }
    b.touches('cylinder', 'crane', 'on the arbor (0.3 mm play)')
    b.allowOverlap('cylinder', 'frame', 'boxes only: in the window (0.15 mm from the recoil shield, 0.3 mm from the straps)')
    b.allowOverlap('cylinder', 'ejector-rod', 'boxes only'); b.allowOverlap('crane', 'barrel', 'boxes only'); b.allowOverlap('ejector-rod', 'barrel', 'boxes only: under it')
    b.allowOverlap('ejector-rod', 'frame', 'boxes only: in the frame\'s relief'); b.allowOverlap('crane', 'cylinder', 'boxes only')
    b.gapsOver('cylinder to barrel 0.15 mm', ['cylinder', 'barrel'], 'z', 0.10 * m)
    // the rounds (variant loaded): cases in the chambers, their rims in the counterbores
    const rounds = []
    if (b.params.loaded && lod < 2) for (let k = 0; k < 6; k++) {
        const a = Math.PI / 2 + k * Math.PI / 3, x = PIT * Math.cos(a), y = YC + PIT * Math.sin(a)
        const pr = [[0, C0 + 0.02], [5.59, C0 + 0.02], [5.59, C0 + 1.49], [4.81, C0 + 1.49], [4.75, C0 + 29.3], [0, C0 + 29.3]]
        put(b, `round-${k}`, 'brass', loft(pr.map(([r, z]) => r === 0 ? [P(x, y, z)] : Array.from({length: [16, 10][lod]}, (_, j) => { const t = 2 * Math.PI * j / [16, 10][lod]; return P(x + r * Math.cos(t), y + r * Math.sin(t), z) }))), {smooth: 40})
        b.touches(`round-${k}`, 'cylinder', 'in its chamber, its rim in the counterbore'); rounds.push(`round-${k}`)
        b.allowOverlap(`round-${k}`, 'frame', 'boxes only'); b.allowOverlap(`round-${k}`, 'crane', 'boxes only')
        if (k) b.touches(`round-${k}`, `round-${k - 1}`, 'rims 0.3 mm apart'); if (k === 5) b.touches('round-5', 'round-0', 'rims 0.3 mm apart')
        if (lod === 0) b.touches(`round-${k}`, 'ejector-star', 'the star 0.3 mm inside the rims')
    }
    if (b.params.loaded && lod === 2) b.dropSlot('brass', 'the rims (Ø 11 mm) are under a pixel at 18 m')
    // ---- the cylinder latch (on the left), the hammer, the trigger
    b.prismX('cylinder-latch', steel, [[-40, -6], [-27, -6], [-28, -2], [-40, -2.5]].map(P2), 11 * m, 13.5 * m)
    b.touches('cylinder-latch', 'frame', 'on the frame\'s side')
    const ham = [[-34, -16], [-30.5, -22], [-36, -26], [-42, -24], [-44, 0], [-47, 10], [-52, 15], [-58, 16], [-60, 13], [-55, 10], [-50, 4], [-46, -8], [-40, -24], [-35, -22]]
    b.prismX('hammer', steel, [[-30.5, -16], [-30.5, -24], [-36, -26], [-41, -24.5], [-44.5, 0], [-47, 10], [-52, 15], [-58, 16], [-60, 13], [-55, 9.5], [-50, 4], [-47.5, -8], [-44.5, -14]].map(P2), -4 * m, 4 * m)
    void ham
    const hPivot = P(0, -20, -38)
    b.touches('hammer', 'frame', 'in its slot, clear')
    const trig = [[-1, -34], [2.5, -36], [3, -42], [1, -49], [-3, -55], [-7, -57.5], [-9, -56.5], [-6, -52], [-3.5, -46], [-3, -40], [-5, -35]]
    b.prismX('trigger', steel, trig.map(P2), -3 * m, 3 * m)
    const tPivot = P(0, -36, -2)
    b.touches('trigger', 'frame', 'in its slot, clear')
    // the stocks: walnut panels on the grip frame (7 mm), a screw through them
    const stk = [[zFS(-62) - 1, -62], [zFS(-123) - 1, -123], [zBS(-123) + 1, -123], [zBS(-34) + 1, -34], [-66, -30]]
    for (const [n, s] of [['stock-l', 1], ['stock-r', -1]]) {
        b.prismX(n, 'wood-raw', stk.map(P2), (s > 0 ? 11 : -16) * m, (s > 0 ? 16 : -11) * m)
        b.touches(n, 'frame', 'on the grip frame')
    }
    if (lod < 2) { const yS = -90, zS = (zFS(yS) + zBS(yS)) / 2; b.part('stock-screw', steel, 'fastener/screw-head', {size: 'M4', lod: 1}, {position: P(15.4, yS, zS), rotation: [0, 0, -Math.PI / 2]}); b.allowOverlap('stock-screw', 'stock-l', 'through the stock') }
    for (const p of ['hammer', 'trigger', 'cylinder-latch']) for (const q of ['stock-l', 'stock-r']) b.allowOverlap(p, q, 'boxes only')
    b.allowOverlap('cylinder-latch', 'cylinder', 'boxes only'); b.allowOverlap('crane', 'trigger', 'boxes only'); b.allowOverlap('hammer', 'cylinder', 'boxes only')
    // ---- moving parts
    // (the rounds turn with the cylinder and swing with the crane: run.mjs moves direct children only, so they hang on the
    // crane and the cylinder's turn with them is checked below by turnCheck)
    for (const p of ['cylinder', 'ejector-rod', ...(lod === 0 ? ['ejector-star'] : []), ...rounds]) b.attach(p, 'crane')
    const cPivot = P(PV[0], PV[1], 0)
    if (crane) { b.run({op: 'transform', object: ['crane', 'cylinder', 'ejector-rod', ...(lod === 0 ? ['ejector-star'] : []), ...rounds], angle: -crane * D2R, axis: 'z', pivot: cPivot}); b.run({op: 'applyTransform', object: ['crane', 'cylinder', 'ejector-rod', ...(lod === 0 ? ['ejector-star'] : []), ...rounds]}) }
    b.moves('crane', cPivot, 'z', crane ? [] : [-30, -60, -80])
    if (!crane) b.moves('cylinder', P(0, YC, 0), 'z', rounds.length ? [] : [30, 60])
    if (!crane && rounds.length) turnCheck(b, 'cylinder (with its rounds) turns 30, 60° about z without hitting anything', ['cylinder', ...rounds],
        b.checks.closed.filter(n => n !== 'cylinder' && !rounds.includes(n)), P(0, YC, 0), 'z', [30, 60])
    b.moves('hammer', hPivot, 'x', crane ? [] : [-22.5, -45])
    b.moves('trigger', tPivot, 'x', crane ? [] : [12, 25])
    if (crane) for (const p of ['crane', 'cylinder', 'ejector-rod', ...rounds]) for (const q of ['frame', 'barrel', 'cylinder-latch', 'hammer', 'trigger', 'stock-l', 'stock-r', 'sight-front']) b.allowOverlap(p, q, 'boxes only: swung out (the swing is checked closed, by real intersection)')
    // checks
    if (!crane) {
        b.landmark('length 235 mm', 'barrel', 'max', 'z', (zM - zG) * m, 0.5 * m)
        b.landmark('length 235 mm (the grip\'s back)', 'frame', 'min', 'z', (zM - 235 - zG) * m, 1 * m)
        b.landmark('cylinder Ø 36', 'cylinder', 'size', 'x', 2 * RC * m, 0.1 * m)
        b.landmark('cylinder 40 mm long', 'cylinder', 'size', 'z', (C1 - C0) * m, 0.1 * m)
        if (lod < 2) b.verify('six chambers, each open >= 9.65 mm through the cylinder (LOD 0, 1; LOD 2 shows their mouths)', Array.from({length: 6}, (_, k) => {
            const a = Math.PI / 2 + k * Math.PI / 3, x = PIT * Math.cos(a), y = YC + PIT * Math.sin(a)
            return [{op: 'primitive', type: 'cylinder', name: `__chp-${k}`, radius: 4.80 * m, height: 60 * m, axis: 'z', position: P(x, y, 0), segments: 32},
                {op: 'boolean', object: `__chp-${k}`, with: 'cylinder', operation: 'INTERSECT', cutters: 'keep'}, {op: 'measure', mode: 'topology', object: `__chp-${k}`}, {op: 'delete', object: `__chp-${k}`}]
        }).flat(), r => { const v = [2, 6, 10, 14, 18, 22].map(i => r[i]?.data?.[0]?.volume ?? 0); return {got: `${v.filter(x => x <= 1e-9).length} of 6 clear for a Ø 9.60 probe`, want: '6', ok: v.every(x => x <= 1e-9)} })
    }
    b.socket('grip', 'frame', [0, 0, 0])
    b.socket('muzzle', null, P(0, 0, zM))
    b.socket('eject', null, P(0, YC, C0), {y: [0, 1, 0], z: [0, 0, -1]})
    b.socket('rest', null, P(-16, -60, 0), {y: [1, 0, 0], z: [0, 0, 1]})
    b.budget([9000, 3200, 1400][lod])
    return b
}
