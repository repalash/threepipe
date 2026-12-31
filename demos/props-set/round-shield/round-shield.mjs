/**
 * round-shield: a Viking-age round shield (gameplay-set.spec.md 2.4), after the Trelleborg shield (Danish National
 * Museum: pine, about 80 cm across) and the Gokstad shields: seven butted planks 8 mm thick at the centre thinning to
 * 5 mm at the rim (the taper starting about 6 cm in), a 0.11 m hole in the middle, rawhide facing (1 mm) painted in two
 * halves (red and white, as Trelleborg), a rawhide binding round the edge stitched every 25 mm, a hemispherical iron
 * boss (Rygh 562 class: Ø 140 mm over its flange, 100 mm across the dome, 60 mm proud) on five rivets, and a wooden
 * handle across the hole on the back (0.36 m), round in its middle for the fist, flat at its nailed ends, its middle
 * bound in leather.
 *
 * Held item (meta.origin 'grip'): the grip socket in the middle of the handle, +y along it, +z out of the face.
 */
import {MM} from '../lib.mjs'
import {put, loft, loftClosed, verts, rest} from '../gameplay-kit/kit.mjs'

export const meta = {id: 'round-shield', label: 'Viking round shield', origin: 'grip', colors: {'wood-raw': '#c9a46a', leather: '#8a6a48'}}

export function build(b) {
    const lod = b.lod, R = 0.40, NB = 7, HOLE = 0.055, seg = [96, 48, 24][lod]
    const HZ = 15 * MM, zb = HZ // the boards' back face: the handle (Ø 30 in its middle) lies against it, its axis at z = 0
    const th = r => r <= 0.34 ? 8 * MM : 8 * MM - 3 * MM * (r - 0.34) / (R - 0.34) // the board's thickness at radius r
    const zFace = r => zb + th(r) + 1 * MM // the facing's front
    const disc = [[0, zb], [R, zb], [R, zb + th(R)], [0.34, zb + th(0.34)], [0, zb + th(0)]]
    // the boards: the tapered disc cut into seven planks along x (butted edge to edge); LOD 2 keeps the disc whole
    const boards = []
    if (lod === 2) { b.lathe('boards', 'wood-raw', disc, {axis: 'z', segments: seg}); boards.push('boards') }
    else {
        b.lathe('disc', null, disc, {axis: 'z', segments: seg})
        const h = 2 * R / NB
        for (let k = 0; k < NB; k++) {
            const n = `board-${k + 1}`, y0 = -R + k * h, y1 = y0 + h
            b.run({op: 'duplicate', object: 'disc', name: n})
            b.box(`strip-${k}`, null, [-R - 0.01, y0, zb - 0.01], [R + 0.01, y1, zb + 0.02])
            b.run({op: 'boolean', object: n, with: `strip-${k}`, operation: 'INTERSECT'})
            b.add(n, 'wood-raw'); b.smooth.set(n, 20); boards.push(n)
        }
        b.run({op: 'delete', object: 'disc'})
        for (let k = 0; k + 1 < NB; k++) b.touches(`board-${k + 1}`, `board-${k + 2}`, 'butted edge to edge')
        b.gapsUnder('the seven boards edge to edge', boards, 'y', 0.5 * MM)
    }
    const mid = lod === 2 ? 'boards' : 'board-4'
    b.cyl('hole-cut', null, [0, 0, zb - 2 * MM], HOLE, th(0) + 4 * MM, {axis: 'z', segments: [48, 32, 32][lod]})
    b.cut(mid, ['hole-cut'])
    // the hole: a round probe 0.5 mm inside it must not touch the board, one 0.5 mm outside it must
    b.verify('the hole 0.11 m through the middle board', ['in', 'out'].flatMap(w => [
        {op: 'primitive', type: 'cylinder', name: `__hole-${w}`, radius: HOLE + (w === 'in' ? -0.5 : 0.5) * MM, height: th(0) + 2 * MM, axis: 'z', position: [0, 0, zb + th(0) / 2], segments: 64},
        {op: 'boolean', object: `__hole-${w}`, with: mid, operation: 'INTERSECT', cutters: 'keep'}, {op: 'measure', mode: 'topology', object: `__hole-${w}`}, {op: 'delete', object: `__hole-${w}`}]),
    r => { const vi = r[2]?.data?.[0]?.volume ?? 0, vo = r[6]?.data?.[0]?.volume ?? 0; return {got: `inside probe ${vi > 1e-9 ? 'touches' : 'clear'}, outside probe ${vo > 1e-9 ? 'touches' : 'clear'}`, want: 'clear, touches (Ø 110 ±1 mm)', ok: vi <= 1e-9 && vo > 1e-9} })
    // the facing: rawhide 1 mm over the front, painted in two halves; its hole
    const face = [[0, zb + th(0)], [0.34, zb + th(0.34)], [R, zb + th(R)], [R, zFace(R)], [0.34, zFace(0.34)], [0, zFace(0)]]
    b.lathe('facing', null, face, {axis: 'z', segments: seg})
    b.cyl('hole-cut-f', null, [0, 0, zb], HOLE, 0.02, {axis: 'z', segments: [48, 32, 32][lod]}); b.cut('facing', ['hole-cut-f'])
    for (const [n, slot, x0, x1] of [['facing-red', 'paint-red', -R - 0.01, 0], ['facing-white', 'paint-white', 0, R + 0.01]]) {
        b.run({op: 'duplicate', object: 'facing', name: n})
        b.box(`half-${n}`, null, [x0, -R - 0.01, zb], [x1, R + 0.01, zb + 0.02])
        b.run({op: 'boolean', object: n, with: `half-${n}`, operation: 'INTERSECT'})
        b.add(n, slot); b.smooth.set(n, 20)
        for (const bd of boards) b.touches(n, bd, 'the rawhide glued on the boards')
    }
    b.run({op: 'delete', object: 'facing'})
    b.touches('facing-red', 'facing-white', 'the paint\'s halves meet')
    // the rim: a rawhide binding (1.5 mm) over the edge, 10 mm onto the back and the front
    const W = 1.5 * MM, r0 = R - 0.010
    const rim = [[r0, zb], [R, zb], [R, zFace(R)], [r0, zFace(r0)], [r0, zFace(r0) + W], [R - 1 * MM, zFace(R) + W], [R + W * 0.7, zFace(R) + W * 0.3], [R + W, zb + th(R) / 2], [R + W * 0.7, zb - W * 0.3], [R - 1 * MM, zb - W], [r0, zb - W]]
    b.lathe('rim', 'leather', rim, {axis: 'z', segments: seg, closed: true})
    for (const bd of boards) b.touches('rim', bd, 'bound over the edge')
    for (const p of ['rivet-*', 'nail-*', 'grip-wrap', 'boss']) b.allowOverlap('rim', p, 'boxes only: the ring\'s box spans the shield')
    b.touches('rim', 'facing-red', 'over the facing\'s edge'); b.touches('rim', 'facing-white', 'over the facing\'s edge')
    // the stitches through the binding, every 25 mm (LOD 0): a thong over the front band and the back band
    if (lod === 0) {
        const n = Math.round(2 * Math.PI * R / 0.025)
        for (let i = 0; i < n; i++) {
            const a = 2 * Math.PI * (i + 0.5) / n
            for (const [side, z0] of [['f', zFace(r0) + W], ['b', zb - W]]) {
                const nm = `stitch-${side}-${i}`
                b.box(nm, 'leather', [r0 + 1 * MM, -0.6 * MM, side === 'f' ? z0 - 0.3 * MM : z0 - 0.4 * MM], [R - 1 * MM, 0.6 * MM, side === 'f' ? z0 + 0.4 * MM : z0 + 0.3 * MM])
                b.run({op: 'transform', object: nm, angle: a, axis: 'z', pivot: [0, 0, 0]}); b.run({op: 'applyTransform', object: nm})
            }
        }
        b.allowOverlap('stitch-*', 'rim', 'sewn through the binding'); b.allowOverlap('stitch-*', 'board-*', 'boxes only'); b.allowOverlap('stitch-*', 'facing-*', 'boxes only')
    }
    // the boss: an iron dome (1.5 mm) on a neck and a flange, on the facing; five rivets through the flange
    const zF = zFace(0), BT = 1.5 * MM, nBz = [48, 24, 12][lod]
    const dome = []
    const nD = [10, 6, 3][lod]
    for (let i = 0; i <= nD; i++) { const a = Math.PI / 2 * i / nD; dome.push([0.050 * Math.cos(a), zF + 0.012 + 0.048 * Math.sin(a)]) }
    const domeIn = []
    for (let i = nD; i >= 0; i--) { const a = Math.PI / 2 * i / nD; domeIn.push([(0.050 - BT) * Math.cos(a), zF + 0.012 + (0.048 - BT) * Math.sin(a)]) }
    dome[dome.length - 1][0] = 0; domeIn[0][0] = 0
    // (a computed lathe: the shell's profile runs from the inner apex down, round the flange, up to the outer apex)
    const prof = [...domeIn, [0.050 - BT, zF], [0.070, zF], [0.070, zF + 2 * MM], [0.050, zF + 2 * MM], ...dome]
    put(b, 'boss', 'steel-dark', loft(prof.map(([r, z]) => r === 0 ? [[0, 0, z]] : Array.from({length: nBz}, (_, j) => { const a = 2 * Math.PI * j / nBz; return [r * Math.cos(a), r * Math.sin(a), z] }))), {smooth: 40})
    b.touches('boss', 'facing-red', 'on the facing'); b.touches('boss', 'facing-white', 'on the facing')
    for (const bd of boards) b.allowOverlap('boss', bd, 'boxes only')
    if (lod < 2) for (let i = 0; i < 5; i++) {
        const a = 2 * Math.PI * i / 5 + Math.PI / 2, n = `rivet-${i}`
        b.part(n, 'steel-dark', 'fastener/rivet', {d: 4 * MM, length: 2 * MM + 1 * MM + th(0), lod: 1}, {position: [0.060 * Math.cos(a), 0.060 * Math.sin(a), zF + 2 * MM], rotation: [Math.PI / 2, 0, 0]})
        b.allowOverlap(n, 'boss', 'through the flange'); b.allowOverlap(n, 'facing-*', 'through the facing'); b.allowOverlap(n, 'board-*', 'through the boards')
    }
    // the handle: across the hole on the back, round (Ø 30) in its middle, flat (30 x 10) at its nailed ends
    const hz = y => { const a = Math.abs(y); return a <= 0.06 ? HZ : HZ - (HZ - 5 * MM) * Math.min(1, (a - 0.06) / 0.07) }
    const hp = y => Math.abs(y) <= 0.06 ? 2 : 2 + 2 * Math.min(1, (Math.abs(y) - 0.06) / 0.07) // round to flat
    const nH = [16, 10, 6][lod], ny = [24, 12, 6][lod]
    const sec = (y, grow = 0) => Array.from({length: nH}, (_, j) => { const t = 2 * Math.PI * j / nH, c = Math.cos(t), s = Math.sin(t), p = hp(y); return [(15 * MM + grow) * Math.sign(c) * Math.abs(c) ** (2 / p), y, zb - hz(y) + (hz(y) + grow) * Math.sign(s) * Math.abs(s) ** (2 / p)] })
    const hy = Array.from({length: ny + 1}, (_, i) => -0.18 + 0.36 * i / ny)
    put(b, 'grip', 'wood-raw', loft(hy.map(y => sec(y))), {smooth: 40})
    for (const bd of boards) b.touches('grip', bd, 'nailed to the back of the boards')
    b.allowOverlap('grip', 'rim', 'boxes only')
    if (lod < 2) { // the grip's leather binding over its middle
        const wy = Array.from({length: 9}, (_, i) => -0.055 + 0.11 * i / 8)
        put(b, 'grip-wrap', 'leather', loftClosed([...wy.map(y => sec(y, 1 * MM)), ...[...wy].reverse().map(y => sec(y))]), {smooth: 40})
        b.touches('grip-wrap', 'grip', 'bound round the handle'); for (const bd of boards) b.allowOverlap('grip-wrap', bd, 'boxes only: across the hole')
    }
    if (lod === 0) for (const [i, y] of [[0, -0.165], [1, -0.150], [2, 0.150], [3, 0.165]].map(([i, y]) => [i, y])) {
        const n = `nail-${i}`
        b.part(n, 'steel-dark', 'fastener/rivet', {d: 3 * MM, length: 10 * MM + 6 * MM, lod: 1}, {position: [(i % 2 ? 6 : -6) * MM, y, zb - 2 * hz(y)], rotation: [-Math.PI / 2, 0, 0]})
        b.allowOverlap(n, 'grip', 'nailed through the handle'); b.allowOverlap(n, 'board-*', 'into the boards'); b.allowOverlap(n, 'facing-*', 'boxes only')
    }
    // sockets
    b.socket('grip', 'grip', [0, 0, 0])
    rest(b, [0, 0, -HZ], [0, 0, 1], [0, 1, 0])
    // checks
    b.landmark('diameter 0.800 m (the middle board)', mid, 'size', 'x', 2 * R, 1 * MM)
    verts(b, 'boards 8 mm at the centre, 5 mm at the rim', mid, V => {
        const rr = v => Math.hypot(v[0], v[1])
        const inner = V.filter(v => rr(v) < 0.3), outer = V.filter(v => rr(v) > R - 0.5 * MM)
        const t0 = Math.max(...inner.map(v => v[2])) - Math.min(...inner.map(v => v[2])), t1 = Math.max(...outer.map(v => v[2])) - Math.min(...outer.map(v => v[2]))
        return [{label: 'centre', got: (t0 / MM).toFixed(2), want: '8.00 ±0.2', ok: Math.abs(t0 - 8 * MM) <= 0.2 * MM}, {label: 'rim', got: (t1 / MM).toFixed(2), want: '5.00 ±0.2', ok: Math.abs(t1 - 5 * MM) <= 0.2 * MM}]
    })
    b.landmark('boss Ø 140 mm over the flange', 'boss', 'size', 'x', 0.140, 0.5 * MM)
    b.landmark('boss 60 mm proud of the facing', 'boss', 'max', 'z', zF + 0.060, 0.5 * MM)
    verts(b, 'the dome 100 mm across (its neck)', 'boss', V => { const r = Math.max(...V.filter(v => v[2] > zF + 0.0115 && v[2] < zF + 0.0125).map(v => Math.hypot(v[0], v[1]))); return {got: `${(2 * r / MM).toFixed(1)} mm`, want: '100.0 ±0.5', ok: Math.abs(2 * r - 0.1) <= 0.5 * MM} })
    b.landmark('the handle spans the hole (0.36 m)', 'grip', 'size', 'y', 0.36, 0.5 * MM)
    b.verify('the boss covers the hole (a probe through it from the front hits the boss)', [
        {op: 'primitive', type: 'cylinder', name: '__probe', radius: 2 * MM, height: 0.09, axis: 'z', position: [0, 0, zF + 0.035], segments: 8},
        {op: 'boolean', object: '__probe', with: 'boss', operation: 'INTERSECT', cutters: 'keep'}, {op: 'measure', mode: 'topology', object: '__probe'}, {op: 'delete', object: '__probe'}],
    r => { const v = r[2]?.data?.[0]?.volume ?? 0; return {got: `${(v * 1e9).toFixed(1)} mm³`, want: '> 0', ok: v > 1e-9} })
    b.budget([14000, 5200, 1800][lod])
    return b
}
