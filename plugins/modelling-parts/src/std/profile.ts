/**
 * Profiles: flat panels and plates, and straight sections (tubes, bars, angles, channels, I-beams) cut to length,
 * square or mitred. Metres. Sizes by name come from the standards tables.
 */

import type {PartDefinition} from '../types'
import {angleSection, channelSection, circle, hollowLoft, iSection, loft, pick, place, PLAN_Y, Pt, rect, Shell} from './geom'
import {anchor, MM, num, positive, result, schema, sized, str} from './schema'
import {ANGLE_EN10056, CHS_EN10219, IPE_EN10365, RHS_EN10219, SHS_CORNER_RADIUS_EN10219, SHS_EN10219, UPN_EN10365} from './standards'

/** EN 10219-2's external corner radius of a square or rectangular hollow section: the middle of its band for wall t (mm), as a multiple of t. */
export function shsCornerRadiusPerT(tMM: number): number {
    const band = SHS_CORNER_RADIUS_EN10219.find(b => tMM <= b.tMax)!
    return (band.rMinPerT + band.rMaxPerT) / 2
}

// ---- panel

export interface PanelParams {
    width: number
    depth: number
    thickness: number
    cornerRadius?: number
    edge?: 'none' | 'round' | 'chamfer'
    edgeSize?: number
    lod?: number
}

/**
 * A flat plate lying on the ground plane: `width` along x, `depth` along z, `thickness` up +y from 0. Rounded plan
 * corners, and round or chamfered top and bottom edges (the plan radius is raised to the edge size, so the edge stays
 * a clean fillet round the corners).
 */
export const panel: PartDefinition<PanelParams> = {
    id: 'profile/panel',
    title: 'Panel or plate',
    tags: ['panel', 'plate', 'slab', 'sheet', 'board', 'top', 'shelf', 'door leaf'],
    params: schema({
        width: num('Size along x, metres.'),
        depth: num('Size along z, metres.'),
        thickness: num('Thickness up +y, metres.'),
        cornerRadius: num('Plan corner radius, metres. Default 0.'),
        edge: str('Top and bottom edge: none (sharp), round or chamfer. Default round.', ['none', 'round', 'chamfer']),
        edgeSize: num('Edge radius or chamfer, metres. Default min(thickness x 0.25, 3 mm).'),
    }, ['width', 'depth', 'thickness']),
    build(p) {
        const W = positive('width', p.width), D = positive('depth', p.depth), T = positive('thickness', p.thickness)
        const edge = p.edge ?? 'round'
        const e = edge === 'none' ? 0 : Math.min(p.edgeSize ?? Math.min(T * 0.25, 3 * MM), T / 2 - 1e-6, W / 2 - 1e-6, D / 2 - 1e-6)
        const r = Math.max(p.cornerRadius ?? 0, e)
        const corner = r > 0 ? pick(p.lod, [6, 3, 1]) : 0
        // a ring inset by i at height y; the plan radius shrinks with the inset so the offset stays exact
        const ring = (i: number, y: number) => place(rect(W - 2 * i, D - 2 * i, Math.max(r - i, 1e-6), corner), PLAN_Y, y)
        const steps = edge === 'round' ? pick(p.lod, [4, 2, 1]) : 1
        const rings = [] as ReturnType<typeof ring>[]
        if (e === 0) rings.push(ring(0, 0), ring(0, T))
        else {
            // bottom edge from the inset underside out to the full outline, then the top edge back in
            for (let k = 0; k <= steps; k++) {
                const a = k / steps * Math.PI / 2
                rings.push(edge === 'round' ? ring(e * (1 - Math.sin(a)), e * (1 - Math.cos(a))) : ring(e * (1 - k / steps), e * k / steps))
            }
            for (let k = 0; k <= steps; k++) {
                const a = k / steps * Math.PI / 2
                rings.push(edge === 'round' ? ring(e * (1 - Math.cos(a)), T - e + e * Math.sin(a)) : ring(e * k / steps, T - e + e * k / steps))
            }
        }
        const shell = loft(rings, {group: 'panel'})
        return result([shell], {
            bottom: anchor([0, 0, 0], [0, -1, 0]), top: anchor([0, T, 0], [0, 1, 0]),
            front: anchor([0, T / 2, D / 2], [0, 0, 1]), back: anchor([0, T / 2, -D / 2], [0, 0, -1]),
            right: anchor([W / 2, T / 2, 0], [1, 0, 0]), left: anchor([-W / 2, T / 2, 0], [-1, 0, 0]),
        }, 30)
    },
}

// ---- section

export type SectionShape = 'round-tube' | 'square-tube' | 'rect-tube' | 'round-bar' | 'square-bar' | 'flat-bar' | 'angle' | 'channel' | 'i-beam'

export interface SectionParams {
    shape: SectionShape
    /** A named size from the standards tables ('48.3x3.2', '40x40x3', 'IPE 160', 'UPN 100', '50x50x5'). */
    size?: string
    /** Explicit dimensions in metres (any not given come from `size`). d: outer diameter; b: width; h: height; t: wall. */
    d?: number, b?: number, h?: number, t?: number, tw?: number, tf?: number, r?: number
    length: number
    /** Tubes only: 'open' shows the bore, 'closed' caps both ends flush (default closed). */
    ends?: 'open' | 'closed'
    /** Mitre at the start and end, degrees, about z (the cut leans along x); 45 for a picture-frame corner. */
    mitreStart?: number
    mitreEnd?: number
    lod?: number
}

export interface SectionDims {outer: Pt[], inner?: Pt[], width: number, height: number}

/** The 2D section of a profile, centred on the origin (angles and channels at their heel), in metres. */
export function sectionOutline(p: SectionParams): SectionDims {
    const corner = pick(p.lod, [4, 2, 1])
    const mm = (v: number | undefined) => v === undefined ? undefined : v * MM
    switch (p.shape) {
    case 'round-tube': case 'round-bar': {
        const row = p.size ? sized('circular hollow section', Object.fromEntries(CHS_EN10219.map(r => [r.size, r])), p.size) : undefined
        const d = p.d ?? mm(row?.d)
        if (!d) throw new Error(`${p.shape} needs d (outer diameter) or a size`)
        const seg = pick(p.lod, [32, 16, 8])
        if (p.shape === 'round-bar') return {outer: circle(d / 2, seg), width: d, height: d}
        const t = p.t ?? mm(row?.t)
        if (!t || t >= d / 2) throw new Error('round-tube needs a wall t smaller than d / 2')
        return {outer: circle(d / 2, seg), inner: circle(d / 2 - t, seg), width: d, height: d}
    }
    case 'square-tube': case 'rect-tube': case 'square-bar': case 'flat-bar': {
        const sq = p.size && p.shape === 'square-tube' ? sized('square hollow section', Object.fromEntries(SHS_EN10219.map(r => [r.size, r])), p.size) : undefined
        const rr = p.size && p.shape === 'rect-tube' ? sized('rectangular hollow section', Object.fromEntries(RHS_EN10219.map(r => [r.size, r])), p.size) : undefined
        const b = p.b ?? mm(sq?.b ?? rr?.b), h = p.h ?? (p.shape === 'square-tube' || p.shape === 'square-bar' ? b : mm(rr?.h))
        if (!b || !h) throw new Error(`${p.shape} needs b${p.shape === 'square-tube' || p.shape === 'square-bar' ? '' : ' and h'} or a size`)
        if (p.shape === 'square-bar' || p.shape === 'flat-bar') return {outer: rect(b, h, p.r ?? 0, p.r ? corner : 0), width: b, height: h}
        const t = p.t ?? mm(sq?.t ?? rr?.t)
        if (!t || t >= Math.min(b, h) / 2) throw new Error(`${p.shape} needs a wall t smaller than half the width`)
        // EN 10219-2: the external corner radius lies in a band of t; the middle of the band is used
        const R = p.r ?? t * shsCornerRadiusPerT(t / MM)
        return {outer: rect(b, h, R, corner), inner: rect(b - 2 * t, h - 2 * t, Math.max(R - t, 1e-6), corner), width: b, height: h}
    }
    case 'angle': {
        const row = p.size ? sized('equal angle', Object.fromEntries(ANGLE_EN10056.map(r => [r.size, r])), p.size) : undefined
        const a = p.b ?? mm(row?.a), b = p.h ?? a, t = p.t ?? mm(row?.t)
        if (!a || !b || !t) throw new Error('angle needs b, t (and h for unequal legs) or a size')
        return {outer: angleSection(a, b, t, p.r ?? mm(row?.r1) ?? t, mm(row?.r2) ?? t / 2, corner), width: a, height: b}
    }
    case 'channel': case 'i-beam': {
        const table = p.shape === 'channel' ? UPN_EN10365 : IPE_EN10365
        const row = p.size ? sized(p.shape === 'channel' ? 'UPN channel' : 'IPE beam', Object.fromEntries(table.map(r => [r.size, r])), p.size) : undefined
        const h = p.h ?? mm(row?.h), b = p.b ?? mm(row?.b), tw = p.tw ?? mm(row?.tw), tf = p.tf ?? mm(row?.tf), r = p.r ?? mm(row?.r) ?? 0
        if (!h || !b || !tw || !tf) throw new Error(`${p.shape} needs h, b, tw, tf or a size`)
        return {outer: p.shape === 'channel' ? channelSection(h, b, tw, tf, r, corner) : iSection(h, b, tw, tf, r, corner), width: b, height: h}
    }
    }
    throw new Error(`unknown section shape "${(p as SectionParams).shape}"`)
}

/**
 * A straight length of a section along +y from 0 (the section in the ground plane: u along x, v along -z), with
 * optional mitres. The shell, for parts that build on it.
 */
export function sectionShell(p: SectionParams, group = 'section'): Shell {
    const L = positive('length', p.length)
    const dims = sectionOutline(p)
    const tan0 = Math.tan((p.mitreStart ?? 0) * Math.PI / 180), tan1 = Math.tan((p.mitreEnd ?? 0) * Math.PI / 180)
    // a mitre shifts each end point along the length by u tan(angle); the cut leans along x (u)
    const start = (pts: Pt[]) => place(pts, PLAN_Y, 0, q => q[0] * tan0)
    const end = (pts: Pt[]) => place(pts, PLAN_Y, L, q => -q[0] * tan1)
    if (dims.inner && (p.ends ?? 'closed') === 'open') return hollowLoft([start(dims.outer), end(dims.outer)], [start(dims.inner), end(dims.inner)], group)
    return loft([start(dims.outer), end(dims.outer)], {group})
}

export const section: PartDefinition<SectionParams> = {
    id: 'profile/section',
    title: 'Section cut to length: tube, bar, angle, channel, I-beam',
    tags: ['tube', 'pipe', 'bar', 'rod', 'angle', 'channel', 'beam', 'rail', 'profile', 'extrusion'],
    params: schema({
        shape: str('Section shape.', ['round-tube', 'square-tube', 'rect-tube', 'round-bar', 'square-bar', 'flat-bar', 'angle', 'channel', 'i-beam']),
        size: str('A named standard size: CHS "48.3x3.2", SHS "40x40x3", RHS "60x40x3", angle "50x50x5", "IPE 160", "UPN 100".'),
        d: num('Outer diameter, metres (round).'), b: num('Width, metres.'), h: num('Height, metres.'), t: num('Wall or leg thickness, metres.'),
        tw: num('Web thickness, metres (channel, I-beam).'), tf: num('Flange thickness, metres (channel, I-beam).'), r: num('Corner or root radius, metres.'),
        length: num('Length along +y, metres (lay it down with the placement rotation).'),
        ends: str('Tubes: open shows the bore, closed caps the ends. Default closed.', ['open', 'closed']),
        mitreStart: num('Mitre at the start, degrees (45 for a frame corner).'),
        mitreEnd: num('Mitre at the end, degrees.'),
    }, ['shape', 'length']),
    build(p) {
        const dims = sectionOutline(p)
        return result([sectionShell(p)], {
            start: anchor([0, 0, 0], [0, -1, 0]), end: anchor([0, p.length, 0], [0, 1, 0]),
            side: anchor([dims.width / 2, p.length / 2, 0], [1, 0, 0]),
        }, 35)
    },
}
