// house-a: a cottage. One storey of timber-framed plaster on a stone plinth, a thick oversized thatch roof (ridge along
// x), a stone chimney at the back right; team-painted door and shutters; a woodpile and a barrel. 3x3 tiles.
import {kit} from './kit.mjs'

export default async s => {
    const k = kit(s)
    const W = 4.6, D = 3.9, P = 0.45, EAVE = 3.35, RIDGE = 5.55
    const zf = D / 2, xs = W / 2

    // plinth and walls
    await k.box('stone', [W + 0.5, P, D + 0.5], [0, 0, 0], {bevel: 0.06})
    await k.box('stone', [1.5, 0.22, 0.6], [-0.7, 0, zf + 0.5], {bevel: 0.05}) // door step
    await k.gableWall('plaster', {w: W, d: D, y0: P - 0.02, eave: EAVE, ridge: RIDGE - 0.3})

    // timber frame: corner posts, sill and top plates, a mid rail and braces on the long walls
    const T = 0.24, o = 0.06
    for (const sx of [-1, 1]) for (const sz of [-1, 1])
        await k.box('timber', [T, EAVE - P, T], [sx * (xs - T / 2 + o), P, sz * (zf - T / 2 + o)], {bevel: 0.035})
    for (const sz of [-1, 1]) {
        await k.box('timber', [W + 0.12, T, T], [0, EAVE - T, sz * (zf - T / 2 + o)], {bevel: 0.03})
        await k.box('timber', [W + 0.12, 0.2, T], [0, P, sz * (zf - T / 2 + o)], {bevel: 0})
    }
    for (const sx of [-1, 1]) {
        await k.box('timber', [T, T, D + 0.12], [sx * (xs - T / 2 + o), EAVE - T, 0], {bevel: 0.03})
        await k.box('timber', [T, 0.2, D + 0.12], [sx * (xs - T / 2 + o), P, 0], {bevel: 0})
        // gable: a collar and a king post
        await k.box('timber', [0.2, 0.2, D * 0.5], [sx * (xs + 0.02), EAVE + 0.55, 0], {bevel: 0})
        await k.box('timber', [0.2, RIDGE - EAVE - 0.6, 0.2], [sx * (xs + 0.02), EAVE, 0], {bevel: 0})
    }
    const zF = zf + 0.02
    // front: a post beside the door and the window, braces at the corners
    await k.box('timber', [0.2, EAVE - P - 0.4, 0.2], [0.35, P + 0.2, zF], {bevel: 0.025})
    await k.beam('timber', [-xs + 0.15, P + 0.25, zF], [-xs + 0.95, EAVE - 0.3, zF], 0.18, {bevel: 0})
    await k.beam('timber', [xs - 0.15, P + 0.25, zF], [xs - 0.95, EAVE - 0.3, zF], 0.18, {bevel: 0})
    // back: one post
    await k.box('timber', [0.2, EAVE - P - 0.4, 0.2], [0, P + 0.2, -zF], {bevel: 0})

    // door (team leaf) and the front window with team shutters
    await k.door({x: -0.75, y0: P, z: zf + 0.02, w: 1.05, h: 2.3, leaf: 'team'})
    const win = async(x, y, z, rotY = 0, dir = [0, 1]) => {
        // dark leaded light, a frame and a sill, two open shutters
        const [ax, az] = dir
        const at = (dx, dz) => [x + dx * az + dz * ax, z + dz * az - dx * ax]
        const p = at(0, 0.03)
        await k.box('iron', [0.86, 0.9, 0.06], [p[0], y, p[1]], {bevel: 0, rot: [0, rotY, 0]})
        for (const dx of [-1, 1]) {
            const f = at(dx * 0.5, 0.08)
            await k.box('timber', [0.16, 1.05, 0.16], [f[0], y - 0.08, f[1]], {bevel: 0, rot: [0, rotY, 0]})
            const sh = at(dx * 0.86, 0.1)
            await k.box('team', [0.48, 0.95, 0.06], [sh[0], y - 0.02, sh[1]], {bevel: 0, rot: [0, rotY, 0]})
        }
        const c = at(0, 0.08)
        await k.box('timber', [0.14, 0.9, 0.08], [c[0], y, c[1]], {bevel: 0, rot: [0, rotY, 0]})
        const sill = at(0, 0.14)
        await k.box('timber', [1.3, 0.14, 0.26], [sill[0], y - 0.18, sill[1]], {bevel: 0.03, rot: [0, rotY, 0]})
        const lin = at(0, 0.1)
        await k.box('timber', [1.25, 0.16, 0.18], [lin[0], y + 0.93, lin[1]], {bevel: 0.03, rot: [0, rotY, 0]})
    }
    await win(1.35, 1.55, zf, 0, [0, 1])
    await win(xs, 1.55, 0.2, Math.PI / 2, [1, 0])

    // thatch roof: a thick chevron, a ridge roll, and the chimney through it
    const roof = {w: W, d: D, eave: EAVE + 0.2, ridge: RIDGE, over: 0.75}
    await k.gableRoof('thatch', {...roof, t: 0.45, bevel: 0.08})
    await k.roofCourses('thatch', {...roof, n: 3, tb: 0.16, bevel: 0.04})
    await k.beam('thatch', [-xs - 0.62, RIDGE + 0.05, 0], [xs + 0.62, RIDGE + 0.05, 0], 0.42, {bevel: 0.1})
    await k.box('stone', [0.9, RIDGE + 0.9 - P, 0.9], [1.45, P, -0.75], {bevel: 0.05})
    await k.box('stone', [1.1, 0.2, 1.1], [1.45, RIDGE + 0.9, -0.75], {bevel: 0.05})
    await k.box('stone', [0.5, 0.16, 0.5], [1.45, RIDGE + 1.1, -0.75], {bevel: 0.04})

    // woodpile beside the right wall, end grain to the camera
    for (let i = 0; i < 3; i++) for (let j = 0; j < 5 - i; j++)
        await k.log(0.14, 0.42, [xs + 0.47, 0.14 + i * 0.25, -1.55 + j * 0.29 + i * 0.145], {axis: 'x', seg: 6, bark: 'timber', end: 'thatch', ends: [1]})
    // a barrel and a chopping block by the door
    await k.barrel([-1.95, 0, zf + 0.55], {r: 0.28, h: 0.75, wood: 'timber', hoop: 'iron', seg: 8})

    // a team pennant on a pole at the ridge end over the window gable
    await k.beam('timber', [xs + 0.55, RIDGE - 0.6, 0], [xs + 0.55, RIDGE + 1.7, 0], 0.09, {bevel: 0})
    await k.banner('team', {at: [xs + 0.55, RIDGE + 1.6, 0.36], w: 0.62, h: 0.42, rotY: Math.PI / 2, bar: null, t: 0.05})

    await k.done('house-a')
}
