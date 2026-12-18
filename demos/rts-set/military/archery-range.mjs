/**
 * archery-range (military set, README spec): 4x4 tiles (8 x 8 m). A plank backstop along the back with three
 * oversized round straw targets on easels in front of it (white and team rings, arrows in them), a shooting-line rail
 * across the middle, and an open thatched shooting stand at the front left with a team ridge cloth, a bow rack and a
 * bench; arrow barrels, straw bales and two team pennants. No moving parts.
 */
import {finish} from '../lib.mjs'
import {Kit, gableProfile, bannerOutline, roofFit} from './kit.mjs'

const PI = Math.PI

export default async s => {
    const k = new Kit(s, 'ar')
    await k.begin()

    // ---- backstop: three plank courses between posts, a capping rail ---------------------------------------------
    k.label = 'backstop'
    const BZ = -3.55, bx0 = -3.75, bx1 = 3.75
    await k.box('stone', [bx1 - bx0 + 0.3, 0.2, 0.5], [0, 0.1, BZ], {bevel: 0.05})
    for (const [i, y] of [0.5, 1.08, 1.66].entries()) {
        await k.box('timber-light', [bx1 - bx0 - 0.1, 0.52, 0.12], [i === 1 ? 0.04 : -0.03, y, BZ], {bevel: 0.03})
    }
    for (let i = 0; i <= 4; i++) {
        const x = bx0 + (bx1 - bx0) * i / 4
        await k.box('timber', [0.24, 2.25, 0.24], [x, 0.2 + 1.1, BZ - 0.16], {bevel: 0.04})
        await k.lathe('timber', [[0, 0], [0.17, 0], [0.17, 0.05], [0, 0.22]], [x, 2.45, BZ - 0.16], {segments: 4, rot: [0, PI / 4, 0]})
    }
    await k.box('timber', [bx1 - bx0 + 0.3, 0.14, 0.3], [0, 2.0, BZ - 0.04], {bevel: 0.03})

    // ---- targets: thick straw bosses leaning back on easels ------------------------------------------------------
    k.label = 'targets'
    const tilt = 14 * PI / 180, R = 0.78, TY = 1.3, TZ = -2.55
    const n = [0, Math.sin(tilt), Math.cos(tilt)] // face normal
    const along = (c, d) => [c[0] + n[0] * d, c[1] + n[1] * d, c[2] + n[2] * d]
    const rot = [PI / 2 - tilt, 0, 0] // a lathe's +y onto n
    for (const [i, x] of [-2.4, 0, 2.4].entries()) {
        const c = [x, TY, TZ]
        // easel: two front legs splayed, one back leg, a ledge for the boss to rest on
        for (const sx of [-1, 1]) await k.beam('timber', [x + sx * 0.62, 0, TZ + 0.3], [x + sx * 0.32, 2.0, TZ - 0.25], 0.1, {h: 0.12, bevel: 0.02})
        await k.beam('timber', [x, 0, TZ - 1.0], [x, 1.95, TZ - 0.22], 0.1, {h: 0.12, bevel: 0.02})
        await k.box('timber', [1.3, 0.12, 0.2], [x, TY - R - 0.02, TZ + 0.12], {bevel: 0.02})
        // straw boss with rounded rims, then the painted rings standing proud of its face
        const boss = 0.32
        await k.lathe('thatch', [[0, 0], [R - 0.08, 0], [R, 0.08], [R, boss - 0.08], [R - 0.08, boss], [0, boss]], along(c, -boss / 2), {segments: 14, rot})
        const rings = [[0.64, 'cloth'], [0.47, 'team'], [0.3, 'cloth'], [0.13, 'team']]
        for (const [j, [r, mat]] of rings.entries()) {
            await k.lathe(mat, [[0, 0], [r, 0], [r, 0.04], [0, 0.04]], along(c, boss / 2 - 0.01 + j * 0.03), {segments: 14, rot})
        }
        // arrows stuck in the boss: shafts with cloth fletching
        const hits = [[[0.18, 0.12, 0.15, 0.05], [-0.36, -0.2, -0.1, 0.1]], [[-0.22, 0.3, -0.15, 0.08], [0.06, -0.05, 0.05, -0.05]], [[0.05, -0.4, 0.1, -0.12], [0.4, 0.25, 0.2, 0.05]]][i]
        for (const [dx, dy, ax, ay] of hits) {
            const p = [x + dx, TY + dy * Math.cos(tilt), TZ + boss / 2 + 0.08 - dy * Math.sin(tilt)]
            const tail = [p[0] + ax, p[1] + ay + n[1] * 0.55, p[2] + n[2] * 0.55]
            const fl = [0, 1, 2].map(q => tail[q] - (tail[q] - p[q]) * 0.25)
            await k.rod('timber-light', p, tail, 0.022, {segments: 4})
            await k.rod('cloth', fl, tail, 0.055, {segments: 3})
        }
    }

    // ---- shooting line: a low rail on posts across the middle, pennant poles at both ends ------------------------
    k.label = 'line'
    const LZ = 0.45, lx0 = -0.1, lx1 = 3.6
    for (let i = 0; i <= 3; i++) {
        const x = lx0 + (lx1 - lx0) * i / 3
        await k.lathe('timber', [[0, 0], [0.1, 0], [0.1, 0.9], [0, 1.02]], [x, 0, LZ], {segments: 4, rot: [0, PI / 4, 0]})
    }
    await k.beam('timber-light', [lx0, 0.82, LZ], [lx1, 0.82, LZ], 0.1, {h: 0.12, extend: 0.1, bevel: 0.02})
    for (const x of [lx1 + 0.05]) {
        await k.box('stone', [0.45, 0.24, 0.45], [x, 0.12, LZ + 0.45], {bevel: 0.05})
        await k.post('timber', 0.07, 3.6, [x, 0.24, LZ + 0.45], {segments: 6})
        await k.lathe('timber-light', [[0, 0], [0.1, 0], [0, 0.16]], [x, 3.84, LZ + 0.45], {segments: 6})
        await k.plate('team', bannerOutline(0.62, 1.4, 0.3), 0.05, [x - 0.36, 3.65, LZ + 0.45])
        await k.rod('timber', [x - 0.7, 3.65, LZ + 0.45], [x + 0.02, 3.65, LZ + 0.45], 0.035, {segments: 5})
    }

    // ---- stand: stone footing, timber deck, six posts, a fat thatch roof (gable to the front) with a team ridge
    // cloth, king-post trusses in both gable ends, a bow rack on the west posts, a bench on the east side
    k.label = 'stand'
    const S = {x0: -3.4, x1: -0.7, z0: 0.8, z1: 3.4}
    const sx = (S.x0 + S.x1) / 2, sz = (S.z0 + S.z1) / 2, sw = S.x1 - S.x0, sd = S.z1 - S.z0
    await k.box('stone', [sw + 0.2, 0.25, sd + 0.2], [sx, 0.125, sz], {bevel: 0.05})
    await k.box('timber-light', [sw, 0.12, sd], [sx, 0.31, sz], {bevel: 0.03})
    await k.box('stone', [0.5, 0.14, 1.0], [S.x1 + 0.3, 0.07, sz], {bevel: 0.04}) // step on the range side
    const eave = 2.45, px = [S.x0 + 0.15, S.x1 - 0.15], pz = [S.z0 + 0.15, sz, S.z1 - 0.15]
    for (const x of px) for (const z of pz) await k.box('timber', [0.24, eave - 0.37, 0.24], [x, 0.37 + (eave - 0.37) / 2, z], {bevel: 0.04})
    for (const x of px) {
        await k.box('timber', [0.26, 0.24, sd + 0.1], [x, eave + 0.1, sz], {bevel: 0.04})
        for (const z of pz) for (const dz of z === sz ? [-1, 1] : [z < sz ? 1 : -1]) {
            await k.beam('timber', [x, eave - 0.5, z], [x, eave, z + dz * 0.5], 0.12, {h: 0.12, bevel: 0})
        }
    }
    const Rf = roofFit(sw / 2, 0.55, eave + 0.22, {t: 0.36, pitch: 40})
    for (const z of [S.z0 + 0.15, S.z1 - 0.15]) {
        await k.box('timber', [sw + 0.12, 0.22, 0.22], [sx, eave + 0.33, z], {bevel: 0.04})
        await k.box('timber', [0.18, Rf.under(0) - eave - 0.47, 0.18], [sx, (eave + 0.44 + Rf.under(0) - 0.03) / 2, z], {bevel: 0})
        for (const d of [-1, 1]) await k.beam('timber', [sx + d * 0.1, eave + 0.5, z], [sx + d * 0.8, Rf.under(0.8) - 0.1, z], 0.14, {h: 0.14, bevel: 0})
    }
    await k.prism('thatch', gableProfile(Rf.half, Rf.eaveY, Rf.ridgeY, Rf.t, {courses: 3, step: 0.12}), -(S.z1 + 0.5), -(S.z0 - 0.5), {bevel: 0.09, rotY: PI / 2, pos: [sx, 0, 0]})
    const ry = Rf.ridgeY
    await k.prism('team', [[-0.45, ry - 0.36], [0, ry + 0.08], [0.45, ry - 0.36], [0.33, ry - 0.41], [0, ry - 0.07], [-0.33, ry - 0.41]],
        -(S.z1 + 0.57), -(S.z0 - 0.57), {bevel: 0.015, rotY: PI / 2, pos: [sx, 0, 0]})
    // a crossed-bows sign hanging under the front gable
    await k.plate('team', bannerOutline(0.55, 0.75, 0.2), 0.05, [sx, eave + 0.15, S.z1 + 0.05])
    // bow rack along the west posts, bench along the east side
    await k.beam('timber', [S.x0 + 0.15, 1.85, S.z0 + 0.4], [S.x0 + 0.15, 1.85, S.z1 - 0.4], 0.1, {h: 0.12, bevel: 0})
    for (let i = 0; i < 4; i++) {
        const z = S.z0 + 0.65 + i * 0.5, x = S.x0 + 0.22
        const path = [[x, 0.6, z], [x + 0.16, 1.0, z], [x + 0.22, 1.4, z], [x + 0.16, 1.8, z], [x, 2.15, z]]
        const name = k.id()
        await k.run({op: 'sweep', name, path, radius: 0.035, steps: 4})
        k.tag(name, 'timber-light')
    }
    await k.box('timber-light', [0.36, 0.1, sd - 0.9], [S.x1 - 0.55, 0.85, sz], {bevel: 0.025})
    for (const z of [S.z0 + 0.7, S.z1 - 0.7]) await k.box('timber', [0.3, 0.42, 0.12], [S.x1 - 0.55, 0.58, z], {bevel: 0})

    // ---- props: arrow barrels with fletched bundles, straw bales -------------------------------------------------
    k.label = 'props'
    const barrel = async(x, z, mat = 'timber-light') => {
        await k.lathe(mat, [[0, 0], [0.26, 0], [0.31, 0.2], [0.31, 0.5], [0.26, 0.72], [0, 0.72]], [x, 0, z], {segments: 10})
        for (const y of [0.12, 0.56]) await k.lathe('timber', [[0, 0], [0.305, 0], [0.315, 0.04], [0.305, 0.08], [0, 0.08]], [x, y, z], {segments: 10})
        await k.lathe('timber-light', [[0, 0], [0.2, 0], [0.22, 0.45], [0, 0.45]], [x, 0.72, z], {segments: 8})
        await k.lathe('cloth', [[0, 0], [0.24, 0], [0.27, 0.16], [0.12, 0.2], [0, 0.2]], [x, 1.12, z], {segments: 8})
    }
    await barrel(0.6, 1.25)
    await barrel(1.25, 1.55)
    await barrel(-0.45, 3.2)
    await k.box('thatch', [1.1, 0.55, 0.65], [2.6, 0.275, 2.3], {bevel: 0.09, rot: [0, -0.25, 0]})
    await k.box('thatch', [1.1, 0.55, 0.65], [2.75, 0.825, 2.3], {bevel: 0.09, rot: [0, 0.15, 0]})
    await k.box('thatch', [1.1, 0.55, 0.65], [1.7, 0.275, 3.3], {bevel: 0.09, rot: [0, 1.3, 0]})
    for (const [x, z, r, y] of [[2.6, 2.3, -0.25, 0.275], [2.75, 2.3, 0.15, 0.825]]) {
        for (const d of [-0.28, 0.28]) await k.box('timber', [0.05, 0.57, 0.67], [x + d * Math.cos(r), y, z - d * Math.sin(r)], {bevel: 0, rot: [0, r, 0]})
    }

    await k.checkSolids()
    await k.paintAll()
    await k.deliver('archery-range')
    await finish(s)
}
