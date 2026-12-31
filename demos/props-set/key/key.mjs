/**
 * key: an iron warded key (gameplay-set.spec.md 1.3), the key of the Met's padlock-with-key 53.216.7 (German,
 * 17th-18th c.): 0.139 m long (variant `large`: 0.161 m, Met 53.216.6; variant `brass`). An open oval bow, a turned
 * collar, a round solid shank, a flat bit with two ward slots cut in from its end (they let the lock's two ring wards
 * pass, padlock 1.4). Lying flat on its bit's side, origin under its centre; a `grip` socket in the bow.
 *
 * Built in the key's own frame (u along the shank from the bow's end, v the bit's direction, w its thickness), placed by
 * `params.mount`: 'lying' (default: u along +x, v along +z, w up) or 'lock' (u along -z into a lock, v down, w along x:
 * the padlock places it so, its bit pointing down the keyhole).
 */
import {MM} from '../lib.mjs'
import {Mesh, put, loft, ring} from '../gameplay-kit/kit.mjs'

export const meta = {id: 'key', label: 'Iron warded key', lods: [0, 1],
    variants: {large: {params: {length: 0.161}}, brass: {params: {metal: 'brass'}}}}

/** the key's sizes (spec 1.3: the bow, collar, shank, bit; chosen, to compare in the V&A photos) */
export function keySizes(L = 0.139) {
    const s = L / 0.139
    return {L, s, bowL: 0.040 * s, bowW: 0.032 * s, bowT: 0.007 * s, band: 0.0065 * s, collarR: 0.0055 * s, collarL: 0.006 * s, shankR: 0.004 * s,
        bitL: 0.015 * s, bitR: 0.018 * s, bitT: 0.003 * s, slots: [0.009 * s, 0.014 * s], slotW: 1.5 * MM, slotD: 0.008 * s, slotIn: 0.0035 * s}
}

export function build(b) {
    const lod = b.lod, k = keySizes(b.params.length ?? 0.139), slot = b.params.metal === 'brass' ? 'brass' : 'steel-dark'
    const mount = b.params.mount ?? 'lying', o = b.params.at ?? [0, 0, 0]
    // the key frame to the world: [u, v, w] -> [x, y, z]
    const toW = mount === 'lock' ? ([u, v, w]) => [o[0] + w, o[1] - v, o[2] - u] : ([u, v, w]) => [o[0] + u - k.L / 2, o[1] + k.collarR + w, o[2] + v - (k.bitR - k.bowW / 2) / 2]
    const N = [24, 12][lod], S = [10, 6][lod]
    // the bow: an oval ring (centre line an ellipse) with a rounded section, band 6.5 mm in the plane, 7 mm thick
    {
        const a = (k.bowL - k.band) / 2, c = (k.bowW - k.band) / 2, rings = []
        for (let i = 0; i < N; i++) {
            const t = 2 * Math.PI * i / N, p = [a + a * Math.cos(t), c * Math.sin(t)] // centre line, u from 0 at the bow's end
            const nrm = (() => { const nx = Math.cos(t) / a, ny = Math.sin(t) / c, l = Math.hypot(nx, ny); return [nx / l, ny / l] })()
            const sec = ring([0, 0, 0], [1, 0, 0], [0, 1, 0], k.band / 2, k.bowT / 2, S, 2.6)
            rings.push(sec.map(([x, y]) => toW([k.band / 2 + p[0] + nrm[0] * x, p[1] + nrm[1] * x, y])))
        }
        // a closed tube: the loft of the section rings round the bow, joined back to the first
        const m = loft([...rings, rings[0]], {cap0: false, cap1: false})
        // join the last ring to the first by index (the loft made a duplicate ring: weld it by reusing the first's ids)
        const n = rings[0].length, last = rings.length * n
        m.F = m.F.map(f => f.map(i => i >= last ? i - last : i)); m.V.length = last
        put(b, 'bow', slot, m, {smooth: 50})
    }
    // the collar (turned: a bead between two chamfers), forged onto the bow's end; the shank on the collar
    const turned = (name, prof) => {
        const rings = prof.map(([u, r]) => r <= 0 ? [toW([u, 0, 0])] : Array.from({length: N}, (_, j) => { const t = 2 * Math.PI * j / N; return toW([u, r * Math.cos(t), r * Math.sin(t)]) }))
        put(b, name, slot, loft(rings), {smooth: 40})
    }
    const uc0 = k.bowL - 0.002 * k.s, uc1 = uc0 + k.collarL
    turned('collar', [[uc0, 0], [uc0, k.collarR - 1 * MM], [uc0 + 1 * MM, k.collarR], [uc1 - 1 * MM, k.collarR], [uc1, k.collarR - 1 * MM], [uc1, 0]])
    turned('shank', [[uc1, 0], [uc1, k.shankR], [k.L - 0.5 * MM, k.shankR], [k.L, k.shankR - 0.5 * MM], [k.L, 0]])
    b.allowOverlap('collar', 'bow', 'forged together: the collar is welded onto the bow\'s end')
    b.touches('shank', 'collar', 'forged on: the shank starts at the collar\'s face')
    // the bit: a plate on the shank's end, from inside the shank out to 18 mm, 3 mm thick, its edges eased 0.5 mm
    const bu0 = k.L - k.bitL, bv0 = k.shankR - 1 * MM
    {
        const e = lod ? 0 : 0.5 * MM
        const sec = e ? [[bv0, -k.bitT / 2], [k.bitR - e, -k.bitT / 2], [k.bitR, -k.bitT / 2 + e], [k.bitR, k.bitT / 2 - e], [k.bitR - e, k.bitT / 2], [bv0, k.bitT / 2]] : [[bv0, -k.bitT / 2], [k.bitR, -k.bitT / 2], [k.bitR, k.bitT / 2], [bv0, k.bitT / 2]]
        put(b, 'bit', slot, loft([sec.map(([v, w]) => toW([bu0, v, w])), sec.map(([v, w]) => toW([k.L, v, w]))]), {smooth: 20})
    }
    b.allowOverlap('bit', 'shank', 'forged in one with the shank\'s end')
    // the ward slots: cut in from the bit's end, 1.5 mm wide, 8 mm deep (LOD 0; at LOD 1 the bit is plain: 1.5 mm is
    // under a pixel at 6 m)
    if (lod === 0) {
        const cut = k.slots.map((v, i) => {
            const n = `ward-cut-${i}`, P = [[k.L - k.slotD, v - k.slotW / 2, -k.bitT], [k.L + 2 * MM, v + k.slotW / 2, k.bitT]]
            const c = [0, 1].map(j => toW(P[j])), mn = c[0].map((x, q) => Math.min(x, c[1][q])), mx = c[0].map((x, q) => Math.max(x, c[1][q]))
            b.box(n, null, mn, mx)
            const W = [[k.L - k.slotD, v - k.slotW / 2, -k.bitT / 2], [k.L, v + k.slotW / 2, k.bitT / 2]].map(toW)
            b.opening(`ward slot ${i + 1} (1.5 mm wide, through the bit)`, 'bit', W[0].map((x, q) => Math.min(x, W[1][q])), W[0].map((x, q) => Math.max(x, W[1][q])), mount === 'lock' ? 'x' : 'y')
            return n
        })
        b.cut('bit', cut)
    }
    if (mount === 'lying') {
        b.landmark('length', 'shank', 'max', 'x', k.L / 2, 0.5 * MM)
        b.landmark('length (from the bow\'s end)', 'bow', 'min', 'x', -k.L / 2, 0.5 * MM)
        b.landmark('lies on its collar', 'collar', 'min', 'y', 0, 0.05 * MM)
        b.socket('grip', 'bow', toW([0.0025 * k.s, 0, 0]), {y: [0, 1, 0], z: [1, 0, 0]})
    }
    b.budget([2600, 900][lod])
    return b
}
