/**
 * ammo-can: a steel ammunition can, .50 class (gameplay-set.spec.md 1.8): outside 11.75 x 6.00 x 7.125 in
 * (298 x 152 x 181 mm, the lid the widest; retailers' and a field guide's figures), pressed 1.2 mm steel, olive drab.
 * The body is an open box with rounded corners (6 mm), two pressed ribs along each long side and an inward rim at its
 * top; the lid is a pressed tray whose skirt comes down over the body, a rubber gasket under its top bearing on the rim;
 * hinged at one end (knuckles on body and lid, a pin below the skirt's edge), latched at the other by a cam lever on a
 * bracket of the body whose hook holds a lip of the lid; a folding wire handle on the lid in two clips.
 *
 * The latch turns 0 to 90° (open). Latched, the lid cannot open (a check); pose `unlatched` (latch at 90°) the lid
 * turns 0 to 110° clear; pose `open` shows it at 110°. The handle folds flat (0°) and stands (90°).
 */
import {MM} from '../lib.mjs'
import {put, loft, loftClosed, rrect, offset, intersects} from '../gameplay-kit/kit.mjs'

export const meta = {id: 'ammo-can', label: 'Steel ammunition can (.50 class)', originPart: 'body', // placed by its body (hinge and latch stand out of the ends)
    colors: {'steel-paint': '#4b5320'},
    poses: [{label: 'unlatched (latch 90°)', params: {latch: 90}}, {label: 'open (latch 90°, lid 110°)', params: {latch: 90, lid: 110}}]}

const D2R = Math.PI / 180

export function build(b) {
    const lod = b.lod, paint = 'steel-paint', T = 1.2 * MM, R = 6 * MM, k = [6, 2, 0][lod]
    const LX = 0.298, LZ = 0.152, H = 0.181 // the lid's outside (the widest) and the top
    const GAP = 0.3 * MM, BX = LX - 2 * (T + GAP), BZ = LZ - 2 * (T + GAP) // the body's outside, 0.3 mm inside the skirt
    const GT = 5 * MM, Hb = H - T - GT, SK = 0.025, ySk = H - SK // the gasket, the body's height, the skirt's depth and edge
    // the body: an open box, its rim turned in 7.2 mm at the top
    const o = rrect(BX, BZ, R, k), i1 = offset(o, -T), i7 = offset(o, -7.2 * MM)
    const at = (pts, y) => pts.map(([x, z]) => [x, y, z])
    // (LOD 0: the pressed bottom edge rounded, 3 mm radius)
    const rr = 3 * MM, roundB = lod ? [at(o, 0)] : [0, 30, 60].map(t => at(offset(o, -rr * (1 - Math.sin(t * D2R))), rr * (1 - Math.cos(t * D2R))))
    put(b, 'body', paint, loft([...roundB, at(o, lod ? 0 : rr), at(o, Hb), at(i7, Hb), at(i7, Hb - T), at(i1, Hb - T), at(i1, T)].filter((r, i, A) => i === 0 || r[0][1] !== A[i - 1][0][1] || r[0][0] !== A[i - 1][0][0])), {smooth: 35})
    // the pressed ribs: two along each long side (6 mm wide, 2 mm proud, chosen), welded in one with the body here
    if (lod < 2) {
        for (const [j, y] of [[0, 0.060], [1, 0.120]]) for (const s of [-1, 1]) {
            const sec = [[0, -3], [1.2, -2.6], [2, 0], [1.2, 2.6], [0, 3]].map(([d, yy]) => [s * (BZ / 2 + d * MM - 0.3 * MM), y + yy * MM])
            const m = loft([-0.12, 0.12].map(x => sec.map(([z, yy]) => [x, yy, z])))
            put(b, `rib-${j}-${s > 0 ? 'f' : 'b'}`, paint, m, {smooth: 50})
            b.allowOverlap(`rib-${j}-${s > 0 ? 'f' : 'b'}`, 'body', 'pressed out of the side (0.3 mm into it)')
        }
    }
    // the lid: a pressed tray, its skirt 25 mm deep over the body
    const lo = rrect(LX, LZ, R + T + GAP, k), li = offset(lo, -T)
    const roundT = lod ? [at(lo, H)] : [60, 30, 0].map(t => at(offset(lo, -rr * (1 - Math.sin(t * D2R))), H - rr * (1 - Math.cos(t * D2R))))
    put(b, 'lid', paint, loft([at(li, H - T), at(li, ySk), at(lo, ySk), ...(lod ? [] : [at(lo, H - rr)]), ...roundT]), {smooth: 35})
    // the gasket: a rubber ring 8 mm wide under the lid's top, on the body's rim
    const go = offset(o, -0.2 * MM), gi = offset(o, -7.0 * MM)
    if (lod < 2) {
        put(b, 'gasket', 'rubber', loftClosed([at(gi, Hb), at(go, Hb), at(go, H - T), at(gi, H - T)]), {smooth: 35})
        b.touches('gasket', 'lid', 'bonded in the lid\'s top'); b.touches('gasket', 'body', 'the lid closes on it: it bears on the rim')
    } else b.dropSlot('rubber', 'the gasket is hidden by the closed lid')
    b.allowOverlap('lid', 'body', 'boxes only: the skirt comes down outside the body with 0.3 mm play')
    for (const r of ['rib-0-f', 'rib-0-b', 'rib-1-f', 'rib-1-b']) if (lod < 2) b.allowOverlap(r, 'lid', 'boxes only')
    // the hinge (at -x): two knuckles on a plate on the body's end, one on a leaf from the lid's skirt, the pin along z
    // just below the skirt's edge and outside it (so the skirt swings out, never in, as the lid opens)
    const xh = -LX / 2 - 5 * MM, yh = ySk - 2 * MM, KR = 4 * MM, PR = 2 * MM, nK = [20, 10, 6][lod]
    b.box('hinge-plate', 'steel-dark', [-BX / 2 - 2 * MM, yh - 0.03, -0.04], [-BX / 2, yh - 4 * MM, 0.04])
    b.touches('hinge-plate', 'body', 'spot-welded to the end')
    const kn = (name, slot, z0, z1) => { b.cyl(name, slot, [xh, yh, z0], KR, z1 - z0, {axis: 'z', segments: nK}) }
    kn('knuckle-b0', 'steel-dark', -0.04, -0.0125); kn('knuckle-b1', 'steel-dark', 0.0125, 0.04)
    // the body's knuckles stand on arms from the plate
    for (const [i, z0, z1] of [[0, -0.04, -0.0125], [1, 0.0125, 0.04]]) { b.box(`hinge-arm-${i}`, 'steel-dark', [xh, yh - 0.03, z0], [-BX / 2 - 2 * MM, yh - 4 * MM, z1]); b.allowOverlap(`hinge-arm-${i}`, `knuckle-b${i}`, 'welded'); b.touches(`hinge-arm-${i}`, 'hinge-plate', 'one pressing'); b.allowOverlap(`hinge-arm-${i}`, 'lid', 'boxes only') }
    kn('knuckle-l', 'steel-dark', -0.012, 0.012)
    b.box('hinge-leaf', 'steel-dark', [xh - 1 * MM, yh + 3 * MM, -0.012], [-LX / 2, ySk + 0.012, 0.012])
    b.allowOverlap('hinge-leaf', 'knuckle-l', 'rolled round the knuckle'); b.allowOverlap('hinge-leaf', 'hinge-pin', 'boxes only: round the knuckle'); b.touches('hinge-leaf', 'lid', 'riveted to the skirt')
    if (lod < 2) { // (LOD 2: the pins are hidden in their knuckles and cheeks)
        b.cyl('hinge-pin', 'steel-dark', [xh, yh, -0.042], PR, 0.084, {axis: 'z', segments: nK})
        b.allowOverlap('hinge-pin', 'knuckle-*', 'the pin through the knuckles')
    }
    b.cyl('kn-hole', null, [xh, yh, -0.015], PR / Math.cos(Math.PI / nK) + 0.3 * MM, 0.03, {axis: 'z', segments: nK}); b.cut('knuckle-l', ['kn-hole'])
    for (const n of ['knuckle-b0', 'knuckle-b1']) b.allowOverlap(n, 'knuckle-l', 'boxes only: 0.5 mm apart'), b.allowOverlap(n, 'hinge-leaf', 'boxes only'), b.allowOverlap(n, 'lid', 'boxes only')
    b.allowOverlap('hinge-plate', 'lid', 'boxes only')
    // the latch (at +x): a bracket on the body's end below the skirt, the lever on it (pivot along z), its hook over a
    // lip on the lid's end
    const xb = BX / 2, yl = ySk - 0.022, xL = LX / 2 + 2 * MM
    // the keeper: two cheeks either side of the lever (0.3 mm play), the lever's pin through them
    const pv = [LX / 2 + 8 * MM, yl, 0] // far enough out that the lever's tail clears the body as it turns
    for (const [i, s] of [[0, -1], [1, 1]]) {
        b.box(`latch-keeper-${i}`, 'steel-dark', [xb, yl - 0.012, s > 0 ? 0.0143 : -0.02], [LX / 2 + 13 * MM, yl + 0.006, s > 0 ? 0.02 : -0.0143])
        b.touches(`latch-keeper-${i}`, 'body', 'spot-welded to the end'); b.allowOverlap(`latch-keeper-${i}`, 'lid', 'boxes only')
    }
    if (lod < 2) {
        b.cyl('latch-pin', 'steel-dark', [pv[0], pv[1], -0.02], 2 * MM, 0.04, {axis: 'z', segments: [12, 8, 6][lod]})
        b.allowOverlap('latch-pin', 'latch-keeper-*', 'riveted through the cheeks')
    }
    b.box('lid-lip', paint, [LX / 2, H - 0.012, -0.012], [LX / 2 + 3 * MM, H - 0.004, 0.012])
    b.touches('lid-lip', 'lid', 'pressed out of the lid\'s end')
    // the lever: an L of 3 mm plate (chosen): up from its pivot past the lip, its hook over the lip's top
    const lev = [[LX / 2 + 2 * MM, yl - 0.005], [LX / 2 + 11 * MM, yl - 0.005], [LX / 2 + 11 * MM, H - 0.001], [LX / 2 + 0.3 * MM, H - 0.001], [LX / 2 + 0.3 * MM, H - 0.0035], [LX / 2 + 3.3 * MM, H - 0.0035], [LX / 2 + 3.3 * MM, ySk - 0.5 * MM], [LX / 2 + 2 * MM, ySk - 0.5 * MM]]
    b.prismZ('latch', 'steel-dark', lev, -0.014, 0.014)
    b.cyl('latch-hole', null, [pv[0], pv[1], -0.016], 2 * MM / Math.cos(Math.PI / [12, 8, 6][lod]) + 0.3 * MM, 0.032, {axis: 'z', segments: [12, 8, 6][lod]}); b.cut('latch', ['latch-hole'])
    b.allowOverlap('latch', 'latch-pin', 'boxes only: turns on the pin with 0.3 mm play')
    b.allowOverlap('latch', 'lid', 'boxes only: over the lid\'s end'); b.allowOverlap('latch', 'lid-lip', 'boxes only: its hook over the lip (0.5 mm play)')
    b.allowOverlap('latch', 'latch-keeper-*', 'boxes only: between the cheeks (0.3 mm)'); b.allowOverlap('latch', 'body', 'boxes only')
    // the handle (on the lid): a 6 mm wire bent into a U, its ends turned in along x into two clips
    const hr = 3 * MM, yH = H + hr, HW = 0.06, HD = 0.045, nH = [16, 8, 4][lod] // a multiple of 4: a facet's vertex rests on the lid
    const hp = [[-HW - 0.014, yH, 0], [-HW, yH, 0], [-HW, yH, HD], [HW, yH, HD], [HW, yH, 0], [HW + 0.014, yH, 0]]
    b.run({op: 'sweep', name: 'handle', path: hp, radius: hr, steps: nH, capEnds: true})
    b.add('handle', 'steel-dark'); b.smooth.set('handle', 50)
    const lidA = b.params.lid ?? 0
    if (!lidA) b.contact('handle', 'lid')
    for (const [i, s] of [[0, -1], [1, 1]]) {
        const x0 = s * (HW + 0.002), x1 = s * (HW + 0.012)
        b.box(`handle-clip-${i}`, 'steel-dark', [Math.min(x0, x1), H, -5 * MM], [Math.max(x0, x1), yH + 4 * MM, 5 * MM])
        b.cyl(`clip-hole-${i}`, null, [Math.min(x0, x1) - 2 * MM, yH, 0], hr / Math.cos(Math.PI / nH) + 0.3 * MM, 0.014, {axis: 'x', segments: nH}); b.cut(`handle-clip-${i}`, [`clip-hole-${i}`])
        if (!lidA) b.contact(`handle-clip-${i}`, 'lid')
        b.allowOverlap('handle', `handle-clip-${i}`, 'boxes only: through the clip with 0.3 mm play')
    }
    // motion
    const lidParts = [...(lod < 2 ? ['gasket'] : []), 'knuckle-l', 'hinge-leaf', 'lid-lip', 'handle', 'handle-clip-0', 'handle-clip-1']
    for (const p of lidParts) b.attach(p, 'lid')
    const latchA = b.params.latch ?? 0
    const latchPivot = pv
    if (latchA) { b.run({op: 'transform', object: 'latch', angle: -latchA * D2R, axis: 'z', pivot: latchPivot}); b.run({op: 'applyTransform', object: 'latch'}) }
    const hingePivot = [xh, yh, 0]
    if (lidA) { b.run({op: 'transform', object: ['lid', ...lidParts], angle: lidA * D2R, axis: 'z', pivot: hingePivot}); b.run({op: 'applyTransform', object: ['lid', ...lidParts]}) }
    b.moves('latch', latchPivot, 'z', latchA ? [] : [-30, -60, -90])
    b.moves('lid', hingePivot, 'z', latchA && !lidA ? [45, 90, 110] : [])
    b.moves('handle', [0, yH, 0], 'x', lidA ? [] : [-45, -90])
    if (!latchA) intersects(b, 'latched: the lid turned 0.5° hits the latch\'s hook', 'lid-lip', 'latch', v => ({got: `${(v * 1e9).toFixed(1)} mm³`, want: '> 0', ok: v > 1e-9}),
        [{op: 'transform', object: 'lid-lip', angle: 0.5 * D2R, axis: 'z', pivot: hingePivot}], [{op: 'transform', object: 'lid-lip', angle: -0.5 * D2R, axis: 'z', pivot: hingePivot}])
    if (lidA) for (const p of ['lid', ...lidParts]) for (const q of ['lid', ...lidParts]) if (p < q) b.allowOverlap(p, q, 'boxes only: the lid\'s own parts, turned together (checked closed)')
    if (lidA) for (const p of ['lid', ...lidParts]) for (const q of ['latch', 'latch-keeper-0', 'latch-keeper-1', 'latch-pin', 'body', 'knuckle-b0', 'knuckle-b1', 'hinge-plate', 'hinge-arm-0', 'hinge-arm-1', 'hinge-pin', ...(lod < 2 ? ['rib-0-f', 'rib-0-b', 'rib-1-f', 'rib-1-b'] : [])]) b.allowOverlap(p, q, 'boxes only: the lid stands open (checked by real intersection: the moving check at 110°, and the touches below)')
    // checks: the lid's outside, the top, the body's height
    if (!lidA) {
        b.landmark('length 298 mm (the lid)', 'lid', 'size', 'x', LX, 1 * MM)
        b.landmark('width 152 mm (the lid)', 'lid', 'size', 'z', LZ, 1 * MM)
        b.landmark('height 181 mm (the lid\'s top)', 'lid', 'max', 'y', H, 1 * MM)
    }
    b.landmark('stands on its bottom', 'body', 'min', 'y', 0, 0.01 * MM)
    b.budget([4000, 1500, 600][lod])
    return b
}
