// YAPE06 ported from JSFeat (Eugene Zatepyakin, MIT, see LICENSE-jsfeat.txt).
// Copyright 2007 Computer Vision Lab, EPFL, Switzerland. Author Vincent Lepetit.
import {Euler, Quaternion, Vector3, VisualFrame} from 'threepipe'
import {Landmark, Pose, Viewport} from '../reference-fit/camera-fit.js'

export interface Match extends Landmark {
    source: [number, number]
    weight: number
}
export type Picture = Pick<VisualFrame, 'width' | 'height' | 'data'>
interface Gray extends Viewport {gray: Float32Array}

function luminance({data, width, height}: Picture): Gray {
    const gray = new Float32Array(width * height)
    if (data.length !== 4 * gray.length) throw new Error('Expected RGBA pixels')
    for (let i = 0; i < gray.length; i++) gray[i] = (data[i * 4] * 77 + data[i * 4 + 1] * 150 + data[i * 4 + 2] * 29) / 256
    // Smooth one pixel before detecting extrema and sampling the sparse patch grid.
    const row = gray.slice()
    for (let i = 1; i < gray.length - 1; i++) row[i] = (gray[i - 1] + 2 * gray[i] + gray[i + 1]) / 4
    for (let i = width; i < gray.length - width; i++) gray[i] = (row[i - width] + 2 * row[i] + row[i + width]) / 4
    return {gray, width, height}
}

const border = 17
// Laplacian extrema with a minimum absolute Hessian eigenvalue. Keep at most
// one corner per cell so a detailed foreground feature cannot dominate the fit.
function corners({gray, width: w, height: h}: Gray, mask: Uint8Array) {
    const lap = new Float32Array(gray.length), d = 5 * w, a = 3 + 3 * w, b = 3 - 3 * w
    const size = Math.max(10, Math.round(Math.sqrt(gray.length / 650)))
    const cells = new Map<number, {x: number, y: number, score: number}>()
    const offsets = [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1]
    for (let y = border - 1; y <= h - border; y++) for (let x = border - 1; x <= w - border; x++) {
        const i = y * w + x
        lap[i] = gray[i - 5] + gray[i + 5] + gray[i - d] + gray[i + d] - 4 * gray[i]
    }
    for (let y = border; y < h - border; y++) for (let x = border; x < w - border; x++) {
        const i = y * w + x, trace = lap[i]
        if (!mask[i] || Math.abs(trace) < 18) continue
        if (offsets.some(k => trace > 0 ? trace <= lap[i + k] : trace >= lap[i + k])) continue
        const diff = gray[i - 5] + gray[i + 5] - gray[i - d] - gray[i + d]
        const xy = gray[i + a] + gray[i - a] - gray[i + b] - gray[i - b]
        const score = Math.abs(Math.abs(trace) - Math.hypot(diff, 2 * xy))
        const key = Math.floor(y / size) * w + Math.floor(x / size)
        if (score > (cells.get(key)?.score ?? 12)) cells.set(key, {x, y, score})
    }
    return Array.from(cells.values()).sort((p, q) => q.score - p.score).slice(0, 300)
}

// Zero-mean normalized cross-correlation cancels a local gain and brightness offset.
function patch(src: Gray, x: number, y: number, dst: Gray, step: number) {
    const samples: number[] = [], offsets: number[] = []
    let sum = 0, sum2 = 0
    for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) {
        const offset = (j * src.width + i) * step
        const v = src.gray[y * src.width + x + offset]
        offsets.push(offset)
        samples.push(v)
        sum += v
        sum2 += v * v
    }
    const n = samples.length, variance = sum2 - sum * sum / n
    if (variance < n * 9) return
    for (let i = 0; i < n; i++) samples[i] -= sum / n
    return (u: number, v: number) => {
        if (u < border || v < border || u >= dst.width - border || v >= dst.height - border) return -1
        let total = 0, squares = 0, dot = 0
        const base = v * dst.width + u
        for (let i = 0; i < n; i++) {
            const p = dst.gray[base + offsets[i]]
            total += p
            squares += p * p
            dot += samples[i] * p
        }
        const energy = squares - total * total / n
        return energy < n * 9 ? -1 : dot / Math.sqrt(energy * variance)
    }
}

// Get a translation proposal from a fixed central crop. This only centres
// the local search windows. Every match still needs a reverse check and a pose.
function shiftWindow(src: Gray, dst: Gray) {
    const {width, height} = src
    const range = Math.floor(Math.min(width, height) / 5)
    const stride = Math.max(2, Math.floor(range / 15))
    let best = 0.18, dx = 0, dy = 0
    const indices = []
    let sum = 0, sum2 = 0
    for (let y = range; y < height - range; y += stride) for (let x = range; x < width - range; x += stride) {
        const i = y * width + x
        indices.push(i)
        sum += src.gray[i]
        sum2 += src.gray[i] ** 2
    }
    const n = indices.length, variance = sum2 - sum * sum / n
    if (variance < 9 * n) return {dx, dy}
    for (let v = -range; v <= range; v += stride) for (let u = -range; u <= range; u += stride) {
        let total = 0, squares = 0, dot = 0
        for (const i of indices) {
            const p = dst.gray[i + v * width + u]
            total += p
            squares += p * p
            dot += src.gray[i] * p
        }
        const correlation = (dot - sum * total / n) / Math.sqrt(variance * (squares - total * total / n))
        if (correlation > best) {
            best = correlation
            dx = u
            dy = v
        }
    }
    return {dx, dy}
}

function locate(src: Gray, dst: Gray, x: number, y: number, radius: number, dx: number, dy: number) {
    const wide = patch(src, x, y, dst, 3), fine = patch(src, x, y, dst, 2)
    if (!wide || !fine) return
    const peaks = []
    let u = x, v = y, best = -1
    for (let j = dy - radius; j <= dy + radius; j += 3) for (let i = dx - radius; i <= dx + radius; i += 3) {
        const score = wide(x + i, y + j)
        if (score > 0.45) peaks.push({x: x + i, y: y + j, score})
        if (score > best) {
            best = score
            u = x + i
            v = y + j
        }
    }
    if (best < 0.55) return
    const cx = u, cy = v
    best = -1
    for (let j = cy - 3; j <= cy + 3; j++) for (let i = cx - 3; i <= cx + 3; i++) {
        const score = fine(i, j)
        if (score > best) {
            best = score
            u = i
            v = j
        }
    }
    if (best < 0.72) return
    let runner = 0
    for (const p of peaks) if ((p.x - u) ** 2 + (p.y - v) ** 2 >= 81) runner = Math.max(runner, p.score)
    const margin = wide(u, v) - runner
    if (margin < 0.025) return
    // Parabolic interpolation of the peak along the two image axes.
    const shift = (lo: number, hi: number) => best > Math.max(lo, hi) ? (hi - lo) / (2 * (2 * best - lo - hi)) : 0
    return {u, v, dx: shift(fine(u - 1, v), fine(u + 1, v)), dy: shift(fine(u, v - 1), fine(u, v + 1)),
        weight: Math.min(1, best * Math.sqrt(Math.min(1, margin / 0.25)))}
}

/** Model is a #506 capture at initial, with linear G-buffer depth and fixed clipping planes. */
export function findLandmarks(model: VisualFrame, picture: Picture, initial: Pose, near: number, far: number) {
    const {width, height, depth, mask} = model
    if (width !== picture.width || height !== picture.height || !depth || !mask ||
        depth.length !== width * height || mask.length !== depth.length || !(near > 0 && far > near)) {
        throw new Error('Expected same-size images, model depth, mask and clipping range')
    }
    const from = luminance(model), to = luminance(picture)
    const q = new Quaternion().setFromEuler(new Euler(...initial.rotation, 'YXZ'))
    const position = new Vector3(...initial.position)
    const f = height / (2 * Math.tan(initial.fov * Math.PI / 360))
    const {dx, dy} = shiftWindow(from, to)
    const radius = Math.max(6, 3 * Math.round(Math.min(width, height) / 45))
    const pairs: Match[] = []
    for (const {x, y} of corners(from, mask)) {
        const hit = locate(from, to, x, y, radius, dx, dy)
        if (!hit) continue
        const back = locate(to, from, hit.u, hit.v, radius, -dx, -dy)
        if (!back || Math.hypot(back.u - x, back.v - y) > 2) continue
        const z = near + depth[y * width + x] * (far - near)
        const world = new Vector3((x + 0.5 - width / 2) * z / f, (height / 2 - y - 0.5) * z / f, -z)
            .applyQuaternion(q).add(position).toArray()
        pairs.push({source: [x + 0.5, y + 0.5], world, pixel: [hit.u + 0.5 + hit.dx, hit.v + 0.5 + hit.dy],
            weight: Math.min(hit.weight, back.weight)})
    }
    return pairs.sort((a, b) => b.weight - a.weight)
}
