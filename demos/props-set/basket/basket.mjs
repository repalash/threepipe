/**
 * basket: a round willow basket, stake and strand (medieval-set.spec.md 1.10). Made as the craft makes it (Woven
 * Communities): the base first, a slath of 4 + 4 sticks crossed, opened out to 16 spokes and woven round; then 25
 * stakes pushed into the base's edge beside the spokes and turned up; the sides randed (one weaver in front of a stake,
 * behind the next; the odd count makes each round fall opposite the last, so the weave is one continuous spiral);
 * the stakes' tops laid into a three-strand rope border. 0.35 m across the rim, 0.25 m high, the base 0.29 m (chosen;
 * the Welsh reconstruction's "typical 35 cm" basket). Variant `handle`: a hoop of three rods over the top.
 *
 * Every rod is real geometry (a sweep). LOD 1 works two rounds as one weaver twice as tall, LOD 2 four: still in front
 * of and behind the stakes, never a smooth shell (lod.md: mesh-like parts must not pop to flat panels).
 */
import {MM} from '../lib.mjs'

const STAKES = 25, SPOKES = 16 // an odd count of stakes for randing; 4 + 4 base sticks give 16 spokes
const SR = 4 * MM, WR = 3.5 * MM // stake and weaver radii (chosen: 8 and 7 mm rods)
const YB = SR + 2 * WR - 0.5 * MM // the base's middle plane: the spokes' centres (the weave below it touches the ground)
const R0 = 0.135, RT = 0.160, Y0 = 0.025, YT = 0.238 // the stakes' line: at the foot and at the top
const H = 0.25
const PRESS = 0.5 * MM // the weavers are pressed onto the stakes and spokes (chosen)
const Rside = y => R0 + 0.0035 + (RT - R0 - 0.0035) * (y - Y0) / (YT - Y0)

export const meta = {id: 'basket', label: 'Willow basket (stake and strand)', originPart: 'base-0', colors: {'wood-raw': '#c4a26b', 'wood-end': '#b08d58'}, // origin: the base's first round, symmetric (the spiral and the border's twist are not)
    variants: {handle: {params: {handle: true}}}}

export function build(b) {
    const lod = b.lod, merge = [1, 2, 4][lod], sides = [5, 4, 4][lod]
    // a rod's section, a vertex straight down (the sweep's profile y points down on a horizontal path), so the rods on
    // the ground stand exactly on it
    const ring = (rx, ry, k) => Array.from({length: k}, (_, i) => { const a = Math.PI / 2 + 2 * Math.PI * i / k; return [rx * Math.cos(a), ry * Math.sin(a)] })
    // horizontal rods keep their normals level (no roll round a closed round: the section's vertex stays down)
    const sweep = (name, slot, path, prof, closed = false, level = false) => {
        b.run({op: 'sweep', name, path, profile: prof, capEnds: !closed, ...(closed ? {closed: true} : {}), ...(level ? {normalMode: 'zUp'} : {})}); b.add(name, slot); b.smooth.set(name, 60)
        return name
    }
    // the slath: 4 sticks along x over 4 along z, crossing at the middle, then opened out to radial spokes
    const spokes = []
    for (let i = 0; i < SPOKES; i++) {
        const a = 2 * Math.PI * (i + 0.5) / SPOKES // the spoke's angle once opened out
        const alongX = Math.abs(Math.cos(a)) > Math.abs(Math.sin(a)) // which bundle it belongs to
        const k = i % 4, off = (k - 1.5) * 2 * SR // its place in the bundle at the crossing
        const y = alongX ? YB + SR : YB - SR // x bundle above, z bundle below, touching
        const s = alongX ? Math.sign(Math.cos(a)) : Math.sign(Math.sin(a))
        const start = alongX ? [0, y, off] : [off, y, 0], mid = alongX ? [s * 0.035, y, off] : [off, y, s * 0.035]
        const path = [start, mid, [0.06 * Math.cos(a), YB, 0.06 * Math.sin(a)], [(R0 - 0.003) * Math.cos(a), YB, (R0 - 0.003) * Math.sin(a)]]
        spokes.push(sweep(`spoke-${i}`, 'wood-raw', path, ring(SR, SR, [8, 6, 4][lod])))
    }
    b.allowOverlap('spoke-*', 'spoke-*', 'the slath\'s sticks cross at the middle, two layers touching')
    // the base: rounds woven over and under the 16 spokes, outward from the slath
    const base = []
    const step = 2 * WR * merge
    for (let r = 0.062, k = 0; r <= 0.126; r += step, k++) {
        const n = SPOKES * (lod === 0 ? 2 : 1), path = []
        for (let j = 0; j < n; j++) {
            const t = 2 * Math.PI * j / n, a = t + Math.PI / SPOKES // over a spoke, under the next
            const up = Math.cos(SPOKES / 2 * t + k * Math.PI) // +1 over, -1 under: the next round falls opposite
            path.push([r * Math.cos(a), YB + up * (SR + WR - PRESS), r * Math.sin(a)]) // merged rounds are wider, not taller
        }
        base.push(sweep(`base-${k}`, 'wood-raw', path, ring(WR * merge, WR, sides), true, true))
    }
    b.allowOverlap('base-*', 'spoke-*', 'woven over and under the spokes (pressed on them)')
    b.allowOverlap('base-*', 'base-*', 'rounds side by side')
    // the stakes: pushed into the base's edge, turned up (the upsett), up the flared side, into the border
    const stakes = []
    for (let j = 0; j < STAKES; j++) {
        const a = 2 * Math.PI * j / STAKES, c = Math.cos(a), s = Math.sin(a)
        const P = (r, y) => [r * c, y, r * s]
        // from the upsett on, the stake runs on the side's line Rside(y): the weave is set against it
        const path = lod < 2 ? [P(0.112, YB), P(R0 - 0.006, YB), P(Rside(Y0), Y0), P(Rside(0.06), 0.06), P(Rside(0.15), 0.15), P(RT, YT)]
            : [P(0.112, YB), P(Rside(Y0), Y0), P(RT, YT)]
        stakes.push(sweep(`stake-${j}`, 'wood-raw', path, ring(SR, SR, [8, 6, 4][lod])))
    }
    b.allowOverlap('stake-*', 'base-*', 'pushed into the base\'s weave beside a spoke')
    b.allowOverlap('stake-*', 'spoke-*', 'boxes only: beside the spokes')
    b.allowOverlap('stake-*', 'stake-*', 'boxes only')
    // the sides: randing, one spiral of rounds; each round a rod from its stake round to the same stake, rising one
    // weaver's height (two or four at LOD 1, 2), in front of one stake and behind the next
    const side = []
    const nRounds = 28 // (0.2255 - 0.0295) / 7 mm, a multiple of 4 so the LOD 2 bands end where the rounds do
    const Y1 = Y0 + WR + 1 * MM // the first round's centre: just above the upsett, on the base's edge
    const perStake = lod < 2 ? 2 : 1
    for (let k = 0; k * merge < nRounds; k++) {
        const path = [], n = STAKES * perStake
        for (let j = 0; j <= n; j++) {
            const u = (k * n + j) / n, f = j / n // rounds so far; the fraction of this one
            // a merged band follows the mean of its member rounds (each rises one rod a round): it stays inside their
            // height, with a step of (merge - 1) rods where one band meets the next (LOD 1, 2: under a pixel)
            const y = Y1 + (k * merge + (merge - 1) / 2 + f) * 2 * WR
            const t = 2 * Math.PI * u, R = Rside(y)
            const out = Math.cos(STAKES / 2 * t) // +1 in front of a stake, -1 behind: 12.5 waves a round
            const off = out * (SR + WR - PRESS)
            path.push([(R + off) * Math.cos(t), y, (R + off) * Math.sin(t)])
        }
        side.push(sweep(`round-${k}`, 'wood-raw', path, ring(WR, WR * merge, sides), false, true))
    }
    b.allowOverlap('round-*', 'stake-*', 'randed round the stakes (in front of one, behind the next)')
    b.allowOverlap('round-*', 'round-*', 'each round on the last')
    b.allowOverlap('round-*', 'base-*', 'boxes only: the first round on the base\'s edge')
    b.allowOverlap('round-*', 'spoke-*', 'boxes only')
    // the border: three strands twisted round the rim (the stakes laid down into it)
    const strands = [], BR = 0.012, nb = [100, 75, 0][lod]
    if (lod === 2) { // LOD 2: the border as one rope ring (the twist is under a pixel at 18 m)
        const path = Array.from({length: 40}, (_, j) => { const t = 2 * Math.PI * j / 40; return [RT * Math.cos(t), YT, RT * Math.sin(t)] })
        strands.push(sweep('border-0', 'wood-end', path, ring(BR, BR, 8), true, true)) // 8 sides: vertices at the rim's widest
    }
    for (let s = 0; s < 3 && lod < 2; s++) {
        const path = []
        for (let j = 0; j < nb; j++) {
            const t = 2 * Math.PI * j / nb, ph = 2 * Math.PI * s / 3 + STAKES * t // a twist per stake
            const dr = 0.55 * BR * Math.cos(ph), dy = 0.55 * BR * Math.sin(ph)
            path.push([(RT + dr) * Math.cos(t), YT + dy, (RT + dr) * Math.sin(t)])
        }
        strands.push(sweep(`border-${s}`, 'wood-end', path, ring(0.45 * BR, 0.45 * BR, sides), true, true))
    }
    b.allowOverlap('border-*', 'border-*', 'the strands twist round each other')
    b.allowOverlap('border-*', 'stake-*', 'the stakes\' tops laid into the border')
    b.allowOverlap('border-*', 'round-*', 'the last round under the border')
    // the handle (variant): a hoop of three rods from one side's border to the other
    if (b.params.handle) {
        for (let s = 0; s < 3; s++) {
            const path = [], off = (s - 1) * 2 * SR
            for (let j = 0; j <= 16; j++) { const t = Math.PI * j / 16; path.push([RT * Math.cos(t) * 0.98, YT + 0.22 * Math.sin(t), off]) }
            sweep(`handle-${s}`, 'wood-raw', path, ring(SR, SR, [8, 6, 4][lod]))
        }
        b.allowOverlap('handle-*', 'handle-*', 'three rods side by side'); b.allowOverlap('handle-*', 'border-*', 'pushed down into the border'); b.allowOverlap('handle-*', 'round-*', 'pushed down beside the stakes'); b.allowOverlap('handle-*', 'stake-*', 'beside the stakes')
    }
    // measured: the weaver touches the stakes it passes, no deeper than 2 mm; a round lies on the one below
    const pairs = lod === 0 ? [[3, 0], [3, 1], [10, 7], [10, 8], [20, 12]] : lod === 1 ? [[2, 0], [5, 7]] : []
    const pr = pairs.map(([k, j]) => [`round-${k}`, `stake-${j}`]).filter(([a]) => side.includes(a))
    if (side.length > 3 && lod < 2) pr.push(['round-2', 'round-3'])
    if (pr.length) b.verify('weave: rods pressed on the rods they cross, under 2 mm deep', pr.flatMap(([a, c], i) => [
        {op: 'duplicate', object: a, name: `__w${i}`}, {op: 'boolean', object: `__w${i}`, with: c, operation: 'INTERSECT', cutters: 'keep'},
        {op: 'measure', mode: 'topology', object: `__w${i}`}, {op: 'delete', object: `__w${i}`}]), r => pr.map(([a, c], i) => {
        const t = r[i * 4 + 2]?.data?.[0], v = t?.volume ?? 0
        const depth = v > 0 ? Math.min(...(t.bounds?.size ?? [0]), t.area > 0 ? 2 * v / t.area : 0) : 0 // a sliver's thickness, as run.mjs measures it
        return {label: `${a} on ${c}`, got: v > 0 ? `${(depth / MM).toFixed(2)} mm deep, ${(v * 1e9).toFixed(0)} mm³` : 'not touching', want: '0 to 2 mm deep, touching', ok: v > 0 && depth <= 2 * MM}
    }))
    b.envelope([2 * (RT + BR), H + (b.params.handle ? 0.22 + SR - 0.012 : 0), 2 * (RT + BR)], 3 * MM)
    b.verify('25 stakes (an odd number, for randing)', [], () => ({got: `${stakes.length}`, want: '25', ok: stakes.length === 25}))
    b.budget([30000, 12000, 5000][lod])
    return b
}
