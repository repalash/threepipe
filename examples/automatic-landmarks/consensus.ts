// Adapted from JSFeat motion_estimator.ransac and ransac_params_t.update_iters.
// Eugene Zatepyakin, MIT, see LICENSE-jsfeat.txt. Uses #516 as the camera kernel.
import {fitCamera, Pose, project, Viewport} from '../reference-fit/camera-fit.js'
import {Match} from './match.js'

function spread(points: Match[], {width, height}: Viewport) {
    // Small eigenvalue of the pixel covariance rejects a single feature or line.
    const n = points.length
    let x = 0, y = 0, xx = 0, xy = 0, yy = 0
    for (const {pixel: [u, v]} of points) {
        x += u
        y += v
        xx += u * u
        xy += u * v
        yy += v * v
    }
    xx -= x * x / n
    xy -= x * y / n
    yy -= y * y / n
    return (xx + yy - Math.hypot(xx - yy, 2 * xy)) / (2 * n) > (0.05 * Math.min(width, height)) ** 2
}

function degenerate(error: unknown) {
    return error instanceof RangeError || error instanceof Error && /Spread|Ill-conditioned/.test(error.message)
}

const refuse = (reason: string) => ({status: 'not enough to go on' as const, reason})

/** Fixed intrinsics. Return no camera at all if the one-to-one correspondences do not agree. */
export function robustCamera(pairs: Match[], initial: Pose, size: Viewport) {
    const points: Match[] = []
    const seen = new Set<string>()
    for (const p of pairs.slice().sort((a, b) => b.weight - a.weight)) {
        if (!(p.weight >= 0.3 && p.weight <= 1) || ![...p.pixel, ...p.world].every(Number.isFinite)) continue
        const id = p.world.join(',')
        if (seen.has(id) || points.some(q => Math.hypot(q.pixel[0] - p.pixel[0], q.pixel[1] - p.pixel[1]) < 4)) continue
        seen.add(id)
        points.push(p)
    }
    const minimum = Math.max(12, Math.ceil(points.length * 0.4))
    if (points.length < minimum) return refuse('Too few confident, distinct matches')
    if (!spread(points, size)) return refuse('Features cover too little of the image')
    const gate = Math.max(1.5, Math.min(size.width, size.height) * 0.006)
    const world = points.map(p => p.world)
    function consensus(pose: Pose) {
        const pixels = project(world, pose, size)
        return points.filter(({pixel: [u, v]}, i) => Math.hypot(u - pixels[i][0], v - pixels[i][1]) <= gate)
    }
    // A fixed sequence keeps repeated runs on the same capture reproducible.
    let state = 42, limit = 80
    let best: Match[] = []
    for (let i = 0; i < limit; i++) {
        const sample = new Set<Match>()
        while (sample.size < 6) {
            state = (Math.imul(1664525, state) + 1013904223) >>> 0
            sample.add(points[Math.floor(state / 4294967296 * points.length)])
        }
        try {
            const hypothesis = fitCamera([...sample], initial, size)
            const inliers = consensus(hypothesis.pose)
            if (inliers.length <= best.length || !spread(inliers, size)) continue
            best = inliers
            const trials = Math.log(0.01) / Math.log(1 - (best.length / points.length) ** 6)
            limit = Math.min(limit, Math.max(8, Math.ceil(trials)))
        } catch (error) {
            // A six-point subset can be degenerate or project behind the camera.
            if (!degenerate(error)) throw error
        }
    }
    if (best.length < minimum) return refuse('Too few matches agree on one camera')
    // Refit after removing outliers, never publish a pose estimated from rejected pairs.
    for (let i = 0; i < 6; i++) {
        if (best.length < minimum || !spread(best, size) || best.reduce((s, p) => s + p.weight, 0) / best.length < 0.45) {
            return refuse('Weak or concentrated support')
        }
        let fit
        try {
            fit = fitCamera(best, initial, size, {huber: gate / 2})
        } catch (error) {
            if (!degenerate(error)) throw error
            return refuse('Unstable camera fit')
        }
        const kept = best.filter((_, k) => fit.errors[k] <= gate)
        if (kept.length === best.length) {
            return {status: 'matched' as const, pose: fit.pose, rms: fit.rms, landmarks: best}
        }
        best = kept
    }
    return refuse('Unstable camera fit')
}
