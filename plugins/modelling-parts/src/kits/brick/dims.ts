/**
 * Dimensions of the stud-brick system, metres. Sources in SOURCES.md; where a value is derived rather than read, the
 * derivation is written next to it. Values marked "own" are this kit's choice where no public reference gives one.
 */

const MM = 0.001

/** Stud pitch: centre to centre of neighbouring studs, and the module of every footprint (SOURCES 1, 2). */
export const PITCH = 8 * MM
/** Height of a brick without its studs (SOURCES 1, 2). */
export const BRICK_H = 9.6 * MM
/** Height of a plate: a third of a brick (SOURCES 1, 2). */
export const PLATE_H = 3.2 * MM
/** Clearance on every outer face: a 2-stud brick is 15.8 mm long, so neighbours sit 0.2 mm apart (SOURCES 1, 3). */
export const GAP = 0.1 * MM
/** Stud diameter and height (SOURCES 1: 4.8 mm, 1.7 mm; SOURCES 2 measures 4.9 mm, 1.8 mm). */
export const STUD_D = 4.8 * MM
export const STUD_H = 1.7 * MM
/**
 * Side wall: a stud of the part below touches the inside of the wall (SOURCES 4, the three-point contact), so the wall
 * is half a pitch less the clearance less the stud radius: 4 - 0.1 - 2.4 = 1.5 mm (SOURCES 1 gives 1.5 mm).
 */
export const WALL = PITCH / 2 - GAP - STUD_D / 2
/** Thickness of the top over the cavity (own: 1.0 mm). */
export const TOP = 1.0 * MM
/**
 * Under-side tube between four studs: inside diameter equal to the stud diameter (SOURCES 4, claim 2); outside
 * touching the four studs round it, so its radius plus a stud's radius is half the pitch diagonal:
 * 8 sqrt(2) - 4.8 = 6.51 mm (SOURCES 4 geometry; SOURCES 1 gives 6.31 mm from a 5 mm stud).
 */
export const TUBE_OD = PITCH * Math.SQRT2 - STUD_D
export const TUBE_ID = STUD_D
/** Post under a one-stud-wide part, between two studs it touches: 8 - 4.8 = 3.2 mm (SOURCES 2 measures 3.1 mm). */
export const POST_D = PITCH - STUD_D

/** Bearing hole of the beam family (SOURCES 2: 4.9 mm) and its centre above the base of a studded beam (5.8 mm). */
export const HOLE_D = 4.9 * MM
export const HOLE_Y = 5.8 * MM
/** Counterbore round a round hole, at both faces of a studless beam (SOURCES 2: 6.2 mm across, 0.8 mm deep). */
export const COUNTERBORE_D = 6.2 * MM
export const COUNTERBORE_DEPTH = 0.8 * MM
/** Studless beam: thickness along its holes (SOURCES 2: 7.4 mm) and width (own: 7.8 mm, a brick's width). */
export const BEAM_T = 7.4 * MM
export const BEAM_W = 7.8 * MM
/** Cross axle: diameter (SOURCES 2: 4.8 mm) and arm width (own: 1.8 mm). The cross hole is 0.1 mm larger all round. */
export const AXLE_D = 4.8 * MM
export const AXLE_ARM = 1.8 * MM
export const AXLE_HOLE_CLEAR = 0.1 * MM
/** Pin: shaft as the axle diameter, a collar of the counterbore's size (own: 6.2 x 1.6 mm, it sits in both counterbores). */
export const PIN_D = 4.8 * MM
export const PIN_COLLAR_D = 6.2 * MM
export const PIN_COLLAR_W = 1.6 * MM

/** Connector size classes. */
export const STUD_SIZE = 'stud'
export const AXLE_SIZE = 'std'

/**
 * Wheel sizes (own module, metres): tyre outer diameter, rim (tyre seat) diameter and width. The name is
 * `<tyre diameter mm>x<width mm>`.
 */
export const WHEEL_SIZES: Record<string, {tyre: number, rim: number, width: number}> = {
    '18x6': {tyre: 17.6 * MM, rim: 11.2 * MM, width: 6.4 * MM},
    '24x8': {tyre: 24 * MM, rim: 16 * MM, width: 7.6 * MM},
    '30x14': {tyre: 30.4 * MM, rim: 20.8 * MM, width: 14 * MM},
    '43x14': {tyre: 43.2 * MM, rim: 30.4 * MM, width: 14 * MM},
}

/** Slope angles the slope part takes, degrees (common angles of the system). */
export const SLOPE_ANGLES = [18, 25, 33, 45, 65, 75]

export {MM}
