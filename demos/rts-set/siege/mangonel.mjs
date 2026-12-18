/**
 * mangonel: a torsion catapult on a four-wheeled timber bed. The arm sits in a twisted rope skein between two posts,
 * winched down to the rear windlass with a rock in its bucket; it swings up (about +x) into the padded stop beam.
 * Moving parts: `mangonel-arm` (pivot on the skein axis), `mangonel-wheels-f`, `mangonel-wheels-r` (axles).
 */
import {kit, mx} from './h.mjs'

const RAIL_X = 0.8, RAIL_Y = 0.66, RAIL = [0.24, 0.3], Z0 = -2.25, Z1 = 1.95
const TOP = RAIL_Y + RAIL[1] / 2 // bed top 0.81
const WR = 0.55, WX = 1.12, WZ = [1.2, -1.2]
const PIV = [0, 1.02, -0.1], ARM_LEN = 2.6, ARM_ANG = 34 * Math.PI / 180
const STOP_Z = 0.85, STOP_TOP = 2.45

export default async s => {
    const k = kit(s)
    // --- bed: two side rails, cross beams, a plank floor
    for (const x of [RAIL_X, -RAIL_X]) await k.beam('rail', 'timber', [x, RAIL_Y, Z0], [x, RAIL_Y, Z1], RAIL, {bevel: 0.04})
    for (const z of [Z1 - 0.2, -0.1, Z0 + 0.2]) await k.beam('cross', 'timber', [-0.98, RAIL_Y + 0.02, z], [0.98, RAIL_Y + 0.02, z], [0.22, 0.26], {bevel: 0.04})
    for (let i = 0; i < 4; i++) await k.box('plank', 'timber-light', [1.36, 0.08, 0.32], [0, TOP - 0.03, 0.3 + i * 0.35], {bevel: 0.02})
    // iron corner straps where the cross beams meet the rails
    for (const x of [RAIL_X, -RAIL_X]) for (const z of [Z1 - 0.2, Z0 + 0.2]) await k.box('strap', 'iron', [0.28, 0.05, 0.3], [x, TOP + 0.02, z], {bevel: 0.012})

    // --- torsion frame: two posts, a cap beam, the rope skein with its iron washers and tightening levers
    const SK_Y = PIV[1], SK_Z = PIV[2]
    for (const x of [0.6, -0.6]) {
        await k.beam('post', 'timber', [x, TOP - 0.05, SK_Z], [x, 1.62, SK_Z], [0.26, 0.28], {bevel: 0.04})
        await k.cyl('washer', 'iron', [x * 1.25, SK_Y, SK_Z], [x * 1.55, SK_Y, SK_Z], 0.2, {seg: 10, chamfer: 0.03})
        await k.beam('lever', 'timber-light', [x * 1.6, SK_Y - 0.36, SK_Z], [x * 1.6, SK_Y + 0.36, SK_Z], [0.1, 0.12], {bevel: 0.02})
    }
    // posts braced to the rails behind them (no cap beam: the arm swings up between the posts)
    for (const x of [0.6, -0.6]) await k.beam('post-brace', 'timber', [x, TOP + 0.02, SK_Z - 0.75], [x, 1.45, SK_Z - 0.08], [0.14, 0.16], {bevel: 0.03})
    await k.cyl('skein', 'rope', [-0.5, SK_Y, SK_Z], [0.5, SK_Y, SK_Z], 0.21, {seg: 12, chamfer: 0.04})

    // --- stop frame: two posts braced to the front beam, a cross beam with a team-colour pad
    for (const x of [0.62, -0.62]) {
        await k.beam('stop-post', 'timber', [x, TOP - 0.05, STOP_Z], [x, STOP_TOP, STOP_Z], [0.24, 0.26], {bevel: 0.04})
        await k.beam('brace', 'timber', [x, TOP + 0.02, Z1 - 0.3], [x, 1.9, STOP_Z + 0.08], [0.16, 0.18], {bevel: 0.03})
    }
    await k.beam('stop-beam', 'timber', [-0.86, STOP_TOP - 0.12, STOP_Z], [0.86, STOP_TOP - 0.12, STOP_Z], [0.28, 0.28], {bevel: 0.04})
    await k.box('pad', 'team', [0.86, 0.42, 0.18], [0, STOP_TOP - 0.14, STOP_Z - 0.2], {bevel: 0.06, seg: 2})
    for (const x of [-0.3, 0.3]) await k.box('pad-tie', 'rope', [0.07, 0.46, 0.5], [x, STOP_TOP - 0.13, STOP_Z - 0.08], {bevel: 0.015})
    // pennant on the left stop post
    await k.cyl('pole', 'timber', [-0.62, STOP_TOP, STOP_Z], [-0.62, 3.45, STOP_Z], 0.04, {seg: 6, chamfer: 0.01})
    await k.flag('pennant', 'team', [-0.66, 3.4, STOP_Z], {dir: -1})

    // --- rear windlass: bearings on the rails, a drum with rope, handspikes outside the rails
    const WL = [0, 0.98, Z0 + 0.25]
    for (const x of [RAIL_X, -RAIL_X]) await k.box('bearing', 'timber', [0.22, 0.34, 0.3], [x, TOP + 0.13, WL[2]], {bevel: 0.03})
    await k.cyl('drum', 'timber-light', [-1.0, WL[1], WL[2]], [1.0, WL[1], WL[2]], 0.1, {seg: 10})
    await k.cyl('drum-rope', 'rope', [-0.5, WL[1], WL[2]], [0.5, WL[1], WL[2]], 0.15, {seg: 10, chamfer: 0.03})
    for (const x of [0.99, -0.99]) for (const a of [0.4, 0.4 + Math.PI / 2]) {
        const c = Math.cos(a) * 0.4, sn = Math.sin(a) * 0.4
        await k.beam('handspike', 'timber-light', [x, WL[1] - sn, WL[2] - c], [x, WL[1] + sn, WL[2] + c], [0.07, 0.07], {bevel: 0.015})
    }

    // --- team shields hung on the rail sides, a pile of shot on the floor
    for (const sx of [1, -1]) await k.lathe('shield', 'team', [[0, -0.03], [0.3, -0.03], [0.34, 0], [0.3, 0.03], [0, 0.03]], [sx * (RAIL_X + 0.15), 0.72, 0.42], {dir: [sx, 0, 0], seg: 12})
    for (const sx of [1, -1]) await k.lathe('boss', 'iron', [[0, 0], [0.09, 0], [0.06, 0.05], [0, 0.06]], [sx * (RAIL_X + 0.17), 0.72, 0.42], {dir: [sx, 0, 0], seg: 8})
    for (const [x, z, r] of [[-0.35, 1.25, 0.2], [0.05, 1.2, 0.19], [0.4, 1.3, 0.2], [-0.15, 1.55, 0.18], [0.25, 1.58, 0.17], [0.05, 1.38, 0.17]]) {
        const y = TOP + r * 0.9 + (z === 1.38 ? 0.26 : 0)
        await k.ball('shot', 'stone', r, [x, y, z])
    }

    // --- wheels on two axles
    for (const [i, z] of WZ.entries()) {
        const axle = await k.cyl('axle', 'timber', [-WX - 0.1, WR, z], [WX + 0.1, WR, z], 0.08, {seg: 8})
        const wl = await k.wheel('wheel', [WX, WR, z], {r: WR}), wr = await k.wheel('wheel', [-WX, WR, z], {r: WR})
        await k.group(`mangonel-wheels-${i ? 'r' : 'f'}`, [0, WR, z], [axle, wl, wr])
    }

    // --- the arm: squared timber through the skein, iron bands, the bucket with its rock, the winch rope
    const d = [0, Math.sin(ARM_ANG), -Math.cos(ARM_ANG)], u = [0, Math.cos(ARM_ANG), Math.sin(ARM_ANG)]
    const at = t => PIV.map((v, i) => v + d[i] * t)
    const up = (p, h) => p.map((v, i) => v + u[i] * h)
    const arm = []
    arm.push(await k.beam('arm', 'timber-light', at(-0.22), at(ARM_LEN), [0.24, 0.24], {bevel: 0.04}))
    for (const t of [0.42, 1.4]) arm.push(await k.beam('band', 'iron', at(t - 0.04), at(t + 0.04), [0.29, 0.29], {bevel: 0.015}))
    const bc = at(ARM_LEN - 0.26)
    arm.push(await k.lathe('bucket', 'timber', [[0, 0], [0.22, 0], [0.42, 0.14], [0.46, 0.34], [0.38, 0.35], [0.34, 0.17], [0.19, 0.1], [0, 0.1]], up(bc, 0.1), {dir: u, seg: 12}))
    arm.push(await k.lathe('bucket-band', 'iron', [[0.43, 0.2], [0.465, 0.2], [0.48, 0.29], [0.45, 0.29]], up(bc, 0.1), {dir: u, seg: 12, closed: true}))
    arm.push(await k.ball('rock', 'stone', 0.3, up(bc, 0.4), {sub: 1}))
    arm.push(await k.rope('winch-rope', 'rope', [up(at(ARM_LEN - 0.5), -0.08), [0, WL[1] + 0.1, WL[2] + 0.06]], 0.04))
    await k.group('mangonel-arm', PIV, arm)

    await k.deliver('mangonel', ['mangonel-arm', 'mangonel-wheels-*'])
}
