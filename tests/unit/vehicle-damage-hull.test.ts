/**
 * @threepipe/vehicle-damage/rapier: the damage body's hull cells against a large flat collider. Rapier 0.21 (parry 0.31.1)
 * takes a convex polyhedron's contact normal with a cuboid from GJK, which against a large box finds no reliable direction
 * when the two touch (single precision, the box's corners hundreds of metres out in the Minkowski difference): a hull
 * sliding on a 100 m ground box got normals up to 90 degrees off the box's face and kicks of kN s. The cells are round
 * convex hulls (the points' hull eroded by `hull.rounding`, rounded by it: the same faces), whose contact GJK runs on the
 * core, kept that far from what the cell touches (GJK against a large shape, a 100 m ground, gave no reliable normal).
 * Also the eroded hull itself (hull.ts).
 */
import {beforeAll, describe, expect, test} from 'vitest'
import RAPIER from '@dimforge/rapier3d-compat'
import {RapierPhysics} from '../../plugins/rapier/src'
import {buildShellLattice, ShellLattice, standInBody} from '../../plugins/vehicle-damage/src'
import {RapierDamageBody} from '../../plugins/vehicle-damage/src/rapier'
import {erodedHull, hullCells, hullPlanes, hullPolyhedron} from '../../plugins/vehicle-damage/src/hull'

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
     * 3 degrees off the face's normal with over 100 N s (0.08 m/s of the 1200 kg car: a kick), and the largest impulse of
     * those. (Rounded, a few contacts out of 10^5 still come out a few degrees off, with tens of N s: GJK on the cores
     * 2 cm apart against the 100 m box; 3 and 4 cm of rounding left as many.) */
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
                    if (angle > 3 && impulse > 100) { off++; worst = Math.max(worst, impulse) }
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

/** A hull cell's points from wreck-arena's bench (a car crushed on its front corner, body frame, m). */
const CRUSHED_CELL = [
    0.351498711841911, 0.17982507854414373, 0.3629443084226457, 0.5857968622326063, 0.1800504170036296,
    0.36300442423342966, 0.7907702118071855, 0.2076570231514365, 0.3630649294585308, 0.7730410314051734,
    0.41319394601174897, 0.371442010678394, 0.6980064476698491, 0.6226298246926043, 0.3850801830240738,
    0.7307927822187127, 0.8469732226433089, 0.36802466522935673, 0.6781501438256835, 1.0598158226329424,
    0.37344661239425986, 0.25353151144820235, 1.3365121693466246, 0.3592855218627732, 0.43258169674659713,
    1.3465553247274076, 0.3792261787874942, 0.5745989572121216, 1.2909987547784105, 0.36316022159076294,
    0.35187192373204484, 0.1785386321280676, 0.6049413566055855, 0.5858973350372124, 0.18004136916565022,
    0.6051763044458461, 0.7907233730379803, 0.20092205565945892, 0.6051313095654389, 0.8046416527064262,
    0.3553129331331979, 0.612144376483709, 0.7590874187603943, 0.5146825411851643, 0.6166358603412453,
    0.7619701319341311, 0.6772241134011076, 0.6137737014049348, 0.7805591168923374, 0.8427474187534261,
    0.6106821641131176, 0.3284004925872837, 1.0358950199134593, 0.6074707739191421, 0.5511283223959521,
    1.045274047375839, 0.6291052431678784, 0.713129814099012, 0.9892026833790062, 0.6360167495728132,
    0.3532327454763686, 0.1782480869337011, 0.8466770243169389, 0.5877480249564236, 0.1843396898215541,
    0.8467257464615094, 0.792849159053729, 0.20411478780491635, 0.8469848720527032, 0.824890430162367,
    0.3333862403607433, 0.8561152802187935, 0.7776699604422941, 0.46487399931824536, 0.8589702908479616,
    0.748802666548351, 0.5835440166489799, 0.8550348005462832, 0.8146458866587237, 0.7118131626721084,
    0.8514818308529616, 0.3410072765244825, 0.8745870576383422, 0.8469852159299265, 0.5746558854598589,
    0.8552454693974154, 0.8470305676094997, 0.7837533054327928, 0.8313247106667767, 0.8525972091665476,
    0.3528838839937418, 0.1787402521608927, 1.0884486531135154, 0.5859465377665188, 0.18095591436994948,
    1.088906242545127, 0.7928989196994908, 0.20227319583290312, 1.0884578083689658, 0.8087592143710209,
    0.3239780737360782, 1.0975328529743575, 0.7769257807773737, 0.45193531652805824, 1.0995243907881636,
    0.761422721825622, 0.5811590849789833, 1.099458230489431, 0.8067102893883387, 0.7007216887632209,
    1.102520928043325, 0.34094720352226915, 0.8717732502434145, 1.0879049808892987, 0.5768065494950352,
    0.8597562971248522, 1.0879376194078094, 0.777003106496106, 0.8200224085317038, 1.0954058259611894,
]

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

    test('a crushed cell: Rapier builds no round hull of its eroded corners\' clusters of vertices, merged within 1 mm it does', () => {
        const build = (merge: number) => {
            const raw = new RAPIER.RoundConvexPolyhedron(Float32Array.from(erodedHull(CRUSHED_CELL, 0.02, merge)!), null, 0.02).intoRaw()
            raw?.free()
            return !!raw
        }
        expect(build(0)).toBe(false)
        expect(build(0.001)).toBe(true)
        // and the damage body builds it so
        const physics = new RapierPhysics(RAPIER)
        const car = new RapierDamageBody(physics, {lattice})
        const desc = (car as unknown as {_cellDesc: (p: number[], r: number) => RAPIER.ColliderDesc})._cellDesc(CRUSHED_CELL, 0.02)
        expect(desc.shape).toBeInstanceOf(RAPIER.RoundConvexPolyhedron)
        physics.free()
    })
})

describe('the hull as a polyhedron (cannon-es\'s ConvexPolyhedron)', () => {
    /** Each face's Newell normal (its winding's) and its vertices' distance from the face's plane. */
    function check(h: NonNullable<ReturnType<typeof hullPolyhedron>>, points: number[]) {
        const v = h.vertices
        h.faces.forEach((f, k) => {
            const n = [h.normals[3 * k], h.normals[3 * k + 1], h.normals[3 * k + 2]]
            let nx = 0, ny = 0, nz = 0
            for (let i = 0; i < f.length; i++) {
                const a = 3 * f[i], b = 3 * f[(i + 1) % f.length]
                nx += (v[a + 1] - v[b + 1]) * (v[a + 2] + v[b + 2]); ny += (v[a + 2] - v[b + 2]) * (v[a] + v[b]); nz += (v[a] - v[b]) * (v[a + 1] + v[b + 1])
            }
            const l = Math.hypot(nx, ny, nz)
            // counter-clockwise seen from outside: the winding's normal is the face's, outward
            expect(l).toBeGreaterThan(0)
            expect(nx / l * n[0] + ny / l * n[1] + nz / l * n[2]).toBeCloseTo(1, 9)
            const d = n[0] * v[3 * f[0]] + n[1] * v[3 * f[0] + 1] + n[2] * v[3 * f[0] + 2]
            // on the plane to the corners' merge distance (1e-6 m)
            for (const i of f) expect(Math.abs(n[0] * v[3 * i] + n[1] * v[3 * i + 1] + n[2] * v[3 * i + 2] - d)).toBeLessThan(1e-6)
            // every point inside the face's plane
            for (let i = 0; i < points.length; i += 3) expect(n[0] * points[i] + n[1] * points[i + 1] + n[2] * points[i + 2]).toBeLessThanOrEqual(d + 1e-6)
        })
    }

    test('a box with points on its faces and inside: its 8 corners, 6 faces of 4, outward and counter-clockwise', () => {
        const p = boxPoints(1, 0.5, 0.25)
        for (const s of [-1, 1]) for (let i = -2; i <= 2; i++) p.push(s, i * 0.2, 0, i * 0.4, s * 0.5, 0, i * 0.4, 0, s * 0.25)
        p.push(0, 0, 0)
        const h = hullPolyhedron(p)!
        expect(h.vertices.length).toBe(24)
        expect(h.faces.length).toBe(6)
        expect(h.faces.every(f => f.length === 4)).toBe(true)
        check(h, p)
        expect(hullPolyhedron([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0])).toBeNull()
    })

    test('a point cloud and the stand-in\'s hull cells: every point inside, each face on its plane, outward', () => {
        let seed = 11
        const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
        const p: number[] = []
        for (let i = 0; i < 200; i++) p.push(rand() * 1.2 - 0.6, rand() * 0.8 - 0.4, rand() * 1.6 - 0.8)
        const h = hullPolyhedron(p)!
        expect(h.faces.length).toBe(hullPlanes(p)!.length)
        check(h, p)
        for (const cell of hullCells(lattice, lattice.restPos, 5, 3, 0.12)) {
            if (cell.length < 12) continue
            check(hullPolyhedron(cell)!, cell)
        }
    })
})
