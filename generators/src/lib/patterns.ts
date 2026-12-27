/**
 * Pattern shapes of the texture and material generators, in a cell's coordinates: a soft edge (antialiased over about
 * a pixel), brick and tile cells with their mortar, hexagon cells. Each returns 0 in the joint (mortar, grout) and 1
 * inside, with a soft step of `soft` cells, and the cell's index (for its own shade).
 */
import {smoothstep} from './pixels.js'

/** 1 inside a cell of size 1 at a distance over `gap` / 2 from its edges, 0 in the gap, soft over `soft` */
export function inset(fx: number, fy: number, gapX: number, gapY: number, soft: number): number {
    const dx = Math.min(fx, 1 - fx) - gapX / 2, dy = Math.min(fy, 1 - fy) - gapY / 2
    return smoothstep(-soft, soft, Math.min(dx, dy))
}

/**
 * The brick a point is in: `rows` courses, `columns` bricks a course, every other course shifted by `offset` of a brick;
 * [inside 0..1, brick column, brick row, the point's distance to the brick's edge in bricks]
 */
export function brick(u: number, v: number, columns: number, rows: number, offset: number, mortar: number, soft: number): [number, number, number, number] {
    const y = v * rows, row = Math.floor(y)
    const x = u * columns + (row % 2 ? offset : 0), col = Math.floor(x)
    const fx = x - col, fy = y - row
    // the mortar the same width in both directions: in the texture's units, a brick is 1/columns wide and 1/rows high
    const gx = mortar * columns, gy = mortar * rows
    const edge = Math.min(Math.min(fx, 1 - fx) / columns, Math.min(fy, 1 - fy) / rows)
    return [inset(fx, fy, gx, gy, soft * Math.max(columns, rows)), ((col % columns) + columns) % columns, row, edge]
}

/**
 * The hexagon a point is in (pointy-top hexagons, `count` across): [the distance from its centre to its edge in 0..1 (1
 * at the centre), its column (0 to count - 1, the same on both sides of the left and right edges), its row]. The pattern
 * repeats across, not up: rows are 0.866 of a hexagon's width apart
 */
export function hexagon(u: number, v: number, count: number): [number, number, number] {
    // axial hexagon grid (Red Blob Games' "Hexagonal Grids" conversions): a hexagon of width 1/count
    const w = 1 / count, size = w / Math.sqrt(3)
    const qf = (Math.sqrt(3) / 3 * u - v / 3) / size, rf = (2 / 3 * v) / size
    // cube rounding
    let q = Math.round(qf), r = Math.round(rf), s = Math.round(-qf - rf)
    const dq = Math.abs(q - qf), dr = Math.abs(r - rf), ds = Math.abs(s + qf + rf)
    if (dq > dr && dq > ds) q = -r - s; else if (dr > ds) r = -q - s; else s = -q - r
    // the centre, and the distance to the edge (a hexagon's apothem is size * sqrt(3) / 2)
    const cx = size * Math.sqrt(3) * (q + r / 2), cy = size * 1.5 * r
    const px = Math.abs(u - cx), py = Math.abs(v - cy)
    const d = Math.max(px, px * 0.5 + py * Math.sqrt(3) / 2)
    const apothem = size * Math.sqrt(3) / 2
    // the column wrapped like the rectangles': the hexagon one repeat to the right (u + 1) is q + count, the same tile
    return [1 - d / apothem, ((q % count) + count) % count, r]
}
