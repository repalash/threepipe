/**
 * bed: a platform bed with a slatted base, a mattress and pillows (interior-set.spec.md 1.13). Default 1600 x 2000
 * (EU); variants `single` (900), `double-140` (1400), `us-queen` (60 x 80 in), `us-king` (76 x 80 in). Side rails
 * 25 x 200 and head and foot rails, 20 mm clear of the mattress all round, standing on 60 mm foot legs and two head
 * posts that rise to the 1000 headboard; ledgers inside the side rails carry 28 slats (70 x 18), a centre rail on two
 * legs carries their middles. The mattress (200, crowned 12, tape-edge cords top and bottom: it rests on the bottom
 * cord) has its top seam at 500; pillows (500 x 800 EU, 20 x 26 in US) 40 at the corners, 120 at the middle, lie on it.
 * Origin: the floor at the centre of the footprint; the head at -z.
 */
import {MM, IN} from '../lib.mjs'
import {cushion, cushionCage, piping, topLimitMax} from '../interior/upholstery.mjs'
import {probe, finishProbes, restsOn} from '../castle/kit.mjs'

export const SIZES = {eu: [1.6, 2.0], single: [0.9, 2.0], 'double-140': [1.4, 2.0], 'us-queen': [60 * IN, 80 * IN], 'us-king': [76 * IN, 80 * IN]}
export const meta = {id: 'bed', label: 'Bed (double, slatted platform)', colors: {'fabric-b': '#ece7dc'},
    variants: {single: {params: {size: 'single'}}, 'double-140': {params: {size: 'double-140'}}, 'us-queen': {params: {size: 'us-queen'}}, 'us-king': {params: {size: 'us-king'}}}}

export function build(b) {
    const lod = b.lod, size = b.params.size ?? 'eu', [Wm, Lm] = SIZES[size], us = size.startsWith('us')
    const CL = 20 * MM, RT = 25 * MM, LEG = 60 * MM, P = 3 * MM
    const Wi = Wm + 2 * CL, Li = Lm + 2 * CL, W = Wi + 2 * RT, Lt = Lm + 2 * CL + 0.085
    const zP0 = -Lt / 2, zHi = zP0 + LEG, zFi = zHi + Li // the posts' back, the head rail's inner face, the foot rail's
    const yR0 = 0.18, yR1 = 0.38, yL = 0.282, yS = 0.3, yMb = yS + P, yMt = 0.5, HB = 1.0
    // head posts and foot legs; the rails between and on them
    for (const sx of [-1, 1]) {
        const s = sx > 0 ? 'r' : 'l', xo = sx * W / 2, xi = sx * (W / 2 - LEG)
        b.box(`post-${s}`, 'wood-finish', [Math.min(xo, xi), 0, zP0], [Math.max(xo, xi), HB, zP0 + LEG], {round: lod === 0 ? 2 * MM : 0})
        b.box(`leg-${s}`, 'wood-finish', [Math.min(xo, xi), 0, Lt / 2 - LEG], [Math.max(xo, xi), yR0, Lt / 2], {round: lod === 0 ? 2 * MM : 0})
        const ri = sx * Wi / 2
        b.box(`rail-${s}`, 'wood-finish', [Math.min(xo, ri), yR0, zHi], [Math.max(xo, ri), yR1, Lt / 2], {round: lod === 0 ? 2 * MM : 0})
        b.contact(`rail-${s}`, `leg-${s}`); b.contact(`rail-${s}`, `post-${s}`, 'z')
        b.box(`ledger-${s}`, 'wood-raw', [Math.min(ri, ri - sx * 0.03), yL - 0.04, zHi], [Math.max(ri, ri - sx * 0.03), yL, zFi])
        if (sx > 0) b.contact(`rail-${s}`, `ledger-${s}`, 'x'); else b.contact(`ledger-${s}`, `rail-${s}`, 'x')
    }
    b.box('rail-head', 'wood-finish', [-(W / 2 - LEG), yR0, zHi - RT], [W / 2 - LEG, yR1, zHi], {round: lod === 0 ? 2 * MM : 0})
    b.box('rail-foot', 'wood-finish', [-Wi / 2, yR0, zFi], [Wi / 2, yR1, zFi + RT], {round: lod === 0 ? 2 * MM : 0})
    b.contact('rail-head', 'post-l', 'x'); b.contact('post-r', 'rail-head', 'x'); b.contact('rail-foot', 'rail-l', 'x'); b.contact('rail-r', 'rail-foot', 'x')
    for (const s of ['l', 'r']) { b.contact(`ledger-${s}`, `post-${s}`, 'z'); b.contact('rail-foot', `ledger-${s}`, 'z') }
    b.box('headboard', 'wood-finish', [-(W / 2 - LEG), yR1, zHi - RT], [W / 2 - LEG, HB - 0.02, zHi], {round: lod === 0 ? 2 * MM : 0})
    b.contact('headboard', 'rail-head'); b.contact('headboard', 'post-l', 'x'); b.contact('post-r', 'headboard', 'x')
    // the centre rail on two legs
    b.box('centre-rail', 'wood-raw', [-0.02, yL - 0.042, zHi], [0.02, yL, zFi])
    b.contact('centre-rail', 'rail-head', 'z'); b.contact('rail-foot', 'centre-rail', 'z')
    for (const [k, f] of [0.25, 0.75].entries()) {
        const z = zHi + Li * f
        b.box(`centre-leg-${k}`, 'wood-raw', [-0.02, 0, z - 0.02], [0.02, yL - 0.042, z + 0.02])
        b.contact('centre-rail', `centre-leg-${k}`)
    }
    // slats across, on the ledgers and the centre rail (LOD 2: one deck, hidden under the mattress)
    const N = 28, pitch = Li / N, sw = 70 * MM
    const slats = []
    if (lod < 2) for (let k = 0; k < N; k++) {
        const z = zHi + pitch * (k + 0.5), n = `slat-${k}`
        b.box(n, 'wood-raw', [-Wi / 2, yL, z - sw / 2], [Wi / 2, yS, z + sw / 2])
        b.contact(n, 'ledger-l'); b.contact(n, 'ledger-r'); b.contact(n, 'centre-rail')
        b.contact(n, 'rail-l', 'x'); b.contact('rail-r', n, 'x')
        slats.push(n)
    } else {
        b.box('slats', 'wood-raw', [-Wi / 2, yL, zHi + pitch / 2 - sw / 2], [Wi / 2, yS, zFi - pitch / 2 + sw / 2])
        b.contact('slats', 'ledger-l'); b.contact('slats', 'ledger-r'); slats.push('slats')
    }
    const gap = pitch - sw // 28 slats over the inner length: even gaps
    if (lod < 2) { b.gapsOver(`slats evenly spaced: gaps ${(gap / MM).toFixed(1)} (> -0.2)`, slats, 'z', gap - 0.2 * MM); b.gapsUnder(`slats evenly spaced: gaps ${(gap / MM).toFixed(1)} (< +0.2)`, slats, 'z', gap + 0.2 * MM) }
    // corner brackets (LOD 0) on the rails' inner faces above the slats
    if (lod === 0) for (const sx of [-1, 1]) for (const [e, z0, z1] of [['h', zHi, zHi + 0.08], ['f', zFi - 0.08, zFi]]) {
        const n = `bracket-${sx > 0 ? 'r' : 'l'}${e}`, x = sx * Wi / 2
        b.box(n, 'steel-dark', [Math.min(x, x - sx * 3 * MM), 0.31, z0], [Math.max(x, x - sx * 3 * MM), 0.37, z1])
        if (sx > 0) b.contact(`rail-r`, n, 'x'); else b.contact(n, 'rail-l', 'x')
    } else b.dropSlot('steel-dark', 'the rail brackets are inside the rails, under the mattress\'s edge')
    // the mattress, resting on its bottom cord
    const levels = [2, 1, 0][lod], mz = zHi + CL + Lm / 2
    const mt = yMt - yMb
    const mo = {w: Wm, t: mt, d: Lm, crown: 12 * MM, crownBottom: 0, p: 6, r: 0.05, n: 6, c: [0, (yMb + yMt) / 2, mz]}
    const mc = cushion(b, 'mattress', 'fabric-b', mo, {levels})
    if (lod === 0) {
        piping(b, 'tape-top', 'fabric-b', 'mattress', mc.V, mc.seams[0])
        piping(b, 'tape-bottom', 'fabric-b', 'mattress', mc.V, mc.seams[1])
        b.contact('tape-bottom', slats[0]); b.touches('tape-bottom', 'centre-rail', 'over it')
        for (const n of slats) b.touches('tape-bottom', n, 'the mattress rests on its bottom cord')
    } else for (const n of slats.slice(0, 1)) b.contact('mattress', n, 'y', P + 0.1 * MM)
    b.gapsOver('mattress 20 clear of the side rails (> 19.9)', ['rail-l', 'mattress', 'rail-r'], 'x', 19.9 * MM)
    b.gapsUnder('mattress 20 clear of the side rails (< 20.1)', ['rail-l', 'mattress', 'rail-r'], 'x', 20.1 * MM)
    b.gapsOver('mattress 20 clear of the head and foot rails (> 19.9)', ['rail-head', 'mattress', 'rail-foot'], 'z', 19.9 * MM)
    b.gapsUnder('mattress 20 clear of the head and foot rails (< 20.1)', ['rail-head', 'mattress', 'rail-foot'], 'z', 20.1 * MM)
    b.landmark(`mattress ${(Wm / MM).toFixed(0)} wide`, 'mattress', 'size', 'x', Wm, 1 * MM)
    b.landmark(`mattress ${(Lm / MM).toFixed(0)} long`, 'mattress', 'size', 'z', Lm, 1 * MM)
    // pillows on the mattress: flat under, the loft on top, laid at the mattress's highest point
    const top = lod === 0 ? topLimitMax(mc) : lod === 1 ? topLimitMax(mc) : yMt + 12 * MM
    const [pw, pd] = us ? [26 * IN, 20 * IN] : [0.8, 0.5]
    const np = Wm >= 1.4 ? 2 : 1, pW = Math.min(pw, Wm / np)
    for (let k = 0; k < np; k++) {
        const n = `pillow-${k}`, px = np === 1 ? 0 : (k - 0.5) * pW
        cushion(b, n, 'fabric-b', {w: pW, t: 0.04, d: pd, crown: 0.08, crownBottom: 0, p: 2, r: 0.06, n: 3, c: [px, top + 0.02, zHi + CL + 0.05 + pd / 2]}, {levels})
        restsOn(b, n, 'mattress')
        b.touches(n, 'mattress', 'lies on it')
        if (lod === 0) b.touches(n, 'tape-top', 'near the mattress\'s top cord')
        if (k > 0) b.touches(n, `pillow-${k - 1}`, 'side by side')
    }
    // the 1.8 m figure lying on the mattress, its head 50 from the headboard: clear of everything but the pillows
    const yTop = top + 1 * MM
    probe(b, 'a 1.8 m figure lying on the mattress (1800 x 530 x 250), its head 50 from the headboard', [-0.265, yTop, zHi + 0.05], [0.265, yTop + 0.25, zHi + 1.85],
        {names: b.checks.closed.filter(n => !n.startsWith('pillow'))})
    finishProbes(b)
    b.envelope([W, HB, Lt])
    b.landmark('mattress top seam at 500 (crown +12)', 'mattress', 'max', 'y', yMt + 12 * MM, 2 * MM)
    b.landmark('rails\' top 120 under the mattress\'s top seam', 'rail-l', 'max', 'y', yMt - 0.12)
    b.landmark('headboard at 1000', 'post-l', 'max', 'y', HB)
    b.landmark('180 gap under the rails', 'rail-l', 'min', 'y', yR0)
    b.budget([22000, 6000, 2000][lod])
    return b
}
