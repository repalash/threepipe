/**
 * roof-end: the end of the gable roof (kit-set.spec.md 1.5): a 0.5 m piece of the roof section that covers the gable
 * wall's top (0.2) and overhangs it 0.3 (the rake), closed with a barge board along both slopes at its outer end (+x).
 */
import {MM} from '../lib.mjs'
import {build as roof, HOUSE_D, PITCH, EAVES, underside} from '../roof/roof.mjs'

export const LEN = 0.5
const BARGE = [25 * MM, 0.2]

export const meta = {id: 'roof-end', label: 'Gable roof end (0.5 m, with barge boards)', colors: {}, ground: false, lods: [0, 1]}

export function build(b) {
    b.params = {...b.params, length: LEN}
    roof(b)
    const zE = HOUSE_D / 2 + EAVES
    for (const [k, s] of [[0, -1], [1, 1]]) {
        const n = `barge-${k}`
        const top = z => underside(z) + 30 * MM * Math.hypot(1, PITCH) + 6 * MM
        // a board in the end plane (x = LEN/2) along the slope, from the eave to the ridge, standing above the deck
        b.prismX(n, 'trim', [[0, top(0) + 10 * MM], [s * zE, top(s * zE) + 10 * MM], [s * zE, top(s * zE) - BARGE[1]], [0, top(0) - BARGE[1]]], LEN / 2, LEN / 2 + BARGE[0])
        b.touches(n, `deck-${k}`, 'the barge board closes the deck\'s end'); b.touches(n, 'ridge', 'meets the ridge cap'); b.touches(n, `fascia-${k}`, 'meets the fascia')
        b.touches(n, `soffit-${k}`, 'box overlap only')
    }
    b.touches('barge-0', 'barge-1', 'the two boards meet at the ridge')
    // centre the footprint (the barge boards stand outside the deck's end)
    b.shift([-BARGE[0] / 2, 0, 0])
    b.checks.envelope = null
    b.budget([600, 200][b.lod])
    return b
}
