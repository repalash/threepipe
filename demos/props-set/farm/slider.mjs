/**
 * A sliding door pair on a box track (farm-set.spec.md 1.11): two leaves hung by trolleys in a box rail on brackets
 * on a header board over the opening, a hood over the rail, stay rollers at the floor, end stops in the rail.
 *
 * Frame: centred on the opening, on the floor; z = 0 is the host wall's outermost face (the battens' or ribs' crest);
 * the door is outside it, in +z. Each leaf slides away from the centre by its own width, clearing the opening.
 * Sizes are chosen (spec 1.11): no hardware sheet was read.
 */
import {MM, IN} from '../lib.mjs'
import {PROFILES, profileLine, sheetSection} from './farm.mjs'

const O = 3 * IN, HO = 3 * IN, MEET = 3 * MM // overlap at the jambs and the head; half the gap at the meeting stiles
const HEADER = [38 * MM, 184 * MM], ZB = 45 * MM // a 2x8 header on the wall; the leaf's back, clear of the header
const BOARD = [19 * MM, 8 * IN], FRAME = [19 * MM, 140 * MM] // 1x8 boards; 1x6 stiles, rails and braces (white)
const RAIL = [45 * MM, 3 * MM, 12 * MM] // box rail size, wall, bottom slot
const WHEEL = [18 * MM, 15 * MM], STRAP = [40 * MM, 6 * MM]

export function buildSlider(b, {width, height, material = 'wood', slot = 'barn-paint', frameSlot = 'trim'} = {}) {
    const lod = b.lod, W = width, H = height
    const steel = material === 'steel'
    const T = steel ? 0.75 * IN + 2 * MM + 40 * MM : BOARD[0] + FRAME[0] // leaf thickness: panel on a 40 mm frame, or boards + frame
    const z0 = ZB, z1 = ZB + T, zc = steel ? ZB + 20 * MM : ZB + BOARD[0] // the rail's centre over the leaf's back layer
    const yTop = H + HO, yBot = 25 * MM
    const yr0 = yTop + 0.06, yr1 = yr0 + RAIL[0] // the rail's bottom and top
    const D = W / 2 + 10 * MM // travel: the leading stile clears the jamb by 10 mm
    const LR = W + O + 0.11 // the rail's half length: a leaf at full travel plus its trolley's room
    const seg = [16, 8, 6][lod]

    // ---- the header, brackets, rail, hood (on the wall) ----
    b.box('header', 'wood-raw', [-LR - 0.05, H + 0.03, 0], [LR + 0.05, H + 0.03 + HEADER[1], HEADER[0]])
    const rz = [zc - RAIL[0] / 2, zc + RAIL[0] / 2]
    if (lod < 2) {
        // a C open at the bottom: top, two sides, two lips with the slot between
        b.box('rail-top', 'steel-dark', [-LR, yr1 - RAIL[1], rz[0]], [LR, yr1, rz[1]])
        b.box('rail-back', 'steel-dark', [-LR, yr0, rz[0]], [LR, yr1 - RAIL[1], rz[0] + RAIL[1]])
        b.box('rail-front', 'steel-dark', [-LR, yr0, rz[1] - RAIL[1]], [LR, yr1 - RAIL[1], rz[1]])
        b.box('rail-lip-b', 'steel-dark', [-LR, yr0, rz[0] + RAIL[1]], [LR, yr0 + RAIL[1], zc - RAIL[2] / 2])
        b.box('rail-lip-f', 'steel-dark', [-LR, yr0, zc + RAIL[2] / 2], [LR, yr0 + RAIL[1], rz[1] - RAIL[1]])
        b.contact('rail-top', 'rail-back'); b.contact('rail-top', 'rail-front')
        b.contact('rail-lip-b', 'rail-back', 'z'); b.contact('rail-front', 'rail-lip-f', 'z')
        for (const x of [-LR + 0.02, LR - 0.05]) { // end stops inside the rail
            const n = `stop-${x < 0 ? 'l' : 'r'}`
            b.box(n, 'steel-dark', [x, yr0 + RAIL[1], rz[0] + RAIL[1]], [x + 0.03, yr1 - RAIL[1], rz[1] - RAIL[1]])
            b.contact('rail-top', n); b.contact(n, 'rail-lip-b')
        }
    } else b.box('rail-top', 'steel-dark', [-LR, yr0, rz[0]], [LR, yr1, rz[1]])
    const nb = Math.max(2, Math.round(LR * 2 / 1.2)) + 1 // brackets about every 1.2 m
    for (let i = 0; i < nb; i++) {
        const x = -LR + 0.04 + (2 * LR - 0.12) * i / (nb - 1), n = `bracket-${i}`
        b.box(n, 'steel-dark', [x, yr0 + 0.005, HEADER[0]], [x + 0.04, yr1 - 0.005, rz[0]])
        b.contact(lod < 2 ? 'rail-back' : 'rail-top', n, 'z'); b.contact(n, 'header', 'z')
    }
    b.prismX('hood', 'steel-dark', [[HEADER[0], yr1 + 0.06], [rz[1] + 0.03, yr1 + 0.02], [rz[1] + 0.03, yr1 + 0.017], [HEADER[0], yr1 + 0.057]], -LR - 0.05, LR + 0.05)
    b.touches('hood', 'header', 'flashed onto the header')

    // ---- the leaves ----
    for (const [side, sx] of [['l', -1], ['r', 1]]) {
        const leaf = `leaf-${side}`, kids = []
        const xa = sx * MEET, xb = sx * (W / 2 + O), lx = [Math.min(xa, xb), Math.max(xa, xb)], lw = lx[1] - lx[0]
        if (!steel) {
            b.box(leaf, slot, [lx[0], yBot, z0], [lx[1], yTop, z0 + BOARD[0]])
            if (lod === 0) { // the joints between the 1x8 boards, 3 mm V grooves on the outside
                const cuts = []
                for (let x = lx[0] + BOARD[1]; x < lx[1] - 0.05; x += BOARD[1]) {
                    const c = `${leaf}-joint-${cuts.length}`
                    b.run({op: 'primitive', type: 'cube', name: c, width: 4 * MM, height: yTop - yBot + 0.02, depth: 6 * MM, position: [x, (yTop + yBot) / 2, z0 + BOARD[0]]})
                    b.run({op: 'transform', object: c, angle: Math.PI / 4, axis: 'y', pivot: [x, 0, z0 + BOARD[0]]})
                    cuts.push(c)
                }
                b.cut(leaf, cuts)
            }
            // the frame on the outside: stiles, three rails, a Z brace in each half
            const fz = [z0 + BOARD[0], z1], fw = FRAME[1]
            const st = (n, mn, mx) => { b.board(n, frameSlot, mn, mx); b.contact(n, leaf, 'z'); kids.push(n) }
            st(`${leaf}-stile-a`, [lx[0], yBot, fz[0]], [lx[0] + fw, yTop, fz[1]])
            st(`${leaf}-stile-b`, [lx[1] - fw, yBot, fz[0]], [lx[1], yTop, fz[1]])
            const ym = (yBot + yTop) / 2
            for (const [k, y0] of [['bot', yBot], ['mid', ym - fw / 2], ['top', yTop - fw]]) st(`${leaf}-rail-${k}`, [lx[0] + fw, y0, fz[0]], [lx[1] - fw, y0 + fw, fz[1]])
            if (lod < 2) for (const [k, ya, yb] of [['lo', yBot + fw, ym - fw / 2], ['hi', ym + fw / 2, yTop - fw]]) {
                // a brace from the low corner at the leading stile up to the high corner at the trailing one
                const xL = sx > 0 ? lx[0] + fw : lx[1] - fw, xT = sx > 0 ? lx[1] - fw : lx[0] + fw
                const dir = Math.sign(xT - xL), bw = fw * Math.hypot(xT - xL, yb - ya) / (yb - ya) // the band's width along a rail
                const sec = [[xL, ya], [xL + dir * bw, ya], [xT, yb], [xT - dir * bw, yb]]
                const n = `${leaf}-brace-${k}`
                b.prismZ(n, frameSlot, sec, fz[0], fz[1]); b.contact(n, leaf, 'z'); kids.push(n)
                for (const s of [`${leaf}-stile-a`, `${leaf}-stile-b`, `${leaf}-rail-bot`, `${leaf}-rail-mid`, `${leaf}-rail-top`]) b.touches(n, s, 'the brace is cut to fit between rail and stile')
            }
            for (const s of ['stile-a', 'stile-b']) for (const r of ['bot', 'mid', 'top']) b.touches(`${leaf}-rail-${r}`, `${leaf}-${s}`, 'butted between the stiles')
        } else {
            // steel: a 40 mm tube frame faced with ag panel (ribs vertical, in +z)
            const pr = PROFILES.ag, mode = lod === 0 ? 'full' : lod === 1 ? 'coarse' : 'flat'
            const line = profileLine(pr, lx[0], lx[1], mode).map(([u, v]) => [u, z0 + 40 * MM + 0.5 * MM + v])
            // flat (LOD 2): the face at the mean plane, the back still on the frame (a slab, not a sheet floating 6 mm off it)
            b.prismY(leaf, slot, sheetSection(line, mode === 'flat' ? line[0][1] - z0 - 40 * MM : 0.5 * MM, 1), yBot, yTop)
            const fr = (n, mn, mx) => { b.box(n, 'steel-dark', mn, mx); b.contact(leaf, n, 'z'); kids.push(n) }
            fr(`${leaf}-frame-a`, [lx[0], yBot, z0], [lx[0] + 0.04, yTop, z0 + 0.04])
            fr(`${leaf}-frame-b`, [lx[1] - 0.04, yBot, z0], [lx[1], yTop, z0 + 0.04])
            for (const [k, y0] of [['bot', yBot], ['mid', (yBot + yTop) / 2 - 0.02], ['top', yTop - 0.04]]) {
                fr(`${leaf}-frame-${k}`, [lx[0] + 0.04, y0, z0], [lx[1] - 0.04, y0 + 0.04, z0 + 0.04])
                for (const s of ['a', 'b']) b.touches(`${leaf}-frame-${k}`, `${leaf}-frame-${s}`, 'welded between the stiles')
            }
        }
        // trolleys: a strap from the leaf's top (steel: the top tube, behind the panel) into the rail's slot, a wheel on the lips
        if (lod < 2) for (const [k, x] of [['a', lx[0] + 0.15], ['b', lx[1] - 0.15]]) {
            const s = `${leaf}-strap-${k}`, w = `${leaf}-wheel-${k}`
            b.box(s, 'steel-dark', [x - STRAP[0] / 2, yTop, zc - STRAP[1] / 2], [x + STRAP[0] / 2, yr0 + RAIL[1], zc + STRAP[1] / 2]) // up through the slot to the wheel's hub carrier
            b.cyl(w, 'steel-dark', [x, yr0 + RAIL[1] + WHEEL[0], zc - WHEEL[1] / 2], WHEEL[0], WHEEL[1], {axis: 'z', segments: seg})
            b.contact(s, steel ? `${leaf}-frame-top` : leaf); b.touches(w, s, 'the wheel on its axle'); kids.push(s, w)
            b.touches(s, 'rail-*', 'through the slot (clear)'); b.touches(w, 'rail-*', 'rolls on the lips')
            if (lod < 2) b.touches(w, 'stop-*', 'clear of the end stops at full travel')
        }
        for (const k of kids) b.attach(k, leaf)
        b.slides(leaf, [sx, 0, 0], [D / 2, D])
        b.touches(leaf, 'header', 'the leaf top passes in front of the header (clear)')
        for (const k of kids) b.touches(k, 'header', 'clear in front of the header')
    }
    // stay rollers at the floor, just outside the opening, in front of the leaves' bottoms
    if (lod < 2) for (const [side, sx] of [['l', -1], ['r', 1]]) {
        const x = sx * (W / 2 + 0.1), br = `guide-${side}`, ro = `guide-${side}-roller`
        b.box(br, 'steel-dark', [x - 0.03, 0, 0], [x + 0.03, 0.02, z1 + 0.045])
        b.cyl(ro, 'steel-dark', [x, 0.02, z1 + 0.002 + 0.02], 0.02, 0.06, {segments: seg})
        b.contact(ro, br)
    }
    b.touches('leaf-l', 'leaf-r', 'the meeting stiles, 6 mm apart')
    return {D, LR, T, O, yTop, yr1, z1}
}
