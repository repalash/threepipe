// mill: a smock windmill. An octagonal stone foot, a tapered octagonal plaster tower framed in timber, a thatch cap,
// and four big lattice sails with team cloth: the moving part `mill-sails`, its pivot at the hub, turning about z.
// Grain sacks at the door. 4x4 tiles (8 x 8 m: the sails span 8 m), front +z.
import {kit} from './kit.mjs'

export default async s => {
    const k = kit(s)
    const oct = Math.PI / 8 // turn the octagons so a flat face looks to +z
    const ap = r => r * Math.cos(oct) // apothem
    const R0 = 2.2, R1 = 1.45, Y0 = 1.3, Y1 = 7.6 // tower radii and heights
    const HUB = [0, 8.55, ap(R1) + 0.95]
    const SAIL = 3.9

    // ---- the sails first (painted, then joined into the hub so its origin is the pivot)
    await k.cyl('timber', 0.36, 0.5, HUB, {seg: 8, axis: 'z', name: 'mill-sails', bevel: 0.04})
    await k.cyl('timber', 0.16, 1.2, [HUB[0], HUB[1], HUB[2] - 0.6], {seg: 8, axis: 'z'})
    for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + Math.PI / 4
        const d = [Math.cos(a), Math.sin(a)], n = [-Math.sin(a), Math.cos(a)]
        const P = (r, u, dz = 0) => [HUB[0] + d[0] * r + n[0] * u, HUB[1] + d[1] * r + n[1] * u, HUB[2] + 0.12 + dz]
        // the stock (whip), the frame rails and the bars
        await k.beam('timber', P(0.2, 0), P(SAIL, 0), 0.2, {bevel: 0.02})
        await k.beam('timber', P(0.95, 1.0, 0.04), P(SAIL - 0.05, 1.0, 0.04), 0.12, {bevel: 0})
        for (let j = 0; j < 6; j++) {
            const r = 0.95 + j * (SAIL - 1.0) / 5
            await k.beam('timber', P(r, -0.12, 0.06), P(r, 1.06, 0.06), 0.09, {bevel: 0})
        }
        // team cloth over the frame, tied short of the tip
        await k.beam('team', P(1.0, 0.47, -0.02), P(SAIL - 0.35, 0.47, -0.02), 1.12, {h: 0.06, bevel: 0.01})
    }
    await k.paintNow()
    const parts = (await k.run({op: 'inspect'})).data.names.filter(n => n !== 'mill-sails')
    await k.run({op: 'join', object: ['mill-sails', ...parts]})

    // ---- foot: an octagonal stone base with a step, and a stone apron
    await k.lathe('stone', [[0, 0], [R0 + 0.45, 0], [R0 + 0.45, 0.3], [R0 + 0.3, 0.42], [0, 0.42]], [0, 0, 0], {seg: 8, rot: [0, oct, 0]})
    await k.lathe('stone', [[0, 0.3], [R0 + 0.12, 0.3], [R0 + 0.05, Y0], [R0 + 0.15, Y0 + 0.12], [0, Y0 + 0.12]], [0, 0, 0], {seg: 8, rot: [0, oct, 0]})
    // ---- tower: tapered octagon in plaster, timber posts on its corners and two timber bands
    await k.lathe('plaster', [[0, Y0], [R0, Y0], [R1, Y1], [0, Y1]], [0, 0, 0], {seg: 8, rot: [0, oct, 0]})
    for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4 + oct // corner directions of the turned octagon... (lathe starts at +x)
        const c = [Math.cos(a), Math.sin(a)]
        const b = [c[0] * (R0 + 0.04), Y0 + 0.1, -c[1] * (R0 + 0.04)], t = [c[0] * (R1 + 0.04), Y1, -c[1] * (R1 + 0.04)]
        await k.beam('timber', b, t, 0.2, {bevel: 0})
    }
    for (const [y, r] of [[4.3, R0 - (R0 - R1) * (4.3 - Y0) / (Y1 - Y0)], [Y1 - 0.25, R1]])
        await k.lathe('timber', [[r + 0.02, y], [r + 0.12, y], [r + 0.12, y + 0.24], [r + 0.02, y + 0.24]], [0, 0, 0], {seg: 8, rot: [0, oct, 0]})
    // a gallery ring at the cap's foot
    await k.lathe('timber', [[0, Y1], [R1 + 0.5, Y1], [R1 + 0.5, Y1 + 0.2], [0, Y1 + 0.2]], [0, 0, 0], {seg: 8, rot: [0, oct, 0]})
    // ---- cap: a thatch dome with a flared skirt, and a timber finial
    await k.lathe('thatch', [[0, Y1 + 0.1], [R1 + 0.45, Y1 + 0.1], [R1 + 0.55, Y1 + 0.45], [R1 + 0.25, Y1 + 1.4], [R1 - 0.35, Y1 + 2.2], [0.35, Y1 + 2.75], [0, Y1 + 2.85]], [0, 0, 0], {seg: 8, rot: [0, oct, 0]})
    await k.lathe('thatch', [[R1 + 0.4, Y1 + 0.35], [R1 + 0.62, Y1 + 0.3], [R1 + 0.6, Y1 + 0.62], [R1 + 0.35, Y1 + 0.72]], [0, 0, 0], {seg: 8, rot: [0, oct, 0]})
    await k.lathe('timber', [[0, 0], [0.12, 0], [0.12, 0.5], [0.22, 0.6], [0, 0.8]], [0, Y1 + 2.75, 0], {seg: 6})
    // the windshaft housing: a timber box from the cap out to the hub
    await k.box('timber', [0.75, 0.75, 1.1], [0, HUB[1] - 0.37, HUB[2] - 0.95], {bevel: 0.05})
    await k.prism('thatch', 'z', [[-0.6, HUB[1] + 0.32], [0, HUB[1] + 0.8], [0.6, HUB[1] + 0.32], [0.6, HUB[1] + 0.18], [0, HUB[1] + 0.62], [-0.6, HUB[1] + 0.18]], HUB[2] - 1.6, HUB[2] - 0.3, {bevel: 0.04})

    // ---- door, windows and the props
    const zf = ap(R0) // the front face at the foot
    // a stone doorway block against the tapering wall, with a little thatch hood, and a step
    await k.box('stone', [1.9, 3.1, 0.75], [0, 0.3, zf - 0.1], {bevel: 0.05})
    await k.prism('thatch', 'x', [[zf - 0.5, 3.3], [zf + 0.55, 3.0], [zf + 0.55, 2.86], [zf - 0.5, 3.16]], -1.15, 1.15, {bevel: 0.03})
    await k.box('stone', [1.8, 0.25, 0.6], [0, 0, zf + 0.55], {bevel: 0.04})
    await k.door({x: 0, y0: 0.42, z: zf + 0.3, w: 1.1, h: 2.3, leaf: 'timber', frame: 'timber', strap: 'timber'})
    const wr = R0 - (R0 - R1) * (5.4 - Y0) / (Y1 - Y0)
    await k.window({at: [0, 5.1, ap(wr) + 0.1], w: 0.6, h: 0.8, pane: 'timber', frame: 'timber', cross: false, shutters: 'team'})
    // sacks of grain by the door, a sack hoist beam
    await k.sack('cloth', [1.35, 0.42, zf + 0.45], {r: 0.27, h: 0.62, rotY: 0.3})
    await k.sack('cloth', [1.85, 0.42, zf + 0.0], {r: 0.25, h: 0.58, rotY: 1.1})
    await k.sack('cloth', [1.6, 0.24, zf + 1.1], {r: 0.24, h: 0.5, rotY: 2.0, tilt: Math.PI / 2})
    await k.sack('cloth', [-1.4, 0.42, zf + 0.4], {r: 0.26, h: 0.6, rotY: 0.8})

    // a hand cart laden with sacks, by the door
    const CX = -2.3, CZ = 1.9
    await k.box('timber', [1.0, 0.1, 1.3], [CX, 0.48, CZ], {bevel: 0.02, rot: [0, 0.5, 0]})
    for (const sx of [-1, 1]) await k.cyl('timber', 0.33, 0.08, [CX + sx * 0.58 * Math.cos(0.5), 0.34, CZ - sx * 0.58 * Math.sin(0.5)], {seg: 10, axis: 'x', rot: [0, 0.5, 0]})
    for (const [dx, dz, r] of [[-0.15, 0.2, 0.3], [0.2, -0.1, 1.2]])
        await k.sack('cloth', [CX + dx, 0.82, CZ + dz], {r: 0.24, h: 0.5, rotY: r + 0.5, tilt: Math.PI / 2})

    await k.done('mill', {keep: ['mill-sails']})
}
