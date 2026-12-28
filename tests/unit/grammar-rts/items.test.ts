/** The table of what the game is made of (examples/grammar-rts/items): its items stand, and refer to one another right. */
import {readFileSync} from 'node:fs'
import {describe, expect, test} from 'vitest'
import {NAMES} from '../../../examples/grammar-rts/items/names.js'
import {NOWHERE, ON_LAND, PLACES, THERE} from '../../../examples/grammar-rts/items/places.js'
import {type Item, Table} from '../../../examples/grammar-rts/items/table.js'

const data = JSON.parse(readFileSync(new URL('../../../examples/grammar-rts/items/items.json', import.meta.url), 'utf8')) as {items: Item[]}
const base = (id: string, more: Partial<Item> = {}): Item => ({id, name: id, kind: 'thing', from: 'table', says: '', code: {type: 'Mesh', is: 'A thing', file: 'x.ts'}, ...more.made ? {see: 'Its parts'} : {}, ...more})

describe('the table', () => {
    const t = new Table(data)
    test('from the base to the game', () => {
        expect(t.level('house-timber')).toBe(0)
        expect(t.level('grass-blades')).toBe(1)
        expect(t.level('gablecrown')).toBeGreaterThan(t.level('world'))
        expect(t.usedIn('grass-blades').map(i => i.id)).toContain('field')
        // nothing lies about unused, but for the game itself and what the scene has beyond the garden
        // (and the older game's, which come in with the steps that need them)
        expect([...t.items.values()].filter(i => !t.usedIn(i.id).length && i.from !== 'older' && i.from !== 'later' && !['technology', 'sound'].includes(i.kind)).map(i => i.id).sort()).toEqual(['beach-sand', 'clay-hall', 'copper-conservatory', 'cottage-plot', 'dry-sand', 'dune-sand', 'flower-pot', 'gablecrown', 'garden-fence', 'garden-path', 'glass-rotunda', 'grass-tuft', 'mansard-residence', 'octagonal-watch-lodge', 'paved-lane', 'pond', 'queen-anne-turret', 'reed-roundhouse', 'rocky-coast', 'sky-garden', 'solar-house', 'stream', 'suburban-house', 'tall-bush', 'terrace-bungalow', 'terracotta-pavilion', 'timber-cottage', 'victorian-villa', 'washing-line', 'wave-house', 'zinc-barrel-house'])
    })
    test('the leaves: materials, shapes and light, and what of the game is not taken apart yet', () => {
        const leaves = data.items.filter(i => t.leaf(i.id))
        expect(new Set(leaves.map(i => i.kind))).toEqual(new Set(['material', 'shape', 'style', 'movement', 'light', 'rule', 'technology', 'sound']))
        for (const i of data.items) if (['material', 'shape', 'light', 'rule'].includes(i.kind)) expect(t.leaf(i.id), i.id).toBe(true)
    })
    test('what an item is in the code is there: its file, and its class in it', () => {
        for (const {id, code} of data.items) {
            if (!code || code.file.startsWith('https:')) continue
            const text = readFileSync(new URL('../../../examples/grammar-rts/' + code.file, import.meta.url), 'utf8')
            if (code.object) expect(text, `${id}: ${code.object} in ${code.file}`).toContain(code.object)
        }
        expect(t.get('sun-light').code?.object).toBe('DirectionalLight2')
    })
    test('a material says what it is made with', () => {
        const by = (s: string) => data.items.filter(i => i.surface === s).length
        expect([by('pbr'), by('photo'), by('painted')]).toEqual([6, 30, 39])
        expect(() => new Table({items: [base('a', {kind: 'material'})]})).toThrow(/what it is made with/)
        expect(() => new Table({items: [base('a', {kind: 'material', surface: 'pbr'})]})).toThrow(/photos are from/)
    })
    test('an item with a part in scratch stays in scratch', () => {
        for (const i of data.items) if (i.stage && i.stage !== 'scratch') expect(t.waitsFor(i.id), i.id).toEqual([])
        expect(t.waitsFor('garden-bench', () => 'scratch').map(i => i.id)).toEqual(['board-shape', 'bench-paint'])
        expect(t.waitsFor('garden-bench', i => i.id === 'board-shape' ? 'not-ready' : 'scratch').map(i => i.id)).toEqual(['bench-paint'])
        expect(t.waitsFor('house-timber')).toEqual([])
        // what goes back with a part
        expect([...t.above('grass-blade-shape')]).toEqual(expect.arrayContaining(['grass-blades', 'grass-tuft', 'field', 'world', 'gablecrown']))
        expect(t.above('gablecrown').size).toBe(0)
    })
    test('only Palash moves an item on: so far the materials with a full set of photos, and the field with all it is made of', () => {
        expect(data.items.filter(i => i.stage).map(i => i.id + ' ' + i.stage)).toEqual(['grass-soil', 'bare-soil', 'sand-soil', 'grass-colour', 'sand-grain-colour', 'house-timber', 'house-plaster', 'house-thatch', 'house-stone', 'house-brick', 'house-iron', 'door-paint', 'window-glass', 'tree-bark', 'leaf-colour', 'garden-soil', 'bench-paint', 'cloth-fabric', 'skin-colour', 'hair-colour', 'coat-fabric', 'trouser-fabric', 'water', 'grass-blade-shape', 'sand-grain-shape', 'smooth-edge', 'bank-edge', 'step-edge', 'soil-border', 'leaf-shape', 'person-body-shape', 'person-hat-shape', 'person-gear-shape', 'villager-tool-shape', 'villager-load-shape', 'scout-body-shape', 'horse-shape', 'leaf-sprig', 'grass-blades', 'sand-grains', 'stand-movement', 'walk-movement', 'carry-movement', 'work-movement', 'fall-movement', 'horse-movement', 'sun-light', 'sky-light', 'ground-cell', 'ground', 'map-shape', 'field', 'camera-view', 'world'].map(i => i + ' not-ready'))
        expect(() => new Table({items: [base('a', {stage: 'done' as never})]})).toThrow(/no stage done/)
    })
    test('what is built is made of what is built, but for the game, which is under way', () => {
        // (the kit's houses are built by the table's numbers, of the kit's own materials)
        for (const i of data.items) if (i.from === 'table' && !i.of && i.kind !== 'general' && i.id !== 'gablecrown') for (const m of i.made ?? []) expect(['table', 'older'], i.id + ' > ' + m.item).toContain(t.get(m.item).from)
    })
    test('a picture names the parts of its item, and nothing that is none', () => {
        // (named by the picture itself: items/alone.ts; and those with a place in the field for a picture)
        const elsewhere = ['person', 'home', 'soldier', 'axe-fighter', 'spear-fighter', 'archer', 'rider', /* (a land of it) */ 'sandy-ground', 'dry-sand', 'dune-sand', 'beach-sand', 'rocky-coast', ...data.items.filter(i => i.kind === 'panel').map(i => i.id), 'game-rules', 'game-interface', 'villager', 'scout', 'made-map', 'ground-cell', 'pond', 'ground', 'field', 'world', 'gablecrown'], unseen: Record<string, string[]> = {'flower-pot': ['pot-clay']}
        for (const i of data.items) if (i.made?.length && !elsewhere.includes(i.id)) {
            const named = NAMES[i.id].map(n => n.id), own = named.filter(n => n.startsWith(i.id + '.'))
            for (const n of own) expect(i.settings, n).toHaveProperty(n.split('.')[1])
            expect(named.filter(n => !own.includes(n)).sort(), i.id).toEqual(i.made.map(m => m.item).filter(m => !unseen[i.id]?.includes(m)).sort())
        }
    })
    test('a name says what it is: the last word by its kind, no two alike, the id the same words', () => {
        const material = /^(soil|colour|timber|plaster|thatch|stone|brick|iron|paint|glass|slate|wood|bark|clay|glaze|fabric|water|thatch|cedar|copper|verdigris|zinc|steel|ceramic|titanium|limestone|tile|cloth|glow|picture|oak|trim|brass|gold)$/
        for (const i of data.items) {
            expect(i.id).toBe(i.name.toLowerCase().replace(/ /g, '-'))
            const last = i.id.split('-').pop()!
            if (i.kind === 'material') expect(last, i.name).toMatch(material)
            else if (i.code?.type === 'Shape' && !i.made) expect(last, i.name).toMatch(/^(shape|footprint|roof)$/)
            else if (i.kind === 'style') expect(last, i.name).toBe('style')
            else if (['rule', 'panel', 'technology', 'sound', 'age', 'people'].includes(i.kind)) expect(last, i.name).toBe(i.kind)
            else if (i.kind === 'movement') expect(last, i.name).toBe('movement')
            else if (i.kind === 'shape') expect(last, i.name).toMatch(/^(edge|border)$/)
            else expect(last, i.name).not.toMatch(/^(soil|colour|stone|paint|wood)$/)
        }
        expect(t.find('meadow-soil')!.name).toBe('Grass soil')
        expect(new Set(data.items.flatMap(i => i.was ? [i.was] : [])).size).toBe(data.items.filter(i => i.was).length)
    })
    test('each thing has a place in the game for when it leaves scratch', () => {
        for (const id of [...Object.keys(PLACES), ...THERE, ...NOWHERE, ...Object.keys(ON_LAND)]) expect(t.items.has(id), id).toBe(true)
        for (const i of data.items) if (['thing', 'place', 'light'].includes(i.kind)) expect(!!PLACES[i.id] || THERE.has(i.id) || NOWHERE.includes(i.id) || !!ON_LAND[i.id], i.id).toBe(true)
    })
    test('a variant is of a general thing: that one is a part of it, and its numbers are in range', () => {
        const general = data.items.filter(i => i.kind === 'general')
        expect(general.length).toBeGreaterThan(7)
        for (const g of general) expect(t.variants(g.id).length, g.id).toBeGreaterThan(0)
        for (const i of data.items) if (i.of) {
            expect(t.get(i.of).kind, i.id).toBe('general')
            expect(i.made!.map(m => m.item), i.id).toContain(i.of)
            if (i.set) expect(Object.keys(t.get(i.id).settings!), i.id).toEqual(expect.arrayContaining(Object.keys(t.get(i.of).settings!)))
        }
        expect(t.number('cottage', 'width')).toBe(7.2)
        expect(t.number('timber-building', 'width')).toBe(10)
        expect(() => new Table({items: [base('g', {settings: {a: {value: 1, min: 0, max: 2, step: 1, label: 'A'}}}), base('v', {of: 'g', set: {b: 1}})]})).toThrow(/sets b/)
    })
    test('a wrong table says what is wrong', () => {
        expect(() => new Table({items: [base('a', {made: [{item: 'b'}]})]})).toThrow(/a is made of b/)
        expect(() => new Table({items: [base('a', {made: [{item: 'b'}]}), base('b', {made: [{item: 'a'}]})]})).toThrow(/ring: a > b > a/)
        expect(() => new Table({items: [base('b'), base('a', {made: [{item: 'b'}], see: undefined})]})).toThrow(/what one sees/)
        expect(() => new Table({items: [base('a'), base('a')]})).toThrow(/twice/)
        expect(() => new Table({items: [base('a', {settings: {x: {value: 5, min: 0, max: 1, step: 0.1, label: 'X'}}})]})).toThrow(/a\.x/)
        expect(t.choice('ground-cell', 'shape')).toBe('square')
        expect(() => new Table({items: [base('a', {settings: {x: {value: 'round', options: ['square'], label: 'X'}}})]})).toThrow(/a\.x/)
        expect(() => t.number('grass-blades', 'colour')).toThrow(/no colour/)
    })
})
