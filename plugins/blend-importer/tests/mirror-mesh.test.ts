/**
 * The Mirror modifier on polygon meshes (`mirrorMesh`) against Blender's evaluated meshes. `blender/mirror-cases-5.3.json`
 * is written by `blender/gen-mirror-cases.py` (Blender 5.3): each case an object at the origin with one Mirror
 * modifier: merge on and off, a gap, three axes on a box in the corner of the planes (faces that land on each other
 * are dropped), Flip U/V with offsets, UDIM flipping, a vertex at the merge distance, an n-gon. Every input has a UV
 * map that differs per face, faces on two material slots, flat faces and sharp edges, one of them in the mirror plane.
 */
import {readFileSync} from 'node:fs'
import {dirname, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {describe, expect, it} from 'vitest'
import {arraysOf, compare, MeshArrays, meshFromArrays} from './meshParity'
import {mirrorMesh} from '../src/loader/modifiers'

const FIXTURE = resolve(dirname(fileURLToPath(import.meta.url)), 'blender', 'mirror-cases-5.3.json')
const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8')) as {blender: string, cases: {name: string, dna: any, input: MeshArrays, output: MeshArrays}[]}

describe(`Mirror on MeshData matches Blender ${fixture.blender}`, () => {
    for (const c of fixture.cases) {
        it(c.name, () => {
            const warnings: string[] = []
            const out = mirrorMesh(meshFromArrays(c.input), c.dna, m => warnings.push(m))
            expect(out.validate()).toEqual([])
            expect(compare(arraysOf(out), c.output)).toEqual([])
            expect(warnings).toEqual([])
        })
    }
})
