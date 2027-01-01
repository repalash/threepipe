/** What stands between the houses (examples/grammar-rts/items/between.ts, things/garden.ts): where, for whom, what makes room, what the year does. */
import {describe, expect, test} from 'vitest'
import {ABOUT, BARE, between, type GardenLike, KINDS, SIZES} from '../../../examples/grammar-rts/items/between.js'
import {layout, type Piece, planned, type PlotLike} from '../../../examples/grammar-rts/items/plot.js'
import {Gardens} from '../../../examples/grammar-rts/items/gardens.js'
import {homeTable, lookOf, lotOf, PLOT, pulled} from '../../../examples/grammar-rts/items/own-home.js'
import {plotLike} from '../../../examples/grammar-rts/items/preview.js'
import {Table} from '../../../examples/grammar-rts/items/table.js'
import data from '../../../examples/grammar-rts/items/items.json'
import {gardenAt} from '../../../examples/grammar-rts/motion/year.js'
import {GARDEN, GARDEN_LOOKS, gardenThing} from '../../../examples/grammar-rts/things/garden.js'
import {Things} from '../../../examples/grammar-rts/things/things.js'
import * as engine from '../../../generators/src/lib/grammar/index.js'

const attrs = {HouseW: 8.2, HouseD: 5.9, Front: 1.3, PathW: 1.12, FenceOn: 1, Gates: 1, FlagOn: 0, Beds: 1, Work: 1, Green: 0.75, Farm: 1, Square: 0}
const garden: GardenLike = {full: 0.55, kind: 'as-it-comes', wealth: 0.43, age: 105, house: [7.2, 4.9, 6.9]}
const plot = (seed: number, more: Partial<GardenLike> = {}, wide = 16, deep = 16, own: Record<string, number> = {}): PlotLike => ({wide, deep, seed, attrs: {...attrs, ...own}, garden: {...garden, ...more}})
const plan = (...a: Parameters<typeof plot>) => planned(engine as never, plot(...a))
const mine = (p: Piece[]) => p.filter(q => q.name in SIZES), names = (p: Piece[]) => mine(p).map(q => q.name)
type Box = [x: number, z: number, wide: number, deep: number]
const meet = (a: Box, b: Box, less = 0.03) => Math.abs(a[0] - b[0]) < (a[2] + b[2]) / 2 - less && Math.abs(a[1] - b[1]) < (a[3] + b[3]) / 2 - less, box = (p: Piece): Box => [p.x, p.z, p.wide, p.deep]
const SEEDS = Array.from({length: 40}, (_, k) => k + 1)

describe('between the houses', () => {
    test('nothing stands in the house, in a bed, on the path, in the door or the gate, in another thing or through the fence', () => {
        for (const kind of KINDS) for (const seed of SEEDS) for (const [wide, deep] of [[16, 16], [11, 10], [22, 19], [46, 38]]) {
            const all = plan(seed, {kind, full: 1}, wide, deep), at = `${kind} ${seed} ${wide} x ${deep}`, house = all.find(p => p.name === 'House')!, here = mine(all).filter(p => !['nest', 'arch'].includes(p.name)), fence = deep / 2 - 0.3
            const shut: [string, Box][] = [['the house', [house.x, house.z, 7.2, 4.9]], ['the door', [house.x, house.z - 2.45 - 0.9, 1.6, 1.8]], ['the gate', [0, -deep / 2, 1.7, 2]]]
            for (const p of all) if (p.name === 'Path') shut.push(['the path', box(p)]); else if (p.name === 'Bed') shut.push(['a bed', [p.x, p.z, p.deep > p.wide ? 1.9 : 3.2, p.deep > p.wide ? 3.2 : 1.9]]); else if (p.name === 'Barn' || p.name === 'Corn') shut.push([p.name, box(p)])
            for (const p of here) {
                for (const [what, b] of shut) expect(meet(box(p), b), `${p.id} in ${what}: ${at}`).toBe(false)
                // (wholly behind the fence, or wholly before it)
                expect(Math.abs(p.x) + p.wide / 2, `${p.id} ${at}`).toBeLessThan(wide / 2)
                expect(p.z + p.deep / 2).toBeLessThan(deep / 2)
                expect(p.z - p.deep / 2 > -fence - 0.1 || p.z + p.deep / 2 < -deep / 2 + 0.3, `${p.id} through the fence: ${at}`).toBe(true)
            }
            for (let a = 0; a < here.length; a++) for (let b = a + 1; b < here.length; b++) expect(meet(box(here[a]), box(here[b])), `${here[a].id} in ${here[b].id}: ${at}`).toBe(false)
        }
    })
    test('the plot of an old game keeps all the grammar gave it, piece by piece, whatever grows between', () => {
        for (const seed of SEEDS) for (const [w, d] of [[16, 16], [46, 38]]) {
            const was = layout(engine as never, w, d, seed, attrs), now = plan(seed, {}, w, d).filter(p => !(p.name in SIZES))
            expect(now.map(({name, x, z, wide, deep}) => ({name, x, z, wide, deep}))).toEqual(was)
        }
    })
    test('no two are alike, and none is empty; some place is left for the eye', () => {
        const all = SEEDS.map(s => plan(s)), say = all.map(p => mine(p).map(q => q.id + q.look).join())
        expect(new Set(say).size).toBe(SEEDS.length)
        for (const p of all) {
            expect(mine(p).length).toBeGreaterThan(4)
            expect(mine(p).filter(q => q.name !== 'nest').reduce((s, q) => s + q.wide * q.deep, 0)).toBeLessThan((16 * 16 - 7.7 * 5.4) * 0.34)
        }
        expect(new Set(all.flatMap(names)).size).toBeGreaterThan(20)
    })
    test('how full it is, and what it is for; the same numbers, the same garden', () => {
        const many = (full: number) => SEEDS.reduce((s, k) => s + mine(plan(k, {full})).length, 0) / SEEDS.length, steps = [0, 0.25, 0.5, 0.75, 1].map(many)
        expect(steps[0]).toBe(0)
        for (let k = 1; k < steps.length; k++) expect(steps[k], steps.join()).toBeGreaterThan(steps[k - 1] + 1)
        const count = (kind: GardenLike['kind'], what: string[]) => SEEDS.reduce((s, k) => s + names(plan(k, {kind})).filter(n => what.includes(n)).length, 0)
        for (const [kind, what] of [['kitchen', ['rows', 'beans', 'pumpkins']], ['flowers', ['border', 'arch', 'climber', 'table']], ['orchard', ['fruit', 'ladder', 'hives']], ['work', ['logs', 'chop', 'cart', 'tools']]] as const) for (const other of ['kitchen', 'flowers', 'orchard', 'work'] as const) if (other !== kind) expect(count(kind, [...what]), `${kind} over ${other}`).toBeGreaterThan(count(other, [...what]))
        expect(plan(5)).toEqual(planned(engine as never, JSON.parse(JSON.stringify(plot(5))) as PlotLike))
    })
    test('it says who lives there: the rich have flowers and a table, the poor wood and hens', () => {
        const count = (wealth: number, what: string[]) => SEEDS.reduce((s, k) => s + names(plan(k, {wealth})).filter(n => what.includes(n)).length, 0)
        expect(count(1, ['arch', 'table', 'border'])).toBeGreaterThan(count(0, ['arch', 'table', 'border']) * 1.7)
        expect(count(0, ['coop', 'chop', 'logs', 'cart'])).toBeGreaterThan(count(1, ['coop', 'chop', 'logs', 'cart']) * 1.4)
        // (and an old garden has larger trees)
        const tree = (age: number) => { const l = SEEDS.flatMap(k => plan(k, {kind: 'orchard', age}).filter(p => p.name === 'fruit').map(p => p.size!)); return l.reduce((a, b) => a + b, 0) / l.length }
        expect(tree(300)).toBeGreaterThan(tree(0) + 0.2)
    })
    test('what is taken away is gone, its place stays free, and nothing else moves; the grammar\'s pieces too', () => {
        const all = plan(7), one = mine(all)[2], less = plan(7, {not: [one.id!, 'Bench 0', 'House 0']})
        expect(less).toEqual(all.filter(p => p.id !== one.id && p.id !== 'Bench 0'))
        expect(all.some(p => p.id === 'Bench 0')).toBe(true)
        expect(less.some(p => p.name === 'House')).toBe(true)
        expect(new Set(all.map(p => p.id)).size).toBe(all.length)
    })
    test('a pull moves what is there along: a step wider changes few of its things', () => {
        let same = 0, of = 0
        for (const seed of SEEDS) for (let w = 16; w < 20; w += 0.5) { const a = mine(plan(seed, {}, w)), b = new Map(mine(plan(seed, {}, w + 0.5)).map(p => [p.id, p])); of += a.length; same += a.filter(p => { const q = b.get(p.id); return q && Math.hypot(q.x - p.x, q.z - p.z) < 1 }).length }
        expect(same / of).toBeGreaterThan(0.82)
    })
    test('a hedge stands where the fence was, as long, open at the gate', () => {
        const fence = plan(3).filter(p => p.name === 'Fence'), hedge = plan(3, {hedge: true}).filter(p => p.name === 'hedge'), long = (l: Piece[]) => l.reduce((s, p) => s + Math.max(p.wide, p.deep), 0)
        expect(plan(3, {hedge: true}).some(p => p.name === 'Fence')).toBe(false)
        expect(long(hedge)).toBeCloseTo(long(fence), 4)
        expect(hedge.every(p => p.z > -7.5 || Math.abs(p.x) - p.wide / 2 > 0.8)).toBe(true)
    })
    test('without a house, or with an empty garden, there is nothing', () => {
        expect(between([], 16, 16, 1, garden)).toEqual([])
        expect(mine(plan(1, {full: 0}))).toEqual([])
    })
})

describe('what makes room', () => {
    const land = {height: () => 0, water: () => null, paved: () => false, stones: () => 0}, things = () => new Things({height: () => 0, water: () => null})
    test('a well that is put into a bed has the bed step aside, and it comes back; a road before the fence clears the verge', () => {
        const all = things(), g = new Gardens(all, land, () => []), pieces = SEEDS.map(k => plan(k, {kind: 'kitchen', full: 1})).find(p => p.some(q => q.name === 'rows'))!, rows = pieces.find(p => p.name === 'rows')!, at = {x: 100, z: 50, rot: 1}
        expect(g.aside(pieces, at, [])).toEqual([])
        // (turned a quarter: the land's place of it)
        const well = all.put({item: 'well', x: 100 - rows.z, z: 50 + rows.x, turn: 0, seed: 1}), gone = g.aside(pieces, at, [])
        expect(gone).toContain(rows.id)
        expect(gone.length).toBeLessThan(5)
        all.take(well.id)
        expect(g.aside(pieces, at, [])).toEqual([])
        const verge = pieces.filter(p => p.name in SIZES && p.z < -7.9).map(p => p.id)
        expect(verge.length).toBeGreaterThan(1)
        expect(new Gardens(all, {...land, paved: (x, z) => Math.hypot(x, z) > 7.9}, () => []).aside(pieces, {x: 0, z: 0, rot: 0}, [])).toEqual(verge)
        expect(new Gardens(all, {...land, height: (_x, z) => z < -7.9 ? -2 : 0}, () => []).aside(pieces, {x: 0, z: 0, rot: 0}, [])).toEqual(verge)
    })
    test('somebody who was put beside a bed hoes it; one who walks, or is there for something else, does not', () => {
        const g = new Gardens(things(), land, () => []), pieces = plan(4), bed = pieces.find(p => p.name === 'Bed')!, one = {doing: 'stand', kind: 'villager', why: 'garden-rule.6', x: 100 + bed.x, z: 50 + bed.z - 1.5}
        g.set([{id: 'a', at: {x: 100, z: 50, rot: 0}, pieces}])
        expect(g.busy(one as never)?.work).toBe('hoe')
        expect(g.busy({...one, doing: 'walk'} as never)).toBe(null)
        expect(g.busy({...one, why: 'wandering-rule.1'} as never)).toBe(null)
        expect(g.busy({...one, x: 200} as never)).toBe(null)
    })
    test('hens keep to their yard and out of what stands in it, run from whoever comes, and go in at night', () => {
        const pieces = SEEDS.map(s => plan(s, {kind: 'work', full: 1})).find(p => p.some(q => q.name === 'coop'))!, g = new Gardens(things(), land, () => []), eye = {x: 0, z: 0, far: 40}
        g.set([{id: 'a', at: {x: 0, z: 0, rot: 0}, pieces}])
        const hens = () => { const m = g.hens.root.children[0] as any, out: [number, number][] = []; for (let k = 0; k < m.count; k++) out.push([m.instanceMatrix.array[k * 16 + 12], m.instanceMatrix.array[k * 16 + 14]]); return out }
        const house = pieces.find(p => p.name === 'House')!
        for (let t = 0; t < 60; t += 0.05) { g.hens.step(0.05, t, eye, [], false, () => 0); for (const [x, z] of hens()) { expect(Math.abs(x)).toBeLessThan(8); expect(Math.abs(z)).toBeLessThan(8); expect(Math.abs(x - house.x) > 3.4 || Math.abs(z - house.z) > 2.3).toBe(true) } }
        expect(hens().length).toBeGreaterThan(2)
        const [a, b] = hens()[0], before = Math.hypot(...hens()[0].map((v, k) => v - [a + 0.5, b][k]) as [number, number])
        for (let t = 60; t < 61; t += 0.05) g.hens.step(0.05, t, eye, [{x: a + 0.5, z: b, r: 2}], false, () => 0)
        expect(Math.hypot(hens()[0][0] - a - 0.5, hens()[0][1] - b)).toBeGreaterThan(before + 0.4)
        for (let t = 61; t < 90; t += 0.05) g.hens.step(0.05, t, eye, [], true, () => 0)
        expect(hens()).toEqual([])
        // (from afar there are none)
        g.hens.step(0.05, 91, {x: 400, z: 0, far: 40}, [], false, () => 0)
        expect(hens()).toEqual([])
    })
})

describe('a home one has shaped', () => {
    const table = new Table(data as never)
    test('what was taken out of its garden stays out as it is pulled, and comes back with another kind of garden; its own pieces do not', () => {
        const look = {Home: 1, seed: 7, 'not.line': 1, 'not.Bench 0': 1}, own = homeTable(table, look)
        expect(own.not).toEqual(['Bench 0', 'line'])
        expect(table.not).toBe(undefined)
        expect(lookOf(table, own)).toEqual(look)
        expect(plotLike(own, PLOT).garden!.not).toEqual(['Bench 0', 'line'])
        pulled(own, lotOf(own), PLOT, 'full', 0.9)
        expect(lookOf(table, own)).toEqual({...look, full: 0.9})
        pulled(own, lotOf(own), PLOT, 'garden', 'flowers')
        expect(lookOf(table, own)).toEqual({Home: 1, seed: 7, full: 0.9, garden: KINDS.indexOf('flowers'), 'not.Bench 0': 1})
    })
    test('a home of an old game, which knows nothing of gardens, has one as the table says, and a fence as it had', () => {
        const l = plotLike(homeTable(table, {Home: 1, seed: 12, wide: 20}), PLOT)
        expect(l.garden).toMatchObject({full: table.number(PLOT, 'full'), kind: 'as-it-comes'})
        expect(l.garden).not.toHaveProperty('hedge')
        expect(l.attrs.FenceOn).toBe(1)
    })
})

describe('what it is made of', () => {
    test('each thing is as wide, deep and high as the rules think it is, on the ground, of two materials at the most, and plain from half way out', () => {
        expect(Object.keys(SIZES).filter(k => k !== 'fruit').sort()).toEqual(Object.keys(GARDEN).filter(k => k !== 'bed').sort())
        expect([...BARE].sort()).toEqual(Object.keys(GARDEN).filter(k => GARDEN[k].bare).sort())
        for (const k of Object.keys(ABOUT)) expect(SIZES, k).toHaveProperty([k])
        const materials = new Set()
        for (const [sort, {size}] of Object.entries(GARDEN)) for (let look = 0; look < GARDEN_LOOKS; look++) {
            if (sort !== 'bed') expect(size.slice(0, 2), sort).toEqual(SIZES[sort])
            const parts = gardenThing(sort, look)
            expect(parts.length, sort).toBeLessThan(3)
            expect(gardenThing(sort, look)).toBe(parts)
            let near = 0, far = 0
            for (const {geometry: g, material} of parts) {
                materials.add(material)
                expect(g.userData.many).toBe(true)
                near += g.attributes.position.count / 3
                far += g.userData.far.attributes.position.count / 3
                const p = g.attributes.position
                for (let i = 0; i < p.count; i++) {
                    expect(Number.isFinite(p.getX(i) + p.getY(i) + p.getZ(i)), sort).toBe(true)
                    // (leaves hang over)
                    expect(Math.abs(p.getX(i)), sort + ' is wide').toBeLessThan(size[0] / 2 + 0.4)
                    expect(Math.abs(p.getZ(i)), sort + ' is deep').toBeLessThan(size[1] / 2 + 0.4)
                    expect(p.getY(i), sort + ' is high').toBeLessThan(size[2] + 0.45)
                }
            }
            expect(near, sort).toBeLessThan(5400)
            expect(far, sort).toBeLessThan(near * 0.75)
        }
        expect(materials.size).toBe(2)
    }, 30_000)
    test('the year: bare in winter, flowers in summer, fruit ripe in autumn, and no leap from one year to the next', () => {
        expect(gardenAt(3.2).greens).toBe(0)
        expect([gardenAt(1.6).greens, gardenAt(1.6).flowers]).toEqual([1, 1])
        expect(gardenAt(0.5).fruit + gardenAt(3.2).fruit).toBe(0)
        expect(gardenAt(2.3).fruit).toBe(1)
        for (let s = 0; s < 4; s += 0.01) { const a = gardenAt(s), b = gardenAt(s + 0.01); for (const k of ['greens', 'flowers', 'fruit'] as const) { expect(Math.abs(a[k] - b[k])).toBeLessThan(0.05); expect(a[k]).toBeGreaterThanOrEqual(0); expect(a[k]).toBeLessThanOrEqual(1.0001) } }
    })
})
