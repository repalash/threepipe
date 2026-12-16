/**
 * gable-wall: the triangular end wall under the gable roof (kit-set.spec.md 1.5, the roof's gable end variant), 6 m
 * wide, rising 6:12 to 1.5 m, with the wall panel's layers and rake trim along its top edges. Origin: like a wall
 * panel's (x along the wall, z out of it, y = 0 the top of the storey wall below).
 */
import {MM} from '../lib.mjs'
import {T, SIDING_T, DRYWALL, sidingSection} from '../kit/kit.mjs'
import {HOUSE_D, PITCH} from '../roof/roof.mjs'

const RAKE = [150 * MM, 25 * MM] // (chosen) the rake board's depth and thickness

export const meta = {id: 'gable-wall', label: 'Gable wall (6 m, 6:12)', colors: {}, origin: 'wall', lods: [0, 1]}

export function build(b) {
    const lod = b.lod
    const W = HOUSE_D, Hr = W / 2 * PITCH, face = T / 2 - SIDING_T
    b.box('core', 'siding', [-W / 2, 0, -T / 2 + DRYWALL], [W / 2, Hr, face])
    b.box('drywall', 'plaster', [-W / 2, 0, -T / 2], [W / 2, Hr, -T / 2 + DRYWALL])
    b.prismX('siding', 'siding', sidingSection(face, Hr, lod), -W / 2, W / 2)
    // trim the rectangle to the gable: everything above the roof's underside goes
    for (const part of ['core', 'drywall', 'siding']) {
        const cuts = [-1, 1].map(s => {
            const n = `${part}-cut-${s > 0 ? 'r' : 'l'}`
            const a = Math.atan(PITCH)
            // a big box whose bottom face lies on the underside line through (0, Hr) and (±W/2, 0)
            b.run({op: 'primitive', type: 'cube', name: n, width: 8, height: 4, depth: 1, position: [0, 2, 0]})
            b.run({op: 'transform', object: n, angle: -s * a, axis: 'z', pivot: [0, 0, 0]})
            b.run({op: 'transform', object: n, move: [0, Hr, 0]})
            return n
        })
        b.cut(part, cuts)
    }
    b.contact('siding', 'core', 'z'); b.contact('core', 'drywall', 'z')
    // rake boards just under the roof's underside, on the outside face
    for (const [k, s] of [[0, -1], [1, 1]]) {
        const n = `rake-${k}`
        const x0 = s * W / 2, y0 = 0
        b.prismZ(n, 'trim', [[0, Hr], [x0, y0], [x0, y0 - RAKE[0]], [0, Hr - RAKE[0]]], T / 2, T / 2 + RAKE[1])
        b.touches(n, 'siding', 'the rake board is nailed over the siding')
    }
    b.envelope([W, Hr + RAKE[0], T + RAKE[1]], 1 * MM)
    b.landmark('rises 1.5 m (6:12 over 3 m)', 'core', 'max', 'y', Hr, 1 * MM)
    b.budget([1000, 200][lod])
    return b
}
