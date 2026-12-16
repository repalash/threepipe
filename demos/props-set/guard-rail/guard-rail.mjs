/**
 * guard-rail: W-beam guard rail, one 3810 mm bay of the Midwest Guardrail System, props-set.spec.md section 1.8.
 * Runs along x; traffic is on +z. Posts at ±952.5 so bays tile every 3810 with posts every 1905; the rail joints
 * fall mid-span, as MGS places its splices.
 */
import {MM} from '../lib.mjs'

// ---- truth (spec 1.8) ----
const BAY = 3810 * MM, POST_SPACING = 1905 * MM
const BEAM_W = 311 * MM, BEAM_D = 83 * MM, BEAM_T = 2.67 * MM // Armtec / AASHTO M180, 12 gauge
const RAIL_TOP = 787 * MM // 31 in (MGS)
const POST = {d: 150 * MM, bf: 100 * MM, tw: 4.3 * MM, tf: 5.5 * MM} // W6x9 (Gerdau)
const BLOCK = [152 * MM, 203 * MM] // 6 x 8 in (Kentucky TC)
// (chosen) below
const POST_H = 813 * MM, BLOCK_H = 356 * MM
const BOLT_DX = 28.6 * MM // post bolt hole 1 1/8 in off the post centre line, beside the web (MwRSF Q&A 2021)
const HEAD_R = 16 * MM, HEAD_H = 7 * MM, NUT = 24 * MM

export const meta = {id: 'guard-rail', label: 'W-beam guard rail (one bay)', colors: {}}

// the W: flats at the edges, the centre valley and the two crests, steep sides between (front-face z over y from the centre)
function wFront(lod) {
    const h = BEAM_W / 2, c = 77.75 * MM, flat = 18 * MM, D = BEAM_D - BEAM_T
    const key = [[-h, 0], [-h + 14 * MM, 0], [-c - flat, D], [-c + flat, D], [-28 * MM, 0], [28 * MM, 0], [c - flat, D], [c + flat, D], [h - 14 * MM, 0], [h, 0]]
    if (lod === 2) return key
    // round each corner with a short arc (3 points), so the W reads as rolled steel, not folded card
    const out = [key[0]]
    const r = lod === 0 ? 0.35 : 0.2
    for (let i = 1; i < key.length - 1; i++) {
        const [p, q, n] = [key[i - 1], key[i], key[i + 1]]
        const a = [q[0] + (p[0] - q[0]) * r * 0.5, q[1] + (p[1] - q[1]) * r * 0.5], b = [q[0] + (n[0] - q[0]) * r * 0.5, q[1] + (n[1] - q[1]) * r * 0.5]
        out.push(a, [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4], b)
    }
    out.push(key[key.length - 1])
    return out
}

export function build(b) {
    const lod = b.lod
    const zPostFront = 0, zBlockFront = BLOCK[1], zRail = zBlockFront // the valley's back face sits on the block
    const yc = RAIL_TOP - BEAM_W / 2
    const Z0 = -((-POST.d) + (zRail + BEAM_D + (lod === 0 ? HEAD_H : 0))) / 2 // centre the footprint on z

    // rail: the W front line offset by the thickness along its normals, as a closed section, swept along x
    const front = wFront(lod)
    // back face: the same W, BEAM_T behind it (on the steep sides the sheet reads thinner; at 2.67 mm it does not show)
    const off = front.map(([y, z]) => [y, z - BEAM_T])
    const sec = [...front.map(([y, z]) => [zRail + BEAM_T + z + Z0, yc + y]), ...off.reverse().map(([y, z]) => [zRail + BEAM_T + z + Z0, yc + y])]
    b.prismX('rail', 'steel-galv', sec, -BAY / 2, BAY / 2)

    for (const [k, x] of [[0, -POST_SPACING / 2], [1, POST_SPACING / 2]]) {
        // W6x9 post: two flanges along x and a web along z (LOD 2: one box, the I does not read at 35 m)
        if (lod < 2) {
            b.box(`post-${k}-front`, 'steel-galv', [x - POST.bf / 2, 0, zPostFront - POST.tf + Z0], [x + POST.bf / 2, POST_H, zPostFront + Z0])
            b.box(`post-${k}-back`, 'steel-galv', [x - POST.bf / 2, 0, -POST.d + Z0], [x + POST.bf / 2, POST_H, -POST.d + POST.tf + Z0])
            b.box(`post-${k}-web`, 'steel-galv', [x - POST.tw / 2, 0, -POST.d + POST.tf + Z0], [x + POST.tw / 2, POST_H, zPostFront - POST.tf + Z0])
            b.contact(`post-${k}-front`, `post-${k}-web`, 'z'); b.contact(`post-${k}-web`, `post-${k}-back`, 'z')
        } else b.box(`post-${k}-front`, 'steel-galv', [x - POST.bf / 2, 0, -POST.d + Z0], [x + POST.bf / 2, POST_H, zPostFront + Z0])
        // blockout on the front flange, centred on the rail
        b.box(`block-${k}`, 'wood-raw', [x - BLOCK[0] / 2, yc - BLOCK_H / 2, zPostFront + Z0], [x + BLOCK[0] / 2, yc + BLOCK_H / 2, zBlockFront + Z0], {round: 2 * MM})
        b.contact(`block-${k}`, `post-${k}-front`, 'z')
        b.contact('rail', `block-${k}`, 'z')
        // post bolt: button head on the valley, nut behind the front flange
        if (lod < 2) {
            const bx = x + BOLT_DX
            b.lathe(`bolt-${k}`, 'steel-galv', [[0, 0], [HEAD_R, 0], [HEAD_R * 0.85, HEAD_H * 0.6], [HEAD_R * 0.4, HEAD_H], [0, HEAD_H]], {axis: 'z', center: [bx, yc, zRail + BEAM_T + Z0], segments: [16, 8][lod]})
            b.touches(`bolt-${k}`, 'rail', 'the head sits on the valley face')
            b.cyl(`nut-${k}`, 'steel-galv', [bx, yc, zPostFront - POST.tf - 14 * MM + Z0], NUT / 2 / Math.cos(Math.PI / 6), 14 * MM, {axis: 'z', segments: 6})
            b.contact(`post-${k}-front`, `nut-${k}`, 'z')
        }
    }

    // splice bolts: 4 at each end of the bay (2 columns on the crests); the next bay brings the other 4 of each splice
    if (lod === 0) { // (7 mm proud heads: under a pixel at the LOD 1 distance, 12 m)
        let i = 0
        for (const s of [-1, 1]) for (const dx of [38 * MM, 114 * MM]) for (const dy of [-77.75 * MM, 77.75 * MM]) {
            const n = `splice-${i++}`
            b.lathe(n, 'steel-galv', [[0, 0], [HEAD_R, 0], [HEAD_R * 0.85, HEAD_H * 0.6], [HEAD_R * 0.4, HEAD_H], [0, HEAD_H]], {axis: 'z', center: [s * (BAY / 2 - dx), yc + dy, zRail + BEAM_D + Z0], segments: 12})
            b.touches(n, 'rail', 'the head sits on the crest face')
        }
    }

    b.envelope([BAY, POST_H, POST.d + zRail + BEAM_D + (lod === 0 ? HEAD_H : 0)], 1 * MM)
    b.landmark('rail top 787 (31 in)', 'rail', 'max', 'y', RAIL_TOP)
    b.landmark('W-beam 311 wide', 'rail', 'size', 'y', BEAM_W)
    b.landmark('W-beam 83 deep', 'rail', 'size', 'z', BEAM_D)
    b.landmark('post spacing 1905', 'post-1-front', 'centre', 'x', POST_SPACING / 2)
    b.landmark('post flange 100', 'post-0-front', 'size', 'x', POST.bf)
    b.landmark('blockout 203 deep', 'block-0', 'size', 'z', BLOCK[1])
    b.budget([4000, 1200, 200][lod])
    b.tile = {step: [BAY, 0, 0]}
    return b
}
