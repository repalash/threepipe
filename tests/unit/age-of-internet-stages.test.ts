import {readFileSync, writeFileSync} from 'fs'
import {deflateRawSync, inflateRawSync} from 'zlib'
import {describe, expect, it} from 'vitest'
import {amount, createGame, DAY, Game, LevelId, LEVELS, NPCS, online, seats, SEEN, sides, SIZES, stockOf, StageId, STAGES, step, STUFF, count, WIRES, placesOf} from '../../examples/_age-of-internet/sim'
import {play, think} from '../../examples/_age-of-internet/rival'

/** A company grows up to the moment when an age begins: yours is run as well as a normal one, and the other one as well as it will be */
function grown(age: number, level: LevelId): Game {
    const g = createGame(3, level), as = (c: Game, l: LevelId) => {
        g.level = l
        return think(c)
    }
    for (let i = 0; g.age < age; i++) {
        if (i > DAY * 14) throw new Error('it takes too long')
        const [mine, ...others] = sides(g), orders = as(mine, 'normal'), theirs = others.map(c => c.over ? [] : as(c, level))
        g.level = level
        step(g, orders, ...theirs)
    }
    // everybody begins at the same stage
    for (const c of sides(g)) if (!c.over) c.age = Math.max(c.age, age)
    // now it is yours: you have no role
    step(g, [{type: 'role'}])
    g.you.path = []
    g.stage = Object.keys(STAGES).find(k => STAGES[k as StageId].age === age) as StageId
    for (const c of sides(g)) c.events = []
    if (STAGES[g.stage].isFull) sides(g).forEach(fills)
    return g
}
/** Each store for material is full */
const fills = (c: Game) => STUFF.forEach(k => c.offices.forEach((_, i) => placesOf(c, k, i).forEach(o => c.places[k][o] = k)))
/** The same as a game is saved in `script.ts` */
const packed = (g: Game) => {
    const bits = (c: {seen: boolean[]}) => c.seen.map(Number).join('')
    return deflateRawSync(JSON.stringify({version: 10, at: 0, people: NPCS.length, wires: g.wires.length, goalAt: 0, game: {...g, seen: bits(g), others: g.others.map(c => ({...c, seen: bits(c), places: {...c.places, heap: []}}))}}), {level: 9}).toString('base64url')
}
const LATER = (Object.keys(STAGES) as StageId[]).filter(k => STAGES[k].age), ALL = LATER.flatMap(stage => (Object.keys(LEVELS) as LevelId[]).map(level => ({stage, level})))

// WRITE_STARTS=1 npm run test:unit -- tests/unit/age-of-internet-stages.test.ts: needed when the rules or the field have changed
describe.runIf(process.env.WRITE_STARTS)('Age of Internet: writes the starts', () => {
    // with WRITE_STARTS=search only those of that stage: so several can be made side by side
    const which = process.env.WRITE_STARTS ?? '1', only = which === '1' ? LATER : LATER.filter(k => which.split(',').includes(k)), file = 'examples/_age-of-internet/starts.ts'
    it('one for each later stage and each opponent', () => {
        const made = ALL.filter(o => only.includes(o.stage)).map(({stage, level}) => [`${stage} ${level}`, packed(grown(STAGES[stage].age, level))] as const)
        const rows = new Map([...readFileSync(file, 'utf8').matchAll(/^ {4}'([a-z ]+)': '([^']+)',$/gm)].map(m => [m[1], m[2]]))
        for (const [k, v] of made) rows.set(k, v)
        const all = ALL.map(({stage, level}) => `${stage} ${level}`).filter(k => rows.has(k)).map(k => `    '${k}': '${rows.get(k)}',`)
        writeFileSync(file, `/** Companies that have grown up to a later stage, as saved games. Written by \`WRITE_STARTS=1 npm run test:unit -- tests/unit/age-of-internet-stages.test.ts\` */\nexport const STARTS: Record<string, string> = {\n${all.join('\n')}\n}\n`)
    }, 600000)
})

describe.skipIf(process.env.WRITE_STARTS)('Age of Internet: where a game begins', () => {
    it('the first stage is you alone in a small office, and with your own hands you get to the first worker and an office', () => {
        const g = createGame(1, 'alone', 'Me', 'garage')
        expect([g.workers.length, seats(g), stockOf(g, 'metal'), count(g.places.done)]).toEqual([0, SIZES.office[0].tables, 6, 0])
        const until = (ok: () => boolean, days = 1) => {
            for (let i = 0; i < DAY * days && !ok(); i++) play(g)
            expect(ok()).toBe(true)
        }
        play(g, [{type: 'role', role: 'builder'}])
        until(() => count(g.places.done) > 2)
        g.seen.fill(true)
        play(g, [{type: 'buy', what: 'stand', x: 79000, y: 27000}])
        expect(g.stands.length).toBe(1)
        play(g, [{type: 'role', role: 'seller', at: 0}])
        until(() => !!g.deals && amount(g.you.has, 'money') >= 200, 2)
        play(g, [{type: 'buy', what: 'worker'}])
        play(g, [{type: 'role', role: 'collector', who: g.workers[0].id}])
        until(() => stockOf(g, 'metal') >= 3 && amount(g.you.has, 'money') >= 100, 2)
        play(g, [{type: 'buy', what: 'office', at: 0}])
        expect([g.offices[0].level, seats(g)]).toEqual([1, SIZES.office[1].tables])
    })

    it('the other company gets on from there too', () => {
        const g = createGame(2, 'normal', 'Me', 'garage'), [, c] = sides(g)
        for (let i = 0; i < DAY * 2; i++) play(g)
        expect(c.workers.length).toBeGreaterThan(2)
        expect(c.offices[0].level).toBeGreaterThan(0)
        expect(c.earned).toBeGreaterThan(200)
    }, 30000)

    it('each later stage is a saved game of this version, in the age that it says', async() => {
        const {STARTS} = await import('../../examples/_age-of-internet/starts')
        const read = (text: string) => JSON.parse(inflateRawSync(Buffer.from(text, 'base64url')).toString(), (_, v) => v ?? undefined)
        for (const {stage, level} of ALL) {
            const o = read(STARTS[`${stage} ${level}`]), g = o.game as Game, name = `${stage} ${level}`
            expect([o.version, o.people, o.wires, g.seen.length], name).toEqual([10, NPCS.length, WIRES.length, SEEN.cols * SEEN.rows])
            expect([g.stage, g.level, g.age, g.you.role, g.won], name).toEqual([stage, level, STAGES[stage].age, undefined, undefined])
            // what is said of them in the menu
            expect(g.stands.length, name).toBeGreaterThanOrEqual(stage === 'desktop' ? 1 : 2)
            if (stage === 'network') expect([g.offices.length, online(g)], name).toEqual([2, 0])
            if (stage === 'search') expect([g.halls, online(g) > 20, g.you.has.cash! >= 0], name).toEqual([[], true, true])
            for (const c of g.others) if (!c.over) expect(c.age, name).toBe(g.age)
            expect(STUFF.every(k => g.places[k].length === g.places.metal.length)).toBe(true)
        }
    })
})
