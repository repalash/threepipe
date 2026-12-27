/** The table of what the game is made of (examples/grammar-rts/items): its items stand, and refer to one another right. */
import {readFileSync} from 'node:fs'
import {describe, expect, test} from 'vitest'
import {NAMES} from '../../../examples/grammar-rts/items/names.js'
import {type Item, Table} from '../../../examples/grammar-rts/items/table.js'

const data = JSON.parse(readFileSync(new URL('../../../examples/grammar-rts/items/items.json', import.meta.url), 'utf8')) as {items: Item[]}
const base = (id: string, more: Partial<Item> = {}): Item => ({id, name: id, kind: 'thing', from: 'table', says: '', code: {type: 'Mesh', is: 'A thing', file: 'x.ts'}, ...more.made ? {see: 'Its parts'} : {}, ...more})

describe('the table', () => {
    const t = new Table(data)
    test('from the base to the game', () => {
        expect(t.level('oak')).toBe(0)
        expect(t.level('grass')).toBe(1)
        expect(t.level('game')).toBeGreaterThan(t.level('world'))
        expect(t.usedIn('grass').map(i => i.id)).toContain('field')
        // nothing lies about unused, but for the game itself and what the scene has beyond the garden
        expect([...t.items.values()].filter(i => !t.usedIn(i.id).length).map(i => i.id).sort()).toEqual(['game', 'grass-tuft', 'lane', 'small-tree', 'stream'])
    })
    test('the leaves: materials, shapes and light, and what of the game is not taken apart yet', () => {
        const leaves = data.items.filter(i => t.leaf(i.id))
        expect(new Set(leaves.map(i => i.kind))).toEqual(new Set(['material', 'shape', 'light', 'game']))
        for (const i of data.items) if (['material', 'shape', 'light'].includes(i.kind)) expect(t.leaf(i.id), i.id).toBe(true)
    })
    test('what an item is in the code is there: its file, and its class in it', () => {
        for (const {id, code} of data.items) {
            if (!code || code.file.startsWith('https:')) continue
            const text = readFileSync(new URL('../../../examples/grammar-rts/' + code.file, import.meta.url), 'utf8')
            if (code.object) expect(text, `${id}: ${code.object} in ${code.file}`).toContain(code.object)
        }
        expect(t.get('sun').code?.object).toBe('DirectionalLight2')
    })
    test('a material says what it is made with', () => {
        const by = (s: string) => data.items.filter(i => i.surface === s).length
        expect([by('pbr'), by('photo'), by('painted')]).toEqual([5, 7, 13])
        expect(() => new Table({items: [base('a', {kind: 'material'})]})).toThrow(/what it is made with/)
        expect(() => new Table({items: [base('a', {kind: 'material', surface: 'pbr'})]})).toThrow(/photos are from/)
    })
    test('an item with a part in scratch stays in scratch', () => {
        for (const i of data.items) if (i.stage && i.stage !== 'scratch') expect(t.waitsFor(i.id), i.id).toEqual([])
        expect(t.waitsFor('bench').map(i => i.id)).toEqual(['board', 'blue-paint'])
        expect(t.waitsFor('bench', i => i.id === 'board' ? 'not-ready' : 'scratch').map(i => i.id)).toEqual(['blue-paint'])
        expect(t.waitsFor('oak')).toEqual([])
        // what goes back with a part
        expect([...t.above('blade')]).toEqual(expect.arrayContaining(['grass', 'grass-tuft', 'field', 'world', 'game']))
        expect(t.above('game').size).toBe(0)
    })
    test('only Palash moves an item on: so far the materials with a full set of photos, and the field with all it is made of', () => {
        expect(data.items.filter(i => i.stage).map(i => i.id + ' ' + i.stage)).toEqual(['meadow-soil', 'bare-earth', 'sand', 'grass-green', 'oak', 'lime-plaster', 'thatch', 'house-stone', 'brick', 'blade', 'edge-smooth', 'edge-bank', 'edge-step', 'border', 'grass', 'sun', 'sky', 'ground-cell', 'ground', 'land', 'field', 'world'].map(i => i + ' not-ready'))
        expect(() => new Table({items: [base('a', {stage: 'done' as never})]})).toThrow(/no stage done/)
    })
    test('what is built is made of what is built, but for the game, which is under way', () => {
        for (const i of data.items) if (i.from === 'table' && i.id !== 'game') for (const m of i.made ?? []) expect(t.get(m.item).from, i.id + ' > ' + m.item).toBe('table')
    })
    test('a picture names the parts of its item, and nothing that is none', () => {
        // (named by the picture itself: items/alone.ts; and those with a place in the field for a picture)
        const elsewhere = ['ground-cell', 'ground', 'field', 'world', 'game'], unseen: Record<string, string[]> = {'flower-pot': ['clay']}
        for (const i of data.items) if (i.made?.length && !elsewhere.includes(i.id)) {
            const named = NAMES[i.id].map(n => n.id), own = named.filter(n => n.startsWith(i.id + '.'))
            for (const n of own) expect(i.settings, n).toHaveProperty(n.split('.')[1])
            expect(named.filter(n => !own.includes(n)).sort(), i.id).toEqual(i.made.map(m => m.item).filter(m => !unseen[i.id]?.includes(m)).sort())
        }
    })
    test('a wrong table says what is wrong', () => {
        expect(() => new Table({items: [base('a', {made: [{item: 'b'}]})]})).toThrow(/a is made of b/)
        expect(() => new Table({items: [base('a', {made: [{item: 'b'}]}), base('b', {made: [{item: 'a'}]})]})).toThrow(/ring: a > b > a/)
        expect(() => new Table({items: [base('b'), base('a', {made: [{item: 'b'}], see: undefined})]})).toThrow(/what one sees/)
        expect(() => new Table({items: [base('a'), base('a')]})).toThrow(/twice/)
        expect(() => new Table({items: [base('a', {settings: {x: {value: 5, min: 0, max: 1, step: 0.1, label: 'X'}}})]})).toThrow(/a\.x/)
        expect(t.choice('ground-cell', 'shape')).toBe('square')
        expect(() => new Table({items: [base('a', {settings: {x: {value: 'round', options: ['square'], label: 'X'}}})]})).toThrow(/a\.x/)
        expect(() => t.number('grass', 'colour')).toThrow(/no colour/)
    })
})
