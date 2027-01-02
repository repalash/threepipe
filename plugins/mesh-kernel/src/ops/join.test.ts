import {describe, expect, it} from 'vitest'
import {extractSubset, joinMeshes, separateFaces, separateLooseParts} from './join'
import {primitiveCube, primitiveGrid} from '../generate/primitives'
import {MeshData} from '../MeshData'
import {AttrDomain, AttrName, SelectMode} from '../constants'
import {mat4Translation} from '../math'

/** A quad with a UV layer, so attribute carrying can be checked by value. */
function uvQuad(offset = 0): MeshData {
    const mesh = MeshData.fromFaces({
        positions: [0 + offset, 0, 0, 1 + offset, 0, 0, 1 + offset, 1, 0, 0 + offset, 1, 0],
        faces: [[0, 1, 2, 3]],
    })
    const uv = mesh.attributes.add({name: 'uv', domain: AttrDomain.Corner, type: 'float2'})
    ;(uv.data as Float32Array).set([0, 0, 1, 0, 1, 1, 0, 1])
    return mesh
}

describe('joinMeshes', () => {
    it('concatenates topology without welding', () => {
        const joined = joinMeshes([{mesh: primitiveCube({size: 1})}, {mesh: primitiveCube({size: 1})}])
        expect(joined.vertsNum).toBe(16)
        expect(joined.edgesNum).toBe(24)
        expect(joined.facesNum).toBe(12)
        expect(joined.validate()).toEqual([])
    })

    it('applies a per-input matrix to positions', () => {
        const joined = joinMeshes([
            {mesh: primitiveCube({size: 1})},
            {mesh: primitiveCube({size: 1}), matrix: mat4Translation([10, 0, 0])},
        ])
        const xs = []
        for (let v = 0; v < joined.vertsNum; v++) xs.push(joined.positions[v * 3])
        expect(Math.min(...xs)).toBeCloseTo(-0.5, 5)
        expect(Math.max(...xs)).toBeCloseTo(10.5, 5)
    })

    it('carries an attribute that only one input has, defaulting the other', () => {
        const bare = MeshData.fromFaces({
            positions: [5, 0, 0, 6, 0, 0, 6, 1, 0, 5, 1, 0],
            faces: [[0, 1, 2, 3]],
        })
        const joined = joinMeshes([{mesh: uvQuad()}, {mesh: bare}])
        const uv = joined.attributes.get('uv')
        expect(uv).toBeDefined()
        // The first quad's UVs survive...
        expect(Array.from((uv!.data as Float32Array).slice(0, 8))).toEqual([0, 0, 1, 0, 1, 1, 0, 1])
        // ...and the mesh that had none contributes the type default rather than being skipped,
        // which is `lookup_or_default` in Blender's `fill_new_attribute`.
        expect(Array.from((uv!.data as Float32Array).slice(8, 16))).toEqual([0, 0, 0, 0, 0, 0, 0, 0])
    })

    it('refuses to join an attribute declared with two different types', () => {
        const a = uvQuad()
        const b = uvQuad(5)
        b.attributes.remove('uv')
        b.attributes.add({name: 'uv', domain: AttrDomain.Corner, type: 'float3'})
        expect(() => joinMeshes([{mesh: a}, {mesh: b}])).toThrow(/attribute 'uv' is/)
    })

    it('remaps material_index onto the concatenated slot list', () => {
        const a = uvQuad()
        a.materials = ['red']
        a.attributes.ensure(AttrName.materialIndex, AttrDomain.Face, 'int32')
        const b = uvQuad(5)
        b.materials = ['blue']
        const bIndex = b.attributes.ensure(AttrName.materialIndex, AttrDomain.Face, 'int32')
        ;(bIndex.data as Int32Array)[0] = 0

        const joined = joinMeshes([{mesh: a}, {mesh: b}])
        expect(joined.materials).toEqual(['red', 'blue'])
        const data = joined.attributes.get(AttrName.materialIndex)!.data as Int32Array
        expect(data[0]).toBe(0)
        expect(data[1]).toBe(1)
    })

    it('returns an empty mesh for no inputs and a plain clone for one', () => {
        expect(joinMeshes([]).isEmpty).toBe(true)
        const one = primitiveCube({size: 2})
        const joined = joinMeshes([{mesh: one}])
        expect(joined.vertsNum).toBe(one.vertsNum)
        expect(joined).not.toBe(one)
    })
})

describe('separateLooseParts', () => {
    it('splits two disconnected cubes back into two meshes', () => {
        const joined = joinMeshes([
            {mesh: primitiveCube({size: 1})},
            {mesh: primitiveCube({size: 1}), matrix: mat4Translation([10, 0, 0])},
        ])
        const parts = separateLooseParts(joined)
        expect(parts.length).toBe(2)
        for (const part of parts) {
            expect(part.vertsNum).toBe(8)
            expect(part.facesNum).toBe(6)
            expect(part.edgesNum).toBe(12)
            expect(part.validate()).toEqual([])
        }
        // Round trip: join the parts back and the result matches what we started with.
        const rejoined = joinMeshes(parts.map(mesh => ({mesh})))
        expect(rejoined.vertsNum).toBe(joined.vertsNum)
        expect(rejoined.facesNum).toBe(joined.facesNum)
    })

    it('returns one part for a connected mesh', () => {
        expect(separateLooseParts(primitiveCube({size: 1})).length).toBe(1)
    })

    it('carries attributes into each part', () => {
        const joined = joinMeshes([{mesh: uvQuad()}, {mesh: uvQuad(10)}])
        const parts = separateLooseParts(joined)
        expect(parts.length).toBe(2)
        for (const part of parts) {
            const uv = part.attributes.get('uv')!.data as Float32Array
            expect(Array.from(uv.slice(0, 8))).toEqual([0, 0, 1, 0, 1, 1, 0, 1])
        }
    })
})

describe('separateFaces', () => {
    it('takes the named faces out and leaves the rest', () => {
        const cube = primitiveCube({size: 2})
        const {separated, remaining} = separateFaces(cube, [0, 1])
        expect(separated.facesNum).toBe(2)
        expect(remaining.facesNum).toBe(4)
        expect(separated.validate()).toEqual([])
        expect(remaining.validate()).toEqual([])
    })

    it('leaves shared vertices in both halves, as Blender does', () => {
        const grid = primitiveGrid({xSegments: 2, ySegments: 1, size: 2})
        expect(grid.facesNum).toBe(2)
        const {separated, remaining} = separateFaces(grid, [0])
        // The two quads share an edge, so its two vertices appear in both results.
        expect(separated.vertsNum + remaining.vertsNum).toBe(grid.vertsNum + 2)
    })

    it('rejects a face index that does not exist', () => {
        expect(() => separateFaces(primitiveCube({size: 1}), [99])).toThrow(/out of range/)
    })
})

describe('extractSubset', () => {
    it('re-derives edges for the subset', () => {
        const cube = primitiveCube({size: 1})
        const one = extractSubset(cube, [...Array(cube.vertsNum).keys()], [0])
        expect(one.facesNum).toBe(1)
        // Only the four edges of the kept face survive; the rest joined nothing.
        expect(one.edgesNum).toBe(4)
        expect(one.validate()).toEqual([])
    })
})

describe('Codex review: join and separate keep what has no face', () => {
    it('remaps material slots of meshes without a material_index layer (all faces on slot 0)', () => {
        const red = uvQuad(0), blue = uvQuad(2)
        red.materials = ['red']
        blue.materials = ['blue']
        expect(red.attributes.get(AttrName.materialIndex)).toBeUndefined()
        const out = joinMeshes([{mesh: red}, {mesh: blue}])
        expect(out.materials).toEqual(['red', 'blue'])
        expect([...out.attributes.get(AttrName.materialIndex)!.data]).toEqual([0, 1])
    })

    // two wire edges, and a quad with a wire edge hanging off one corner
    function wires(): MeshData {
        const mesh = MeshData.fromFaces({
            positions: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 2, 2, 0, 5, 0, 0, 6, 0, 0, 8, 0, 0, 9, 0, 0],
            faces: [[0, 1, 2, 3]],
        })
        // edges 4.. : 2-4 hangs off the quad; 5-6 and 7-8 are loose wires
        const e0 = mesh.edgesNum
        mesh.resize({edges: e0 + 3})
        mesh.edgeVerts.set([2, 4, 5, 6, 7, 8], e0 * 2)
        const sharp = mesh.attributes.add({name: AttrName.sharpEdge, domain: AttrDomain.Edge, type: 'bool'})
        sharp.data[0] = 1 // a quad edge
        sharp.data[e0 + 1] = 1 // the first loose wire
        expect(mesh.validate()).toEqual([])
        return mesh
    }

    it('separates loose parts with their wire edges and edge attributes', () => {
        const parts = separateLooseParts(wires())
        expect(parts.map(p => [p.vertsNum, p.edgesNum, p.facesNum])).toEqual([[5, 5, 1], [2, 1, 0], [2, 1, 0]])
        for (const p of parts) expect(p.validate()).toEqual([])
        const sharpCount = (m: MeshData) => [...(m.attributes.get(AttrName.sharpEdge)?.data ?? [])].filter(Boolean).length
        expect(parts.map(sharpCount)).toEqual([1, 1, 0])
    })

    it('separating faces leaves loose vertices and wire edges behind, as DEL_FACES does', () => {
        const mesh = wires()
        const none = separateFaces(mesh, [])
        expect([none.remaining.vertsNum, none.remaining.edgesNum, none.remaining.facesNum]).toEqual([9, 7, 1])
        const {separated, remaining} = separateFaces(mesh, [0])
        // the quad alone, without the wire hanging off its corner
        expect([separated.vertsNum, separated.edgesNum, separated.facesNum]).toEqual([4, 4, 1])
        // the hanging wire keeps its corner vertex; both loose wires stay
        expect([remaining.vertsNum, remaining.edgesNum, remaining.facesNum]).toEqual([6, 3, 0])
        expect(separated.validate()).toEqual([])
        expect(remaining.validate()).toEqual([])
    })

    it('separates faces without copying an edge only the remaining faces use', () => {
        // two quads side by side, sharing the edge 1-4
        const grid = MeshData.fromFaces({positions: [0, 0, 0, 1, 0, 0, 2, 0, 0, 0, 1, 0, 1, 1, 0, 2, 1, 0], faces: [[0, 1, 4, 3], [1, 2, 5, 4]]})
        const {separated, remaining} = separateFaces(grid, [0])
        expect([separated.edgesNum, separated.facesNum]).toEqual([4, 1])
        expect([remaining.edgesNum, remaining.facesNum]).toEqual([4, 1])
        expect(separated.validate()).toEqual([])
        expect(remaining.validate()).toEqual([])
    })
})

describe('extractSubset keeps the edge each corner used', () => {
    it('a face keeps its own edge when a parallel wire edge comes after it', () => {
        const mesh = MeshData.fromFaces({positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], faces: [[0, 1, 2]]})
        const c0 = mesh.faceOffsets[0]
        const used = mesh.cornerEdges[c0]
        const sharp = mesh.attributes.ensure(AttrName.sharpEdge, AttrDomain.Edge, 'bool')
        sharp.data[used] = 1
        const e = mesh.edgesNum
        mesh.resize({edges: e + 1})
        mesh.edgeVerts[e * 2] = mesh.edgeVerts[used * 2]
        mesh.edgeVerts[e * 2 + 1] = mesh.edgeVerts[used * 2 + 1]
        const out = extractSubset(mesh, [0, 1, 2], [0])
        expect(out.edgesNum).toBe(4)
        expect(out.attributes.get(AttrName.sharpEdge)!.data[out.cornerEdges[out.faceOffsets[0]]]).toBe(1)
    })
})

describe('joinMeshes remaps faces when deduplicated slots leave one', () => {
    it('a face on slot 1 of [red, red] joined with [red] lands on slot 0', () => {
        const a = MeshData.fromFaces({positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], faces: [[0, 1, 2]], materialIndices: [1]})
        a.materials = ['red', 'red']
        const b = MeshData.fromFaces({positions: [2, 0, 0, 3, 0, 0, 2, 1, 0], faces: [[0, 1, 2]]})
        b.materials = ['red']
        const out = joinMeshes([{mesh: a}, {mesh: b}])
        expect(out.materials).toEqual(['red'])
        const idx = out.attributes.get(AttrName.materialIndex)
        expect(idx ? [...idx.data] : [0, 0]).toEqual([0, 0])
    })
})

describe('joinMeshes gives a material-less mesh the unnamed slot (join_materials)', () => {
    it('[red, blue] joined with a mesh without slots: its faces land on an unnamed third slot', () => {
        const a = MeshData.fromFaces({positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], faces: [[0, 1, 2]], materialIndices: [1]})
        a.materials = ['red', 'blue']
        const b = MeshData.fromFaces({positions: [2, 0, 0, 3, 0, 0, 2, 1, 0], faces: [[0, 1, 2]]})
        const out = joinMeshes([{mesh: a}, {mesh: b}])
        expect(out.materials).toEqual(['red', 'blue', ''])
        expect([...out.attributes.get(AttrName.materialIndex)!.data]).toEqual([1, 2])
    })

    it('meshes that all have no slots join without any', () => {
        const a = MeshData.fromFaces({positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], faces: [[0, 1, 2]]})
        const b = MeshData.fromFaces({positions: [2, 0, 0, 3, 0, 0, 2, 1, 0], faces: [[0, 1, 2]]})
        const out = joinMeshes([{mesh: a}, {mesh: b}])
        expect(out.materials).toEqual([])
    })
})

describe('separate and join keep the selection state', () => {
    function cubeInFaceMode() {
        const cube = primitiveCube({size: 1})
        cube.select = {mode: SelectMode.Face, activeFace: 4, history: [{type: 'face', index: 1}, {type: 'face', index: 4}]}
        return cube
    }

    it('separateFaces keeps the select mode and maps the active face and history on both parts', () => {
        const {separated, remaining} = separateFaces(cubeInFaceMode(), [0, 1])
        expect(separated.select.mode).toBe(SelectMode.Face)
        expect(remaining.select.mode).toBe(SelectMode.Face)
        // face 1 is the second separated face; face 4 is the third remaining one (2, 3, 4, 5)
        expect(separated.select.history).toEqual([{type: 'face', index: 1}])
        expect(separated.select.activeFace).toBe(-1)
        expect(remaining.select.history).toEqual([{type: 'face', index: 2}])
        expect(remaining.select.activeFace).toBe(2)
        expect(separated.validate()).toEqual([])
        expect(remaining.validate()).toEqual([])
    })

    it('separateLooseParts keeps the select mode on every part', () => {
        const two = joinMeshes([{mesh: cubeInFaceMode()}, {mesh: cubeInFaceMode(), matrix: mat4Translation(3, 0, 0)}])
        for (const part of separateLooseParts(two)) expect(part.select.mode).toBe(SelectMode.Face)
    })

    it('joinMeshes takes the first input\'s select mode and, as Blender\'s join, no history', () => {
        const joined = joinMeshes([{mesh: cubeInFaceMode()}, {mesh: primitiveCube({size: 1}), matrix: mat4Translation(3, 0, 0)}])
        expect(joined.select.mode).toBe(SelectMode.Face)
        expect(joined.select.history).toEqual([])
        expect(joined.select.activeFace).toBe(-1)
        expect(joined.validate()).toEqual([])
    })
})
