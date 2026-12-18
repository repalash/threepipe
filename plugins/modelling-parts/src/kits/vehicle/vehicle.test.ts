import {describe, expect, it} from 'vitest'
import type {Vec3} from '../../types'
import {PARTS as ALL_PARTS} from '../../index'
import {applyPoint, assemble, Connector, KIND_PAIRS, KitPartDefinition, Placement} from '../connect'
import {bounds, fromMesh, signedVolume} from '../../std/geom'
import {measuringRimWidthIn, naca4, parseTyre, VEHICLE_GRID, VEHICLE_PARTS, VEHICLE_PRESETS, wheelLayout} from './index'
import {B_FLANGE, J_FLANGE} from './wheel'

const PARTS = new Map(VEHICLE_PARTS.map(p => [p.id, p as KitPartDefinition<any>]))
const SELF_MATING = new Set(['block-face', 'rim-seat'])
const build = (id: string, params: Record<string, unknown>) => PARTS.get(id)!.build(params as never)
const size = (id: string, params: Record<string, unknown>) => {
    const [min, max] = bounds(build(id, params).mesh)
    return {min, max, s: [max[0] - min[0], max[1] - min[1], max[2] - min[2]]}
}
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/** Every part with parameters that exercise its main options (metres, cells of 0.25 m). */
const CASES: [string, Record<string, unknown>][] = [
    ['kit/vehicle/block', {}],
    ['kit/vehicle/block', {w: 4, h: 2, d: 6}],
    ['kit/vehicle/beam', {length: 6}],
    ['kit/vehicle/wedge', {w: 2, h: 1, d: 2}],
    ['kit/vehicle/wedge', {w: 3, h: 2, d: 4, lip: 0}],
    ['kit/vehicle/plate', {w: 4, d: 3}],
    ['kit/vehicle/tyre', {size: '205/55R16'}],
    ['kit/vehicle/tyre', {size: '31x10.50R15', tread: 'block'}],
    ['kit/vehicle/tyre', {size: 'LT235/75R15 104/101S', tread: 'road'}],
    ['kit/vehicle/tyre', {size: '145/80R10', tread: 'smooth'}],
    ['kit/vehicle/tyre', {size: '90/90R6', tread: 'block'}],
    ['kit/vehicle/tyre', {size: '245/30ZR20 91Y'}],
    ['kit/vehicle/rim', {size: '205/55R16'}],
    ['kit/vehicle/rim', {size: '31x10.50R15', spokes: 6}],
    ['kit/vehicle/rim', {size: 'LT235/75R15', style: 'disc'}],
    ['kit/vehicle/rim', {size: '100/80R8', style: 'disc'}],
    ['kit/vehicle/rim', {size: '90/90R6', style: 'spoke', spokes: 3}],
    ['kit/vehicle/rim', {size: '245/30ZR20', spokes: 10}],
    ['kit/vehicle/hub-mount', {}],
    ['kit/vehicle/hub-mount', {reach: 0.25, drop: 0.48, suspension: 'rigid'}],
    ['kit/vehicle/hub-mount', {reach: 0.3, drop: -0.1, suspension: 'coil'}],
    ['kit/vehicle/fork', {}],
    ['kit/vehicle/fork', {size: '100/80R8', cells: 2, drop: 0.67}],
    ['kit/vehicle/seat', {}],
    ['kit/vehicle/seat', {lean: 25}],
    ['kit/vehicle/steering-wheel', {}],
    ['kit/vehicle/steering-wheel', {cells: 2, diameter: 0.3, column: 0.3, tilt: 35}],
    ['kit/vehicle/engine', {}],
    ['kit/vehicle/engine', {cylinders: 6, d: 3}],
    ['kit/vehicle/engine', {cylinders: 8, d: 4}],
    ['kit/vehicle/roll-bar', {}],
    ['kit/vehicle/roll-bar', {w: 6, height: 1.2, brace: false}],
    ['kit/vehicle/bonnet', {}],
    ['kit/vehicle/bonnet', {w: 6, d: 4, rise: 0.05}],
    ['kit/vehicle/roof', {w: 6, d: 6}],
    ['kit/vehicle/door', {}],
    ['kit/vehicle/door', {d: 4, h: 3, window: 0}],
    ['kit/vehicle/windscreen', {}],
    ['kit/vehicle/windscreen', {w: 6, height: 0.58, rake: 30, wrap: 0}],
    ['kit/vehicle/light', {}],
    ['kit/vehicle/light', {shape: 'rect', size: 0.2}],
    ['kit/vehicle/wing', {}],
    ['kit/vehicle/wing', {side: 'left', airfoil: '4415', sweep: 10, dihedral: 6, taper: 0.4}],
    ['kit/vehicle/wing', {chord: 2, rootCells: 2, span: 0.9, sweep: 25, dihedral: 0, airfoil: '0010'}],
    ['kit/vehicle/propeller', {}],
    ['kit/vehicle/propeller', {diameter: 2.2, pitch: 1.8, blades: 4}],
]

describe('vehicle kit parts: closed, outward, deterministic, lighter at higher LOD', () => {
    it('every part is a kit part under kit/vehicle/, registered in PARTS, with a case here', () => {
        for (const p of VEHICLE_PARTS) {
            expect(p.id.startsWith('kit/vehicle/')).toBe(true)
            expect(ALL_PARTS.get(p.id)).toBe(p)
            expect(typeof (p as KitPartDefinition).connectors).toBe('function')
            expect(CASES.some(c => c[0] === p.id), p.id).toBe(true)
        }
    })
    for (const [id, params] of CASES) {
        it(`${id} ${JSON.stringify(params)}`, () => {
            const def = PARTS.get(id)!
            for (const lod of [0, 1, 2]) {
                const a = def.build({...params, lod} as never)
                expect(a.mesh.validate(), `lod ${lod}`).toEqual([])
                const ef = new Int32Array(a.mesh.edgesNum)
                for (const e of a.mesh.cornerEdges) ef[e]++
                expect([...ef].filter(n => n !== 2).length, `lod ${lod}: edges not shared by exactly two faces`).toBe(0)
                expect(signedVolume(fromMesh(a.mesh)), `lod ${lod}`).toBeGreaterThan(0)
                expect(Array.from(a.mesh.positions).every(Number.isFinite)).toBe(true)
            }
            const a = def.build(params as never), b = def.build(params as never)
            expect(Array.from(a.mesh.positions)).toEqual(Array.from(b.mesh.positions))
            expect(def.build({...params, lod: 2} as never).mesh.facesNum).toBeLessThanOrEqual(a.mesh.facesNum)
            expect(def.build({...params, lod: 1} as never).mesh.facesNum).toBeLessThanOrEqual(a.mesh.facesNum)
        })
    }
})

describe('vehicle kit connectors', () => {
    for (const [id, params] of CASES) {
        it(`${id} ${JSON.stringify(params)}`, () => {
            const cs = PARTS.get(id)!.connectors(params as never)
            expect(cs.length).toBeGreaterThan(0)
            expect(new Set(cs.map(c => c.name)).size, 'names unique').toBe(cs.length)
            const P = build(id, params).mesh.positions
            for (const c of cs) {
                expect(Math.hypot(...c.normal), c.name).toBeCloseTo(1, 12)
                expect(Math.hypot(...c.up), c.name).toBeCloseTo(1, 12)
                expect(dot(c.normal, c.up), c.name).toBeCloseTo(0, 12)
                expect(c.kind in KIND_PAIRS || SELF_MATING.has(c.kind), c.kind).toBe(true)
                expect(c.size.length).toBeGreaterThan(0)
                if (c.kind === 'block-face') {
                    // a grid connector sits on the part's outermost surface along its normal: nothing pokes through
                    expect(c.rollStep).toBe(90)
                    let ext = -Infinity
                    for (let i = 0; i < P.length; i += 3) ext = Math.max(ext, P[i] * c.normal[0] + P[i + 1] * c.normal[1] + P[i + 2] * c.normal[2])
                    expect(ext, `${c.name}: part extends past its face`).toBeCloseTo(dot(c.position, c.normal), 6)
                }
            }
        })
    }
    it('grid faces: a connector at every cell centre, named <face>-<a>-<b>', () => {
        const cs = PARTS.get('kit/vehicle/block')!.connectors({w: 2, h: 3, d: 4})
        expect(cs.length).toBe(2 * (2 * 3 + 3 * 4 + 2 * 4))
        const c = cs.find(k => k.name === 'px-2-3')!
        expect(c.position).toEqual([0.25, 2.5 * VEHICLE_GRID, 0.375])
        expect(cs.find(k => k.name === 'py-1-0')!.up).toEqual([0, 0, 1])
        // a wedge keeps only the side cells wholly under its slope: 2 cells high over 4, the slope is 0.375 m over
        // the back cell's front edge (cell 1 up needs 0.5) and 0.25 m over the second cell's
        const w = PARTS.get('kit/vehicle/wedge')!.connectors({w: 1, h: 2, d: 4, lip: 0}).filter(k => k.name.startsWith('px')).map(k => k.name)
        expect(w.sort()).toEqual(['px-0-0', 'px-0-1'])
        // with a 0.4 m lip both lower cells of a 2-cell run are under the slope
        expect(PARTS.get('kit/vehicle/wedge')!.connectors({w: 1, h: 2, d: 2, lip: 0.4}).filter(k => k.name.startsWith('px')).map(k => k.name).sort())
            .toEqual(['px-0-0', 'px-0-1'])
        expect(PARTS.get('kit/vehicle/wedge')!.connectors({w: 1, h: 2, d: 2, lip: 0}).filter(k => k.name.startsWith('px')).map(k => k.name))
            .toEqual(['px-0-0'])
    })
})

/** Joined connectors in world space: [child connector, parent connector, placement]. */
function joints(placements: Placement[]) {
    const r = assemble(placements, PARTS)
    const byId = new Map(r.parts.map(p => [p.id, p]))
    const out: [Connector & {joinedTo?: string}, Connector, Placement][] = []
    for (const pl of placements) {
        if (!pl.attach) continue
        const child = byId.get(pl.id)!.connectors.find(c => c.name === pl.attach!.via)!
        const parent = byId.get(pl.attach.parent)!.connectors.find(c => c.name === pl.attach!.to)!
        out.push([child, parent, pl])
    }
    return {r, out}
}

describe('vehicle kit presets', () => {
    for (const [name, placements] of Object.entries(VEHICLE_PRESETS)) {
        describe(name, () => {
            const {r, out} = joints(placements)
            it('assembles without errors, from kit parts only, every part but the root snapped on', () => {
                expect(r.errors).toEqual([])
                expect(r.parts.length).toBe(placements.length)
                expect(placements.filter(p => !p.attach).map(p => p.id)).toEqual([placements[0].id])
                for (const p of placements) expect(p.type.startsWith('kit/vehicle/')).toBe(true)
            })
            it('joined connectors coincide, face each other, match kind and size', () => {
                for (const [c, p, pl] of out) {
                    for (let k = 0; k < 3; k++) {
                        expect(c.position[k], `${pl.id} position`).toBeCloseTo(p.position[k], 6)
                        expect(c.normal[k], `${pl.id} normal`).toBeCloseTo(-p.normal[k], 6)
                    }
                    expect(c.kind).toBe(KIND_PAIRS[p.kind] ?? p.kind)
                    expect(c.size).toBe(p.size)
                    expect(c.joinedTo).toBe(pl.attach!.parent)
                }
            })
            it('every tyre stands on the ground (y = 0), nothing goes below it', () => {
                const tyres = r.parts.filter(p => p.type === 'kit/vehicle/tyre')
                expect(tyres.length).toBeGreaterThanOrEqual(3)
                for (const t of tyres) {
                    const {Ro} = wheelLayout(parseTyre(t.params.size as string))
                    expect(t.position[1] - Ro, t.id).toBeCloseTo(0, 9) // the axle height is the tyre radius
                    const P = build(t.type, t.params).mesh.positions
                    let low = Infinity
                    for (let i = 0; i < P.length; i += 3) low = Math.min(low, applyPoint(t.world, [P[i], P[i + 1], P[i + 2]])[1])
                    expect(low, t.id).toBeGreaterThan(-1e-9)
                    expect(low, t.id).toBeLessThan(0.003) // the tread's flats between samples
                }
                for (const p of r.parts) {
                    const P = build(p.type, {...p.params, lod: 2}).mesh.positions
                    let low = Infinity
                    for (let i = 0; i < P.length; i += 3) low = Math.min(low, applyPoint(p.world, [P[i], P[i + 1], P[i + 2]])[1])
                    expect(low, p.id).toBeGreaterThan(-1e-6)
                }
            })
            it('left and right are mirror images', () => {
                let pairs = 0
                for (const p of r.parts) {
                    const m = /^(.*-[fr]?)l(\d?)$/.exec(p.id) // head-l, bed-l2, tyre-fl
                    if (!m) continue
                    const other = r.parts.find(q => q.id === `${m[1]}r${m[2]}`)
                    if (!other) continue
                    pairs++
                    expect(p.position[0], p.id).toBeCloseTo(-other.position[0], 9)
                    expect(p.position[1], p.id).toBeCloseTo(other.position[1], 9)
                    expect(p.position[2], p.id).toBeCloseTo(other.position[2], 9)
                }
                expect(pairs).toBeGreaterThan(3)
            })
        })
    }
    it('the buggy has a 2 m wheelbase, the truck 2.75 m; the left wing root faces the body', () => {
        const at = (preset: string, id: string) => assemble(VEHICLE_PRESETS[preset], PARTS).parts.find(p => p.id === id)!.position
        expect(at('buggy', 'tyre-fl')[2] - at('buggy', 'tyre-rl')[2]).toBeCloseTo(2, 9)
        expect(at('truck', 'tyre-fl')[2] - at('truck', 'tyre-rl')[2]).toBeCloseTo(2.75, 9)
        const wl = assemble(VEHICLE_PRESETS.plane, PARTS).parts.find(p => p.id === 'wing-l')!
        expect(wl.connectors.find(c => c.name === 'root-0-0')!.normal[0]).toBeCloseTo(1, 9)
    })
    it('the fin stands up on the centre line, leading edge forward; fork and propeller on the centre line', () => {
        const parts = assemble(VEHICLE_PRESETS.plane, PARTS).parts
        const fin = parts.find(p => p.id === 'fin')!, anchors = build('kit/vehicle/wing', fin.params).anchors
        const tip = applyPoint(fin.world, anchors.tip.position), le = applyPoint(fin.world, anchors.leadingEdge.position)
        expect(tip[1]).toBeGreaterThan(fin.position[1] + 0.8)
        expect(tip[0]).toBeCloseTo(0, 9)
        expect(le[2]).toBeGreaterThan(fin.position[2])
        expect(parts.find(p => p.id === 'tyre-t')!.position[0]).toBeCloseTo(0, 9)
        expect(parts.find(p => p.id === 'prop')!.position[0]).toBeCloseTo(0, 9)
    })
})

describe('vehicle kit sizes', () => {
    it('tyre designations: ISO metric, flotation, aspect omitted', () => {
        const a = parseTyre('205/55R16')
        expect(a.width).toBeCloseTo(0.205, 12); expect(a.aspect).toBe(55); expect(a.rimIn).toBe(16)
        expect(a.diameter).toBeCloseTo(0.6319, 9) // 16 x 25.4 + 2 x 112.75 mm
        expect(a.rimWidthIn).toBe(6.5)
        const f = parseTyre('31x10.50R15LT')
        expect(f.diameter).toBeCloseTo(31 * 0.0254, 12); expect(f.width).toBeCloseTo(10.5 * 0.0254, 12); expect(f.sidewall).toBeCloseTo(8 * 0.0254, 12)
        expect(parseTyre('185R14').aspect).toBe(82)
        expect(parseTyre('LT235/75R15 104/101S').diameter).toBeCloseTo(0.7335, 9)
        expect(parseTyre('P225/70ZR15').rimWidthIn).toBe(6.5)
        expect(() => parseTyre('big wheel')).toThrow(/unknown tyre size/)
    })
    it('measuring rim widths match the published pairings', () => {
        expect(measuringRimWidthIn(225, 75)).toBe(6)
        expect(measuringRimWidthIn(225, 70)).toBe(6.5)
        expect(measuringRimWidthIn(205, 55)).toBe(6.5)
    })
    it('tyre: overall diameter and section width from the designation', () => {
        for (const [sz, tread] of [['205/55R16', 'road'], ['31x10.50R15', 'block'], ['145/80R10', 'smooth']] as const) {
            const t = parseTyre(sz), res = build('kit/vehicle/tyre', {size: sz, tread}), P = res.mesh.positions
            let r = 0, y = 0
            for (let i = 0; i < P.length; i += 3) { r = Math.max(r, Math.hypot(P[i], P[i + 2])); y = Math.max(y, Math.abs(P[i + 1])) }
            // positions are float32; the crown falls a few microns from the centre line to the first rib
            expect(r, sz).toBeCloseTo(t.diameter / 2, 4)
            expect(y, sz).toBeCloseTo(t.width / 2, 6)
            expect(res.groups.tread.faces!.length).toBeGreaterThan(0)
        }
    })
    it('rim: bead seat on the rim diameter, J flanges, the tyre seat where the tyre centres', () => {
        const t = parseTyre('205/55R16'), {rw, centre, Rr} = wheelLayout(t)
        const P = build('kit/vehicle/rim', {size: '205/55R16'}).mesh.positions
        let r = 0
        for (let i = 0; i < P.length; i += 3) r = Math.max(r, Math.hypot(P[i], P[i + 2]))
        expect(r).toBeCloseTo(Rr + J_FLANGE.G, 6)
        const {min, max} = size('kit/vehicle/rim', {size: '205/55R16'})
        expect(min[1]).toBeCloseTo(0, 6)
        expect(max[1]).toBeCloseTo(centre + rw / 2 + J_FLANGE.B, 6)
        expect(rw).toBeCloseTo(6.5 * 0.0254, 12)
        const seat = PARTS.get('kit/vehicle/rim')!.connectors({size: '205/55R16'}).find(c => c.name === 'tyre')!
        expect(seat.position[1]).toBeCloseTo(centre, 12)
        expect(seat.size).toBe('16x6.5')
        expect(PARTS.get('kit/vehicle/tyre')!.connectors({size: '205/55R16'})[0].size).toBe('16x6.5')
        expect(centre - t.width / 2).toBeGreaterThan(0.005) // the tyre clears the hub face
        // a 10 inch rim takes the B flange
        const small = wheelLayout(parseTyre('145/80R10')), Ps = build('kit/vehicle/rim', {size: '145/80R10'}).mesh.positions
        let rs = 0
        for (let i = 0; i < Ps.length; i += 3) rs = Math.max(rs, Math.hypot(Ps[i], Ps[i + 2]))
        expect(rs).toBeCloseTo(small.Rr + B_FLANGE.G, 6)
    })
    it('NACA 4-digit: thickness, camber, closed trailing edge', () => {
        const s = naca4('0012', 200)
        let tmax = 0
        for (const [x, y] of s) if (Math.abs(x - 0.3) < 0.01) tmax = Math.max(tmax, y)
        expect(2 * tmax).toBeCloseTo(0.12, 3) // 12 % thick near 30 % chord
        expect(s[0][0]).toBe(1); expect(s[0][1]).toBeCloseTo(0, 12) // the closed trailing edge
        expect(s.length).toBe(400)
        // 2412: the camber line peaks at 2 % at 40 % chord (the mean of upper and lower there)
        const c = naca4('2412', 400), up = c.find(([x]) => Math.abs(x - 0.4) < 0.002)!, lo = [...c].reverse().find(([x]) => Math.abs(x - 0.4) < 0.002)!
        expect((up[1] + lo[1]) / 2).toBeCloseTo(0.02, 3)
        expect(() => naca4('241', 10)).toThrow(/4-digit/)
    })
    it('grid parts are whole cells; the plate is a fifth of a cell', () => {
        const r = (v: number[]) => v.map(x => +x.toFixed(6)) // float32 positions
        expect(r(size('kit/vehicle/block', {w: 4, h: 2, d: 6}).s)).toEqual([1, 0.5, 1.5])
        expect(r(size('kit/vehicle/beam', {length: 6}).s)).toEqual([0.25, 0.25, 1.5])
        expect(r(size('kit/vehicle/plate', {w: 4, d: 3}).s)).toEqual([1, 0.05, 0.75])
        expect(r(size('kit/vehicle/wedge', {w: 2, h: 1, d: 2}).s)).toEqual([0.5, 0.25, 0.5])
    })
    it('engine fits its footprint; wing span, propeller diameter, hub reach, seat height', () => {
        const e = size('kit/vehicle/engine', {cylinders: 4, d: 3})
        expect(e.min[0]).toBeGreaterThanOrEqual(-0.25); expect(e.max[0]).toBeLessThanOrEqual(0.25); expect(e.min[1]).toBeCloseTo(0, 9)
        expect(() => build('kit/vehicle/engine', {cylinders: 8, d: 3})).toThrow(/at least 4 cells/)
        const w = size('kit/vehicle/wing', {span: 2.5, dihedral: 0})
        expect(w.max[0]).toBeGreaterThan(2.5); expect(w.max[0]).toBeLessThan(2.56); expect(w.min[0]).toBeCloseTo(0, 6) // + the rounded tip
        const pr = build('kit/vehicle/propeller', {diameter: 1.6}).mesh.positions
        let r = 0
        for (let i = 0; i < pr.length; i += 3) r = Math.max(r, Math.hypot(pr[i], pr[i + 2]))
        expect(r).toBeGreaterThan(0.8); expect(r).toBeLessThan(0.81)
        expect(size('kit/vehicle/hub-mount', {reach: 0.2}).max[0]).toBeCloseTo(0.2, 6)
        expect(size('kit/vehicle/seat', {}).s[1]).toBeGreaterThan(0.8)
    })
    it('bad parameters say what is allowed', () => {
        expect(() => build('kit/vehicle/block', {w: 0})).toThrow(/whole number of cells/)
        expect(() => build('kit/vehicle/tyre', {size: '205/55'})).toThrow(/unknown tyre size/)
        expect(() => build('kit/vehicle/wing', {airfoil: 'abcd'})).toThrow(/NACA 4-digit/)
        expect(() => build('kit/vehicle/fork', {drop: 0.1})).toThrow(/drop must be at least/)
        expect(() => build('kit/vehicle/hub-mount', {reach: 0.01})).toThrow(/reach must be/)
    })
})
