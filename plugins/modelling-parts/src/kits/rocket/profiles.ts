/**
 * The curves behind the rocket parts, from the standard formulas (sources in SOURCES.md):
 *
 * - nose cones: the tangent ogive and the Haack series (von Karman, C = 0; LV-Haack, C = 1/3);
 * - fins: the NACA four-digit symmetrical thickness distribution;
 * - bell nozzles: Rao's thrust-optimised parabola (TOP) approximation - a 1.5 Rt arc before the throat, a 0.382 Rt
 *   arc after it up to the inflection angle theta_n, then a parabola to the exit at theta_e, its length a fraction of
 *   a 15 degree cone of the same area ratio; the angles for an 80 % bell read from Rao's design chart.
 */

import type {Pt} from '../../std/geom'

// ---- nose cones

export type NoseShape = 'von-karman' | 'lv-haack' | 'ogive'
export const NOSE_SHAPES: NoseShape[] = ['von-karman', 'lv-haack', 'ogive']

/**
 * Radius of a nose of length `L` and base radius `R` at distance `x` from the tip (0 at the tip, L at the base).
 * Haack series: theta = acos(1 - 2x/L), y = R / sqrt(pi) * sqrt(theta - sin(2 theta) / 2 + C sin^3 theta).
 * Tangent ogive: rho = (R^2 + L^2) / 2R, y = sqrt(rho^2 - (L - x)^2) + R - rho.
 */
export function noseRadius(shape: NoseShape, L: number, R: number, x: number): number {
    x = Math.max(0, Math.min(L, x))
    if (shape === 'ogive') {
        const rho = (R * R + L * L) / (2 * R)
        return Math.max(0, Math.sqrt(Math.max(0, rho * rho - (L - x) * (L - x))) + R - rho)
    }
    const C = shape === 'lv-haack' ? 1 / 3 : 0
    const th = Math.acos(Math.max(-1, Math.min(1, 1 - 2 * x / L)))
    return R / Math.sqrt(Math.PI) * Math.sqrt(Math.max(0, th - Math.sin(2 * th) / 2 + C * Math.sin(th) ** 3))
}

/**
 * Stations `[radius, height]` of a nose from its base (height `y0`, radius R) to its tip (height y0 + L, radius 0),
 * `n` segments, spaced evenly in the Haack angle (dense near the tip, where the curve turns fastest).
 */
export function noseProfile(shape: NoseShape, L: number, R: number, y0: number, n: number): Pt[] {
    const out: Pt[] = []
    for (let k = 0; k <= n; k++) {
        const th = Math.PI * (1 - k / n) // pi at the base, 0 at the tip
        const x = L * (1 - Math.cos(th)) / 2
        out.push([k === n ? 0 : noseRadius(shape, L, R, x), y0 + (L - x)])
    }
    return out
}

// ---- fins

/**
 * Half thickness of a NACA 00xx section at chord fraction `x` (0 leading edge, 1 trailing edge), `t` the thickness as
 * a fraction of the chord: y = 5t (0.2969 sqrt x - 0.1260 x - 0.3516 x^2 + 0.2843 x^3 - 0.1015 x^4). The standard
 * last coefficient leaves a thin trailing edge (0.0105 t), which keeps the section a simple closed outline.
 */
export function nacaHalfThickness(x: number, t: number): number {
    return 5 * t * (0.2969 * Math.sqrt(x) - 0.1260 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1015 * x ** 4)
}

/**
 * A NACA 00xx outline of `m` panels a side, `[chordwise, thickness]` with the leading edge at 0 and the trailing edge
 * at 1: the leading edge point once, then the upper side to the trailing edge and the lower side back (cosine
 * spacing, dense at both edges).
 */
export function nacaOutline(t: number, m: number): Pt[] {
    const xs = Array.from({length: m + 1}, (_, k) => (1 - Math.cos(Math.PI * k / m)) / 2)
    const out: Pt[] = [[0, 0]]
    for (let k = 1; k <= m; k++) out.push([xs[k], nacaHalfThickness(xs[k], t)])
    for (let k = m; k >= 1; k--) out.push([xs[k], -nacaHalfThickness(xs[k], t)])
    return out
}

// ---- bell nozzles

/** Area ratios of the chart readings below. */
const EPS = [5, 10, 20, 30, 40, 50]
/**
 * Rao's optimum-thrust parabola angles for an 80 % bell (length 80 % of a 15 degree cone of the same area ratio), in
 * degrees, read from the design chart (Sutton, reproduced in Seitzman's AE6450 notes, slide 17) to about 1 degree.
 */
const THETA_N_80 = [23, 25, 27.5, 29, 30.5, 31.5]
const THETA_E_80 = [13.5, 11, 9, 8.5, 8, 7.5]

function interp(xs: number[], ys: number[], x: number): number {
    if (x <= xs[0]) return ys[0]
    for (let i = 1; i < xs.length; i++) if (x <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1])
    return ys[ys.length - 1]
}

/** Inflection and exit wall angles (degrees) of an 80 % bell at area ratio `eps` (held at the chart's ends outside 5 to 50). */
export function raoAngles(eps: number): {thetaN: number, thetaE: number} {
    return {thetaN: interp(EPS, THETA_N_80, eps), thetaE: interp(EPS, THETA_E_80, eps)}
}

const D15 = 15 * Math.PI / 180

/** Length from the throat to the exit of a bell `f` (0.8) of a 15 degree cone: L = f Rt (sqrt(eps) - 1 + 1.5 (sec 15 - 1)) / tan 15. */
export function bellLength(Rt: number, eps: number, f = 0.8): number {
    return f * Rt * (Math.sqrt(eps) - 1 + 1.5 * (1 / Math.cos(D15) - 1)) / Math.tan(D15)
}

export interface NozzleContour {
    /** Wall points `[x, r]`, x along the flow from the throat (negative upstream), from the chamber to the exit. */
    points: Pt[]
    Rt: number
    Re: number
    /** Axial position where the converging cone meets the chamber cylinder (negative). */
    xChamber: number
    /** Throat to exit. */
    length: number
    thetaN: number
    thetaE: number
}

/**
 * The inner wall of a converging-diverging nozzle with an 80 % Rao bell: from the chamber radius `Rc` down a
 * 30 degree cone, a 1.5 Rt arc into the throat, a 0.382 Rt arc out of it to theta_n (point N), then a parabola to the
 * exit E at theta_e. The parabola is the quadratic Bezier N, Q, E with Q where the tangents at N and E cross: a
 * quadratic Bezier is a parabola, and this one meets both end points at both angles (the four conditions of Rao's
 * construction).
 */
export function raoNozzle(Rt: number, eps: number, Rc: number, n: {arc: number, bell: number}): NozzleContour {
    const Re = Rt * Math.sqrt(eps)
    const {thetaN, thetaE} = raoAngles(eps)
    const tn = thetaN * Math.PI / 180, te = thetaE * Math.PI / 180, conv = 30 * Math.PI / 180
    const L = bellLength(Rt, eps)
    const pts: Pt[] = []
    // converging cone from the chamber to the start of the upstream arc
    const ax = -1.5 * Rt * Math.sin(conv), ar = Rt + 1.5 * Rt * (1 - Math.cos(conv))
    const xChamber = ax - Math.max(0, Rc - ar) / Math.tan(conv)
    if (Rc > ar + 1e-9) pts.push([xChamber, Rc])
    for (let k = 0; k <= n.arc; k++) {
        const a = conv * (1 - k / n.arc)
        pts.push([-1.5 * Rt * Math.sin(a), Rt + 1.5 * Rt * (1 - Math.cos(a))])
    }
    for (let k = 1; k <= n.arc; k++) {
        const a = tn * k / n.arc
        pts.push([0.382 * Rt * Math.sin(a), Rt + 0.382 * Rt * (1 - Math.cos(a))])
    }
    const N = pts[pts.length - 1], E: Pt = [L, Re]
    const m1 = Math.tan(tn), m2 = Math.tan(te)
    const qx = (E[1] - N[1] + m1 * N[0] - m2 * E[0]) / (m1 - m2)
    const Q: Pt = [qx, N[1] + m1 * (qx - N[0])]
    for (let k = 1; k <= n.bell; k++) {
        const t = k / n.bell, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t
        pts.push([a * N[0] + b * Q[0] + c * E[0], a * N[1] + b * Q[1] + c * E[1]])
    }
    return {points: pts, Rt, Re, xChamber, length: L, thetaN, thetaE}
}
