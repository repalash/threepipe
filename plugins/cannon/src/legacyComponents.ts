import {
    ComponentJSON,
    EntityComponentPlugin,
    IObject3D,
    PhysicsBodyComponent,
    PhysicsColliderComponent,
    PhysicsColliderShape,
    RagdollComponent,
    TObject3DComponent,
} from 'threepipe'

/**
 * Loads the threepipe editor's old cannon components as the core physics components: a scene saved with
 * `Cannon3DBodyComponent` and `Cannon3DShapeComponent` plays on any physics plugin. Each loads as an instance of the
 * core component (a subclass named like the old one) and renames its entry in the object's `userData`, so the scene is
 * saved with the core type from then on.
 */

/** Points the object's saved entry of the component at the core type (the next save writes that). */
function migrate(object: IObject3D, uuid: string, type: string) {
    const data = EntityComponentPlugin.GetObjectData(object)
    if (data?.[uuid]) data[uuid].type = type
}

/**
 * `Cannon3DBodyComponent` {mass, type ('static' | 'dynamic' | 'kinematic'), isTrigger, material}: the same mass and
 * type. `isTrigger` makes the shapes below it sensors (see {@link LegacyCannon3DShapeComponent}). The old CannonMaterial
 * reference is not read (its friction and restitution need the editor's material class): the colliders' defaults apply.
 */
export class LegacyCannon3DBodyComponent extends PhysicsBodyComponent {
    static ComponentType = 'Cannon3DBodyComponent'
    /** The old body was a trigger: its shapes load as sensors. */
    legacyTrigger = false

    init(object: IObject3D, state: ComponentJSON['state']) {
        const s = {...state}
        this.legacyTrigger = !!s.isTrigger
        // the old default mass was 1 (an unset mass is 1, not "from the density")
        if (s.mass === undefined) s.mass = 1
        delete s.isTrigger
        delete s.material
        super.init(object, s)
        migrate(object, this.uuid, PhysicsBodyComponent.ComponentType)
    }
}

const shapeMap: Record<string, {shape: PhysicsColliderShape, fit: boolean, params?: Record<string, number | number[]>}> = {
    autoBox: {shape: 'box', fit: true},
    autoSphere: {shape: 'sphere', fit: true},
    autoCylinder: {shape: 'cylinder', fit: true},
    autoConvex: {shape: 'hull', fit: true},
    autoTrimesh: {shape: 'trimesh', fit: true},
    // the old fixed parameters (half extents 1, radius 1, a cylinder 1 high)
    box: {shape: 'box', fit: false, params: {halfExtents: [1, 1, 1]}},
    sphere: {shape: 'sphere', fit: false, params: {radius: 1}},
    cylinder: {shape: 'cylinder', fit: false, params: {radius: 1, halfHeight: 0.5}},
    convex: {shape: 'hull', fit: true},
    trimesh: {shape: 'trimesh', fit: true},
}

/**
 * `Cannon3DShapeComponent` {type: 'autoBox' | 'autoSphere' | 'autoCylinder' | 'autoConvex' | 'autoTrimesh' | 'box' |
 * 'sphere' | 'cylinder' | 'convex' | 'trimesh'}: 'auto*' fit the object's geometry; 'box', 'sphere' and 'cylinder' had
 * fixed sizes (half extents 1, radius 1, height 1). A sensor under an old trigger body. Unlike the old one, a shape
 * with no body above it is a fixed collider (it was ignored).
 */
export class LegacyCannon3DShapeComponent extends PhysicsColliderComponent {
    static ComponentType = 'Cannon3DShapeComponent'

    init(object: IObject3D, state: ComponentJSON['state']) {
        const s: Record<string, unknown> = {...state}
        const m = shapeMap[(s.type as string) ?? 'autoBox'] ?? shapeMap.autoBox
        delete s.type
        Object.assign(s, {shape: m.shape, fit: m.fit}, m.params)
        const body = EntityComponentPlugin.GetComponentInParent(object, PhysicsBodyComponent)
        if (body instanceof LegacyCannon3DBodyComponent && body.legacyTrigger) s.sensor = true
        super.init(object, s)
        migrate(object, this.uuid, PhysicsColliderComponent.ComponentType)
    }
}

/**
 * `CannonRagdollComponent` {scale, angle, angleShoulders, twistAngle, mass, autoCreateOnInit, hideRagdollMeshes}: the
 * core RagdollComponent (made from the character's own skeleton, not the old fixed set of 11 boxes). `angle` is the swing
 * limit, `twistAngle` the twist, `mass` the old mass of each of its 11 parts (so 11 x mass in all), `autoCreateOnInit`
 * becomes `active`. `scale`, `angleShoulders` and `hideRagdollMeshes` have no counterpart (the bodies follow the bones).
 */
export class LegacyCannonRagdollComponent extends RagdollComponent {
    static ComponentType = 'CannonRagdollComponent'

    init(object: IObject3D, state: ComponentJSON['state']) {
        const s: Record<string, unknown> = {}
        if (typeof state.angle === 'number') s.swingLimit = state.angle
        if (typeof state.twistAngle === 'number') s.twistLimit = state.twistAngle
        s.mass = 11 * (typeof state.mass === 'number' ? state.mass : 1)
        if (typeof state.autoCreateOnInit === 'boolean') s.active = state.autoCreateOnInit
        super.init(object, s)
        migrate(object, this.uuid, RagdollComponent.ComponentType)
    }
}

/** The old cannon components, for EntityComponentPlugin.addComponentType. */
export const legacyCannonComponents: TObject3DComponent[] = [LegacyCannon3DBodyComponent, LegacyCannon3DShapeComponent, LegacyCannonRagdollComponent]
