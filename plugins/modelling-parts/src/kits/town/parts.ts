/**
 * The town kit's modules (kit/town/*): one storey of a house cut into quarter tiles. A wall bay (`wall`) is one half
 * of a cell face; corner posts fill the corner columns; roofs come as one slab per quarter of a cell; openings,
 * plinths, gables, arcades, stairs, balconies and chimneys complete the set. The solver (`solver.ts`) picks and
 * places them from an occupancy grid; any of them can also be placed by hand.
 *
 * Frames (part space, metres, y up):
 * - Bays (`wall`, `plinth`, `gable`, `arch`, `balcony`): the cell face is the plane z = 0, the outside is +z, the wall
 *   is z in [-WALL, 0]; a bay runs along x, centred on the origin, its floor at y = 0.
 * - Quarters (`roof`, `terrace`): the origin is the cell's centre on top of its walls; the quarter is u = x in [0, Q],
 *   v = z in [0, Q], its own faces at u = Q and v = Q.
 * - Posts and pillars: centred on the origin, standing up +y.
 *
 * Connector kinds (all mate with themselves): `town-wall` (bay ends), `town-post` (a bay end against a corner post),
 * `town-plinth`, `town-gable`, `town-roof`, `town-terrace`, `town-soffit` (neighbouring tiles' shared faces),
 * `town-sill` (an opening's sill to the window or door in it), `town-glazing` (a window frame to its glass),
 * `town-balcony` (a door bay to its balcony), `town-pillar`, `town-walk`, `town-roof-top` (informational).
 * Connectors named `j-*` are faces a neighbouring module must share exactly in a solved town.
 */

import type {Vec3} from '../../types'
import type {Connector, KitPartDefinition} from '../connect'
import {pick, Pt, Shell} from '../../std/geom'
import {anchor, bool, num, result, schema, str} from '../../std/schema'
import {box, ELEV, gridCells, PLAN, prism, SIDE, uniqSorted} from './prism'
import {ARCADE, BALCONY, CELL, CHIMNEY, DOOR, FRAME, GLASS, PLINTH, QUARTER as Q, ROOF, slope, STAIR, STOREY, TERRACE, WALL, WINDOW} from './dims'

/** How a bay ends at a cell corner: the wall runs on (`open`), turns an outer corner (`outer`), meets an inner corner
 * (`inner`), touches a diagonal neighbour's corner (`saddle`), or just stops (`end`). */
export type EndType = 'open' | 'outer' | 'inner' | 'saddle' | 'end'
const END_TYPES: EndType[] = ['open', 'outer', 'inner', 'saddle', 'end']

const f = (v: number) => (Math.round(v * 1000) / 1000).toFixed(3)
const conn = (name: string, position: Vec3, normal: Vec3, up: Vec3, kind: string, size: string, rollStep?: number): Connector =>
    ({name, position, normal, up, kind, size, ...(rollStep ? {rollStep} : {})})

/** Where a bay's ends are, after corner posts take their column. */
function bayEnds(left: EndType = 'open', right: EndType = 'open', half = Q / 2) {
    const trim = (e: EndType) => e === 'outer' || e === 'saddle' ? WALL : 0
    return {x0: -half + trim(left), x1: half - trim(right)}
}

/** End connectors of a bay of height `h` and depth `depth` (into the wall, -z) or `out` (out of it, +z). */
function bayEndConnectors(left: EndType, right: EndType, h: number, kind: string, z: number, x0: number, x1: number, post = true): Connector[] {
    const out: Connector[] = []
    for (const [name, e, x, nx] of [['left', left, x0, -1], ['right', right, x1, 1]] as const) {
        if (e === 'open') out.push(conn(`j-${name}`, [x, h / 2, z], [nx, 0, 0], [0, 1, 0], kind, f(h)))
        else if (post && e !== 'end') out.push(conn(`j-${name}`, [x, h / 2, z], [nx, 0, 0], [0, 1, 0], 'town-post', f(h)))
    }
    return out
}

// ---- wall bay

export interface WallParams {
    height?: number
    left?: EndType
    right?: EndType
    opening?: 'none' | 'window' | 'door'
    /** A low gap at the left or right end (a parapet opening for a stair): its length and height. */
    gapLeft?: number
    gapRight?: number
    gapHeight?: number
    lod?: number
}

function opening(p: WallParams): {w: number, y0: number, y1: number} | null {
    if (p.opening === 'window') return {w: WINDOW.width, y0: WINDOW.sill, y1: WINDOW.sill + WINDOW.height}
    if (p.opening === 'door') return {w: DOOR.width, y0: 0, y1: DOOR.height}
    return null
}

export const wall: KitPartDefinition<WallParams> = {
    id: 'kit/town/wall',
    title: 'Town wall bay (half a cell face) with a window or door',
    tags: ['town', 'wall', 'bay', 'facade', 'window opening', 'door opening', 'parapet'],
    params: schema({
        height: num(`Height, metres. Default one storey, ${STOREY} m; a parapet is ${f(TERRACE.thickness + TERRACE.guard)} m.`),
        left: str('Left end (-x): open (the wall runs on), outer (a corner post takes the last 0.3 m), inner, saddle, end.', END_TYPES),
        right: str('Right end (+x), as left.', END_TYPES),
        opening: str(`none, window (${WINDOW.width} x ${WINDOW.height} m, sill ${WINDOW.sill} m) or door (${DOOR.width} x ${DOOR.height} m), centred.`, ['none', 'window', 'door']),
        gapLeft: num('Length of a low gap at the left end, metres. Default 0.'),
        gapRight: num('Length of a low gap at the right end, metres. Default 0.'),
        gapHeight: num('Height of the wall in the gaps, metres. Default the terrace slab, 0.2 m.'),
    }),
    build(p) {
        const h = p.height ?? STOREY
        const {x0, x1} = bayEnds(p.left, p.right)
        const o = opening(p)
        const gh = p.gapHeight ?? TERRACE.thickness
        const gl = x0 + (p.gapLeft ?? 0), gr = x1 - (p.gapRight ?? 0)
        const xs = uniqSorted([x0, x1, ...(o ? [-o.w / 2, o.w / 2] : []), gl, gr])
        const ys = uniqSorted([0, h, ...(o ? [o.y0, Math.min(o.y1, h)] : []), ...(gl > x0 || gr < x1 ? [gh] : [])])
        const cells = gridCells(xs, ys, (i, j) => {
            const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2
            if (o && Math.abs(cx) < o.w / 2 && cy > o.y0 && cy < o.y1) return false
            if ((cx < gl || cx > gr) && cy > gh) return false
            return true
        })
        const shell = prism(cells, ELEV, () => -WALL, () => 0, 'wall')
        const anchors: Record<string, {position: Vec3, normal: Vec3}> = {top: anchor([0, h, -WALL / 2], [0, 1, 0]), face: anchor([0, h / 2, 0], [0, 0, 1])}
        if (o) anchors.opening = anchor([0, o.y0, -WALL / 2], [0, 1, 0])
        return result([shell], anchors, 20)
    },
    connectors(p) {
        const h = p.height ?? STOREY
        const {x0, x1} = bayEnds(p.left, p.right)
        const out = bayEndConnectors(p.left ?? 'open', p.right ?? 'open', h, 'town-wall', -WALL / 2, x0, x1)
        const o = opening(p)
        if (o) out.push(conn('sill', [0, o.y0, -WALL / 2], [0, 1, 0], [0, 0, 1], 'town-sill', p.opening!))
        if (p.opening === 'door') out.push(conn('balcony', [0, 0, 0], [0, 0, 1], [0, 1, 0], 'town-balcony', f(BALCONY.width)))
        return out
    },
}

// ---- corner post

export interface PostParams {height?: number, lod?: number}

export const post: KitPartDefinition<PostParams> = {
    id: 'kit/town/post',
    title: 'Town corner post (quoin), filling the corner column where two wall bays meet',
    tags: ['town', 'corner', 'quoin', 'post', 'outer corner', 'inner corner'],
    params: schema({height: num(`Height, metres. Default one storey, ${STOREY} m.`)}),
    build(p) {
        const h = p.height ?? STOREY
        return result([box([-WALL / 2, 0, -WALL / 2], [WALL / 2, h, WALL / 2], 'post')], {top: anchor([0, h, 0], [0, 1, 0]), base: anchor([0, 0, 0], [0, -1, 0])}, 20)
    },
    connectors(p) {
        const h = p.height ?? STOREY, s = WALL / 2
        return ([[1, 0, 'px'], [-1, 0, 'nx'], [0, 1, 'pz'], [0, -1, 'nz']] as const).map(([x, z, n]) =>
            conn(`face-${n}`, [x * s, h / 2, z * s], [x, 0, z], [0, 1, 0], 'town-post', f(h)))
    },
}

// ---- window frame and its glass

export interface WindowParams {width?: number, height?: number, lod?: number}

/** Breaks of a window: outer frame, the cross (a mullion and a transom at 62 % height), kept cells are frame. */
function windowGrid(p: WindowParams) {
    const w = p.width ?? WINDOW.width, h = p.height ?? WINDOW.height, b = FRAME.bar, m = FRAME.mullion
    const cross = (p.lod ?? 0) < 2
    const ty = h * 0.62
    const xs = cross ? [-w / 2, -w / 2 + b, -m / 2, m / 2, w / 2 - b, w / 2] : [-w / 2, -w / 2 + b, w / 2 - b, w / 2]
    const ys = cross ? [0, b, ty - m / 2, ty + m / 2, h - b, h] : [0, b, h - b, h]
    const last = xs.length - 2
    const isFrame = (i: number, j: number) => i === 0 || j === 0 || i === last || j === last || (cross && (i === 2 || j === 2))
    return {w, h, b, xs, ys, isFrame}
}

export const window_: KitPartDefinition<WindowParams> = {
    id: 'kit/town/window',
    title: 'Town window frame with a cross, sized to the wall opening',
    tags: ['town', 'window', 'frame', 'casement', 'mullion', 'transom'],
    params: schema({width: num(`Opening width, metres. Default ${WINDOW.width}.`), height: num(`Opening height, metres. Default ${WINDOW.height}.`)}),
    build(p) {
        const g = windowGrid(p)
        const shell = prism(gridCells(g.xs, g.ys, g.isFrame), ELEV, () => -FRAME.depth / 2, () => FRAME.depth / 2, 'frame')
        return result([shell], {sill: anchor([0, 0, 0], [0, -1, 0]), glazing: anchor([0, g.b, 0], [0, 1, 0])}, 20)
    },
    connectors(p) {
        const g = windowGrid(p)
        return [
            conn('sill', [0, 0, 0], [0, -1, 0], [0, 0, 1], 'town-sill', 'window'),
            conn('glazing', [0, g.b, 0], [0, 1, 0], [0, 0, 1], 'town-glazing', `${f(g.w)}x${f(g.h)}`),
        ]
    },
}

export const pane: KitPartDefinition<WindowParams> = {
    id: 'kit/town/pane',
    title: 'Town window glass: the double-glazed lights of a window frame',
    tags: ['town', 'glass', 'glazing', 'pane', 'window'],
    params: schema({width: num(`Window opening width, metres. Default ${WINDOW.width}.`), height: num(`Window opening height, metres. Default ${WINDOW.height}.`)}),
    build(p) {
        const g = windowGrid(p)
        const shells: Shell[] = []
        for (const c of gridCells(g.xs, g.ys, (i, j) => !g.isFrame(i, j))) {
            const ys = c.map(q => q[1] - g.b)
            const xs = c.map(q => q[0])
            shells.push(box([Math.min(...xs), Math.min(...ys), -GLASS / 2], [Math.max(...xs), Math.max(...ys), GLASS / 2], 'glass'))
        }
        return result(shells, {bottom: anchor([0, 0, 0], [0, -1, 0])}, 10)
    },
    connectors(p) {
        const g = windowGrid(p)
        return [conn('glazing', [0, 0, 0], [0, -1, 0], [0, 0, 1], 'town-glazing', `${f(g.w)}x${f(g.h)}`)]
    },
}

// ---- door leaf

export interface DoorParams {width?: number, height?: number, lod?: number}

export const door: KitPartDefinition<DoorParams> = {
    id: 'kit/town/door',
    title: 'Town door leaf with two raised panels, sized to the wall opening',
    tags: ['town', 'door', 'leaf', 'entrance', 'panelled door'],
    params: schema({width: num(`Opening width, metres. Default ${DOOR.width}.`), height: num(`Opening height, metres. Default ${DOOR.height}.`)}),
    build(p) {
        const w = p.width ?? DOOR.width, h = p.height ?? DOOR.height, t = DOOR.leaf
        const shells = [box([-w / 2, 0, -t / 2], [w / 2, h, t / 2], 'leaf')]
        if ((p.lod ?? 0) < 2) {
            // two raised panels on the outer face, one above the other
            const m = 0.12, mid = h * 0.45
            shells.push(box([-w / 2 + m, m, t / 2], [w / 2 - m, mid - m / 2, t / 2 + 0.015], 'panel'))
            shells.push(box([-w / 2 + m, mid + m / 2, t / 2], [w / 2 - m, h - m, t / 2 + 0.015], 'panel'))
        }
        return result(shells, {sill: anchor([0, 0, 0], [0, -1, 0])}, 20)
    },
    connectors: () => [conn('sill', [0, 0, 0], [0, -1, 0], [0, 0, 1], 'town-sill', 'door')],
}

// ---- plinth

export interface PlinthParams {left?: EndType, right?: EndType, gap?: number, lod?: number}

/** How far the plinth's outer edge runs past (outer), short of (inner, saddle) or to (open, end) the bay's end. */
const mitre = (e: EndType | undefined, d: number) => e === 'outer' ? d : e === 'inner' || e === 'saddle' ? -d : 0

export const plinth: KitPartDefinition<PlinthParams> = {
    id: 'kit/town/plinth',
    title: 'Town ground plinth in front of a wall bay, mitred at corners',
    tags: ['town', 'plinth', 'base course', 'socle', 'skirting'],
    params: schema({
        left: str('Left end, as the wall bay it stands in front of: outer and inner corners are mitred at 45 degrees.', END_TYPES),
        right: str('Right end, as left.', END_TYPES),
        gap: num('Width of a gap in the middle for a door, metres. Default 0.'),
    }),
    build(p) {
        const d = PLINTH.projection, x0 = -Q / 2, x1 = Q / 2
        const xl = x0 - mitre(p.left, d), xr = x1 + mitre(p.right, d)
        const g = p.gap ?? 0
        const cells: Pt[][] = g > 0
            ? [[[x0, 0], [-g / 2, 0], [-g / 2, d], [xl, d]], [[g / 2, 0], [x1, 0], [xr, d], [g / 2, d]]]
            : [[[x0, 0], [x1, 0], [xr, d], [xl, d]]]
        return result([prism(cells, PLAN, () => 0, () => PLINTH.height, 'plinth')], {top: anchor([0, PLINTH.height, d / 2], [0, 1, 0])}, 20)
    },
    connectors(p) {
        return bayEndConnectors(p.left ?? 'open', p.right ?? 'open', PLINTH.height, 'town-plinth', PLINTH.projection / 2, -Q / 2, Q / 2, false)
    },
}

// ---- pitched roof quarter

export type RoofSide = 'eave' | 'gable' | 'join' | 'wall'
export type StripEnd = 'outer' | 'inner' | 'open' | 'end'

export interface RoofParams {
    /** The quarter's own face at u = Q: an eave (the roof slopes down to it), a gable end, a neighbouring roof (join), or a taller neighbour's wall. */
    u?: RoofSide
    v?: RoofSide
    /** The diagonal neighbour is empty: the roof falls towards it in a valley (hip roofs). */
    diag?: boolean
    /** How the overhang strip along the u face ends at v = Q, and the v strip at u = Q. */
    uEnd?: StripEnd
    vEnd?: StripEnd
    /** Overhang beyond the u and v faces, metres (default: eave 0.35, gable verge 0.2, otherwise 0). */
    uOver?: number
    vOver?: number
    pitch?: number
    thickness?: number
    lod?: number
}

function roofShape(p: RoofParams) {
    const u = p.u ?? 'join', v = p.v ?? 'join'
    const over = (s: RoofSide, o?: number) => s === 'eave' ? (o ?? ROOF.eave) : s === 'gable' ? (o ?? ROOF.verge) : 0
    const oU = over(u, p.uOver), oV = over(v, p.vOver)
    const s = slope(p.pitch), tau = p.thickness ?? ROOF.thickness
    /** Height of the slab's underside over the wall tops: the slope times the distance (L-infinity) to the empty cells
     * it falls towards, capped at the half cell; negative over the overhangs. */
    const D = (q: Pt) => {
        const du = Q - q[0], dv = Q - q[1]
        let d = Q
        if (u === 'eave') d = Math.min(d, du)
        if (v === 'eave') d = Math.min(d, dv)
        if (p.diag) d = Math.min(d, Math.max(du, dv))
        return d
    }
    const cells: Pt[][] = [[[0, 0], [Q, 0], [Q, Q]], [[0, 0], [Q, Q], [0, Q]]]
    const uEnd = p.uEnd ?? 'end', vEnd = p.vEnd ?? 'end'
    if (oU > 0) cells.push(uEnd === 'inner' ? [[Q, 0], [Q + oU, 0], [Q + oU, Q - oU], [Q, Q]] : [[Q, 0], [Q + oU, 0], [Q + oU, Q], [Q, Q]])
    if (oV > 0) cells.push(vEnd === 'inner' ? [[0, Q], [Q, Q], [Q - oV, Q + oV], [0, Q + oV]] : [[0, Q], [Q, Q], [Q, Q + oV], [0, Q + oV]])
    if (oU > 0 && oV > 0 && uEnd === 'outer' && vEnd === 'outer') {
        if (u === 'eave' && v === 'eave') {
            if (Math.abs(oU - oV) > 1e-9) throw new Error('roof: a hip corner needs equal overhangs on both sides')
            cells.push([[Q, Q], [Q + oU, Q], [Q + oU, Q + oV]], [[Q, Q], [Q + oU, Q + oV], [Q, Q + oV]])
        } else cells.push([[Q, Q], [Q + oU, Q], [Q + oU, Q + oV], [Q, Q + oV]])
    }
    return {u, v, oU, oV, s, tau, D, cells, uEnd, vEnd}
}

export const roof: KitPartDefinition<RoofParams> = {
    id: 'kit/town/roof',
    title: 'Town pitched roof quarter: slope, hip, valley, gable end or ridge plateau over a quarter cell',
    tags: ['town', 'roof', 'hip roof', 'gable roof', 'roof corner', 'valley', 'eave', 'ridge'],
    params: schema({
        u: str('The face at u = Q (+x): eave, gable, join (a neighbouring roof) or wall (a taller neighbour).', ['eave', 'gable', 'join', 'wall']),
        v: str('The face at v = Q (+z), as u.', ['eave', 'gable', 'join', 'wall']),
        diag: bool('The diagonal neighbour is empty: a valley runs to it (hip roofs). Default false.'),
        uEnd: str('End of the u overhang at v = Q: outer (a corner), inner (mitred), open (runs on), end.', ['outer', 'inner', 'open', 'end']),
        vEnd: str('End of the v overhang at u = Q, as uEnd.', ['outer', 'inner', 'open', 'end']),
        uOver: num('Overhang past the u face, metres. Default eave 0.35, gable verge 0.2.'),
        vOver: num('Overhang past the v face, metres.'),
        pitch: num(`Roof pitch, degrees. Default ${ROOF.pitch}.`),
        thickness: num(`Slab thickness, metres. Default ${ROOF.thickness}.`),
    }),
    build(p) {
        const r = roofShape(p)
        const shell = prism(r.cells, PLAN, q => r.s * r.D(q), q => r.tau + r.s * r.D(q), 'roof')
        return result([shell], {ridge: anchor([0, r.tau + r.s * r.D([0, 0]), 0], [0, 1, 0])}, 20)
    },
    connectors(p) {
        const r = roofShape(p), size = `${f(p.pitch ?? ROOF.pitch)}/${f(r.tau)}`
        const out = [
            conn('j-u0', [0, 0, Q / 2], [-1, 0, 0], [0, 1, 0], 'town-roof', size),
            conn('j-v0', [Q / 2, 0, 0], [0, 0, -1], [0, 1, 0], 'town-roof', size),
        ]
        if (r.u === 'join') out.push(conn('j-u1', [Q, 0, Q / 2], [1, 0, 0], [0, 1, 0], 'town-roof', size))
        if (r.v === 'join') out.push(conn('j-v1', [Q / 2, 0, Q], [0, 0, 1], [0, 1, 0], 'town-roof', size))
        if (r.oU > 0 && r.uEnd === 'open') out.push(conn('j-uend', [Q + r.oU / 2, 0, Q], [0, 0, 1], [0, 1, 0], 'town-roof', size))
        if (r.oV > 0 && r.vEnd === 'open') out.push(conn('j-vend', [Q, 0, Q + r.oV / 2], [1, 0, 0], [0, 1, 0], 'town-roof', size))
        return out
    },
}

// ---- gable infill

export interface GableParams {hLeft?: number, hRight?: number, joinLeft?: boolean, joinRight?: boolean, lod?: number}

export const gable: KitPartDefinition<GableParams> = {
    id: 'kit/town/gable',
    title: 'Town gable infill: the wall between the wall tops and a gable roof, over one bay',
    tags: ['town', 'gable', 'gable end', 'pediment', 'wall'],
    params: schema({
        hLeft: num('Height at the left end (-x) above the wall top, metres.'),
        hRight: num('Height at the right end (+x), metres.'),
        joinLeft: bool('The next bay\'s gable continues past the left end. Default false.'),
        joinRight: bool('The next bay\'s gable continues past the right end. Default false.'),
    }, ['hLeft', 'hRight']),
    build(p) {
        const hl = p.hLeft ?? 0, hr = p.hRight ?? 0
        if (hl <= 0 && hr <= 0) throw new Error('gable: one end must be higher than the wall top')
        const cell: Pt[] = [[-Q / 2, 0], [Q / 2, 0], [Q / 2, hr], [-Q / 2, hl]]
        return result([prism([cell], ELEV, () => -WALL, () => 0, 'gable')], {face: anchor([0, Math.max(hl, hr) / 2, 0], [0, 0, 1])}, 20)
    },
    connectors(p) {
        const out: Connector[] = []
        if (p.joinLeft) out.push(conn('j-left', [-Q / 2, (p.hLeft ?? 0) / 2, -WALL / 2], [-1, 0, 0], [0, 1, 0], 'town-gable', f(p.hLeft ?? 0)))
        if (p.joinRight) out.push(conn('j-right', [Q / 2, (p.hRight ?? 0) / 2, -WALL / 2], [1, 0, 0], [0, 1, 0], 'town-gable', f(p.hRight ?? 0)))
        return out
    },
}

// ---- flat roof quarter

export type TerraceSide = 'parapet' | 'edge' | 'join' | 'wall'

export interface TerraceParams {u?: TerraceSide, v?: TerraceSide, notch?: boolean, thickness?: number, lod?: number}

export const terrace: KitPartDefinition<TerraceParams> = {
    id: 'kit/town/terrace',
    title: 'Town flat roof quarter: a walkable slab inside its parapets',
    tags: ['town', 'flat roof', 'terrace', 'roof slab', 'parapet roof'],
    params: schema({
        u: str('The face at u = Q: parapet (stops 0.3 m short, inside a parapet), edge (to the face), join, wall.', ['parapet', 'edge', 'join', 'wall']),
        v: str('The face at v = Q, as u.', ['parapet', 'edge', 'join', 'wall']),
        notch: bool('Leave the inner-corner column (0.3 x 0.3 m at u = v = Q) to a parapet post. Default false.'),
        thickness: num(`Slab thickness, metres. Default ${TERRACE.thickness}.`),
    }),
    build(p) {
        const t = p.thickness ?? TERRACE.thickness
        const eu = p.u === 'parapet', ev = p.v === 'parapet'
        const xs = [0, Q - WALL, Q], ys = [0, Q - WALL, Q]
        const cells = gridCells(xs, ys, (i, j) => !(eu && i === 1) && !(ev && j === 1) && !(p.notch && i === 1 && j === 1))
        return result([prism(cells, PLAN, () => 0, () => t, 'terrace')], {top: anchor([Q / 2, t, Q / 2], [0, 1, 0])}, 20)
    },
    connectors(p) {
        const t = p.thickness ?? TERRACE.thickness, size = f(t)
        const out = [conn('j-u0', [0, t / 2, Q / 2], [-1, 0, 0], [0, 1, 0], 'town-terrace', size), conn('j-v0', [Q / 2, t / 2, 0], [0, 0, -1], [0, 1, 0], 'town-terrace', size)]
        if (p.u === 'join') out.push(conn('j-u1', [Q, t / 2, Q / 2], [1, 0, 0], [0, 1, 0], 'town-terrace', size))
        if (p.v === 'join') out.push(conn('j-v1', [Q / 2, t / 2, Q], [0, 0, 1], [0, 1, 0], 'town-terrace', size))
        return out
    },
}

// ---- arcade: arch, pillar, soffit

const ARCH_HALF = Q - ARCADE.pillar
const ARCH_TOP = STOREY - ARCADE.soffit

export interface ArchParams {lod?: number}

export const arch: KitPartDefinition<ArchParams> = {
    id: 'kit/town/arch',
    title: 'Town arch: a semicircular arch and its spandrel between two corner pillars, under a cell that sits over an empty one',
    tags: ['town', 'arch', 'arcade', 'spandrel', 'passage', 'bridge'],
    params: schema({}),
    build(p) {
        const n = pick(p.lod, [16, 8, 4])
        const pts: Pt[] = Array.from({length: n + 1}, (_, i) => {
            const a = Math.PI * (1 - i / n)
            return [ARCH_HALF * Math.cos(a), ARCADE.spring + ARCH_HALF * Math.sin(a)] as Pt
        })
        pts[0] = [-ARCH_HALF, ARCADE.spring]; pts[n] = [ARCH_HALF, ARCADE.spring]
        const cells: Pt[][] = []
        for (let i = 0; i < n; i++) cells.push([pts[i], pts[i + 1], [pts[i + 1][0], ARCH_TOP], [pts[i][0], ARCH_TOP]])
        return result([prism(cells, ELEV, () => -WALL, () => 0, 'arch')], {crown: anchor([0, ARCADE.spring + ARCH_HALF, -WALL / 2], [0, -1, 0])}, 30)
    },
    connectors: () => [
        conn('left', [-ARCH_HALF, (ARCADE.spring + ARCH_TOP) / 2, -WALL / 2], [-1, 0, 0], [0, 1, 0], 'town-pillar', 'arch'),
        conn('right', [ARCH_HALF, (ARCADE.spring + ARCH_TOP) / 2, -WALL / 2], [1, 0, 0], [0, 1, 0], 'town-pillar', 'arch'),
    ],
}

export interface PillarParams {height?: number, lod?: number}

export const pillar: KitPartDefinition<PillarParams> = {
    id: 'kit/town/pillar',
    title: 'Town pillar: a square stone pier at a cell corner carrying arches',
    tags: ['town', 'pillar', 'pier', 'column', 'arcade', 'stilt'],
    params: schema({height: num(`Height, metres. Default ${f(ARCH_TOP)} (up to the soffit).`)}),
    build(p) {
        const h = p.height ?? ARCH_TOP, s = ARCADE.pillar / 2
        return result([box([-s, 0, -s], [s, h, s], 'pillar')], {top: anchor([0, h, 0], [0, 1, 0]), base: anchor([0, 0, 0], [0, -1, 0])}, 20)
    },
    connectors(p) {
        const h = p.height ?? ARCH_TOP, s = ARCADE.pillar / 2
        return [conn('top', [0, h, 0], [0, 1, 0], [1, 0, 0], 'town-pillar', 'stack', 90), conn('base', [0, 0, 0], [0, -1, 0], [1, 0, 0], 'town-pillar', 'stack', 90),
            ...([[1, 0, 'px'], [-1, 0, 'nx'], [0, 1, 'pz'], [0, -1, 'nz']] as const).map(([x, z, n]) => conn(`face-${n}`, [x * s, h / 2, z * s], [x, 0, z], [0, 1, 0], 'town-pillar', 'face'))]
    },
}

export interface SoffitParams {px?: boolean, nx?: boolean, pz?: boolean, nz?: boolean, lod?: number}

export const soffit: KitPartDefinition<SoffitParams> = {
    id: 'kit/town/soffit',
    title: 'Town soffit: the ceiling slab under a cell that sits over an empty one',
    tags: ['town', 'soffit', 'ceiling', 'underside', 'passage', 'arcade'],
    params: schema({
        px: bool('The neighbour at +x is also open below: the soffits join. Default false.'),
        nx: bool('As px, at -x.'), pz: bool('As px, at +z.'), nz: bool('As px, at -z.'),
    }),
    build() {
        return result([box([-Q, 0, -Q], [Q, ARCADE.soffit, Q], 'soffit')], {underside: anchor([0, 0, 0], [0, -1, 0])}, 20)
    },
    connectors(p) {
        const t = ARCADE.soffit
        return ([['px', 1, 0], ['nx', -1, 0], ['pz', 0, 1], ['nz', 0, -1]] as const).filter(([n]) => p[n]).map(([n, x, z]) =>
            conn(`j-${n}`, [x * Q, t / 2, z * Q], [x, 0, z], [0, 1, 0], 'town-soffit', f(t)))
    },
}

// ---- stair

export interface StairParams {risers?: number, width?: number, rise?: number, run?: number, lod?: number}

function stairDims(p: StairParams) {
    const n = p.risers ?? STAIR.risers, w = p.width ?? STAIR.width
    const rise = p.rise ?? STOREY + TERRACE.thickness, run = p.run ?? CELL
    return {n, w, rise, run, r: rise / n, g: run / n}
}

export const stair: KitPartDefinition<StairParams> = {
    id: 'kit/town/stair',
    title: 'Town outdoor stair: one straight flight across a cell, from the ground up to a flat roof',
    tags: ['town', 'stair', 'stairs', 'steps', 'flight', 'terrace access'],
    params: schema({
        risers: {type: 'integer', description: `Number of risers. Default ${STAIR.risers}.`, minimum: 2},
        width: num(`Width, metres. Default ${STAIR.width}.`),
        rise: num('Total rise, metres. Default a storey plus the terrace slab, 3.2.'),
        run: num(`Run along +z, metres. Default one cell, ${CELL}.`),
    }),
    build(p) {
        const {n, w, rise, r, g} = stairDims(p)
        // steps on top, a waist slab under them rising one riser behind the nosings
        const lo = (z: number) => Math.max(0, r * (z / g - 1))
        const cells: Pt[][] = []
        for (let i = 0; i < n; i++) {
            const z0 = i * g, z1 = (i + 1) * g, top = (i + 1) * r
            cells.push([[z0, lo(z0)], [z1, lo(z1)], [z1, top], [z0, top]])
        }
        return result([prism(cells, SIDE, () => -w / 2, () => w / 2, 'stair')], {bottom: anchor([0, 0, 0], [0, 0, -1]), top: anchor([0, rise, n * g], [0, 0, 1])}, 20)
    },
    connectors(p) {
        const {rise, run} = stairDims(p)
        return [conn('bottom', [0, 0, 0], [0, 0, -1], [0, 1, 0], 'town-walk', 'stair'), conn('top', [0, rise, run], [0, 0, 1], [0, 1, 0], 'town-walk', 'stair')]
    },
}

// ---- balcony

export interface BalconyParams {width?: number, depth?: number, lod?: number}

export const balcony: KitPartDefinition<BalconyParams> = {
    id: 'kit/town/balcony',
    title: 'Town balcony: a slab and a solid balustrade in front of a door bay',
    tags: ['town', 'balcony', 'balustrade', 'loggia', 'terrace'],
    params: schema({width: num(`Width along the wall, metres. Default ${BALCONY.width}.`), depth: num(`Depth out of the wall, metres. Default ${BALCONY.depth}.`)}),
    build(p) {
        const w = p.width ?? BALCONY.width, d = p.depth ?? BALCONY.depth, s = BALCONY.slab, r = BALCONY.rail
        const slab = prism([[[-w / 2, 0], [w / 2, 0], [w / 2, d], [-w / 2, d]]], PLAN, () => 0, () => s, 'slab')
        const rail = prism([
            [[-w / 2, d - r], [w / 2, d - r], [w / 2, d], [-w / 2, d]],
            [[-w / 2, 0], [-w / 2 + r, 0], [-w / 2 + r, d - r], [-w / 2, d - r]],
            [[w / 2 - r, 0], [w / 2, 0], [w / 2, d - r], [w / 2 - r, d - r]],
        ], PLAN, () => s, () => s + BALCONY.guard, 'balustrade')
        return result([slab, rail], {floor: anchor([0, s, d / 2], [0, 1, 0])}, 20)
    },
    connectors: p => [conn('mount', [0, 0, 0], [0, 0, -1], [0, 1, 0], 'town-balcony', f(p.width ?? BALCONY.width))],
}

// ---- chimney

export interface ChimneyParams {slope?: number, height?: number, lod?: number}

export const chimney: KitPartDefinition<ChimneyParams> = {
    id: 'kit/town/chimney',
    title: 'Town chimney stack standing on a roof slope, with a cap',
    tags: ['town', 'chimney', 'stack', 'flue', 'roof'],
    params: schema({
        slope: num('Fall of the roof towards +x (the eave), metres per metre. Default the roof pitch, tan 40 degrees.'),
        height: num('Height of the stack above the roof at its centre, metres (without the cap). Default 1.4.'),
    }),
    build(p) {
        const k = p.slope ?? slope(), h = p.height ?? 1.4, a = CHIMNEY.size / 2
        const shells = [prism([[[-a, -a], [a, -a], [a, a], [-a, a]]], PLAN, q => -k * q[0], () => h, 'stack')]
        if ((p.lod ?? 0) < 2) { const c = a + CHIMNEY.capOver; shells.push(box([-c, h, -c], [c, h + CHIMNEY.cap, c], 'cap')) }
        return result(shells, {top: anchor([0, h, 0], [0, 1, 0])}, 20)
    },
    connectors(p) {
        const k = p.slope ?? slope(), n = Math.hypot(k, 1)
        return [conn('base', [0, 0, 0], [-k / n, -1 / n, 0], [1 / n, -k / n, 0], 'town-roof-top', 'chimney')]
    },
}

export const TOWN_PART_LIST = [wall, post, window_, pane, door, plinth, roof, gable, terrace, arch, pillar, soffit, stair, balcony, chimney]
