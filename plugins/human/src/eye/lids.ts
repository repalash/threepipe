import {EYE} from './eyeShape'

/** Columns of {@link eyeLids}, from -LID_WIDTH to LID_WIDTH mm */
export const LID_COLUMNS = 24
export const LID_WIDTH = 13

/**
 * Where the lids of a head touch an eyeball, for {@link EyeSettings.lids}: for each of 24 columns from left to right the height of the
 * upper and of the lower one, in mm from the middle of the eye.
 * @param position places of the vertices of the head
 * @param center middle of the eyeball in the same space. The eye looks along +z there when it does not turn
 * @param moves morph targets that are on, like for lids that hang a little
 */
export function eyeLids(position: ArrayLike<number>, index: ArrayLike<number>, center: ArrayLike<number>, radius = 0.0116, moves: {by: ArrayLike<number>, amount: number}[] = []): number[] | undefined {
    const unit = EYE.radius / radius, on = moves.filter(m => m.amount), touch = (EYE.radius + 0.55) ** 2, far = (EYE.radius + 6) ** 2
    const a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0], corners = [a, b, c], found: number[][] = Array.from({length: LID_COLUMNS}, () => [])
    const column = (x: number) => (x / LID_WIDTH + 1) / 2 * (LID_COLUMNS - 1)
    for (let t = 0; t < index.length; t += 3) {
        // most triangles are nowhere near
        const o = 3 * index[t], x = (position[o] - center[0]) * unit, y = (position[o + 1] - center[1]) * unit, z = (position[o + 2] - center[2]) * unit
        if (z < -2 || x * x + y * y + z * z > far) continue
        corners.forEach((p, k) => {
            const v = 3 * index[t + k]
            for (let i = 0; i < 3; i++) p[i] = (position[v + i] + on.reduce((s, m) => s + m.amount * m.by[v + i], 0) - center[i]) * unit
        })
        // the line where the triangle comes to the ball: the wet edge of a lid may stay a little above it
        const r = corners.map(p => p[0] * p[0] + p[1] * p[1] + p[2] * p[2] - touch), cut: number[][] = []
        for (let k = 0; k < 3; k++) {
            const n = (k + 1) % 3
            if (r[k] > 0 === r[n] > 0) continue
            const s = r[k] / (r[k] - r[n])
            cut.push([0, 1, 2].map(i => corners[k][i] + s * (corners[n][i] - corners[k][i])))
        }
        if (cut.length < 2 || cut[0][2] < 2) continue
        const [p, q] = cut[0][0] < cut[1][0] ? cut : [cut[1], cut[0]]
        for (let i = Math.max(0, Math.ceil(column(p[0]) - 0.02)); i <= Math.min(LID_COLUMNS - 1, column(q[0]) + 0.02); i++) {
            const at = (i / (LID_COLUMNS - 1) * 2 - 1) * LID_WIDTH, s = q[0] - p[0] > 1e-6 ? Math.min(1, Math.max(0, (at - p[0]) / (q[0] - p[0]))) : 0.5
            found[i].push(p[1] + s * (q[1] - p[1]))
        }
    }
    // the eye is open in the widest gap of a column
    const open = found.map(ys => {
        ys.sort((p, q) => p - q)
        let best: [number, number] | undefined
        for (let i = 1; i < ys.length; i++) if (ys[i] - ys[i - 1] > (best ? best[0] - best[1] : 0.6)) best = [ys[i], ys[i - 1]]
        return best
    })
    const first = open.findIndex(o => o), last = LID_COLUMNS - 1 - [...open].reverse().findIndex(o => o)
    if (first < 0 || last - first < 4) return undefined
    const lids: number[] = []
    for (let i = 0; i < LID_COLUMNS; i++) {
        // beyond the corners they are closed
        const o = open[i] ?? (i < first || i > last ? undefined : open.slice(0, i).reverse().find(v => v)), end = open[i < first ? first : last]!, mid = (end[0] + end[1]) / 2, gone = Math.max(first - i, i - last)
        const half = Math.max(0, (end[0] - end[1]) / 2 - 1.2 * gone)
        lids.push(o ? o[0] : mid + half, o ? o[1] : mid - half)
    }
    return lids.map(v => Math.round(1000 * v) / 1000)
}
