/**
 * The separating-axis overlap test of the symbios-shape port (generators/src/lib/grammar/query.ts) against Rust's
 * `obb_overlap` (fixtures/obb-golden.json): 6000 random pairs of rotated, thin, apart, touching and overlapping
 * boxes, from the seeded generator of golden/make-obb-cases.mjs.
 */
import {expect, test} from 'vitest'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {obbOverlap, type Scope} from '../../../generators/src/lib/grammar/index.js'

// @ts-expect-error a script without types
import {obbPairs} from './golden/make-obb-cases.mjs'

const pairs: [Scope, Scope][] = obbPairs()
const expected: boolean[] = JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures/obb-golden.json'), 'utf8'))

test('obb_overlap: the same answer for 6046 pairs (570 overlap): 6000 random, 42 at gaps around the epsilons, 4 touching exactly on one axis', () => {
    expect(pairs).toHaveLength(6046)
    const actual = pairs.map(([a, b]) => obbOverlap(a, b))
    const wrong = actual.map((v, i) => v === expected[i] ? -1 : i).filter(i => i >= 0)
    expect(wrong).toEqual([])
    expect(actual.filter(Boolean)).toHaveLength(570)
})
