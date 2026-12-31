/**
 * ship-anchor: an Admiralty-pattern (long-shank) anchor with a wooden stock (boats-set.spec.md 1.10).
 *
 * Truth: RMG EQS0014, Admiralty Pattern anchor, c. 1750: overall 4885 x 4220 x 2944 mm (length, stock, across the arms);
 * "the stock (4.2 metres) has to be longer than the full arm width"; the stock "studded with iron nails to resist
 * shipworm"; straight arms at about 45° to the shank with flat triangular palms (RMG, anchor models). Param `shank`
 * (default 2.70 m, the brig's bower, chosen): every other main size keeps the RMG anchor's ratio to its 4.885 m; the
 * sections, ring and palms are chosen.
 *
 * Built as it was made: the shank, crown, arms and palms forged into one iron body (the kernel's union of the pieces);
 * the ring through the eye at the shank's head; the stock of two oak halves clamped round the shank under the eye,
 * bound with four iron bands and studded with nails. It lies as an anchor lies on a floor: on its stock and the bill of
 * its lower arm, the arms upright (its one stable rest: a wooden-stocked anchor cannot lie on its arms).
 */
import {MM} from '../lib.mjs'
import {Mesh, grid, outward, prism, revolve, importMesh, add, mul, norm, cross, sub} from '../hull-kit/mesh.mjs'

const RMG = {length: 4.885, stock: 4.220, arms: 2.944}
const ARM_ANGLE = 45 * Math.PI / 180 // the arms to the shank (RMG, anchor models)

export const meta = {id: 'ship-anchor', label: 'Ship anchor (Admiralty pattern, wooden stock)', colors: {'wood-raw': '#8a7356'}}

export function build(b) {
    const lod = b.lod
    const L = b.params.shank ?? 2.70, s = L / RMG.length
    const LS = RMG.stock * s, SPAN = RMG.arms * s, K = s / 0.5527 // K: the chosen sizes below are for the 2.70 m anchor
    // ---- local frame: the shank along +Y from the crown's foot (Y = 0); the arms in the X-Y plane; the stock along Z
    const RING_R = 0.20* K, BAR = 0.0225* K // the ring: outer radius and bar radius (chosen)
    const Rr = RING_R - BAR, Y_EYE = L - RING_R - Rr // the ring's centre circle passes through the eye
    const Y_TOP = Y_EYE + 0.06* K, Y_STOCK = Y_EYE - 0.20* K
    const SH0 = 0.10* K, SH1 = 0.075* K // the shank's side at the crown and at its head (chosen)
    const CROWN_Y = 0.07* K // the arms meet the shank's axis here
    const AT0 = 0.09* K, AT1 = 0.05* K // the arm's side at the crown and at the bill (chosen)
    const SW = [0.17, 0.20].map(v => v* K) // the stock's section at its middle: X width, Y depth (chosen); half at the ends
    const parts = []
    const sides = lod === 2 ? 4 : 8
    // a tapering bar along a direction: an octagon (square with chamfers) section, or a square at LOD 2
    const bar = (p0, p1, w0, w1, side, nSeg = 1, tip = 0) => {
        const d = norm(sub(p1, p0)), u = norm(cross(d, [0, 0, 1])), v = cross(u, d)
        const sec = w => sides === 4 ? [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([a, c]) => [a * w / 2, c * w / 2])
            : Array.from({length: 8}, (_, k) => { const a = Math.PI / 8 + k * Math.PI / 4; return [w / 2 / Math.cos(Math.PI / 8) * Math.cos(a), w / 2 / Math.cos(Math.PI / 8) * Math.sin(a)] })
        const rings = []
        for (let i = 0; i <= nSeg; i++) {
            const t = i / nSeg, p = add(p0, mul(sub(p1, p0), t)), w = w0 + (w1 - w0) * t
            rings.push(sec(w).map(([a, c]) => add(p, add(mul(u, a), mul(v, c)))))
        }
        const m = grid(rings, {closed: true, capStart: true, capEnd: !tip})
        if (tip) { const apex = m.v(add(p1, mul(d, tip))), last = rings.length - 1, n = rings[0].length; for (let j = 0; j < n; j++) m.f(last * n + j, last * n + (j + 1) % n, apex) }
        void side
        return outward(m)
    }
    // the shank: from below the crown point to its rounded head
    const shank = bar([0, 0, 0], [0, Y_TOP, 0], SH0, SH1, 0, lod === 2 ? 1 : 3)
    // the crown: the swelling where the arms are forged onto the shank (a short thick bar across, chosen)
    const crown = bar([0, 0, 0], [0, CROWN_Y + AT0, 0], SH0 * 1.35, SH0 * 1.2)
    // the arms and palms for an arm length A (crown point to bill); A is solved so the iron's span across the arms is SPAN
    const BILL = 0.08 * K
    const armsFor = A => {
        const arms = [-1, 1].map(sd => {
            const dir = [sd * Math.sin(ARM_ANGLE), Math.cos(ARM_ANGLE), 0], p0 = [0, CROWN_Y, 0]
            return bar(p0, add(p0, mul(dir, A - BILL)), AT0, AT1, 0, 1, BILL) // a pointed bill
        })
        // the palms: flat triangles on the arms' inner faces (towards the shank), widest near the bill, apex to the crown
        const palms = [-1, 1].map(sd => {
            const dir = [sd * Math.sin(ARM_ANGLE), Math.cos(ARM_ANGLE), 0], inward = [-sd * Math.cos(ARM_ANGLE), Math.sin(ARM_ANGLE), 0]
            const t = 0.03 * K, wide = 0.40 * K, a0 = 0.45 * A, a1 = 0.86 * A
            const wAt = f => AT0 + (AT1 - AT0) * (f / (A - BILL))
            const O = add([0, CROWN_Y, 0], mul(inward, wAt(a1) / 2 - 2 * MM)) // its back on the arm's face, 2 mm in (forged on)
            const poly = lod === 2 ? [[a0, 0], [a1, -wide / 2], [a1, wide / 2]] : [[a0, 0], [a1, -wide / 2], [a1 + 0.05 * A, -wide * 0.3], [a1 + 0.05 * A, wide * 0.3], [a1, wide / 2]]
            return prism(poly, O, dir, [0, 0, 1], mul(inward, t))
        })
        return {arms, palms}
    }
    let A = (SPAN / 2) / Math.sin(ARM_ANGLE), ap
    for (let i = 0; i < 8; i++) { ap = armsFor(A); const xs = [...ap.arms, ...ap.palms].flatMap(m => m.V.map(p => p[0])); A *= SPAN / (Math.max(...xs) - Math.min(...xs)) }
    ap = armsFor(A)
    const {arms, palms} = ap
    const forged = lod < 2 ? ['crown', 'arm-l', 'arm-r', 'palm-l', 'palm-r'] : ['arm-l', 'arm-r', 'palm-l', 'palm-r'] // LOD 2: no crown swelling (40 mm, 1.5 px)
    for (const [n, m] of [['shank', shank], ...(lod < 2 ? [['crown', crown]] : []), ['arm-l', arms[0]], ['arm-r', arms[1]], ['palm-l', palms[0]], ['palm-r', palms[1]]]) parts.push({n, m, slot: 'steel-dark'})
    // the stock: two oak halves either side of the plane through the shank (X = 0), tapering from the middle to the ends
    const stockHalf = k => {
        const ring = z => {
            const f = 1 - 0.5 * Math.abs(z) / (LS / 2), w = SW[0] * f / 2, dpt = SW[1] * f / 2
            return k > 0 ? [[0, Y_STOCK - dpt, z], [w, Y_STOCK - dpt, z], [w, Y_STOCK + dpt, z], [0, Y_STOCK + dpt, z]]
                : [[0, Y_STOCK + dpt, z], [-w, Y_STOCK + dpt, z], [-w, Y_STOCK - dpt, z], [0, Y_STOCK - dpt, z]]
        }
        return outward(grid([-LS / 2, 0, LS / 2].map(ring), {closed: true, capStart: true, capEnd: true})) // two straight tapers
    }
    parts.push({n: 'stock-l', m: stockHalf(1), slot: 'wood-raw'}, {n: 'stock-r', m: stockHalf(-1), slot: 'wood-raw'})
    // bands: iron straps 40 mm wide, 6 mm thick, on the stock's faces (their bore is the stock's tapered surface)
    const bandZ = [0.22 * K, LS / 2 - 0.15 * K].flatMap(z => [z, -z])
    const BT = 6 * MM, BW = 0.04* K
    const band = zc => {
        const ring = (z, grow) => {
            const f = 1 - 0.5 * Math.abs(z) / (LS / 2), w = SW[0] * f / 2 + grow, dpt = SW[1] * f / 2 + grow
            return [[w, Y_STOCK - dpt, z], [w, Y_STOCK + dpt, z], [-w, Y_STOCK + dpt, z], [-w, Y_STOCK - dpt, z]]
        }
        const za = zc - BW / 2, zb = zc + BW / 2
        // an annular box: outer loop then inner loop at each end
        const m = new Mesh(), o0 = ring(za, BT).map(p => m.v(p)), o1 = ring(zb, BT).map(p => m.v(p)), i0 = ring(za, 0).map(p => m.v(p)), i1 = ring(zb, 0).map(p => m.v(p))
        for (let j = 0; j < 4; j++) {
            const j1 = (j + 1) % 4
            m.f(o0[j], o0[j1], o1[j1], o1[j]); m.f(i0[j1], i0[j], i1[j], i1[j1]) // outer faces out, inner faces in (to the bore)
            m.f(o0[j1], o0[j], i0[j], i0[j1]); m.f(o1[j], o1[j1], i1[j1], i1[j]) // the two end annuli
        }
        return outward(m)
    }
    if (lod < 2) bandZ.forEach((z, i) => parts.push({n: `stock-band-${i}`, m: band(z), slot: 'steel-dark'})) // LOD 2: the 40 mm bands are 1.5 px at 31 m: dropped
    // nails (LOD 0): square heads 14 mm, 5 mm proud, on the stock's two broad faces, every 120 mm, clear of the bands
    if (lod === 0) {
        const nails = new Mesh(), H = 14 * MM / 2
        for (const side of [-1, 1]) for (let z = -LS / 2 + 0.10; z <= LS / 2 - 0.10; z += 0.12) {
            if (bandZ.some(zb => Math.abs(z - zb) < BW / 2 + 0.02) || Math.abs(z) < SH0) continue
            for (const xo of [-1, 1]) {
                // the broad (±Y) face is tilted by the taper: the head's base lies on it
                const f = zz => 1 - 0.5 * Math.abs(zz) / (LS / 2)
                const y = zz => Y_STOCK + side * SW[1] * f(zz) / 2
                const xc = xo * SW[0] * f(z) / 4
                const O = [xc - H, y(z - H) + 0, z - H], U = [1, 0, 0], W = norm([0, y(z + H) - y(z - H), 2 * H])
                const nail = prism([[0, 0], [2 * H, 0], [2 * H, len2([0, y(z + H) - y(z - H), 2 * H])], [0, len2([0, y(z + H) - y(z - H), 2 * H])]], O, U, W, [0, side * 5 * MM, 0])
                nails.append(nail)
            }
        }
        parts.push({n: 'nails', m: nails, slot: 'steel-dark'})
    }
    // the ring through the eye (in the arms' plane), and the eye: a hole through the shank's head along Z
    const ringSeg = [24, 12, 8][lod], ringSides = [10, 6, 3][lod]
    const ringMesh = revolve(Array.from({length: ringSides}, (_, j) => { const a = 2 * Math.PI * j / ringSides; return [Rr + BAR * Math.cos(a), BAR * Math.sin(a)] }), ringSeg, {axis: 'z', loop: true, center: [0, Y_EYE + Rr, 0]})
    parts.push({n: 'ring', m: ringMesh, slot: 'steel-dark'})

    // measured on the meshes before they are turned (local frame): the length along the shank, the stock, the span
    const ext = (ms, i) => { const v = ms.flatMap(m => m.V.map(p => p[i])); return [Math.min(...v), Math.max(...v)] }
    const [yFoot] = ext([shank, crown], 1), [, yRing] = ext([ringMesh], 1)
    const [zs0, zs1] = ext([parts.find(p => p.n === 'stock-l').m], 2), [xa0, xa1] = ext(arms, 0)
    const mLen = yRing - yFoot, mStock = zs1 - zs0, mSpan = xa1 - xa0
    const billApex = arms[1].V.at(-1), armDeg = Math.atan2(billApex[0], billApex[1] - CROWN_Y) * 180 / Math.PI
    // ---- the rest: turned about the stock's axis (Z) until the stock's underside and the lower bill both touch the floor
    const at = th => (p) => { const y = p[1] - Y_STOCK, c = Math.cos(th), sn = Math.sin(th); return [p[0] * c - y * sn, p[0] * sn + y * c + Y_STOCK, p[2]] }
    const minY = (ms, th) => Math.min(...ms.flatMap(m => m.V.map(p => at(th)(p)[1])))
    // the ring is loose in its eye: it has swung over (a quarter turn about the eye's axis, local X) to lie flat
    const swing = phi => p => { const y = p[1] - Y_EYE, z = p[2], c = Math.cos(phi), sn = Math.sin(phi); return [p[0], Y_EYE + y * c - z * sn, y * sn + z * c] }
    ringMesh.V = ringMesh.V.map(swing(Math.PI / 2))
    // the head end (the stock, the shank's head beyond it, the fallen ring) against the arms' end
    const head = new Mesh(); head.V = shank.V.filter(p => p[1] > Y_STOCK)
    const stockMs = [...parts.filter(p => p.n.startsWith('stock')).map(p => p.m), head, ringMesh], ironMs = [arms[0], arms[1], palms[0], palms[1], ...(lod < 2 ? [crown] : [])]
    // f(θ) = the iron's lowest point less the head end's: the rest is a root with the crown up in the air (the shank
    // rising from the stock, the lower bill dug in): scan for the roots, take the one with the -X arm down, then bisect
    const f = t => minY(ironMs, t) - minY(stockMs, t)
    const crownY = t => at(t)([0, 0, 0])[1]
    let th = NaN
    for (let i = 0; i < 720 && isNaN(th); i++) {
        const t0 = i * Math.PI / 360, t1 = t0 + Math.PI / 360
        if (f(t0) * f(t1) <= 0 && crownY(t0) > Y_STOCK && at(t0)([-1, Y_STOCK, 0])[1] < Y_STOCK) {
            let lo = t0, hi = t1
            for (let j = 0; j < 60; j++) { const m = (lo + hi) / 2; if (f(lo) * f(m) <= 0) hi = m; else lo = m }
            th = (lo + hi) / 2
        }
    }
    const headLow = minY(stockMs, th), ironLow = minY(ironMs, th)
    const all = parts.map(p => p.m)
    for (const m of all) m.V = m.V.map(at(th))
    const floor = minY(all, 0), bb = {min: [0, 1, 2].map(i => Math.min(...all.flatMap(m => m.V.map(p => p[i])))), max: [0, 1, 2].map(i => Math.max(...all.flatMap(m => m.V.map(p => p[i]))))}
    const shift = [-(bb.min[0] + bb.max[0]) / 2, -floor, -(bb.min[2] + bb.max[2]) / 2]
    for (const m of all) m.V = m.V.map(p => add(p, shift))
    const place = p => add(at(th)(p), shift)

    for (const p of parts) importMesh(b, p.n, p.slot, p.m, {smooth: p.n === 'ring' ? 50 : 30})
    // the eye: a hole through the shank's head along X (the ring's bar there runs along X), 3 mm bigger than the bar
    // the bar curves as it passes the head (and a coarse ring's straight segments more): the hole clears both by 3 mm
    const dev = Math.max(Rr * (1 - Math.cos(Math.asin(SH1 / 2 / Rr))), SH1 / 2 * Math.tan(Math.PI / ringSeg))
    const eye = revolve([[0, -SH1], [(BAR + dev + 3 * MM) / Math.cos(Math.PI / [16, 10, 4][lod]), -SH1], [(BAR + dev + 3 * MM) / Math.cos(Math.PI / [16, 10, 4][lod]), SH1], [0, SH1]], [16, 10, 4][lod], {axis: 'x', center: [0, Y_EYE, 0]})
    eye.V = eye.V.map(place)
    importMesh(b, 'eye', null, eye)
    b.cut('shank', ['eye'])
    // forged in one piece: the crown, arms and palms welded onto the shank
    b.run({op: 'boolean', object: 'shank', with: forged, operation: 'UNION'})
    for (const n of forged) { b.objects.splice(b.objects.indexOf(n), 1); b.checks.closed.splice(b.checks.closed.indexOf(n), 1); b.slots.get('steel-dark').splice(b.slots.get('steel-dark').indexOf(n), 1) }
    // the stock's halves are notched for the shank (a cutter 2 mm bigger than the shank's head where it passes)
    const notch = bar([0, Y_STOCK - SW[1], 0], [0, Y_STOCK + SW[1], 0], SH1 + 0.02* K + 4 * MM, SH1 + 4 * MM).map(place)
    importMesh(b, 'notch-l', null, notch); importMesh(b, 'notch-r', null, notch)
    b.cut('stock-l', ['notch-l']); b.cut('stock-r', ['notch-r'])

    // ---- overlaps and contacts
    b.touches('stock-l', 'stock-r', 'the two halves bolted together face to face')
    b.allowOverlap('stock-*', 'shank', 'boxes only: the shank passes through the stock\'s notch'); b.touches('stock-*', 'shank', 'the notch clears the shank by 2 mm')
    b.allowOverlap('stock-band-*', 'stock-*', 'the bands bind the two halves'); b.touches('stock-band-*', 'stock-l', 'bound round the stock'); b.touches('stock-band-*', 'stock-r', 'bound round the stock')
    b.allowOverlap('stock-band-*', 'shank', 'boxes only'); b.touches('stock-band-*', 'shank', 'clear of the shank')
    b.allowOverlap('ring', 'shank', 'through the eye'); b.touches('ring', 'shank', 'the ring clears the eye by 3 mm'); b.touches('ring', 'stock-*', 'fallen against the stock\'s side, clear of it')
    b.allowOverlap('ring', 'stock-*', 'boxes only'); b.touches('ring', 'stock-l', 'clear of the stock'); b.touches('ring', 'stock-r', 'clear of the stock')
    if (lod === 0) { b.allowOverlap('nails', 'stock-*', 'driven into the stock'); b.touches('nails', 'stock-l', 'the heads on the face'); b.touches('nails', 'stock-r', 'the heads on the face'); b.allowOverlap('nails', 'shank', 'boxes only'); b.allowOverlap('nails', 'stock-band-*', 'boxes only'); b.allowOverlap('nails', 'ring', 'boxes only') }
    b.allowOverlap('stock-band-*', 'ring', 'boxes only')

    // ---- checks (spec 3: the stock longer than the arms' span; the ratios within 1% of RMG EQS0014's)
    const ratio = (got, want) => ({got: got.toFixed(4), want: `${want.toFixed(4)} ±1%`, ok: Math.abs(got / want - 1) <= 0.01})
    b.verify('length, the ring\'s top to the crown\'s foot (mesh)', [], () => ({got: `${(mLen / MM).toFixed(1)} mm`, want: `${(L / MM).toFixed(1)} ±0.5`, ok: Math.abs(mLen - L) <= 0.5 * MM}))
    b.verify('stock / length = RMG 4220 / 4885 (mesh)', [], () => ratio(mStock / mLen, RMG.stock / RMG.length))
    b.verify('across the arms (the bills) / length = RMG 2944 / 4885 (mesh)', [], () => ratio(mSpan / mLen, RMG.arms / RMG.length))
    b.verify('the stock is longer than the arms\' span (RMG: "has to be longer than the full arm width")', [], () => ({got: `${mStock.toFixed(3)} > ${mSpan.toFixed(3)} m`, want: 'stock > span', ok: mStock > mSpan}))
    b.verify('arms at 45° to the shank (crown to bill, mesh)', [], () => ({got: `${armDeg.toFixed(2)}°`, want: '45 ±0.5', ok: Math.abs(armDeg - 45) <= 0.5}))
    b.landmark('the stock still runs straight across (its length along z)', 'stock-l', 'size', 'z', mStock, 0.5 * MM)
    // lying on its stock and its lower bill: both on the floor
    b.landmark('the lower bill on the floor', 'shank', 'min', 'y', 0, 0.5 * MM)
    b.verify('the head end on the floor too (the stock, the shank\'s head or the fallen ring)', [], () => { const v = headLow - ironLow; return {got: `${(v / MM).toFixed(2)} mm`, want: '0 ±0.5', ok: Math.abs(v) <= 0.5 * MM} })
    b.verify('at rest, the shank rises from the stock to the crown', [], () => { const c = place([0, 0, 0])[1]; return {got: `crown ${c.toFixed(3)} m up, turned ${(th * 180 / Math.PI).toFixed(1)}°`, want: 'crown above the stock', ok: c > place([0, Y_STOCK, 0])[1]} })
    b.budget([3000, 1200, 400][lod])
    return b
}
const len2 = a => Math.hypot(...a)
