/**
 * town: the street test (town-set.spec.md 2): the set's terrace units side by side on the 1 m grid, with set 3's street
 * furniture on the pavement, checked as one model at LOD 0 (like the test castle):
 *
 *     node demos/props-set/run.mjs town
 *
 * The origin is the pharmacy's plot centre (its slab), so the building line is z = +5 and the pavement z 5 to 10
 * (spec: the building line z = 0 and a 3.5 m pavement; moved so the street centres on a part, and widened to 5 m so the
 * 1.6 m bus shelter stands in the kerb zone clear of the 2 m walking corridor).
 *
 * Plots (x): -15..-9 the corner shop (corner at -x), -9..-3 the bakery, -3..3 the pharmacy, 3..11 the pub (corner at +x).
 */
import {MM, EAVES} from './common.mjs'
import {Builder} from '../lib.mjs'
import {probe, finishProbes} from '../castle/kit.mjs'
import {Near} from '../farm/farm.mjs'
import * as shop from '../shop/shop.mjs'
import * as shopCorner from '../shop-corner/shop-corner.mjs'
import * as pub from '../pub/pub.mjs'
import * as bank from '../bank/bank.mjs'
import * as busShelter from '../bus-shelter/bus-shelter.mjs'
import * as bikeRack from '../bike-rack/bike-rack.mjs'
import * as bollard from '../bollard/bollard.mjs'
import * as mailbox from '../mailbox/mailbox.mjs'
import * as streetSign from '../street-name-sign/street-name-sign.mjs'

export const meta = {id: 'town', label: 'Street test (the town set\'s terrace units on a street)', lods: [0], originPart: 'S3/slab'}

const ZL = 5 // the building line
const UNITS = [ // [name, module, params, move, plot x0, x1]
    ['S1', shopCorner, {}, [-12, 0, 0], -15, -9],
    ['S2', shop, {...shop.meta.variants.bakery.params, blind: 1}, [-6, 0, 0], -9, -3],
    ['S3', shop, {...shop.meta.variants.pharmacy.params, blind: 1}, [0, 0, 0], -3, 3],
    ['P', pub, {}, [7, 0, -1], 3, 11],
]
// the bank, detached across the side street (x 11 to 19), its podium's centre at x 26: its steps' front 13.375 m ahead of
// its origin, so a whole-metre move of -9 puts them 0.625 m behind the building line (-8 would put 0.375 m on the pavement)
const BANK = ['B', bank, {}, [26, 0, -9]], BANK_STEPS = 13.375
const FURNITURE = [['shelter', busShelter, [-6, 0, 9]], ['rack', bikeRack, [2, 0, 9]], ['bollard-a', bollard, [9, 0, 9]], ['bollard-b', bollard, [10, 0, 9]], ['mailbox', mailbox, [-1, 0, 9]], ['sign', streetSign, [12, 0, 9]]]

export function build(b) {
    for (const [, , , mv] of [...UNITS, BANK, ...FURNITURE.map(f => [0, 0, 0, f[2]])]) if (!mv.every(Number.isInteger)) throw new Error('every placement is on the 1 m grid')
    // the units' own part boxes (a JS build of each, no CLI), moved: to declare the real-intersection checks between
    // parts of neighbouring buildings whose boxes overlap
    const boxes = new Map()
    for (const [name, mod, params, mv] of UNITS) {
        const c = new Builder(0, params); c.colors = mod.meta.colors ?? {}; mod.build(c)
        for (const [n, [mn, mx]] of c._parts.boxes) boxes.set(`${name}/${n}`, [mn.map((v, i) => v + mv[i]), mx.map((v, i) => v + mv[i])])
        b.place(mod, name, {move: mv, params})
    }
    b.place(BANK[1], BANK[0], {move: BANK[3], params: BANK[2]})
    for (const [name, mod, mv] of FURNITURE) b.place(mod, name, {move: mv})
    const names = [...boxes.keys()]
    let pairs = 0
    for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
        const a = names[i], c = names[j]
        if (a.split('/')[0] !== c.split('/')[0] && Near.over(boxes.get(a), boxes.get(c))) { b.touches(a, c, 'neighbours meet face to face on the plot line'); pairs++ }
    }
    // doors in their own runs; here a door against its own frame in a street of 1,200 parts adds hours and nothing new
    b.checks.motion = []
    const closed = pre => b.objects.filter(o => o.startsWith(`${pre}/`) && b.checks.closed.includes(o))
    // ---- party walls join: a 0.5 mm slice each side of each plot line, up to the eaves over the shorter depth (10 m) ----
    const h = 0.5 * MM, joins = [[-9, 'S1', 'S2'], [-3, 'S2', 'S3'], [3, 'S3', 'P']]
    const joinRows = []
    for (const [x, a, c] of joins) for (const [side, unit] of [[-1, a], [1, c]]) {
        const lo = side < 0 ? x - h : x, hi = side < 0 ? x : x + h
        joinRows.push(probe(b, `join x = ${x}: ${unit} fills its side up to the eaves`, [lo, 0.001, ZL - 10], [hi, EAVES, ZL], {clear: false, names: closed(unit)}))
    }
    const roofRows = []
    for (const [x, a, c] of joins.slice(0, 2)) for (const [side, unit] of [[-1, a], [1, c]]) {
        const lo = side < 0 ? x - h : x, hi = side < 0 ? x : x + h
        roofRows.push(probe(b, `roof join x = ${x}: ${unit} fills its side above the eaves`, [lo, EAVES, ZL - 10], [hi, 20, ZL], {clear: false, names: closed(unit)}))
    }
    // ---- entrances: a clear probe 1.2 x 2.1 x 1.0 m on the pavement in front of each ----
    const ents = [['S2', -6 + 1.5], ['S3', 0 + 1.5]]
    for (const [u, x] of ents) probe(b, `${u}: the pavement in front of its door is clear`, [x - 0.6, 0.001, ZL + 0.01], [x + 0.6, 2.1, ZL + 1.01])
    // the corner doors face the splays: a probe 0.9 m out from the splay's centre, on the diagonal
    // (s: from the corner into the plot; the splay's outward normal is (-s, 1)/√2, its centre 0.53 m in from each face)
    const splay = (cx, s) => { const g2 = 1.5 / Math.SQRT2 / 2, m = [cx + s * g2 - s * 0.9 * Math.SQRT1_2, ZL - g2 + 0.9 * Math.SQRT1_2]; return [[m[0] - 0.5, 0.001, m[1] - 0.5], [m[0] + 0.5, 2.1, m[1] + 0.5]] }
    probe(b, 'S1: in front of the corner door is clear', ...splay(-15, 1))
    probe(b, 'P: in front of the corner door is clear', ...splay(11, -1))
    // the bank: its door is behind the portico; its steps' front stands within 1 m behind the building line, and the
    // pavement in front of the steps' middle is clear
    b.landmark('B: the bank\'s steps\' front 0.625 m behind the building line', 'B/steps', 'max', 'z', BANK[3][2] + BANK_STEPS, 1 * MM)
    probe(b, 'B: the pavement in front of its steps is clear', [26 - 0.6, 0.001, BANK[3][2] + BANK_STEPS + 0.01], [26 + 0.6, 2.1, ZL + 1.01])
    // ---- the pavement's walking corridor, 2.0 m wide and 2.3 m tall along the whole street, every blind out ----
    probe(b, 'pavement corridor 2.0 x 2.3 m clear along the street (blinds out)', [-15, 0.001, ZL + 0.35], [11, 2.3, ZL + 2.35])
    finishProbes(b)
    for (const r of [...joinRows, ...roofRows]) { const fn = r.fn; r.fn = res => { const v0 = res[3]?.data?.[0]?.volume ?? 0, v1 = res[4]?.data?.[0]?.volume ?? 0; r._vol = v0 - v1; return fn(res) } }
    b.verify('party walls join: both sides fill the same section up to the eaves, = the wall face (10 m x the eaves) ±1%', [], () => {
        const out = []; for (let i = 0; i < joinRows.length; i += 2) { const A = joinRows[i]._vol / h, B = joinRows[i + 1]._vol / h, F = 10 * (EAVES - 0.001); out.push({label: joinRows[i].label.split(':')[0], got: `${A.toFixed(3)} / ${B.toFixed(3)} m²`, want: `equal, ${F.toFixed(3)} ±1%`, ok: Math.abs(A - B) / Math.max(A, B) < 0.01 && Math.abs(A - F) / F < 0.01}) }
        return out
    })
    b.verify('roofs and half stacks meet above the eaves (areas within 1%)', [], () => {
        const out = []; for (let i = 0; i < roofRows.length; i += 2) { const A = roofRows[i]._vol / h, B = roofRows[i + 1]._vol / h; out.push({label: roofRows[i].label.split(':')[0], got: `${A.toFixed(3)} / ${B.toFixed(3)} m²`, want: 'equal ±1%', ok: Math.abs(A - B) / Math.max(A, B) < 0.01}) }
        return out
    })
    // ---- the storey lines continue: eaves cornices, string courses and fascia tops at equal heights ----
    for (const [label, parts, what] of [['eaves (the cornice tops)', ['S1/cornice-f', 'S2/cornice', 'S3/cornice', 'P/cornice-f'], 'max'], ['string courses', ['S1/string-f', 'S2/string', 'S3/string', 'P/string-f'], 'max'], ['fascia tops', ['S1/fascia-f', 'S2/fascia', 'S3/fascia', 'P/fascia-f'], 'max']])
        for (const p of parts) b.landmark(`${label} line up: ${p}`, p, what, 'y', label.startsWith('eaves') ? EAVES : label.startsWith('string') ? 4.30 : 3.85, 1 * MM)
    // ---- furniture: on the pavement (min y = 0), inside the kerb zone (z 7.5 to 10) ----
    b.verify('street furniture stands on the pavement in the kerb zone (z 7.5 to 10)', [{op: 'measure', mode: 'bounds'}], r => {
        const bs = r[0].data, out = []
        for (const [name] of FURNITURE) { const ps = bs.filter(x => x.name.startsWith(`${name}/`)); const y = Math.min(...ps.map(p => p.min[1])), z0 = Math.min(...ps.map(p => p.min[2])), z1 = Math.max(...ps.map(p => p.max[2])); out.push({label: name, got: `min y ${(y / MM).toFixed(1)}, z ${z0.toFixed(3)}..${z1.toFixed(3)}`, want: 'y 0, z within 7.5..10', ok: Math.abs(y) < 1e-4 && z0 >= ZL + 2.5 - 1e-6 && z1 <= ZL + 5 + 1e-6}) }
        return out
    })
    // (neighbours' parts whose boxes overlap are intersected for real above; where none overlap, the overlap check's
    // 'no unexpected overlaps' row is the proof that they only touch)
    void pairs
    b.envelope([0, 0, 0], 1e9) // the street's size is its pieces': no envelope of its own (a row that always passes is not added)
    b.checks.envelope = null
    return b
}
