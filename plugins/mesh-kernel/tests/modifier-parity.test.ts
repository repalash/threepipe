/**
 * Ground-truth parity for the Array modifier port (`arrayGeometry`) and the Solidify modifier's Simple mode
 * (`solidify`) against Blender's own evaluated meshes.
 *
 * The expectations come from `fixtures/modifiers-array-solidify.json`, written by `fixtures/gen-modifier-fixtures.py`
 * running inside Blender: each case is an object at the origin with an identity transform and one modifier, so the
 * modifier's input is the object's mesh as written and its output is the evaluated mesh. The settings are stored under
 * the kernel's option names. The comparison is geometry, not element order (`parity.ts`), and per face its material
 * slot and the UV of each corner (every input has a UV map that differs per face, and faces on two of three slots).
 */
import {readFileSync} from 'node:fs'
import {dirname, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {describe, expect, it} from 'vitest'
import {buildMesh, buildMeshData, compare, meshDataOf, meshOf, MeshArrays, TOL} from './parity'
import {arrayGeometry, ArrayOptions} from '../src/generate/array'
import {solidify, SolidifyOptions} from '../src/ops/solidify'
import {solidifyMeshData} from '../src/ops/solidifyMesh'

const FIXTURE = resolve(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'modifiers-array-solidify.json')

interface Case {
    name: string
    op: 'array' | 'solidify'
    params: Record<string, any>
    input: MeshArrays
    output: MeshArrays
}

const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8')) as {blender: string, cases: Case[]}

function arrayOpts(p: Record<string, any>): ArrayOptions {
    const {objectOffset, ...rest} = p
    return {...rest, ...(objectOffset ? {objectOffset} : {})} as ArrayOptions
}

describe(`the Array and Solidify modifiers match Blender ${fixture.blender}`, () => {
    for (const c of fixture.cases) {
        it(`${c.name} (${c.op})`, () => {
            const {bm, faces} = buildMesh(c.input)
            if (c.op === 'array') arrayGeometry(bm, {faces}, arrayOpts(c.params))
            else solidify(bm, faces, c.params as SolidifyOptions)
            expect(bm.validate()).toEqual([])
            expect(compare(meshOf(bm), c.output)).toEqual([])
        })
    }
})

// The same Solidify cases through the port on MeshData's arrays (`solidifyMeshData`), which the importer uses. It
// lays its result out as Blender does, so besides the geometry the order is checked too: vertex i at Blender's vertex
// i, edge i, and face i with Blender's face i's corners from the same first corner (which decides how a quad is split).
describe(`solidifyMeshData matches Blender ${fixture.blender}`, () => {
    for (const c of fixture.cases.filter(k => k.op === 'solidify')) {
        it(c.name, () => {
            const out = solidifyMeshData(buildMeshData(c.input), c.params as SolidifyOptions)
            expect(out.validate()).toEqual([])
            const got = meshDataOf(out)
            expect(compare(got, c.output)).toEqual([])
            const far = got.positions.flatMap((p, i) => p.some((x, k) => Math.abs(x - c.output.positions[i][k]) > TOL) ? [i] : [])
            expect(far, 'vertices out of Blender\'s order').toEqual([])
            expect(got.edges).toEqual(c.output.edges)
            expect(got.faces).toEqual(c.output.faces)
        })
    }
})
