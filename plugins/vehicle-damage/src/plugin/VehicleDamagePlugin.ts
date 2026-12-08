import {
    AViewerPluginEventMap,
    AViewerPluginSync,
    Box3,
    BufferAttribute,
    BufferGeometry,
    EntityComponentPlugin,
    Group,
    IMaterial,
    InterleavedBufferAttribute,
    IObject3D,
    Matrix4,
    Mesh,
    Object3D,
    onChange,
    PhysicalMaterial,
    Quaternion,
    serialize,
    ThreeViewer,
    uiButton,
    uiDropdown,
    uiFolderContainer,
    uiMonitor,
    uiToggle,
    Vector3,
} from 'threepipe'
import type RAPIER from '@dimforge/rapier3d-compat'
import type {RapierPhysics} from '@threepipe/rapier'
import type {RapierPhysicsPlugin} from '@threepipe/rapier/plugin'
import {buildShellLattice, DamageSolverOptions, ShellLattice} from '../lattice'
import {BodyLattice, type BodyLatticeOptions, buildBodyLattice, fitBody, STAND_IN_BODY, standInBody} from '../body'
import {BodyFit, FitMesh, FitWheel, fitBodyToMesh} from '../fit'
import {RapierDamageBody} from '../rapier/RapierDamageBody'
import type {RapierDamageBodyEventMap} from '../rapier/RapierDamageBody'
import {DamageRoster} from '../rapier/DamageRoster'
import {DamageDeformer, plainPositions} from '../three/DamageDeformer'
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
}

/** A component's meshes in the body's frame: the body's (to fit and to bend), and the wheels' bounds. */
interface BodyMeshes {
    meshes: Mesh[]
    toLattice: Map<Mesh, Matrix4>
    /** The body meshes' bounds (no wheels). */
    bounds: Box3
    wheels: {root: Object3D, min: [number, number, number], max: [number, number, number]}[]
}

interface DamageRecord {
    comp: VehicleDamageComponent
    damage: RapierDamageBody
    deformer: DamageDeformer
    meshes: MeshRecord[]
    xray: ThreepipeDamageXray
    /** The x-ray's parent: in the body's frame (undoes the object's scale). */
    xrayRoot: Group
    xrayVersion: number
    pose: {position: Vector3, quaternion: Quaternion, scale: Vector3}
    seq: number
    /** Stops registering the car again after each hull rebuild. */
    offHull: () => void
    /** The damage version last written to the component's savedDamage (see VehicleDamageComponent.saveDamage). */
    savedVersion: number
}

/**
 * Soft-body vehicle damage for threepipe: {@link VehicleDamageComponent}s make Rapier damage bodies ({@link RapierDamageBody},
 * in the `RapierPhysicsPlugin`'s world), and one loop on the viewer's `preFrame` bends their objects' meshes with the
 * lattice ({@link DamageDeformer}), draws the x-ray, and marks the viewer dirty and resets the shadows once, only when a
 * lattice moved.
 *
 * - The components are data, as `@threepipe/rapier`'s: they register when the EntityComponentPlugin starts (plays) and
 *   unregister when it stops, which restores the objects' poses, their meshes' geometries and materials. Removals go
 *   newest first, before the next creation or step (Rapier's results follow the order of its arenas).
 * - Impacts: every impact of the world goes to the damage bodies in turn (a {@link DamageRoster}), so two damaged cars
 *   dent each other.
 * - The paint: the damage paint extension ({@link vehicleDamagePaintExtension}) on the meshes' physical materials, with
 *   the damage attributes on their geometry.
 * - The lattice: fitted to the object's shape (`fitBodyToMesh`), to its bounds, or the stand-in, by the component's
 *   `fit`; {@link bodyFor} overrides it. The wheels ({@link isWheel}) are left out of the fit and of the bending, and
 *   give the fit its axles.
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
    /** Wheel meshes whose bounds come this close (body frame units) are one wheel (its tyre, rim, brake). */
    static WHEEL_TOUCH = 0.01
    /** A fitted object up to this many times the stand-in keeps the lattice's spacing in metres; a larger one gets a
     * coarser lattice (the node count of one this many times the stand-in). */
    static MAX_UNSCALED = 2
    /** A fitted object larger than the stand-in by more than this factor is reported (a model in centimetres). */
    static LARGE_SCALE = 4
    /** The damage lattice's share of the component's `mass` (the stand-in's tuned 800 of 1200 kg), so the lattice's
     * inertia follows the body's: at the same speed, twice the mass has twice the energy to crush with. A
     * `bodyFor` lattice keeps its own `totalMass`. */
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
    /** Shape fits by the geometries and their placement (null: the fit failed); their lattices are in `_lattices`. */
    private readonly _fits = new Map<string, BodyFit | null>()
    /**
     * The meshes using each material's paint extension: a material shared by meshes (or cars) gets it once, and loses it
     * when its last user stops, only if this plugin added it (`owned`).
     */
    private readonly _paintUsers = new Map<IMaterial, {count: number, owned: boolean}>()
    private _seq = 0
    private _physics: RapierPhysics | null = null
    private _offImpact: (() => void) | null = null
    private _offPreFrame: (() => void)[] = []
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
            for (const r of this._records.values()) r.damage.reset()
        }

    /** Damage bodies playing. */
    @uiMonitor('Damage bodies')
        count = 0

    /** Solver options of new damage bodies (`DamageSolverOptions`). */
    solver: Partial<DamageSolverOptions> = {}

    /**
     * The lattice for a component, instead of its `fit`: a body from `bodyLattice` (or `standInBody`) in the object's
     * frame (+z forward, +y up, the origin on the ground under the middle), such as a hand-written description's
     * (`bodyLattice(d, bodyCage(d).beams, bodyCage(d).keyPoints)`). Null (default) or a null result: the component's
     * `fit`.
     */
    bodyFor: ((component: VehicleDamageComponent) => BodyLattice | null) | null = null

    /** Names of a wheel's object (a mesh, or a group of the tyre, the rim and the brake), unless {@link notWheelNames}
     * matches too. */
    wheelNames = /wheel|tyre|tire/i
    /** Names that look like a wheel's but are not one (a steering wheel, a wheel arch or well). */
    notWheelNames = /steer|arch|well|house/i

    /**
     * Whether an object is a wheel: its `userData.vehicleDamageWheel` when set (true or false), else its name matches
     * {@link wheelNames} and not {@link notWheelNames}. A mesh is a wheel's part when it or an ancestor below the
     * component's object is a wheel, and the nearest of them with the flag (the mesh, or an ancestor) does not say
     * false: `vehicleDamageWheel = false` on a group makes all of it body. The wheels are left out of the fit and of the
     * bending (they ride with the body), and their bounds give the fit its axles and track.
     */
    isWheel(object: Object3D) {
        const flag = object.userData.vehicleDamageWheel
        if (typeof flag === 'boolean') return flag
        return this.wheelNames.test(object.name) && !this.notWheelNames.test(object.name)
    }

    /** The wheel a mesh belongs to: its outermost ancestor (or itself) below `root` that is a wheel, or null; null too
     * when the nearest object on the way with `userData.vehicleDamageWheel` has it false. */
    private _wheelOf(mesh: Object3D, root: Object3D) {
        let wheel: Object3D | null = null, flagged = false
        for (let o: Object3D | null = mesh; o && o !== root; o = o.parent) {
            const flag = o.userData.vehicleDamageWheel
            if (!flagged && typeof flag === 'boolean') {
                if (!flag) return null
                flagged = true
            }
            if (this.isWheel(o)) wheel = o
        }
        return wheel
    }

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
        if (!viewer.getPlugin('RapierPhysicsPlugin')) console.error('VehicleDamagePlugin: RapierPhysicsPlugin is required (add it first)')
        // removals and creations before the physics step (the RapierPhysicsPlugin steps at order -1), the meshes after it
        for (const [order, callback] of [[-2, this._beforeStep], [0, this._afterStep]] as const) {
            const off = viewer.on('preFrame', {order, callback})
            if (off) this._offPreFrame.push(off)
        }
        const ecp = viewer.getPlugin(EntityComponentPlugin)
        if (!ecp) console.error('VehicleDamagePlugin: EntityComponentPlugin is required')
        if (ecp && !ecp.hasComponentType(VehicleDamageComponent)) ecp.addComponentType(VehicleDamageComponent)
    }

    onRemove(viewer: ThreeViewer) {
        for (const off of this._offPreFrame) off()
        this._offPreFrame = []
        const ecp = viewer.getPlugin(EntityComponentPlugin)
        // stops the components: their bodies go, the objects get their poses and meshes back
        if (ecp?.hasComponentType(VehicleDamageComponent)) ecp.removeComponentType(VehicleDamageComponent)
        this._flushRemovals()
        this._offImpact?.()
        this._offImpact = null
        this._physics = null
        super.onRemove(viewer)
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
    })

    private _afterStep = () => this._guard(() => {
        const viewer = this._viewer
        if (!viewer || this.isDisabled()) return
        let changed = false
        for (const r of this._records.values()) {
            const d = r.damage
            if (r.deformer.update(d.damage, d.version)) changed = true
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
     * Rebuilds the damage body after a change of its component's state (the damage is lost). It goes on where it is,
     * with its velocity: the object is not put back to its pose from before the play, which the stop still restores.
     */
    /**
     * Registers a playing component's car with the physics plugin again (its event options changed): the damage and the
     * body stay.
     */
    registerComponent(c: VehicleDamageComponent) {
        const r = this._records.get(c)
        if (r) this._adopt(c, r.damage)
    }

    /** The car in the physics contract: its damage body adopted by the RapierPhysicsPlugin with the component's options. */
    private _adopt(c: VehicleDamageComponent, damage: RapierDamageBody) {
        this._rapier()?.adoptBody(c.object, damage.body, {
            contactEvents: c.contactEvents, hitEvents: c.hitEvents, hitThreshold: c.hitThreshold,
        })
    }

    /**
     * Makes a playing component's damage body again from its settings (a setting that changes the body changed), where
     * the car is, with its velocity and its damage (unless the lattice changed: another fit or size).
     */
    refreshComponent(c: VehicleDamageComponent) {
        const r = this._records.get(c)
        if (!r) return
        const b = r.damage.body, v = b.linvel(), w = b.angvel()
        const linvel = {x: v.x, y: v.y, z: v.z}, angvel = {x: w.x, y: w.y, z: w.z}
        const damage = r.damage.snapshot()
        this._remove(c, false)
        this._flushRemovals()
        this._create(c, r.pose)
        const now = this._records.get(c)?.damage
        if (!now) return
        // the damage kept, unless the lattice changed (another fit or size): then the car is new
        if (damage.fingerprint === now.damage.fingerprint) now.restore(damage)
        now.body.setLinvel(linvel, true)
        now.body.setAngvel(angvel, true)
    }

    /** The damage body of a component's object, or of any object below it. */
    damageOf(object: Object3D) {
        for (const r of this._records.values()) {
            let o: Object3D | null = object
            while (o && o !== r.comp.object) o = o.parent
            if (o) return r.damage
        }
        return null
    }

    /** The lattice for a component: the plugin's `bodyFor`, else by the component's `fit`: the shape, the bounds (in the
     * body frame, without the wheels), or the stand-in. Sets the component's `bodyFit`. */
    private _lattice(c: VehicleDamageComponent, body: BodyMeshes) {
        c.bodyFit = null
        const custom = this.bodyFor?.(c)
        if (custom) return buildShellLattice(custom.lattice)
        const bounds = body.bounds
        const size = bounds.isEmpty() ? null : {length: bounds.max.z - bounds.min.z, width: bounds.max.x - bounds.min.x, height: bounds.max.y}
        const sized = c.fit !== 'none' && size && size.length > 0.1 && size.width > 0.1 && size.height > 0.1
        const totalMass = c.mass * VehicleDamagePlugin.LATTICE_MASS_SHARE
        if (!sized) return this._cached(`stand-in ${totalMass}`, () => buildShellLattice(standInBody({totalMass}).lattice))
        // the lattice's spacing and shell thickness are in metres (0.25 and 0.08 m): a model up to MAX_UNSCALED
        // times the stand-in (a van, a truck) keeps them; a larger one gets them scaled up with it, so its node
        // count stays that of a model MAX_UNSCALED times the stand-in (a car modelled in centimetres is 100
        // times larger: at 0.25 m it would have millions of nodes, and the page would hang)
        const ratio = Math.max(size.length / STAND_IN_BODY.length, size.width / STAND_IN_BODY.width, size.height / VehicleDamagePlugin.STAND_IN_HEIGHT)
        const k = Math.max(1, ratio / VehicleDamagePlugin.MAX_UNSCALED)
        const opts = k > 1 ? {spacing: 0.25 * k, thickness: 0.08 * k, totalMass} : {totalMass}
        if (ratio > VehicleDamagePlugin.LARGE_SCALE) console.warn(`VehicleDamageComponent: the object is ${size.length.toFixed(1)} x ${size.width.toFixed(1)} x ${size.height.toFixed(1)} units, ${ratio.toFixed(0)} times the stand-in car: the physics is in metres (scale the model to metres for real masses and dents)`, c.object)
        if (c.fit === 'shape') {
            const shape = this._shapeFit(c, body, k, opts)
            if (shape) {
                c.bodyFit = shape.fit
                return shape.lattice
            }
        }
        // one build per size and mass: the lattice is the same for every body of them, and building it is the slow part
        const key = `${size.length.toFixed(3)} ${size.width.toFixed(3)} ${size.height.toFixed(3)} ${totalMass}`
        return this._cached(key, () => buildBodyLattice(fitBody(STAND_IN_BODY, size), opts).lattice)
    }

    /**
     * The shape fit of a component's meshes (`fitBodyToMesh`, the wheels apart), and its lattice; null (with a warning)
     * when it fails, and the bounds fit is used. One fit and build per set of geometries (and their positions' and
     * index's versions: a geometry edited in place keeps its uuid, and got the fit of its old shape) and their placement
     * in the body's frame. `k`: the scale guard's factor (the fit's `unit`, the lattice's spacing and thickness scaled
     * by it). The lattice is built with `opts` (spacing, thickness, mass), once per fit and `opts`.
     */
    private _shapeFit(c: VehicleDamageComponent, body: BodyMeshes, k: number, opts: BodyLatticeOptions) {
        const parts = body.meshes.filter(m => body.toLattice.has(m))
        const version = (a: BufferAttribute | InterleavedBufferAttribute) => (a as InterleavedBufferAttribute).isInterleavedBufferAttribute ? (a as InterleavedBufferAttribute).data.version : (a as BufferAttribute).version
        const geometryKey = (g: BufferGeometry) => `${g.uuid} v${version(g.getAttribute('position'))}/${g.index?.version ?? '-'}`
        const key = 'shape ' + parts.map(m => geometryKey(m.geometry as BufferGeometry) + ' ' + body.toLattice.get(m)!.elements.map(v => v.toFixed(5)).join(',')).join(';') +
            ' wheels ' + body.wheels.map(w => [...w.min, ...w.max].map(v => v.toFixed(4)).join(',')).join(';')
        let entry = this._fits.get(key)
        if (entry === undefined) {
            try {
                const meshes: FitMesh[] = parts.map(m => {
                    const g = m.geometry as BufferGeometry, a = g.getAttribute('position'), t = body.toLattice.get(m)!
                    const v = new Vector3(), out = new Float32Array(a.count * 3)
                    for (let i = 0; i < a.count; i++) { v.fromBufferAttribute(a, i).applyMatrix4(t); out[3 * i] = v.x; out[3 * i + 1] = v.y; out[3 * i + 2] = v.z }
                    return {positions: out, index: g.index ? g.index.array : null}
                })
                const wheels: FitWheel[] = body.wheels.map(w => ({min: w.min, max: w.max}))
                entry = fitBodyToMesh(meshes, {wheels, unit: k})
            } catch (err) {
                console.warn('VehicleDamageComponent: the shape fit failed, the stand-in is fitted to the bounds instead', c.object, err)
                entry = null
            }
            this._fits.set(key, entry)
        }
        if (!entry) return null
        const fit = entry
        const latticeKey = `${key} ${JSON.stringify(opts)}`
        if (this._failedLattices.has(latticeKey)) return null
        try {
            return {fit, lattice: this._cached(latticeKey, () => buildBodyLattice(fit.description, opts).lattice)}
        } catch (err) {
            // a description that fits but builds no lattice (a twisted prism): the bounds fit, as for a failed fit
            console.warn('VehicleDamageComponent: the shape fit\'s lattice failed to build, the stand-in is fitted to the bounds instead', c.object, err)
            this._failedLattices.add(latticeKey)
            return null
        }
    }

    /** Shape fit lattices that failed to build (warned once, the bounds fit used). */
    private readonly _failedLattices = new Set<string>()

    private _cached(key: string, build: () => ShellLattice) {
        let lattice = this._lattices.get(key)
        if (!lattice) this._lattices.set(key, lattice = build())
        return lattice
    }

    /** @param pose - the pose the stop restores (default: the object's now, before the play) */
    private _create(c: VehicleDamageComponent, pose?: DamageRecord['pose']) {
        const rp = this._rapier(), p = this._physicsNow()
        if (!rp || !p || this._records.has(c)) return
        this._flushRemovals()
        const o = c.object as IObject3D
        if (EntityComponentPlugin.GetComponent(o, 'PhysicsBodyComponent')) console.warn('VehicleDamageComponent: the object also has a PhysicsBodyComponent: remove it, the damage body is the object\'s body', o)
        // the pose to restore at the stop, before the binding writes the body's (float32) pose to the object
        pose ??= {position: o.position.clone(), quaternion: o.quaternion.clone(), scale: o.scale.clone()}
        // the ancestors too: a hierarchy started before its first render has stale parent matrices
        o.updateWorldMatrix(true, true)
        const position = new Vector3(), quaternion = new Quaternion(), scale = new Vector3()
        o.matrixWorld.decompose(position, quaternion, scale)
        // the body's frame: the object's world pose without its scale
        const toBody = new Matrix4().compose(position, quaternion, new Vector3(1, 1, 1)).invert()
        // the body's meshes (bent with the lattice, fitted) and the wheels' (left alone; their bounds give the axles)
        const meshes: Mesh[] = [], wheelMeshes = new Map<Object3D, Mesh[]>()
        o.traverse(child => {
            const m: Object3D = child
            if (!(m as Mesh).isMesh || m.userData.vehicleDamageIgnore) return
            const wheel = this._wheelOf(m, o)
            if (wheel) { const list = wheelMeshes.get(wheel) ?? []; list.push(m as Mesh); wheelMeshes.set(wheel, list) } else meshes.push(m as Mesh)
        })
        const bounds = new Box3(), mb = new Box3(), toLattice = new Map<Mesh, Matrix4>()
        const boundsIn = (m: Mesh, t: Matrix4) => {
            const g = m.geometry as BufferGeometry
            if (!g.boundingBox) g.computeBoundingBox()
            return mb.copy(g.boundingBox!).applyMatrix4(t)
        }
        for (const m of meshes) {
            if (!(m.geometry as BufferGeometry).getAttribute('position')) continue
            const t = new Matrix4().multiplyMatrices(toBody, m.matrixWorld)
            toLattice.set(m, t)
            bounds.union(boundsIn(m, t))
        }
        // one entry per wheel: the meshes under a wheel object are clustered by their overlapping bounds, so a container
        // named like a wheel ('Wheels' over four wheel groups) gives four wheels, and one wheel's tyre, rim and brake
        // (which overlap) one
        const wheels: BodyMeshes['wheels'] = []
        for (const [root, list] of wheelMeshes) {
            const boxes = list.filter(m => (m.geometry as BufferGeometry).getAttribute('position'))
                .map(m => boundsIn(m, new Matrix4().multiplyMatrices(toBody, m.matrixWorld)).clone())
            for (const cluster of overlapClusters(boxes, VehicleDamagePlugin.WHEEL_TOUCH)) {
                const wb = new Box3()
                for (const i of cluster) wb.union(boxes[i])
                if (!wb.isEmpty()) wheels.push({root, min: wb.min.toArray(), max: wb.max.toArray()})
            }
        }
        const damage = new RapierDamageBody(p, {
            lattice: this._lattice(c, {meshes, toLattice, bounds, wheels}),
            solver: this.solver,
            bodyOptions: {ccd: c.ccd, angularDamping: c.angularDamping, position, rotation: quaternion},
            mass: c.mass, friction: c.friction, restitution: c.restitution, impactThreshold: c.impactThreshold,
            heldBy: this.heldBy ? collider => this.heldBy?.(collider) ?? null : undefined,
        })
        damage.intruders = c.intruders
        // its events as the plugin's, for its car (listeners on the plugin last across rebuilds and repairs)
        for (const type of damageEvents) {
            damage.addEventListener(type, (e: RapierDamageBodyEventMap[typeof type]) => this.dispatchEvent({...e, object: o, component: c} as never))
        }
        // the damage kept with the scene (saveDamage): a lattice of another fit or size can't take it (a new car)
        if (c.saveDamage && c.savedDamage) {
            try {
                damage.restore(damage.damage.decodeState(c.savedDamage))
            } catch (e) {
                console.warn('VehicleDamageComponent: the saved damage does not fit this car\'s lattice; it starts undamaged', e)
            }
        }
        this.roster.add(damage)
        // the car in the physics contract (body methods, queries, events name the object) and following its body;
        // registered again after each hull rebuild, which swaps the hull's colliders (no touch end and begin across it)
        this._adopt(c, damage)
        const offHull = damage.addHullListener(() => this._adopt(c, damage))
        const deformer = new DamageDeformer(damage.damage)
        const records: MeshRecord[] = []
        for (const m of meshes) {
            const t = toLattice.get(m)
            if (!t) continue
            const original = m.geometry as BufferGeometry
            const g = plainPositions(original.clone())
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
            records.push({mesh: m, geometry: original, layers: m.layers.mask, frustumCulled: m.frustumCulled, painted})
            m.geometry = g
            // the bounds change as it bends
            m.frustumCulled = false
            deformer.addMesh(m, {paint: painted.length > 0, toLattice: t})
        }
        const xrayRoot = new Group()
        xrayRoot.name = 'Vehicle damage x-ray'
        xrayRoot.userData.excludeFromExport = true
        xrayRoot.userData.userSelectable = false
        xrayRoot.userData.vehicleDamageIgnore = true
        xrayRoot.scale.set(1 / scale.x, 1 / scale.y, 1 / scale.z)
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
        const r: DamageRecord = {comp: c, damage, deformer, meshes: records, xray, xrayRoot, xrayVersion: -1,
            pose, seq: ++this._seq, offHull, savedVersion: damage.version}
        this._records.set(c, r)
        c.damage = damage
        c.deformer = deformer
        xray.mode = this.xray
        this.count = this._records.size
        this._viewer?.setDirty(this)
    }

    /** @param restorePose - put the object back to its pose from before the play (false: a rebuild, it stays) */
    private _remove(c: VehicleDamageComponent, restorePose = true) {
        const r = this._records.get(c)
        if (!r) return
        this._records.delete(c)
        c.damage = null
        c.deformer = null
        const o = c.object
        // the object is free at once (its pose is restored, its touches end); the body goes in _flushRemovals
        r.offHull()
        this._rapier()?.releaseBody(o)
        this.roster.remove(r.damage)
        r.xray.dispose()
        r.xrayRoot.removeFromParent()
        for (const m of r.meshes) {
            m.mesh.geometry.dispose()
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
        this._pendingRemovals.push({seq: r.seq, damage: r.damage})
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

/** Groups boxes into clusters of boxes that overlap (directly or through others), within `margin`. */
function overlapClusters(boxes: Box3[], margin: number) {
    const parent = boxes.map((_, i) => i)
    const find = (i: number): number => parent[i] === i ? i : (parent[i] = find(parent[i]))
    const near = (a: Box3, b: Box3) => a.min.x <= b.max.x + margin && b.min.x <= a.max.x + margin && a.min.y <= b.max.y + margin &&
        b.min.y <= a.max.y + margin && a.min.z <= b.max.z + margin && b.min.z <= a.max.z + margin
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (near(boxes[i], boxes[j])) parent[find(i)] = find(j)
    const groups = new Map<number, number[]>()
    for (let i = 0; i < boxes.length; i++) { const r = find(i); groups.set(r, [...groups.get(r) ?? [], i]) }
    return [...groups.values()]
}

