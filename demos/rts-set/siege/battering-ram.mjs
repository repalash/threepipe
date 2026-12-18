/**
 * battering-ram: a wheeled timber gallery under a steep gabled roof of lashed hides, a team cloth over the ridge and a
 * team shield on the front gable. The iron-headed ram log hangs on ropes from two collar ties and swings fore and aft.
 * Moving parts: `battering-ram-ram` (pivot on the hanger line, between the collar ties), `battering-ram-wheels-f/-r`.
 */
import {kit} from './h.mjs'

const SX = 1.0, SY = 0.62, SILL = [0.24, 0.28], STOP = SY + SILL[1] / 2, ZL = 2.5
const RIDGE = [0, 3.0], EAVE = [1.4, 1.55], ZR = 2.62 // roof underside line, roof half length
const WR = 0.5, WX = 1.28, WZ = [1.55, -1.55]
const LOG_Y = 1.25, PIV = [0, 2.45, 0]

export default async s => {
    const k = kit(s)
    const SL = Math.hypot(EAVE[0] - RIDGE[0], EAVE[1] - RIDGE[1])
    const d = [(EAVE[0] - RIDGE[0]) / SL, (EAVE[1] - RIDGE[1]) / SL], n = [-d[1], d[0]]
    // a point on the +x (sx 1) or -x roof side: u along the slope from the ridge, h out of the roof underside
    const rp = (sx, u, h, z) => [sx * (RIDGE[0] + d[0] * u + n[0] * h), RIDGE[1] + d[1] * u + n[1] * h, z]

    // --- chassis: sills, cross beams, posts, wall plates
    for (const x of [SX, -SX]) await k.beam('sill', 'timber-light', [x, SY, -ZL], [x, SY, ZL], SILL, {bevel: 0.04})
    for (const z of [ZL - 0.2, -ZL + 0.2]) await k.beam('cross', 'timber-light', [-1.12, SY + 0.02, z], [1.12, SY + 0.02, z], [0.22, 0.24], {bevel: 0.035})
    for (const x of [SX, -SX]) {
        for (const z of [ZL - 0.3, 0, -ZL + 0.3]) await k.beam('post', 'timber-light', [x, STOP - 0.04, z], [x, 1.86, z], [0.2, 0.22], {bevel: 0.035})
        for (const z of [ZL - 0.3, -ZL + 0.3]) await k.beam('brace', 'timber-light', [x, STOP, z * 0.62], [x, 1.7, z * 0.92], [0.12, 0.14], {bevel: 0.025})
        await k.beam('plate', 'timber-light', [x, 1.86, -ZR], [x, 1.86, ZR], [0.22, 0.2], {bevel: 0.035})
        for (const z of [ZL - 0.2, -ZL + 0.2]) await k.box('strap', 'iron', [0.3, 0.05, 0.3], [x, STOP + 0.02, z], {bevel: 0.012})
    }

    // --- roof: rafters, collar ties (the ram hangs from them), boarded slabs, hides lashed down, team ridge cloth
    for (const z of [ZR, 1.0, -1.0, -ZR]) for (const sx of [1, -1]) await k.beam('rafter', 'timber', rp(sx, -0.08, -0.1, z), rp(sx, SL + 0.12, -0.1, z), [0.16, 0.2], {bevel: 0.03})
    for (const z of [1.0, -1.0]) await k.beam('collar', 'timber', [-0.62, PIV[1], z], [0.62, PIV[1], z], [0.18, 0.2], {bevel: 0.03})
    for (const sx of [1, -1]) {
        await k.beam('slab', 'timber', rp(sx, -0.04, 0.06, 0), rp(sx, SL + 0.16, 0.06, 0), [ZR * 2 - 0.08, 0.12], {bevel: 0.03})
        const hides = [[-1.72, 0.15, 0.06], [0, 0.17, -0.04], [1.72, 0.15, 0.1]]
        for (const [z, h, e] of hides) await k.beam('hide', 'leather', rp(sx, 0.05, h, z), rp(sx, SL + 0.2 + e, h, z), [1.82, 0.06], {bevel: 0.025})
        for (const z of [-0.88, 0.88]) await k.beam('lash', 'rope', rp(sx, 0.55, 0.235, z), rp(sx, SL + 0.14, 0.235, z), [0.07, 0.06], {bevel: 0})
        for (const u of [0.95, 1.65]) await k.beam('lash', 'rope', rp(sx, u, 0.235, -ZR + 0.05), rp(sx, u, 0.235, ZR - 0.05), [0.06, 0.06], {bevel: 0})
        await k.beam('ridge-cloth', 'team', rp(sx, -0.05, 0.25, 0), rp(sx, 0.62, 0.25, 0), [ZR * 2 - 0.2, 0.05], {bevel: 0.02})
    }
    await k.cyl('ridge', 'timber', [0, RIDGE[1] + 0.24, -ZR - 0.12], [0, RIDGE[1] + 0.24, ZR + 0.12], 0.13, {seg: 8})

    // --- front gable boarded, a team shield on it, a pennant on the ridge end
    await k.prism('gable', 'timber-light', [[-1.12, 1.82], [1.12, 1.82], [0, 2.93], [0, 2.93]], ZL - 0.06, ZL + 0.06, {bevel: 0.025})
    for (const x of [-0.6, 0, 0.6]) await k.beam('gable-batten', 'timber', [x, 1.85, ZL + 0.08], [x, 2.88 - Math.abs(x) * 0.95, ZL + 0.08], [0.1, 0.05], {bevel: 0.015})
    await k.lathe('shield', 'team', [[0, -0.03], [0.4, -0.03], [0.45, 0.01], [0.4, 0.05], [0, 0.05]], [0, 2.22, ZL + 0.14], {dir: [0, 0, 1], seg: 14})
    await k.lathe('boss', 'iron', [[0, 0], [0.11, 0], [0.08, 0.06], [0, 0.08]], [0, 2.22, ZL + 0.18], {dir: [0, 0, 1], seg: 8})
    await k.cyl('pole', 'timber', [0, RIDGE[1] + 0.3, ZR + 0.1], [0, RIDGE[1] + 1.25, ZR + 0.1], 0.04, {seg: 6, chamfer: 0.01})
    await k.flag('pennant', 'team', [0.05, RIDGE[1] + 1.2, ZR + 0.1], {w: 0.65, h: 0.38})

    // --- story props at the rear: a water bucket against fire arrows, a rolled spare hide
    await k.lathe('bucket', 'timber', [[0, 0], [0.17, 0], [0.21, 0.32], [0.17, 0.32], [0.15, 0.06], [0, 0.06]], [0.6, STOP + 0.02, -ZL + 0.2], {seg: 10})
    await k.lathe('bucket-band', 'iron', [[0.185, 0.2], [0.215, 0.2], [0.22, 0.26], [0.19, 0.26]], [0.6, STOP + 0.02, -ZL + 0.2], {seg: 10, closed: true})
    await k.cyl('hide-roll', 'leather', [-0.85, STOP + 0.15, -ZL + 0.2], [0.15, STOP + 0.15, -ZL + 0.2], 0.15, {seg: 8, chamfer: 0.04})
    for (const x of [-0.6, -0.1]) await k.cyl('hide-tie', 'rope', [x - 0.04, STOP + 0.15, -ZL + 0.2], [x + 0.04, STOP + 0.15, -ZL + 0.2], 0.165, {seg: 8, chamfer: 0.01})

    // --- wheels
    for (const [i, z] of WZ.entries()) {
        const axle = await k.cyl('axle', 'timber', [-WX - 0.1, WR, z], [WX + 0.1, WR, z], 0.08, {seg: 8})
        const wl = await k.wheel('wheel', [WX, WR, z], {r: WR}), wr = await k.wheel('wheel', [-WX, WR, z], {r: WR})
        await k.group(`battering-ram-wheels-${i ? 'r' : 'f'}`, [0, WR, z], [axle, wl, wr])
    }

    // --- the ram: log, iron head and collar, iron bands, rope slings up to the collar ties
    const ram = []
    ram.push(await k.cyl('log', 'timber', [0, LOG_Y, -2.4], [0, LOG_Y, 2.72], 0.24, {seg: 10, chamfer: 0.05}))
    ram.push(await k.lathe('head', 'iron', [[0, 0], [0.3, 0], [0.34, 0.09], [0.31, 0.3], [0.21, 0.5], [0, 0.57]], [0, LOG_Y, 2.66], {dir: [0, 0, 1], seg: 10}))
    for (const z of [2.42, -1.75, -2.3]) ram.push(await k.cyl('ram-band', 'iron', [0, LOG_Y, z - 0.05], [0, LOG_Y, z + 0.05], 0.27, {seg: 8, chamfer: 0.015}))
    for (const z of [1.0, -1.0]) {
        ram.push(await k.cyl('ram-sling', 'rope', [0, LOG_Y, z - 0.06], [0, LOG_Y, z + 0.06], 0.275, {seg: 10, chamfer: 0.02}))
        for (const x of [0.14, -0.14]) ram.push(await k.rope('hanger', 'rope', [[x, PIV[1] + 0.02, z], [x * 0.6, LOG_Y + 0.24, z]], 0.035))
    }
    await k.group('battering-ram-ram', PIV, ram)

    await k.deliver('battering-ram', ['battering-ram-ram', 'battering-ram-wheels-*'])
}
