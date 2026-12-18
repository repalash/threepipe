/**
 * supply-cart: a two-wheeled army supply cart, resting on its prop leg. A plank bed with staked side boards, long
 * shafts forward (+z), loaded with grain sacks, barrels and a crate under a team tarp, a team pennant at the back.
 * Moving part: `supply-cart-wheels` (pivot on the axle).
 */
import {kit} from './h.mjs'

const WR = 0.66, WX = 1.0, BED_Y = 0.98, BZ0 = -1.25, BZ1 = 0.95, BW = 1.4

export default async s => {
    const k = kit(s)
    const barrel = async (at, dir = [0, 1, 0], h = 0.66, r = 0.25) => {
        await k.lathe('barrel', 'timber-light', [[0, 0], [r * 0.82, 0], [r, h / 2], [r * 0.82, h], [0, h]], at, {dir, seg: 9})
        for (const t of [0.18, 0.82]) {
            const y = h * t, rr = r * (0.82 + 0.18 * (1 - Math.abs(t - 0.5) * 2)) + 0.005
            await k.lathe('hoop', 'iron', [[rr - 0.01, y - 0.035], [rr + 0.02, y], [rr - 0.01, y + 0.035]], at, {dir, seg: 9, closed: true})
        }
    }
    const sack = (at, dir) => k.lathe('sack', 'cloth', [[0, 0], [0.2, 0.01], [0.27, 0.14], [0.25, 0.38], [0.12, 0.5], [0.08, 0.56], [0.12, 0.62], [0, 0.63]], at, {dir, seg: 7})

    // --- chassis: two long side beams that run on as the shafts, cross bars, a prop leg under the shafts
    for (const sx of [1, -1]) {
        await k.beam('side-beam', 'timber', [sx * 0.55, BED_Y - 0.12, BZ0], [sx * 0.55, BED_Y - 0.12, BZ1], [0.16, 0.18], {bevel: 0})
        await k.beam('shaft', 'timber', [sx * 0.55, BED_Y - 0.12, BZ1 - 0.05], [sx * 0.42, 0.42, 2.75], [0.13, 0.14], {bevel: 0.03})
    }
    for (const z of [BZ0 + 0.1, BZ1 - 0.1]) await k.beam('bar', 'timber', [-0.66, BED_Y - 0.12, z], [0.66, BED_Y - 0.12, z], [0.14, 0.14], {bevel: 0})
    await k.beam('shaft-bar', 'timber', [-0.48, 0.66, 1.85], [0.48, 0.66, 1.85], [0.1, 0.1], {bevel: 0.02})
    for (const sx of [1, -1]) await k.beam('prop', 'timber', [sx * 0.47, 0.6, 2.1], [sx * 0.52, 0.0, 2.25], [0.1, 0.1], {bevel: 0.02})

    // --- bed: floor, staked side boards, a low tail board and a front board
    await k.box('floor', 'timber-light', [BW, 0.07, BZ1 - BZ0], [0, BED_Y - 0.01, (BZ0 + BZ1) / 2], {bevel: 0.02})
    for (const sx of [1, -1]) {
        for (const y of [BED_Y + 0.16, BED_Y + 0.4]) await k.box('side-board', 'timber-light', [0.06, 0.17, BZ1 - BZ0 + 0.1], [sx * (BW / 2 + 0.04), y, (BZ0 + BZ1) / 2], {bevel: 0.02})
        for (const z of [BZ0 + 0.05, -0.15, BZ1 - 0.05]) await k.box('stake', 'timber', [0.09, 0.62, 0.1], [sx * (BW / 2 + 0.1), BED_Y + 0.24, z], {bevel: 0})
    }
    await k.box('tail-board', 'timber-light', [BW + 0.14, 0.24, 0.06], [0, BED_Y + 0.15, BZ0 - 0.02], {bevel: 0.02})
    await k.box('front-board', 'timber-light', [BW + 0.14, 0.5, 0.06], [0, BED_Y + 0.28, BZ1 + 0.02], {bevel: 0.02})

    // --- load: barrels at the back, sacks in the middle, a crate at the front under a team tarp, a pennant
    const F = BED_Y + 0.025
    await barrel([0.36, F, -0.95])
    await barrel([-0.3, F, -0.9])
    await sack([-0.66, F + 0.25, -0.28], [1, 0, 0.05])
    await sack([0.04, F + 0.25, -0.3], [1, 0, -0.06])
    await sack([0.05, F + 0.7, -0.62], [0.18, 0.12, 1])
    await sack([-0.25, F, 0.4], [0, 1, 0])
    await k.box('crate', 'timber', [0.62, 0.5, 0.5], [0.3, F + 0.25, 0.6], {bevel: 0.03})
    for (const y of [0.12, 0.38]) await k.box('crate-slat', 'timber-light', [0.66, 0.07, 0.54], [0.3, F + y, 0.6], {bevel: 0.015})
    await k.box('tarp', 'team', [0.86, 0.1, 0.72], [0.22, F + 0.53, 0.55], {rot: [0, 0.12, -0.06], bevel: 0.04, seg: 1})
    await k.box('tarp-fold', 'team', [0.1, 0.42, 0.7], [0.66, F + 0.35, 0.56], {rot: [0, 0.12, 0], bevel: 0.04, seg: 1})
    await k.box('tarp-rope', 'rope', [0.95, 0.05, 0.06], [0.2, F + 0.6, 0.55], {rot: [0, 0.12, -0.06], bevel: 0.01})
    await k.cyl('pole', 'timber', [-BW / 2 - 0.1, BED_Y + 0.5, BZ0 + 0.05], [-BW / 2 - 0.1, BED_Y + 1.75, BZ0 + 0.05], 0.035, {seg: 6, chamfer: 0.01})
    await k.flag('pennant', 'team', [-BW / 2 - 0.13, BED_Y + 1.7, BZ0 + 0.05], {dir: -1, w: 0.6, h: 0.36})

    // --- wheels
    const axle = await k.cyl('axle', 'timber', [-WX - 0.12, WR, 0], [WX + 0.12, WR, 0], 0.08, {seg: 8})
    const wl = await k.wheel('wheel', [WX, WR, 0], {r: WR, spokes: 8, seg: 10}), wr = await k.wheel('wheel', [-WX, WR, 0], {r: WR, spokes: 8, seg: 10})
    await k.group('supply-cart-wheels', [0, WR, 0], [axle, wl, wr])

    await k.deliver('supply-cart', ['supply-cart-wheels'])
}
