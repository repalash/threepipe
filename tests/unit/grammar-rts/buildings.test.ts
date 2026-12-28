/** The game's buildings and the older game's: which is which (examples/grammar-rts/play/match.ts, items/older.ts). */
import {describe, expect, test, vi} from 'vitest'
import {NUMBERS} from '../../../examples/grammar-rts/sim/defs.js'
import {BUILT, ITEM_OF, TECH_OF} from '../../../examples/grammar-rts/play/match.js'

vi.stubGlobal('window', globalThis)
const {GRAMMAR_OF} = await import('../../../examples/grammar-rts/items/older.js')

describe('each kind of building', () => {
    test('is an item, made by its grammar', () => {
        for (const d of Object.values(NUMBERS.BUILDINGS)) expect('rts-' + GRAMMAR_OF[d.type === 'hall' ? 'town-hall' : ITEM_OF[d.type]], d.type).toBe(d.grammar)
        expect(new Set(Object.values(ITEM_OF)).size).toBe(Object.keys(ITEM_OF).length)
    })
    test('those one can build are good for something, and each technology is an item of its own', () => {
        for (const t of BUILT) { const d = NUMBERS.BUILDINGS[t]; expect(!!d.drop || !!d.pop || !!d.techs || !!d.trains || !!d.attack || ['farm', 'market', 'wall', 'gate', /* (it wins) */ 'monument'].includes(t), t).toBe(true) }
        expect(Object.keys(TECH_OF).sort()).toEqual(Object.keys(NUMBERS.TECHS).sort())
        expect(new Set(Object.values(TECH_OF)).size).toBe(Object.keys(TECH_OF).length)
    })
})
