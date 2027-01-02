import {describe, expect, test} from 'vitest'
import {Vector3, Vector3Tuple} from 'threepipe'
import {Pose, project} from '../../examples/reference-fit/camera-fit'
import {assess} from '../../examples/alternating-fit/assessment'
import {reference, rotation, view} from '../../examples/alternating-fit/edges'
import {photos} from '../../examples/automatic-landmarks/photos'
import {target} from '../../examples/automatic-landmarks/fixtures'

const support = {score: 0.6, cells: 9, horizontal: 32, vertical: 40}
const simple: Pose = {position: [0, 0, 10], rotation: [0, 0, 0], fov: 45}

function survey(pose: Pose) {
    const world: Vector3Tuple[] = []
    for (const x of [-3, 0, 3]) for (const y of [-2, 2]) for (const z of [-1, 1]) {
        world.push(new Vector3(x, y, z - 10).applyQuaternion(rotation(pose)).add(new Vector3(...pose.position)).toArray())
    }
    const pixels = project(world, pose, view)
    return {fov: pose.fov, controls: world.map((p, i) => ({world: p, pixel: pixels[i]}))}
}

describe('alternating fit', () => {
    test('a metric survey can confirm a camera independently of the proxy', () => {
        const fixed = survey(simple)
        expect(assess(simple, support, false, fixed).status).toBe('Camera calibrated')
        expect(assess(simple, support, false, {...fixed, fov: 55}).status).toBe('Framing matched')
        const flat = fixed.controls.map(p => ({...p, world: [p.world[0], p.world[1], 0] as Vector3Tuple}))
        expect(assess(simple, support, false, {...fixed, controls: flat}).status).toBe('Framing matched')
        fixed.controls[0].pixel[0] += 4
        expect(assess(simple, support, false, fixed).status).toBe('Framing matched')
    })

    test('the off-centre entrance solution cannot claim calibration', () => {
        const truth = photos[2].pose
        // Observed candidate from the physical iPhone, about 41 cm off.
        const pose: Pose = {...truth, position: [-1.65261, -29.50254, 8.31048], rotation: [0.88251, -0.16217, -0.19093]}
        for (const evidence of [undefined, survey(truth)]) {
            const result = assess(pose, support, false, evidence)
            expect(result.status).toBe('Framing matched')
            expect(result.reason).toContain('Distances cannot be trusted')
            expect(result).not.toHaveProperty('pose')
        }
    })

    test('hall 2.73 m off can have identical pixels and must fail calibration', () => {
        const truth = target(false)
        const fixed = survey(truth)
        const centre = new Vector3(...truth.position)
        const scale = 1 + 2.73 / centre.length()
        const pose = {...truth, position: centre.clone().multiplyScalar(scale).toArray()}
        expect(centre.distanceTo(new Vector3(...pose.position))).toBeCloseTo(2.73, 6)
        const scaled = fixed.controls.map(p => new Vector3(...p.world).multiplyScalar(scale).toArray())
        project(scaled, pose, view).forEach(([x, y], i) => {
            expect(x).toBeCloseTo(fixed.controls[i].pixel[0])
            expect(y).toBeCloseTo(fixed.controls[i].pixel[1])
        })
        expect(assess(pose, support, false).status).toBe('Framing matched')
        expect(assess(pose, support, false, fixed).status).toBe('Framing matched')
    })

    test('weak or competing projections return neither type of camera', () => {
        for (const result of [
            assess(simple, support, true, survey(simple)),
            assess(simple, {...support, cells: 1}, false),
            assess(simple, {...support, vertical: 0}, false),
            assess(simple, {...support, score: 0.1}, false),
        ]) {
            expect(result.status).toBe('Not enough to go on')
            expect(result).not.toHaveProperty('pose')
            expect(result).not.toHaveProperty('framingPose')
        }
    })

    test('no camera proposal on empty model data', () => {
        const gray = new Uint8ClampedArray(640 * 480 * 4)
        const fields = reference({...view, data: gray})
        const frame = {gray, z: new Float32Array(640 * 480)}
        expect(fields.propose(frame, simple)).toBeNull()
        expect(fields.measure(frame).score).toBe(0)
    })
})
