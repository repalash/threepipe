// house-b: a town house. Stone ground storey, jettied timber-framed plaster upper storey with its gable to the street
// (ridge along z), a steep tile roof, a tall stone chimney up the right side; a team awning over the door and window,
// crates by the door. 3x3 tiles (6 x 6 m), front +z.
import {kit} from './kit.mjs'

export default async s => {
    const k = kit(s)
    const W = 4.0, D = 4.4, P = 0.35, G = 2.95, J = 0.3, EAVE = 5.55, RIDGE = 8.3
    const xs = W / 2, zf = D / 2 - 0.2, zb = -D / 2 - 0.2, cz = -0.2
    const ux = xs + J, uzf = zf + J

    // plinth and the stone ground storey
    await k.box('stone', [W + 0.5, P, D + 0.5], [0, 0, cz], {bevel: 0.05})
    await k.box('stone', [W, G - P, D], [0, P, cz], {bevel: 0.05})
    await k.box('stone', [W + 0.2, 0.3, D + 0.2], [0, P, cz], {bevel: 0.05})

    // the jettied upper storey with its gable to the front
    await k.gableWall('plaster', {axis: 'z', w: D + J, d: W + 2 * J, y0: G, eave: EAVE, ridge: RIDGE - 0.35, at: [0, 0, cz + J / 2]})
    await k.box('timber', [W + 2 * J + 0.1, 0.3, 0.3], [0, G - 0.05, uzf - 0.1], {bevel: 0.035})
    for (const sx of [-1, 1]) await k.box('timber', [0.3, 0.3, D + J + 0.1], [sx * (ux - 0.1), G - 0.05, cz + J / 2], {bevel: 0.035})
    for (let x = -xs + 0.35; x <= xs - 0.2; x += 0.66) await k.box('timber', [0.15, 0.15, J + 0.05], [x, G - 0.2, zf + J / 2], {bevel: 0})
    // frame on the front: corner posts, a mid rail, braces, a top plate, the gable's collar and king post
    for (const sx of [-1, 1]) {
        await k.box('timber', [0.26, EAVE - G, 0.26], [sx * (ux - 0.07), G + 0.2, uzf - 0.07], {bevel: 0.03})
        await k.beam('timber', [sx * (ux - 0.15), G + 0.35, uzf + 0.02], [sx * (ux - 0.95), G + 1.25, uzf + 0.02], 0.17, {bevel: 0})
    }
    await k.box('timber', [W + 2 * J, 0.2, 0.2], [0, G + 1.25, uzf], {bevel: 0})
    await k.box('timber', [W + 2 * J + 0.06, 0.24, 0.24], [0, EAVE - 0.24, uzf - 0.05], {bevel: 0.03})
    await k.box('timber', [0.2, RIDGE - EAVE - 0.6, 0.2], [0, EAVE, uzf + 0.01], {bevel: 0})
    for (const sg of [-1, 1]) await k.beam('timber', [sg * 0.12, EAVE + 0.1, uzf + 0.02], [sg * 1.4, EAVE + 1.0, uzf + 0.02], 0.17, {bevel: 0})
    // frame on the right side
    await k.box('timber', [0.26, EAVE - G, 0.26], [ux - 0.07, G + 0.2, zb + 0.07], {bevel: 0.03})
    await k.box('timber', [0.2, 0.2, D + J], [ux, G + 1.25, cz + J / 2], {bevel: 0})
    await k.box('timber', [0.24, 0.24, D + J + 0.06], [ux - 0.05, EAVE - 0.24, cz + J / 2], {bevel: 0.03})
    await k.beam('timber', [ux + 0.02, G + 0.35, zb + 0.2], [ux + 0.02, EAVE - 0.3, zb + 1.3], 0.17, {bevel: 0})

    // windows and the door
    await k.window({at: [0, G + 0.55, uzf], w: 1.15, h: 1.15, shutters: 'team'})
    await k.window({at: [0, EAVE + 1.0, uzf], w: 0.55, h: 0.6, cross: false})
    await k.window({at: [ux, G + 0.55, cz + 0.6], face: 'x', w: 0.8, h: 1.1})
    await k.window({at: [1.05, 1.1, zf], w: 0.85, h: 1.05, frame: 'stone', sill: 'stone'})
    await k.window({at: [xs, 1.1, cz - 0.6], face: 'x', w: 0.7, h: 1.05, frame: 'stone', sill: 'stone', cross: false})
    await k.door({x: -0.75, y0: P, z: zf + 0.02, w: 1.0, h: 2.25, leaf: 'timber', frame: 'stone'})
    await k.box('stone', [1.3, 0.2, 0.5], [-0.75, 0, zf + 0.45], {bevel: 0.04})

    // a team awning over the door and window: a sloped cloth slab with a scalloped valance, on iron brackets
    const ay = 2.62, az = zf + 0.05
    await k.prism('team', 'x', [[az, ay], [az + 1.0, ay - 0.42], [az + 1.0, ay - 0.5], [az, ay - 0.08]], -1.5, 1.7, {bevel: 0.015})
    for (let i = 0; i < 6; i++) {
        const x = -1.5 + 0.3 + i * 0.53
        await k.prism('team', 'z', [[x - 0.22, ay - 0.42], [x + 0.22, ay - 0.42], [x + 0.15, ay - 0.62], [x, ay - 0.68], [x - 0.15, ay - 0.62]], az + 0.95, az + 1.01, {bevel: 0})
    }
    for (const x of [-1.4, 1.6]) await k.beam('iron', [x, ay - 0.55, zf + 0.02], [x, ay - 0.47, az + 0.95], 0.05, {bevel: 0})

    // the roof: steep tile, courses, a ridge; the chimney up the right side through the eave
    const roof = {axis: 'z', w: D + J, d: W + 2 * J, eave: EAVE + 0.15, ridge: RIDGE, over: 0.55, at: [0, 0, cz + J / 2]}
    await k.gableRoof('roof-tile', {...roof, t: 0.3, bevel: 0.05})
    await k.roofCourses('roof-tile', {...roof, n: 3, tb: 0.13, bevel: 0.025})
    await k.beam('roof-tile', [0, RIDGE + 0.03, zb - 0.6], [0, RIDGE + 0.03, uzf + 0.48], 0.34, {bevel: 0.05})
    const chx = xs + 0.42, chz = cz - 0.9
    await k.box('stone', [0.85, 1.6, 1.25], [chx, 0, chz], {bevel: 0.05})
    await k.box('stone', [0.7, 7.1, 0.9], [chx - 0.05, 1.6, chz], {bevel: 0.05})
    await k.box('stone', [0.9, 0.2, 1.1], [chx - 0.05, 8.7, chz], {bevel: 0.04})

    // crates and a lantern bracket by the door
    await k.crate([-1.95, 0, zf + 0.6], {s: 0.62, mat: 'timber', frame: 'timber', rotY: 0.25})
    await k.box('timber', [0.46, 0.46, 0.46], [-1.9, 0.62, zf + 0.55], {bevel: 0.04, rot: [0, -0.2, 0]})
    await k.beam('iron', [-1.45, 2.35, zf + 0.02], [-1.45, 2.35, zf + 0.42], 0.05, {bevel: 0})
    await k.box('iron', [0.22, 0.3, 0.22], [-1.45, 1.95, zf + 0.42], {bevel: 0.02})

    await k.done('house-b')
}
