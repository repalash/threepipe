import {expect, it} from 'vitest'
import {seededRandom} from '@threepipe/plugin-human'
import {growLashes} from '../../plugins/character-creator/src/face/lashes'

const mm = 1e-3, eye = [32 * mm, 0, 0]
/** Along the lids of the left eye, 12 mm from its middle */
const roots = [true, false].flatMap(upper => Array.from({length: 60}, (_, i) => {
    const x = -10 + 20 * i / 59
    return {at: [eye[0] + x * mm, (upper ? 3 : -3) * mm, Math.sqrt(144 - x * x) * mm], eye, upper}
}))
const grown = (settings = {}) => {
    const {points: p, of, count} = growLashes(roots, settings, seededRandom(3))
    return of.map((root, i) => {
        const at = (j: number) => p.slice(3 * (count * i + j), 3 * (count * i + j) + 3)
        return {...roots[root], root: at(0), tip: at(count - 1), size: Math.hypot(...at(count - 1).map((v, k) => v - at(0)[k]))}
    })
}

it('lashes go to the front, up on the upper lid and down on the lower one, longer at the outer corner', () => {
    const all = grown({curl: 1})
    expect(all.length).toBeGreaterThan(110)
    for (const {root, tip, upper} of all) {
        expect(tip[2]).toBeGreaterThan(root[2])
        if (upper) expect(tip[1]).toBeGreaterThan(root[1] + 2 * mm)
        else expect(tip[1]).toBeLessThan(root[1])
    }
    const mean = (l: typeof all) => l.reduce((s, a) => s + a.size, 0) / l.length, upper = all.filter(a => a.upper)
    expect(mean(upper.filter(a => a.root[0] > 38 * mm))).toBeGreaterThan(1.4 * mean(upper.filter(a => a.root[0] < 25 * mm)))
})

it('there are more and longer ones when one asks', () => {
    expect(grown({amount: 3}).length).toBeGreaterThan(330)
    expect(Math.max(...grown({length: 2}).map(a => a.size))).toBeGreaterThan(1.7 * Math.max(...grown().map(a => a.size)))
})
