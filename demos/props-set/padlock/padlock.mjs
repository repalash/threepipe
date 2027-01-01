/**
 * padlock: an iron box padlock with its key (gameplay-set.spec.md 1.4), after the Met's padlock-with-key 53.216.7
 * (German, 17th-18th c.: padlock H. 13.3 cm, key 13.9 cm) and the V&A's box padlocks (O380788: "rectangular running
 * into a point below", a hinged loop; O384554 15.9 x 10.8 x 9.2 cm, O384146 15.2 x 9.5 x 9.8 cm).
 *
 * Built as such locks are: a front and a back plate (2 mm iron, edges chamfered) riveted to a side band bent round the
 * shield outline; the escutcheon on the front with the keyhole cut through it and the plate; inside, two ring wards on
 * the back plate concentric with the keyhole, and a spring bolt on its guide that sits in a notch of the shackle's free
 * leg. The shackle (a 10 x 8 mm bar bent into an arch) turns on a pin between two lugs at the top left; its free leg
 * drops through a slot in the band. The key (the `key` module, placed) sits in the keyhole, its collar at the escutcheon.
 *
 * The key turns 0 to 90° (its slotted bit passes the wards; a key without slots does not: a check). Locked, the bolt holds
 * the shackle (a check); pose `unlocked` (the key turned, the bolt drawn back by its bit) the shackle turns 0 to 100°
 * clear; pose `open` shows it at 100°. The depth follows the key: its tip stops 0.5 mm short of the back plate, so the
 * lock is 95 mm deep (the V&A's 9.2 and 9.8 cm; the spec's chosen 45 mm could not hold a 139 mm key).
 */
import {MM} from '../lib.mjs'
import * as keyMod from '../key/key.mjs'
import {keySizes} from '../key/key.mjs'
import {put, chamferPrism, ringPrism, offset, intersects} from '../gameplay-kit/kit.mjs'

export const meta = {id: 'padlock', label: 'Iron box padlock with key', originPart: 'band', // placed by its body (the key and the open shackle stand out of it)
    poses: [{label: 'unlocked', params: {unlocked: true}}, {label: 'open', params: {unlocked: true, open: 100}}]}

export function build(b) {
    const lod = b.lod, iron = 'iron', T = 2 * MM
    const W = 0.085, Hb = 0.085, yS = 0.034, H = 0.133 // body width, body height, where the sides turn in to the point, overall
    const k = keySizes(0.139)
    const yk = 0.050 // the keyhole's axis
    // depth from the key: escutcheon front face to the key's collar 0.2 mm (running clearance), the tip 0.5 mm short of
    // the back plate's inner face
    const uCollar = k.bowL - 0.002 * k.s + k.collarL
    // the plates' outer faces apart (Dp), the body centred on z = 0
    const Dp = k.L - uCollar + 0.3 * MM
    const zb = -Dp / 2, zf = zb + Dp // the back plate's outer face; the front plate's outer face (the escutcheon on it)
    // the body "rectangular running into a point below" (V&A O380788): its bottom sweeps in from the corners to a short spike
    const foot = [[W / 2, yS], [0.030, 0.0300], [0.019, 0.0255], [0.0105, 0.0185], [0.0045, 0.0090], [0, 0]]
    const outline = [[W / 2, Hb], [-W / 2, Hb], ...foot.map(([x, y]) => [-x, y]), ...[...foot].reverse().slice(1)]
    put(b, 'plate-front', iron, chamferPrism(outline, 'z', zf - T, zf, lod < 2 ? 0.8 * MM : 0), {smooth: 20})
    put(b, 'plate-back', iron, chamferPrism(outline, 'z', zb, zb + T, lod < 2 ? 0.8 * MM : 0), {smooth: 20})
    put(b, 'band', iron, ringPrism(outline, offset(outline, -T), 'z', zb + T, zf - T), {smooth: 20})
    b.touches('band', 'plate-front', 'riveted between the plates'); b.touches('band', 'plate-back', 'riveted between the plates')
    // the escutcheon: a pointed oval round the keyhole, 34 x 50 mm, 2 mm (chosen)
    const esc = []
    const nE = [16, 12, 8][lod]
    for (let i = 0; i < nE; i++) { const t = 2 * Math.PI * i / nE, x = 0.017 * Math.sin(t) * (0.6 + 0.4 * Math.abs(Math.cos(t))), y = yk + 0.025 * Math.cos(t); esc.push([x, y]) }
    put(b, 'escutcheon', iron, chamferPrism(esc, 'z', zf, zf + T, lod < 2 ? 0.6 * MM : 0), {smooth: 20})
    b.touches('escutcheon', 'plate-front', 'riveted on')
    // the keyhole: a round hole for the shank (0.3 mm play) and a slot for the bit (0.3 mm play), through escutcheon and
    // plate, the cutters 2 mm past both faces
    const kh = []
    for (const host of ['escutcheon', 'plate-front']) {
        b.cyl(`kh-r-${host}`, null, [0, yk, zf - T - 2 * MM], k.shankR + 0.3 * MM, 2 * T + 4 * MM, {axis: 'z', segments: [24, 16, 12][lod]})
        b.box(`kh-s-${host}`, null, [-k.bitT / 2 - 0.3 * MM, yk - k.bitR - 0.5 * MM, zf - T - 2 * MM], [k.bitT / 2 + 0.3 * MM, yk, zf + T + 2 * MM])
        b.cut(host, [`kh-r-${host}`, `kh-s-${host}`])
    }
    b.opening('keyhole: the bit\'s slot through the escutcheon', 'escutcheon', [-k.bitT / 2 - 0.3 * MM, yk - k.bitR - 0.5 * MM, zf], [k.bitT / 2 + 0.3 * MM, yk - k.shankR - 0.5 * MM, zf + T], 'z')
    b.opening('keyhole: the bit\'s slot through the front plate', 'plate-front', [-k.bitT / 2 - 0.3 * MM, yk - k.bitR - 0.5 * MM, zf - T], [k.bitT / 2 + 0.3 * MM, yk - k.shankR - 0.5 * MM, zf], 'z')
    // the key, in the keyhole: its bow's end at u = 0, its collar 0.2 mm off the escutcheon
    const zKey = zf + T + 0.2 * MM + uCollar
    b.place(keyMod, 'key', {params: {mount: 'lock', at: [0, yk, zKey]}})
    const keyParts = ['key/bow', 'key/collar', 'key/bit']
    b.contact('key/collar', 'escutcheon', 'z', 0.3 * MM) // running clearance 0.2 mm
    for (const p of ['key/shank', 'key/bit']) { b.allowOverlap(p, 'plate-front', 'boxes only: through the keyhole'); b.allowOverlap(p, 'escutcheon', 'boxes only: through the keyhole'); b.allowOverlap(p, 'band', 'boxes only: inside the box') }
    for (const p of [...keyParts, 'key/shank']) b.allowOverlap(p, 'plate-back', 'boxes only')
    // the wards (LOD 0): two rings on the back plate's inner face, at the bit's slots' radii, 6.5 mm deep (chosen)
    const zIn = zb + T
    if (lod === 0) {
        for (const [i, r] of k.slots.entries()) b.run({op: 'lathe', name: `ward-${i}`, profile: [[r - 0.4 * MM, zIn], [r + 0.4 * MM, zIn], [r + 0.4 * MM, zIn + 6.5 * MM], [r - 0.4 * MM, zIn + 6.5 * MM]], axis: 'z', center: [0, yk, 0], segments: 48, closed: true})
        b.run({op: 'boolean', object: 'ward-0', with: 'ward-1', operation: 'UNION'}); b.run({op: 'rename', object: 'ward-0', name: 'ward'})
        b.add('ward', iron); b.smooth.set('ward', 40)
        b.touches('ward', 'plate-back', 'riveted to the back plate')
        for (const p of ['key/shank', 'key/bit']) b.allowOverlap('ward', p, 'boxes only: the wards pass through the bit\'s slots (checked by real intersection, turning)')
        b.allowOverlap('ward', 'band', 'boxes only: inside the box')
    }
    // the shackle: an arch of a 10 x 8 mm bar, its knuckle on a pin at the top left, its free leg through the band's slot
    const xp = -0.034, yp = 0.0925, legX = 0.034, yEnd = 0.072, Ra = (legX - xp) / 2, yArc = H - 5 * MM - Ra
    const arcN = [16, 10, 6][lod]
    const path = [[xp, yp, 0], [xp, yArc, 0]]
    for (let i = 1; i < arcN; i++) { const a = Math.PI - Math.PI * i / arcN; path.push([(xp + legX) / 2 + Ra * Math.cos(a), yArc + Ra * Math.sin(a), 0]) }
    path.push([legX, yArc, 0], [legX, yEnd, 0])
    // the sweep's section: x in the path's plane (10 mm), y across it (8 mm, measured: tmp shackle 132 mm high the other way)
    const prof = [[-5, -4], [5, -4], [5, 4], [-5, 4]].map(([x, y]) => [x * MM, y * MM])
    b.run({op: 'sweep', name: 'shackle', path, profile: prof, capEnds: true})
    b.cyl('knuckle', null, [xp, yp, -4 * MM], 7 * MM, 8 * MM, {axis: 'z', segments: [24, 16, 12][lod]})
    b.run({op: 'boolean', object: 'shackle', with: 'knuckle', operation: 'UNION'})
    b.add('shackle', iron); b.smooth.set('shackle', 40)
    const pinR = 3 * MM
    b.cyl('pin-hole', null, [xp, yp, -6 * MM], pinR + 0.3 * MM, 12 * MM, {axis: 'z', segments: [24, 16, 12][lod]})
    const cuts = ['pin-hole']
    if (lod === 0) { b.box('notch', null, [legX - 7 * MM, 0.0752, -6 * MM], [legX - 3 * MM, 0.0788, 6 * MM]); cuts.push('notch') } // (in the leg's inner face)
    b.cut('shackle', cuts)
    // the lugs either side of the knuckle (0.3 mm play), on the band's top; the pin through them
    for (const [i, s] of [[0, -1], [1, 1]]) {
        b.box(`lug-${i}`, iron, [xp - 7 * MM, Hb, s > 0 ? 4.3 * MM : -8.3 * MM], [xp + 7 * MM, yp + 7 * MM, s > 0 ? 8.3 * MM : -4.3 * MM], {round: 1 * MM})
        b.contact(`lug-${i}`, 'band')
        b.allowOverlap(`lug-${i}`, 'shackle', 'boxes only: the knuckle turns between the lugs with 0.3 mm play')
    }
    b.cyl('hinge-pin', iron, [xp, yp, -8.3 * MM], pinR, 16.6 * MM, {axis: 'z', segments: [16, 12, 8][lod]})
    b.allowOverlap('hinge-pin', 'lug-*', 'riveted through the lugs')
    b.allowOverlap('hinge-pin', 'shackle', 'boxes only: through the knuckle with 0.3 mm play')
    // the slot in the band for the free leg: as wide as the leg's path while it leaves the slot (it turns about the pin)
    const legPts = [], th = []
    for (let a = 0; a <= 40; a += 0.5) th.push(a * Math.PI / 180)
    for (const x of [legX - 5 * MM, legX + 5 * MM]) for (let y = yEnd; y <= Hb + 1 * MM; y += 0.5 * MM) legPts.push([x, y])
    let sx0 = legX - 5 * MM, sx1 = legX + 5 * MM
    for (const t of th) for (const [x, y] of legPts) {
        const dx = x - xp, dy = y - yp, X = xp + dx * Math.cos(t) - dy * Math.sin(t), Y = yp + dx * Math.sin(t) + dy * Math.cos(t)
        if (Y >= Hb - T - 0.5 * MM && Y <= Hb + 0.5 * MM) { sx0 = Math.min(sx0, X); sx1 = Math.max(sx1, X) }
    }
    b.box('slot', null, [sx0 - 0.3 * MM, Hb - T - 2 * MM, -4.3 * MM], [sx1 + 0.3 * MM, Hb + 2 * MM, 4.3 * MM])
    b.cut('band', ['slot'])
    b.touches('shackle', 'band', 'the free leg in its slot (0.3 mm play)')
    b.allowOverlap('shackle', 'plate-front', 'boxes only'); b.allowOverlap('shackle', 'plate-back', 'boxes only')
    // the bolt (LOD 0): on its guide, its end in the leg's notch; drawn back 4.5 mm by the key's bit (unlocked)
    const unlocked = !!b.params.unlocked
    if (lod === 0) {
        const bx = unlocked ? 4.5 * MM : 0
        b.box('bolt-guide', iron, [legX - 20 * MM, 0.0725, zIn], [legX - 5.5 * MM, 0.0755, zf - T])
        b.box('bolt', iron, [legX - 6.8 * MM - bx, 0.0755, -3 * MM], [legX - 3.3 * MM - bx, 0.0785, 3 * MM])
        b.contact('bolt', 'bolt-guide'); b.allowOverlap('bolt-guide', 'band', 'boxes only: inside the box')
        b.touches('bolt-guide', 'plate-front', 'between the plates'); b.touches('bolt-guide', 'plate-back', 'between the plates')
        b.allowOverlap('bolt', 'shackle', 'boxes only: in the leg\'s notch with 0.3 mm play'); b.allowOverlap('bolt', 'band', 'boxes only')
        b.allowOverlap('bolt-guide', 'shackle', 'boxes only')
        // rivets round the plates, 12 a side (LOD 0)
        const ring = offset(outline, -4.5 * MM), per = []
        for (let i = 0; i < ring.length; i++) { const a = ring[i], c = ring[(i + 1) % ring.length], n = Math.max(1, Math.round(Math.hypot(c[0] - a[0], c[1] - a[1]) / 0.022)); for (let j = 0; j < n; j++) per.push([a[0] + (c[0] - a[0]) * j / n, a[1] + (c[1] - a[1]) * j / n]) }
        per.forEach(([x, y], i) => {
            if (Math.abs(x) < 0.02 && Math.abs(y - yk) < 0.03) return // under the escutcheon
            if (y < 0.022) return // not in the foot's narrow spike
            b.part(`rivet-f-${i}`, iron, 'fastener/rivet', {d: 3 * MM, length: 2 * MM, lod: 1}, {position: [x, y, zf], rotation: [Math.PI / 2, 0, 0]})
            b.part(`rivet-b-${i}`, iron, 'fastener/rivet', {d: 3 * MM, length: 2 * MM, lod: 1}, {position: [x, y, zb], rotation: [-Math.PI / 2, 0, 0]})
        })
        b.allowOverlap('rivet-f-*', 'plate-front', 'driven through'); b.allowOverlap('rivet-b-*', 'plate-back', 'driven through')
        b.allowOverlap('rivet-*', 'band', 'driven into the band')
    }
    // motion: the key turns about its shank (its bow, collar and bit with it)
    for (const p of keyParts) b.attach(p, 'key/shank')
    const keyPivot = [0, yk, 0]
    if (unlocked) {
        b.run({op: 'transform', object: ['key/shank', ...keyParts], angle: Math.PI / 2, axis: 'z', pivot: keyPivot})
        b.run({op: 'applyTransform', object: ['key/shank', ...keyParts]})
        for (const p of ['key/shank', ...keyParts]) b.allowOverlap(p, 'bolt', 'boxes only')
    }
    b.moves('key/shank', keyPivot, 'z', unlocked ? [] : [30, 60, 90])
    // (the key's own checks of its ward slots are made where it is placed, at rest; turned, they are not this pose's)
    if (unlocked) b.checks.openings = b.checks.openings.filter(o => !o.object.startsWith('key/'))
    const pivot = [xp, yp, 0], open = b.params.open ?? 0
    if (open) {
        b.run({op: 'transform', object: 'shackle', angle: open * Math.PI / 180, axis: 'z', pivot})
        b.run({op: 'applyTransform', object: 'shackle'})
    }
    // the shackle: locked at LOD 0 (the bolt holds it: checked below); unlocked, or with no bolt (LOD 1, 2), it turns
    b.moves('shackle', pivot, 'z', open ? [] : lod > 0 || unlocked ? [30, 60, 100] : [])
    if (lod === 0 && !unlocked) {
        intersects(b, 'locked: the shackle turned 5° hits the bolt', 'shackle', 'bolt', v => ({got: `${(v * 1e9).toFixed(1)} mm³`, want: '> 0', ok: v > 1e-9}),
            [{op: 'transform', object: 'shackle', angle: 5 * Math.PI / 180, axis: 'z', pivot}], [{op: 'transform', object: 'shackle', angle: -5 * Math.PI / 180, axis: 'z', pivot}])
        // a key without ward slots (a planted fault: the bit as a plain plate) turned 45° hits the wards
        const bit0 = [[-k.bitT / 2, yk - k.bitR, zKey - k.L], [k.bitT / 2, yk - k.shankR + 1 * MM, zKey - k.L + k.bitL]]
        b.verify('the wrong key (no ward slots) cannot turn', [
            {op: 'primitive', type: 'cube', name: '__wrong', width: bit0[1][0] - bit0[0][0], height: bit0[1][1] - bit0[0][1], depth: bit0[1][2] - bit0[0][2], position: [0, 1, 2].map(i => (bit0[0][i] + bit0[1][i]) / 2)},
            {op: 'transform', object: '__wrong', angle: Math.PI / 4, axis: 'z', pivot: keyPivot}, {op: 'applyTransform', object: '__wrong'},
            {op: 'boolean', object: '__wrong', with: 'ward', operation: 'INTERSECT', cutters: 'keep'},
            {op: 'measure', mode: 'topology', object: '__wrong'}, {op: 'delete', object: '__wrong'}],
        r => { const v = r[4]?.data?.[0]?.volume ?? 0; return {got: `${(v * 1e9).toFixed(1)} mm³ in the wards`, want: '> 0', ok: v > 1e-9} })
    }
    if (open) b.allowOverlap('shackle', 'lug-*', 'boxes only')
    // checks
    if (!open) b.landmark('height 133 mm (the shackle\'s top)', 'shackle', 'max', 'y', H, 0.5 * MM)
    b.landmark('depth from the key: plates 95 mm apart', 'band', 'size', 'z', Dp - 2 * T, 0.1 * MM)
    b.landmark('stands on its point', 'band', 'min', 'y', 0, 0.05 * MM)
    b.landmark('body 85 mm wide', 'plate-front', 'size', 'x', W, 0.1 * MM)
    b.budget([7000, 2200, 1100][lod])
    return b
}
