import {describe, expect, it} from 'vitest'
import {DataUtils, type Mesh, PhysicalMaterial} from 'threepipe'
import {GroundMesh} from '../../../examples/grammar-rts/field/ground.js'
import {Land} from '../../../examples/grammar-rts/field/land.js'

describe('the ground under a hand', () => {
    it('changed where it is, it is the same as made anew: its hem too', () => {
        const side = 257, like = {size: 64}, land = {side, like, samples: new Float32Array(side * side * 2), sand: new Float32Array(side * side), height: () => 0} as unknown as Land, half = 32
        const g = new GroundMesh(land, new PhysicalMaterial()), sent: {at: number[], data: Uint16Array}[] = [], card = {__webglTexture: {}, __version: -1},
            no = {properties: {get: () => card}, state: {bindTexture: () => 0}, getContext: () => ({pixelStorei: () => 0, texSubImage2D: (...a: any[]) => { sent.push({at: a.slice(2, 6), data: a[8].slice()}) }})} as any, pieces = () => g.root.children.filter(c => /,/.test(c.name)).sort((a, b) => a.name < b.name ? -1 : 1) as Mesh[]
        // (the first touch makes a piece fine, the next ones change it)
        g.update([90, 90, 170, 170], true, no)
        for (let j = 90; j <= 170; j++) for (let i = 90; i <= 170; i++) land.samples[(j * side + i) * 2] = -6 * Math.exp(-((i - 130) ** 2 + (j - 128) ** 2) / 300)
        g.update([90, 90, 170, 170], true, no)
        // (the heights go to the card in strips, each sample once, as the land has them; how it rises beside them)
        const strips = sent.splice(0).filter(q => q.data.length === q.at[2] * q.at[3] * 4).slice(-Math.ceil(83 / 64)), got = new Map<number, number[]>()
        for (const {at: [x, y, w, h], data} of strips) for (let o = 0; o < w * h; o++) got.set((y + Math.floor(o / w)) * side + x + o % w, [0, 1, 2, 3].map(c => DataUtils.fromHalfFloat(data[o * 4 + c])))
        expect(got.size).toBe(83 * 83)
        const h = (i: number, j: number) => land.samples[(j * side + i) * 2]
        for (const [i, j] of [[130, 128], [100, 120], [171, 171], [89, 89], [140, 150]]) { const [y, , dx, dz] = got.get(j * side + i)!; expect(y).toBeCloseTo(h(i, j), 2); expect(dx).toBeCloseTo((h(i + 1, j) - h(i - 1, j)) * Land.FINE / 2, 2); expect(dz).toBeCloseTo((h(i, j + 1) - h(i, j - 1)) * Land.FINE / 2, 2) }
        const live = pieces().map(m => Array.from(m.geometry.attributes.position.array as Float32Array)), high = Math.max(...live.flat().filter((_, k) => k % 3 === 1))
        expect(high).toBeLessThan(0.01)
        const anew = new GroundMesh(land, new PhysicalMaterial()), step = Land.FINE
        // each corner lies on the land, and each of the hem right under it
        for (const p of live) for (let k = 0; k < p.length; k += 3) { const i = Math.round((p[k] + half) * step), j = Math.round((p[k + 2] + half) * step), y = land.samples[(j * side + i) * 2]; expect(p[k + 1]).toBeLessThanOrEqual(y + 1e-4); expect(p[k + 1]).toBeGreaterThan(y - 0.5) }
        expect(pieces().length).toBe(anew.root.children.filter(c => /,/.test(c.name)).length)
    })
})
