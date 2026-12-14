/**
 * Whole modifier stacks against Blender, through the importer (`createMesh`): `modifier-stacks-5.3.blend` and Blender
 * 5.3's evaluated meshes of its objects (`blender/modifier-stacks-5.3.json`, both from `blender/gen-modifier-stacks.py`),
 * one object for each of blend-importer 0.4.0's known limitations:
 * - Subdivision after Mirror, Array and Solidify, on the faces those modifiers make (0.4.0 subdivided their triangles);
 * - Simple Subdivision then Solidify on two faces that only touch: they stay apart, a rim between them;
 * - an Array merging a smooth curved strip: smooth at the joins (0.4.0 kept each copy's normals: creases);
 * - a Mirror of a roof with its ridge on the plane: split where the ridge is sharp, smooth where not.
 * Compared: the triangle count (every face here is a quad), the vertex positions, and each corner's position and normal
 * (Blender's corner normals) against the render vertices.
 */
import {readFileSync} from 'node:fs'
import {dirname, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {describe, expect, it} from 'vitest'
import * as THREE from 'threepipe'
import {fixturePath, loadBlend} from './fixtures'
import {createMesh} from '../src/loader/mesh'
import {createCtx} from '../src/loader/ctx'

const FILE = fixturePath('modifier-stacks-5.3.blend')
const TRUTH = JSON.parse(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), 'blender', 'modifier-stacks-5.3.json'), 'utf8')) as
    {blender: string, objects: Record<string, {faces: number, positions: number[][], corners: number[][]}>}

const POS = 1e-4, NOR = 2e-3

describe.skipIf(!FILE)(`modifier stacks as Blender ${TRUTH.blender} evaluates them`, () => {
    for (const [name, want] of Object.entries(TRUTH.objects)) {
        it(name, async() => {
            const blend = await loadBlend(FILE!)
            const o = (blend.objects.Object ?? []).find((x: any) => x.id?.name === 'OB' + name)
            const g = (createMesh(o, new WeakMap(), createCtx(THREE) as any) as any).geometry
            // the render vertices in Blender's axes (three's (x, y, z) is Blender's (x, -z, y))
            const p = g.attributes.position, n = g.attributes.normal
            const verts = Array.from({length: p.count}, (_, v) => [p.getX(v), -p.getZ(v), p.getY(v), n.getX(v), -n.getZ(v), n.getY(v)])

            expect(g.index.count / 3).toBe(want.faces * 2)
            const key = (v: number[]) => v.slice(0, 3).map(c => Math.round(c / POS / 10) * POS * 10).join(',') // 1e-3 grid
            expect([...new Set(verts.map(key))].sort()).toEqual([...new Set(want.positions.map(key))].sort())

            const close = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < POS
                && Math.hypot(a[3] - b[3], a[4] - b[4], a[5] - b[5]) < NOR
            const missing = want.corners.filter(c => !verts.some(v => close(v, c)))
            const extra = verts.filter(v => !want.corners.some(c => close(v, c)))
            expect({missing: missing.slice(0, 5), extra: extra.slice(0, 5)}).toEqual({missing: [], extra: []})
        })
    }
})
