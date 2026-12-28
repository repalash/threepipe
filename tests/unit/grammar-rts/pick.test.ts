import {describe, expect, it} from 'vitest'
import {BoxGeometry, Mesh, Object3D, PhysicalMaterial, Ray, Vector3} from 'threepipe'
import {meant, meets, meetsBox} from '../../../examples/grammar-rts/items/pick.js'

const P = (far: number, off: number) => ({of: 'who', far, off}), S = (far: number, off: number) => ({of: 'tree', far, off}), H = (far: number) => ({of: 'house', far})
describe('gablecrown: what a click means', () => {
    it('the house one points at, not the villager or the tree beside the pointer', () => {
        expect(meant({person: P(30, 18), source: S(30, 14), house: H(32)}, true, 26)).toBe('house')
        expect(meant({person: P(30, 18), house: H(32)}, false, 26)).toBe('house')
    })
    it('the villager before the house, not the one behind it', () => {
        expect(meant({person: P(30, 3), house: H(32)}, false, 26)).toBe('person')
        expect(meant({person: P(40, 3), house: H(32)}, false, 26)).toBe('house')
    })
    it('where there is no house, what is near enough: a tree only for who can cut it', () => {
        expect(meant({person: P(30, 20)}, false, 26)).toBe('person')
        expect(meant({person: P(30, 30)}, false, 26)).toBeNull()
        expect(meant({source: S(30, 12)}, true, 26)).toBe('source')
        expect(meant({source: S(30, 12)}, false, 26)).toBeNull()
        // (the tree, before the one who stands beside it)
        expect(meant({person: P(30, 8), source: S(30, 0)}, true, 26)).toBe('source')
    })
    it('meets what is drawn, not what is hidden', () => {
        const o = new Object3D(), roof = new Mesh(new BoxGeometry(4, 1, 4), new PhysicalMaterial()), hidden = new Mesh(new BoxGeometry(4, 1, 4), new PhysicalMaterial()), down = new Ray(new Vector3(0, 20, 0), new Vector3(0, -1, 0))
        roof.position.y = 8
        hidden.position.y = 12
        hidden.visible = false
        o.add(roof, hidden)
        o.updateMatrixWorld(true)
        expect(meets(down, o).far).toBeCloseTo(11.5)
        expect(meets(new Ray(new Vector3(9, 20, 0), new Vector3(0, -1, 0)), o).far).toBe(Infinity)
        expect(meetsBox(down, 0, 0, 0, 2, 3, 2)).toBeCloseTo(17)
    })
})
