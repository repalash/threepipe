import {Vector3} from 'threepipe'
import {Landmark, Pose, project} from '../reference-fit/camera-fit.js'
import {reference, view} from './edges.js'

type Support = ReturnType<ReturnType<typeof reference>['measure']>
/** External survey observations only. Never pass points from the model being optimized. */
export interface Survey {
    fov: number
    controls: Landmark[]
}

function verified(pose: Pose, survey: Survey) {
    const {controls} = survey
    if (controls.length < 8 || survey.fov !== pose.fov) return false
    const world = controls.map(p => p.world)
    const points = world.map(p => new Vector3(...p))
    const origin = points[0].clone()
    // Reject flat or collapsed control geometry, independent of the scene units.
    const vectors = points.map(v => v.sub(origin))
    const longest = vectors.reduce((a, b) => a.lengthSq() > b.lengthSq() ? a : b)
    const span = longest.length()
    const normal = vectors.map(v => v.clone().cross(longest)).reduce((a, b) => a.lengthSq() > b.lengthSq() ? a : b)
    if (!(span > 0 && normal.length() > 0.1 * span ** 2)) return false
    normal.normalize()
    if (!vectors.some(v => Math.abs(normal.dot(v)) > 0.05 * span)) return false
    try {
        const pixels = project(world, pose, view)
        const cells = new Set<number>()
        for (const [i, {pixel: [x, y]}] of controls.entries()) {
            if (!(x >= 0 && x < 640 && y >= 0 && y < 480 && Math.hypot(pixels[i][0] - x, pixels[i][1] - y) <= 2)) return false
            cells.add(Math.floor(x / 160) + 4 * Math.floor(y / 120))
        }
        return cells.size >= 6
    } catch (err) {
        if (err instanceof RangeError) return false
        throw err
    }
}

export function assess(pose: Pose, evidence: Support, ambiguous: boolean, survey?: Survey) {
    const {score, cells, horizontal, vertical} = evidence
    if (ambiguous || !(score >= 0.30 && cells >= 4 && horizontal >= 8 && vertical >= 8)) {
        return {status: 'Not enough to go on' as const, reason: ambiguous ? 'Competing views disagree.' : 'Insufficient distributed edge support.'}
    }
    if (survey && verified(pose, survey)) {
        return {status: 'Camera calibrated' as const, reason: 'Independent metric controls agree within 2 px.', pose}
    }
    const reason = survey ? 'Independent controls failed.' : 'No independent metric controls.'
    return {status: 'Framing matched' as const, reason: reason + ' Distances cannot be trusted.', framingPose: pose}
}
