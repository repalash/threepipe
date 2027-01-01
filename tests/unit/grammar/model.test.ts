/**
 * The output types of the symbios-shape port (generators/src/lib/grammar/model.ts, scope.ts) against Rust
 * (fixtures/model-golden.json): compute_mass_properties for 4 scopes × 12 face profiles × 5 densities,
 * taper_to_profile, the serde JSON of terminals, Scope::validate and Scope::world_point.
 */
import {describe, expect, test} from 'vitest'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {
    computeMassProperties, type FaceProfile, isShapeError, materialNew, materialWithDensity, type Scope, scopeNew,
    scopeValidate, scopeWorldPoint, taperToProfile, type Terminal, terminalNew, terminalNewProfiled,
    terminalNewWithTaper, type Vec3,
} from '../../../generators/src/lib/grammar/index.js'
import {canon} from './canon.js'

interface ModelGolden {
    mass: {scope: Scope, profile: FaceProfile, density: number | 'NaN', mass: unknown}[]
    taper_to_profile: [number, FaceProfile][]
    terminals: Terminal[]
    labelled: Terminal
    validate: {position: (number | string)[], rotation: [number, number, number, number], size: (number | string)[],
        valid: {kind: string, message: string} | null, world_point: (number | string)[]}[]
    world_points: [Scope, Vec3][]
}

const golden: ModelGolden = JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures/model-golden.json'), 'utf8'))

/** Rust's `f64::to_string` for the non-finite values the fixture writes as strings */
function num(v: number | string): number {
    return typeof v === 'number' ? v : v === 'inf' ? Infinity : v === '-inf' ? -Infinity : NaN
}

function str(v: number): number | string {
    return Number.isFinite(v) ? v : Number.isNaN(v) ? 'NaN' : v > 0 ? 'inf' : '-inf'
}

describe('model golden (symbios-shape 0.5.0 model.rs, scope.rs)', () => {
    test('compute_mass_properties: the same mass, centroid and inertia, or none', () => {
        expect(golden.mass).toHaveLength(240)
        let some = 0
        for (const c of golden.mass) {
            const density = c.density === 'NaN' ? NaN : c.density
            const m = computeMassProperties(c.scope, c.profile, density)
            if (m) some++
            expect(canon(m), JSON.stringify([c.scope, c.profile, c.density])).toBe(canon(c.mass))
        }
        expect(some).toBe(golden.mass.filter(c => c.mass !== null).length)
        expect(some).toBe(60)
    })

    test('taper_to_profile', () => {
        for (const [t, p] of golden.taper_to_profile) expect(taperToProfile(t), String(t)).toEqual(p)
    })

    test('terminals: the same serde JSON', () => {
        const [s0, s1, s2] = golden.mass.map(c => c.scope).filter((s, i, a) => a.findIndex(x => JSON.stringify(x) === JSON.stringify(s)) === i)
        const poly = golden.mass.find(c => typeof c.profile !== 'string' && 'Polygon' in c.profile && c.profile.Polygon.length === 6)!.profile
        const made = [
            terminalNew(s0, 'M'),
            terminalNewWithTaper(s1, 'T', 0.5),
            terminalNewProfiled(s2, 'P', poly, materialWithDensity('Brick', 1800)),
            terminalNewProfiled(s0, 'Q', 'Rectangle', materialNew('Glass')),
        ]
        expect(canon(made)).toBe(canon(golden.terminals))
        const labelled: Terminal = {...terminalNew(s0, 'L'), label: 'cls'}
        expect(canon(labelled)).toBe(canon(golden.labelled))
        // A pre-0.3 terminal has no `label` field: it reads as no label
        expect(JSON.stringify(terminalNew(s0, 'M'))).not.toContain('label')
    })

    test('Scope::validate and Scope::world_point', () => {
        for (const v of golden.validate) {
            const scope = scopeNew(v.position.map(num) as unknown as Vec3, v.rotation, v.size.map(num) as unknown as Vec3)
            let err: unknown = null
            try {
                scopeValidate(scope)
            } catch (e) {
                if (!isShapeError(e)) throw e
                err = {kind: e.kind, message: e.message}
            }
            expect(err, JSON.stringify(v)).toEqual(v.valid)
            expect(scopeWorldPoint(scope, 0.25, 0.5, 1).map(str)).toEqual(v.world_point)
        }
        for (const [s, p] of golden.world_points) expect(canon(scopeWorldPoint(s, 0.3, 0.6, 0.9))).toBe(canon(p))
    })
})
