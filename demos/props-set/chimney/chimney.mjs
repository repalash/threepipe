/**
 * chimney: a masonry chimney stack (kit-set.spec.md 1.6): modular bricks (3 5/8 x 2 1/4 x 7 5/8 in, 3/8 in joints) in
 * running bond round a 2-brick square stack, a concrete crown and a clay flue liner standing out of it. Its height
 * comes from the roof it goes through (IRC R1003.9: 3 ft over the penetration, 2 ft over anything within 10 ft); the kit
 * house checks that. Origin: the foot of the stack (where it stands, below the roof), centred.
 */
import {MM, IN} from '../lib.mjs'

const BRICK = [7.625 * IN, 2.25 * IN, 3.625 * IN], JOINT = 0.375 * IN // length, height, depth; joint
// (chosen) below
const RECESS = 6 * MM, CROWN = [50 * MM, 40 * MM], LINER = [8 * IN, 16 * MM, 100 * MM] // crown thickness, overhang; liner size, wall, stand

export const meta = {id: 'chimney', label: 'Chimney (brick, one flue)', colors: {}}

export function build(b) {
    const lod = b.lod
    const H = b.params.height ?? 3.0
    const L = 2 * BRICK[0] + JOINT // the stack's side: two brick lengths and a joint
    const course = BRICK[1] + JOINT, n = Math.floor(H / course), Hs = n * course
    // the mortar body, RECESS inside the brick faces (the joints are struck back)
    b.box('stack', 'mortar', [-L / 2 + RECESS, 0, -L / 2 + RECESS], [L / 2 - RECESS, Hs, L / 2 - RECESS])
    if (lod === 0) {
        // bricks proud of the mortar: per course and face, in running bond; the x faces own the corners
        const step = BRICK[0] + JOINT
        for (let c = 0; c < n; c++) {
            const y0 = c * course + JOINT / 2, y1 = y0 + BRICK[1], off = (c % 2) * step / 2
            for (const face of ['x+', 'x-', 'z+', 'z-']) {
                const alongX = face[0] === 'z', s = face[1] === '+' ? 1 : -1
                const lo = alongX ? -L / 2 + RECESS : -L / 2, hi = alongX ? L / 2 - RECESS : L / 2
                for (let u = -L / 2 - off; u < L / 2; u += step) {
                    const a = Math.max(lo, u + JOINT / 2), c1 = Math.min(hi, u + JOINT / 2 + BRICK[0])
                    if (c1 - a < 0.02) continue
                    const name = `brick-${c}-${face}-${Math.round((u + L) * 1000)}`
                    if (alongX) b.box(name, 'brick', [a, y0, s > 0 ? L / 2 - RECESS : -L / 2], [c1, y1, s > 0 ? L / 2 : -L / 2 + RECESS])
                    else b.box(name, 'brick', [s > 0 ? L / 2 - RECESS : -L / 2, y0, a], [s > 0 ? L / 2 : -L / 2 + RECESS, y1, c1])
                    b.touches(name, 'stack', 'laid in the mortar')
                }
            }
        }
        b.allowOverlap('brick-*', 'brick-*', 'box overlap only at the corners (the x faces own them)')
    } else {
        // LOD 1, 2: the bricks as one block (their relief is under a pixel)
        b.box('stack-face', 'brick', [-L / 2, 0, -L / 2], [L / 2, Hs, L / 2])
        b.allowOverlap('stack-face', 'stack', 'the face shell round the mortar body')
        b.dropSlot('mortar', 'the joints are under a pixel at the LOD 1 distance: the mortar body is inside the brick block')
    }
    // concrete crown with a drip overhang, and the flue liner standing out of it
    b.box('crown', 'concrete', [-L / 2 - CROWN[1], Hs, -L / 2 - CROWN[1]], [L / 2 + CROWN[1], Hs + CROWN[0], L / 2 + CROWN[1]], {round: lod === 0 ? 4 * MM : 0})
    b.contact('crown', 'stack')
    const lh = LINER[0] / 2
    b.prismY('liner', 'brick', [[-lh, -lh], [lh, -lh], [lh, lh], [-lh, lh]], Hs - 0.3, Hs + CROWN[0] + LINER[2])
    if (lod < 2) {
        b.run({op: 'primitive', type: 'cube', name: 'flue', width: LINER[0] - 2 * LINER[1], height: 1, depth: LINER[0] - 2 * LINER[1], position: [0, Hs + CROWN[0] + LINER[2], 0]})
        b.cut('liner', ['flue'])
    }
    b.allowOverlap('liner', 'stack*', 'the liner runs down inside the stack'); b.allowOverlap('liner', 'crown', 'through the crown')
    b.envelope([L + 2 * CROWN[1], Hs + CROWN[0] + LINER[2], L + 2 * CROWN[1]], 1 * MM)
    b.landmark('two bricks and a joint a side', 'stack', 'size', 'x', L - 2 * RECESS)
    if (lod === 0) b.landmark('a course is 2 1/4 in + 3/8 in', 'brick-1-x+-' + Math.round((-L / 2 - course * 0 - (BRICK[0] + JOINT) / 2 + L) * 1000), 'min', 'y', course + JOINT / 2, 1 * MM)
    b.budget([8000, 200, 120][lod])
    return b
}
