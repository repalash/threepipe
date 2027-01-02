import {describe, expect, it} from 'vitest'
import {BMesh} from '../bmesh/BMesh'
import {edgeIsManifold} from '../bmesh/structure'
import {edgeSelectSet, faceSelectSet, selectAll, selectNone, vertSelectSet} from '../bmesh/marking'
import {SelectMode} from '../constants'
import {deleteSelection, duplicateGeometry, duplicateSelection, mergeSelectedVerts, splitSelection} from './duplicate'
import {translateVerts} from './extrude'

function cube() {
    const bm = new BMesh()
    const s = 0.5
    const co: [number, number, number][] = [
        [-s, -s, -s], [-s, -s, s], [-s, s, -s], [-s, s, s], [s, -s, -s], [s, -s, s], [s, s, -s], [s, s, s]]
    const verts = co.map(c => bm.vertCreate(...c))
    for (const f of [[0, 1, 3, 2], [2, 3, 7, 6], [6, 7, 5, 4], [4, 5, 1, 0], [2, 6, 4, 0], [7, 3, 1, 5]]) bm.faceCreate(f.map(i=>verts[i]))
    return {bm, verts}
}

function quad() {
    const bm = new BMesh()
    const v = [bm.vertCreate(0, 0, 0), bm.vertCreate(1, 0, 0), bm.vertCreate(1, 1, 0), bm.vertCreate(0, 1, 0)]
    const f = bm.faceCreate(v)
    return {bm, v, f}
}

describe('duplicateGeometry', () => {
    it('copies a whole cube, doubling every count and leaving both valid', () => {
        const {bm} = cube()
        const res = duplicateGeometry(bm, {faces: [...bm.faces]})
        expect(bm.totvert).toBe(16)
        expect(bm.totedge).toBe(24)
        expect(bm.totface).toBe(12)
        expect(res.faces.length).toBe(6)
        expect(bm.validate()).toEqual([])
        // The copy is a separate closed shell, so every edge still has two faces.
        for (const e of bm.edges) expect(edgeIsManifold(e)).toBe(true)
    })

    it('pulls in the vertices and edges a face needs without being told', () => {
        const {bm, f} = quad()
        const res = duplicateGeometry(bm, {faces: [f]})
        expect(res.verts.length).toBe(4)
        expect(res.edges.length).toBe(4)
        expect(bm.validate()).toEqual([])
    })

    it('places copies exactly on the originals, for the caller to move', () => {
        const {bm, v} = quad()
        const res = duplicateGeometry(bm, {faces: [...bm.faces]})
        const copy = res.vertMap.get(v[0])!
        expect([copy.x, copy.y, copy.z]).toEqual([v[0].x, v[0].y, v[0].z])
        translateVerts(res.verts, 5, 0, 0)
        expect(copy.x).toBe(5)
        expect(v[0].x).toBe(0) // the original did not move
    })

    it('selects the copy, so a following move acts on it', () => {
        const {bm} = cube()
        bm.selectMode = SelectMode.Face
        const res = duplicateGeometry(bm, {faces: [...bm.faces]})
        expect(bm.totfacesel).toBe(6)
        for (const f of res.faces) expect(f.hflag & 1).toBeTruthy()
    })

    it('duplicates loose vertices with no faces', () => {
        const bm = new BMesh()
        const a = bm.vertCreate(0, 0, 0)
        const res = duplicateGeometry(bm, {verts: [a]})
        expect(bm.totvert).toBe(2)
        expect(res.verts.length).toBe(1)
        expect(bm.validate()).toEqual([])
    })
})

describe('duplicateSelection', () => {
    it('kit-bashes: duplicate and offset five times gives six separate boxes', () => {
        const {bm} = cube()
        bm.selectMode = SelectMode.Face
        selectAll(bm)
        for (let i = 0; i < 5; i++) {
            const res = duplicateSelection(bm)!
            translateVerts(res.verts, 2, 0, 0)
            expect(bm.validate()).toEqual([])
        }
        expect(bm.totface).toBe(36)
        expect(bm.totvert).toBe(48)
        for (const e of bm.edges) expect(edgeIsManifold(e)).toBe(true)
    })

    it('returns null with nothing selected', () => {
        const {bm} = cube()
        selectNone(bm)
        expect(duplicateSelection(bm)).toBeNull()
    })
})

describe('splitSelection', () => {
    it('detaches the selection, leaving the rest behind', () => {
        const {bm} = cube()
        bm.selectMode = SelectMode.Face
        const face = [...bm.faces][0]
        faceSelectSet(bm, face, true)
        const res = splitSelection(bm)!
        expect(res.faces.length).toBe(1)
        expect(bm.totface).toBe(6) // one removed, one added
        expect(bm.validate()).toEqual([])
    })

    it('splits off a selected wire edge, as bmesh.ops.split does', () => {
        // a wire chain 0-1-2; select the edge 0-1. Blender 5.3: 4 vertices, the copy 0'-1' and the original 1-2
        const bm = new BMesh()
        const v = [0, 1, 2].map(x => bm.vertCreate(x, 0, 0))
        const e01 = bm.edgeCreate(v[0], v[1])
        bm.edgeCreate(v[1], v[2])
        bm.selectMode = SelectMode.Edge
        edgeSelectSet(bm, e01, true)
        const res = splitSelection(bm)!
        expect(res.edges.length).toBe(1)
        expect([bm.totvert, bm.totedge]).toEqual([4, 2])
        expect(bm.edges.has(e01)).toBe(false)
        expect(bm.verts.has(v[0])).toBe(false)
        expect(bm.verts.has(v[1])).toBe(true)
        expect(bm.validate()).toEqual([])
    })
})

describe('deleteSelection', () => {
    it('keeps the selection counts of what it deletes (Codex)', () => {
        const {bm} = cube()
        selectAll(bm)
        deleteSelection(bm, 'verts')
        expect([bm.totvert, bm.totedge, bm.totface]).toEqual([0, 0, 0])
        expect([bm.totvertsel, bm.totedgesel, bm.totfacesel]).toEqual([0, 0, 0])
        const {bm: two} = cube()
        two.selectMode = SelectMode.Face
        faceSelectSet(two, [...two.faces][0], true)
        deleteSelection(two, 'faces')
        // the face, its 4 edges and 4 vertices go with it only where nothing else uses them: the face alone here
        expect([two.totvertsel, two.totedgesel, two.totfacesel]).toEqual([
            [...two.verts].filter(v => v.hflag & 1).length, [...two.edges].filter(e => e.hflag & 1).length, 0])
    })

    it('verts context takes the surrounding faces with it', () => {
        const {bm, verts} = cube()
        vertSelectSet(bm, verts[0], true)
        deleteSelection(bm, 'verts')
        expect(bm.totvert).toBe(7)
        expect(bm.totface).toBe(3)
        expect(bm.validate()).toEqual([])
    })

    it('onlyFaces leaves the rim, opening a hole', () => {
        const {bm} = cube()
        bm.selectMode = SelectMode.Face
        faceSelectSet(bm, [...bm.faces][0], true)
        deleteSelection(bm, 'onlyFaces')
        expect(bm.totface).toBe(5)
        expect(bm.totvert).toBe(8) // rim kept
        expect(bm.totedge).toBe(12)
        expect(bm.validate()).toEqual([])
    })

    it('faces context cleans up edges and verts left unused', () => {
        const {bm} = cube()
        bm.selectMode = SelectMode.Face
        selectAll(bm)
        deleteSelection(bm, 'faces')
        expect(bm.totface).toBe(0)
        expect(bm.totedge).toBe(0)
        expect(bm.totvert).toBe(0)
        expect(bm.validate()).toEqual([])
    })

    it('edges context keeps the vertices that survive', () => {
        const {bm} = quad()
        bm.selectMode = SelectMode.Edge
        const e = [...bm.edges][0]
        e.hflag |= 1
        deleteSelection(bm, 'edgesFaces')
        expect(bm.totface).toBe(0)
        expect(bm.totvert).toBe(4)
        expect(bm.validate()).toEqual([])
    })
})

describe('deleteSelection edges context', () => {
    // `DEL_EDGES` removes the vertices the deleted edges leave loose - and only those. A loose
    // vertex elsewhere in the mesh is not part of the delete. The kernel used to sweep every loose
    // vertex in the mesh, which silently ate unrelated geometry.
    it('removes the endpoints left loose, and leaves an unrelated loose vertex alone', () => {
        const {bm} = quad()
        const stray = bm.vertCreate(5, 5, 5)
        bm.selectMode = SelectMode.Edge
        for (const e of bm.edges) e.hflag |= 1 // every edge of the quad
        deleteSelection(bm, 'edges')
        expect(bm.totface).toBe(0)
        expect(bm.totedge).toBe(0)
        // The quad's four corners went with their edges; the stray vertex did not.
        expect([...bm.verts]).toEqual([stray])
        expect(bm.validate()).toEqual([])
    })

    it('keeps an endpoint that still has another edge', () => {
        const {bm} = quad()
        bm.selectMode = SelectMode.Edge
        const e = [...bm.edges][0]
        e.hflag |= 1
        deleteSelection(bm, 'edges')
        // The face goes with its edge; all four corners still have an edge each.
        expect(bm.totface).toBe(0)
        expect(bm.totedge).toBe(3)
        expect(bm.totvert).toBe(4)
        expect(bm.validate()).toEqual([])
    })
})

describe('mergeSelectedVerts', () => {
    it('merges two vertices of a quad into one, leaving a triangle', () => {
        const {bm, v} = quad()
        vertSelectSet(bm, v[0], true)
        vertSelectSet(bm, v[1], true)
        const kept = mergeSelectedVerts(bm)!
        expect(bm.totvert).toBe(3)
        expect(bm.totface).toBe(1)
        expect(bm.faceAt(0).len).toBe(3)
        // Merged at the midpoint of the two.
        expect(kept.x).toBeCloseTo(0.5, 6)
        expect(bm.validate()).toEqual([])
    })

    it('merges at the first vertex when asked', () => {
        const {bm, v} = quad()
        vertSelectSet(bm, v[0], true)
        vertSelectSet(bm, v[1], true)
        const kept = mergeSelectedVerts(bm, 'first')!
        expect(kept.x).toBeCloseTo(0, 6)
        expect(bm.validate()).toEqual([])
    })

    it('needs at least two vertices', () => {
        const {bm, v} = quad()
        vertSelectSet(bm, v[0], true)
        expect(mergeSelectedVerts(bm)).toBeNull()
    })
})

describe('Codex review: split and merge keep the right edges', () => {
    it('splitting a whole isolated face leaves no wire skeleton behind (Blender\'s DEL_FACES)', () => {
        const {bm, f} = quad()
        bm.selectMode = SelectMode.Face
        faceSelectSet(bm, f, true)
        splitSelection(bm)
        expect(bm.describe()).toBe('verts 4, edges 4, faces 1, loops 4') // only the copy
        expect(bm.validate()).toEqual([])
    })

    it('splitting one face of a cube keeps the edges the other faces use', () => {
        const {bm} = cube()
        bm.selectMode = SelectMode.Face
        faceSelectSet(bm, [...bm.faces][0], true)
        splitSelection(bm)
        // the cube's 12 edges stay (each is used by a remaining face), plus the copy's 4
        expect(bm.describe()).toBe('verts 12, edges 16, faces 6, loops 24')
        expect(bm.validate()).toEqual([])
    })

    it('merging B into A on a wire chain A-B-C keeps B-C as A-C', () => {
        const bm = new BMesh()
        const [a, b, c] = [bm.vertCreate(0, 0, 0), bm.vertCreate(1, 0, 0), bm.vertCreate(2, 0, 0)]
        bm.edgeCreate(a, b)
        bm.edgeCreate(b, c)
        selectNone(bm)
        vertSelectSet(bm, a, true)
        vertSelectSet(bm, b, true)
        const kept = mergeSelectedVerts(bm, 'first')!
        expect(kept).toBe(a)
        expect(bm.describe()).toBe('verts 2, edges 1, faces 0, loops 0')
        expect([...bm.edges][0].uses(a) && [...bm.edges][0].uses(c)).toBe(true)
        expect(bm.validate()).toEqual([])
    })

    it('merging keeps a wire branch hanging off a surface vertex', () => {
        const {bm, v} = quad()
        const tip = bm.vertCreate(2, 2, 0)
        bm.edgeCreate(v[2], tip) // a wire edge off corner 2
        selectNone(bm)
        vertSelectSet(bm, v[1], true)
        vertSelectSet(bm, v[2], true)
        mergeSelectedVerts(bm, 'first') // corner 2 into corner 1: the quad becomes a triangle
        expect(bm.totface).toBe(1)
        expect([...bm.edges].some(e => e.uses(v[1]) && e.uses(tip))).toBe(true)
        expect(bm.validate()).toEqual([])
    })
})

describe('duplicateGeometry copies each source edge (bmo_dupe)', () => {
    it('two parallel wire edges give two distinct copies', () => {
        const bm = new BMesh()
        const a = bm.vertCreate(0, 0, 0), b = bm.vertCreate(1, 0, 0)
        const e1 = bm.edgeCreate(a, b)
        const e2 = bm.edgeCreate(a, b)
        expect(e1).not.toBe(e2)
        const r = duplicateGeometry(bm, {edges: [e1, e2]})
        expect(r.edgeMap.get(e1)).not.toBe(r.edgeMap.get(e2))
        expect(bm.edges.size).toBe(4)
        expect(bm.validate()).toEqual([])
    })

    it('a copied face runs along the copies of its own edges', () => {
        const bm = new BMesh()
        const v = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]].map(p => bm.vertCreate(p[0], p[1], p[2]))
        const f = bm.faceCreate(v)
        const r = duplicateGeometry(bm, {faces: [f]})
        const nf = r.faceMap.get(f)!
        const src = [...f.eachLoop()].map(l => r.edgeMap.get(l.e!))
        expect([...nf.eachLoop()].map(l => l.e)).toEqual(src)
        expect(bm.validate()).toEqual([])
    })
})
