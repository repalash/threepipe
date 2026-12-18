/**
 * siege-tower: a tall tapering timber tower on four wheels. Open braced frame on the sides and back, the front covered
 * in lashed hides with a long team banner, a crenellated fighting top with team shields and a flag, and the drawbridge
 * raised against the top storey. A ladder leans on the back.
 * Moving parts: `siege-tower-bridge` (hinge at its bottom edge, lowers forward about x), `siege-tower-wheels-f/-r`.
 */
import {kit} from './h.mjs'

const Y0 = 0.8, YT = 8.0, LV = [0.8, 3.2, 5.6, 8.0]
const HX0 = 1.5, HZ0 = 1.6, HX1 = 1.15, HZ1 = 1.2
const hx = y => HX0 + (HX1 - HX0) * (y - Y0) / (YT - Y0)
const hz = y => HZ0 + (HZ1 - HZ0) * (y - Y0) / (YT - Y0)
const WR = 0.72, WX = 1.8, WZ = [1.15, -1.15]
const BR_Y0 = 5.72, BR_H = 2.05, BR_W = 1.7

export default async s => {
    const k = kit(s)
    const P = (sx, y, sz, o = 0) => [sx * (hx(y) + o), y, sz * (hz(y) + o)]

    // --- base: sills on the axles
    for (const x of [HX0, -HX0]) await k.beam('sill', 'timber', [x, 0.66, -HZ0 - 0.15], [x, 0.66, HZ0 + 0.15], [0.3, 0.3], {bevel: 0.04})
    for (const z of [HZ0, -HZ0, 0]) await k.beam('cross-sill', 'timber', [-HX0 - 0.15, 0.7, z], [HX0 + 0.15, 0.7, z], [0.26, 0.26], {bevel: 0.04})

    // --- frame: four raking corner posts, girts round each level, X braces on the sides and back
    for (const sx of [1, -1]) for (const sz of [1, -1]) await k.beam('post', 'timber', P(sx, 0.62, sz), P(sx, YT + 0.12, sz), [0.3, 0.3], {bevel: 0.045})
    for (const y of LV) {
        for (const sz of [1, -1]) await k.beam('girt', 'timber', P(-1, y, sz, -0.01), P(1, y, sz, -0.01), [0.22, 0.24], {bevel: 0.035, ext: 0.12})
        for (const sx of [1, -1]) await k.beam('girt', 'timber', P(sx, y, -1, 0.02), P(sx, y, 1, 0.02), [0.22, 0.24], {bevel: 0.035, ext: 0.12})
    }
    for (let i = 0; i < 3; i++) {
        const a = LV[i] + 0.1, b = LV[i + 1] - 0.1
        for (const sx of [1, -1]) {
            await k.beam('brace', 'timber-light', P(sx, a, -1, 0.04), P(sx, b, 1, 0.04), [0.14, 0.14], {bevel: 0})
            await k.beam('brace', 'timber-light', P(sx, a, 1, 0.08), P(sx, b, -1, 0.08), [0.14, 0.14], {bevel: 0})
        }
        await k.beam('brace', 'timber-light', P(-1, a, -1, 0.04), P(1, b, -1, 0.04), [0.14, 0.14], {bevel: 0})
        await k.beam('brace', 'timber-light', P(1, a, -1, 0.08), P(-1, b, -1, 0.08), [0.14, 0.14], {bevel: 0})
    }

    // --- front: hides on each storey (an opening for the bridge on the top one), lashings, a long team banner
    const hide = (x0, x1, y0, y1, h = 0) => k.hexa('hide', 'leather', (sx, sy, sz) => {
        const y = sy < 0 ? y0 : y1, w = hx(y) - 0.1, x = sx < 0 ? Math.max(x0, -w) : Math.min(x1, w)
        return [x, y, hz(y) + (sz < 0 ? 0.07 : 0.17) + h]
    }, {bevel: 0.02})
    await hide(-9, 9, LV[0] + 0.05, LV[1] + 0.05)
    await hide(-9, 9, LV[1] + 0.05, LV[2] + 0.05, 0.02)
    for (const [x0, x1] of [[-9, -BR_W / 2 - 0.02], [BR_W / 2 + 0.02, 9]]) await hide(x0, x1, LV[2] + 0.05, YT - 0.1)
    for (const x of [-0.55, 0.55]) await k.beam('lash', 'rope', [x, LV[0] + 0.1, hz(LV[0] + 0.1) + 0.2], [x, LV[2], hz(LV[2]) + 0.2], [0.06, 0.06], {bevel: 0})
    for (const y of [2.0, 4.4]) await k.beam('lash', 'rope', P(-1, y, 1, 0.2), P(1, y, 1, 0.2), [0.06, 0.06], {bevel: 0, ext: 0.05})
    await k.hexa('banner', 'team', (sx, sy, sz) => {
        const y = sy < 0 ? 1.35 : 4.9
        return [sx * 0.48, y, hz(y) + (sz < 0 ? 0.24 : 0.29)]
    }, {bevel: 0.015})
    await k.beam('banner-rod', 'timber', [-0.62, 4.95, hz(4.95) + 0.3], [0.62, 4.95, hz(4.95) + 0.3], [0.08, 0.08], {bevel: 0})
    // a pulley beam over the bridge (its ropes run inside)
    await k.beam('pulley-beam', 'timber', [0, YT + 0.3, hz(YT) - 0.2], [0, YT + 0.3, hz(YT) + 0.55], [0.2, 0.22], {bevel: 0.03})

    // --- fighting top: deck, parapet boards with merlons, team shields on the front, a flag
    await k.box('deck', 'timber-light', [2 * HX1 + 0.3, 0.12, 2 * HZ1 + 0.3], [0, YT + 0.12, 0], {bevel: 0.03})
    const PH = 0.55, py = YT + 0.18 + PH / 2
    for (const sz of [1, -1]) await k.box('parapet', 'timber-light', [2 * HX1 + 0.3, PH, 0.1], [0, py, sz * (HZ1 + 0.1)], {bevel: 0.025})
    for (const sx of [1, -1]) await k.box('parapet', 'timber-light', [0.1, PH, 2 * HZ1 + 0.1], [sx * (HX1 + 0.1), py, 0], {bevel: 0.025})
    for (const t of [-1, 0, 1]) {
        for (const sz of [1, -1]) await k.box('merlon', 'timber-light', [0.5, 0.45, 0.14], [t * 0.95, py + PH / 2 + 0.22, sz * (HZ1 + 0.1)], {bevel: 0.025})
        for (const sx of [1, -1]) await k.box('merlon', 'timber-light', [0.14, 0.45, 0.5], [sx * (HX1 + 0.1), py + PH / 2 + 0.22, t * 1.0], {bevel: 0.025})
    }
    for (const x of [-0.9, 0.9]) {
        await k.lathe('shield', 'team', [[0, -0.03], [0.32, -0.03], [0.36, 0.01], [0.32, 0.04], [0, 0.04]], [x, py + 0.05, HZ1 + 0.2], {dir: [0, 0, 1], seg: 12})
        await k.lathe('boss', 'iron', [[0, 0], [0.09, 0], [0.06, 0.05], [0, 0.06]], [x, py + 0.05, HZ1 + 0.23], {dir: [0, 0, 1], seg: 8})
    }
    await k.cyl('pole', 'timber', [-HX1 + 0.1, YT + 0.2, -HZ1 + 0.1], [-HX1 + 0.1, YT + 2.3, -HZ1 + 0.1], 0.055, {seg: 6, chamfer: 0.01})
    await k.flag('flag', 'team', [-HX1 + 0.15, YT + 2.25, -HZ1 + 0.1], {w: 1.1, h: 0.62, notch: 0.28})

    // --- a ladder leaning on the back, up to the first floor
    const L0 = [0, 0.02, -HZ0 - 0.95], L1 = [0, LV[1] + 0.3, -hz(LV[1]) - 0.2]
    for (const x of [0.3, -0.3]) await k.beam('ladder-rail', 'timber-light', [x, L0[1], L0[2]], [x, L1[1], L1[2]], [0.08, 0.1], {bevel: 0})
    for (let i = 1; i < 7; i++) {
        const t = i / 7.2, y = L0[1] + (L1[1] - L0[1]) * t, z = L0[2] + (L1[2] - L0[2]) * t
        await k.beam('rung', 'timber-light', [-0.34, y, z], [0.34, y, z], [0.06, 0.06], {bevel: 0})
    }

    // --- wheels
    for (const [i, z] of WZ.entries()) {
        const axle = await k.cyl('axle', 'timber', [-WX - 0.1, WR, z], [WX + 0.1, WR, z], 0.09, {seg: 8})
        const wl = await k.wheel('wheel', [WX, WR, z], {r: WR, w: 0.22, spokes: 8, hub: 0.15}), wr = await k.wheel('wheel', [-WX, WR, z], {r: WR, w: 0.22, spokes: 8, hub: 0.15})
        await k.group(`siege-tower-wheels-${i ? 'r' : 'f'}`, [0, WR, z], [axle, wl, wr])
    }

    // --- the drawbridge, raised: planks, battens, iron hinge straps; hinge at its bottom edge
    const bz = hz(BR_Y0) + 0.2, br = []
    br.push(await k.box('bridge', 'timber-light', [BR_W, BR_H, 0.12], [0, BR_Y0 + BR_H / 2, bz], {bevel: 0.03}))
    for (const y of [0.35, 1.0, 1.7]) br.push(await k.box('bridge-batten', 'timber', [BR_W - 0.1, 0.14, 0.07], [0, BR_Y0 + y, bz + 0.09], {bevel: 0.02}))
    for (const x of [-0.55, 0.55]) br.push(await k.box('bridge-strap', 'iron', [0.12, 0.7, 0.05], [x, BR_Y0 + 0.4, bz + 0.15], {bevel: 0.012}))
    br.push(await k.cyl('bridge-hinge', 'iron', [-BR_W / 2, BR_Y0, bz], [BR_W / 2, BR_Y0, bz], 0.07, {seg: 8, chamfer: 0.015}))
    await k.group('siege-tower-bridge', [0, BR_Y0, bz], br)

    await k.deliver('siege-tower', ['siege-tower-bridge', 'siege-tower-wheels-*'])
}
