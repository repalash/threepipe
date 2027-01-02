import {describe, expect, it} from 'vitest'
import {BMesh} from '../bmesh/BMesh'
import {ElemFlag} from '../constants'
import {radialLength} from '../bmesh/structure'
import {pokeFaces} from './poke'

describe('pokeFaces', () => {
    it('fans a quad into four triangles around a new centre, leaving the mesh valid', () => {
        const bm = new BMesh()
        const v = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]].map(c => bm.vertCreate(c[0], c[1], c[2]))
        const quad = bm.faceCreate(v)
        const r = pokeFaces(bm, [quad])
        expect(r.verts).toHaveLength(1)
        expect(r.faces).toHaveLength(4)
        expect(bm.faces.size).toBe(4)
        expect(bm.validate()).toEqual([])
    })

    it('keeps each triangle on the face\'s own edge when a parallel wire joins the same two vertices', () => {
        // Codex's case: wire AB made first, the surface edge AB second, triangle ABC built on the surface edge.
        const bm = new BMesh()
        const a = bm.vertCreate(0, 0, 0), b = bm.vertCreate(1, 0, 0), c = bm.vertCreate(0, 1, 0)
        const wire = bm.edgeCreate(a, b)
        const surface = bm.edgeCreate(a, b)
        surface.hflag |= ElemFlag.Seam
        const edge = (p: typeof a, q: typeof a) => bm.edgeCreate(p, q, undefined, {noDouble: true})
        const tri = bm.faceCreateWithEdges([a, b, c], [surface, edge(b, c), edge(c, a)])
        pokeFaces(bm, [tri])
        expect(radialLength(surface)).toBe(1)
        expect(radialLength(wire)).toBe(0)
        expect(surface.hflag & ElemFlag.Seam).toBeTruthy()
        expect(bm.validate()).toEqual([])
    })
})
