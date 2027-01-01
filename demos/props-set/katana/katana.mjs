/**
 * katana: a katana with its hilt (koshirae without the scabbard) (gameplay-set.spec.md 2.3). The blade after the Met's
 * 36.25.1677 (14th c.): cutting edge 72.4 cm, sori 2.1 cm; the tang 18.2 cm (90.6 - 72.4); shinogi-zukuri: an edge
 * (ha), a wide ji to the ridge line (shinogi), a narrow shinogi-ji, a peaked back (iori-mune), and a chu-kissaki 32 mm
 * long whose faces meet the ji at the yokote. Width 31 -> 21 mm, thickness 7 -> 5 mm (chosen). The tsuba after the Met's
 * 38.25.7: Ø 76 mm, 5 mm, iron, a tang hole and two hitsu-ana. The tsuka 25 cm (chosen): a wooden core, ray skin
 * (same) 0.8 mm over it, two flat silk cords 10 mm wide wound against each other (the crossings on the faces, the
 * diamond windows between them showing the same), a menuki in a window each side, a fuchi collar and a kashira cap, a
 * bamboo peg (mekugi) through tsuka and tang.
 *
 * The blade is a loft of computed sections along a circular centre line (never a bent plank): the arc's radius and
 * length are solved so the edge's chord is 72.4 cm and the back stands 2.1 cm off its chord. The cords are ribbons
 * computed on the ray skin's own surface (an analytic frame, not a sweep along a helix: known bug), the over cord lifted
 * at each crossing onto the under one.
 *
 * Held item (meta.origin 'grip'): the grip socket in the upper hand under the tsuba, +y up the tsuka, +z towards the
 * edge; `support` the lower hand at the kashira, `tip`, `rest` (lying on the flat).
 */
import {MM} from '../lib.mjs'
import {Mesh, put, loft, loftClosed, offset, massBalance, rest, smooth01} from '../gameplay-kit/kit.mjs'

export const meta = {id: 'katana', label: 'Katana with its hilt', origin: 'grip', colors: {rope: '#1a1a1c', 'wood-raw': '#d8c9a8'}}

const RHO = {steel: 7.85, brass: 8.5, wood: 0.45, skin: 1.2, silk: 1.3, bamboo: 0.7}
const NAGASA = 0.724, SORI = 0.021, KISSAKI = 0.032, W0 = 0.031, W1 = 0.021, K0 = 7.0 * MM, K1 = 5.0 * MM

/** the blade: rings of its section along an arc of radius Rk and length S from the machi at (y0, z = 0) */
function bladeRings(Rk, S, y0, lod) {
    const nR = [56, 24, 8][lod], nK = [10, 5, 2][lod]
    const sY = S - KISSAKI
    const ss = [...Array.from({length: nR + 1}, (_, i) => sY * i / nR), ...Array.from({length: nK}, (_, i) => sY + KISSAKI * (i + 1) / (nK + 1))]
    if (!ss.includes(0.030)) ss.push(0.030) // the habaki's top (its sleeve follows the blade exactly between 0 and 30 mm)
    ss.sort((a, c) => a - c)
    const rings = ss.filter(s => !(s > 0 && s < 0.030)).map(s => {
        const ph = s / Rk, yS = y0 + Rk * Math.sin(ph), zS = -Rk * (1 - Math.cos(ph))
        const N = [Math.sin(ph), Math.cos(ph)] // in (y, z): towards the edge
        let ub, ue, th
        if (s <= sY) { const w = W0 + (W1 - W0) * s / sY; ub = -w / 2; ue = w / 2; th = K0 + (K1 - K0) * s / sY }
        else { const sg = (s - sY) / KISSAKI; ub = -W1 / 2 + 0.12 * W1 * sg ** 3; ue = ub + (W1 / 2 - ub) * Math.sqrt(Math.max(0, 1 - sg * sg)); th = K1 * (1 - sg) ** 0.75 } // the kissaki: the edge curves up (fukura) to the back
        const w = ue - ub, us = ue - 0.72 * w, mw = 0.16 * w
        // the half section (x >= 0) from the edge to the back: edge flat 0.3 mm, the ji (with niku), shinogi,
        // shinogi-ji, mune shoulder, mune peak
        const nJ = lod === 2 ? 1 : lod === 1 ? 2 : 3
        const half = [[ue, 0.15 * MM]]
        for (let j = 1; j <= nJ; j++) { const a = j / (nJ + 1); half.push([ue - a * (ue - us), Math.max(0.15 * MM, th / 2 * a ** 0.8)]) }
        half.push([us, th / 2])
        if (lod < 2) half.push([us - 0.5 * (us - (ub + mw)), th / 2 * 0.86])
        half.push([ub + mw, th / 2 * 0.62])
        const top = half.map(([u, x]) => [u, Math.max(x, 0.15 * MM)])
        const sec = [...top, [ub, 0], ...[...top].reverse().map(([u, x]) => [u, -x])]
        return sec.map(([u, x]) => [x, yS + u * N[0], zS + u * N[1]])
    })
    const ph = S / Rk, ub = -W1 / 2 + 0.12 * W1
    const tip = [0, y0 + Rk * Math.sin(ph) + ub * Math.sin(ph), -Rk * (1 - Math.cos(ph)) + ub * Math.cos(ph)]
    return {rings, tip, ss}
}

/** the edge's chord (machi to tip) and the back's sori, from the rings */
function measure(Rk, S) {
    const {rings, tip} = bladeRings(Rk, S, 0, 1)
    const haMachi = rings[0][0], muneMachi = rings[0].find(p => Math.abs(p[0]) < 1e-12)
    const chord = Math.hypot(tip[1] - haMachi[1], tip[2] - haMachi[2])
    const d = [tip[1] - muneMachi[1], tip[2] - muneMachi[2]], L = Math.hypot(...d)
    const sori = Math.max(...rings.map(r => { const p = r.find(q => Math.abs(q[0]) < 1e-12); return Math.abs(((p[1] - muneMachi[1]) * d[1] - (p[2] - muneMachi[2]) * d[0]) / L) }))
    return {chord, sori}
}

export function build(b) {
    const lod = b.lod, steel = 'steel-polished', iron = 'iron'
    // the stack along y (from the grip up): fuchi, seppa, tsuba, seppa, habaki; the machi at the habaki's foot
    const yF1 = 0.045, SP = 1.5 * MM, yT0 = yF1 + SP, yT1 = yT0 + 5 * MM, ym = yT1 + SP
    const yF0 = yF1 - 0.012, yK1 = yF1 - 0.250 + 0.012, yK0 = yF1 - 0.250, yN0 = ym - 0.182
    // solve the arc (radius, length) for the edge's chord and the back's sori
    let Rk = 3.0, S = 0.735
    for (let it = 0; it < 40; it++) { const m = measure(Rk, S); S += (NAGASA - m.chord) * 0.9; Rk *= (m.sori / SORI) ** 0.9 }
    const {rings, tip} = bladeRings(Rk, S, ym, lod)
    put(b, 'blade', steel, loft([...rings, [tip]]), {smooth: 22})
    // the tang (nakago): 28 -> 20 mm (z), 6.5 -> 5 mm (x), straight, from the machi down 182 mm; its peg hole
    const nk = loft([[ym, 14, 3.25], [yN0 + 6 * MM, 10, 2.5], [yN0, 7, 2.5]].map(([y, hw, ht]) => [[ht * MM, y, hw * MM], [-ht * MM, y, hw * MM], [-ht * MM, y, -hw * MM], [ht * MM, y, -hw * MM]]))
    put(b, 'nakago', steel, nk, {smooth: 20})
    b.touches('nakago', 'blade', 'one forging: the tang below the machi')
    const yPeg = ym - 0.090, PEG = 2.25 * MM
    b.cyl('peg-hole', null, [-6 * MM, yPeg, 0], PEG, 12 * MM, {axis: 'x', segments: [12, 8, 6][lod]}); b.cut('nakago', ['peg-hole'])
    // the habaki: a brass sleeve on the blade's first 30 mm, 3 mm thick at its foot, 2 mm at its top (a wedge)
    {
        const r0 = rings[0], r1 = rings[1]
        const off = (r, d) => { const s2 = r.map(p => [p[2] - r[0][2] * 0, p[0]]); const o = offset(s2, d); return o.map(([z, x], i) => [x, r[i][1], z]) }
        const hb = loftClosed([off(r0, 3 * MM), off(r1, 2 * MM), r1, r0].map((r, i) => r.map(p => [...p])))
        put(b, 'habaki', 'brass', hb, {smooth: 30})
        b.touches('habaki', 'blade', 'slid onto the blade\'s base')
    }
    // the seppa, the tsuba, the fuchi: plates round the tang, each cut by a copy of it
    const oval = (a, c, y0, y1, n) => loft([y0, y1].map(y => Array.from({length: n}, (_, j) => { const t = 2 * Math.PI * j / n; return [c * Math.sin(t), y, a * Math.cos(t)] })))
    const nO = [32, 16, 12][lod]
    put(b, 'seppa-1', 'brass', oval(0.0195, 0.010, yT1, ym, nO), {smooth: 30})
    put(b, 'tsuba', iron, oval(0.038, 0.038, yT0, yT1, [48, 24, 16][lod]), {smooth: 30})
    put(b, 'seppa-2', 'brass', oval(0.0195, 0.010, yF1, yT0, nO), {smooth: 30})
    put(b, 'fuchi', iron, oval(0.0165, 0.0130, yF0, yF1, nO), {smooth: 30})
    // the hitsu-ana: two half-moon holes either side of the tang's hole (chosen 8 x 15 mm)
    if (lod < 2) for (const s of [-1, 1]) {
        const hm = []
        for (let j = 0; j <= 8; j++) { const t = Math.PI * j / 8; hm.push([s * (0.012 + 0.008 * Math.sin(t)), 0.0075 * Math.cos(t)]) }
        put(b, `hitsu-${s > 0 ? 'r' : 'l'}`, null, loft([yT0 - 2 * MM, yT1 + 2 * MM].map(y => hm.map(([x, z]) => [x, y, z]))))
        b.cut('tsuba', [`hitsu-${s > 0 ? 'r' : 'l'}`])
    }
    for (const p of ['seppa-1', 'tsuba', 'seppa-2', 'fuchi']) { b.run({op: 'duplicate', object: 'nakago', name: `nk-cut-${p}`}); b.cut(p, [`nk-cut-${p}`]); b.touches('nakago', p, 'through it') }
    b.touches('seppa-1', 'tsuba', 'stacked'); b.touches('seppa-2', 'tsuba', 'stacked'); b.touches('fuchi', 'seppa-2', 'stacked'); b.touches('habaki', 'seppa-1', 'stacked')
    b.allowOverlap('habaki', 'nakago', 'boxes only'); b.allowOverlap('seppa-1', 'blade', 'boxes only'); b.allowOverlap('tsuba', 'blade', 'boxes only')
    // the tsuka: a wooden core (oval, swelling a little), the ray skin 0.8 mm over it, the cords over that
    const gl = yF0 - yK1, nG = [24, 14, 8][lod]
    const coreAx = y => { const s = (y - yK1) / gl, k = 1 + 0.035 * Math.sin(Math.PI * s) + 0.02 * s; return [(16 - 0.8 - 1.0) * MM * k, (12.5 - 0.8 - 1.0) * MM * k] }
    const SKIN = 0.8 * MM
    const nY = [30, 14, 6][lod], ys = Array.from({length: nY + 1}, (_, i) => yK1 + gl * i / nY)
    const ell = (y, a, c) => Array.from({length: nG}, (_, j) => { const t = 2 * Math.PI * j / nG; return [c * Math.sin(t), y, a * Math.cos(t)] })
    put(b, 'tsuka-core', 'wood-raw', loft(ys.map(y => ell(y, ...coreAx(y)))), {smooth: 40})
    const skinIn = ys.map(y => ell(y, ...coreAx(y))), skinOut = ys.map(y => { const [a, c] = coreAx(y); return ell(y, a + SKIN, c + SKIN) })
    put(b, 'same', 'ivory', loftClosed([...skinOut, ...[...skinIn].reverse()]), {smooth: 40})
    b.touches('same', 'tsuka-core', 'glued round the core'); b.touches('same', 'fuchi', 'up to the fuchi'); b.touches('tsuka-core', 'fuchi', 'in the fuchi')
    b.run({op: 'duplicate', object: 'nakago', name: 'nk-cut-core'}); b.cut('tsuka-core', ['nk-cut-core'])
    b.touches('nakago', 'tsuka-core', 'in its channel')
    // the cords (ito): two ribbons 10 mm wide, 1 mm thick, wound against each other 9 turns down the tsuka; they cross
    // on the faces (+x and -x) at every half turn; A lies over B on the +x face, B over A on the -x face
    const TURNS = 9, ITO = 10 * MM, IT = 1.0 * MM, yI1 = yF0 - 5.5 * MM, yI0 = yK1 + 5.5 * MM, P = (yI1 - yI0) / TURNS // (the cords' cut ends clear the fuchi and the kashira)
    const surf = (t, y, h) => { const [a, c] = coreAx(y), A = a + SKIN + h, C = c + SKIN + h; return [C * Math.sin(t), y, A * Math.cos(t)] }
    // (the cords stand off the skin by more than their facets' sagitta on the oval's tightest curve)
    const across = [4, 3, 2][lod], lift0 = [0.35, 0.8, 1.6][lod] * MM, perTurn = [24, 12, 8][lod]
    // the over cord's lift: the under cord's thickness plus the sagitta of both cords' facets (across and along, on the
    // oval's tightest curve, radius 9.8 mm)
    const sag = d => d * d / (8 * 9.8 * MM), overSag = 2 * (sag(ITO / (across - 1)) + sag(2 * Math.PI * 14 * MM / perTurn))
    const ribbon = (sgn, overAt) => {
        const n = Math.round(TURNS * perTurn), rs = []
        for (let i = 0; i <= n; i++) {
            const s = TURNS * i / n, t = Math.PI / 2 + sgn * 2 * Math.PI * s, y = yI1 - P * s
            const [a, c] = coreAx(y), rho = Math.sqrt(((a + c) / 2 + SKIN) ** 2) // the local radius (mean), for the frame
            const tl = Math.hypot(2 * Math.PI * rho, P), nA = P / tl, nY2 = sgn * 2 * Math.PI * rho / tl // across the path, on the surface
            // the lift: the over cord rises 1 mm onto the under one at its crossings (a smooth bump either side)
            const dth = Math.atan2(Math.sin(t - overAt), Math.cos(t - overAt))
            const lift = (IT + overSag) * (1 - smooth01(1.50, 1.85, Math.abs(dth))) // the over cord stays up over its whole crossing: the cords cross at about 32°, so they overlap for ±19 mm along it
            const ring = []
            for (let k = 0; k < across; k++) { const e = -ITO / 2 + ITO * k / (across - 1); ring.push(surf(t + e * nA / rho, y + e * nY2, lift0 + lift)) }
            for (let k = across - 1; k >= 0; k--) { const e = -ITO / 2 + ITO * k / (across - 1); ring.push(surf(t + e * nA / rho, y + e * nY2, lift0 + lift + IT)) }
            rs.push(ring)
        }
        return loft(rs)
    }
    put(b, 'ito-a', 'rope', ribbon(1, Math.PI / 2), {smooth: 40})
    put(b, 'ito-b', 'rope', ribbon(-1, -Math.PI / 2), {smooth: 40})
    b.touches('ito-a', 'ito-b', 'crossing: the over cord on the under one'); b.touches('ito-a', 'same', 'wound on the skin'); b.touches('ito-b', 'same', 'wound on the skin')
    for (const i of ['ito-a', 'ito-b']) { b.allowOverlap(i, 'tsuka-core', 'boxes only'); b.allowOverlap(i, 'nakago', 'boxes only'); b.allowOverlap(i, 'fuchi', 'boxes only: wound up to it') }
    // the kashira: an iron cap on the tsuka's end
    {
        const [a, c] = coreAx(yK1), A = a + SKIN + 1.2 * MM, C = c + SKIN + 1.2 * MM
        const prof = [[1, yK1], [1, yK0 + 4 * MM], [0.92, yK0 + 1.5 * MM], [0.75, yK0], [0, yK0]]
        put(b, 'kashira', iron, loft(prof.map(([k, y]) => k === 0 ? [[0, y, 0]] : ell(y, A * k, C * k)).reverse()), {smooth: 40})
        b.touches('kashira', 'tsuka-core', 'capping the core'); b.touches('kashira', 'same', 'capping the skin')
        for (const i of ['ito-a', 'ito-b']) b.allowOverlap(i, 'kashira', 'boxes only: wound down to it (laced through it)')
    }
    // the peg (mekugi): bamboo, through the core, the skin and the tang's hole
    {
        const [a, c] = coreAx(yPeg)
        b.cyl('mekugi', 'wood-raw', [-(c + SKIN) * 0.999, yPeg, 0], PEG, 2 * (c + SKIN) * 0.999, {axis: 'x', segments: [12, 8, 6][lod]})
        for (const p of ['tsuka-core', 'same']) { b.run({op: 'duplicate', object: 'mekugi', name: `peg-cut-${p}`}); b.cut(p, [`peg-cut-${p}`]); b.touches('mekugi', p, 'through its hole') }
        b.touches('mekugi', 'nakago', 'through the mekugi-ana')
        for (const i of ['ito-a', 'ito-b']) b.allowOverlap(i, 'mekugi', 'boxes only: the cords pass over the peg\'s ends')
        void a
    }
    // the ray skin's nodules (LOD 0): small domes (Ø 1.4, 0.25 mm proud) 3.2 mm apart (staggered) where the windows leave it bare
    if (lod === 0) {
        const m = new Mesh(), rho = ((coreAx(0)[0] + coreAx(0)[1]) / 2 + SKIN)
        const onRibbon = (t, y, sgn) => { // the distance from (t, y) to a cord's centre line, unrolled (arc, y), over its wraps
            const dir = [sgn * 2 * Math.PI * rho, -P], L = Math.hypot(...dir)
            let best = Infinity
            for (let k = -2; k <= 11; k++) { const s0 = k, a0 = rho * (Math.PI / 2 + sgn * 2 * Math.PI * s0), y0 = yI1 - P * s0
                for (const wrap of [-1, 0, 1]) { const dx = rho * t + wrap * 2 * Math.PI * rho - a0, dy = y - y0; best = Math.min(best, Math.abs(dx * dir[1] - dy * dir[0]) / L) } }
            return best
        }
        let n = 0
        for (let y = yI0 + 3 * MM; y <= yI1 - 3 * MM; y += 3.2 * MM) for (let t = (Math.round(y / (3.2 * MM)) % 2) * 1.6 * MM / rho; t < 2 * Math.PI; t += 3.2 * MM / rho) {
            if (Math.min(onRibbon(t, y, 1), onRibbon(t, y, -1)) < ITO / 2 + 0.8 * MM) continue
            const base = [0, 1, 2].map(k => { const a = 2 * Math.PI * k / 3; return m.v(surf(t + 0.7 * MM * Math.cos(a) / rho, y + 0.7 * MM * Math.sin(a), -0.15 * MM)) }), top = m.v(surf(t, y, 0.25 * MM))
            m.f(base[2], base[1], base[0]).f(base[0], base[1], top).f(base[1], base[2], top).f(base[2], base[0], top); n++
        }
        if (n) {
            put(b, 'same-nodules', 'ivory', m, {smooth: 60})
            b.allowOverlap('same-nodules', 'same', 'the skin\'s own nodules (their feet 0.15 mm into it)')
            for (const i of ['ito-a', 'ito-b']) b.touches('same-nodules', i, 'in the windows, under the cords\' lift')
            for (const i of ['tsuka-core', 'nakago', 'mekugi', 'menuki-0', 'menuki-1', 'kashira', 'fuchi']) b.allowOverlap('same-nodules', i, 'boxes only')
        }
    }
    // the menuki (LOD 0): a small brass ornament in a window each side (chosen 18 x 7 mm, 2.2 mm proud)
    if (lod === 0) for (const [k, s, t] of [[0, 4.5, Math.PI / 2], [1, 5.0, -Math.PI / 2]]) {
        const y = yI1 - P * s, m = new Mesh(), ids = []
        const pts = Array.from({length: 10}, (_, j) => { const a = 2 * Math.PI * j / 10; return [0.009 * Math.cos(a), 0.0035 * Math.sin(a)] })
        for (const h of [-0.3 * MM, 1.4 * MM]) ids.push(pts.map(([u, v]) => m.v(surf(t + v / 0.013, y + u, h * (h > 0 ? 1 - 0.3 * 0 : 1)))))
        const apex = m.v(surf(t, y, 2.2 * MM))
        const L = loft([ids[0].map(i => m.V[i]), ids[1].map(i => m.V[i].map((q, qi) => q)), [m.V[apex]]])
        put(b, `menuki-${k}`, 'brass', L, {smooth: 40})
        b.allowOverlap(`menuki-${k}`, 'same', 'set into the skin (0.3 mm)')
        for (const i of ['ito-a', 'ito-b', 'tsuka-core', 'nakago']) b.allowOverlap(`menuki-${k}`, i, 'boxes only: in a window between the cords')
    }
    b.allowOverlap('blade', 'habaki', 'boxes only'); b.allowOverlap('same', 'nakago', 'boxes only')
    // sockets
    b.socket('grip', 'nakago', [0, 0, 0])
    b.socket('support', 'tsuka-core', [0, yK1 + 0.045, 0])
    b.socket('tip', 'blade', [tip[0], tip[1] - 6 * MM * Math.cos(S / Rk), tip[2] + 6 * MM * Math.sin(S / Rk)])
    rest(b, [-0.038, (yK0 + tip[1]) / 2, 0], [1, 0, 0], [0, 1, 0])
    // checks: the edge's chord and the back's sori from the blade's vertices; the tsuba; the tsuka; the cords' windows
    b.verify('the cutting edge (machi to tip) and the sori', [{op: 'inspect', object: 'blade', detail: true, limit: 1000000}], r => {
        const V = r[0]?.data?.vertices ?? [], y0 = Math.min(...V.map(v => v[1]))
        const ring0 = V.filter(v => v[1] < y0 + 0.02 * MM + 0.5 * MM && Math.abs(v[1] - ym) < 0.6 * MM)
        const ha = ring0.reduce((m, v) => v[2] > m[2] ? v : m, ring0[0]), mune = ring0.reduce((m, v) => v[2] < m[2] ? v : m, ring0[0])
        const tp = V.reduce((m, v) => Math.hypot(v[1] - ha[1], v[2] - ha[2]) > Math.hypot(m[1] - ha[1], m[2] - ha[2]) ? v : m, V[0])
        const chord = Math.hypot(tp[1] - ha[1], tp[2] - ha[2])
        const d = [tp[1] - mune[1], tp[2] - mune[2]], L = Math.hypot(...d)
        const back = V.filter(v => Math.abs(v[0]) < 0.006 * MM)
        const sori = Math.max(...back.map(p => Math.abs(((p[1] - mune[1]) * d[1] - (p[2] - mune[2]) * d[0]) / L)))
        return [{label: 'cutting edge (chord)', got: `${(chord / MM).toFixed(1)} mm`, want: '724.0 ±2', ok: Math.abs(chord - NAGASA) <= 2 * MM},
            {label: 'sori (the back from its chord)', got: `${(sori / MM).toFixed(2)} mm`, want: '21.0 ±1', ok: Math.abs(sori - SORI) <= 1 * MM}]
    })
    b.landmark('tsuba Ø 76 mm', 'tsuba', 'size', 'z', 0.076, 0.5 * MM)
    b.landmark('tsuba 5 mm thick', 'tsuba', 'size', 'y', 5 * MM, 0.05 * MM)
    b.verify('tsuka 250 mm (kashira to the fuchi\'s top)', [{op: 'measure', mode: 'bounds', object: ['kashira', 'fuchi']}], r => {
        const B = Object.fromEntries((r[0]?.data ?? []).map(x => [x.name, x])), L = B.fuchi.max[1] - B.kashira.min[1]
        return {got: `${(L / MM).toFixed(2)} mm`, want: '250.00 ±0.5', ok: Math.abs(L - 0.25) <= 0.5 * MM}
    })
    b.landmark('the tang 182 mm (machi to its end)', 'nakago', 'size', 'y', 0.182, 0.5 * MM)
    // the windows: a probe line down each face just over the skin, where the cords leave it bare between crossings
    for (const [face, x] of [['+x', 1], ['-x', -1]]) {
        const y = (yI0 + yI1) / 2, c = coreAx(y)[1] + SKIN
        b.verify(`9 diamond windows on the ${face} face`, [
            {op: 'primitive', type: 'cube', name: `__win${x}`, width: lift0 + IT - 0.1 * MM, height: yI1 - yI0, depth: 1.0 * MM, position: [x * (c + (lift0 + IT - 0.1 * MM) / 2), y, 0]},
            {op: 'duplicate', object: 'ito-a', name: `__wa${x}`}, {op: 'boolean', object: `__wa${x}`, with: 'ito-b', operation: 'UNION', cutters: 'keep'},
            {op: 'boolean', object: `__win${x}`, with: `__wa${x}`, operation: 'INTERSECT'},
            {op: 'measure', mode: 'topology', object: `__win${x}`}, {op: 'delete', object: `__win${x}`}], rr => {
            const comps = rr[4]?.data?.[0]?.components ?? 0
            return {got: `${comps} crossings, ${comps - 1} windows between them`, want: x > 0 ? '10 crossings, 9 windows' : '9 crossings, 8 windows and a half window at each end', ok: x > 0 ? comps === 10 : comps === 9}
        })
    }
    const dens = {blade: RHO.steel, nakago: RHO.steel, habaki: RHO.brass, 'seppa-1': RHO.brass, tsuba: RHO.steel, 'seppa-2': RHO.brass, fuchi: RHO.steel,
        'tsuka-core': RHO.wood, same: RHO.skin, 'ito-a': RHO.silk, 'ito-b': RHO.silk, kashira: RHO.steel, mekugi: RHO.bamboo}
    massBalance(b, 'mass and balance (reported)', dens, {axis: 'y', lo: yK0 - 1 * MM, hi: tip[1] + 1 * MM, n: 40, ref: yT1, mass: null, band: null})
    b.budget([22000, 6500, 3000][lod])
    return b
}
