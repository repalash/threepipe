/** Those who live in the sandbox (examples/grammar-sandbox/folk): what they understand by words, what they do for it, what they do by themselves. */
import {describe, expect, test} from 'vitest'
import {apart, find, near} from '../../../examples/grammar-sandbox/folk/places.js'
import {called, parse} from '../../../examples/grammar-sandbox/folk/words.js'
import {judgeBy} from '../../../examples/grammar-sandbox/folk/decide.js'
import type {Judge} from '../../../examples/grammar-sandbox/folk/mind.js'
import {begin} from './on-flat.js'

describe('what they understand by words', () => {
    const g = begin(), a = {spots: g.v.spots(), x: 0, z: -6, self: g.who('Rowan').id, here: g.v.here()}
    const does = (t: string) => { const h = parse(t, a); return [...h.tasks.map(k => k.act + (k.type ? ':' + k.type : '') + (k.to ? '>' + (k.to.sort === 'nature' ? k.to.kind : k.to.name) : '') + (k.words && k.act === 'talk' ? '=' + k.words : '')), h.sure >= 0.7 ? 'sure' : 'unsure'].join(' ') }
    test.each([
        ['Go to the well', 'go>well sure'], ['Can you chop down that tree?', 'chop>tree sure'], ['get me some berries please', 'pick>berry sure'], ['follow me', 'follow sure'], ['follow Wren', 'follow>Wren sure'], ['stop what you are doing', 'stop sure'],
        ['go talk to Wren', 'talk>Wren sure'], ['tell Ash he is lazy', 'talk>Ash=he is lazy sure'], ['we need a house here', 'build:house>there sure'], ['build a watchtower next to the well', 'build:tower>well sure'], ['take a nap', 'rest sure'],
        ['mine some stone', 'mine>stone sure'], ['walk over to the campfire', 'go>campfire sure'], ['we are out of firewood', 'chop>tree sure'], ['come here', 'go>there sure'], ['head over to the market stall and wait', 'go>market stall stop sure'],
        ['chop a tree and then sit by the fire', 'chop>tree rest>campfire sure'], ['go to the wel', 'go>well sure'], ['go to the camp fire', 'go>campfire sure'], ['how are you today?', 'say sure'], ['thanks, good job!', 'say sure'], ['dance!', 'dance sure'],
        ['the moon is made of cheese', 'say unsure'], ['hello', 'say sure'], ['go to bed', 'rest sure'], ['I think we should all go to bed early today', 'say sure'], ['we should build a house', 'say sure'],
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

/** a judge in place of the model: it finds that to fit whose words stand in the story, by these */
const judge = (by: [story: RegExp, wish: RegExp][], asked: string[] = []): Judge => async(story, wishes) => { asked.push(story); return wishes.map(w => by.reduce((s, [a, b]) => s + (a.test(story) && b.test(w) ? 20 : 0), 0)) }
/** time goes on, and whoever thinks is waited for */
const lives = async(g: ReturnType<typeof begin>, seconds: number, each: () => void = () => { /* */ }) => { for (let k = 0; k < seconds * 10; k++) { g.run(0.1); if ([...g.v.souls.values()].some(s => s.mind.thinking)) await new Promise(r => setTimeout(r)); each() } }

describe('what they decide, by the model', () => {
    test('without it they decide nothing, and still do what they are told', async() => {
        const g = begin()
        g.run(20)
        for (const s of g.v.souls.values()) { expect(s.body.busy).toBe(false); expect(s.mind.decision).toBe(null) }
        await g.v.hear('go to the well', g.who('Ash').id)
        g.run(0.3)
        expect(g.who('Ash').body.task).toMatchObject({act: 'go'})
    })
    test('what it finds to fit best is done; how they feel, what the camp lacks and the hour are in what it is told', async() => {
        const g = begin(), asked: string[] = [], ash = g.who('Ash'), wren = g.who('Wren')
        g.res.stone = 0
        Object.assign(ash.mind.needs, {energy: 0.1})
        Object.assign(wren.mind.needs, {food: 0.1})
        g.v.helps.judge = judge([[/needs rest/, /^sleep$/], [/needs food/, /^eat/], [/strong and awake/, /^break stones/]], asked)
        await lives(g, 3)
        expect(asked.find(t => t.startsWith('Ash'))).toMatch(/^Ash is grumpy and lazy, but strong\. It is noon\. Ash feels dead tired and needs rest\. .*The camp needs more stones\./)
        expect(ash.body.task).toMatchObject({act: 'rest'})
        expect(wren.body.task).toMatchObject({act: 'pick'})
        expect(g.who('Rowan').body.task).toMatchObject({act: 'mine'})
        const d = ash.mind.decision!
        expect(d.options[d.chosen].wish).toBe('sleep')
        expect(d.options.reduce((s, o) => s + o.share, 0)).toBeCloseTo(1)
    })
    test('what the player says without telling them to do something makes them think again, with that in mind', async() => {
        const g = begin(), s = g.who('Fern'), asked: string[] = []
        g.v.helps.judge = judge([[/winter is coming/, /^build/], [/^(?!.*winter)/, /^eat/]], asked)
        await lives(g, 3)
        expect(s.body.task).toMatchObject({act: 'pick'})
        await g.v.hear('the winter is coming', s.id)
        await lives(g, 3)
        expect(asked.at(-1)).toContain('The player told Fern: the winter is coming.')
        expect(s.body.task).toMatchObject({act: 'build'})
    })
    test('they think one after the other: only one goes to build the house that is needed', async() => {
        const g = begin()
        g.v.helps.judge = judge([[/needs another house/, /^build/], [/./, /^explore/]])
        await lives(g, 4)
        expect([...g.v.souls.values()].filter(s => s.body.task?.act === 'build').length).toBe(1)
    })
    test('who somebody is is the player\'s to write', async() => {
        const g = begin(), s = g.who('Rowan')
        s.mind.who = 'a famous dancer'
        g.v.helps.judge = judge([[/famous dancer/, /^dance/]])
        await lives(g, 2)
        expect(s.body.task).toMatchObject({act: 'dance'})
    })
    test('an order that comes while they think goes first; the same thing is not offered a third time', async() => {
        const g = begin(), s = g.who('Rowan')
        let answer: (v: number[]) => void = () => { /* */ }
        g.v.helps.judge = async(_, w) => new Promise(r => { answer = r; void w })
        g.run(3)
        expect(s.mind.thinking).toBe(true)
        await g.v.hear('go to the well', s.id)
        answer([9])
        await new Promise(r => setTimeout(r))
        g.run(0.3)
        expect(s.body.task).toMatchObject({act: 'go', told: true})
        const h = begin(), chosen: string[] = []
        h.v.helps.judge = judge([[/./, /^dance/]])
        let at = -1
        await lives(h, 60, () => { const d = h.who('Ash').mind.decision; if (d && d.at !== at) { at = d.at; chosen.push(d.options[d.chosen].wish) } })
        expect(chosen.slice(0, 2)).toEqual(['dance', 'dance'])
        expect(chosen[2]).not.toBe('dance')
    })
    test('the model leans to some sentences whatever it is told: that is taken off', async() => {
        const lean: Record<string, number> = {sleep: 5, dance: 0}, by = judgeBy(async(text, ends) => ends.map(e => (e.includes('sleep') ? lean.sleep : lean.dance) + (text.includes('merry') && e.includes('dance') ? 2 : 0)))
        expect(await by('Ash is merry. It is noon.', ['sleep', 'dance'])).toEqual([0, 2])
    })
    test('sleep lasts the night through, and in the morning they get up', async() => {
        const g = begin(5)
        g.page.hour = 23
        g.v.helps.judge = judge([[/It is night/, /^sleep$/], [/It is morning/, /^eat/]])
        await lives(g, 60)
        const asleep = () => [...g.v.souls.values()].filter(s => g.play.acts.get(s.id)?.clip === 'sleep').length
        expect(asleep()).toBe(4)
        g.page.hour = 7
        await lives(g, 40)
        expect(asleep()).toBe(0)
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
