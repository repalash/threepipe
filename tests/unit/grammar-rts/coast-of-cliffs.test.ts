import {expect} from 'vitest'
import {cliffs} from '../../../examples/grammar-rts/play/maps/cliffs.js'
import {checkLand} from './land-checks.js'

checkLand('cliffs', cliffs, m => {
    let bays = 0, water = false, faces = 0, high = 0
    for (let x = -299; x < 300; x += 2) {
        const wet = m.height(x, 75) < 0
        if (wet && !water) bays++
        water = wet
        for (let z = -200; z < 230; z += 4) {
            if (m.steep(x, z) && m.big!.cover(x, z) === 1) faces++
        }
        // How often the open sea meets a high face within twenty metres.
        for (let z = 250; z >= 0; z -= 2) {
            if (m.height(x, z) < 0 && m.height(x, z - 20) > 15) { high++; break }
        }
        expect(m.height(x, 290)).toBeLessThan(0)
    }
    expect(bays).toBeGreaterThanOrEqual(4)
    expect(high).toBeGreaterThan(75)
    expect(faces).toBeGreaterThan(1000)
    for (const s of m.starts) expect(m.height(...s)).toBeGreaterThan(11)
})
