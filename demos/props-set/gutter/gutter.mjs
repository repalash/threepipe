/**
 * gutter: a 2 m run of 5 in K-style gutter (kit-set.spec.md 1.7), on hidden hangers every 600 mm. Origin: on the fascia
 * face it hangs on (z = 0, the gutter in +z), at the gutter's bottom (y = 0), centred on x. Runs tile along x.
 */
import {MM, IN} from '../lib.mjs'

// a 5 in K-style section: [z, y] along the sheet, back (on the fascia) to the front lip (chosen proportions)
const SECTION = [[0, 89], [0, 0], [76, 0], [86, 15], [86, 40], [100, 52], [110, 70], [127, 80], [127, 89], [119, 89]].map(([z, y]) => [z * MM, y * MM])
const SHEET = 1 * MM, RUN = 2.0, HANGER = [25 * MM, 2 * MM], HANGER_STEP = 0.6

// two levels: about 100 triangles at LOD 0 (lod.md)
export const meta = {id: 'gutter', label: 'Gutter (5 in K-style, 2 m)', colors: {}, origin: 'wall', lods: [0, 1]}

/** the sheet as a closed section: the line and the line offset SHEET to its inside (left of the walk) */
export function sheet(line, t) {
    const n = line.length, off = []
    for (let i = 0; i < n; i++) {
        const a = line[Math.max(0, i - 1)], c = line[Math.min(n - 1, i + 1)]
        // the inside normal: the walk turns left round the trough
        let dz = c[0] - a[0], dy = c[1] - a[1]
        const l = Math.hypot(dz, dy)
        const nz = -dy / l, ny = dz / l
        // a miter at a corner keeps the sheet's thickness
        let k = 1
        if (i > 0 && i < n - 1) {
            const u = [line[i][0] - a[0], line[i][1] - a[1]], v = [c[0] - line[i][0], c[1] - line[i][1]]
            const lu = Math.hypot(...u), lv = Math.hypot(...v)
            const cos = (u[0] * v[0] + u[1] * v[1]) / (lu * lv)
            k = 1 / Math.sqrt(Math.max(0.2, (1 + cos) / 2))
        }
        off.push([line[i][0] + nz * t * k, line[i][1] + ny * t * k])
    }
    return [...line, ...off.reverse()]
}

export function build(b) {
    const lod = b.lod
    const line = lod === 0 ? SECTION : [SECTION[0], SECTION[1], SECTION[2], [127 * MM, 80 * MM], [127 * MM, 89 * MM]]
    b.prismX('gutter', 'aluminium', sheet(line, SHEET), -RUN / 2, RUN / 2)
    if (lod === 0) for (let i = 0, x = -RUN / 2 + HANGER_STEP / 2; x < RUN / 2; x += HANGER_STEP, i++) {
        const n = `hanger-${i}`
        // a strap across the top, from inside the back to under the front lip
        b.box(n, 'aluminium', [x - HANGER[0] / 2, 89 * MM - 1.5 * SHEET - HANGER[1], SHEET], [x + HANGER[0] / 2, 89 * MM - 1.5 * SHEET, 118 * MM])
        b.touches(n, 'gutter', 'the hanger clips between the back and the lip')
    }
    b.envelope([RUN, 89 * MM, 127 * MM], 1 * MM)
    b.landmark('5 in across the top', 'gutter', 'size', 'z', 127 * MM)
    b.budget([600, 100][lod])
    b.tile = {step: [RUN, 0, 0]}
    return b
}
