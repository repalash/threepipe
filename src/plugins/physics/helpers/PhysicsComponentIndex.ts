import type {Object3D} from 'three'
import type {IObject3D} from '../../../core'
import {EntityComponentPlugin} from '../../extras/EntityComponentPlugin'
import type {APhysicsComponent} from '../components/APhysicsComponent'
import {CharacterControllerComponent} from '../components/CharacterControllerComponent'
import {PhysicsBodyComponent} from '../components/PhysicsBodyComponent'
import {PhysicsColliderComponent} from '../components/PhysicsColliderComponent'
import {PhysicsJointComponent} from '../components/PhysicsJointComponent'

/** Whether an object has a body component of its own (a body below another is its own body, not part of the other). */
export const isPhysicsBodyObject = (object: Object3D) => !!EntityComponentPlugin.GetComponent(object as IObject3D, PhysicsBodyComponent)

/**
 * The started physics components of a physics plugin, by kind, and which collider components each body owns, for
 * plugins (each keeps its own engine records). Add a component when it starts, remove it when it stops.
 */
export class PhysicsComponentIndex {
    private readonly _bodies = new Set<PhysicsBodyComponent>()
    private readonly _colliders = new Set<PhysicsColliderComponent>()
    private readonly _joints = new Set<PhysicsJointComponent>()
    private readonly _characters = new Set<CharacterControllerComponent>()
    /** Collider components by object (a body finds its own in its subtree, see {@link ownColliders}). */
    private readonly _byObject = new Map<Object3D, PhysicsColliderComponent[]>()
    /** Start order of the collider components (colliders are made in it). */
    private readonly _order = new Map<PhysicsColliderComponent, number>()
    private _seq = 0

    get bodies(): ReadonlySet<PhysicsBodyComponent> { return this._bodies }
    get colliders(): ReadonlySet<PhysicsColliderComponent> { return this._colliders }
    get joints(): ReadonlySet<PhysicsJointComponent> { return this._joints }
    get characters(): ReadonlySet<CharacterControllerComponent> { return this._characters }

    /** No component of any kind (a play starts with the first one). */
    get empty() {
        return !this._bodies.size && !this._colliders.size && !this._joints.size && !this._characters.size
    }

    has(c: APhysicsComponent) {
        return this._setOf(c)?.has(c as never) ?? false
    }

    /** Adds a started component; false when it was there already (or is no kind this index keeps). */
    add(c: APhysicsComponent) {
        const set = this._setOf(c)
        if (!set || set.has(c as never)) return false
        set.add(c as never)
        if (c instanceof PhysicsColliderComponent) {
            this._order.set(c, ++this._seq)
            const list = this._byObject.get(c.object)
            if (list) list.push(c)
            else this._byObject.set(c.object, [c])
        }
        return true
    }

    /** Removes a stopped component; false when it was not there. */
    remove(c: APhysicsComponent) {
        const set = this._setOf(c)
        if (!set?.delete(c as never)) return false
        if (c instanceof PhysicsColliderComponent) {
            this._order.delete(c)
            const list = this._byObject.get(c.object)
            if (list) {
                const i = list.indexOf(c)
                if (i >= 0) list.splice(i, 1)
                if (!list.length) this._byObject.delete(c.object)
            }
        }
        return true
    }

    /** The started collider components on `object` itself, in start order (undefined: none). */
    collidersOn(object: Object3D): readonly PhysicsColliderComponent[] | undefined {
        return this._byObject.get(object)
    }

    /** The nearest body component on the collider's object or a parent (null: a fixed collider of its own). */
    bodyOf(c: PhysicsColliderComponent) {
        return EntityComponentPlugin.GetComponentInParent(c.object, PhysicsBodyComponent) as PhysicsBodyComponent | null
    }

    /**
     * The started collider components a body owns: on its object and below, down to the objects with a body of their
     * own, in start order. Linear in the subtree (a scan of every collider component per body made a play's start
     * quadratic in the bodies).
     */
    ownColliders(owner: PhysicsBodyComponent, out: PhysicsColliderComponent[] = []) {
        const visit = (o: Object3D) => {
            const comps = this._byObject.get(o)
            if (comps) for (const c of comps) out.push(c)
            for (const ch of o.children) if (!isPhysicsBodyObject(ch)) visit(ch)
        }
        visit(owner.object)
        if (out.length > 1) out.sort((a, b) => (this._order.get(a) ?? 0) - (this._order.get(b) ?? 0))
        return out
    }

    /**
     * The started collider components a body on `object` can have held or kept from the meshes around it: on and below
     * `object` (bodies below included), and above it up to the nearest body (bounds colliders that left its meshes out).
     */
    collidersAround(object: Object3D, out: PhysicsColliderComponent[] = []) {
        object.traverse(o => {
            const comps = this._byObject.get(o)
            if (comps) for (const c of comps) out.push(c)
        })
        for (let a = object.parent; a; a = a.parent) {
            const comps = this._byObject.get(a)
            if (comps) for (const c of comps) out.push(c)
            if (isPhysicsBodyObject(a)) break
        }
        return out
    }

    /** Forgets every component. */
    clear() {
        this._bodies.clear()
        this._colliders.clear()
        this._joints.clear()
        this._characters.clear()
        this._byObject.clear()
        this._order.clear()
    }

    private _setOf(c: APhysicsComponent): Set<APhysicsComponent> | null {
        if (c instanceof PhysicsBodyComponent) return this._bodies as Set<APhysicsComponent>
        if (c instanceof PhysicsColliderComponent) return this._colliders as Set<APhysicsComponent>
        if (c instanceof PhysicsJointComponent) return this._joints as Set<APhysicsComponent>
        if (c instanceof CharacterControllerComponent) return this._characters as Set<APhysicsComponent>
        return null
    }
}
