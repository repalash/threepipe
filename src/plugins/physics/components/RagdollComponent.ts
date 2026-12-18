import {Bone, Matrix4, Object3D, Quaternion, SkinnedMesh, Vector3} from 'three'
import type {IObject3D} from '../../../core'
import {ComponentDefn} from '../../extras/components/componentTypes'
import {Object3DComponent} from '../../extras/components/Object3DComponent'
import type {ViewerEventMap} from '../../../viewer/ThreeViewer'
import {getPhysicsPlugin, V3Like} from '../types'
import {PhysicsBodyComponent} from './PhysicsBodyComponent'
import {PhysicsColliderComponent} from './PhysicsColliderComponent'
import {PhysicsJointComponent} from './PhysicsJointComponent'
import type {APhysicsComponent} from './APhysicsComponent'

/** One body of a ragdoll: a bone's segment as a capsule on a proxy object. */
export interface RagdollPart {
    bone: Bone
    /** The proxy object carrying the body, collider and joint components (at the scene root, not saved). */
    proxy: Object3D
    /** The part's parent part (its joint's target), or null for the root. */
    parent: RagdollPart | null
    length: number
    radius: number
    mass: number
    /** The bone's world rotation in the proxy's frame (constant). */
    boneInProxy: Quaternion
    /** The bone's head (its world position) in the proxy's frame. */
    headInProxy: Vector3
    /** The components it added to the proxy. */
    components: APhysicsComponent[]
}

const _v = new Vector3(), _v2 = new Vector3(), _q = new Quaternion(), _q2 = new Quaternion(), _m = new Matrix4(), _s = new Vector3()
const Y = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0)

/**
 * A ragdoll from any skinned character's own skeleton, engine-neutral: when it plays (or on {@link activate}) it gives
 * each bone segment long enough a capsule body (on a proxy object at the scene root, with the core
 * PhysicsBodyComponent, PhysicsColliderComponent and a spherical PhysicsJointComponent to its parent part, twist about
 * the bone and a swing cone), and every frame turns the bones to their bodies. The capsules' radii come from the
 * vertices skinned to each bone. Whatever physics plugin is added runs it.
 *
 * Put it on the character's root (or the SkinnedMesh). The bones of every SkinnedMesh's skeleton under it are used
 * (a separate skeleton becomes its own ragdoll, with its own root part). Bones shorter than {@link minBoneLength} of
 * the character's height (the largest extent of its bones, whichever way it lies), or whose names match
 * {@link excludeBones}, get no body: they follow their parent.
 */
export class RagdollComponent extends Object3DComponent {
    static ComponentType = 'RagdollComponent'
    static StateProperties: ComponentDefn['StateProperties'] = [
        {key: 'active', label: 'Active at play'},
        {key: 'mass', label: 'Total mass (kg)'},
        {key: 'swingLimit', label: 'Swing limit (radians)'},
        {key: 'twistLimit', label: 'Twist limit (radians)'},
        {key: 'minBoneLength', label: 'Min bone length (of the height)'},
        {key: 'excludeBones', label: 'Exclude bones (regex)'},
        'radiusScale', 'friction', 'angularDamping',
    ]

    /** Become a ragdoll when the scene plays (else on {@link activate}). */
    active = true
    mass = 70
    /** The cone each bone may swing in around its parent's direction. */
    swingLimit = Math.PI / 4
    /** The twist each bone may turn about itself, either way. */
    twistLimit = Math.PI / 8
    /** Segments shorter than this share of the character's height (the largest extent of its bones) get no body. */
    minBoneLength = 0.06
    /** Bones whose names match get no body (fingers, toes, twist helpers...). Empty: none. */
    excludeBones = 'finger|thumb|index|middle|ring|pinky|toe|eye|jaw|tongue|twist|roll|end$|_end'
    /** Scales the radii measured from the skinned vertices. */
    radiusScale = 1
    friction = 0.7
    angularDamping = 0.6

    /** The parts while it is a ragdoll. */
    readonly parts: RagdollPart[] = []
    private _savedBones: {bone: Bone, position: Vector3, quaternion: Quaternion}[] = []
    private _culled: [SkinnedMesh, boolean][] = []
    private _started = false
    private _lastPoses: number[] = []
    /** The bones' local poses as set last (quaternion and position, 7 per part): changed since (an animation still
     * playing, user code), they are set again even when the bodies are at rest. */
    private _lastBones: number[] = []

    /** Whether it is a ragdoll now. */
    get isActive() { return this.parts.length > 0 }

    start() {
        this._started = true
        if (this.active) this.activate()
    }

    stop() {
        this._started = false
        this.deactivate()
    }

    /** The skinned meshes under the object (or the object). */
    private _skinned(): SkinnedMesh[] {
        const out: SkinnedMesh[] = []
        ;(this.object as Object3D).traverse(o => { if ((o as SkinnedMesh).isSkinnedMesh) out.push(o as SkinnedMesh) })
        return out
    }

    /** Turns the character into bodies (while the scene plays). */
    activate() {
        if (!this._started || this.parts.length) return
        const ecp = this.ctx?.ecp
        const viewer = this.ctx?.viewer
        const meshes = this._skinned()
        if (!ecp || !viewer || !meshes.length) {
            if (!meshes.length) console.warn('RagdollComponent: no SkinnedMesh under the object', this.object)
            return
        }
        this.object.updateWorldMatrix(true, true)
        // the bones of every skeleton under the object (meshes often share one, or share its bones: each bone once)
        const bones = [...new Set(meshes.flatMap(m => m.skeleton?.bones ?? []))].filter(b => b)
        this._savedBones = bones.map(bone => ({bone, position: bone.position.clone(), quaternion: bone.quaternion.clone()}))
        // the character's size (its height standing): the largest extent of its bones, in any direction, so a character
        // lying down, or made along another axis, measures the same
        const min = _v2.set(Infinity, Infinity, Infinity), max = _s.set(-Infinity, -Infinity, -Infinity)
        for (const b of bones) {
            b.getWorldPosition(_v)
            min.min(_v)
            max.max(_v)
        }
        const ext = max.sub(min)
        const height = Math.max(ext.x, ext.y, ext.z, 1e-3)
        const exclude = this.excludeBones ? new RegExp(this.excludeBones, 'i') : null
        const boneSet = new Set(bones)
        const childBones = (b: Bone) => b.children.filter(c => boneSet.has(c as Bone)) as Bone[]

        // segments: a bone to the child that goes on its chain (with a body when long enough and not excluded): the child
        // most in line with the bone's own direction (from its parent), or for the root the child with the most bones below
        // (the hips to the spine, not to a leg; the chest to the neck, not to an arm)
        interface Seg {bone: Bone, head: Vector3, tail: Vector3, length: number}
        const segs = new Map<Bone, Seg>()
        const count = (b: Object3D): number => childBones(b as Bone).reduce((n, k) => n + 1 + count(k), 0)
        for (const b of bones) {
            if (exclude && exclude.test(b.name)) continue
            const kids = childBones(b)
            if (!kids.length) continue
            const head = b.getWorldPosition(new Vector3())
            let next = kids[0]
            if (kids.length > 1) {
                const parentBone = boneSet.has(b.parent as Bone) ? b.parent as Bone : null
                if (parentBone) {
                    const dir = _v2.subVectors(head, parentBone.getWorldPosition(_v)).normalize()
                    let best = -Infinity
                    for (const k of kids) {
                        const d = k.getWorldPosition(_v).sub(head).normalize().dot(dir)
                        if (d > best) { best = d; next = k }
                    }
                } else {
                    let most = -1
                    for (const k of kids) {
                        const n = count(k)
                        if (n > most) { most = n; next = k }
                    }
                }
            }
            const tail = next.getWorldPosition(new Vector3())
            const length = head.distanceTo(tail)
            if (length < this.minBoneLength * height) continue
            segs.set(b, {bone: b, head, tail, length})
        }
        if (!segs.size) {
            console.warn('RagdollComponent: no bone long enough for a body', this.object)
            return
        }
        // the meshes are drawn wherever the bodies take the bones: three culls a SkinnedMesh by the bounding sphere of
        // its pose where it was made, so once the ragdoll fell away from there it vanished (its shadow still drawn). Only
        // once there are bodies: with none, deactivate() has nothing to undo and would never put the flags back
        this._culled = meshes.map(mesh => [mesh, mesh.frustumCulled] as [SkinnedMesh, boolean])
        for (const mesh of meshes) mesh.frustumCulled = false
        // radii: the median distance of the vertices skinned mostly to each bone from its segment
        const dists = new Map<Bone, number[]>()
        for (const mesh of meshes) {
            const g = mesh.geometry, si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight'), pos = g.getAttribute('position')
            if (!si || !sw || !pos) continue
            const step = Math.max(1, Math.floor(pos.count / 20000))
            for (let i = 0; i < pos.count; i += step) {
                let best = -1, bw = 0
                for (let k = 0; k < 4; k++) {
                    const w = sw.getComponent(i, k)
                    if (w > bw) { bw = w; best = si.getComponent(i, k) }
                }
                const bone = mesh.skeleton.bones[best]
                const seg = bone && segs.get(bone)
                if (!seg || bw < 0.5) continue
                mesh.getVertexPosition(i, _v).applyMatrix4(mesh.matrixWorld)
                // distance to the segment
                const ab = _v2.subVectors(seg.tail, seg.head)
                const t = Math.min(1, Math.max(0, _v.clone().sub(seg.head).dot(ab) / Math.max(ab.lengthSq(), 1e-12)))
                const d = _v.distanceTo(ab.multiplyScalar(t).add(seg.head))
                let list = dists.get(bone)
                if (!list) dists.set(bone, list = [])
                list.push(d)
            }
        }
        const radiusOf = (seg: Seg) => {
            const list = dists.get(seg.bone)
            let r = seg.length * 0.25
            if (list && list.length > 3) {
                list.sort((a, b) => a - b)
                r = list[Math.floor(list.length * 0.5)]
            }
            return Math.min(Math.max(r * this.radiusScale, seg.length * 0.08, height * 0.01), seg.length * 0.6, height * 0.12)
        }
        // masses by volume
        const vols = new Map<Bone, number>()
        let total = 0
        for (const seg of segs.values()) {
            const r = radiusOf(seg)
            const v = Math.PI * r * r * (seg.length + 4 / 3 * r)
            vols.set(seg.bone, v)
            total += v
        }

        const byBone = new Map<Bone, RagdollPart>()
        const parentPart = (b: Bone): RagdollPart | null => {
            for (let p = b.parent; p; p = p.parent) {
                const part = byBone.get(p as Bone)
                if (part) return part
                if (!boneSet.has(p as Bone)) break
            }
            return null
        }
        // bones are listed parents first in three's skeletons; sort by depth to be sure
        const depth = (b: Object3D) => { let d = 0; for (let p = b.parent; p; p = p.parent) d++; return d }
        const ordered = [...segs.values()].sort((a, b) => depth(a.bone) - depth(b.bone))
        const scene = viewer.scene
        for (const seg of ordered) {
            const radius = radiusOf(seg)
            const proxy = new Object3D()
            proxy.name = 'Ragdoll ' + (seg.bone.name || 'bone')
            proxy.userData.excludeFromExport = true
            proxy.userData.userSelectable = false
            // centred on the segment, its y along it
            proxy.position.copy(seg.head).add(seg.tail).multiplyScalar(0.5)
            const dir = _v.subVectors(seg.tail, seg.head).normalize()
            proxy.quaternion.setFromUnitVectors(Y, dir)
            scene.add(proxy)
            proxy.updateMatrixWorld(true)
            const boneWorldQ = seg.bone.getWorldQuaternion(new Quaternion())
            const part: RagdollPart = {
                bone: seg.bone, proxy, parent: parentPart(seg.bone), length: seg.length, radius,
                mass: this.mass * vols.get(seg.bone)! / total,
                boneInProxy: proxy.quaternion.clone().invert().multiply(boneWorldQ),
                headInProxy: new Vector3(0, -seg.length / 2, 0),
                components: [],
            }
            byBone.set(seg.bone, part)
            this.parts.push(part)
        }
        // the components (after every proxy exists: a joint finds its target's body)
        for (const part of this.parts) {
            const o = part.proxy as IObject3D
            // the collider first: the body is made with it (else with a fallback from the proxy, which has no geometry)
            part.components.push(ecp.addComponent(o, {type: PhysicsColliderComponent.ComponentType, state: {
                shape: 'capsule', fit: false, radius: part.radius, halfHeight: Math.max(part.length / 2 - part.radius, 0), friction: this.friction,
            }}).component as APhysicsComponent)
            part.components.push(ecp.addComponent(o, {type: PhysicsBodyComponent.ComponentType, state: {mass: part.mass, angularDamping: this.angularDamping, linearDamping: 0.05}}).component as APhysicsComponent)
            if (!part.parent) continue
            const j = ecp.addComponent(o, PhysicsJointComponent).component
            part.components.push(j)
            j.targetObject = part.parent.proxy
            j.type = 'spherical'
            j.frameAPosition = [0, -part.length / 2, 0]
            // the joint's x (twist) axis along the bone (the proxy's y)
            const fq = _q.setFromUnitVectors(X, Y)
            j.frameARotation = [fq.x, fq.y, fq.z, fq.w]
            j.limitEnabled = true
            j.swingLimit = this.swingLimit
            j.limitLower = -this.twistLimit
            j.limitUpper = this.twistLimit
        }
        this._lastPoses.length = 0
        this._lastBones.length = 0
    }

    /** Back to the animated character: the bodies go, the bones get their poses from before. */
    deactivate() {
        if (!this.parts.length) return
        const ecp = this.ctx?.ecp
        for (const part of [...this.parts].reverse()) {
            const o = part.proxy as IObject3D
            for (const c of [...part.components].reverse()) {
                // stopped first: during the EntityComponentPlugin's stop it no longer stops what it removes
                c.stop()
                ecp?.removeComponent(o, c.uuid)
            }
            part.components.length = 0
            part.proxy.removeFromParent()
        }
        this.parts.length = 0
        for (const s of this._savedBones) {
            s.bone.position.copy(s.position)
            s.bone.quaternion.copy(s.quaternion)
        }
        this._savedBones = []
        for (const [mesh, culled] of this._culled) mesh.frustumCulled = culled
        this._culled = []
        this._objectDirty()
    }

    private _objectDirty() {
        const o = this._object
        if (!o) return
        o.updateMatrixWorld(true)
        o.setDirty?.({change: 'transform', source: RagdollComponent.ComponentType})
    }

    /** An impulse on the whole ragdoll, shared by mass (a throw, a hit). */
    applyImpulse(impulse: V3Like) {
        const physics = getPhysicsPlugin(this.ctx?.viewer)
        if (!physics || !this.parts.length) return
        const total = this.parts.reduce((s, p) => s + p.mass, 0) || 1
        for (const p of this.parts) {
            const k = p.mass / total
            physics.applyImpulse(p.proxy, {x: impulse.x * k, y: impulse.y * k, z: impulse.z * k})
        }
    }

    /** The same velocity for every part. */
    setVelocity(linear: V3Like, angular?: V3Like) {
        const physics = getPhysicsPlugin(this.ctx?.viewer)
        for (const p of this.parts) physics?.setVelocity(p.proxy, linear, angular)
    }

    /** Turns the bones to their bodies (after the physics moved the proxies this frame). */
    preFrame(_e: ViewerEventMap['preFrame']): boolean | void {
        if (!this.parts.length) return
        // anything moved?
        let moved = this._lastPoses.length !== this.parts.length * 7
        if (!moved) {
            for (let i = 0; i < this.parts.length; i++) {
                const p = this.parts[i].proxy, k = i * 7, l = this._lastPoses
                if (l[k] !== p.position.x || l[k + 1] !== p.position.y || l[k + 2] !== p.position.z || l[k + 3] !== p.quaternion.x ||
                    l[k + 4] !== p.quaternion.y || l[k + 5] !== p.quaternion.z || l[k + 6] !== p.quaternion.w) { moved = true; break }
            }
        }
        // or the bones turned by something else since (a GLTF animation's mixer sets them every frame: at rest, the
        // skeleton went back to the animation while its colliders lay still)
        if (!moved) {
            const l = this._lastBones
            if (l.length !== this.parts.length * 7) moved = true
            else for (let i = 0; i < this.parts.length; i++) {
                const b = this.parts[i].bone, k = i * 7
                if (l[k] !== b.quaternion.x || l[k + 1] !== b.quaternion.y || l[k + 2] !== b.quaternion.z || l[k + 3] !== b.quaternion.w ||
                    l[k + 4] !== b.position.x || l[k + 5] !== b.position.y || l[k + 6] !== b.position.z) { moved = true; break }
            }
        }
        if (!moved) return
        for (let i = 0; i < this.parts.length; i++) {
            const p = this.parts[i].proxy, k = i * 7
            this._lastPoses[k] = p.position.x; this._lastPoses[k + 1] = p.position.y; this._lastPoses[k + 2] = p.position.z
            this._lastPoses[k + 3] = p.quaternion.x; this._lastPoses[k + 4] = p.quaternion.y; this._lastPoses[k + 5] = p.quaternion.z; this._lastPoses[k + 6] = p.quaternion.w
        }
        // parents first: each bone's local rotation from its wanted world rotation and its parent's (the proxies are at
        // the scene root: their local pose is their world pose)
        for (const part of this.parts) {
            const bone = part.bone, parent = bone.parent
            const want = _q.copy(part.proxy.quaternion).multiply(part.boneInProxy)
            if (parent) {
                // its ancestors' world matrices, with the rotations set above
                parent.updateWorldMatrix(true, false)
                parent.matrixWorld.decompose(_v2, _q2, _s)
                bone.quaternion.copy(_q2.invert().multiply(want))
            } else bone.quaternion.copy(want)
            if (!part.parent) {
                // the root part moves the skeleton: its bone's position too
                const head = _v.copy(part.headInProxy).applyQuaternion(part.proxy.quaternion).add(part.proxy.position)
                if (parent) head.applyMatrix4(_m.copy(parent.matrixWorld).invert())
                bone.position.copy(head)
            }
            bone.updateMatrix()
        }
        for (let i = 0; i < this.parts.length; i++) {
            const b = this.parts[i].bone, k = i * 7, l = this._lastBones
            l[k] = b.quaternion.x; l[k + 1] = b.quaternion.y; l[k + 2] = b.quaternion.z; l[k + 3] = b.quaternion.w
            l[k + 4] = b.position.x; l[k + 5] = b.position.y; l[k + 6] = b.position.z
        }
        this.object.updateMatrixWorld(true)
        return true
    }
}
