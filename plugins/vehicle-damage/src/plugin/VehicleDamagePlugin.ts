import {
    AssetExporterEventMap,
    AViewerPluginEventMap,
    AViewerPluginSync,
    Box3,
    BufferGeometry,
    EntityComponentPlugin,
    EventDispatcher,
    Group,
    IMaterial,
    IObject3D,
    Matrix4,
    Mesh,
    Object3D,
    onChange,
    PhysicalMaterial,
    PhysicsBodyComponent,
    Q4Like,
    setObjectWorldPose,
    Quaternion,
    serialize,
    ThreeViewer,
    uiButton,
    uiDropdown,
    uiFolderContainer,
    uiMonitor,
    uiToggle,
    V3Like,
    Vector3,
} from 'threepipe'
import type RAPIER from '@dimforge/rapier3d-compat'
import type {RapierPhysics} from '@threepipe/rapier'
import type {ExternalColliderOptions, RapierColliderProvider, RapierPhysicsPlugin} from '@threepipe/rapier/plugin'
import {buildShellLattice, DamageLattice, DamageSolverOptions, DamageState, ShellLattice, ShellLatticeOptions} from '../lattice'
import {bodyCage, BodyLattice, bodyLattice, fitBody, PartSpec, STAND_IN_BODY, standInBody} from '../body'
import {RapierDamageBody} from '../rapier/RapierDamageBody'
import type {RapierDamageBodyEventMap, RapierDamageContacts} from '../rapier/RapierDamageBody'
import {DamageRoster} from '../rapier/DamageRoster'
import {DamageDeformer, DeformedPart, plainDeformAttributes} from '../three/DamageDeformer'
import {initDamageAttributes} from '../three/attributes'
import {XRAY_MODES, XrayMode} from '../three/DamageXrayBase'
import {ThreepipeDamageXray} from './ThreepipeDamageXray'
import {vehicleDamagePaintExtension} from './paint'
import {VehicleDamageComponent} from './VehicleDamageComponent'

interface MeshRecord {
    mesh: Mesh
    geometry: BufferGeometry
    /** The mesh's layers mask, restored at the stop (the x-ray's 'xray' mode hides the mesh by its layers). */
    layers: number
    frustumCulled: boolean
    /** The mesh's physical materials with the paint (released at the stop, see `_paintUsers`). */
    painted: IMaterial[]
    /** The mesh in the body's frame at the start (the object's world pose without its scale): where it is on a loose
     * panel's body, which starts at the car body's pose. */
    toBody: Matrix4
    part: DeformedPart
    /** While it follows a loose panel's body: its own matrix settings, restored when the panel is back on or at the
     * stop (null: not following). */
    following: {matrixAutoUpdate: boolean, matrix: Matrix4} | null
}

interface DamageRecord {
    comp: VehicleDamageComponent
    lattice: ShellLattice
    /**
     * The damage body: the car's own (adopted by the physics plugin), or the one on its PhysicsBodyComponent's body
     * while the provider is attached (replaced when that body is remade); null while it is not.
     */
    damage: RapierDamageBody | null
    /** The collider provider of a car with a PhysicsBodyComponent (null: the car has its own body). */
    provider: RapierColliderProvider | null
    /** Whether the provider is set on the physics plugin (the PhysicsBodyComponent is dynamic); null: not decided yet. */
    provided: boolean | null
    /** The damage the next damage body starts from (the saved damage, or the last one taken off a remade body). */
    kept: DamageState | null
    /** Whether {@link kept} (null: undamaged) is what the component's savedDamage holds (no need to write it again). */
    keptSaved: boolean
    /** Where the car's own body starts (the object's world pose, without its scale). */
    start: {position: Vector3, quaternion: Quaternion}
    /** The PhysicsBodyComponent's body as it went (its world pose and velocities), for the car's own body that takes
     * over when that component is removed mid-play (see _switchBody); null: none. */
    handoff: {position: V3Like, quaternion: Q4Like, lin: V3Like, ang: V3Like} | null
    deformer: DamageDeformer
    meshes: MeshRecord[]
    xray: ThreepipeDamageXray
    /** The x-ray's parent: in the body's frame (undoes the object's scale). */
    xrayRoot: Group
    xrayVersion: number
    pose: {position: Vector3, quaternion: Quaternion, scale: Vector3}
    seq: number
    /** Stops registering the car's colliders again after each hull rebuild (null: no damage body). */
    offHull: (() => void) | null
    /** The damage version last written to the component's savedDamage (see VehicleDamageComponent.saveDamage). */
    savedVersion: number
    /** The rotation of the lattice's frame in the body's (the component's forward and up; null: none). */
    latticeRotation: Quaternion | null
    /** The loose panels of its damage bodies, the meshes of each (by its id: under the object's child of that name), and
     * the bodies of those loose now. */
    parts: PartSpec[]
    partMeshes: Map<string, MeshRecord[]>
    loose: Map<string, RAPIER.RigidBody>
}

/** The damage a car's next damage body starts from, and whether it is what the component's savedDamage holds. */
interface Kept {state: DamageState | null, saved: boolean}

/** A car's body from a {@link VehicleDamageBodyProvider}: the lattice and the panels that can come loose. */
export interface VehicleDamageBody {
    /**
     * The lattice in the lattice's frame (+z forward, +y up, the origin on the ground under the middle, metres): its build
     * options (`bodyLattice(...).lattice`, `standInBody().lattice`, with `blocks` for rigid parts) or a built
     * `ShellLattice` (one build shared by the cars of a kind). A `BodyLattice` is one.
     */
    lattice: ShellLatticeOptions | ShellLattice
    /** Panels that can come loose (default none). The meshes under the car's child named as a part's `id` follow its body
     * once loose. */
    parts?: PartSpec[]
}

/** What the plugin knows of a car when it asks a {@link VehicleDamageBodyProvider} for its body. */
export interface VehicleDamageBodyContext {
    /** The car's size from its meshes' bounds in the lattice's frame (metres): length along z, width along x, height of
     * the top above the origin. Null: no meshes. Fit a description with it: `fitBody(myTruck, size)`. */
    size: {length: number, width: number, height: number} | null
    /** The lattice's mass for the component's `mass` ({@link VehicleDamagePlugin.LATTICE_MASS_SHARE} of it), for the
     * lattice's `totalMass`. */
    totalMass: number
}

/** Gives a car's body ({@link VehicleDamagePlugin.bodyProvider}); null: the component's own (its `body`, the stand-in). */
export type VehicleDamageBodyProvider = (component: VehicleDamageComponent, context: VehicleDamageBodyContext) => VehicleDamageBody | null

/**
 * Soft-body vehicle damage for threepipe: {@link VehicleDamageComponent}s make Rapier damage bodies ({@link RapierDamageBody},
 * in the `RapierPhysicsPlugin`'s world), and one loop on the viewer's `preFrame` bends their objects' meshes with the
 * lattice ({@link DamageDeformer}), draws the x-ray, and marks the viewer dirty and resets the shadows once, only when a
 * lattice moved.
 *
 * - The components are data, as `@threepipe/rapier`'s: they register when the EntityComponentPlugin starts (plays) and
 *   unregister when it stops, which restores the objects' poses, their meshes' geometries and materials. Removals go
 *   newest first, before the next creation or step (Rapier's results follow the order of its arenas).
 * - The body: a car without a `PhysicsBodyComponent` gets a body of its own, adopted by the RapierPhysicsPlugin
 *   (`adoptBody`). A car with one keeps that component's body: the plugin gives it the damage hull as its colliders
 *   through the RapierPhysicsPlugin's collider provider (`setColliderProvider`), and when the physics plugin remakes
 *   that body (a setting, a reset) the damage body is made again on the new one, with the damage it had.
 * - The body: the stand-in fitted to the object, the component's `body` (data), or the plugin's
 *   {@link VehicleDamagePlugin.bodyProvider}.
 * - Frame and units: the lattice is in metres, +z forward and +y up, turned onto the component's `forward` and `up` in
 *   the object, its lengths from the RapierPhysicsPlugin's `lengthUnitsPerMeter` (a car in centimetres in a scene in
 *   centimetres dents as one in metres).
 * - Impacts: every impact of the world goes to the damage bodies in turn (a {@link DamageRoster}), so two damaged cars
 *   dent each other.
 * - The paint: the damage paint extension ({@link vehicleDamagePaintExtension}) on the meshes' physical materials, with
 *   the damage attributes on their geometry.
 *
 * ```ts
 * const rapier = viewer.addPluginSync(new RapierPhysicsPlugin(RAPIER))
 * const damage = viewer.addPluginSync(VehicleDamagePlugin)
 * ecp.addComponent(carModel, VehicleDamageComponent)
 * ```
 */
/** A damage body's event as the plugin sends it: with the car's object and component. */
export type VehicleDamageEvent<K extends keyof RapierDamageBodyEventMap> = RapierDamageBodyEventMap[K] & {
    object: IObject3D, component: VehicleDamageComponent,
}

/** The events of the {@link VehicleDamagePlugin}: each damage body's ({@link RapierDamageBodyEventMap}), for its car. */
export interface VehicleDamagePluginEventMap extends AViewerPluginEventMap {
    impact: VehicleDamageEvent<'impact'>
    crushStart: VehicleDamageEvent<'crushStart'>
    crushEnd: VehicleDamageEvent<'crushEnd'>
    partChanged: VehicleDamageEvent<'partChanged'>
    settled: VehicleDamageEvent<'settled'>
    repaired: VehicleDamageEvent<'repaired'>
}

const damageEvents = ['impact', 'crushStart', 'crushEnd', 'partChanged', 'settled', 'repaired'] as const

@uiFolderContainer('Vehicle Damage')
export class VehicleDamagePlugin extends AViewerPluginSync<VehicleDamagePluginEventMap> {
    public static readonly PluginType = 'VehicleDamagePlugin'
    /** The stand-in body's height (m, its roof), for fitting it to an object's bounds. */
    static readonly STAND_IN_HEIGHT = Math.max(...STAND_IN_BODY.sections.map(s => s.top))
    /** A fitted object up to this many times the stand-in keeps the lattice's spacing in metres; a larger one gets a
     * coarser lattice (the node count of one this many times the stand-in). */
    static MAX_UNSCALED = 2
    /** A fitted object larger than the stand-in by more than this factor is reported (a model in centimetres). */
    static LARGE_SCALE = 4
    /** The damage lattice's share of the component's `mass` (the stand-in's tuned 800 of 1200 kg), so the lattice's
     * inertia follows the body's: at the same speed, twice the mass has twice the energy to crush with. A body
     * provider's lattice keeps its own `totalMass` (the provider is given this share's). */
    static LATTICE_MASS_SHARE = 2 / 3
    dependencies = [EntityComponentPlugin]

    /**
     * Whether a collider's body is held by load-limited joints (a guard rail piece on its posts), for every damage body
     * the plugin makes ({@link RapierDamageBody.heldBy}): set once, it lasts across rebuilds and repairs.
     */
    heldBy: ((collider: RAPIER.Collider) => number | null) | null = null

    // before the settings: @onChange calls _applyXray as the fields initialise, which reads _records
    private readonly _comps = new Set<VehicleDamageComponent>()
    private readonly _records = new Map<VehicleDamageComponent, DamageRecord>()
    private readonly _pendingRemovals: {seq: number, damage: RapierDamageBody}[] = []
    private readonly _lattices = new Map<string, ShellLattice>()
    /**
     * The meshes using each material's paint extension: a material shared by meshes (or cars) gets it once, and loses it
     * when its last user stops, only if this plugin added it (`owned`).
     */
    private readonly _paintUsers = new Map<IMaterial, {count: number, owned: boolean}>()
    private _seq = 0
    private _physics: RapierPhysics | null = null
    private _offImpact: (() => void) | null = null
    private _offPreFrame: (() => void)[] = []
    /** The RapierPhysicsPlugin whose `bodyBuilt` events the plugin listens to. */
    private _bodyEvents: RapierPhysicsPlugin | null = null
    /** The viewer's exporter, while added (see _onExport). */
    private _exporter: EventDispatcher<{exportFile: AssetExporterEventMap['exportFile']}> | null = null
    /** The dented meshes an export in progress sees at rest: the geometry each shows again after it (null: through
     * forcedOverrideGeometry; undefined: its geometry was left), and a loose panel's mesh its matrix on the panel's
     * body. */
    private readonly _exported = new Map<Mesh, {record: MeshRecord, geometry?: BufferGeometry | null, matrix?: Matrix4}>()
    /** Each component's collider provider (one per component: setting it again only changes its options). */
    private readonly _providers = new WeakMap<VehicleDamageComponent, RapierColliderProvider>()
    private _errorReported = false

    @serialize()
    @uiToggle('Enabled')
        enabled = true

    /** The x-ray of every damage body: off, over the body, or the frame alone (the body hidden). */
    @serialize()
    @onChange(VehicleDamagePlugin.prototype._applyXray)
    @uiDropdown('X-ray', XRAY_MODES.map(m => ({label: m, value: m})))
        xray: XrayMode = 'off'

    @uiButton('Repair all')
        repairAll = () => {
            for (const c of this._records.keys()) this.repairComponent(c)
        }

    /** Damage bodies playing. */
    @uiMonitor('Damage bodies')
        count = 0

    /** Solver options of new damage bodies (`DamageSolverOptions`). */
    solver: Partial<DamageSolverOptions> = {}

    /**
     * Gives each car's body: its lattice and loose panels, for a vehicle the component's `body` can't describe (a bike, a
     * truck with a body of its own shape), asked each time the car's damage body is made (a start, a setting that
     * changes the body). Null (default) or a null result: the component's `body` (the stand-in's, fitted to the object's
     * bounds if the component's `fit` is on). A body from it replaces all of the component's `body`.
     */
    bodyProvider: VehicleDamageBodyProvider | null = null

    /** The damage bodies of the world, fed with its impacts. */
    readonly roster = new DamageRoster()

    private _rapier() {
        return this._viewer?.getPlugin<RapierPhysicsPlugin>('RapierPhysicsPlugin') ?? null
    }

    /** The world's physics, once the RapierPhysicsPlugin has one; listens to its impacts. */
    private _physicsNow() {
        const p = this._rapier()?.physics ?? null
        if (p !== this._physics) {
            this._offImpact?.()
            this._offImpact = null
            this._physics = p
            if (p) this._offImpact = p.onImpact(e => this.roster.handleImpact(e))
        }
        return p
    }

    onAdded(viewer: ThreeViewer) {
        super.onAdded(viewer)
        const rp = this._rapier()
        if (!rp) console.error('VehicleDamagePlugin: RapierPhysicsPlugin is required (add it first)')
        // a PhysicsBodyComponent's body made or remade: the hull goes on it while it is dynamic (see _syncProvider)
        rp?.addEventListener('bodyBuilt', this._onBodyBuilt)
        this._bodyEvents = rp
        // removals and creations before the physics step (the RapierPhysicsPlugin steps at order -1), the meshes after it
        for (const [order, callback] of [[-2, this._beforeStep], [0, this._afterStep]] as const) {
            const off = viewer.on('preFrame', {order, callback})
            if (off) this._offPreFrame.push(off)
        }
        const ecp = viewer.getPlugin(EntityComponentPlugin)
        if (!ecp) console.error('VehicleDamagePlugin: EntityComponentPlugin is required')
        if (ecp && !ecp.hasComponentType(VehicleDamageComponent)) ecp.addComponentType(VehicleDamageComponent)
        this._exporter = (viewer as {assetManager?: {exporter?: VehicleDamagePlugin['_exporter']}}).assetManager?.exporter ?? null
        this._exporter?.addEventListener('exportFile', this._onExport)
    }

    onRemove(viewer: ThreeViewer) {
        this._exportEnd()
        this._exporter?.removeEventListener('exportFile', this._onExport)
        this._exporter = null
        for (const off of this._offPreFrame) off()
        this._offPreFrame = []
        const ecp = viewer.getPlugin(EntityComponentPlugin)
        // stops the components: their bodies go, the objects get their poses and meshes back
        if (ecp?.hasComponentType(VehicleDamageComponent)) ecp.removeComponentType(VehicleDamageComponent)
        this._flushRemovals()
        this._bodyEvents?.removeEventListener('bodyBuilt', this._onBodyBuilt)
        this._bodyEvents = null
        this._offImpact?.()
        this._offImpact = null
        this._physics = null
        super.onRemove(viewer)
    }

    // ---------- export ----------

    /**
     * An export of a model sees each dented mesh in it at rest (its geometry from before the play, and a loose panel's
     * mesh its own transform, not the panel body's), and the dented ones again after: the damage is the component's
     * (savedDamage), not the model's shape. Exported dented, a reloaded car took its dents as its rest shape: its saved
     * damage dented it again, and a repair could not bring the model back (nor put a loose panel back where it was).
     */
    private _onExport = (e: AssetExporterEventMap['exportFile']) => {
        if (e.state === 'processing') {
            const root = (e.obj as IObject3D).isObject3D ? e.obj as Object3D : null
            if (!root) return
            for (const r of this._records.values()) for (const m of r.meshes) {
                if (this._exported.has(m.mesh)) continue
                let p: Object3D | null = m.mesh
                while (p && p !== root) p = p.parent
                if (!p) continue
                const mesh = m.mesh as Mesh & IObject3D, entry: {record: MeshRecord, geometry?: BufferGeometry | null, matrix?: Matrix4} = {record: m}
                if (mesh.__objectSetup) {
                    // a threepipe object: the export's own override (as for its placeholders), unless it has one
                    if (mesh.forcedOverrideGeometry === undefined) {
                        mesh.forcedOverrideGeometry = m.geometry as IObject3D['forcedOverrideGeometry']
                        entry.geometry = null
                    }
                } else {
                    entry.geometry = m.mesh.geometry as BufferGeometry
                    m.mesh.geometry = m.geometry
                }
                // a loose panel's mesh: its own transform (not followed while the export runs, see _followParts)
                const f = m.following
                if (f) {
                    entry.matrix = mesh.matrix.clone()
                    mesh.matrixAutoUpdate = f.matrixAutoUpdate
                    if (f.matrixAutoUpdate) mesh.updateMatrix()
                    else mesh.matrix.copy(f.matrix)
                    mesh.matrixWorldNeedsUpdate = true
                }
                this._exported.set(m.mesh, entry)
            }
        } else if (e.state === 'done' || e.state === 'error') this._exportEnd()
    }

    /** The meshes an export saw at rest show their dented geometry again. */
    private _exportEnd() {
        for (const [mesh, e] of this._exported) {
            if (e.geometry) mesh.geometry = e.geometry
            else if (e.geometry === null) delete (mesh as Mesh & IObject3D).forcedOverrideGeometry
            // still on its loose panel (not put back meanwhile): on the panel's body again
            if (e.matrix && e.record.following) {
                mesh.matrixAutoUpdate = false
                mesh.matrix.copy(e.matrix)
                mesh.matrixWorldNeedsUpdate = true
            }
        }
        this._exported.clear()
    }

    // ---------- the frame ----------

    private _guard(f: () => void) {
        // an exception in a preFrame listener stops the viewer's frames for good: report it once and go on
        try {
            f()
        } catch (err) {
            if (!this._errorReported) {
                this._errorReported = true
                console.error('VehicleDamagePlugin: the frame failed', err)
            }
        }
    }

    private _beforeStep = () => this._guard(() => {
        // removals go even while disabled: the physics plugin steps on, and a removed car's body left in the world was an
        // invisible obstacle until the damage was enabled again
        this._flushRemovals()
        if (this.isDisabled()) return
        // components that started before the world existed
        if (this._comps.size > this._records.size && this._physicsNow()) for (const c of this._comps) if (!this._records.has(c)) this._create(c)
        // a PhysicsBodyComponent added to a playing car, or removed from it: the car moves to the other body (see _switchBody)
        for (const [c, r] of [...this._records]) {
            if (!!EntityComponentPlugin.GetComponent(c.object as IObject3D, PhysicsBodyComponent) !== !!r.provider) this._switchBody(c)
        }
    })

    /**
     * A playing car whose object got a PhysicsBodyComponent (the physics plugin gave the car's own body back and made the
     * component's) or lost it (its body went): the car is made again on the other body, with its damage and its motion
     * (the component's body takes the provider; without one, a body of its own where the car is). Before the step, so
     * the old body never steps beside the new one.
     */
    private _switchBody(c: VehicleDamageComponent) {
        const r = this._records.get(c)
        if (!r) return
        const d = r.damage
        const kept: Kept = d ? {state: d.snapshot(), saved: r.savedVersion === d.version} : {state: r.kept, saved: r.keptSaved}
        const b = d?.body.isValid() ? d.body : null
        // the motion to carry on: the body now, or the PhysicsBodyComponent's as it went (its provider detached before
        // this, and the physics plugin put the object back at its pose from before the play: the car's own body,
        // made there at rest, teleported and stopped the car)
        const live = b ? {position: {...b.translation()}, quaternion: {...b.rotation()}, lin: {...b.linvel()}, ang: {...b.angvel()}} : r.handoff
        r.handoff = null
        this._remove(c, false)
        this._flushRemovals()
        if (live && !b) setObjectWorldPose(c.object, live.position, live.quaternion)
        this._create(c, r.pose, kept)
        const now = this._records.get(c)?.damage?.body
        if (!now || !live) return
        now.setLinvel(live.lin, true)
        now.setAngvel(live.ang, true)
    }

    private _afterStep = () => this._guard(() => {
        const viewer = this._viewer
        if (!viewer || this.isDisabled()) return
        let changed = false
        for (const r of this._records.values()) {
            const d = r.damage
            // (a car whose PhysicsBodyComponent has no body yet: its meshes stay at rest)
            if (!d) continue
            if (r.deformer.update(d.damage, d.version)) changed = true
            if (r.loose.size && this._followParts(r)) changed = true
            // the settled damage kept with the component (its exact state: asleep, no elastic motion)
            if (r.comp.saveDamage && d.damage.asleep && r.savedVersion !== d.version) {
                r.comp.savedDamage = d.damage.encodeState()
                r.savedVersion = d.version
            }
            if (this.xray !== 'off' && r.xrayVersion !== d.version) {
                if (r.xray.lattice !== d.lattice) r.xray.attach(r.xrayRoot, d.lattice)
                r.xray.update(d.damage)
                r.xrayVersion = d.version
                changed = true
            }
        }
        if (changed) {
            // threepipe renders shadow maps on demand: the dented shape casts a new shadow
            viewer.renderManager.resetShadows()
            viewer.setDirty(this)
        }
    })

    protected _applyXray() {
        for (const r of this._records.values()) {
            r.xray.mode = this.xray
            r.xrayVersion = -1
        }
        this._viewer?.setDirty(this)
        this.uiConfig?.uiRefresh?.(true)
    }

    // ---------- components ----------

    /** Called by {@link VehicleDamageComponent.start}. */
    addComponent(c: VehicleDamageComponent) {
        if (this._comps.has(c)) return
        this._comps.add(c)
        if (this._physicsNow()) this._create(c)
    }

    /** Called by {@link VehicleDamageComponent.stop}: the object's pose and meshes back, its body removed. */
    removeComponent(c: VehicleDamageComponent) {
        if (!this._comps.delete(c)) return
        this._remove(c)
    }

    /**
     * Registers a playing component's car with the physics plugin again (its event options changed): the damage and the
     * body stay.
     */
    registerComponent(c: VehicleDamageComponent) {
        const r = this._records.get(c)
        if (!r) return
        // the same provider set again: the physics plugin takes the new options only
        if (r.provider) {
            if (r.provided) this._rapier()?.setColliderProvider(c.object, r.provider, this._colliderOptions(c))
        } else if (r.damage) this._adopt(c, r.damage)
    }

    /**
     * Repairs a component's car ({@link VehicleDamageComponent.repair}, Repair all): its saved damage cleared, and while it
     * plays its damage body reset and no damage kept for the next one (a PhysicsBodyComponent's body not made yet, or
     * remade later). The undamaged car is what the cleared savedDamage holds.
     */
    repairComponent(c: VehicleDamageComponent) {
        c.savedDamage = ''
        const r = this._records.get(c)
        if (!r) return
        r.kept = null
        r.keptSaved = true
        if (r.damage) {
            r.damage.reset()
            r.savedVersion = r.damage.version
        }
    }

    /** The crushes' contacts, counted with the engine's by the physics plugin (see RapierDamageContacts). */
    private readonly _contacts: RapierDamageContacts = {
        hold: (cell, other, hit) => { this._rapier()?.holdContact(cell, other, hit) },
        release: (cell, other) => this._rapier()?.releaseHeldContact(cell, other),
    }

    /** The physics plugin's event options for a component's hull. */
    private _colliderOptions(c: VehicleDamageComponent): ExternalColliderOptions {
        // the approach speed in the scene's units
        return {contactEvents: c.contactEvents, hitEvents: c.hitEvents, hitThreshold: c.hitThreshold * this._unit()}
    }

    /** The car in the physics contract: its own damage body adopted by the RapierPhysicsPlugin with the component's options. */
    private _adopt(c: VehicleDamageComponent, damage: RapierDamageBody) {
        this._rapier()?.adoptBody(c.object, damage.body, this._colliderOptions(c))
    }

    /**
     * Makes a playing component's damage body again from its settings (a setting that changes the body changed), where
     * the car is, with its velocity and its damage (unless the lattice changed: another fit or size). On a
     * PhysicsBodyComponent's body, the body stays: the damage body on it is made again, its colliders swapped in place
     * (the body's touches carry on).
     */
    refreshComponent(c: VehicleDamageComponent) {
        const r = this._records.get(c)
        if (!r) return
        const d = r.damage
        // the damage kept, unless the lattice changed (another fit or size): then the car is new (see _newDamage)
        const kept: Kept = d ? {state: d.snapshot(), saved: r.savedVersion === d.version} : {state: r.kept, saved: r.keptSaved}
        if (r.provider) {
            if (d) this._dropDamage(r, d).dispose()
            this._teardown(r, false)
            const now = this._setup(c, r.pose, kept, r.provider, r.provided)
            if (d) {
                this._attach(now, d.body)
                this._rapier()?.refreshColliders(c.object)
            }
            return
        }
        if (!d) return
        const v = d.body.linvel(), w = d.body.angvel()
        const linvel = {x: v.x, y: v.y, z: v.z}, angvel = {x: w.x, y: w.y, z: w.z}
        this._remove(c, false)
        this._flushRemovals()
        this._create(c, r.pose, kept)
        const now = this._records.get(c)?.damage
        if (!now) return
        now.body.setLinvel(linvel, true)
        now.body.setAngvel(angvel, true)
    }

    /**
     * The damage body of a component's object, or of any object below it (null: none, or the object's
     * PhysicsBodyComponent has no body now).
     */
    damageOf(object: Object3D) {
        for (const r of this._records.values()) {
            let o: Object3D | null = object
            while (o && o !== r.comp.object) o = o.parent
            if (o) return r.damage
        }
        return null
    }

    /**
     * The body for a component: the plugin's body provider's, else the component's `body` (the stand-in's where it leaves
     * a field out), the description fitted to the bounds (in the body's frame) if the component's `fit` is on.
     */
    private _body(c: VehicleDamageComponent, bounds: Box3): {lattice: ShellLattice, parts: PartSpec[]} {
        const box = bounds.isEmpty() ? null : {length: bounds.max.z - bounds.min.z, width: bounds.max.x - bounds.min.x, height: bounds.max.y}
        const totalMass = c.mass * VehicleDamagePlugin.LATTICE_MASS_SHARE
        const provided = this.bodyProvider?.(c, {size: box, totalMass})
        if (provided) {
            const L = provided.lattice
            return {lattice: (L as ShellLattice).restPos ? L as ShellLattice : buildShellLattice(L as ShellLatticeOptions), parts: provided.parts ?? []}
        }
        const o = c.body ?? {}
        const size = box && box.length > 0.1 && box.width > 0.1 && box.height > 0.1 ? box : null
        const fitted = c.fit && size
        // one build per size, mass and body: the lattice is the same for every body of them, and building it is the slow
        // part (the parts don't change the lattice)
        const key = (fitted ? `${size.length.toFixed(3)} ${size.width.toFixed(3)} ${size.height.toFixed(3)}` : 'stand-in') + ` ${totalMass}` +
            (c.body ? ' ' + JSON.stringify({...o, parts: undefined}) : '')
        let lattice = this._lattices.get(key)
        if (!lattice) {
            let b: BodyLattice
            const d0 = o.description ?? STAND_IN_BODY
            if (fitted) {
                // the lattice's spacing and shell thickness are in metres (0.25 and 0.08 m): a model up to MAX_UNSCALED
                // times the stand-in (a van, a truck) keeps them; a larger one gets them scaled up with it, so its node
                // count stays that of a model MAX_UNSCALED times the stand-in (a car modelled in centimetres is 100
                // times larger: at 0.25 m it would have millions of nodes, and the page would hang)
                const ratio = Math.max(size.length / STAND_IN_BODY.length, size.width / STAND_IN_BODY.width, size.height / VehicleDamagePlugin.STAND_IN_HEIGHT)
                const k = Math.max(1, ratio / VehicleDamagePlugin.MAX_UNSCALED)
                if (ratio > VehicleDamagePlugin.LARGE_SCALE) console.warn(`VehicleDamageComponent: the object is ${size.length.toFixed(1)} x ${size.width.toFixed(1)} x ${size.height.toFixed(1)} units, ${ratio.toFixed(0)} times the stand-in car: the physics is in metres (scale the model to metres for real masses and dents)`, c.object)
                const d = fitBody(d0, size)
                const cage = o.beams && o.keyPoints ? null : bodyCage(d)
                b = bodyLattice(d, o.beams ?? cage!.beams, o.keyPoints ?? cage!.keyPoints, k > 1 ? {spacing: 0.25 * k, thickness: 0.08 * k, totalMass} : {totalMass})
            } else if (o.description) {
                const cage = o.beams && o.keyPoints ? null : bodyCage(o.description)
                b = bodyLattice(o.description, o.beams ?? cage!.beams, o.keyPoints ?? cage!.keyPoints, {totalMass})
            } else {
                // the stand-in at its own size has its own cage and key points
                b = standInBody({totalMass})
                if (o.beams) b.lattice.beams = o.beams
                if (o.keyPoints) b.lattice.keyPoints = o.keyPoints
            }
            const options: ShellLatticeOptions = {...b.lattice}
            // a breakStrain saved as null: JSON has no Infinity (an unbreakable zone)
            if (o.zones) options.zones = o.zones.map(z => ({...z, breakStrain: z.breakStrain ?? Infinity}))
            if (o.blocks) options.blocks = o.blocks
            lattice = buildShellLattice(options)
            this._lattices.set(key, lattice)
        }
        return {lattice, parts: o.parts ?? []}
    }

    /**
     * Starts a component's car: its record (the lattice, the meshes on the deformer, the x-ray), then its damage body.
     * Without a PhysicsBodyComponent on the object: a body of its own, adopted by the physics plugin. With one: the
     * component's collider provider, which puts a damage body on that component's body each time the physics plugin
     * makes it (now if it plays, else when it starts), so the record does not depend on when the body appears.
     * @param pose - the pose the stop restores (default: the object's now, before the play)
     * @param kept - the damage to start from (default: the component's saved damage, see VehicleDamageComponent.saveDamage)
     */
    private _create(c: VehicleDamageComponent, pose?: DamageRecord['pose'], kept?: Kept) {
        const rp = this._rapier(), p = this._physicsNow()
        if (!rp || !p || this._records.has(c)) return
        this._flushRemovals()
        if (EntityComponentPlugin.GetComponent(c.object as IObject3D, PhysicsBodyComponent)) {
            this._syncProvider(this._setup(c, pose, kept, this._providerOf(c), null))
            return
        }
        const r = this._setup(c, pose, kept, null, null)
        const damage = this._newDamage(r, p)
        // the car in the physics contract (body methods, queries, events name the object) and following its body;
        // registered again after each hull rebuild, which swaps the hull's colliders (no touch end and begin across it)
        this._adopt(c, damage)
        r.offHull = damage.addHullListener(() => this._adopt(c, damage))
    }

    /** Scene units in a metre: the physics plugin's `lengthUnitsPerMeter` (its world's `lengthUnit`, which damage bodies
     * read). */
    private _unit() {
        const u = this._physicsNow()?.world.lengthUnit ?? 1
        return u > 0 ? u : 1
    }

    /**
     * The rotation of the lattice's frame in the body's frame from a component's `forward` and `up` (the lattice's +z onto
     * forward, +y onto up made perpendicular to it, +x their cross product: left); null for the default +z and +y, or
     * when they give no frame (warned).
     */
    private _latticeRotation(c: VehicleDamageComponent): Quaternion | null {
        const f = new Vector3().fromArray(c.forward), u = new Vector3().fromArray(c.up)
        if (f.x === 0 && f.y === 0 && f.z > 0 && u.x === 0 && u.z === 0 && u.y > 0) return null
        const x = new Vector3().crossVectors(u, f)
        if (!(f.lengthSq() > 0) || !(x.lengthSq() > 1e-12 * f.lengthSq() * u.lengthSq())) {
            console.warn('VehicleDamageComponent: forward and up give no frame (zero or parallel): +z forward, +y up', c.object)
            return null
        }
        f.normalize(); x.normalize()
        const y = new Vector3().crossVectors(f, x)
        return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, f))
    }

    /**
     * A component's record, without a damage body: the lattice fitted to its meshes' bounds in the lattice's frame (the
     * body's frame, the object's world pose without its scale, turned onto the component's forward and up, in metres), the
     * meshes bound to it on the deformer, the x-ray.
     */
    private _setup(c: VehicleDamageComponent, pose: DamageRecord['pose'] | undefined, kept: Kept | undefined,
        provider: RapierColliderProvider | null, provided: boolean | null): DamageRecord {
        const o = c.object as IObject3D
        // the pose to restore at the stop, before the binding writes the body's (float32) pose to the object
        pose ??= {position: o.position.clone(), quaternion: o.quaternion.clone(), scale: o.scale.clone()}
        // the ancestors too: a hierarchy started before its first render has stale parent matrices
        o.updateWorldMatrix(true, true)
        const position = new Vector3(), quaternion = new Quaternion(), scale = new Vector3()
        o.matrixWorld.decompose(position, quaternion, scale)
        // the body's frame: the object's world pose without its scale
        const toBody = new Matrix4().compose(position, quaternion, new Vector3(1, 1, 1)).invert()
        // the lattice's frame in it: turned onto the forward and up, in metres
        const turn = this._latticeRotation(c), unit = this._unit()
        const bodyToLattice = turn || unit !== 1 ? new Matrix4().compose(new Vector3(), (turn ?? new Quaternion()).clone().invert(), new Vector3(1 / unit, 1 / unit, 1 / unit)) : null
        const meshes: Mesh[] = []
        o.traverse(child => {
            const m: Object3D = child
            if ((m as Mesh).isMesh && !m.userData.vehicleDamageIgnore) meshes.push(m as Mesh)
        })
        const bounds = new Box3(), mb = new Box3(), toLattice = new Map<Mesh, Matrix4>(), inBody = new Map<Mesh, Matrix4>()
        for (const m of meshes) {
            const g = m.geometry as BufferGeometry
            if (!g.getAttribute('position')) continue
            const b = new Matrix4().multiplyMatrices(toBody, m.matrixWorld)
            const t = bodyToLattice ? new Matrix4().multiplyMatrices(bodyToLattice, b) : b
            inBody.set(m, b)
            toLattice.set(m, t)
            if (!g.boundingBox) g.computeBoundingBox()
            bounds.union(mb.copy(g.boundingBox!).applyMatrix4(t))
        }
        const {lattice, parts} = this._body(c, bounds)
        // the meshes are bound to the lattice at rest (the binding depends on its rest shape only), and the deformer
        // follows each damage body's lattice in turn (a PhysicsBodyComponent's body remade makes a new damage body)
        const rest = new DamageLattice(lattice)
        // the damage kept with the scene (saveDamage): a lattice of another fit or size can't take it (a new car)
        if (!kept) {
            // the start is what savedDamage holds when it is empty (undamaged) or decoded from it; a savedDamage not used
            // (saveDamage off, or it doesn't fit) is not: the car is written over it once it settles and saveDamage is on
            kept = {state: null, saved: !c.savedDamage}
            if (c.saveDamage && c.savedDamage) {
                try {
                    kept.state = rest.decodeState(c.savedDamage)
                    kept.saved = true
                } catch (e) {
                    console.warn('VehicleDamageComponent: the saved damage does not fit this car\'s lattice; it starts undamaged', e)
                }
            }
        }
        const deformer = new DamageDeformer(rest)
        const records: MeshRecord[] = []
        for (const m of meshes) {
            const t = toLattice.get(m)
            if (!t) continue
            const original = m.geometry as BufferGeometry
            const g = plainDeformAttributes(original.clone())
            const mats = (Array.isArray(m.material) ? m.material : [m.material]) as IMaterial[]
            const painted: IMaterial[] = []
            if (c.paint) for (const mat of mats) {
                if (!(mat as PhysicalMaterial).isPhysicalMaterial || painted.includes(mat)) continue
                this._paintAcquire(mat)
                painted.push(mat)
            }
            // every mesh with a painted material gets the attributes, also when the material is shared and already has
            // the extension (else it reads no damage)
            if (painted.length) initDamageAttributes(g)
            const record = {mesh: m, geometry: original, layers: m.layers.mask, frustumCulled: m.frustumCulled, painted, toBody: inBody.get(m)!, following: null} as Omit<MeshRecord, 'part'> as MeshRecord
            m.geometry = g
            // the bounds change as it bends
            m.frustumCulled = false
            record.part = deformer.addMesh(m, {paint: painted.length > 0, toLattice: t})
            records.push(record)
        }
        // each loose panel's meshes: under the object's child named as it (not the object itself: it is the car)
        const partMeshes = new Map<string, MeshRecord[]>()
        for (const spec of parts) {
            let group: Object3D | undefined
            for (const child of o.children) if (!group) group = child.getObjectByName(spec.id)
            if (!group) continue
            const under: MeshRecord[] = []
            for (const rec of records) {
                let p: Object3D | null = rec.mesh
                while (p && p !== group && p !== o) p = p.parent
                if (p === group) under.push(rec)
            }
            partMeshes.set(spec.id, under)
        }
        const xrayRoot = new Group()
        xrayRoot.name = 'Vehicle damage x-ray'
        xrayRoot.userData.excludeFromExport = true
        xrayRoot.userData.userSelectable = false
        xrayRoot.userData.vehicleDamageIgnore = true
        // the lattice's frame in the object's: turned and scaled to the scene's units, then the object's scale undone
        if (turn || unit !== 1) {
            xrayRoot.matrixAutoUpdate = false
            xrayRoot.matrix.makeScale(1 / scale.x, 1 / scale.y, 1 / scale.z).multiply(new Matrix4().compose(new Vector3(), turn ?? new Quaternion(), new Vector3(unit, unit, unit)))
        } else xrayRoot.scale.set(1 / scale.x, 1 / scale.y, 1 / scale.z)
        o.add(xrayRoot)
        const xray = new ThreepipeDamageXray()
        // the body hidden by its meshes' layers, not `visible`: the object itself may be a mesh, and hiding it would hide
        // the x-ray under it (and the children left out of the damage, the wheels); as ViewOverridesPlugin hides lights
        // threepipe renders shadow maps on demand: shown or hidden, the body's shadow changes (a settled car's lattice
        // asks for none)
        xray.onBodyVisible = v => {
            for (const r of records) r.mesh.layers.mask = v ? r.layers : 0
            this._viewer?.renderManager.resetShadows()
            this._viewer?.setDirty(this)
        }
        xray.onChange = () => this._viewer?.setDirty(this)
        const r: DamageRecord = {comp: c, lattice, damage: null, provider, provided, kept: kept.state, keptSaved: kept.saved,
            start: {position, quaternion}, handoff: null, deformer, meshes: records, xray, xrayRoot, xrayVersion: -1, pose, seq: ++this._seq,
            offHull: null, savedVersion: -1, latticeRotation: turn, parts, partMeshes, loose: new Map()}
        this._records.set(c, r)
        c.deformer = deformer
        xray.mode = this.xray
        this.count = this._records.size
        this._viewer?.setDirty(this)
        return r
    }

    /**
     * Makes the record's damage body with its component's settings: on `body` (a PhysicsBodyComponent's, which stays
     * the physics plugin's, with its own settings: the component's `ccd` and `angularDamping` are for a body of its own)
     * or on a body of its own at the record's start pose. It starts from the record's kept damage when that is of the
     * same lattice (its fingerprint). Its events go out as the plugin's, for its car.
     */
    private _newDamage(r: DamageRecord, p: RapierPhysics, body?: RAPIER.RigidBody) {
        const c = r.comp, o = c.object as IObject3D
        const damage = new RapierDamageBody(p, {
            lattice: r.lattice,
            solver: this.solver,
            ...body ? {body} : {bodyOptions: {ccd: c.ccd, angularDamping: c.angularDamping, position: r.start.position, rotation: r.start.quaternion}},
            // the hull's colliders carry the mass on either body (a PhysicsBodyComponent's `mass` scales only its collider
            // components' colliders)
            mass: c.mass, friction: c.friction, restitution: c.restitution, impactSpeedChange: c.impactSpeedChange,
            latticeRotation: r.latticeRotation ?? undefined,
            heldBy: this.heldBy ? collider => this.heldBy?.(collider) ?? null : undefined,
            parts: r.parts,
            // the contact a crush turns off still touches (and hits) in the physics plugin's events
            contacts: this._contacts,
        })
        damage.intruders = c.intruders
        // a loose panel's meshes follow its body (before the plugin's listeners hear of it)
        damage.addEventListener('partChanged', e => this._partChanged(r, e.id, e.body))
        // its events as the plugin's, for its car (listeners on the plugin last across rebuilds, repairs and new bodies)
        for (const type of damageEvents) {
            damage.addEventListener(type, (e: RapierDamageBodyEventMap[typeof type]) => this.dispatchEvent({...e, object: o, component: c} as never))
        }
        if (r.kept && r.kept.fingerprint === damage.damage.fingerprint) damage.restore(r.kept)
        // a kept damage of another lattice (another fit or size) is dropped: the car starts undamaged, which is not what
        // savedDamage holds (kept, the old damage came back with the old setting)
        else if (r.kept) r.keptSaved = false
        r.kept = null
        this.roster.add(damage)
        r.damage = damage
        c.damage = damage
        // written to savedDamage once it settles, unless what it starts from is what savedDamage holds
        r.savedVersion = r.keptSaved ? damage.version : -1
        r.xrayVersion = -1
        return damage
    }

    /** Takes the record's damage body out of the plugin (its hull listener, the roster, the component); returns it. */
    private _dropDamage(r: DamageRecord, d: RapierDamageBody) {
        r.offHull?.()
        r.offHull = null
        this.roster.remove(d)
        r.damage = null
        r.comp.damage = null
        return d
    }

    /**
     * A component's collider provider (see RapierPhysicsPlugin.setColliderProvider), one per component: it acts on the
     * component's record of the moment (a refresh makes a new record).
     */
    private _providerOf(c: VehicleDamageComponent) {
        let provider = this._providers.get(c)
        if (!provider) {
            provider = {
                attach: body => {
                    const r = this._records.get(c)
                    return r ? this._attach(r, body) : []
                },
                detach: body => {
                    const r = this._records.get(c)
                    if (r) this._detach(r, body)
                },
                colliders: () => this._records.get(c)?.damage?.colliders ?? [],
            }
            this._providers.set(c, provider)
        }
        return provider
    }

    /**
     * The provider's attach: a damage body on the PhysicsBodyComponent's body just made (the play started, a setting
     * remade it), with the damage the last one had; its hull's colliders are the body's. After each hull rebuild the
     * physics plugin takes the new ones (refreshColliders). A body that is not dynamic gets none (see _syncProvider).
     */
    private _attach(r: DamageRecord, body: RAPIER.RigidBody): readonly RAPIER.Collider[] {
        const p = this._physicsNow()
        if (!p || !body.isDynamic()) return []
        // a body of the component's again (remade): nothing to hand over
        r.handoff = null
        const o = r.comp.object
        const damage = this._newDamage(r, p, body)
        r.offHull = damage.addHullListener(() => this._rapier()?.refreshColliders(o))
        return damage.colliders
    }

    /**
     * The provider's detach (the body goes or is remade, or the provider is unset): the damage kept for the next body,
     * the damage body disposed, which takes its hull off `body` and leaves the body to the physics plugin.
     */
    private _detach(r: DamageRecord, body: RAPIER.RigidBody) {
        const d = r.damage
        if (!d || d.body !== body) return
        // where it is and how it moves, for a body of the car's own taking over (see _switchBody)
        if (body.isValid()) r.handoff = {position: {...body.translation()}, quaternion: {...body.rotation()}, lin: {...body.linvel()}, ang: {...body.angvel()}}
        r.kept = d.snapshot()
        r.keptSaved = r.savedVersion === d.version
        this._dropDamage(r, d).dispose()
    }

    /**
     * Sets or unsets a car's collider provider by its PhysicsBodyComponent's type: the damage hull goes only on a
     * dynamic body (else warned, and the body keeps its own colliders: its fallback from the meshes). At the start, and
     * each time the physics plugin makes the body (a type change remakes it).
     */
    private _syncProvider(r: DamageRecord) {
        const o = r.comp.object as IObject3D
        const bc = EntityComponentPlugin.GetComponent(o, PhysicsBodyComponent)
        const dynamic = bc?.resolvedType() === 'dynamic'
        if (dynamic === r.provided) return
        if (!dynamic) console.warn('VehicleDamageComponent: the object\'s PhysicsBodyComponent is not dynamic: no damage hull on its body', o)
        r.provided = dynamic
        this._rapier()?.setColliderProvider(o, dynamic ? r.provider : null, this._colliderOptions(r.comp))
    }

    private _onBodyBuilt = (e: {object: Object3D}) => {
        for (const r of this._records.values()) {
            if (r.provider && r.comp.object === e.object) {
                this._syncProvider(r)
                return
            }
        }
    }

    /** @param restorePose - put the object back to its pose from before the play (false: a rebuild, it stays) */
    private _remove(c: VehicleDamageComponent, restorePose = true) {
        const r = this._records.get(c)
        if (!r) return
        const o = c.object
        if (r.provider) {
            // the hull taken off the PhysicsBodyComponent's body, the meshes back, then the provider unset: the physics
            // plugin builds the body's fallback collider (if it still plays) from the meshes as they are then, so they are
            // restored first (unset before, the car kept a dented collider under its restored meshes). The body and the
            // object's pose stay the physics plugin's
            if (r.damage) this._dropDamage(r, r.damage).dispose()
            this._teardown(r, false)
            // (its detach finds no record now: the damage body is gone already)
            if (r.provided) this._rapier()?.setColliderProvider(o, null)
            return
        }
        const d = r.damage
        if (d) this._dropDamage(r, d)
        // the object is free at once (its pose is restored, its touches end); the body goes in _flushRemovals
        this._rapier()?.releaseBody(o)
        this._teardown(r, restorePose)
        if (d) this._pendingRemovals.push({seq: r.seq, damage: d})
    }

    /**
     * Takes a record down, its damage body already out: the meshes' geometry, layers and paint back, the x-ray gone,
     * and with `restorePose` the object's pose from before the play.
     */
    private _teardown(r: DamageRecord, restorePose: boolean) {
        const c = r.comp, o = c.object
        this._records.delete(c)
        c.deformer = null
        r.xray.dispose()
        r.xrayRoot.removeFromParent()
        for (const m of r.meshes) {
            this._unfollow(m)
            // stopped while an export sees it at rest: the export's view ends here
            if (this._exported.has(m.mesh)) {
                if (this._exported.get(m.mesh)!.geometry === null) delete (m.mesh as Mesh & IObject3D).forcedOverrideGeometry
                this._exported.delete(m.mesh)
            }
            m.part.geometry.dispose()
            m.mesh.geometry = m.geometry
            m.mesh.layers.mask = m.layers
            m.mesh.frustumCulled = m.frustumCulled
            for (const mat of m.painted) this._paintRelease(mat)
        }
        // the original shape, shown again if the x-ray hid it: a new shadow
        this._viewer?.renderManager.resetShadows()
        if (restorePose) {
            o.position.copy(r.pose.position)
            o.quaternion.copy(r.pose.quaternion)
            o.scale.copy(r.pose.scale)
            o.updateMatrix()
            o.updateMatrixWorld(true)
            o.setDirty?.({change: 'transform', source: VehicleDamagePlugin.PluginType})
        }
        this.count = this._records.size
        this._viewer?.setDirty(this)
    }

    /**
     * Removes the stopped components' bodies, newest first: Rapier's results depend on the order of its bodies and
     * colliders, which follows their arena indices, and a removed index is reused last-in first-out, so the next play
     * gets the same indices and replays the same steps (as the RapierPhysicsPlugin does for its components).
     */
    private _flushRemovals() {
        const pending = this._pendingRemovals
        if (!pending.length) return
        pending.sort((a, b) => b.seq - a.seq)
        for (const r of pending) r.damage.dispose()
        pending.length = 0
    }

    /**
     * A loose panel's state changed: with a body (it came loose) its meshes stop bending with the lattice (frozen in
     * their dented shape) and follow that body; back on (no body) they go back to their place on the car and bend again.
     */
    private _partChanged(r: DamageRecord, id: string, body: RAPIER.RigidBody | null) {
        const meshes = r.partMeshes.get(id)
        if (!meshes?.length) return
        if (body) {
            // bent to the lattice as it is at this step first (its collider is made from it): the meshes were last bent
            // at the last frame, a step or more ago, and stay as they are from now on
            if (r.damage) {
                r.deformer.version = -1
                if (r.deformer.update(r.damage.damage, r.damage.version)) this._viewer?.setDirty(this)
            }
            r.loose.set(id, body)
            for (const m of meshes) {
                m.part.loose = true
                m.following ??= {matrixAutoUpdate: m.mesh.matrixAutoUpdate, matrix: m.mesh.matrix.clone()}
                m.mesh.matrixAutoUpdate = false
            }
            this._followParts(r)
        } else {
            r.loose.delete(id)
            for (const m of meshes) {
                m.part.loose = false
                this._unfollow(m)
            }
            // bent with the lattice again (as it is now)
            r.deformer.version = -1
        }
        this._viewer?.setDirty(this)
    }

    private readonly _m = new Matrix4()
    private readonly _m2 = new Matrix4()
    private readonly _p = new Vector3()
    private readonly _q = new Quaternion()
    private readonly _one = new Vector3(1, 1, 1)
    private readonly _inv = new Matrix4()

    /**
     * Moves the loose panels' meshes with their bodies: a panel's body starts at the car body's pose, so a mesh's place
     * on it is its place in the body's frame at the start (`toBody`). Returns whether one moved.
     */
    private _followParts(r: DamageRecord) {
        let moved = false
        for (const [id, body] of r.loose) {
            if (!body.isValid()) continue
            const t = body.translation(), q = body.rotation()
            const pose = this._m.compose(this._p.set(t.x, t.y, t.z), this._q.set(q.x, q.y, q.z, q.w), this._one)
            for (const m of r.partMeshes.get(id) ?? []) {
                // an export sees it at rest meanwhile (see _onExport)
                if (this._exported.has(m.mesh)) continue
                const mesh = m.mesh, parent = mesh.parent, matrix = this._m2.multiplyMatrices(pose, m.toBody)
                if (parent) {
                    parent.updateWorldMatrix(true, false)
                    matrix.premultiply(this._inv.copy(parent.matrixWorld).invert())
                }
                // only a change asks for a redraw (a panel at rest, its body asleep, gives the same matrix every frame: a
                // redraw and a shadow reset each frame kept the viewer from going idle)
                if (matrix.equals(mesh.matrix)) continue
                mesh.matrix.copy(matrix)
                mesh.matrixWorldNeedsUpdate = true
                moved = true
            }
        }
        if (moved) this._viewer?.renderManager.resetShadows()
        return moved
    }

    /** A mesh that followed a loose panel back to its own matrix settings. */
    private _unfollow(m: MeshRecord) {
        const f = m.following
        if (!f) return
        m.following = null
        m.mesh.matrixAutoUpdate = f.matrixAutoUpdate
        if (f.matrixAutoUpdate) m.mesh.updateMatrix()
        else m.mesh.matrix.copy(f.matrix)
        m.mesh.matrixWorldNeedsUpdate = true
    }

    private _paintAcquire(mat: IMaterial) {
        let u = this._paintUsers.get(mat)
        if (!u) {
            const had = !!mat.materialExtensions?.includes(vehicleDamagePaintExtension)
            if (!had) mat.registerMaterialExtensions([vehicleDamagePaintExtension])
            u = {count: 0, owned: !had}
            this._paintUsers.set(mat, u)
        }
        u.count++
    }

    private _paintRelease(mat: IMaterial) {
        const u = this._paintUsers.get(mat)
        if (!u || --u.count > 0) return
        this._paintUsers.delete(mat)
        if (u.owned) mat.unregisterMaterialExtensions([vehicleDamagePaintExtension])
    }

    /** Started components and their damage bodies. */
    get components(): ReadonlySet<VehicleDamageComponent> { return this._comps }
}
