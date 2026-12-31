/** Those who live in the sandbox (examples/grammar-sandbox/folk): what they understand by words, what they do for it, what they do by themselves. */
import {readFileSync} from 'node:fs'
import {describe, expect, test} from 'vitest'
import {changed, data, type Data, useData} from '../../../examples/grammar-sandbox/folk/data.js'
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
        ['the moon is made of cheese', 'say unsure'], ['hello', 'say sure'], ['we have nothing left to burn', 'say unsure'], ['go to bed', 'rest sure'], ['we should build a house', 'build:house>there sure'],
    ])('%s', (said, is) => { expect(does(said)).toBe(is) })
    test('the kind of tree that was asked for, else the nearest', () => {
        const pine = parse('chop the pine tree', a).tasks[0].to!, any = parse('chop a tree', a).tasks[0].to!
        expect(pine.name).toBe('pine tree')
        const d = (s: {x: number, z: number}) => Math.hypot(s.x - a.x, s.z - a.z)
        expect(d(any)).toBe(Math.min(...a.spots.filter(s => s.kind === 'tree').map(d)))
    })
    test('each step is written down as it was: the rule, those compared, how sure, what came out', async() => {
        const h = begin(), s = h.who('Rowan')
        await h.v.hear('Rowan, chop the pine tree and then sit by the fire', null)
        const t = s.trace!, step = (title: string) => t.steps.find(o => o.title.startsWith(title))!
        expect(t.steps.map(o => o.title)).toEqual(['Who is meant: Rowan', '2 things to do', 'What to do: "chop the pine tree"', 'Which thing on the land is meant', 'What to do: "sit by the fire"', 'Which thing on the land is meant', 'How sure', 'What came out'])
        expect(step('What to do').says).toContain('"chop" means chop')
        const {rows, taken} = step('Which thing')
        expect(rows![taken!]).toMatchObject({name: 'pine tree', fit: 1})
        expect(rows!.every((r, k) => !k || r.fit <= rows![k - 1].fit)).toBe(true)
        expect(step('What came out').says).toMatch(/^\{act: 'chop', to: pine tree at .*\}\s+then\s+\{act: 'rest', to: campfire at 0, 0\}$/)
        h.run(3)
        expect(s.body.doing).toMatch(/^Walking: [\d.]+ m to go$/)
        expect(s.body.way.length).toBeGreaterThan(1)
        h.run(40, () => s.body.doing.startsWith('Working'))
        expect(s.body.doing).toMatch(/^Working: \d+ of 10 wood$/)
    })
    test('who is spoken to', () => {
        const names = [...g.v.souls.values()]
        expect(called('Wren, go to the well', names)).toEqual({ids: [g.who('Wren').id], text: 'go to the well'})
        expect(called('hey rowen come here', names)).toEqual({ids: [g.who('Rowan').id], text: 'come here'})
        expect(called('everyone dance', names)).toEqual({ids: names.map(n => n.id), text: 'dance'})
        expect(called('go to the well', names)).toEqual({ids: null, text: 'go to the well'})
        // (about somebody, not to them)
        for (const t of ['Wren is sad', 'Ash looks tired today', 'Fern and Ash are friends']) expect(called(t, names)).toEqual({ids: null, text: t})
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
        expect(g.run(150, () => s.memory.all.some(m => m.startsWith('you finished: getting wood')))).toBe(true)
        // (to the wood pile, or on the wagon if that waits beside)
        expect(s.memory.all.some(m => /^you (?:brought in 10 wood|loaded 10 wood on)/.test(m))).toBe(true)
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
        expect(g.run(60, () => { if (g.said.some(l => l.startsWith('Fern says: Ash,'))) stood ||= !g.play.world.units.get(b.id)!.order; return b.memory.all.includes('Fern told you: he is lazy') })).toBe(true)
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

describe('who is there', () => {
    test('untold they stand where they are', () => {
        const g = begin(), at = [...g.v.souls.values()].map(s => s.body.at)
        g.run(60)
        expect([...g.v.souls.values()].map(s => s.body.at)).toEqual(at)
        expect(g.said).toEqual([])
    })
    test('told to sit or to follow, they do until they are told something else', async() => {
        const g = begin(), a = g.who('Rowan'), b = g.who('Wren')
        await g.v.hear('sit by the fire', a.id)
        await g.v.hear('follow Rowan', b.id)
        g.run(150)
        expect(g.play.acts.get(a.id)?.clip).toBe('sit')
        expect(b.body.task).toMatchObject({act: 'follow'})
        await g.v.hear('go to the well', a.id)
        g.run(0.3)
        expect(a.body.task).toMatchObject({act: 'go'})
    })
    test('somebody new gets a name; taken off, and put back, is the same one', () => {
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

describe('the lists', () => {
    const file = JSON.parse(readFileSync(new URL('../../../examples/grammar-sandbox/data.json', import.meta.url), 'utf8')) as Data, full = JSON.parse(JSON.stringify(data)) as Data
    test('empty, as the page begins: nothing is understood, nothing breaks', async() => {
        useData(JSON.parse(JSON.stringify(file)) as Data)
        try {
            const g = begin(), s = g.who('Rowan')
            for (const said of ['Rowan, chop a tree', 'Rowan, hello', 'Rowan, build a house and dance', 'Rowan', 'Rowan, why?']) {
                await g.v.hear(said, null)
                g.run(2)
                expect(s.body.task).toBe(null)
            }
            await g.v.hear('Rowan, chop a tree', null)
            expect(s.trace!.steps.map(t => t.says)).toEqual(expect.arrayContaining(['There are no word rules yet: the list is empty.', 'It has no example sentences to compare with: the list is empty.']))
            expect(g.said).toEqual([])
        } finally { useData(full) }
    })
    test('filled one after the other: a word, then what the job needs', async() => {
        useData(JSON.parse(JSON.stringify(file)) as Data)
        try {
            const g = begin(), s = g.who('Rowan')
            data.rules.find(r => r.job === 'chop')!.words = ['chop']
            changed()
            await g.v.hear('Rowan, chop', null)
            expect(s.trace!.steps.map(t => t.says)).toEqual(expect.arrayContaining(['Word rule 7 fits: "chop" means chop.', 'The list does not say what one can chop.']))
            g.run(1)
            expect(s.trace!.steps.at(-1)!.title).toBe('Could not be done: chop')
            data.worksOn.chop = ['tree']
            changed()
            const had = g.res.wood
            await g.v.hear('Rowan, chop', null)
            g.run(90, () => !s.body.busy)
            expect(g.res.wood).toBeGreaterThan(had)
            expect(s.trace!.steps.at(-1)!.title).toBe('Done: chop')
        } finally { useData(full) }
    })
})
