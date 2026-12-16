/**
 * flagpole: a 20 ft residential flagpole with a 3 x 5 ft flag (street-set.spec.md 1.4): a tapered aluminium pole in a
 * ground collar, a cleat, a halyard, the truck and ball on top, a plain flag (a colour param, no country's flag) that
 * flies towards +x with a gentle wave.
 */
import {MM, IN} from '../lib.mjs'

const H = 20 * 12 * IN, R0 = 1.5 * IN, R1 = 1.0 * IN, FLAG = [3 * 12 * IN, 5 * 12 * IN], TRUCK = [1 * IN, 40 * MM], BALL = 1.5 * IN
// (chosen) below
const COLLAR = [75 * MM, 30 * MM], HALYARD_R = 2.5 * MM, WAVE = [0.05, 2], CLOTH = 2 * MM

export const meta = {id: 'flagpole', label: 'Flagpole (20 ft) with a flag', colors: {}, originPart: 'pole'}

export function build(b) {
    const lod = b.lod, seg = [24, 12, 6][lod]
    const r = y => R0 + (R1 - R0) * y / H // the pole's taper
    b.lathe('collar', 'aluminium', [[0, 0], [COLLAR[0], 0], [COLLAR[0] - 10 * MM, COLLAR[1]], [r(COLLAR[1]), COLLAR[1]], [0, COLLAR[1]]], {segments: [24, 12, 8][lod]})
    b.lathe('pole', 'aluminium', [[0, 0], [R0, 0], [R1, H], [0, H]], {segments: seg})
    b.allowOverlap('pole', 'collar', 'the pole stands through the collar into its sleeve')
    b.cyl('truck', 'aluminium', [0, H, 0], TRUCK[0] * 1.3, TRUCK[1], {segments: seg})
    b.contact('truck', 'pole')
    const yb = H + TRUCK[1] + 20 * MM
    b.cyl('spindle', 'aluminium', [0, H + TRUCK[1], 0], 6 * MM, 20 * MM, {segments: 8})
    b.contact('spindle', 'truck')
    const n = [10, 6, 3][lod], ball = []
    for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + Math.PI * i / n; ball.push([BALL * Math.cos(a), yb + BALL + BALL * Math.sin(a)]) }
    ball[0][0] = 0; ball[n][0] = 0
    b.lathe('ball', 'brass', ball, {segments: seg})
    b.contact('ball', 'spindle')
    // the cleat at 1.2 m, the halyard from it up over the truck and down the flag side
    b.box('cleat', 'aluminium', [r(1.15), 1.15, -12 * MM], [r(1.15) + 25 * MM, 1.25, 12 * MM])
    b.touches('cleat', 'pole', 'clamped on the pole')
    const yTop = H - 0.05, yFlag = yTop - FLAG[0]
    const xh = r(yTop) + 15 * MM
    if (lod < 2) {
        b.run({op: 'sweep', name: 'halyard', path: [[r(1.15) + 25 * MM, 1.2, 0], [xh, yFlag - 0.3, 0], [xh, yTop, 0], [xh, H + TRUCK[1] * 0.5, 0]], radius: HALYARD_R, steps: 6, capEnds: true})
        b.add('halyard', 'paint-white')
        b.allowOverlap('halyard', 'cleat', 'tied off on the cleat'); b.allowOverlap('halyard', 'truck', 'runs over the truck\'s sheave')
        b.touches('halyard', 'pole', 'box overlap only: it hangs beside the pole')
    } else b.dropSlot('paint-white', 'the 5 mm halyard is under a pixel at the LOD 2 distance')
    // the flag: a cloth sheet from the halyard out along +x, a sine wave across its length in z
    const k = [24, 12, 4][lod], line = []
    for (let i = 0; i <= k; i++) { const t = i / k, x = xh + HALYARD_R + t * FLAG[1]; line.push([x, WAVE[0] * Math.sin(2 * Math.PI * WAVE[1] * t) * t]) }
    const sec = [...line.map(([x, z]) => [x, z - CLOTH / 2]), ...line.slice().reverse().map(([x, z]) => [x, z + CLOTH / 2])]
    b.prismY('flag', 'cloth', sec, yFlag, yTop)
    b.touches('flag', 'halyard', 'clipped to the halyard'); b.touches('flag', 'pole', 'flies clear of the pole')
    b.envelope([Math.max(COLLAR[0], R0) + Math.max(R0, xh + HALYARD_R + FLAG[1]), yb + 2 * BALL, 2 * Math.max(R0, COLLAR[0], WAVE[0] + CLOTH)], 3 * MM)
    b.landmark('20 ft to the truck', 'pole', 'max', 'y', H)
    b.landmark('3 ft hoist', 'flag', 'size', 'y', FLAG[0])
    b.landmark('5 ft fly', 'flag', 'size', 'x', FLAG[1], 1 * MM)
    b.budget([2000, 600, 200][lod])
    return b
}
