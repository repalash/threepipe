import {expect} from 'vitest'
import {caldera} from '../../../examples/grammar-rts/play/maps/caldera.js'
import {checkLand, walk} from './land-checks.js'

checkLand('caldera', caldera, m => {
    const reached = walk(m, true)
    for (const s of m.starts) expect(reached(...s)).toBe(true)
    let high = 0, open = 0, cone = 0
    for (let i = 0; i < 72; i++) {
        const a = i * Math.PI / 36
        let crest = -Infinity
        for (let d = 70; d <= 145; d += 3) crest = Math.max(crest, m.height(d * Math.cos(a), d * Math.sin(a)))
        if (crest > 15) high++
        if (crest < 0) open++
    }
    expect(high).toBeGreaterThan(42)
    expect(open).toBeGreaterThan(1)
    for (let x = -45; x <= 45; x += 3) for (let z = -45; z <= 45; z += 3) {
        if (m.height(x, z) > 6 && !reached(x, z)) cone++
    }
    expect(cone).toBeGreaterThan(20)
    expect(m.height(0, 290)).toBeLessThan(0)
})
