/**
 * Fasteners: hex bolts and socket screws, nuts, washers, visible screw heads and rivets, at metric sizes. Each part
 * sits on its bearing face at y = 0: heads rise up +y, shanks run down -y into the work. With `thread`, LOD 0 shows
 * rings at the thread pitch (a visual thread, not a helix); otherwise, and at LOD 1 and 2, the shank is plain.
 */

import type {PartDefinition} from '../types'
import {circle, hollowLoft, loft, pick, place, PLAN_Y, polygonRing, revolved, scaled, Shell} from './geom'
import {anchor, MM, num, result, schema, sized, str} from './schema'
import {HEX_BOLT_ISO4017, HEX_NUT_ISO4032, METRIC_COARSE, SOCKET_CAP_ISO4762, WASHER_ISO7089} from './standards'

/** A threaded shank from y = 0 down to -length: the profile from the axis out and back, chamfered tip. */
function shank(d: number, pitch: number, length: number, lod: number | undefined, threaded: boolean): Shell {
    const r = d / 2, c = Math.min(pitch, length / 4)
    const prof: [number, number][] = [[0, 0], [r, 0]]
    if (threaded && (lod ?? 0) === 0) {
        // grooves at the pitch: crest r, root r - 0.6 pitch (about the ISO basic profile depth), from the head down
        const root = r - 0.6 * pitch
        for (let y = -pitch; y > -length + c + pitch / 2; y -= pitch) prof.push([r, y + pitch / 2], [root, y + pitch / 4], [r, y])
    }
    prof.push([r, -length + c], [r - c, -length], [0, -length])
    return revolved(prof, pick(lod, [24, 12, 8]), 'shank')
}

const coarse = (size: string) => sized('metric thread', METRIC_COARSE, size)

/** A hex head of across-flats s and height k standing on y = 0, chamfered top. */
function hexHead(s: number, k: number): Shell {
    const ring = polygonRing(6, s, 1)
    const c = Math.min(k * 0.15, s * 0.05)
    return loft([place(ring, PLAN_Y, 0), place(ring, PLAN_Y, k - c), place(scaled(ring, 0.9), PLAN_Y, k)], {group: 'head'})
}

export interface BoltParams {size: string, length: number, head?: 'hex' | 'socket', thread?: boolean, lod?: number}

export const bolt: PartDefinition<BoltParams> = {
    id: 'fastener/bolt',
    title: 'Bolt or screw: hex head (ISO 4017) or socket cap (ISO 4762)',
    tags: ['bolt', 'screw', 'hex bolt', 'cap screw', 'fastener', 'metric'],
    params: schema({
        size: str('Metric size: M3, M4, M5, M6, M8, M10, M12, M16, M20, M24.'),
        length: num('Shank length under the head, metres.'),
        head: str('hex (ISO 4017) or socket cap (ISO 4762). Default hex.', ['hex', 'socket']),
        thread: {type: 'boolean', description: 'Show the thread as grooves at LOD 0 (heavy: about 70 faces per pitch). Default false.'},
    }, ['size', 'length']),
    build(p) {
        const {d, pitch} = coarse(p.size)
        const shells: Shell[] = [shank(d * MM, pitch * MM, p.length, p.lod, p.thread ?? false)]
        let k: number
        if ((p.head ?? 'hex') === 'hex') {
            const h = sized('ISO 4017 hex head', HEX_BOLT_ISO4017, p.size)
            k = h.k * MM
            shells.push(hexHead(h.s * MM, k))
        } else {
            const h = sized('ISO 4762 socket head', SOCKET_CAP_ISO4762, p.size)
            k = h.k * MM
            const r = h.dk * MM / 2, c = Math.min(k * 0.1, r * 0.1)
            shells.push(revolved([[0, 0], [r, 0], [r, k - c], [r - c, k], [0, k]], pick(p.lod, [32, 16, 8]), 'head'))
        }
        return result(shells, {bearing: anchor([0, 0, 0], [0, -1, 0]), top: anchor([0, k, 0], [0, 1, 0]), tip: anchor([0, -p.length, 0], [0, -1, 0])}, 35)
    },
}

export interface NutParams {size: string, lod?: number}

export const nut: PartDefinition<NutParams> = {
    id: 'fastener/nut',
    title: 'Hex nut (ISO 4032)',
    tags: ['nut', 'hex nut', 'fastener', 'metric'],
    params: schema({size: str('Metric size: M3 .. M24.')}, ['size']),
    build(p) {
        const {d} = coarse(p.size)
        const n = sized('ISO 4032 nut', HEX_NUT_ISO4032, p.size)
        const s = n.s * MM, m = n.m * MM
        const per = pick(p.lod, [4, 2, 1])
        const outer = polygonRing(6, s, per)
        // the bore is the thread's minor diameter, about d - 1.08 pitch; a circle of as many points as the hexagon
        const bore = circle((d - 1.08 * coarse(p.size).pitch) * MM / 2, 6 * per, Math.PI / 6)
        const c = Math.min(m * 0.12, s * 0.05)
        const outers = [place(scaled(outer, 0.92), PLAN_Y, 0), place(outer, PLAN_Y, c), place(outer, PLAN_Y, m - c), place(scaled(outer, 0.92), PLAN_Y, m)]
        const inners = [0, c, m - c, m].map(y => place(bore, PLAN_Y, y))
        return result([hollowLoft(outers, inners, 'nut')], {bearing: anchor([0, 0, 0], [0, -1, 0]), top: anchor([0, m, 0], [0, 1, 0])}, 35)
    },
}

export interface WasherParams {size: string, lod?: number}

export const washer: PartDefinition<WasherParams> = {
    id: 'fastener/washer',
    title: 'Plain washer (ISO 7089)',
    tags: ['washer', 'fastener', 'metric'],
    params: schema({size: str('Metric size: M3 .. M24.')}, ['size']),
    build(p) {
        const w = sized('ISO 7089 washer', WASHER_ISO7089, p.size)
        const n = pick(p.lod, [32, 16, 8])
        const o = circle(w.d2 * MM / 2, n), i = circle(w.d1 * MM / 2, n)
        const h = w.h * MM
        return result([hollowLoft([place(o, PLAN_Y, 0), place(o, PLAN_Y, h)], [place(i, PLAN_Y, 0), place(i, PLAN_Y, h)], 'washer')],
            {bearing: anchor([0, 0, 0], [0, -1, 0]), top: anchor([0, h, 0], [0, 1, 0])}, 35)
    },
}

export interface ScrewHeadParams {size: string, head?: 'pan' | 'button' | 'countersunk', shank?: number, lod?: number}

/**
 * The visible head of a screw on a surface, by proportions of the thread diameter d (not a standard's table):
 * pan dk 2d, k 0.7d; button dk 1.75d, k 0.55d; countersunk dk 2d, flush, its cone 0.5d deep below y = 0.
 * The drive recess is not modelled. `shank` adds that much shank below the surface.
 */
export const screwHead: PartDefinition<ScrewHeadParams> = {
    id: 'fastener/screw-head',
    title: 'Screw head: pan, button or countersunk (proportions)',
    tags: ['screw', 'screw head', 'fastener'],
    params: schema({
        size: str('Metric size: M3 .. M24.'),
        head: str('pan, button or countersunk. Default pan.', ['pan', 'button', 'countersunk']),
        shank: num('Shank below the surface, metres. Default 0 (head only).'),
    }, ['size']),
    build(p) {
        const d = coarse(p.size).d * MM, seg = pick(p.lod, [24, 12, 8]), arcs = pick(p.lod, [5, 3, 2])
        const head = p.head ?? 'pan'
        const prof: [number, number][] = [[0, 0]]
        let top = 0
        if (head === 'countersunk') {
            const r = d, k = 0.5 * d
            prof.push([d / 2, -k], [r, 0]) // the cone below the surface, the top flush
            prof[0] = [0, -k]
        } else {
            const r = head === 'pan' ? d : 0.875 * d, k = head === 'pan' ? 0.7 * d : 0.55 * d
            prof.push([r, 0])
            for (let i = 1; i < arcs; i++) { const a = i / arcs * Math.PI / 2; prof.push([r * Math.cos(a), k * Math.sin(a)]) }
            top = k
        }
        prof.push([0, top])
        const shells: Shell[] = [revolved(prof, seg, 'head')]
        if (p.shank && p.shank > 0) shells.push(revolved([[0, 0], [d / 2, 0], [d / 2, -p.shank], [0, -p.shank]], seg, 'shank'))
        return result(shells, {surface: anchor([0, 0, 0], [0, 1, 0]), top: anchor([0, top, 0], [0, 1, 0])}, 35)
    },
}

export interface RivetParams {d: number, length: number, lod?: number}

/** A dome-head rivet (head 1.75 d across, 0.6 d high, by proportion): head up +y, shank down -y. */
export const rivet: PartDefinition<RivetParams> = {
    id: 'fastener/rivet',
    title: 'Dome-head rivet (proportions)',
    tags: ['rivet', 'fastener'],
    params: schema({d: num('Shank diameter, metres.'), length: num('Shank length, metres.')}, ['d', 'length']),
    build(p) {
        const r = 0.875 * p.d, k = 0.6 * p.d, n = pick(p.lod, [5, 3, 2])
        const prof: [number, number][] = [[0, -p.length], [p.d / 2, -p.length], [p.d / 2, 0], [r, 0]]
        for (let i = 1; i < n; i++) { const a = i / n * Math.PI / 2; prof.push([r * Math.cos(a), k * Math.sin(a)]) }
        prof.push([0, k])
        return result([revolved(prof, pick(p.lod, [16, 10, 6]), 'rivet')], {bearing: anchor([0, 0, 0], [0, -1, 0]), top: anchor([0, k, 0], [0, 1, 0])}, 35)
    },
}
