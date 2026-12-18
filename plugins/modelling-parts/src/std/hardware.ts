/**
 * Hardware: butt hinges at template sizes, handles (bar, D, lever) and knobs. Metres. The hinge's `pin` anchor is
 * the pivot axis for a moving part (a door turning on its hinges).
 */

import type {PartDefinition, Vec3} from '../types'
import {circle, filletPath, loft, pick, place, PLAN_Y, rect, revolved, rotateY, Shell, swept, transformShell, translate} from './geom'
import {anchor, MM, num, positive, result, schema, sized, str} from './schema'
import {BUTT_HINGE_A156_7} from './standards'

const IN = 25.4 * MM

export interface HingeParams {size?: string, height?: number, width?: number, gauge?: number, knuckles?: number, angle?: number, lod?: number}

/**
 * A butt hinge standing up +y from 0: the knuckles round the pin on the y axis, leaf A along +x, leaf B at `angle`
 * from it (180, the default, lies flat open; 90 is a door at a right angle). Sizes are BHMA template sizes in inches
 * ('3.5x3.5', '4x4', '4.5x4.5', '4.5x4.5 heavy').
 */
export const hinge: PartDefinition<HingeParams> = {
    id: 'hardware/hinge',
    title: 'Butt hinge (BHMA template sizes)',
    tags: ['hinge', 'butt hinge', 'door hinge', 'gate hinge', 'pivot'],
    params: schema({
        size: str('Template size, inches: "3.5x3.5", "4x4", "4.5x4.5" (standard weight) or "4.5x4.5 heavy" (Hager tables, ANSI A156.7).'),
        height: num('Leaf height along y, metres (overrides the size).'),
        width: num('Open width across both leaves, metres (overrides the size).'),
        gauge: num('Leaf thickness, metres (overrides the size).'),
        knuckles: {type: 'integer', description: 'Knuckle count, odd. Default from the size, else 5.'},
        angle: num('Angle between the leaves, degrees: 180 flat open, 90 square. Default 180.'),
    }),
    build(p) {
        const table = Object.fromEntries(BUTT_HINGE_A156_7.map(r => [r.size, r]))
        // '4.5x4.5' alone means the standard weight
        const row = p.size ? sized('butt hinge', table, table[p.size] ? p.size : `${p.size} std`) : undefined
        // the table is in mm
        const H = p.height ?? (row ? row.height * MM : 4 * IN), W = p.width ?? (row ? row.width * MM : 4 * IN)
        const g = p.gauge ?? (row ? row.gauge * MM : 0.129 * IN)
        const kn = p.knuckles ?? row?.knuckles ?? 5
        // the maker tables give no pin diameter: 1/4 in is assumed (one maker's listing), not a standard value
        const pinR = (row?.pinDia ? row.pinDia * MM : 0.25 * IN) / 2
        const kr = pinR + g // knuckle outer radius: a leaf rolled round the pin
        const seg = pick(p.lod, [20, 12, 8])
        const gap = 0.5 * MM
        const shells: Shell[] = []
        const kh = (H - (kn - 1) * gap) / kn
        for (let i = 0; i < kn; i++) {
            const y0 = i * (kh + gap)
            shells.push(loft([place(circle(kr, seg), PLAN_Y, y0), place(circle(kr, seg), PLAN_Y, y0 + kh)], {group: 'knuckle'}))
        }
        // the pin's heads (buttons) above and below the knuckles
        const tip = (y: number, dir: number) => revolved([[0, y], [kr * 0.9, y], [kr * 0.9, y + dir * g * 1.5], [0, y + dir * g * 2.5]], seg, 'pin')
        shells.push(tip(H, 1), tip(0, -1))
        // a leaf: from the pin axis (its root hidden in the knuckles) out to W/2, thickness g, flush with the knuckle
        // on +z, as a leaf rolled round the pin is
        const leafW = W / 2
        const LEAF = {A: [1, 0, 0] as Vec3, B: [0, 0, 1] as Vec3, C: [0, 1, 0] as Vec3}
        const leaf = loft([place(rect(leafW, g), LEAF, 0), place(rect(leafW, g), LEAF, H)], {group: 'leaf'})
        const a = translate(leaf, [leafW / 2, 0, kr - g / 2])
        // leaf B: leaf A mirrored across the pin (both leaves flush on the same face when the hinge lies flat open),
        // then turned about the pin as the hinge closes from 180 degrees
        const angle = (p.angle ?? 180) * Math.PI / 180
        shells.push(a, rotateY(transformShell(a, q => [-q[0], q[1], q[2]]), angle - Math.PI))
        return result(shells, {
            pin: anchor([0, H / 2, 0], [0, 1, 0]),
            leafA: anchor([leafW / 2, H / 2, kr], [0, 0, 1]),
        }, 40)
    },
}

export interface HandleParams {type?: 'bar' | 'd' | 'lever', centres?: number, length?: number, d?: number, projection?: number, lod?: number}

/**
 * A handle on a surface at y = 0, protruding +y: bar (a round bar on two standoffs, `centres` apart along x), D (a
 * round rod bent into a D) or lever (a rose, a neck and a lever along +x, for doors).
 */
export const handle: PartDefinition<HandleParams> = {
    id: 'hardware/handle',
    title: 'Handle: bar pull, D pull or door lever',
    tags: ['handle', 'pull', 'bar handle', 'D handle', 'lever', 'door handle', 'drawer pull'],
    params: schema({
        type: str('bar, d or lever. Default bar.', ['bar', 'd', 'lever']),
        centres: num('Hole centres along x, metres (bar, d). Default 128 mm.'),
        length: num('Overall length along x, metres (bar: default centres + 2 d x 2; lever: default 130 mm).'),
        d: num('Rod diameter, metres. Default 12 mm (bar, d), 18 mm (lever).'),
        projection: num('How far it stands off the surface, metres. Default 35 mm (bar, d), 55 mm (lever).'),
    }),
    build(p) {
        const type = p.type ?? 'bar', seg = pick(p.lod, [20, 12, 8])
        const shells: Shell[] = []
        if (type === 'lever') {
            const d = p.d ?? 18 * MM, P = p.projection ?? 55 * MM, L = p.length ?? 130 * MM
            const rose = 52 * MM / 2, rt = 8 * MM
            shells.push(revolved([[0, 0], [rose, 0], [rose, rt * 0.6], [rose * 0.85, rt], [0, rt]], seg, 'rose'))
            shells.push(revolved([[0, rt], [d * 0.55, rt], [d * 0.5, P], [0, P]], seg, 'neck'))
            const path = filletPath([[0, P - d / 2, 0], [L, P - d / 2, 0]], 0, 0)
            shells.push(swept(path, circle(d / 2, seg), {group: 'lever'}))
            return result(shells, {surface: anchor([0, 0, 0], [0, -1, 0]), spindle: anchor([0, 0, 0], [0, 1, 0])}, 40)
        }
        const C = positive('centres', p.centres ?? 128 * MM), d = p.d ?? 12 * MM, P = positive('projection', p.projection ?? 35 * MM)
        if (type === 'd') {
            const path = filletPath([[-C / 2, 0, 0], [-C / 2, P, 0], [C / 2, P, 0], [C / 2, 0, 0]], Math.min(P * 0.5, C * 0.25), pick(p.lod, [8, 4, 2]))
            shells.push(swept(path, circle(d / 2, seg), {group: 'handle'}))
        } else {
            const L = p.length ?? C + 4 * d
            shells.push(swept([[-L / 2, P - d / 2, 0], [L / 2, P - d / 2, 0]], circle(d / 2, seg), {group: 'handle'}))
            for (const x of [-C / 2, C / 2]) shells.push(translate(revolved([[0, 0], [d * 0.5, 0], [d * 0.5, P - d / 2], [0, P - d / 2]], seg, 'standoff'), [x, 0, 0]))
        }
        return result(shells, {surface: anchor([0, 0, 0], [0, -1, 0]), grip: anchor([0, P, 0] as Vec3, [0, 1, 0])}, 40)
    },
}

export interface KnobParams {d: number, depth?: number, neck?: number, lod?: number}

/** A mushroom knob on a surface at y = 0: a rounded head of diameter `d` on a narrower neck. */
export const knob: PartDefinition<KnobParams> = {
    id: 'hardware/knob',
    title: 'Knob (cabinet or door)',
    tags: ['knob', 'pull', 'cabinet knob', 'door knob'],
    params: schema({
        d: num('Head diameter, metres.'),
        depth: num('Projection from the surface, metres. Default d x 0.9.'),
        neck: num('Neck diameter, metres. Default d x 0.45.'),
    }, ['d']),
    build(p) {
        const R = positive('d', p.d) / 2, D = p.depth ?? 1.8 * R, rn = (p.neck ?? 0.9 * R) / 2
        const n = pick(p.lod, [6, 3, 2])
        const base = rn * 1.4, headY = D * 0.45
        const prof: [number, number][] = [[0, 0], [base, 0], [rn, D * 0.15], [rn, headY]]
        // the head: up the underside to the rim, then a dome over the top
        for (let i = 1; i <= n; i++) { const a = -Math.PI / 2 + i / n * Math.PI / 2; prof.push([rn + (R - rn) * Math.cos(a), headY + (D - headY) * 0.4 * (1 + Math.sin(a))]) }
        for (let i = 1; i < n; i++) { const a = i / n * Math.PI / 2; prof.push([R * Math.cos(a), headY + (D - headY) * (0.4 + 0.6 * Math.sin(a))]) }
        prof.push([0, D])
        return result([revolved(prof, pick(p.lod, [28, 16, 8]), 'knob')], {surface: anchor([0, 0, 0], [0, -1, 0]), top: anchor([0, D, 0], [0, 1, 0])}, 45)
    },
}
