import {compareVisualFrames, GeneratorInfo, GeneratorRecipe, RuntimeGeneratorPlugin, VisualFrame} from 'threepipe'
import {fitCamera, Landmark, Pose} from '../reference-fit/camera-fit.js'
import {fitParameters} from '../reference-fit/optimize.js'

export type Reference = {image: VisualFrame} & (
    {pose: Pose} | {initial: Pose, landmarks: Landmark[], fitFov?: boolean}
)
type Values = Record<string, number>
export interface Trial {params: Values, overlap: number[], loss: number, ms: number}

export function controls(generator: GeneratorInfo) {
    return Object.entries(generator.params).flatMap(([name, spec]) => {
        const {min, max, step} = spec
        if (spec.type !== 'number' || typeof spec.default !== 'number' || min === undefined || max === undefined ||
            ![min, max, spec.default].every(Number.isFinite) || min >= max || spec.default < min || spec.default > max ||
            step !== undefined && (!Number.isFinite(step) || step <= 0 || step > max - min)) return []
        return [{name, label: spec.label ?? name, min, max, step, default: spec.default}]
    })
}

// Preserve decimal grids across zero, including values written in scientific notation.
function decimalPlaces(value: number) {
    const [base, exponent] = String(value).split('e')
    return Math.max(0, (base.split('.')[1]?.length ?? 0) - Number(exponent ?? 0))
}

// Anchor the step grid at the declared minimum. Never clamp to an off-grid upper bound.
export function snap(value: number, {min, max, step}: ReturnType<typeof controls>[number]) {
    if (!step) return value
    const last = Math.floor((max - min) / step + 1e-9)
    const index = Math.min(last, Math.max(0, Math.round((value - min) / step)))
    const digits = Math.max(decimalPlaces(min), decimalPlaces(step))
    const snapped = min + index * step
    return digits <= 100 ? Number(snapped.toFixed(digits)) : snapped
}

export function calibrate(reference: Reference) {
    if (!reference.image.mask?.some(Boolean)) throw new Error('Expected a nonempty foreground mask')
    if ('pose' in reference) return {pose: reference.pose, rms: null}
    const {pose, rms} = fitCamera(reference.landmarks, reference.initial, reference.image, {fitFov: reference.fitFov})
    return {pose, rms}
}

// Compare just the shared image channels. A reference can be a photograph with a supplied mask.
function pixels({width, height, data, mask}: VisualFrame) {
    if (!mask) throw new Error('Capture requires a foreground mask')
    return {width, height, data, mask}
}

/** Fit selected numeric controls on a live object. Render all views before changing the recipe again. */
export async function fitGenerator(
    generators: RuntimeGeneratorPlugin, object: Parameters<RuntimeGeneratorPlugin['regenerate']>[0],
    names: string[], references: Reference[],
    capture: (pose: Pose, index: number) => Promise<VisualFrame>,
    onTrial?: (trial: Trial, bestFrames: VisualFrame[] | undefined, count: number) => void,
    {rounds = 7, minOverlap = 0.85} = {},
) {
    if (!references.length || !(minOverlap >= 0 && minOverlap <= 1)) throw new Error('Expected views and a valid overlap threshold')
    if (!names.length || new Set(names).size !== names.length) throw new Error('Select distinct parameters')
    const recipe = object.userData.generator as GeneratorRecipe
    const {generator} = await generators.module(recipe.url)
    const available = controls(generator)
    const selected = names.map(name => {
        const control = available.find(c => c.name === name)
        if (!control) throw new Error('Expected a bounded numeric parameter: ' + name)
        return control
    })
    const cameras = references.map(calibrate)
    const original: Values = {}, initial: Values = {}, ranges: Record<string, [number, number]> = {}
    for (const c of selected) {
        original[c.name] = recipe.params[c.name] ?? c.default
        initial[c.name] = snap(original[c.name], c)
        ranges[c.name] = [c.min, c.max]
    }
    const cache = new Map<string, Trial>()
    let best: Trial | undefined
    const score = async(candidate: Values) => {
        const params = Object.fromEntries(selected.map(c => [c.name, snap(candidate[c.name], c)]))
        const key = JSON.stringify(params)
        const previous = cache.get(key)
        if (previous) return previous.loss
        const start = performance.now()
        await generators.regenerate(object, {params})
        const overlap: number[] = [], frames: VisualFrame[] = []
        for (const [i, {pose}] of cameras.entries()) {
            const frame = pixels(await capture(pose, i))
            frames.push(frame)
            overlap.push(compareVisualFrames(pixels(references[i].image), frame).metrics.iou)
        }
        const loss = 1 - overlap.reduce((sum, v) => sum + v, 0) / overlap.length
        const trial = {params, overlap, loss, ms: performance.now() - start}
        cache.set(key, trial)
        if (!best || loss < best.loss) best = trial
        onTrial?.(trial, best === trial ? frames : undefined, cache.size)
        return loss
    }
    // Two controls can compensate for each other (e.g. wall and roof heights).
    // Rank axes by their least costly one-step change. Probe at most three pairs,
    // so a generator with dozens of controls doesn't incur a quadratic scan.
    async function refinePairs(origin: Trial) {
        const axes = []
        for (const {name, min, max, step} of selected) {
            if (!step) continue
            let cost = Infinity
            for (const sign of [-1, 1]) {
                const value = origin.params[name] + sign * step
                if (value >= min && value <= max) cost = Math.min(cost, await score({...origin.params, [name]: value}))
            }
            axes.push({name, step, cost})
        }
        const ranked = axes.sort((a, b) => a.cost - b.cost).slice(0, 3)
        for (const [i, a] of ranked.entries()) for (const b of ranked.slice(i + 1)) {
            for (const x of [-1, 1]) for (const y of [-1, 1]) {
                let stride = 1
                for (let j = 0; j < 12 && best!.loss > 0; j++) {
                    const {params, loss} = best!
                    const next = await score({...params, [a.name]: params[a.name] + x * stride * a.step,
                        [b.name]: params[b.name] + y * stride * b.step})
                    if (next < loss) stride *= 2
                    else if (stride > 1) stride /= 2
                    else break
                }
            }
        }
    }
    try {
        await fitParameters(initial, ranges, score, rounds)
        if (best!.loss > 0 && selected.filter(c => c.step).length > 1) await refinePairs(best!)
        await generators.regenerate(object, {params: best!.params})
    } catch (error) {
        await generators.regenerate(object, {params: original})
        throw error
    }
    const history = Array.from(cache.values())
    const msPerTrial = history.reduce((sum, trial) => sum + trial.ms, 0) / history.length
    const mismatch = best!.overlap.some(v => v < minOverlap)
    return {generator: generator.name, seed: recipe.seed, selected, cameras, best: best!, history,
        trials: history.length, msPerTrial, minOverlap, outcome: mismatch ? 'shape-mismatch' : 'matched'}
}
