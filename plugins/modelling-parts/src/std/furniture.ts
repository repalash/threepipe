/**
 * Glazing and furniture parts: a glass pane at a standard float thickness, legs (tapered, turned, hairpin) and feet
 * (glide, levelling, ball). Metres.
 */

import type {PartDefinition, Vec3} from '../types'
import {circle, filletPath, loft, pick, place, PLAN_Y, rect, revolved, Shell, swept, translate} from './geom'
import {anchor, MM, num, positive, result, schema, str} from './schema'
import {FLOAT_GLASS_THICKNESS} from './standards'

// ---- glass pane

export interface PaneParams {width: number, height: number, thickness?: number, cornerRadius?: number, lod?: number}

/**
 * A glass pane standing in the x-y plane from y = 0, its thickness along z centred on 0: `thickness` in mm is
 * snapped to the nearest standard float glass thickness. Edges seamed (a 0.5 mm arris).
 */
export const pane: PartDefinition<PaneParams> = {
    id: 'glazing/pane',
    title: 'Glass pane (standard float thickness)',
    tags: ['glass', 'pane', 'glazing', 'window', 'mirror'],
    params: schema({
        width: num('Width along x, metres.'),
        height: num('Height up +y, metres.'),
        thickness: num('Thickness, millimetres, snapped to a standard float glass thickness. Default 4.'),
        cornerRadius: num('Corner radius, metres. Default 0.'),
    }, ['width', 'height']),
    build(p) {
        const W = positive('width', p.width), H = positive('height', p.height)
        const want = p.thickness ?? 4
        const t = FLOAT_GLASS_THICKNESS.reduce((a, b) => Math.abs(b - want) < Math.abs(a - want) ? b : a) * MM
        const e = Math.min(0.5 * MM, t / 4)
        const r = Math.max(p.cornerRadius ?? 0, e), n = r > e ? pick(p.lod, [6, 3, 1]) : 1
        const XY = {A: [1, 0, 0] as Vec3, B: [0, 1, 0] as Vec3, C: [0, 0, 1] as Vec3}
        const ring = (inset: number, z: number) => place(rect(W - 2 * inset, H - 2 * inset, Math.max(r - inset, 1e-6), n), XY, z)
        const shell = translate(loft([ring(e, -t / 2), ring(0, -t / 2 + e), ring(0, t / 2 - e), ring(e, t / 2)], {group: 'glass'}), [0, H / 2, 0])
        return result([shell], {bottom: anchor([0, 0, 0], [0, -1, 0]), front: anchor([0, H / 2, t / 2], [0, 0, 1]), back: anchor([0, H / 2, -t / 2], [0, 0, -1])}, 30)
    },
}

// ---- leg

export interface LegParams {
    shape?: 'round-taper' | 'square-taper' | 'turned' | 'hairpin'
    length: number
    top?: number
    bottom?: number
    lod?: number
}

/**
 * A furniture leg standing up +y from the floor (y = 0) to its top (y = `length`), where it meets the underside of
 * a table or seat. Round or square taper (`top` and `bottom` are the diameter or side), turned (beads and a cove on
 * a taper) or hairpin (a 10 mm steel rod bent in a V, its two ends `top` apart at the top).
 */
export const leg: PartDefinition<LegParams> = {
    id: 'furniture/leg',
    title: 'Furniture leg: tapered, turned or hairpin',
    tags: ['leg', 'table leg', 'chair leg', 'furniture', 'hairpin'],
    params: schema({
        shape: str('round-taper, square-taper, turned or hairpin. Default round-taper.', ['round-taper', 'square-taper', 'turned', 'hairpin']),
        length: num('Height from the floor to the top, metres.'),
        top: num('Diameter or side at the top, metres (hairpin: spread of the rods). Default 50 mm (hairpin 250 mm).'),
        bottom: num('Diameter or side at the foot, metres. Default 0.6 x top (turned and square: 0.7).'),
    }, ['length']),
    build(p) {
        const L = positive('length', p.length)
        const shape = p.shape ?? 'round-taper'
        const seg = pick(p.lod, [24, 12, 8])
        if (shape === 'hairpin') {
            const spread = p.top ?? 250 * MM, d = 10 * MM, gap = 3 * d
            const shells: Shell[] = []
            const v = (dir: Vec3) => swept(filletPath([[-spread / 2 * dir[0], L, -spread / 2 * dir[2]], [-gap / 2 * dir[0], 0, -gap / 2 * dir[2]], [gap / 2 * dir[0], 0, gap / 2 * dir[2]], [spread / 2 * dir[0], L, spread / 2 * dir[2]]], gap / 2, pick(p.lod, [8, 4, 2])), circle(d / 2, pick(p.lod, [12, 8, 6])), {group: 'rod'})
            shells.push(v([1, 0, 0]))
            return result(shells, {floor: anchor([0, 0, 0], [0, -1, 0]), top: anchor([0, L, 0], [0, 1, 0])}, 40)
        }
        const T = p.top ?? 50 * MM, B = p.bottom ?? T * (shape === 'round-taper' ? 0.6 : 0.7)
        if (shape === 'square-taper') {
            const e = Math.min(2 * MM, B / 8), n = pick(p.lod, [2, 1, 1])
            const shell = loft([place(rect(B, B, e, n), PLAN_Y, 0), place(rect(T, T, e, n), PLAN_Y, L)], {group: 'leg'})
            return result([shell], {floor: anchor([0, 0, 0], [0, -1, 0]), top: anchor([0, L, 0], [0, 1, 0])}, 30)
        }
        const c = Math.min(2 * MM, B / 8)
        const prof: [number, number][] = [[0, 0], [B / 2 - c, 0], [B / 2, c]]
        if (shape === 'turned' && (p.lod ?? 0) < 2) {
            // a taper with a bead near the foot, a cove and a bead under the top block: proportions of the leg
            const r = (y: number) => B / 2 + (T / 2 - B / 2) * y / L
            const bead = (y: number, h: number) => { const n = pick(p.lod, [4, 2, 2]); for (let i = 0; i <= n; i++) { const a = i / n * Math.PI; prof.push([r(y) + h * 0.35 * Math.sin(a), y - h / 2 + h * i / n]) } }
            bead(L * 0.12, L * 0.04)
            prof.push([r(L * 0.5) * 0.8, L * 0.5]) // the cove
            bead(L * 0.78, L * 0.04)
            prof.push([T / 2, L * 0.82])
        }
        prof.push([T / 2, L - c], [T / 2 - c, L], [0, L])
        return result([revolved(prof, seg, 'leg')], {floor: anchor([0, 0, 0], [0, -1, 0]), top: anchor([0, L, 0], [0, 1, 0])}, 40)
    },
}

// ---- foot

export interface FootParams {type?: 'glide' | 'levelling' | 'ball', d?: number, lod?: number}

/** A foot under a leg or appliance, on the floor at y = 0: a domed glide, a levelling foot (disc, stem, nut) or a ball. */
export const foot: PartDefinition<FootParams> = {
    id: 'furniture/foot',
    title: 'Foot: glide, levelling foot or ball',
    tags: ['foot', 'glide', 'levelling foot', 'leveller', 'furniture'],
    params: schema({type: str('glide, levelling or ball. Default glide.', ['glide', 'levelling', 'ball']), d: num('Diameter, metres. Default 30 mm.')}),
    build(p) {
        const d = p.d ?? 30 * MM, R = d / 2, seg = pick(p.lod, [24, 12, 8]), n = pick(p.lod, [5, 3, 2])
        const type = p.type ?? 'glide'
        if (type === 'ball') {
            const prof: [number, number][] = [[0, 0]]
            for (let i = 1; i < 2 * n; i++) { const a = -Math.PI / 2 + i / (2 * n) * Math.PI; prof.push([R * Math.cos(a), R + R * Math.sin(a)]) }
            prof.push([0, d])
            return result([revolved(prof, seg, 'foot')], {floor: anchor([0, 0, 0], [0, -1, 0]), top: anchor([0, d, 0], [0, 1, 0])}, 45)
        }
        if (type === 'levelling') {
            const t = 0.25 * d, stem = 0.27 * d, h = 1.2 * d
            const shells = [
                revolved([[0, 0], [R, 0], [R, t * 0.6], [R * 0.8, t], [0, t]], seg, 'base'),
                revolved([[0, t], [stem / 2, t], [stem / 2, h], [0, h]], pick(p.lod, [12, 8, 6]), 'stem'),
            ]
            return result(shells, {floor: anchor([0, 0, 0], [0, -1, 0]), top: anchor([0, h, 0], [0, 1, 0])}, 40)
        }
        const h = 0.3 * d
        const prof: [number, number][] = [[0, 0], [R * 0.85, 0]]
        for (let i = 1; i <= n; i++) { const a = i / n * Math.PI / 2; prof.push([R * 0.85 + R * 0.15 * Math.sin(a), h * 0.5 * (1 - Math.cos(a))]) }
        prof.push([R, h], [0, h])
        return result([revolved(prof, seg, 'foot')], {floor: anchor([0, 0, 0], [0, -1, 0]), top: anchor([0, h, 0], [0, 1, 0])}, 40)
    },
}
