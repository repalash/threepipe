import {describe, expect, it} from 'vitest'
import {primitiveCube} from '../generate/primitives'
import {measureMesh} from '../analysis/measure'
import {AttrDomain} from '../constants'
import {meshFlipFaces} from './flipFaces'

describe('meshFlipFaces (bke::mesh_flip_faces)', () => {
    it('turns every face over: the volume changes sign, twice gives the mesh back', () => {
        const cube = primitiveCube({size: 2})
        const before = measureMesh(cube).volume
        expect(before).toBeCloseTo(8)
        const verts = Array.from(cube.cornerVerts), edges = Array.from(cube.cornerEdges)
        meshFlipFaces(cube)
        expect(measureMesh(cube).volume).toBeCloseTo(-8)
        // the first corner of each face stays, the rest reverse
        const fo = cube.faceOffsets
        for (let f = 0; f < cube.facesNum; f++) {
            expect(cube.cornerVerts[fo[f]]).toBe(verts[fo[f]])
            const n = fo[f + 1] - fo[f]
            for (let j = 1; j < n; j++) expect(cube.cornerVerts[fo[f] + j]).toBe(verts[fo[f] + n - j])
        }
        // each corner's edge still joins it to the next corner of its face
        for (let f = 0; f < cube.facesNum; f++) {
            const n = fo[f + 1] - fo[f]
            for (let j = 0; j < n; j++) {
                const c = fo[f] + j, d = fo[f] + (j + 1) % n, e = cube.cornerEdges[c]
                const ev = [cube.edgeVerts[e * 2], cube.edgeVerts[e * 2 + 1]].sort()
                expect(ev).toEqual([cube.cornerVerts[c], cube.cornerVerts[d]].sort())
            }
        }
        meshFlipFaces(cube)
        expect(Array.from(cube.cornerVerts)).toEqual(verts)
        expect(Array.from(cube.cornerEdges)).toEqual(edges)
    })

    it('moves corner attributes with their corners, and flips only the faces asked for', () => {
        const cube = primitiveCube({size: 2})
        const uv = cube.attributes.ensure('uv', AttrDomain.Corner, 'float2').data as Float32Array
        for (let c = 0; c < cube.cornersNum; c++) { uv[c * 2] = c; uv[c * 2 + 1] = -c }
        const verts = Array.from(cube.cornerVerts)
        meshFlipFaces(cube, [0])
        const fo = cube.faceOffsets
        // a corner's uv still belongs to the same vertex it did
        for (let c = fo[0]; c < fo[1]; c++) {
            const was = verts.indexOf(cube.cornerVerts[c], fo[0])
            expect([uv[c * 2], uv[c * 2 + 1]]).toEqual([was, -was])
        }
        // face 1 untouched
        for (let c = fo[1]; c < fo[2]; c++) expect(cube.cornerVerts[c]).toBe(verts[c])
    })
})
