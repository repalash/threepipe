/** grain-bin: a corrugated steel grain bin, 30 ft Ø, 7 rings, a 30° roof (farm-set.spec.md 1.6; farm/bin.mjs). */
import {MM, IN} from '../lib.mjs'
import {FT} from '../farm/farm.mjs'
import {buildBin, D, EAVE, PEAK, RINGS} from '../farm/bin.mjs'

export const meta = {id: 'grain-bin', label: 'Grain bin (corrugated, 30 ft, 7 rings)', colors: {}, originPart: 'slab'}

export function build(b) {
    const g = buildBin(b)
    b.landmark('eave 25\'9" over the slab (Sukup, 30 ft, 7 rings)', `ring-${RINGS - 1}`, 'max', 'y', 0.15 + EAVE)
    b.landmark('peak 34\'10" (Sukup)', 'fill-cap', 'max', 'y', 0.15 + PEAK)
    b.landmark('rings 44 in', 'ring-3', 'size', 'y', 44 * IN)
    b.landmark('diameter 30 ft at the sheet (+ the corrugation)', 'ring-3', 'max', 'x', D / 2 + 11.4 * MM * (b.lod === 2 ? 0.5 : 1), 0.5 * MM)
    b.landmark('the roof at 30°: its rise from the eave to the collar', 'roof', 'size', 'y', (D / 2 + 11.4 * MM + 0.06 - (38 * IN / 2 + 0.03)) * Math.tan(Math.PI / 6) + 1 * MM / Math.cos(Math.PI / 6), 1 * MM)
    b.budget([60000, 20000, 3000][b.lod])
    return b
}
