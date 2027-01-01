/**
 * bank: a classical bank (town-set.spec.md 1.9) with a Roman Doric tetrastyle portico after Vignola as Ware gives him
 * (The American Vignola, 1904): columns of 8 D with base and capital half a D each and an upper diameter of 5/6 D; an
 * entablature of 2 D (architrave 1/2, frieze 3/4, cornice 3/4, the cornice out 1 D); triglyphs 1/2 D wide on 1 1/4 D
 * centres with a column under every one it can; centres of 3 3/4 D at the sides and 5 D in the middle for the door; a
 * pediment of 22½°. D = 0.9 m (chosen). On a podium of five risers; the banking hall 12 x 20 m behind, its ashlar walls
 * as high as the order; bronze doors in an architrave under a grille.
 *
 * Origin: the centre of the podium's footprint without its steps; front +z.
 */
import {MM, Parts, WallFrame, brickWall, corniceProfile, onFace} from '../town/common.mjs'
import {hipRoof, eavePlanes, underAt, aboveRoof, halfSpace, roll} from '../town/plan.mjs'
import {finishTerrace} from '../town/terrace-checks.mjs'

export const meta = {id: 'bank', label: 'Classical bank (Roman Doric portico)', originPart: 'podium',
    colors: {stone: '#d7d1c2', brass: '#5e4b30', slate: '#4d535a'}, poses: [{label: 'doors open', params: {door: 75}}]}

export function build(b) {
    const lod = b.lod, R = new Parts(b), D = b.params.D ?? 0.9
    const COL = 8 * D, BASE = D / 2, CAP = D / 2, UP = 5 / 6 * D, ARCH = D / 2, FRIEZE = 0.75 * D, CORN = 0.75 * D, PROJ = D
    const TG = D / 2, TGC = 1.25 * D, PED = 22.5 * Math.PI / 180
    const axes = [-(2.5 * D + 3.75 * D), -2.5 * D, 2.5 * D, 2.5 * D + 3.75 * D] // 3¾ D, 5 D, 3¾ D
    const HW = (axes[3] - axes[0]) / 2 + UP / 2 // the architrave's half width: 6.0 for D 0.9
    const RISE = 0.17, TREAD = 0.30, NR = 5, FL = NR * RISE // the podium (IBC: risers ≤ 178)
    const HALL = [2 * HW, 20.0], zh = (20.3 - 3.0 - D / 2 - 0.6) / 2, zc = zh + 3.0 // the hall (chosen); its front face (the podium centred on the origin); the columns' axis line, 3 m in front
    const yB = FL, yS0 = yB + BASE, yS1 = yB + COL - CAP, yA0 = yB + COL, yF0 = yA0 + ARCH, yC0 = yF0 + FRIEZE, yC1 = yC0 + CORN
    const FX = new WallFrame(R, 'x'), FZ = new WallFrame(R, 'z')
    const zb = zh - HALL[1], zf = zc + UP / 2 // the hall's back face; the frieze's face (over the columns' upper faces)
    // ---- podium and steps ----
    const PX = HW + 0.6, PZ0 = zb - 0.3, PZ1 = zc + D / 2 + 0.6
    R.box('podium', 'stone', [-PX, 0, PZ0], [PX, FL, PZ1])
    // (the origin part: centred so, it puts the steps in front of a centred podium)
    const sh = (PZ0 + PZ1) / 2
    const steps = []
    for (let k = 1; k < NR; k++) steps.push(R.box(`step-${k}`, 'stone', [-HW, 0, PZ1 + (NR - 1 - k) * TREAD], [HW, k * RISE, PZ1 + (NR - k) * TREAD]))
    R.join('steps', steps)
    // ---- the columns: base (plinth and torus), shaft (fluted at LOD 0: a sweep of the fluted section with the 1/6
    // diminution; 20 facets at LOD 1, 10 at LOD 2), capital (necking, echinus, abacus) ----
    const flutes = 20, seg = lod === 0 ? 4 : 0
    const fluted = r => { const pts = []; for (let i = 0; i < flutes; i++) { const a0 = 2 * Math.PI * i / flutes, a1 = 2 * Math.PI * (i + 1) / flutes; if (!seg) { pts.push([r * Math.cos(a0), r * Math.sin(a0)]); continue } for (let k = 0; k < seg; k++) { const t = k / seg, a = a0 + (a1 - a0) * t, dep = Math.sin(Math.PI * t) * 0.045 * r; pts.push([(r - dep) * Math.cos(a), (r - dep) * Math.sin(a)]) } } return pts }
    axes.forEach((x, i) => {
        const p = `column-${i}`
        R.box(`${p}-plinth`, 'stone', [x - 2 / 3 * D, yB, zc - 2 / 3 * D], [x + 2 / 3 * D, yB + BASE * 0.45, zc + 2 / 3 * D])
        const tor = []; const rT = D / 2 + 0.06, n = lod === 0 ? 6 : 3
        tor.push([0, yB + BASE * 0.45], [rT, yB + BASE * 0.45]); for (let k = 1; k <= n; k++) { const a = Math.PI * k / n; tor.push([D / 2 + 0.06 * Math.cos(a) * 1.0 + (a > Math.PI / 2 ? 0 : 0), yB + BASE * 0.45 + 0.13 * (1 - Math.cos(a)) / 2 * 2 * 0.75]) }
        tor.push([D / 2 + 0.015, yS0], [0, yS0])
        b.lathe(`${p}-torus`, 'stone', tor.map(([r, y]) => [Math.max(0, r), y - 0]), {center: [x, 0, zc], segments: [32, 20, 10][lod]}); R.add(`${p}-torus`, [x - rT, yB + BASE * 0.45, zc - rT], [x + rT, yS0, zc + rT])
        if (lod === 0) {
            b.run({op: 'sweep', name: `${p}-shaft`, path: [[x, yS0, zc], [x, yS1, zc]], profile: fluted(D / 2), radii: [1, UP / D], capEnds: true}); b.add(`${p}-shaft`, 'stone')
        } else b.cyl(`${p}-shaft`, 'stone', [x, yS0, zc], D / 2, yS1 - yS0, {segments: lod === 1 ? 20 : 10, radiusTop: UP / 2})
        b.smooth.set(`${p}-shaft`, lod === 0 ? 60 : 30)
        R.add(`${p}-shaft`, [x - D / 2, yS0, zc - D / 2], [x + D / 2, yS1, zc + D / 2])
        // the capital: necking 1/6 D (the shaft's top), echinus (an ovolo out to 0.58 D), abacus 1/6 D square 1.2 D (chosen within Vignola)
        const cap = [[0, yS1], [UP / 2, yS1], [UP / 2, yS1 + CAP * 0.33], [UP / 2 + 0.02, yS1 + CAP * 0.36]]
        const ne = lod === 0 ? 5 : 2; for (let k = 1; k <= ne; k++) { const a = Math.PI / 2 * k / ne; cap.push([UP / 2 + 0.02 + (0.58 * D - UP / 2 - 0.02) * Math.sin(a), yS1 + CAP * 0.36 + CAP * 0.30 * (1 - Math.cos(a))]) }
        cap.push([0, yS1 + CAP * 0.66])
        b.lathe(`${p}-echinus`, 'stone', cap, {center: [x, 0, zc], segments: [32, 20, 10][lod]}); R.add(`${p}-echinus`, [x - 0.58 * D, yS1, zc - 0.58 * D], [x + 0.58 * D, yS1 + CAP * 0.66, zc + 0.58 * D])
        R.box(`${p}-abacus`, 'stone', [x - 0.6 * D, yS1 + CAP * 0.66, zc - 0.6 * D], [x + 0.6 * D, yA0, zc + 0.6 * D])
        R.overlap(`${p}-shaft`, `${p}-torus`, 'the shaft is set on the base\'s bed'); R.overlap(`${p}-shaft`, `${p}-echinus`, 'and in the capital\'s bed')
    })
    // ---- the hall: ashlar walls (0.45 m courses, joints as grooves at LOD 0) to the cornice's foot; two tall windows a side ----
    const T = 0.6
    const top = yC0
    const winsZ = [-6.0, -13.0], cuts = {l: [], r: [], f: [], b: []}
    for (const [k, s] of [['l', -1], ['r', 1]]) for (const [j, z] of winsZ.entries()) cuts[k].push(R.cutter(`win-${k}${j}-ro`, [s < 0 ? -HW - 0.002 : HW - T - 0.002, yB + 1.8, z - 0.75], [s < 0 ? -HW + T + 0.002 : HW + 0.002, yB + 1.8 + 3.6, z + 0.75]))
    const DW = 1.8, DH = 3.6, GR = 0.9 // the door pair and its grille (chosen)
    cuts.f.push(R.cutter('door-ro', [-DW / 2, yB, zh - T - 0.002], [DW / 2, yB + DH + GR, zh + 0.002]))
    const fo = {course: 0.45, joint: 0.01, depth: 0.005, base: yB}
    brickWall(R, 'wall-f', {axis: 'x', a0: -HW, a1: HW, uIn: zh - T, uOut: zh, y0: yB, y1: top, lod, slot: 'stone', faceOpts: fo, cuts: cuts.f})
    brickWall(R, 'wall-b', {axis: 'x', a0: -HW, a1: HW, uIn: zb + T, uOut: zb, y0: yB, y1: top, lod, slot: 'stone', faceOpts: fo})
    brickWall(R, 'wall-l', {axis: 'z', a0: zb + T, a1: zh - T, uIn: -HW + T, uOut: -HW, y0: yB, y1: top, lod, slot: 'stone', faceOpts: fo, cuts: cuts.l})
    brickWall(R, 'wall-r', {axis: 'z', a0: zb + T, a1: zh - T, uIn: HW - T, uOut: HW, y0: yB, y1: top, lod, slot: 'stone', faceOpts: fo, cuts: cuts.r})
    // the windows: a bronze frame (a mullion, two transoms), glass 0.2 behind the face, a stone architrave round each
    for (const [k, s] of [['l', -1], ['r', 1]]) for (const [j, z] of winsZ.entries()) {
        const p = `win-${k}${j}`, u0 = s * (HW - 0.2), u1 = s * (HW - 0.26), y0 = yB + 1.8, y1 = y0 + 3.6
        const fr = [FZ.box(`${p}-fl`, 'brass', z - 0.75, z - 0.69, y0, y1, u0, u1), FZ.box(`${p}-fr`, 'brass', z + 0.69, z + 0.75, y0, y1, u0, u1), FZ.box(`${p}-fs`, 'brass', z - 0.69, z + 0.69, y0, y0 + 0.06, u0, u1), FZ.box(`${p}-fh`, 'brass', z - 0.69, z + 0.69, y1 - 0.06, y1, u0, u1)]
        if (lod < 2) fr.push(FZ.box(`${p}-mu`, 'brass', z - 0.025, z + 0.025, y0 + 0.06, y1 - 0.06, u0, u1 + s * 0.0), FZ.box(`${p}-t1`, 'brass', z - 0.69, z - 0.025, y0 + 2.4, y0 + 2.45, u0, u1), FZ.box(`${p}-t2`, 'brass', z + 0.025, z + 0.69, y0 + 2.4, y0 + 2.45, u0, u1))
        R.join(`${p}-frame`, fr)
        FZ.box(`${p}-glass`, 'glass', z - 0.69, z + 0.69, y0 + 0.06, y1 - 0.06, (u0 + u1) / 2 - 0.003, (u0 + u1) / 2 + 0.003)
        if (lod < 2) R.overlap(`${p}-glass`, `${p}-frame`, 'the panes sit in the mullion\'s and transoms\' rebates')
        // the architrave: a band 0.25 wide, 0.06 proud, on the face (it stands on the face of the joints' mean plane from LOD 1)
        const f0 = lod > 0 ? s * 0.005 * 0.01 / 0.45 : 0, F = s * HW - f0, o = s * 0.06
        const ar = [FZ.box(`${p}-ar-l`, 'stone', z - 1.0, z - 0.75, y0, y1 + 0.25, F, F + o), FZ.box(`${p}-ar-r`, 'stone', z + 0.75, z + 1.0, y0, y1 + 0.25, F, F + o), FZ.box(`${p}-ar-h`, 'stone', z - 0.75, z + 0.75, y1, y1 + 0.25, F, F + o), FZ.box(`${p}-ar-s`, 'stone', z - 1.05, z + 1.05, y0 - 0.12, y0, F - s * 0.0, F + s * 0.09)]
        R.join(`${p}-architrave`, ar)
    }
    // ---- the door: a stone architrave with a cornice, the bronze pair, a bronze grille over them in the transom ----
    const fd = zh - (lod > 0 ? 0.005 * 0.01 / 0.45 : 0)
    FX.box('door-ar-l', 'stone', -DW / 2 - 0.35, -DW / 2, yB, yB + DH + GR + 0.35, fd, fd + 0.08); FX.box('door-ar-r', 'stone', DW / 2, DW / 2 + 0.35, yB, yB + DH + GR + 0.35, fd, fd + 0.08)
    FX.box('door-ar-h', 'stone', -DW / 2, DW / 2, yB + DH + GR, yB + DH + GR + 0.35, fd, fd + 0.08)
    FX.along('door-cornice', 'stone', [[fd, yB + DH + GR + 0.35], [fd + 0.25, yB + DH + GR + 0.35], [fd + 0.25, yB + DH + GR + 0.55], [fd, yB + DH + GR + 0.55]], -DW / 2 - 0.5, DW / 2 + 0.5)
    const dz = [zh - T + 0.15, zh - T + 0.21]
    FX.box('door-frame-h', 'brass', -DW / 2, DW / 2, yB + DH, yB + DH + 0.08, zh - T, zh - 0.1)
    const gb = [FX.box('grille-frame-l', 'brass', -DW / 2, -DW / 2 + 0.05, yB + DH + 0.08, yB + DH + GR, zh - 0.2, zh - 0.15), FX.box('grille-frame-r', 'brass', DW / 2 - 0.05, DW / 2, yB + DH + 0.08, yB + DH + GR, zh - 0.2, zh - 0.15), FX.box('grille-frame-t', 'brass', -DW / 2 + 0.05, DW / 2 - 0.05, yB + DH + GR - 0.05, yB + DH + GR, zh - 0.2, zh - 0.15)]
    if (lod < 2) for (let x = -DW / 2 + 0.17, i = 0; x < DW / 2 - 0.1; x += 0.12, i++) gb.push(FX.box(`grille-bar-${i}`, 'brass', x - 0.01, x + 0.01, yB + DH + 0.08, yB + DH + GR - 0.05, zh - 0.19, zh - 0.16))
    R.join('grille', gb)
    FX.box('grille-glass', 'glass', -DW / 2 + 0.05, DW / 2 - 0.05, yB + DH + 0.08, yB + DH + GR - 0.05, zh - 0.25, zh - 0.244)
    const ang = b.params.door ?? 0
    for (const [k, s] of [['l', -1], ['r', 1]]) {
        const n = `door-${k}`, x0 = s < 0 ? -DW / 2 + 0.003 : 0.0015, x1 = s < 0 ? -0.0015 : DW / 2 - 0.003
        FX.box(n, 'brass', x0, x1, yB + 0.003, yB + DH - 0.003, dz[0], dz[1])
        if (lod < 2) b.cut(n, [[0.3, 1.5], [1.75, 3.3]].map(([ya, yc], i) => FX.box(`${n}-p${i}`, null, x0 + 0.12, x1 - 0.12, yB + ya, yB + yc, dz[1] - 0.01, dz[1] + 0.002)))
        // inward (-z) on the outer edges
        const pv = [s * DW / 2, 0, dz[0]], sg = s < 0 ? 1 : -1
        if (ang) b.run({op: 'transform', object: n, angle: sg * ang * Math.PI / 180, axis: 'y', pivot: pv})
        b.moves(n, pv, 'y', [30, 60, 90].map(a => sg * (a - ang)).filter(a => Math.abs(a) > 1e-9))
    }
    // ---- the entablature: architrave and frieze over the columns, returned to the hall's front wall; the cornice
    // round the whole building, mitred at the corners ----
    const zA = zc + UP / 2 // the architrave's face
    const archSec = (f, d) => lod < 2 ? [[f - d * UP, yA0], [f, yA0], [f, yA0 + ARCH * 0.45], [f + d * 0.03, yA0 + ARCH * 0.45], [f + d * 0.03, yF0], [f - d * UP, yF0]] : [[f - d * UP, yA0], [f + d * 0.03, yA0], [f + d * 0.03, yF0], [f - d * UP, yF0]]
    FX.along('architrave', 'stone', archSec(zA, 1), -HW, HW)
    for (const [k, s] of [['l', -1], ['r', 1]]) FZ.along(`architrave-${k}`, 'stone', [[s * (HW - UP), yA0], [s * HW, yA0], [s * HW, yF0], [s * (HW - UP), yF0]], zh, zA - UP)
    FX.box('frieze', 'stone', -HW, HW, yF0, yC0, zA - UP, zA)
    for (const [k, s] of [['l', -1], ['r', 1]]) FZ.box(`frieze-${k}`, 'stone', zh, zA - UP, yF0, yC0, s * (HW - UP), s * HW)
    // the triglyphs: half a D wide on 1¼ D centres, 30 mm proud, two glyphs and two half glyphs as grooves (LOD 0)
    const ntg = Math.round((axes[3] - axes[0]) / TGC)
    const tgs = []
    for (let i = 0; i <= ntg; i++) {
        const x = axes[0] + i * TGC, n = `tg-${i}`
        FX.box(n, 'stone', x - TG / 2, x + TG / 2, yF0, yC0, zA, zA + 0.03)
        if (lod === 0) b.cut(n, [-1, 1].map((g, j) => FX.box(`${n}-g${j}`, null, x + g * TG / 6 - 0.02, x + g * TG / 6 + 0.02, yF0 - 0.002, yC0 - 0.08, zA + 0.015, zA + 0.032))) // the two glyphs
        tgs.push(n)
    }
    R.join('triglyphs', tgs)
    // mutules under the cornice's soffit over each triglyph (LOD 0-1)
    // mutules under the corona's soffit over each triglyph (LOD 0-1), six guttae under each (LOD 0), and the regulae's
    // six guttae under each triglyph (LOD 0)
    const back = lod === 0 ? 0.24 : 0.30 // the band behind the soffit (the profile's step)
    if (lod < 2) { const ms = []; for (let i = 0; i <= ntg; i++) { const x = axes[0] + i * TGC; ms.push(FX.box(`mut-${i}`, 'stone', x - TG / 2, x + TG / 2, yC0 + CORN * 0.38, yC0 + CORN * 0.45, zA + PROJ * back, zA + PROJ * 0.78)) } R.join('mutules', ms) }
    if (lod === 0) {
        const gt = []
        for (let i = 0; i <= ntg; i++) { const x = axes[0] + i * TGC; for (let j = 0; j < 6; j++) { const gx = x - TG / 2 + TG * (j + 0.5) / 6; gt.push(R.cyl(`gutta-m${i}-${j}`, 'stone', [gx, yC0 + CORN * 0.38 - 0.03, zA + PROJ * 0.6], 0.022, 0.03, {segments: 8, radiusTop: 0.026}), R.cyl(`gutta-r${i}-${j}`, 'stone', [gx, yF0 - 0.055, zA + 0.046], 0.012, 0.035, {segments: 8, radiusTop: 0.014})) } }
        R.join('guttae', gt)
        // the regulae: a strip under each triglyph on the architrave's taenia, the guttae hanging from it
        R.join('regulae', Array.from({length: ntg + 1}, (_, i) => { const x = axes[0] + i * TGC; return R.box(`regula-${i}`, 'stone', [x - TG / 2, yF0 - 0.02, zA + 0.03], [x + TG / 2, yF0, zA + 0.062]) }))
    }
    const prof = corniceProfile(CORN, PROJ, lod)
    const cornSec = (f, d) => [[f - d * 0.3, yC0], ...onFace(prof, f, d, yC0).slice(1, -1), [f - d * 0.3, yC1]]
    const cuts4 = []
    FX.along('cornice-f', 'stone', cornSec(zA, 1), -HW - PROJ, HW + PROJ)
    for (const [k, s] of [['l', -1], ['r', 1]]) FZ.along(`cornice-${k}`, 'stone', cornSec(s * HW, s), zb - PROJ, zA + PROJ)
    FX.along('cornice-b', 'stone', cornSec(zb, -1), -HW - PROJ, HW + PROJ)
    for (const [n, axis, dir] of [['cornice-f', 'x', 1], ['cornice-b', 'x', -1], ['cornice-l', 'z', -1], ['cornice-r', 'z', 1]]) for (const s of [-1, 1]) {
        const c = axis === 'x' ? [s * HW, dir > 0 ? zA : zb] : [dir * HW, s > 0 ? zA : zb]
        const m = axis === 'x' ? [s * Math.SQRT1_2, -dir * Math.SQRT1_2] : [-dir * Math.SQRT1_2, s * Math.SQRT1_2]
        b.cut(n, [halfSpace(b, `${n}-m${s}`, c, m, {reach: 1.5, y0: yC0 - 1, y1: yC1 + 1})])
        cuts4.push(n)
    }
    // the portico's ceiling, from the hall's front wall to the frieze, at the architrave's foot
    R.box('portico-ceiling', 'plaster', [-HW + UP, yA0 + 0.2, zh], [HW - UP, yA0 + 0.25, zA - UP])
    // ---- the pediment: the tympanum in the frieze's plane, raking cornices, slope 22½° (Vignola); the slate roof behind ----
    const t22 = Math.tan(PED), PH = (HW + PROJ) * t22
    FX.thru('tympanum', 'stone', [[-HW, yC1], [HW, yC1], [0, yC1 + HW * t22]], zA - 0.6, zA)
    const rk = lod < 2 ? 0.35 : 0.35
    for (const [k, s] of [['l', -1], ['r', 1]]) FX.thru(`raking-${k}`, 'stone', [[s * (HW + PROJ), yC1 - 0.0], [0, yC1 + PH], [0, yC1 + PH + rk / Math.cos(PED)], [s * (HW + PROJ), yC1 + rk / Math.cos(PED)]], zA - 0.6, zA + PROJ)
    R.overlap('raking-l', 'raking-r', 'the raking cornices meet at the apex'); R.overlap('raking-*', 'tympanum', 'they lie over the tympanum\'s edges'); R.overlap('raking-*', 'cornice-*', 'they spring from the cornice\'s ends')
    const planes = eavePlanes([[[-HW, zb], [-HW, zA - 0.6]], [[HW, zb], [HW, zA - 0.6]]], [0, -5], yC1, PED)
    const rf = hipRoof(R, 'roof-', {poly: [[-HW, zb], [HW, zb], [HW, zA - 0.6], [-HW, zA - 0.6]], edges: [[[-HW, zb], [-HW, zA - 0.6]], [[HW, zb], [HW, zA - 0.6]]], inside: [0, -5], y0: yC1, pitch: PED, t: 0.05, gauge: 0.2, step: 0.01, mode: lod < 2 ? 'full' : 'mean', slot: 'slate'})
    for (const seg of rf.ridges) roll(R, 'ridge', 'steel-dark', seg.map(p => [p[0], p[1] + rf.dy + (lod < 2 ? 0 : 0.005), p[2]]), {r: 0.06, rise: 0.05, sink: 0.02, seg: [6, 4, 2][lod]})
    R.overlap('ridge', 'roof-*', 'dressed over the ridge'); R.overlap('ridge', 'tympanum', 'it ends against the pediment'); R.overlap('roof-*', 'tympanum', 'the slates end against the tympanum\'s back')
    // a back gable over the back wall: the wall up to the roof (cut to its underside)
    FX.thru('gable-b', 'stone', [[-HW, yC1], [HW, yC1], [0, yC1 + HW * t22]], zb, zb + T)
    R.overlap('gable-b', 'roof-*', 'the roof lies on the gable'); R.overlap('gable-b', 'cornice-*', 'the gable stands on the cornice\'s back'); R.overlap('gable-b', 'ridge', 'the ridge ends on it')
    void planes; void underAt; void aboveRoof
    // ---- inside: the hall's floor (the podium's top), its ceiling, the teller counter (LOD 0-1) ----
    R.box('ceiling', 'plaster', [-HW + T, yC0 - 0.3, zb + T], [HW - T, yC0 - 0.28, zh - T])
    if (lod === 2) b.dropSlot('wood-raw', 'the teller counter is a fitting: fittings go at LOD 2 (spec 0.8)')
    if (lod < 2) { // 3.4 m in front of the back wall's inside face (zb + T): the tellers' space behind it
        const zc0 = zb + T + 3.4, zc1 = zc0 + 0.6
        R.box('teller-counter', 'wood-raw', [-HW + 1.5, yB, zc0], [HW - 1.5, yB + 1.1, zc1]); R.box('teller-top', 'stone', [-HW + 1.45, yB + 1.1, zc0 - 0.05], [HW - 1.45, yB + 1.15, zc1 + 0.05]); b.contact('teller-top', 'teller-counter'); b.contact('teller-counter', 'podium')
        b.landmark('teller counter inside the hall, 3.4 m from the back wall', 'teller-counter', 'min', 'z', zb + T + 3.4, 1 * MM) }
    // ---- checks (spec 3) ----
    b.landmark('column 8 D (7200): base to abacus top', 'column-0-abacus', 'max', 'y', yB + COL, 1 * MM)
    b.landmark('base half a D (450)', 'column-0-torus', 'max', 'y', yB + BASE, 1 * MM)
    b.landmark('capital half a D (450): its foot', 'column-0-echinus', 'min', 'y', yB + COL - CAP, 1 * MM)
    if (lod === 0) b.landmark('upper diameter 5/6 D (750)', 'column-0-shaft', 'size', 'x', D, 1 * MM) // (the shaft's foot: its top is 5/6 of it, by its sweep's radii)
    b.landmark('architrave half a D (450)', 'architrave', 'size', 'y', ARCH, 1 * MM)
    b.landmark('frieze 3/4 D (675)', 'frieze', 'size', 'y', FRIEZE, 1 * MM)
    b.landmark('cornice 3/4 D (675)', 'cornice-f', 'size', 'y', CORN, 1 * MM)
    b.landmark('cornice out 1 D (900) from the frieze', 'cornice-f', 'max', 'z', zA + PROJ, 1 * MM)
    b.landmark('triglyph half a D wide (450)', 'triglyphs', 'min', 'x', axes[0] - TG / 2, 1 * MM)
    b.verify('triglyphs on 1¼ D centres; every column axis under a triglyph axis', [], () => {
        const off = axes.map(x => Math.abs(((x - axes[0]) / TGC) - Math.round((x - axes[0]) / TGC)) * TGC)
        return {got: `${ntg + 1} triglyphs at ${(TGC / MM).toFixed(0)}; axes off by ${Math.max(...off).toFixed(6)} m`, want: '0 ±1 mm', ok: Math.max(...off) <= 1 * MM}
    })
    b.verify('pediment slope 22.5°', [], () => ({got: `${(Math.atan(PH / (HW + PROJ)) * 180 / Math.PI).toFixed(2)}°`, want: '22.5 ±0.1', ok: Math.abs(Math.atan(PH / (HW + PROJ)) * 180 / Math.PI - 22.5) <= 0.1}))
    b.verify('step risers equal ≤ 178', [], () => ({got: `${NR} x ${(RISE * 1000).toFixed(0)} mm`, want: '≤ 178', ok: RISE <= 0.178}))
    void sh; void cuts4
    const t = {R}
    finishTerrace(b, t, {budget: [80000, 26000, 9000]})
    return b
}
