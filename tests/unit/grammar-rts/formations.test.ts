import {describe, expect, it} from 'vitest'
import {Box3, type LOD, type Mesh} from 'threepipe'
import {FORMS, formation} from '../../../examples/grammar-rts/items/formations.js'

const all = Object.entries(FORMS).flatMap(([kind, forms]) => forms.map(f => [kind, f] as const))
/** (of a plant what the game draws of it near by: items/woods.ts) */
const corners = (kind: string, form: string, shape: number) => { const p: number[] = []; formation(kind, form, shape)!.o.traverse(o => { const l = o.parent as LOD | null; if ((o as Mesh).isMesh && (!l?.isLOD || l.levels[1].object === o)) for (const v of (o as Mesh).geometry.attributes.position.array) p.push(v) }); return p }

describe('how stone, ore and berries lie', () => {
    it.each(all)('%s: %s stands on the ground, within its place, and is not heavy', (kind, form) => {
        for (const shape of [0, 1, 2]) {
            const {o} = formation(kind, form, shape)!, b = new Box3().setFromObject(o)
            expect(b.min.y).toBeLessThan(0.1)
            expect(b.max.y).toBeGreaterThan(0.15)
            expect(b.max.y).toBeLessThan(5)
            for (const v of [-b.min.x, b.max.x, -b.min.z, b.max.z]) expect(v).toBeLessThan(3.6)
            expect(corners(kind, form, shape).length / 9).toBeLessThan(20000)
            expect(corners(kind, form, shape).every(Number.isFinite)).toBe(true)
        }
    })
    it('is the same each time, and another for another number', () => {
        for (const [kind, form] of all) { expect(corners(kind, form, 1)).toEqual(corners(kind, form, 1)); expect(corners(kind, form, 1)).not.toEqual(corners(kind, form, 2)) }
    })
    it('knows only its own', () => { expect(formation('stone', 'vein', 0)).toBeNull(); expect(formation('deer', 'ledge', 0)).toBeNull() })
})
