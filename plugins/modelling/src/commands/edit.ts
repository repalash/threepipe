/**
 * Commands that change existing geometry: `vertices`, `transform`, `array`, `duplicate`, `mirror`,
 * `delete`.
 *
 * The distinction that matters here is object transform versus mesh edit. `transform` with no
 * element list moves the object - its position, rotation and scale - and leaves vertex ids alone.
 * `transform` with a `verts` or `faces` list edits the topology in place. Both are what a modeller
 * means by "move it", and conflating them is how vertex ids stop meaning anything halfway through a
 * session.
 */

import {Matrix4, Quaternion, Vector3} from 'threepipe'
import {
    arrayCurve,
    arrayLinear,
    arrayRadial,
    averageFaceNormal,
    BM_FROM_MESH_NORMALS,
    bmFromMesh,
    bmToMesh,
    deleteSelection,
    DeleteContext,
    edgeSelectSet,
    extrudeFaceRegion,
    faceSelectSet,
    joinMeshes,
    meshFlipFaces,
    Mat4,
    removeDoubles,
    mirrorGeometry,
    separateFaces,
    separateLooseParts,
    selectNone,
    translateVerts,
    Vec3,
    vertSelectSet,
} from '@threepipe/mesh-kernel'
import {CommandDefinition, S, schema} from './types'
import {checkModifier} from '../modifiers'
import {
    meshBounds,
    readPoints,
    readTarget,
    readTargets,
    readVec3,
    readVertSelection,
    transformMatrix,
    transformMeshVerts,
    transformObject,
    Vec3Tuple,
} from './params'

const AXES = ['x', 'y', 'z'] as const

/** Every element of a BMesh, which is what an array or mirror over a whole object operates on. */
const allOf = (bm: ReturnType<typeof bmFromMesh>) =>
    ({verts: [...bm.verts], edges: [...bm.edges], faces: [...bm.faces]})

export const verticesCommand: CommandDefinition = {
    op: 'vertices',
    summary: 'Move individual vertices of one object by index.',
    description:
        'Vertex indices are stable for the lifetime of an object unless a command changes its '
        + 'topology (`array`, `mirror`). `inspect` with `detail` lists them. This is the command '
        + 'that turns a box into a sloped armour plate or a tapered hull.',
    mutates: true,
    schema: schema({
        object: S.objectRef('The object to edit.'),
        objects: S.objectRef('Alias for `object`.'),
        verts: S.array(
            'Entries of `[index, x, y, z]`, or `{id, position}`. Positions are in object space.',
            {}, {minItems: 1}),
        relative: S.boolean('Treat the positions as offsets from where the vertices are now.'),
    }, ['verts']),

    run(p: Record<string, unknown>, ctx) {
        const entry = readTarget(p, ctx.doc)
        const mesh = entry.mesh.clone()
        const pos = mesh.positions
        const relative = p.relative === true
        const list = p.verts as unknown[]

        let touched = 0
        for (const raw of list) {
            let id: number
            let xyz: Vec3Tuple
            if (Array.isArray(raw)) {
                if (raw.length !== 4) throw new Error('each vertex entry must be [index, x, y, z]')
                id = raw[0] as number
                xyz = [raw[1] as number, raw[2] as number, raw[3] as number]
            } else if (raw && typeof raw === 'object') {
                const o = raw as Record<string, unknown>
                id = (o.id ?? o.index) as number
                xyz = readVec3(o.position ?? o.offset, [0, 0, 0], 'position')
            } else {
                throw new Error('each vertex entry must be [index, x, y, z] or {id, position}')
            }
            if (!Number.isInteger(id) || id < 0 || id >= mesh.vertsNum) {
                throw new Error(`vertex ${id} is out of range - "${entry.name}" has ${mesh.vertsNum}`)
            }
            for (let k = 0; k < 3; k++) {
                pos[id * 3 + k] = relative ? pos[id * 3 + k] + xyz[k] : xyz[k]
            }
            touched++
        }

        ctx.doc.setMesh(entry, mesh)
        return {objects: [entry.name], data: {moved: touched, bounds: meshBounds(mesh)}}
    },
}

export const transformCommand: CommandDefinition = {
    op: 'transform',
    summary: 'Move, rotate or scale objects, or a selected subset of their vertices.',
    description:
        'With no `verts` or `faces`, this changes the object transform and vertex ids are '
        + 'untouched. With either, it edits the mesh in place - which is what you want for tapering '
        + 'a roof or flaring a bracket, and what you do not want for placing a part.\n\n'
        + '`pivot` is the point everything happens about; it defaults to the object origin, and '
        + '`pivot: "center"` uses the bounding-box centre. An `[x, y, z]` pivot is a world point when the object '
        + 'moves, and a point in the object\'s own space when `verts` or `faces` move.',
    mutates: true,
    schema: schema({
        object: S.objectRef('Objects to transform. A name, a list, `prefix*` or `*`.'),
        objects: S.objectRef('Alias for `object`.'),
        move: S.vec3('Translation.'),
        rotate: S.vec3('Euler XYZ rotation in radians.'),
        angle: S.number('Rotation about `axis`, in radians. An alternative to `rotate`.'),
        axis: S.enum('Axis for `angle`.', AXES),
        scale: S.vec3('Scale factor. A single number scales uniformly.'),
        pivot: {
            description: 'Point to transform about: `[x, y, z]`, or `"center"` for the bounds centre.',
            oneOf: [{type: 'array', items: {type: 'number'}, minItems: 3, maxItems: 3},
                {type: 'string', enum: ['center', 'origin']}],
        },
        verts: S.indices('Vertex indices to move instead of the whole object.'),
        faces: S.indices('Face indices; their vertices are moved.'),
    }),

    run(p: Record<string, unknown>, ctx) {
        const targets = readTargets(p, ctx.doc)
        const rotate = p.angle !== undefined
            ? axisAngleToEuler((p.axis as 'x' | 'y' | 'z') ?? 'y', p.angle as number)
            : readVec3(p.rotate, [0, 0, 0], 'rotate')
        const move = readVec3(p.move, [0, 0, 0], 'move')
        const scale = readVec3(p.scale, [1, 1, 1], 'scale')
        const elementEdit = p.verts !== undefined || p.faces !== undefined

        const changed: string[] = []
        for (const entry of targets) {
            const pivot = resolvePivot(p.pivot, entry, !elementEdit)
            const matrix = transformMatrix({move, rotate, scale, pivot})

            if (elementEdit) {
                const mesh = entry.mesh.clone()
                const selection = readVertSelection(p, mesh)
                transformMeshVerts(mesh, matrix, selection)
                ctx.doc.setMesh(entry, mesh)
            } else {
                ctx.doc.record(entry)
                transformObject(entry, matrix)
            }
            changed.push(entry.name)
        }
        if (!changed.length) ctx.warn('the command matched no objects')
        return {objects: changed, data: {mode: elementEdit ? 'mesh' : 'object', count: changed.length}}
    },
}

function axisAngleToEuler(axis: 'x' | 'y' | 'z', angle: number): Vec3Tuple {
    return axis === 'x' ? [angle, 0, 0] : axis === 'z' ? [0, 0, angle] : [0, angle, 0]
}

/**
 * The pivot in the space the transform happens in: the parent's (world) space when the object moves, the mesh's own
 * space when its vertices move. `origin` (the default) is the object origin and `center` its bounds centre in either.
 */
function resolvePivot(value: unknown, entry: import('../document').ModellingEntry, objectMode: boolean): Vec3Tuple {
    if (value === 'center' || value === 'origin' || value === undefined) {
        const local = value === 'center' ? meshBounds(entry.mesh).center : [0, 0, 0] as Vec3Tuple
        if (!objectMode) return local
        entry.object.updateMatrix()
        return new Vector3(...local).applyMatrix4(entry.object.matrix).toArray() as Vec3Tuple
    }
    return readVec3(value, [0, 0, 0], 'pivot')
}

export const arrayCommand: CommandDefinition = {
    op: 'array',
    summary: 'Repeat an object\'s geometry - in a line, around a pivot, or along a path.',
    description:
        'Three modes, chosen by which parameters are present: `step` gives a linear array, `angle` a '
        + 'radial one, `path` a curve array whose copies follow the local tangent.\n\n'
        + 'A radial array also takes `step`, added to every copy as it turns - Blender\'s Constant '
        + 'Offset combined with an Object Offset rotation. Along the axis it is a rise per copy, so '
        + '`{angle: 4 * PI, count: 24, step: [0, 0.2, 0]}` is two turns of a spiral staircase.\n\n'
        + 'Copies land in the same mesh by default and are welded where they meet, so a chain of '
        + 'track shoes is one continuous surface rather than a pile of loose boxes. Set '
        + '`into: "objects"` to get separate objects instead.',
    mutates: true,
    schema: schema({
        object: S.objectRef('Objects to array.'),
        objects: S.objectRef('Alias for `object`.'),
        count: S.integer('How many copies in total, including the original.', {minimum: 1}),
        step: S.vec3('Offset between copies, for a linear array; for a radial one, the offset added per '
            + 'copy as it turns (a rise, when along `axis`).'),
        angle: S.number('Total sweep in radians for a radial array. Defaults to a full turn.'),
        axis: S.enum('Rotation axis for a radial array. Default `y`.', AXES),
        pivot: S.vec3('Centre of a radial array, in the object\'s own space (its origin is [0, 0, 0]), as Blender\'s '
            + 'Array modifier turns about the object; for a world point, `applyTransform` the object first.'),
        path: S.array('Path for a curve array.', S.vec3('A point.')),
        closed: S.boolean('Treat the path as a closed loop.'),
        merge: S.boolean('Weld vertices where neighbouring copies meet. Default true.'),
        mergeThreshold: S.number('Weld distance. Default 0.001.'),
        into: S.enum('`mesh` bakes copies into the object; `objects` makes separate objects.',
            ['mesh', 'objects']),
        live: S.boolean('Add this as a live modifier instead of baking it, so the master stays '
            + 'editable and every copy follows it. See the `modifier` command.'),
        name: S.string('Base name when `into` is `objects`.'),
    }, ['count']),

    run(p: Record<string, unknown>, ctx) {
        const targets = readTargets(p, ctx.doc)
        const count = p.count as number
        if (count < 1) throw new Error('count must be at least 1')
        const merge = p.merge === undefined ? true : p.merge as boolean
        const mergeThreshold = (p.mergeThreshold as number) ?? 0.001
        const into = (p.into as string) ?? 'mesh'

        const mode = p.path ? 'curve' : p.angle !== undefined || p.pivot !== undefined ? 'radial' : 'linear'
        if (mode === 'linear' && p.step === undefined) {
            throw new Error('a linear array needs a `step` offset; use `angle` for a radial array '
                + 'or `path` for a curve array')
        }

        const changed: string[] = []
        for (const entry of targets) {
            if (p.live) {
                ctx.doc.record(entry)
                const spec = {
                    type: 'array' as const,
                    mode: mode as 'linear' | 'radial' | 'curve',
                    count,
                    step: p.step !== undefined ? readVec3(p.step, [0, 0, 0], 'step') as Vec3 : undefined,
                    angle: p.angle as number | undefined,
                    axis: axisVector((p.axis as 'x' | 'y' | 'z') ?? 'y'),
                    pivot: p.pivot !== undefined ? readVec3(p.pivot, [0, 0, 0], 'pivot') as Vec3 : undefined,
                    path: p.path ? readPoints(p.path, 'path') as Vec3[] : undefined,
                    closed: p.closed as boolean | undefined,
                    merge,
                    mergeThreshold,
                }
                checkModifier(spec)
                entry.modifiers.push(spec)
                ctx.doc.rebake(entry)
                changed.push(entry.name)
                continue
            }
            if (into === 'objects') {
                changed.push(...arrayAsObjects(ctx, entry, p, mode, count))
                continue
            }
            const bm = bmFromMesh(entry.mesh, BM_FROM_MESH_NORMALS)
            const input = allOf(bm)
            if (mode === 'linear') {
                arrayLinear(bm, input, {
                    count, step: readVec3(p.step, [0, 0, 0], 'step') as Vec3, merge, mergeThreshold,
                })
            } else if (mode === 'radial') {
                arrayRadial(bm, input, {
                    count,
                    angle: (p.angle as number) ?? Math.PI * 2,
                    axis: axisVector((p.axis as 'x' | 'y' | 'z') ?? 'y'),
                    pivot: readVec3(p.pivot, [0, 0, 0], 'pivot') as Vec3,
                    step: p.step !== undefined ? readVec3(p.step, [0, 0, 0], 'step') as Vec3 : undefined,
                    merge,
                })
            } else {
                arrayCurve(bm, input, {
                    path: readPoints(p.path, 'path') as Vec3[],
                    count,
                    closed: p.closed as boolean | undefined,
                })
            }
            ctx.doc.setMesh(entry, bmToMesh(bm))
            changed.push(entry.name)
        }
        const data = targets.length === 1 && into === 'mesh' ? {
            mode, count,
            verts: ctx.doc.require(changed[0]).mesh.vertsNum,
            faces: ctx.doc.require(changed[0]).mesh.facesNum,
        } : {mode, count, objects: changed.length}
        return {objects: changed, data}
    },
}

function axisVector(axis: 'x' | 'y' | 'z'): Vec3 {
    return axis === 'x' ? [1, 0, 0] : axis === 'z' ? [0, 0, 1] : [0, 1, 0]
}

/** The `into: "objects"` path: real scene objects rather than one welded mesh. */
function arrayAsObjects(
    ctx: {doc: import('../document').ModellingDocument, warn(m: string): void},
    entry: import('../document').ModellingEntry,
    p: Record<string, unknown>, mode: string, count: number,
): string[] {
    const made: string[] = []
    const base = (p.name as string) ?? entry.name
    const step = readVec3(p.step, [0, 0, 0], 'step')
    const pivot = readVec3(p.pivot, [0, 0, 0], 'pivot')
    const angle = (p.angle as number) ?? Math.PI * 2
    const axis = axisVector((p.axis as 'x' | 'y' | 'z') ?? 'y')

    entry.object.updateMatrix()
    const source = entry.object.matrix.clone()
    let sheared = false
    for (let i = 1; i < count; i++) {
        const m = new Matrix4()
        if (mode === 'radial') {
            // The same per-copy matrix the baked array accumulates, (T * R)^i (MOD_array.cc).
            const once = new Matrix4().makeTranslation(step[0], step[1], step[2])
                .multiply(new Matrix4().makeTranslation(pivot[0], pivot[1], pivot[2]))
                .multiply(new Matrix4().makeRotationAxis(new Vector3(...axis), angle / count))
                .multiply(new Matrix4().makeTranslation(-pivot[0], -pivot[1], -pivot[2]))
            for (let k = 0; k < i; k++) m.premultiply(once)
        } else {
            m.makeTranslation(step[0] * i, step[1] * i, step[2] * i)
        }
        // The copies land where the baked array's would: the per-copy matrix is in the object's own space, so a
        // copy's transform is source * m. With a non-uniform scale that product has shear, which a position,
        // rotation and scale cannot hold: then m goes into the copy's mesh and the copy keeps the source transform.
        // That mesh is the source's evaluated one, so its modifier stack is baked in first: re-running a
        // position-dependent modifier (a mirror about a centre) on the turned mesh would give another shape.
        const target = source.clone().multiply(m)
        const pos = new Vector3(), quat = new Quaternion(), scl = new Vector3()
        target.decompose(pos, quat, scl)
        const exact = new Matrix4().compose(pos, quat, scl).elements
            .every((v, k) => Math.abs(v - target.elements[k]) <= 1e-9 * Math.max(1, Math.abs(target.elements[k])))
        // realized as the `modifier` command's apply does: instances a geometry-nodes modifier makes live outside
        // `evaluated`, and would be lost
        const mesh = exact ? entry.mesh.clone()
            : (entry.evaluatedRealize ? entry.evaluatedRealize(entry.evaluated) : entry.evaluated).clone()
        if (!exact) {
            transformMeshVerts(mesh, m, null)
            sheared = true
        }
        const copy = ctx.doc.add(mesh, {name: ctx.doc.uniqueName(base)})
        if (exact && entry.modifiers.length) {
            copy.modifiers = entry.modifiers.map(mod => ({...mod}))
            ctx.doc.rebake(copy)
        }
        if (exact) {
            copy.object.position.copy(pos)
            copy.object.quaternion.copy(quat)
            copy.object.scale.copy(scl)
        } else {
            copy.object.position.copy(entry.object.position)
            copy.object.quaternion.copy(entry.object.quaternion)
            copy.object.scale.copy(entry.object.scale)
        }
        copy.object.updateMatrix()
        copy.object.setDirty?.()
        made.push(copy.name)
    }
    if (sheared) {
        ctx.warn(`"${entry.name}" has a non-uniform scale, so a turned copy cannot be a transform of it: each copy's turn `
            + 'is in its mesh, with its modifier stack applied, and the copies keep the source transform '
            + '(applyTransform the source first for copies that each carry their own rotation and live modifiers)')
    }
    return made
}

export const duplicateCommand: CommandDefinition = {
    op: 'duplicate',
    summary: 'Copy objects, optionally offset, rotated, or repeated.',
    description:
        'The copies are independent objects with their own topology, which is what you want for '
        + 'kit-bashing - mirror a whole road-wheel assembly to the other side of a hull and then '
        + 'edit one of them without touching the other.',
    mutates: true,
    schema: schema({
        object: S.objectRef('Objects to copy.'),
        objects: S.objectRef('Alias for `object`.'),
        move: S.vec3('Offset applied to each copy.'),
        rotate: S.vec3('Euler XYZ rotation applied to each copy.'),
        angle: S.number('Rotation about `axis`, an alternative to `rotate`.'),
        axis: S.enum('Axis for `angle`.', AXES),
        scale: S.vec3('Scale applied to each copy. Use -1 on an axis to mirror.'),
        pivot: S.vec3('Point the rotation and scale happen about.'),
        count: S.integer('How many copies to make. Each is offset one step further. Default 1.',
            {minimum: 1}),
        name: S.string('Base name for the copies. Defaults to the source name.'),
    }),

    run(p: Record<string, unknown>, ctx) {
        const targets = readTargets(p, ctx.doc)
        const count = (p.count as number) ?? 1
        const move = readVec3(p.move, [0, 0, 0], 'move')
        const rotate = p.angle !== undefined
            ? axisAngleToEuler((p.axis as 'x' | 'y' | 'z') ?? 'y', p.angle as number)
            : readVec3(p.rotate, [0, 0, 0], 'rotate')
        const scale = readVec3(p.scale, [1, 1, 1], 'scale')
        const pivot = readVec3(p.pivot, [0, 0, 0], 'pivot')

        const made: string[] = []
        for (const entry of targets) {
            for (let i = 1; i <= count; i++) {
                const copy = ctx.doc.add(entry.mesh.clone(), {
                    name: ctx.doc.uniqueName((p.name as string) ?? entry.name),
                })
                // Carry the modifier stack across, the way Blender's duplicate does. Without this a
                // mirrored road-wheel assembly comes back as one bare wheel, which is exactly the
                // sort of silent wrongness that only shows up three captures later.
                if (entry.modifiers.length) {
                    copy.modifiers = entry.modifiers.map(m => ({...m}))
                    ctx.doc.rebake(copy)
                }
                copy.object.position.copy(entry.object.position)
                copy.object.quaternion.copy(entry.object.quaternion)
                copy.object.scale.copy(entry.object.scale)

                transformObject(copy, transformMatrix({
                    move: [move[0] * i, move[1] * i, move[2] * i],
                    rotate: [rotate[0] * i, rotate[1] * i, rotate[2] * i],
                    scale: i === 1 ? scale : [scale[0] ** i, scale[1] ** i, scale[2] ** i],
                    pivot,
                }))
                made.push(copy.name)
            }
        }
        return {objects: made, data: {created: made.length}}
    },
}

export const mirrorCommand: CommandDefinition = {
    op: 'mirror',
    summary: 'Mirror an object\'s geometry across a plane, welding vertices that sit on it.',
    description:
        'Unlike `duplicate` with a negative scale, this produces one mesh with correct winding on '
        + 'both halves and no seam - the usual way to build a symmetric hull from one side of it.',
    mutates: true,
    schema: schema({
        object: S.objectRef('Objects to mirror.'),
        objects: S.objectRef('Alias for `object`.'),
        axis: S.enum('Mirror axis. Default `x`.', AXES),
        mergeDistance: S.number('Weld vertices within this distance of the plane. Default 0.001.'),
        center: S.vec3('A point on the mirror plane. Default the object origin.'),
    }),

    run(p: Record<string, unknown>, ctx) {
        const targets = readTargets(p, ctx.doc)
        const axis = (p.axis as 'x' | 'y' | 'z') ?? 'x'
        const center = readVec3(p.center, [0, 0, 0], 'center')
        const matrix = new Matrix4().makeTranslation(center[0], center[1], center[2]).toArray() as Mat4

        const changed: string[] = []
        for (const entry of targets) {
            const bm = bmFromMesh(entry.mesh, BM_FROM_MESH_NORMALS)
            mirrorGeometry(bm, allOf(bm), {
                axis,
                matrix,
                mergeDistance: (p.mergeDistance as number) ?? 0.001,
            })
            ctx.doc.setMesh(entry, bmToMesh(bm))
            changed.push(entry.name)
        }
        return {objects: changed, data: {count: changed.length}}
    },
}

export const extrudeCommand: CommandDefinition = {
    op: 'extrude',
    summary: 'Extrude faces of an object outward, optionally scaling the new cap.',
    description:
        'The default direction is the region\'s averaged face normal, which is what makes extrude '
        + 'useful on a face that is not axis-aligned - a sloped glacis plate grows perpendicular to '
        + 'itself, not along Y. Give `direction` to override it.\n\n'
        + 'Face indices come from `inspect` with `detail`. The new cap faces are reported back, '
        + 'because their indices are what a follow-up extrude or transform addresses.',
    mutates: true,
    schema: schema({
        object: S.objectRef('The object to extrude.'),
        objects: S.objectRef('Alias for `object`.'),
        faces: S.indices('Face indices to extrude, as a region.', {minItems: 1}),
        distance: S.number('How far to move the new cap. Default 0.1.'),
        direction: S.vec3('Direction to move the cap. Default the averaged face normal.'),
        scale: S.vec3('Scale the cap about its own centre after moving - taper or flare.'),
    }, ['faces']),

    run(p: Record<string, unknown>, ctx) {
        const entry = readTarget(p, ctx.doc)
        const bm = bmFromMesh(entry.mesh, BM_FROM_MESH_NORMALS)
        const all = [...bm.faces]
        const indices = p.faces as number[]
        const region = indices.map(i => {
            if (!Number.isInteger(i) || i < 0 || i >= all.length) {
                throw new Error(`face ${i} is out of range - "${entry.name}" has ${all.length}`)
            }
            return all[i]
        })

        // Measure the normal before the topology changes; afterwards the originals are gone.
        const normal = averageFaceNormal(region)
        const result = extrudeFaceRegion(bm, region)
        if (!result) throw new Error('nothing was extruded - check the face indices')

        const distance = (p.distance as number) ?? 0.1
        const dir = p.direction !== undefined
            ? readVec3(p.direction, [0, 1, 0], 'direction')
            : normal ?? [0, 1, 0]
        translateVerts(result.verts, dir[0] * distance, dir[1] * distance, dir[2] * distance)

        if (p.scale !== undefined) {
            const scale = readVec3(p.scale, [1, 1, 1], 'scale')
            let cx = 0, cy = 0, cz = 0
            for (const v of result.verts) {
                cx += v.x
                cy += v.y
                cz += v.z
            }
            const n = result.verts.length || 1
            cx /= n
            cy /= n
            cz /= n
            for (const v of result.verts) {
                v.setCo(cx + (v.x - cx) * scale[0], cy + (v.y - cy) * scale[1], cz + (v.z - cz) * scale[2])
            }
        }

        const mesh = bmToMesh(bm)
        ctx.doc.setMesh(entry, mesh)

        // Report where the new cap faces ended up, so the next command can address them.
        const faces = [...bm.faces]
        return {
            objects: [entry.name],
            data: {
                capFaces: result.faces.map(f => faces.indexOf(f)).filter(i => i >= 0),
                sideFaces: result.sideFaces.length,
                normal,
                verts: mesh.vertsNum,
                faces: mesh.facesNum,
            },
        }
    },
}

export const joinCommand: CommandDefinition = {
    op: 'join',
    summary: 'Merge several objects into one mesh, keeping their relative placement.',
    description:
        'The first object listed keeps its name and transform; the rest are brought into its space '
        + 'and removed. Nothing is welded - coincident vertices from two parts stay distinct, as in '
        + 'Blender - so follow with a `weld` if that is what you want.\n\n'
        + 'Useful before export, and useful when a group of parts has stopped being separately '
        + 'editable in any meaningful sense.',
    mutates: true,
    schema: schema({
        object: S.objectRef('Objects to join. The first one listed is the survivor.'),
        objects: S.objectRef('Alias for `object`.'),
        name: S.string('Rename the result.'),
    }),

    run(p: Record<string, unknown>, ctx) {
        const targets = readTargets(p, ctx.doc)
        if (targets.length < 2) throw new Error('join needs at least two objects')

        const primary = targets[0]
        primary.object.updateWorldMatrix(true, false)
        const toLocal = new Matrix4().copy(primary.object.matrixWorld as Matrix4).invert()

        const inputs = targets.map(entry => {
            entry.object.updateWorldMatrix(true, false)
            const relative = new Matrix4()
                .multiplyMatrices(toLocal, entry.object.matrixWorld as Matrix4)
            return {
                mesh: entry.evaluated,
                matrix: relative.toArray() as Mat4,
            }
        })

        const joined = joinMeshes(inputs)
        // a part joined through a mirroring transform (negative determinant) comes in inside out: turn its faces
        // back over, as applying that transform would (meshFlipFaces, Blender's corrective flip)
        let faceStart = 0
        for (const input of inputs) {
            const n = input.mesh.facesNum
            if (new Matrix4().fromArray(input.matrix).determinant() < 0) {
                meshFlipFaces(joined, Array.from({length: n}, (_, i) => faceStart + i))
            }
            faceStart += n
        }
        ctx.doc.record(primary)
        primary.modifiers.length = 0   // the stack was baked into `evaluated` by the join
        ctx.doc.setMesh(primary, joined)
        for (const entry of targets.slice(1)) ctx.doc.remove(entry)
        if (p.name) ctx.doc.rename(primary, p.name as string)

        return {
            objects: [primary.name],
            data: {
                name: primary.name,
                joined: targets.length,
                verts: joined.vertsNum,
                faces: joined.facesNum,
            },
        }
    },
}

export const separateCommand: CommandDefinition = {
    op: 'separate',
    summary: 'Split an object: by loose parts, or by a list of faces.',
    description:
        'Blender\'s `P`. `loose` pulls every disconnected shell into its own object - the usual way '
        + 'to undo an over-eager join. `faces` pulls the listed faces out into a new object and '
        + 'leaves the rest behind; vertices shared with faces that stay exist in both halves, again '
        + 'as in Blender.',
    mutates: true,
    schema: schema({
        object: S.objectRef('The object to split.'),
        objects: S.objectRef('Alias for `object`.'),
        mode: S.enum('`loose` by connected component, `faces` by an explicit list.',
            ['loose', 'faces']),
        faces: S.indices('Face indices, for `faces` mode.'),
        name: S.string('Base name for the new objects. Defaults to the source name.'),
    }),

    run(p: Record<string, unknown>, ctx) {
        const entry = readTarget(p, ctx.doc)
        const mode = (p.mode as string) ?? (p.faces ? 'faces' : 'loose')
        const base = (p.name as string) ?? entry.name

        // A modifier stack has to be applied first: its copies are not in the master, and splitting
        // a master while a stack still multiplies it would silently drop them.
        if (entry.modifiers.length) {
            ctx.doc.record(entry)
            entry.mesh = entry.evaluated
            entry.modifiers.length = 0
            ctx.doc.rebake(entry)
            ctx.warn(`applied ${entry.name}'s modifier stack before separating`)
        }

        const made: string[] = []
        const place = (mesh: import('@threepipe/mesh-kernel').MeshData, name: string) => {
            const copy = ctx.doc.add(mesh, {name: ctx.doc.uniqueName(name)})
            copy.object.position.copy(entry.object.position)
            copy.object.quaternion.copy(entry.object.quaternion)
            copy.object.scale.copy(entry.object.scale)
            made.push(copy.name)
        }

        if (mode === 'faces') {
            if (!Array.isArray(p.faces) || !p.faces.length) {
                throw new Error('separate by faces needs a non-empty `faces` list')
            }
            const {separated, remaining} = separateFaces(entry.mesh, p.faces as number[])
            if (!remaining.facesNum) throw new Error('that would separate every face, leaving nothing')
            ctx.doc.setMesh(entry, remaining)
            place(separated, base)
        } else {
            const parts = separateLooseParts(entry.mesh)
            if (parts.length < 2) {
                ctx.warn(`"${entry.name}" is a single connected part; nothing to separate`)
                return {objects: [entry.name], data: {parts: 1}}
            }
            ctx.doc.setMesh(entry, parts[0])
            for (const part of parts.slice(1)) place(part, base)
        }

        return {
            objects: [entry.name, ...made],
            data: {mode, created: made.length, remaining: entry.mesh.facesNum},
        }
    },
}

export const weldCommand: CommandDefinition = {
    op: 'weld',
    summary: 'Merge vertices that sit on top of each other.',
    description:
        'Blender\'s Merge by Distance. The natural companion to `join`, which deliberately does not '
        + 'weld: join first, then decide the tolerance.\n\n'
        + '`connected` changes what counts as a double. By default anything within range of anything '
        + 'else is merged, which is what you want after an import that split vertices at every UV '
        + 'seam. With `connected`, the search only follows edges and face corners, so two surfaces '
        + 'that merely touch are left alone - which is what you want after joining overlapping parts, '
        + 'where merging across the join would weld unrelated geometry together.',
    mutates: true,
    schema: schema({
        object: S.objectRef('Objects to weld. `prefix*` and `*` work.'),
        objects: S.objectRef('Alias for `object`.'),
        distance: S.number('Merge distance. Default 0.0001, as in Blender.', {minimum: 0}),
        connected: S.boolean('Only merge along edges and face corners.'),
        verts: S.indices('Restrict the search to these vertex indices. Default all of them.'),
    }),

    run(p: Record<string, unknown>, ctx) {
        const targets = readTargets(p, ctx.doc)
        const changed: string[] = []
        const reports: unknown[] = []

        for (const entry of targets) {
            const bm = bmFromMesh(entry.mesh, BM_FROM_MESH_NORMALS)
            const all = [...bm.verts]
            const verts = p.verts === undefined ? all : (p.verts as number[]).map(i => {
                if (!Number.isInteger(i) || i < 0 || i >= all.length) {
                    throw new Error(`vertex ${i} is out of range - "${entry.name}" has ${all.length}`)
                }
                return all[i]
            })

            const before = entry.mesh.vertsNum
            const result = removeDoubles(bm, verts, {
                distance: (p.distance as number) ?? 0.0001,
                useConnected: p.connected as boolean | undefined,
            })
            if (!result.merged) {
                reports.push({object: entry.name, merged: 0})
                continue
            }
            const mesh = bmToMesh(bm)
            ctx.doc.setMesh(entry, mesh)
            changed.push(entry.name)
            reports.push({
                object: entry.name,
                merged: result.merged,
                verts: mesh.vertsNum,
                removed: before - mesh.vertsNum,
                faces: mesh.facesNum,
            })
        }

        if (!changed.length) ctx.warn('nothing was close enough to merge')
        return {objects: changed, data: reports.length === 1 ? reports[0] : reports}
    },
}

export const deleteCommand: CommandDefinition = {
    op: 'delete',
    summary: 'Remove objects from the document and the scene.',
    description: 'Whole objects. To delete vertices, edges or faces of a mesh, use `deleteElements`.',
    mutates: true,
    schema: schema({
        object: S.objectRef('Objects to remove. `prefix*` and `*` work.'),
        objects: S.objectRef('Alias for `object`.'),
    }),

    run(p: Record<string, unknown>, ctx) {
        const targets = readTargets(p, ctx.doc)
        const names = targets.map(t => t.name)
        for (const entry of targets) ctx.doc.remove(entry)
        return {objects: names, data: {removed: names.length}}
    },
}

/**
 * `mesh.delete`'s `type` enum (`MESH_OT_delete`, `editmesh_tools.cc`), and the `DEL_*` context each
 * one runs (`edbm_delete_exec`, `:445`), with the element domain whose selection it reads.
 */
const DELETE_TYPES: Record<string, {context: DeleteContext, domain: 'verts' | 'edges' | 'faces'}> = {
    VERT: {context: 'verts', domain: 'verts'},
    EDGE: {context: 'edges', domain: 'edges'},
    FACE: {context: 'faces', domain: 'faces'},
    EDGE_FACE: {context: 'edgesFaces', domain: 'edges'},
    ONLY_FACE: {context: 'onlyFaces', domain: 'faces'},
}

export const deleteElementsCommand: CommandDefinition = {
    op: 'deleteElements',
    summary: 'Delete vertices, edges or faces of one object - Blender\'s X menu in edit mode.',
    description:
        '`type` is `mesh.delete`\'s: `VERT` removes the vertices and everything using them; `EDGE` '
        + 'removes the edges, the faces using them, and any vertex left loose; `FACE` removes the '
        + 'faces plus edges and vertices no other face uses; `EDGE_FACE` removes edges and faces but '
        + 'keeps every vertex; `ONLY_FACE` removes just the faces, leaving their rim - how you open a '
        + 'hole.\n\n'
        + 'Give the elements the type reads: `verts` for `VERT`, `edges` for `EDGE` and `EDGE_FACE`, '
        + '`faces` for `FACE` and `ONLY_FACE`. With one list and no `type`, the type is that list\'s '
        + 'domain (`VERT`, `EDGE` or `FACE`). Indices are renumbered afterwards; `inspect` again.\n\n'
        + 'This deletes *parts* of a mesh. `delete` removes whole objects.',
    mutates: true,
    schema: schema({
        object: S.objectRef('The object to delete from.'),
        objects: S.objectRef('Alias for `object`.'),
        verts: S.indices('Vertex indices, for `VERT`.'),
        edges: S.indices('Edge indices, for `EDGE` and `EDGE_FACE`.'),
        faces: S.indices('Face indices, for `FACE` and `ONLY_FACE`.'),
        type: S.enum('What to delete, as Blender\'s `mesh.delete`.', Object.keys(DELETE_TYPES)),
    }),

    run(p: Record<string, unknown>, ctx) {
        const entry = readTarget(p, ctx.doc)
        const given = (['verts', 'edges', 'faces'] as const).filter(k => p[k] !== undefined)
        let type = p.type as string | undefined
        if (type === undefined) {
            if (given.length !== 1) {
                throw new Error('give `type` (VERT, EDGE, FACE, EDGE_FACE or ONLY_FACE), or exactly one '
                    + 'of `verts`, `edges`, `faces` to infer it from')
            }
            type = given[0] === 'verts' ? 'VERT' : given[0] === 'edges' ? 'EDGE' : 'FACE'
        }
        const spec = DELETE_TYPES[type]
        if (!spec) throw new Error(`unknown delete type "${type}"`)
        const list = p[spec.domain]
        if (!Array.isArray(list) || !list.length) {
            throw new Error(`type ${type} deletes ${spec.domain} - give a non-empty \`${spec.domain}\` list`)
        }
        const others = given.filter(k => k !== spec.domain)
        if (others.length) {
            throw new Error(`type ${type} reads only \`${spec.domain}\`; \`${others.join('`, `')}\` would be ignored`)
        }

        const bm = bmFromMesh(entry.mesh, BM_FROM_MESH_NORMALS)
        const pool = spec.domain === 'verts' ? [...bm.verts] : spec.domain === 'edges' ? [...bm.edges] : [...bm.faces]
        const elements = (list as unknown[]).map(i => {
            if (!Number.isInteger(i) || (i as number) < 0 || (i as number) >= pool.length) {
                throw new Error(`${spec.domain.slice(0, -1)} ${i} is out of range - "${entry.name}" has ${pool.length}`)
            }
            return pool[i as number]
        })

        // Select exactly the listed elements, as the X menu sees a selection in edit mode.
        selectNone(bm)
        for (const el of elements) {
            if (spec.domain === 'verts') vertSelectSet(bm, el as never, true)
            else if (spec.domain === 'edges') edgeSelectSet(bm, el as never, true)
            else faceSelectSet(bm, el as never, true)
        }
        const before = {verts: bm.totvert, edges: bm.totedge, faces: bm.totface}
        deleteSelection(bm, spec.context)
        // Nothing stays selected afterwards, as after Blender's delete.
        selectNone(bm)

        const mesh = bmToMesh(bm)
        ctx.doc.setMesh(entry, mesh)
        return {
            objects: [entry.name],
            data: {
                type,
                removed: {
                    verts: before.verts - mesh.vertsNum,
                    edges: before.edges - mesh.edgesNum,
                    faces: before.faces - mesh.facesNum,
                },
                verts: mesh.vertsNum,
                edges: mesh.edgesNum,
                faces: mesh.facesNum,
            },
        }
    },
}

export const applyTransformCommand: CommandDefinition = {
    op: 'applyTransform',
    summary: 'Bake an object\'s location, rotation and/or scale into its mesh and reset them.',
    description:
        'Blender\'s Object > Apply (Ctrl+A). The chosen components of the object transform are '
        + 'multiplied into every vertex and then reset to identity, so the object looks the same but its '
        + 'origin, axes and unit scale are back to the defaults - which is what a modifier, an array step '
        + 'or an export wants. Vertex indices are untouched.\n\n'
        + 'All three components apply by default. A negative scale (a mirror) flips the winding of every '
        + 'face; Blender flips the faces back, which is reported as a warning here rather than done.',
    mutates: true,
    schema: schema({
        object: S.objectRef('Objects to apply. A name, a list, `prefix*` or `*`.'),
        objects: S.objectRef('Alias for `object`.'),
        location: S.boolean('Bake the location. Default true.'),
        rotation: S.boolean('Bake the rotation. Default true.'),
        scale: S.boolean('Bake the scale. Default true.'),
    }),

    run(p: Record<string, unknown>, ctx) {
        const targets = readTargets(p, ctx.doc)
        const which = {
            location: p.location === undefined ? true : p.location as boolean,
            rotation: p.rotation === undefined ? true : p.rotation as boolean,
            scale: p.scale === undefined ? true : p.scale as boolean,
        }
        const changed: string[] = []
        for (const entry of targets) {
            const o = entry.object
            const matrix = new Matrix4().compose(
                which.location ? o.position.clone() : new Vector3(),
                which.rotation ? o.quaternion.clone() : new Quaternion(),
                which.scale ? o.scale.clone() : new Vector3(1, 1, 1),
            )
            ctx.doc.record(entry)
            const mesh = entry.mesh.clone()
            transformMeshVerts(mesh, matrix, null)
            // a negative scale mirrors the mesh: turn its faces back over so it stays outward-facing, as Blender's
            // Apply Transform does by default (corrective_flip_normals, object_transform.cc)
            if (matrix.determinant() < 0) meshFlipFaces(mesh)
            ctx.doc.setMesh(entry, mesh)
            if (which.location) o.position.set(0, 0, 0)
            if (which.rotation) o.quaternion.identity()
            if (which.scale) o.scale.set(1, 1, 1)
            o.updateMatrix()
            o.setDirty?.()
            changed.push(entry.name)
        }
        if (!changed.length) ctx.warn('the command matched no objects')
        return {objects: changed, data: {applied: which, count: changed.length}}
    },
}

export const editCommands = [
    verticesCommand, transformCommand, extrudeCommand, arrayCommand, duplicateCommand,
    mirrorCommand, joinCommand, separateCommand, weldCommand, deleteCommand, deleteElementsCommand,
    applyTransformCommand,
]
