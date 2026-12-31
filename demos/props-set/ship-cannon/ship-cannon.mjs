/**
 * ship-cannon: a cast-iron ship gun on a four-wheeled truck carriage (boats-set.spec.md 1.11); 6-pounder by default,
 * param `pounds` (3 to 32) and `length` (calibres, 15 to 22).
 *
 * Truth: Manucy, Artillery Through the Ages (NPS 1949): Mueller's ship gun, 15 calibres long, its proportions in 24ths of
 * the shot (calibre 25, thickness of breech 24, length from breech to taper 49, thickness at vent 25, at muzzle 12½);
 * trunnions about a calibre, at 3/7 of the length (Armstrong), centred on the bore (Mueller 1756); an English 9-pounder's
 * shot 4.00 in; the 1750 English carriage's cheek 4⅔ shot diameters high; "A 24-pounder fore truck was 18 inches in
 * diameter. Rear trucks were 16 inches"; a breeching rope. Derived: the shot 4.00 x (pounds / 9)^⅓ in; the trucks scaled
 * by the shot. The carriage's other sizes are chosen, in proportion to the shot.
 *
 * Built as it is: the gun one casting (cascabel, base ring, breech, taper, muzzle swell, bore 0.4 m deep, trunnions)
 * lying with its trunnions in the cheeks' notches under iron capsquares and its breech on the quoin; the two stepped
 * cheeks on the fore and rear axletrees (the rear one lower: smaller trucks), the bed between them, the transom across
 * the front, four trucks on the axletrees' arms; the breeching from the cheeks' ring bolts round the cascabel's neck.
 * Frame: the muzzle towards +z, origin on the ground under the middle of the carriage.
 */
import {MM, IN} from '../lib.mjs'
import {Mesh, grid, outward, prism, revolve, tube, importMesh, add} from '../hull-kit/mesh.mjs'

export const meta = {id: 'ship-cannon', label: 'Ship cannon on a truck carriage (6-pounder)', colors: {'wood-raw': '#8b6a47'},
    variants: {'pounds-12': {params: {pounds: 12}}, 'pounds-24': {params: {pounds: 24}}}}

export function gunSizes(pounds = 6, length = 15) {
    const S = 4.00 * IN * Math.cbrt(pounds / 9), u = S / 24 // the shot (Manucy: a 9-pounder's ball is 4.00 in)
    const bore = 25 * u, Lg = length * bore
    return {S, u, bore, Lg, rVent: bore / 2 + 25 * u, rMuzzle: bore / 2 + 12.5 * u, breech: 24 * u, taper: 49 * u, zT: 3 / 7 * Lg, rT: bore / 2}
}

export function build(b) {
    const lod = b.lod
    const pounds = b.params.pounds ?? 6, length = b.params.length ?? 15
    const g = gunSizes(pounds, length), {S, bore, Lg, rVent, rMuzzle} = g
    const k = S / (4.00 * IN * Math.cbrt(6 / 9)) // the carriage's chosen sizes are for the 6-pounder; scaled by the shot
    const seg = [32, 16, 8][lod] // multiples of 4 (true extents; a vertex row along the gun's underside)
    // ---- the gun's profile [radius, z] from the button to the muzzle (z = 0 the base ring's rear face)
    const swell = 1.18 * rMuzzle
    const outer = [[0, -0.190 * k], [0.030 * k, -0.183 * k], [0.045 * k, -0.158 * k], [0.032 * k, -0.132 * k], [0.028 * k, -0.125 * k], // the button
        [0.028 * k, -0.080 * k], [0.055 * k, -0.062 * k], [0.105 * k, -0.032 * k], [rVent, -0.004 * k], // the cascabel's neck and the rounded breech
        [rVent + 0.010 * k, 0], [rVent + 0.010 * k, 0.025 * k], [rVent, 0.030 * k], // the base ring
        [rVent, g.taper], [rMuzzle, Lg - bore], [swell, Lg - 0.35 * bore], [swell, Lg - 0.10 * bore], [swell - 0.008 * k, Lg]]
    if (lod === 2) outer.splice(0, outer.length, [0, -0.190 * k], [0.045 * k, -0.165 * k], [0.028 * k, -0.110 * k], [0.105 * k, -0.032 * k],
        [rVent, 0], [rVent, g.taper], [rMuzzle, Lg - bore], [swell, Lg - 0.2 * bore], [swell, Lg]) // plainer: no base ring (10 mm) or swell mouldings
    // the bore: a circumscribed polygon (its flats are at the bore's radius) 0.4 m deep (chosen)
    const rb = bore / 2 / Math.cos(Math.PI / seg), boreD = 0.4
    const prof = [...outer, [rb, Lg], [rb, Lg - boreD], [0, Lg - boreD]]
    const gun = revolve(prof.map(([r, z]) => [r, z]), seg, {axis: 'z'})
    // ---- carriage heights
    const Rf = 18 * IN / 2 * S / (4.00 * IN * Math.cbrt(24 / 9)), Rr = 16 * IN / 2 * S / (4.00 * IN * Math.cbrt(24 / 9)) // Manucy, scaled
    const HA = 0.12 * k, CHEEK = 14 / 3 * S // the axletrees' depth (chosen); the cheek: 4⅔ shot diameters (Manucy)
    const yAf = Rf + HA / 2, yAr = Rr + HA / 2 // the axletrees' tops, fore and rear
    const yG = yAf + CHEEK // the gun's axis (the trunnions' axis), over the cheek's foot at the fore axletree
    const zT = g.zT, rT = g.rT, rAtT = rVent + (rMuzzle - rVent) * (zT - g.taper) / (Lg - bore - g.taper)
    const XI = rAtT + 4 * MM, TC = 0.10 * k // the cheeks' inner faces and thickness (chosen)
    const zF = zT + 0.13 * k, zR = 0.02 * k, zAf = zT - 0.02 * k, zAr = zR + 0.10 * k, WA = 0.13 * k // cheek ends, axletrees
    const parts = []
    gun.V = gun.V.map(([x, y, z]) => [x, y + yG, z])
    parts.push({n: 'gun', slot: 'steel-dark', m: gun})
    // the trunnions: cylinders along x from inside the gun to the cheeks' outer faces (cast with it: union below)
    for (const sd of [-1, 1]) {
        const t = revolve([[0, 0.03 * sd], [rT, 0.03 * sd], [rT, (XI + TC) * sd], [0, (XI + TC) * sd]], seg, {axis: 'x', center: [0, yG, zT]})
        parts.push({n: `trunnion-${sd < 0 ? 'r' : 'l'}`, slot: 'steel-dark', m: t})
    }
    // ---- the cheeks: stepped brackets (a [z, y] outline extruded across x), the trunnion's notch cut later
    const st = 0.09 * k // the steps' height (chosen: two steps down towards the rear)
    const cheekPoly = [[zF, yAf], [zF, yG], [zT + rT + 0.02 * k, yG], [zT - rT - 0.03 * k, yG], [zT - rT - 0.06 * k, yG - st], [(zT + zR) / 2, yG - st],
        [(zT + zR) / 2 - 0.03 * k, yG - 2 * st], [zR, yG - 2 * st], [zR, yAr], [zAr + WA / 2, yAr], [zAf - WA / 2 - 0.0001, yAf]]
    if (lod === 2) cheekPoly.splice(4, 3) // LOD 2: one step (the 90 mm steps are 3 px at 21 m; the outline keeps its ends)
    // the cheek's foot: on the rear axletree behind, the fore axletree in front: a sloped run between them
    for (const sd of [-1, 1]) {
        const n = `cheek-${sd < 0 ? 'r' : 'l'}`
        parts.push({n, slot: 'wood-raw', m: prism(cheekPoly.map(([z, y]) => [z, y]), [sd * XI, 0, 0], [0, 0, 1], [0, 1, 0], [sd * TC, 0, 0])})
    }
    // ---- axletrees: a beam under both cheeks, its round arms through the trucks
    const armR = 0.035 * k, TW = 0.075 * k, XT = XI + TC + 0.006 + TW / 2 // the trucks' centre planes
    for (const [n, zc, R, yTop] of [['axletree-fore', zAf, Rf, yAf], ['axletree-rear', zAr, Rr, yAr]]) {
        const beam = new Mesh().append(prism([[-WA / 2, R - HA / 2], [WA / 2, R - HA / 2], [WA / 2, yTop], [-WA / 2, yTop]], [-(XI + TC), 0, zc], [0, 0, 1], [0, 1, 0], [2 * (XI + TC), 0, 0]))
        parts.push({n, slot: 'wood-raw', m: outward(beam)})
        const armEnd = lod < 2 ? XT + TW / 2 + 0.02 * k : XT - TW / 2 // LOD 2: the arm ends at the truck (a solid disc: its 70 mm hub is a pixel at 21 m)
        for (const sd of [-1, 1]) parts.push({n: `${n}-arm-${sd < 0 ? 'r' : 'l'}`, slot: 'wood-raw', m: revolve([[0, sd * (XI + TC)], [armR, sd * (XI + TC)], [armR, sd * armEnd], [0, sd * armEnd]], [16, 6, 4][lod], {axis: 'x', center: [0, R, zc]})})
        // the trucks: solid wooden wheels, bored for the arm (same polygon: the bore is the arm's surface)
        for (const sd of [-1, 1]) {
            const x0 = sd * (XT - TW / 2), x1 = sd * (XT + TW / 2)
            const ring = [[armR, x0], [R, x0], [R, x1], [armR, x1]]
            const xh = sd * (XT + TW / 2 + 0.02 * k) // LOD 2: a solid disc with the arm's end as a boss on its face (the same outline)
            const m = lod < 2 ? revolve(ring, [32, 12][lod], {axis: 'x', loop: true, center: [0, R, zc]}) : revolve([[0, x0], [R, x0], [R, x1], [armR, x1], [armR, xh], [0, xh]], 6, {axis: 'x', center: [0, R, zc]})
            parts.push({n: `truck-${n.split('-')[1]}-${sd < 0 ? 'r' : 'l'}`, slot: 'wood-raw', m})
        }
    }
    // ---- the bed: a plank between the cheeks lying on the rear axletree, under the quoin (a stool bed, chosen)
    const bedT = 0.045 * k, bedZ0 = zAr - WA / 2, bedZ1 = zAr + WA / 2 + 0.22 * k
    parts.push({n: 'bed', slot: 'wood-raw', m: prism([[bedZ0, yAr], [bedZ1, yAr], [bedZ1, yAr + bedT], [bedZ0, yAr + bedT]], [-XI, 0, 0], [0, 0, 1], [0, 1, 0], [2 * XI, 0, 0])})
    // ---- the transom: across the front between the cheeks, under the chase
    const trY0 = yAf, trY1 = yG - rAtT - 0.06 * k
    parts.push({n: 'transom', slot: 'wood-raw', m: prism([[zF - 0.10 * k, trY0], [zF, trY0], [zF, trY1], [zF - 0.10 * k, trY1]], [-XI, 0, 0], [0, 0, 1], [0, 1, 0], [2 * XI, 0, 0])})
    // ---- the quoin: a wedge on the bed, pushed in under the breech until its high end touches the gun's underside
    const qW = 0.16 * k, zq1 = Math.min(g.taper, bedZ1) - 0.005, zq0 = zq1 - 0.24 * k, qTop = yG - rVent, qLow = yAr + bedT + 0.03 * k
    parts.push({n: 'quoin', slot: 'wood-raw', m: prism([[zq0, yAr + bedT], [zq1, yAr + bedT], [zq1, qTop], [zq0, qLow]], [-qW / 2, 0, 0], [0, 0, 1], [0, 1, 0], [qW, 0, 0])})
    // ---- capsquares: iron arches over the trunnions, their feet on the cheeks' tops (the same polygon as the trunnion)
    const CT = 0.014 * k
    for (const sd of [-1, 1]) {
        const arch = []
        const n = seg / 2
        for (let i = 0; i <= n; i++) { const a = Math.PI * i / n; arch.push([zT + Math.cos(a) * rT, yG + Math.sin(a) * rT]) }
        for (let i = n; i >= 0; i--) { const a = Math.PI * i / n; arch.push([zT + Math.cos(a) * (rT + CT), yG + Math.sin(a) * (rT + CT)]) }
        // a revolve phase: the trunnion's polygon has vertices at angles 2πj/seg about x (y, z) — the arch uses the same
        parts.push({n: `capsquare-${sd < 0 ? 'r' : 'l'}`, slot: 'steel-dark', m: prism(arch, [sd * XI, 0, 0], [0, 0, 1], [0, 1, 0], [sd * TC, 0, 0])})
    }
    // ---- ring bolts and the breeching (LOD 0 and 1)
    if (lod < 2) {
        const rope = 0.014 * k, rbR = 0.028 * k, rbT = 0.007 * k
        const bolts = []
        for (const sd of [-1, 1]) for (const [tag, zb] of [['aft', zR + 0.10 * k], ['fore', zF - 0.12 * k]]) {
            const c = [sd * (XI + TC + 0.025 * k + rbR + rbT), yG - 2 * st - 0.06 * k, zb]
            const rs = [6, 4][lod], ring = revolve(Array.from({length: rs}, (_, j) => { const a = 2 * Math.PI * j / rs; return [rbR + rbT * Math.cos(a), rbT * Math.sin(a)] }), [12, 8][lod], {axis: 'z', loop: true, center: c})
            // the eye bolt's shank, from the cheek's face to the ring's near side (touching the ring's bar there)
            const xe = c[0] - sd * (rbR + rbT)
            const shankB = revolve([[0, sd * (XI + TC)], [0.010 * k, sd * (XI + TC)], [0.010 * k, xe], [0, xe]], [8, 4][lod], {axis: 'x', center: [0, c[1], zb]})
            parts.push({n: `ring-bolt-${sd < 0 ? 'r' : 'l'}-${tag}`, slot: 'steel-dark', m: new Mesh().append(ring).append(shankB)})
            bolts.push([sd, tag, c])
        }
        // the breeching: from the aft ring bolt on one side, back round the cascabel's neck, to the other side's
        const neckZ = -0.1025 * k, neckR = 0.028 * k + rope + 1 * MM
        const a = bolts.find(x => x[0] < 0 && x[1] === 'aft')[2], c = bolts.find(x => x[0] > 0 && x[1] === 'aft')[2]
        const path = [[a[0], a[1] + rbR, a[2]], [a[0] + 0.02 * k, yG - 0.02 * k, a[2] - 0.15 * k]]
        const nArc = [10, 6][lod]
        for (let i = 0; i <= nArc; i++) { const t = Math.PI * i / nArc; path.push([-Math.cos(t) * neckR, yG + Math.sin(t) * neckR, neckZ]) } // over the top of the neck
        path.push([c[0] - 0.02 * k, yG - 0.02 * k, c[2] - 0.15 * k], [c[0], c[1] + rbR, c[2]])
        parts.push({n: 'breeching', slot: 'rope', m: tube(path, rope, [8, 4][lod])})
    } else b.dropSlot('rope', 'the 28 mm breeching is a pixel at 21 m (its ring bolts go with it)')

    for (const p of parts) importMesh(b, p.n, p.slot, p.m, {smooth: p.n === 'gun' ? 40 : p.n.startsWith('truck') || p.n.includes('arm') ? 50 : 30})
    // cast in one piece: the trunnions with the gun
    b.run({op: 'boolean', object: 'gun', with: ['trunnion-l', 'trunnion-r'], operation: 'UNION'})
    for (const n of ['trunnion-l', 'trunnion-r']) { b.objects.splice(b.objects.indexOf(n), 1); b.checks.closed.splice(b.checks.closed.indexOf(n), 1); b.slots.get('steel-dark').splice(b.slots.get('steel-dark').indexOf(n), 1) }
    // the trunnions' notches in the cheeks: the trunnion's own polygon (so the gun lies in them face to face)
    for (const sd of [-1, 1]) {
        const cut = revolve([[0, sd * (XI - 0.01)], [rT, sd * (XI - 0.01)], [rT, sd * (XI + TC + 0.01)], [0, sd * (XI + TC + 0.01)]], seg, {axis: 'x', center: [0, yG, zT]})
        const up = prism([[zT - rT, yG], [zT + rT, yG], [zT + rT, yG + 0.2], [zT - rT, yG + 0.2]], [sd * (XI - 0.01), 0, 0], [0, 0, 1], [0, 1, 0], [sd * (TC + 0.02), 0, 0])
        importMesh(b, `notch-${sd}`, null, cut); importMesh(b, `notchup-${sd}`, null, up)
        b.cut(`cheek-${sd < 0 ? 'r' : 'l'}`, [`notch-${sd}`, `notchup-${sd}`])
    }
    // ---- contacts and touches
    for (const s of ['l', 'r']) {
        b.touches('gun', `cheek-${s}`, 'the trunnion lies in the cheek\'s notch'); b.allowOverlap('gun', `cheek-${s}`, 'the trunnion in its notch')
        b.touches('gun', `capsquare-${s}`, 'the capsquare over the trunnion'); b.allowOverlap('gun', `capsquare-${s}`, 'over the trunnion')
        b.touches(`capsquare-${s}`, `cheek-${s}`, 'its feet on the cheek\'s top'); b.allowOverlap(`capsquare-${s}`, `cheek-${s}`, 'on the cheek')
        for (const ax of ['fore', 'rear']) {
            b.touches(`cheek-${s}`, `axletree-${ax}`, 'the cheek sits on the axletree'); b.allowOverlap(`cheek-${s}`, `axletree-${ax}`, 'on the axletree')
            b.touches(`axletree-${ax}-arm-${s}`, `axletree-${ax}`, 'the arm is the axletree\'s end'); b.allowOverlap(`axletree-${ax}-arm-${s}`, `axletree-${ax}`, 'one timber')
            b.touches(`truck-${ax}-${s}`, `axletree-${ax}-arm-${s}`, 'the truck turns on its arm'); b.allowOverlap(`truck-${ax}-${s}`, `axletree-${ax}-arm-${s}`, 'on its arm')
            b.allowOverlap(`truck-${ax}-${s}`, `cheek-${s}`, 'boxes only'); b.touches(`truck-${ax}-${s}`, `cheek-${s}`, 'clear of the cheek')
            b.allowOverlap(`truck-${ax}-${s}`, `axletree-${ax}`, 'boxes only'); b.touches(`truck-${ax}-${s}`, `axletree-${ax}`, 'clear of the beam')
            b.allowOverlap(`axletree-${ax}-arm-${s}`, `cheek-${s}`, 'boxes only')
        }
        b.touches('bed', `cheek-${s}`, 'between the cheeks'); b.allowOverlap('bed', `cheek-${s}`, 'between the cheeks')
        b.touches('transom', `cheek-${s}`, 'bolted between the cheeks'); b.allowOverlap('transom', `cheek-${s}`, 'between the cheeks')
        b.allowOverlap('gun', `axletree-*`, 'boxes only'); b.allowOverlap('quoin', `cheek-${s}`, 'boxes only'); b.allowOverlap('gun', `cheek-${s}`, 'boxes only')
    }
    b.touches('bed', 'axletree-*', 'on the axletrees'); b.allowOverlap('bed', 'axletree-*', 'on the axletrees')
    b.touches('transom', 'axletree-fore', 'on the fore axletree'); b.allowOverlap('transom', 'axletree-fore', 'on it'); b.allowOverlap('transom', 'bed', 'boxes only'); b.touches('transom', 'bed', 'clear')
    b.touches('quoin', 'bed', 'on the bed'); b.allowOverlap('quoin', 'bed', 'on the bed')
    b.touches('quoin', 'gun', 'the breech rests on it'); b.allowOverlap('quoin', 'gun', 'under the breech')
    b.allowOverlap('gun', 'bed', 'boxes only'); b.touches('gun', 'bed', 'clear'); b.allowOverlap('gun', 'transom', 'boxes only'); b.touches('gun', 'transom', 'clear')
    if (lod < 2) {
        b.allowOverlap('ring-bolt-*', 'cheek-*', 'driven into the cheek'); b.touches('ring-bolt-*', 'cheek-*', 'its eye on the cheek\'s face')
        b.allowOverlap('breeching', 'ring-bolt-*', 'seized to the ring bolts'); b.allowOverlap('breeching', 'gun', 'round the cascabel\'s neck'); b.touches('breeching', 'gun', 'in the neck, clear of it')
        b.allowOverlap('breeching', 'cheek-*', 'boxes only'); b.touches('breeching', 'cheek-*', 'clear of the cheeks'); b.allowOverlap('breeching', 'axletree-*', 'boxes only'); b.allowOverlap('breeching', 'bed', 'boxes only'); b.allowOverlap('breeching', 'quoin', 'boxes only')
        b.allowOverlap('ring-bolt-*', 'axletree-*', 'boxes only'); b.allowOverlap('ring-bolt-*', 'truck-*', 'boxes only'); b.touches('ring-bolt-*', 'truck-*', 'clear of the trucks'); b.allowOverlap('breeching', 'truck-*', 'boxes only'); b.touches('breeching', 'truck-*', 'clear')
    }
    b.allowOverlap('capsquare-*', 'quoin', 'boxes only')
    // centre the footprint: along z (x is symmetric)
    const zs = parts.flatMap(p => p.m.V.map(v => v[2])), zc = (Math.min(...zs) + Math.max(...zs)) / 2
    b.shift([0, 0, -zc])
    for (const ax of ['fore', 'rear']) for (const s of ['l', 'r']) { b.landmark(`${ax} truck ${s} on the ground`, `truck-${ax}-${s}`, 'min', 'y', 0, [0.5, 2, 6][lod] * MM) }
    // ---- checks (spec 3: bore = 25/24 shot ±0.5 mm; length = `length` calibres; trunnions at 3/7 from the breech ring)
    const g0 = gunSizes(pounds, length)
    b.verify(`shot ${(S / MM).toFixed(1)} mm (4.00 in x (${pounds}/9)^⅓); bore 25/24 of it: a probe 0.5 mm under the bore clear of the gun, 0.5 mm over meets it`, [
        {op: 'primitive', type: 'cylinder', name: '__b-in', radius: bore / 2 - 0.5 * MM, height: 0.3, axis: 'z', segments: 128, position: [0, yG, Lg - 0.15 - zc]},
        {op: 'primitive', type: 'cylinder', name: '__b-out', radius: bore / 2 + 0.5 * MM, height: 0.3, axis: 'z', segments: 128, position: [0, yG, Lg - 0.15 - zc]},
        {op: 'boolean', object: '__b-in', with: 'gun', operation: 'INTERSECT', cutters: 'keep'},
        {op: 'boolean', object: '__b-out', with: 'gun', operation: 'INTERSECT', cutters: 'keep'},
        {op: 'measure', mode: 'topology', object: ['__b-in', '__b-out']}, {op: 'delete', object: ['__b-in', '__b-out']}],
        r => { const t = r[4].data, ti = t.find(x => x.name === '__b-in')?.tris ?? 0, to = t.find(x => x.name === '__b-out')?.tris ?? 0
            return {got: `bore ${(bore / MM).toFixed(2)} mm; ${ti ? 'under meets' : 'under clear'}, ${to ? 'over meets' : 'over clear'}`, want: 'clear, meets', ok: !ti && to > 0 && Math.abs(bore - 25 / 24 * S) < 1e-9} })
    b.verify(`length ${length} calibres, the base ring to the muzzle face (mesh)`, [], () => { const zs = gun.V.map(v => v[2]), lg = Math.max(...zs); return {got: `${(lg / MM).toFixed(1)} mm`, want: `${(length * bore / MM).toFixed(1)} ±0.5`, ok: Math.abs(lg - length * bore) <= 0.5 * MM} })
    b.verify('trunnions at 3/7 of the length from the base ring, on the bore\'s axis', [], () => ({got: `${(zT / Lg).toFixed(4)} of the length; axis at ${(yG / MM).toFixed(1)} = the gun's`, want: '0.4286', ok: Math.abs(zT / Lg - 3 / 7) < 1e-6}))
    b.verify('the cheek 4⅔ shot diameters (the trunnions\' axis over the cheek\'s foot)', [], () => ({got: `${(CHEEK / MM).toFixed(1)} mm`, want: `${(14 / 3 * S / MM).toFixed(1)}`, ok: Math.abs(yG - yAf - 14 / 3 * S) < 1e-9}))
    b.landmark('fore truck diameter (18 in for a 24-pounder, scaled by the shot)', 'truck-fore-l', 'size', 'y', 2 * Rf, [0.5, 1, 2][lod] * MM)
    b.landmark('rear truck diameter (16 in for a 24-pounder, scaled)', 'truck-rear-l', 'size', 'y', 2 * Rr, [0.5, 1, 2][lod] * MM)
    void g0
    b.budget([6000, 2500, 800][lod])
    return b
}
