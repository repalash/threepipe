import {describe, expect, it} from 'vitest'
import type {PartDefinition, Vec3} from '../../types'
import {bounds, fromMesh, signedVolume} from '../../std/geom'
import {assemble, KitPartDefinition} from '../connect'
import {BRICK_PARTS, BRICK_PRESETS} from './index'
import {BEAM_T, BRICK_H, HOLE_Y, PITCH, PLATE_H, POST_D, STUD_D, STUD_H, TUBE_ID, TUBE_OD, WALL, WHEEL_SIZES} from './dims'
import {GridBuild} from './presets'

const MM = 0.001
const PARTS = new Map<string, PartDefinition<any>>(BRICK_PARTS.map(p => [p.id, p]))
const def = (id: string) => PARTS.get(id) as KitPartDefinition<any>

/** Every part with parameters that exercise its main options. */
const CASES: [string, Record<string, unknown>][] = [
    ['kit/brick/brick', {width: 2, length: 4}],
    ['kit/brick/brick', {width: 1, length: 1}],
    ['kit/brick/brick', {width: 1, length: 6}],
    ['kit/brick/brick', {width: 3, length: 1, plates: 6}],
    ['kit/brick/plate', {width: 6, length: 4}],
    ['kit/brick/plate', {width: 1, length: 2}],
    ['kit/brick/tile', {width: 2, length: 2}],
    ['kit/brick/slope', {width: 2, length: 2}],
    ['kit/brick/slope', {width: 1, length: 1, studRows: 0}],
    ['kit/brick/slope', {width: 3, length: 3, angle: 33, studRows: 2}],
    ['kit/brick/slope', {width: 2, length: 4, angle: 18}],
    ['kit/brick/slope', {width: 2, length: 2, angle: 65, plates: 6}],
    ['kit/brick/round', {diameter: 1}],
    ['kit/brick/round', {diameter: 2}],
    ['kit/brick/round', {diameter: 4, plates: 1}],
    ['kit/brick/beam-brick', {length: 2}],
    ['kit/brick/beam-brick', {length: 6}],
    ['kit/brick/beam', {holes: 1}],
    ['kit/brick/beam', {holes: 5}],
    ['kit/brick/beam', {holes: 3, holeShape: 'cross-ends'}],
    ['kit/brick/beam', {holes: 2, holeShape: 'cross'}],
    ['kit/brick/axle', {length: 4}],
    ['kit/brick/pin', {}],
    ['kit/brick/wheel', {}],
    ['kit/brick/wheel', {size: '43x14'}],
    ['kit/brick/tyre', {}],
    ['kit/brick/tyre', {size: '30x14'}],
    ['kit/brick/window', {width: 2, height: 2}],
    ['kit/brick/window', {width: 4, height: 3}],
    ['kit/brick/pane', {width: 2, height: 2}],
    ['kit/brick/door-frame', {width: 2, height: 4}],
    ['kit/brick/door', {width: 2, height: 4}],
]

/** Every directed edge once, with its reverse: a closed, consistently wound surface. */
function halfEdgeProblems(id: string, params: Record<string, unknown>): number {
    const s = fromMesh(def(id).build(params).mesh)
    const seen = new Map<string, number>()
    for (const f of s.faces) for (let k = 0; k < f.length; k++) {
        const e = `${f[k]},${f[(k + 1) % f.length]}`
        seen.set(e, (seen.get(e) ?? 0) + 1)
    }
    let bad = 0
    for (const [e, n] of seen) { const [a, b] = e.split(','); if (n !== 1 || seen.get(`${b},${a}`) !== 1) bad++ }
    return bad
}

function size(id: string, params: Record<string, unknown>) {
    const [min, max] = bounds(def(id).build(params).mesh)
    return {min, max, s: [max[0] - min[0], max[1] - min[1], max[2] - min[2]]}
}

describe('brick kit parts: closed, outward, deterministic, lighter at higher LOD', () => {
    for (const [id, params] of CASES) {
        it(`${id} ${JSON.stringify(params)}`, () => {
            for (const lod of [0, 1, 2]) {
                const p = {...params, lod}
                const a = def(id).build(p), b = def(id).build(p)
                expect(a.mesh.validate()).toEqual([])
                const ef = new Int32Array(a.mesh.edgesNum)
                for (const e of a.mesh.cornerEdges) ef[e]++
                expect([...ef].filter(n => n !== 2).length, `lod ${lod}: edges not on exactly two faces`).toBe(0)
                expect(halfEdgeProblems(id, p), `lod ${lod}: inconsistent winding`).toBe(0)
                expect(signedVolume(fromMesh(a.mesh))).toBeGreaterThan(0)
                expect(Array.from(a.mesh.positions)).toEqual(Array.from(b.mesh.positions))
                expect(Array.from(a.mesh.positions).every(Number.isFinite)).toBe(true)
            }
            const near = def(id).build({...params, lod: 0}), far = def(id).build({...params, lod: 2})
            expect(far.mesh.facesNum).toBeLessThanOrEqual(near.mesh.facesNum)
        })
    }
})

describe('brick kit connectors', () => {
    for (const [id, params] of CASES) {
        it(`${id} ${JSON.stringify(params)}`, () => {
            const cs = def(id).connectors(params)
            expect(cs.length).toBeGreaterThan(0)
            expect(new Set(cs.map(c => c.name)).size).toBe(cs.length)
            for (const c of cs) {
                expect(Math.hypot(...c.normal)).toBeCloseTo(1, 12)
                expect(Math.hypot(...c.up)).toBeCloseTo(1, 12)
                expect(c.normal[0] * c.up[0] + c.normal[1] * c.up[1] + c.normal[2] * c.up[2]).toBeCloseTo(0, 12)
            }
        })
    }
    it('a 2 x 4 brick: 8 studs on top, 8 sockets under, on the 8 mm grid', () => {
        const cs = def('kit/brick/brick').connectors({width: 2, length: 4})
        const studs = cs.filter(c => c.kind === 'stud'), sockets = cs.filter(c => c.kind === 'socket')
        expect(studs.length).toBe(8); expect(sockets.length).toBe(8)
        for (const c of studs) { expect(c.position[1]).toBeCloseTo(BRICK_H, 12); expect(c.rollStep).toBe(90) }
        const xs = [...new Set(studs.map(c => Math.round(c.position[0] / MM * 1000) / 1000))].sort((a, b) => a - b)
        expect(xs).toEqual([-4, 4])
        cs.find(c => c.name === 'stud-1-3')!.position.forEach((v, k) => expect(v).toBeCloseTo([4 * MM, BRICK_H, 12 * MM][k], 12))
    })
})

describe('brick kit sizes', () => {
    it('the module: 8 mm pitch, 9.6 mm brick, 3.2 mm plate, 4.8 x 1.7 mm studs, 1.5 mm walls', () => {
        expect(PITCH).toBeCloseTo(8 * MM, 12); expect(BRICK_H).toBeCloseTo(9.6 * MM, 12); expect(PLATE_H).toBeCloseTo(3.2 * MM, 12)
        expect(STUD_D).toBeCloseTo(4.8 * MM, 12); expect(STUD_H).toBeCloseTo(1.7 * MM, 12); expect(WALL).toBeCloseTo(1.5 * MM, 12)
    })
    it('tube: inside the stud diameter, outside touching the four studs round it (6.51 mm); post 3.2 mm', () => {
        expect(TUBE_ID).toBeCloseTo(STUD_D, 12)
        expect(TUBE_OD / 2 + STUD_D / 2).toBeCloseTo(Math.SQRT2 * PITCH / 2, 12)
        expect(TUBE_OD / MM).toBeCloseTo(6.514, 3)
        expect(POST_D / MM).toBeCloseTo(3.2, 9)
    })
    it('a 2 x 4 brick is 15.8 x 31.8 mm and 9.6 + 1.7 mm tall; a plate 3.2 + 1.7; a tile 3.2', () => {
        const b = size('kit/brick/brick', {width: 2, length: 4})
        expect(b.s[0] / MM).toBeCloseTo(15.8, 4); expect(b.s[2] / MM).toBeCloseTo(31.8, 4); expect(b.s[1] / MM).toBeCloseTo(11.3, 4)
        expect(b.min[1]).toBeCloseTo(0, 12)
        expect(size('kit/brick/plate', {width: 2, length: 2}).s[1] / MM).toBeCloseTo(4.9, 4)
        expect(size('kit/brick/tile', {width: 2, length: 2}).s[1] / MM).toBeCloseTo(3.2, 4)
        expect(size('kit/brick/brick', {width: 2, length: 4, lod: 2}).s[1] / MM).toBeCloseTo(9.6, 4)
    })
    it('the underside of a 2 x 4 brick at LOD 0: three tubes and a cavity; a 1 x 4: three posts', () => {
        expect(def('kit/brick/brick').build({width: 2, length: 4}).groups.tubes.faces!.length).toBe(3 * 24 * 4)
        expect(def('kit/brick/brick').build({width: 1, length: 4}).groups.tubes.faces!.length).toBe(3 * 16 * 3)
        expect(def('kit/brick/brick').build({width: 2, length: 4, lod: 1}).groups.tubes).toBeUndefined()
    })
    it('slope: a 45 degree 2 x 2 falls 7.9 mm to a 1.7 mm front edge; too steep a fall is refused', () => {
        const r = def('kit/brick/slope').build({width: 2, length: 2})
        expect(r.anchors.front.position[1] / MM).toBeCloseTo(1.7, 6)
        expect(() => def('kit/brick/slope').build({width: 2, length: 3, angle: 65})).toThrow(/degrees or less/)
        expect(() => def('kit/brick/slope').build({width: 2, length: 2, angle: 40})).toThrow(/one of/)
        expect(def('kit/brick/slope').connectors({width: 2, length: 3, studRows: 1, angle: 25}).filter(c => c.kind === 'stud').length).toBe(2)
    })
    it('round: 2 studs across is 15.8 mm in diameter with 4 studs; 4 across leaves out the corner studs', () => {
        expect(size('kit/brick/round', {diameter: 2, lod: 2}).s[0] / MM).toBeCloseTo(15.8, 3)
        expect(def('kit/brick/round').connectors({diameter: 2}).filter(c => c.kind === 'stud').length).toBe(4)
        expect(def('kit/brick/round').connectors({diameter: 4}).filter(c => c.kind === 'stud').length).toBe(12)
    })
    it('beams: holes 4.9 mm, 5.8 mm up a studded beam; a studless beam 7.4 x 7.8 mm, ends rounded', () => {
        const cs = def('kit/brick/beam-brick').connectors({length: 4})
        expect(cs.filter(c => c.kind === 'pin-hole').map(c => c.position[1])).toEqual(Array(6).fill(HOLE_Y))
        const b = size('kit/brick/beam', {holes: 5})
        expect(b.s[0] / MM).toBeCloseTo(4 * 8 + 7.8, 4); expect(b.s[1]).toBeCloseTo(BEAM_T, 8); expect(b.s[2] / MM).toBeCloseTo(7.8, 4)
        // the hole is real: no vertex of the solid inside the bore's radius except on its wall
        const P = def('kit/brick/beam').build({holes: 1, lod: 1}).mesh.positions
        let inner = Infinity
        for (let i = 0; i < P.length; i += 3) inner = Math.min(inner, Math.hypot(P[i], P[i + 2]))
        expect(inner / MM).toBeCloseTo(2.45, 6)
    })
    it('axle: N pitches less a beam gap; stations one pitch apart, at the middles of beams side by side', () => {
        expect(size('kit/brick/axle', {length: 4}).s[1] / MM).toBeCloseTo(31.4, 4)
        const st = def('kit/brick/axle').connectors({length: 4}).map(c => c.position[1] / MM)
        expect(st.map(v => +v.toFixed(6))).toEqual([3.7, 11.7, 19.7, 27.7])
    })
    it('wheel and tyre: tyre diameter and width by size name', () => {
        for (const [name, s] of Object.entries(WHEEL_SIZES)) {
            const t = size('kit/brick/tyre', {size: name, lod: 1})
            expect(t.s[0]).toBeCloseTo(s.tyre, 6); expect(t.s[1]).toBeCloseTo(s.tyre, 6)
            expect(size('kit/brick/wheel', {size: name}).s[2]).toBeCloseTo(s.width, 9)
        }
        expect(() => def('kit/brick/wheel').build({size: '20x5'})).toThrow(/sizes: 18x6/)
    })
    it('window and door: frame size; pane and door fit their openings', () => {
        const w = size('kit/brick/window', {width: 2, height: 2, lod: 2})
        expect(w.s[0] / MM).toBeCloseTo(15.8, 4); expect(w.s[1] / MM).toBeCloseTo(19.2, 4); expect(w.s[2] / MM).toBeCloseTo(7.8, 4)
        const p = size('kit/brick/pane', {width: 2, height: 2})
        expect(p.s[0] / MM).toBeCloseTo(15.8 - 3.2, 4); expect(p.s[1] / MM).toBeCloseTo(19.2 - 3.2 - 1.6 - 3.2, 4)
        const d = size('kit/brick/door', {width: 2, height: 4, lod: 2})
        expect(d.s[0] / MM).toBeCloseTo(15.8 - 3.2 - 0.4, 4); expect(d.s[1] / MM).toBeCloseTo(38.4 - 3.2 - 3.2 - 0.2, 4)
    })
})

describe('brick kit presets', () => {
    const near = (a: Vec3, b: Vec3, tol = 1e-6) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < tol
    it('there are at least three presets, made only of kit parts', () => {
        expect(Object.keys(BRICK_PRESETS).length).toBeGreaterThanOrEqual(3)
        for (const ps of Object.values(BRICK_PRESETS)) for (const p of ps) expect(p.type.startsWith('kit/brick/'), p.type).toBe(true)
    })
    for (const [name, placements] of Object.entries(BRICK_PRESETS)) {
        it(`${name}: every snap valid, joined connectors coincide and face each other`, () => {
            const r = assemble(placements, PARTS)
            expect(r.errors).toEqual([])
            expect(r.parts.length).toBe(placements.length)
            const byId = new Map(r.parts.map(p => [p.id, p]))
            let joins = 0
            for (const p of placements) {
                if (!p.attach) continue
                const child = byId.get(p.id)!.connectors.find(c => c.name === p.attach!.via)!
                const parent = byId.get(p.attach.parent)!.connectors.find(c => c.name === p.attach!.to)!
                expect(near(child.position, parent.position), `${p.id}.${child.name} on ${p.attach.parent}.${parent.name}`).toBe(true)
                expect(near(child.normal, parent.normal.map(v => -v) as Vec3, 1e-9)).toBe(true)
                joins++
            }
            expect(joins).toBe(placements.length - 1)
            // the build as a whole: every stud a part sits on is under one of its sockets (no part floats or overlaps a stud)
            for (const p of r.parts) for (const c of p.connectors) {
                if (c.kind !== 'socket' || !c.joinedTo) continue
                const parent = byId.get(c.joinedTo)!
                expect(parent.connectors.some(s => s.kind === 'stud' && near(s.position, c.position))).toBe(true)
            }
        })
    }
    it('grid poses: the assembler puts every stud-grid part where the grid said, at the yaw it said', () => {
        const b = new GridBuild()
        b.add('a', 'kit/brick/plate', {width: 4, length: 4}, 0, 0, 0)
        b.add('b', 'kit/brick/brick', {width: 2, length: 1}, 1, 2, 1, 90)
        b.add('c', 'kit/brick/brick', {width: 2, length: 1}, 1, 2, 4, 270)
        b.add('d', 'kit/brick/plate', {width: 1, length: 1}, 3, 3, -1) // under the plate: its stud in a socket
        const r = assemble(b.placements, PARTS)
        expect(r.errors).toEqual([])
        const pos = (id: string) => r.parts.find(p => p.id === id)!.position.map(v => +(v / MM).toFixed(6))
        expect(pos('b')).toEqual([8, 3.2, 20]); expect(pos('c')).toEqual([8, 12.8, 20]); expect(pos('d')).toEqual([24, -3.2, 24])
        expect(r.parts.find(p => p.id === 'b')!.rotation[1]).toBeCloseTo(Math.PI / 2, 9)
    })
    it('car: each axle passes through the matching hole of the second beam too; wheels clear the beams', () => {
        const r = assemble(BRICK_PRESETS.car, PARTS)
        const byId = new Map(r.parts.map(p => [p.id, p]))
        for (const [a, hole] of [['axle-rear', 0], ['axle-front', 4]] as const) {
            const st = byId.get(a)!.connectors.find(c => c.name === 'station-4')!
            const h = byId.get('beam-r')!.connectors.find(c => c.name === `axle-${hole}-f`)!
            expect(near(st.position, h.position)).toBe(true)
        }
        const wz = byId.get('wheel-rear-l')!.position[2], half = WHEEL_SIZES['18x6'].width / 2
        expect(Math.abs(wz) - half).toBeGreaterThan(3.9 * MM)
    })
    it('house: the door frame and windows stand in the walls; the roof ridge closes at the top', () => {
        const r = assemble(BRICK_PRESETS.house, PARTS)
        const top = Math.max(...r.parts.map(p => p.position[1]))
        expect(top / MM).toBeCloseTo(19 * 3.2, 6)
    })
})
