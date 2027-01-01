/** Bounded coordinate search. The scorer sees only a candidate and returns a loss to minimize. */
export async function fitParameters<K extends string>(
    initial: Record<K, number>, ranges: Record<K, [number, number]>,
    score: (candidate: Record<K, number>) => Promise<number>, rounds = 6,
) {
    if (!Number.isInteger(rounds) || rounds < 1 || rounds > 24) throw new Error('Expected 1 to 24 rounds')
    let best = {...initial}
    const evaluate = async(candidate: Record<K, number>) => {
        const loss = await score({...candidate})
        if (!Number.isFinite(loss)) throw new Error('Non-finite model score')
        return {candidate, loss}
    }
    const keys = Object.keys(ranges) as K[]
    for (const key of keys) {
        const [lo, hi] = ranges[key]
        if (!(Number.isFinite(lo) && Number.isFinite(hi) && lo < hi && lo <= best[key] && best[key] <= hi)) {
            throw new Error('Invalid range or initial value for ' + key)
        }
    }
    const history = [await evaluate(best)]
    let loss = history[0].loss
    const probe = async(key: K, value: number) => {
        const trial = await evaluate({...best, [key]: value})
        history.push(trial)
        if (trial.loss >= loss) return false
        best = trial.candidate
        loss = trial.loss
        return true
    }
    for (let i = 0; i < rounds && loss > 0; i++) {
        for (const key of keys) {
            const [lo, hi] = ranges[key]
            const start = best[key]
            const radius = (hi - lo) / 2 ** (i + 2)
            for (const sign of [-1, 1]) {
                const value = Math.max(lo, Math.min(hi, start + sign * radius))
                if (value !== start) await probe(key, value)
            }
            // Continue downhill before halving the radius. The first radius crosses the
            // full range in four moves. Bound later work if other coordinates shift the optimum.
            const step = Math.sign(best[key] - start) * radius
            for (let move = 0; move < 8 && step && loss > 0; move++) {
                const value = Math.max(lo, Math.min(hi, best[key] + step))
                if (value === best[key] || !await probe(key, value)) break
            }
        }
    }
    return {best, loss, history}
}
