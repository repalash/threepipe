/**
 * timber-house: a two-storey box-framed house of the 15th century, jettied at the front, thatched (medieval-set.spec.md
 * 1.6). Built as the Suffolk houses Leigh Alston recorded: a brick plinth, the ground sill on it, storey posts at the
 * bay lines, studs between with a mid-rail, down-braces in a V, a girt at the top; the floor joists across the house,
 * their ends carrying the upper storey's sill 0.45 m out over the front (the jetty) on brackets at the posts; the upper
 * frame to the wall plates at 4.7 m; a tie-beam at each bay line; rafters at 0.45 m (and a pair on each tie-beam) with
 * bird's-mouth seats, pitched 55° for thatch; the thatch 0.3 m thick. Wattle-and-daub panels, limewashed, 15 mm behind
 * the timber faces (or brick nogging); unglazed windows 0.84 x 0.58 m with diamond mullions; a plank door 0.90 m wide.
 *
 * Frame: x along the house (bays), z across (front +z, the jetty), y up; the origin at the centre of the ground plan.
 * Params: bays (2 to 4), framing ('panel' | 'close'), jetty (true), infill ('daub' | 'brick'), door (degrees open).
 */
import {MM} from '../lib.mjs'
import {restsOn} from '../castle/kit.mjs'

const BAY = 3.0, WD = 4.6 // bay length (chosen); the house's width at the ground (Upper Layham 4.6 m)
const PL = {h: 0.30, w: 0.35} // brick plinth (chosen within Alston's 15 to 80 cm)
const SD = 0.25, SH = 0.20, POST = 0.25, GIRT = 0.20 // sill depth and height, post, girt/plate (chosen)
const STUD = {w: 0.15, d: 0.10} // Old Thatches: 15 x 10 cm
const RAIL = {h: 0.18, d: 0.13} // Old Thatches: 18 x 13 cm
const JOIST = {w: 0.10, h: 0.15, pitch: 0.40} // Old Thatches: 15 x 10 cm (pitch chosen)
const JETTY = 0.45 // (chosen: usually about 400 mm)
const G = {base: PL.h, top: 2.6}, U = {base: 2.6 + 0.15, top: 4.7} // each storey: its sill's bottom and its top member's top
const PITCH = 55 * Math.PI / 180, RAFTER = {w: 0.10, d: 0.12, pitch: 0.45}, EAVES = 0.45, VERGE = 0.30, THATCH = 0.30, NOTCH = 0.06
const RECESS = 0.015 // the panels stand 15 mm behind the timber faces (chosen)
const WIN = {w: 0.84, h: 0.58}, DOOR = {w: 0.90}

export const meta = {id: 'timber-house', label: 'Timber-frame house (jettied, thatched)', colors: {'wood-raw': '#6f5d48', plaster: '#ece6d6', brick: '#9a5a40'},
    variants: {tudor: {params: {framing: 'close', slotColors: {'wood-raw': '#2b2622', plaster: '#f1eee6'}}}, 'two-bay': {params: {bays: 2}}, brick: {params: {infill: 'brick'}}},
    poses: [{label: 'door open', params: {door: 95}}]}

export function build(b) {
    const lod = b.lod, NB = b.params.bays ?? 3, L = NB * BAY, close = b.params.framing === 'close'
    const J = (b.params.jetty ?? true) ? JETTY : 0, infill = b.params.infill === 'brick' ? 'brick' : 'plaster'
    const zF = WD / 2, zB = -WD / 2, zFU = zF + J
    const round = lod === 0 ? {} : {round: 0}
    const fam = {member: [], panel: [], stud: [], brace: []}
    // a wall: {axis: 'x' (runs along x, faces +-z) | 'z', face: its outer face's coordinate, inward: -1 | +1}
    const box3 = (w, u0, u1, v0, v1, d0, d1) => {
        const a = w.face + w.inward * d0, c = w.face + w.inward * d1, ws = [Math.min(a, c), Math.max(a, c)]
        return w.axis === 'x' ? [[u0, v0, ws[0]], [u1, v1, ws[1]]] : [[ws[0], v0, u0], [ws[1], v1, u1]]
    }
    const member = (name, w, u0, u1, v0, v1, d0, d1, kind = 'member') => {
        const [mn, mx] = box3(w, u0, u1, v0, v1, d0, d1); b.board(name, 'wood-raw', mn, mx, round); fam[kind].push(name); if (kind !== 'member') fam.member.push(name)
        // the studs are tenoned and pegged into the sill, rails and plates (Old Thatches): an oak peg through each
        // tenon, its end trimmed 5 mm proud (LOD 0; 22 mm is under a pixel at the LOD 1 distance)
        if (kind === 'stud' && lod === 0) for (const [e, v] of [['a', v0 + 0.04], ['b', v1 - 0.04]]) {
            const pn = `${name}-peg-${e}`, a = w.face + w.inward * -0.005, c = w.face + w.inward * 0.03, uc = (u0 + u1) / 2
            const base = w.axis === 'x' ? [uc, v, Math.min(a, c)] : [Math.min(a, c), v, uc]
            b.cyl(pn, 'wood-end', base, 0.011, 0.035, {axis: w.axis === 'x' ? 'z' : 'x', segments: 8})
            b.allowOverlap(pn, name, 'driven through the stud\'s tenon')
        }
        return name
    }
    const merged = lod === 2 // LOD 2: one infill slab per register of a bay, behind the studs (the panels' joints are under a pixel)
    const panel = (name, w, u0, u1, v0, v1) => { if (u1 - u0 < 0.02 || v1 - v0 < 0.02) return; const [mn, mx] = box3(w, u0, u1, v0, v1, RECESS, STUD.d); b.box(name, infill, mn, mx); fam.panel.push(name) }
    const prismW = (name, slot, w, poly, d0, d1) => { // a prism of a (u, v) polygon through the wall's depth
        const a = w.face + w.inward * d0, c = w.face + w.inward * d1
        if (w.axis === 'x') b.prismZ(name, slot, poly, Math.min(a, c), Math.max(a, c))
        else b.prismX(name, slot, poly.map(([u, v]) => [u, v]), Math.min(a, c), Math.max(a, c))
    }
    /**
     * One storey of one wall from uA to uB: the sill (v from base), posts (`posts`: [u0, u1] each; the end ones may be
     * another wall's corner post, then `own: false`), the top member, a mid-rail in each bay, studs and panels in the
     * two registers, openings (door: full height; window: in the upper register), braces in a V about the middle posts.
     */
    const storey = (p, w, uA, uB, base, top, posts, {openings = [], braces = true} = {}) => {
        const s1 = base + SH, t0 = top - GIRT, mv = t0 - 0.10 - WIN.h - RAIL.h // the mid-rail: its top the windows' sill, their lintels under the top member
        if (merged) b.allowOverlap(`${p}*`, `${p}*`, 'LOD 2: one infill slab per register, behind the wall\'s members')
        member(`${p}sill`, w, uA, uB, base, s1, 0, SD)
        member(`${p}top`, w, uA, uB, t0, top, 0, SD)
        posts.forEach(([u0, u1, own], i) => { if (own) member(`${p}post-${i}`, w, u0, u1, s1, t0, 0, SD) })
        const panelW = close ? 0.305 : 0.50
        for (let i = 0; i + 1 < posts.length; i++) {
            const a0 = posts[i][1], c0 = posts[i + 1][0], span = c0 - a0, q = `${p}b${i}-`
            const n = Math.max(1, Math.round((span - panelW) / (STUD.w + panelW))), pw = (span - n * STUD.w) / (n + 1)
            let studs = Array.from({length: n}, (_, k) => a0 + pw + k * (STUD.w + pw))
            const op = openings.find(o => o.u > a0 && o.u < c0)
            const o0 = op ? op.u - op.w / 2 - STUD.w : 0, o1 = op ? op.u + op.w / 2 : 0 // the jambs' left edges
            const clear = s => !op || s + STUD.w < o0 - 0.04 || s > o1 + STUD.w + 0.04
            const cols = (list, v0, v1, tag) => { // studs at `list`, panels between them, from v0 to v1
                const edges = [a0, ...list.flatMap(s => [s, s + STUD.w]), c0]
                list.forEach((s, k) => member(`${q}stud-${tag}-${k}`, w, s, s + STUD.w, v0, v1, 0, STUD.d, 'stud'))
                const gaps = []
                for (let k = 0; k + 1 < edges.length; k += 2) gaps.push([edges[k], edges[k + 1]])
                return gaps
            }
            if (op?.kind === 'door') {
                // the jambs run from the sill to the top member (the door head); rails and panels either side
                member(`${q}jamb-l`, w, o0, o0 + STUD.w, s1, t0, 0, STUD.d, 'stud'); member(`${q}jamb-r`, w, o1, o1 + STUD.w, s1, t0, 0, STUD.d, 'stud')
                const keep = studs.filter(clear), left = keep.filter(s => s < o0), right = keep.filter(s => s > o1)
                for (const [side, list, r0, r1] of [['l', left, a0, o0], ['r', right, o1 + STUD.w, c0]]) {
                    member(`${q}rail-${side}`, w, r0, r1, mv, mv + RAIL.h, 0, RAIL.d)
                    const sub = (v0, v1, tag) => {
                        const edges = [r0, ...list.flatMap(s => [s, s + STUD.w]), r1]
                        list.forEach((s, k) => member(`${q}stud-${tag}${side}-${k}`, w, s, s + STUD.w, v0, v1, 0, STUD.d, 'stud'))
                        if (merged) panel(`${q}panel-${tag}${side}`, w, r0, r1, v0, v1)
                        else for (let k = 0; k + 1 < edges.length; k += 2) panel(`${q}panel-${tag}${side}-${k}`, w, edges[k], edges[k + 1], v0, v1)
                    }
                    sub(s1, mv, 'lo'); sub(mv + RAIL.h, t0, 'hi')
                }
                continue
            }
            member(`${q}rail`, w, a0, c0, mv, mv + RAIL.h, 0, RAIL.d)
            const lo = cols(studs, s1, mv, 'lo')
            if (merged) panel(`${q}panel-lo`, w, a0, c0, s1, mv)
            else for (const [g0, g1] of lo) panel(`${q}panel-lo-${g0.toFixed(3)}`, w, g0, g1, s1, mv)
            const hiStuds = op ? [...studs.filter(clear), o0, o1].sort((x, y) => x - y) : studs
            const v0 = mv + RAIL.h
            for (const [g0, g1] of cols(hiStuds, v0, t0, 'hi')) {
                if (op && g0 >= op.u - op.w / 2 - 1e-6 && g1 <= op.u + op.w / 2 + 1e-6) {
                    // the window: the rail is its sill; a lintel 0.58 m over it; diamond mullions (square bars on edge)
                    const lv = v0 + WIN.h
                    member(`${q}lintel`, w, g0, g1, lv, lv + 0.10, 0, STUD.d)
                    const nm = lod === 0 ? 3 : 1, h = 0.03 * Math.SQRT2
                    for (let m = 1; m <= nm; m++) {
                        const uc = g0 + (g1 - g0) * m / (nm + 1), dc = STUD.d / 2
                        prismW(`${q}mullion-${m}`, 'wood-raw', w, [[uc - h, v0], [uc + h, v0], [uc + h, lv], [uc - h, lv]], dc - h, dc + h)
                        // turn it to a diamond: two cuts would do; a prism of the diamond in plan is the bar itself
                        fam.member.push(`${q}mullion-${m}`)
                    }
                    continue
                }
                if (!merged) panel(`${q}panel-hi-${g0.toFixed(3)}`, w, g0, g1, v0, t0)
            }
            if (merged) { if (op) { panel(`${q}panel-hi-l`, w, a0, o0, v0, t0); panel(`${q}panel-hi-r`, w, o1 + STUD.w, c0, v0, t0) } else panel(`${q}panel-hi`, w, a0, c0, v0, t0) }
        }
        // braces: a V about each middle post, in the lower register, cutting the studs and panels they cross
        if (braces) posts.slice(1, -1).forEach(([u0, u1], k) => {
            for (const s of [-1, 1]) {
                // no brace into a bay with a doorway (it would cross the door's jamb)
                const bay = s > 0 ? k + 1 : k, bu0 = posts[bay][1], bu1 = posts[bay + 1][0]
                if (openings.some(o => o.kind === 'door' && o.u > bu0 && o.u < bu1)) continue
                const pf = s > 0 ? u1 : u0, pe = pf + s * 0.9, th = Math.atan2(mv - s1, 0.9), bu = STUD.w / Math.sin(th)
                const poly = [[pf, mv], [pf + s * bu, mv], [pe, s1], [pe - s * bu, s1]]
                const n = `${p}brace-${k}-${s > 0 ? 'r' : 'l'}`
                prismW(n, 'wood-raw', w, s > 0 ? poly : poly.slice().reverse(), 0, STUD.d)
                fam.member.push(n); fam.brace.push(n)
                const hit = merged ? [] : [...fam.stud, ...fam.panel].filter(m => m.startsWith(p) && m.includes('-lo'))
                // the cutter is the brace grown 1 mm past the faces it shares with them (the boolean leaves material
                // where a cutter's face lies in the target's face: see the report)
                const ax = pe - s * bu - pf, len = Math.hypot(ax, s1 - mv), du = ax / len * 0.002, dv = (s1 - mv) / len * 0.002 // 2 mm along the brace's sides
                const grow = [[pf - du, mv - dv], [pf + s * bu - du, mv - dv], [pe + du, s1 + dv], [pe - s * bu + du, s1 + dv]]
                for (const m of hit) { const c = `${n}-x-${m}`; prismW(c, null, w, s > 0 ? grow : grow.slice().reverse(), -0.001, STUD.d + 0.001); b.cut(m, [c]) }
                b.touches(n, `${p}rail`, 'its head under the mid-rail'); b.touches(n, `${p}sill`, 'its foot on the sill')
                for (const m of hit) b.touches(n, m, 'the stud is cut against the brace')
                if (lod === 0) for (const m of fam.stud.filter(m => m.startsWith(p))) for (const e of ['a', 'b']) b.allowOverlap(`${m}-peg-${e}`, n, 'the short stud is pegged through the brace\'s mortise')
            }
        })
    }
    const postsAlong = (uA, uB, n, own = true) => Array.from({length: n + 1}, (_, i) => {
        const u = uA + (uB - uA) * i / n
        return i === 0 ? [uA, uA + POST, own] : i === n ? [uB - POST, uB, own] : [u - POST / 2, u + POST / 2, true]
    })
    // ---- the plinth: brick, under the ground sills (its outer face 50 mm proud of the sill's) ----
    const pz = c => [c - PL.w / 2, c + PL.w / 2]
    const [fz0, fz1] = pz(zF - SD / 2), [bz0, bz1] = pz(zB + SD / 2)
    b.box('plinth-front', 'brick', [-L / 2 - 0.05, 0, fz0], [L / 2 + 0.05, PL.h, fz1])
    b.box('plinth-back', 'brick', [-L / 2 - 0.05, 0, bz0], [L / 2 + 0.05, PL.h, bz1])
    b.box('plinth-end-0', 'brick', [-L / 2 - 0.05, 0, bz1], [-L / 2 - 0.05 + PL.w, PL.h, fz0])
    b.box('plinth-end-1', 'brick', [L / 2 + 0.05 - PL.w, 0, bz1], [L / 2 + 0.05, PL.h, fz0])
    // ---- the ground storey ----
    const mid = Math.floor(NB / 2), bayU = i => -L / 2 + (i + 0.5) * BAY
    const front = {axis: 'x', face: zF, inward: -1}, back = {axis: 'x', face: zB, inward: 1}
    storey('gF/', front, -L / 2, L / 2, G.base, G.top, postsAlong(-L / 2, L / 2, NB), {openings: [{kind: 'door', u: bayU(mid), w: DOOR.w}, ...Array.from({length: NB}, (_, i) => i).filter(i => i !== mid).map(i => ({kind: 'window', u: bayU(i), w: WIN.w}))]})
    storey('gB/', back, -L / 2, L / 2, G.base, G.top, postsAlong(-L / 2, L / 2, NB), {openings: [{kind: 'window', u: bayU(mid), w: WIN.w}]})
    for (const [k, s] of [[0, -1], [1, 1]]) storey(`gE${k}/`, {axis: 'z', face: s * L / 2, inward: -s}, zB + SD, zF - SD, G.base, G.top,
        [[zB + SD, zB + SD, false], [-POST / 2, POST / 2, true], [zF - SD, zF - SD, false]], {braces: false})
    // ---- the joists: across the house on the girts, out over the front ----
    const joists = []
    const nj = Math.floor((L - 0.2) / JOIST.pitch)
    for (let k = 0; k <= nj; k++) {
        const x = -L / 2 + 0.10 + (L - 0.2) * k / nj, n = `joist-${k}`
        b.board(n, 'wood-raw', [x - JOIST.w / 2, G.top, zB], [x + JOIST.w / 2, U.base, zFU], round)
        joists.push(n)
    }
    // ---- the upper storey, its front sill on the joists' ends ----
    const ufront = {axis: 'x', face: zFU, inward: -1}
    storey('uF/', ufront, -L / 2, L / 2, U.base, U.top, postsAlong(-L / 2, L / 2, NB), {openings: Array.from({length: NB}, (_, i) => ({kind: 'window', u: bayU(i), w: WIN.w}))})
    storey('uB/', back, -L / 2, L / 2, U.base, U.top, postsAlong(-L / 2, L / 2, NB), {openings: [{kind: 'window', u: bayU(mid), w: WIN.w}]})
    const zcU = (zB + zFU) / 2
    for (const [k, s] of [[0, -1], [1, 1]]) storey(`uE${k}/`, {axis: 'z', face: s * L / 2, inward: -s}, zB + SD, zFU - SD, U.base, U.top,
        [[zB + SD, zB + SD, false], [zcU - POST / 2, zcU + POST / 2, true], [zFU - SD, zFU - SD, false]], {braces: false})
    // jetty brackets: under the joists, from each front post's face out under the jetty (a quarter curve)
    const brackets = []
    if (J > 0) postsAlong(-L / 2, L / 2, NB).forEach(([u0, u1], i) => {
        const n = `bracket-${i}`, h = 0.5, r = J * 0.9, sec = [[zF, G.top - h], [zF, G.top], [zF + r, G.top]]
        for (let k = 1; k < 6; k++) { const a = k / 6 * Math.PI / 2; sec.push([zF + r * (1 - Math.sin(a)) * 1, G.top - h * (1 - Math.cos(a))]) }
        const c = (u0 + u1) / 2
        b.prismX(n, 'wood-raw', sec, c - 0.075, c + 0.075)
        brackets.push(n); fam.member.push(n)
    })
    // ---- the roof ----
    const tan = Math.tan(PITCH), half = (zFU - zB) / 2, rd = RAFTER.d / Math.cos(PITCH)
    const under = z => U.top - NOTCH + (half - Math.abs(z - zcU)) * tan // the rafters' underside line, seated into the plates
    const ties = postsAlong(-L / 2, L / 2, NB).map(([u0, u1], i) => { const n = `tie-${i}`; b.board(n, 'wood-raw', [u0, U.top, zB], [u1, U.top + GIRT, zFU], round); return n })
    const rafters = []
    const nr = Math.round((L - RAFTER.w) / RAFTER.pitch)
    const tieAt = x => postsAlong(-L / 2, L / 2, NB).some(([u0, u1]) => x + RAFTER.w / 2 > u0 && x - RAFTER.w / 2 < u1)
    for (let k = 0; k <= nr; k++) {
        const x = -L / 2 + RAFTER.w / 2 + (L - RAFTER.w) * k / nr
        if (lod === 2 && !tieAt(x)) continue // LOD 2: the common rafters are hidden under the thatch; the pairs on the ties carry it
        for (const s of [1, -1]) {
            const zT = s > 0 ? zFU + EAVES : zB - EAVES, n = `rafter-${k}-${s > 0 ? 'f' : 'b'}`
            b.prismX(n, 'wood-raw', [[zT, under(zT)], [zcU, under(zcU)], [zcU, under(zcU) + rd], [zT, under(zT) + rd]], x - RAFTER.w / 2, x + RAFTER.w / 2)
            // the bird's mouth: the plate's top (and a tie-beam's, where one is under it) cut out of the rafter
            const seat = [s > 0 ? 'uF/top' : 'uB/top', ...ties.filter((t, i) => { const [u0, u1] = postsAlong(-L / 2, L / 2, NB)[i]; return x + RAFTER.w / 2 > u0 && x - RAFTER.w / 2 < u1 })]
            for (const t of seat) { b.run({op: 'duplicate', object: t, name: `${n}-seat-${t}`}); b.cut(n, [`${n}-seat-${t}`]); b.touches(n, t, 'seated on it (the bird\'s mouth)') }
            rafters.push(n)
        }
    }
    const top = z => under(z) + rd, tz = THATCH / Math.cos(PITCH), zEf = zFU + EAVES, zEb = zB - EAVES
    b.prismX('thatch', 'thatch', [[zEf, top(zEf)], [zEf, top(zEf) + tz], [zcU, top(zcU) + tz], [zEb, top(zEb) + tz], [zEb, top(zEb)], [zcU, top(zcU)]], -L / 2 - VERGE, L / 2 + VERGE)
    if (lod < 2) { b.cyl('ridge', 'thatch', [-L / 2 - VERGE, top(zcU) + tz - 0.10, zcU], 0.15, L + 2 * VERGE, {axis: 'x', segments: [16, 10][lod]}); b.allowOverlap('ridge', 'thatch', 'the ridge roll is bound down into the thatch\'s top') }
    // the gables: a daub triangle on the end tie-beam, under the end rafters' underside, outside them
    for (const [k, s] of [[0, -1], [1, 1]]) {
        const yb = U.top + GIRT, dz = (under(zcU) - yb) / tan
        const xo = s * L / 2, x0 = xo - s * RECESS, x1 = xo - s * (RAFTER.w - 0.0)
        b.prismX(`gable-${k}`, infill, [[zcU - dz, yb], [zcU + dz, yb], [zcU, under(zcU)]], Math.min(x0, x1), Math.max(x0, x1))
        fam.panel.push(`gable-${k}`)
        b.contact(`gable-${k}`, `tie-${k ? NB : 0}`)
        // the gable is framed like the walls below: studs at the walls' panel spacing from the end tie-beam up to the end
        // rafters, one on the ridge line; the daub fills between them, 15 mm back (the 12-18 build had a bare daub triangle)
        const P = STUD.w + (close ? 0.305 : 0.50), xs = [xo, xo - s * STUD.d].sort((a, c) => a - c), studs = [], cutters = []
        const outline = (z0, z1, e) => { const pts = [[z0, yb - e], [z1, yb - e], [z1, under(z1) + e]]; if (z0 < zcU && z1 > zcU) pts.push([zcU, under(zcU) + e]); pts.push([z0, under(z0) + e]); return pts }
        for (let j = -Math.floor(dz / P); j <= Math.floor(dz / P); j++) {
            const zc = zcU + j * P, z0 = zc - STUD.w / 2, z1 = zc + STUD.w / 2
            if (under(Math.abs(z0 - zcU) > Math.abs(z1 - zcU) ? z0 : z1) - yb < 0.25) continue // too short to frame
            const n = `gstud-${k}-${studs.length}`
            b.prismX(n, 'wood-raw', outline(z0, z1, 0), xs[0], xs[1]); fam.member.push(n); studs.push(n)
            if (!merged) { b.prismX(`${n}-cut`, null, outline(z0, z1, 0.002), xs[0] - 0.002, xs[1] + 0.002); cutters.push(`${n}-cut`) } // grown 2 mm: no slivers on the shared faces
            b.contact(n, `tie-${k ? NB : 0}`)
            if (merged) b.allowOverlap(n, `gable-${k}`, 'LOD 2: one daub slab behind the studs, as the walls\' infill')
            else b.touches(n, `gable-${k}`, 'the daub between the studs')
            b.touches(n, `rafter-${k ? nr : 0}-*`, 'under the end rafters'); b.allowOverlap(n, 'tie-*', 'boxes only')
            for (const o of ['thatch', 'uE*', 'rafter-*', 'ridge']) b.allowOverlap(n, o, 'boxes only')
        }
        if (cutters.length) b.cut(`gable-${k}`, cutters)
    }
    // the door: a ledged plank leaf on the inner face of the door frame, opening inward
    {
        const z1 = zF - STUD.d, z0 = z1 - 0.045, x0 = bayU(mid) - DOOR.w / 2 - 0.03, x1 = bayU(mid) + DOOR.w / 2 + 0.03
        const yb = G.base + SH, yt = G.top - GIRT
        b.board('door', 'wood-raw', [x0, yb + 0.005, z0], [x1, yt, z1], round)
        const parts = ['door']
        if (lod < 2) for (const [k, y] of [[0, 0.25], [1, 0.95], [2, 1.6]]) { const n = `door-ledge-${k}`; b.board(n, 'wood-raw', [x0 + 0.06, yb + y, z0 - 0.025], [x1 - 0.06, yb + y + 0.12, z0], round); b.attach(n, 'door'); b.touches(n, 'door', 'nailed on'); parts.push(n) }
        if (lod < 2) for (const [k, y] of [[0, 0.30], [1, 1.65]]) { const n = `door-strap-${k}`; b.box(n, 'steel-dark', [x0, yb + y, z0 - 0.025 - 4 * MM], [x1 - 0.20, yb + y + 0.05, z0 - 0.025]); b.attach(n, 'door'); b.touches(n, 'door-ledge-*', 'nailed through the ledge'); parts.push(n) }
        else b.dropSlot('steel-dark', 'the 50 mm straps (inside) are under a pixel at the LOD 2 distance')
        if (lod > 0) b.dropSlot('wood-end', 'the 22 mm peg ends are under a pixel at the LOD 1 distance')
        b.touches('door', `gF/b${mid}-jamb-l`, 'hangs against the jamb'); b.touches('door', `gF/b${mid}-jamb-r`, 'closes against the jamb')
        const ang = b.params.door ?? 0, pivot = [x0, 0, z0]
        // a positive turn about y takes the leaf's free edge towards -z: into the house
        if (!ang) b.moves('door', pivot, 'y', [30, 60, 95])
        else { b.run({op: 'transform', object: parts, angle: ang * Math.PI / 180, axis: 'y', pivot}); b.run({op: 'applyTransform', object: parts}); b.touches('door-strap-*', 'door', 'boxes only once turned') }
    }
    if (lod < 2) { b.box('floor', 'wood-raw', [-L / 2 + SD, U.base, zB + SD], [L / 2 - SD, U.base + 0.025, zFU - SD]); joists.slice(1, -1).forEach(j => b.contact('floor', j)) }
    // ---- checks ----
    // contacts that matter: plinth on the ground, sills on the plinth, joists on the girts, the upper sills on the joists,
    // tie-beams on the plates; every rafter seated; the thatch on the rafters
    b.contact('gF/sill', 'plinth-front'); b.contact('gB/sill', 'plinth-back')
    for (const j of joists) { b.contact(j, 'gF/top'); b.contact(j, 'gB/top'); b.contact('uB/sill', j); if (J) b.contact('uF/sill', j) }
    for (const t of ties) { b.contact(t, 'uF/top'); b.contact(t, 'uB/top') }
    for (const r of rafters) { b.touches('thatch', r, 'laid on the rafters'); b.allowOverlap(r, 'rafter-*', 'pairs meet at the ridge'); b.allowOverlap(r, 'gable-*', 'boxes only'); b.allowOverlap(r, 'tie-*', 'boxes only'); b.allowOverlap(r, 'uE*', 'boxes only'); b.allowOverlap(r, 'uF/*', 'boxes only: the tail runs down outside the wall\'s face'); b.allowOverlap(r, 'uB/*', 'boxes only: the tail runs down outside the wall\'s face') }
    for (const n of brackets) { b.touches(n, 'gF/post-*', 'against the post\'s face'); b.touches(n, 'joist-*', 'under the joists'); b.allowOverlap(n, 'gF/*', 'boxes only'); b.allowOverlap(n, 'joist-*', 'boxes only') }
    restsOn(b, 'thatch', rafters[0]); restsOn(b, rafters[0], 'tie-0') // the end pair on the end tie-beam
    if (lod < 2) restsOn(b, rafters[2], 'uF/top') // a common rafter on the front plate
    // members in a wall meet face to face; panels fill between: their boxes overlap only where a brace crosses them
    // (checked as touches above); across walls the corner posts and the sills meet face to face
    b.allowOverlap('thatch', 'gable-*', 'boxes only'); b.allowOverlap('thatch', 'tie-*', 'boxes only'); b.allowOverlap('thatch', 'uF/*', 'boxes only'); b.allowOverlap('thatch', 'uB/*', 'boxes only'); b.allowOverlap('thatch', 'uE*', 'boxes only')
    b.allowOverlap('ridge', 'rafter-*', 'boxes only')
    b.allowOverlap('gable-*', 'uE*', 'boxes only'); b.allowOverlap('gable-*', 'tie-*', 'boxes only')
    for (const [w, p] of [['gF/', 'plinth-*'], ['gB/', 'plinth-*']]) b.allowOverlap(`${w}*`, p, 'boxes only')
    b.allowOverlap('gE*', 'plinth-*', 'boxes only'); b.allowOverlap('door*', 'gF/*', 'boxes only: in the doorway')
    b.allowOverlap('floor', 'uF/*', 'boxes only'); b.allowOverlap('floor', 'uB/*', 'boxes only'); b.allowOverlap('floor', 'uE*', 'boxes only')
    b.allowOverlap('joist-*', 'gE*', 'boxes only'); b.allowOverlap('joist-*', 'uE*', 'boxes only'); b.allowOverlap('joist-*', 'uF/*', 'boxes only'); b.allowOverlap('joist-*', 'uB/*', 'boxes only')
    b.allowOverlap('tie-*', 'uE*', 'boxes only')
    // the origin at the centre of the footprint (eaves to eaves): the jetty puts it 0.225 m forward of the ground plan's
    b.shift([0, 0, -zcU])
    b.envelope([L + 2 * VERGE, top(zcU) + tz + (lod < 2 ? 0.05 : 0), zEf - zEb], 3 * MM)
    b.landmark('jetty 0.45 m over the ground front', 'uF/sill', 'max', 'z', zFU - zcU)
    b.landmark('the ground front', 'gF/sill', 'max', 'z', zF - zcU)
    b.landmark('plates at 4.7 m', 'uF/top', 'max', 'y', U.top)
    b.landmark('ground sill on the 0.30 m plinth', 'gF/sill', 'min', 'y', PL.h)
    b.landmark('roof pitch 55°: the rafters\' underside at the ridge', `rafter-0-f`, 'max', 'y', under(zcU) + rd, 2 * MM)
    b.budget(Math.round([30000, 9000, 4500][lod] * NB / 3 * (close ? 1.2 : 1))) // close studding has about 1.5 times the studs
    return b
}
