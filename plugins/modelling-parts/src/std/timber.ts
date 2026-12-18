/** Timber: a dressed board or post at its real (not nominal) size, with eased edges and square or chamfered ends. */

import type {PartDefinition} from '../types'
import {loft, pick, place, PLAN_Y, rect} from './geom'
import {anchor, MM, num, positive, result, schema, sized, str} from './schema'
import {LUMBER_PS20_DRY} from './standards'

export interface BoardParams {
    size?: string
    thickness?: number
    width?: number
    length: number
    edgeRadius?: number
    ends?: 'square' | 'chamfer'
    endChamfer?: number
    lod?: number
}

/**
 * A board, plank or square post: `width` along x, `thickness` along z, `length` up +y from 0 (lay it down with the
 * placement). A nominal size ('2x4', '1x6') gives the dry dressed size of the US softwood standard (a 2x4 is
 * 38 x 89 mm). Long edges eased by `edgeRadius`.
 */
export const board: PartDefinition<BoardParams> = {
    id: 'timber/board',
    title: 'Board, plank or timber post',
    tags: ['board', 'plank', 'lumber', 'timber', 'slat', 'stud', 'joist', 'rail', 'picket'],
    params: schema({
        size: str('Nominal US softwood size, dry dressed: 1x2 .. 1x12, 2x2 .. 2x12, 4x4, 6x6.'),
        thickness: num('Thickness along z, metres (overrides the size).'),
        width: num('Width along x, metres (overrides the size).'),
        length: num('Length up +y, metres.'),
        edgeRadius: num('Radius of the eased long edges, metres; 0 for sharp. Default 3 mm (an eased edge), at most a quarter of the thickness.'),
        ends: str('square or chamfer (all round the end). Default square.', ['square', 'chamfer']),
        endChamfer: num('End chamfer, metres. Default 5 mm.'),
    }, ['length']),
    build(p) {
        const row = p.size ? sized('lumber', LUMBER_PS20_DRY, p.size) : undefined
        const T = p.thickness ?? (row ? row.thickness * MM : undefined), W = p.width ?? (row ? row.width * MM : undefined)
        if (!T || !W) throw new Error('board needs a size ("2x4") or thickness and width')
        const L = positive('length', p.length)
        const e = Math.min(p.edgeRadius ?? 3 * MM, T / 4, W / 4)
        // eased edges as quarter rounds (LOD 2: a single chamfer); no radius: sharp corners
        const corner = e > 0 ? pick(p.lod, [3, 1, 1]) : 0
        const ring = (inset: number, y: number) => place(e > 0 ? rect(W - 2 * inset, T - 2 * inset, Math.max(e - inset, 1e-6), corner) : rect(W - 2 * inset, T - 2 * inset), PLAN_Y, y)
        const c = (p.ends ?? 'square') === 'chamfer' ? Math.min(p.endChamfer ?? 5 * MM, T / 3, L / 4) : 0
        const rings = c > 0 ? [ring(c, 0), ring(0, c), ring(0, L - c), ring(c, L)] : [ring(0, 0), ring(0, L)]
        return result([loft(rings, {group: 'board'})], {
            bottom: anchor([0, 0, 0], [0, -1, 0]), top: anchor([0, L, 0], [0, 1, 0]),
            face: anchor([0, L / 2, -T / 2], [0, 0, -1]), edge: anchor([W / 2, L / 2, 0], [1, 0, 0]),
        }, 30)
    },
}
