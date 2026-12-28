import {expect} from 'vitest'
import {canyon} from '../../../examples/grammar-rts/play/maps/canyon.js'
import {checkLand} from './land-checks.js'

checkLand('canyon', canyon, m => {
    const {rivers, kind, cover} = m.big!
    expect(rivers).toHaveLength(1)
    const [r] = rivers
    expect(r.long).toBeGreaterThan(600)
    expect(r.fords.length).toBeGreaterThan(8)
    expect(m.big!.snowLine).toBe(0)
    expect(m.given.some(g => g.kind === 'berry' && kind(g.x, g.z) === 'steppe')).toBe(true)
    let walls = 0, desert = 0, tops = 0, sandOnTop = 0, dryGrass = 0
    for (let z = -290; z < 300; z += 10) for (let x = -290; x < 300; x += 10) {
        if (m.height(x, z) > 21) {
            tops++
            if (cover(x, z) === 2) sandOnTop++
        }
        if (kind(x, z) === 'steppe') dryGrass++
        if (kind(x, z) === 'desert') desert++
        if (cover(x, z) === 1) walls++
    }
    expect(desert).toBeGreaterThan(1100)
    expect(walls).toBeGreaterThan(400)
    expect(tops).toBeGreaterThan(120)
    expect(sandOnTop).toBe(0)
    expect(dryGrass).toBeGreaterThan(100)
    // Sections from the river, ignoring isolated mesas beyond the valley.
    let cuts = 0
    for (let i = 0; i < r.at.length; i += 2) {
        const x = r.at[i], z = r.at[i + 1], floor = m.height(x, z)
        let rise = 0
        for (let d = -160; d <= 160; d += 4) rise = Math.max(rise, m.height(x + d, z) - floor)
        if (rise >= 15 && rise <= 25) cuts++
    }
    expect(cuts).toBeGreaterThan(20)
    for (let i = 0; i < r.at.length; i += 4) expect(cover(r.at[i], r.at[i + 1])).toBe(0)
})
