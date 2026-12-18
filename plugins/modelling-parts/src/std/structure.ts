/**
 * Structures made of sections: rectangular frames (mitred or butt-jointed), posts with caps and base plates, and
 * rails bent along a path. Metres. One material each: a frame of steel tube is one part.
 */

import type {PartDefinition, Vec3} from '../types'
import {centreAt, circle, filletPath, loft, pick, place, PLAN_Y, rect, revolved, rotateY, rotateZ, Shell, swept, translate} from './geom'
import {sectionOutline, SectionParams, sectionShell} from './profile'
import {anchor, MM, num, positive, result, schema, str} from './schema'

const SECTION_PROPS = {
    shape: str('Section shape (as profile/section).', ['round-tube', 'square-tube', 'rect-tube', 'round-bar', 'square-bar', 'flat-bar', 'angle', 'channel', 'i-beam']),
    size: str('A named standard size (as profile/section).'),
    d: num('Outer diameter, metres.'), b: num('Width, metres.'), h: num('Height, metres.'), t: num('Wall thickness, metres.'),
}

type SectionPick = Pick<SectionParams, 'shape' | 'size' | 'd' | 'b' | 'h' | 't'>

// ---- frame

export interface FrameParams extends SectionPick {
    width: number
    height: number
    joint?: 'mitre' | 'butt'
    lod?: number
}

/**
 * A rectangular frame standing in the x-y plane: outer `width` along x, `height` up +y from 0, the section's depth
 * along z. Mitred corners (picture frame, window) or butt joints (the stiles run full height, the rails between them).
 */
export const frame: PartDefinition<FrameParams> = {
    id: 'structure/frame',
    title: 'Rectangular frame of a section',
    tags: ['frame', 'window frame', 'door frame', 'gate', 'panel frame', 'picture frame', 'table apron'],
    params: schema({...SECTION_PROPS, width: num('Outer width along x, metres.'), height: num('Outer height up +y, metres.'),
        joint: str('mitre (45 degree corners) or butt (stiles full height). Default mitre.', ['mitre', 'butt'])}, ['shape', 'width', 'height']),
    build(p) {
        const W = positive('width', p.width), H = positive('height', p.height)
        const sec = {shape: p.shape, size: p.size, d: p.d, b: p.b, h: p.h, t: p.t, lod: p.lod} as SectionParams
        const w = sectionOutline({...sec, length: 1}).width // the member's face width in the frame's plane
        if (2 * w >= Math.min(W, H)) throw new Error('frame: the section is wider than half the frame')
        const mitre = (p.joint ?? 'mitre') === 'mitre'
        // a member along +y, its section width along x; a +45 degree mitre makes its outer edge (local -x) the long
        // one: a member of length L has an outer edge of L + w and an inner edge of L - w
        const member = (len: number, m: boolean) => sectionShell({...sec, length: len, mitreStart: m ? 45 : 0, mitreEnd: m ? 45 : 0}, 'frame')
        const shells: Shell[] = []
        const stile = member(mitre ? H - w : H, mitre)
        // left stile: outer edge at x = -W/2; right stile: the same turned half round about y
        shells.push(centreAt(stile, [-W / 2 + w / 2, H / 2, 0]))
        shells.push(centreAt(rotateY(stile, Math.PI), [W / 2 - w / 2, H / 2, 0]))
        const railLen = mitre ? W - w : W - 2 * w
        const rail = rotateZ(member(railLen, mitre), Math.PI / 2) // along x, outer edge towards -y
        shells.push(centreAt(rail, [0, w / 2, 0]))
        shells.push(centreAt(rotateZ(rail, Math.PI), [0, H - w / 2, 0]))
        return result(shells, {
            bottom: anchor([0, 0, 0], [0, -1, 0]), top: anchor([0, H, 0], [0, 1, 0]),
            opening: anchor([0, H / 2, 0], [0, 0, 1]),
        }, 35)
    },
}

// ---- post

export interface PostParams extends SectionPick {
    height: number
    cap?: 'none' | 'flat' | 'dome' | 'ball' | 'pyramid'
    basePlate?: number
    basePlateThickness?: number
    lod?: number
}

/** A post standing up +y from the ground: round or square section, a cap, and an optional square base plate. */
export const post: PartDefinition<PostParams> = {
    id: 'structure/post',
    title: 'Post with cap and base plate',
    tags: ['post', 'bollard', 'pole', 'column', 'newel', 'fence post', 'sign post'],
    params: schema({...SECTION_PROPS, height: num('Height of the post body up +y, metres (the cap sits on top).'),
        cap: str('Cap on top. Default flat for tubes, none for bars.', ['none', 'flat', 'dome', 'ball', 'pyramid']),
        basePlate: num('Side of a square base plate, metres; 0 for none. Default 0.'),
        basePlateThickness: num('Base plate thickness, metres. Default 8 mm.')}, ['shape', 'height']),
    build(p) {
        const H = positive('height', p.height)
        if (!['round-tube', 'round-bar', 'square-tube', 'square-bar'].includes(p.shape)) throw new Error('post: shape must be round or square (tube or bar)')
        const round = p.shape.startsWith('round')
        const sec = {shape: p.shape, size: p.size, d: p.d, b: p.b, h: p.h, t: p.t, lod: p.lod} as SectionParams
        const dims = sectionOutline({...sec, length: 1})
        const w = dims.width
        const bp = p.basePlate ?? 0, bt = bp > 0 ? (p.basePlateThickness ?? 8 * MM) : 0
        const shells: Shell[] = [translate(sectionShell({...sec, length: H, ends: 'closed'}, 'post'), [0, bt, 0])]
        const top = bt + H
        const cap = p.cap ?? (p.shape.endsWith('tube') ? 'flat' : 'none')
        const seg = pick(p.lod, [32, 16, 8])
        let capTop = top
        if (cap === 'flat') {
            const t = Math.max(3 * MM, w * 0.04), o = Math.min(2 * MM, w * 0.03)
            shells.push(round ? revolved([[0, top], [w / 2 + o, top], [w / 2 + o, top + t], [0, top + t]], seg, 'cap')
                : loft([place(rect(w + 2 * o, w + 2 * o), PLAN_Y, top), place(rect(w + 2 * o, w + 2 * o), PLAN_Y, top + t)], {group: 'cap'}))
            capTop = top + t
        } else if (cap === 'dome' && round) {
            const n = pick(p.lod, [8, 4, 2]), r = w / 2
            const prof: [number, number][] = [[0, top]]
            for (let k = 0; k <= n; k++) { const a = k / n * Math.PI / 2; prof.push([r * Math.cos(a), top + r * 0.6 * Math.sin(a)]) }
            prof[prof.length - 1] = [0, top + r * 0.6]
            shells.push(revolved(prof, seg, 'cap'))
            capTop = top + r * 0.6
        } else if (cap === 'ball') {
            const r = w * 0.6, n = pick(p.lod, [12, 8, 4])
            const neck = w * 0.3
            const prof: [number, number][] = [[0, top], [neck, top], [neck, top + r * 0.4]]
            const cy = top + r * 0.4 + r
            for (let k = 1; k < n; k++) { const a = -Math.PI / 2 + k / n * Math.PI; prof.push([r * Math.cos(a), cy + r * Math.sin(a)]) }
            prof.push([0, cy + r])
            shells.push(revolved(prof, seg, 'cap'))
            capTop = cy + r
        } else if (cap === 'pyramid' || (cap === 'dome' && !round)) {
            const rise = w * 0.35
            // a square pyramid: the base ring and a tiny top ring (a loft needs equal rings; the apex is 0.1 mm across)
            shells.push(loft([place(rect(w, w), PLAN_Y, top), place(rect(0.1 * MM, 0.1 * MM), PLAN_Y, top + rise)], {group: 'cap'}))
            capTop = top + rise
        }
        if (bp > 0) shells.push(loft([place(rect(bp, bp), PLAN_Y, 0), place(rect(bp, bp), PLAN_Y, bt)], {group: 'base'}))
        return result(shells, {
            base: anchor([0, 0, 0], [0, -1, 0]), top: anchor([0, capTop, 0], [0, 1, 0]),
            side: anchor([w / 2, bt + H / 2, 0], [1, 0, 0]),
        }, round ? 40 : 30)
    },
}

// ---- rail

export interface RailParams {
    points: Vec3[]
    shape?: 'round' | 'square'
    d?: number
    bendRadius?: number
    segments?: number
    bendSteps?: number
    lod?: number
}

/** A round or square bar bent along a polyline (handrail, grab bar, hairpin, D handle), corners bent to a radius. */
export const rail: PartDefinition<RailParams> = {
    id: 'structure/rail',
    title: 'Rail or rod bent along a path',
    tags: ['rail', 'handrail', 'rod', 'bar', 'grab bar', 'hoop', 'bent tube'],
    params: schema({
        points: {type: 'array', description: 'The path, [[x, y, z], ...] in metres, at least two points.', items: {type: 'array'}},
        shape: str('Section: round or square. Default round.', ['round', 'square']),
        d: num('Diameter or side, metres. Default 42.4 mm (a common handrail tube).'),
        bendRadius: num('Bend radius at the corners, metres. Default 2 x d.'),
        segments: {type: 'integer', description: 'Points round a round section (overrides the LOD default 24 / 12 / 6).', minimum: 3},
        bendSteps: {type: 'integer', description: 'Segments per bend (overrides the LOD default 8 / 4 / 2).', minimum: 1},
    }, ['points']),
    build(p) {
        if (!Array.isArray(p.points) || p.points.length < 2) throw new Error('rail: points needs at least two [x, y, z]')
        const d = p.d ?? 42.4 * MM
        const path = filletPath(p.points as Vec3[], p.bendRadius ?? 2 * d, p.bendSteps ?? pick(p.lod, [8, 4, 2]))
        const profile = (p.shape ?? 'round') === 'round' ? circle(d / 2, p.segments ?? pick(p.lod, [24, 12, 6])) : rect(d, d)
        const shell = swept(path, profile, {group: 'rail'})
        const first = p.points[0], last = p.points[p.points.length - 1]
        return result([shell], {start: anchor(first as Vec3, [0, 0, 0]), end: anchor(last as Vec3, [0, 0, 0])}, 40)
    },
}
