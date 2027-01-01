/**
 * Cabinet hardware (interior-set.spec.md 0.4, 0.9): the concealed cup hinge (cup, arm, mounting plate), the side-mount
 * full-extension ball-bearing slide (outer, intermediate and inner members), the shelf pin, the kitchen levelling leg
 * and handles placed on a front. Sizes from the Blum 71B3750 datasheet (cup Ø35, 13 deep, 3-7 boring distance) and the
 * Accuride 3832E sheet (12.7 mm side space, 45.7 high); the rest chosen. Built from box, cyl and lathe.
 */
import {MM} from '../lib.mjs'

export const CUP = {r: 17.5 * MM, depth: 13 * MM, boring: 5 * MM, flange: 20 * MM, flangeT: 1.5 * MM}
export const SLIDE = {space: 12.7 * MM, h: 45.7 * MM, members: [4.5 * MM, 4.2 * MM, 4.0 * MM]}
export const PIN = {r: 2.5 * MM, inside: 8 * MM, out: 8 * MM}
export const HOLE = {r: 2.5 * MM, depth: 1 * MM, pitch: 32 * MM, front: 37 * MM}

/**
 * A cup hinge on a door whose back face is at z = zb (the door in +z of it). `xc` the cup centre (22.5 from the door's
 * hinge edge), `y` its height, `inner` the carcass side's inner face x, `s` +1 when the cabinet's inside is +x of
 * that face. The cup sits in a bore cut in the door (returned as a cutter name for the caller's `cut`) and moves with
 * the door; the plate and the arm stay on the side (a fixed-pivot door cannot carry the arm: see the spec's As built).
 */
export function cupHinge(b, p, {xc, y, zb, inner, s, plateZ}) {
    const cup = `${p}cup`, bore = `${p}bore`, plate = `${p}plate`, arm = `${p}arm`
    // the cup: a flange on the door's back face, a barrel in the bore, a dish inside (profile [radial, along +z])
    b.lathe(cup, 'steel-galv', [[0, CUP.depth - 2 * MM], [CUP.r - 2 * MM, CUP.depth - 2 * MM], [CUP.r - 2 * MM, -CUP.flangeT],
        [CUP.flange, -CUP.flangeT], [CUP.flange, 0], [CUP.r, 0], [CUP.r, CUP.depth], [0, CUP.depth]],
    {axis: 'z', center: [xc, y, zb], segments: 16})
    b.cyl(bore, null, [xc, y, zb - 2 * MM], CUP.r, CUP.depth + 2 * MM, {axis: 'z', segments: 16})
    // the mounting plate on the side's front hole row, the arm on the plate reaching the cup's flange
    const pw = 9 * MM, aw = 8 * MM
    const xs = (a, c) => [Math.min(inner + s * a, inner + s * c), Math.max(inner + s * a, inner + s * c)]
    const [px0, px1] = xs(0, pw), [ax0, ax1] = xs(pw, pw + aw)
    b.box(plate, 'steel-galv', [px0, y - 16 * MM, plateZ - 18 * MM], [px1, y + 16 * MM, plateZ + 18 * MM])
    b.box(arm, 'steel-galv', [ax0, y - 8 * MM, plateZ - 26 * MM], [ax1, y + 8 * MM, zb - CUP.flangeT])
    return {cup, bore, plate, arm}
}

/**
 * A slide on a carcass side's inner face `inner` (the drawer in the s direction from it), centred at height y, its
 * front end at z = zf, `len` long: the outer member (fixed), the intermediate (moves half the travel) and the inner
 * (on the drawer box). Returns the names.
 */
export function slide(b, p, {inner, s, y, zf, len}) {
    const [t0, t1, t2] = SLIDE.members, h = SLIDE.h
    const xs = (a, c) => [Math.min(inner + s * a, inner + s * c), Math.max(inner + s * a, inner + s * c)]
    const outer = `${p}outer`, mid = `${p}mid`, inn = `${p}inner`
    const [o0, o1] = xs(0, t0), [m0, m1] = xs(t0, t0 + t1), [i0, i1] = xs(t0 + t1, t0 + t1 + t2)
    b.box(outer, 'steel-galv', [o0, y - h / 2, zf - len], [o1, y + h / 2, zf])
    b.box(mid, 'steel-galv', [m0, y - h * 0.4, zf - len], [m1, y + h * 0.4, zf])
    b.box(inn, 'steel-galv', [i0, y - h * 0.32, zf - len], [i1, y + h * 0.32, zf])
    return {outer, mid, inner: inn}
}

/**
 * A shelf pin in a side whose inner face is at x = inner (the cabinet in direction s): a Ø5 shank `inside` deep in its
 * hole and `out` standing out, its top at `yTop` (the shelf's underside). Returns the pin and its hole cutter.
 */
export function shelfPin(b, name, {inner, s, yTop, z, lod}) {
    const y = yTop - PIN.r, seg = lod === 0 ? 8 : 6
    b.cyl(name, 'steel-galv', [s > 0 ? inner - PIN.inside : inner - PIN.out, y, z], PIN.r, PIN.inside + PIN.out, {axis: 'x', segments: seg})
    const hole = `${name}-hole`
    b.cyl(hole, null, [s > 0 ? inner - PIN.inside : inner - 2 * MM, y, z], PIN.r, PIN.inside + 2 * MM, {axis: 'x', segments: seg})
    return {pin: name, hole}
}

/** an empty system hole (a Ø5 x 1 mm recess) cutter in a side's inner face */
export function holeCutter(b, name, {inner, s, y, z}) {
    const x = s > 0 ? inner - HOLE.depth : inner - 2 * MM
    b.cyl(name, null, [x, y, z], HOLE.r, HOLE.depth + 2 * MM, {axis: 'x', segments: 6})
    return name
}

/** a kitchen levelling leg (chosen: a Ø50 foot, a Ø30 tube, a Ø50 head under the carcass), `h` high, on the floor */
export function kitchenLeg(b, name, [x, z], h, lod) {
    const seg = [16, 8, 6][lod]
    b.lathe(name, 'plastic-hdpe', [[0, 0], [25 * MM, 0], [25 * MM, 10 * MM], [15 * MM, 16 * MM], [15 * MM, h - 14 * MM],
        [25 * MM, h - 8 * MM], [25 * MM, h], [0, h]], {center: [x, 0, z], segments: seg})
    return name
}

/**
 * A handle (`hardware/handle` bar) on a front whose face looks +z at z = zf: centred at (x, y), the bar along x or,
 * `vertical`, along y. 128 mm centres unless given; 12 mm rod, 35 mm projection (the part's defaults).
 */
export function handle(b, name, slot, {x, y, zf, vertical = false, centres = 128 * MM, projection = 35 * MM, d = 12 * MM}) {
    // the part protrudes +y with its bar along x: a quarter turn about x sends +y to +z; vertical also sends x to y
    const rotation = vertical ? [Math.PI / 2, Math.PI / 2, 0] : [Math.PI / 2, 0, 0]
    return b.part(name, slot, 'hardware/handle', {type: 'bar', centres, projection, d}, {position: [x, y, zf], rotation})
}

/** a knob (`hardware/knob`) on a front whose face looks +z at z = zf */
export function knob(b, name, slot, {x, y, zf, d = 30 * MM}) {
    return b.part(name, slot, 'hardware/knob', {d}, {position: [x, y, zf], rotation: [Math.PI / 2, 0, 0]})
}
