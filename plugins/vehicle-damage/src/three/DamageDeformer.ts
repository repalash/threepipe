import {BufferAttribute, BufferGeometry, Matrix4, Mesh, Quaternion, Vector3} from 'three'
import type {DamageLattice, LatticeBinding} from '../lattice'
import {matchShape, Quat} from '../shapematch'
import {computeTangentsFast, computeVertexNormalsFast} from './normals'
import {initDamageAttributes, updateDamageAttributes} from './attributes'

/** A mesh that follows the damage lattice ({@link DamageDeformer}). */
export interface DeformedPart {
    mesh: Mesh
    /** The geometry it deforms (the mesh's when it was added): written in place, whatever the mesh shows meanwhile (an
     * export shows the rest geometry for the time it takes). */
    geometry: BufferGeometry
    /** The geometry's positions at rest (the body's frame). */
    rest: Float32Array
    binding: LatticeBinding
    /** Gets the damage attributes (`updateDamageAttributes`) each time it is deformed: the damage paint's input. */
    paint: boolean
    /** Moves as one piece with the other meshes of its rigid group (an engine block): the rigid motion that best fits
     * the group's bound points together (shape matching), not bent. */
    rigid: boolean
    /** Its rigid group's name (null: bends with the lattice). */
    group: string | null
    /** The binding's deformed points (a rigid part's scratch, no allocation per frame). */
    deformed?: Float32Array<ArrayBuffer>
    /** Came loose (a panel on its own body): frozen in its dented shape, not deformed. */
    loose: boolean
    /** The lattice nodes its points are bound to, and their positions when it was last deformed (null: never). */
    nodes?: Uint32Array
    skinnedAt?: Float32Array | null
    /** The lattice's frame to the geometry's (the inverse of `toLattice`), when they differ, and the scratch the
     * deformed points go through. */
    fromLattice?: Matrix4
    scratch?: Float32Array<ArrayBuffer>
}

/** A rigid group: its meshes, all their bound rest points, the scratch for the moved ones, and the rotation (warm
 * started from the last fit). */
export interface RigidGroup {parts: DeformedPart[], rest: Float32Array, points: Float32Array, q: Quat}

export interface DeformedPartOptions {
    /** Write the damage attributes the damage paint reads (added to the geometry when it has none). Default false. */
    paint?: boolean
    /** The rigid group this mesh moves with, if any. */
    rigid?: string | null
    /** A rigid mesh binds every n-th point for its group's fit (default 16). */
    sample?: number
    /**
     * The geometry's frame to the lattice's, when the geometry is not in the lattice's frame (a mesh nested in a model,
     * its transform kept): the points are bound through it and the deformed points written back through its inverse.
     * Not for rigid meshes (their pose is set in the lattice's frame).
     */
    toLattice?: Matrix4
}

/**
 * Bends three.js meshes with a damage lattice. Each mesh's geometry is in the lattice's frame (the body's: bake the
 * mesh's transform relative to the body into it); its points are bound to the lattice at rest
 * (`DamageLattice.bindPoints`), and each {@link update} after the lattice moved writes the deformed positions, the
 * normals (from the deformed surface: {@link computeVertexNormalsFast}) and, for paint, the damage attributes.
 *
 * - Only meshes whose bound nodes moved more than {@link RESKIN_MOVE} since their last deform are deformed again (in a
 *   front hit the doors, roof and tail stay as they were).
 * - Rigid groups (an engine block of several meshes) move as one piece, by shape matching of their bound points; a
 *   group the lattice has a rigid block of the same name for stays put (see `RigidBlock`).
 * - A loose part (on its own body) is skipped: it keeps its dented shape.
 * - A new lattice of the same build (a repair) is followed without a new bind search.
 */
export class DamageDeformer {
    /** A part is deformed again only when one of its nodes moved more than this since its last deform (m). */
    static RESKIN_MOVE = 0.0005

    readonly parts: DeformedPart[] = []
    readonly rigidGroups = new Map<string, RigidGroup>()
    /** The lattice version the meshes show (-1: deform on the next update). Save and restore it with the geometry. */
    version = -1
    private _boundTo: DamageLattice
    private _nodeGradients?: Float32Array<ArrayBuffer>
    private readonly _c0 = {x: 0, y: 0, z: 0}
    private readonly _c1 = {x: 0, y: 0, z: 0}
    private readonly _v = new Vector3()
    private readonly _q = new Quaternion()

    constructor(damage: DamageLattice) {
        this._boundTo = damage
    }

    /** The lattice the parts are bound to. */
    get damage() { return this._boundTo }

    /** Binds a mesh (its geometry at rest, in the lattice's frame) to the lattice. Its positions, normals, uvs and tangents
     * become plain Float32 attributes where they are not (interleaved, normalized, another type; see
     * {@link plainDeformAttributes}): give it a geometry of its own (a clone) when the original must stay as it is. */
    addMesh(mesh: Mesh, options: DeformedPartOptions = {}): DeformedPart {
        // the positions are written in place as the lattice moves: as a plain attribute of their own (an interleaved one
        // shares its array with the other attributes)
        const g = plainDeformAttributes(mesh.geometry as BufferGeometry)
        // the attributes the damage paint reads, unless the geometry has them already
        if (options.paint && !g.getAttribute('damage')) initDamageAttributes(g)
        const rest = Float32Array.from((g.getAttribute('position') as BufferAttribute).array as ArrayLike<number>)
        const group = options.rigid ?? null, rigid = group !== null, every = options.sample ?? 16
        if (rigid && options.toLattice) throw new Error('DamageDeformer.addMesh: a rigid mesh must be in the lattice\'s frame (no toLattice)')
        let bound: Float32Array = rest
        if (options.toLattice) {
            const m = options.toLattice, v = this._v
            bound = new Float32Array(rest.length)
            for (let i = 0; i < rest.length; i += 3) v.set(rest[i], rest[i + 1], rest[i + 2]).applyMatrix4(m).toArray(bound, i)
        }
        // a rigid part binds a sample of its points for its group's fit
        const sample = rigid ? bound.filter((_, i) => Math.floor(i / 3) % every === 0) : bound
        const part: DeformedPart = {mesh, geometry: g, rest, binding: this._boundTo.bindPoints(sample), paint: !!options.paint, rigid, group, loose: false}
        if (options.toLattice) {
            part.fromLattice = options.toLattice.clone().invert()
            part.scratch = new Float32Array(rest.length)
        }
        this.parts.push(part)
        if (group !== null) {
            part.deformed = new Float32Array(part.binding.restPoints.length)
            const gr = this.rigidGroups.get(group) ?? {parts: [] as DeformedPart[], rest: new Float32Array(0), points: new Float32Array(0), q: {x: 0, y: 0, z: 0, w: 1}}
            gr.parts.push(part)
            // the group's rest points, all its meshes' samples in one array
            const all = new Float32Array(gr.rest.length + part.binding.restPoints.length)
            all.set(gr.rest); all.set(part.binding.restPoints, gr.rest.length)
            gr.rest = all
            gr.points = new Float32Array(all.length)
            this.rigidGroups.set(group, gr)
        }
        this.version = -1
        return part
    }

    /**
     * Deforms the meshes if the lattice moved since the last update (`version`: a counter the caller bumps each time
     * the lattice steps and moves, e.g. `RapierDamageBody.version`). Returns whether anything was written (the shadows
     * and the frame need redrawing then).
     */
    update(damage: DamageLattice, version: number): boolean {
        // a new lattice (a repair): the bindings follow it (same build, no new bind search)
        if (this._boundTo !== damage) {
            for (const p of this.parts) { p.binding.retarget(damage); p.skinnedAt = null }
            this._boundTo = damage
            this.version = -1
        }
        if (version === this.version) return false
        this.version = version
        // one buffer for the node gradients, reused each frame (a new 9 x nodes array per frame was garbage)
        let nodeGradients: Float32Array | undefined
        if (this.parts.some(p => p.paint && !p.loose)) {
            const n = 9 * damage.numNodes
            if (this._nodeGradients?.length !== n) this._nodeGradients = new Float32Array(n)
            nodeGradients = damage.nodeGradients(this._nodeGradients)
        }
        for (const part of this.parts) {
            if (part.loose) continue
            // rigid parts move with their group, below
            if (part.rigid) continue
            // only parts whose nodes moved
            if (!partMoved(part, damage.positions)) continue
            const g = part.geometry
            const p = g.getAttribute('position') as BufferAttribute
            const out = p.array as Float32Array<ArrayBuffer>
            if (part.fromLattice) {
                const m = part.fromLattice, v = this._v, d = part.binding.deformPoints(part.scratch)
                for (let i = 0; i < d.length; i += 3) v.set(d[i], d[i + 1], d[i + 2]).applyMatrix4(m).toArray(out, i)
            } else part.binding.deformPoints(out)
            // normals from the deformed surface itself: the skinned (cofactor) normals come from per-tet gradients,
            // which jump between neighbouring tets where the lattice is sheared hard (dark bands along the mesh rows in
            // a pole notch); the positions are deformed on the CPU anyway, so the exact normals are cheap
            computeVertexNormalsFast(g)
            // a tangent-space normal map reads the tangents: they follow the deformed surface too (kept as an attribute:
            // removing it would change the material's program, a shader compile in the middle of a crash)
            if (g.getAttribute('tangent')) computeTangentsFast(g)
            if (part.paint) updateDamageAttributes(g, part.binding, damage.crush, nodeGradients)
            p.needsUpdate = true
            ;(g.getAttribute('normal') as BufferAttribute).needsUpdate = true
            // the bounds follow (three.js raycasts test them before the triangles: a picker missed a panel bent out of
            // its rest box); a damage body's meshes should not be frustum culled all the same
            if (g.boundingBox) g.computeBoundingBox()
            if (g.boundingSphere) g.computeBoundingSphere()
            // a threepipe geometry tells its listeners (its BVH: BVHPlugin refits it, else picking tests the rest shape's
            // tree); not bubbled to the scene each frame (the plugin re-renders and resets the shadows itself)
            ;(g as BufferGeometry & {setDirty?: (o?: {bubbleToObject?: boolean}) => void}).setDirty?.({bubbleToObject: false})
        }
        // the rigid groups: one fit of all their meshes' points (shape matching): the group slides and turns with the
        // crushed points around it as one piece (each mesh's own mean displacement slid an engine's meshes apart);
        // x -> R (x - c0) + c, so each mesh's position is c - R c0. A group the lattice has a rigid block for (its name)
        // stays where it is: the block does not move in the body's frame, and the crush folds around it (fitted to the
        // points crushed past it, an engine stood 13 cm out of the crushed nose, in the wall)
        const blocks = damage.lattice.blocks ?? []
        for (const [name, gr] of this.rigidGroups) {
            if (gr.parts[0]?.loose) continue
            if (blocks.some(b => b.name === name)) {
                for (const p of gr.parts) {
                    if (p.mesh.position.lengthSq() === 0 && p.mesh.quaternion.w === 1) continue
                    p.mesh.position.set(0, 0, 0); p.mesh.quaternion.identity(); p.mesh.updateMatrix()
                }
                continue
            }
            let o = 0
            for (const p of gr.parts) { p.binding.deformPoints(p.deformed); gr.points.set(p.deformed!, o); o += p.deformed!.length }
            const c0 = this._c0, c = this._c1, q = gr.q
            matchShape(gr.rest, gr.points, q, c0, c)
            const rot = this._q.set(q.x, q.y, q.z, q.w), rc0 = this._v.set(c0.x, c0.y, c0.z).applyQuaternion(rot)
            for (const p of gr.parts) {
                p.mesh.quaternion.copy(rot)
                p.mesh.position.set(c.x - rc0.x, c.y - rc0.y, c.z - rc0.z)
                p.mesh.updateMatrix()
            }
        }
        return true
    }

    /** The rigid groups' warm-start rotations from their meshes (after restoring the meshes' poses). */
    syncRigidRotations() {
        for (const gr of this.rigidGroups.values()) { const t = gr.parts[0]?.mesh.quaternion; if (t) { gr.q.x = t.x; gr.q.y = t.y; gr.q.z = t.z; gr.q.w = t.w } }
    }

    /** Disposes the parts' geometries (the materials are left: they may be shared). */
    dispose() {
        for (const p of this.parts) p.geometry.dispose()
        this.parts.length = 0
        this.rigidGroups.clear()
    }
}

/** Whether any of the part's nodes moved past RESKIN_MOVE since its last deform; records the positions if so. */
function partMoved(part: DeformedPart, positions: ArrayLike<number>) {
    if (!part.nodes) part.nodes = Uint32Array.from(new Set(part.binding.nodeIds))
    const nodes = part.nodes, last = part.skinnedAt, m = DamageDeformer.RESKIN_MOVE
    let moved = !last
    if (last) for (let i = 0; i < nodes.length && !moved; i++) {
        const k = 3 * nodes[i]
        const dx = positions[k] - last[3 * i], dy = positions[k + 1] - last[3 * i + 1], dz = positions[k + 2] - last[3 * i + 2]
        if (dx * dx + dy * dy + dz * dz > m * m) moved = true
    }
    if (moved) {
        const rec = part.skinnedAt ?? new Float32Array(3 * nodes.length)
        for (let i = 0; i < nodes.length; i++) { const k = 3 * nodes[i]; rec[3 * i] = positions[k]; rec[3 * i + 1] = positions[k + 1]; rec[3 * i + 2] = positions[k + 2] }
        part.skinnedAt = rec
    }
    return moved
}

/** The geometry with its positions as a plain Float32 xyz attribute (the deformer writes them in place): an interleaved,
 * normalized or other typed one is replaced by a copy of its values. Returns the geometry. */
export function plainPositions(g: BufferGeometry): BufferGeometry {
    plainAttribute(g, 'position', 3)
    return g
}

/**
 * The geometry with the attributes the deformer writes and reads each frame as plain Float32 ones of their own: the
 * positions, and the normals, uvs and tangents it has (an interleaved, normalized or other typed one is replaced by a
 * copy of its values: the fast normal and tangent updates, see normals.ts, index the arrays directly, and skipped a
 * quantized glTF's normalized uvs or interleaved normals, its tangents left at rest under a dented surface). For the
 * deformer's own copy of a mesh's geometry. Returns the geometry.
 */
export function plainDeformAttributes(g: BufferGeometry): BufferGeometry {
    plainAttribute(g, 'position', 3)
    if (g.getAttribute('normal')) plainAttribute(g, 'normal', 3)
    if (g.getAttribute('uv')) plainAttribute(g, 'uv', 2)
    if (g.getAttribute('tangent')) plainAttribute(g, 'tangent', 4)
    return g
}

/** One attribute as a plain Float32 one of `size` components (its values denormalized), unless it is one already. */
function plainAttribute(g: BufferGeometry, name: string, size: number) {
    const a = g.getAttribute(name)
    if ((a as BufferAttribute).isBufferAttribute && !(a as BufferAttribute).normalized && a.array instanceof Float32Array && a.itemSize === size) return
    const out = new Float32Array(a.count * size), n = Math.min(size, a.itemSize)
    for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) out[size * i + k] = a.getComponent(i, k)
    g.setAttribute(name, new BufferAttribute(out, size))
}
