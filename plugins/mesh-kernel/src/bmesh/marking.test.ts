import {describe, expect, it} from 'vitest'
import {BMesh} from './BMesh'
import {BMVert} from './types'
import {diskEdgeExists} from './structure'
import {ElemFlag, SelectMode} from '../constants'
import {
    edgeHideSet,
    edgeSelectSet,
    faceHideSet,
    faceSelectSet,
    revealAll,
    selectAll,
    selectCountsRecalc,
    selectedElements,
    selectFlush,
    selectFlushMode,
    selectHistoryActive,
    selectHistoryStore,
    selectHistoryValidate,
    selectInvert,
    selectModeSet,
    selectNone,
    vertHideSet,
    vertSelectSet,
} from './marking'

/** A 2x2 quad grid: 9 verts, 12 edges, 4 faces. Interior vertex is shared by all four. */
function grid2x2() {
    const bm = new BMesh()
    const v: BMVert[] = []
    for (let z = 0; z < 3; z++) for (let x = 0; x < 3; x++) v.push(bm.vertCreate(x, 0, z))
    const at = (x: number, z: number) => v[z * 3 + x]
    const faces = []
    for (let z = 0; z < 2; z++) {
        for (let x = 0; x < 2; x++) {
            faces.push(bm.faceCreate([at(x, z), at(x + 1, z), at(x + 1, z + 1), at(x, z + 1)]))
        }
    }
    return {bm, v, at, faces}
}

/** Counters must always agree with a fresh count; every test ends with this. */
function expectCountsConsistent(bm: BMesh) {
    const before = [bm.totvertsel, bm.totedgesel, bm.totfacesel]
    selectCountsRecalc(bm)
    expect([bm.totvertsel, bm.totedgesel, bm.totfacesel]).toEqual(before)
}

describe('propagation on individual set', () => {
    it('selecting an edge selects both its vertices', () => {
        const {bm, v, at} = grid2x2()
        const e = diskEdgeExists(at(0, 0), at(1, 0))!
        edgeSelectSet(bm, e, true)
        expect(e.hflag & ElemFlag.Select).toBeTruthy()
        expect(at(0, 0).hflag & ElemFlag.Select).toBeTruthy()
        expect(at(1, 0).hflag & ElemFlag.Select).toBeTruthy()
        expect(bm.totvertsel).toBe(2)
        expect(bm.totedgesel).toBe(1)
        expectCountsConsistent(bm)
        expect(v.length).toBe(9)
    })

    it('selecting a face selects all its edges and vertices', () => {
        const {bm, faces} = grid2x2()
        faceSelectSet(bm, faces[0], true)
        expect(bm.totfacesel).toBe(1)
        expect(bm.totedgesel).toBe(4)
        expect(bm.totvertsel).toBe(4)
        expectCountsConsistent(bm)
    })

    it('deselecting an edge keeps a vertex alive when another selected edge uses it', () => {
        const {bm, at} = grid2x2()
        bm.selectMode = SelectMode.Edge // vertex mode off, so the "any other" rule applies
        const shared = at(1, 0)
        const e1 = diskEdgeExists(at(0, 0), shared)!
        const e2 = diskEdgeExists(shared, at(2, 0))!
        edgeSelectSet(bm, e1, true)
        edgeSelectSet(bm, e2, true)
        expect(bm.totvertsel).toBe(3)

        edgeSelectSet(bm, e1, false)
        // The shared vertex survives because e2 is still selected.
        expect(shared.hflag & ElemFlag.Select).toBeTruthy()
        expect(at(0, 0).hflag & ElemFlag.Select).toBeFalsy()
        expectCountsConsistent(bm)
    })

    it('in vertex mode deselecting an edge deselects both vertices outright', () => {
        const {bm, at} = grid2x2()
        bm.selectMode = SelectMode.Vertex
        const shared = at(1, 0)
        const e1 = diskEdgeExists(at(0, 0), shared)!
        const e2 = diskEdgeExists(shared, at(2, 0))!
        edgeSelectSet(bm, e1, true)
        edgeSelectSet(bm, e2, true)
        edgeSelectSet(bm, e1, false)
        // Blender's documented asymmetry: vertex mode is authoritative, so it does not protect the vertex.
        expect(shared.hflag & ElemFlag.Select).toBeFalsy()
        expectCountsConsistent(bm)
    })

    it('deselecting a face keeps an edge alive when another selected face uses it', () => {
        const {bm, faces, at} = grid2x2()
        faceSelectSet(bm, faces[0], true)
        faceSelectSet(bm, faces[1], true)
        const shared = diskEdgeExists(at(1, 0), at(1, 1))!
        faceSelectSet(bm, faces[0], false)
        expect(shared.hflag & ElemFlag.Select).toBeTruthy()
        expectCountsConsistent(bm)
    })
})

describe('flushing', () => {
    it('selects an edge only when both vertices are selected', () => {
        const {bm, at} = grid2x2()
        vertSelectSet(bm, at(0, 0), true)
        selectFlush(bm)
        expect(bm.totedgesel).toBe(0)

        vertSelectSet(bm, at(1, 0), true)
        selectFlush(bm)
        expect(bm.totedgesel).toBe(1)
        expectCountsConsistent(bm)
    })

    it('selects a face only when every one of its edges is selected', () => {
        const {bm, faces, at} = grid2x2()
        for (const c of [[0, 0], [1, 0], [1, 1]] as const) vertSelectSet(bm, at(c[0], c[1]), true)
        selectFlush(bm)
        expect(bm.totfacesel).toBe(0) // three of four corners is not enough

        vertSelectSet(bm, at(0, 1), true)
        selectFlush(bm)
        expect(bm.totfacesel).toBe(1)
        expect(faces[0].hflag & ElemFlag.Select).toBeTruthy()
        expectCountsConsistent(bm)
    })

    it('flush deselects an edge whose vertex was deselected', () => {
        const {bm, at} = grid2x2()
        const e = diskEdgeExists(at(0, 0), at(1, 0))!
        edgeSelectSet(bm, e, true)
        vertSelectSet(bm, at(0, 0), false)
        selectFlush(bm)
        expect(e.hflag & ElemFlag.Select).toBeFalsy()
        expectCountsConsistent(bm)
    })

    it('face mode flushes down to edges and vertices', () => {
        const {bm, faces} = grid2x2()
        bm.selectMode = SelectMode.Face
        faces[0].hflag |= ElemFlag.Select
        selectCountsRecalc(bm)
        selectFlushMode(bm)
        expect(bm.totedgesel).toBe(4)
        expect(bm.totvertsel).toBe(4)
        expectCountsConsistent(bm)
    })

    it('edge mode flushes down to vertices', () => {
        const {bm, at} = grid2x2()
        bm.selectMode = SelectMode.Edge
        const e = diskEdgeExists(at(0, 0), at(1, 0))!
        e.hflag |= ElemFlag.Select
        selectCountsRecalc(bm)
        selectFlushMode(bm)
        expect(bm.totvertsel).toBe(2)
        expectCountsConsistent(bm)
    })
})

describe('select all, none, invert', () => {
    it('selectAll selects every element on every domain', () => {
        const {bm} = grid2x2()
        selectAll(bm)
        expect(bm.totvertsel).toBe(9)
        expect(bm.totedgesel).toBe(12)
        expect(bm.totfacesel).toBe(4)
        expectCountsConsistent(bm)
    })

    it('selectNone clears everything and the history', () => {
        const {bm, v} = grid2x2()
        selectAll(bm)
        selectHistoryStore(bm, v[0])
        selectNone(bm)
        expect([bm.totvertsel, bm.totedgesel, bm.totfacesel]).toEqual([0, 0, 0])
        expect(bm.selectHistory).toEqual([])
        expectCountsConsistent(bm)
    })

    it('invert in vertex mode swaps exactly the vertex set', () => {
        const {bm, at} = grid2x2()
        bm.selectMode = SelectMode.Vertex
        vertSelectSet(bm, at(0, 0), true)
        selectFlush(bm)
        selectInvert(bm)
        expect(bm.totvertsel).toBe(8)
        expect(at(0, 0).hflag & ElemFlag.Select).toBeFalsy()
        expectCountsConsistent(bm)
    })

    it('invert in face mode swaps the face set', () => {
        const {bm, faces} = grid2x2()
        bm.selectMode = SelectMode.Face
        faceSelectSet(bm, faces[0], true)
        selectInvert(bm)
        expect(bm.totfacesel).toBe(3)
        expect(faces[0].hflag & ElemFlag.Select).toBeFalsy()
        expectCountsConsistent(bm)
    })
})

describe('mode switching', () => {
    it('converts a face selection into vertex mode', () => {
        const {bm, faces} = grid2x2()
        selectModeSet(bm, SelectMode.Face)
        faceSelectSet(bm, faces[0], true)
        selectModeSet(bm, SelectMode.Vertex)
        expect(bm.totvertsel).toBe(4)
        expectCountsConsistent(bm)
    })

    it('drops history entries the new mode cannot represent', () => {
        const {bm, faces, v} = grid2x2()
        selectModeSet(bm, SelectMode.Vertex | SelectMode.Face)
        faceSelectSet(bm, faces[0], true)
        selectHistoryStore(bm, faces[0])
        selectHistoryStore(bm, v[0])
        expect(bm.selectHistory.length).toBe(2)

        selectModeSet(bm, SelectMode.Vertex)
        expect(bm.selectHistory.every(h => h.elem instanceof BMVert)).toBe(true)
    })

    it('rejects an empty mode', () => {
        const {bm} = grid2x2()
        expect(() => selectModeSet(bm, 0)).toThrow(/at least one domain/)
    })
})

describe('selection history', () => {
    it('tracks the active element as the last stored', () => {
        const {bm, v} = grid2x2()
        vertSelectSet(bm, v[0], true)
        vertSelectSet(bm, v[1], true)
        selectHistoryStore(bm, v[0])
        selectHistoryStore(bm, v[1])
        expect(selectHistoryActive(bm)).toBe(v[1])
    })

    it('re-storing moves an element to the end rather than duplicating it', () => {
        const {bm, v} = grid2x2()
        selectHistoryStore(bm, v[0])
        selectHistoryStore(bm, v[1])
        selectHistoryStore(bm, v[0])
        expect(bm.selectHistory.length).toBe(2)
        expect(selectHistoryActive(bm)).toBe(v[0])
    })

    it('validate drops entries that are no longer selected', () => {
        const {bm, v} = grid2x2()
        vertSelectSet(bm, v[0], true)
        selectHistoryStore(bm, v[0])
        vertSelectSet(bm, v[0], false)
        selectHistoryValidate(bm)
        expect(bm.selectHistory).toEqual([])
    })
})

describe('hiding', () => {
    it('hiding a vertex hides its edges and faces, and deselects them', () => {
        const {bm, at} = grid2x2()
        selectAll(bm)
        vertHideSet(bm, at(1, 1), true) // the interior vertex, used by all four faces
        expect(at(1, 1).hflag & ElemFlag.Hidden).toBeTruthy()
        expect(bm.totfacesel).toBe(0)
        expectCountsConsistent(bm)
    })

    it('a hidden element cannot be selected', () => {
        const {bm, faces} = grid2x2()
        faceHideSet(bm, faces[0], true)
        faceSelectSet(bm, faces[0], true)
        expect(faces[0].hflag & ElemFlag.Select).toBeFalsy()
        expectCountsConsistent(bm)
    })

    it('flush never selects a hidden element', () => {
        const {bm, faces} = grid2x2()
        faceHideSet(bm, faces[0], true)
        selectAll(bm)
        expect(faces[0].hflag & ElemFlag.Select).toBeFalsy()
        expectCountsConsistent(bm)
    })

    it('reveal unhides and selects what was revealed (face mode)', () => {
        const {bm, faces} = grid2x2()
        selectModeSet(bm, SelectMode.Face)
        faceHideSet(bm, faces[0], true)
        expect(revealAll(bm)).toBe(true)
        expect(faces[0].hflag & ElemFlag.Hidden).toBeFalsy()
        expect(faces[0].hflag & ElemFlag.Select).toBeTruthy()
        expect(bm.totfacesel).toBe(1)
        expectCountsConsistent(bm)
    })

    it('reveal leaves visible, unselected geometry unselected (EDBM_mesh_reveal selects only what was hidden)', () => {
        // Two triangles that share nothing: hide one, reveal, and only that one is selected.
        const bm = new BMesh()
        const t1 = bm.faceCreate([bm.vertCreate(0, 0, 0), bm.vertCreate(1, 0, 0), bm.vertCreate(0, 1, 0)])
        const t2 = bm.faceCreate([bm.vertCreate(5, 0, 0), bm.vertCreate(6, 0, 0), bm.vertCreate(5, 1, 0)])
        for (const v of t1.eachLoop()) vertHideSet(bm, v.v, true)
        revealAll(bm)
        expect(t1.hflag & ElemFlag.Select).toBeTruthy()
        expect(t2.hflag & ElemFlag.Select).toBeFalsy()
        expect([...t2.eachLoop()].some(l => l.v.hflag & ElemFlag.Select)).toBe(false)
        expectCountsConsistent(bm)
    })

    it('reveal with nothing hidden changes nothing', () => {
        const {bm} = grid2x2()
        expect(revealAll(bm)).toBe(false)
        expect(bm.totvertsel).toBe(0)
    })
})

describe('selectedElements', () => {
    it('returns the domain matching the mode', () => {
        const {bm, faces} = grid2x2()
        selectModeSet(bm, SelectMode.Face)
        faceSelectSet(bm, faces[0], true)
        expect(selectedElements(bm)).toEqual([faces[0]])

        selectModeSet(bm, SelectMode.Vertex)
        expect(selectedElements(bm).length).toBe(4)
    })
})

describe('selection survives mesh validity', () => {
    it('every selection operation leaves the mesh valid', () => {
        const {bm, faces, v} = grid2x2()
        selectAll(bm)
        expect(bm.validate()).toEqual([])
        selectInvert(bm)
        expect(bm.validate()).toEqual([])
        selectModeSet(bm, SelectMode.Edge)
        expect(bm.validate()).toEqual([])
        vertHideSet(bm, v[0], true)
        expect(bm.validate()).toEqual([])
        revealAll(bm)
        expect(bm.validate()).toEqual([])
        faceSelectSet(bm, faces[0], false)
        expect(bm.validate()).toEqual([])
    })
})

describe('selectInvert flushes up as the select mode does (BM_mesh_select_mode_flush_ex)', () => {
    const sel = (xs: Iterable<{hflag: number}>) => [...xs].filter(x => x.hflag & ElemFlag.Select)

    it('edge mode: inverting AB on a triangle selects BC and CA, not AB again', () => {
        const bm = new BMesh()
        const [a, b, c] = [[0, 0, 0], [1, 0, 0], [0.5, 1, 0]].map(p => bm.vertCreate(p[0], p[1], p[2]))
        bm.faceCreate([a, b, c])
        selectModeSet(bm, SelectMode.Edge)
        const ab = diskEdgeExists(a, b)!
        edgeSelectSet(bm, ab, true)
        selectInvert(bm)
        expect(sel(bm.edges).length).toBe(2)
        expect(ab.hflag & ElemFlag.Select).toBe(0)
        expect([bm.totvertsel, bm.totedgesel, bm.totfacesel]).toEqual([sel(bm.verts).length, 2, sel(bm.faces).length])
    })

    it('face mode: inverting the middle triangle leaves it out even though its neighbours cover its edges', () => {
        const bm = new BMesh()
        const [a, b, c, d, e, f] = [[0, 0, 0], [1, 0, 0], [0.5, 1, 0], [0.5, -1, 0], [1.5, 1, 0], [-0.5, 1, 0]]
            .map(p => bm.vertCreate(p[0], p[1], p[2]))
        const mid = bm.faceCreate([a, b, c])
        bm.faceCreate([b, a, d])
        bm.faceCreate([c, b, e])
        bm.faceCreate([a, c, f])
        selectModeSet(bm, SelectMode.Face)
        faceSelectSet(bm, mid, true)
        selectInvert(bm)
        expect(mid.hflag & ElemFlag.Select).toBe(0)
        expect(sel(bm.faces).length).toBe(3)
        expect(bm.totfacesel).toBe(3)
    })
})

describe('combined select modes: the lowest domain is authoritative, as in Blender', () => {
    // EDBM_selectmode_set and BM_mesh_select_mode_flush_ex check vertex mode first, then edge, then face.
    it('vertex + face mode keeps a lone selected vertex and its history entry', () => {
        const {bm, v} = grid2x2()
        selectModeSet(bm, SelectMode.Vertex)
        vertSelectSet(bm, v[4], true)
        selectHistoryStore(bm, v[4])
        selectModeSet(bm, SelectMode.Vertex | SelectMode.Face)
        expect(v[4].hflag & ElemFlag.Select).toBeTruthy()
        expect(bm.totvertsel).toBe(1)
        expect(selectHistoryActive(bm)).toBe(v[4])
        expectCountsConsistent(bm)
    })

    it('vertex + edge mode keeps a lone selected vertex', () => {
        const {bm, v} = grid2x2()
        selectModeSet(bm, SelectMode.Vertex)
        vertSelectSet(bm, v[4], true)
        selectModeSet(bm, SelectMode.Vertex | SelectMode.Edge)
        expect(v[4].hflag & ElemFlag.Select).toBeTruthy()
        expect(bm.totvertsel).toBe(1)
        expect(bm.totedgesel).toBe(0)
        expectCountsConsistent(bm)
    })

    it('selectFlushMode in vertex + face mode does not flush down from faces', () => {
        const {bm, v} = grid2x2()
        selectModeSet(bm, SelectMode.Vertex | SelectMode.Face)
        vertSelectSet(bm, v[0], true)
        selectFlushMode(bm)
        expect(bm.totvertsel).toBe(1)
    })

    it('selectInvert in vertex + face mode inverts the vertices', () => {
        const {bm, v} = grid2x2()
        selectModeSet(bm, SelectMode.Vertex | SelectMode.Face)
        vertSelectSet(bm, v[0], true)
        selectFlush(bm)
        selectInvert(bm)
        expect(v[0].hflag & ElemFlag.Select).toBe(0)
        expect(bm.totvertsel).toBe(8)
        // the three faces away from v[0] have all their vertices selected
        expect(bm.totfacesel).toBe(3)
        expectCountsConsistent(bm)
    })

    it('edge mode flush leaves a loose selected vertex selected', () => {
        const {bm} = grid2x2()
        const loose = bm.vertCreate(5, 0, 5)
        selectModeSet(bm, SelectMode.Vertex)
        vertSelectSet(bm, loose, true)
        bm.selectMode = SelectMode.Edge
        selectFlushMode(bm)
        expect(loose.hflag & ElemFlag.Select).toBeTruthy()
        expect(bm.totvertsel).toBe(1)
        expectCountsConsistent(bm)
    })

    it('selectedElements in vertex + face mode returns the selected vertices', () => {
        const {bm, v} = grid2x2()
        selectModeSet(bm, SelectMode.Vertex)
        vertSelectSet(bm, v[4], true)
        selectModeSet(bm, SelectMode.Vertex | SelectMode.Face)
        expect(selectedElements(bm)).toEqual([v[4]])
        selectModeSet(bm, SelectMode.Edge | SelectMode.Face)
        // edge + face: edges are authoritative, and a lone vertex is not an edge
        expect(selectedElements(bm)).toEqual([])
    })

    it('face mode alone still rebuilds edges and vertices from the faces', () => {
        const {bm, faces} = grid2x2()
        selectModeSet(bm, SelectMode.Vertex)
        faceSelectSet(bm, faces[0], true)
        selectModeSet(bm, SelectMode.Face)
        expect([bm.totvertsel, bm.totedgesel, bm.totfacesel]).toEqual([4, 4, 1])
        expectCountsConsistent(bm)
    })
})

describe('hiding flushes to unused edges and vertices, as Blender does', () => {
    function triangle() {
        const bm = new BMesh()
        const a = bm.vertCreate(0, 0, 0), b = bm.vertCreate(1, 0, 0), c = bm.vertCreate(0, 1, 0)
        return {bm, a, b, c, f: bm.faceCreate([a, b, c])}
    }
    const hidden = (x: {hflag: number}) => (x.hflag & ElemFlag.Hidden) !== 0

    it('hiding a lone selected triangle hides its edges and vertices; select all skips them; reveal selects them', () => {
        const {bm, f} = triangle()
        faceSelectSet(bm, f, true)
        faceHideSet(bm, f, true)
        expect([...bm.verts].every(hidden)).toBe(true)
        expect([...bm.edges].every(hidden)).toBe(true)
        expect([bm.totvertsel, bm.totedgesel, bm.totfacesel]).toEqual([0, 0, 0])
        selectAll(bm)
        expect([bm.totvertsel, bm.totedgesel, bm.totfacesel]).toEqual([0, 0, 0])
        expect(revealAll(bm)).toBe(true)
        expect([bm.totvertsel, bm.totedgesel, bm.totfacesel]).toEqual([3, 3, 1])
        expectCountsConsistent(bm)
    })

    it('hiding one of two faces keeps the shared edge and its vertices visible', () => {
        const {bm, faces, at} = grid2x2()
        faceHideSet(bm, faces[0], true)
        const shared = diskEdgeExists(at(1, 0), at(1, 1))!
        expect(hidden(shared)).toBe(false)
        expect(hidden(at(1, 1))).toBe(false)
        // the corner only faces[0] uses is hidden, with its two edges
        expect(hidden(at(0, 0))).toBe(true)
        expect(hidden(diskEdgeExists(at(0, 0), at(1, 0))!)).toBe(true)
        expectCountsConsistent(bm)
    })

    it('showing a face shows its edges and vertices again', () => {
        const {bm, a, b, c, f} = triangle()
        faceHideSet(bm, f, true)
        faceHideSet(bm, f, false)
        expect([a, b, c, ...bm.edges, f].some(hidden)).toBe(false)
    })

    it('hiding an edge hides its faces and the end vertices no visible edge uses', () => {
        const {bm, a, b, f} = triangle()
        const ab = diskEdgeExists(a, b)!
        edgeHideSet(bm, ab, true)
        expect(hidden(ab)).toBe(true)
        expect(hidden(f)).toBe(true)
        // a and b still have a visible edge each (ca, bc)
        expect(hidden(a)).toBe(false)
        expect(hidden(b)).toBe(false)
        edgeHideSet(bm, ab, false)
        expect(hidden(ab) || hidden(a) || hidden(b)).toBe(false)
    })

    it('hiding a lone wire edge hides both its vertices', () => {
        const bm = new BMesh()
        const p = bm.vertCreate(0, 0, 0), q = bm.vertCreate(1, 0, 0)
        const pq = bm.edgeCreate(p, q)
        edgeHideSet(bm, pq, true)
        expect(hidden(p) && hidden(q)).toBe(true)
        edgeHideSet(bm, pq, false)
        expect(hidden(p) || hidden(q)).toBe(false)
    })

    it('hiding a vertex hides its edges and faces, not the other ends', () => {
        const {bm, a, b, c, f} = triangle()
        vertHideSet(bm, a, true)
        expect(hidden(a) && hidden(f)).toBe(true)
        expect(hidden(diskEdgeExists(a, b)!) && hidden(diskEdgeExists(a, c)!)).toBe(true)
        expect(hidden(b) || hidden(c) || hidden(diskEdgeExists(b, c)!)).toBe(false)
        expectCountsConsistent(bm)
    })
})
