/**
 * The building kit's shared rules and parts (kit-set.spec.md section 0): the grid, the storey, the wall's layers, the
 * openings, and the railing every guard of the kit uses (railing, balcony, stairs).
 *
 * Frame of a wall piece: x along the wall, y up from the floor, z out of the wall (the wall's centre line at z = 0, its
 * outside face at +T/2). A product that goes in a wall (door, window, shutters, awning) uses the same origin, so it is
 * placed with the same transform as its wall panel.
 */
import {MM, IN} from '../lib.mjs'

export const GRID = 1.0, PANEL = 2.0, STOREY = 3.0, T = 0.2 // (chosen) kit rules
export const SIDING_T = 14 * MM, SIDING_EXPOSE = 5 * IN, DRYWALL = 12.5 * MM // lap siding (chosen) and drywall

/** a 36 x 80 in door: its rough opening is 38 x 82 in (listings) */
export const DOOR = {w: 36 * IN, h: 80 * IN, t: 1.75 * IN, ro: [38 * IN, 82 * IN]}
/** a 36 x 60 in double-hung window: rough opening 1/2 in over the unit (chosen), sill at 0.9 m (chosen) */
export const WINDOW = {w: 36 * IN, h: 60 * IN, ro: [36.5 * IN, 60.5 * IN], sill: 0.9}

/** the rough opening of each wall variant, [x0, y0, x1, y1] */
export function openingOf(variant) {
    if (variant === 'door') return [-DOOR.ro[0] / 2, 0, DOOR.ro[0] / 2, DOOR.ro[1]]
    if (variant === 'window') return [-WINDOW.ro[0] / 2, WINDOW.sill, WINDOW.ro[0] / 2, WINDOW.sill + WINDOW.ro[1]]
    return null
}

/**
 * The siding's section [z, y] as a sawtooth: each course is thick at its bottom edge and thin at its top, where the
 * course above laps over it. `face` is the sheathing face it is nailed to.
 */
export function sidingSection(face, h, lod) {
    if (lod > 0) return [[face, 0], [face + SIDING_T, 0], [face + SIDING_T, h], [face, h]]
    const pts = [[face, 0]]
    const n = Math.ceil(h / SIDING_EXPOSE)
    for (let k = 0; k < n; k++) {
        const y0 = k * SIDING_EXPOSE, y1 = Math.min(h, y0 + SIDING_EXPOSE)
        pts.push([face + SIDING_T, y0], [face + 4 * MM + (SIDING_T - 4 * MM) * (1 - (y1 - y0) / SIDING_EXPOSE), y1])
    }
    pts.push([face, h])
    return pts
}

/**
 * A guard (railing) from x0 to x1 along x at z, standing on y0: posts at the ends that are asked for, a top rail, a
 * bottom rail and square balusters spaced so a 4 in sphere does not pass (IRC R312.1.3). Returns the baluster names.
 */
export function railing(b, prefix, {x0, x1, z = 0, y0 = 0, height = 42 * IN, posts = [true, false], slot = 'steel-dark', flatFrom = 2}) {
    const lod = b.lod
    const POST = 50 * MM, TOP = [60 * MM, 40 * MM], BOT = [40 * MM, 40 * MM], BAL = 20 * MM, LIFT = 50 * MM
    const a = posts[0] ? x0 + POST : x0, c = posts[1] ? x1 - POST : x1
    if (posts[0]) b.box(`${prefix}post-0`, slot, [x0, y0, z - POST / 2], [x0 + POST, y0 + height, z + POST / 2], {round: 2 * MM})
    if (posts[1]) b.box(`${prefix}post-1`, slot, [x1 - POST, y0, z - POST / 2], [x1, y0 + height, z + POST / 2], {round: 2 * MM})
    b.box(`${prefix}top`, slot, [a, y0 + height - TOP[1], z - TOP[0] / 2], [c, y0 + height, z + TOP[0] / 2], {round: 3 * MM})
    b.box(`${prefix}bottom`, slot, [a, y0 + LIFT, z - BOT[0] / 2], [c, y0 + LIFT + BOT[1], z + BOT[0] / 2])
    if (posts[0]) { b.contact(`${prefix}top`, `${prefix}post-0`, 'x'); b.contact(`${prefix}bottom`, `${prefix}post-0`, 'x') }
    const names = []
    if (lod < flatFrom) {
        // n balusters with equal gaps under 100 mm (the 4 in sphere is 101.6)
        const span = c - a, n = Math.ceil((span - 100 * MM) / (BAL + 100 * MM))
        const gap = (span - n * BAL) / (n + 1)
        for (let i = 0; i < n; i++) {
            const bx = a + gap + i * (BAL + gap), name = `${prefix}baluster-${i}`
            b.box(name, slot, [bx, y0 + LIFT + BOT[1], z - BAL / 2], [bx + BAL, y0 + height - TOP[1], z + BAL / 2])
            b.contact(name, `${prefix}bottom`); b.contact(`${prefix}top`, name)
            names.push(name)
        }
    } else {
        // from `flatFrom`: the balusters as one thin panel (a few pixels apart at that level's distance)
        b.box(`${prefix}infill`, slot, [a, y0 + LIFT + BOT[1], z - 4 * MM], [c, y0 + height - TOP[1], z + 4 * MM])
        b.contact(`${prefix}infill`, `${prefix}bottom`); b.contact(`${prefix}top`, `${prefix}infill`)
    }
    return {names, a, c, POST}
}
