/** QualityGovernor (webgi-plugins) picks the quality a machine can hold from the time its frames take. */
import {describe, expect, test} from 'vitest'
import {QualityGovernor} from '../../plugins/webgi-plugins/src/utils/QualityGovernor'

/** A machine: what a frame costs its graphics card and the rest at each rung. Its display shows a frame every `refresh` ms */
function play(g: QualityGovernor, frames: number, cost: (rung: number, frame: number) => number, {rest = 0, refresh = 1000 / 60, timer = true} = {}) {
    const seen: number[] = []
    for (let i = 0; i < frames; i++) {
        const gpu = cost(g.rung, i), work = Math.max(gpu, rest), interval = Math.max(1, Math.ceil(work / refresh - 1e-6)) * refresh
        const rung = g.frame(interval, timer ? gpu : undefined)
        if (rung !== undefined) seen.push(rung)
    }
    return seen
}

describe('QualityGovernor', () => {
    test('a fast machine goes to the top and stays', () => {
        for (const timer of [true, false]) {
            const g = new QualityGovernor(8, 3)
            play(g, 6000, rung => 1 + rung * 0.6, {timer})
            expect(g.rung, 'timer ' + timer).toBe(7)
            expect(play(g, 3000, rung => 1 + rung * 0.6, {timer})).toEqual([])
        }
    })

    test('a slow machine ends where its frames are in time, within a few seconds', () => {
        const g = new QualityGovernor(8, 3)
        play(g, 400, rung => 12 + rung * 6)
        expect(g.rung).toBe(0)
    })

    test('it settles: no swing between a level that is too much and the one below', () => {
        for (const timer of [true, false]) {
            const g = new QualityGovernor(8, 3), cost = (rung: number) => [3, 4, 5, 6, 8, 11, 24, 30][rung]
            play(g, 3000, cost, {timer})
            const later = play(g, 60 * 60 * 5, cost, {timer})
            expect(g.rung, 'timer ' + timer).toBeLessThanOrEqual(5)
            // five minutes: a step up that fails is tried again more and more seldom
            expect(later.length, 'timer ' + timer).toBeLessThanOrEqual(8)
        }
    })

    test('late frames that are not the graphics card’s doing change nothing, and are told', () => {
        const g = new QualityGovernor(8, 5)
        expect(play(g, 1000, () => 4, {rest: 40})).toEqual([])
        expect(g.limitedElsewhere).toBe(true)
    })

    test('far too slow: two steps at once', () => {
        const g = new QualityGovernor(8, 5)
        expect(play(g, 100, rung => rung * 12)[0]).toBe(3)
    })

    test('a single stutter does not count, nor do the frames after a change', () => {
        const g = new QualityGovernor(8, 3)
        // (warm, not fast enough to go up)
        expect(play(g, 2000, (_, i) => i % 40 === 0 ? 120 : 11)).toEqual([])
        g.settle()
        expect(play(g, QualityGovernor.Settle, () => 200)).toEqual([])
    })

    test('stays within its ladder', () => {
        const low = new QualityGovernor(4, 0), high = new QualityGovernor(4, 3)
        play(low, 500, () => 100)
        play(high, 3000, () => 1)
        expect([low.rung, high.rung]).toEqual([0, 3])
    })
})
