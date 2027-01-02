/**
 * The refraction lobe of transmissionBtdf: the density the ray reuse weights by must be the density the sampler draws
 * from, or the reuse is biased. Checked by integrating the density over the sphere (its total is the share of the
 * samples that refract) and against the histogram of the sampled directions in cones around the smooth refraction.
 */
import {expect, test} from 'vitest'
import {Vector3} from 'three'
import {transmissionRefract, transmissionRefractionPdf, transmissionSampleVndf} from './transmissionBtdf'

// a deterministic sequence (R2, Roberts 2018), so the test does not depend on the run
function r2(i: number): [number, number] {
    const g = 1.324717957244746
    return [(0.5 + i / g) % 1, (0.5 + i / (g * g)) % 1]
}

// the exit of thick glass seen at an angle: from inside (index 1.5) out to the air; v is the inside direction the
// light continues along, reversed (towards the inside of the glass)
function setup(angleDeg: number) {
    const n = new Vector3(0, 0, 1)
    const th = angleDeg * Math.PI / 180
    const v = new Vector3(Math.sin(th), 0, Math.cos(th))
    return {n, v, eta: 1.5}
}

function sampleAll(v: Vector3, n: Vector3, a: number, eta: number, count: number) {
    const dirs: Vector3[] = []
    for (let i = 0; i < count; i++) {
        const h = transmissionSampleVndf(v, n, a, r2(i))
        const l = transmissionRefract(v.clone().negate(), h, eta)
        if (l) dirs.push(l.normalize())
    }
    return dirs
}

// the integral of f over the lower hemisphere (where the refracted directions are), midpoint rule in (theta, phi): even
// steps in theta, as the lobes are narrow around the pole at normal incidence
function integrateLower(f: (l: Vector3) => number, steps = 800, phiSteps = 240) {
    let sum = 0
    for (let i = 0; i < steps; i++) {
        const th = Math.PI / 2 + (i + 0.5) / steps * Math.PI / 2
        const s = Math.sin(th), c = Math.cos(th)
        for (let j = 0; j < phiSteps; j++) {
            const phi = 2 * Math.PI * (j + 0.5) / phiSteps
            sum += f(new Vector3(s * Math.cos(phi), s * Math.sin(phi), c)) * s
        }
    }
    return sum * (Math.PI / 2 / steps) * (2 * Math.PI / phiSteps)
}

for (const [angle, roughness] of [[0, 0.35], [30, 0.5], [45, 0.35], [10, 0.8]] as const) {
    test(`the refraction density integrates to the share of refracted samples (angle ${angle}, roughness ${roughness})`, () => {
        const {n, v, eta} = setup(angle)
        const a = roughness * roughness
        const count = 20000
        const refracted = sampleAll(v, n, a, eta, count).length / count
        const total = integrateLower(l => transmissionRefractionPdf(v, n, l, a, eta))
        expect(total).toBeGreaterThan(0.2)
        expect(Math.abs(total - refracted)).toBeLessThan(0.01)
    })

    test(`the sampled directions follow the density in cones around their mean (angle ${angle}, roughness ${roughness})`, () => {
        const {n, v, eta} = setup(angle)
        const a = roughness * roughness
        const count = 40000
        const dirs = sampleAll(v, n, a, eta, count)
        const mean = dirs.reduce((m, d) => m.add(d), new Vector3()).normalize()
        for (const cosCone of [0.995, 0.98, 0.95, 0.9]) {
            const sampled = dirs.filter(d => d.dot(mean) > cosCone).length / count
            const integrated = integrateLower(l => l.dot(mean) > cosCone ? transmissionRefractionPdf(v, n, l, a, eta) : 0)
            expect(Math.abs(sampled - integrated)).toBeLessThan(0.012)
        }
    })
}
