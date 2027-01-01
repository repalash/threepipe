/**
 * Commands that make new geometry: `primitive`, `lathe`, `sweep`.
 *
 * These three carry most of a build. In the SU-152 session that motivated this API, `lathe` produced
 * every wheel, sprocket, barrel, muzzle-brake baffle, fuel drum and bolt head, and `sweep` produced
 * every grab rail and handle - so their parameters are the ones most worth getting right.
 *
 * ## Axis convention
 *
 * The kernel is a Blender port and Blender's revolve primitives are built around **Z**. threepipe is
 * **Y-up**. The conversion happens here, at the command layer, rather than in the kernel: a
 * `cylinder` stands along Y by default because that is what a Y-up scene expects, and `axis` moves
 * it. The kernel stays Blender-exact so its parity fixtures keep meaning something.
 */

import {Matrix4} from 'threepipe'
import {
    Mat4,
    MeshData,
    primitiveCircle,
    primitiveCone,
    primitiveCube,
    primitiveGrid,
    primitiveIcoSphere,
    primitiveLathe,
    measureMesh,
    meshFlipFaces,
    primitiveSweep,
    primitiveTorus,
    primitiveUVSphere,
    SweepOptions,
    Vec3,
} from '@threepipe/mesh-kernel'
import {CommandDefinition, S, schema} from './types'
import {meshBounds, readPoints, readVec3, setShading, transformMeshVerts, Vec3Tuple} from './params'
import {ModellingEntry} from '../document'

const PRIMITIVE_TYPES = [
    'cube', 'box', 'plane', 'grid', 'circle', 'cylinder', 'cone', 'sphere', 'icosphere', 'torus',
] as const

const AXES = ['x', 'y', 'z'] as const

/** The rotation that takes a Blender Z-axis primitive onto the requested world axis. */
function axisMatrix(axis: 'x' | 'y' | 'z'): Mat4 {
    const m = new Matrix4()
    // Blender builds along +Z. Y-up is the threepipe default, so that is the default rotation.
    if (axis === 'y') m.makeRotationX(-Math.PI / 2)
    else if (axis === 'x') m.makeRotationY(Math.PI / 2)
    return m.toArray() as Mat4
}

function scaleMatrix(s: Vec3Tuple, base?: Mat4): Mat4 {
    const m = new Matrix4().makeScale(s[0], s[1], s[2])
    if (base) m.multiply(new Matrix4().fromArray(base))
    return m.toArray() as Mat4
}

/** Placement, colour and shading are the same for every creating command. */
const PLACEMENT_PROPS = {
    name: S.string('Name for the new object. A duplicate gets a `.001` suffix, as in Blender.'),
    position: S.vec3('World position of the new object.'),
    rotation: S.vec3('Euler XYZ rotation in radians.'),
    scale: S.vec3('Object scale. Applied to the object transform, not baked into the topology.'),
    color: S.string('Base colour, any CSS colour string.'),
    shading: S.enum('Face shading. `auto` leaves it to the bake, which splits on sharp angles.',
        ['auto', 'flat', 'smooth']),
}

function place(
    ctx: {doc: import('../document').ModellingDocument}, mesh: MeshData, p: Record<string, unknown>,
    defaultName: string,
): ModellingEntry {
    if (p.shading) setShading(mesh, p.shading as 'flat' | 'smooth' | 'auto')
    const entry = ctx.doc.add(mesh, {
        name: (p.name as string) ?? defaultName,
        color: p.color as string | undefined,
    })
    const o = entry.object
    const pos = readVec3(p.position, [0, 0, 0], 'position')
    const rot = readVec3(p.rotation, [0, 0, 0], 'rotation')
    const scl = readVec3(p.scale, [1, 1, 1], 'scale')
    o.position.set(...pos)
    o.rotation.set(...rot)
    o.scale.set(...scl)
    o.setDirty?.()
    return entry
}

export const primitiveCommand: CommandDefinition = {
    op: 'primitive',
    summary: 'Add a primitive mesh - cube, plane, grid, circle, cylinder, cone, sphere, icosphere or torus.',
    description:
        'Topology is Blender\'s, so a cylinder body is quads and its caps are single n-gons rather '
        + 'than triangle fans. Every primitive stays fully editable afterwards: `vertices`, '
        + '`transform` with a vertex list, `array` and `duplicate` all address it by index.',
    mutates: true,
    schema: schema({
        type: S.enum('Which primitive.', PRIMITIVE_TYPES),
        size: S.number('Uniform size: the finished extent, whatever the type. A cube of size 2 is\n2 units across, and so is a grid.'),
        width: S.number('X size. Overrides `size` on that axis.'),
        height: S.number('Y size. For a cylinder or cone, its length along `axis`.'),
        depth: S.number('Z size.'),
        radius: S.number('Radius, for circle, cylinder, cone, sphere, icosphere and torus.'),
        radiusTop: S.number('Cylinder top radius. 0 makes a cone. Blender\'s `radius1`.'),
        radiusBottom: S.number('Cylinder bottom radius. Blender\'s `radius2`.'),
        tubeRadius: S.number('Torus tube radius.'),
        segments: S.integer('Segments around the axis. Default 32.', {minimum: 3}),
        tubeSegments: S.integer('Torus segments around the tube. Default 12.', {minimum: 3}),
        rings: S.integer('Sphere rings from pole to pole. Default 16.', {minimum: 2}),
        subdivisions: S.integer('Icosphere subdivision level. Default 2.', {minimum: 1}),
        xSegments: S.integer('Grid segments along X. Default 1.', {minimum: 1}),
        ySegments: S.integer('Grid segments along Y. Default 1.', {minimum: 1}),
        capEnds: S.boolean('Close the ends of a cylinder, cone or circle. Default true.'),
        axis: S.enum('Which axis the primitive stands along. Default `y`.', AXES),
        uvs: S.boolean('Generate UVs into a `uv` corner layer - Blender\'s "Generate UVs" (`calc_uvs`), '
            + 'with the same layouts. Default false. Not available for `torus`.'),
        ...PLACEMENT_PROPS,
    }, ['type']),

    run(p: Record<string, unknown>, ctx) {
        const type = p.type as typeof PRIMITIVE_TYPES[number]
        const axis = (p.axis as 'x' | 'y' | 'z') ?? 'y'
        const num = (k: string, d: number) => (p[k] === undefined ? d : p[k] as number)
        const size = num('size', 1)
        const radius = num('radius', 0.5)
        const segments = num('segments', 32)
        const capEnds = p.capEnds === undefined ? true : p.capEnds as boolean
        // Blender's add-primitive operators default `calc_uvs` on (`MESH_OT_primitive_*_add`); here it
        // is opt-in, so a script that never asked for UVs gets the same mesh it always did.
        const calcUVs = p.uvs === true
        if (calcUVs && type === 'torus') {
            // Blender's torus is the Python `add_mesh_torus` operator; its UV layout is not ported.
            throw new Error('`uvs` is not available for a torus yet - its UV layout (add_mesh_torus.py) is not ported')
        }

        let mesh: MeshData
        switch (type) {
        case 'cube':
        case 'box': {
            // Build a unit cube and scale it, so `width`/`height`/`depth` are exact sizes.
            const s: Vec3Tuple = [num('width', size), num('height', size), num('depth', size)]
            mesh = primitiveCube({size: 1, matrix: scaleMatrix(s), calcUVs})
            break
        }
        // Blender's `create_grid` takes `size` as a half-extent while `create_cube` takes it as a
        // full edge length (`bmo_primitive.cc`), and the kernel is faithful to both. This command
        // promises exact sizes, so the grid is halved here - otherwise `width: 0.78` silently builds
        // something 1.56 across, which is the sort of thing that is only noticed as bad proportions
        // three captures later.
        case 'plane':
            mesh = primitiveGrid({
                xSegments: 1, ySegments: 1, size: 0.5,
                matrix: scaleMatrix([num('width', size), 1, num('depth', size)],
                    axisMatrix(axis === 'y' ? 'y' : axis)),
                calcUVs,
            })
            break
        case 'grid':
            mesh = primitiveGrid({
                xSegments: num('xSegments', 1), ySegments: num('ySegments', 1), size: 0.5,
                matrix: scaleMatrix([num('width', size), 1, num('depth', size)], axisMatrix('y')),
                calcUVs,
            })
            break
        case 'circle':
            mesh = primitiveCircle({
                segments, radius, capEnds, matrix: axisMatrix(axis), calcUVs,
            })
            break
        case 'cylinder':
            mesh = primitiveCone({
                segments,
                radiusTop: num('radiusTop', radius),
                radiusBottom: num('radiusBottom', radius),
                depth: num('height', num('depth', 1)),
                capEnds,
                matrix: axisMatrix(axis),
                calcUVs,
            })
            break
        case 'cone':
            mesh = primitiveCone({
                segments,
                radiusTop: num('radiusTop', 0),
                radiusBottom: num('radiusBottom', radius),
                depth: num('height', num('depth', 1)),
                capEnds,
                matrix: axisMatrix(axis),
                calcUVs,
            })
            break
        case 'sphere':
            mesh = primitiveUVSphere({
                uSegments: segments, vSegments: num('rings', 16), radius, matrix: axisMatrix(axis), calcUVs,
            })
            break
        case 'icosphere':
            mesh = primitiveIcoSphere({subdivisions: num('subdivisions', 2), radius, calcUVs})
            break
        case 'torus':
            mesh = primitiveTorus({
                majorRadius: radius,
                minorRadius: num('tubeRadius', radius * 0.25),
                majorSegments: segments,
                minorSegments: num('tubeSegments', 12),
                axis: axis === 'x' ? [1, 0, 0] : axis === 'z' ? [0, 0, 1] : [0, 1, 0],
            })
            break
        default:
            throw new Error(`unknown primitive type "${type}"`)
        }

        const entry = place(ctx, mesh, p, type === 'box' ? 'cube' : type)
        return {
            objects: [entry.name],
            data: {
                name: entry.name,
                verts: mesh.vertsNum,
                edges: mesh.edgesNum,
                faces: mesh.facesNum,
                bounds: meshBounds(mesh),
            },
        }
    },
}

export const latheCommand: CommandDefinition = {
    op: 'lathe',
    summary: 'Revolve a 2D profile around an axis to make a solid of revolution.',
    description:
        'The profile is a list of `[radial, axial]` pairs - distance from the axis, then distance '
        + 'along it - read in order, so a stepped profile gives a stepped rim. A point at radius 0 '
        + 'lands on the axis and is welded into a single apex rather than a ring of coincident '
        + 'vertices. Output is quads, one ring per profile segment.',
    mutates: true,
    schema: schema({
        profile: S.array(
            'Profile points, `[radial, axial]` pairs (or full `[x, y, z]` points).',
            {type: 'array', items: {type: 'number'}}, {minItems: 2}),
        axis: S.enum('Axis of revolution. Default `y`.', AXES),
        center: S.vec3('Point on the axis the profile revolves about. Default the origin.'),
        segments: S.integer('Segments around the full turn. Default 32.', {minimum: 3}),
        angle: S.number('Sweep angle in radians. Default a full turn. Less leaves open ends.'),
        closed: S.boolean('Close the profile into a loop first - a circle profile then gives a torus.'),
        capEnds: S.boolean('Cap the two ends when the profile is open and off the axis.'),
        ...PLACEMENT_PROPS,
    }, ['profile']),

    run(p: Record<string, unknown>, ctx) {
        const profile = readPoints(p.profile, 'profile', true)
        const axis = (p.axis as 'x' | 'y' | 'z') ?? 'y'
        const axisVec: Vec3 = axis === 'x' ? [1, 0, 0] : axis === 'z' ? [0, 0, 1] : [0, 1, 0]
        const mesh = primitiveLathe({
            profile: profile as ([number, number] | Vec3)[],
            axis: axisVec,
            center: readVec3(p.center, [0, 0, 0], 'center') as Vec3,
            segments: (p.segments as number) ?? 32,
            angle: (p.angle as number) ?? Math.PI * 2,
            closed: p.closed as boolean | undefined,
            capEnds: p.capEnds as boolean | undefined,
        })
        const flipped = outward(mesh)
        const entry = place(ctx, mesh, p, 'lathe')
        return {
            objects: [entry.name],
            data: {
                name: entry.name,
                verts: mesh.vertsNum, edges: mesh.edgesNum, faces: mesh.facesNum,
                bounds: meshBounds(mesh),
                ...flipped ? {flipped: 'the profile wound inward; its faces were turned outward'} : {},
            },
        }
    },
}

/**
 * {@link primitiveSweep} for a Y-up world.
 *
 * The kernel is Blender's Curve to Mesh, and Blender's frames are Z-up: `calculate_normals_z_up` and
 * the first normal of `calculate_normals_minimum` (`curve_poly.cc:126`, `:166`) are perpendicular to
 * the tangent and to world Z. Handing it threepipe coordinates unconverted made "up" threepipe's +Z,
 * a horizontal axis, so the same custom section faced differently on a path in the XY plane than on
 * one in the YZ plane, and `zUp` kept sections level with nothing in particular. The conversion is
 * the one every other generator here makes (see the file header): the path goes into Blender's axes
 * with the inverse of {@link axisMatrix}`('y')`, and the mesh comes back out through it. Both are
 * rotations, so lengths, radii and face winding are unchanged; only which way is up.
 */
/**
 * A closed lathe or sweep whose profile winds the other way comes out inside out (negative volume): Blender's Spin
 * and Curve to Mesh do the same and leave it to the user. Agents write profiles in either direction and a boolean
 * on an inside-out solid goes wrong silently, so a closed result is turned outward here. Open surfaces keep the
 * winding they were given. Returns whether it flipped.
 */
function outward(mesh: MeshData): boolean {
    const m = measureMesh(mesh)
    if (!m.closed || !(m.volume < 0)) return false
    meshFlipFaces(mesh)
    return true
}

export function sweepYUp(opts: SweepOptions): MeshData {
    const toZUp = (p: Vec3): Vec3 => [p[0], -p[2], p[1]]
    const mesh = primitiveSweep({...opts, path: opts.path.map(toZUp)})
    transformMeshVerts(mesh, new Matrix4().fromArray(axisMatrix('y')), null)
    return mesh
}

export const sweepCommand: CommandDefinition = {
    op: 'sweep',
    summary: 'Sweep a circular (or custom) section along a path to make a tube, rail or handle.',
    description:
        'Frames along the path are rotation-minimising, so the section does not corkscrew around a '
        + 'bend, and a closed path has its residual twist distributed so the seam matches. Output is '
        + 'quads; caps, when asked for, are single n-gons.\n\n'
        + 'How a custom `profile` faces, exactly as Blender\'s Curve to Mesh: profile x runs along the '
        + 'frame normal and profile y along tangent x normal, so looking along the direction of travel '
        + 'x points right and y points down. The first normal is horizontal - perpendicular to the '
        + 'tangent and to world up (+Y) - and minimum twist carries it along the path; `zUp` keeps '
        + 'every normal horizontal. So on a horizontal path profile x is horizontal, to the right of '
        + 'travel; on a path in a vertical plane it is across that plane, whichever vertical plane it '
        + 'is. A path straight up or down has no horizontal normal and falls back to +X.',
    mutates: true,
    schema: schema({
        path: S.array('Path points in object space.', S.vec3('A point.'), {minItems: 2}),
        radius: S.number('Section radius. Default 0.05.'),
        radii: S.array('A scale of the section at each path point - Blender\'s curve radius. One '
            + 'number per path point; it multiplies `radius`, or a custom `profile`. Tapers a tube.',
        {type: 'number'}),
        steps: S.integer('Segments around the section. Default 8.', {minimum: 3}),
        profile: S.array('A custom section replacing the circle, as `[x, y]` pairs.',
            {type: 'array', items: {type: 'number'}}),
        closed: S.boolean('Join the path end back to its start.'),
        capEnds: S.boolean('Cap open ends. Default true.'),
        normalMode: S.enum('Frame transport. `minimumTwist` unless you want a fixed up vector.',
            ['minimumTwist', 'zUp']),
        ...PLACEMENT_PROPS,
    }, ['path']),

    run(p: Record<string, unknown>, ctx) {
        const path = readPoints(p.path, 'path') as Vec3[]
        if (p.radii !== undefined) {
            const radii = p.radii as unknown[]
            if (radii.length !== path.length) {
                throw new Error(`\`radii\` has ${radii.length} entries but \`path\` has ${path.length} `
                    + 'points - give one radius per path point')
            }
            if (radii.some(r => typeof r !== 'number' || !Number.isFinite(r))) {
                throw new Error('every entry of `radii` must be a finite number')
            }
        }
        const mesh = sweepYUp({
            radii: p.radii as number[] | undefined,
            path,
            radius: (p.radius as number) ?? 0.05,
            steps: (p.steps as number) ?? 8,
            profile: p.profile ? readPoints(p.profile, 'profile', true) as ([number, number] | Vec3)[] : undefined,
            closed: p.closed as boolean | undefined,
            capEnds: p.capEnds === undefined ? true : p.capEnds as boolean,
            normalMode: p.normalMode as 'minimumTwist' | 'zUp' | undefined,
        })
        const flipped = outward(mesh)
        const entry = place(ctx, mesh, p, 'sweep')
        return {
            objects: [entry.name],
            data: {
                name: entry.name,
                verts: mesh.vertsNum, edges: mesh.edgesNum, faces: mesh.facesNum,
                ...flipped ? {flipped: 'the profile wound inward; its faces were turned outward'} : {},
                bounds: meshBounds(mesh),
            },
        }
    },
}

export const createCommands = [primitiveCommand, latheCommand, sweepCommand]
