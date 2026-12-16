/**
 * string-lights: festoon lights on a cable hung between two posts (street-set.spec.md 1.2): S14 bulbs on E26 sockets
 * every 16 in along the cable, which hangs as a catenary. The span runs along x.
 */
import {MM, IN} from '../lib.mjs'

const PITCH = 16 * IN, BULB_R = 14 / 8 * IN / 2 // S14: 14 eighths of an inch across (Bulbrite set: 16 in spacing)
// (chosen) below
const SPAN = 7.0, POST = [3.5 * IN, 3.0], SAG = 0.4, CABLE_R = 4 * MM, SOCKET = [15 * MM, 60 * MM], BULB_L = 100 * MM, HOOK_Y = 2.9

export const meta = {id: 'string-lights', label: 'String lights (festoon, 7 m)', colors: {'wood-raw': '#8a6a48'}}

/** the catenary through (±h, 0) sagging `sag` at the middle: y(x) = a (cosh(x/a) - cosh(h/a)) */
function catenary(h, sag) {
    let lo = 0.01, hi = 1000
    for (let i = 0; i < 200; i++) { const a = (lo + hi) / 2; (a * (Math.cosh(h / a) - 1) > sag) ? lo = a : hi = a }
    const a = (lo + hi) / 2
    const f = x => a * (Math.cosh(x / a) - Math.cosh(h / a))
    f.slope = x => Math.sinh(x / a)
    return f
}

export function build(b) {
    const lod = b.lod
    const span = b.params.span ?? SPAN
    for (const [k, s] of [[0, -1], [1, 1]]) {
        const x = s * span / 2
        b.box(`post-${k}`, 'wood-raw', [x - POST[0] / 2, 0, -POST[0] / 2], [x + POST[0] / 2, POST[1], POST[0] / 2], {round: lod === 0 ? 3 * MM : 0})
        // a hook: a small block on the post's inner face, the cable tied to it
        b.box(`hook-${k}`, 'steel-galv', s < 0 ? [x + POST[0] / 2, HOOK_Y - 15 * MM, -10 * MM] : [x - POST[0] / 2 - 30 * MM, HOOK_Y - 15 * MM, -10 * MM], s < 0 ? [x + POST[0] / 2 + 30 * MM, HOOK_Y + 15 * MM, 10 * MM] : [x - POST[0] / 2, HOOK_Y + 15 * MM, 10 * MM])
        b.contact(s < 0 ? `hook-${k}` : `post-${k}`, s < 0 ? `post-${k}` : `hook-${k}`, 'x')
    }
    // the cable: from hook to hook along the catenary
    const h = span / 2 - POST[0] / 2 - 30 * MM, y = catenary(h, SAG)
    const n = [48, 24, 12][lod], path = []
    for (let i = 0; i <= n; i++) { const x = -h + 2 * h * i / n; path.push([x, HOOK_Y + y(x), 0]) }
    b.run({op: 'sweep', name: 'cable', path, radius: CABLE_R, steps: [8, 6, 4][lod], capEnds: true})
    b.add('cable', 'rubber')
    b.allowOverlap('cable', 'hook-*', 'the cable is tied round the hooks')
    // sockets and bulbs every PITCH along the cable (by arc length), hanging plumb
    const arc = [0]
    const fine = 2000
    for (let i = 1; i <= fine; i++) { const x0 = -h + 2 * h * (i - 1) / fine, x1 = -h + 2 * h * i / fine; arc.push(arc[i - 1] + Math.hypot(x1 - x0, y(x1) - y(x0))) }
    const total = arc[fine], count = Math.floor(total / PITCH)
    const off = (total - (count - 1) * PITCH) / 2
    const xAt = s => { let i = arc.findIndex(v => v >= s); return -h + 2 * h * Math.max(0, i) / fine }
    const bulbs = []
    for (let j = 0; j < count; j++) {
        // the socket's top under the cable: the cable's underside, less what its slope rises across the socket
        const x = xAt(off + j * PITCH), sl = Math.abs(y.slope(x))
        const yc = HOOK_Y + y(x) - CABLE_R * Math.hypot(1, sl) - sl * SOCKET[0] - 0.2 * MM
        const sk = `socket-${j}`, bl = `bulb-${j}`
        b.cyl(sk, 'rubber', [x, yc - SOCKET[1], 0], SOCKET[0], SOCKET[1], {segments: [12, 8, 4][lod]})
        b.touches(sk, 'cable', 'the socket hangs from the cable'); b.touches(bl, 'cable', 'box overlap only')
        // the bulb: an S14 envelope, base up
        const r = BULB_R, L = BULB_L
        const prof = lod === 2 ? [[0, -L], [r, -L * 0.6], [r * 0.6, 0], [0, 0]] : [[0, -L], [r * 0.7, -L * 0.97], [r, -L * 0.8], [r, -L * 0.35], [r * 0.75, -L * 0.15], [r * 0.55, 0], [0, 0]]
        b.lathe(bl, 'led', prof, {center: [x, yc - SOCKET[1], 0], segments: [16, 8, 4][lod]})
        b.contact(sk, bl)
        bulbs.push(bl)
    }
    b.gapsOver('no bulb touches the next', bulbs, 'x', 0)
    b.envelope([span + POST[0], POST[1], POST[0]], 2 * MM)
    b.landmark('16 in between the first two sockets (by arc length, about)', 'socket-1', 'centre', 'x', xAt(off + PITCH), 1 * MM)
    b.budget([5000, 2200, 700][lod]) // spec said 3k / 800 / 200: 16 bulbs cost more (spec updated)
    return b
}
