/** Those who live in the sandbox (examples/grammar-sandbox/folk): what they understand by words, what they do for it, what they do by themselves. */
import {readFileSync} from 'node:fs'
import {describe, expect, test} from 'vitest'
import {changed, data, type Data, type Job, useData} from '../../../examples/grammar-sandbox/folk/data.js'
import {apart, find, near} from '../../../examples/grammar-sandbox/folk/places.js'
import {called, parse} from '../../../examples/grammar-sandbox/folk/words.js'
import {begin} from './on-flat.js'

/** the page's own list of jobs is empty; `jobs`: these, for as long as `does` runs */
async function withJobs(jobs: Job[], does: () => Promise<void>) {
    const file = JSON.parse(readFileSync(new URL('../../../examples/grammar-sandbox/data.json', import.meta.url), 'utf8')) as Data, full = JSON.parse(JSON.stringify(data)) as Data
    useData({...file, jobs})
    try { await does() } finally { useData(full) }
}

describe('what they understand by words', () => {
    const g = begin(), a = {here: g.v.here()}
    const does = (t: string) => { const h = parse(t, a); return [...h.tasks.map(k => k.job), h.clear ? 'clear' : 'unclear'].join(' ') }
    test.each([
        ['Go to the well', 'go clear'], ['Can you chop down that tree?', 'chop clear'], ['get me some berries please', 'pick clear'], ['follow me', 'follow clear'], ['stop what you are doing', 'stop clear'],
        ['go talk to Wren', 'talk clear'], ['tell Ash he is lazy', 'talk clear'], ['we need a house here', 'build clear'], ['take a nap', 'rest clear'],
        ['mine some stone', 'mine clear'], ['walk over to the campfire', 'go clear'], ['we are out of firewood', 'chop clear'], ['come here', 'come clear'], ['head over to the market stall and wait', 'go stop clear'],
        ['chop a tree and then sit by the fire', 'chop rest clear'], ['how are you today?', 'clear'], ['thanks, good job!', 'clear'], ['dance!', 'dance clear'],
        ['the moon is made of cheese', 'unclear'], ['hello', 'clear'], ['we have nothing left to burn', 'unclear'], ['go to bed', 'rest clear'], ['we should build a house', 'build clear'],
    ])('%s', (said, is) => { expect(does(said)).toBe(is) })
    test.each([
        ['go to the wel', 'well'], ['go to the camp fire', 'campfire'], ['head over to the market stall', 'market stall'], ['sit by the fire', 'campfire'], ['chop the pine tree', 'pine tree'], ['follow Wren', 'Wren'], ['follow me', 'you'],
        ['build a watchtower next to the well', 'well'], ['build a house', 'there'], ['come here', 'there'], ['mine the golden rock', 'golden rock'], ['take that to the wood pile', 'woodpile'],
    ])('%s: with what', async(said, is) => {
        const h = begin(), s = h.who('Rowan')
        let found = ''
        h.v.found = (_, o) => { found ||= o.name }
        await h.v.hear(said, s.id)
        h.run(0.2)
        expect(s.body.to?.name.replace(' ', '') ?? found).toBe(is.replace(' ', ''))
    })
    test('of all trees the nearest, if none is named', async() => {
        const h = begin(), s = h.who('Rowan'), d = (o: {x: number, z: number}) => Math.hypot(o.x - s.body.at.x, o.z - s.body.at.z)
        await h.v.hear('get firewood', s.id)
        h.run(0.1)
        expect(d(s.body.to!)).toBeCloseTo(Math.min(...h.v.spots().filter(o => o.kind === 'tree').map(d)), 0)
    })
    test('what happens is written down as it happens: whom, which jobs, each step', async() => {
        const h = begin(), s = h.who('Rowan')
        await h.v.hear('Rowan, chop the pine tree and then wave', null)
        const t = s.trace!, titles = () => t.steps.map(o => o.title)
        expect(titles()).toEqual(['Who is meant: Rowan', '2 jobs in it', 'What to do: "chop the pine tree"', 'What to do: "wave"', 'What came out'])
        expect(t.steps[2].says).toBe('"chop" is a word of the job chop.')
        expect(t.steps[4].says).toBe('Jobs: chop, then wave')
        h.run(3)
        const {title, says, rows, taken} = t.steps[5]
        expect(title).toBe('Step 1 of chop: find tree')
        expect(says).toContain('pine tree')
        expect(rows![taken!]).toMatchObject({name: 'pine tree', fit: 1})
        expect(s.body.line).toBe('take')
        expect(s.body.doing).toMatch(/^Walking: [\d.]+ m to go$/)
        expect(s.body.way.length).toBeGreaterThan(1)
        h.run(40, () => s.body.doing.startsWith('Working'))
        expect(s.body.doing).toMatch(/^Working: \d+ of 10 wood$/)
        h.run(120, () => !s.body.busy)
        expect(titles().slice(6)).toEqual(['Step 2 of chop: take', 'Step 3 of chop: find store', 'Step 4 of chop: walk', 'Step 5 of chop: drop', 'Done: chop', 'Step 1 of wave: play wave 3', 'Done: wave'])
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
        expect(find('the moon', g.v.spots(), {x: 0, z: 0})).toBe(null)
    })
})

describe('what they do for it', () => {
    test('one goes where he is sent, round what stands there', async() => {
        const g = begin(), s = g.who('Rowan')
        await g.v.hear('Rowan, go to the hay', null)
        expect(s.body.queue[0]).toMatchObject({job: 'go'})
        const fire = g.things[0]
        let nearest = 99
        expect(g.run(40, () => { nearest = Math.min(nearest, Math.hypot(s.body.at.x - fire.x, s.body.at.z - fire.z)); return Math.hypot(s.body.at.x - 13, s.body.at.z + 2) < 2.6 })).toBe(true)
        expect(nearest).toBeGreaterThan(0.6)
    })
    test('a tree is chopped, the wood is brought in, and it is said that it is done', async() => {
        const g = begin(), s = g.who('Wren')
        await g.v.hear('chop a tree', s.id)
        expect(g.run(150, () => s.memory.all.some(m => m === 'you finished: chop a tree'))).toBe(true)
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
        expect(g.run(60, () => s.body.task?.job === 'rest' && g.play.acts.get(s.id)?.clip !== undefined)).toBe(true)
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
        expect(s.body.task).toMatchObject({job: 'go'})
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
        expect(b.body.task).toMatchObject({job: 'follow'})
        await g.v.hear('go to the well', a.id)
        g.run(0.3)
        expect(a.body.task).toMatchObject({job: 'go'})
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

describe('the jobs are a list', () => {
    const job = (name: string, words: string[], steps: string[]): Job => ({name, words, examples: [], steps})
    test('none, as the page begins: nothing is understood, nothing breaks', async() => withJobs([], async() => {
        const g = begin(), s = g.who('Rowan')
        for (const said of ['Rowan, chop a tree', 'Rowan, hello', 'Rowan, build a house and dance', 'Rowan', 'Rowan, why?']) {
            await g.v.hear(said, null)
            g.run(2)
            expect(s.body.task).toBe(null)
        }
        await g.v.hear('Rowan, chop a tree', null)
        expect(s.trace!.steps.map(t => t.says)).toEqual(expect.arrayContaining(['There are no jobs yet: the list is empty.', 'It has no example sentences to compare with.']))
        expect(g.said).toEqual([])
    }))
    test('made of moves, one after the other, and changed while it runs', async() => withJobs([], async() => {
        const g = begin(), s = g.who('Rowan'), tell = async(t: string, seconds: number) => { await g.v.hear(t, s.id); g.run(seconds, () => !s.body.busy); return s.trace!.steps.at(-1)! }
        data.jobs.push(job('dance', ['dance'], []))
        changed()
        expect(await tell('dance', 2)).toMatchObject({title: 'Could not be done: dance', says: 'The job dance has no steps yet.'})
        data.jobs[0].steps = ['play dance 2', 'say Ta-da!']
        await g.v.hear('dance', s.id)
        g.run(1)
        expect(g.play.acts.get(s.id)?.clip).toBe('dance')
        g.run(4)
        expect(g.said).toEqual(['Rowan says: Ta-da!'])
        data.jobs.push(job('chop', ['chop'], ['find tree', 'take', 'find store', 'walk', 'drop']))
        changed()
        const had = g.res.wood
        expect(await tell('chop', 120)).toMatchObject({title: 'Done: chop'})
        expect(g.res.wood).toBe(had + 10)
    }))
    test('two jobs in one sentence: cut at the words for it; without those it says why only one is done', async() => withJobs([job('dance', ['dance'], ['play dance 1']), job('wave', ['wave'], ['play wave 1'])], async() => {
        const g = begin(), s = g.who('Rowan')
        await g.v.hear('wave and then dance', s.id)
        expect(s.body.queue.map(t => t.job)).toEqual(['dance'])
        expect(s.trace!.steps[1].says).toContain('Words of wave are in it too')
        data.split = ['and then']
        changed()
        await g.v.hear('wave and then dance', s.id)
        expect(s.body.queue.map(t => t.job)).toEqual(['wave', 'dance'])
    }))
    test.each([
        [['walk'], 'walk needs a find before it.'], [['find dragon'], 'There is no dragon on the land. Put one there first.'], [['find named', 'walk'], 'Nothing on the land is called what "try" says.'], [['fly'], 'There is no move called fly.'],
        [['play somersault'], 'There is no movement called somersault: wave, dance, sit, sleep.'], [['drop'], 'There is nothing in their hands.'], [['find bench', 'take'], 'There is nothing to take from bench.'], [['find here', 'build'], 'The sentence has no name of a building in it.'], [['find'], 'There is no such thing on the land. Put one there first.'],
    ])('%j: says why it does not work', async(steps, why) => withJobs([job('try', ['try'], steps)], async() => {
        const g = begin(), s = g.who('Rowan')
        await g.v.hear('try', s.id)
        g.run(2)
        expect(s.trace!.steps.at(-1)).toMatchObject({title: 'Could not be done: try', says: why})
        expect(s.body.busy).toBe(false)
    }))
    test('again: from the first step, until something else is told', async() => withJobs([job('pace', ['pace'], ['find well', 'walk', 'find campfire', 'walk', 'again']), job('stop', ['stop'], ['wait 1'])], async() => {
        const g = begin(), s = g.who('Rowan')
        await g.v.hear('pace', s.id)
        let there = 0, at = ''
        g.run(120, () => { const n = s.body.to?.name ?? ''; if (n !== at) { at = n; there++ } return there > 6 })
        expect(there).toBeGreaterThan(6)
        expect(s.trace!.steps.filter(t => t.title.startsWith('Step')).length).toBe(5)
        await g.v.hear('stop', s.id)
        g.run(3)
        expect(s.body.busy).toBe(false)
    }))
})
