import {describe, expect, it} from 'vitest'
import {PARTS} from '../index'
import {bounds, filletPath, fromMesh, signedVolume} from './geom'
import {ANGLE_EN10056, BUTT_HINGE_A156_7, CHS_EN10219, FLOAT_GLASS_THICKNESS, HEX_BOLT_ISO4017, HEX_NUT_ISO4032, IPE_EN10365, LUMBER_PS20_DRY, METRIC_COARSE, RHS_EN10219, SHS_EN10219, SOCKET_CAP_ISO4762, UPN_EN10365, WASHER_ISO7089} from './standards'

const MM = 0.001

/** Every standard part with parameters that exercise its main options (metres). */
const CASES: [string, Record<string, unknown>][] = [
    ['profile/panel', {width: 1.2, depth: 0.6, thickness: 0.025, cornerRadius: 0.01}],
    ['profile/panel', {width: 0.4, depth: 0.3, thickness: 0.018, edge: 'chamfer', edgeSize: 0.002}],
    ['profile/panel', {width: 0.4, depth: 0.3, thickness: 0.004, edge: 'none'}],
    ['profile/section', {shape: 'round-tube', d: 0.0483, t: 0.0032, length: 1}],
    ['profile/section', {shape: 'round-tube', d: 0.0483, t: 0.0032, length: 1, ends: 'open'}],
    ['profile/section', {shape: 'square-tube', b: 0.04, t: 0.003, length: 0.5, ends: 'open', mitreStart: 45, mitreEnd: 45}],
    ['profile/section', {shape: 'rect-tube', b: 0.06, h: 0.04, t: 0.003, length: 0.5}],
    ['profile/section', {shape: 'flat-bar', b: 0.04, h: 0.005, length: 0.3}],
    ['profile/section', {shape: 'angle', b: 0.05, t: 0.005, length: 0.4}],
    ['profile/section', {shape: 'i-beam', h: 0.16, b: 0.082, tw: 0.005, tf: 0.0074, r: 0.009, length: 2}],
    ['profile/section', {shape: 'channel', h: 0.1, b: 0.05, tw: 0.006, tf: 0.0085, r: 0.0085, length: 1}],
    ['structure/frame', {shape: 'square-tube', b: 0.04, t: 0.003, width: 1.2, height: 0.9}],
    ['structure/frame', {shape: 'flat-bar', b: 0.05, h: 0.02, width: 0.6, height: 0.8, joint: 'butt'}],
    ['structure/post', {shape: 'round-tube', d: 0.1143, t: 0.004, height: 1, cap: 'dome', basePlate: 0.2}],
    ['structure/post', {shape: 'square-tube', b: 0.08, t: 0.004, height: 1.1, cap: 'pyramid'}],
    ['structure/post', {shape: 'round-bar', d: 0.06, height: 0.9, cap: 'ball'}],
    ['structure/rail', {points: [[0, 0.9, 0], [1.5, 0.9, 0], [1.5, 0.9, 1]], d: 0.0424}],
    ['timber/board', {size: '2x4', length: 2.4}],
    ['timber/board', {size: '2x6', length: 1.2, edgeRadius: 0}],
    ['timber/board', {thickness: 0.022, width: 0.145, length: 1.8, ends: 'chamfer'}],
    ['fastener/bolt', {size: 'M8', length: 0.03}],
    ['fastener/bolt', {size: 'M6', length: 0.02, head: 'socket', thread: false}],
    ['fastener/nut', {size: 'M8'}],
    ['fastener/washer', {size: 'M8'}],
    ['fastener/screw-head', {size: 'M5'}],
    ['fastener/screw-head', {size: 'M5', head: 'countersunk', shank: 0.01}],
    ['fastener/rivet', {d: 0.004, length: 0.008}],
    ['hardware/hinge', {size: '4.5x4.5'}],
    ['hardware/hinge', {size: '3.5x3.5', angle: 90}],
    ['hardware/handle', {}],
    ['hardware/handle', {type: 'd', centres: 0.096}],
    ['hardware/handle', {type: 'lever'}],
    ['hardware/knob', {d: 0.03}],
    ['glazing/pane', {width: 0.8, height: 1.2, thickness: 6}],
    ['furniture/leg', {length: 0.72}],
    ['furniture/leg', {shape: 'square-taper', length: 0.45, top: 0.04}],
    ['furniture/leg', {shape: 'turned', length: 0.72, top: 0.06}],
    ['furniture/leg', {shape: 'hairpin', length: 0.71}],
    ['furniture/foot', {}],
    ['furniture/foot', {type: 'levelling', d: 0.04}],
    ['furniture/foot', {type: 'ball'}],
]

function size(id: string, params: Record<string, unknown>) {
    const [min, max] = bounds(PARTS.get(id)!.build(params as never).mesh)
    return {min, max, s: [max[0] - min[0], max[1] - min[1], max[2] - min[2]]}
}

describe('standard parts: closed, outward, deterministic, lighter at higher LOD', () => {
    for (const [id, params] of CASES) {
        it(`${id} ${JSON.stringify(params)}`, () => {
            const def = PARTS.get(id)
            expect(def, id).toBeDefined()
            const a = def!.build(params as never), b = def!.build(params as never)
            expect(a.mesh.validate()).toEqual([])
            const ef = new Int32Array(a.mesh.edgesNum)
            for (const e of a.mesh.cornerEdges) ef[e]++
            expect([...ef].filter(n => n !== 2).length, 'edges not shared by exactly two faces').toBe(0)
            expect(signedVolume(fromMesh(a.mesh))).toBeGreaterThan(0)
            expect(Array.from(a.mesh.positions)).toEqual(Array.from(b.mesh.positions))
            expect(Array.from(a.mesh.positions).every(Number.isFinite)).toBe(true)
            const far = def!.build({...params, lod: 2} as never)
            expect(far.mesh.facesNum).toBeLessThanOrEqual(a.mesh.facesNum)
        })
    }
})

describe('standard parts: sizes', () => {
    it('panel: the box it asks for', () => {
        const {s, min} = size('profile/panel', {width: 1.2, depth: 0.6, thickness: 0.025, cornerRadius: 0.01})
        expect(s[0]).toBeCloseTo(1.2, 6); expect(s[1]).toBeCloseTo(0.025, 6); expect(s[2]).toBeCloseTo(0.6, 6); expect(min[1]).toBeCloseTo(0, 9)
    })
    it('section: length along +y; a 45 degree mitre makes the outer edge one width longer', () => {
        expect(size('profile/section', {shape: 'round-tube', d: 0.0483, t: 0.0032, length: 1}).s[1]).toBeCloseTo(1, 6)
        expect(size('profile/section', {shape: 'square-tube', b: 0.04, t: 0.003, length: 0.5, mitreStart: 45, mitreEnd: 45}).s[1]).toBeCloseTo(0.54, 6)
        const ib = size('profile/section', {shape: 'i-beam', h: 0.16, b: 0.082, tw: 0.005, tf: 0.0074, r: 0.009, length: 2})
        expect(ib.s[0]).toBeCloseTo(0.082, 6); expect(ib.s[2]).toBeCloseTo(0.16, 6)
    })
    it('frame: outer width and height, both joints', () => {
        for (const joint of ['mitre', 'butt']) {
            const {s, min} = size('structure/frame', {shape: 'square-tube', b: 0.04, t: 0.003, width: 1.2, height: 0.9, joint})
            expect(s[0]).toBeCloseTo(1.2, 6); expect(s[1]).toBeCloseTo(0.9, 6); expect(s[2]).toBeCloseTo(0.04, 6); expect(min[1]).toBeCloseTo(0, 9)
        }
    })
    it('board: a 2x4 is its dry dressed size', () => {
        const row = LUMBER_PS20_DRY['2x4']
        const {s} = size('timber/board', {size: '2x4', length: 2.4})
        expect(s[0]).toBeCloseTo(row.width * MM, 6); expect(s[2]).toBeCloseTo(row.thickness * MM, 6); expect(s[1]).toBeCloseTo(2.4, 6)
    })
    it('bolt and nut: across flats and heights from the ISO tables', () => {
        const b = HEX_BOLT_ISO4017.M8, n = HEX_NUT_ISO4032.M8, w = WASHER_ISO7089.M8
        const bolt = size('fastener/bolt', {size: 'M8', length: 0.03, thread: false})
        expect(bolt.max[1]).toBeCloseTo(b.k * MM, 6); expect(bolt.min[1]).toBeCloseTo(-0.03, 6)
        const nut = size('fastener/nut', {size: 'M8'})
        expect(nut.s[1]).toBeCloseTo(n.m * MM, 6)
        expect(Math.min(nut.s[0], nut.s[2])).toBeCloseTo(n.s * MM, 6) // across flats
        const washer = size('fastener/washer', {size: 'M8'})
        expect(washer.s[1]).toBeCloseTo(w.h * MM, 6); expect(washer.s[0]).toBeCloseTo(w.d2 * MM, 4)
    })
    it('hinge: leaf height and open width from the BHMA template size', () => {
        const row = BUTT_HINGE_A156_7.find(r => r.size === '4.5x4.5 std')!
        const {s} = size('hardware/hinge', {size: '4.5x4.5'})
        expect(s[0]).toBeCloseTo(row.width * MM, 3)
        expect(s[1]).toBeGreaterThan(row.height * MM) // the pin heads stand proud of the leaves
    })
    it('rail: a 90 degree bend is a true arc of the bend radius', () => {
        const pts = filletPath([[0, 0, 0], [0, 1, 0], [1, 1, 0]], 0.2, 8)
        // the centre of a 0.2 m bend at the corner (0, 1) is (0.2, 0.8): every arc point is 0.2 from it
        const arc = pts.filter(p => p[0] > 1e-9 && p[1] < 1 - 1e-9 && p[0] < 0.2 + 1e-9 && p[1] > 0.8 - 1e-9)
        expect(arc.length).toBeGreaterThan(3)
        for (const p of arc) expect(Math.hypot(p[0] - 0.2, p[1] - 0.8)).toBeCloseTo(0.2, 9)
        const {max} = size('structure/rail', {points: [[0, 0, 0], [0, 1, 0], [1, 1, 0]], d: 0.04, bendRadius: 0.2})
        expect(max[1]).toBeCloseTo(1.02, 6)
    })
    it('pane: thickness snapped to a float glass thickness', () => {
        expect(size('glazing/pane', {width: 0.8, height: 1.2, thickness: 5.6}).s[2]).toBeCloseTo(0.006, 6)
    })
    it('every named size in every table builds a valid part', () => {
        const build = (id: string, params: Record<string, unknown>) => {
            const r = PARTS.get(id)!.build(params as never)
            expect(r.mesh.validate(), `${id} ${JSON.stringify(params)}`).toEqual([])
        }
        for (const r of CHS_EN10219) build('profile/section', {shape: 'round-tube', size: r.size, length: 0.1, ends: 'open'})
        for (const r of SHS_EN10219) build('profile/section', {shape: 'square-tube', size: r.size, length: 0.1, ends: 'open'})
        for (const r of RHS_EN10219) build('profile/section', {shape: 'rect-tube', size: r.size, length: 0.1})
        for (const r of ANGLE_EN10056) build('profile/section', {shape: 'angle', size: r.size, length: 0.1})
        for (const r of IPE_EN10365) build('profile/section', {shape: 'i-beam', size: r.size, length: 0.1})
        for (const r of UPN_EN10365) build('profile/section', {shape: 'channel', size: r.size, length: 0.1})
        for (const size of Object.keys(LUMBER_PS20_DRY)) build('timber/board', {size, length: 0.3})
        for (const size of Object.keys(METRIC_COARSE)) {
            if (HEX_BOLT_ISO4017[size]) build('fastener/bolt', {size, length: 0.04})
            if (SOCKET_CAP_ISO4762[size]) build('fastener/bolt', {size, length: 0.04, head: 'socket'})
            if (HEX_NUT_ISO4032[size]) build('fastener/nut', {size})
            if (WASHER_ISO7089[size]) build('fastener/washer', {size})
        }
        for (const r of BUTT_HINGE_A156_7) build('hardware/hinge', {size: r.size})
        for (const t of FLOAT_GLASS_THICKNESS) build('glazing/pane', {width: 0.3, height: 0.3, thickness: t})
    })
    it('unknown sizes name the sizes there are', () => {
        expect(() => PARTS.get('fastener/nut')!.build({size: 'M7'} as never)).toThrow(/sizes: .*M8/)
        expect(() => PARTS.get('timber/board')!.build({size: '3x5', length: 1} as never)).toThrow(/sizes: .*2x4/)
    })
})
