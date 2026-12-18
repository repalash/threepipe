import type {RAPIER} from '@threepipe/rapier'
import {HINGE_TEAR, MOUNT_TEAR, PartSpec} from '../body'
import {regionDisplacement} from '../contract'
import {interactionGroups, qmul, rotate, V3} from './math'
import type {DamageImpact, RapierDamageBody} from './RapierDamageBody'

/** A contact slides (Coulomb friction counts in a part's joint load) above this slip speed (m/s). */
const SLIDING = 0.05
/** A hinged part is at its closed limit (resting on the body) within this angle (rad). */
const CLOSED_ANGLE = 0.03
/** A latch's or mount's crush is the mean displacement of the outer nodes within this distance of it (m, at rest). */
const CRUSH_RADIUS = 0.3
/** A part torn off by the crush starts colliding with its body after this long (s), once it is clear of the hull. */
const CLEAR_DELAY = 0.25
/** A part's box takes the dent of the lattice's outer nodes resting within this of it (m: about half the lattice's
 * spacing, so a thin panel between two node layers still finds them). */
const DENT_MARGIN = 0.15
/** The thinnest a dented part's box gets along an axis (m). */
const DENT_MIN = 0.02
/** How far a new part's box ends clear of what its dented panel rests on (m). */
const DENT_CLEARANCE = 0.01

const scale = (v: V3, k: number): V3 => ({x: v.x * k, y: v.y * k, z: v.z * k})

export type PartState = 'attached' | 'hinged' | 'hanging' | 'detached'

export interface PartRuntime {
    spec: PartSpec
    state: PartState
    body: RAPIER.RigidBody | null
    joint: RAPIER.ImpulseJoint | null
    /** Bumper mounts still holding. */
    mounts: boolean[]
    /** A hanging part: the mount its ball joint is at (-1: none). */
    hangMount: number
    /** Steps until a detached part also collides with its body (once it is out of the hull). */
    carContactIn: number
    /** Joint load (see `_jointLoad`): the part's velocity after the previous step (none right after a change of
     * state). */
    vPrev: V3 | null
    /** Hinged parts: the opening sense (+1 / -1 about the hinge axis), the direction from the hinge line to the part's
     * centre (part frame, perpendicular to the line) and the hinge axis (body frame; the part's frame at rest). */
    hingeFrame: {sign: number, edgeDir: V3, axis: V3} | null
    /** Contact impulses on the part from the last step's force events, by the other collider (for pairs whose
     * manifolds read no impulse: triangle meshes, see `RapierDamageBody.handleImpact`). */
    events: Map<number, V3>
    /** Hinged parts: how far open (rad, 0 = closed) after the last step. */
    angle: number
    /** The latest joint load and the largest (N), and the fatigue so far (N s above the yield load). */
    load: number
    peak: number
    wear: number
    /** The creation order of its body (0: none), for {@link RapierDamageParts.dispose}. */
    seq: number
}

/**
 * Loose panels of a {@link RapierDamageBody}. Each fixed step, the crush of each part's latch (or mount) region is read
 * from the lattice: past `unlatch`, a hinged part becomes its own rigid body on a revolute joint with limits and hinge
 * friction (and a kick open, as a sprung latch), and a mounted part hangs from its other mount on a ball joint; past
 * `detach`, it is free. A jointed part also tears off by load: its joint wears by (load - yield) dt past `tear.yield`
 * and lets go past `tear.limit`.
 *
 * A part body starts at the body's pose, so its geometry stays in the body's frame (a view freezes the mesh in its
 * dented shape and lets it follow the part's body). Part bodies don't collide with the hull while they may be inside it
 * (`partGroups`), only once a detached part is clear of it (`partGroupsClear`).
 *
 * The specs are in the lattice's frame (metres); the bodies, colliders and joints are put in the body's frame and the
 * world's units (`RapierDamageBody.latticeToBody`), and the loads read back in newtons.
 */
export class RapierDamageParts {
    readonly parts: PartRuntime[]
    private readonly _groups: number
    private readonly _groupsClear: number
    private _seq = 0

    /**
     * @param _onChange - told when a part changes state (its body: null once it is back on); the damage body sends it as
     * its `partChanged` event
     */
    constructor(readonly car: RapierDamageBody, specs: PartSpec[], private readonly _onChange?: (id: string, state: PartState, body: RAPIER.RigidBody | null) => void) {
        this.parts = specs.map(spec => ({spec, state: 'attached', body: null, joint: null, mounts: (spec.mounts ?? []).map(() => true), hangMount: -1, carContactIn: -1,
            vPrev: null, hingeFrame: null, events: new Map(), angle: 0, load: 0, peak: 0, wear: 0, seq: 0}))
        const o = car.options, hull = o.groups ?? DEFAULT_HULL_GROUPS
        this._groups = o.partGroups ?? interactionGroups(0xffff, 0xffff & ~(hull >>> 16))
        this._groupsClear = o.partGroupsClear ?? interactionGroups(0xffff)
    }

    private get _world() { return this.car.physics.world }

    /**
     * The force in a loose part's joint over the last step (N), from Newton's law on the part: its only other forces
     * are gravity and its contacts (not the body's hull: they don't collide while jointed), so the joint impulse is
     * m dv - m g dt - sum of contact impulses. rapier.js has no joint impulses; its contacts give normal impulses only
     * (the default friction model solves friction per manifold and writes none back), so a sliding contact adds
     * Coulomb friction mu N against the slip, and a sticking one none (a lower bound).
     */
    private _jointLoad(p: PartRuntime) {
        const b = p.body!, v = b.linvel(), m = b.mass(), w = this._world, g = w.gravity, dt = this.car.physics.dt, u = this.car.lengthUnit
        const prev = p.vPrev
        p.vPrev = {x: v.x, y: v.y, z: v.z}
        let jx = m * (v.x - (prev?.x ?? 0) - g.x * dt), jy = m * (v.y - (prev?.y ?? 0) - g.y * dt), jz = m * (v.z - (prev?.z ?? 0) - g.z * dt)
        if (!prev) { p.events.clear(); return 0 }
        const c = b.collider(0)
        w.contactPairsWith(c, o => {
            // the impulse on the part (normal), and the slip for friction: the part's velocity relative to the other
            // body's, in the contact plane (at the centres: a panel's slip is mostly its sliding, not its spin)
            let nx = 0, ny = 0, nz = 0, jn = 0, mu = 0, count = 0
            w.contactPair(c, o, (man, flipped) => {
                const mn = man.normal(), s = flipped ? -1 : 1
                mu = man.friction()
                for (let i = 0; i < man.numContacts(); i++) {
                    count++
                    const j = man.contactImpulse(i)
                    if (!(j > 0)) continue
                    // the impulse on the part is along the normal into it: minus the outward normal
                    nx -= mn.x * s * j; ny -= mn.y * s * j; nz -= mn.z * s * j; jn += j
                }
            })
            // a clustered pair (triangle mesh): contacts without impulses; the force event has the clusters' sum
            const ev = p.events.get(o.handle)
            if (!(jn > 0) && count && ev) { nx = ev.x; ny = ev.y; nz = ev.z; jn = Math.hypot(nx, ny, nz) }
            if (!(jn > 0)) return
            jx -= nx; jy -= ny; jz -= nz
            const ob = o.parent(), ov = ob ? ob.linvel() : {x: 0, y: 0, z: 0}
            const ux = nx / jn, uy = ny / jn, uz = nz / jn
            let sx = v.x - ov.x, sy = v.y - ov.y, sz = v.z - ov.z
            const sn = sx * ux + sy * uy + sz * uz
            sx -= sn * ux; sy -= sn * uy; sz -= sn * uz
            const sl = Math.hypot(sx, sy, sz)
            // sliding: Coulomb friction against the slip
            if (sl > SLIDING * u) { const jt = mu * jn / sl; jx += sx * jt; jy += sy * jt; jz += sz * jt }
        })
        p.events.clear()
        // a hinged part at its closed limit rests on the body (a hood on the fenders, a door in its frame), which the
        // limit stands in for: of the joint's impulse, the body takes the push along the panel's normal (the opening
        // direction at its centre), the hinge only the in-plane load (a crash's fore-aft jerk on a loose hood, a door
        // dragged along)
        const hf = p.hingeFrame, h = p.spec.hinge
        if (hf && h) {
            const qc = this.car.body.rotation(), qp = b.rotation()
            const rel = qmul({x: -qc.x, y: -qc.y, z: -qc.z, w: qc.w}, qp)
            p.angle = 2 * Math.atan2(rel.x * hf.axis.x + rel.y * hf.axis.y + rel.z * hf.axis.z, rel.w) * hf.sign
            if (p.angle < CLOSED_ANGLE) {
                const ax = rotate(qc, hf.axis), e = rotate(qp, hf.edgeDir)
                const nx = hf.sign * (ax.y * e.z - ax.z * e.y), ny = hf.sign * (ax.z * e.x - ax.x * e.z), nz = hf.sign * (ax.x * e.y - ax.y * e.x)
                const push = jx * nx + jy * ny + jz * nz
                if (push > 0) { jx -= push * nx; jy -= push * ny; jz -= push * nz }
            }
        }
        // (the world's impulses are kg times its lengths per second: in newtons, divided by its length unit)
        return Math.hypot(jx, jy, jz) / dt / u
    }

    /** Every step: joint loads of loose parts; detached parts start colliding with the body once they had time to
     * leave its hull. */
    tick() {
        const dt = this.car.physics.dt
        for (const p of this.parts) {
            if (!p.joint || !p.body) continue
            // asleep, nothing moves: the load is what it was when it fell asleep (a sleeping pair sends no force events,
            // so it couldn't be recomputed for a mesh contact anyway), and no wear
            if (p.body.isSleeping()) { p.vPrev = {x: 0, y: 0, z: 0}; p.events.clear(); continue }
            p.load = this._jointLoad(p)
            p.peak = Math.max(p.peak, p.load)
            const tear = p.spec.tear ?? (p.state === 'hinged' ? HINGE_TEAR : MOUNT_TEAR)
            p.wear += Math.max(0, p.load - tear.yield) * dt
            if (p.wear > tear.limit) this._free(p, false)
        }
        for (const p of this.parts) {
            if (p.carContactIn < 0 || !p.body) continue
            if (p.carContactIn > 1) { p.carContactIn--; continue }
            // and only once it is clear of the body: re-enabled while overlapping, the solver pushes the two apart, and
            // a panel lying on the ground under the crushed front lifted the car off its front wheels. One that never
            // clears stays out of the body's way, as debris under it
            const c = p.body.collider(0), at = c.translation(), rot = c.rotation()
            if (this.car.colliders.some(cc => cc.intersectsShape(c.shape, at, rot))) continue
            c.setCollisionGroups(this._groupsClear)
            p.carContactIn = -1
        }
    }

    /**
     * After a lattice step that moved it: unlatch, hang or free the parts whose regions are crushed past their limits.
     * Not while the body crushes into something: the panels crumple with the lattice until the crush ends, then come
     * loose (from their dented shape, `_dentedBox`). A panel let go mid-crush is a rigid box at its rest length, on a
     * joint, ahead of a nose still crushing: a hood unlatched 6 cm into a 50 km/h wall hit hit the wall the next step at
     * 12 m/s and put 1.7 kN s through its hinge (223 kN), torn off.
     */
    update() {
        if (this.car.crushing) return
        const crush = (p: V3) => regionDisplacement(this.car.damage, p, CRUSH_RADIUS)
        for (const p of this.parts) {
            if (p.state === 'detached') continue
            const s = p.spec
            if (s.hinge && s.latch) {
                const c = crush(s.latch)
                if (p.state === 'attached' && c > s.unlatch) this._hinge(p)
                if (p.state === 'hinged' && c > s.detach) this._free(p)
            } else if (s.mounts) {
                let changed = false
                s.mounts.forEach((m, i) => { if (p.mounts[i] && crush(m) > s.unlatch) { p.mounts[i] = false; changed = true } })
                if (changed) this._mountsBroke(p)
            }
        }
    }

    /**
     * The part's box as its panel is now: each face moved by the mean movement, along its axis, of the lattice's outer
     * nodes at that face (resting within DENT_MARGIN of the face, inside the box's span on the other axes widened by the
     * same margin), in the body's frame. A panel let go after a crush against a wall starts where its dented panel is
     * (its meshes freeze in their dented shape on it), not in its rest place inside the wall: a hood box at its rest
     * length was 30 cm into the wall the nose rested on (pushed out at once: 10-220 kN on its hinge, torn off).
     */
    private _dentedBox(p: PartRuntime): {center: V3, half: V3} {
        const {center: c, half: h} = p.spec.box, d = this.car.damage, rp = d.lattice.restPos, pos = d.positions, m = DENT_MARGIN
        const lo = [c.x - h.x, c.y - h.y, c.z - h.z], hi = [c.x + h.x, c.y + h.y, c.z + h.z]
        // per face: the sum of the movements along its axis, and the count
        const sLo = [0, 0, 0], nLo = [0, 0, 0], sHi = [0, 0, 0], nHi = [0, 0, 0]
        for (let i = 0; i < d.lattice.numOuter; i++) {
            let inside = true
            for (let k = 0; k < 3 && inside; k++) inside = rp[3 * i + k] >= lo[k] - m && rp[3 * i + k] <= hi[k] + m
            if (!inside) continue
            for (let k = 0; k < 3; k++) {
                const r = rp[3 * i + k], move = pos[3 * i + k] - r
                if (Math.abs(r - lo[k]) <= m) { sLo[k] += move; nLo[k]++ }
                if (Math.abs(r - hi[k]) <= m) { sHi[k] += move; nHi[k]++ }
            }
        }
        const center = [0, 0, 0], half = [0, 0, 0]
        for (let k = 0; k < 3; k++) {
            let a = lo[k] + (nLo[k] ? sLo[k] / nLo[k] : 0), b = hi[k] + (nHi[k] ? sHi[k] / nHi[k] : 0)
            // a box no thinner than DENT_MIN (a panel squashed flat)
            if (b - a < DENT_MIN) { const mid = (a + b) / 2; a = mid - DENT_MIN / 2; b = mid + DENT_MIN / 2 }
            center[k] = (a + b) / 2; half[k] = (b - a) / 2
        }
        return {center: {x: center[0], y: center[1], z: center[2]}, half: {x: half[0], y: half[1], z: half[2]}}
    }

    /**
     * A new part's box that starts inside something it collides with (not its own body: the wall the crushed nose rests
     * on) gives up the face toward it: that face moves in by the depth and DENT_CLEARANCE, at most down to DENT_MIN (a
     * few passes, the deepest first). The box stays within its dented panel, which rests on the obstacle; moved instead,
     * it would fight its joint. Inside it, Rapier pushed it out in one step (7.6 kN on a hood's hinge, torn off).
     */
    private _clearOfObstacles(col: RAPIER.Collider, b: RAPIER.RigidBody, center: V3, half: V3) {
        const w = this._world, car = this.car, u = car.lengthUnit
        for (let pass = 0; pass < 3; pass++) {
            let n: V3 | null = null, depth = 0
            w.intersectionsWithShape(col.translation(), col.rotation(), col.shape, o => {
                if (o.handle === col.handle || car.isHullCollider(o.handle)) return true
                const ob = o.parent()
                if (ob && (ob.handle === b.handle || ob.handle === car.body.handle)) return true
                const sc = col.contactCollider(o, 0)
                if (sc && -sc.distance / u > depth) { depth = -sc.distance / u; n = {x: sc.normal1.x, y: sc.normal1.y, z: sc.normal1.z} }
                return true
            // a sensor (a checkpoint trigger) pushes nothing: no reason to shrink the box away from it
            }, this.car.physics.R.QueryFilterFlags.EXCLUDE_SENSORS, this._groups)
            if (!n) return
            // the box's face toward it: the lattice-frame axis most along the normal (the normal points out of the box; the
            // part's body starts at the car body's pose, the box turned as the lattice is in it)
            const q = this._boxRotation(b), nl = rotate({x: -q.x, y: -q.y, z: -q.z, w: q.w}, n)
            const a = [nl.x, nl.y, nl.z], hk = [half.x, half.y, half.z], ck = [center.x, center.y, center.z]
            let k = 0
            for (let i = 1; i < 3; i++) if (Math.abs(a[i]) > Math.abs(a[k])) k = i
            const shrink = Math.min(depth + DENT_CLEARANCE, 2 * hk[k] - DENT_MIN)
            if (!(shrink > 0)) return
            hk[k] -= shrink / 2
            ck[k] -= Math.sign(a[k]) * shrink / 2
            half = {x: hk[0], y: hk[1], z: hk[2]}; center = {x: ck[0], y: ck[1], z: ck[2]}
            col.setHalfExtents(scale(half, u))
            col.setTranslationWrtParent(car.latticeToBody(center))
        }
    }

    /** The rotation of a part's box (world): its body's, turned as the lattice is in the car's body. */
    private _boxRotation(b: RAPIER.RigidBody) {
        const q = b.rotation(), turn = this.car.options.latticeRotation
        return turn ? qmul(q, turn) : q
    }

    private _body(p: PartRuntime) {
        const R = this.car.physics.R, car = this.car.body, t = car.translation(), q = car.rotation(), v = car.linvel(), w = car.angvel()
        const b = this._world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(t.x, t.y, t.z).setRotation(q)
            .setLinvel(v.x, v.y, v.z).setAngvel(w).setLinearDamping(0.05).setAngularDamping(0.3).setCcdEnabled(true))
        const {half: h, center: c} = this._dentedBox(p)
        // in the body's frame and the world's units, turned as the lattice is in the body
        const hb = scale(h, this.car.lengthUnit), cb = this.car.latticeToBody(c), turn = this.car.options.latticeRotation
        // force events at any force: the joint load estimate needs the contact impulses of pairs whose manifolds don't
        // carry them (see _jointLoad)
        const desc = R.ColliderDesc.cuboid(hb.x, hb.y, hb.z).setTranslation(cb.x, cb.y, cb.z)
        if (turn) desc.setRotation(turn)
        const col = this._world.createCollider(desc.setMass(p.spec.mass)
            .setFriction(0.5).setRestitution(0.1).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(0)
            .setCollisionGroups(this._groups), b)
        this._clearOfObstacles(col, b, {...c}, {...h})
        // the car's velocity where the panel's mass is (the car's linvel is its centre of mass's: a spinning car's panel
        // off that centre moves with the spin too)
        b.setLinvel(car.velocityAtPoint(b.worldCom()), true)
        p.seq = ++this._seq
        return b
    }

    private _hinge(p: PartRuntime) {
        const R = this.car.physics.R, h = p.spec.hinge!
        p.body = this._body(p)
        // in the body's frame (the part's body starts at its pose: the same frame for both)
        const point = this.car.latticeToBody(h.point), axis = this.car.latticeToBody(h.axis, true)
        const joint = this._world.createImpulseJoint(R.JointData.revolute(point, point, axis), this.car.body, p.body, true) as RAPIER.RevoluteImpulseJoint
        joint.setContactsEnabled(false)
        // the opening sense: the part's centre must move along `open` for a positive angle about the axis
        const c = p.spec.box.center, r = {x: c.x - h.point.x, y: c.y - h.point.y, z: c.z - h.point.z}
        const t = {x: h.axis.y * r.z - h.axis.z * r.y, y: h.axis.z * r.x - h.axis.x * r.z, z: h.axis.x * r.y - h.axis.y * r.x}
        const sign = t.x * h.open.x + t.y * h.open.y + t.z * h.open.z >= 0 ? 1 : -1
        joint.setLimits(sign > 0 ? 0 : -h.maxAngle, sign > 0 ? h.maxAngle : 0)
        const f = hingeFrame(p.spec, sign)
        p.hingeFrame = {sign, edgeDir: this.car.latticeToBody(f.edgeDir, true), axis}
        // hinge friction: a velocity motor towards 0 (the flapping settles)
        joint.configureMotorVelocity(0, 2)
        // the latch springs it open a little: a spin about the hinge line (the centre of mass moves on its circle, else
        // the joint would have to correct the linear velocity, a load that isn't there)
        const q = this.car.body.rotation(), kick = 1.5 * sign, t0 = this.car.body.translation()
        const ax = rotate(q, axis), w = p.body.angvel(), v = p.body.linvel(), com = p.body.worldCom(), hp = rotate(q, point)
        const r0 = {x: com.x - t0.x - hp.x, y: com.y - t0.y - hp.y, z: com.z - t0.z - hp.z}
        p.body.setAngvel({x: w.x + ax.x * kick, y: w.y + ax.y * kick, z: w.z + ax.z * kick}, true)
        p.body.setLinvel({x: v.x + kick * (ax.y * r0.z - ax.z * r0.y), y: v.y + kick * (ax.z * r0.x - ax.x * r0.z), z: v.z + kick * (ax.x * r0.y - ax.y * r0.x)}, true)
        p.joint = joint
        p.vPrev = null
        p.state = 'hinged'
        this._onChange?.(p.spec.id, p.state, p.body)
    }

    /**
     * After some of a mounted part's mounts broke (`mounts` already updated): none left, it is free; still attached, it
     * hangs from a mount left; hanging from a mount that broke, its joint moves to a mount left (with three or more
     * mounts it pivoted on a broken one otherwise).
     */
    private _mountsBroke(p: PartRuntime) {
        if (!p.mounts.some(Boolean)) this._free(p)
        else if (p.state === 'attached') this._hang(p)
        else if (p.state === 'hanging' && !p.mounts[p.hangMount]) this._hangJoint(p)
    }

    private _hang(p: PartRuntime) {
        p.body = this._body(p)
        this._hangJoint(p)
        p.state = 'hanging'
        this._onChange?.(p.spec.id, p.state, p.body)
    }

    /** The part's ball joint at the first mount still holding (its body's frame is the car body's at rest: the mount's
     * point is the same in both), in place of the one it had. */
    private _hangJoint(p: PartRuntime) {
        const R = this.car.physics.R
        if (p.joint?.isValid()) this._world.removeImpulseJoint(p.joint, true)
        const i = p.mounts.findIndex(Boolean), m = this.car.latticeToBody(p.spec.mounts![i])
        p.joint = this._world.createImpulseJoint(R.JointData.spherical(m, m), this.car.body, p.body!, true)
        p.joint.setContactsEnabled(false)
        p.hangMount = i
        p.vPrev = null
    }

    /** Frees a part: `pop` for one torn off by the crush (see below), none for one torn off its joint by load (it is
     * already moving with what tore it). */
    private _free(p: PartRuntime, pop = true) {
        const wasLoose = !!p.body
        if (!p.body) p.body = this._body(p)
        if (p.joint) { if (p.joint.isValid()) this._world.removeImpulseJoint(p.joint, true); p.joint = null }
        p.hangMount = -1
        // torn off in a hit, the panel keeps part of the body's speed from before the impact (the body has already
        // stopped against the obstacle) and pops up as it lets go; it collides with the body once out of the hull
        if (pop || !wasLoose) {
            // (the velocity before the impact is the lattice's, m/s: in the world's units here, the pop 2.5 m/s up)
            const u = this.car.lengthUnit, v0 = scale(this.car.preImpactVelocity, u), v = p.body.linvel()
            p.body.setLinvel({x: v.x + v0.x * 0.4, y: v.y + 2.5 * u + Math.max(0, v0.y) * 0.4, z: v.z + v0.z * 0.4}, true)
        }
        p.carContactIn = Math.round(CLEAR_DELAY / this.car.physics.dt)
        p.state = 'detached'
        this._onChange?.(p.spec.id, p.state, p.body)
    }

    /** Keeps a force event's impulse on a loose part (for its joint load); true if it involved one. */
    recordImpact(e: DamageImpact) {
        for (const p of this.parts) {
            if (!p.joint || !p.body) continue
            const h = p.body.collider(0).handle, f = e.totalForceVector, dt = this.car.physics.dt
            if (e.collider2.handle === h) p.events.set(e.collider1.handle, {x: f.x * dt, y: f.y * dt, z: f.z * dt})
            else if (e.collider1.handle === h) p.events.set(e.collider2.handle, {x: -f.x * dt, y: -f.y * dt, z: -f.z * dt})
            else continue
            return true
        }
        return false
    }

    /** The body was moved (a respawn): jointed parts keep their place on it, at rest like the body. */
    followCar(from: {position: V3, rotation: {x: number, y: number, z: number, w: number}}) {
        const t1 = this.car.body.translation(), q1 = this.car.body.rotation()
        const qi = {x: -from.rotation.x, y: -from.rotation.y, z: -from.rotation.z, w: from.rotation.w}
        for (const p of this.parts) {
            if (!p.joint || !p.body) continue
            const t = p.body.translation(), q = p.body.rotation()
            const rel = rotate(qi, {x: t.x - from.position.x, y: t.y - from.position.y, z: t.z - from.position.z}), r = rotate(q1, rel)
            p.body.setTranslation({x: t1.x + r.x, y: t1.y + r.y, z: t1.z + r.z}, true)
            p.body.setRotation(qmul(q1, qmul(qi, q)), true)
            p.body.setLinvel({x: 0, y: 0, z: 0}, true)
            p.body.setAngvel({x: 0, y: 0, z: 0}, true)
            p.vPrev = null
        }
    }

    /** Every part back on: the loose parts' bodies removed (in the parts' order). */
    reset() { this._reset(this.parts) }

    /**
     * As {@link reset}, removing the loose parts' bodies newest first: Rapier reuses a removed arena index last-in
     * first-out, so a world that goes on gets the same indices for the same creations, and replays the same steps.
     */
    dispose() { this._reset([...this.parts].sort((a, b) => b.seq - a.seq)) }

    private _reset(parts: PartRuntime[]) {
        for (const p of parts) {
            if (p.body) this.car.physics.removeBody(p.body)
            const was = p.state
            p.body = null; p.joint = null; p.state = 'attached'; p.mounts = p.mounts.map(() => true); p.hangMount = -1; p.carContactIn = -1
            p.vPrev = null; p.hingeFrame = null; p.angle = 0; p.load = p.peak = p.wear = 0; p.seq = 0
            if (was !== 'attached') this._onChange?.(p.spec.id, 'attached', null)
        }
    }

    states() { return Object.fromEntries(this.parts.map(p => [p.spec.id, p.state])) as Record<string, PartState> }
}

/**
 * Default interaction groups of a damage body's hull: member of group 16 only (bit 15), colliding with all. Loose
 * parts filter that group out while they may be inside the hull. Everything with the default groups (all) still hits
 * the hull.
 */
export const DEFAULT_HULL_GROUPS = interactionGroups(0x8000, 0xffff)

/** A hinged part's frame about its hinge line: the direction from the line to the box centre (body frame at rest). */
function hingeFrame(spec: PartSpec, sign: number) {
    const h = spec.hinge!, a = h.axis, c = spec.box.center
    const r = {x: c.x - h.point.x, y: c.y - h.point.y, z: c.z - h.point.z}, ra = r.x * a.x + r.y * a.y + r.z * a.z
    const rp = {x: r.x - ra * a.x, y: r.y - ra * a.y, z: r.z - ra * a.z}, rl = Math.hypot(rp.x, rp.y, rp.z) || 1e-6
    return {sign, edgeDir: {x: rp.x / rl, y: rp.y / rl, z: rp.z / rl}}
}
