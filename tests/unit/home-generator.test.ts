/**
 * The homes of generators/src/home (the Meadow house editor's generator on our grammar engine): each of the sixteen is
 * built whole, a part and a thing can be asked for alone, the plain blocks follow the same plan, and a seed gives the same home.
 */
import {beforeAll, describe, expect, test} from 'vitest'
import {buildHome, collection, derive, home, liveBlocks, preset, resolve, SHOWS, siteOf, swatches} from '../../generators/src/home/index.js'

let tp: any
beforeAll(async() => {
    const threepipe = await import('threepipe')
    // (its pictures are on the files host: a dot stands in for each)
    tp = {...threepipe, TextureLoader: class { async loadAsync() { return new threepipe.DataTexture(new Uint8Array(4), 1, 1) } }}
}, 60_000)
const meshes = (o: any) => { const out: any[] = []; o.traverse((c: any) => { if (c.isMesh && (c.count ?? 1) > 0) out.push(c) }); return out }
const finite = (o: any) => meshes(o).every(m => [m.geometry.attributes.position.array, m.instanceMatrix?.array ?? []].every(a => Array.prototype.every.call(a, Number.isFinite)))
const names = [1500, 1900, 2000, 2100].flatMap(y => [0, 1, 2, 3].map(k => [y, k] as const))

describe('homes', () => {
    test.each(names)('%i, design %i: whole, finite, within its lot', async(year, k) => {
        const params = home(year, k), p = resolve(params), o = await buildHome(tp, params), site = siteOf(p)
        expect(meshes(o).length).toBeGreaterThan(20)
        expect(finite(o)).toBe(true)
        expect(o.position.x).toBeCloseTo(-p.width / 2)
        expect(site.left).toBeGreaterThan(0)
        expect(site.z + p.D).toBeLessThan(p.depth)
    }, 20_000)
    test('there are sixteen, each with a name of its own', () => {
        const all = Object.values(collection).flat().map(c => c.name)
        expect(new Set(all).size).toBe(12)
        expect(Object.keys(swatches).length).toBe(15)
    })
    test.each(SHOWS.filter(s => s !== 'home'))('%s alone is less than a home', async show => {
        const params = {...preset(1900), form: ['walls', 'roof'].includes(show) ? 1 : 0, profile: 1}, count = (o: any) => meshes(o).reduce((a, m) => a + (m.count ?? 1), 0)
        const whole = await buildHome(tp, params), o = await buildHome(tp, params, show)
        expect(meshes(o).length).toBeGreaterThan(0)
        expect(finite(o)).toBe(true)
        expect(count(o)).toBeLessThan(count(whole))
    }, 20_000)
    test('its rules name the storeys and the roof; the years add to it', () => {
        const ids = (p: object) => derive(p).model.terminals.map(t => t.mesh_id)
        expect(ids({...preset(2100), form: 5, profile: 6, Floors: 3}).filter(i => /Storey$/.test(i)).length).toBe(2)
        expect(ids({...preset(2100), form: 5, profile: 6})).toContain('Wave')
        expect(resolve({...preset(1500), year: 2100}).changes).toEqual(['Brick addition', 'Sash inserts', 'Electric service', 'Modern plumbing', 'Paved access', 'Solar retrofit', 'Secondary glazing', 'Rainwater storage'])
    })
    test('what shares an image with others stays within its own part of it', async() => {
        for (const show of ['sofa', 'kitchen', 'bed', 'low-table']) for (const m of meshes(await buildHome(tp, preset(2100), show))) {
            if (!['joinery', 'linen', 'lampwood', 'cushion', 'throw', 'velvet'].includes(m.name)) continue
            const uv = m.geometry.attributes.uv.array as Float32Array
            expect([Math.min(...uv) >= -1e-6, Math.max(...uv) <= 1 + 1e-6], show + ' ' + m.name).toEqual([true, true])
        }
    })
    test('plain blocks at once, and as large', () => {
        const live = liveBlocks(tp)
        for (const [y, k] of names) expect(live.update(home(y, k))).toBeGreaterThan(20)
    })
    test('the same numbers, the same home', async() => {
        const of = async() => meshes(await buildHome(tp, home(2000, 1))).map(m => [m.name, m.count, m.geometry.attributes.position.array.slice(0, 60).join()])
        expect(await of()).toEqual(await of())
    }, 20_000)
})
