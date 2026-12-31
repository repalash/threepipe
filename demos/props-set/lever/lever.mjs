/**
 * lever: a wall lever with a quadrant (gameplay-set.spec.md 1.5), built as hand levers in a signal frame are, turned to
 * stand out of a wall: an iron back plate bolted to the wall (4 coach bolts), a quadrant plate standing out of it whose
 * arc edge has a notch at each end of the travel, the lever on a pin between the quadrant and a bracket cheek, a catch
 * block on the lever's side whose tooth drops into a notch, a rod from the catch towards the grip and a squeeze handle
 * beside the grip (LOD 0 and 1), and a turned wooden grip (Ø 40 mm: MIL-STD-1472F Figure 18, hand grasp 38 to 75 mm).
 *
 * The lever stands out of the wall (+z) and turns about x through ±30° from the wall's normal (the standard's
 * "vertical" for a lever in a floor frame), pivot to grip centre 0.35 m, so the grip travels a 0.35 m chord (the
 * standard's maximum forward travel for one hand: 360 mm). At rest it is down (-30°), the catch in the lower notch:
 * locked (a check). Pose `released`: the catch drawn up out of its notch, the lever turns to +30° clear; pose `thrown`:
 * up at +30°, the catch in the upper notch. Origin: the plate's back face on z = 0, centred on its pivot.
 */
import {MM} from '../lib.mjs'
import {Mesh, put, loft, prism, chamferPrism, ring, intersects, verts} from '../gameplay-kit/kit.mjs'

export const meta = {id: 'lever', label: 'Wall lever with quadrant', origin: 'wall', colors: {'wood-raw': '#8a6440'},
    poses: [{label: 'released (catch up)', params: {released: true}}, {label: 'thrown (+30°)', params: {angle: 30}}]}

const D2R = Math.PI / 180

export function build(b) {
    const lod = b.lod, iron = 'steel-dark'
    const nP = [16, 12, 8][lod] // the pin's facets
    const PT = 0.012, zp = PT + 0.045, yp = 0 // the plate's thickness; the pivot's distance out of the wall
    const Rq = 0.22, NOTCH = 10 * MM, TW = 12 * MM, CL = 0.3 * MM // the quadrant's arc radius, notch depth, catch tooth width, play
    const theta = (b.params.angle ?? -30) * D2R, released = !!b.params.released, lift = released ? NOTCH + 0.5 * MM : 0
    // a point in the lever's own frame (x across, o in its plane, r out along it) at angle theta, to the world
    const L = (x, o, r) => [x, yp + o * Math.cos(theta) + r * Math.sin(theta), zp - o * Math.sin(theta) + r * Math.cos(theta)]
    // the back plate, its edges chamfered 1.5 mm, and four M10 coach bolts into the wall
    put(b, 'plate', iron, chamferPrism([[0.07, -0.18], [0.07, 0.18], [-0.07, 0.18], [-0.07, -0.18]], 'z', 0, PT, lod < 2 ? 1.5 * MM : 0), {smooth: 20})
    for (const [i, [x, y]] of [[-0.045, -0.15], [0.045, -0.15], [-0.045, 0.15], [0.045, 0.15]].entries()) {
        if (lod < 2) b.part(`bolt-${i}`, iron, 'fastener/bolt', {size: 'M10', length: 0.052, lod: lod ? 2 : 0}, {position: [x, y, PT], rotation: [Math.PI / 2, 0, 0]})
        else { b.cyl(`bolt-${i}`, iron, [x, y, PT - 0.052], 5 * MM, 0.052 + 7 * MM, {axis: 'z', segments: 6}) } // studs
        b.allowOverlap(`bolt-${i}`, 'plate', 'through the plate into the wall')
    }
    // the quadrant: a plate standing out of the back plate on the lever's +x side, its arc edge (radius 0.22 m about the
    // pivot, ±40°) notched 10 mm deep at ±30° for the catch's tooth (12 mm + 0.3 mm play each side)
    const qx0 = 6 * MM + CL, qx1 = qx0 + 12 * MM
    const arc = []
    const dn = (TW / 2 + CL) / Rq
    const angs = [-40, -30, 30, 40].map(a => a * D2R), step = [2, 5, 10][lod] * D2R
    const pt = (a, r) => [zp + r * Math.cos(a), yp + r * Math.sin(a)]
    for (let a = angs[0]; a < angs[1] - dn - 1e-9; a += step) arc.push(pt(a, Rq))
    // a notch's walls are parallel (to the tooth), 6.3 mm either side of the radius at a0
    const nw = (a0, s, r) => [zp + r * Math.cos(a0) - s * (TW / 2 + CL) * Math.sin(a0), yp + r * Math.sin(a0) + s * (TW / 2 + CL) * Math.cos(a0)]
    const notch = a0 => lod === 2 ? [pt(a0 - dn, Rq), pt(a0 + dn, Rq)] : [nw(a0, -1, Rq), nw(a0, -1, Rq - NOTCH), nw(a0, 1, Rq - NOTCH), nw(a0, 1, Rq)]
    arc.push(...notch(angs[1]))
    for (let a = angs[1] + dn + step; a < angs[2] - dn - 1e-9; a += step) arc.push(pt(a, Rq))
    arc.push(...notch(angs[2]))
    for (let a = angs[2] + dn + step; a < angs[3] + 1e-9; a += step) arc.push(pt(a, Rq))
    arc.push(pt(angs[3], Rq))
    const quad = [[PT, -0.15], ...arc, [PT, 0.15]] // [z, y]
    put(b, 'quadrant', iron, prism(quad.map(([z, y]) => [y, z]), 'x', qx0, qx1), {smooth: 15})
    b.touches('quadrant', 'plate', 'welded to the back plate')
    // the bracket cheek on the -x side, and the pivot pin through cheek, lever and quadrant
    const cheek = [[PT, -0.03], ...Array.from({length: [9, 5, 3][lod]}, (_, i, A) => { const a = -Math.PI / 2 + Math.PI * i / ([9, 5, 3][lod] - 1); return [zp + 0.03 * Math.cos(a), yp + 0.03 * Math.sin(a)] }), [PT, 0.03]]
    put(b, 'bracket', iron, prism(cheek.map(([z, y]) => [y, z]), 'x', -qx1, -qx0), {smooth: 15})
    b.touches('bracket', 'plate', 'welded to the back plate')
    b.cyl('pivot-pin', iron, [-qx1 - 3 * MM, yp, zp], 6 * MM, 2 * qx1 + 6 * MM, {axis: 'x', segments: nP})
    b.cyl('pin-hole-q', null, [qx0 - 2 * MM, yp, zp], 6 * MM, 16 * MM, {axis: 'x', segments: nP}); b.cut('quadrant', ['pin-hole-q'])
    b.cyl('pin-hole-b', null, [-qx1 - 2 * MM, yp, zp], 6 * MM, 16 * MM, {axis: 'x', segments: nP}); b.cut('bracket', ['pin-hole-b'])
    b.touches('pivot-pin', 'quadrant', 'in its hole'); b.touches('pivot-pin', 'bracket', 'in its hole')
    // the lever: a boss round the pin (Ø 30) and a flat bar tapering from 30 x 12 mm to 25 x 10 mm at the grip, its end
    // into the grip (the tang)
    const nB = [16, 10, 8][lod]
    b.cyl('lever-boss', null, [-6 * MM, yp, zp], 15 * MM, 12 * MM, {axis: 'x', segments: nB})
    const bar = [[0, 15, 6], [0.29, 12.5, 5], [0.33, 12.5, 5]].map(([r, h, t]) => [[-t, -h], [t, -h], [t, h], [-t, h]].map(([x, o]) => L(x * MM, o * MM, r)))
    put(b, 'lever', null, loft(bar))
    b.run({op: 'boolean', object: 'lever', with: 'lever-boss', operation: 'UNION'})
    b.add('lever', iron); b.smooth.set('lever', 30)
    // (the hole clears the pin's facets as it turns)
    b.cyl('pin-hole-l', null, [-8 * MM, yp, zp], 6 * MM / Math.cos(Math.PI / nP) + CL, 16 * MM, {axis: 'x', segments: nP}); b.cut('lever', ['pin-hole-l'])
    b.allowOverlap('lever', 'pivot-pin', 'boxes only: turns on the pin with 0.3 mm play')
    b.allowOverlap('lever', 'quadrant', 'boxes only: beside it with 0.3 mm play'); b.allowOverlap('lever', 'bracket', 'boxes only: beside it with 0.3 mm play')
    // the grip: turned wood, a ferrule end Ø 30, swelling to Ø 40, a domed end; 120 mm from r = 0.29 to 0.41
    const gp = lod === 2 ? [[0, 0.29], [15, 0.29], [20, 0.35], [18, 0.40], [0, 0.41]] : lod === 1 ? [[0, 0.29], [15, 0.29], [17.5, 0.305], [20, 0.35], [18, 0.40], [13, 0.408], [0, 0.41]] : [[0, 0.29], [15, 0.29], [15.5, 0.30], [17.5, 0.305], [19, 0.32], [20, 0.35], [19.5, 0.38], [18.6, 0.395], [18, 0.40], [15.5, 0.406], [13, 0.408], [6, 0.41], [0, 0.41]]
    const nG = [32, 12, 8][lod]
    const grip = loft(gp.map(([rr, r]) => rr === 0 ? [L(0, 0, r)] : Array.from({length: nG}, (_, j) => { const a = 2 * Math.PI * j / nG; return L(rr * MM * Math.cos(a), rr * MM * Math.sin(a), r) })))
    put(b, 'grip', 'wood-raw', grip, {smooth: 40})
    b.allowOverlap('grip', 'lever', 'the bar\'s end is set into the grip')
    // the catch: a block on the lever's +x face over the quadrant's edge, its tooth in the notch (0.3 mm play), drawn up
    // `lift` when released; the rod from it towards the grip is one piece with it
    const parts = ['grip']
    if (lod < 2) {
        const rT = Rq - NOTCH + CL + lift, rB = Rq + 8 * MM + lift
        const blk = [[6, -TW / MM / 2], [qx1 / MM + 2.7, -TW / MM / 2], [qx1 / MM + 2.7, TW / MM / 2], [6, TW / MM / 2]]
        const cat = loft([rT, rB].map(r => blk.map(([x, o]) => L(x * MM, o * MM, r))))
        put(b, 'catch-block', null, cat)
        const rod = loft([rB - 0.5 * MM, 0.245 + lift].map(r => [[6, -3], [12, -3], [12, 3], [6, 3]].map(([x, o]) => L(x * MM, o * MM, r))))
        put(b, 'catch-rod', null, rod)
        b.run({op: 'boolean', object: 'catch-block', with: 'catch-rod', operation: 'UNION'}); b.run({op: 'rename', object: 'catch-block', name: 'catch'})
        b.add('catch', iron); b.smooth.set('catch', 20)
        b.touches('catch', 'lever', 'slides in its guide on the lever\'s face')
        b.touches('catch', 'quadrant', released ? 'drawn up clear of the arc' : 'its tooth in the notch with 0.3 mm play')
        // the squeeze handle: pivoted on a block on the lever's face at r = 0.258 (13 mm past the rod's end), its tail
        // bent out beside the grip
        const hb = loft([0.258, 0.27].map(r => [[6, -6], [12, -6], [12, 6], [6, 6]].map(([x, o]) => L(x * MM, o * MM, r))))
        put(b, 'handle-block', null, hb)
        const tail = loft([[0.262, 0], [0.285, -18], [0.33, -27], [0.37, -32]].map(([r, o]) => [[6.5, -3], [11.5, -3], [11.5, 3], [6.5, 3]].map(([x, oo]) => L(x * MM, (o + oo) * MM, r))))
        put(b, 'handle-tail', null, tail)
        b.run({op: 'boolean', object: 'handle-block', with: 'handle-tail', operation: 'UNION'}); b.run({op: 'rename', object: 'handle-block', name: 'catch-handle'})
        b.add('catch-handle', iron); b.smooth.set('catch-handle', 20)
        b.touches('catch-handle', 'lever', 'pinned to the lever\'s face')
        b.allowOverlap('catch-handle', 'grip', 'boxes only: beside the grip'); b.allowOverlap('catch-handle', 'catch', 'boxes only')
        parts.push('catch', 'catch-handle')
        b.allowOverlap('catch', 'grip', 'boxes only')
    }
    for (const p of parts) b.attach(p, 'lever')
    const pivot = [0, yp, zp]
    // turning about x: a positive angle turns +z towards -y, so the lever goes up by negative angles
    const up = theta < 0 ? 1 : -1
    // free when released, or at LOD 2 (no catch): from -30° up to +30°; at LOD 0 and 1 the catch locks it (checked below)
    b.moves('lever', pivot, 'x', (released || lod === 2) && theta < 0 ? [-20, -40, -60] : [])
    if (lod < 2 && !released) {
        b.slides('catch', [0, Math.sin(theta), Math.cos(theta)], [NOTCH / 2, NOTCH + 0.5 * MM]) // drawn out of its notch
        intersects(b, 'locked: the lever turned 5° out of its notch hits the quadrant (with its catch)', 'catch', 'quadrant', v => ({got: `${(v * 1e9).toFixed(1)} mm³`, want: '> 0', ok: v > 1e-9}),
            [{op: 'transform', object: 'catch', angle: up * -5 * D2R, axis: 'x', pivot}], [{op: 'transform', object: 'catch', angle: up * 5 * D2R, axis: 'x', pivot}])
    }
    // checks: the grip's diameter (from its vertices, about the lever's axis), the chord over the travel
    verts(b, 'grip Ø 40 mm (38 to 75 by the standard)', 'grip', V => {
        const d = [0, Math.sin(theta), Math.cos(theta)], c = [0, yp, zp]
        const rmax = Math.max(...V.map(v => { const w = v.map((x, i) => x - c[i]), t = w[0] * d[0] + w[1] * d[1] + w[2] * d[2]; return Math.hypot(...w.map((x, i) => x - t * d[i])) }))
        return {got: `${(2 * rmax / MM).toFixed(2)} mm`, want: '40.00 ±0.5', ok: Math.abs(2 * rmax - 0.040) <= 0.5 * MM && 2 * rmax >= 0.038 && 2 * rmax <= 0.075}
    })
    b.verify('the grip\'s chord over the travel (±30°) <= 0.360 m', [{op: 'duplicate', object: 'grip', name: '__g2'}, {op: 'transform', object: '__g2', angle: up * -60 * D2R, axis: 'x', pivot}, {op: 'applyTransform', object: '__g2'},
        {op: 'measure', mode: 'bounds', object: ['grip', '__g2']}, {op: 'delete', object: '__g2'}], r => {
        const B = Object.fromEntries((r[3]?.data ?? []).map(x => [x.name, x])), c = n => B[n].min.map((v, i) => (v + B[n].max[i]) / 2)
        const d = Math.hypot(...c('grip').map((v, i) => v - c('__g2')[i]))
        return {got: `${(d / MM).toFixed(1)} mm`, want: '<= 360 (0.35 m chosen)', ok: d <= 0.360 && Math.abs(d - 0.35) < 0.02}
    })
    b.landmark('the plate on the wall (z = 0)', 'plate', 'min', 'z', 0, 0.01 * MM)
    b.landmark('the plate 0.36 m tall', 'plate', 'size', 'y', 0.36, 0.1 * MM)
    b.budget([3000, 1200, 500][lod])
    return b
}
