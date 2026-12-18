/**
 * Tier-B prototype: cars (sedan, hatch, wagon, pickup) built through the modelling command API.
 *
 * The body is ONE closed shell lofted from a side profile (roof line, belt line, sill), a plan (half-width)
 * and a cross-section with tumblehome, so it reads as a designed surface instead of stacked blocks. Wheel arches
 * are boolean cuts; panel lines are grooves; glass, black trim and wheel wells are regions of the same shell,
 * separated by face. Lamps, grille, bumpers, mirrors and handles are bolt-on objects; wheels are the kit's tyre
 * and rim parts sized from the tyre designation.
 *
 *     BODY=sedan|hatch|wagon|pickup OUT=car.glb npm run -s modelling -- session body.mjs --out-dir <dir>
 *
 * Axes: Y up, +Z towards the nose, +X to the car's left. Units: metres.
 * Dimensions: generic cars of each type (sedan about 4.70 x 1.83 x 1.46 m, wheelbase 2.80 m, 215/55R17 tyres).
 */

// --- body types: a side profile, a plan, windows and fittings per body -----------------------------------------
const tyreD = t => { const m = /^(\d+)\/(\d+)R(\d+)$/.exec(t); return (+m[3] * 25.4 + 2 * (+m[2] / 100) * +m[1]) / 1000 }
const BODIES = {
    sedan: {
        L: 4.70, tyre: '215/55R17', axleF: 0.92, wb: 2.80, track: 1.58, paint: '#1d4f91',
        top: [[0, 0.70], [0.10, 0.76], [0.40, 0.80], [0.90, 0.855], [1.30, 0.915], [1.55, 1.10], [1.85, 1.33], [2.10, 1.43],
            [2.60, 1.46], [3.10, 1.43], [3.40, 1.30], [3.75, 1.07], [3.95, 1.03], [4.45, 1.03], [4.62, 0.99], [4.70, 0.92]],
        bot: [[0, 0.40], [0.25, 0.27], [0.60, 0.205], [1.0, 0.19], [3.8, 0.19], [4.25, 0.23], [4.70, 0.40]],
        belt: [[0, 0.80], [1.30, 0.93], [3.60, 1.00], [4.70, 1.00]],
        half: [[0, 0.80], [0.15, 0.86], [0.40, 0.895], [0.90, 0.915], [3.90, 0.915], [4.40, 0.90], [4.62, 0.87], [4.70, 0.84]],
        WS: [1.34, 2.06], SIDE: [1.40, 3.17], PILLARS: [[2.56, 2.66]], RS: [3.17, 3.74],
        rakeF: [0.16, 0.45, 0.30], rakeR: [0.08, 0.50, 0.40],
        doors: [1.37, 2.60, 3.30], sill: 0.31, bonnet: [0.10, 1.26], boot: [3.86, 4.60], handles: [2.42, 3.16], mirror: 1.60,
        head: [0.50, 0.625, 0.36, 0.095], tail: [0.50, 0.82, 0.38, 0.11], grille: [0.56, 0.14, 0.535, 3],
        bumper: [0.46, 0.48, 0.045, 'plastic-satin-black'], plate: [0.40, 0.64], exhaust: [-0.50, 0.42],
    },
    hatch: {
        L: 4.25, tyre: '205/55R16', axleF: 0.86, wb: 2.62, track: 1.52, paint: '#b3261e',
        top: [[0, 0.68], [0.10, 0.74], [0.35, 0.78], [0.85, 0.85], [1.18, 0.92], [1.45, 1.12], [1.75, 1.36], [2.00, 1.46],
            [3.30, 1.48], [3.70, 1.43], [3.95, 1.28], [4.12, 1.10], [4.22, 0.98], [4.25, 0.90]],
        bot: [[0, 0.40], [0.25, 0.27], [0.60, 0.205], [1.0, 0.19], [3.5, 0.19], [3.95, 0.24], [4.25, 0.40]],
        belt: [[0, 0.80], [1.18, 0.93], [3.60, 1.02], [4.25, 1.02]],
        half: [[0, 0.78], [0.15, 0.84], [0.40, 0.875], [0.90, 0.89], [3.60, 0.89], [4.05, 0.875], [4.20, 0.85], [4.25, 0.82]],
        WS: [1.22, 1.98], SIDE: [1.28, 3.62], PILLARS: [[2.40, 2.50]], RS: [3.70, 4.16],
        rakeF: [0.15, 0.45, 0.30], rakeR: [0.04, 0.50, 0.40],
        doors: [1.25, 2.45, 3.05], sill: 0.31, bonnet: [0.10, 1.14], boot: null, handles: [2.30, 2.96], mirror: 1.50,
        head: [0.50, 0.62, 0.34, 0.10], tail: [0.56, 0.80, 0.24, 0.16], grille: [0.50, 0.12, 0.53, 2],
        bumper: [0.46, 0.47, 0.045, 'plastic-satin-black'], plate: [0.40, 0.62], exhaust: [-0.45, 0.42],
    },
    wagon: {
        L: 4.80, tyre: '215/55R17', axleF: 0.92, wb: 2.80, track: 1.58, paint: '#2f5d4a',
        top: [[0, 0.70], [0.10, 0.76], [0.40, 0.80], [0.90, 0.855], [1.30, 0.915], [1.55, 1.10], [1.85, 1.33], [2.10, 1.43],
            [2.60, 1.46], [4.20, 1.44], [4.55, 1.36], [4.72, 1.12], [4.80, 0.95]],
        bot: [[0, 0.40], [0.25, 0.27], [0.60, 0.205], [1.0, 0.19], [3.9, 0.19], [4.35, 0.23], [4.80, 0.40]],
        belt: [[0, 0.80], [1.30, 0.93], [3.60, 1.00], [4.80, 1.00]],
        half: [[0, 0.80], [0.15, 0.86], [0.40, 0.895], [0.90, 0.915], [4.00, 0.915], [4.50, 0.90], [4.72, 0.87], [4.80, 0.84]],
        WS: [1.34, 2.06], SIDE: [1.40, 4.36], PILLARS: [[2.56, 2.66], [3.30, 3.38]], RS: [4.44, 4.76],
        rakeF: [0.16, 0.45, 0.30], rakeR: [0.03, 0.50, 0.40],
        doors: [1.37, 2.60, 3.30], sill: 0.31, bonnet: [0.10, 1.26], boot: null, handles: [2.42, 3.16], mirror: 1.60,
        head: [0.50, 0.625, 0.36, 0.095], tail: [0.62, 0.86, 0.20, 0.20], grille: [0.56, 0.14, 0.535, 3],
        bumper: [0.46, 0.48, 0.045, 'plastic-satin-black'], plate: [0.40, 0.66], exhaust: [-0.50, 0.42],
    },
    pickup: {
        L: 5.35, tyre: '265/70R17', axleF: 0.95, wb: 3.25, track: 1.70, paint: '#d9822b',
        top: [[0, 0.95], [0.10, 1.02], [0.40, 1.06], [1.25, 1.10], [1.45, 1.13], [1.70, 1.42], [1.95, 1.70], [2.15, 1.80],
            [2.80, 1.82], [2.90, 1.78], [2.96, 1.40], [3.02, 1.10], [5.20, 1.10], [5.30, 1.07], [5.35, 1.02]],
        bot: [[0, 0.55], [0.30, 0.42], [0.70, 0.36], [4.60, 0.36], [5.00, 0.40], [5.35, 0.55]],
        belt: [[0, 1.02], [1.45, 1.13], [5.35, 1.14]],
        half: [[0, 0.86], [0.15, 0.92], [0.40, 0.96], [0.90, 0.98], [5.00, 0.98], [5.35, 0.95]],
        WS: [1.48, 2.13], SIDE: [1.55, 2.82], PILLARS: [], RS: null,
        bed: {s0: 2.99, s1: 5.24, halfW: 0.86, floor: 0.74},
        rakeF: [0.05, 0.60, 0.45], rakeR: [0.0, 0.50, 0.40],
        doors: [1.50, 2.84], sill: 0.45, bonnet: [0.10, 1.40], boot: null, handles: [2.68], mirror: 1.75,
        head: [0.62, 0.86, 0.30, 0.14], tail: [0.89, 0.92, 0.08, 0.30], grille: [0.86, 0.30, 0.82, 5],
        bumper: [0.56, 0.60, 0.07, 'chrome'], plate: [0.56, 0.78], exhaust: [-0.60, 0.50],
    },
}
const B = BODIES[process.env.BODY ?? 'sedan']
const L = B.L, TYRE = B.tyre, D = tyreD(TYRE), R = D / 2
const AXLE_F = B.axleF, WB = B.wb, AXLE_R = AXLE_F + WB, TRACK = B.track
const ARCH_R = R + 0.045             // arch radius: 4.5 cm tyre gap
const PAINT = B.paint

// s = distance from the nose (0) to the tail (L); z = L/2 - s
const zOf = s => L / 2 - s

// monotone cubic (Fritsch-Carlson) through [s, v] keypoints: smooth, no overshoot
function curve(pts) {
    const n = pts.length, xs = pts.map(p => p[0]), ys = pts.map(p => p[1])
    const d = [], m = []
    for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]))
    m[0] = d[0]; m[n - 1] = d[n - 2]
    for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2
    for (let i = 0; i < n - 1; i++) {
        if (d[i] === 0) { m[i] = m[i + 1] = 0; continue }
        const a = m[i] / d[i], b = m[i + 1] / d[i], h = a * a + b * b
        if (h > 9) { const t = 3 / Math.sqrt(h); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i] }
    }
    return s => {
        if (s <= xs[0]) return ys[0]
        if (s >= xs[n - 1]) return ys[n - 1]
        let i = 0; while (s > xs[i + 1]) i++
        const h = xs[i + 1] - xs[i], t = (s - xs[i]) / h, t2 = t * t, t3 = t2 * t
        return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1]
    }
}

// side profile and plan
const yTop = curve(B.top), yBot = curve(B.bot), yBelt = curve(B.belt), halfW = curve(B.half)

// one half cross-section (x >= 0), bottom centre round to top centre; the same count at every station
const RR = 0.06, SR = 0.015, RC = 0.09  // rocker, shoulder (a crisp belt line) and roof-corner radii
const IDX = {}                          // index ranges of the half-section, for regions
function half(s) {
    const W = halfW(s), yb = yBot(s), yt = yTop(s), ysh = Math.min(yBelt(s), yt)
    const P = []
    const mark = k => { IDX[k] = P.length }
    // bottom (flat pan)
    mark('bottom'); for (const f of [0, 0.45, 0.8]) P.push([f * (W - RR), yb])
    // rocker: quarter round
    mark('rocker'); for (const a of [-67.5, -45, -22.5, 0]) { const r = a * Math.PI / 180; P.push([W - RR + RR * Math.cos(r), yb + RR + RR * Math.sin(r)]) }
    // side: slight bulge, tucked in at the bottom
    mark('side')
    const y0 = yb + RR, y1 = ysh - SR
    for (let i = 1; i <= 6; i++) {
        const t = i / 7, y = y0 + (y1 - y0) * t
        P.push([W + 0.012 * Math.sin(Math.PI * t) - 0.02 * (1 - t) ** 3, y])
    }
    // shoulder
    mark('shoulder'); for (const a of [0, 45, 90]) { const r = a * Math.PI / 180; P.push([W - SR + SR * Math.cos(r), ysh - SR + SR * Math.sin(r)]) }
    // upper: one cabin section everywhere (sill ledge, side glass, roof corner, roof crown). Its height h runs from
    // 0 (bonnet, boot) to the full greenhouse (roof) and the tumblehome grows with h, so the windscreen and the rear
    // screen come out convex and taper into the deck
    mark('upper')
    const x0 = W - SR, crown = 0.03
    const h = Math.max(0, yt - ysh)
    const g0 = [x0 - 0.03, ysh + 0.004]                               // sill ledge (window line)
    const Wr = g0[0] - Math.max(0.06, Math.min(0.20, 0.42 * h))      // roof half-width at this station
    const rc = Math.min(RC, 0.25 * h + 0.02)                          // roof-corner radius shrinks with h
    const gTop = [Wr + rc * 0.35, ysh + Math.max(0.012, h - rc)]    // top of the side glass
    P.push(g0)
    for (let i = 1; i <= 4; i++) { const t = i / 4; P.push([g0[0] + (gTop[0] - g0[0]) * t, g0[1] + (gTop[1] - g0[1]) * t]) }
    const cy = gTop[1]
    for (const a of [22, 45, 67, 85]) { const r = a * Math.PI / 180; P.push([Wr - rc * (1 - Math.cos(r)) + rc * 0.35 * (1 - a / 90), cy + rc * Math.sin(r) * (h > 0.02 ? 1 : 0.4) + 0.001 * a / 90]) }
    const yr = P[P.length - 1][1], xr = P[P.length - 1][0]
    for (let i = 1; i <= 4; i++) { const x = xr * (1 - i / 5); P.push([x, yr + crown * (1 - (x / xr) ** 2)]) }
    mark('top'); P.push([0, yr + crown])
    return P
}

// stations: denser at the ends; the ends are rounded by shrinking the first and last sections
function stations() {
    const S = []
    for (const [s, k] of [[0, 0.95], [0.008, 0.975], [0.025, 0.99], [0.05, 1]]) S.push([s, k])
    // window and pillar edges fall exactly on stations, so their outlines are straight
    const fixed = [...WS, ...SIDE, ...PILLARS.flat(), ...(RS ?? []), ...(B.bed ? [B.bed.s0, B.bed.s1] : [])]
    for (let s = 0.10; s < L - 0.10; s += 0.06) if (fixed.every(f => Math.abs(f - s) > 0.02)) S.push([s, 1])
    for (const f of fixed) S.push([f, 1])
    for (const [s, k] of [[L - 0.05, 1], [L - 0.025, 0.99], [L - 0.008, 0.975], [L, 0.95]]) S.push([s, k])
    return [...new Map(S.map(x => [x[0].toFixed(4), x])).values()].sort((a, b) => a[0] - b[0])
}

// the shell as OBJ text: closed loops per station, quads between, an n-gon cap at each end
function shellObj() {
    const S = stations(), V = [], F = []
    let n = 0
    for (const [s, k] of S) {
        const H = half(s)
        const loop = [...H, ...H.slice(1, -1).reverse().map(([x, y]) => [-x, y])]
        // shrink about the section's centre for the rounded ends
        const cy = loop.reduce((a, p) => a + p[1], 0) / loop.length
        const wf = Math.max(0, 1 - s / 0.55) ** 2, wr = Math.max(0, 1 - (L - s) / 0.45) ** 2
        for (const [x, y] of loop) {
            const yy = cy + (y - cy) * k
            V.push([x * k, yy, zOf(s) - wf * B.rakeF[0] * (yy - B.rakeF[1]) / B.rakeF[2] + wr * B.rakeR[0] * (yy - B.rakeR[1]) / B.rakeR[2]])
        }
        n = loop.length
    }
    for (let i = 0; i < S.length - 1; i++) for (let j = 0; j < n; j++) {
        const a = i * n + j, b = i * n + (j + 1) % n, c = (i + 1) * n + (j + 1) % n, d = (i + 1) * n + j
        F.push([a + 1, d + 1, c + 1, b + 1])
    }
    F.push(Array.from({length: n}, (_, j) => j + 1))                          // nose cap
    F.push(Array.from({length: n}, (_, j) => (S.length - 1) * n + n - j))    // tail cap
    return 'o body\n' + V.map(v => `v ${v.map(x => x.toFixed(5)).join(' ')}`).join('\n') + '\n' + F.map(f => 'f ' + f.join(' ')).join('\n') + '\n'
}

// the z of the raked end faces at height y (matches the rake in shellObj)
const noseZ = y => zOf(0) - B.rakeF[0] * (y - B.rakeF[1]) / B.rakeF[2]
const tailZ = y => zOf(L) + B.rakeR[0] * (y - B.rakeR[1]) / B.rakeR[2]

// a point on the body side (x > 0) at station s and height y: interpolate the half-section
function sideX(s, y) {
    const H = half(s)
    for (let i = IDX.rocker; i < IDX.upper; i++) {
        const [x0, y0] = H[i], [x1, y1] = H[i + 1]
        if ((y - y0) * (y - y1) <= 0 && y0 !== y1) return x0 + (x1 - x0) * (y - y0) / (y1 - y0)
    }
    return halfW(s)
}

// windows: windscreen, side glass, pillars between side windows (black), rear screen, as stations from the nose
const {WS, SIDE, PILLARS, RS} = B

// region of a face from its centre: which part of the half-section and which station it is nearest
// the z shift of the raked ends at station s and height y (as in shellObj)
const rakeShift = (s, y) => -(Math.max(0, 1 - s / 0.55) ** 2) * B.rakeF[0] * (y - B.rakeF[1]) / B.rakeF[2]
    + Math.max(0, 1 - (L - s) / 0.45) ** 2 * B.rakeR[0] * (y - B.rakeR[1]) / B.rakeR[2]

function regionOf(cx, cy, cz) {
    // undo the rake: z = zOf(s) + rakeShift(s, y), solved for s by fixed-point iteration
    let s = L / 2 - cz
    for (let i = 0; i < 4; i++) s = L / 2 - (cz - rakeShift(Math.min(L, Math.max(0, s)), cy))
    const x = Math.abs(cx)
    // wheel wells: on or inside the arch cylinder
    for (const a of [AXLE_F, AXLE_R]) {
        const dz = zOf(a) - cz, dy = R - cy
        if (Math.hypot(dz, dy) <= ARCH_R + 0.004 && x < 1.0) return 'well'
    }
    if (B.bed) {   // the bed's floor and inner walls: a black liner
        const b = B.bed
        if (s > b.s0 - 0.004 && s < b.s1 + 0.004 && x < b.halfW + 0.004 && cy > b.floor - 0.004 && cy < yTop(s) - 0.004) return 'liner'
    }
    if (s < 0.004 || s > L - 0.004) return 'paint'
    const H = half(Math.min(L, Math.max(0, s)))
    let best = 0, bd = 1e9
    for (let i = 0; i < H.length - 1; i++) {
        const mx = (H[i][0] + H[i + 1][0]) / 2, my = (H[i][1] + H[i + 1][1]) / 2, d = Math.hypot(mx - x, my - cy)
        if (d < bd) { bd = d; best = i }
    }
    // segments of the upper band: -1 sill step, 0-3 side glass, 4 drip rail, 5-8 roof corner, 9-12 crown
    const up = best - IDX.upper
    if (up < -1) return 'paint'
    const inS = r => s > r[0] && s < r[1]
    if (inS(SIDE)) {
        if (PILLARS.some(inS) && up >= -1 && up <= 4) return 'trim'
        if (up >= 0 && up <= 3) return 'glass'
        if (up === -1 || up === 4) return 'trim'                      // window surround
    }
    if ((inS(WS) || (RS && inS(RS))) && up >= 9) return 'glass'       // windscreen, rear screen between the pillars
}

export default async ({run, runAll, inspect, log}) => {
    const must = async cmd => { const r = await run(cmd); if (!r.ok) throw new Error(`${cmd.op} ${cmd.name ?? cmd.object ?? ''}: ${r.error}`); return r }
    await must({op: 'import', data: Buffer.from(shellObj()).toString('base64'), format: 'obj', name: 'body', weld: 1e-6})

    // wheel arches: a cylinder per wheel per side, from the body side to 0.33 m inboard
    for (const [k, a] of [['f', AXLE_F], ['r', AXLE_R]]) for (const side of [1, -1]) {
        await must({op: 'primitive', type: 'cylinder', name: `arch-${k}${side > 0 ? 'l' : 'r'}`, radius: ARCH_R, depth: 0.50, segments: 48, axis: 'x',
            position: [side * 0.86, R, zOf(a)]})
    }
    await must({op: 'boolean', object: 'body', with: 'arch-*'})
    if (B.bed) {   // pickup bed: one box cut from the deck
        const b = B.bed
        await must({op: 'primitive', type: 'cube', name: 'bed-cut', width: 2 * b.halfW, height: 1.2, depth: b.s1 - b.s0, position: [0, b.floor + 0.6, zOf((b.s0 + b.s1) / 2)]})
        await must({op: 'boolean', object: 'body', with: 'bed-cut'})
    }

    // panel lines: doors (both sides), bonnet and boot lid
    const G = {width: 0.005, depth: 0.004, fill: true, fillPreset: 'gap-black', project: true}
    let gi = 0
    const doorEdges = B.doors, sill = B.sill
    for (const side of [1, -1]) {
        const p = (s, y) => [side * (sideX(s, y) + 0.05), y, zOf(s)]
        for (const s of doorEdges) {
            const top = Math.min(yBelt(s), yTop(s)) - 0.015
            const pts = []; for (let i = 0; i <= 8; i++) { const y = sill + (top - sill) * i / 8; pts.push(p(s, y)) }
            await must({op: 'groove', object: 'body', name: `gap-${gi++}`, path: pts, normal: [side, 0, 0], ...G})
        }
        const last = doorEdges[doorEdges.length - 1]
        const pts = []; for (let s = doorEdges[0]; s < last - 1e-9; s += 0.1) pts.push(p(s, sill))
        pts.push(p(last, sill))
        await must({op: 'groove', object: 'body', name: `gap-${gi++}`, path: pts, normal: [side, 0, 0], ...G})
    }
    const deckLine = (s0, s1, xs) => {
        const pts = []
        for (let s = s0; s <= s1 + 1e-9; s += 0.08) pts.push([xs, yTop(s) + 0.08, zOf(s)])
        return pts
    }
    const dx = halfW(1.0) - 0.11
    const across = s => { const pts = []; for (let x = -dx; x <= dx + 1e-9; x += 0.1) pts.push([x, yTop(s) + 0.08, zOf(s)]); return pts }
    for (const lid of [B.bonnet, B.boot].filter(Boolean)) {
        for (const xs of [dx, -dx]) await must({op: 'groove', object: 'body', name: `gap-${gi++}`, path: deckLine(lid[0], lid[1], xs), normal: [0, 1, 0], ...G})
        await must({op: 'groove', object: 'body', name: `gap-${gi++}`, path: across(lid === B.bonnet ? lid[1] : lid[0]), normal: [0, 1, 0], ...G})
    }

    // regions: split the shell by face
    const info = (await run({op: 'inspect', object: 'body', detail: true, limit: 1000000})).data
    const obj = info.objects ? info.objects[0] : info
    const verts = obj.vertices ?? obj.detail?.vertices, faces = obj.faceVerts ?? obj.detail?.faceVerts
    if (!verts || !faces) throw new Error('inspect gave no detail: ' + Object.keys(obj).join(','))
    const groups = {glass: [], trim: [], well: [], liner: []}
    faces.forEach((f, i) => {
        const c = [0, 0, 0]; for (const v of f) for (let k = 0; k < 3; k++) c[k] += verts[v][k] / f.length
        const r = regionOf(...c)
        if (groups[r]) groups[r].push(i)
    })
    log('regions', Object.entries(groups).map(([k, v]) => `${k} ${v.length}`).join(', '), 'of', faces.length)
    // separate from the highest region down: each separate renumbers the rest, so re-inspect between
    for (const name of ['glass', 'trim', 'well', 'liner']) {
        const d = (await run({op: 'inspect', object: 'body', detail: true, limit: 1000000})).data
        const o = d.objects ? d.objects[0] : d
        const vs = o.vertices ?? o.detail?.vertices, fs = o.faceVerts ?? o.detail?.faceVerts
        const ids = []
        fs.forEach((f, i) => { const c = [0, 0, 0]; for (const v of f) for (let k = 0; k < 3; k++) c[k] += vs[v][k] / f.length; if (regionOf(...c) === name) ids.push(i) })
        if (ids.length) await must({op: 'separate', object: 'body', mode: 'faces', faces: ids, name})
    }
    await must({op: 'shade', objects: ['body', ...Object.keys(groups).filter(k => groups[k].length)], mode: 'byAngle', angle: 30})
    await must({op: 'material', object: 'body', preset: 'car-paint', color: PAINT})
    await must({op: 'material', object: 'glass', name: 'tinted-glass', color: '#0b1118', roughness: 0.04, metalness: 0.0})
    await must({op: 'material', object: 'trim', preset: 'plastic-gloss-black'})
    await must({op: 'material', object: 'well', preset: 'matte-black'})
    if (groups.liner.length) await must({op: 'material', object: 'liner', preset: 'rubber-matte'})

    // wheels: kit tyre and rim from the designation
    for (const [k, a] of [['f', AXLE_F], ['r', AXLE_R]]) for (const side of [1, -1]) {
        const id = `${k}${side > 0 ? 'l' : 'r'}`, rot = [0, 0, side > 0 ? -Math.PI / 2 : Math.PI / 2]
        const x = side * (TRACK / 2)
        await must({op: 'part', type: 'kit/vehicle/tyre', name: `tyre-${id}`, params: {size: TYRE, tread: 'smooth', lod: 2}, position: [x, R, zOf(a)], rotation: rot})
        await must({op: 'part', type: 'kit/vehicle/rim', name: `rim-${id}`, params: {size: TYRE, style: 'spoke', spokes: 5, lod: 2}, position: [x, R, zOf(a)], rotation: rot})
    }
    await must({op: 'material', object: 'tyre-*', preset: 'tyre'})
    await must({op: 'material', object: 'rim-*', preset: 'metal-satin'})

    // lamps: housing (chrome) with a lens in front; front lamps sit on the nose corners, tail lamps on the tail
    const lamp = async (name, s, x, y, w, h, lens, emissive) => {
        const dir = s < L / 2 ? 1 : -1, z = (dir > 0 ? noseZ(y) : tailZ(y)) - dir * 0.012
        await must({op: 'primitive', type: 'cube', name: `${name}-housing`, width: w, height: h, depth: 0.10, position: [x, y, z - dir * 0.045]})
        await must({op: 'bevel', object: `${name}-housing`, edges: Array.from({length: 12}, (_, i) => i), offset: Math.min(w, h) * 0.3, segments: 3})
        await must({op: 'primitive', type: 'cube', name: `${name}-lens`, width: w * 0.86, height: h * 0.72, depth: 0.03, position: [x, y, z + dir * 0.012]})
        await must({op: 'bevel', object: `${name}-lens`, edges: Array.from({length: 12}, (_, i) => i), offset: Math.min(w, h) * 0.2, segments: 3})
        await must({op: 'material', object: `${name}-housing`, preset: 'chrome'})
        await must({op: 'material', object: `${name}-lens`, name: name.startsWith('head') ? 'lens-head' : 'lens-tail', color: lens, roughness: 0.05, emissive, emissiveIntensity: 0.6})
    }
    for (const side of [1, -1]) {
        const [hx, hy, hw, hh] = B.head, [tx, ty, tw, th] = B.tail
        await lamp(`head-${side > 0 ? 'l' : 'r'}`, 0.02, side * hx, hy, hw, hh, '#f4f1e8', '#fff3d6')
        await lamp(`tail-${side > 0 ? 'l' : 'r'}`, L - 0.02, side * tx, ty, tw, th, '#b3121a', '#7a0008')
    }
    // grille: a dark recess panel with chrome bars, between the head lamps
    const [gw, gh, gy, gn] = B.grille
    await must({op: 'primitive', type: 'cube', name: 'grille', width: gw, height: gh, depth: 0.06, position: [0, gy, noseZ(gy) - 0.02]})
    await must({op: 'bevel', object: 'grille', edges: Array.from({length: 12}, (_, i) => i), offset: Math.min(0.03, gh * 0.2), segments: 3})
    await must({op: 'material', object: 'grille', preset: 'plastic-satin-black'})
    for (let i = 0; i < gn; i++) {
        const y = gy - gh / 2 + gh * (i + 1) / (gn + 1)
        await must({op: 'primitive', type: 'cylinder', name: `grille-bar-${i}`, radius: 0.007, depth: gw - 0.06, segments: 10, axis: 'x', position: [0, y, noseZ(y) + 0.012]})
    }
    await must({op: 'material', object: 'grille-bar-*', preset: 'chrome'})

    // bumpers: a rubbing strip swept round each end of the car, following the plan
    const bumper = async (name, y, ends) => {
        const pts = []
        for (const t of ends) {
            const [s, x] = t
            pts.push([x, y, zOf(s)])
        }
        await must({op: 'sweep', name, radius: B.bumper[2], steps: 10, path: pts})
        await must({op: 'material', object: name, preset: B.bumper[3]})
    }
    const frontPath = [], rearPath = []
    for (let i = 0; i <= 16; i++) {
        const w = halfW(0.4), t = -1 + 2 * i / 16, x = t * (w - 0.05)
        const e = Math.sqrt(Math.max(0, 1 - (Math.abs(x) / (w + 0.03)) ** 4))
        frontPath.push([0.40 - (0.40 + (zOf(0) - noseZ(B.bumper[0])) + 0.03) * e, x])
        const sr = L - 0.40 + (0.40 + (tailZ(B.bumper[1]) - zOf(L)) + 0.03) * e
        rearPath.push([sr, x])
    }
    await bumper('bumper-front', B.bumper[0], frontPath)
    await bumper('bumper-rear', B.bumper[1], rearPath)

    // number plates
    await must({op: 'primitive', type: 'cube', name: 'plate-front', width: 0.52, height: 0.11, depth: 0.012, position: [0, B.plate[0], noseZ(B.plate[0]) + B.bumper[2] - 0.012]})
    await must({op: 'primitive', type: 'cube', name: 'plate-rear', width: 0.52, height: 0.11, depth: 0.012, position: [0, B.plate[1], tailZ(B.plate[1]) - 0.004]})
    await must({op: 'material', object: 'plate-*', preset: 'print-white'})

    // mirrors and door handles
    for (const side of [1, -1]) {
        const id = side > 0 ? 'l' : 'r', s = B.mirror, y = yBelt(s) + 0.07, xs = side * sideX(s, yBelt(s) - 0.03)
        await must({op: 'primitive', type: 'cube', name: `mirror-arm-${id}`, width: 0.10, height: 0.025, depth: 0.06, position: [xs + side * 0.03, y - 0.04, zOf(s)]})
        await must({op: 'primitive', type: 'cube', name: `mirror-${id}`, width: 0.17, height: 0.10, depth: 0.07, position: [xs + side * 0.12, y, zOf(s)]})
        await must({op: 'bevel', object: `mirror-${id}`, edges: Array.from({length: 12}, (_, i) => i), offset: 0.028, segments: 3})
        await must({op: 'primitive', type: 'cube', name: `mirror-glass-${id}`, width: 0.14, height: 0.075, depth: 0.01, position: [xs + side * 0.12, y, zOf(s) - 0.036]})
        for (const [k, sd] of B.handles.map((h, i) => [i ? 'r' : 'f', h])) {
            const yh = yBelt(sd) - 0.10
            await must({op: 'primitive', type: 'cube', name: `handle-${k}${id}`, width: 0.02, height: 0.03, depth: 0.15, position: [side * (sideX(sd, yh) + 0.004), yh, zOf(sd)]})
            await must({op: 'bevel', object: `handle-${k}${id}`, edges: Array.from({length: 12}, (_, i) => i), offset: 0.008, segments: 2})
        }
    }
    await must({op: 'material', object: ['mirror-l', 'mirror-r'], preset: 'car-paint', color: PAINT})
    await must({op: 'material', object: 'mirror-arm-*', preset: 'plastic-satin-black'})
    await must({op: 'material', object: 'mirror-glass-*', preset: 'chrome'})
    await must({op: 'material', object: 'handle-*', preset: 'chrome'})

    // exhaust tip
    await must({op: 'primitive', type: 'cylinder', name: 'exhaust', radius: 0.035, depth: 0.12, segments: 20, axis: 'z', position: [B.exhaust[0], B.exhaust[1], zOf(L - 0.005)]})
    await must({op: 'material', object: 'exhaust', preset: 'chrome'})

    await must({op: 'shade', objects: ['head-*', 'tail-*', 'grille*', 'bumper-*', 'mirror-*', 'handle-*', 'exhaust'], mode: 'byAngle', angle: 35})
    const v = await run({op: 'validate', object: 'body', spec: {bbox: {size: [2 * halfW(1.5) + 0.03, null, L]}}})
    log('validate', JSON.stringify(v.data?.summary ?? v.data ?? v.error).slice(0, 300))
    // delivery: one object per look, so the GLB draws once per material; the wheels stay apart so they can turn
    if (process.env.MERGE !== '0') {
        const parts = (await run({op: 'inspect'})).data.names.filter(n => n !== 'body' && !/^(tyre|rim)-/.test(n))
        await must({op: 'join', object: ['body', ...parts]})
        const wheels = ['fl', 'fr', 'rl', 'rr']
        for (const w of wheels) await must({op: 'join', object: [`rim-${w}`, `tyre-${w}`]})
    }
    const out = process.env.OUT ?? 'car.glb'
    await must({op: 'export', format: 'glb', path: out, viewerConfig: false, uuids: false})
    log('exported', out)
}
