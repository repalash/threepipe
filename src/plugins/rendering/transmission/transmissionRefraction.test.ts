/**
 * The maths of the refraction models of TransmissionPlugin, TransmissionRefraction.ts, the
 * TypeScript twin of transmissionRefraction.glsl: the sphere and slab exits against exact ray tracing of a real sphere
 * and slab, the TIR clamp of Wyman, Wyman's distance blend, and the octahedral normals of the back-face pass.
 */
import {expect, test} from 'vitest'
import {Vector2, Vector3} from 'three'
import {
    octDecode,
    octEncode,
    refractGlsl,
    transmissionExitSlab,
    transmissionExitSphere,
    transmissionRefractOut,
    wymanDistance,
    wymanRatio,
} from './TransmissionRefraction'

const close = (a: Vector3, b: Vector3, eps: number, msg: string) =>
    expect(a.distanceTo(b) < eps, `${msg}: ${a.toArray().map(x => x.toFixed(6))} vs ${b.toArray().map(x => x.toFixed(6))}`).toBe(true)

// A camera at `eye` looking at the point at polar angle `theta` on a sphere of radius r at the origin, in the xz plane.
function sphereCase(theta: number, r: number, eye: Vector3) {
    const p = new Vector3(Math.sin(theta), 0, Math.cos(theta)).multiplyScalar(r)
    const n = p.clone().normalize()
    const v = eye.clone().sub(p).normalize()
    return {p, n, v}
}

test('sphere exit = exact refraction through a real sphere of diameter thickness', () => {
    const r = 0.4
    const eye = new Vector3(0.3, 0.2, 3)
    for (const ior of [1.1, 1.5, 2.4]) {
        for (const theta of [0, 0.2, 0.5, 0.9, 1.2]) {
            const {p, n, v} = sphereCase(theta, r, eye)
            if (n.dot(v) <= 0.05) continue // the point is not seen from the eye
            const t1 = refractGlsl(v.clone().negate(), n, 1 / ior).normalize()
            // exact: the second intersection of p + t * t1 with the sphere, t = -2 dot(t1, p)
            const exitExact = p.clone().add(t1.clone().multiplyScalar(-2 * t1.dot(p)))
            const nOutExact = exitExact.clone().normalize()
            const dirExact = refractGlsl(t1, nOutExact.clone().negate(), ior)
            const e = transmissionExitSphere(p, n, t1, ior, 2 * r)
            close(e.position, exitExact, 1e-9, `ior ${ior} theta ${theta} exit`)
            close(e.direction, dirExact, 1e-9, `ior ${ior} theta ${theta} direction`)
            expect(Math.abs(e.inside - p.distanceTo(exitExact)) < 1e-9).toBe(true)
            expect(e.tir).toBe(false) // a sphere never reflects totally at the exit (same angle as at the entry)
        }
    }
})

test('a ball lens inverts: rays through the top of the ball leave downwards', () => {
    // camera on +z looking at the ball: a ray entering above the centre leaves going down (the image behind is flipped)
    const r = 0.4
    const eye = new Vector3(0, 0, 3)
    const p = new Vector3(0, 0.2, Math.sqrt(r * r - 0.04))
    const n = p.clone().normalize()
    const v = eye.clone().sub(p).normalize()
    const t1 = refractGlsl(v.clone().negate(), n, 1 / 1.5).normalize()
    const e = transmissionExitSphere(p, n, t1, 1.5, 2 * r)
    expect(e.direction.y < -0.1, `direction ${e.direction.toArray()}`).toBe(true)
    expect(-v.y > -0.07).toBe(true) // the view ray itself goes slightly down only
})

test('slab exit = exact refraction through parallel faces', () => {
    const t = 0.05
    for (const ior of [1.33, 1.5, 2]) {
        for (const angle of [0, 0.3, 0.8, 1.3]) {
            const p = new Vector3(0.1, -0.2, 0)
            const n = new Vector3(0, 0, 1)
            const v = new Vector3(Math.sin(angle), 0, Math.cos(angle))
            const t1 = refractGlsl(v.clone().negate(), n, 1 / ior).normalize()
            // exact: the plane z = -t, and the refraction out of it (inward normal +z)
            const exitExact = p.clone().add(t1.clone().multiplyScalar(-t / t1.z))
            const dirExact = refractGlsl(t1, n, ior)
            const e = transmissionExitSlab(p, n, v, t1, ior, t)
            close(e.position, exitExact, 1e-9, `ior ${ior} angle ${angle} exit`)
            close(e.direction, dirExact, 1e-9, `ior ${ior} angle ${angle} direction (= -v)`)
            close(e.direction, v.clone().negate(), 1e-9, 'direction -v')
        }
    }
})

test('TIR at the exit is clamped to the critical angle: tangent to the exit surface', () => {
    const ior = 1.5
    const nIn = new Vector3(0, 0, 1)
    // inside the glass, 60 degrees from the normal: beyond the critical angle asin(1 / 1.5) = 41.8 degrees
    const t1 = new Vector3(Math.sin(Math.PI / 3), 0, -Math.cos(Math.PI / 3))
    expect(refractGlsl(t1, nIn, ior).lengthSq()).toBe(0)
    const out = transmissionRefractOut(t1, nIn, ior)
    expect(out.tir).toBe(true)
    close(out.direction, new Vector3(1, 0, 0), 1e-12, 'tangent in the plane of incidence')
    // just below the critical angle it refracts, close to the tangent
    const below = Math.asin(1 / ior) - 1e-4
    const t1b = new Vector3(Math.sin(below), 0, -Math.cos(below))
    const outB = transmissionRefractOut(t1b, nIn, ior)
    expect(outB.tir).toBe(false)
    expect(outB.direction.x > 0.99).toBe(true)
})

test('Wyman distance: the blend of dV and dN by theta_t / theta_i', () => {
    const n = new Vector3(0, 0, 1)
    for (const ior of [1.2, 1.5, 2.4]) {
        // normal incidence: theta_t / theta_i tends to 1 / ior
        const v0 = new Vector3(0, 0, 1)
        const t10 = refractGlsl(v0.clone().negate(), n, 1 / ior)
        expect(Math.abs(wymanRatio(n, v0, t10, ior) - 1 / ior) < 1e-12).toBe(true)
        const small = 2e-3
        const vs = new Vector3(Math.sin(small), 0, Math.cos(small))
        const t1s = refractGlsl(vs.clone().negate(), n, 1 / ior)
        expect(Math.abs(wymanRatio(n, vs, t1s, ior) - 1 / ior) < 1e-4, 'continuous at normal incidence').toBe(true)
        // grazing: theta_t is the critical angle
        const vg = new Vector3(1, 0, 1e-9).normalize()
        const t1g = refractGlsl(vg.clone().negate(), n, 1 / ior)
        expect(Math.abs(wymanRatio(n, vg, t1g, ior) - Math.asin(1 / ior) / (Math.PI / 2)) < 1e-6).toBe(true)
        // the blend
        const v = new Vector3(Math.sin(0.6), 0, Math.cos(0.6))
        const t1 = refractGlsl(v.clone().negate(), n, 1 / ior)
        const ratio = Math.acos(-t1.z) / 0.6
        expect(Math.abs(wymanDistance(n, v, t1, ior, 2, 1) - (ratio * 2 + (1 - ratio) * 1)) < 1e-12).toBe(true)
        expect(wymanDistance(n, v, t1, ior, 1.3, 1.3)).toBe(1.3) // dV = dN: d = dV
    }
})

test('Wyman distance on a sphere is exact at normal incidence and close near it', () => {
    // a sphere of diameter D seen along the axis: dV = dN = D at the centre; off-centre the blend is below the chord, by
    // 0.1 % at 0.1 rad of incidence, 1 % at 0.3, 2.9 % at 0.5, 10 % at 0.9, 21 % at 1.3 (ior 1.5): Wyman's
    // approximation is for low curvature; for a sphere the 'sphere' model is exact
    const r = 0.4
    const eye = new Vector3(0, 0, 1e6) // nearly orthographic
    for (const theta of [0, 0.15, 0.3]) {
        const {p, n, v} = sphereCase(theta, r, eye)
        const t1 = refractGlsl(v.clone().negate(), n, 1 / 1.5).normalize()
        const chord = -2 * t1.dot(p)
        // dV: along the view ray (-v) to the far side; dN: along -n, the diameter
        const dV = -2 * v.clone().negate().dot(p)
        const d = wymanDistance(n, v, t1, 1.5, dV, 2 * r)
        expect(d <= chord && (chord - d) / chord < 0.0105, `theta ${theta}: wyman ${d.toFixed(5)}, chord ${chord.toFixed(5)}`).toBe(true)
    }
})

test('octahedral normals round-trip', () => {
    const dirs: Vector3[] = [
        new Vector3(1, 0, 0), new Vector3(-1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, -1, 0),
        new Vector3(0, 0, 1), new Vector3(0, 0, -1), new Vector3(1, 1, -1).normalize(), new Vector3(-0.3, 0.8, -0.2).normalize(),
    ]
    let seed = 7
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647 * 2 - 1
    for (let i = 0; i < 200; i++) dirs.push(new Vector3(rand(), rand(), rand()).normalize())
    for (const d of dirs) {
        const e = octEncode(d)
        expect(Math.abs(e.x) <= 1 && Math.abs(e.y) <= 1).toBe(true)
        close(octDecode(new Vector2(e.x, e.y)), d, 1e-12, 'round trip')
    }
})
