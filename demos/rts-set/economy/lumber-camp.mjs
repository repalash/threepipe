// lumber-camp: an open timber shed with a plank roof and a team ridge cloth over a plank stack, a big log pile showing
// its end grain, a saw horse with a log and a bow saw, a chopping stump with an axe, a team banner on a pole.
// 3x3 tiles (6 x 6 m), front +z.
import {kit} from './kit.mjs'

export default async s => {
    const k = kit(s)
    // the yard: a low packed-earth pad with a timber kerb
    await k.box('dirt', [5.9, 0.12, 5.9], [0, 0, 0], {bevel: 0.05})

    // ---- the shed at the back: six posts on stone pads... (dirt pads), plates, braces, a plank gable roof
    const SX = 2.35, Z0 = -2.4, Z1 = -0.2, EAVE = 2.75, RIDGE = 4.05
    const zc = (Z0 + Z1) / 2, d = Z1 - Z0
    for (const x of [-SX, 0, SX]) for (const z of [Z0, Z1]) {
        await k.box('timber', [0.3, EAVE - 0.12, 0.3], [x, 0.12, z], {bevel: 0.04})
        if (x !== 0) await k.beam('timber', [x, EAVE - 0.85, z], [x + (x > 0 ? -0.75 : 0.75), EAVE - 0.05, z], 0.16, {bevel: 0})
    }
    for (const z of [Z0, Z1]) await k.box('timber', [2 * SX + 0.5, 0.28, 0.32], [0, EAVE - 0.14, z], {bevel: 0.04})
    for (const x of [-SX, SX]) await k.box('timber', [0.3, 0.26, d + 0.3], [x, EAVE - 0.1, zc], {bevel: 0.03})
    // gable triangles: a collar and a king post at each end
    for (const x of [-SX, SX]) {
        await k.box('timber', [0.2, RIDGE - EAVE - 0.1, 0.2], [x, EAVE, zc], {bevel: 0})
        for (const sg of [-1, 1]) await k.beam('timber', [x, EAVE + 0.1, zc + sg * (d / 2)], [x, RIDGE - 0.05, zc], 0.2, {bevel: 0})
    }
    // the roof: a slab of light planks with boards running down the slope, and a team ridge cloth
    const roof = {w: 2 * SX, d, eave: EAVE + 0.12, ridge: RIDGE, over: 0.5, at: [0, 0, zc]}
    await k.gableRoof('timber-light', {...roof, t: 0.16, bevel: 0.03})
    {
        const hd = d / 2 + roof.over, ye = roof.eave - (RIDGE - roof.eave) / (d / 2) * roof.over
        const L = Math.hypot(hd, RIDGE - ye)
        for (const sd of [1, -1]) for (let x = -SX - 0.25; x <= SX + 0.3; x += 0.62) {
            const nrm = [sd * (RIDGE - ye) / L, hd / L]
            const a = [zc + sd * hd, ye], b = [zc, RIDGE]
            await k.beam('timber', [x, a[1] + nrm[1] * 0.06, a[0] + nrm[0] * 0.06], [x, b[1] + nrm[1] * 0.06, b[0] + nrm[0] * 0.06], 0.24, {h: 0.07, bevel: 0})
        }
    }
    await k.prism('team', 'x', [[zc - 0.42, RIDGE - 0.3], [zc, RIDGE + 0.14], [zc + 0.42, RIDGE - 0.3], [zc + 0.42, RIDGE - 0.4], [zc, RIDGE + 0.02], [zc - 0.42, RIDGE - 0.4]], -SX - 0.55, SX + 0.55, {bevel: 0.015})
    for (const x of [-SX - 0.35, SX + 0.35])
        await k.prism('team', 'x', [[zc - 0.4, RIDGE - 0.35], [zc + 0.4, RIDGE - 0.35], [zc + 0.34, RIDGE - 0.85], [zc, RIDGE - 0.65], [zc - 0.34, RIDGE - 0.85]], x - 0.03, x + 0.03, {bevel: 0})

    // under the shed: a stack of sawn planks on bearers, and logs on a rack at the back
    for (const x of [-2.0, -0.85, 0.3]) await k.box('timber', [0.18, 0.16, 1.3], [x, 0.12, -1.6], {bevel: 0})
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4 - (i > 2 ? 1 : 0); j++)
        await k.box('timber-light', [2.8 - i * 0.12, 0.1, 0.26], [-0.85 + (i % 2) * 0.06, 0.28 + i * 0.11, -2.05 + j * 0.29], {bevel: i === 3 ? 0.02 : 0})
    for (let j = 0; j < 3; j++) await k.log(0.17, 1.5, [1.45, 0.29, -2.15 + j * 0.36], {axis: 'x', seg: 7, ends: [1]})
    await k.log(0.17, 1.5, [1.45, 0.58, -1.97], {axis: 'x', seg: 7, ends: [1]})

    // ---- the log pile at the front left: logs along x, end grain to the camera, chocked by stakes
    const lx = -1.35, lz = 1.35, R = 0.24, LEN = 2.6
    const rows = [5, 4, 3, 2]
    for (let i = 0; i < rows.length; i++) for (let j = 0; j < rows[i]; j++)
        await k.log(R, LEN - (i % 2) * 0.15, [lx + (j % 2) * 0.08, 0.12 + R + i * R * 1.72, lz - (rows[i] - 1) * R + j * 2 * R], {axis: 'x', seg: 8, ends: [1]})
    for (const sg of [-1, 1]) for (const x of [lx - 0.8, lx + 0.8])
        await k.beam('timber', [x, 0.05, lz + sg * (5 * R + 0.05)], [x, 1.25, lz + sg * (5 * R + 0.1)], 0.12, {bevel: 0})

    // ---- the saw horse with a log and a bow saw, front right
    const hx = 1.55, hz = 1.15
    for (const dx of [-0.6, 0.6]) for (const sg of [-1, 1])
        await k.beam('timber', [hx + dx, 0.12, hz - sg * 0.38], [hx + dx, 1.05, hz + sg * 0.12], 0.12, {bevel: 0})
    await k.box('timber', [1.5, 0.12, 0.14], [hx, 0.82, hz - 0.06], {bevel: 0})
    await k.log(0.2, 2.1, [hx + 0.1, 1.08, hz - 0.08], {axis: 'x', seg: 8, ends: [1, -1]})
    // the bow saw half way through the log: a light frame and an iron blade
    const sxw = hx + 0.35
    await k.box('iron', [0.04, 0.1, 0.95], [sxw, 1.18, hz - 0.08], {bevel: 0})
    for (const sg of [-1, 1]) await k.beam('timber-light', [sxw, 1.2, hz - 0.08 + sg * 0.48], [sxw, 1.75, hz - 0.08 + sg * 0.4], 0.07, {bevel: 0})
    await k.beam('timber-light', [sxw, 1.62, hz - 0.08 - 0.42], [sxw, 1.62, hz - 0.08 + 0.42], 0.06, {bevel: 0})
    // sawdust and a cut round on the ground
    await k.cyl('timber-light', 0.2, 0.18, [hx + 1.0, 0.12, hz + 0.75], {seg: 8, axis: 'y', bevel: 0})

    // ---- the chopping stump with an axe, and split wood
    const cx = 0.25, cz = 2.15
    await k.cyl('bark', 0.34, 0.55, [cx, 0.12, cz], {seg: 8, bevel: 0})
    await k.cyl('timber-light', 0.3, 0.04, [cx, 0.66, cz], {seg: 8, bevel: 0})
    await k.beam('timber', [cx + 0.05, 0.75, cz], [cx + 0.55, 1.35, cz + 0.2], 0.07, {bevel: 0})
    await k.prism('iron', 'z', [[cx - 0.08, 0.62], [cx + 0.18, 0.62], [cx + 0.14, 0.86], [cx - 0.02, 0.86]], cz - 0.05, cz + 0.05, {bevel: 0.01})
    for (const [x, z, r] of [[cx + 0.6, cz - 0.25, 0.3], [cx - 0.55, cz + 0.2, 1.1], [cx + 0.3, cz + 0.5, 2.0]])
        await k.prism('timber-light', 'z', [[-0.12, 0], [0.12, 0], [0, 0.17]], -0.3, 0.3, {at: [x, 0.12, z], bevel: 0}).then(n => k.run({op: 'transform', object: n, rotate: [0, r, 0], pivot: 'origin'}))

    // ---- a team banner on a pole at the yard's entrance
    await k.cyl('timber', 0.08, 3.6, [2.6, 0.12, 2.55], {seg: 6})
    await k.banner('team', {at: [2.6 - 0.296 * 0.46, 3.55, 2.55 - 0.955 * 0.46], w: 0.75, h: 1.4, rotY: Math.PI / 2 + 0.3, bar: 'timber', t: 0.05})

    await k.done('lumber-camp')
}
