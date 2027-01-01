/**
 * Sofas (interior-set.spec.md 1.10, 0.5): the three-seat sofa, its loveseat variant and the armchair, one builder.
 * The covered volumes (a seat base on six legs, track arms with a rounded top and an inset piped front panel, a back
 * frame whose front is raked 15°) and the loose cushions: seat cushions 150 thick crowned 18 on the deck, resting on
 * their bottom piping; back cushions 180 thick crowned 25, their flat backs on the raked frame and their rear bottom
 * edges on the deck. Neighbouring cushions are spaced by their piping (cord to cord), so they never overlap.
 * Frame and springs are hidden (Superstyle 2024: hardwood frame, sinuous springs): the model is what shows.
 * Origin: the floor at the centre of the footprint; front +z.
 */
import {MM} from '../lib.mjs'
import {cushion, cushionCage, piping} from './upholstery.mjs'
import {restsOn, probe, finishProbes} from '../castle/kit.mjs'

export const SOFA = {D: 0.9, H: 0.85, ARM: 0.18, ARM_H: 0.63, LEG: 0.12, SEAT: 0.45, ST: 0.15, BT: 0.18, BL: 0.48, RAKE: 15, PIPE: 3 * MM}
export const LENGTHS = {1: 0.9, 2: 1.46, 3: 2.0}

/** the seated 1.8 m figure's boxes on each seat (spec 2.5), in the sofa's frame: [[label, min, max], ...] per seat */
export function seatedBoxes(seats) {
    const S = SOFA, W = LENGTHS[seats], xi = W / 2 - S.ARM, zf = S.D / 2, P = S.PIPE
    const sn = Math.sin(S.RAKE * Math.PI / 180), cs = Math.cos(S.RAKE * Math.PI / 180), tn = sn / cs
    const Yd = S.SEAT - 17.5 * MM - S.ST - P, zC = zf - P - 0.53 - 2 * P - S.BT * cs
    const w = (2 * xi - 2 * P * seats) / seats, xc = i => -xi + P + w / 2 + i * (w + 2 * P)
    const yF = Yd + S.BT * sn, zFr = zC + S.BT * cs, zfront = y => zFr - (y - yF) * tn + 25 * MM / cs + 2 * MM
    return [...Array(seats).keys()].map(i => [
        ['thighs (400 x 633 x 185)', [xc(i) - 0.2, S.SEAT + 1 * MM, zfront(S.SEAT + 1 * MM)], [xc(i) + 0.2, S.SEAT + 0.186, zfront(S.SEAT + 1 * MM) + 0.633]],
        ['torso (400 x 250 x 757)', [xc(i) - 0.2, S.SEAT + 0.186, zfront(S.SEAT + 0.186)], [xc(i) + 0.2, S.SEAT + 0.943, zfront(S.SEAT + 0.186) + 0.25]],
    ])
}

export function buildSofa(b, seats) {
    const lod = b.lod, S = SOFA, W = LENGTHS[seats], x1 = W / 2, xi = x1 - S.ARM, zf = S.D / 2, zb = -S.D / 2, P = S.PIPE
    const sn = Math.sin(S.RAKE * Math.PI / 180), cs = Math.cos(S.RAKE * Math.PI / 180), tn = sn / cs
    const levels = [2, 1, 0][lod]
    const Ys = S.SEAT - 17.5 * MM - S.ST // the seat cushions' bottom seam (the crown's limit is 17.5 of the cage's 18)
    const Yd = Ys - P // the deck: the bottom piping rests on it
    // the back frame's raked face starts at the deck at zC; the seat cushion's depth sets it (spec seat depth 530)
    const zF0 = zf - P - 0.53 // the seat cushion's back seam
    const zC = zF0 - P - P - S.BT * cs // the back cushion's front bottom seam (with both cords) stands in front of zC by BT cos
    const yTopR = Yd + S.BL * cs + 0.02 // the raked face reaches just over the back cushion's top
    const zD = zC - (yTopR - Yd) * tn
    // legs: four corners (under the arms), two under the middle of a three-seat
    const legPos = [[-x1 + 0.05, zb + 0.05], [x1 - 0.05, zb + 0.05], [-x1 + 0.05, zf - 0.05], [x1 - 0.05, zf - 0.05], ...(seats === 3 ? [[0, zb + 0.12], [0, zf - 0.05]] : [])]
    legPos.forEach(([x, z], i) => {
        const n = `leg-${i}`
        if (lod < 2) b.part(n, 'wood-finish', 'furniture/leg', {shape: 'round-taper', length: S.LEG, top: 50 * MM, bottom: 35 * MM}, {position: [x, 0, z]})
        else b.cyl(n, 'wood-finish', [x, 0, z], 25 * MM, S.LEG, {radiusTop: 25 * MM, radiusBottom: 17.5 * MM, segments: 6})
        b.contact(x === 0 ? (z < zC ? 'frame-back' : 'base') : (x < 0 ? 'arm-l' : 'arm-r'), n)
    })
    // the back frame: a section [z, y] along x between the arms, its front raked from the deck, a rounded top
    const Tt = zD - zb // the frame's thickness at the top of the raked face: a rounded cap over it
    const top = [[zD, S.H - 0.06], [zD - 0.15 * Tt, S.H - 0.03], [zD - 0.4 * Tt, S.H - 0.008], [zb + 0.3 * Tt, S.H], [zb + 0.06 * Tt, S.H - 0.012], [zb, S.H - 0.03]]
    b.prismX('frame-back', 'fabric-a', [[zb, S.LEG], [zC, S.LEG], [zC, Yd], [zD, yTopR], ...top], -xi, xi)
    // the seat base (covered) and the deck on it
    b.box('base', 'fabric-a', [-xi, S.LEG, zC], [xi, Yd - 8 * MM, zf], {round: lod === 0 ? 8 * MM : 0, roundSegments: 2})
    b.box('deck', 'fabric-a', [-xi, Yd - 8 * MM, zC], [xi, Yd, zf - 0.02])
    b.contact('base', 'frame-back', 'z'); b.contact('deck', 'base'); b.contact('deck', 'frame-back', 'z')
    // the arms: a rounded-top section along z, a front panel inset 10 standing 7 proud, piped round its front edge
    const armSec = (a, c, y0, y1, r, n) => { // a..c in x, rounded top corners
        const pts = [[a, y0], [c, y0]]
        for (let k = 0; k <= n; k++) { const t = k / n * Math.PI / 2; pts.push([c - r + r * Math.cos(t), y1 - r + r * Math.sin(t)]) }
        for (let k = 0; k <= n; k++) { const t = Math.PI / 2 + k / n * Math.PI / 2; pts.push([a + r + r * Math.cos(t), y1 - r + r * Math.sin(t)]) }
        return pts
    }
    const nr = [6, 3, 1][lod], zp = zf - P
    for (const [s, a, c] of [['l', -x1, -xi], ['r', xi, x1]]) {
        b.prismZ(`arm-${s}`, 'fabric-a', armSec(a, c, S.LEG, S.ARM_H, 0.04, nr), zb, zp - 7 * MM)
        b.smooth.set(`arm-${s}`, 40)
        const ps = armSec(a + 0.01, c - 0.01, S.LEG + 0.01, S.ARM_H - 0.01, 0.03, nr)
        b.prismZ(`arm-${s}-panel`, 'fabric-a', ps, zp - 7 * MM, zp)
        b.smooth.set(`arm-${s}-panel`, 40)
        b.contact(`arm-${s}-panel`, `arm-${s}`, 'z')
        if (lod === 0) {
            const n = `pipe-arm-${s}`
            b.run({op: 'sweep', name: n, path: ps.map(([x, y]) => [x, y, zp]), radius: P, steps: 8, closed: true})
            b.add(n, 'fabric-a'); b.smooth.set(n, 50)
            b.allowOverlap(n, `arm-${s}-panel`, 'piping on the panel\'s front edge (centred on it: 3 mm sunk)')
        }
        if (s === 'l') { b.contact('base', 'arm-l', 'x'); b.contact('frame-back', 'arm-l', 'x'); b.contact('deck', 'arm-l', 'x') }
        else { b.contact('arm-r', 'base', 'x'); b.contact('arm-r', 'frame-back', 'x'); b.contact('arm-r', 'deck', 'x') }
    }
    // the cushions: widths spaced by the piping, cord to cord and cord to arm
    const w = (2 * xi - 2 * P * seats) / seats
    const xc = i => -xi + P + w / 2 + i * (w + 2 * P)
    const M = [[1, 0, 0], [0, sn, -cs], [0, cs, sn]] // the back cushion's turn: local y to the front normal, local z down the lean
    for (let i = 0; i < seats; i++) {
        const sc = `cushion-seat-${i}`, d = zp - zF0
        const cg = cushion(b, sc, 'fabric-a', {w, t: S.ST, d, crown: 18 * MM, crownBottom: 0, p: 4, r: 0.05, n: 3, c: [xc(i), Ys + S.ST / 2, (zp + zF0) / 2]}, {levels})
        // the back cushion: its rear bottom seam on the deck at the raked face's foot
        const R = [0, -S.BT / 2, S.BL / 2], MR = M.map(row => row[0] * R[0] + row[1] * R[1] + row[2] * R[2])
        const bc = `cushion-back-${i}`
        const cb = cushion(b, bc, 'fabric-a', {w, t: S.BT, d: S.BL, crown: 25 * MM, crownBottom: 0, p: 3, r: 0.05, n: 3, rotate: M, c: [xc(i) - MR[0], Yd - MR[1], zC - MR[2]]}, {levels})
        b.landmark(`seat ${i}: crown at 450`, sc, 'max', 'y', S.SEAT, 5 * MM)
        b.landmark(`seat ${i}: 530 deep`, sc, 'size', 'z', 0.53, 5 * MM)
        b.landmark(`seat ${i}: at least 456 wide (ANSUR female p95 hip)`, sc, 'size', 'x', w, (w - 0.456))
        restsOn(b, bc, 'frame-back', [0, -sn, -cs]); restsOn(b, bc, 'deck')
        b.touches(bc, 'frame-back', 'leans on the raked frame (face to face)'); b.touches(bc, 'deck', 'its rear bottom edge on the deck')
        b.touches(sc, bc, 'the seat in front of the leaning back cushion')
        if (lod === 0) {
            piping(b, `pipe-seat-${i}-t`, 'fabric-a', sc, cg.V, cg.seams[0])
            piping(b, `pipe-seat-${i}-b`, 'fabric-a', sc, cg.V, cg.seams[1])
            piping(b, `pipe-back-${i}`, 'fabric-a', bc, cb.V, cb.seams[0])
            b.contact(`pipe-seat-${i}-b`, 'deck')
            b.touches(`pipe-seat-${i}-b`, 'deck', 'the cushion rests on its bottom cord')
            for (const pp of [`pipe-seat-${i}-t`, `pipe-seat-${i}-b`]) b.touches(pp, bc, 'cord in front of the back cushion')
            b.touches(`pipe-back-${i}`, sc, 'cord behind the seat cushion'); b.touches(`pipe-back-${i}`, `pipe-seat-${i}-t`, 'cords meet at the back')
            b.touches(`pipe-back-${i}`, 'deck', 'cord over the deck')
        } else b.contact(sc, 'deck', 'y', 3.1 * MM) // without the cords (LOD 1, 2) the cushion stands 3 mm over the deck
        if (i > 0) {
            b.touches(sc, `cushion-seat-${i - 1}`, 'neighbours, spaced by their cords'); b.touches(bc, `cushion-back-${i - 1}`, 'neighbours, spaced by their cords')
            b.touches(sc, `cushion-back-${i - 1}`, 'neighbours'); b.touches(bc, `cushion-seat-${i - 1}`, 'neighbours')
            if (lod === 0) {
                for (const a of ['t', 'b']) for (const c of ['t', 'b']) b.touches(`pipe-seat-${i}-${a}`, `pipe-seat-${i - 1}-${c}`, 'cord to cord')
                b.touches(`pipe-back-${i}`, `pipe-back-${i - 1}`, 'cord to cord')
                for (const [pp, cc] of [[`pipe-seat-${i}-t`, `cushion-seat-${i - 1}`], [`pipe-seat-${i}-b`, `cushion-seat-${i - 1}`], [`pipe-seat-${i - 1}-t`, sc], [`pipe-seat-${i - 1}-b`, sc], [`pipe-back-${i}`, `cushion-back-${i - 1}`], [`pipe-back-${i - 1}`, bc], [`pipe-back-${i}`, `cushion-seat-${i - 1}`], [`pipe-back-${i - 1}`, sc], [`pipe-seat-${i}-t`, `cushion-back-${i - 1}`], [`pipe-seat-${i - 1}-t`, bc], [`pipe-seat-${i}-b`, `cushion-back-${i - 1}`], [`pipe-seat-${i - 1}-b`, bc]]) b.touches(pp, cc, 'neighbours')
            }
        }
        for (const arm of ['arm-l', 'arm-r']) {
            b.touches(sc, arm, 'against the arm, spaced by its cord'); b.touches(bc, arm, 'against the arm, spaced by its cord')
            if (lod === 0) for (const pp of [`pipe-seat-${i}-t`, `pipe-seat-${i}-b`, `pipe-back-${i}`]) b.touches(pp, arm, 'cord against the arm')
        }
        // the seated 1.8 m figure (spec 2.5): thighs on the seat in front of the back cushion, the torso against it
        for (const [label, mn, mx] of seatedBoxes(seats)[i]) probe(b, `seat ${i}: ${label} clear`, mn, mx)
    }
    finishProbes(b)
    b.envelope([W, S.H, S.D], 5 * MM)
    b.landmark('arm top at 630', 'arm-l', 'max', 'y', S.ARM_H, 2 * MM)
    b.landmark('120 gap under the base', 'base', 'min', 'y', S.LEG, 1 * MM)
    return {W}
}
