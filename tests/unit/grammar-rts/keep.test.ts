/** Games kept on the device and on the server (examples/grammar-rts/items/keep.ts), and the sounds each an item. */
import {readFileSync} from 'node:fs'
import {describe, expect, test} from 'vitest'
import {FAR, Keeper, type Kept, NEAR} from '../../../examples/grammar-rts/items/keep.js'
import {type Item, Table} from '../../../examples/grammar-rts/items/table.js'

const kept = {v: 1, chosen: {battle: true, people: 'northern', rivals: 2, level: 'easy', land: 'hills', seed: 9, known: true}, game: {world: {tick: 5}}, hour: 21.5, season: 2.25, look: {x: 1, z: 2, dist: 80}} as unknown as Kept
const server = () => {
    const slots = new Map<string, any>()
    return {slots, key: 'k'.repeat(32), call: async(what: string, b: any) => {
        if (what === 'put') slots.set(b.slot, {...b, updated: '2026-12-28 10:00:00'})
        if (what === 'delete') slots.delete(b.slot)
        if (what === 'get') { if (!slots.has(b.slot)) throw new Error('There is none'); return {save: slots.get(b.slot)} }
        return {saves: [...slots.values()]}
    }}
}

describe('games kept', () => {
    test('on the device: as it was, the hour, the season and where one looked too; removed, it is gone', async() => {
        const k = new Keeper(server(), true)
        expect(k.near().map(s => [s.id, s.name])).toEqual(NEAR.map(id => [id, null]))
        await k.put({id: '2', far: false}, '12 min', kept)
        expect(k.near()[2]).toMatchObject({name: '12 min', far: false})
        expect(await k.get({id: '2', far: false})).toEqual(kept)
        await k.drop({id: '2', far: false})
        expect(k.near()[2].name).toBe(null)
        await expect(k.get({id: '2', far: false})).rejects.toThrow('There is no game there.')
    })
    test('where the device keeps nothing, the one kept by itself is on the server, and known when the page opens again', async() => {
        const s = server(), k = new Keeper(s, false)
        await k.known()
        expect(k.near()).toEqual([{id: 'auto', far: false, name: null, when: 0}])
        await k.put({id: 'auto', far: false}, '5 min', kept)
        expect([...s.slots.keys()]).toEqual(['game-auto'])
        const again = new Keeper(s, false)
        await again.known()
        expect(again.near()[0]).toMatchObject({id: 'auto', name: '5 min'})
        expect(await again.get(again.near()[0])).toEqual(kept)
        expect((await again.far()).map(o => o.name)).toEqual([null, null, null])
        await again.drop({id: 'auto', far: false})
        expect(s.slots.size).toBe(0)
    })
    test('on the server, beside what else is kept there; a game of another version says so', async() => {
        const s = server(), k = new Keeper(s, true)
        s.slots.set('board-notes', {slot: 'board-notes', name: 'Notes', data: '{}', updated: '2026-12-28 10:00:00'})
        await k.put({id: 'game-1', far: true}, '3 min', kept)
        expect((await k.far()).map(o => [o.id, o.name])).toEqual(FAR.map((id, i) => [id, i ? null : '3 min']))
        expect((await k.far())[0].when).toBe(Date.UTC(2026, 11, 28, 10))
        expect(await k.get({id: 'game-1', far: true})).toEqual(kept)
        s.slots.get('game-1').data = '{"v":7}'
        await expect(k.get({id: 'game-1', far: true})).rejects.toThrow(/another version/)
        await k.drop({id: 'game-1', far: true})
        expect([...s.slots.keys()]).toEqual(['board-notes'])
    })
    test('each sound of the table can be heard', async() => {
        const {SOUND_IDS} = await import('../../../examples/grammar-rts/items/sounds.js'), t = new Table(JSON.parse(readFileSync(new URL('../../../examples/grammar-rts/items/items.json', import.meta.url), 'utf8')) as {items: Item[]})
        for (const id of SOUND_IDS) expect(t.get(id).from, id).toBe('table')
    })
})
