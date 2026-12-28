import {expect, test} from 'vitest'
import {Land} from '../../../examples/grammar-rts/field/land.js'
import {GroundState} from '../../../examples/grammar-rts/field/state.js'
import {carve, riverCourse} from '../../../examples/grammar-rts/field/stream.js'
import {delta} from '../../../examples/grammar-rts/play/maps/delta.js'
import {checkLand} from './land-checks.js'

checkLand('delta', delta, m => {
    const {rivers, cover} = m.big!
    expect(rivers).toHaveLength(5)
    for (const {at, fords} of rivers) {
        expect(fords.length).toBeGreaterThan(3)
        expect(m.height(at[0], at[1])).toBeGreaterThan(0)
        expect(m.height(at.at(-2)!, at.at(-1)!)).toBeLessThan(0)
    }
    let sand = 0
    for (let x = -296; x < 300; x += 4) for (let z = 64; z < 280; z += 4) {
        if (m.height(x, z) >= 0 && cover(x, z) === 2) sand++
    }
    expect(sand * 16).toBeGreaterThan(12000)
})

test('the tidal forks share the parent bed, with no bank across the water', () => {
    const m = delta({kind: 'delta', seed: 7, size: 600, towns: 4}), [main, ...arms] = m.big!.rivers
    for (const arm of arms) {
        const [x, z] = arm.at
        const l = new Land({shape: 'square', edge: 'smooth', size: 80, cell: 2, step: 1, bank: 1.2, upright: 0.3, rolling: 0, hill: 0, terrace: 0, hollow: 0, sand: 0})
        const state = new GroundState(l)
        for (let i = 0; i < l.side * l.side; i++) l.samples[i * 2] = m.height(x + i % l.side / Land.FINE - 40, z + Math.floor(i / l.side) / Land.FINE - 40)
        const courses = [main, ...arms.filter(r => r.at[1] === z)].map(r => {
            const at = r.at.map((v, i) => v - (i % 2 ? z : x))
            const c = riverCourse({...r, at}, (a, b) => m.height(x + a, z + b))!
            expect(c.points.every(p => p.level === 0)).toBe(true)
            carve(c, state, [])
            return c
        })
        for (const c of courses) for (const p of c.points) {
            if (Math.abs(p.x) < 33 && Math.abs(p.z) < 33) expect(l.height(p.x, p.z)).toBeLessThan(0)
        }
    }
    expect(m.given.filter(g => g.kind === 'tree' && g.z > 60).length).toBeLessThan(350)
}, 30_000)
