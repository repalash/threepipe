/** Those who live in the sandbox (examples/grammar-sandbox/folk): what they understand by words, what they do for it, what they do by themselves. */
import {describe, expect, test} from 'vitest'
import {apart, find, near} from '../../../examples/grammar-sandbox/folk/places.js'
import {called, parse} from '../../../examples/grammar-sandbox/folk/words.js'
import {begin} from './on-flat.js'

describe('what they understand by words', () => {
    const g = begin(), a = {spots: g.v.spots(), x: 0, z: -6, self: g.who('Rowan').id, here: g.v.here()}
    const does = (t: string) => { const h = parse(t, a); return [...h.tasks.map(k => k.act + (k.type ? ':' + k.type : '') + (k.to ? '>' + (k.to.sort === 'nature' ? k.to.kind : k.to.name) : '') + (k.words && k.act === 'talk' ? '=' + k.words : '')), h.sure >= 0.7 ? 'sure' : 'unsure'].join(' ') }
    test.each([
        ['Go to the well', 'go>well sure'], ['Can you chop down that tree?', 'chop>tree sure'], ['get me some berries please', 'pick>berry sure'], ['follow me', 'follow sure'], ['follow Wren', 'follow>Wren sure'], ['stop what you are doing', 'stop sure'],
        ['go talk to Wren', 'talk>Wren sure'], ['tell Ash he is lazy', 'talk>Ash=he is lazy sure'], ['we need a house here', 'build:house>there sure'], ['build a watchtower next to the well', 'build:tower>well sure'], ['take a nap', 'rest sure'],
        ['mine some stone', 'mine>stone sure'], ['walk over to the campfire', 'go>campfire sure'], ['we are out of firewood', 'chop>tree sure'], ['come here', 'go>there sure'], ['head over to the market stall and wait', 'go>market stall stop sure'],
        ['chop a tree and then sit by the fire', 'chop>tree rest>campfire sure'], ['go to the wel', 'go>well sure'], ['go to the camp fire', 'go>campfire sure'], ['how are you today?', 'say sure'], ['thanks, good job!', 'say sure'], ['dance!', 'dance sure'],
        ['the moon is made of cheese', 'say unsure'], ['hello', 'say sure'],
    ])('%s', (said, is) => { expect(does(said)).toBe(is) })
    test('the kind of tree that was asked for, else the nearest', () => {
        const pine = parse('chop the pine tree', a).tasks[0].to!, any = parse('chop a tree', a).tasks[0].to!
        expect(pine.name).toBe('pine tree')
        const d = (s: {x: number, z: number}) => Math.hypot(s.x - a.x, s.z - a.z)
        expect(d(any)).toBe(Math.min(...a.spots.filter(s => s.kind === 'tree').map(d)))
    })
    test('who is spoken to', () => {
        const names = [...g.v.souls.values()]
        expect(called('Wren, go to the well', names)).toEqual({ids: [g.who('Wren').id], text: 'go to the well'})
        expect(called('hey rowen come here', names)).toEqual({ids: [g.who('Rowan').id], text: 'come here'})
        expect(called('everyone dance', names)).toEqual({ids: names.map(n => n.id), text: 'dance'})
        expect(called('go to the well', names)).toEqual({ids: null, text: 'go to the well'})
    })
    test('words nearly the same, and those that are not', () => {
        expect(apart('sunflwer', 'sunflower')).toBe(1)
        expect(apart('wlel', 'well')).toBe(1)
        expect(near('trees', 'tree')).toBeGreaterThan(0.9)
        expect(near('rock', 'dock')).toBe(0)
        expect(near('car', 'cat')).toBe(0)
        expect(find('the moon', a.spots, a)).toBe(null)
    })
})

describe('what they do for it', () => {
    test('one goes where he is sent, round what stands there', async() => {
        const g = begin(), s = g.who('Rowan')
        await g.v.hear('Rowan, go to the hay', null)
        expect(s.body.queue[0]).toMatchObject({act: 'go', told: true})
        const fire = g.things[0]
        let nearest = 99
        expect(g.run(40, () => { nearest = Math.min(nearest, Math.hypot(s.body.at.x - fire.x, s.body.at.z - fire.z)); return Math.hypot(s.body.at.x - 13, s.body.at.z + 2) < 2.6 })).toBe(true)
        expect(nearest).toBeGreaterThan(0.6)
    })
    test('a tree is chopped, the wood is brought in, and it is said that it is done', async() => {
        const g = begin(), s = g.who('Wren')
        await g.v.hear('chop a tree', s.id)
        expect(g.run(150, () => s.mind.memory.some(m => m.startsWith('you finished: getting wood')))).toBe(true)
        // (to the wood pile, or on the wagon if that waits beside)
        expect(s.mind.memory.some(m => /^you (?:brought in 10 wood|loaded 10 wood on)/.test(m))).toBe(true)
        expect(g.said.some(l => l.startsWith('Wren says'))).toBe(true)
    })
    test('a house is built where one points, two chores one after the other', async() => {
        const g = begin(), s = g.who('Ash')
        await g.v.hear('build a house here and then sit by the fire', s.id)
        expect(g.run(200, () => g.play.state.houses.some(h => h.type === 'house' && h.done))).toBe(true)
        const h = g.play.state.houses[0]
        expect(Math.hypot(h.x - g.page.here.x, h.z - g.page.here.z)).toBeLessThan(14)
        expect(g.run(60, () => s.body.task?.act === 'rest' && g.play.acts.get(s.id)?.clip !== undefined)).toBe(true)
    })
    test('news are told, and the one who hears them stops and remembers', async() => {
        const g = begin(), a = g.who('Fern'), b = g.who('Ash')
        await g.v.hear('tell Ash he is lazy', a.id)
        let stood = false
        expect(g.run(60, () => { if (g.said.some(l => l.startsWith('Fern says: Ash,'))) stood ||= !g.play.world.units.get(b.id)!.order; return b.mind.memory.includes('Fern told you: he is lazy') })).toBe(true)
        expect(g.said).toContain('Fern says: Ash, you are lazy!')
        expect(stood).toBe(true)
    })
    test('lifted off the ground they complain, stand still, and go on where they are put down', async() => {
        const g = begin(), s = g.who('Rowan')
        await g.v.hear('go to the hay', s.id)
        g.run(1)
        g.page.held = s.id
        g.run(4)
        const u = g.play.world.units.get(s.id)!, h = 64
        expect(u.order).toBe(null)
        expect(g.said.some(t => t.startsWith('Rowan says'))).toBe(true)
        u.x = u.px = -20 + h
        u.z = u.pz = -20 + h
        g.page.held = null
        expect(g.run(60, () => Math.hypot(s.body.at.x - 13, s.body.at.z + 2) < 2.6)).toBe(true)
    })
    test('another order takes the place of the first, stop ends it', async() => {
        const g = begin(), s = g.who('Rowan')
        await g.v.hear('chop a tree', s.id)
        g.run(3)
        await g.v.hear('go to the well', s.id)
        g.run(0.2)
        expect(s.body.task).toMatchObject({act: 'go'})
        await g.v.hear('stop', s.id)
        g.run(0.3)
        const at = s.body.at
        g.run(5)
        expect(s.body.at).toEqual(at)
    })
})

describe('what they do by themselves', () => {
    test('left alone for five minutes they work, talk and rest, each a little differently; the wagon takes loads', () => {
        const g = begin(3), did = new Map<string, Set<string>>()
        let loaded = 0
        const was = {...g.res}
        g.run(300, () => { for (const s of g.v.souls.values()) { if (s.body.task) did.set(s.name, (did.get(s.name) ?? new Set()).add(s.body.task.act)); loaded = Math.max(loaded, s.load.many) } return false })
        expect(did.size).toBe(5)
        for (const [, acts] of did) expect(acts.size).toBeGreaterThan(1)
        expect(new Set([...did.values()].flatMap(d => [...d])).size).toBeGreaterThan(4)
        expect(loaded).toBeGreaterThan(0)
        expect(g.res.wood + g.res.stone + g.res.food + g.res.ore).toBeGreaterThan(was.wood + was.stone + was.food + was.ore)
        // (nobody stands about for good)
        for (const s of g.v.souls.values()) expect(s.mind.memory.length).toBeGreaterThan(1)
    })
    test('at night they sleep by the fire', () => {
        const g = begin(5)
        g.page.hour = 23
        g.run(60)
        const asleep = [...g.v.souls.values()].filter(s => !s.wagon && ['sleep', 'sit'].includes(g.play.acts.get(s.id)?.clip ?? '')).length
        expect(asleep).toBe(4)
        // (and in the morning they get up)
        g.page.hour = 7
        g.run(70)
        expect([...g.v.souls.values()].filter(s => g.play.acts.get(s.id)?.clip === 'sleep').length).toBeLessThan(4)
    })
    test('somebody new gets a name and a mind; taken off, and put back, is the same one', () => {
        const g = begin(), w = g.play.world, u = w.spawnUnit(0, 'folk', 70, 70)
        g.run(0.3)
        const s = g.v.souls.get(u.id)!
        expect(s.name).toBe('Robin')
        w.takeAway(u)
        g.run(0.3)
        expect(g.v.souls.has(u.id)).toBe(false)
        w.insertUnit(u)
        g.run(0.3)
        expect(g.v.souls.get(u.id)).toBe(s)
    })
})
