/**
 * Materials whose surface comes out of a node group, against what Blender's glTF exporter makes of them (it reads a
 * material with its groups opened, `InlineShaderNodes`): `node-groups-5.3.blend` and `blender/node-groups-5.3.json`,
 * both from `blender/gen-node-groups.py`. A Principled BSDF inside a group, an image reaching it through the group's
 * input (and a Reroute and a Mix inside), the group's own input values, one group used by two materials with
 * different values, and a group inside a group. The shader ball of the bug log's T15 is the same setup.
 */
import {readFileSync} from 'node:fs'
import {dirname, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {describe, expect, it} from 'vitest'
import * as THREE from 'three'
import {fixturePath, loadBlend} from './fixtures'
import {createMaterial} from '../src/loader/material'
import {createCtx} from '../src/loader/ctx'

const FILE = fixturePath('node-groups-5.3.blend')
const TRUTH = JSON.parse(readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), 'blender', 'node-groups-5.3.json'), 'utf8')) as
    {blender: string, materials: Record<string, {baseColorTexture: string | null, baseColorFactor: number[], roughnessFactor: number, metallicFactor: number}>}

describe.skipIf(!FILE)(`materials through node groups, as Blender ${TRUTH.blender}'s glTF exporter reads them`, () => {
    for (const [name, want] of Object.entries(TRUTH.materials)) {
        it(name, async() => {
            const blend = await loadBlend(FILE!)
            const ctx: any = createCtx(THREE as any)
            ctx.loadExternalTexture = (path: string) => Object.assign(new THREE.Texture(), {name: path.replace(/^.*\//, '')})
            const mat = blend.objects.Material.find((m: any) => m.aname === name)
            const m: any = createMaterial(mat, ctx)
            expect(m.map?.name ?? null).toBe(want.baseColorTexture)
            if (!want.baseColorTexture) expect(m.color.toArray()).toEqual(want.baseColorFactor.slice(0, 3).map(c => expect.closeTo(c, 5)))
            expect(m.roughness).toBeCloseTo(want.roughnessFactor, 5)
            expect(m.metalness).toBeCloseTo(want.metallicFactor, 5)
        })
    }
})
