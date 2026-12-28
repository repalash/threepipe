import {expect} from 'vitest'
import {canyon} from '../../../examples/grammar-rts/play/maps/canyon.js'
import {checkLand} from './land-checks.js'

checkLand('canyon', canyon, m => {
    const {rivers, kind, cover} = m.big!
    expect(rivers).toHaveLength(1)
    const [r] = rivers
    expect(r.long).toBeGreaterThan(600)
    expect(r.fords.length).toBeGreaterThan(8)
    let walls = 0, desert = 0
    for (let z = -290; z < 300; z += 10) for (let x = -290; x < 300; x += 10) {
        if (kind(x, z) === 'desert') desert++
        if (cover(x, z) === 1) walls++
    }
    expect(desert).toBeGreaterThan(1100)
    expect(walls).toBeGreaterThan(120)
    for (let i = 0; i < r.at.length; i += 4) expect(cover(r.at[i], r.at[i + 1])).toBe(0)
})
