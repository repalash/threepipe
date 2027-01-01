/**
 * Case goods (interior-set.spec.md 0.4): a carcass of 18 mm boards (two full sides, a bottom and a top or two top
 * rails between them), an HDF back in a groove (or a rebate), system holes on the 32 mm grid, shelves on pins, full
 * overlay doors on cup hinges, drawers on full-extension side-mount slides, handles. Frame: x centred, z = 0 the
 * carcass back, the carcass in +z (furniture shifts itself to centre at the end), y up from the floor.
 *
 * Usage: `const c = carcass(b, {...})`, then shelves, doors and drawers on it, then `c.finish()`, which cuts the
 * grooves, the pin holes and the empty system holes into the boards (one boolean per board).
 */
import {MM} from '../lib.mjs'
import {T, FT, OFF, BACK, hingeCount} from './kitchen.mjs'
import {CUP, HOLE, PIN, SLIDE, cupHinge, slide, shelfPin, holeCutter, handle} from './hardware.mjs'

/**
 * The carcass: sides x [-W/2, W/2] from y = ys0 to ys1, depth D (z 0..D); the bottom panel between the sides with its
 * underside at `yBottom`; the top a panel between the sides (`top: 'panel'`), two rails (`'rails'`, widths `rails`), or
 * nothing (`'none'`, a top board laid on the sides by the caller). `back`: BACK (in a groove `set` from the rear edge),
 * {...BACK, set: 0} for a rebate, or null. `holes`: true for system holes on the sides (LOD 0).
 */
export function carcass(b, o) {
    const {W, D, ys0, ys1, lod} = o
    const yBottom = o.yBottom ?? ys0, top = o.top ?? 'panel', rails = o.rails ?? [100 * MM, 100 * MM]
    const back = o.back === undefined ? BACK : o.back
    const slot = o.slot ?? 'melamine', round = lod === 0 ? 1 * MM : 0
    const x0 = -W / 2, x1 = W / 2, xi0 = x0 + T, xi1 = x1 - T
    const c = {W, D, x0, x1, xi0, xi1, ys0, ys1, yb: yBottom + T, yt: top === 'none' ? ys1 : ys1 - T, lod, cuts: new Map(), pins: [], slot}
    const cut = (part, n) => { if (!c.cuts.has(part)) c.cuts.set(part, []); c.cuts.get(part).push(n) }
    c.cut = cut
    b.box('side-l', slot, [x0, ys0, 0], [xi0, ys1, D], {round})
    b.box('side-r', slot, [xi1, ys0, 0], [x1, ys1, D], {round})
    b.box('bottom', slot, [xi0, yBottom, 0], [xi1, yBottom + T, D], {round})
    b.contact('bottom', 'side-l', 'x'); b.contact('side-r', 'bottom', 'x')
    c.tops = []
    if (top === 'panel') {
        b.box('top', slot, [xi0, ys1 - T, 0], [xi1, ys1, D], {round})
        b.contact('top', 'side-l', 'x'); b.contact('side-r', 'top', 'x')
        c.tops = ['top']
    } else if (top === 'rails') {
        b.box('rail-f', slot, [xi0, ys1 - T, D - rails[0]], [xi1, ys1, D], {round})
        b.box('rail-b', slot, [xi0, ys1 - T, 0], [xi1, ys1, rails[1]], {round})
        for (const r of ['rail-f', 'rail-b']) { b.contact(r, 'side-l', 'x'); b.contact('side-r', r, 'x') }
        c.tops = ['rail-b']
    }
    // the back: 3 mm HDF, its edges in a groove 4 deep in the sides, the bottom and the top (or the rear rail)
    if (back) {
        const z0 = back.set, z1 = back.set + back.t, g = back.groove
        const yTopB = top === 'none' ? ys1 : ys1 - T + g
        b.box('back', o.backSlot ?? slot, [xi0 - g, yBottom + T - g, z0], [xi1 + g, yTopB, z1])
        const zc0 = z0 === 0 ? -2 * MM : z0 // a rebate (set 0) opens out of the rear edge
        b.box('groove-l', null, [xi0 - g, ys0 - 2 * MM, zc0], [xi0 + 2 * MM, ys1 + 2 * MM, z1]); cut('side-l', 'groove-l')
        b.box('groove-r', null, [xi1 - 2 * MM, ys0 - 2 * MM, zc0], [xi1 + g, ys1 + 2 * MM, z1]); cut('side-r', 'groove-r')
        b.box('groove-b', null, [xi0 - 2 * MM, yBottom + T - g, zc0], [xi1 + 2 * MM, yBottom + T + 2 * MM, z1]); cut('bottom', 'groove-b')
        b.touches('back', 'side-l', 'in its groove'); b.touches('back', 'side-r', 'in its groove'); b.touches('back', 'bottom', 'in its groove')
        if (c.tops.length) {
            const tp = c.tops[0]
            b.box('groove-t', null, [xi0 - 2 * MM, ys1 - T - 2 * MM, zc0], [xi1 + 2 * MM, ys1 - T + g, z1]); cut(tp, 'groove-t')
            b.touches('back', tp, 'in its groove')
        }
        c.zb = z1 // the back's front face: the inside starts here
    } else c.zb = 0
    // the hole grid: from the bottom's top face up, every 32 mm, rows 37 from the front and on the grid near the back
    c.holeY = k => c.yb + k * HOLE.pitch
    c.holeK = [...Array(Math.floor((c.yt - c.yb) / HOLE.pitch)).keys()].slice(1).filter(k => c.holeY(k) < c.yt - HOLE.pitch * 0.9)
    c.rows = [D - HOLE.front, D - HOLE.front - HOLE.pitch * Math.floor((D - 2 * HOLE.front) / HOLE.pitch)]
    c.holes = !!o.holes
    c.finish = () => finish(b, c)
    return c
}

/** an adjustable shelf on four pins at hole k (its underside on the pins); at LOD 1 and 2 it spans the sides */
export function shelf(b, c, name, k, {slot, z1} = {}) {
    const y = c.holeY(k) + PIN.r, s = slot ?? c.slot, zf = z1 ?? c.D - 20 * MM
    if (c.lod === 0) {
        b.box(name, s, [c.xi0 + 1 * MM, y, c.zb + 2 * MM], [c.xi1 - 1 * MM, y + T, zf], {round: 1 * MM})
        for (const [side, inner, sg] of [['l', c.xi0, 1], ['r', c.xi1, -1]]) for (const [j, z] of c.rows.entries()) {
            const pin = `${name}-pin-${side}${j}`
            const {hole} = shelfPin(b, pin, {inner, s: sg, yTop: y, z, lod: c.lod})
            c.cut(`side-${side}`, hole)
            c.pins.push({side, k, z})
            b.contact(name, pin)
            b.touches(pin, `side-${side}`, 'in its system hole')
        }
    } else {
        b.box(name, s, [c.xi0, y, c.zb + 2 * MM], [c.xi1, y + T, zf])
        b.contact(name, 'side-l', 'x'); b.contact('side-r', name, 'x')
    }
    return name
}

/** a fixed shelf (dowelled between the sides) with its underside at y */
export function fixedShelf(b, c, name, y, {slot} = {}) {
    b.box(name, slot ?? c.slot, [c.xi0, y, c.zb], [c.xi1, y + T, c.D], {round: c.lod === 0 ? 1 * MM : 0})
    b.contact(name, 'side-l', 'x'); b.contact('side-r', name, 'x')
    return name
}

/** cut the grooves, pin holes and (LOD 0, `holes`) the empty system holes into each board */
function finish(b, c) {
    if (c.holes && c.lod === 0) {
        for (const [side, inner, sg] of [['l', c.xi0, 1], ['r', c.xi1, -1]]) for (const k of c.holeK) for (const z of c.rows) {
            if (c.pins.some(p => p.side === side && p.k === k && Math.abs(p.z - z) < 1e-6)) continue
            if (c.skipHole?.(side, c.holeY(k), z)) continue
            c.cut(`side-${side}`, holeCutter(b, `hole-${side}-${k}-${c.rows.indexOf(z)}`, {inner, s: sg, y: c.holeY(k), z}))
        }
    }
    for (const [part, cutters] of c.cuts) b.cut(part, cutters)
}

/**
 * A shaker front (question 7): the 19 mm front with its middle recessed 6 mm inside a 70 mm frame of stiles and rails,
 * the recess's edges square (LOD 0 and 1; LOD 2 keeps the slab). One boolean on the front.
 */
export function shakerPanel(b, name, [x0, y0, x1, y1], zf, lod, check = true) {
    const S = 70 * MM, D = 6 * MM, c = `${name}-panel`
    b.box(c, null, [x0 + S, y0 + S, zf - D], [x1 - S, y1 - S, zf + 2 * MM])
    b.cut(name, [c])
    // measured: a box in the recess (0.5 in from its faces) is clear of the front; one 0.5 under its floor is inside it
    const box = (n, z0, z1) => ({op: 'primitive', type: 'cube', name: n, width: x1 - x0 - 2 * S - 1 * MM, height: y1 - y0 - 2 * S - 1 * MM, depth: z1 - z0, position: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]})
    const q = `__sh-${name}`
    if (check) b.verify(`${name}: shaker panel recessed 6 inside a 70 mm frame`, [
        box(`${q}-in`, zf - D + 0.5 * MM, zf + 1 * MM), {op: 'boolean', object: `${q}-in`, with: name, operation: 'INTERSECT', cutters: 'keep'}, {op: 'measure', mode: 'topology', object: `${q}-in`},
        box(`${q}-under`, zf - D - 0.8 * MM, zf - D - 0.5 * MM), {op: 'boolean', object: `${q}-under`, with: name, operation: 'INTERSECT', cutters: 'keep'}, {op: 'measure', mode: 'topology', object: `${q}-under`},
        {op: 'delete', object: [`${q}-in`, `${q}-under`]},
    ], r => {
        const vin = r[2]?.data?.[0]?.volume ?? 0, vun = r[5]?.data?.[0]?.volume ?? 0
        return {got: `recess ${vin > 1e-9 ? 'blocked' : 'clear'}, under its floor ${vun > 1e-9 ? 'solid' : 'empty'}`, want: 'clear; solid', ok: vin <= 1e-9 && vun > 1e-9}
    })
}

/** a moving part's turn: pivot, angles (checked), its attached parts; `open` (degrees) poses it instead */
export function swing(b, name, kids, pivot, angles, open = 0) {
    b.moves(name, pivot, 'y', angles)
    for (const k of kids) b.attach(k, name)
    if (open) {
        b.checks.motion.pop()
        b.run({op: 'transform', object: [name, ...kids], angle: open * Math.PI / 180, axis: 'y', pivot})
        // posed: its contacts are axis-aligned bounds checks of the shut part (checked at rest), so they go
        const moved = new Set([name, ...kids])
        b.checks.contacts = b.checks.contacts.filter(c => !moved.has(c.top) && !moved.has(c.bottom))
    }
}

/**
 * A full overlay door from (x0, y0) to (x1, y1), its back face at zb, hinged on its `hinge` edge ('l' or 'r') about the
 * front edge of that side (the fixed pivot of 0.4). LOD 0: cup hinges (count by height, 100 mm from the ends) with
 * their plates on the carcass side whose inner face is `inner`, the plate on the front hole row `plateZ`. A handle
 * (`handle: {x, y, vertical, centres}`) moves with it. `open` poses it open (degrees).
 */
export function door(b, name, o) {
    const {x0, x1, y0, y1, zb, hinge, lod} = o
    const t = o.t ?? FT, slot = o.slot ?? 'door-paint', s = hinge === 'l' ? 1 : -1
    b.box(name, slot, [x0, y0, zb], [x1, y1, zb + t], {round: o.round ?? 1.5 * MM})
    if (o.shaker && lod < 2) shakerPanel(b, name, [x0, y0, x1, y1], zb + t, lod, !o.open)
    const kids = []
    if (lod === 0 && o.inner !== undefined) {
        const n = hingeCount(y1 - y0), ys = [...Array(n).keys()].map(i => y0 + 0.1 + (y1 - y0 - 0.2) * i / (n - 1))
        const xc = hinge === 'l' ? x0 + CUP.boring + CUP.r : x1 - CUP.boring - CUP.r
        const bores = []
        ys.forEach((y, i) => {
            const h = cupHinge(b, `${name}-hinge${i}-`, {xc, y, zb, inner: o.inner, s, plateZ: o.plateZ})
            bores.push(h.bore)
            kids.push(h.cup)
            b.touches(h.cup, name, 'the cup in its bore')
            if (s > 0) { b.contact(h.plate, o.innerPart, 'x'); b.contact(h.arm, h.plate, 'x') }
            else { b.contact(o.innerPart, h.plate, 'x'); b.contact(h.plate, h.arm, 'x') }
            b.contact(h.cup, h.arm, 'z')
        })
        b.cut(name, bores)
        o.hingeYs = ys
    }
    if (o.handle) {
        const hn = `${name}-handle`
        handle(b, hn, o.handleSlot ?? 'stainless', {...o.handle, zf: zb + t})
        kids.push(hn)
        b.contact(hn, name, 'z')
    }
    const hx = hinge === 'l' ? x0 : x1
    const angles = (o.angles ?? [30, 60, 110]).map(a => -s * a)
    swing(b, name, kids, [hx, 0, zb + t], angles, o.open ? -s * o.open : 0)
    return {name, kids}
}

/**
 * A drawer: a front from (x0, y0) to (x1, y1) with its back face at zb; at LOD 0 a box (16 mm sides, a 12 mm bottom in
 * a groove) `len` long and `boxH` high from `boxY0`, between full-extension slides on the carcass sides (inner faces
 * xiL, xiR). The front, the box, the slides' inner members and the handle move together; the intermediate members
 * move half as far. `out` poses it pulled out (m).
 */
export function drawer(b, name, o) {
    const {x0, x1, y0, y1, zb, xiL, xiR, lod} = o
    const len = o.len ?? 0.5, slot = o.slot ?? 'door-paint', bt = 16 * MM, bot = 12 * MM, g = 6 * MM
    b.box(name, slot, [x0, y0, zb], [x1, y1, zb + FT], {round: o.round ?? 1.5 * MM})
    const kids = [], mids = []
    if (lod === 0) {
        const bx0 = xiL + SLIDE.space, bx1 = xiR - SLIDE.space, by0 = o.boxY0, by1 = o.boxY0 + o.boxH, bz0 = zb - len
        const sl = `${name}-side-l`, sr = `${name}-side-r`, bf = `${name}-box-f`, bb = `${name}-box-b`, bm = `${name}-bottom`
        b.box(sl, 'wood-raw', [bx0, by0, bz0], [bx0 + bt, by1, zb])
        b.box(sr, 'wood-raw', [bx1 - bt, by0, bz0], [bx1, by1, zb])
        b.box(bf, 'wood-raw', [bx0 + bt, by0, zb - bt], [bx1 - bt, by1 - 20 * MM, zb])
        b.box(bb, 'wood-raw', [bx0 + bt, by0, bz0], [bx1 - bt, by1 - 20 * MM, bz0 + bt])
        // the bottom, 10 mm up, in a 6 mm groove in all four walls
        const yb0 = by0 + 10 * MM, yb1 = yb0 + bot
        b.box(bm, 'wood-raw', [bx0 + bt - g, yb0, bz0 + bt - g], [bx1 - bt + g, yb1, zb - bt + g])
        const gc = (n, mn, mx) => { b.box(n, null, mn, mx); return n }
        b.cut(sl, [gc(`${name}-gl`, [bx0 + bt - g, yb0, bz0 - 2 * MM], [bx0 + bt + 2 * MM, yb1, zb + 2 * MM])])
        b.cut(sr, [gc(`${name}-gr`, [bx1 - bt - 2 * MM, yb0, bz0 - 2 * MM], [bx1 - bt + g, yb1, zb + 2 * MM])])
        b.cut(bf, [gc(`${name}-gf`, [bx0, yb0, zb - bt - 2 * MM], [bx1, yb1, zb - bt + g])])
        b.cut(bb, [gc(`${name}-gb`, [bx0, yb0, bz0 + bt - g], [bx1, yb1, bz0 + bt + 2 * MM])])
        for (const w of [sl, sr, bf, bb]) b.touches(bm, w, 'the bottom in its groove')
        b.contact(name, bf, 'z'); b.contact(name, sl, 'z'); b.contact(name, sr, 'z')
        b.contact(bf, sl, 'x'); b.contact(sr, bf, 'x'); b.contact(bb, sl, 'x'); b.contact(sr, bb, 'x')
        kids.push(sl, sr, bf, bb, bm)
        const ys = (by0 + by1) / 2
        for (const [side, inner, sg] of [['l', xiL, 1], ['r', xiR, -1]]) {
            const s = slide(b, `${name}-slide-${side}-`, {inner, s: sg, y: ys, zf: o.slideZ ?? zb - OFF - 3 * MM, len})
            kids.push(s.inner); mids.push(s.mid)
            if (sg > 0) { b.contact(s.outer, o.sideL, 'x'); b.contact(s.mid, s.outer, 'x'); b.contact(s.inner, s.mid, 'x'); b.contact(sl, s.inner, 'x') }
            else { b.contact(o.sideR, s.outer, 'x'); b.contact(s.outer, s.mid, 'x'); b.contact(s.mid, s.inner, 'x'); b.contact(s.inner, sr, 'x') }
        }
        // full extension: each member still runs 100 mm or more on the one behind it
        const ext = o.travel ?? len
        if (!o.out) b.verify(`${name}: at full extension (${(ext / MM).toFixed(0)} mm) each slide member overlaps the next by >= 100 mm`, [
            {op: 'duplicate', object: `${name}-slide-l-inner`, name: `__${name}-in`, move: [0, 0, ext]},
            {op: 'duplicate', object: `${name}-slide-l-mid`, name: `__${name}-mid`, move: [0, 0, ext / 2]},
            {op: 'measure', mode: 'bounds', object: [`__${name}-in`, `__${name}-mid`, `${name}-slide-l-outer`]},
            {op: 'delete', object: [`__${name}-in`, `__${name}-mid`]},
        ], r => {
            const bs = Object.fromEntries((r[2]?.data ?? []).map(x => [x.name, x]))
            const ov = (a, c) => Math.min(a.max[2], c.max[2]) - Math.max(a.min[2], c.min[2])
            const a = ov(bs[`__${name}-in`], bs[`__${name}-mid`]), c = ov(bs[`__${name}-mid`], bs[`${name}-slide-l-outer`])
            return {got: `inner on mid ${(a / MM).toFixed(0)}, mid on outer ${(c / MM).toFixed(0)}`, want: '>= 100 each', ok: a >= 0.1 && c >= 0.1}
        })
    }
    if (o.handle) {
        const hn = `${name}-handle`
        if (o.handle.knob) b.part(hn, o.handleSlot ?? 'brass', 'hardware/knob', {d: o.handle.d ?? 30 * MM}, {position: [o.handle.x, o.handle.y, zb + FT], rotation: [Math.PI / 2, 0, 0]})
        else handle(b, hn, o.handleSlot ?? 'stainless', {...o.handle, zf: zb + FT})
        kids.push(hn)
        b.contact(hn, name, 'z')
    }
    const travel = o.travel ?? len
    b.slides(name, [0, 0, 1], [travel / 2, travel])
    for (const k of kids) b.attach(k, name)
    // the intermediate members move half as far as the drawer: alone (the drawer shut in front of them) they would
    // hit its front, so they are checked with it, the drawer at full travel and they at half (finishMoves)
    for (const m of mids) b.separate.add(m)
    if (mids.length) (b._drawerPoses ??= []).push({name, kids, mids, travel})
    if (o.out) {
        b.checks.motion.pop()
        b._drawerPoses?.pop()
        b.run({op: 'transform', object: [name, ...kids], move: [0, 0, o.out]})
        if (mids.length) b.run({op: 'transform', object: mids, move: [0, 0, o.out / 2]})
    }
    return {name, kids}
}

/**
 * Call at the end of a build with drawers: each drawer pulled to full travel with its intermediate slide members at
 * half travel, against everything else at rest, by a real intersection (the motion check's method, with the mids).
 */
export function finishMoves(b) {
    for (const {name, kids, mids, travel} of b._drawerPoses ?? []) {
        const moving = [name, ...kids, ...mids], rest = b.checks.closed.filter(n => !moving.includes(n))
        const r = `__dp-${name}-rest`, m = `__dp-${name}-move`
        const cmds = [
            ...rest.map((n, i) => ({op: 'duplicate', object: n, name: i ? `${r}-${i}` : r})),
            ...(rest.length > 1 ? [{op: 'boolean', object: r, with: rest.slice(1).map((_, i) => `${r}-${i + 1}`), operation: 'UNION'}] : []),
            ...moving.map((n, i) => ({op: 'duplicate', object: n, name: i ? `${m}-${i}` : m, move: [0, 0, mids.includes(n) ? travel / 2 : travel]})),
            {op: 'boolean', object: m, with: moving.slice(1).map((_, i) => `${m}-${i + 1}`), operation: 'UNION'},
            {op: 'boolean', object: m, with: r, operation: 'INTERSECT'},
            {op: 'measure', mode: 'topology', object: m},
            {op: 'delete', object: m},
        ]
        b.verify(`${name} at full travel (${(travel / MM).toFixed(0)}), its intermediate slide members at half: clear`, cmds, res => {
            const t = res.at(-2)?.data?.[0], v = t?.volume ?? 0
            const thin = t ? Math.min(...(t.bounds?.size ?? [0]), t.area > 0 ? 2 * v / t.area : 0) : 0
            return {got: v > 1e-9 && thin >= 0.01 * MM ? `${(v * 1e9).toFixed(0)} mm³` : 'clear', want: 'clear', ok: !(v > 1e-9 && thin >= 0.01 * MM)}
        })
    }
}

/**
 * A neighbour check: build another module (`mod` with `params`) inside a verify, moved by `move`, and check that this
 * build's closed parts and the neighbour's only touch (a real intersection, as run.mjs's tile check). The neighbour's
 * objects are made and deleted by the verify's own commands, so nothing of it is exported.
 */
export function touchesNeighbour(b, Builder, label, mod, move, params = {}) {
    const c = new Builder(b.lod, params)
    c.colors = mod.meta.colors ?? {}
    mod.build(c)
    const pre = n => typeof n === 'string' ? `__nb/${n}` : n
    const cmds = c.cmds.map(cmd => {
        const k = {...cmd}
        for (const f of ['name', 'object', 'objects', 'with']) if (k[f] !== undefined) k[f] = Array.isArray(k[f]) ? k[f].map(pre) : pre(k[f])
        return k
    })
    const theirs = c.checks.closed.map(pre), all = c.objects.map(pre)
    const deferred = {label, cmds: [], fn: () => ({got: 'not filled in', want: '', ok: false})}
    ;(b.checks.verify ??= []).push(deferred)
    ;(b._neighbours ??= []).push(() => {
        const mine = b.checks.closed, m = '__nb-mine'
        deferred.cmds = [
            ...cmds,
            {op: 'transform', object: all, move},
            ...(theirs.length > 1 ? [{op: 'boolean', object: theirs[0], with: theirs.slice(1), operation: 'UNION'}] : []),
            ...mine.map((n, i) => ({op: 'duplicate', object: n, name: i ? `${m}-${i}` : m})),
            ...(mine.length > 1 ? [{op: 'boolean', object: m, with: mine.slice(1).map((_, i) => `${m}-${i + 1}`), operation: 'UNION'}] : []),
            {op: 'boolean', object: m, with: theirs[0], operation: 'INTERSECT'},
            {op: 'measure', mode: 'topology', object: m},
            {op: 'delete', object: [m, ...all.filter(n => n !== theirs[0] && !theirs.slice(1).includes(n))].filter((n, i, a) => a.indexOf(n) === i)},
        ]
        deferred.fn = r => {
            const t = r.at(-2)?.data?.[0], v = t?.volume ?? 0
            const thin = t ? Math.min(...(t.bounds?.size ?? [0]), t.area > 0 ? 2 * v / t.area : 0) : 0
            return {got: `${(v * 1e9).toFixed(1)} mm³, thinnest ${(thin / MM).toFixed(2)}`, want: '< 1 mm³ or thinner than 0.01', ok: v <= 1e-9 || thin < 0.01 * MM}
        }
    })
}
/** fill in the neighbour checks once every part exists: call at the end of build */
export function finishNeighbours(b) { for (const f of b._neighbours ?? []) f() }

/**
 * A posed build (doors open, drawers out): the checks of the shut state that measure the moving parts' bounds (their
 * sizes and faces, the gaps between fronts, sections, openings, the envelope, the tile) are the at-rest levels' checks; they go,
 * and everything else (contacts of the fixed parts, overlaps, real intersections, closed parts) stays.
 */
export function finishPose(b) {
    const moving = n => b.separate.has(n)
    b.checks.landmarks = b.checks.landmarks.filter(l => !moving(l.object))
    if (b.checks.sections) b.checks.sections = b.checks.sections.filter(s => !moving(s.object))
    if (b.checks.gaps) b.checks.gaps = b.checks.gaps.filter(g => !g.names.some(moving))
    if (b.checks.openings) b.checks.openings = b.checks.openings.filter(o => !moving(o.object))
    b.checks.envelope = null
    b.tile = null
}
