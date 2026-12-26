/**
 * Gablecrown's save files and the way to the next age: a save as a file reads back to the same match, which plays on
 * exactly as the original; a file that is not a save, or is of another version or damaged, is refused in words; the
 * next age's status says what is missing and when it can start; a foundation taken back before work is all refunded.
 */
import {describe, expect, test, vi} from 'vitest'
vi.mock('../../../examples/grammar-rts/sim/defs.js', () => import('../../../examples/grammar-rts/sim/defs.ts'))
vi.mock('../../../examples/grammar-rts/sim/rng.js', () => import('../../../examples/grammar-rts/sim/rng.ts'))
vi.mock('../../../examples/grammar-rts/sim/map.js', () => import('../../../examples/grammar-rts/sim/map.ts'))
vi.mock('../../../examples/grammar-rts/sim/path.js', () => import('../../../examples/grammar-rts/sim/path.ts'))
vi.mock('../../../examples/grammar-rts/sim/ai.js', () => import('../../../examples/grammar-rts/sim/ai.ts'))
vi.mock('../../../examples/grammar-rts/sim/world.js', () => import('../../../examples/grammar-rts/sim/world.ts'))
vi.mock('../../../examples/grammar-rts/sim/save.js', () => import('../../../examples/grammar-rts/sim/save.ts'))
import {AGES, BUILDINGS, type BuildingType} from '../../../examples/grammar-rts/sim/defs.js'
import {loadWorld, readSaveFile, SAVE_CODE_PREFIX, SAVE_VERSION, saveCode, saveCodeText, saveFileName, saveFileText, saveWorld} from '../../../examples/grammar-rts/sim/save.js'
import {World} from '../../../examples/grammar-rts/sim/world.js'

const make = () => new World({seed: 5, size: 96, players: [{name: 'Ash wick!', folk: 'meadow'}, {name: 'B', folk: 'fell', ai: 'normal'}]})
const stamp = (d: object) => { const o = JSON.parse(JSON.stringify(d)); delete o.savedAt; return o }

describe('a save as a file', () => {
    test('reads back to the same match, which plays on exactly as the original', () => {
        const w = make()
        w.run(90)
        const text = saveFileText(saveWorld(w))
        const r = readSaveFile(text)
        expect(r.ok).toBe(true)
        if (!r.ok) return
        expect(stamp(r.data)).toEqual(stamp(saveWorld(w)))
        const copy = loadWorld(r.data)
        w.run(120)
        copy.run(120)
        expect(stamp(saveWorld(copy))).toEqual(stamp(saveWorld(w)))
        expect(copy.time).toBeCloseTo(w.time)
    })
    test('its name: the player, the time; safe as a file name', () => {
        const w = make()
        w.run(75)
        expect(saveFileName(saveWorld(w))).toBe('gablecrown-Ash-wick-1m15s.json')
    })
    test('a file that is not a save, of another version, or damaged: refused, saying why', () => {
        const d = saveWorld(make())
        const why = (t: string) => { const r = readSaveFile(t); return r.ok ? 'ok' : r.why }
        expect(why('not json {')).toMatch(/not a Gablecrown save \(it is not JSON\)/)
        expect(why('[1, 2]')).toMatch(/not a Gablecrown save/)
        expect(why(JSON.stringify({kind: 'something-else', ...d}))).toMatch(/it says "something-else"/)
        expect(why(JSON.stringify({...d, v: SAVE_VERSION + 1}))).toMatch(/newer version.*save version 2; this game reads version 1/)
        expect(why(JSON.stringify({...d, v: 0}))).toMatch(/older version/)
        const {units, ...noUnits} = d
        void units
        expect(why(JSON.stringify(noUnits))).toMatch(/damaged or incomplete \(missing: units\)/)
        expect(why(JSON.stringify({...d, players: d.players.map(p => ({...p, explored: null}))}))).toMatch(/players do not read/)
        // a slot's plain data (no kind) still reads
        expect(why(JSON.stringify(d))).toBe('ok')
    })
})

describe('a save as a code (copy and paste, where a page cannot save a file)', () => {
    test('gzipped and base64: a fraction of the JSON, back to the same text, the same match', async() => {
        const w = make()
        w.run(240)
        const text = saveFileText(saveWorld(w))
        const code = await saveCode(text)
        expect(code.startsWith(SAVE_CODE_PREFIX)).toBe(true)
        expect(code.length).toBeLessThan(text.length / 3)
        expect(await saveCodeText(code)).toBe(text)
        // as pasted: wrapped lines, spaces round it
        expect(await saveCodeText('  ' + code.replace(/(.{76})/g, '$1\n') + '\n')).toBe(text)
        // the JSON pasted as it is
        expect(await saveCodeText(text)).toBe(text)
        const r = readSaveFile(await saveCodeText(code))
        expect(r.ok && stamp(saveWorld(loadWorld(r.data)))).toEqual(stamp(saveWorld(w)))
    })
    test('a code that is not one, or is cut short: refused in words', async() => {
        await expect(saveCodeText('hello')).rejects.toThrow(/not a Gablecrown save code/)
        const code = await saveCode(saveFileText(saveWorld(make())))
        await expect(saveCodeText(code.slice(0, code.length / 2))).rejects.toThrow(/damaged or cut short/)
        await expect(saveCodeText(SAVE_CODE_PREFIX + '%%%')).rejects.toThrow(/damaged/)
    })
})

describe('the way to the next age', () => {
    test('what is missing, in numbers and names; ready when it all stands; under way after', () => {
        const w = make()
        const p = w.players[0]
        p.res = {food: 120, wood: 500, stone: 0, ore: 0}
        let st = w.ageStatus(0)!
        expect(st.next).toBe(1)
        expect(st.short).toEqual([{res: 'food', need: 350, have: 120}])
        expect(st.have).toBe(0)
        expect(st.need).toBe(AGES[1].needs)
        const counting = (Object.keys(BUILDINGS) as BuildingType[]).filter(t => BUILDINGS[t].counts && BUILDINGS[t].age === 0)
        expect(st.missing).toEqual(counting)
        expect(st.ready).toBe(false)
        // two counting buildings standing and the food: ready
        const hall = [...w.buildings.values()].find(b => b.owner === 0 && b.type === 'hall')!
        let placed = 0
        for (const t of counting.slice(0, 2)) {
            for (let r = 6; r < 30 && placed < counting.indexOf(t) + 1; r++) for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) {
                if (placed >= counting.indexOf(t) + 1) break
                if (w.canPlace(0, t, hall.tx + dx, hall.tz + dz, 0, true).ok && w.placeBuilding(0, t, hall.tx + dx, hall.tz + dz, 0, true)) placed++
            }
        }
        expect(placed).toBe(2)
        p.res.food = 400
        st = w.ageStatus(0)!
        expect(st.have).toBe(2)
        expect(st.short).toEqual([])
        expect(st.missing.length).toBe(counting.length - 2)
        expect(st.ready).toBe(true)
        expect(st.hall).toBe(hall.id)
        w.command({c: 'research', p: 0, building: hall.id, tech: st.tech})
        w.run(5)
        st = w.ageStatus(0)!
        expect(st.queued).toBe(true)
        expect(st.ready).toBe(false)
        expect(st.progress).toBeGreaterThan(0)
        w.run(AGES[1].time + 2)
        expect(p.age).toBe(1)
        expect(w.ageStatus(0)!.next).toBe(2)
    })
    test('none past the last age', () => {
        const w = make()
        w.players[0].age = AGES.length - 1
        expect(w.ageStatus(0)).toBeNull()
    })
})

describe('a placement taken back', () => {
    test('a foundation cancelled before any work: all of its cost back; after some work, three quarters of the rest', () => {
        const w = make()
        const p = w.players[0]
        p.res = {food: 1000, wood: 1000, stone: 1000, ore: 1000}
        const hall = [...w.buildings.values()].find(b => b.owner === 0 && b.type === 'hall')!
        let spot: [number, number] | null = null
        for (let r = 7; r < 30 && !spot; r++) for (const [dx, dz] of [[r, 0], [-r, 0], [0, r], [0, -r]]) if (!spot && w.canPlace(0, 'granary', hall.tx + dx, hall.tz + dz).ok) spot = [hall.tx + dx, hall.tz + dz]
        expect(spot).not.toBeNull()
        const before = {...p.res}
        w.command({c: 'build', p: 0, ids: [], type: 'granary', tx: spot![0], tz: spot![1], rot: 0})
        w.run(0.2)
        const b = [...w.buildings.values()].find(x => x.owner === 0 && x.type === 'granary')!
        expect(p.res.wood).toBeLessThan(before.wood)
        w.command({c: 'cancel', p: 0, building: b.id, index: -1})
        w.run(0.2)
        expect(p.res).toEqual(before)
        // with work done: less back
        w.command({c: 'build', p: 0, ids: [], type: 'granary', tx: spot![0], tz: spot![1], rot: 0})
        w.run(0.2)
        const b2 = [...w.buildings.values()].find(x => x.owner === 0 && x.type === 'granary')!
        b2.progress = 0.5
        w.command({c: 'cancel', p: 0, building: b2.id, index: -1})
        w.run(0.2)
        expect(p.res.wood).toBeLessThan(before.wood)
        expect(p.res.wood).toBeGreaterThan(before.wood - w.costOf(0, 'granary').wood!)
    })
})
