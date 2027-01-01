import {PerspectiveCamera, Vector3, Vector3Tuple} from 'threepipe'

export interface Pose {
    position: Vector3Tuple
    /** Camera-local orientation in YXZ order, stored as [x,y,z] radians. */
    rotation: Vector3Tuple
    /** Vertical field of view in degrees. */
    fov: number
}
export interface Landmark {
    world: Vector3Tuple
    pixel: [number, number]
    weight?: number
}
export interface Viewport {width: number; height: number}

export function project(points: Vector3Tuple[], pose: Pose, size: Viewport): [number, number][] {
    const {width, height} = size
    const camera = new PerspectiveCamera(pose.fov, width / height)
    camera.position.fromArray(pose.position)
    camera.rotation.set(...pose.rotation, 'YXZ')
    camera.updateMatrixWorld(true)
    const v = new Vector3()
    return points.map(p => {
        v.fromArray(p).applyMatrix4(camera.matrixWorldInverse)
        if (v.z >= 0) throw new RangeError('Landmark behind camera')
        v.applyMatrix4(camera.projectionMatrix)
        return [(1 + v.x) * width / 2, (1 - v.y) * height / 2]
    })
}

// Solve a small positive definite system by Cholesky factorization in place.
function solve(a: number[][], b: number[]) {
    const n = b.length
    for (let i = 0; i < n; i++) {
        for (let j = 0; j <= i; j++) {
            let t = a[i][j]
            for (let k = 0; k < j; k++) t -= a[i][k] * a[j][k]
            if (i === j && !(t > 0)) throw new Error('Ill-conditioned camera fit')
            a[i][j] = i === j ? Math.sqrt(t) : t / a[j][j]
        }
        for (let j = 0; j < i; j++) b[i] -= a[i][j] * b[j]
        b[i] /= a[i][i]
    }
    for (let i = n - 1; i >= 0; i--) {
        for (let j = i + 1; j < n; j++) b[i] -= a[j][i] * b[j]
        b[i] /= a[i][i]
    }
    return b
}

/** Local perspective fit. Start near the correct side. Only free FOV with points spread in depth.
 * Uses a Huber loss on each reprojection distance and diagonally damped least squares.
 * See https://ceres-solver.readthedocs.io/latest/nnls_solving.html#levenberg-marquardt
 */
export function fitCamera(points: Landmark[], initial: Pose, size: Viewport, {fitFov = false, huber = 4} = {}) {
    const world = points.map(p => p.world)
    let args = [...initial.position, ...initial.rotation]
    if (fitFov) args.push(initial.fov)
    if (![size.width, size.height, huber, initial.fov].every(v => Number.isFinite(v) && v > 0) ||
        initial.fov >= 180 || !args.every(Number.isFinite) || points.length < 6 ||
        points.some(p => ![...p.world, ...p.pixel, p.weight ?? 1].every(Number.isFinite) || (p.weight ?? 1) <= 0)) {
        throw new Error('Expected a valid pose, viewport and at least six weighted landmarks')
    }
    const origin = new Vector3().fromArray(world[0])
    const offsets = world.map(p => new Vector3().fromArray(p).sub(origin)).sort((a, b) => b.lengthSq() - a.lengthSq())
    const scale = offsets[0].length()
    const axis = offsets[0].clone().normalize()
    const normal = offsets.map(p => p.clone().cross(axis)).sort((a, b) => b.lengthSq() - a.lengthSq())[0]
    if (normal.length() <= scale * 1e-6) throw new Error('Spread landmarks across the model')
    normal.normalize()
    if (fitFov && offsets.every(p => Math.abs(normal.dot(p)) < scale * 1e-4)) {
        throw new Error('Lock FOV or include landmarks at different depths')
    }
    function evaluate(x: number[]) {
        const pose: Pose = {position: [x[0], x[1], x[2]], rotation: [x[3], x[4], x[5]], fov: x[6] ?? initial.fov}
        const uv = project(world, pose, size)
        const residuals: number[] = [], weights: number[] = []
        let cost = 0
        const errors = points.map(({pixel, weight = 1}, i) => {
            const dx = uv[i][0] - pixel[0], dy = uv[i][1] - pixel[1]
            const r = Math.hypot(dx, dy)
            residuals.push(dx, dy)
            const w = weight * (r > huber ? huber / r : 1)
            weights.push(w, w)
            cost += weight * (r > huber ? huber * (2 * r - huber) : r * r)
            return r
        })
        const rms = Math.sqrt(errors.reduce((v, d) => v + d * d, 0) / errors.length)
        return {pose, errors, rms, cost, residuals, weights}
    }
    let best = evaluate(args), damping = 0.001
    const history = [best.rms]
    for (let step = 0; step < 60 && best.cost > 1e-16 && damping < 1e10; step++) {
        const {residuals, weights} = best
        const current = args, lambda = damping
        const columns = current.map((v, j) => {
            const h = j < 3 ? scale * 1e-6 : j === 6 ? 1e-4 : 1e-6
            const trial = current.slice()
            trial[j] = v + h
            return evaluate(trial).residuals.map((r, i) => (r - residuals[i]) / h)
        })
        const dot = (a: number[], b: number[]) => a.reduce((s, v, k) => s + v * b[k] * weights[k], 0)
        const matrix = columns.map((a, i) => columns.map((b, j) => dot(a, b) * (i === j ? 1 + lambda : 1)))
        const delta = solve(matrix, columns.map(a => -dot(a, residuals)))
        const trial = args.map((v, i) => v + delta[i])
        if (fitFov) trial[6] = Math.max(1, Math.min(160, trial[6]))
        try {
            const next = evaluate(trial)
            if (next.cost < best.cost) {
                const gain = best.cost - next.cost
                best = next
                history.push(best.rms)
                args = trial
                damping = Math.max(1e-12, damping / 3)
                if (gain < 1e-12 * (1 + best.cost)) break
                continue
            }
        } catch (error) {
            if (!(error instanceof RangeError)) throw error
        }
        damping *= 10
    }
    const {pose, rms, errors} = best
    return {pose, rms, errors, history}
}
