/**
 * shipping-container: 20 ft dry container (ISO 668 1CC), props-set.spec.md section 1.11. No shipping line's marks.
 * Length along x (doors at +x, the corrugated front wall at -x), width along z, height along y.
 */
import {MM} from '../lib.mjs'

// ---- truth (spec 1.11) ----
const L = 6058 * MM, W = 2438 * MM, H = 2591 * MM // ISO 668
const CF = [178 * MM, 118 * MM, 162 * MM] // corner fitting x, y, z (ISO 1161, secondary)
const PITCH = 278 * MM, DEPTH = 36 * MM, OUTER = 72 * MM, INNER = 70 * MM, SLOPE = 68 * MM // side wall trapezoid
const SHEET = 2 * MM
// (chosen) below
const RAIL_B = [160 * MM, 50 * MM], RAIL_T = [60 * MM, 60 * MM] // bottom / top side rail: height, depth
const POST_F = 178 * MM, POST_R = 148 * MM // corner post sizes (x and z), front / rear: as deep as the fittings, so walls start clear of them
const SILL = 160 * MM, HEADER = 200 * MM // rear door frame
const DOOR_T = 40 * MM, BAR_R = 13.5 * MM // locking bar Ø27
const POST_SET = 30 * MM // the rear posts stand 30 inside the fittings' end face: the hinges sit in that space

export const meta = {id: 'shipping-container', label: 'Shipping container (20 ft dry)', colors: {'steel-paint': '#8a3426'}}

/** a trapezoid corrugation from a to b (along u), outer face at v0, inner at v0 - DEPTH*dir; returns [u, v] points */
function corrugation(a, b, v0, dir) {
    const pts = [[a, v0]]
    let u = a + (b - a - Math.floor((b - a) / PITCH) * PITCH) / 2 // centre the pattern, flat ends
    pts.push([u, v0])
    while (u + PITCH <= b + 1e-9) {
        pts.push([u + OUTER, v0], [u + OUTER + SLOPE, v0 - dir * DEPTH], [u + OUTER + SLOPE + INNER, v0 - dir * DEPTH], [u + PITCH, v0])
        u += PITCH
    }
    pts.push([b, v0])
    return pts.filter((p, i, arr) => i === 0 || Math.abs(p[0] - arr[i - 1][0]) > 1e-6 || Math.abs(p[1] - arr[i - 1][1]) > 1e-6)
}
/** a corrugated sheet as a closed section: the line and the same line SHEET further in */
const sheet = (line, dir) => [...line, ...line.slice().reverse().map(([u, v]) => [u, v - dir * SHEET])]

export function build(b) {
    const lod = b.lod
    const xF = -L / 2, xR = L / 2, zO = W / 2

    // corner fittings: 8 castings, each with its apertures (top/bottom, side, end) as pockets
    for (const [i, x] of [[0, xF + CF[0] / 2], [1, xR - CF[0] / 2]]) for (const [j, y] of [[0, CF[1] / 2], [1, H - CF[1] / 2]]) for (const [k, z] of [[0, -zO + CF[2] / 2], [1, zO - CF[2] / 2]]) {
        const n = `fitting-${i}${j}${k}`
        b.box(n, 'steel-paint', [x - CF[0] / 2, y - CF[1] / 2, z - CF[2] / 2], [x + CF[0] / 2, y + CF[1] / 2, z + CF[2] / 2], {round: 3 * MM})
        if (lod === 0) { // (apertures: LOD 0; at the LOD 1 distance, 21 m, they are a few pixels of shadow)
            const sx = i ? 1 : -1, sy = j ? 1 : -1, sz = k ? 1 : -1
            b.run({op: 'primitive', type: 'cube', name: `${n}-v`, width: 124 * MM, height: 60 * MM, depth: 63 * MM, position: [x, y + sy * CF[1] / 2, z]})
            b.run({op: 'primitive', type: 'cube', name: `${n}-s`, width: 78 * MM, height: 51 * MM, depth: 60 * MM, position: [x, y, z + sz * CF[2] / 2]})
            b.run({op: 'primitive', type: 'cube', name: `${n}-e`, width: 60 * MM, height: 51 * MM, depth: 63 * MM, position: [x + sx * CF[0] / 2, y, z]})
            b.cut(n, [`${n}-v`, `${n}-s`, `${n}-e`])
        }
    }

    // corner posts between the fittings
    for (const [i, x0, x1] of [[0, xF, xF + POST_F], [1, xR - POST_SET - POST_R, xR - POST_SET]]) for (const [k, s] of [[0, -1], [1, 1]]) {
        const d = i ? POST_R : POST_F
        const z0 = s > 0 ? zO - d : -zO, z1 = s > 0 ? zO : -zO + d
        b.box(`post-${i}${k}`, 'steel-paint', [x0, CF[1], z0], [x1, H - CF[1], z1])
        b.contact(`post-${i}${k}`, `fitting-${i}0${k}`)
        b.contact(`fitting-${i}1${k}`, `post-${i}${k}`)
    }

    // side rails, bottom and top, between the fittings
    for (const [k, s] of [[0, -1], [1, 1]]) {
        const zr = s > 0 ? [zO - RAIL_B[1], zO] : [-zO, -zO + RAIL_B[1]]
        b.box(`rail-b${k}`, 'steel-paint', [xF + CF[0], 13 * MM, zr[0]], [xR - CF[0], 13 * MM + RAIL_B[0], zr[1]])
        const zt = s > 0 ? [zO - RAIL_T[1], zO] : [-zO, -zO + RAIL_T[1]]
        b.box(`rail-t${k}`, 'steel-paint', [xF + CF[0], H - 10 * MM - RAIL_T[0], zt[0]], [xR - CF[0], H - 10 * MM, zt[1]])
    }

    // side walls: corrugated sheet between the posts and the rails
    const wallX = [xF + POST_F, xR - POST_SET - POST_R], wallY = [13 * MM + RAIL_B[0], H - 10 * MM - RAIL_T[0]]
    for (const [k, s] of [[0, -1], [1, 1]]) {
        const n = `wall-${k}`
        if (lod < 2) {
            const line = corrugation(wallX[0], wallX[1], s * (zO - 4 * MM), s)
            b.prismY(n, 'steel-paint', sheet(line, s).map(([x, z]) => [x, z]), wallY[0], wallY[1])
        } else b.box(n, 'steel-paint', [wallX[0], wallY[0], s > 0 ? zO - 4 * MM - DEPTH : -zO + 4 * MM], [wallX[1], wallY[1], s > 0 ? zO - 4 * MM : -zO + 4 * MM + DEPTH])
        b.contact(n, `rail-b${k}`); b.contact(`rail-t${k}`, n)
    }

    // front wall (-x): corrugated across z, between the front posts, on a bottom sill under a header
    b.box('front-sill', 'steel-paint', [xF, 13 * MM, -zO + POST_F], [xF + POST_F, 13 * MM + RAIL_B[0], zO - POST_F])
    b.box('front-header', 'steel-paint', [xF, H - 10 * MM - RAIL_T[0], -zO + POST_F], [xF + POST_F, H - 10 * MM, zO - POST_F])
    if (lod < 2) {
        const line = corrugation(-zO + POST_F, zO - POST_F, xF + 4 * MM, -1)
        b.prismY('front-wall', 'steel-paint', sheet(line, -1).map(([z, x]) => [x, z]), wallY[0], wallY[1])
    } else b.box('front-wall', 'steel-paint', [xF + 4 * MM, wallY[0], -zO + POST_F], [xF + 4 * MM + DEPTH, wallY[1], zO - POST_F])
    b.contact('front-wall', 'front-sill'); b.contact('front-header', 'front-wall')

    // roof: a sheet between the top rails with stamped transverse ribs
    const roofY = H - 10 * MM - 22 * MM
    b.box('roof', 'steel-paint', [xF + POST_F, roofY, -zO + RAIL_T[1]], [wallX[1], roofY + SHEET, zO - RAIL_T[1]])
    if (lod === 0) {
        let r = 0
        for (let x = xF + POST_F + PITCH / 2; x < wallX[1] - PITCH / 2; x += PITCH) {
            b.box(`roof-rib-${r}`, 'steel-paint', [x - 50 * MM, roofY + SHEET, -zO + RAIL_T[1] + 40 * MM], [x + 50 * MM, roofY + SHEET + 15 * MM, zO - RAIL_T[1] - 40 * MM])
            b.contact(`roof-rib-${r++}`, 'roof')
        }
    }
    for (const k of [0, 1]) b.allowOverlap('roof', `rail-t${k}`, 'box overlap only'), b.touches('roof', `rail-t${k}`, 'the roof sheet is welded between the top rails')

    // rear frame: sill and header across the door opening
    // (their rear face is the door plane minus the leaf: the locking bars and cam keepers stand in front of it)
    const xFrame = xR - 70 * MM - DOOR_T
    b.box('door-sill', 'steel-paint', [xR - POST_SET - POST_R, 13 * MM, -zO + CF[2]], [xFrame, 13 * MM + SILL, zO - CF[2]])
    b.box('door-header', 'steel-paint', [xR - POST_SET - POST_R, H - 10 * MM - HEADER, -zO + CF[2]], [xFrame, H - 10 * MM, zO - CF[2]])

    // bottom cross members (LOD 0: only seen from below)
    if (lod > 0) b.dropSlot('steel-dark', 'the cross members are under the floor: only a view from below shows them')
    if (lod === 0) for (let i = 0, x = xF + 400 * MM; x < xR - 400 * MM; x += 300 * MM, i++) {
        b.box(`cross-${i}`, 'steel-dark', [x - 22 * MM, 13 * MM + 40 * MM, -zO + RAIL_B[1]], [x + 22 * MM, 13 * MM + RAIL_B[0], zO - RAIL_B[1]])
        for (const k of [0, 1]) b.touches(`cross-${i}`, `rail-b${k}`, 'welded between the side rails')
    }

    // doors: two leaves in the rear frame, hinged on the posts; each leaf is a frame, a corrugated panel, two
    // locking bars with guides and a handle, unioned into one moving part
    const doorY = [13 * MM + SILL, H - 10 * MM - HEADER]
    const xD = xR - 70 * MM // the leaves' outer face: bars and handles stay inside the fittings' end face
    for (const [k, s] of [[0, -1], [1, 1]]) {
        const n = `door-${k}`
        const zh = s * (zO - POST_R), zc = s * 3 * MM // hinge side and the centre gap
        const z0 = Math.min(zh, zc), z1 = Math.max(zh, zc)
        b.box(n, 'steel-paint', [xD - DOOR_T, doorY[0] + 5 * MM, z0], [xD, doorY[1] - 5 * MM, z1])
        if (lod < 2) {
            const parts = []
            // panel corrugation: a few raised vertical ribs on the face
            const ribs = lod === 0 ? corrugation(z0 + 60 * MM, z1 - 60 * MM, xD, -1).filter(([, v]) => v < xD - 1e-6) : []
            for (let i = 0; i + 1 < ribs.length; i += 2) {
                const r = `${n}-rib${i}`
                b.run({op: 'primitive', type: 'cube', name: r, width: 12 * MM, height: doorY[1] - doorY[0] - 160 * MM, depth: INNER, position: [xD + 6 * MM - 1 * MM, (doorY[0] + doorY[1]) / 2, (ribs[i][0] + ribs[i + 1][0]) / 2]})
                parts.push(r)
            }
            // two locking bars per leaf, with guides, a handle and hinge blocks
            for (const f of [0.25, 0.7]) {
                const zb = s * (3 * MM + (zO - POST_R - 3 * MM) * f), bar = `${n}-bar${f}` // measured from the centre edge
                b.run({op: 'primitive', type: 'cylinder', name: bar, radius: BAR_R, height: doorY[1] - doorY[0] + 60 * MM, axis: 'y', segments: [12, 8][lod], position: [xD + 30 * MM, (doorY[0] + doorY[1]) / 2, zb]})
                parts.push(bar)
                if (lod === 0) for (const y of [doorY[0] + 300 * MM, (doorY[0] + doorY[1]) / 2 + 300 * MM, doorY[1] - 300 * MM]) {
                    const g = `${n}-guide${f}-${Math.round(y * 1000)}`
                    b.run({op: 'primitive', type: 'cube', name: g, width: 45 * MM, height: 50 * MM, depth: 50 * MM, position: [xD + 20 * MM, y, zb]})
                    parts.push(g)
                }
                const h = `${n}-handle${f}`
                b.run({op: 'primitive', type: 'cube', name: h, width: 30 * MM, height: 40 * MM, depth: 300 * MM, position: [xD + 50 * MM, (doorY[0] + doorY[1]) / 2 - 100 * MM, zb + s * 150 * MM]}) // the lever lies towards the hinge
                parts.push(h)
            }
            // hinges: a blade from the leaf edge round behind the post's end face to a knuckle on the pin
            for (const y of [doorY[0] + 250 * MM, doorY[0] + 900 * MM, doorY[1] - 900 * MM, doorY[1] - 250 * MM]) {
                const g = `${n}-hinge-${Math.round(y * 1000)}`
                const zEdge = s * (zO - POST_R), zPin = s * (zO - 30 * MM)
                b.run({op: 'primitive', type: 'cube', name: g + 'a', width: xR - 20 * MM - (xD - DOOR_T), height: 80 * MM, depth: 10 * MM, position: [(xR - 20 * MM + xD - DOOR_T) / 2, y, zEdge - s * 5 * MM]})
                b.run({op: 'primitive', type: 'cube', name: g + 'b', width: 10 * MM, height: 80 * MM, depth: Math.abs(zPin - zEdge) + 10 * MM, position: [xR - 25 * MM, y, (zPin + zEdge) / 2]})
                parts.push(g + 'a', g + 'b')
                if (lod === 0) { // the knuckle (LOD 0): a Ø30 pin housing
                    b.run({op: 'primitive', type: 'cylinder', name: g + 'c', radius: 15 * MM, height: 100 * MM, axis: 'y', segments: 12, position: [xR - 15 * MM, y, zPin]})
                    parts.push(g + 'c')
                }
            }
            b.run({op: 'boolean', object: n, with: parts, operation: 'UNION'})
        }
        b.touches(n, 'door-sill', 'the leaf closes over the sill'); b.touches(n, 'door-header', 'and under the header')
        b.allowOverlap(n, `post-1${k}`, 'box overlap only: the leaf meets the post'); b.touches(n, `post-1${k}`, 'the leaf meets the post')
        b.moves(n, [xR - 15 * MM, 0, s * (zO - 30 * MM)], 'y', s < 0 ? [45, 90, 135, 180] : [-45, -90, -135, -180]) // (the fold back to the sides, ~270°, is not checked: the hinge offset is chosen, not sourced)
    }
    b.touches('door-0', 'door-1', 'the leaves meet at the centre (3 mm gap)')

    b.envelope([L, H, W], 2 * MM)
    b.landmark('length 6058 (fittings)', 'fitting-110', 'max', 'x', L / 2)
    b.landmark('height 2591', 'fitting-011', 'max', 'y', H)
    b.landmark('width 2438', 'fitting-001', 'max', 'z', W / 2)
    b.landmark('corner fitting 178 x 118 x 162', 'fitting-000', 'size', 'x', CF[0])
    if (lod < 2) b.landmark('side wall corrugation depth 36 + sheet', 'wall-1', 'size', 'z', DEPTH + SHEET)
    b.budget([25000, 6000, 600][lod])
    return b
}
