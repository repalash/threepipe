import {describe, expect, it} from 'vitest'
import {BMesh} from '../bmesh/BMesh'
import {BMEdge, BMVert} from '../bmesh/types'
import {radialLength} from '../bmesh/structure'
import {ElemFlag} from '../constants'
import {getValue, setValue} from '../bmesh/customdata'
import {extrudeEdgeOnly} from './extrude'
import {solidify} from './solidify'
import {insetIndividual, insetRegion} from './inset'
import {bevelEdges} from './bevel'

/**
 * BMesh allows parallel edges between the same two vertices. Operators that rebuild faces on edges they already hold
 * must use those edges, not whichever edge joins the vertices: these are the cases review found, one per operator.
 */

/** A wire AB made first, then the face's own edge AB, so a lookup by vertices finds the wire. */
function wireThenSurface(bm: BMesh, a: BMVert, b: BMVert) {
    const wire = bm.edgeCreate(a, b)
    const surface = bm.edgeCreate(a, b)
    surface.hflag |= ElemFlag.Seam
    return {wire, surface}
}
const edge = (bm: BMesh, p: BMVert, q: BMVert) => bm.edgeCreate(p, q, undefined, {noDouble: true})

describe('extrudeEdgeOnly with parallel input edges', () => {
    it('gives each edge its own side and rim, with its own seam and crease', () => {
        const bm = new BMesh()
        const crease = bm.edata.add('crease_edge', 'float')
        const a = bm.vertCreate(0, 0, 0), b = bm.vertCreate(1, 0, 0)
        const e1 = bm.edgeCreate(a, b), e2 = bm.edgeCreate(a, b)
        e1.hflag |= ElemFlag.Seam
        setValue(e1, bm.edata, crease, [0.25])
        setValue(e2, bm.edata, crease, [0.75])
        const r = extrudeEdgeOnly(bm, [e1, e2])!
        expect(radialLength(e1)).toBe(1)
        expect(radialLength(e2)).toBe(1)
        const r1 = r.edgeMap.get(e1)!, r2 = r.edgeMap.get(e2)!
        expect(r1).not.toBe(r2)
        expect(r1.hflag & ElemFlag.Seam).toBeTruthy()
        expect(r2.hflag & ElemFlag.Seam).toBe(0)
        expect(getValue(r1, crease)[0]).toBeCloseTo(0.25)
        expect(getValue(r2, crease)[0]).toBeCloseTo(0.75)
        expect(bm.validate()).toEqual([])
    })

    it('extrudes an edge given twice once', () => {
        const bm = new BMesh()
        const e = bm.edgeCreate(bm.vertCreate(0, 0, 0), bm.vertCreate(1, 0, 0))
        const r = extrudeEdgeOnly(bm, [e, e])!
        expect(r.sideFaces).toHaveLength(1)
        expect(bm.validate()).toEqual([])
    })
})

describe('solidify with a parallel wire beside a boundary edge', () => {
    it('builds the rim on the face\'s own edge and its own inner copy', () => {
        const bm = new BMesh()
        const a = bm.vertCreate(0, 0, 0), b = bm.vertCreate(1, 0, 0), c = bm.vertCreate(1, 1, 0), d = bm.vertCreate(0, 1, 0)
        const {wire, surface} = wireThenSurface(bm, a, b)
        const f = bm.faceCreateWithEdges([a, b, c, d], [surface, edge(bm, b, c), edge(bm, c, d), edge(bm, d, a)])
        const r = solidify(bm, [f], {thickness: 0.1})
        // the face and its rim use the surface edge; the wire keeps none
        expect(radialLength(surface)).toBe(2)
        expect(radialLength(wire)).toBe(0)
        // the inner copy of the surface edge carries its seam, and only one inner face and one rim use it
        const inner = r.innerFaces.flatMap(g => [...g.eachLoop()].map(l => l.e!)).filter(e => e.hflag & ElemFlag.Seam)
        expect(inner).toHaveLength(1)
        expect(radialLength(inner[0])).toBe(2)
        expect(bm.validate()).toEqual([])
    })
})

describe('inset with a parallel wire beside a boundary edge', () => {
    function quadBesideWire() {
        const bm = new BMesh()
        const a = bm.vertCreate(0, 0, 0), b = bm.vertCreate(1, 0, 0), c = bm.vertCreate(1, 1, 0), d = bm.vertCreate(0, 1, 0)
        const {wire, surface} = wireThenSurface(bm, a, b)
        const f = bm.faceCreateWithEdges([a, b, c, d], [surface, edge(bm, b, c), edge(bm, c, d), edge(bm, d, a)])
        return {bm, wire, surface, f}
    }
    const users = (e: BMEdge) => radialLength(e)

    it('region inset builds the rim on the split edge, not the wire', () => {
        const {bm, wire, surface, f} = quadBesideWire()
        insetRegion(bm, [f], {thickness: 0.1})
        // the surface edge moves in with the face and is shared by it and the rim; the wire keeps no face
        expect(users(wire)).toBe(0)
        expect(users(surface)).toBe(2)
        expect(bm.validate()).toEqual([])
    })

    it('individual inset builds the rim on the face\'s own edge and the outer edge Blender picks', () => {
        const {bm, wire, surface, f} = quadBesideWire()
        insetIndividual(bm, [f], {thickness: 0.1})
        // the face moves onto new vertices with its own edge, shared with the rim. The rim's outer edge on a-b is
        // found as Blender's BM_CREATE_NO_DOUBLE finds it, which reuses the coincident wire.
        expect(users(surface)).toBe(2)
        expect(users(wire)).toBe(1)
        expect(bm.validate()).toEqual([])
    })
})

describe('bevel with a parallel wire beside a kept edge', () => {
    it('rebuilds the face on its own edge, not the wire', () => {
        // two quads side by side, sharing b-c; the left one's d-a has a wire beside it, made first
        const bm = new BMesh()
        const a = bm.vertCreate(0, 0, 0), b = bm.vertCreate(1, 0, 0), c = bm.vertCreate(1, 1, 0), d = bm.vertCreate(0, 1, 0)
        const e = bm.vertCreate(2, 0, 0), g = bm.vertCreate(2, 1, 0)
        const {wire, surface} = wireThenSurface(bm, d, a)
        const bc = edge(bm, b, c)
        bm.faceCreateWithEdges([a, b, c, d], [edge(bm, a, b), bc, edge(bm, c, d), surface])
        bm.faceCreateWithEdges([b, e, g, c], [edge(bm, b, e), edge(bm, e, g), edge(bm, g, c), bc])
        bevelEdges(bm, [bc], {offset: 0.1, segments: 1})
        expect(radialLength(surface)).toBe(1)
        expect(radialLength(wire)).toBe(0)
        expect(surface.hflag & ElemFlag.Seam).toBeTruthy()
        expect(bm.validate()).toEqual([])
    })
})
