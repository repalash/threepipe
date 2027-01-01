export interface Pixels {width: number; height: number; data: Uint8ClampedArray | Uint8Array}
export type Pixel = [number, number]

/** Four-connected components. Keep the dominant object, not stray flecks. */
function largest(labels: Uint8Array, w: number) {
    const n = labels.length, queue = new Int32Array(n)
    let best = new Int32Array(0)
    for (let start = 0; start < n; start++) {
        if (!labels[start]) continue
        let end = 0
        const visit = (i: number) => {
            if (!labels[i]) return
            labels[i] = 0
            queue[end++] = i
        }
        visit(start)
        for (let k = 0; k < end; k++) {
            const i = queue[k]
            if (i % w) visit(i - 1)
            if (i % w !== w - 1) visit(i + 1)
            visit(i - w)
            visit(i + w)
        }
        if (end > best.length) best = queue.slice(0, end)
    }
    for (const i of best) labels[i] = 1
    return best.length
}

/** Segment a single product on a plain surround, preserving enclosed details that match the background. */
export function segment({width: w, height: h, data}: Pixels, tolerance = 26) {
    const n = w * h
    if (w < 4 || h < 4 || !Number.isInteger(w) || !Number.isInteger(h) || data.length !== 4 * n ||
        !(tolerance >= 0 && tolerance <= 255)) throw new Error('Invalid image or threshold')
    const rim: number[] = []
    for (let x = 0; x < w; x++) rim.push(x, n - w + x)
    for (let y = 1; y < h - 1; y++) rim.push(y * w, y * w + w - 1)
    const background = [0, 1, 2, 3].map(c => rim.map(i => data[i * 4 + c]).sort((a, b) => a - b)[rim.length >> 1])
    const alpha = background[3] < 128
    const mask = new Uint8Array(n).fill(1), queue = new Int32Array(n)
    let end = 0
    const visit = (i: number, from = i) => {
        if (!mask[i]) return
        const k = i * 4
        if (data[k + 3] >= 128) {
            const delta = Math.max(Math.abs(data[k] - background[0]), Math.abs(data[k + 1] - background[1]),
                Math.abs(data[k + 2] - background[2]))
            // Follow gradual shadows across an otherwise plain backdrop. A strong local
            // colour step stops the fill even when the object has a similar colour.
            const j = 4 * from
            const step = Math.max(Math.abs(data[k] - data[j]), Math.abs(data[k + 1] - data[j + 1]),
                Math.abs(data[k + 2] - data[j + 2]))
            if (from === i ? delta > tolerance : delta > tolerance * 3 || step > tolerance * 0.45) return
        }
        mask[i] = 0
        queue[end++] = i
    }
    if (alpha) {
        for (let i = 0; i < n; i++) if (data[i * 4 + 3] < 128) mask[i] = 0
    } else {
        for (const i of rim) visit(i)
        for (let k = 0; k < end; k++) {
            const i = queue[k]
            if (i % w) visit(i - 1, i)
            if (i % w !== w - 1) visit(i + 1, i)
            visit(i - w, i)
            visit(i + w, i)
        }
    }
    const area = largest(mask, w)
    if (area < n * 0.01 || area > n * 0.96) throw new Error('No isolated object found. Try a plain background or a transparent PNG.')
    const clipped = rim.some(i => mask[i])
    return {mask, area, alpha, background, clipped}
}

/** Sobel gradient, non-maximum suppression and the outer contour. Pixel centres are at half-integers. */
export function features(image: Pixels, mask: Uint8Array) {
    const {width: w, height: h, data} = image
    const n = w * h
    if (mask.length !== n) throw new Error('Mask dimensions differ')
    const luma = new Float32Array(n), strength = new Float32Array(n), direction = new Int32Array(n)
    const boundary = new Uint8Array(n), edges = new Uint8Array(n)
    const contour: Pixel[] = []
    for (let i = 0; i < n; i++) luma[i] = (data[4 * i] + 2 * data[4 * i + 1] + data[4 * i + 2]) * 0.25
    for (let i = 0; i < n; i++) {
        if (!mask[i]) continue
        const x = i % w, y = Math.floor(i / w)
        if (!x || x === w - 1 || !mask[i - 1] || !mask[i + 1] || !mask[i - w] || !mask[i + w]) {
            boundary[i] = edges[i] = 1
            contour.push([x + 0.5, y + 0.5])
            continue
        }
        const a = i - w, b = i + w
        const gx = luma[a + 1] + 2 * luma[i + 1] + luma[b + 1] - luma[a - 1] - 2 * luma[i - 1] - luma[b - 1]
        const gy = luma[b - 1] + 2 * luma[b] + luma[b + 1] - luma[a - 1] - 2 * luma[a] - luma[a + 1]
        strength[i] = gx * gx + gy * gy
        direction[i] = Math.abs(gy) < 0.414 * Math.abs(gx) ? 1 : Math.abs(gx) < 0.414 * Math.abs(gy) ? w : gx * gy < 0 ? w - 1 : w + 1
    }
    for (let i = 0; i < n; i++) {
        const d = direction[i]
        if (strength[i] > 75 ** 2 && strength[i] > strength[i - d] && strength[i] >= strength[i + d]) edges[i] = 1
    }
    return {boundary, edges, contour}
}

/** Two sweeps over an eight-neighbour grid give a chamfer distance in pixels. */
export function distanceField(edge: Uint8Array, w: number) {
    const d = Float32Array.from(edge, value => value ? 0 : Infinity)
    for (const sign of [1, -1]) {
        for (let i = sign > 0 ? 0 : d.length - 1; i >= 0 && i < d.length; i += sign) {
            const up = i - w * sign
            if (up >= 0 && up < d.length) {
                d[i] = Math.min(d[i], d[up] + 1)
                if (i % w) d[i] = Math.min(d[i], d[up - 1] + Math.SQRT2)
                if (i % w !== w - 1) d[i] = Math.min(d[i], d[up + 1] + Math.SQRT2)
            }
            if (sign > 0 ? i % w : i % w !== w - 1) d[i] = Math.min(d[i], d[i - sign] + 1)
        }
    }
    return d
}

/** Select a starting tolerance for a single compact product. Penalize ragged masks and
 * background connected to the frame. A manual threshold can override this heuristic. */
export function chooseTolerance(image: Pixels) {
    const {width: w, height: h} = image
    let best = -Infinity, choice = 26
    for (const t of [26, 11, 8, 16, 21, 32, 40]) {
        let sample
        try {
            sample = segment(image, t)
        } catch {
            continue
        }
        if (sample.alpha) return t
        const {area, mask} = sample
        let perimeter = 0
        for (let i = 0; i < mask.length; i++) {
            if (!mask[i]) continue
            if (i < w || i >= (h - 1) * w || i % w === 0 || i % w === w - 1) perimeter += 3
            else if (!mask[i - w] || !mask[i + w] || !mask[i - 1] || !mask[i + 1]) perimeter++
        }
        const score = area ** 0.8 / perimeter
        if (score > best) {
            choice = t
            best = score
        }
    }
    return choice
}
