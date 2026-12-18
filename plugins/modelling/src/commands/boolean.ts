/**
 * `boolean`: Blender's Boolean (Manifold solver) between document objects, applied to the target.
 *
 * The cutters are placed by their world transforms relative to the target (as the Boolean modifier places its
 * operand objects), their evaluated meshes are used (modifiers included), and the result replaces the target's
 * master mesh, through the kernel's port of `mesh_boolean_manifold.cc`. Materials follow the modifier's default
 * "Index Based" mode: cutter faces take the target's slot with the same index, or the target's slot holding the same
 * material.
 */

import {Matrix4} from 'threepipe'
import {AttrName, materialRemapIndexBased, meshBooleanManifold, Mat4} from '@threepipe/mesh-kernel'
import type {BooleanOperation} from '@threepipe/mesh-kernel'
import {CommandDefinition, S, schema} from './types'
import {readTarget} from './params'
import {loadManifold} from '../manifold'

const OPERATIONS = ['DIFFERENCE', 'UNION', 'INTERSECT']

export const booleanCommand: CommandDefinition = {
    op: 'boolean',
    summary: 'Cut, merge or intersect objects (Blender\'s Boolean, Manifold solver).',
    description:
        'Cuts holes, recesses, ports and slots into a part, or merges parts into one solid, with the same Manifold '
        + 'solver Blender uses. `object` is the target, `with` the cutter objects (placed where they are in the scene). '
        + '`DIFFERENCE` removes the cutters\' volume, `UNION` merges, `INTERSECT` keeps the overlap. Both sides must be '
        + 'closed and manifold (a single quad cutter is allowed for DIFFERENCE: it trims along its plane). '
        + 'Cut faces keep their source faces\' attributes; new corners interpolate UVs within their source face. '
        + '`cutters` decides what happens to the cutter objects afterwards: `delete` (default), `hide`, or `keep`.',
    mutates: true,
    schema: schema({
        object: S.objectRef('The target object, whose mesh is replaced by the result.'),
        with: S.objectRef('The cutter object(s). `prefix*` works.'),
        operation: S.enum('DIFFERENCE (default), UNION or INTERSECT.', OPERATIONS),
        cutters: S.enum('What to do with the cutters afterwards: delete (default), hide or keep.', ['delete', 'hide', 'keep']),
    }, ['object', 'with']),

    async run(p: Record<string, unknown>, ctx) {
        const target = readTarget(p, ctx.doc)
        const cutters = ctx.doc.resolve(p.with as string | string[]).filter(e => e !== target)
        if (!cutters.length) throw new Error('`with` matched no other object')
        const operation = ((p.operation as string | undefined) ?? 'DIFFERENCE') as BooleanOperation
        if (!OPERATIONS.includes(operation)) throw new Error(`unknown operation "${operation}" - use ${OPERATIONS.join(', ')}`)
        const api = await loadManifold()

        target.object.updateMatrixWorld(true)
        const toLocal = new Matrix4().copy(target.object.matrixWorld as Matrix4).invert()
        const transforms: Mat4[] = [new Matrix4().identity().toArray()]
        for (const c of cutters) {
            c.object.updateMatrixWorld(true)
            transforms.push(new Matrix4().multiplyMatrices(toLocal, c.object.matrixWorld as Matrix4).toArray())
        }
        const meshes = [target.mesh, ...cutters.map(c => c.evaluated)]
        // the modifier's default "Index Based" materials (MOD_boolean.cc:442)
        const remaps = [[], ...cutters.map(c => materialRemapIndexBased(target.mesh.materials, c.evaluated.materials))]
        const result = meshBooleanManifold(api, meshes, operation, transforms, remaps)
        if (result.error !== 'NONE' || !result.mesh) {
            const which = result.nonManifoldMeshIndices.map(i => i === 0 ? target.name : cutters[i - 1].name)
            throw new Error(result.error === 'NON_MANIFOLD'
                ? `boolean needs closed, manifold meshes; not manifold: ${which.join(', ')} (check with validate)`
                : result.error === 'RESULT_TOO_BIG' ? 'the boolean result is too large' : 'the boolean failed')
        }
        // Index Based materials map every operand face onto the target's own slots, and Blender renders the result
        // through the object's material slots, which the boolean leaves as they were: keep the target's slot list
        // (the mesh-level result lists the joined union, MOD_boolean.cc / mesh_boolean_manifold.cc copy it from
        // the joined mesh). A face indexing past it would mean a remap we did not ask for - then keep the union.
        const keep = target.mesh.materials.length ? target.mesh.materials : null
        const idx = result.mesh.attributes.get(AttrName.materialIndex)?.data
        if (keep && !(idx && Array.prototype.some.call(idx, (i: number) => i >= keep.length))) result.mesh.materials = [...keep]
        ctx.doc.setMesh(target, result.mesh)
        const mode = (p.cutters as string | undefined) ?? 'delete'
        for (const c of cutters) {
            if (mode === 'delete') ctx.doc.remove(c)
            else if (mode === 'hide') { ctx.doc.record(c); c.object.visible = false }
        }
        return {
            objects: [target.name, ...cutters.map(c => c.name)],
            data: {operation, verts: result.mesh.vertsNum, faces: result.mesh.facesNum, intersectingEdges: result.intersectingEdges.length, cutters: mode},
        }
    },
}

export const booleanCommands = [booleanCommand]
