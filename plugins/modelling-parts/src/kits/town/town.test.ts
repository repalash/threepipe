import {describe, expect, it} from 'vitest'
import type {PartDefinition, Vec3} from '../../types'
import {bounds, fromMesh, signedVolume} from '../../std/geom'
import {applyPoint, assemble, Connector, KitPartDefinition, mates, PlacedPart} from '../connect'
import {ARCADE, BALCONY, CELL, DOOR, PLINTH, QUARTER, ridgeHeight, ROOF, slope, STAIR, STOREY, TERRACE, WALL, WINDOW} from './dims'
import {TOWN_GRIDS, TOWN_SOLUTIONS} from './presets'
import {gridFromLayers, solveTown} from './solver'
import {TOWN_PARTS, TOWN_PRESETS} from './index'

const PARTS = new Map<string, PartDefinition<any>>(TOWN_PARTS.map(p => [p.id, p]))
const kit = (id: string) => PARTS.get(id) as KitPartDefinition<any>

/** Every town part with parameters that exercise its options. */
const CASES: [string, Record<string, unknown>][] = [
    ['kit/town/wall', {}],
    ['kit/town/wall', {left: 'outer', right: 'open', opening: 'window'}],
    ['kit/town/wall', {left: 'open', right: 'saddle', opening: 'door'}],
    ['kit/town/wall', {left: 'inner', right: 'outer', opening: 'none'}],
    ['kit/town/wall', {height: 1.3, left: 'outer', right: 'open', gapRight: 0.6}],
    ['kit/town/post', {}],
    ['kit/town/post', {height: 1.3}],
    ['kit/town/window', {}],
    ['kit/town/window', {width: 1.0, height: 1.6}],
    ['kit/town/pane', {}],
    ['kit/town/door', {}],
    ['kit/town/plinth', {left: 'outer', right: 'open'}],
    ['kit/town/plinth', {left: 'inner', right: 'saddle', gap: DOOR.width}],
    ['kit/town/roof', {u: 'eave', v: 'eave', uEnd: 'outer', vEnd: 'outer'}],
    ['kit/town/roof', {u: 'eave', v: 'join', uEnd: 'open'}],
    ['kit/town/roof', {u: 'join', v: 'join', diag: true}],
    ['kit/town/roof', {u: 'join', v: 'join'}],
    ['kit/town/roof', {u: 'gable', v: 'eave', uEnd: 'outer', vEnd: 'outer'}],
    ['kit/town/roof', {u: 'eave', v: 'wall', uEnd: 'inner'}],
    ['kit/town/roof', {u: 'eave', v: 'eave', uEnd: 'inner', vEnd: 'inner', uOver: 0}],
    ['kit/town/gable', {hLeft: 0, hRight: slope() * QUARTER}],
    ['kit/town/gable', {hLeft: slope() * QUARTER, hRight: slope() * QUARTER, joinLeft: true, joinRight: true}],
    ['kit/town/terrace', {u: 'parapet', v: 'parapet'}],
    ['kit/town/terrace', {u: 'join', v: 'join', notch: true}],
    ['kit/town/terrace', {u: 'edge', v: 'wall'}],
    ['kit/town/arch', {}],
    ['kit/town/pillar', {}],
    ['kit/town/pillar', {height: STOREY}],
    ['kit/town/soffit', {px: true}],
    ['kit/town/stair', {}],
    ['kit/town/balcony', {}],
    ['kit/town/chimney', {height: 1.4}],
]

const size = (id: string, params: Record<string, unknown>) => {
    const [min, max] = bounds(PARTS.get(id)!.build(params).mesh)
    return {min, max, s: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] as Vec3}
}

describe('town parts: closed, outward, deterministic, lighter at higher LOD', () => {
    it('every part has a case and the ids are kit/town/*', () => {
        for (const p of TOWN_PARTS) {
            expect(p.id.startsWith('kit/town/')).toBe(true)
            expect(CASES.some(c => c[0] === p.id), p.id).toBe(true)
        }
    })
    for (const [id, params] of CASES) {
        it(`${id} ${JSON.stringify(params)}`, () => {
            const def = PARTS.get(id)!
            const a = def.build(params), b = def.build(params)
            expect(a.mesh.validate()).toEqual([])
            const ef = new Int32Array(a.mesh.edgesNum)
            for (const e of a.mesh.cornerEdges) ef[e]++
            expect([...ef].filter(n => n !== 2).length, 'edges not shared by exactly two faces').toBe(0)
            expect(signedVolume(fromMesh(a.mesh))).toBeGreaterThan(0)
            expect(Array.from(a.mesh.positions)).toEqual(Array.from(b.mesh.positions))
            expect(Array.from(a.mesh.positions).every(Number.isFinite)).toBe(true)
            expect(def.build({...params, lod: 2}).mesh.facesNum).toBeLessThanOrEqual(a.mesh.facesNum)
            expect(Object.keys(a.groups).length).toBeGreaterThan(0)
            expect(Object.keys(a.anchors).length).toBeGreaterThan(0)
        })
        it(`${id} ${JSON.stringify(params)}: connectors`, () => {
            const cs = kit(id).connectors(params)
            expect(new Set(cs.map(c => c.name)).size).toBe(cs.length)
            for (const c of cs) {
                expect(Math.hypot(...c.normal)).toBeCloseTo(1, 6)
                expect(Math.hypot(...c.up)).toBeCloseTo(1, 6)
                expect(c.normal[0] * c.up[0] + c.normal[1] * c.up[1] + c.normal[2] * c.up[2]).toBeCloseTo(0, 6)
            }
        })
    }
})

describe('town parts: sizes', () => {
    it('a wall bay is half a cell long, a storey tall and a wall thick; an outer corner gives up a post\'s width', () => {
        expect(QUARTER).toBeCloseTo(CELL / 2, 12)
        const w = size('kit/town/wall', {opening: 'window'})
        expect(w.s[0]).toBeCloseTo(CELL / 2, 6); expect(w.s[1]).toBeCloseTo(STOREY, 6); expect(w.s[2]).toBeCloseTo(WALL, 6)
        expect(size('kit/town/wall', {left: 'outer'}).s[0]).toBeCloseTo(CELL / 2 - WALL, 6)
        const p = size('kit/town/post', {})
        expect(p.s).toEqual([WALL, STOREY, WALL].map(v => expect.closeTo(v, 6)))
    })
    it('window and door openings are their real sizes, and the frame and leaf fill them', () => {
        const win = size('kit/town/window', {})
        expect(win.s[0]).toBeCloseTo(WINDOW.width, 6); expect(win.s[1]).toBeCloseTo(WINDOW.height, 6)
        const door = size('kit/town/door', {lod: 2})
        expect(door.s[0]).toBeCloseTo(DOOR.width, 6); expect(door.s[1]).toBeCloseTo(DOOR.height, 6)
        // 36 in leaf for 32 in clear; 78 in clear height under the head (IRC R311.2)
        expect(DOOR.width).toBeGreaterThanOrEqual(0.914); expect(DOOR.height).toBeGreaterThanOrEqual(1.981)
        // the wall's hole is the opening: a door wall has less volume than a plain one by the door's area times the wall
        const plain = signedVolume(fromMesh(PARTS.get('kit/town/wall')!.build({}).mesh))
        const withDoor = signedVolume(fromMesh(PARTS.get('kit/town/wall')!.build({opening: 'door'}).mesh))
        expect(plain - withDoor).toBeCloseTo(DOOR.width * DOOR.height * WALL, 6)
    })
    it('stair: 16 risers of 200 mm and goings of 225 mm, within a private stair (rise <= 220, going >= 220, pitch <= 42, 2R+G 550-700)', () => {
        const r = (STOREY + TERRACE.thickness) / STAIR.risers, g = CELL / STAIR.risers
        expect(r).toBeLessThanOrEqual(0.22); expect(g).toBeGreaterThanOrEqual(0.22)
        expect(Math.atan(r / g) * 180 / Math.PI).toBeLessThanOrEqual(42)
        expect(2 * r + g).toBeGreaterThanOrEqual(0.55); expect(2 * r + g).toBeLessThanOrEqual(0.7)
        const s = size('kit/town/stair', {})
        expect(s.s[2]).toBeCloseTo(CELL, 6); expect(s.s[1]).toBeCloseTo(STOREY + TERRACE.thickness, 6); expect(s.s[0]).toBeCloseTo(STAIR.width, 6)
    })
    it('roof: a hip corner rises at the pitch to the ridge plateau, and its eave drops below the wall top by the overhang', () => {
        const corner = size('kit/town/roof', {u: 'eave', v: 'eave', uEnd: 'outer', vEnd: 'outer'})
        expect(corner.max[1]).toBeCloseTo(ridgeHeight(), 6)
        expect(corner.min[1]).toBeCloseTo(-slope() * ROOF.eave, 6)
        expect(corner.max[0]).toBeCloseTo(QUARTER + ROOF.eave, 6)
        expect(ridgeHeight()).toBeLessThan(STOREY) // a roof fits in the empty cell above its storey
    })
    it('guards: parapets and balconies are 1.1 m above the walking surface', () => {
        const parapet = TERRACE.thickness + TERRACE.guard
        expect(parapet - TERRACE.thickness).toBeCloseTo(1.1, 6)
        expect(size('kit/town/balcony', {}).s[1] - BALCONY.slab).toBeCloseTo(1.1, 6)
    })
    it('arcade: the arch springs from the pillars and its crown stays under the soffit', () => {
        const a = size('kit/town/arch', {})
        expect(a.s[0]).toBeCloseTo(CELL - 2 * ARCADE.pillar, 6)
        expect(a.max[1]).toBeCloseTo(STOREY - ARCADE.soffit, 6)
        expect(ARCADE.spring + CELL / 2 - ARCADE.pillar).toBeLessThan(STOREY - ARCADE.soffit)
    })
    it('plinth: projects in front of the wall and mitres round an outer corner', () => {
        const p = size('kit/town/plinth', {left: 'outer', right: 'open'})
        expect(p.s[2]).toBeCloseTo(PLINTH.projection, 6); expect(p.min[0]).toBeCloseTo(-QUARTER / 2 - PLINTH.projection, 6)
    })
})

// ---- solved towns

interface WorldPart {placed: PlacedPart, tris: Vec3[][], faces: {pts: Vec3[], n: Vec3}[], min: Vec3, max: Vec3}

function worldParts(name: string, placements = TOWN_PRESETS[name]): {parts: WorldPart[], errors: string[], placedMap: Map<string, PlacedPart>} {
    const r = assemble(placements, PARTS)
    const parts = r.parts.map(placed => {
        const s = fromMesh(PARTS.get(placed.type)!.build(placed.params).mesh)
        const P = (i: number): Vec3 => applyPoint(placed.world, [s.positions[3 * i], s.positions[3 * i + 1], s.positions[3 * i + 2]])
        const faces = s.faces.map(f => {
            const pts = f.map(P)
            // Newell normal
            const n: Vec3 = [0, 0, 0]
            for (let i = 0; i < pts.length; i++) {
                const a = pts[i], b = pts[(i + 1) % pts.length]
                n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1])
            }
            const l = Math.hypot(...n)
            return {pts, n: [n[0] / l, n[1] / l, n[2] / l] as Vec3}
        })
        const tris: Vec3[][] = []
        for (const f of faces) for (let k = 1; k < f.pts.length - 1; k++) tris.push([f.pts[0], f.pts[k], f.pts[k + 1]])
        const min: Vec3 = [Infinity, Infinity, Infinity], max: Vec3 = [-Infinity, -Infinity, -Infinity]
        for (const f of faces) for (const p of f.pts) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], p[k]); max[k] = Math.max(max[k], p[k]) }
        return {placed, tris, faces, min, max}
    })
    return {parts, errors: r.errors, placedMap: new Map(r.parts.map(p => [p.id, p]))}
}

const DIR: Vec3 = (() => { const d: Vec3 = [0.5377, 0.7313, 0.4193]; const l = Math.hypot(...d); return [d[0] / l, d[1] / l, d[2] / l] })()
/** Point inside a closed mesh: odd number of crossings along a fixed, generic ray. */
function inside(p: Vec3, w: WorldPart): boolean {
    let n = 0
    for (const [a, b, c] of w.tris) {
        const e1: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2: Vec3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
        const h: Vec3 = [DIR[1] * e2[2] - DIR[2] * e2[1], DIR[2] * e2[0] - DIR[0] * e2[2], DIR[0] * e2[1] - DIR[1] * e2[0]]
        const det = e1[0] * h[0] + e1[1] * h[1] + e1[2] * h[2]
        if (Math.abs(det) < 1e-14) continue
        const s: Vec3 = [p[0] - a[0], p[1] - a[1], p[2] - a[2]]
        const u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / det
        if (u < 0 || u > 1) continue
        const q: Vec3 = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]]
        const v = (DIR[0] * q[0] + DIR[1] * q[1] + DIR[2] * q[2]) / det
        if (v < 0 || u + v > 1) continue
        if ((e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det > 0) n++
    }
    return n % 2 === 1
}

/** Faces of a part lying in the plane through `p` with outward normal `n`. */
function facesOn(w: WorldPart, p: Vec3, n: Vec3) {
    return w.faces.filter(f => f.n[0] * n[0] + f.n[1] * n[1] + f.n[2] * n[2] > 1 - 1e-9 &&
        f.pts.every(q => Math.abs((q[0] - p[0]) * n[0] + (q[1] - p[1]) * n[1] + (q[2] - p[2]) * n[2]) < 1e-6))
}

function polyArea(pts: Vec3[], n: Vec3) {
    const s: Vec3 = [0, 0, 0]
    for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length]
        s[0] += a[1] * b[2] - a[2] * b[1]; s[1] += a[2] * b[0] - a[0] * b[2]; s[2] += a[0] * b[1] - a[1] * b[0]
    }
    return Math.abs(s[0] * n[0] + s[1] * n[1] + s[2] * n[2]) / 2
}

/** Point in a planar convex polygon (the point already lies in its plane). */
function inPoly(p: Vec3, pts: Vec3[], n: Vec3) {
    let sign = 0
    for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length]
        const e: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], d: Vec3 = [p[0] - a[0], p[1] - a[1], p[2] - a[2]]
        const c = (e[1] * d[2] - e[2] * d[1]) * n[0] + (e[2] * d[0] - e[0] * d[2]) * n[1] + (e[0] * d[1] - e[1] * d[0]) * n[2]
        if (Math.abs(c) < 1e-9) continue
        const s = Math.sign(c)
        if (sign && s !== sign) return false
        sign = s
    }
    return true
}

const centroid = (pts: Vec3[]): Vec3 => pts.reduce((s, p) => [s[0] + p[0] / pts.length, s[1] + p[1] / pts.length, s[2] + p[2] / pts.length], [0, 0, 0] as Vec3)
const close = (a: Vec3, b: Vec3, e = 1e-6) => Math.abs(a[0] - b[0]) < e && Math.abs(a[1] - b[1]) < e && Math.abs(a[2] - b[2]) < e


/** Every `j-` connector's twin: coincident, facing it, mating; and the faces on that plane cover each other. */
function twinProblems(parts: WorldPart[]) {
    const all: {w: WorldPart, c: Connector}[] = []
    for (const w of parts) for (const c of w.placed.connectors) all.push({w, c})
    const grid = new Map<string, {w: WorldPart, c: Connector}[]>()
    const k = (p: Vec3) => p.map(v => Math.round(v * 1e4)).join(',')
    for (const a of all) { const key = k(a.c.position); grid.set(key, [...(grid.get(key) ?? []), a]) }
    const problems: string[] = []
    let checked = 0
    for (const a of all) {
        if (!a.c.name.startsWith('j-')) continue
        const twin = (grid.get(k(a.c.position)) ?? []).find(b => b.w !== a.w && close(a.c.position, b.c.position) &&
            a.c.normal[0] * b.c.normal[0] + a.c.normal[1] * b.c.normal[1] + a.c.normal[2] * b.c.normal[2] < -1 + 1e-9 && !mates(a.c, b.c))
        if (!twin) { problems.push(`${a.w.placed.id}.${a.c.name}: no twin`); continue }
        const fa = facesOn(a.w, a.c.position, a.c.normal), fb = facesOn(twin.w, a.c.position, twin.c.normal)
        const area = (fs: typeof fa) => fs.reduce((s, f) => s + polyArea(f.pts, f.n), 0)
        if (!fa.length || Math.abs(area(fa) - area(fb)) > 1e-6) { problems.push(`${a.w.placed.id}.${a.c.name}: face area ${area(fa)} vs ${twin.w.placed.id} ${area(fb)}`); continue }
        for (const f of fa) if (!fb.some(g => inPoly(centroid(f.pts), g.pts, g.n))) problems.push(`${a.w.placed.id}.${a.c.name}: face not covered by ${twin.w.placed.id}`)
        checked++
    }
    return {problems, checked}
}

/** Points just inside every face of every part that lie inside another part. */
function overlapProblems(parts: WorldPart[]) {
    // points just inside every face of every part must not be inside any other part
    const cell = 2
    const hashGrid = new Map<string, WorldPart[]>()
    for (const w of parts) for (let x = Math.floor(w.min[0] / cell); x <= Math.floor(w.max[0] / cell); x++)
        for (let y = Math.floor(w.min[1] / cell); y <= Math.floor(w.max[1] / cell); y++)
            for (let z = Math.floor(w.min[2] / cell); z <= Math.floor(w.max[2] / cell); z++) {
                const key = `${x},${y},${z}`; hashGrid.set(key, [...(hashGrid.get(key) ?? []), w])
            }
    const problems: string[] = []
    for (const w of parts) {
        for (const f of w.faces) {
            const c = centroid(f.pts), p: Vec3 = [c[0] - f.n[0] * 2e-4, c[1] - f.n[1] * 2e-4, c[2] - f.n[2] * 2e-4]
            for (const o of hashGrid.get(`${Math.floor(p[0] / cell)},${Math.floor(p[1] / cell)},${Math.floor(p[2] / cell)}`) ?? []) {
                if (o === w || p.some((v, i) => v < o.min[i] - 1e-9 || v > o.max[i] + 1e-9)) continue
                if (inside(p, o)) { problems.push(`${w.placed.id} inside ${o.placed.id} at ${p.map(v => v.toFixed(3))}`); break }
            }
            if (problems.length > 20) break
        }
    }
    return problems
}

describe('town presets', () => {
    for (const name of Object.keys(TOWN_GRIDS)) {
        const {parts, errors, placedMap} = worldParts(name)

        it(`${name}: assembles without errors, deterministic`, () => {
            expect(errors).toEqual([])
            expect(parts.length).toBeGreaterThan(50)
            const again = solveTown(TOWN_GRIDS[name].grid, TOWN_GRIDS[name].seed)
            expect(again.placements).toEqual(TOWN_SOLUTIONS[name].placements)
            for (const p of TOWN_PRESETS[name]) expect(TOWN_SOLUTIONS[name].materials[p.id], p.id).toBeDefined()
        })

        it(`${name}: attached parts sit on their connectors (positions within 1e-6, normals opposite)`, () => {
            let joined = 0
            for (const p of TOWN_PRESETS[name]) {
                if (!p.attach) continue
                const child = placedMap.get(p.id)!, parent = placedMap.get(p.attach.parent)!
                const cc = child.connectors.find(c => c.name === p.attach!.via)!, pc = parent.connectors.find(c => c.name === p.attach!.to)!
                expect(close(cc.position, pc.position), `${p.id}`).toBe(true)
                expect(cc.normal[0] * pc.normal[0] + cc.normal[1] * pc.normal[1] + cc.normal[2] * pc.normal[2]).toBeCloseTo(-1, 6)
                expect(pc.joinedTo).toBe(p.id)
                joined++
            }
            expect(joined).toBeGreaterThan(10)
        })

        it(`${name}: neighbouring modules share faces exactly (every j- connector meets its twin; the faces there coincide)`, () => {
            const {problems, checked} = twinProblems(parts)
            expect(problems.slice(0, 20)).toEqual([])
            expect(checked).toBeGreaterThan(50)
        })

        it(`${name}: no two modules overlap`, () => {
            const problems = overlapProblems(parts)
            expect(problems.slice(0, 20)).toEqual([])
        })

        it(`${name}: every building cell is closed in by walls or neighbours, and every top by a roof`, () => {
            const g = TOWN_GRIDS[name].grid
            const ids = new Set(TOWN_PRESETS[name].map(p => p.id))
            for (let y = 0; y < g.length; y++) for (let z = 0; z < g[0].length; z++) for (let x = 0; x < g[0][0].length; x++) {
                if (!g[y][z][x]) continue
                const above = g[y + 1]?.[z]?.[x]
                if (!above) expect([...ids].some(i => i.startsWith(`roof.${x}.${y}.${z}.`) || i.startsWith(`terrace.${x}.${y}.${z}.`)), `${x},${y},${z} roof`).toBe(true)
                for (const [dx, dz, n] of [[1, 0, 'px'], [-1, 0, 'nx'], [0, 1, 'pz'], [0, -1, 'nz']] as const) {
                    if (g[y][z + dz]?.[x + dx]) continue
                    expect(ids.has(`wall.${x}.${y}.${z}.${n}l`) && ids.has(`wall.${x}.${y}.${z}.${n}r`), `${x},${y},${z} ${n}`).toBe(true)
                }
            }
        })
    }

    it('the checks catch a bay moved 0.1 m along its wall: it overlaps its neighbour and leaves its twin', () => {
        const moved = TOWN_PRESETS['tower-arches'].map(p => p.id === 'wall.2.3.2.pxl' ? {...p, position: [p.position![0], p.position![1], p.position![2] + 0.1] as Vec3} : p)
        const {parts} = worldParts('tower-arches', moved)
        expect(overlapProblems(parts).some(e => e.includes('wall.2.3.2.px'))).toBe(true)
        expect(twinProblems(parts).problems.some(e => e.includes('wall.2.3.2.px'))).toBe(true)
    })

    it('the presets show what the kit has: arcades, stairs, terraces, gable and hip roofs, balconies, chimneys', () => {
        const types = (n: string) => new Set(TOWN_PRESETS[n].map(p => p.type))
        const all = new Set(Object.keys(TOWN_PRESETS).flatMap(n => [...types(n)]))
        for (const p of TOWN_PARTS) expect(all.has(p.id), p.id).toBe(true)
        expect(types('tower-arches').has('kit/town/arch')).toBe(true)
        expect(types('tower-arches').has('kit/town/stair')).toBe(true)
        const styles = new Set(Object.values(TOWN_SOLUTIONS).flatMap(s => s.roofs.map(r => r.style)))
        expect([...styles].sort()).toEqual(['flat', 'gable', 'hip'])
    })

    it('one cell toggled changes only the storey modules next to it (roofs, doors and chimneys follow their roof area and block)', () => {
        const base = gridFromLayers([['.....', '.###.', '.###.', '.....'], ['.....', '.###.', '.#...', '.....']])
        const more = gridFromLayers([['.....', '.###.', '.###.', '.....'], ['.....', '.###.', '.##..', '.....']])
        const a = new Map(solveTown(base, 5).placements.map(p => [p.id, JSON.stringify(p)]))
        const b = new Map(solveTown(more, 5).placements.map(p => [p.id, JSON.stringify(p)]))
        const changed = [...new Set([...a.keys(), ...b.keys()])].filter(id => a.get(id) !== b.get(id))
        // the cell toggled is (2, 1, 2): every module that changed is in or next to it
        for (const id of changed) {
            if (!/^(wall|post|plinth|window|pane)\./.test(id)) continue
            const [, x, y, z] = id.split('.').map(Number)
            expect(Math.abs(x - 2) <= 1 && Math.abs(z - 2) <= 1 && y >= 0 && y <= 2, id).toBe(true)
        }
    })
})
