/**
 * Ground-truth parity for what the editing operators carry onto the elements they make: UVs, material slots, flat
 * faces, sharp edges and seams, against Blender's own `bmesh.ops` (`fixtures/edit-ops.json`, written by
 * `fixtures/gen-edit-ops-fixtures.py`). Compared as geometry (`parity.ts`), so element order doesn't matter.
 */
import {readFileSync} from 'node:fs'
import {dirname, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {describe, expect, it} from 'vitest'
import {buildMesh, compare, meshOf, MeshArrays} from './parity'
import {extrudeFaceRegion} from '../src/ops/extrude'

const FIXTURE = resolve(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'edit-ops.json')

interface Case {
    name: string
    op: 'extrudeFaceRegion'
    faces: number[]
    move: number[]
    input: MeshArrays
    output: MeshArrays
}

const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8')) as {blender: string, cases: Case[]}

describe(`editing operators carry data as Blender ${fixture.blender} does`, () => {
    for (const c of fixture.cases) {
        it(`${c.name} (${c.op})`, () => {
            const {bm, faces} = buildMesh(c.input)
            const res = extrudeFaceRegion(bm, c.faces.map(i => faces[i]))!
            for (const v of res.verts) {
                v.x += c.move[0]
                v.y += c.move[1]
                v.z += c.move[2]
            }
            expect(bm.validate()).toEqual([])
            expect(compare(meshOf(bm), c.output)).toEqual([])
        })
    }
})
