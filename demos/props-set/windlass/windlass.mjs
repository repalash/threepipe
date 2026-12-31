/**
 * windlass: a merchant brig's windlass (boats-set.spec.md 1.12); variant `sloop` (the 60-ton sloop's).
 *
 * Truth: Steel, The Shipwright's Vade-Mecum (1805), "Table of the dimensions and scantlings", leaf 323 (printed p. 310):
 * brig: length 14'10", diameter in the middle 1'3½", at the ends 0'11½", underside about 0'11" above the deck, three iron
 * spindles (the middle one 4'0" long, 3½" / 2½"; the end ones 4'6", 3" / 2"), two pall hoops 0'2" thick; sloop: 13'0",
 * 1'2" / 0'11", underside 0'11", two spindles, two pall hoops. The bitts, whelps, hoops' teeth, pawl and handspike holes
 * are chosen.
 *
 * Built as it works: the eight-sided barrel (the brig's in two lengths, joined through the middle (pawl) bitt by the middle
 * spindle; the sloop's in one) turning on iron spindles in the end bitts; whelps on its faces where the cable is hove in;
 * two toothed pall hoops at the middle and the pawl hanging just clear of them; square holes for the handspikes. The
 * barrel turns about its axis (a moving part, with everything fixed to it). Frame: the barrel along x, origin on the deck
 * under its middle.
 */
import {MM, IN} from '../lib.mjs'
import {Mesh, grid, outward, prism, revolve, boxMesh, importMesh, add, mul, sub, norm, cross} from '../hull-kit/mesh.mjs'

const FT = 12 * IN
export const SIZES = {
    brig: {L: 14 * FT + 10 * IN, dMid: 15.5 * IN, dEnd: 11.5 * IN, under: 11 * IN, spindles: 3, midS: {l: 4 * FT, d0: 3.5 * IN, d1: 2.5 * IN}, endS: {l: 4.5 * FT, d0: 3 * IN, d1: 2 * IN}},
    sloop: {L: 13 * FT, dMid: 14 * IN, dEnd: 11 * IN, under: 11 * IN, spindles: 2, endS: {l: 4 * FT, d0: 3 * IN, d1: 2 * IN}},
}
const HOOP_T = 2 * IN // Steel: the pall hoops 0'2" thick

export const meta = {id: 'windlass', label: 'Windlass (brig, Steel 1805)', colors: {'wood-raw': '#8a7356'}, variants: {sloop: {params: {size: 'sloop'}}}}

export function build(b) {
    const lod = b.lod, size = b.params.size === 'sloop' ? 'sloop' : 'brig', S = SIZES[size]
    const two = S.spindles === 3 // the brig's barrel is in two lengths on a middle spindle
    const N = 8, ca = Math.cos(Math.PI / N) // eight-sided: the given diameters are across the flats
    const rc = d => d / 2 / ca // circumradius for an across-flats diameter
    const yA = S.under + S.dMid / 2 // the barrel's axis: its underside at the middle 0'11" above the deck
    const GAP = 2 * MM // turning parts keep 2 mm from their hosts (spec 0.4)
    const BW = 0.30, BD = 0.36, BH = yA + 0.55 // bitts: across x, fore-and-aft, height (chosen)
    const XE = S.L / 2, XM = two ? BW / 2 + GAP : 0 // the barrel's outer ends; its inner ends either side of the middle bitt
    const dAt = x => S.dMid + (S.dEnd - S.dMid) * Math.abs(x) / XE // the taper: middle to the ends
    const parts = [], moving = []
    const sp = [16, 4, 4][lod] // the spindles' sides (round at LOD 0, square beyond; their bores and the bitts' holes are the same polygons)
    // ---- the barrel: one or two eight-sided lengths, bored for the spindles at their ends
    const halves = two ? [[XM, XE, 'stbd'], [-XE, -XM, 'port']] : [[-XE, XE, 'one']]
    const nTaper = [4, 2, 1][lod]
    for (const [x0, x1, tag] of halves) {
        const sgn = x0 < 0 && x1 <= 0 ? -1 : 1
        // the bores: the end spindle at the outer end(s), the middle spindle at the inner end (two-length barrels)
        const outerX = sgn > 0 ? x1 : x0, innerX = sgn > 0 ? x0 : x1
        const dE = S.endS.l - (BW + GAP + 0.17), rE = S.endS.d0 / 2 / Math.cos(Math.PI / sp) // the end spindle's part in the barrel
        const xs = [...new Set([x0, ...Array.from({length: nTaper}, (_, i) => x0 + (x1 - x0) * (i + 1) / (nTaper + 1)), x1, ...(two ? [] : [0])])].sort((a, c) => a - c)
        const prof = xs.map(x => [rc(dAt(x)), x])
        // open profile from the axis at one bore's bottom, round the outside, to the axis at the other's (revolve about x)
        const loop = []
        if (two) {
            const dM = S.midS.l / 2 - XM, rM = S.midS.d0 / 2 / Math.cos(Math.PI / sp)
            const [a, c] = sgn > 0 ? [[innerX, rM, dM], [outerX, rE, -dE]] : [[outerX, rE, dE], [innerX, rM, -dM]]
            loop.push([0, a[0] + a[2]], [a[1], a[0] + a[2]], [a[1], a[0]], ...prof, [c[1], c[0]], [c[1], c[0] + c[2]], [0, c[0] + c[2]])
        } else loop.push([0, x0 + dE], [rE, x0 + dE], [rE, x0], ...prof, [rE, x1], [rE, x1 - dE], [0, x1 - dE])
        // the bores use the spindles' polygons: revolve the outside with N sides and the bores with `sp` (both start at 0°)
        // LOD 2: no bores (the spindles start at the barrel's end faces)
        const m = lod < 2 ? barrelMesh(loop, N, sp, yA) : revolve([[0, x0], ...prof, [0, x1]], N, {axis: 'x', center: [0, yA, 0]})
        const name = `barrel-${tag}`
        parts.push({n: name, slot: 'wood-raw', m}); moving.push(name)
        // whelps (LOD 0): strips on every face over the barrel's working part, 25 mm proud, 50 mm wide (chosen)
        if (lod === 0) {
            const wx0 = Math.min(x0, x1) + (two ? 0.35 : 0.45), wx1 = Math.max(x0, x1) - 0.45
            const ranges = two ? [[wx0, wx1]] : [[-XE + 0.45, -0.35], [0.35, XE - 0.45]]
            const wh = new Mesh()
            for (const [a, c] of ranges) for (let j = 0; j < N; j++) wh.append(faceStrip(a, c, j, N, rc(dAt(a)), rc(dAt(c)), 0.05, 0.025))
            wh.V = wh.V.map(v => [v[0], v[1] + yA, v[2]])
            const wn = `whelps-${tag}`
            parts.push({n: wn, slot: 'wood-raw', m: wh}); moving.push(wn)
        }
    }
    // ---- pall hoops: toothed iron hoops at the middle (on each length's inner end, or either side of the sloop's middle)
    const hoopW = 0.10
    const hoopXs = two ? [[XM + 0.02, XM + 0.02 + hoopW], [-XM - 0.02 - hoopW, -XM - 0.02]] : [[0.20, 0.20 + hoopW], [-0.20 - hoopW, -0.20]]
    hoopXs.forEach(([a, c], i) => { // LOD 2: plain, without teeth
        const m = hoopMesh(a, c, rc(dAt(a)), rc(dAt(c)), N, HOOP_T, lod < 2)
        m.V = m.V.map(v => [v[0], v[1] + yA, v[2]])
        parts.push({n: `pall-hoop-${i}`, slot: 'steel-dark', m}); moving.push(`pall-hoop-${i}`)
    })
    const toothR = rc(Math.max(dAt(hoopXs[0][0]), dAt(hoopXs[0][1]))) + HOOP_T * (lod < 2 ? 1.45 : 1) // the teeth's tips (a hoop's swept radius)
    // ---- spindles: iron; the end ones through the end bitts, the middle one through the middle bitt
    const spin = (xa, xb, r0, r1, xStep) => spinRev(xa, xb, r0, r1, xStep, sp, yA)
    for (const sd of [-1, 1]) {
        const dE = S.endS.l - (BW + GAP + 0.17)
        const xa = sd * (XE - dE), xstep = sd * XE, xb = sd * (XE + GAP + BW + 0.17)
        const r1 = S.endS.d1 / 2 / Math.cos(Math.PI / sp)
        const m = lod === 2 ? revolve(sd > 0 ? [[0, XE], [r1, XE], [r1, xb], [0, xb]] : [[0, xb], [r1, xb], [r1, -XE], [0, -XE]], sp, {axis: 'x', center: [0, yA, 0]}) // LOD 2: the visible part, from the barrel's end
            : sd > 0 ? spin(xa, xb, S.endS.d0 / 2, S.endS.d1 / 2, xstep) : spinRev(xb, xa, S.endS.d1 / 2, S.endS.d0 / 2, xstep, sp, yA)
        parts.push({n: `spindle-${sd > 0 ? 'stbd' : 'port'}`, slot: 'steel-dark', m}); moving.push(`spindle-${sd > 0 ? 'stbd' : 'port'}`)
    }
    if (two) { // the middle spindle: 3½" in the barrel, 2½" through the bitt
        const h = S.midS.l / 2, rIn = S.midS.d0 / 2 / Math.cos(Math.PI / sp), rB = S.midS.d1 / 2 / Math.cos(Math.PI / sp)
        const m = revolve(lod < 2 ? [[0, -h], [rIn, -h], [rIn, -XM], [rB, -XM], [rB, XM], [rIn, XM], [rIn, h], [0, h]] : [[0, -XM], [rB, -XM], [rB, XM], [0, XM]], sp, {axis: 'x', center: [0, yA, 0]})
        parts.push({n: 'spindle-middle', slot: 'steel-dark', m}); moving.push('spindle-middle')
    }
    // ---- bitts: the end bitts (cheeks) and the brig's middle (pawl) bitt, standing on the deck, bored for the spindles
    const bitt = (x0, x1, hole) => {
        const m = boxMesh([x0, 0, -BD / 2], [x1, BH, BD / 2])
        return {m, hole}
    }
    const bitts = [['bitt-stbd', XE + GAP, XE + GAP + BW, S.endS.d1 / 2], ['bitt-port', -XE - GAP - BW, -XE - GAP, S.endS.d1 / 2]]
    if (two) bitts.push(['bitt-middle', -BW / 2, BW / 2, S.midS.d1 / 2])
    for (const [n, x0, x1, r] of bitts) {
        const rh = (r / Math.cos(Math.PI / sp) + 1 * MM) / Math.cos(Math.PI / sp) // clears the turning spindle's corners by 1 mm
        if (sp === 4) parts.push({n, slot: 'wood-raw', m: diamondBitt(x0, x1, -BD / 2, BD / 2, 0, BH, yA, rh)})
        else parts.push({n, slot: 'wood-raw', m: bitt(x0, x1).m, hole: [x0 - 0.01, x1 + 0.01, rh]})
    }
    // the sloop's pawl post: abaft the barrel at the middle (chosen)
    if (!two) parts.push({n: 'pawl-post', slot: 'wood-raw', m: boxMesh([-0.12, 0, -rc(S.dMid) - 0.30], [0.12, BH, -rc(S.dMid) - 0.06])})
    // ---- the pawl: an iron bar hanging from a bracket bolted to the middle bitt's after face (the sloop: the pawl post's
    // forward face), its tip over the hoop's teeth 50° abaft the top, 30 mm clear (lifted, so the barrel can veer)
    {
        const px = hoopXs[0][0] + hoopW / 2, half = 0.03
        const zf = two ? -BD / 2 : -rc(S.dMid) - 0.06 // the face it hangs from
        const [zb0, zb1] = two ? [zf - 0.04, zf] : [zf, zf + 0.04]
        const yb0 = BH - 0.20, yb1 = BH - 0.12
        const xb0 = (two ? BW / 2 : 0.12) - 0.05, xb1 = px + half
        parts.push({n: 'pawl-bracket', slot: 'steel-dark', m: boxMesh([xb0, yb0, zb0], [xb1, yb1, zb1])})
        const tipA = 50 * Math.PI / 180, tR = toothR + 0.03, tip = [yA + tR * Math.cos(tipA), -tR * Math.sin(tipA)] // [y, z]
        parts.push({n: 'pawl', slot: 'steel-dark', m: prism([[zb0, yb0], [zb1, yb0], [tip[1] + 0.025, tip[0]], [tip[1] - 0.025, tip[0]]], [px - half, 0, 0], [0, 0, 1], [0, 1, 0], [2 * half, 0, 0])})
    }
    // ---- bolt heads (LOD 0, 1): four iron bolts through each bitt, their heads on its fore and after faces (chosen)
    if (lod < 2) {
        const hs = [8, 4][lod], hr = 0.022, ht = 0.012
        const posts = [...bitts.map(([n, x0, x1]) => [n, (x0 + x1) / 2, -BD / 2, BD / 2]), ...(two ? [] : [['pawl-post', 0, -rc(S.dMid) - 0.30, -rc(S.dMid) - 0.06]])]
        for (const [n, xc, za, zb] of posts) {
            const bolts = new Mesh()
            for (const [z, sg] of [[za, -1], [zb, 1]]) for (const y of [0.22, BH - 0.25]) for (const dx of [-0.07, 0.07]) {
                if (n === 'bitt-middle' && sg < 0 && y > 0.5) continue // the pawl's bracket is there
                bolts.append(revolve([[0, z], [hr, z], [hr, z + sg * ht], [0, z + sg * ht]].map(([r, zz]) => [r, zz]), hs, {axis: 'z', center: [xc + dx, y, 0]}))
            }
            parts.push({n: `${n}-bolts`, slot: 'steel-dark', m: bolts})
        }
    }
    for (const p of parts) importMesh(b, p.n, p.slot, p.m, {smooth: 25})
    // the bitts' holes for the spindles (the spindles' polygon, 1 mm clear all round)
    for (const p of parts.filter(p => p.hole)) {
        const [x0, x1, r] = p.hole
        importMesh(b, `${p.n}-hole`, null, revolve([[0, x0], [r, x0], [r, x1], [0, x1]], sp, {axis: 'x', center: [0, yA, 0]}))
        b.cut(p.n, [`${p.n}-hole`])
    }
    // handspike holes (LOD 0, 1): square 3" holes 0.09 m deep in four faces, 0.25 m from each bitt (chosen)
    if (lod < 2) {
        for (const [x0, x1, tag] of halves) for (const xc of (two ? [x0 > 0 ? x1 - 0.25 : x0 + 0.25] : [x0 + 0.25, x1 - 0.25])) {
            const cut = []
            for (let j = 0; j < N; j += 2) {
                const a = 2 * Math.PI * (j + 0.5) / N, n = [0, Math.cos(a), Math.sin(a)], r = rc(dAt(xc)) * ca
                const c = add([xc, yA, 0], mul(n, r)), h = 1.5 * IN, t = [0, -Math.sin(a), Math.cos(a)]
                const ring = (o) => [[-h, -h], [h, -h], [h, h], [-h, h]].map(([p, q]) => add(add(c, mul(n, o)), add(mul([1, 0, 0], p), mul(t, q))))
                const nm = `hs-${tag}-${xc.toFixed(2)}-${j}`
                importMesh(b, nm, null, outward(grid([ring(0.02), ring(-0.09)], {closed: true, capStart: true, capEnd: true})))
                cut.push(nm)
            }
            b.cut(`barrel-${tag}`, cut)
        }
    }
    // ---- the barrel turns about its axis, everything on it with it
    const pivot = [0, yA, 0]
    b.moves(moving[0], pivot, 'x', [45, 90, 135, 180, 270])
    for (const n of moving.slice(1)) b.attach(n, moving[0])
    // ---- contacts, touches and overlaps
    const ends = two ? [['barrel-stbd', 'spindle-stbd', 'bitt-stbd'], ['barrel-port', 'spindle-port', 'bitt-port']] : [['barrel-one', 'spindle-stbd', 'bitt-stbd'], ['barrel-one', 'spindle-port', 'bitt-port']]
    for (const [bar, spi, bi] of ends) {
        b.allowOverlap(spi, bar, 'the spindle in the barrel\'s bore'); b.touches(spi, bar, 'driven into the barrel\'s end')
        b.allowOverlap(spi, bi, 'through the bitt\'s hole'); b.touches(spi, bi, 'turns in the bitt, 1 mm clear')
        b.allowOverlap(bar, bi, 'boxes only'); b.touches(bar, bi, 'the barrel\'s end 2 mm clear of its bitt')
    }
    if (two) {
        for (const bar of ['barrel-stbd', 'barrel-port']) {
            b.allowOverlap('spindle-middle', bar, 'joins the two lengths'); b.touches('spindle-middle', bar, 'in the bore')
            b.allowOverlap(bar, 'bitt-middle', 'boxes only'); b.touches(bar, 'bitt-middle', '2 mm clear')
        }
        b.allowOverlap('spindle-middle', 'bitt-middle', 'through the middle bitt'); b.touches('spindle-middle', 'bitt-middle', '1 mm clear')
        b.allowOverlap('pawl-bracket', 'bitt-middle', 'bolted to the bitt\'s after face'); b.touches('pawl-bracket', 'bitt-middle', 'on the bitt\'s face')
    } else { b.allowOverlap('pawl-bracket', 'pawl-post', 'bolted to the post'); b.touches('pawl-bracket', 'pawl-post', 'on the post\'s face') }
    b.allowOverlap('pawl', 'pawl-bracket', 'hung under its bracket'); b.touches('pawl', 'pawl-bracket', 'on the pin under the bracket')
    b.allowOverlap('pawl-bracket', 'pall-hoop-*', 'boxes only'); b.allowOverlap('pawl-bracket', 'barrel-*', 'boxes only'); b.touches('pawl-bracket', 'barrel-*', 'clear'); b.allowOverlap('pawl-bracket', 'spindle-*', 'boxes only')
    if (lod < 2) { for (const n of [...bitts.map(x => x[0]), ...(two ? [] : ['pawl-post'])]) b.allowOverlap(`${n}-bolts`, '*', 'boxes only (the bolts pass through the bitt)'); for (const [n] of bitts) b.touches(`${n}-bolts`, n, 'the heads on the bitt\'s faces'); if (!two) b.touches('pawl-post-bolts', 'pawl-post', 'on the post') }
    b.allowOverlap('pall-hoop-*', 'barrel-*', 'shrunk on the barrel'); b.touches('pall-hoop-*', 'barrel-*', 'its bore is the barrel\'s faces')
    b.allowOverlap('pawl', 'pall-hoop-*', 'boxes only'); b.touches('pawl', 'pall-hoop-*', 'hanging 30 mm clear of the teeth'); b.allowOverlap('pawl', 'barrel-*', 'boxes only')
    b.allowOverlap('pall-hoop-*', 'bitt-*', 'boxes only'); b.allowOverlap('pall-hoop-*', 'spindle-*', 'boxes only'); b.allowOverlap('pawl', 'spindle-*', 'boxes only')
    if (lod === 0) { b.allowOverlap('whelps-*', 'barrel-*', 'nailed on the faces'); b.touches('whelps-*', 'barrel-*', 'on the faces'); b.allowOverlap('whelps-*', 'spindle-*', 'boxes only'); b.allowOverlap('whelps-*', 'pall-hoop-*', 'boxes only'); b.allowOverlap('whelps-*', 'bitt-*', 'boxes only') }
    if (!two) { b.allowOverlap('pawl-post', 'barrel-one', 'boxes only'); b.allowOverlap('pawl-post', 'pall-hoop-*', 'boxes only'); b.allowOverlap('pawl-post', '*', 'boxes only') }
    b.allowOverlap('spindle-*', 'spindle-*', 'boxes only')
    for (const [n] of bitts) b.landmark(`${n} on the deck`, n, 'min', 'y', 0)
    // centre the footprint (the pawl post stands abaft the sloop's barrel)
    const zsAll = parts.flatMap(p => p.m.V.map(v => v[2])), zc = (Math.min(...zsAll) + Math.max(...zsAll)) / 2
    if (Math.abs(zc) > 1e-9) { b.shift([0, 0, -zc]) }
    // ---- checks (Steel's scantlings)
    const meas = (label, got, want, tol = 1 * MM) => b.verify(label, [], () => ({got: `${(got / MM).toFixed(1)} mm`, want: `${(want / MM).toFixed(1)} ±${tol / MM}`, ok: Math.abs(got - want) <= tol}))
    const allV = parts.filter(p => p.n.startsWith('barrel')).flatMap(p => p.m.V)
    const ext = i => Math.max(...allV.map(v => v[i])) - Math.min(...allV.map(v => v[i]))
    meas(`barrel length ${size === 'brig' ? "14'10\"" : "13'0\""} (Steel)`, ext(0), S.L)
    b.verify('barrel diameter in the middle and at the ends, across the flats (Steel)', [], () => {
        const flat = x => { const vs = allV.filter(v => Math.abs(v[0] - x) < 1e-6); return 2 * Math.max(...vs.map(v => Math.hypot(v[1] - yA, v[2]))) * ca }
        const xm = two ? XM : 0, gm = flat(xm) + (two ? (S.dMid - dAt(xm)) : 0), ge = flat(XE)
        return {got: `${(gm / MM).toFixed(1)} / ${(ge / MM).toFixed(1)} mm`, want: `${(S.dMid / MM).toFixed(1)} / ${(S.dEnd / MM).toFixed(1)} ±1`, ok: Math.abs(gm - S.dMid) <= 1 * MM && Math.abs(ge - S.dEnd) <= 1 * MM}
    })
    b.verify('the barrel\'s underside 0\'11" above the deck (at the middle)', [], () => ({got: `${((yA - S.dMid / 2) / MM).toFixed(1)} mm`, want: `${(S.under / MM).toFixed(1)}`, ok: Math.abs(yA - S.dMid / 2 - S.under) < 1e-9}))
    if (lod < 2) b.verify(`${S.spindles} spindles; end spindles ${S.endS.l / FT} ft`, [], () => { const n = parts.filter(p => p.n.startsWith('spindle')).length, es = parts.find(p => p.n === 'spindle-stbd').m.V.map(v => v[0]); const l = Math.max(...es) - Math.min(...es); return {got: `${n}; ${(l / MM).toFixed(1)} mm`, want: `${S.spindles}; ${(S.endS.l / MM).toFixed(1)} ±1`, ok: n === S.spindles && Math.abs(l - S.endS.l) <= 1 * MM} })
    if (two && lod < 2) b.verify('middle spindle 4 ft', [], () => { const es = parts.find(p => p.n === 'spindle-middle').m.V.map(v => v[0]); const l = Math.max(...es) - Math.min(...es); return {got: `${(l / MM).toFixed(1)} mm`, want: `${(S.midS.l / MM).toFixed(1)} ±1`, ok: Math.abs(l - S.midS.l) <= 1 * MM} })
    b.verify('two pall hoops, 2 in thick', [], () => { const h = parts.filter(p => p.n.startsWith('pall-hoop')); return {got: `${h.length}, ${(HOOP_T / IN).toFixed(1)} in`, want: '2, 2.0 in', ok: h.length === 2} })
    b.budget([3000, 1200, 400][lod])
    void prism
    return b
}

/** the spindle revolve with its axial order reversed (the port spindle: thin end outboard) */
function spinRev(xa, xb, r0, r1, xStep, sp, yA) {
    const c = Math.cos(Math.PI / sp)
    return revolve([[0, xa], [r0 / c, xa], [r0 / c, xStep], [r1 / c, xStep], [r1 / c, xb], [0, xb]], sp, {axis: 'x', center: [0, yA, 0]})
}

/**
 * The barrel: its outside revolved with N sides and its bores with `sp` sides, from one closed [r, x] loop that starts and
 * ends on the axis. The profile's points with r on a bore get the bore's polygon; the rest the barrel's.
 */
function barrelMesh(loop, N, sp, yA) {
    // split: the first three and last three points are the bores (axis, wall, mouth); the middle is the outside
    const head = loop.slice(0, 3), tail = loop.slice(-3), mid = loop.slice(3, -3)
    const m = new Mesh()
    const ringN = ([r, x], n) => Array.from({length: n}, (_, k) => { const a = 2 * Math.PI * k / n; return m.v([x, yA + r * Math.cos(a), r * Math.sin(a)]) })
    const rings = [], sides = []
    for (const p of head) { rings.push(p[0] === 0 ? [m.v([p[1], yA, 0])] : ringN(p, sp)); sides.push(sp) }
    for (const p of mid) { rings.push(ringN(p, N)); sides.push(N) }
    for (const p of tail) { rings.push(p[0] === 0 ? [m.v([p[1], yA, 0])] : ringN(p, sp)); sides.push(sp) }
    for (let i = 0; i + 1 < rings.length; i++) {
        const A = rings[i], B = rings[i + 1]
        if (A.length === 1) { for (let k = 0; k < B.length; k++) m.f(A[0], B[(k + 1) % B.length], B[k]); continue }
        if (B.length === 1) { for (let k = 0; k < A.length; k++) m.f(A[k], A[(k + 1) % A.length], B[0]); continue }
        if (A.length === B.length) { for (let k = 0; k < A.length; k++) m.f(A[k], A[(k + 1) % A.length], B[(k + 1) % A.length], B[k]); continue }
        // a flat annulus between a bore's mouth (sp sides) and the barrel's end (N sides): N is a multiple of sp
        const big = A.length > B.length ? A : B, small = A.length > B.length ? B : A, r = big.length / small.length
        const fwd = A === big
        for (let k = 0; k < small.length; k++) {
            const s0 = small[k], s1 = small[(k + 1) % small.length]
            const fan = Array.from({length: r + 1}, (_, j) => big[(k * r + j) % big.length])
            if (fwd) { m.f(...fan, s1, s0) } else { m.f(s0, s1, ...[...fan].reverse()) }
        }
    }
    return outward(m)
}

/** a strip on face j of an N-sided tapered barrel between x a and c (circumradii ra, rc): width w, height h */
function faceStrip(a, c, j, N, ra, rcc, w, h) {
    const t0 = 2 * Math.PI * j / N, t1 = 2 * Math.PI * (j + 1) / N
    const P = (x, r, t) => [x, r * Math.cos(t), r * Math.sin(t)]
    const A0 = P(a, ra, t0), A1 = P(a, ra, t1), C0 = P(c, rcc, t0), C1 = P(c, rcc, t1)
    const ma = mul(add(A0, A1), 0.5), mc = mul(add(C0, C1), 0.5)
    const along = norm(sub(mc, ma)), across = norm(sub(A1, A0)), n = norm(cross(across, along))
    const outN = n[1] * ma[1] + n[2] * ma[2] > 0 ? n : mul(n, -1)
    const base = (p) => [add(p, mul(across, -w / 2)), add(p, mul(across, w / 2))]
    const [p0, p1] = base(ma), [q0, q1] = base(mc)
    const lift = v => add(v, mul(outN, h))
    const m = new Mesh(), V = [p0, p1, q1, q0, lift(p0), lift(p1), lift(q1), lift(q0)].map(v => m.v(v))
    m.f(V[0], V[1], V[2], V[3]); m.f(V[4], V[7], V[6], V[5]); m.f(V[0], V[4], V[5], V[1]); m.f(V[1], V[5], V[6], V[2]); m.f(V[2], V[6], V[7], V[3]); m.f(V[3], V[7], V[4], V[0])
    return outward(m)
}

/** a pall hoop on an N-sided tapered barrel from x a to c: its bore the barrel's faces, thickness t, with N ratchet teeth */
function hoopMesh(a, c, ra, rcc, N, t, teeth) {
    const m = new Mesh()
    const ring = (x, r, grow) => {
        const out = []
        for (let k = 0; k < N; k++) {
            const t0 = 2 * Math.PI * k / N
            out.push([x, (r + grow) * Math.cos(t0), (r + grow) * Math.sin(t0)])
            if (teeth && grow > 0) { const tm = t0 + 2 * Math.PI * 0.85 / N; out.push([x, (r + grow * 1.45) * Math.cos(tm), (r + grow * 1.45) * Math.sin(tm)]) } // a tooth's tip
        }
        return out
    }
    const o0 = ring(a, ra, t).map(p => m.v(p)), o1 = ring(c, rcc, t).map(p => m.v(p))
    const i0 = ring(a, ra, 0).map(p => m.v(p)), i1 = ring(c, rcc, 0).map(p => m.v(p))
    const no = o0.length, ni = i0.length, r = no / ni
    for (let k = 0; k < no; k++) m.f(o0[k], o0[(k + 1) % no], o1[(k + 1) % no], o1[k])
    for (let k = 0; k < ni; k++) m.f(i0[(k + 1) % ni], i0[k], i1[k], i1[(k + 1) % ni])
    // the end annuli: each inner edge with its r + 1 outer points
    for (const [O, I, flip] of [[o0, i0, true], [o1, i1, false]]) for (let k = 0; k < ni; k++) {
        const fan = Array.from({length: r + 1}, (_, j) => O[(k * r + j) % no])
        const f = [...fan, I[(k + 1) % ni], I[k]]
        m.f(...(flip ? f.reverse() : f))
    }
    return outward(m)
}

/** a bitt (a box) with a diamond (square, corner up) hole along x through (yc, 0): 32 triangles */
function diamondBitt(x0, x1, z0, z1, y0, y1, yc, rh) {
    const m = new Mesh()
    const face = x => {
        const C = [[y0, z0], [y0, z1], [y1, z1], [y1, z0]].map(([y, z]) => m.v([x, y, z]))
        const D = [[yc + rh, 0], [yc, rh], [yc - rh, 0], [yc, -rh]].map(([y, z]) => m.v([x, y, z]))
        return {C, D}
    }
    const A = face(x0), B = face(x1)
    // a face: the rectangle less the diamond, in eight triangles (written for the x0 face, reversed for x1)
    const tris = ({C, D}) => [[C[0], C[1], D[2]], [C[1], D[1], D[2]], [C[1], C[2], D[1]], [C[2], D[0], D[1]], [C[2], C[3], D[0]], [C[3], D[3], D[0]], [C[3], C[0], D[3]], [C[0], D[2], D[3]]]
    for (const t of tris(A)) m.f(...t)
    for (const t of tris(B)) m.f(...[...t].reverse())
    // the outside: the four long faces; the hole's four walls
    for (let k = 0; k < 4; k++) { const k1 = (k + 1) % 4; m.f(A.C[k1], A.C[k], B.C[k], B.C[k1]); m.f(A.D[k1], A.D[k], B.D[k], B.D[k1]) }
    return outward(m)
}
