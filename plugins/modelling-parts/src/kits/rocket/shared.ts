/**
 * Shared pieces of the rocket kit: the diameter classes its stack nodes come in, connector helpers, and small
 * geometry helpers (a box between two corners, a tube between two points, a solid of revolution from a closed
 * `[radius, y]` loop).
 *
 * Diameter classes are this kit's own game module, not taken from any vehicle or game: multiples of 0.8 m
 * (0.8, 1.6, 2.4 and 3.2 m), so every class is a whole number of the smallest one and an adapter steps one class
 * at a time. Radial parts (boosters, fins, legs) mate through one small size, `radial`.
 */

import type {Vec3} from '../../types'
import type {Connector} from '../connect'
import {circle, loft, Pt, revolved, rotateY, Shell, swept} from '../../std/geom'
import {sized} from '../../std/schema'

/** Stack diameter classes, metres: the connector `size` of every stack node is its class name. */
export const SIZE_CLASSES: Record<string, number> = {'0.8m': 0.8, '1.6m': 1.6, '2.4m': 2.4, '3.2m': 3.2}
export const SIZE_NAMES = Object.keys(SIZE_CLASSES)
/** The one size class of radial nodes (`radial-out` on tanks, `radial-in` on boosters, fins and legs). */
export const RADIAL = 'radial'

export const classDiameter = (size: string | undefined, fallback = '1.6m') => sized('rocket diameter class', SIZE_CLASSES, size ?? fallback)

/** Stack node on the axis at height `y`, facing +y (its `up` is +x, so stacked parts keep their heading). */
export const stackTop = (y: number, size: string, name = 'stack-top'): Connector =>
    ({name, position: [0, y, 0], normal: [0, 1, 0], up: [1, 0, 0], kind: 'stack-top', size})
/** Stack node on the axis at height `y`, facing -y. */
export const stackBottom = (y: number, size: string, name = 'stack-bottom'): Connector =>
    ({name, position: [0, y, 0], normal: [0, -1, 0], up: [1, 0, 0], kind: 'stack-bottom', size})

/** Unit direction round the axis at angle `a` (radians): 0 is +x, increasing towards -z (counter-clockwise from above). */
export const around = (a: number): Vec3 => [Math.cos(a), 0, -Math.sin(a)]

/**
 * A ring of `n` radial-out nodes `<base>-0` .. `<base>-(n-1)` at radius `r` and height `y`, the first at `phase`
 * degrees from +x: each faces out from the axis with `up` +y, so a radial-in part mated at roll 0 stands upright.
 */
export function radialRing(base: string, n: number, r: number, y: number, phase = 0): Connector[] {
    return Array.from({length: n}, (_, i) => {
        const d = around((phase + 360 * i / n) * Math.PI / 180)
        return {name: `${base}-${i}`, position: [d[0] * r, y, d[2] * r] as Vec3, normal: d, up: [0, 1, 0] as Vec3, kind: 'radial-out', size: RADIAL}
    })
}

/** The radial-in node of a radial part: at `position`, facing -x (towards the parent), `up` +y. */
export const radialIn = (position: Vec3, name = 'radial-in'): Connector =>
    ({name, position, normal: [-1, 0, 0], up: [0, 1, 0], kind: 'radial-in', size: RADIAL})

/** An axis-aligned box from `min` to `max`. */
export function box(min: Vec3, max: Vec3, group?: string): Shell {
    const ring = (y: number): Vec3[] => [[max[0], y, min[2]], [max[0], y, max[2]], [min[0], y, max[2]], [min[0], y, min[2]]]
    return loft([ring(min[1]), ring(max[1])], {group})
}

/** A round tube (solid rod) of radius `r` from `a` to `b`, ends capped. */
export function rod(a: Vec3, b: Vec3, r: number, segments: number, group?: string): Shell {
    return swept([a, b], circle(r, segments), {group})
}

/**
 * A solid of revolution about +y from a `[radius, y]` profile that starts and ends on the axis (radius 0): an outer
 * line and, when the profile comes back up inside, a cavity (a bell, a hollow skirt). Thin wrapper on `revolved`.
 */
export const lathe = (profile: Pt[], segments: number, group?: string): Shell => revolved(profile, segments, group)

/** A shell turned about +y so its +x side faces the direction at `a` radians round the axis (see {@link around}). */
export const turnTo = (s: Shell, a: number): Shell => rotateY(s, a)

/** Points of a curve offset by `t` to its left seen along its direction in the (r, y) plane: outward for a wall running down. */
export function offsetCurve(pts: Pt[], t: number): Pt[] {
    return pts.map((p, i) => {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]
        const dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy) || 1
        return [p[0] - t * dy / l, p[1] + t * dr / l] as Pt
    })
}

/**
 * A flat plate (a rounded-rectangle outline) laid on a surface point: `outline` in the plate's own (u, v) plane,
 * extruded along the surface normal `n` from `-below` (sunk into the surface, to cover its curvature) to `above`.
 * `u` and `v` are unit vectors in the tangent plane.
 */
export function plateOn(outline: Pt[], origin: Vec3, u: Vec3, v: Vec3, n: Vec3, below: number, above: number, group?: string): Shell {
    const ring = (h: number): Vec3[] => outline.map(([a, b]) => [origin[0] + a * u[0] + b * v[0] + h * n[0], origin[1] + a * u[1] + b * v[1] + h * n[1], origin[2] + a * u[2] + b * v[2] + h * n[2]])
    return loft([ring(-below), ring(above)], {group})
}

