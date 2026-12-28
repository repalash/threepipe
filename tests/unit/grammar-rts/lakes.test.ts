import {expect} from 'vitest'
import {lakes} from '../../../examples/grammar-rts/play/maps/lakes.js'
import {checkLand} from './land-checks.js'

checkLand('lakes', lakes, m => {
    const wet = new Set<number>()
    let firs = 0, rock = 0, lakesFound = 0
    for (let x = -300; x <= 300; x += 4) for (let z = -300; z <= 300; z += 4) {
        if (m.height(x, z) < 0) {
            expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThan(300)
            wet.add(x * 1024 + z)
        }
        if (m.big!.kind(x, z) === 'desert') throw new Error('Dunes on glacial ground')
        if (m.big!.kind(x, z) === 'taiga') firs++
        if (m.big!.cover(x, z) === 1) rock++
    }
    for (const k of wet) {
        const todo = [k]
        let area = 0
        while (todo.length) {
            const p = todo.pop()!
            if (!wet.delete(p)) continue
            area += 16
            todo.push(p - 4, p + 4, p - 4096, p + 4096)
        }
        if (area > 300) lakesFound++
    }
    expect(lakesFound).toBeGreaterThanOrEqual(14)
    expect(firs).toBeGreaterThan(4000)
    expect(rock).toBeGreaterThan(400)
})
