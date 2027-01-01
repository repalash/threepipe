/**
 * A box-sash window in a brick wall (town-set.spec.md 0.5, 0.8, 1.1, 1.7; question 8: a helper here, offered to the kit
 * later): the clear opening w x h in the outer half brick (the nib), the box frame behind the nib (102 mm behind the
 * face, so the box is hidden behind the reveal), two sashes with glazing bars by panes, a stone sill with a drip, a
 * gauged flat arch with a stone keystone. The lower sash slides up (a moving part, its glass with it).
 *
 * Rails (chosen; with Benjamin's glass sizes they give the spec's sash heights): stiles 45, top rail 45, meeting rails
 * 50 (the two sashes' meeting rails at the same height, one behind the other), bottom rail 77; bars 22.
 *
 * LOD 0: bars and separate panes. LOD 1: no bars, one pane a sash; the members widened so the trim's share of the
 * window face stays (spec 0.8). LOD 2: one ring and meeting rail in one plane round one pane (the box frame goes: it
 * is hidden). The sill and the arch stay at every level (their outline).
 */
import {MM, WallFrame, rectArea} from './common.mjs'

export const SASH = {stile: 0.045, top: 0.045, meet: 0.05, bottom: 0.077, bar: 0.022, t: 0.045, glass: 4 * MM}
export const NIB = 0.102, BOX = 0.06, FRAME_D = 0.15 // the nib (4 in), the box's width behind it, the frame's depth
export const SILL = {over: 0.10, out: 0.05, h: 0.075}, ARCH = {h: 0.225, skew: 0.08, key: [0.11, 0.15], keyOut: 0.015, out: 0.003}

/**
 * The sash layout for a clear opening of width w: `panes` {cols, up, down} (rows in the upper / lower sash) and either
 * the pane height `ph` (the opening's height follows) or the opening's height `h` (equal panes follow).
 */
export function sashLayout({w, h, ph, panes = {cols: 1, up: 1, down: 1}, S = SASH}) {
    const {cols, up, down} = panes
    const bars = (up - 1) + (down - 1)
    if (ph === undefined) ph = (h - S.top - S.meet - S.bottom - bars * S.bar) / (up + down)
    else h = S.top + S.meet + S.bottom + bars * S.bar + (up + down) * ph
    const pw = (w - 2 * S.stile - (cols - 1) * S.bar) / cols
    const Hu = S.top + up * ph + (up - 1) * S.bar + S.meet, Hl = S.meet + down * ph + (down - 1) * S.bar + S.bottom
    return {w, h, ph, pw, Hu, Hl, cols, up, down, glass: cols * (up + down) * pw * ph}
}

/** members [a0, y0, a1, y1] of a sash (local a from 0 to w, y from 0) with rails k-scaled and `bars` */
function members(L, {top, bot, rows}, k, S, withBars) {
    const s = S.stile * k, H = top - bot, out = []
    out.push([0, bot, s, top], [L.w - s, bot, L.w, top])
    const rt = rows.topRail * k, rb = rows.bottomRail * k
    out.push([s, top - rt, L.w - s, top], [s, bot, L.w - s, bot + rb])
    const panes = []
    if (withBars) {
        const ys = []
        for (let r = 0; r < rows.n; r++) ys.push(bot + rb + r * (L.ph + S.bar))
        for (let c = 1; c < L.cols; c++) { const x = s + c * L.pw + (c - 1) * S.bar; out.push([x, bot + rb, x + S.bar, top - rt]) }
        for (let r = 1; r < rows.n; r++) { const y = ys[r] - S.bar; for (let c = 0; c < L.cols; c++) { const x = s + c * (L.pw + S.bar); out.push([x, y, x + L.pw, y + S.bar]) } }
        for (const y of ys) for (let c = 0; c < L.cols; c++) { const x = s + c * (L.pw + S.bar); panes.push([x, y, x + L.pw, y + L.ph]) }
    } else panes.push([s, bot + rb, L.w - s, top - rt])
    void H
    return {out, panes}
}

/** the rail widening factor at LOD 1 and 2 that keeps the glass (so the trim) area of LOD 0 */
function keepK(L, S, single) {
    const g = k => single
        ? (L.w - 2 * S.stile * k) * (L.h - (S.top + S.meet + S.bottom) * k) // one pane: the meeting rail across it
        : (L.w - 2 * S.stile * k) * (L.Hu - (S.top + S.meet) * k) + (L.w - 2 * S.stile * k) * (L.Hl - (S.meet + S.bottom) * k)
    let lo = 1, hi = 4
    for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (g(m) > L.glass) lo = m; else hi = m }
    return (lo + hi) / 2
}

/**
 * Build the window. `cx`, `y0` (the sill top = the opening's bottom), `face` (the wall's outer face, u), `dir` (+1 if
 * outside is +u), `axis`. Returns {cuts (cutter names for the wall's boolean), names, L, trim (share of the face)}.
 */
export function sashWindow(R, p, {axis = 'x', cx, y0, w, h, ph, panes, face, dir = 1, lod, slide = [0.3, 0.6, 0.7], keepPane = false, arch = true, keystone = true, sillOn = true, blind = false, sillSlot = 'stone', S = SASH}) {
    const F = new WallFrame(R, axis), b = R.b
    const L = sashLayout({w, h, ph, panes, S})
    h = L.h
    const U = d => face - dir * d // a depth behind the face
    const a0 = cx - w / 2, a1 = cx + w / 2, yT = y0 + h
    // ---- cutters for the wall: the clear opening through the nib, the box frame's opening behind it, sill and arch pockets
    const cuts = []
    // (LOD 2: no box frame, so one straight cut through the wall; the reveal is the nib's face)
    cuts.push(F.box(`${p}cut-o`, null, a0, a1, y0, yT, U(-0.002), lod < 2 || blind ? U(NIB + 0.002) : U(1.0)))
    if (!blind) { if (lod < 2) cuts.push(F.box(`${p}cut-i`, null, a0 - BOX, a1 + BOX, y0 - BOX, yT + BOX, U(NIB), U(1.0))) }
    else cuts[0] = F.box(`${p}cut-o2`, null, a0, a1, y0, yT, U(-0.002), U(NIB)) // a blind window: the reveal only, bricked up at the nib's depth
    if (blind) b.run({op: 'delete', object: `${p}cut-o`})
    if (sillOn) cuts.push(F.box(`${p}cut-s`, null, a0 - SILL.over, a1 + SILL.over, y0 - SILL.h, y0, U(-0.002), U(NIB)))
    const ah = ARCH.h, ae = ARCH.skew
    if (arch) cuts.push(F.thru(`${p}cut-a`, null, [[a0, yT], [a1, yT], [a1 + ae, yT + ah], [a0 - ae, yT + ah]], U(NIB), U(-0.002)))
    const names = []
    // ---- the box frame behind the nib (hidden from outside; LOD 0-1)
    const uf0 = U(NIB), uf1 = U(NIB + FRAME_D)
    if (lod < 2 && !blind) {
        F.box(`${p}fr-l`, 'trim', a0 - BOX, a0, y0 - BOX, yT + BOX, uf0, uf1)
        F.box(`${p}fr-r`, 'trim', a1, a1 + BOX, y0 - BOX, yT + BOX, uf0, uf1)
        F.box(`${p}fr-h`, 'trim', a0, a1, yT, yT + BOX, uf0, uf1)
        F.box(`${p}fr-s`, 'trim', a0, a1, y0 - BOX, y0, uf0, uf1)
        R.join(`${p}frame`, [`${p}fr-l`, `${p}fr-r`, `${p}fr-h`, `${p}fr-s`])
        names.push(`${p}frame`)
    }
    // ---- sashes
    const ou = [U(NIB + 0.010), U(NIB + 0.010 + S.t)], iu = [U(NIB + 0.020 + S.t), U(NIB + 0.020 + 2 * S.t)] // outer, inner planes
    const rects = [] // the trim's face rectangles (for the share), in local a/y
    const glassRects = []
    const sash = (key, plane, bot, top, rowsN, topRail, bottomRail, k, bars) => {
        const m = members(L, {top, bot, rows: {n: rowsN, topRail, bottomRail}}, k, S, bars)
        const parts = m.out.map(([x0, ya, x1, yb], i) => F.box(`${p}${key}-m${i}`, 'trim', a0 + x0, a0 + x1, ya, yb, plane[0], plane[1]))
        R.join(`${p}${key}`, parts)
        const gu = (plane[0] + plane[1]) / 2, gt = S.glass / 2
        const gs = m.panes.map(([x0, ya, x1, yb], i) => F.box(`${p}${key}-pane-${i}`, 'glass', a0 + x0, a0 + x1, ya, yb, gu - gt, gu + gt))
        if (keepPane && gs.length > 1) R.join(`${p}${key}-glass`, gs.slice(1)); else R.join(`${p}${key}-glass`, gs)
        rects.push(...m.out.map(([x0, ya, x1, yb]) => [x0, ya - y0, x1, yb - y0]))
        glassRects.push(...m.panes)
        return [`${p}${key}`, `${p}${key}-glass`, ...(keepPane && gs.length > 1 ? [gs[0]] : [])]
    }
    if (blind) { /* no frame or sashes */ } else if (lod < 2) {
        const k = lod === 0 ? 1 : keepK(L, S, false)
        const up = sash('upper', ou, yT - L.Hu, yT, L.up, S.top, S.meet, k, lod === 0)
        const lo = sash('lower', iu, y0, y0 + L.Hl, L.down, S.meet, S.bottom, k, lod === 0)
        names.push(...up, ...lo)
        // the lower sash slides up in front of the upper one (inside it), its glass with it
        const travel = slide.filter(d => y0 + L.Hl + d <= yT + 1e-9)
        if (travel.length) { b.slides(`${p}lower`, [0, 1, 0], travel); b.attach(`${p}lower-glass`, `${p}lower`); if (keepPane && lod === 0 && L.cols * L.down > 1) b.attach(`${p}lower-pane-0`, `${p}lower`) }
    } else {
        // one plane: a ring round one pane (the 50 mm meeting rail is 0.3 px at the LOD 2 distance: its area goes into
        // the ring, so the trim's share of the face stays)
        const g = k => (w - 2 * S.stile * k) * (h - (S.top + S.bottom) * k)
        let lo = 1, hi = 6; for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (g(m) > L.glass) lo = m; else hi = m }
        const k = (lo + hi) / 2, s = S.stile * k
        // the ring: the opening's box less the pane's (one cut: 32 triangles against four boxes' 48)
        F.box(`${p}ring`, 'trim', a0, a1, y0, yT, ou[0], iu[1])
        b.cut(`${p}ring`, [F.box(`${p}ring-cut`, null, a0 + s, a1 - s, y0 + S.bottom * k, yT - S.top * k, ou[0] + dir * 0.002, iu[1] - dir * 0.002)])
        const gu = (ou[0] + iu[1]) / 2
        F.box(`${p}glass`, 'glass', a0 + s, a1 - s, y0 + S.bottom * k, yT - S.top * k, gu - S.glass / 2, gu + S.glass / 2)
        glassRects.push([s, S.bottom * k, w - s, h - S.top * k])
        names.push(`${p}ring`, `${p}glass`)
    }
    // ---- stone sill (weathered top, a drip under its nose at LOD 0) and the gauged flat arch with its keystone
    if (sillOn) {
        const ub = U(NIB), uf = U(-SILL.out), yb = y0 - SILL.h
        const drip = lod === 0 ? [[U(-SILL.out + 0.015), yb], [U(-SILL.out + 0.015), yb + 0.008], [U(-SILL.out + 0.025), yb + 0.008], [U(-SILL.out + 0.025), yb]] : []
        // [u, y], from the back bottom along the bottom to the nose, up the nose, the weathering back to the face, the top
        const sec = lod < 2 ? [[ub, yb], ...drip.reverse(), [uf, yb], [uf, y0 - 0.025], [face, y0], [ub, y0]] : [[ub, yb], [uf, yb], [uf, y0 - 0.0125], [ub, y0 - 0.0125]]
        F.along(`${p}sill`, sillSlot, sec, a0 - SILL.over, a1 + SILL.over)
        names.push(`${p}sill`)
    }
    if (arch) {
        const k0 = ARCH.key[0] / 2, k1 = ARCH.key[1] / 2
        const ux = U(-ARCH.out)
        if (lod < 2 && keystone) {
            F.thru(`${p}arch-l`, 'brick', [[a0, yT], [cx - k0, yT], [cx - k1, yT + ah], [a0 - ae, yT + ah]], U(NIB), ux)
            F.thru(`${p}arch-r`, 'brick', [[cx + k0, yT], [a1, yT], [a1 + ae, yT + ah], [cx + k1, yT + ah]], U(NIB), ux)
            F.thru(`${p}key`, 'stone', [[cx - k0, yT], [cx + k0, yT], [cx + k1, yT + ah], [cx - k1, yT + ah]], U(NIB), U(-ARCH.keyOut))
            names.push(`${p}arch-l`, `${p}arch-r`, `${p}key`)
            if (lod === 0) {
                // the gauged voussoirs' joints (3 mm, 4 mm deep) radiate from where the skewbacks meet below the opening
                const yc = yT - (w / 2) * ah / ae, n = Math.max(3, Math.round((w / 2 + ae) / 0.075)) // about 75 mm voussoirs at the top
                for (const [side, sgn, a, bx] of [['l', -1, a0 - ae, cx - k1], ['r', 1, cx + k1, a1 + ae]]) {
                    const cuts = []
                    for (let i = 1; i < n; i++) {
                        const xt = a + (bx - a) * i / n, xb = cx + (xt - cx) * (yT - yc) / (yT + ah - yc), hw = 0.0015
                        cuts.push(F.thru(`${p}vj-${side}${i}`, null, [[xb - hw, yT - 0.002], [xb + hw, yT - 0.002], [xt + hw, yT + ah + 0.002], [xt - hw, yT + ah + 0.002]], U(-ARCH.out - 0.002), U(-ARCH.out + 0.004)))
                    }
                    b.cut(`${p}arch-${side}`, cuts)
                    void sgn
                }
            }
        } else {
            // one gauged arch (the keystone is under a pixel at the LOD 2 distance)
            F.thru(`${p}arch`, 'brick', [[a0, yT], [a1, yT], [a1 + ae, yT + ah], [a0 - ae, yT + ah]], U(NIB), ux)
            names.push(`${p}arch`)
        }
    }
    const trim = 1 - rectArea(glassRects) / (w * h) // every part of the face that is not glass is trim
    return {cuts, names, L, trim, h, y0, yT, a0, a1}
}

/** the trim's share of a window's face at LOD 0 for the same layout (the reference for the across-level check) */
export function trimShare0(opts) {
    const L = sashLayout(opts)
    return 1 - L.glass / (L.w * L.h)
}
