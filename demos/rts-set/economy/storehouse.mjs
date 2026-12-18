// storehouse: a granary raised on nine mushroom-shaped stone piers (staddle stones, so rats cannot climb in), a plank
// store with a timber frame, a thatch roof, timber steps up to a team-painted door (stopping short of it), sacks of
// grain at the foot of the steps and a hand cart. 3x3 tiles (6 x 6 m), front +z.
import {kit} from './kit.mjs'

export default async s => {
    const k = kit(s)
    const W = 4.4, D = 3.6, F = 1.0, FT = 0.24, EAVE = 3.65, RIDGE = 5.75
    const xs = W / 2, zf = D / 2 - 0.45, cz = -0.45
    const Y = F + FT // the floor

    // ---- staddle stones: a tapered post and a wide cap, nine in a grid
    for (const x of [-xs + 0.35, 0, xs - 0.35]) for (const z of [cz - D / 2 + 0.35, cz, cz + D / 2 - 0.35])
        await k.lathe('stone', [[0, 0], [0.26, 0], [0.16, F - 0.2], [0.42, F - 0.16], [0.42, F - 0.04], [0.3, F], [0, F]], [x, 0, z], {seg: 7})
    // the floor frame on the piers
    await k.box('timber', [W + 0.3, FT, D + 0.3], [0, F, cz], {bevel: 0.04})

    // ---- the store: plank walls, a frame, battens over the board joints on the faces the camera sees
    await k.gableWall('timber-light', {w: W, d: D, y0: Y, eave: EAVE, ridge: RIDGE - 0.35, at: [0, 0, cz]})
    for (const sx of [-1, 1]) for (const sz of [-1, 1])
        await k.box('timber', [0.24, EAVE - Y, 0.24], [sx * (xs - 0.07), Y, cz + sz * (D / 2 - 0.07)], {bevel: 0.03})
    await k.box('timber', [W + 0.1, 0.22, 0.22], [0, EAVE - 0.22, zf - 0.05], {bevel: 0.03})
    await k.box('timber', [0.22, 0.22, D + 0.1], [xs - 0.05, EAVE - 0.22, cz], {bevel: 0.03})
    await k.box('timber', [W, 0.18, 0.18], [0, Y + 1.15, zf + 0.0], {bevel: 0})
    await k.box('timber', [0.18, 0.18, D], [xs + 0.0, Y + 1.15, cz], {bevel: 0})
    for (let x = -xs + 0.45; x < xs - 0.2; x += 0.42) if (Math.abs(x) > 0.85) await k.box('timber', [0.08, EAVE - Y - 0.25, 0.06], [x, Y, zf + 0.02], {bevel: 0})
    for (let z = cz - D / 2 + 0.45; z < cz + D / 2 - 0.2; z += 0.42) await k.box('timber', [0.06, EAVE - Y - 0.25, 0.08], [xs + 0.02, Y, z], {bevel: 0})
    // a vent under the gable on the right
    await k.window({at: [xs, EAVE + 0.4, cz], face: 'x', w: 0.6, h: 0.5, pane: 'timber', frame: 'timber', cross: false})

    // ---- the door (team)
    await k.door({x: 0, y0: Y, z: zf + 0.02, w: 1.2, h: 2.1, leaf: 'team', strap: 'timber', frame: 'timber'})

    // ---- the roof: thatch, courses, a ridge roll
    const roof = {w: W, d: D, eave: EAVE + 0.18, ridge: RIDGE, over: 0.65, at: [0, 0, cz]}
    await k.gableRoof('thatch', {...roof, t: 0.42, bevel: 0.07})
    await k.roofCourses('thatch', {...roof, n: 3, tb: 0.15, bevel: 0.035})
    await k.beam('thatch', [-xs - 0.55, RIDGE + 0.04, cz], [xs + 0.55, RIDGE + 0.04, cz], 0.4, {bevel: 0.09})

    // ---- steps up to the door, stopping short of the threshold: two stringers and four treads
    const sz0 = zf + 0.25, sz1 = zf + 1.4
    for (const sx of [-0.55, 0.55]) await k.beam('timber', [sx, 0.06, sz1], [sx, F - 0.1, sz0], 0.12, {h: 0.22, bevel: 0})
    for (let i = 0; i < 4; i++) {
        const t = (i + 0.5) / 4
        await k.box('timber-light', [1.25, 0.09, 0.32], [0, 0.06 + (F - 0.16) * t - 0.02, sz1 - (sz1 - sz0) * t], {bevel: 0.02})
    }

    // ---- sacks of grain at the foot of the steps, and a hand cart laden with sacks
    for (const [x, y, z, r, t] of [[-1.25, 0, zf + 1.2, 0.2, 0], [-1.65, 0, zf + 0.95, 1.4, 0], [-1.45, 0.62, zf + 1.08, 0.7, 1.35], [1.0, 0, zf + 1.05, 2.1, 0]])
        await k.sack('cloth', [x, y, z], {r: 0.27, h: 0.6, rotY: r, tilt: t})
    const CX = 2.0, CZ = zf + 0.55
    await k.box('timber-light', [1.0, 0.1, 1.3], [CX, 0.48, CZ], {bevel: 0.02})
    for (const sx of [-1, 1]) {
        await k.box('timber', [0.06, 0.2, 1.3], [CX + sx * 0.5, 0.58, CZ], {bevel: 0})
        await k.cyl('timber', 0.33, 0.08, [CX + sx * 0.58, 0.34, CZ + 0.15], {seg: 10, axis: 'x', bevel: 0})
        await k.beam('timber', [CX + sx * 0.32, 0.5, CZ - 0.6], [CX + sx * 0.32, 0.12, CZ - 1.25], 0.07, {bevel: 0})
    }
    for (const [dx, dz, r] of [[-0.2, 0.2, 0.3], [0.22, 0.25, 1.2], [0, -0.3, 2.1]])
        await k.sack('cloth', [CX + dx, 0.58 + 0.24, CZ + dz], {r: 0.24, h: 0.5, rotY: r, tilt: Math.PI / 2})

    // a team banner on the front wall beside the door
    await k.banner('team', {at: [-1.45, EAVE - 0.35, zf + 0.07], w: 0.7, h: 1.6, bar: 'timber', t: 0.05})

    await k.done('storehouse')
}
