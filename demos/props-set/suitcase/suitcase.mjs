/**
 * suitcase: hard-shell cabin case, props-set.spec.md section 1.12. Generic: no brand's shell pattern or marks.
 * Width along x, height along y, depth along z; two shells meet at a zip band on z = 0; four spinner wheels.
 */
import {MM, roundedRect} from '../lib.mjs'

// ---- truth (spec 1.12): 550 x 400 x 200 including wheels and handles (common European cabin size) ----
const H = 550 * MM, W = 400 * MM, D = 200 * MM
// (chosen) below
const WHEEL_R = 25 * MM, WHEEL_W = 14 * MM
const SHELL_Y = [75 * MM, 530 * MM], CORNER = 55 * MM, EDGE = 22 * MM
const ZIP = 4 * MM
const GRIP = [200 * MM, 28 * MM], RECESS = [230 * MM, 25 * MM, 44 * MM]

export const meta = {id: 'suitcase', label: 'Suitcase (cabin, hard shell)', colors: {'plastic-abs': '#2f4f6f', rubber: '#202224'}}

export function build(b) {
    const lod = b.lod
    const cs = [6, 3, 2][lod]
    const outline = roundedRect(W, SHELL_Y[1] - SHELL_Y[0], CORNER, cs).map(([x, y]) => [x, y + (SHELL_Y[0] + SHELL_Y[1]) / 2])

    // two shells, rounded all round (the rounding at the seam makes the zip groove)
    b.prismZ('shell-front', 'plastic-abs', outline, ZIP / 2, D / 2)
    b.prismZ('shell-back', 'plastic-abs', outline, -D / 2, -ZIP / 2)
    if (lod < 2) for (const o of ['shell-front', 'shell-back']) b.run({op: 'bevel', object: o, offset: [EDGE, EDGE / 2][lod], segments: [3, 1][lod], profile: 0.5})
    // moulded vertical grooves on the front shell (LOD 0)
    if (lod === 0) {
        const g = [-110, 0, 110].map(x => {
            const n = `groove-${x}`
            b.run({op: 'primitive', type: 'cube', name: n, width: 26 * MM, height: 330 * MM, depth: 6 * MM, position: [x * MM, (SHELL_Y[0] + SHELL_Y[1]) / 2, D / 2]})
            return n
        })
        b.cut('shell-front', g)
    }
    // zip band between the shells, set back from the outline
    const zipOutline = roundedRect(W - 8 * MM, SHELL_Y[1] - SHELL_Y[0] - 8 * MM, CORNER - 4 * MM, cs).map(([x, y]) => [x, y + (SHELL_Y[0] + SHELL_Y[1]) / 2])
    b.prismZ('zip', 'rubber', zipOutline, -ZIP / 2, ZIP / 2)
    b.contact('shell-front', 'zip', 'z'); b.contact('zip', 'shell-back', 'z')

    // telescopic handle, collapsed: its grip sits in a recess in the back shell's top
    if (lod < 2) {
        b.run({op: 'primitive', type: 'cube', name: 'recess', width: RECESS[0], height: RECESS[1] * 2, depth: RECESS[2], position: [0, SHELL_Y[1], -D / 2 + 40 * MM]})
        b.cut('shell-back', ['recess'])
    }
    // (LOD 2 has no recess: the grip sits on the shell top, same top height)
    b.box('grip', 'rubber', [-GRIP[0] / 2, SHELL_Y[1] - (lod < 2 ? RECESS[1] : 0), -D / 2 + 40 * MM - GRIP[1] / 2], [GRIP[0] / 2, H, -D / 2 + 40 * MM + GRIP[1] / 2], {round: 6 * MM, roundSegments: 2})
    b.touches('grip', 'shell-back', 'the grip rests on the recess floor')

    // carry handle on top of the front shell: an arch of moulded grip
    const hz = D / 4, steps = [6, 3, 2][lod]
    const path = [[-70 * MM, SHELL_Y[1] - 6 * MM, hz]]
    for (let i = 0; i <= steps; i++) { const a = Math.PI - Math.PI * i / steps; path.push([60 * MM * Math.cos(a), SHELL_Y[1] + 2 * MM + 9 * MM * Math.sin(a) + 1 * MM, hz]) }
    path.push([70 * MM, SHELL_Y[1] - 6 * MM, hz])
    b.run({op: 'sweep', name: 'carry', path, radius: 9 * MM, steps: [10, 6, 4][lod], capEnds: true})
    b.add('carry', 'rubber')
    b.allowOverlap('carry', 'shell-front', 'its feet are moulded into the shell')

    // spinner wheels: a housing under each corner, a fork, two wheels (each pair swivels; each wheel spins)
    for (const [i, sx] of [[0, -1], [1, 1]]) for (const [j, sz] of [[0, -1], [1, 1]]) {
        const cx = sx * (W / 2 - 40 * MM), cz = sz * (D / 2 - 35 * MM), id = `${i}${j}`
        if (lod < 2) {
            b.box(`housing-${id}`, 'rubber', [cx - 30 * MM, 2 * WHEEL_R + 3 * MM, cz - 25 * MM], [cx + 30 * MM, SHELL_Y[0] + 6 * MM, cz + 25 * MM], {round: 5 * MM})
            b.allowOverlap(`housing-${id}`, `shell-${sz > 0 ? 'front' : 'back'}`, 'bolted into the shell corner')
            b.box(`fork-${id}`, 'rubber', [cx - WHEEL_W / 2, WHEEL_R, cz - 12 * MM], [cx + WHEEL_W / 2, 2 * WHEEL_R + 3 * MM, cz + 12 * MM])
            b.contact(`housing-${id}`, `fork-${id}`)
            for (const [k, s] of [[0, -1], [1, 1]]) {
                const n = `wheel-${id}${k}`
                b.run({op: 'lathe', name: n, axis: 'x', segments: [24, 12][lod], closed: true, position: [cx + s * WHEEL_W, WHEEL_R, cz],
                    profile: [[4 * MM, -WHEEL_W / 2], [WHEEL_R - 4 * MM, -WHEEL_W / 2], [WHEEL_R, -WHEEL_W / 2 + 4 * MM], [WHEEL_R, WHEEL_W / 2 - 4 * MM], [WHEEL_R - 4 * MM, WHEEL_W / 2], [4 * MM, WHEEL_W / 2]]})
                b.add(n, 'rubber'); b.smooth.set(n, 40); b.separate.add(n)
                b.touches(n, `fork-${id}`, 'the wheel turns beside the fork')
            }
        } else {
            // LOD 2: the corner unit as a block and the wheel pair as one drum (2 px at 18 m)
            b.box(`housing-${id}`, 'rubber', [cx - 30 * MM, 2 * WHEEL_R + 3 * MM, cz - 25 * MM], [cx + 30 * MM, SHELL_Y[0] + 6 * MM, cz + 25 * MM])
            b.allowOverlap(`housing-${id}`, `shell-${sz > 0 ? 'front' : 'back'}`, 'bolted into the shell corner')
            b.cyl(`wheel-${id}0`, 'rubber', [cx - 1.5 * WHEEL_W, WHEEL_R, cz], WHEEL_R, 3 * WHEEL_W, {axis: 'x', segments: 8})
            b.separate.add(`wheel-${id}0`)
            b.allowOverlap(`wheel-${id}0`, `housing-${id}`, 'box overlap only')
        }
    }

    b.envelope([W, H, D], 2 * MM)
    b.landmark('height 550 with wheels and handles', 'grip', 'max', 'y', H)
    b.landmark('width 400', 'shell-front', 'size', 'x', W)
    b.landmark('wheel Ø50 on the ground', 'wheel-000', 'min', 'y', 0)
    b.budget([6000, 2000, 350][lod]) // spec said 300 at LOD 2: four corner units cost ~130 (spec updated)
    return b
}
