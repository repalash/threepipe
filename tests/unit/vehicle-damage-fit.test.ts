/**
 * @threepipe/vehicle-damage auto-fit: a body description fitted to a car mesh (fitBodyToMesh). The stand-in body's own
 * surface comes back as the stand-in's description; a wing on struts over the tail is not the body; a model in
 * centimetres fits with `unit`; without wheels the axles are found or defaulted, and said so; overrides replace fields;
 * a flat panel with vertices only at its corners still shows in the profile. And buildBodyLattice: a description whose
 * twisted a prism at a coarse spacing builds now (the inner layer kept from folding).
 */
import {describe, expect, test} from 'vitest'
import {
    bodyLattice, bodyCage, buildBodyLattice, buildShellLattice, DamageLattice, damageReadouts, fitBodyToMesh, FitMesh,
    FitWheel, sampleBodyProfile, scaleBody, STAND_IN_BODY, tessellateBody,
} from '../../plugins/vehicle-damage/src'

/** The stand-in's outer surface as a triangle mesh (4 cm quads, two triangles each). */
function standInMesh(scale = 1): FitMesh {
    const s = tessellateBody(STAND_IN_BODY, 0.04)
    const q = s.quads as Uint32Array, index: number[] = []
    for (let i = 0; i < q.length; i += 4) index.push(q[i], q[i + 1], q[i + 2], q[i], q[i + 2], q[i + 3])
    return {positions: Float32Array.from(s.positions as ArrayLike<number>, v => v * scale), index}
}
/** The stand-in's wheels: radius 0.33, at its axles and 0.72 m out. */
const WHEELS: FitWheel[] = [[0.72, 1.3], [-0.72, 1.3], [0.72, -1.3], [-0.72, -1.3]].map(([x, z]) => ({min: [x - 0.1, 0, z - 0.33], max: [x + 0.1, 0.66, z + 0.33]}))

/** A box as 12 triangles (no shared vertices). */
function box(min: number[], max: number[]): FitMesh {
    const c = (i: number) => [i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]]
    const faces = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]
    const p: number[] = []
    for (const [a, b, cc, d] of faces) for (const v of [a, b, cc, a, cc, d]) p.push(...c(v))
    return {positions: p}
}

describe('fitBodyToMesh', () => {
    test('the stand-in\'s own surface fits back to the stand-in\'s description', () => {
        const fit = fitBodyToMesh([standInMesh()], {wheels: WHEELS})
        const d = fit.description, h = STAND_IN_BODY
        expect(fit.axlesFrom).toBe('wheels')
        expect(fit.notes).toEqual([])
        expect(d.length).toBeCloseTo(h.length, 2)
        expect(d.width).toBeCloseTo(h.width, 2)
        expect(d.floorY).toBeCloseTo(h.floorY, 2)
        expect(d.axles).toEqual([1.3, -1.3])
        // the tyres' inner faces (0.62) are the stand-in's mounts
        expect(d.mountHalfWidth).toBeCloseTo(h.mountHalfWidth, 2)
        expect(d.sections.map(s => s.name)).toEqual(['nose', 'cabin', 'tail'])
        for (let i = 0; i < 3; i++) {
            // the tops within 2 cm (the crown measured and taken off), the ramps' ends within 0.2 m (a smoothstep ramp
            // against the fit's straight one)
            expect(Math.abs(d.sections[i].top - h.sections[i].top)).toBeLessThan(0.02)
            expect(Math.abs(d.sections[i].zMin - h.sections[i].zMin)).toBeLessThan(0.2)
            expect(Math.abs(d.sections[i].zMax - h.sections[i].zMax)).toBeLessThan(0.2)
        }
        // ordered front to rear, no overlaps, the ramps no steeper than 45 degrees
        const [n, c, t] = d.sections
        expect(n.zMax).toBeCloseTo(d.length / 2, 3)
        expect(t.zMin).toBeCloseTo(-d.length / 2, 3)
        expect(n.zMin).toBeGreaterThanOrEqual(c.zMax)
        expect(t.zMax).toBeLessThanOrEqual(c.zMin)
        expect(n.zMin - c.zMax).toBeGreaterThanOrEqual(c.top - n.top - 1e-3)
        expect(c.zMin - t.zMax).toBeGreaterThanOrEqual(c.top - t.top - 1e-3)
        expect(d.firewallZ).toBeLessThan(n.zMax)
        expect(d.bulkheadZ).toBeLessThan(d.firewallZ)
        expect(d.beltY).toBeGreaterThan(d.floorY)
        expect(d.beltY).toBeLessThan(c.top)
        expect(Math.abs(d.crown - h.crown)).toBeLessThan(0.01)
    })

    test('the fitted lattice builds and dents like a hand-written one: the nose crushes, the cabin stays', () => {
        const fit = fitBodyToMesh([standInMesh()], {wheels: WHEELS})
        const {lattice} = buildBodyLattice(fit.description)
        const damage = new DamageLattice(lattice)
        damage.applyImpact({x: 0.3, y: 0.6, z: fit.description.length / 2}, {x: 0, y: 0, z: -12000}, 0.3)
        for (let i = 0; i < 2400 && !damage.asleep; i++) damage.step(1 / 120)
        const r = damageReadouts(damage)
        expect(r.frontCrush).toBeGreaterThan(0.02)
        expect(r.keys.cabinFL).toBeLessThan(0.02)
        expect(r.asleep).toBe(true)
    })

    test('a wing on struts over the tail is not the body', () => {
        const plain = fitBodyToMesh([standInMesh()], {wheels: WHEELS}).description
        // a 1.6 m wide wing 0.25 m above the trunk (top 0.98), from z -1.3 to -1.8, on two thin struts
        const wing = box([-0.8, 1.23, -1.8], [0.8, 1.27, -1.3])
        const struts = [box([-0.32, 0.98, -1.6], [-0.3, 1.23, -1.5]), box([0.3, 0.98, -1.6], [0.32, 1.23, -1.5])]
        const winged = fitBodyToMesh([standInMesh(), wing, ...struts], {wheels: WHEELS}).description
        expect(Math.abs(winged.sections[2].top - plain.sections[2].top)).toBeLessThan(0.02)
        expect(Math.abs(winged.sections[2].zMax - plain.sections[2].zMax)).toBeLessThan(0.1)
    })

    test('a model in centimetres: `unit` 100 gives the metre fit, scaled by 100', () => {
        const m = fitBodyToMesh([standInMesh()], {wheels: WHEELS}).description
        const cmWheels = WHEELS.map(w => 'min' in w ? {min: w.min.map(v => v * 100), max: w.max.map(v => v * 100)} as FitWheel : w)
        const cm = fitBodyToMesh([standInMesh(100)], {wheels: cmWheels, unit: 100}).description
        expect(cm.length).toBeCloseTo(m.length * 100, 0)
        expect(cm.width).toBeCloseTo(m.width * 100, 0)
        expect(cm.floorY).toBeCloseTo(m.floorY * 100, 0)
        for (let i = 0; i < 3; i++) expect(cm.sections[i].top).toBeCloseTo(m.sections[i].top * 100, 0)
        expect(cm.axles[0]).toBeCloseTo(m.axles[0] * 100, 0)
        expect(cm.firewallZ).toBeCloseTo(m.firewallZ * 100, 0)
        // every length, the beads' ridges too (a crease seed: 1.5 cm on the car is 1.5 units in centimetres); the ratios
        // kept. The cm mesh is the m mesh times 100 in float32, so the fits agree to rounding (0.5 unit)
        const k = scaleBody(m, 100)
        expect(cm.beads.length).toBe(k.beads.length)
        cm.beads.forEach((b, i) => {
            expect(b.height).toBeCloseTo(k.beads[i].height, 6)
            expect(Math.abs(b.z - k.beads[i].z)).toBeLessThan(0.5)
            expect(b.scale).toBe(k.beads[i].scale)
        })
        for (const f of ['crown', 'edgeRadius', 'endTaper', 'endDrop', 'beltY', 'roofHalfWidth', 'mountHalfWidth'] as const) expect(Math.abs(cm[f] - k[f])).toBeLessThan(0.5)
        expect(cm.endNarrow).toBeCloseTo(m.endNarrow, 3)
    })

    test('scaleBody leaves endLift out when the description has none (a key set to undefined is not data), and scales it when it has one', () => {
        const none = scaleBody(STAND_IN_BODY, 100)
        expect(STAND_IN_BODY.endLift).toBe(undefined)
        expect('endLift' in none).toBe(false)
        // the fitted description goes into a component's body as data (JSON round trip unchanged)
        expect(JSON.parse(JSON.stringify(none))).toEqual(none)
        expect(scaleBody({...STAND_IN_BODY, endLift: 0.1}, 100).endLift).toBeCloseTo(10, 9)
    })

    test('without wheels: the axles at 31 % of the length when no wheel arches are found, and a note says so', () => {
        const fit = fitBodyToMesh([standInMesh()])
        expect(fit.axlesFrom).toBe('default')
        expect(fit.notes.some(n => n.includes('no wheels'))).toBe(true)
        expect(fit.description.axles[0]).toBeCloseTo(0.31 * 4.2, 2)
        expect(fit.description.axles[1]).toBeCloseTo(-0.31 * 4.2, 2)
    })

    test('overrides replace the fitted fields', () => {
        const fit = fitBodyToMesh([standInMesh()], {wheels: WHEELS, overrides: {firewallZ: 1.0, beltY: 0.95}})
        expect(fit.description.firewallZ).toBe(1.0)
        expect(fit.description.beltY).toBe(0.95)
    })

    test('an open top with no underside (only its walls) fits to a usable description: every field a number', () => {
        // a 4 x 1.7 m tub, no roof over the middle and no floor: side walls 0.3 to 0.8 m up, rising to 1.0 m over the
        // middle 2 m (rails), and end walls. The highest bins have only the rails: nothing at the centre line to measure
        // the crown on
        const walls = [box([-0.85, 0.3, -2], [-0.8, 0.8, 2]), box([0.8, 0.3, -2], [0.85, 0.8, 2]), box([-0.85, 0.8, -1], [-0.8, 1, 1]), box([0.8, 0.8, -1], [0.85, 1, 1]),
            box([-0.85, 0.3, 1.95], [0.85, 0.8, 2]), box([-0.85, 0.3, -2], [0.85, 0.8, -1.95])]
        const d = fitBodyToMesh(walls).description
        const bad: string[] = []
        const visit = (v: unknown, path: string) => {
            if (typeof v === 'number') { if (!Number.isFinite(v)) bad.push(path) } else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) visit(x, path + '.' + k)
        }
        visit(d, 'd')
        expect(d.crown).toBe(0)
        expect(bad).toEqual([])
        expect(() => buildBodyLattice(d)).not.toThrow()
    })

    test('a flat panel with vertices only at its corners still shows in the profile (its triangles are sampled)', () => {
        // a body box from z -2 to 2, and a roof panel as one quad (two triangles) at y 1.5 from z -1 to 1
        const roof: FitMesh = {positions: [-0.6, 1.5, -1, 0.6, 1.5, -1, 0.6, 1.5, 1, -0.6, 1.5, 1], index: [0, 2, 1, 0, 3, 2]}
        const p = sampleBodyProfile([box([-0.8, 0.3, -2], [0.8, 1, 2]), roof])
        const mid = Math.floor(p.bins / 2)
        expect(p.top[mid]).toBeCloseTo(1.5, 5)
        // and only there
        expect(p.top[2]).toBeCloseTo(1, 5)
    })
})

describe('buildShellLattice: the inner layer is kept from twisting', () => {
    test('a body that twisted a prism at a coarse spacing builds (the stand-in at 0.5 m), every tet the same way round', () => {
        // the stand-in was made at 0.25 m; at 0.5 m the plain relaxation of the inner layer folded it at a sharp corner
        const b = buildBodyLattice(STAND_IN_BODY, {spacing: 0.5})
        const L = b.lattice, X = L.restPos
        expect(L.numTets).toBeGreaterThan(0)
        for (let t = 0; t < L.numTets; t++) {
            const i = (k: number) => 3 * L.tets[4 * t + k]
            const ax = X[i(1)] - X[i(0)], ay = X[i(1) + 1] - X[i(0) + 1], az = X[i(1) + 2] - X[i(0) + 2]
            const bx = X[i(2)] - X[i(0)], by = X[i(2) + 1] - X[i(0) + 1], bz = X[i(2) + 2] - X[i(0) + 2]
            const cx = X[i(3)] - X[i(0)], cy = X[i(3) + 1] - X[i(0) + 1], cz = X[i(3) + 2] - X[i(0) + 2]
            expect(ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)).toBeGreaterThan(0)
        }
    })

    test('buildBodyLattice is the cage, bodyLattice and buildShellLattice in one call', () => {
        const cage = bodyCage(STAND_IN_BODY)
        const plain = buildShellLattice(bodyLattice(STAND_IN_BODY, cage.beams, cage.keyPoints).lattice)
        const b = buildBodyLattice(STAND_IN_BODY)
        expect(b.lattice.restPos).toEqual(plain.restPos)
        expect(b.lattice.tets).toEqual(plain.tets)
    })
})
