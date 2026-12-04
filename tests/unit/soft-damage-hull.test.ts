/**
 * @threepipe/soft-damage/rapier: the damage body's hull cells against a large flat collider. Rapier 0.21 (parry 0.31.1)
 * takes a convex polyhedron's contact normal with a cuboid from GJK, which against a large box finds no reliable direction
 * when the two touch (single precision, the box's corners hundreds of metres out in the Minkowski difference): a hull
 * sliding on a 100 m ground box got normals up to 90 degrees off the box's face and kicks of kN s. The cells are round
 * convex hulls (the points' hull eroded by `hull.rounding`, rounded by it: the same faces), whose contact GJK runs on the
 * core, kept that far from what the cell touches. See issues/open/rapier-hull-cell-ground-jolt.md in threepipe-webgi.
 * Also the eroded hull itself (hull.ts).
 */
import {beforeAll, describe, expect, test} from 'vitest'
import RAPIER from '@dimforge/rapier3d-compat'
import {RapierPhysics} from '../../plugins/rapier/src'
import {buildShellLattice, ShellLattice, standInBody} from '../../plugins/soft-damage/src'
import {RapierDamageBody} from '../../plugins/soft-damage/src/rapier'
import {erodedHull, hullPlanes} from '../../plugins/soft-damage/src/rapier/hull'

let lattice: ShellLattice
beforeAll(async() => {
    await RAPIER.init()
    lattice = buildShellLattice(standInBody().lattice)
})

const PITCH = 2 * Math.PI / 180
/** A 1.8 x 0.4 x 0.8 m box's corners. */
function boxPoints(hx = 0.9, hy = 0.2, hz = 0.4) {
    const p: number[] = []
    for (const x of [-hx, hx]) for (const y of [-hy, hy]) for (const z of [-hz, hz]) p.push(x, y, z)
    return p
}

/**
 * One step of a 100 kg box hull pitched 2 degrees (resting on an edge), sliding at 20 m/s along the top of a 100 m
 * ground box, its lowest point `gap` above it: the ground contact's normal (degrees off the face's) and impulse (N s).
 */
function slideStep(desc: RAPIER.ColliderDesc, low: number, x: number, z: number, gap: number) {
    const world = new RAPIER.World({x: 0, y: -9.81, z: 0})
    world.timestep = 1 / 120
    const ground = world.createCollider(RAPIER.ColliderDesc.cuboid(100, 1, 100).setTranslation(0, -1, 0))
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(x, low + gap, z)
        .setRotation({x: Math.sin(PITCH / 2), y: 0, z: 0, w: Math.cos(PITCH / 2)}).setLinvel(0, 0, 20))
    const cell = world.createCollider(desc.setMass(100), body)
    world.step()
    let out = {angle: 0, impulse: 0}
    world.contactPair(cell, ground, m => {
        let impulse = 0
        for (let i = 0; i < m.numContacts(); i++) impulse += m.contactImpulse(i)
        out = {angle: Math.acos(Math.min(1, Math.abs(m.normal().y))) * 180 / Math.PI, impulse}
    })
    world.free()
    return out
}

/** The worst of 400 slide steps at places spread over the ground, the box 0.1 mm above or below its face. */
function worstSlideStep(desc: () => RAPIER.ColliderDesc, low: number) {
    let off = 0, worst = {angle: 0, impulse: 0}
    for (let i = 0; i < 400; i++) {
        const gap = ((i * 7919 % 200) / 100 - 1) * 1e-4
        const x = (i * 104729 % 1000) / 1000 * 80 - 40, z = (i * 1299709 % 1000) / 1000 * 80 - 40
        const r = slideStep(desc(), low, x, z, gap)
        if (r.angle > 1) off++
        if (r.impulse > worst.impulse) worst = r
    }
    return {off, worst}
}

describe('a convex hull touching a large ground box', () => {
    test('Rapier: a box hull resting on an edge and sliding gets contact normals far off the face\'s, with kicks (upstream)', () => {
        // the minimal reproduction of the upstream bug: when Rapier fixes it, this fails (see the issue)
        const low = 0.2 * Math.cos(PITCH) + 0.4 * Math.sin(PITCH)
        const {off, worst} = worstSlideStep(() => RAPIER.ColliderDesc.convexHull(new Float32Array(boxPoints()))!, low)
        // 43 of 400 more than a degree off; the worst kick 835 N s along a normal 37 degrees off (7 m/s of 20 lost in a step)
        expect(off).toBeGreaterThan(20)
        expect(worst.impulse).toBeGreaterThan(500)
        expect(worst.angle).toBeGreaterThan(20)
    })

    test('the same box as a hull cell is built (eroded by the rounding, rounded by it): the face\'s normal, no kick', () => {
        const r = RapierDamageBody.HULL_ROUNDING
        const core = erodedHull(boxPoints(), r)!
        const low = (0.2 - r) * Math.cos(PITCH) + (0.4 - r) * Math.sin(PITCH) + r
        const {off, worst} = worstSlideStep(() => RAPIER.ColliderDesc.roundConvexHull(Float32Array.from(core), r)!, low)
        expect(off).toBe(0)
        // its weight and friction for a step: 100 kg * 9.81 / 120 * 1.5 is about 12 N s
        expect(worst.impulse).toBeLessThan(20)
    })
})

/** The hull cells' contacts with the ground that have contact points: the normal's angle off vertical (degrees) and
 * the impulse (N s). */
function groundContacts(physics: RapierPhysics, cells: RAPIER.Collider[], ground: RAPIER.Collider) {
    const out: {angle: number, impulse: number}[] = []
    for (const c of cells) {
        physics.world.contactPair(c, ground, m => {
            if (!m.numContacts()) return
            let impulse = 0
            for (let i = 0; i < m.numContacts(); i++) impulse += m.contactImpulse(i)
            out.push({angle: Math.acos(Math.min(1, Math.abs(m.normal().y))) * 180 / Math.PI, impulse})
        })
    }
    return out
}

describe('the damage body sliding on its hull', () => {
    /** The stand-in sliding on its hull over a 100 m ground box (the crush search off): its ground contacts more than
     * 3 degrees off the face's normal with over 10 N s, and the largest impulse of those. */
    function slide(rounding?: number) {
        let off = 0, worst = 0, contacts = 0
        for (const speed of [50, 80]) for (const yaw of [0, 0.3]) for (const spin of [0, 1.5]) {
            const physics = new RapierPhysics(RAPIER)
            const ground = physics.addFixedBox({x: 100, y: 1, z: 100}, {x: 0, y: -1, z: 0}, undefined, {friction: 0.5})
            const car = new RapierDamageBody(physics, {lattice, hull: {rounding}, bodyOptions: {ccd: true, angularDamping: 0.05,
                position: {x: 3, y: -0.285, z: -30}, rotation: {x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2)}}})
            ;(car as unknown as {_detect: () => void})._detect = () => {}
            physics.step()
            car.body.setLinvel({x: 0, y: 0, z: speed / 3.6}, true)
            car.body.setAngvel({x: 0, y: spin, z: 0}, true)
            for (let s = 0; s < 240; s++) {
                physics.step()
                for (const {angle, impulse} of groundContacts(physics, car.colliders, ground)) {
                    contacts++
                    if (angle > 3 && impulse > 10) { off++; worst = Math.max(worst, impulse) }
                }
            }
            physics.free()
        }
        return {off, worst, contacts}
    }

    test('plain convex hull cells (rounding 0) are kicked by the ground', () => {
        const {off, worst} = slide(0)
        expect(off).toBeGreaterThan(10)
        expect(worst).toBeGreaterThan(1000)
    })

    test('the rounded cells keep the ground\'s normal: no kicks', () => {
        const {off, contacts} = slide()
        expect(contacts).toBeGreaterThan(1000)
        expect(off).toBe(0)
    })
})

describe('the eroded hull', () => {
    test('a box with points on its faces and inside: six planes, and the box moved in by r', () => {
        const p = boxPoints(1, 0.5, 0.25)
        // a grid on each face (coplanar triangles: one plane per face) and points inside
        for (const s of [-1, 1]) for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
            p.push(s, i * 0.2, j * 0.1, i * 0.4, s * 0.5, j * 0.1, i * 0.4, j * 0.2, s * 0.25)
        }
        p.push(0, 0, 0, 0.3, -0.1, 0.05)
        expect(hullPlanes(p)!.length).toBe(6)
        const core = erodedHull(p, 0.05)!
        expect(core.length).toBe(24)
        for (let i = 0; i < core.length; i += 3) {
            expect(Math.abs(core[i])).toBeCloseTo(0.95, 9)
            expect(Math.abs(core[i + 1])).toBeCloseTo(0.45, 9)
            expect(Math.abs(core[i + 2])).toBeCloseTo(0.2, 9)
        }
        // too thin for r: none
        expect(erodedHull(p, 0.25)).toBeNull()
        // flat: none
        expect(hullPlanes([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0])).toBeNull()
    })

    test('a point cloud: its hull\'s planes hold every point and touch it; the eroded hull is r inside each, and rounded by r stays within the hull', () => {
        let seed = 7
        const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
        const p: number[] = []
        for (let i = 0; i < 300; i++) p.push(rand() * 1.2 - 0.6, rand() * 0.8 - 0.4, rand() * 1.6 - 0.8)
        const planes = hullPlanes(p)!
        const dot = (q: {nx: number, ny: number, nz: number}, a: ArrayLike<number>, i: number) => q.nx * a[i] + q.ny * a[i + 1] + q.nz * a[i + 2]
        for (const q of planes) {
            let max = -Infinity
            for (let i = 0; i < p.length; i += 3) max = Math.max(max, dot(q, p, i))
            expect(max).toBeCloseTo(q.d, 12)
        }
        const r = 0.02, core = erodedHull(p, r)!
        for (const q of planes) for (let i = 0; i < core.length; i += 3) expect(dot(q, core, i)).toBeLessThanOrEqual(q.d - r + 1e-9)
        // the rounded core's support in any direction (its farthest point plus r) is the hull's at most, and at the hull's
        // facets exactly the hull's
        for (let k = 0; k < 200; k++) {
            const u = {nx: rand() - 0.5, ny: rand() - 0.5, nz: rand() - 0.5}, l = Math.hypot(u.nx, u.ny, u.nz)
            u.nx /= l; u.ny /= l; u.nz /= l
            let hp = -Infinity, hc = -Infinity
            for (let i = 0; i < p.length; i += 3) hp = Math.max(hp, dot(u, p, i))
            for (let i = 0; i < core.length; i += 3) hc = Math.max(hc, dot(u, core, i))
            expect(hc + r).toBeLessThanOrEqual(hp + 1e-9)
        }
        let kept = 0
        for (const q of planes) {
            let hc = -Infinity
            for (let i = 0; i < core.length; i += 3) hc = Math.max(hc, dot(q, core, i))
            if (Math.abs(hc + r - q.d) < 1e-9) kept++
        }
        // the facets bigger than the rounding keep their place (the smallest ones round off)
        expect(kept).toBeGreaterThan(planes.length / 2)
    })
})
