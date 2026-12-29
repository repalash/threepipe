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

/** Columns of {@link eyeCorner}, from 8.4 to 16.9 mm towards the nose */
export const CORNER_COLUMNS = 18
export const cornerColumn = (i: number) => 8.4 + 0.5 * i

/**
 * The bottom of the corner of an eye at the nose, for {@link createEyeTissueGeometry}: between the lids beside the eyeball there is a
 * valley in the skin, as deep as the head happens to be made. For each column the height of its lowest line (y), where wet tissue
 * lies in it (z), and how much higher it may be in its middle: in mm from the middle of the eye. It stays below the edges of the lids.
 * @param nose where the nose is: -1 or 1, along x
 */
export function eyeCorner(position: ArrayLike<number>, index: ArrayLike<number>, center: ArrayLike<number>, nose: 1 | -1, radius = 0.0116): number[] | undefined {
    // the front of the skin on a grid of 0.5 mm, from y = -8 to 4
    const unit = EYE.radius / radius, rows = 25, low = -8, front = new Float32Array(CORNER_COLUMNS * rows).fill(-Infinity)
    for (let t = 0; t < index.length; t += 3) {
        const o = 3 * index[t], near = (position[o] - center[0]) * unit * nose
        if (near < 6 || near > 20 || Math.abs((position[o + 1] - center[1]) * unit) > 12) continue
        const a = 3 * index[t], b = 3 * index[t + 1], c = 3 * index[t + 2]
        const ax = near, ay = (position[a + 1] - center[1]) * unit, bx = (position[b] - center[0]) * unit * nose, by = (position[b + 1] - center[1]) * unit, cx = (position[c] - center[0]) * unit * nose, cy = (position[c + 1] - center[1]) * unit
        const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
        if (Math.abs(area) < 1e-9) continue
        for (let i = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - 8.4) * 2)); i <= Math.min(CORNER_COLUMNS - 1, (Math.max(ax, bx, cx) - 8.4) * 2); i++) {
            const x = cornerColumn(i)
            for (let j = Math.max(0, Math.ceil((Math.min(ay, by, cy) - low) * 2)); j <= Math.min(rows - 1, (Math.max(ay, by, cy) - low) * 2); j++) {
                const y = low + 0.5 * j, p = ((bx - x) * (cy - y) - (cx - x) * (by - y)) / area, q = ((cx - x) * (ay - y) - (ax - x) * (cy - y)) / area
                if (p < 0 || q < 0 || p + q > 1) continue
                front[i * rows + j] = Math.max(front[i * rows + j], (p * position[a + 2] + q * position[b + 2] + (1 - p - q) * position[c + 2] - center[2]) * unit)
            }
        }
    }
    const line: number[][] = []
    for (let i = 0; i < CORNER_COLUMNS; i++) {
        let sum = 0, at = 0, deep = Infinity
        for (let j = 4; j < rows - 4; j++) deep = Math.min(deep, Math.max(front[i * rows + j], 2))
        // the middle of all that is about as deep
        for (let j = 4; j < rows - 4; j++) {
            const w = Math.exp(-2 * (Math.max(front[i * rows + j], 2) - deep))
            sum += w
            at += w * (low + 0.5 * j)
        }
        // the lower one of the edges to both sides
        const y = at / sum, edge = [1, -1].map(way => {
            let high = -Infinity
            for (let j = 0; j < rows; j++) if ((low + 0.5 * j - y) * way > 0 && Math.abs(low + 0.5 * j - y) < 3.2) high = Math.max(high, front[i * rows + j])
            return high
        })
        line.push([y, deep, Math.min(...edge)])
    }
    if (line.some(([y, z]) => !isFinite(y) || z > 14)) return undefined
    return line.flatMap(([y, z, edge], i) => {
        const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(CORNER_COLUMNS - 1, i + 1)]]
        // it goes on from the front of the eyeball, and lies on the skin where that is higher
        const skin = (a[1] + 2 * z + b[1]) / 4, most = (a[2] + 2 * edge + b[2]) / 4 - 1.3, wet = Math.min(Math.max(skin + 0.3, 6.9 + 0.22 * (cornerColumn(i) - 9)), Math.max(most, skin - 0.4))
        return [(a[0] + 2 * y + b[0]) / 4, wet, Math.min(0.75, Math.max(0, most - wet))]
    }).map(v => Math.round(1000 * v) / 1000)
}
