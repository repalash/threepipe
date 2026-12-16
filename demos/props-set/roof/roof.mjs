/**
 * roof: a 2 m section of gable roof (kit-set.spec.md 1.5) over a 6 m deep house, 6:12 pitch, 0.3 m eaves. The ridge
 * runs along x; sections tile along it. Origin: the top of the walls (y = 0), centred on the house (z = 0); the roof's
 * underside meets each wall's outside top edge (z = ±3.0). Shingle courses (5 in exposure) are real steps at LOD 0.
 */
import {MM, IN} from '../lib.mjs'
import {PANEL} from '../kit/kit.mjs'

export const HOUSE_D = 6.0, PITCH = 0.5, EAVES = 0.3 // (chosen): the house depth (outside faces), 6:12, the overhang
const DECK = 30 * MM, COURSE = 5 * IN, SHINGLE_T = 6 * MM, FASCIA = [25 * MM, 0.2], SOFFIT = 12 * MM, RIDGE = [0.15, 25 * MM]

// two levels: under 1k triangles at LOD 0 (lod.md)
export const meta = {id: 'roof', label: 'Gable roof section (2 m, 6:12)', colors: {}, ground: false, lods: [0, 1]}

/** the underside of the roof at z: y = 0 at the walls' outside faces, rising 6 in 12 to the ridge */
export const underside = z => (HOUSE_D / 2 - Math.abs(z)) * PITCH

export function build(b) {
    const lod = b.lod
    const LEN = b.params.length ?? PANEL
    const cos = 1 / Math.hypot(1, PITCH), dyDeck = DECK / cos // the deck's thickness, measured vertically
    const zE = HOUSE_D / 2 + EAVES
    for (const [k, s] of [[0, -1], [1, 1]]) {
        // the deck: from the eave edge up to the ridge line, its top line a sawtooth of shingle courses at LOD 0
        const top = z => underside(z) + dyDeck
        const pts = [[0, underside(0)], [s * zE, underside(s * zE)]]
        if (lod === 0) {
            const run = zE, n = Math.ceil((run / cos) / COURSE), dz = run / n
            // each course's butt is SHINGLE_T proud of the one above it
            for (let i = 0; i < n; i++) {
                const za = s * (zE - i * dz), zb = s * (zE - (i + 1) * dz)
                pts.push([za, top(za) + SHINGLE_T * 1.0], [zb, top(zb)])
            }
        } else pts.push([s * zE, top(s * zE)], [0, top(0)])
        b.prismX(`deck-${k}`, 'shingle', pts, -LEN / 2, LEN / 2)
        // fascia on the rafter tails and the soffit back to the wall
        const yE = underside(s * zE), yB = yE - 0.15 - (FASCIA[1] - 0.15)
        b.box(`fascia-${k}`, 'trim', [-LEN / 2, yB, s > 0 ? zE : -zE - FASCIA[0]], [LEN / 2, yE + dyDeck * 0.5, s > 0 ? zE + FASCIA[0] : -zE])
        b.box(`soffit-${k}`, 'trim', [-LEN / 2, yB, s > 0 ? HOUSE_D / 2 : -zE], [LEN / 2, yB + SOFFIT, s > 0 ? zE : -HOUSE_D / 2])
        b.touches(`fascia-${k}`, `deck-${k}`, 'the fascia covers the deck\'s edge'); b.touches(`soffit-${k}`, `fascia-${k}`, 'the soffit meets the fascia')
    }
    b.touches('deck-0', 'deck-1', 'the two planes meet at the ridge')
    // ridge cap over the joint
    const yR = underside(0) + dyDeck
    b.prismX('ridge', 'shingle', [[-RIDGE[0] / 2, yR - RIDGE[0] / 2 * PITCH + (lod === 0 ? SHINGLE_T : 0)], [0, yR + (lod === 0 ? SHINGLE_T : 0)], [RIDGE[0] / 2, yR - RIDGE[0] / 2 * PITCH + (lod === 0 ? SHINGLE_T : 0)], [RIDGE[0] / 2, yR - RIDGE[0] / 2 * PITCH + RIDGE[1] + (lod === 0 ? SHINGLE_T : 0)], [0, yR + RIDGE[1] + (lod === 0 ? SHINGLE_T : 0)], [-RIDGE[0] / 2, yR - RIDGE[0] / 2 * PITCH + RIDGE[1] + (lod === 0 ? SHINGLE_T : 0)]], -LEN / 2, LEN / 2)
    b.allowOverlap('ridge', 'deck-*', 'the cap laps over both planes')
    b.landmark('the deck at the ridge: 1.5 m over the walls (6:12 over 3 m) + the deck', 'deck-0', 'max', 'y', HOUSE_D / 2 * PITCH + dyDeck)
    b.landmark('the eave edge 0.3 m past the walls', 'deck-1', 'max', 'z', HOUSE_D / 2 + EAVES)
    b.landmark('eaves 0.3 m past the walls', 'soffit-1', 'max', 'z', HOUSE_D / 2 + EAVES)
    b.landmark('the soffit meets the wall face', 'soffit-1', 'min', 'z', HOUSE_D / 2)
    b.budget([1500, 150][lod])
    if (!b.params.length) b.tile = {step: [PANEL, 0, 0]}
    return b
}
