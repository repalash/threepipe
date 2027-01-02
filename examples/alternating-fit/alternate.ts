import {GeneratorRecipe, IObject3D, RuntimeGeneratorPlugin, Vector3, Vector3Tuple, VisualFrame} from 'threepipe'
import {controls, snap} from '../generator-fit/fit.js'
import {Pose, project} from '../reference-fit/camera-fit.js'
import {findLandmarks, Picture} from '../automatic-landmarks/match.js'
import {robustCamera} from '../automatic-landmarks/consensus.js'
import {reference, rotation, surface, Surface, view} from './edges.js'
import {assess, Survey} from './assessment.js'

type Params = Record<string, number>
interface Request {
    generators: RuntimeGeneratorPlugin
    object: IObject3D
    names: string[]
    capture: (pose: Pose) => Promise<VisualFrame>
    initial: Pose
    image: Picture
    relativeDepth?: Picture
    near: number
    far: number
    survey?: Survey
    progress?: (message: string) => void
}

// Fixed evaluation grid. Project the same points under each pose, including after a shape change.
export function grid(frame: Surface, pose: Pose) {
    const f = 240 / Math.tan(pose.fov * Math.PI / 360)
    const q = rotation(pose), origin = new Vector3(...pose.position)
    const out: Vector3Tuple[] = []
    for (let y = 9; y < 480; y += 17) for (let x = 9; x < 640; x += 17) {
        const z = frame.z[640 * y + x]
        if (z) out.push(new Vector3((x - 319.5) * z / f, (239.5 - y) * z / f, -z).applyQuaternion(q).add(origin).toArray())
    }
    return out
}

export function drift(points: Vector3Tuple[], a: Pose, b: Pose) {
    if (!points.length) return Infinity
    try {
        const pixels = project(points, b, view)
        return project(points, a, view).reduce((s, [x, y], i) =>
            s + Math.hypot(x - pixels[i][0], y - pixels[i][1]), 0) / points.length
    } catch (err) {
        if (err instanceof RangeError) return Infinity
        throw err
    }
}

/** Fit a disposable working copy. Restore the input recipe even after a successful fit. */
export async function alternate(request: Request) {
    const {generators, object, names, capture, initial, image, relativeDepth, near, far, survey, progress} = request
    const recipe = object.userData.generator as GeneratorRecipe
    const available = controls((await generators.module(recipe.url)).generator)
    if (!names.length || names.length !== new Set(names).size) throw new Error('Select distinct controls')
    const selected = names.map(name => {
        const c = available.find(a => a.name === name)
        if (!c) throw new Error('Expected a bounded numeric control ' + name)
        return c
    })
    const original: Params = Object.fromEntries(selected.map(c => [c.name, recipe.params[c.name] ?? c.default]))
    const target = reference(image, relativeDepth)
    const render = async(pose: Pose) => surface(await capture(pose), near, far)
    const begin = await render(initial)
    const points = grid(begin, initial)
    let params = original, pose = initial, current = begin, evidence = target.measure(begin)
    let trials = 0
    const record = (label: string) => ({label, candidate: pose, params, evidence, trials})
    const history = [record('Start')]
    let ambiguous = true
    const apply = (patch: Params) => generators.regenerate(object, {params: patch})
    async function camera(round: number) {
        progress?.(round ? 'Round ' + round + ' · camera' : 'Matching the starting model')
        // Anchor every proposal to the same rough view. Recompute world points after every rebuild.
        const frame = round ? await render(initial) : begin
        const pairs = findLandmarks({...view, data: frame.gray, mask: Uint8Array.from(frame.z, z => Number(z > 0)),
            depth: Float32Array.from(frame.z, z => (z - near) / (far - near))}, image, initial, near, far)
        const patches = robustCamera(pairs, initial, view)
        const lines = target.propose(frame, initial) ?? []
        const candidates = lines.slice(0, 2).map(r => r.pose)
        if (patches.status === 'matched') candidates.unshift(patches.pose)
        const tested = [{pose, evidence}]
        for (const proposal of candidates) {
            const candidate = await render(proposal)
            const score = target.measure(candidate)
            tested.push({pose: proposal, evidence: score})
            if (score.score > evidence.score) {
                pose = proposal
                current = candidate
                evidence = score
            }
        }
        // Require a second hypothesis that agrees, and no near-tied, distant alternative.
        const competitive = tested.filter(t => t.evidence.score >= evidence.score - 0.035)
        ambiguous = competitive.length < 2 || competitive.some(t => drift(points, t.pose, pose) > 8)
    }
    async function shape(round: number) {
        progress?.('Round ' + round + ' · model dimensions')
        // One shrinking coordinate sweep, snapped to the generator's declared grid.
        for (const c of selected) {
            const start = params[c.name]
            const radius = Math.max(c.step ?? 0, (Math.abs(start) || c.max - c.min) * 0.04 / 2 ** (round - 1))
            for (const sign of [-1, 1]) {
                const value = snap(Math.max(c.min, Math.min(c.max, start + sign * radius)), c)
                if (value === start) continue
                const patch = {...params, [c.name]: value}
                await apply(patch)
                trials++
                const candidate = await render(pose)
                const score = target.measure(candidate)
                if (score.score > evidence.score) {
                    params = patch
                    current = candidate
                    evidence = score
                }
            }
        }
        await apply(params)
    }
    try {
        await camera(0)
        history.push(record('Camera only'))
        for (let round = 1; round <= 3; round++) {
            await shape(round)
            await camera(round)
            history.push(record('Round ' + round))
        }
        const result = assess(pose, evidence, ambiguous, survey)
        return {result, history, begin, current, points, ambiguous}
    } finally {
        await apply(original)
    }
}
