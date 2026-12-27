/** The table of what the game is made of (examples/grammar-rts/items): its items stand, and refer to one another right. */
import {readFileSync} from 'node:fs'
import {describe, expect, test} from 'vitest'
import {type Item, Table} from '../../../examples/grammar-rts/items/table.js'

const data = JSON.parse(readFileSync(new URL('../../../examples/grammar-rts/items/items.json', import.meta.url), 'utf8')) as {items: Item[]}
const base = (id: string, more: Partial<Item> = {}): Item => ({id, name: id, kind: 'thing', state: 'built', says: '', ...more})

describe('the table', () => {
    const t = new Table(data)
    test('from the base to the game', () => {
        expect(t.level('oak')).toBe(0)
        expect(t.level('grass')).toBe(1)
        expect(t.level('game')).toBeGreaterThan(t.level('world'))
        expect(t.usedIn('grass').map(i => i.id)).toContain('field')
        // nothing lies about unused, but for the game itself and what is planned for the ground
        expect([...t.items.values()].filter(i => !t.usedIn(i.id).length).map(i => i.id).sort()).toEqual(['game', 'grass-tuft', 'ground-cell', 'lane', 'small-tree', 'stream'])
    })
    test('nothing is final: begun from scratch, and only Palash says what is', () => {
        expect(data.items.filter(i => i.final).map(i => i.id)).toEqual([])
    })
    test('what is built is made of what is built, but for the game, which is under way', () => {
        for (const i of data.items) if (i.state === 'built' && i.id !== 'game') for (const m of i.made ?? []) expect(t.get(m.item).state, i.id + ' > ' + m.item).toBe('built')
    })
    test('a wrong table says what is wrong', () => {
        expect(() => new Table({items: [base('a', {made: [{item: 'b'}]})]})).toThrow(/a is made of b/)
        expect(() => new Table({items: [base('a', {made: [{item: 'b'}]}), base('b', {made: [{item: 'a'}]})]})).toThrow(/ring: a > b > a/)
        expect(() => new Table({items: [base('a'), base('a')]})).toThrow(/twice/)
        expect(() => new Table({items: [base('a', {settings: {x: {value: 5, min: 0, max: 1, step: 0.1, label: 'X'}}})]})).toThrow(/a\.x/)
        expect(() => t.number('grass', 'colour')).toThrow(/no colour/)
    })
})
