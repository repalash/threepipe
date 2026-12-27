/** The game's buildings and the older game's: which is which (examples/grammar-rts/play/match.ts, items/older.ts). */
import {describe, expect, test, vi} from 'vitest'
import {NUMBERS} from '../../../examples/grammar-rts/sim/defs.js'
import {BUILT, ITEM_OF} from '../../../examples/grammar-rts/play/match.js'

vi.stubGlobal('window', globalThis)
const {GRAMMAR_OF} = await import('../../../examples/grammar-rts/items/older.js')

describe('each kind of building', () => {
    test('is an item, made by its grammar', () => {
        for (const d of Object.values(NUMBERS.BUILDINGS)) expect('rts-' + GRAMMAR_OF[d.type === 'hall' ? 'town-hall' : ITEM_OF[d.type]], d.type).toBe(d.grammar)
        expect(new Set(Object.values(ITEM_OF)).size).toBe(Object.keys(ITEM_OF).length)
    })
    test('those one can build so far take what is gathered, house, feed or trade', () => {
        for (const t of BUILT) { const d = NUMBERS.BUILDINGS[t]; expect(!!d.drop || !!d.pop || t === 'farm' || t === 'market', t).toBe(true); expect(d.trains, t).toBeUndefined() }
    })
})
