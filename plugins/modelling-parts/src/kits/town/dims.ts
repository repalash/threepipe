/**
 * The town kit's module: one grid cell is a storey of a house, `CELL` wide and deep and `STOREY` tall, cut into four
 * quarter tiles of `QUARTER` x `QUARTER` (see SOURCES.md for where each number comes from). Metres, y up.
 *
 * Cell (i, j, k) has its centre at (i * CELL, j * STOREY, k * CELL) on its floor: x and z are plan, j is the level.
 */

/** Plan size of a cell: 3.6 m, so a one-cell straight stair rises a storey within private-stair limits (16 x 225 mm goings). */
export const CELL = 3.6
/** Floor-to-floor height: 2.7 m clear room + 0.3 m floor. */
export const STOREY = 3.0
/** Half a cell: the length of one wall bay (leg) and the side of a quarter tile. */
export const QUARTER = CELL / 2

/** Wall thickness (a 300 mm masonry wall); corner posts are `WALL` x `WALL`. */
export const WALL = 0.3

/** Window opening: width x height, sill above the floor. */
export const WINDOW = {width: 0.8, height: 1.4, sill: 0.9}
/** Window frame: face width of the outer frame and of the cross bars, depth through the wall. */
export const FRAME = {bar: 0.06, mullion: 0.05, depth: 0.07}
/** Double glazing unit thickness (4-16-4). */
export const GLASS = 0.024
/** Door opening: a 36 in leaf in its frame gives more than 32 in clear; 2.2 m high leaves 78 in clear under the head. */
export const DOOR = {width: 0.95, height: 2.2, leaf: 0.05}

/** Ground plinth: height and projection in front of the wall face. */
export const PLINTH = {height: 0.45, projection: 0.06}

/** Pitched roofs: slope in degrees, slab thickness (tiles on rafters), eave and verge overhangs. */
export const ROOF = {pitch: 40, thickness: 0.18, eave: 0.35, verge: 0.2}
/** Flat roof: slab thickness; parapet guard height above the slab (1.1 m for roof edges and external balconies). */
export const TERRACE = {thickness: 0.2, guard: 1.1}

/** Under a cell that sits over an empty one: square pillars at the corners, a semicircular arch between them, and a soffit slab. */
export const ARCADE = {pillar: 0.45, spring: 1.2, soffit: 0.25}

/** One-cell straight stair from the ground to a flat roof: risers and width. */
export const STAIR = {risers: 16, width: 1.2}

/** Balcony: width along the wall, depth out of it, slab and balustrade. */
export const BALCONY = {width: 1.4, depth: 0.9, slab: 0.15, rail: 0.1, guard: 1.1}

/** Chimney stack: plan size, cap, and the clearances it keeps (0.9 m above where it leaves the roof, 0.6 m above the ridge). */
export const CHIMNEY = {size: 0.6, cap: 0.08, capOver: 0.06, aboveRoof: 0.915, aboveRidge: 0.61}

export const slope = (pitch = ROOF.pitch) => Math.tan(pitch * Math.PI / 180)
/** Height of a pitched roof's top surface above the wall tops at its ridge or plateau. */
export const ridgeHeight = (pitch = ROOF.pitch, thickness = ROOF.thickness) => thickness + slope(pitch) * QUARTER
