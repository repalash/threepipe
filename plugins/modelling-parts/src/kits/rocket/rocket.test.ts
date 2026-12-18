import {describe, expect, it} from 'vitest'
import type {PartDefinition, Vec3} from '../../types'
import {bounds, fromMesh, signedVolume} from '../../std/geom'
import {assemble, KitPartDefinition} from '../connect'
import {bellLength, booster, boosterLayout, capsuleLayout, engineLayout, fairingLayout, interstageHeight, legLayout, nacaHalfThickness, noseRadius, raoAngles, raoNozzle, ROCKET_PARTS, ROCKET_PRESETS, SIZE_CLASSES, tankLayout} from './index'

const PARTS = new Map<string, PartDefinition<any>>(ROCKET_PARTS.map(p => [p.id, p]))
const kit = (id: string) => PARTS.get(id) as KitPartDefinition<any>

/** Every part with parameters that exercise its main options (metres). */
const CASES: [string, Record<string, unknown>][] = [
    ['kit/rocket/tank', {}],
    ['kit/rocket/tank', {size: '0.8m', length: 6, radial: 4, radialAt: 0.1, radialPhase: 45}],
    ['kit/rocket/tank', {size: '3.2m', topSize: '2.4m', length: 4, radial: 3}],
    ['kit/rocket/tank', {size: '1.6m', topSize: '2.4m', length: 3, raceway: false}],
    ['kit/rocket/engine', {}],
    ['kit/rocket/engine', {size: '0.8m', expansion: 6}],
    ['kit/rocket/engine', {size: '2.4m', expansion: 40}],
    ['kit/rocket/engine', {size: '3.2m', expansion: 12, mount: 'cone'}],
    ['kit/rocket/booster', {}],
    ['kit/rocket/booster', {diameter: 1.4, length: 20, attachAt: 0.3, braceAt: 0}],
    ['kit/rocket/decoupler', {}],
    ['kit/rocket/decoupler', {size: '3.2m', height: 0.2}],
    ['kit/rocket/nose-cone', {}],
    ['kit/rocket/nose-cone', {size: '0.8m', shape: 'ogive', fineness: 3}],
    ['kit/rocket/nose-cone', {size: '2.4m', shape: 'lv-haack', fineness: 1.2}],
    ['kit/rocket/fin', {}],
    ['kit/rocket/fin', {rootChord: 1.3, tipChord: 0.5, span: 0.65, sweep: 0.3, thickness: 0.05}],
    ['kit/rocket/landing-leg', {}],
    ['kit/rocket/landing-leg', {length: 4, deployed: false}],
    ['kit/rocket/landing-leg', {length: 3, angle: 50}],
    ['kit/rocket/capsule', {}],
    ['kit/rocket/capsule', {size: '1.6m', coneAngle: 20}],
    ['kit/rocket/capsule', {size: '3.2m', coneAngle: 40}],
    ['kit/rocket/interstage', {}],
    ['kit/rocket/interstage', {size: '2.4m', height: 3}],
    ['kit/rocket/fairing', {}],
    ['kit/rocket/fairing', {size: '2.4m', bodySize: '3.2m', length: 4, shape: 'ogive'}],
]

const size = (id: string, params: Record<string, unknown>) => {
    const [min, max] = bounds(PARTS.get(id)!.build(params).mesh)
    return {min, max, s: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] as Vec3}
}
const len = (v: Vec3) => Math.hypot(v[0], v[1], v[2])
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

describe('rocket kit parts: valid, closed, outward, deterministic, lighter at higher LOD', () => {
    it('has every part, each id under kit/rocket/', () => {
        expect(ROCKET_PARTS.map(p => p.id).sort()).toEqual(['booster', 'capsule', 'decoupler', 'engine', 'fairing', 'fin', 'interstage', 'landing-leg', 'nose-cone', 'tank'].map(n => `kit/rocket/${n}`))
        for (const id of new Set(CASES.map(c => c[0]))) expect(PARTS.has(id), id).toBe(true)
    })
    for (const [id, params] of CASES) {
        it(`${id} ${JSON.stringify(params)}`, () => {
            const def = PARTS.get(id)!
            for (const lod of [0, 1, 2]) {
                const a = def.build({...params, lod}), b = def.build({...params, lod})
                expect(a.mesh.validate(), `lod ${lod}`).toEqual([])
                const ef = new Int32Array(a.mesh.edgesNum)
                for (const e of a.mesh.cornerEdges) ef[e]++
                expect([...ef].filter(n => n !== 2).length, `lod ${lod}: edges not on exactly two faces`).toBe(0)
                expect(signedVolume(fromMesh(a.mesh)), `lod ${lod}`).toBeGreaterThan(0)
                expect(Array.from(a.mesh.positions)).toEqual(Array.from(b.mesh.positions))
                expect(Array.from(a.mesh.positions).every(Number.isFinite)).toBe(true)
                expect(Object.keys(a.groups).length).toBeGreaterThan(0)
                expect(Object.keys(a.anchors).length).toBeGreaterThan(0)
            }
            const near = def.build(params), mid = def.build({...params, lod: 1}), far = def.build({...params, lod: 2})
            expect(mid.mesh.facesNum).toBeLessThanOrEqual(near.mesh.facesNum)
            expect(far.mesh.facesNum).toBeLessThan(near.mesh.facesNum)
        })
    }
})

describe('rocket kit connectors', () => {
    for (const [id, params] of CASES) {
        it(`${id} ${JSON.stringify(params)}: unit normals, up perpendicular, unique names, known kinds`, () => {
            const cs = kit(id).connectors(params)
            expect(cs.length).toBeGreaterThan(0)
            expect(new Set(cs.map(c => c.name)).size).toBe(cs.length)
            for (const c of cs) {
                expect(len(c.normal)).toBeCloseTo(1, 12)
                expect(len(c.up)).toBeCloseTo(1, 12)
                expect(dot(c.normal, c.up)).toBeCloseTo(0, 12)
                expect(['stack-top', 'stack-bottom', 'radial-out', 'radial-in']).toContain(c.kind)
                expect([...Object.keys(SIZE_CLASSES), 'radial']).toContain(c.size)
            }
            // connectors do not depend on the level of detail
            expect(kit(id).connectors({...params, lod: 2})).toEqual(cs)
        })
    }
    it('stack nodes sit on the part: bottom at y = 0, top at the top of the mesh', () => {
        for (const [id, params] of CASES) {
            const cs = kit(id).connectors(params), {min, max} = size(id, params)
            const top = cs.find(c => c.name === 'stack-top'), bottom = cs.find(c => c.name === 'stack-bottom')
            if (bottom) expect(bottom.position[1], id).toBeCloseTo(id === 'kit/rocket/capsule' ? min[1] : 0, 5)
            if (top) expect(top.position[1], id).toBeCloseTo(max[1], 5)
        }
    })
    it('a tank ring: n radial-out nodes radial-0 .., on the wall, evenly round, facing out', () => {
        const p = {size: '1.6m', length: 5, radial: 6, radialAt: 0.25, radialPhase: 30}
        const ring = kit('kit/rocket/tank').connectors(p).filter(c => c.kind === 'radial-out')
        expect(ring.map(c => c.name)).toEqual([0, 1, 2, 3, 4, 5].map(i => `radial-${i}`))
        const T = tankLayout(p)
        for (const [i, c] of ring.entries()) {
            expect(Math.hypot(c.position[0], c.position[2])).toBeCloseTo(0.8 - 0.004 * 1.6, 9)
            expect(c.position[1]).toBeCloseTo(T.yRadial, 9)
            const a = (30 + 60 * i) * Math.PI / 180
            expect(c.normal[0]).toBeCloseTo(Math.cos(a), 9); expect(c.normal[2]).toBeCloseTo(-Math.sin(a), 9)
            expect(c.up).toEqual([0, 1, 0])
        }
    })
})

describe('rocket kit presets', () => {
    for (const [name, placements] of Object.entries(ROCKET_PRESETS)) {
        it(`${name}: assembles without errors; every joint coincides and faces its mate`, () => {
            const r = assemble(placements, PARTS)
            expect(r.errors).toEqual([])
            expect(r.parts.length).toBe(placements.length)
            const byId = new Map(r.parts.map(p => [p.id, p]))
            for (const pl of placements) {
                if (!pl.attach) continue
                const child = byId.get(pl.id)!.connectors.find(c => c.name === pl.attach!.via)!
                const parent = byId.get(pl.attach.parent)!.connectors.find(c => c.name === pl.attach!.to)!
                for (let k = 0; k < 3; k++) expect(Math.abs(child.position[k] - parent.position[k]), `${pl.id} position`).toBeLessThan(1e-6)
                expect(dot(child.normal, parent.normal), `${pl.id} normals`).toBeCloseTo(-1, 9)
                expect(parent.joinedTo).toBe(pl.id)
            }
        })
    }
    const worldBounds = (name: string) => {
        const r = assemble(ROCKET_PRESETS[name], PARTS)
        const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity]
        for (const p of r.parts) {
            const P = PARTS.get(p.type)!.build({...p.params, lod: 2}).mesh.positions, m = p.world
            for (let i = 0; i < P.length; i += 3) {
                const v = [m[0] * P[i] + m[4] * P[i + 1] + m[8] * P[i + 2] + m[12], m[1] * P[i] + m[5] * P[i + 1] + m[9] * P[i + 2] + m[13], m[2] * P[i] + m[6] * P[i + 1] + m[10] * P[i + 2] + m[14]]
                for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], v[k]); max[k] = Math.max(max[k], v[k]) }
            }
        }
        return {r, min, max}
    }
    it('sounding rocket: about 15 diameters tall, fins out to the side, fin trailing edges level with the tank bottom', () => {
        const {r, min, max} = worldBounds('sounding-rocket')
        const H = max[1] - min[1]
        expect(H / 0.8).toBeGreaterThan(12); expect(H / 0.8).toBeLessThan(20)
        const tank = r.parts.find(p => p.id === 'tank')!, fin0 = r.parts.find(p => p.id === 'fin-0')!
        expect(fin0.position[1] - 0).toBeCloseTo(tank.position[1], 6) // the fin's base (root trailing edge) at the tank bottom
        expect(max[0] - min[0]).toBeGreaterThan((0.8 + 2 * 0.65) * Math.SQRT1_2 - 0.01) // four fins on the diagonals
    })
    it('two-stage: about 20 diameters tall; the upper engine hangs inside the interstage', () => {
        const {r, min, max} = worldBounds('two-stage')
        expect((max[1] - min[1]) / 2.4).toBeGreaterThan(16); expect((max[1] - min[1]) / 2.4).toBeLessThan(24)
        const is = r.parts.find(p => p.id === 'interstage')!, e2 = r.parts.find(p => p.id === 'engine-2')!
        expect(e2.position[1]).toBeGreaterThanOrEqual(is.position[1] - 1e-9) // the exit plane at or above the interstage bottom
        expect(e2.position[1] + engineLayout('2.4m', 40).H).toBeCloseTo(is.position[1] + interstageHeight({size: '2.4m'}), 9)
    })
    it('heavy: four boosters at 90 degrees round the core, their nozzle exits level with the core engine', () => {
        const {r} = worldBounds('heavy')
        const boosters = r.parts.filter(p => p.type === 'kit/rocket/booster')
        expect(boosters.length).toBe(4)
        for (const b of boosters) expect(b.position[1]).toBeCloseTo(0, 6)
        const angles = boosters.map(b => Math.atan2(-b.position[2], b.position[0]) * 180 / Math.PI)
        for (let i = 1; i < 4; i++) expect(((angles[i] - angles[0]) % 360 + 360) % 360).toBeCloseTo(90 * i, 6)
        const B = boosterLayout({diameter: 1.4, length: 20})
        for (const b of boosters) expect(Math.hypot(b.position[0], b.position[2])).toBeCloseTo(1.6 - 0.004 * 3.2 + B.s + B.Rb, 6)
    })
    it('lander: the pads stand below the nozzle exit; the damper brackets are on the tank', () => {
        const {r, min} = worldBounds('lander')
        expect(min[1]).toBeLessThan(-0.1)
        expect(min[1]).toBeGreaterThan(-0.3)
        const tankY = r.parts.find(p => p.id === 'tank')!.position[1]
        for (const leg of r.parts.filter(p => p.type === 'kit/rocket/landing-leg')) {
            const G = legLayout(leg.params)
            expect(leg.position[1] - G.bracket - 0.06 * G.k).toBeGreaterThan(tankY)
        }
    })
})

describe('rocket kit dimensions', () => {
    it('stack parts are exactly their class diameter', () => {
        for (const [name, D] of Object.entries(SIZE_CLASSES)) {
            for (const id of ['kit/rocket/tank', 'kit/rocket/decoupler', 'kit/rocket/nose-cone', 'kit/rocket/interstage', 'kit/rocket/fairing']) {
                const {s} = size(id, {size: name, lod: 2})
                // lod 2 rings have 16 segments: across corners x is the full diameter
                expect(s[0], `${id} ${name}`).toBeCloseTo(D, 6)
            }
        }
    })
    it('tank: length; a taper ends at the top class', () => {
        expect(size('kit/rocket/tank', {size: '2.4m', length: 7}).s[1]).toBeCloseTo(7, 5)
        const T = tankLayout({size: '3.2m', topSize: '2.4m', length: 4})
        expect(T.taper).toBeCloseTo(0.4 / Math.tan(20 * Math.PI / 180), 9)
    })
    it('nose cone: Haack and ogive formulas at their known points', () => {
        // von Karman at the base is the base radius, at the tip 0
        expect(noseRadius('von-karman', 2, 0.5, 2)).toBeCloseTo(0.5, 12)
        expect(noseRadius('von-karman', 2, 0.5, 0)).toBeCloseTo(0, 12)
        // mid-length (theta = pi/2): R / sqrt(pi) * sqrt(pi/2 + C)
        expect(noseRadius('von-karman', 2, 0.5, 1)).toBeCloseTo(0.5 * Math.sqrt(0.5), 12)
        expect(noseRadius('lv-haack', 2, 0.5, 1)).toBeCloseTo(0.5 / Math.sqrt(Math.PI) * Math.sqrt(Math.PI / 2 + 1 / 3), 12)
        // a tangent ogive meets the body tangentially: radius R at the base, slope 0 there
        expect(noseRadius('ogive', 2, 0.5, 2)).toBeCloseTo(0.5, 12)
        expect((noseRadius('ogive', 2, 0.5, 2) - noseRadius('ogive', 2, 0.5, 2 - 1e-6)) / 1e-6).toBeLessThan(1e-5)
        const {s} = size('kit/rocket/nose-cone', {size: '1.6m', fineness: 2.5})
        expect(s[1]).toBeCloseTo(2.5 * 1.6 + 0.06 * 1.6, 5)
    })
    it('engine: exit 0.84 D, throat from the area ratio, 80 % bell length, inside its class', () => {
        const L = engineLayout('1.6m', 16)
        expect(L.Re).toBeCloseTo(0.42 * 1.6, 12)
        expect((L.Re / L.Rt) ** 2).toBeCloseTo(16, 9)
        expect(L.bellLength).toBeCloseTo(0.8 * L.Rt * (4 - 1 + 1.5 * (1 / Math.cos(Math.PI / 12) - 1)) / Math.tan(Math.PI / 12), 12)
        const {s, max, min} = size('kit/rocket/engine', {size: '1.6m', expansion: 16})
        expect(max[1]).toBeCloseTo(L.H, 5); expect(min[1]).toBeCloseTo(0, 5)
        expect(Math.max(s[0], s[2])).toBeLessThanOrEqual(1.6)
    })
    it('engine: the Rao contour passes the throat, meets N at theta_n and the exit at theta_e', () => {
        const Rt = 0.1, eps = 25, noz = raoNozzle(Rt, eps, 0.2, {arc: 8, bell: 64})
        const {thetaN, thetaE} = raoAngles(eps)
        expect(thetaN).toBeGreaterThan(27.5); expect(thetaN).toBeLessThan(29)
        expect(thetaE).toBeGreaterThan(8.5); expect(thetaE).toBeLessThan(9)
        expect(Math.min(...noz.points.map(p => p[1]))).toBeCloseTo(Rt, 12)
        const P = noz.points, n = P.length
        expect(P[n - 1][0]).toBeCloseTo(bellLength(Rt, eps), 12); expect(P[n - 1][1]).toBeCloseTo(Rt * 5, 12)
        const slope = (a: number[], b: number[]) => Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI
        expect(slope(P[n - 2], P[n - 1])).toBeCloseTo(thetaE, 0) // the last chord of 64 is within a fraction of a degree
        const iN = P.findIndex(p => p[0] > 0 && Math.abs(p[1] - (Rt + 0.382 * Rt * (1 - Math.cos(thetaN * Math.PI / 180)))) < 1e-12)
        expect(iN).toBeGreaterThan(0)
        expect(Math.abs(slope(P[iN], P[iN + 1]) - thetaN)).toBeLessThan(1)
        // the wall only widens after the throat
        const after = P.filter(p => p[0] >= 0)
        for (let i = 1; i < after.length; i++) expect(after[i][1]).toBeGreaterThanOrEqual(after[i - 1][1] - 1e-12)
    })
    it('fin: NACA thickness at 30 % chord is the section thickness; planform from the params', () => {
        expect(2 * nacaHalfThickness(0.3, 0.06)).toBeCloseTo(0.06, 3)
        const {s, min, max} = size('kit/rocket/fin', {rootChord: 1, tipChord: 0.4, span: 0.6, thickness: 0.06})
        expect(max[0]).toBeCloseTo(0.6, 5); expect(min[1]).toBeCloseTo(0, 5); expect(max[1]).toBeCloseTo(1, 5)
        expect(s[2]).toBeCloseTo(0.06, 2)
    })
    it('capsule: base at the class diameter, sidewall at its cone angle, tunnel the smallest class', () => {
        const C = capsuleLayout({size: '2.4m', coneAngle: 30})
        const {s} = size('kit/rocket/capsule', {size: '2.4m', lod: 2})
        expect(s[0]).toBeCloseTo(2.4, 6)
        expect(Math.atan2(C.cone0[0] - C.Rf, C.yDeck - C.cone0[1]) * 180 / Math.PI).toBeCloseTo(30, 9)
        expect(C.Rt * 2).toBeCloseTo(0.8, 12)
        expect(C.H / 2.4).toBeGreaterThan(0.6); expect(C.H / 2.4).toBeLessThan(0.9) // blunt-capsule height over base
        expect(() => kit('kit/rocket/capsule').connectors({size: '0.8m'})).toThrow(/sizes: 1.6m/)
    })
    it('landing leg: deployed spreads out and is shorter; folded hugs the body', () => {
        const dep = size('kit/rocket/landing-leg', {length: 3}), fold = size('kit/rocket/landing-leg', {length: 3, deployed: false})
        expect(dep.max[0]).toBeGreaterThan(3 * Math.sin(35 * Math.PI / 180))
        expect(fold.max[0]).toBeLessThan(0.5)
        expect(fold.min[1]).toBeLessThan(dep.min[1])
    })
    it('booster: length to the tip, pylon out to the node, nozzle at the bottom', () => {
        const B = boosterLayout({diameter: 1.2, length: 15})
        const {min, max} = size('kit/rocket/booster', {diameter: 1.2, length: 15})
        expect(max[1]).toBeCloseTo(15, 5); expect(min[1]).toBeCloseTo(0, 5)
        expect(min[0]).toBeCloseTo(-(0.6 + B.s), 5)
        expect(booster.connectors({diameter: 1.2, length: 15})[0].position[0]).toBeCloseTo(min[0], 5)
    })
    it('fairing: a hammerhead flares to the body class', () => {
        const F = fairingLayout({size: '2.4m', bodySize: '3.2m'})
        const {s} = size('kit/rocket/fairing', {size: '2.4m', bodySize: '3.2m', lod: 2})
        expect(s[0]).toBeCloseTo(3.2, 6); expect(s[1]).toBeCloseTo(F.H, 5)
    })
    it('unknown classes name the classes there are', () => {
        expect(() => PARTS.get('kit/rocket/tank')!.build({size: '1.25m'})).toThrow(/sizes: 0.8m, 1.6m, 2.4m, 3.2m/)
    })
})
