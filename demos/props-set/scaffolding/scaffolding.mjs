/**
 * scaffolding: one bay of frame scaffold, one lift high with a guardrail lift (street-set.spec.md 1.7). Two walk-
 * through frames (5 ft x 6 ft 4 in) 7 ft apart on base plates, crossed braces on lock pins on both sides, a deck of
 * hook-on steel planks on the top bearers, guardrail posts on the leg tops with top and mid rails on both sides.
 * Bays tile along x sharing a frame: the next bay's first frame (a-*) is this bay's last frame (b-*).
 */
import {MM, IN} from '../lib.mjs'

const BAY = 7 * 12 * IN, FW = 5 * 12 * IN, FH = (6 * 12 + 4) * IN, RAIL = 42 * IN // OSHA 1926.451(g)(4): 38 to 45 in
// (chosen) below: common frame scaffold tube sizes and parts
const LEG = 1.625 / 2 * IN, INNER = 1 / 2 * IN, BRACE = 7 / 8 / 2 * IN, PLATE = [0.15, 6 * MM]
const PINS = [0.35, 1.75], MID = 1.50, KNEE = [1.15, 0.45], VERT = 0.25
const PLANK = {n: 6, w: 9 * IN, gap: 10 * MM, d: 2 * IN, hook: 3 * MM}

export const meta = {id: 'scaffolding', label: 'Scaffold bay (frame scaffold)', colors: {'steel-paint': '#2f6db3', 'paint-red': '#d23a2a'}}

export function build(b) {
    const lod = b.lod, seg = [12, 8][lod] ?? 4, sseg = [8, 4][lod] ?? 4
    const zl = FW / 2 - LEG, y0 = PLATE[1], ytop = y0 + FH
    const yd = ytop + PLANK.hook, POST_TOP = yd + RAIL + LEG + 40 * MM
    const tube = (n, slot, a, c, r, s) => { // a straight tube from a to c (an axis-aligned one as a cylinder, or a box at LOD 2)
        const d = [0, 1, 2].map(i => c[i] - a[i]), ax = d.findIndex((v, i) => Math.abs(v) > 0 && d.every((w, j) => j === i || Math.abs(w) < 1e-9))
        if (ax >= 0 && lod === 2) {
            const lo = a.map((v, i) => i === ax ? Math.min(v, c[i]) : v - r), hi = a.map((v, i) => i === ax ? Math.max(v, c[i]) : v + r)
            return b.box(n, slot, lo, hi)
        }
        if (ax >= 0) return b.cyl(n, slot, a.map((v, i) => i === ax ? Math.min(v, c[i]) : v), r, Math.abs(d[ax]), {axis: 'xyz'[ax], segments: s})
        b.run({op: 'sweep', name: n, path: [a, c], radius: r, steps: s, capEnds: true}); return b.add(n, slot)
    }
    const frame = (p, xf) => {
        for (const [k, s] of [[0, -1], [1, 1]]) {
            const z = s * zl
            { b.box(`${p}-plate-${k}`, 'steel-galv', [xf - PLATE[0] / 2, 0, z - PLATE[0] / 2], [xf + PLATE[0] / 2, y0, z + PLATE[0] / 2]); b.contact(`${p}-leg-${k}`, `${p}-plate-${k}`) }
            tube(`${p}-leg-${k}`, 'steel-paint', [xf, y0, z], [xf, ytop, z], LEG, seg)
            tube(`${p}-post-${k}`, 'steel-paint', [xf, ytop, z], [xf, POST_TOP, z], LEG, seg)
            b.contact(`${p}-post-${k}`, `${p}-leg-${k}`)
            if (lod === 0) for (const [j, y] of PINS.entries()) {
                b.cyl(`${p}-pin-${k}-${j}`, 'steel-galv', [xf, y0 + y, s > 0 ? z : z - 0.06], 6 * MM, 0.06, {axis: 'z', segments: 6})
                b.allowOverlap(`${p}-pin-${k}-${j}`, `${p}-leg-${k}`, 'welded to the leg')
            }
            if (lod < 2) {
                tube(`${p}-knee-${k}`, 'steel-paint', [xf, y0 + KNEE[0], z], [xf, y0 + MID, s * KNEE[1]], INNER, sseg)
                tube(`${p}-vert-${k}`, 'steel-paint', [xf, y0 + MID, s * VERT], [xf, ytop - LEG, s * VERT], INNER, sseg)
                for (const q of ['leg', 'mid']) b.allowOverlap(`${p}-knee-${k}`, `${p}-${q}${q === 'leg' ? '-' + k : ''}`, 'welded')
                for (const q of ['mid', 'top']) b.allowOverlap(`${p}-vert-${k}`, `${p}-${q}`, 'welded')
            }
        }
        for (const [n, y] of [['top', ytop - LEG], ['mid', y0 + MID]]) {
            tube(`${p}-${n}`, 'steel-paint', [xf, y, -zl], [xf, y, zl], LEG, seg)
            for (const k of [0, 1]) b.allowOverlap(`${p}-${n}`, `${p}-leg-${k}`, 'welded')
        }
    }
    const xa = -BAY / 2, xb = BAY / 2
    frame('a', xa); frame('b', xb)
    // cross braces: on each side two diagonals in two layers outside the legs, crossing (touching) at the middle
    for (const [k, s] of [[0, -1], [1, 1]]) {
        const z1 = s * (zl + LEG + BRACE), z2 = s * (zl + LEG + 3 * BRACE)
        tube(`brace-${k}-0`, 'steel-galv', [xa, y0 + PINS[0], z1], [xb, y0 + PINS[1], z1], BRACE, sseg)
        tube(`brace-${k}-1`, 'steel-galv', [xa, y0 + PINS[1], z2], [xb, y0 + PINS[0], z2], BRACE, sseg)
        b.touches(`brace-${k}-0`, `brace-${k}-1`, 'cross at the middle (a bolt)')
        if (lod === 0) { // each brace end has an eye on its lock pin: the pin's own size, so the next bay's braces share the pins
            for (const [j, ends] of [[0, [[xa, PINS[0]], [xb, PINS[1]]]], [1, [[xa, PINS[1]], [xb, PINS[0]]]]]) {
                const eyes = ends.map(([x, y], e) => b.cyl(`eye-${k}-${j}-${e}`, null, [x, y0 + y, s > 0 ? s * zl : s * zl - 0.06], 6 * MM, 0.06, {axis: 'z', segments: 6}))
                b.cut(`brace-${k}-${j}`, eyes)
            }
        }
        for (const f of ['a', 'b']) {
            b.touches(`brace-${k}-0`, `${f}-leg-${k}`, 'lies against the leg')
            for (const j of [0, 1]) b.touches(`brace-${k}-*`, `${f}-pin-${k}-${j}`, 'the brace\'s eye on the lock pin')
            b.touches(`brace-${k}-1`, `${f}-leg-${k}`, 'outside the first brace')
        }
        // guardrail: top and mid rails outside the posts, post centre to post centre
        for (const [j, y] of [[0, yd + RAIL - LEG], [1, yd + RAIL / 2]]) {
            const zr = s * (zl + 2 * LEG)
            tube(`rail-${k}-${j}`, 'steel-paint', [xa, y, zr], [xb, y, zr], LEG, seg)
            for (const f of ['a', 'b']) b.touches(`rail-${k}-${j}`, `${f}-post-${k}`, 'clamped against the post')
        }
    }
    // the deck: hook-on steel planks between the top bearers, each hook plate over half a bearer
    const zw = PLANK.n * PLANK.w + (PLANK.n - 1) * PLANK.gap, c = LEG + 1 * MM
    const sec = [[xa, ytop], [xa + c, ytop], [xa + c, yd - PLANK.d], [xb - c, yd - PLANK.d], [xb - c, ytop], [xb, ytop], [xb, yd], [xa, yd]]
    const decks = lod === 0 ? [...Array(PLANK.n).keys()].map(i => -zw / 2 + i * (PLANK.w + PLANK.gap)).map(z0 => [z0, z0 + PLANK.w])
        : [[-zw / 2, zw / 2]] // LOD 1 and 2: one deck, the 10 mm gaps are about a pixel at the LOD 1 distance
    decks.forEach(([z0, z1], i) => {
        if (lod < 2) b.prismZ(`plank-${i}`, 'paint-red', sec, z0, z1)
        else b.box(`plank-${i}`, 'paint-red', [xa, ytop, z0], [xb, yd, z1])
        for (const f of ['a', 'b']) b.touches(`plank-${i}`, `${f}-top`, 'hooked over the bearer')
        if (lod < 2) for (const f of ['a', 'b']) for (const k of [0, 1]) b.touches(`plank-${i}`, `${f}-vert-${k}`, 'the plank\'s box reaches down past the bearer; the parts are apart')
    })
    b.tile = {step: [BAY, 0, 0], shared: b.checks.closed.filter(n => n.startsWith('a-')).map(n => [n, 'b-' + n.slice(2)])}
    b.envelope([BAY + PLATE[0], POST_TOP, 2 * (zl + PLATE[0] / 2)], 1 * MM) // the base plates are the widest
    b.landmark('frames 7 ft apart', 'b-leg-0', 'centre', 'x', BAY / 2)
    b.landmark('frame 6 ft 4 in', 'a-leg-0', 'max', 'y', ytop)
    b.landmark('top rail at 42 in above the deck', `rail-1-0`, 'max', 'y', yd + RAIL)
    b.budget([3000, 1000, 300][lod])
    return b
}
