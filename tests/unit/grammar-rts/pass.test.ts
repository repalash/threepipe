import {expect} from 'vitest'
import {along, river} from '../../../examples/grammar-rts/play/big.js'
import {pass} from '../../../examples/grammar-rts/play/maps/pass.js'
import {Ground} from '../../../examples/grammar-rts/sim/map.js'
import {checkLand, walk} from './land-checks.js'

checkLand('pass', pass, m => {
    const {at, wide} = m.big!.trail!, reached = walk(m, true)
    const path = river(at, [wide, wide])
    expect(m.given.every(g => !along(path, g.x, g.z, wide / 2 + 2))).toBe(true)
    for (let i = 0; i < at.length; i += 2) {
        const x = at[i], z = at[i + 1]
        expect(reached(x, z)).toBe(true)
        for (const dz of [-2, 0, 2]) expect(m.big!.ground(x, z + dz)).toBe(Ground.Meadow)
    }
    for (const sign of [-1, 1]) {
        let summit = 0
        for (let z = 80; z < 290; z += 4) for (let x = -48; x <= 48; x += 4) summit = Math.max(summit, m.height(x, z * sign))
        expect(summit).toBeGreaterThan(40)
    }
    // Even the lowest crossing is high above both valley floors.
    for (let z = -299; z < 300; z += 2) expect(m.height(0, z)).toBeGreaterThan(18)
    for (const start of m.starts) expect(m.height(...start)).toBeLessThan(9)
})
