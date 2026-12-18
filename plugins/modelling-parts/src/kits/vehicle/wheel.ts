/**
 * Wheels: tyre sizes from their designation (ISO metric `205/55R16`, flotation `31x10.50R15`), the tyre with its
 * tread as geometry, and the rim (spoked or disc) that fits it. Both are built round +y, the axle.
 */

import type {Connector, KitPartDefinition} from '../connect'
import type {Vec3} from '../../types'
import {revolve} from '../../revolve'
import {fromMesh, loft, orient, pick, polygon, Pt, revolved, Shell, translate} from '../../std/geom'
import {anchor, int, MM, result, schema, str} from '../../std/schema'
import {HUB, RIM_SEAT} from './grid'

const IN = 0.0254

export interface TyreSize {
    designation: string
    /** Nominal section width, metres. */
    width: number
    /** Aspect ratio, percent: sidewall height over section width. */
    aspect: number
    /** Rim diameter code, inches. */
    rimIn: number
    /** Rim diameter, metres. */
    rimDiameter: number
    /** Overall diameter, metres. */
    diameter: number
    /** Sidewall height, metres. */
    sidewall: number
    /** Rim width it is mounted on, inches (the measuring-rim rule below). */
    rimWidthIn: number
}

/**
 * The measuring-rim width for a tyre: section width x a factor by aspect ratio, rounded to the nearest half inch
 * (0.70 for 75 series and taller, 0.75 for 60-70, 0.80 for 45-55, 0.85 for 35-40, 0.90 lower). A kit rule that
 * reproduces the published pairings it was checked against (225/75R15 on 6.0, 225/70R15 on 6.5, 205/55R16 on 6.5);
 * the rim tables of the tyre standards organisations are the authority for a real fitment (SOURCES.md).
 */
export function measuringRimWidthIn(widthMM: number, aspect: number): number {
    const k = aspect >= 75 ? 0.70 : aspect >= 60 ? 0.75 : aspect >= 45 ? 0.80 : aspect >= 35 ? 0.85 : 0.90
    return Math.round(widthMM * k / 25.4 * 2) / 2
}

/**
 * Parse a tyre size designation.
 * - ISO metric: `[P|LT|T|ST]<width mm>/<aspect %><R|ZR|D|B|-><rim in>` with an optional service description after
 *   (`205/55R16 91V`). Without an aspect ratio (`185R14`) the aspect is 82. Overall diameter = rim + 2 x width x
 *   aspect / 100.
 * - Flotation (inch): `<overall in>x<width in><R|D|B|-><rim in>[LT]` (`31x10.50R15LT`).
 */
export function parseTyre(designation: string): TyreSize {
    const s = designation.trim().toUpperCase().replace(/\s+/g, ' ')
    let m = /^(?:P|LT|T|ST)?\s?(\d{2,3})\/(\d{2,3})\s?(?:ZR|R|D|B|-)\s?(\d{1,2}(?:\.\d)?)(?:\s.*)?$/.exec(s)
        ?? /^(?:P|LT|T|ST)?\s?(\d{2,3})()\s?(?:ZR|R)\s?(\d{1,2}(?:\.\d)?)(?:\s.*)?$/.exec(s)
    if (m) {
        const w = Number(m[1]), aspect = m[2] ? Number(m[2]) : 82, rimIn = Number(m[3])
        const sidewall = w * aspect / 100 * MM
        return {designation, width: w * MM, aspect, rimIn, rimDiameter: rimIn * IN, diameter: rimIn * IN + 2 * sidewall, sidewall,
            rimWidthIn: measuringRimWidthIn(w, aspect)}
    }
    m = /^(\d{2}(?:\.\d+)?)\s?X\s?(\d{1,2}(?:\.\d+)?)\s?(?:R|D|B|-)\s?(\d{1,2}(?:\.\d)?)\s?(?:LT)?(?:\s.*)?$/.exec(s)
    if (m) {
        const d = Number(m[1]) * IN, w = Number(m[2]) * IN, rimIn = Number(m[3])
        const sidewall = (d - rimIn * IN) / 2
        if (sidewall <= 0) throw new Error(`tyre ${designation}: the overall diameter must be larger than the rim`)
        const aspect = Math.round(sidewall / w * 100)
        return {designation, width: w, aspect, rimIn, rimDiameter: rimIn * IN, diameter: d, sidewall, rimWidthIn: measuringRimWidthIn(w / MM, aspect)}
    }
    throw new Error(`unknown tyre size "${designation}": use an ISO metric size like 205/55R16 or a flotation size like 31x10.50R15`)
}

/**
 * Rim flanges of 5 degree drop-centre rims (ISO 4000-2:2013 tables 1 and 2), metres: flange height G, flange width B
 * (minimum) and the well depth gauge Ha. Flange B on rim diameter codes 10 to 13, J on 14 and up.
 */
export const B_FLANGE = {G: 14.5 * MM, B: 10.0 * MM, H: 15.0 * MM}
export const J_FLANGE = {G: 17.5 * MM, B: 11.0 * MM, H: 17.3 * MM}
export const rimFlange = (rimIn: number) => rimIn <= 13 ? B_FLANGE : J_FLANGE
/** Gap between the hub face and the tyre's inner sidewall, metres. */
const CLEAR = 0.01

const rimSize = (t: TyreSize) => `${t.rimIn}x${t.rimWidthIn}`

/** The wheel's layout along the axle (+y from the hub face): the tyre's centre plane, the rim width. */
export function wheelLayout(t: TyreSize) {
    const rw = t.rimWidthIn * IN
    return {rw, centre: Math.max(t.width, rw + 2 * rimFlange(t.rimIn).B) / 2 + CLEAR, Rr: t.rimDiameter / 2, Ro: t.diameter / 2}
}

// ---- tyre

export type Tread = 'road' | 'block' | 'smooth'

export interface TyreParams {size?: string, tread?: Tread, lod?: number}

/** Tread depth, metres: a new road tyre and an off-road lug (kit choices). */
const TREAD_DEPTH: Record<Tread, number> = {road: 0.008, block: 0.016, smooth: 0.004}

/** Rib layout across half the tread, as fractions of the half tread width: [from, to] of each rib. */
const RIBS: Record<Tread, [number, number][]> = {road: [[0.03, 0.2], [0.3, 0.58], [0.68, 1]], block: [[0.1, 1]], smooth: [[0.01, 1]]}

/**
 * A tyre: section width and overall diameter from its designation, centred on y = 0 (the axle along y). The tread
 * stands proud of a carcass by the tread depth: ribs round the tyre, cut across by sipes (`road`: on the shoulder
 * ribs) or staggered lugs (`block`, alternating left and right). Group `tread` is the faces of the crown.
 */
export const tyre: KitPartDefinition<TyreParams> = {
    id: 'kit/vehicle/tyre',
    title: 'Tyre (from its size designation)',
    tags: ['vehicle', 'kit', 'tyre', 'tire', 'wheel', 'rubber'],
    params: schema({
        size: str('Tyre size designation: ISO metric (205/55R16, LT235/75R15) or flotation (31x10.50R15). Default 205/55R16.', undefined, {default: '205/55R16'}),
        tread: str('Tread: road (ribs and shoulder sipes), block (off-road lugs) or smooth. Default road.', ['road', 'block', 'smooth'], {default: 'road'}),
    }),
    build(p) {
        const t = parseTyre(p.size ?? '205/55R16')
        const tread: Tread = p.tread ?? 'road'
        if (!(tread in RIBS)) throw new Error(`tread must be road, block or smooth`)
        const {rw, Ro, Rr} = wheelLayout(t)
        const lod = p.lod
        const {G, B} = rimFlange(t.rimIn)
        const W = t.width, Wt = 0.78 * W, gd = TREAD_DEPTH[tread], Rc = Ro - gd
        const drop = 0.012 * W // crown drop to the tread edge
        const crownR = (y: number) => Rc - drop * (y / (Wt / 2)) ** 2
        const rMax = Math.max(Rr + 0.45 * t.sidewall, Rr + G + 0.01) // the widest point of the sidewall
        // profile points [r, y] of the right half, crown centre out to the bead; `rib` marks the tread points
        const pts: {p: Pt, rib: boolean, crown: boolean}[] = []
        const ribs = lod !== undefined && lod >= 2 ? [[RIBS[tread][0][0], 1]] as [number, number][] : RIBS[tread]
        const wall = 0.004 / (Wt / 2) // groove wall run, as a fraction
        if (ribs[0][0] > 0.02) pts.push({p: [crownR(0.01 * Wt / 2), 0.01 * Wt / 2], rib: false, crown: true})
        for (let k = 0; k < ribs.length; k++) {
            const [a, b] = ribs[k]
            const n = Math.max(1, Math.round((b - a) / pick(lod, [0.12, 0.25, 0.5])))
            for (let i = 0; i <= n; i++) { const y = (a + (b - a) * i / n) * Wt / 2; pts.push({p: [crownR(y), y], rib: true, crown: true}) }
            const next = ribs[k + 1]
            if (next) for (const y of [b + wall, next[0] - wall]) pts.push({p: [crownR(y * Wt / 2), y * Wt / 2], rib: false, crown: true})
        }
        // shoulder: an ellipse quadrant from the tread edge down to the widest point
        const ns = pick(lod, [6, 4, 2])
        for (let i = ns - 1; i >= 0; i--) {
            const f = i / ns * Math.PI / 2
            pts.push({p: [rMax + (crownR(Wt / 2) - rMax) * Math.sin(f), Wt / 2 + (W / 2 - Wt / 2) * Math.cos(f)], rib: false, crown: false})
        }
        // lower sidewall: from the widest point down over the rim flange to the bead
        const r1 = Rr + G + 0.004, y1 = Math.min(rw / 2 + B + 0.003, W / 2 - 0.002)
        const nl = pick(lod, [6, 4, 2])
        for (let i = nl - 1; i >= 0; i--) {
            const f = i / nl * Math.PI / 2
            pts.push({p: [rMax - (rMax - r1) * Math.cos(f), y1 + (W / 2 - y1) * Math.sin(f)], rib: false, crown: false})
        }
        pts.push({p: [Rr + 0.6 * G, rw / 2], rib: false, crown: false}, {p: [Rr, rw / 2], rib: false, crown: false})
        // the closed loop: right half, then the left half mirrored and reversed
        const right = pts, left = [...pts].reverse().map(q => ({...q, p: [q.p[0], -q.p[1]] as Pt}))
        const loop = [...right.map(q => ({...q, half: 1})), ...left.map(q => ({...q, half: -1}))]

        // the tread pattern round the tyre: a step function of angle per half, with drafted walls
        const pitches = tread === 'smooth' ? 0 : pick(lod, tread === 'road' ? [32, 16, 0] : [18, 12, 0])
        const P = pitches ? Math.PI * 2 / pitches : 0
        const on = tread === 'road' ? 0.88 : 0.6 // fraction of the pitch the rib or lug covers
        const frac = (x: number) => x - Math.floor(x)
        const raised = (half: number, a: number, y: number) => {
            if (!pitches) return true
            if (tread === 'road' && Math.abs(y) < 0.68 * Wt / 2 - 1e-9) return true // centre ribs: no sipes
            return frac(a / P + (half < 0 ? 0.5 : 0)) < on
        }
        let angles: number[]
        if (!pitches) angles = Array.from({length: pick(lod, [64, 40, 24])}, (_, i) => i / pick(lod, [64, 40, 24]) * Math.PI * 2)
        else {
            const cuts = [0, on, 0.5, frac(on + 0.5)].sort((a, b) => a - b), dr = 0.035
            const per: number[] = []
            for (let i = 0; i < cuts.length; i++) {
                per.push(cuts[i] - dr / 2, cuts[i] + dr / 2)
                const span = (i + 1 < cuts.length ? cuts[i + 1] : 1 + cuts[0]) - cuts[i]
                if (span > 0.3 && lod !== 2) per.push(cuts[i] + span / 2)
            }
            angles = []
            for (let k = 0; k < pitches; k++) for (const f of per) angles.push((k + f) * P)
            angles = angles.map(a => (a + Math.PI * 2) % (Math.PI * 2)).sort((a, b) => a - b)
        }
        const {mesh, bandFaces} = revolve({
            profile: loop.map(q => q.p), angles, closed: true,
            modulate: (j, a) => loop[j].rib && raised(loop[j].half, a, loop[j].p[1]) ? gd : 0,
        })
        const shell = orient(fromMesh(mesh))
        // tread group: the bands between crown points
        const treadFaces: number[] = []
        for (let j = 0; j < loop.length; j++) if (loop[j].crown && loop[(j + 1) % loop.length].crown) treadFaces.push(...bandFaces[j])
        const res = result([shell], {
            centre: anchor([0, 0, 0], [0, 1, 0]), contact: anchor([0, 0, Ro], [0, 0, 1]),
        }, 40)
        res.groups.tread = {faces: treadFaces}
        return res
    },
    connectors: p => {
        const t = parseTyre(p.size ?? '205/55R16')
        return [{name: 'rim', position: [0, 0, 0], normal: [0, -1, 0], up: [1, 0, 0], kind: RIM_SEAT, size: rimSize(t)}]
    },
}

// ---- rim

export interface RimParams {size?: string, style?: 'spoke' | 'disc', spokes?: number, lod?: number}

/**
 * A wheel rim for a tyre size: a drop-centre barrel with B or J flanges by rim diameter (ISO 4000-2 heights), a hub boss from the
 * mounting face at y = 0 (inboard) out to a spoke star or a dished disc near the outer flange, and four wheel nuts on
 * a 100 mm circle. The tyre's centre plane is `wheelLayout(size).centre` out from the hub face.
 */
export const rim: KitPartDefinition<RimParams> = {
    id: 'kit/vehicle/rim',
    title: 'Wheel rim (for a tyre size)',
    tags: ['vehicle', 'kit', 'rim', 'wheel', 'alloy', 'steel'],
    params: schema({
        size: str('The tyre size it carries (sets rim diameter and width). Default 205/55R16.', undefined, {default: '205/55R16'}),
        style: str('spoke (a star of spokes) or disc (a dished steel disc). Default spoke.', ['spoke', 'disc'], {default: 'spoke'}),
        spokes: int('Number of spokes, 3 to 12. Default 5.', {minimum: 3, maximum: 12, default: 5}),
    }),
    build(p) {
        const t = parseTyre(p.size ?? '205/55R16')
        const lod = p.lod
        const {rw, centre: yc, Rr} = wheelLayout(t)
        const {G, B, H: WELL} = rimFlange(t.rimIn)
        const tb = 0.005 // barrel wall
        const seg = pick(lod, [64, 40, 24])
        // barrel: half outline (dy from the centre plane, r), outer contour then the inner surface back
        const fl = pick(lod, [6, 3, 1])
        const seat = Math.min(0.02, rw * 0.15), slope = Math.min(0.032, rw * 0.25) // bead seat, then the well's shoulder
        const outer: [number, number][] = [[rw / 2 - slope, Rr - WELL], [rw / 2 - seat, Rr], [rw / 2, Rr], [rw / 2, Rr + G - B / 2]]
        for (let i = 1; i <= fl; i++) { const a = Math.PI - i / fl * Math.PI; outer.push([rw / 2 + B / 2 + B / 2 * Math.cos(a), Rr + G - B / 2 + B / 2 * Math.sin(a)]) }
        outer.push([rw / 2 + B, Rr - 0.002])
        const inner: [number, number][] = [[rw / 2 + B - 0.002, Rr - tb], [rw / 2 - seat - tb, Rr - tb], [rw / 2 - slope - tb, Rr - WELL - tb]]
        const cOut: [number, number] = [0, Rr - WELL], cIn: [number, number] = [0, Rr - WELL - tb]
        const mirror = (q: [number, number][]) => q.map(([dy, r]) => [-dy, r] as [number, number])
        const half = [cOut, ...outer, ...inner, cIn, ...mirror([...inner].reverse()), ...mirror([...outer].reverse())]
        const barrel = orient({...fromMesh(revolve({profile: half.map(([dy, r]) => [r, yc + dy] as Pt), segments: seg, closed: true}).mesh), group: 'barrel'})

        // the centre: a hub boss from the mounting face out to `yb`, spokes or a disc from it to the barrel near the
        // outer flange (`ys`), so the centre is dished inwards like most wheels
        const ys = yc + rw / 2 - 0.002, yb = ys - 0.015
        const rh = Math.min(0.075, Rr * 0.45)
        const capN = pick(lod, [4, 2, 1])
        const bossProfile: Pt[] = [[0, 0], [rh, 0], [rh, yb]]
        for (let i = 1; i <= capN; i++) { const a = i / capN * Math.PI / 2; bossProfile.push([rh * 0.75 + rh * 0.25 * Math.cos(a), yb + 0.006 * Math.sin(a)]) }
        bossProfile.push([0, yb + 0.006])
        const boss = {...revolved(bossProfile, pick(lod, [32, 20, 12])), group: 'hub'}
        const shells: Shell[] = [barrel, boss]
        const reach = Rr - tb / 2 // into the barrel wall
        if ((p.style ?? 'spoke') === 'disc') {
            const disc: Pt[] = [[rh - 0.004, yb], [reach, ys], [reach, ys - 0.006], [rh - 0.004, yb - 0.006]]
            shells.push(orient({...fromMesh(revolve({profile: disc, segments: seg, closed: true}).mesh), group: 'disc'}))
        } else {
            const n = Math.round(p.spokes ?? 5)
            if (n < 3 || n > 12) throw new Error('spokes must be 3 to 12')
            const steps = pick(lod, [5, 3, 1])
            for (let k = 0; k < n; k++) {
                const a = k / n * Math.PI * 2
                const dir: Vec3 = [Math.sin(a), 0, Math.cos(a)], tan: Vec3 = [Math.cos(a), 0, -Math.sin(a)]
                const rings: Vec3[][] = []
                for (let i = 0; i <= steps; i++) {
                    const s = i / steps, r = rh * 0.8 + (reach - rh * 0.8) * s
                    const w = (0.05 - 0.018 * s) * Math.min(1, Rr / 0.2), th = 0.024 - 0.006 * s
                    const y = yb + (ys - yb) * Math.sqrt(s)
                    rings.push(([[w / 2, 0], [-w / 2, 0], [-w / 2 * 0.8, -th], [w / 2 * 0.8, -th]] as Pt[]).map(([u, v]) =>
                        [dir[0] * r + tan[0] * u, y + v, dir[2] * r + tan[2] * u] as Vec3))
                }
                shells.push(loft(rings, {group: 'spokes'}))
            }
        }
        if (pick(lod, [true, true, false])) {
            const nut = polygon(6, 0.019) // 19 mm across flats
            for (let k = 0; k < 4; k++) {
                const a = Math.PI / 4 + k * Math.PI / 2, c: Vec3 = [0.05 * Math.sin(a), 0, 0.05 * Math.cos(a)]
                shells.push(translate(loft([nut.map(([u, v]) => [u, yb - 0.002, -v] as Vec3), nut.map(([u, v]) => [u, yb + 0.014, -v] as Vec3)], {group: 'nuts'}), c))
            }
        }
        return result(shells, {
            hub: anchor([0, 0, 0], [0, -1, 0]), centre: anchor([0, yc, 0], [0, 1, 0]), face: anchor([0, yb, 0], [0, 1, 0]),
        }, 35)
    },
    connectors: p => {
        const t = parseTyre(p.size ?? '205/55R16')
        return [
            {name: 'hub', position: [0, 0, 0], normal: [0, -1, 0], up: [1, 0, 0], kind: 'axle-hole', size: HUB},
            {name: 'tyre', position: [0, wheelLayout(t).centre, 0], normal: [0, 1, 0], up: [1, 0, 0], kind: RIM_SEAT, size: rimSize(t)},
        ] as Connector[]
    },
}
