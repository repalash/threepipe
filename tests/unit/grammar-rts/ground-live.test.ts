import {describe, expect, it} from 'vitest'
import {type Mesh, PhysicalMaterial} from 'threepipe'
import {GroundMesh} from '../../../examples/grammar-rts/field/ground.js'
import {Land} from '../../../examples/grammar-rts/field/land.js'

describe('the ground under a hand', () => {
    it('changed where it is, it is the same as made anew: its hem too', () => {
        const side = 257, like = {size: 64}, land = {side, like, samples: new Float32Array(side * side * 2), sand: new Float32Array(side * side), height: () => 0} as unknown as Land, half = 32
        const g = new GroundMesh(land, new PhysicalMaterial()), no = {properties: {get: () => ({})}} as any, pieces = () => g.root.children.filter(c => /,/.test(c.name)).sort((a, b) => a.name < b.name ? -1 : 1) as Mesh[]
        // (the first touch makes a piece fine, the next ones change it)
        g.update([90, 90, 170, 170], true, no)
        for (let j = 90; j <= 170; j++) for (let i = 90; i <= 170; i++) land.samples[(j * side + i) * 2] = -6 * Math.exp(-((i - 130) ** 2 + (j - 128) ** 2) / 300)
        g.update([90, 90, 170, 170], true, no)
        const live = pieces().map(m => Array.from(m.geometry.attributes.position.array as Float32Array)), high = Math.max(...live.flat().filter((_, k) => k % 3 === 1))
        expect(high).toBeLessThan(0.01)
        const anew = new GroundMesh(land, new PhysicalMaterial()), step = Land.FINE
        // each corner lies on the land, and each of the hem right under it
        for (const p of live) for (let k = 0; k < p.length; k += 3) { const i = Math.round((p[k] + half) * step), j = Math.round((p[k + 2] + half) * step), y = land.samples[(j * side + i) * 2]; expect(p[k + 1]).toBeLessThanOrEqual(y + 1e-4); expect(p[k + 1]).toBeGreaterThan(y - 0.5) }
        expect(pieces().length).toBe(anew.root.children.filter(c => /,/.test(c.name)).length)
    })
})
