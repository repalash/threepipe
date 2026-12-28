import {expect} from 'vitest'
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
