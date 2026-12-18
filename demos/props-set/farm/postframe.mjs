/**
 * A post-frame (pole) building (farm-set.spec.md 1.2), after the NRCS Pennsylvania prescriptive post-frame spec (2022):
 * glulam columns 8 ft o.c. on the sidewalls, trusses 4 ft o.c. (4:12 top chords, flat bottom chords) bearing on the
 * columns and on doubled girders between them, 2x4 girts 20 in o.c. outside the columns over a 2x8 skirt board, 2x4
 * purlins 24 in o.c. on the trusses, knee braces at the sidewall columns, 29 ga ag panel (36 in, 3/4 in ribs 9 in o.c.)
 * on walls and roof, a 2 ft eave overhang.
 *
 * Local frame: the ridge along x (length L), the span across z (B, out to out of the columns), the front sidewall at +z;
 * y up from the grade. A wrapper turns it (the workshop's door gable to the front). Openings: `openings` lists them per
 * wall; each is framed (jambs, header) and cut through the girts and the steel.
 */
import {MM, IN} from '../lib.mjs'
import {FT, PROFILES, profileLine, sheetSection, reliefMode, px, switchAt, Near} from './farm.mjs'

const T2 = 1.5 * IN, W4 = 3.5 * IN, W6 = 5.5 * IN, W8 = 7.25 * IN, W10 = 9.25 * IN // dressed lumber
const SKIRT = W8, GIRT = 20 * IN, PURLIN = 24 * IN, OVER = 2 * FT, PITCH = 4 / 12
const t = 0.5 * MM, AG = PROFILES.ag

/** a band of width w (perpendicular) round the segment a -> b in a plane, as a quad [[u, v] ...] */
function band(a, b, w) {
    const d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d), n = [-d[1] / l * w / 2, d[0] / l * w / 2]
    return [[a[0] + n[0], a[1] + n[1]], [b[0] + n[0], b[1] + n[1]], [b[0] - n[0], b[1] - n[1]], [a[0] - n[0], a[1] - n[1]]]
}
/** where the line p + s d meets the line y = m z + c (in [z, y]) */
function hit(p, d, m, c) { const s = (m * p[0] + c - p[1]) / (d[1] - m * d[0]); return [p[0] + s * d[0], p[1] + s * d[1]] }

/**
 * opts: L, B, eave, open (the +z sidewall open), slab, diag (for the LOD rule), openings:
 *   [{wall: 'end+' | 'end-' | 'side+' | 'side-', kind: 'door' | 'walk' | 'window', c (centre along the wall), w, h, sill}]
 * Returns the frame's numbers and each opening's inside-face plane, for the products the wrapper places.
 */
export function buildPostFrame(b, {L, B, eave, open = false, slab = true, diag, openings = [], R = new Near(b)}) {
    const lod = b.lod
    const mode = lod === 0 ? 'full' : lod === 1 ? 'coarse' : reliefMode(AG.pitch / px(switchAt(2, diag)))
    const zs = B / 2, xe = L / 2 // the columns' outer faces
    const colSide = open ? [6 * IN, W8] : [4.5 * IN, W8] // 4-ply / 3-ply 2x8 (x, z)
    const colEnd = [W6, 4.5 * IN] // 3-ply 2x6 (x depth, z width)
    const y0 = slab ? 0.1 : 0 // (chosen) the slab's top
    const Eh = eave // the bottom chords' underside (NRCS: the ceiling or eave height)
    const ytc = z => Eh + W6 + (zs - Math.abs(z)) * PITCH // the top chords' underside
    const cos = 1 / Math.hypot(1, PITCH), dvTop = W6 / cos
    const zT = zs + OVER // the truss tails
    const xt = (i, n) => -xe + (L - T2) * i / n + T2 / 2 // truss centres, 4 ft apart, the end ones flush with the ends
    const nT = Math.round(L / (4 * FT)), nC = Math.round(L / (8 * FT))
    const parts = {cols: [], girts: [], steel: [], truss: [], purl: [], frame: []}
    const op = w => openings.filter(o => o.wall === w)

    // ---- slab ----
    if (slab) {
        R.box('slab', 'concrete', [-xe + colEnd[0], 0, -zs + colSide[1]], [xe - colEnd[0], y0, zs - colSide[1]])
    }
    // ---- sidewall columns (8 ft) and girders between them, endwall columns (≤ 8 ft) ----
    for (const [s, sz] of [['f', 1], ['b', -1]]) {
        const cw = s === 'f' ? colSide : [4.5 * IN, W8]
        const zo = sz * zs, zi = sz * (zs - cw[1])
        for (let i = 0; i <= nC; i++) {
            const xc = Math.max(-xe + cw[0] / 2, Math.min(xe - cw[0] / 2, -xe + L * i / nC)), n = `col-${s}${i}`
            R.box(n, 'wood-raw', [xc - cw[0] / 2, 0, Math.min(zo, zi)], [xc + cw[0] / 2, Eh, Math.max(zo, zi)])
            parts.cols.push(n)
            if (slab) R.t(n, 'slab', 'the slab is poured against the column')
        }
        // a doubled 2x10 girder on the columns' inner faces, its top at the eave: the trusses between columns bear on it
        const g = `girder-${s}`
        R.box(g, 'wood-raw', [-xe + (open && s === 'f' ? 0 : 0), Eh - W10, Math.min(zi, zi - sz * 2 * T2)], [xe, Eh, Math.max(zi, zi - sz * 2 * T2)])
        for (let i = 0; i <= nC; i++) b.contact(sz > 0 ? `col-${s}${i}` : g, sz > 0 ? g : `col-${s}${i}`, 'z')
    }
    const endCols = {}
    for (const [s, sx] of [['p', 1], ['m', -1]]) {
        const w = sx > 0 ? 'end+' : 'end-', ops = op(w).filter(o => o.kind !== 'window') // no column in a door's way
        const zsList = []
        for (let z = -zs + 8 * FT; z < zs - 4 * FT; z += 8 * FT) if (!ops.some(o => Math.abs(z - o.c) < o.w / 2 + 0.3)) zsList.push(z)
        for (const o of ops.filter(o => o.kind === 'door')) zsList.push(o.c - o.w / 2 - colEnd[1] / 2, o.c + o.w / 2 + colEnd[1] / 2) // an overhead door's jambs are columns
        endCols[s] = zsList.sort((a, c) => a - c)
        endCols[s].forEach((z, i) => {
            const n = `ecol-${s}${i}`, x0 = sx > 0 ? xe - colEnd[0] : -xe
            R.box(n, 'wood-raw', [x0, 0, z - colEnd[1] / 2], [x0 + colEnd[0], Eh, z + colEnd[1] / 2]); parts.cols.push(n)
            if (slab) R.t(n, 'slab', 'the slab is poured against the column')
        })
    }
    // ---- trusses: two top chords (2x6), a bottom chord (2x6), four W webs (2x4); on the columns and girders ----
    const webs = lod < 2
    for (let i = 0; i <= nT; i++) {
        const x = xt(i, nT), xa = x - T2 / 2, xb = x + T2 / 2, n = `truss-${i}`
        R.box(`${n}-bc`, 'wood-raw', [xa, Eh, -zs], [xb, Eh + W6, zs])
        b.contact(`${n}-bc`, 'girder-f'); b.contact(`${n}-bc`, 'girder-b')
        for (const [k, sz] of [['a', 1], ['b', -1]]) {
            const tc = `${n}-tc${k}`
            R.prismX(tc, 'wood-raw', [[0, ytc(0)], [sz * zT, ytc(sz * zT)], [sz * zT, ytc(sz * zT) + dvTop], [0, ytc(0) + dvTop]], xa, xb)
            R.t(tc, `${n}-bc`, 'the heel: the top chord on the bottom chord\'s end')
            if (webs) {
                // Fink webs: from the bottom chord's third point up to the top chord's quarter point and to the peak
                const zb3 = sz * zs / 3, zq = sz * zs / 2, yb = Eh + W6, e = 3.9 * IN
                for (const [w, za, zt] of [['q', zb3 + sz * e, zq], ['p', zb3 - sz * e, sz * 5 * IN]]) { // the peak web stops short of the peak, on its own chord
                    const a = [za, yb], c = [zt, ytc(zt)], d = [c[0] - a[0], c[1] - a[1]]
                    const q = band(a, c, W4).map(([u, v], j) => j === 0 || j === 3 ? hit([u, v], d, 0, yb) : hit([u, v], d, -sz * PITCH, Eh + W6 + zs * PITCH))
                    R.prismX(`${n}-w${k}${w}`, 'wood-raw', q, xa, xb)
                    R.t(`${n}-w${k}${w}`, `${n}-bc`, 'plated to the bottom chord'); R.t(`${n}-w${k}${w}`, `${n}-tc*`, 'plated to the top chord')
                }
            }
        }
        R.t(`${n}-tca`, `${n}-tcb`, 'the peak'); if (webs) R.t(`${n}-wap`, `${n}-wbp`, 'the two peak webs side by side')
        parts.truss.push(n)
    }
    R.t('truss-*', 'col-*', 'the trusses bear on the columns (notched in the NRCS detail; here on their tops)')
    R.t('truss-*', 'girder-*', 'on the girders'); R.t('truss-*', 'ecol-*', 'the end trusses on the endwall columns')
    // knee braces: from each sidewall column up to the bottom chord, in the truss's plane (LOD 0, 1)
    if (lod < 2) for (const [s, sz] of [['f', 1], ['b', -1]]) for (let i = 1; i < nC; i++) {
        const cw = s === 'f' ? colSide : [4.5 * IN, W8], zi = sz * (zs - cw[1]), xtr = xt(2 * i, nT)
        const a = [zi, Eh - 4 * FT], c = [zi - sz * 4 * FT, Eh + W6 / 2], d = [c[0] - a[0], c[1] - a[1]]
        // its foot cut to the column's face (a near-vertical line through z = zi), its top square on the chord's side
        const q = band(a, c, W6).map(([u, v], j) => j === 0 || j === 3 ? hit([u, v], d, 1e6, -1e6 * zi) : [u, v])
        const n = `knee-${s}${i}`
        R.prismX(n, 'wood-raw', q, xtr + T2 / 2, xtr + 1.5 * T2)
        R.t(n, `col-${s}${i}`, 'bolted to the column'); R.t(n, `truss-${2 * i}-*`, 'bolted to the bottom chord\'s side'); R.t(n, `girder-${s}`, 'under the girder'); R.t(n, 'truss-*', 'beside the trusses')
    }
    // ---- girts and skirt boards (outside the columns), cut round the openings ----
    const yRows = [], gy = []
    for (let y = SKIRT + GIRT; y < Eh - W4; y += GIRT) gy.push(y)
    const girtRun = (name, wall, a0, a1, y, h, put) => {
        // the run from a0 to a1 along the wall, less the openings it crosses
        let segs = [[a0, a1]]
        for (const o of op(wall)) {
            const top = (o.sill ?? y0) + o.h, bot = o.sill ?? 0
            if (y + h > bot && y < top) segs = segs.flatMap(([p, q]) => [[p, Math.min(q, o.c - o.w / 2)], [Math.max(p, o.c + o.w / 2), q]]).filter(([p, q]) => q - p > 0.05)
        }
        segs.forEach(([p, q], k) => put(`${name}-${k}`, p, q))
    }
    const sideRows = open => [...(open ? [] : [[0, SKIRT, 'skirt']]), ...(open ? [] : gy.map((y, i) => [y, W4, `girt${i}`]))]
    for (const [s, sz] of [['f', 1], ['b', -1]]) {
        if (s === 'f' && open) continue
        for (const [y, h, k] of sideRows(false)) girtRun(`${k}-${s}`, sz > 0 ? 'side+' : 'side-', -xe, xe, y, h, (n, p, q) => {
            if (k !== 'skirt' && lod === 2) return
            R.board(n, k === 'skirt' ? 'wood-raw' : 'wood-raw', [p, y, sz > 0 ? zs : -zs - T2], [q, y + h, sz > 0 ? zs + T2 : -zs]); parts.girts.push(n)
            R.t(n, 'col-*', 'nailed to the columns')
        })
    }
    for (const [s, sx] of [['p', 1], ['m', -1]]) {
        const rows = [[0, SKIRT, 'skirt'], ...gy.map((y, i) => [y, W4, `girt${i}`])]
        // the gable: more rows up the end truss, each cut to the slope
        for (let y = gy.at(-1) + GIRT; y < ytc(0) - W4; y += GIRT) rows.push([y, W4, `gable${rows.length}`])
        for (const [y, h, k] of rows) {
            const half = y + h > Eh + W6 ? zs - (y + h - Eh - W6) / PITCH : zs + T2
            if (half < 0.3) continue
            girtRun(`${k}-${s}`, sx > 0 ? 'end+' : 'end-', -half, half, y, h, (n, p, q) => {
                if (k !== 'skirt' && lod === 2) return
                R.board(n, 'wood-raw', [sx > 0 ? xe : -xe - T2, y, p], [sx > 0 ? xe + T2 : -xe, y + h, q]); parts.girts.push(n)
                R.t(n, 'ecol-*', 'nailed to the endwall columns'); R.t(n, 'col-*', 'nailed to the corner columns'); R.t(n, 'truss-*', 'nailed to the end truss')
            })
        }
    }
    R.t('truss-*', 'girt*', 'the truss tails pass over the top girts');     R.t('skirt-*', 'girt*', 'the skirt board under the girts'); R.t('girt*', 'girt*', 'meet at the corners'); R.t('gable*', 'girt*', 'meet at the corners')
    R.t('skirt-*', 'skirt-*', 'meet at the corners'); R.t('gable*', 'gable*', 'meet at the corners')
    // ---- the openings' framing: jambs (2x6) and a header (doubled 2x10) in the girt plane and the column depth ----
    for (const [k, o] of openings.entries()) {
        const end = o.wall.startsWith('end'), sg = o.wall.endsWith('+') ? 1 : -1
        const face = end ? xe : zs, depth = end ? colEnd[0] : W8
        const bot = o.sill ?? 0, top = (o.sill ?? y0) + o.h
        const box = (n, a0, a1, y0b, y1b) => {
            const lo = sg > 0 ? face - depth : -face, hi = sg > 0 ? face : -face + depth // in the columns' depth; the girts run outside it
            if (end) R.box(n, 'wood-raw', [lo, y0b, a0], [hi, y1b, a1]); else R.box(n, 'wood-raw', [a0, y0b, lo], [a1, y1b, hi])
            parts.frame.push(n)
            R.t(n, 'girt*', 'framed between the girts'); R.t(n, 'skirt-*', 'on the skirt'); R.t(n, 'col-*', 'beside the columns'); R.t(n, 'ecol-*', 'beside the columns')
            R.t(n, 'gable*', 'framed between the girts'); if (slab) R.t(n, 'slab', 'on the slab')
        }
        if (o.kind !== 'door') { box(`open${k}-jamb-a`, o.c - o.w / 2 - T2, o.c - o.w / 2, bot, top); box(`open${k}-jamb-b`, o.c + o.w / 2, o.c + o.w / 2 + T2, bot, top) }
        box(`open${k}-head`, o.c - o.w / 2 - (o.kind === 'door' ? 0 : T2), o.c + o.w / 2 + (o.kind === 'door' ? 0 : T2), top, top + (o.kind === 'door' ? W10 : W6))
        if (o.kind === 'window') box(`open${k}-sill`, o.c - o.w / 2 - T2, o.c + o.w / 2 + T2, bot - T2, bot)
        R.t(`open${k}-*`, `open${k}-*`, 'framed together')
    }
    // ---- purlins on the top chords (2x4 flat, 24 in o.c. along the slope), from the ridge down to the tail ----
    const run = zT / cos, nP = Math.floor(run / PURLIN) + 1
    if (lod < 2) for (const [k, sz] of [['a', 1], ['b', -1]]) for (let i = 0; i < nP; i++) {
        const s0 = Math.min(run - W4, i * PURLIN + 2 * IN), z0 = sz * s0 * cos, z1 = sz * (s0 + W4) * cos
        const y = z => ytc(z) + dvTop, n = `purlin-${k}${i}`
        R.prismX(n, 'wood-raw', [[z0, y(z0)], [z1, y(z1)], [z1, y(z1) + T2 / cos], [z0, y(z0) + T2 / cos]], -xe - T2 - 25 * MM, xe + T2 + 25 * MM)
        parts.purl.push(n)
        R.t(n, 'truss-*', 'nailed to the top chords'); R.t(n, 'purlin-*', 'side by side')
    }
    // ---- steel: walls (ribs vertical) and roof (ribs down the slope) ----
    const yR = z => ytc(z) + dvTop + (lod < 2 ? T2 / cos : 0) // the roof steel's back
    const steelWall = (n, wall, a0, a1, outer, dir, axis, topFn) => {
        // a sheet with its back on the girts at `outer` (the girts' face), ribs out (dir), from 1 in over the grade up
        const line = profileLine(AG, a0, a1, mode, dir).map(([u, v]) => [u, outer + dir * t + v])
        const sec = sheetSection(line, t, dir)
        const ytop = topFn
        if (axis === 'x') R.prismY(n, 'steel-paint', sec, IN, ytop)
        else R.prismY(n, 'steel-paint', sec.map(([u, v]) => [v, u]), IN, ytop)
        parts.steel.push(n)
        const cuts = []
        for (const o of op(wall)) {
            const c = `${n}-cut${cuts.length}`, bot = o.sill ?? 0, top = (o.sill ?? y0) + o.h
            const sz = [o.w, top - bot, 0.3], pos = [o.c, (top + bot) / 2, outer]
            if (axis === 'x') b.run({op: 'primitive', type: 'cube', name: c, width: sz[0], height: sz[1], depth: sz[2], position: pos})
            else b.run({op: 'primitive', type: 'cube', name: c, width: sz[2], height: sz[1], depth: sz[0], position: [outer, pos[1], o.c]})
            cuts.push(c)
            b.opening(`${o.kind} ${(o.w / FT).toFixed(1)} x ${(o.h / FT).toFixed(1)} ft in ${n}`, n, axis === 'x' ? [o.c - o.w / 2, bot, outer - 0.05] : [outer - 0.05, bot, o.c - o.w / 2],
                axis === 'x' ? [o.c + o.w / 2, top, outer + 0.05] : [outer + 0.05, top, o.c + o.w / 2], axis === 'x' ? 'z' : 'x')
        }
        b.cut(n, cuts)
    }
    const dpt = AG.depth + 2 * t // the sheet's full depth
    for (const [s, sz] of [['f', 1], ['b', -1]]) {
        if (s === 'f' && open) continue
        steelWall(`wall-${s}`, sz > 0 ? 'side+' : 'side-', -xe - T2 - dpt, xe + T2 + dpt, sz * (zs + T2), sz, 'x', ytc(zs + T2 + dpt) - 1 * MM) // up under the truss tails
    }
    for (const [s, sx] of [['p', 1], ['m', -1]]) {
        const n = `wall-${s}`
        steelWall(n, sx > 0 ? 'end+' : 'end-', -zs - T2, zs + T2, sx * (xe + T2), sx, 'z', ytc(0) + dvTop)
        // the gable: everything above the top chords' top goes (two cutting boxes turned to the pitch)
        const cuts = [-1, 1].map(sd => {
            const c = `${n}-rake${sd > 0 ? 'r' : 'l'}`
            b.run({op: 'primitive', type: 'cube', name: c, width: 2, height: 20, depth: B + 4, position: [sx * (xe + 0.5), 10, 0]})
            b.run({op: 'transform', object: c, angle: sd * Math.atan(PITCH), axis: 'x', pivot: [0, 0, 0]})
            b.run({op: 'transform', object: c, move: [0, ytc(0) + dvTop - 0 + 0, 0]})
            return c
        })
        b.cut(n, cuts)
    }
    R.t('wall-*', 'girt*', 'screwed to the girts'); R.t('wall-*', 'skirt-*', 'over the skirt'); R.t('wall-*', 'gable*', 'screwed to the gable girts')
    R.t('wall-*', 'wall-*', 'lapped at the corners'); R.t('wall-*', 'truss-*', 'up to the top chords'); R.t('wall-*', 'open*', 'round the openings')
    R.t('wall-*', 'purlin-*', 'under the roof'); R.t('wall-*', 'col-*', 'outside the columns')
    // roof planes: drawn level through a pivot at the ridge line, then laid on the slope
    for (const [k, sz] of [['a', 1], ['b', -1]]) {
        const n = `roof-${k}`, ang = Math.atan(PITCH)
        const sec = sheetSection(profileLine(AG, -xe - T2 - dpt - 25 * MM, xe + T2 + dpt + 25 * MM, mode, 1), t, 1).map(([u, v]) => [u, yR(0) + t + v])
        const len = (zT + 25 * MM) / cos
        b.prismZ(n, 'steel-galv', sec, sz > 0 ? 0 : -len, sz > 0 ? len : 0)
        R.add(n, [-xe - 1, yR(zT) - 0.05, sz > 0 ? -0.01 : -zT - 0.05], [xe + 1, yR(0) + 0.06, sz > 0 ? zT + 0.05 : 0.01]) // its box on the slope
        b.run({op: 'transform', object: n, angle: sz * ang, axis: 'x', pivot: [0, yR(0), 0]}) // +z side falls away from the ridge
        b.run({op: 'applyTransform', object: n}) // baked: the export's join misplaces turned objects
        R.t(n, 'purlin-*', 'screwed to the purlins'); R.t(n, 'truss-*', 'over the trusses'); R.t(n, 'wall-*', 'over the walls')
        R.t(n, 'gable*', 'over the gable girts'); R.t(n, 'girt*', 'over the girts')
        R.t(n, 'knee-*', 'clear over the knee braces')
    }
    R.t('roof-a', 'roof-b', 'meet at the ridge under the cap')
    // ridge cap and trim (white): a bent cap over the ridge, fascia boards on the tails, corner trims
    const yRt = z => yR(z) + dpt + 1.5 * MM // the crests, turned onto the slope, stand ~0.5 mm higher than this line: the cap clears them
    R.prismX('ridge-cap', 'trim', [[-0.25 * cos, yRt(0.25 * cos)], [0, yRt(0)], [0.25 * cos, yRt(0.25 * cos)], [0.25 * cos, yRt(0.25 * cos) + 2 * MM], [0, yRt(0) + 2 * MM], [-0.25 * cos, yRt(0.25 * cos) + 2 * MM]], -xe - T2 - dpt - 25 * MM, xe + T2 + dpt + 25 * MM)
    R.t('ridge-cap', 'roof-*', 'on the ribs'); R.t('ridge-cap', 'truss-*', 'over the peak'); R.t('ridge-cap', 'purlin-*', 'over the ridge purlins'); R.t('ridge-cap', 'wall-*', 'over the gables')
    for (const [k, sz] of [['a', 1], ['b', -1]]) {
        const n = `fascia-${k}`, yT = ytc(sz * zT)
        R.box(n, 'trim', [-xe - T2 - dpt - 25 * MM, yT - 0.05, sz > 0 ? zT : -zT - 25 * MM], [xe + T2 + dpt + 25 * MM, yR(zT + 25 * MM) - 2 * MM, sz > 0 ? zT + 25 * MM : -zT]) // up to 2 mm under the roof's edge, over the purlin's end
        R.t(n, 'truss-*', 'on the tails'); R.t(n, `roof-${k}`, 'under the roof\'s edge'); R.t(n, 'purlin-*', 'at the last purlin')
    }
    // rake trim along the gables' edges (over the purlins' ends) and corner trims (white)
    const xr = xe + T2 + dpt + 25 * MM
    for (const [g, sx] of [['p', 1], ['m', -1]]) for (const [k, sz] of [['a', 1], ['b', -1]]) {
        const top = z => yR(z) + dpt + 2 * MM, zz = [0, sz * (zT + 25 * MM)]
        R.prismX(`rake-${g}${k}`, 'trim', [[zz[0], top(zz[0])], [zz[1], top(zz[1])], [zz[1], top(zz[1]) - 0.2], [zz[0], top(zz[0]) - 0.2]], sx > 0 ? xr : -xr - 25 * MM, sx > 0 ? xr + 25 * MM : -xr)
        R.t(`rake-${g}${k}`, 'roof-*', 'over the sheets\' ends'); R.t(`rake-${g}${k}`, `rake-${g}*`, 'meet at the peak'); R.t(`rake-${g}${k}`, 'fascia-*', 'meets the fascia'); R.t(`rake-${g}${k}`, 'ridge-cap', 'under the cap\'s end')
    }
    const xc = xe + T2 + dpt, zc = zs + T2 + dpt, CT = [50 * MM, 25 * MM] // (chosen) a 50 mm trim leg, clear of the end truss
    for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        if (open && sz > 0) continue
        const n = `corner-${sx > 0 ? 'p' : 'm'}${sz > 0 ? 'f' : 'b'}`, yt = ytc(zs + T2 + dpt) - 1 * MM
        const a0 = [sx * xc, sx * (xc + CT[1])], a1 = [sz * (zc - CT[0]), sz * zc], b0 = [sx * (xc - CT[0]), sx * (xc + CT[1])], b1 = [sz * zc, sz * (zc + CT[1])]
        R.box(`${n}a`, 'trim', [Math.min(...a0), IN, Math.min(...a1)], [Math.max(...a0), yt, Math.max(...a1)])
        R.box(`${n}b`, 'trim', [Math.min(...b0), IN, Math.min(...b1)], [Math.max(...b0), yt, Math.max(...b1)])
        R.t(`${n}a`, `${n}b`, 'one bent trim'); R.t(`${n}*`, 'wall-*', 'over the ribs'); R.t(`${n}*`, 'roof-*', 'under the eave'); R.t(`${n}*`, 'fascia-*', 'under the fascia'); R.t(`${n}*`, 'rake-*', 'under the rake'); R.t(`${n}*`, 'truss-*', 'under the truss tails')
    }
    return {y0, Eh, xe, zs, colEnd, colSide, ytc, zT, dpt, parts, R}
}

/**
 * A horizontal sliding window in a sidewall opening (spec 1.2, chosen): an aluminium frame in the rough opening, a fixed
 * pane on the outside track and a sliding sash on the inside one, J-trim round it on the steel. `o` is the opening
 * (c along x, w, h, sill), sz the wall's side (+1 front), g the frame's numbers.
 */
export function slidingWindow(b, pre, o, sz, g, R) {
    const lod = b.lod, F = 40 * MM, x0 = o.c - o.w / 2, x1 = o.c + o.w / 2, y0 = o.sill, y1 = o.sill + o.h
    const zo = sz * (g.zs + T2 + g.dpt), zi = sz * (g.zs - W8) // the steel's crest and the columns' inner face
    const zr = [Math.min(zo, zi), Math.max(zo, zi)], frame = (n, mn, mx) => { R.box(n, 'aluminium', mn, mx); return n }
    frame(`${pre}-fb`, [x0, y0, zr[0]], [x1, y0 + F, zr[1]]); frame(`${pre}-ft`, [x0, y1 - F, zr[0]], [x1, y1, zr[1]])
    frame(`${pre}-fl`, [x0, y0 + F, zr[0]], [x0 + F, y1 - F, zr[1]]); frame(`${pre}-fr`, [x1 - F, y0 + F, zr[0]], [x1, y1 - F, zr[1]])
    for (const k of ['fl', 'fr']) { b.contact(`${pre}-${k}`, `${pre}-fb`); b.contact(`${pre}-ft`, `${pre}-${k}`) }
    // two tracks: the fixed pane outside, the sash inside; each half the width plus a 50 mm overlap at the meeting rails
    const zm = (zo + zi) / 2, xm = o.c, ov = 25 * MM
    const pane = (n, xa, xb, zc) => { R.box(n, 'glass', [xa, y0 + F, zc - 3 * MM], [xb, y1 - F, zc + 3 * MM]); return n }
    const fixed = pane(`${pre}-fixed`, xm - ov, x1 - F, zm + sz * 15 * MM), sash = pane(`${pre}-sash`, x0 + F, xm + ov, zm - sz * 15 * MM)
    b.contact(fixed, `${pre}-fb`); b.contact(sash, `${pre}-fb`); R.t(fixed, `${pre}-f*`, 'in the frame'); R.t(sash, `${pre}-f*`, 'in the frame')
    b.slides(sash, [1, 0, 0], [(o.w / 2 - F - ov) / 2, o.w / 2 - F - ov - 5 * MM])
    if (lod < 2) { // J-trim on the steel round the opening (white)
        const jz = [Math.min(zo, zo + sz * 12 * MM), Math.max(zo, zo + sz * 12 * MM)]
        const j = (n, mn, mx) => { R.box(n, 'trim', mn, mx); R.t(n, 'wall-*', 'on the ribs'); R.t(n, `${pre}-f*`, 'round the frame') }
        j(`${pre}-jb`, [x0 - 50 * MM, y0 - 50 * MM, jz[0]], [x1 + 50 * MM, y0, jz[1]]); j(`${pre}-jt`, [x0 - 50 * MM, y1, jz[0]], [x1 + 50 * MM, y1 + 50 * MM, jz[1]])
        j(`${pre}-jl`, [x0 - 50 * MM, y0, jz[0]], [x0, y1, jz[1]]); j(`${pre}-jr`, [x1, y0, jz[0]], [x1 + 50 * MM, y1, jz[1]])
    }
    R.t(`${pre}-*`, 'open*', 'in its framed opening'); R.t(`${pre}-*`, 'wall-*', 'through the steel'); R.t(`${pre}-*`, 'girt*', 'through the girts')
}
