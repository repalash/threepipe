import {describe, expect, it} from 'vitest'
import {createGame, DAY, FIRMS, GOODS, HEAPS, HOMES, isFound, NPCS, step, STUFF, stockOf} from '../../examples/_age-of-internet/sim'
import {aboutButton, aboutField, HOUSES, stateReport, thingAt, thingsOf} from '../../examples/_age-of-internet/report'

describe('Age of Internet: what somebody who plays along is told', () => {
    it('each thing has a name of its own, and is found by it however it is written', () => {
        const g = createGame(3)
        g.seen.fill(true)
        const all = thingsOf(g), ids = all.map(o => o.id)
        expect(new Set(ids).size).toBe(ids.length)
        for (const o of all) expect(thingAt(g, o.id)?.id, o.id).toBe(o.id)
        expect(['The Heap 1', 'me', 'your office 1', 'fish & ships', 'CAFE'].map(k => thingAt(g, k)?.id)).toEqual(['heap 1', 'you', 'office 1', 'Fish & Ships', 'café'])
        expect(thingAt(g, 'the moon')).toBeUndefined()
        // the first heap is the nearest one, and people are where they are now
        expect(all.filter(o => o.kind === 'heap').length).toBe(HEAPS.length)
        expect(thingAt(g, g.workers[0].name)).toMatchObject({kind: 'person', at: g.workers[0].id, x: g.workers[0].x})
    })

    it('it says nothing of what nobody has found yet', () => {
        const g = createGame(3), told = JSON.stringify([stateReport(g), thingsOf(g)]), hidden = NPCS.flatMap((n, i) => n.firm !== undefined && !isFound(g, HOMES[i].house) ? [FIRMS[n.firm].name] : [])
        expect(hidden.length).toBe(FIRMS.length)
        for (const name of hidden) expect(told).not.toContain(name)
        // neither of the other company, before one knows of it
        expect(told).not.toContain(g.names[1])
        expect(thingsOf(g).filter(o => o.kind === 'building').length).toBeLessThan(HOUSES.length)
        g.seen.fill(true)
        expect(JSON.stringify(stateReport(g))).toContain(g.names[1])
    })

    it('the numbers are those of the game, and the whole of it is short enough to read again and again', () => {
        const g = createGame(3)
        for (let i = 0; i < DAY / 4; i++) step(g)
        const o = stateReport(g)
        expect(STUFF.map(k => (o.has as any)[k])).toEqual(STUFF.map(k => stockOf(g, k)))
        expect(o.people.length).toBe(g.workers.length + 1)
        // who has a role and nothing to do says why
        expect(o.people.filter(p => 'waits' in p).every(p => p.now.length > 10)).toBe(true)
        const stand = o.canBuy.find(p => p.what === 'stand')!
        expect([stand.cash, stand.needs]).toEqual([GOODS.stand.price, GOODS.stand.takes])
        g.seen.fill(true)
        expect(JSON.stringify(stateReport(g)).length).toBeLessThan(9000)
    })

    it('each button says what it does and costs, and nothing is told about a button that the game does not have', () => {
        const g = createGame(3), about = (id: string, looks = false) => aboutButton(g, {id}, looks)
        for (const id of ['worker', 'stand', 'age', 'collector', 'builder', 'seller', 'you', '1']) expect(about(id)?.text, id).toBeTruthy()
        expect(about('stand')!.text).toContain(`${GOODS.stand.price} cash and ${GOODS.stand.takes!.metal} metal`)
        expect([about('nearer'), about('')]).toEqual([undefined, undefined])
        expect(about('stand', true)!.kind).toBe('bigger')
        // a new game ends the one that is played: that is asked each time
        expect(aboutButton(g, {do: 'play'}, false)).toMatchObject({always: true})
        const heap = thingAt(g, 'heap 1')
        expect([aboutField(heap, true, false)?.kind, aboutField(heap, false, false)?.kind, aboutField(undefined, true, true)?.kind, aboutField(thingAt(g, 'you'), true, false)?.kind]).toEqual(['work', undefined, 'go', 'select'])
    })
})
