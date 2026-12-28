import {expect} from 'vitest'
import {islands} from '../../../examples/grammar-rts/play/maps/islands.js'
import {Ground} from '../../../examples/grammar-rts/sim/map.js'
import {checkLand, walk} from './land-checks.js'

checkLand('islands', islands, m => {
    expect(m.big!.ground(0, 0)).toBe(Ground.Water)
    for (const start of m.starts) {
        const dry = walk({...m, starts: [start]}, true)
        expect(m.starts.filter(s => dry(...s))).toHaveLength(1)
    }
    let sand = 0
    for (let z = -299; z < 300; z += 2) for (let x = -299; x < 300; x += 2) {
        if (m.big!.ground(x, z) === Ground.Ford && m.height(x, z) < 0 && m.big!.cover(x, z) === 2) sand++
    }
    expect(sand).toBeGreaterThan(800)
})
