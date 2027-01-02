import {describe, expect, it} from 'vitest'
import {BMesh} from '../bmesh/BMesh'
import {BMVert} from '../bmesh/types'
import {radialLoops} from '../bmesh/structure'
import {faceExists, weldVerts} from './weld'
import {edgeSelectSet, faceSelectSet, selectNone, vertSelectSet} from '../bmesh/marking'
import {ElemFlag} from '../constants'

/** Two quads side by side in the XY plane, sharing nothing. */
function twoQuads(bm: BMesh) {
    const a = [
        bm.vertCreate(0, 0, 0), bm.vertCreate(1, 0, 0),
        bm.vertCreate(1, 1, 0), bm.vertCreate(0, 1, 0),
    ]
    const b = [
        bm.vertCreate(1, 0, 0), bm.vertCreate(2, 0, 0),
        bm.vertCreate(2, 1, 0), bm.vertCreate(1, 1, 0),
    ]
    return {a, b, fa: bm.faceCreate(a), fb: bm.faceCreate(b)}
}

describe('faceExists', () => {
    it('finds a face from its vertex loop, in either winding direction', () => {
        const bm = new BMesh()
        const {a, fa} = twoQuads(bm)
        expect(faceExists(a)).toBe(fa)
        expect(faceExists([...a].reverse())).toBe(fa)
        // Rotating the loop is the same face too.
        expect(faceExists([a[2], a[3], a[0], a[1]])).toBe(fa)
    })

    it('does not find a face that is not there', () => {
        const bm = new BMesh()
        const {a, b} = twoQuads(bm)
        expect(faceExists([a[0], a[1], b[1], b[2]])).toBeNull()
        expect(faceExists([a[0], a[1], a[2]])).toBeNull() // wrong length
        expect(faceExists([a[0], a[1]])).toBeNull()
    })
})

describe('weldVerts', () => {
    it('joins two quads along a seam, reusing the edge that results', () => {
        const bm = new BMesh()
        const {a, b, fa, fb} = twoQuads(bm)
        const map = new Map<BMVert, BMVert>([[b[0], a[1]], [b[3], a[2]]])
        const r = weldVerts(bm, map)

        expect(r.killedVerts.length).toBe(2)
        expect(bm.totvert).toBe(6)
        expect(bm.totface).toBe(2)
        expect(bm.faces.has(fa)).toBe(true)
        expect(bm.faces.has(fb)).toBe(false) // rebuilt on the survivors
        expect(r.newFaces.length).toBe(1)
        expect(r.faceReplace.get(fb)).toBe(r.newFaces[0])
        expect(bm.validate()).toEqual([])

        // The seam edge now has both faces on it.
        const seam = [...bm.edges].find(e =>
            (e.v1 === a[1] && e.v2 === a[2]) || (e.v1 === a[2] && e.v2 === a[1]))!
        expect([...radialLoops(seam)].length).toBe(2)
    })

    it('reuses a coincident face rather than creating a duplicate of it', () => {
        // This is the property that separates a weld from a naive rebuild, and the reason the array
        // and mirror generators cannot use `mergeVerts`.
        const bm = new BMesh()
        const a = [
            bm.vertCreate(0, 0, 0), bm.vertCreate(1, 0, 0),
            bm.vertCreate(1, 1, 0), bm.vertCreate(0, 1, 0),
        ]
        const b = a.map(v => bm.vertCreate(v.x, v.y, v.z))
        const fa = bm.faceCreate(a)
        const fb = bm.faceCreate(b)

        const map = new Map<BMVert, BMVert>(b.map((v, i) => [v, a[i]]))
        const r = weldVerts(bm, map)

        expect(bm.totvert).toBe(4)
        expect(bm.totface).toBe(1) // not 2
        expect(bm.faces.has(fa)).toBe(true)
        expect(bm.faces.has(fb)).toBe(false)
        expect(r.newFaces).toEqual([])
        expect(r.faceReuse.get(fb)).toBe(fa)
        expect(bm.validate()).toEqual([])
        // Every edge is a boundary again: no doubled face hiding behind the first.
        for (const e of bm.edges) expect([...radialLoops(e)].length).toBe(1)
    })

    it('drops a face that collapses to fewer than three corners', () => {
        const bm = new BMesh()
        const v = [
            bm.vertCreate(0, 0, 0), bm.vertCreate(1, 0, 0), bm.vertCreate(1, 1, 0),
        ]
        const f = bm.faceCreate(v)
        weldVerts(bm, new Map([[v[1], v[0]]]))
        expect(bm.faces.has(f)).toBe(false)
        expect(bm.totface).toBe(0)
        expect(bm.totvert).toBe(2)
        expect(bm.validate()).toEqual([])
    })

    it('splits a face whose own corners weld onto each other', () => {
        // `remdoubles_splitface`: welding two corners of the same hexagon that are not neighbours
        // would fold it onto itself, so Blender cuts along the pair first and recurses into halves.
        const bm = new BMesh()
        const v: BMVert[] = []
        for (let i = 0; i < 6; i++) {
            v.push(bm.vertCreate(Math.cos(i * Math.PI / 3), Math.sin(i * Math.PI / 3), 0))
        }
        const hex = bm.faceCreate(v)
        weldVerts(bm, new Map([[v[3], v[0]]]))

        expect(bm.faces.has(hex)).toBe(false)
        expect(bm.totvert).toBe(5)
        // Two triangles, not one self-touching pentagon.
        expect(bm.totface).toBe(2)
        for (const f of bm.faces) expect(f.len).toBe(3)
        expect(bm.validate()).toEqual([])
    })

    it('ignores self-mappings and an empty map', () => {
        const bm = new BMesh()
        const {a} = twoQuads(bm)
        const before = bm.describe()
        expect(weldVerts(bm, new Map()).killedVerts).toEqual([])
        expect(weldVerts(bm, new Map([[a[0], a[0]]])).killedVerts).toEqual([])
        expect(bm.describe()).toBe(before)
    })

    it('averages positions and attributes on request', () => {
        const bm = new BMesh()
        const layer = bm.addLayer('vert', 'weight', 'float')
        const keep = bm.vertCreate(0, 0, 0)
        const gone = bm.vertCreate(2, 0, 0)
        const third = bm.vertCreate(0, 3, 0)
        bm.faceCreate([keep, gone, third])
        keep.fdata = new Float32Array([1])
        gone.fdata = new Float32Array([3])

        weldVerts(bm, new Map([[gone, keep]]), {useCentroid: true})
        expect(keep.x).toBeCloseTo(1, 9)
        expect(keep.fdata![layer.offset]).toBeCloseTo(2, 6)
    })
})

describe('weldVerts keeps the selection counts', () => {
    const real = (bm: BMesh) => [bm.verts, bm.edges, bm.faces].map(xs => [...xs].filter(x => x.hflag & ElemFlag.Select).length)
    const kept = (bm: BMesh) => [bm.totvertsel, bm.totedgesel, bm.totfacesel]

    it('a selected vertex welded onto an unselected one leaves one selected, counted', () => {
        const bm = new BMesh()
        const keep = bm.vertCreate(0, 0, 0)
        const dup = bm.vertCreate(0, 0, 0)
        vertSelectSet(bm, dup, true)
        weldVerts(bm, new Map([[dup, keep]]))
        expect(keep.hflag & ElemFlag.Select).toBeTruthy()
        expect(kept(bm)).toEqual(real(bm))
        expect(kept(bm)).toEqual([1, 0, 0])
        selectNone(bm)
        expect(kept(bm)).toEqual([0, 0, 0])
    })

    it('a selected edge merged onto an unselected one is counted once', () => {
        const bm = new BMesh()
        const a = bm.vertCreate(0, 0, 0), b = bm.vertCreate(1, 0, 0)
        const a2 = bm.vertCreate(0, 0, 0), b2 = bm.vertCreate(1, 0, 0)
        bm.edgeCreate(a, b)
        const e2 = bm.edgeCreate(a2, b2)
        edgeSelectSet(bm, e2, true)
        weldVerts(bm, new Map([[a2, a], [b2, b]]))
        expect(bm.edges.size).toBe(1)
        expect(kept(bm)).toEqual(real(bm))
        expect(kept(bm)).toEqual([2, 1, 0])
    })

    it('a face rebuilt onto the welded vertices comes out unselected, as in Blender, and the counts agree', () => {
        // bmo_weld_verts_exec swaps the new face's data into the old one (bmesh_face_swap_data swaps the whole
        // header, then only custom data and index back), and the new face was made with BM_elem_attrs_copy, which
        // never copies BM_ELEM_SELECT: Blender's surviving face is unselected too. Its verts and edges stay selected.
        const bm = new BMesh()
        const a = bm.vertCreate(0, 0, 0), b = bm.vertCreate(1, 0, 0), c = bm.vertCreate(0, 1, 0)
        const c2 = bm.vertCreate(0, 1, 0), d = bm.vertCreate(1, 1, 0)
        bm.faceCreate([a, b, c])
        const f2 = bm.faceCreate([b, d, c2])
        faceSelectSet(bm, f2, true)
        weldVerts(bm, new Map([[c2, c]]))
        expect(kept(bm)).toEqual(real(bm))
        expect(real(bm)).toEqual([3, 3, 0])
    })

    it('two coincident faces, one selected, weld into one selected face, counted', () => {
        const bm = new BMesh()
        const [a, b, c] = [[0, 0, 0], [1, 0, 0], [0, 1, 0]].map(p => bm.vertCreate(p[0], p[1], p[2]))
        const [a2, b2, c2] = [[0, 0, 0], [1, 0, 0], [0, 1, 0]].map(p => bm.vertCreate(p[0], p[1], p[2]))
        bm.faceCreate([a, b, c])
        const f2 = bm.faceCreate([a2, b2, c2])
        faceSelectSet(bm, f2, true)
        weldVerts(bm, new Map([[a2, a], [b2, b], [c2, c]]))
        expect(bm.faces.size).toBe(1)
        expect(kept(bm)).toEqual(real(bm))
        expect(real(bm)).toEqual([3, 3, 1])
    })
})
