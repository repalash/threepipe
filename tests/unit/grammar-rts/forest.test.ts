import {describe, expect, it} from 'vitest'
import {BoxGeometry, Mesh, Object3D, PhysicalMaterial} from 'threepipe'
import {forest, type Kind, ROOM} from '../../../examples/grammar-rts/items/forest.js'
import {lookOfSpecies} from '../../../examples/grammar-rts/items/species.js'

const kinds: Kind[] = [{id: 'willow', wet: 0.9, high: 0.1, small: false}, {id: 'oak', wet: 0.5, high: 0.4, small: false}, {id: 'pine', wet: 0.1, high: 0.8, small: false}, {id: 'thorn', wet: 0.5, high: 0.4, small: true}]
const places = Array.from({length: 900}, (_, k) => ({x: k % 30 * 2.1 + 0.3 * Math.sin(k * 7), z: Math.floor(k / 30) * 2.1 + 0.3 * Math.cos(k * 5)}))
describe('gablecrown: a wood', () => {
    it('is the same each time, each kind on the ground it likes', () => {
        const ground = (x: number) => ({wet: 1 - x / 63, high: x / 63}), all = forest(places, kinds, ground)
        expect(forest(places, kinds, ground)).toEqual(all)
        const mean = (id: string) => { const l = places.filter((_, k) => all[k].kind === id); return l.reduce((s, p) => s + p.x, 0) / l.length }
        expect(mean('willow')).toBeLessThan(mean('oak'))
        expect(mean('oak')).toBeLessThan(mean('pine'))
    })
    it('gives the big ones room, and has young and small ones between them', () => {
        const all = forest(places, kinds, () => ({wet: 0.5, high: 0.4})), big = places.filter((_, k) => all[k].kind !== 'thorn' && all[k].size > 0.8)
        for (const a of big) for (const b of big) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(ROOM)
        expect(big.length).toBeGreaterThan(60)
        expect(all.filter(s => s.kind === 'thorn').length).toBeGreaterThan(100)
        expect(all.filter(s => s.kind !== 'thorn' && s.size < 0.62).length).toBeGreaterThan(100)
    })
    it('one species is made as high as it should be, its foot on the ground, lighter from far', () => {
        const o = new Object3D(), bark = new PhysicalMaterial(), leaf = new PhysicalMaterial(), trunk = new Mesh(new BoxGeometry(0.4, 6, 0.4).translate(3, 4, 0), bark)
        bark.name = 'bark'
        leaf.name = 'leaf'
        o.add(trunk, ...Array.from({length: 60}, (_, k) => new Mesh(new BoxGeometry(0.3, 0.02, 0.3).translate(3 + Math.sin(k) * 2, 6 + k % 7 * 0.4, Math.cos(k * 3) * 2), leaf)))
        const l = lookOfSpecies(o, {url: '', height: 10, bark: '#886644', green: '#669933'}), p = l.levels[0].flatMap(q => [...q.geometry.attributes.position.array].filter((_, i) => i % 3 === 1))
        expect(Math.min(...p)).toBeCloseTo(0, 1)
        expect(Math.max(...p)).toBeGreaterThan(9)
        expect(l.triangles[0]).toBeGreaterThan(l.triangles[1])
        expect(l.triangles[1]).toBeGreaterThan(l.triangles[2])
        // (from very far only its crown, no trunk)
        expect(l.triangles[2]).toBeGreaterThan(l.triangles[3])
        expect(l.levels[3]).toHaveLength(60)
        const t = l.levels[0][0].geometry.attributes.position.array
        expect(Math.abs(t[0])).toBeLessThan(0.6)
    })
})
