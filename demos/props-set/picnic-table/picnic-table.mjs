/**
 * picnic-table: a 6 ft A-frame picnic table of 2x6 and 2x4 lumber (street-set.spec.md 1.5): five top boards, a seat of
 * two boards each side on 60 in seat supports, legs crossing in an A at each end, top cleats and a centre brace,
 * carriage bolts at the joints. Long along x.
 */
import {MM, IN} from '../lib.mjs'

const T = 1.5 * IN, W6 = 5.5 * IN, W4 = 3.5 * IN, LEN = 72 * IN, SUPPORT = 60 * IN, GAP = 0.25 * IN // actual sizes of 2x6, 2x4
// (chosen) below: the heights within the plans' 30 in overall
const TOP_Y = 30 * IN, SEAT_Y = 17.5 * IN, END = 0.62 // the legs' inner face from the centre
const FOOT = 0.62, HEAD = 0.20 // the legs' centre lines at the ground and under the top: the leg passes 11 mm inside the seat boards

const LEG_W = W6 / Math.cos(Math.atan2(FOOT - HEAD, TOP_Y - T)) // a 2x6's width measured along z

export const meta = {id: 'picnic-table', label: 'Picnic table (6 ft)', colors: {'wood-raw': '#a77d55'}, lods: [0, 1]} // under 1k triangles: two levels

export function build(b) {
    const lod = b.lod
    // the boards are timber/board parts: eased 3 mm edges at LOD 0 (board's default), sharp beyond
    // the top: five boards, 1/4 in apart
    const topW = 5 * W6 + 4 * GAP
    for (let i = 0; i < 5; i++) {
        const z0 = -topW / 2 + i * (W6 + GAP)
        b.board(`top-${i}`, 'wood-raw', [-LEN / 2, TOP_Y - T, z0], [LEN / 2, TOP_Y, z0 + W6])
    }
    // per end: a top cleat (2x4) under the boards, two legs in an A, a seat support (2x6) across them
    for (const [k, s] of [[0, -1], [1, 1]]) {
        const xi = s * END, xc = [xi - s * T, xi].sort((a, c) => a - c), xl = [xi, xi + s * T].sort((a, c) => a - c), xs = [xi + s * T, xi + 2 * s * T].sort((a, c) => a - c)
        const cleatBottom = TOP_Y - T - W4
        b.board(`cleat-${k}`, 'wood-raw', [xc[0], cleatBottom, -topW / 2], [xc[1], TOP_Y - T, topW / 2])
        for (let i = 0; i < 5; i++) b.contact(`top-${i}`, `cleat-${k}`)
        // legs: from the ground at z = ±0.70 to the underside of the top at z = ±0.20, on the cleat's outer face
        for (const [j, t] of [[0, -1], [1, 1]]) {
            const zf = t * FOOT, zt = t * HEAD, w = LEG_W // the board's width, measured along z
            const sec = [[zf - w / 2, 0], [zf + w / 2, 0], [zt + w / 2, TOP_Y - T], [zt - w / 2, TOP_Y - T]]
            b.prismX(`leg-${k}-${j}`, 'wood-raw', sec, xl[0], xl[1])
            b.touches(`leg-${k}-${j}`, `cleat-${k}`, 'bolted to the cleat')
            for (let i = 0; i < 5; i++) b.touches(`leg-${k}-${j}`, `top-${i}`, 'under the top')
        }
        const supY = SEAT_Y - T - W6
        b.board(`support-${k}`, 'wood-raw', [xs[0], supY, -SUPPORT / 2], [xs[1], supY + W6, SUPPORT / 2])
        for (const j of [0, 1]) b.touches(`support-${k}`, `leg-${k}-${j}`, 'bolted across the legs')
        // carriage bolts through the support and the legs (LOD 0)
        if (lod > 0 && k === 0) b.dropSlot('steel-galv', 'the 24 mm bolt heads are under a pixel at the LOD 1 distance')
        if (lod === 0) for (const [j, t] of [[0, -1], [1, 1]]) {
            const z = t * (FOOT - (FOOT - HEAD) * (supY + W6 / 2) / (TOP_Y - T))
            b.lathe(`bolt-${k}-${j}`, 'steel-galv', [[0, 0], [12 * MM, 0], [10 * MM, 4 * MM], [0, 6 * MM]], {axis: 'x', center: [s > 0 ? xs[1] : xs[0], supY + W6 / 2, z], segments: 12})
            if (s < 0) b.run({op: 'transform', object: `bolt-${k}-${j}`, angle: Math.PI, axis: 'y', pivot: [xs[0], 0, z]})
            b.touches(`bolt-${k}-${j}`, `support-${k}`, 'the head bears on the support')
        }
    }
    // seats: two boards each side on the supports
    for (const [k, t] of [[0, -1], [1, 1]]) for (let i = 0; i < 2; i++) {
        const z1 = t * (SUPPORT / 2 - i * (W6 + GAP)), z0 = z1 - t * W6
        b.board(`seat-${k}-${i}`, 'wood-raw', [-LEN / 2, SEAT_Y - T, Math.min(z0, z1)], [LEN / 2, SEAT_Y, Math.max(z0, z1)])
        for (const s of [0, 1]) b.contact(`seat-${k}-${i}`, `support-${s}`)
        for (const s of [0, 1]) for (const j of [0, 1]) b.touches(`leg-${s}-${j}`, `seat-${k}-${i}`, 'the leg passes inside the seat boards')
    }
    // the centre brace: a 2x4 on edge under the top, cleat to cleat
    b.board('brace', 'wood-raw', [-END + T, TOP_Y - T - W4, -T / 2], [END - T, TOP_Y - T, T / 2], {round: 0})
    for (let i = 0; i < 5; i++) b.touches('brace', `top-${i}`, 'under the top')
    b.contact('brace', 'cleat-0', 'x'); b.contact('cleat-1', 'brace', 'x')
    b.envelope([LEN, TOP_Y, Math.max(SUPPORT, 2 * FOOT + LEG_W)], 2 * MM)
    b.landmark('top at 30 in', 'top-2', 'max', 'y', TOP_Y)
    b.landmark('seat at 17.5 in', 'seat-0-0', 'max', 'y', SEAT_Y)
    b.landmark('top boards 72 in', 'top-0', 'size', 'x', LEN)
    b.landmark('legroom: the seat 10.5 in under the top\'s underside', 'top-2', 'min', 'y', SEAT_Y + 11 * IN, 13 * MM)
    b.budget([1500, 400][lod])
    return b
}
