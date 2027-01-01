/**
 * church: a village church after the RCHME survey of Twyford, Buckinghamshire (town-set.spec.md 1.6): an aisleless nave
 * (15.39 x 5.49 m inside), a lower chancel (8.99 x 5.03 m), a west tower (3.51 m square inside) of two stages with
 * diagonal buttresses at its west angles and an embattled parapet, a south porch with an embattled parapet and a
 * two-centred archway; steep clay-tile roofs (question 9); pointed windows with hood moulds, deep in rubble walls with
 * ashlar dressings. Variants: `spire` (an octagonal broach spire instead of the battlements), `chapel` (no tower, a
 * bellcote on the west gable).
 *
 * Frame: the porch side (south) faces +z (the street), the tower at -x (west), the chancel at +x (east). The origin is
 * the centre of the nave's floor (its inside outline).
 */
import {MM, Parts, WallFrame, corniceProfile} from '../town/common.mjs'
import {hipRoof, aboveRoof, roll, eavePlanes, underAt, turnParts} from '../town/plan.mjs'
import {finishTerrace} from '../town/terrace-checks.mjs'

export const meta = {id: 'church', label: 'Village church', originPart: 'nave-floor',
    colors: {stone: '#c9bc9a', rock: '#9a9384', 'clay-tile': '#94503a', 'wood-raw': '#7a5c3e'},
    variants: {church: {params: {}}, spire: {params: {tower: 'spire'}}, chapel: {params: {tower: 'none'}}}}

const NAVE = [15.392, 5.486], CHAN = [8.992, 5.029], TOWER = 3.505 // inside sizes (RCHME)
const TW = 0.75, TT = 0.9 // wall thicknesses (chosen)
const NAVE_E = 6.0, CHAN_E = 5.0, PITCH = 50 * Math.PI / 180, TOP = 12.0 // (the pitch chosen, question 9; the tower's top calibrated on the Twyford photo, spec 9.5)
const TK = TOP / 17.0 // the tower's stage heights, first laid out for a 17 m tower, scale with it
const SPAN = 1.0 // the windows' span (chosen)

/** a two-centred equilateral arch's outline: from the left springing up over the apex to the right, then down to y0 */
export function pointed(cx, span, ys, y0, n = 8) {
    const s = span, xl = cx - s / 2, xr = cx + s / 2, pts = [[xl, y0]]
    for (let k = 0; k <= n; k++) { const t = Math.PI - (Math.PI / 3) * k / n; pts.push([xr + s * Math.cos(t), ys + s * Math.sin(t)]) }
    for (let k = n - 1; k >= 0; k--) { const t = (Math.PI / 3) * k / n; pts.push([xl + s * Math.cos(t), ys + s * Math.sin(t)]) }
    pts.push([xr, y0])
    return pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 1e-9)
}

export function build(b) {
    const lod = b.lod, R = new Parts(b), tower = b.params.tower ?? 'battlements'
    const nx = NAVE[0] / 2, nz = NAVE[1] / 2, ox = nx + TW, oz = nz + TW // the nave inside and outside half sizes
    const cx0 = ox, cx1 = ox + CHAN[0], cz = CHAN[1] / 2, coz = cz + TW // the chancel inside from the nave's east face
    const tx1 = -ox, tx0 = tx1 - TOWER - 2 * TT, tz = TOWER / 2 + TT // the tower outside, its east face on the nave's west face
    const FX = new WallFrame(R, 'x'), FZ = new WallFrame(R, 'z')
    const AR = n => lod === 0 ? n : lod === 1 ? Math.max(3, n >> 1) : 2
    const archChecks = []
    // ---- the roofs' planes (the walls and gables are cut to them) ----
    const naveP = eavePlanes([[[-ox, oz], [ox, oz]], [[-ox, -oz], [ox, -oz]]], [0, 0], NAVE_E, PITCH)
    const chanP = eavePlanes([[[cx0, coz], [cx1 + TW, coz]], [[cx0, -coz], [cx1 + TW, -coz]]], [cx0 + 1, 0], CHAN_E, PITCH)
    const yRN = underAt(naveP, [0, 0]), yRC = underAt(chanP, [cx0 + 1, 0])
    // ---- floors ----
    R.box('nave-floor', 'stone', [-nx, 0, -nz], [nx, 0.15, nz])
    R.box('chancel-floor', 'stone', [cx0, 0, -cz], [cx1, 0.30, cz]) // a step up into the chancel (chosen)
    // ---- walls: rubble (rock) with a chamfered stone plinth; each long wall runs between the end walls ----
    // walls of rubble on a 0.4 m ashlar plinth (flush: walls abut the nave's on every side)
    const PL = 0.4
    const plinth = (uIn, uOut, top) => [[uIn, PL], [uOut, PL], [uOut, top], [uIn, top]]
    const lowCuts = {} // floor-level openings also go through the plinth course
    const cuts = {}
    const add = (w, c) => (cuts[w] ??= []).push(c)
    const addLow = (w, mk) => { add(w, mk('')); (lowCuts[w] ??= []).push(mk('-pl')) }
    // windows: pointed, splayed inside, glass 0.15 behind the face, a stone mullion, a hood mould (label) over
    const win = (wall, axis, face, dir, ca, span, ys, y0, lights = 2, thick = TW, {glazed = true, open = false} = {}) => {
        const F = axis === 'x' ? FX : FZ, U = d => face - dir * d, n = AR(8), p = `${wall}-w${(cuts[wall] ?? []).length}`
        const poly = pointed(ca, span, ys, y0, n)
        add(wall, F.thru(`${p}-o`, null, poly, U(-0.002), U(open || lod === 2 ? thick + 0.002 : 0.15))) // (LOD 2: straight through; its splay is a fraction of a pixel)
        // the inside splay: the same outline scaled 1.5 about its springing centre, from the glass to the inside face
        const sc = 1.5, pr = poly.map(([a, y]) => [ca + (a - ca) * sc, ys + (y - ys) * sc]).map(([a, y]) => [a, Math.max(y, y0 - 0.05)])
        if (!open && lod < 2) add(wall, F.thru(`${p}-i`, null, pr, U(0.15), U(thick + 0.002)))
        if (glazed) F.thru(`${p}-glass`, 'glass', pointed(ca, span, ys, y0, n), U(0.153), U(0.147))
        if (lights > 1 && lod < 2) for (let k = 1; k < lights; k++) { const xm = ca - span / 2 + span * k / lights; F.box(`${p}-mul${k}`, 'stone', xm - 0.04, xm + 0.04, y0, ys, U(0.02), U(0.147)) }
        if (lights > 1 && lod === 0) { // the tracery: a pointed sub-arch over each light, springing from the mullion's top (a bar 50 mm)
            const sw = span / lights, w = 0.05
            for (let k = 0; k < lights; k++) {
                const c0 = ca - span / 2 + sw * (k + 0.5), outer = pointed(c0, sw, ys, ys, 6).slice(1, -1), inner = pointed(c0, sw - 2 * w, ys, ys, 6).slice(1, -1)
                F.thru(`${p}-tr${k}`, 'stone', [...outer, ...inner.reverse()], U(0.02), U(0.147))
            }
        }
        // the label: a band over the arch 60 mm proud, with short returns at the springing
        const L = [], o = 0.09, lw = 0.07
        for (let k = 0; k <= n; k++) { const t = Math.PI - (Math.PI / 3) * k / n; L.push([ca + span / 2 + (span + o) * Math.cos(t), ys + (span + o) * Math.sin(t)]) }
        for (let k = n - 1; k >= 0; k--) { const t = (Math.PI / 3) * k / n; L.push([ca - span / 2 + (span + o) * Math.cos(t), ys + (span + o) * Math.sin(t)]) }
        const Li = L.map(([a, y]) => { const isL = a < ca, cxx = isL ? ca + span / 2 : ca - span / 2; const dx = a - cxx, dy = y - ys, r = Math.hypot(dx, dy); return [cxx + dx * (r - lw) / r, ys + dy * (r - lw) / r] })
        const label = [[L[0][0] - 0.12, ys - 0.07], [L[0][0] - 0.12, ys], ...L, [L.at(-1)[0] + 0.12, ys], [L.at(-1)[0] + 0.12, ys - 0.07], [Li.at(-1)[0], ys - 0.07], ...Li.slice().reverse(), [Li[0][0], ys - 0.07]]
        if (lod < 2) F.thru(`${p}-label`, 'stone', label, U(0), U(-0.06)) // (70 mm by 60: a quarter pixel at the LOD 2 distance)
        archChecks.push({span, ys, apex: Math.max(...poly.map(q => q[1]))})
        return p
    }
    // nave: north and south walls between the west and east walls
    const naveTop = yRN + 1
    win('nave-s', 'x', oz, 1, 2.5, SPAN, 3.2, 1.6); win('nave-s', 'x', oz, 1, 5.8, SPAN, 3.2, 1.6); win('nave-s', 'x', oz, 1, -1.4, SPAN, 3.2, 1.6)
    win('nave-n', 'x', -oz, -1, 2.5, SPAN, 3.2, 1.6); win('nave-n', 'x', -oz, -1, -2.5, SPAN, 3.2, 1.6); win('nave-n', 'x', -oz, -1, 5.8, SPAN, 3.2, 1.6)
    // the south door (inside the porch) and the chancel arch, the tower arch
    const pcx = -4.6, DS = 1.2, DYS = 2.0
    addLow('nave-s', t => FX.thru(`south-door-ro${t}`, null, pointed(pcx, DS, DYS, 0.15, AR(8)), oz + 0.002, oz - TW - 0.002))
    addLow('nave-e', t => FZ.thru(`chancel-arch${t}`, null, pointed(0, 3.6, 3.0, 0.15, AR(10)), ox + 0.002, ox - TW - 0.002))
    for (const [k, n] of [['n', 'nave-n'], ['s', 'nave-s']]) { const z0 = k === 's' ? nz : -oz, z1 = k === 's' ? oz : -nz; FX.along(n, 'rock', plinth(k === 's' ? nz : -nz, k === 's' ? oz : -oz, naveTop), -ox, ox); void z0; void z1 }
    for (const [k, x0, x1] of [['w', -ox, -nx], ['e', nx, ox]]) { const n = `nave-${k}`; FZ.along(n, 'rock', plinth(k === 'w' ? -nx : nx, k === 'w' ? -ox : ox, naveTop + 2), -nz, nz); void x0; void x1 }
    if (tower !== 'none') addLow('nave-w', t => FZ.thru(`tower-arch${t}`, null, pointed(0, 2.4, 2.6, 0.15, AR(10)), -ox - 0.002, -nx + 0.002))
    // chancel: north, south, east (the east window three lights)
    const chTop = yRC + 1
    for (const [k, s] of [['n', -1], ['s', 1]]) { const n = `chancel-${k}`; FX.along(n, 'rock', plinth(s * cz, s * coz, chTop), cx0, cx1 + TW); win(n, 'x', s * coz, s, cx0 + 2.5, SPAN, 2.9, 1.5); win(n, 'x', s * coz, s, cx0 + 6.5, SPAN, 2.9, 1.5) }
    FZ.along('chancel-e', 'rock', plinth(cx1, cx1 + TW, chTop + 2), -cz, cz)
    win('chancel-e', 'z', cx1 + TW, 1, 0, 2.0, 3.0, 1.4, 3)
    // gables and long walls cut to their roofs; one cutter a boolean (the kernel's multi-cutter bug)
    const cutWith = (n, cs) => { if (cs.length) b.cut(n, cs) } // (one boolean for all the cutters: the multi-cutter DIFFERENCE bug is fixed in manifold-3d 4.0.0)
    // the plinth course under a wall: the same plan, 0 to 0.4, its floor-level openings cut
    const plinthOf = (n, axis, uIn, uOut, a0, a1) => { const F = axis === 'x' ? FX : FZ; F.along(`${n}-plinth`, 'stone', [[uIn, 0], [uOut, 0], [uOut, PL], [uIn, PL]], a0, a1); cutWith(`${n}-plinth`, lowCuts[n] ?? []) }
    // (the registry's boxes follow the cut: the walls end under their roofs' ridges)
    const capBox = (n, y) => { const [mn, mx] = R.boxes.get(n); R.boxes.set(n, [mn, [mx[0], Math.min(mx[1], y), mx[2]]]) }
    for (const n of ['nave-n', 'nave-s', 'nave-w', 'nave-e']) { cutWith(n, cuts[n] ?? []); cutWith(n, aboveRoof(b, n, naveP)); capBox(n, yRN) }
    for (const n of ['chancel-n', 'chancel-s', 'chancel-e']) { cutWith(n, cuts[n] ?? []); cutWith(n, aboveRoof(b, n, chanP)); capBox(n, yRC) }
    plinthOf('nave-n', 'x', -nz, -oz, -ox, ox); plinthOf('nave-s', 'x', nz, oz, -ox, ox); plinthOf('nave-w', 'z', -nx, -ox, -nz, nz); plinthOf('nave-e', 'z', nx, ox, -nz, nz)
    for (const s of [-1, 1]) plinthOf(`chancel-${s < 0 ? 'n' : 's'}`, 'x', s * cz, s * coz, cx0, cx1 + TW)
    plinthOf('chancel-e', 'z', cx1, cx1 + TW, -cz, cz)
    // ---- roofs: steep clay tiles (100 mm courses: full at LOD 0, flat at the mean from LOD 1), clay ridge rolls ----
    const tm = lod === 0 ? 'full' : 'mean'
    const rn = hipRoof(R, 'nroof-', {poly: [[-ox, -oz], [ox, -oz], [ox, oz], [-ox, oz]], edges: [[[-ox, oz], [ox, oz]], [[-ox, -oz], [ox, -oz]]], inside: [0, 0], y0: NAVE_E, pitch: PITCH, t: 0.05, gauge: 0.1, step: 0.012, mode: tm, slot: 'clay-tile'})
    const rc = hipRoof(R, 'croof-', {poly: [[cx0, -coz], [cx1 + TW, -coz], [cx1 + TW, coz], [cx0, coz]], edges: [[[cx0, coz], [cx1 + TW, coz]], [[cx0, -coz], [cx1 + TW, -coz]]], inside: [cx0 + 1, 0], y0: CHAN_E, pitch: PITCH, t: 0.05, gauge: 0.1, step: 0.012, mode: tm, slot: 'clay-tile'})
    const lift = r => r.dy + (tm === 'full' ? 0 : 0.006)
    for (const seg of rn.ridges) roll(R, 'nave-ridge', 'clay-tile', seg.map(p => [p[0], p[1] + lift(rn), p[2]]), {seg: [6, 4, 2][lod]})
    for (const seg of rc.ridges) roll(R, 'chancel-ridge', 'clay-tile', seg.map(p => [p[0] + (p[0] < cx0 + 0.01 ? 0.0 : 0), p[1] + lift(rc), p[2]]), {seg: [6, 4, 2][lod]})
    R.overlap('nave-ridge', 'nroof-*', 'bedded over the ridge'); R.overlap('chancel-ridge', 'croof-*', 'bedded over the ridge')
    // stone copings on the gables (the nave's east, the chancel's east, the nave's west when there is no tower)
    const coping = (n, x0, x1, half, yE) => { const t = Math.tan(PITCH), h = 0.12, ext = 0.08; b.prismX(n, 'stone', [[-half - ext, yE], [0, yE + (half + ext) * t], [half + ext, yE], [half + ext, yE + h / Math.cos(PITCH)], [0, yE + (half + ext) * t + h / Math.cos(PITCH)], [-half - ext, yE + h / Math.cos(PITCH)]], x0, x1); R.add(n, [x0, yE, -half - ext], [x1, yE + (half + ext) * t + h / Math.cos(PITCH), half + ext]) }
    // the gable tops sit on the roof's underside; the coping caps the wall from the eaves up over the tiles
    coping('coping-ne', nx, ox, oz, NAVE_E + 0.05 / Math.cos(PITCH) + 0.012)
    coping('coping-ce', cx1, cx1 + TW, coz, CHAN_E + 0.05 / Math.cos(PITCH) + 0.012)
    for (const c of ['coping-ne', 'coping-ce']) { R.overlap(c, c === 'coping-ne' ? 'nroof-*' : 'croof-*', 'the coping laps over the tiles\' verge'); R.overlap(c, c === 'coping-ne' ? 'nave-ridge' : 'chancel-ridge', 'the ridge runs under the coping') }
    R.overlap('coping-ne', 'croof-*', 'the chancel roof runs under the nave gable\'s coping'); R.overlap('coping-ne', 'chancel-ridge', 'under the coping')
    // a cross finial on the east gable
    const yCE = CHAN_E + coz * Math.tan(PITCH) + 0.05 / Math.cos(PITCH) + 0.012 + 0.12 / Math.cos(PITCH)
    R.box('cross-v', 'stone', [cx1 + 0.3, yCE - 0.05, -0.05], [cx1 + 0.45, yCE + 0.8, 0.05]); R.box('cross-h', 'stone', [cx1 + 0.3, yCE + 0.45, -0.3], [cx1 + 0.45, yCE + 0.6, -0.05]); R.box('cross-h2', 'stone', [cx1 + 0.3, yCE + 0.45, 0.05], [cx1 + 0.45, yCE + 0.6, 0.3])
    R.overlap('cross-v', 'coping-ce', 'set into the apex stone'); R.overlap('cross-v', 'chancel-ridge', 'over the ridge\'s end')
    // ---- angle buttresses at the nave's east corners and the chancel's east corners: two each, one set-off ----
    const buttress = (n, axis, face, dir, a0, a1) => { const F = axis === 'x' ? FX : FZ, U = d => face - dir * d; F.along(n, 'stone', [[U(0), 0], [U(-0.6), 0], [U(-0.6), 1.8], [U(-0.35), 2.1], [U(-0.35), 3.3], [U(0), 3.7]], a0, a1) }
    for (const s of [-1, 1]) {
        buttress(`bt-ne${s}`, 'x', s * oz, s, nx - 0.05, nx + 0.55); buttress(`bt-ce${s}`, 'x', s * coz, s, cx1 + TW - 0.6, cx1 + TW)
        buttress(`bt-cee${s}`, 'z', cx1 + TW, 1, s > 0 ? coz - 0.6 : -coz, s > 0 ? coz : -coz + 0.6)
    }
    // ---- the south porch: walls (rock), a lead roof behind an embattled parapet, the two-centred archway with a label ----
    const PW = 2.6, PD = 2.8, PT = 0.6, PH = 3.4, pz1 = oz + PD
    const px0 = pcx - PW / 2 - PT, px1 = pcx + PW / 2 + PT
    FX.along('porch-s', 'rock', plinth(pz1 - PT, pz1, PH), px0, px1)
    for (const [k, x0, x1] of [['w', px0, px0 + PT], ['e', px1 - PT, px1]]) { R.box(`porch-${k}`, 'rock', [x0, PL, oz], [x1, PH, pz1 - PT]); R.box(`porch-${k}-plinth`, 'stone', [x0, 0, oz], [x1, PL, pz1 - PT]) }
    win('porch-s', 'x', pz1, 1, pcx, 1.5, 2.0, -0.002, 1, PT, {glazed: false, open: true}) // the archway: two-centred, open, its label over
    cutWith('porch-s', cuts['porch-s'] ?? [])
    lowCuts['porch-s'] = [FX.thru('porch-arch-pl', null, pointed(pcx, 1.5, 2.0, -0.002, AR(8)), pz1 + 0.002, pz1 - PT - 0.002)]
    plinthOf('porch-s', 'x', pz1 - PT, pz1, px0, px1)
    R.box('porch-floor', 'stone', [px0 + PT, 0, oz], [px1 - PT, 0.15, pz1 - PT])
    R.box('porch-roof', 'steel-dark', [px0 + PT, PH - 0.2, oz], [px1 - PT, PH, pz1 - PT])
    battlements(R, 'porch-par', [[px0, pz1 - PT, px1, pz1], [px0, oz, px0 + PT, pz1 - PT], [px1 - PT, oz, px1, pz1 - PT]], PH, 0.45, 0.45, lod)
    // the south door: boarded oak in a two-centred arch, strap hinges (LOD 0-1), swinging into the nave
    const doorPoly = pointed(pcx, DS - 0.006, DYS, 0.153, AR(8)).map(([x, y]) => [x, y])
    const dz = [-nz + 0, 0]; void dz
    // (hung at the wall's inside face, so it swings clear of the reveal into the nave; straps on its inside face)
    FX.thru('south-door', 'wood-raw', doorPoly, nz, nz + 0.05)
    if (lod < 2) { for (const [k, y] of [[0, 0.5], [1, 1.7]]) R.box(`door-strap-${k}`, 'steel-dark', [pcx - DS / 2 + 0.01, y, nz - 0.006], [pcx + 0.2, y + 0.05, nz]); for (const k of [0, 1]) b.attach(`door-strap-${k}`, 'south-door') }
    b.moves('south-door', [pcx - DS / 2, 0, nz], 'y', [30, 60, 90])
    // ---- the tower (or the chapel's bellcote) ----
    if (tower !== 'none') buildTower(b, R, {tx0, tx1, tz, lod, tower, AR, win, cutWith, cuts, plinth, plinthOf, lowCuts})
    else {
        // the chapel: a bellcote on the west gable's apex: two piers and a gable over an opening, a bell in it
        const yA = NAVE_E + oz * Math.tan(PITCH) + 0.05 / Math.cos(PITCH)
        coping('coping-nw', -ox, -nx, oz, NAVE_E + 0.05 / Math.cos(PITCH) + 0.012)
        R.overlap('coping-nw', 'nroof-*', 'the coping laps over the tiles\' verge'); R.overlap('coping-nw', 'nave-ridge', 'the ridge runs under the coping')
        const yb = yA + 0.12 / Math.cos(PITCH) - 0.02
        R.box('bellcote-l', 'stone', [-ox, yb, -0.55], [-nx, yb + 1.1, -0.3]); R.box('bellcote-r', 'stone', [-ox, yb, 0.3], [-nx, yb + 1.1, 0.55])
        R.box('bellcote-base', 'stone', [-ox, yb - 0.3, -0.55], [-nx, yb, 0.55])
        b.prismX('bellcote-gable', 'stone', [[-0.65, yb + 1.1], [0.65, yb + 1.1], [0, yb + 1.6]], -ox - 0.05, -nx + 0.05); R.add('bellcote-gable', [-ox - 0.05, yb + 1.1, -0.65], [-nx + 0.05, yb + 1.6, 0.65])
        b.lathe('bell', 'brass', [[0, 0], [0.22, 0], [0.18, 0.08], [0.14, 0.3], [0.1, 0.38], [0, 0.4]], {center: [(-ox - nx) / 2, yb + 0.45, 0], segments: [16, 8, 6][lod]}); R.add('bell', [(-ox - nx) / 2 - 0.22, yb + 0.45, -0.22], [(-ox - nx) / 2 + 0.22, yb + 0.85, 0.22])
        R.box('bell-yoke', 'steel-dark', [(-ox - nx) / 2 - 0.02, yb + 0.85, -0.3], [(-ox - nx) / 2 + 0.02, yb + 0.9, 0.3])
        for (const n of ['bellcote-base']) { R.overlap(n, 'coping-nw', 'the bellcote rides on the apex'); R.overlap(n, 'nroof-*', 'over the verge'); R.overlap(n, 'nave-ridge', 'over the ridge end'); R.overlap(n, 'nave-w', 'bedded on the gable') }
    }
    // ---- inside: five king-post trusses in the nave (RCHME), LOD 0-1 ----
    if (lod < 2) {
        const t = Math.tan(PITCH), yT = NAVE_E - 0.05
        for (let i = 0; i < 5; i++) {
            const x = -nx + NAVE[0] * (i + 0.5) / 5, p = `truss-${i}`
            R.box(`${p}-tie`, 'wood-raw', [x - 0.12, yT - 0.3, -nz], [x + 0.12, yT, nz])
            const top = z => NAVE_E + (oz - Math.abs(z)) * t // the rafters' top: the roof's underside
            for (const s of [-1, 1]) b.prismX(`${p}-raf${s > 0 ? 'r' : 'l'}`, 'wood-raw', [[s * nz, yT], [s * nz, top(nz)], [0.02 * s, top(0.02)], [0.02 * s, top(0.02) - 0.25], [s * (nz - 0.25), yT]], x - 0.1, x + 0.1), R.add(`${p}-raf${s > 0 ? 'r' : 'l'}`, [x - 0.1, yT, Math.min(s * nz, 0)], [x + 0.1, top(0.02), Math.max(s * nz, 0)])
            R.box(`${p}-king`, 'wood-raw', [x - 0.1, yT, -0.02], [x + 0.1, top(0.02) - 0.25, 0.02])
            R.join(`${p}`, [`${p}-tie`, `${p}-rafl`, `${p}-rafr`, `${p}-king`])
            R.overlap(p, 'nave-n', 'bearing in the wall'); R.overlap(p, 'nave-s', 'bearing in the wall')
        }
    }
    // ---- checks (spec 3) ----
    b.landmark('nave inside 15392 long', 'nave-floor', 'size', 'x', NAVE[0], 2 * MM)
    b.landmark('nave inside 5486 wide', 'nave-floor', 'size', 'z', NAVE[1], 2 * MM)
    b.landmark('chancel inside 8992 long', 'chancel-floor', 'size', 'x', CHAN[0], 2 * MM)
    b.landmark('chancel inside 5029 wide', 'chancel-floor', 'size', 'z', CHAN[1], 2 * MM)
    if (tower !== 'none') b.landmark('tower inside 3505 square', 'tower-floor', 'size', 'x', TOWER, 2 * MM)
    if (tower === 'battlements') b.landmark(`battlements' top ${TOP * 1000}`, 'tower-par-merlons', 'max', 'y', TOP, 2 * MM)
    if (tower !== 'none') b.verify('tower: 2 stages; diagonal buttresses at the west angles (2)', [], () => ({got: `2 stages, ${b.objects.filter(n => /^tower-buttress-/.test(n)).length} buttresses`, want: '2, 2', ok: b.objects.filter(n => /^tower-buttress-/.test(n)).length === 2}))
    b.verify('arches two-centred, equilateral: apex = springing + 0.866 x span', [], () => {
        const bad = archChecks.filter(a => Math.abs(a.apex - (a.ys + 0.866025 * a.span)) > 2 * MM)
        return {got: `${archChecks.length - bad.length}/${archChecks.length}`, want: 'all ±2 mm', ok: !bad.length}
    })
    const t = {R}
    finishTerrace(b, t, {budget: [70000, 22000, 8000]})
    return b
}

/** an embattled parapet on wall tops: runs [x0, z0, x1, z1] (boxes in plan), a breast to `breast` and merlons over it */
function battlements(R, p, runs, y0, breast, merlon, lod, pitch = 0.6) {
    const br = [], me = []
    runs.forEach(([x0, z0, x1, z1], i) => {
        br.push(R.box(`${p}-breast${i}`, 'stone', [x0, y0, z0], [x1, y0 + breast, z1]))
        const along = x1 - x0 >= z1 - z0, L = along ? x1 - x0 : z1 - z0, n = Math.max(1, Math.floor((L + pitch) / (2 * pitch))), gap = (L - n * pitch) / Math.max(1, n - 1)
        for (let k = 0; k < n; k++) {
            const a = (along ? x0 : z0) + (n === 1 ? (L - pitch) / 2 : k * (pitch + gap)), c = a + pitch
            me.push(R.box(`${p}-m${i}${k}`, 'stone', along ? [a, y0 + breast, z0] : [x0, y0 + breast, a], along ? [c, y0 + breast + merlon, z1] : [x1, y0 + breast + merlon, c]))
        }
    })
    R.join(`${p}-breasts`, br); R.join(`${p}-merlons`, me)
    void lod
}

/** the west tower: two stages (a string between), diagonal buttresses at the west angles, belfry lights with louvres,
 *  the west door, and the embattled parapet with gargoyles (LOD 0) or the broach spire */
function buildTower(b, R, {tx0, tx1, tz, lod, tower, AR, win, cutWith, cuts, plinth, plinthOf, lowCuts}) {
    const TT = 0.9, ST1 = 8.5 * TK, yP = TOP - 1.2 // the stages' string; the parapet's foot
    const FX = new WallFrame(R, 'x'), FZ = new WallFrame(R, 'z')
    const ti0 = tx0 + TT, ti1 = tx1 - TT, tiz = tz - TT
    const top = tower === 'spire' ? yP + 0.3 : yP
    R.box('tower-floor', 'stone', [ti0, 0, -tiz], [ti1, 0.15, tiz])
    // walls: north and south run the full length, west and east between them
    for (const [k, s] of [['n', -1], ['s', 1]]) FX.along(`tower-${k}`, 'rock', plinth(s * tiz, s * tz, top), tx0, tx1)
    FZ.along('tower-w', 'rock', plinth(ti0, tx0, top), -tiz, tiz); FZ.along('tower-e', 'rock', plinth(ti1, tx1, top), -tiz, tiz)
    // belfry lights on each face of the upper stage, the west window, the west door, the tower arch
    for (const [w, axis, face, dir, ca] of [['tower-n', 'x', -tz, -1, (tx0 + tx1) / 2], ['tower-s', 'x', tz, 1, (tx0 + tx1) / 2], ['tower-w', 'z', tx0, -1, 0]]) {
        const p = win(w, axis, face, dir, ca, 1.1, 12.8 * TK, 11.6 * TK, 2, TT, {glazed: false}) // the belfry lights: open, louvred
        if (lod < 2) { const F = axis === 'x' ? FX : FZ, U = d => face - dir * d, sl = []; for (let y = 11.6 * TK + 0.15, i = 0; y < 12.8 * TK + 0.1; y += 0.18, i++) sl.push(F.box(`${p}-louvre${i}`, 'wood-raw', ca - 0.5, ca - 0.045, y, y + 0.02, U(0.3), U(0.5)), F.box(`${p}-louvre${i}b`, 'wood-raw', ca + 0.045, ca + 0.5, y, y + 0.02, U(0.3), U(0.5))); R.join(`${p}-louvres`, sl); R.overlap(`${p}-louvres`, w, 'the louvres are let into the reveal') }
    }
    win('tower-w', 'z', tx0, -1, 0, 1.0, 6.0 * TK, 4.6 * TK, 2, TT)
    for (const t of ['', '-pl']) { (t ? (lowCuts['tower-w'] ??= []) : cuts['tower-w']).push(FZ.thru(`west-door-ro${t}`, null, pointed(0, 1.2, 2.2, 0.15, AR(8)), tx0 - 0.002, tx0 + TT + 0.002)); (t ? (lowCuts['tower-e'] ??= []) : (cuts['tower-e'] ??= [])).push(FZ.thru(`tower-arch-2${t}`, null, pointed(0, 2.4, 2.6, 0.15, AR(10)), tx1 + 0.002, tx1 - TT - 0.002)) }
    for (const n of ['tower-n', 'tower-s', 'tower-w', 'tower-e']) cutWith(n, cuts[n] ?? [])
    for (const s of [-1, 1]) plinthOf(`tower-${s < 0 ? 'n' : 's'}`, 'x', s * tiz, s * tz, tx0, tx1)
    plinthOf('tower-w', 'z', ti0, tx0, -tiz, tiz); plinthOf('tower-e', 'z', ti1, tx1, -tiz, tiz)
    // the west door, hung at the wall's inside face: it swings into the tower (+x)
    FZ.thru('west-door', 'wood-raw', pointed(0, 1.194, 2.2, 0.153, AR(8)), ti0, ti0 + 0.05)
    b.moves('west-door', [ti0 + 0.05, 0, -0.597], 'y', [30, 60, 90])
    // the string course between the stages, all round (corners square: the buttresses cover the west ones)
    const sr = (n, mn, mx) => R.box(n, 'stone', mn, mx)
    sr('tower-string-n', [tx0 - 0.08, ST1, -tz - 0.08], [tx1, ST1 + 0.2, -tz]); sr('tower-string-s', [tx0 - 0.08, ST1, tz], [tx1, ST1 + 0.2, tz + 0.08])
    sr('tower-string-w', [tx0 - 0.08, ST1, -tz], [tx0, ST1 + 0.2, tz])
    // diagonal buttresses at the west angles (45°, two set-offs), built along local +z and turned
    for (const [k, zs] of [['nw', -1], ['sw', 1]]) {
        const n = `tower-buttress-${k}`
        b.prismX(n, 'stone', [[0, 0], [1.3, 0], [1.3, 3.0], [0.95, 3.4], [0.95, 6.0], [0.6, 6.4], [0.6, 8.2], [0, 8.6]].map(([z, y]) => [z, y * TK]), -0.35, 0.35)
        R.add(n, [-0.35, 0, 0], [0.35, 8.6 * TK, 1.3])
        // local +z outward along the diagonal: (-1, zs) / √2 in the world; the root 0.3 m inside the corner
        const out = [-Math.SQRT1_2, zs * Math.SQRT1_2], f = Math.atan2(out[0], out[1]), corner = [tx0, zs * tz]
        turnParts(R, [n], f, [corner[0] - out[0] * 0.3, 0, corner[1] - out[1] * 0.3])
        R.overlap(n, 'tower-*', 'the buttress is bonded into the tower\'s angle'); R.overlap(n, 'tower-string-*', 'the string course stops against it')
    }
    if (tower === 'battlements') {
        battlements(R, 'tower-par', [[tx0, -tz, tx1, -tz + 0.4], [tx0, tz - 0.4, tx1, tz], [tx0, -tz + 0.4, tx0 + 0.4, tz - 0.4], [tx1 - 0.4, -tz + 0.4, tx1, tz - 0.4]], yP, 0.6, 0.6, lod)
        R.box('tower-roof', 'steel-dark', [ti0, yP - 0.25, -tiz], [ti1, yP, tiz])
        if (lod === 0) for (const [k, x, z, dx, dz] of [['nw', tx0, -tz, -1, -1], ['ne', tx1, -tz, 1, -1], ['sw', tx0, tz, -1, 1], ['se', tx1, tz, 1, 1]]) {
            // gargoyles at the corners: a stone spout 0.6 out on the diagonal under the parapet
            const n = `gargoyle-${k}`; b.prismX(n, 'stone', [[0, yP - 0.35], [0.6, yP - 0.2], [0.6, yP - 0.08], [0, yP]], -0.09, 0.09); R.add(n, [-0.09, yP - 0.35, 0], [0.09, yP, 0.6])
            turnParts(R, [n], Math.atan2(dx * Math.SQRT1_2, dz * Math.SQRT1_2), [x - dx * 0.12, 0, z - dz * 0.12])
            R.overlap(n, 'tower-*', 'built into the corner under the parapet')
        }
    } else {
        // an octagonal broach spire, 12 m (chosen): the octagon on the tower's walls, broaches over the square's corners
        const cx = (tx0 + tx1) / 2, hs = tz - 0.1, y0 = top + 0.3, H = 12.0, r = hs / Math.cos(Math.PI / 8) // over a 0.3 m base course
        b.lathe('spire', 'stone', [[0, 0], [r, 0], [0, H]], {center: [cx, y0, 0], segments: 8, smooth: 5}); R.add('spire', [cx - r, y0, -r], [cx + r, y0 + H, r])
        b.run({op: 'transform', object: 'spire', angle: Math.PI / 8, axis: 'y', pivot: [cx, 0, 0]}); b.run({op: 'applyTransform', object: 'spire'})
        b.smooth.set('spire', 5)
        R.box('spire-base', 'stone', [cx - hs - 0.1, top, -hs - 0.1], [cx + hs + 0.1, y0, hs + 0.1])
        for (const [k, sx, sz] of [['a', 1, 1], ['b', -1, 1], ['c', -1, -1], ['d', 1, -1]]) {
            const n = `broach-${k}`, c = [cx + sx * hs, sz * hs], m = [cx + sx * hs * Math.SQRT1_2 * 0.92, sz * hs * Math.SQRT1_2 * 0.92]
            // a corner pyramid: its base the square's corner triangle, its apex on the spire's diagonal face 2.2 m up
            const tri = [[c[0], c[1]], [cx + sx * hs, sz * hs * (Math.SQRT2 - 1)], [cx + sx * hs * (Math.SQRT2 - 1), sz * hs]]
            const o = [m[0], m[1]]; let prof = tri.map(([x, z]) => [x - o[0], -(z - o[1])])
            if (prof.reduce((a, p, i) => { const q = prof[(i + 1) % prof.length]; return a + p[0] * q[1] - q[0] * p[1] }, 0) < 0) prof = prof.reverse() // outward winding
            b.run({op: 'sweep', name: n, path: [[o[0], y0, o[1]], [o[0], y0 + 2.2, o[1]]], profile: prof, radii: [1, 0.02], capEnds: true}); b.add(n, 'stone')
            R.add(n, [Math.min(...tri.map(p => p[0])), y0, Math.min(...tri.map(p => p[1]))], [Math.max(...tri.map(p => p[0])), y0 + 2.2, Math.max(...tri.map(p => p[1]))])
            R.overlap(n, 'spire', 'the broach is built against the spire\'s face')
        }
        R.box('spire-cross', 'steel-dark', [cx - 0.03, y0 + H - 0.2, -0.03], [cx + 0.03, y0 + H + 0.8, 0.03]); R.overlap('spire-cross', 'spire', 'set into the capstone')
    }
}
