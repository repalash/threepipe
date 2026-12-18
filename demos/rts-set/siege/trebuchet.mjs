/**
 * trebuchet: a counterweight trebuchet at rest. Two tall A-frames with king posts and side shores stand on long base
 * skids; the beam turns on an iron axle at the apex, the counterweight box (team panels, heaped with stones) hanging
 * low between the frames and the long arm standing up and back, its sling hanging from the tip with a stone in the
 * pouch. A windlass at the rear, shot piled on the decks.
 * Moving part: `trebuchet-arm` (pivot on the axle; the box and the sling ride on it).
 */
import {kit, add} from './h.mjs'

const SX = 1.0, SKID = [0.3, 0.32], SZ0 = -3.3, SZ1 = 3.3, SY = 0.16
const CY = 0.44, CTOP = CY + 0.13 // cross beams on the skids
const P = [0, 4.6, 0.3], APEX = 4.78
const ARM_L = 4.7, ARM_A = 25 * Math.PI / 180 // long arm: length, lean back from vertical
const TIP = [0, 4.6 + ARM_L * Math.cos(ARM_A), 0.3 - ARM_L * Math.sin(ARM_A)]
const SHORT = 1.5

export default async s => {
    const k = kit(s)
    // --- base: skids, cross beams (the one under the apex runs out to the side shores), a deck
    for (const x of [SX, -SX]) await k.beam('skid', 'timber', [x, SY, SZ0], [x, SY, SZ1], SKID, {bevel: 0.04})
    for (const z of [SZ0 + 0.2, -2.1, -1.0, 2.42, SZ1 - 0.2]) await k.beam('cross', 'timber', [-1.22, CY, z], [1.22, CY, z], [0.24, 0.26], {bevel: 0.04})
    await k.beam('sill', 'timber', [-2.1, CY - 0.1, P[2]], [2.1, CY - 0.1, P[2]], [0.3, 0.3], {bevel: 0.04})
    for (let i = 0; i < 4; i++) await k.box('deck', 'timber-light', [1.5, 0.07, 0.34], [0, CTOP + 0.035, -2.3 + i * 0.37], {bevel: 0.015})
    for (const x of [SX, -SX]) for (const z of [SZ0 + 0.2, SZ1 - 0.2, P[2]]) await k.box('strap', 'iron', [0.36, 0.05, 0.34], [x, SY + 0.17, z], {bevel: 0.012})

    // --- the two A-frames: legs, king post, a tie beam, side shores; bearing blocks at the apex
    for (const x of [SX, -SX]) {
        await k.beam('leg', 'timber', [x, SY + 0.1, 2.75], [x, APEX - 0.1, P[2] + 0.12], [0.26, 0.28], {bevel: 0.04})
        await k.beam('leg', 'timber', [x, SY + 0.1, -2.15], [x, APEX - 0.1, P[2] - 0.12], [0.26, 0.28], {bevel: 0.04})
        await k.beam('king', 'timber', [x, CY, P[2]], [x, APEX, P[2]], [0.28, 0.3], {bevel: 0.04})
        await k.beam('tie', 'timber', [x, 2.0, -1.3], [x, 2.0, 1.9], [0.2, 0.22], {bevel: 0.03})
        await k.beam('shore', 'timber', [x * 2.0, CY + 0.05, P[2]], [x * 1.05, 3.0, P[2]], [0.2, 0.22], {bevel: 0.03})
        await k.box('bearing', 'timber', [0.42, 0.34, 0.6], [x, APEX + 0.05, P[2]], {bevel: 0.05})
        await k.box('bearing-cap', 'iron', [0.46, 0.06, 0.4], [x, APEX + 0.24, P[2]], {bevel: 0.015})
        for (const y of [1.0, 3.4]) await k.box('band', 'iron', [0.34, 0.08, 0.36], [x, y, P[2]], {bevel: 0.015})
        // team banner on a pole above each apex
        await k.cyl('pole', 'timber', [x, APEX + 0.2, P[2] - 0.2], [x, APEX + 1.6, P[2] - 0.2], 0.045, {seg: 6, chamfer: 0.01})
        await k.flag('banner', 'team', [x + Math.sign(x) * 0.04, APEX + 1.55, P[2] - 0.2], {dir: Math.sign(x), w: 0.85, h: 0.5})
    }
    await k.cyl('axle', 'iron', [-SX - 0.32, P[1], P[2]], [SX + 0.32, P[1], P[2]], 0.09, {seg: 8, chamfer: 0.02})

    // --- rear windlass: posts on the skid ends, a drum, a spoked hand wheel each side
    const WZ = SZ0 + 0.2, WY = 0.95
    for (const x of [SX - 0.1, -SX + 0.1]) await k.beam('wpost', 'timber', [x, CTOP - 0.02, WZ], [x, WY + 0.25, WZ], [0.22, 0.24], {bevel: 0.03})
    await k.cyl('drum', 'timber-light', [-SX - 0.2, WY, WZ], [SX + 0.2, WY, WZ], 0.12, {seg: 10})
    await k.cyl('drum-rope', 'rope', [-0.45, WY, WZ], [0.45, WY, WZ], 0.17, {seg: 10, chamfer: 0.03})
    for (const x of [SX + 0.32, -SX - 0.32]) await k.wheel('handwheel', [x, WY, WZ], {r: 0.62, w: 0.12, spokes: 8, hub: 0.1, hubLen: 0.24, rimDepth: 0.09})
    // a pile of shot by the front of the frame
    for (const [x, z, r, y] of [[-0.35, 2.55, 0.24, 0], [0.15, 2.5, 0.25, 0], [0.55, 2.65, 0.22, 0], [-0.1, 2.95, 0.22, 0], [0.4, 3.0, 0.2, 0], [0.1, 2.72, 0.21, 0.3]]) {
        await k.ball('shot', 'stone', r, [x, CTOP + r * 0.85 + y, z])
    }
    for (const [x, z, r] of [[-0.3, -1.95, 0.24], [0.25, -2.05, 0.23], [0, -1.55, 0.22]]) await k.ball('shot', 'stone', r, [x, CTOP + 0.07 + r * 0.85, z])
    for (let i = 0; i < 3; i++) await k.box('shot-plank', 'timber-light', [1.6, 0.07, 0.3], [0, CTOP + 0.035 - 0.0, 2.45 + i * 0.32], {bevel: 0.015})

    // --- the arm: a tapered beam on the axle, iron bands, the counterweight box, the sling and its stone
    const L = TIP.map((v, i) => v - P[i]), LL = Math.hypot(...L), dL = L.map(v => v / LL)
    const at = t => P.map((v, i) => v + dL[i] * t)
    const S = at(-SHORT)
    const arm = []
    arm.push(await k.cyl('beam', 'timber-light', at(-SHORT - 0.12), at(LL + 0.12), 0.3, {r2: 0.17, seg: 4, roll: Math.PI / 4, chamfer: 0.03}))
    for (const t of [-0.45, 0.45, 2.2]) arm.push(await k.cyl('beam-band', 'iron', at(t - 0.05), at(t + 0.05), 0.32 - t * 0.022, {seg: 4, roll: Math.PI / 4, chamfer: 0.01}))
    arm.push(await k.cyl('hinge', 'iron', [-0.62, S[1], S[2]], [0.62, S[1], S[2]], 0.07, {seg: 8, chamfer: 0.015}))
    // the box hangs from the hinge on two hangers
    const BW = 1.4, BH = 1.25, BD = 1.2, BY = S[1] - 0.45 - BH / 2
    for (const x of [0.56, -0.56]) arm.push(await k.beam('hanger', 'timber', [x, S[1] + 0.08, S[2]], [x, BY + BH / 2 - 0.05, S[2]], [0.12, 0.2], {bevel: 0.025}))
    arm.push(await k.box('cw-box', 'timber', [BW, BH, BD], [0, BY, S[2]], {bevel: 0.05}))
    for (const z of [1, -1]) arm.push(await k.box('cw-panel', 'team', [BW - 0.3, BH - 0.32, 0.06], [0, BY, S[2] + z * (BD / 2 + 0.02)], {bevel: 0.02}))
    for (const x of [1, -1]) arm.push(await k.box('cw-side', 'timber-light', [0.06, BH - 0.32, BD - 0.3], [x * (BW / 2 + 0.02), BY, S[2]], {bevel: 0.02}))
    for (const y of [BY - BH / 2 + 0.1, BY + BH / 2 - 0.1]) arm.push(await k.box('cw-band', 'iron', [BW + 0.08, 0.1, BD + 0.08], [0, y, S[2]], {bevel: 0.02}))
    for (const [x, z, r] of [[-0.35, -0.25, 0.26], [0.3, -0.2, 0.27], [0, 0.25, 0.28], [-0.4, 0.3, 0.22], [0.42, 0.3, 0.22]]) {
        arm.push(await k.ball('cw-stone', 'stone', r, [x, BY + BH / 2 - 0.02, S[2] + z]))
    }
    // sling: two ropes hanging from the tip to a pouch holding the stone
    const tip = at(LL + 0.05), pouch = [0, tip[1] - 2.3, tip[2] - 0.12]
    for (const x of [0.27, -0.27]) arm.push(await k.rope('sling', 'rope', [add(tip, [x * 0.3, 0, 0]), [x, pouch[1] + 0.17, pouch[2]]], 0.035))
    arm.push(await k.lathe('pouch', 'rope', [[0, 0], [0.22, 0.02], [0.32, 0.16], [0.27, 0.18], [0.18, 0.08], [0, 0.07]], pouch, {seg: 10}))
    arm.push(await k.ball('sling-stone', 'stone', 0.26, add(pouch, [0, 0.24, 0])))
    await k.group('trebuchet-arm', P, arm)

    await k.deliver('trebuchet', ['trebuchet-arm'])
}
