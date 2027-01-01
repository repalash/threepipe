/**
 * longbow: an English longbow with its arrow (gameplay-set.spec.md 2.5), after the Mary Rose bows (Mary Rose Trust:
 * 1.839 to 2.113 m, average 1.98 m (Wikipedia); a D section about 35 mm wide and 33 mm deep at the centre; draw lengths
 * 712 to 762 mm) and arrows (667 to 880 mm; poplar; goose feathers). Variants: `drawn` (at 0.76 m), `arrow` (the arrow
 * alone).
 *
 * The stave is one yew stave of two woods: the pale sapwood on the back (5 mm at the handle, chosen) and the orange
 * heartwood belly, two lofts of computed sections that share the interface (one stave, two parts touching). The
 * section is constant through the handle (±0.10 m) and tapers to 22 mm wide near the tips and 13 mm at the nocks
 * (chosen). Horn nocks cap both tips; the string (Ø 3 mm, linen) loops into their grooves; its middle is served (LOD 0).
 *
 * The bend is computed, not drawn: each limb bends with curvature = moment / stiffness, the moment the string's pull
 * times the distance to the string's line, the stiffness the section's (width x depth³); braced, the pull is solved
 * for a 150 mm brace height (fistmele, chosen); drawn, for the string's length staying what it is braced.
 *
 * Held item (meta.origin 'grip'): the grip socket in the handle's middle, +y up the bow, +z towards the target;
 * `nock` on the string, `rest` lying on its side. The arrow variant's origin is its nock (where the string sits).
 */
import {MM} from '../lib.mjs'
import {Mesh, put, loft, loftClosed, rest, verts, smooth01, offset} from '../gameplay-kit/kit.mjs'

export const meta = {id: 'longbow', label: 'English longbow with arrow', origin: 'grip', colors: {'wood-raw': '#a5532a', 'wood-end': '#d9c29a', ivory: '#4a3b2c', rope: '#cfc3a0', 'fabric-b': '#e9e4d8'},
    variants: {drawn: {params: {drawn: true}}, arrow: {params: {only: 'arrow'}, origin: 'ground'}}}

const L = 0.99, W0 = 0.035, D0 = 0.033, SAP0 = 5 * MM, BRACE = 0.150, DRAW = 0.760, YN = 0.050 // half the stave, the centre's section, the sapwood
const width = s => s <= 0.10 ? W0 : s <= 0.94 ? W0 + (0.022 - W0) * (s - 0.10) / 0.84 : 0.022 + (0.013 - 0.022) * (s - 0.94) / (L - 0.94)
const depth = s => s <= 0.10 ? D0 : s <= 0.94 ? D0 + (0.020 - D0) * (s - 0.10) / 0.84 : 0.020 + (0.013 - 0.020) * (s - 0.94) / (L - 0.94)
const EI = s => (width(s) / W0) * (depth(s) / D0) ** 3 // the stiffness relative to the centre's (width x depth³)

/** one limb's centre line for a pull c, the string's line given by fn(point) = signed distance (back side positive) */
function limb(c, arm) {
    const ds = 0.002, out = [{s: 0, y: 0, z: 0, th: 0}]
    let y = 0, z = 0, th = 0
    for (let s = 0; s < L - 1e-9; s += ds) {
        const k = c * Math.max(0, arm(y, z)) / EI(s)
        th += k * ds; y += Math.cos(th) * ds; z -= Math.sin(th) * ds
        out.push({s: s + ds, y, z, th})
    }
    return out
}
/** the nock's groove (8 mm from its end, 15 mm past the wood) on the limb's tangent, and the string's point on its loop */
const NOCK_OUT = 0.015, NOCK_IN = 0.025, GROOVE = 0.008, LOOP_R = 1.5 * MM
const nockR = u => { // the nock's radius along its axis, u from -NOCK_IN (over the wood) to +NOCK_OUT (its end)
    const r0 = Math.max(width(L - NOCK_IN), depth(L - NOCK_IN)) / 2 + 1.8 * MM, r1 = 4.2 * MM
    return u <= 0 ? r0 + (r0 * 0.85 - r0) * (u + NOCK_IN) / NOCK_IN : r0 * 0.85 + (r1 - r0 * 0.85) * u / NOCK_OUT
}
function stringPoint(tip) {
    const t = [Math.cos(tip.th), -Math.sin(tip.th)], n = [Math.sin(tip.th), Math.cos(tip.th)], u = NOCK_OUT - GROOVE
    const c = [tip.y + t[0] * u, tip.z + t[1] * u], R = nockR(u) // the loop's centre circle at the groove's bottom
    return [c[0] - n[0] * R, c[1] - n[1] * R]
}
/** braced: the pull for the brace height; the string straight between the two loops */
function braced() {
    let lo = 0, hi = 50, sh
    const zWant = -D0 / 2 - BRACE
    for (let it = 0; it < 60; it++) {
        const c = (lo + hi) / 2
        let zs = zWant, pts
        for (let k = 0; k < 30; k++) { pts = limb(c, (y, z) => z - zs); zs = stringPoint(pts.at(-1))[1] }
        sh = {c, pts, zs}
        if (zs > zWant) lo = c; else hi = c
    }
    const g = stringPoint(sh.pts.at(-1))
    return {...sh, len: 2 * g[0], g}
}
/** drawn: the nocking point at (YN, back - DRAW); the pull for the string's braced length */
function drawn(len0) {
    const N = [YN, D0 / 2 - DRAW]
    const side = (c, sgn) => { // sgn +1: the upper limb; -1: the lower (mirrored: y -> -y)
        const n = [sgn * N[0], N[1]]
        let g = [L, N[1]], pts
        for (let k = 0; k < 30; k++) {
            const d = [g[0] - n[0], g[1] - n[1]], l = Math.hypot(...d)
            pts = limb(c, (y, z) => ((y - n[0]) * d[1] - (z - n[1]) * d[0]) / l * -1)
            const gn = stringPoint(pts.at(-1)); g = [(g[0] + gn[0]) / 2, (g[1] + gn[1]) / 2] // (relaxed: the string's line moves as the limb bends)
        }
        for (let k = 0; k < 10; k++) {
            const d = [g[0] - n[0], g[1] - n[1]], l = Math.hypot(...d)
            pts = limb(c, (y, z) => ((y - n[0]) * d[1] - (z - n[1]) * d[0]) / l * -1)
            g = stringPoint(pts.at(-1))
        }
        return {pts, g, run: Math.hypot(g[0] - n[0], g[1] - n[1])}
    }
    // bracket the pull from straight limbs upward (the string's length falls as the limbs bend), then bisect
    let lo = 0, hi = 0, best
    for (let c = 0.02; c < 20; c += 0.02) { const len = side(c, 1).run + side(c, -1).run; if (len < len0) { hi = c; lo = c - 0.02; break } }
    for (let it = 0; it < 50; it++) {
        const c = (lo + hi) / 2, up = side(c, 1), dn = side(c, -1), len = up.run + dn.run
        best = {c, up, dn, len}
        if (len > len0) lo = c; else hi = c
    }
    return {...best, N}
}

/** the arrow in its own frame (x, y across it, u from its nock end along it), placed by `at(x, y, u)`; the cock
 *  feather towards +x */
function arrow(b, lod, at, pre = 'arrow/', alone = false) {
    const LA = 0.80, RS = 5.5 * MM, n = [16, 10, alone ? 4 : 6][lod]
    const ring = (u, r, sq = 0) => Array.from({length: n}, (_, j) => { const a = 2 * Math.PI * j / n, k = sq ? 1 / Math.max(Math.abs(Math.cos(a - Math.PI / 4)), Math.abs(Math.sin(a - Math.PI / 4))) * Math.SQRT1_2 : 1; return at(r * k * Math.cos(a), r * k * Math.sin(a), u) })
    // the shaft (poplar, Ø 11), tapering a little to the head (chosen); its end inside the head's socket
    put(b, `${pre}shaft`, 'wood-end', loft([ring(0, RS), ring(0.40, RS), ring(LA - 0.055, 4.8 * MM)]), {smooth: 40})
    // the self nock: a slot 3.5 mm wide, 6 mm deep for the string (LOD 0, 1)
    // the self nock: a slot 3.5 mm wide, 9 mm deep (chosen) for the string (the drawn string leaves it at an angle)
    if (!(alone && lod === 2)) {
        const P = [[-1.75, -8], [1.75, -8], [1.75, 8], [-1.75, 8]].map(([x, y]) => [x * MM, y * MM])
        put(b, `${pre}slot`, null, loft([-0.002, 0.009].map(u => P.map(([x, y]) => at(x, y, u))))) // narrow across (x), open up and down for the string
        b.cut(`${pre}shaft`, [`${pre}slot`])
    }
    // the fletchings: three goose feathers 0.18 m long at 120°, cut low (12 mm at their back, 4 mm at their front)
    const fins = [], T = (lod === 2 ? 0.5 : 0.3) * MM
    const prof = [[0.030, 0], [0.036, 12], [0.12, 9], [0.21, 4], [0.215, 0]].map(([u, h]) => [u, h * MM])
    for (let k = 0; k < 3; k++) {
        const a = 2 * Math.PI * k / 3, e = [Math.cos(a), Math.sin(a)], tn = [-e[1], e[0]]
        const fin = loft([-T, T].map(t => prof.map(([u, h]) => at(e[0] * (RS - 0.3 * MM + h) + tn[0] * t, e[1] * (RS - 0.3 * MM + h) + tn[1] * t, u))))
        const nm = `${pre}fletching-${k}`
        put(b, nm, 'fabric-b', fin, {smooth: 20}); fins.push(nm)
        b.allowOverlap(nm, `${pre}shaft`, 'glued to the shaft (its root 0.3 mm into it) and bound')
    }
    // the bindings at the fletchings' ends (LOD 0): thread wound 5 mm wide
    if (alone && lod > 0) b.dropSlot('rope', 'the 5 mm bindings are under a pixel at 6 m')
    if (lod === 0) for (const [k, u] of [[0, 0.026], [1, 0.214]]) {
        put(b, `${pre}binding-${k}`, 'rope', loftClosed([ring(u, RS + 0.4 * MM), ring(u + 0.005, RS + 0.4 * MM), ring(u + 0.005, RS - 0.2 * MM), ring(u, RS - 0.2 * MM)]), {smooth: 40})
        b.allowOverlap(`${pre}binding-${k}`, `${pre}shaft`, 'wound round the shaft'); for (const f of fins) b.allowOverlap(`${pre}binding-${k}`, f, 'binding the feather\'s end')
    }
    // the head: a bodkin, a round socket over the shaft's end and a square point (60 mm, chosen)
    const head = loft([ring(LA - 0.060, 5.6 * MM), ring(LA - 0.035, 5.6 * MM), ring(LA - 0.030, 4.6 * MM, 1), ring(LA - 0.012, 2.2 * MM, 1), [at(0, 0, LA)]])
    put(b, `${pre}head`, 'iron', head, {smooth: 20})
    b.allowOverlap(`${pre}head`, `${pre}shaft`, 'its socket over the shaft\'s tapered end')
    return {fins, LA, RS}
}

export function build(b) {
    const lod = b.lod
    if (b.params.only === 'arrow') {
        // the arrow alone, lying on its two hen feathers (the cock feather up), centred on the ground; its grip where the
        // fingers hold it to nock it, 25 mm ahead of its end
        const T = (lod === 2 ? 0.5 : 0.3) * MM, H = 0.5 * (5.5 * MM - 0.3 * MM + 12 * MM) + 0.866 * T
        const {fins} = arrow(b, lod, (x, y, u) => [y, x + H, u - 0.4], 'arrow/', true)
        b.socket('grip', 'arrow/shaft', [0, H, 0.025 - 0.4])
        b.landmark('arrow 0.80 m (its end)', 'arrow/shaft', 'min', 'z', -0.4, 0.5 * MM)
        b.landmark('arrow 0.80 m (to the point)', 'arrow/head', 'max', 'z', 0.4, 0.5 * MM)
        fletchCheck(b, fins, null, {nk: [0, H, -0.4], w: [0, 0, 1]})
        b.budget([1600, 600, 250][lod])
        return b
    }
    const br = braced(), dr = b.params.drawn ? drawn(br.len) : null
    const shape = dr ? [dr.up.pts, dr.dn.pts.map(p => ({...p, y: -p.y}))] : [br.pts, br.pts.map(p => ({...p, y: -p.y}))]
    // the stave's rings: the lower limb from its tip to the centre, the upper from the centre to its tip
    const nS = [40, 18, 8][lod], at = (pts, s) => { const i = Math.min(pts.length - 2, Math.floor(s / 0.002)), f = (s - pts[i].s) / 0.002, p = pts[i], q = pts[i + 1]; return {s, y: p.y + (q.y - p.y) * f, z: p.z + (q.z - p.z) * f, th: p.th + (q.th - p.th) * f} }
    const sAt = Array.from({length: nS + 1}, (_, i) => { const u = i / nS; return L * (1 - (1 - u) ** 1.0) }).map((s, i) => i === 0 ? 0 : s)
    if (lod < 2) sAt.push(0.10, 0.94)
    sAt.sort((a, c) => a - c)
    const sU = sAt.filter((s, i) => i === 0 || s - sAt[i - 1] > 1e-6)
    const nBack = [6, 4, 2][lod], nBelly = [12, 8, 6][lod] // (even: the belly's deepest point is a vertex)
    const secs = s => { // [x, v] round the back part and the belly part; v from the centre line towards the back
        const w = width(s), d = depth(s), sap = SAP0 * d / D0, v0 = d / 2 - sap, rr = Math.min(2 * MM, 0.25 * w)
        const back = [[w / 2, v0], [w / 2, d / 2 - rr]]
        for (let j = 1; j <= nBack; j++) { const a = Math.PI / 2 * j / (nBack + 1); back.push([w / 2 - rr + rr * Math.cos(a), d / 2 - rr + rr * Math.sin(a)]) }
        back.push([w / 2 - rr, d / 2], [0, d / 2], [-w / 2 + rr, d / 2]) // (the back's centre is a vertex)
        for (let j = nBack; j >= 1; j--) { const a = Math.PI / 2 * j / (nBack + 1); back.push([-w / 2 + rr - rr * Math.cos(a), d / 2 - rr + rr * Math.sin(a)]) }
        back.push([-w / 2, d / 2 - rr], [-w / 2, v0])
        const belly = [[-w / 2, v0]]
        for (let j = 1; j < nBelly; j++) { const a = Math.PI * j / nBelly; belly.push([-w / 2 * Math.cos(a), v0 - (d - sap) * Math.sin(a)]) }
        belly.push([w / 2, v0])
        return {back, belly}
    }
    // (on the lower limb, mirrored in y, the normal mirrors too)
    const place = (p, [x, v]) => { const n = [(p.y < 0 ? -1 : 1) * Math.sin(p.th), Math.cos(p.th)]; return [x, p.y + n[0] * v, p.z + n[1] * v] }
    const stave = which => {
        const rings = []
        for (const s of [...sU].reverse()) rings.push(secs(s)[which].map(q => place(at(shape[1], s), q)))
        for (const s of sU.slice(1)) rings.push(secs(s)[which].map(q => place(at(shape[0], s), q)))
        return loft(rings)
    }
    put(b, 'back', 'wood-end', stave('back'), {smooth: 35})
    put(b, 'belly', 'wood-raw', stave('belly'), {smooth: 35})
    b.touches('back', 'belly', 'one stave: the sapwood on the heartwood')
    // the nocks: horn, round, over the last 25 mm of each tip and 15 mm past it; the string's groove 8 mm from the end
    const nN = [16, 10, 6][lod]
    // the tips in each limb's own (unmirrored) frame; the lower one is mirrored in y where it is placed
    const tips = (dr ? [dr.up.pts, dr.dn.pts] : [br.pts, br.pts]).map(pts => pts.at(-1))
    const loops = []
    tips.forEach((tip, k) => {
        const t = [0, Math.cos(tip.th), -Math.sin(tip.th)], n = [0, Math.sin(tip.th), Math.cos(tip.th)], sgn = k === 0 ? 1 : -1
        const P = u => [0, tip.y * sgn ** 0 + t[1] * u, tip.z + t[2] * u]
        // the lower tip's frame is mirrored in y
        const W = (u, x, v) => { const p = [x, tip.y + t[1] * u + n[1] * v, tip.z + t[2] * u + n[2] * v]; return k === 1 ? [p[0], -p[1], p[2]] : p }
        void P
        const us = [-NOCK_IN, -NOCK_IN + 0.004, -0.01, 0, 0.004, NOCK_OUT - GROOVE - 0.003, NOCK_OUT - GROOVE + 0.003, NOCK_OUT - 0.002, NOCK_OUT]
        const prof = us.map(u => [u, u >= NOCK_OUT - 0.0005 ? 0 : u === NOCK_OUT - 0.002 ? nockR(u) * 0.75 : u === -NOCK_IN ? nockR(u) - 1 * MM : nockR(u)])
        const nock = loft(prof.map(([u, r]) => r === 0 ? [W(u, 0, 0)] : Array.from({length: nN}, (_, j) => { const a = 2 * Math.PI * j / nN; return W(u, r * Math.cos(a), r * Math.sin(a)) })))
        const nm = k === 0 ? 'nock-top' : 'nock-bottom'
        put(b, nm, 'ivory', nock, {smooth: 40})
        // its bore: the limb's tip set into it (cut with copies of the stave)
        for (const p of ['back', 'belly']) {
            if (lod === 2) { b.allowOverlap(nm, p, 'the tip inside the horn (not bored at LOD 2: the nock is 3 px at 18 m)'); continue }
            // the bore: the tip's own sections grown 0.05 mm (a copy of the stave as the cutter leaves slivers on the shared
            // faces: the known boolean bug), run on 1 mm past the tip
            const pts = k === 0 ? shape[0] : shape[1], s0 = Math.max(...sU.filter(x => x <= L - NOCK_IN - 0.003)), ss = [s0, ...sU.filter(x => x > s0), L + 0.001] // (on the stave's own rings: between them it is straight)
            const ring = x => { const p2 = x > L ? (() => { const q = at(pts, L); return {...q, y: q.y + (k === 0 ? 1 : -1) * Math.cos(q.th) * (x - L), z: q.z - Math.sin(q.th) * (x - L)} })() : at(pts, x); return offset(secs(Math.min(x, L))[p], 0.05 * MM).map(q => place(p2, q)) }
            put(b, `${nm}-bore-${p}`, null, loft(ss.map(ring))); b.cut(nm, [`${nm}-bore-${p}`]); b.touches(nm, p, 'the tip set into the horn')
        }
        // the string's loop round the groove: a ring of the string (Ø 3) whose inner half sits in the groove
        const ug = NOCK_OUT - GROOVE, Rl = nockR(ug), nL = [16, 10, 6][lod], nT = [6, 6, 4][lod], lr = []
        for (let i = 0; i < nL; i++) { const a = 2 * Math.PI * i / nL; lr.push(Array.from({length: nT}, (_, j) => { const b2 = 2 * Math.PI * j / nT; const rr = Rl + LOOP_R * Math.cos(b2); return W(ug + LOOP_R * Math.sin(b2), rr * Math.cos(a), rr * Math.sin(a)) })) }
        const lm = loftClosed(lr)
        put(b, `loop-${k}`, null, lm)
        put(b, `groove-${k}`, null, lm)
        b.cut(nm, [`groove-${k}`])
        loops.push(`loop-${k}`)
    })
    // the string: straight between the loops braced, two runs to the nocking point drawn; its loops; its serving
    const G = [stringPoint(tips[0]), stringPoint(tips[1])].map((g, k) => k === 1 ? [-g[0], g[1]] : g)
    const nSt = [8, 6, 4][lod]
    const tube = (a, c, r, name) => { const d = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], l = Math.hypot(...d), u = d.map(x => x / l), e1 = Math.abs(u[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]; let p = [u[1] * e1[2] - u[2] * e1[1], u[2] * e1[0] - u[0] * e1[2], u[0] * e1[1] - u[1] * e1[0]]; const pl = Math.hypot(...p); p = p.map(x => x / pl); const q = [u[1] * p[2] - u[2] * p[1], u[2] * p[0] - u[0] * p[2], u[0] * p[1] - u[1] * p[0]]; return put(b, name, null, loft([a, c].map(o => Array.from({length: nSt}, (_, j) => { const t = 2 * Math.PI * j / nSt; return o.map((v, i) => v + r * (Math.cos(t) * p[i] + Math.sin(t) * q[i])) })))) }
    const N3 = dr ? [0, dr.N[0], dr.N[1]] : [0, YN, br.zs]
    if (dr) { tube([0, G[0][0], G[0][1]], N3, LOOP_R, 'run-0'); tube(N3, [0, G[1][0], G[1][1]], LOOP_R, 'run-1') } else tube([0, G[0][0], G[0][1]], [0, G[1][0], G[1][1]], LOOP_R, 'run-0')
    // the string's way down each nock's belly side: a channel the run lies in (cut with copies of the runs)
    for (const nm of ['nock-top', 'nock-bottom']) for (const r of dr ? ['run-0', 'run-1'] : ['run-0']) { b.run({op: 'duplicate', object: r, name: `${nm}-ch-${r}`}); b.cut(nm, [`${nm}-ch-${r}`]) }
    b.run({op: 'boolean', object: 'run-0', with: [...(dr ? ['run-1'] : []), ...loops], operation: 'UNION'})
    b.run({op: 'rename', object: 'run-0', name: 'string'}); b.add('string', 'rope'); b.smooth.set('string', 40)
    b.touches('string', 'nock-top', 'its loop in the groove'); b.touches('string', 'nock-bottom', 'its loop in the groove')
    for (const p of ['back', 'belly']) b.touches('string', p, 'the string runs clear of the stave (real intersection checked)')
    b.allowOverlap('string', 'nock-top', 'boxes only'); b.allowOverlap('string', 'nock-bottom', 'boxes only')
    if (lod === 0) { // the serving: thread wound over the string's middle, 150 mm round the nocking point
        if (!dr) tube([0, YN - 0.075, br.zs], [0, YN + 0.075, br.zs], 2.2 * MM, 'serving-t')
        else { const a = N3, c = [0, G[0][0], G[0][1]], l = Math.hypot(c[1] - a[1], c[2] - a[2]), e = [0, a[1] + (c[1] - a[1]) * 0.075 / l, a[2] + (c[2] - a[2]) * 0.075 / l]; tube(a, e, 2.2 * MM, 'serving-t') }
        b.run({op: 'rename', object: 'serving-t', name: 'serving'}); b.add('serving', 'rope'); b.smooth.set('serving', 40)
        b.allowOverlap('serving', 'string', 'wound over the string')
    }
    // the arrow, nocked: its nock's slot on the string at the nocking point, resting on the knuckle beside the handle
    {
        const nk = N3, beside = [0.030, YN, D0 / 2], d = beside.map((v, i) => v - nk[i]), l = Math.hypot(...d), w = d.map(v => v / l)
        const up = [0, 1, 0], xx = [up[1] * w[2] - up[2] * w[1], up[2] * w[0] - up[0] * w[2], up[0] * w[1] - up[1] * w[0]], xl = Math.hypot(...xx), xa = xx.map(v => v / xl), ya = [w[1] * xa[2] - w[2] * xa[1], w[2] * xa[0] - w[0] * xa[2], w[0] * xa[1] - w[1] * xa[0]]
        // the arrow's frame: its x across (the cock feather's side, away from the bow: +x), y up, u along it from its nock
        const atA = (x, y, u) => [0, 1, 2].map(i => nk[i] + w[i] * (u - 0.0045) + xa[i] * x + ya[i] * y)
        const {fins} = arrow(b, lod, atA, 'arrow/')
        for (const p of ['arrow/shaft', 'arrow/head', ...fins]) { b.touches(p, 'back', 'beside the handle, clear of it'); b.touches(p, 'belly', 'beside the handle, clear of it') }
        for (const p of ['arrow/head', ...fins]) b.touches(p, 'string', 'clear of the string')
        b.touches('arrow/shaft', 'string', 'nocked: the string in its slot')
        if (lod === 0) for (const k of [0, 1]) { b.allowOverlap(`arrow/binding-${k}`, 'string', 'boxes only'); b.allowOverlap(`arrow/binding-${k}`, 'serving', 'boxes only'); b.touches(`arrow/binding-${k}`, 'back', 'clear of the stave'); b.touches(`arrow/binding-${k}`, 'belly', 'clear of the stave') }
        for (const p of ['arrow/shaft', 'arrow/head', ...fins]) if (lod === 0) b.allowOverlap(p, 'serving', 'boxes only')
        b.socket('nock', 'string', N3)
        fletchCheck(b, fins, null, {nk, w})
    }
    b.socket('grip', 'belly', [0, 0, 0])
    rest(b, [-W0 / 2, 0, 0], [1, 0, 0], [0, 1, 0])
    // checks
    // the stave's length: its centre line from the geometry, the midpoints of each ring's back centre (on the back
    // part) and deepest belly point (on the belly part), chained tip to tip
    b.verify('the stave 1.98 m long (its centre line, tip to tip)', [{op: 'inspect', object: 'back', detail: true, limit: 1000000}, {op: 'inspect', object: 'belly', detail: true, limit: 1000000}], r => {
        const pick = V => V.filter(v => Math.abs(v[0]) < 0.006 * MM).sort((a, c) => a[1] - c[1])
        const T = pick(r[0]?.data?.vertices ?? []), B = pick(r[1]?.data?.vertices ?? [])
        if (T.length !== B.length) return {got: `${T.length} back and ${B.length} belly centre points`, want: 'one each a ring', ok: false}
        const C = T.map((t, i) => t.map((v, k) => (v + B[i][k]) / 2))
        let len = 0; for (let i = 1; i < C.length; i++) len += Math.hypot(...C[i].map((v, k) => v - C[i - 1][k]))
        return {got: `${(len / MM).toFixed(1)} mm`, want: '1980 ±2', ok: Math.abs(len - 2 * L) <= 2 * MM}
    })
    if (!dr) {
        b.verify('brace height 150 mm (the string from the handle\'s belly)', [{op: 'inspect', object: 'belly', detail: true, limit: 1000000}], r => {
            const V = r[0]?.data?.vertices ?? [], mid = V.filter(v => Math.abs(v[1]) < 0.005), zb = Math.min(...mid.map(v => v[2]))
            const h = zb - br.zs
            return {got: `${(h / MM).toFixed(1)} mm (the string's centre at z ${(br.zs / MM).toFixed(1)})`, want: '150.0 ±2', ok: Math.abs(h - BRACE) <= 2 * MM}
        })
        let chord = Math.hypot(2 * br.pts.at(-1).y, 0)
        b.verify(`braced: nock to nock ${(chord / MM).toFixed(0)} mm (reported)`, [], () => ({got: `${(chord / MM).toFixed(1)} mm`, want: 'reported', ok: true}))
    } else {
        b.verify('drawn: the string\'s length as braced', [], () => ({got: `${(dr.len / MM).toFixed(2)} mm drawn, ${(br.len / MM).toFixed(2)} braced`, want: '±1 mm', ok: Math.abs(dr.len - br.len) <= 1 * MM}))
        b.verify('drawn: the nocking point 760 mm from the back of the handle', [{op: 'inspect', object: 'back', detail: true, limit: 1000000}, {op: 'inspect', object: 'string', detail: true, limit: 1000000}], r => {
            const V = r[0]?.data?.vertices ?? [], S = r[1]?.data?.vertices ?? []
            const zb = Math.max(...V.filter(v => Math.abs(v[1]) < 0.005).map(v => v[2])), zs = Math.min(...S.map(v => v[2])) + LOOP_R
            return {got: `${((zb - zs) / MM).toFixed(1)} mm`, want: '760 ±5', ok: Math.abs(zb - zs - DRAW) <= 5 * MM}
        })
    }
    b.sectionWidth('D section 35 mm wide at the centre', 'belly', 0, 'x', W0, 0.5 * MM)
    verts(b, 'D section 33 mm deep at the centre', 'back', V => {
        const top = Math.max(...V.filter(v => Math.abs(v[1]) < 0.005).map(v => v[2]))
        return {got: `back at z ${(top / MM).toFixed(2)}`, want: `${(D0 / 2 / MM).toFixed(2)} ±0.5 (the belly's deepest below)`, ok: Math.abs(top - D0 / 2) <= 0.5 * MM}
    })
    verts(b, 'D section 33 mm deep at the centre (the belly)', 'belly', V => {
        const bot = Math.min(...V.filter(v => Math.abs(v[1]) < 0.005).map(v => v[2]))
        return {got: `belly at z ${(bot / MM).toFixed(2)}`, want: `${(-D0 / 2 / MM).toFixed(2)} ±0.5`, ok: Math.abs(bot + D0 / 2) <= 0.5 * MM}
    })
    b.budget([9000, 4200, 1500][lod])
    return b
}

/** the fletchings at 120° (±1°) about the shaft, from their vertices */
function fletchCheck(b, fins, axisXY, frame) {
    b.verify('fletchings at 120° (±1°)', fins.map(f => ({op: 'inspect', object: f, detail: true, limit: 100000})), r => {
        const ang = r.map(x => {
            const V = x?.data?.vertices ?? [], c = [0, 1, 2].map(i => V.reduce((s, v) => s + v[i], 0) / V.length)
            if (!frame) return Math.atan2(c[1], c[0]) * 180 / Math.PI
            const {nk, w} = frame, d = c.map((v, i) => v - nk[i]), t = d[0] * w[0] + d[1] * w[1] + d[2] * w[2], p = d.map((v, i) => v - t * w[i])
            const xa = [w[2], 0, -w[0]].map(v => v / Math.hypot(w[2], w[0])), ya = [w[1] * xa[2] - w[2] * xa[1], w[2] * xa[0] - w[0] * xa[2], w[0] * xa[1] - w[1] * xa[0]]
            return Math.atan2(p[0] * ya[0] + p[1] * ya[1] + p[2] * ya[2], p[0] * xa[0] + p[1] * xa[1] + p[2] * xa[2]) * 180 / Math.PI
        })
        ang.sort((a, c) => a - c) // (either way round)
        const gaps = ang.map((a, i) => { let g = ang[(i + 1) % 3] - a; while (g < 0) g += 360; while (g >= 360) g -= 360; return g })
        return {got: gaps.map(g => g.toFixed(2) + '°').join(', '), want: '120 ±1 each', ok: gaps.every(g => Math.abs(g - 120) <= 1)}
    })
    void axisXY
}
