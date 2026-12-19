/**
 * Ground-truth parity for `pokeFaces` and `wireframe` against Blender's own `bmesh.ops.poke` and
 * `bmesh.ops.wireframe`.
 *
 * The expectations come from `fixtures/bmesh-ops-poke-wireframe.json`, written by
 * `fixtures/gen-bmesh-ops-fixtures.py` running inside Blender. Each case carries its input mesh as
 * explicit coordinates; this suite builds the same mesh, runs the port with the same parameters and
 * compares the result.
 *
 * What is compared, and why not more: element *order* is not reproducible across the two. Blender's
 * mempool reuses the slot of a face killed mid-operator (poke kills each face as it goes), so its
 * iteration order is not creation order. Geometry is what matters, so the comparison is the multiset
 * of vertex positions (paired within a tolerance) and the multiset of faces, each face compared as a
 * cyclic sequence of those paired vertices - which also checks winding, because a reversed face is a
 * different cyclic sequence.
 */

import {readFileSync} from 'node:fs'
import {dirname, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {describe, expect, it} from 'vitest'
import {build, compare, meshOf} from './parity'
import {pokeFaces, PokeCenterMode} from '../src/ops/poke'
import {wireframe, WireframeOptions} from '../src/ops/wireframe'

const FIXTURE = resolve(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'bmesh-ops-poke-wireframe.json')

interface Case {
    name: string
    op: 'poke' | 'wireframe' | 'poke+wireframe'
    params: Record<string, any>
    input: {positions: number[][], faces: number[][]}
    faceSubset: number[] | null
    output: {positions: number[][], faces: number[][]}
}

const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8')) as {blender: string, cases: Case[]}

const CENTER: Record<string, PokeCenterMode> = {MEAN_WEIGHTED: 'meanWeighted', MEAN: 'mean', BOUNDS: 'bounds'}

function pokeOpts(p: Record<string, any>) {
    return {
        offset: p.offset ?? 0,
        centerMode: CENTER[p.center_mode ?? 'MEAN_WEIGHTED'],
        useRelativeOffset: !!p.use_relative_offset,
    }
}

/** `bmesh.ops.wireframe` slots default to zero/false; the fixture always passes them all. */
function wireOpts(p: Record<string, any>): WireframeOptions {
    return {
        thickness: p.thickness,
        offset: p.offset,
        useReplace: !!p.use_replace,
        useBoundary: !!p.use_boundary,
        useEvenOffset: !!p.use_even_offset,
        useRelativeOffset: !!p.use_relative_offset,
        useCrease: !!p.use_crease,
        creaseWeight: p.crease_weight,
    }
}

describe(`poke and wireframe match Blender ${fixture.blender}`, () => {
    for (const c of fixture.cases) {
        it(c.name, () => {
            const {bm, faces} = build(c.input)
            const sel = c.faceSubset ? c.faceSubset.map(i => faces[i]) : faces
            if (c.op === 'poke') {
                pokeFaces(bm, sel, pokeOpts(c.params))
            } else if (c.op === 'wireframe') {
                wireframe(bm, sel, wireOpts(c.params))
            } else {
                const poked = pokeFaces(bm, sel, pokeOpts(c.params.poke))
                wireframe(bm, poked.faces, wireOpts(c.params.wireframe))
            }
            expect(bm.validate()).toEqual([])

            expect(compare(meshOf(bm), c.output)).toEqual([])
        })
    }
})
