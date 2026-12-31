/**
 * potion: a potion flask (gameplay-set.spec.md 1.7). Default a flat-bottom narrow-neck flask of 100 mL (DIN ISO 1773
 * class: outside Ø 64 mm, 110 mm high, neck Ø 26 mm, beaded rim), glass 1.2 mm with a 3 mm base, a tapered cork, a
 * twine binding round the neck (LOD 0), the liquid filling 70% of the inside. Variant `vial`: a test tube 16 x 150 mm
 * with a rounded bottom and a cork, standing in a turned wooden foot. Colours `health` (red, default), `mana` (blue),
 * `stamina` (green).
 *
 * The glass is one lathe of a closed section (up the outside, over the bead, down the inside): a vessel with thickness.
 * The liquid is a closed lathe of the inner profile 0.3 mm inside the glass up to the fill line, its meniscus rising
 * 0.8 mm at the wall; its level is solved from the inside volume.
 */
import {MM} from '../lib.mjs'
import {offset} from '../gameplay-kit/kit.mjs'

const LIQ = {health: '#a3122a', mana: '#1f4fbf', stamina: '#2f9a3a'}

export const meta = {id: 'potion', label: 'Potion flask (100 mL)', colors: {'wood-end': '#b08a5a', rope: '#a48a5e'}, lods: [0, 1],
    variants: {vial: {params: {vial: true}}, mana: {params: {liquid: 'mana'}}, stamina: {params: {liquid: 'stamina'}}}}

/** volume of a solid of revolution from its [r, y] profile running up the axis side (the trapezoid rule on r²) */
const vol = prof => prof.slice(1).reduce((s, p, i) => { const q = prof[i]; return s + Math.PI * (p[1] - q[1]) * (p[0] * p[0] + p[0] * q[0] + q[0] * q[0]) / 3 }, 0)

/** the inner radius at height y of an inner profile [[r, y] going up] */
const rAt = (prof, y) => { for (let i = 1; i < prof.length; i++) { const [r0, y0] = prof[i - 1], [r1, y1] = prof[i]; if (y >= y0 && y <= y1) return y1 === y0 ? Math.max(r0, r1) : r0 + (r1 - r0) * (y - y0) / (y1 - y0) } return prof.at(-1)[0] }

/** the flask: [outer going up, inner going up] in metres */
function flask(lod) {
    const n = lod ? 3 : 6, W = 1.2 * MM
    const Rs = 32 * MM, yc = Math.sqrt(Rs ** 2 - (18 * MM) ** 2), rn = 13 * MM, top = 110 * MM, yN = 62 * MM
    const out = [], inn = []
    // the outside: the flat base (Ø 36), the round body (a sphere Ø 64), blended into the neck (Ø 26), the bead
    out.push([0, 0], [16.5 * MM, 0])
    const a0 = Math.asin(-yc / Rs), a1 = Math.asin((54 * MM - yc) / Rs)
    for (let k = 0; k <= 2 * n; k++) { const a = a0 + (a1 - a0) * k / (2 * n); out.push([Rs * Math.cos(a), yc + Rs * Math.sin(a)]) }
    const [rJ, yJ] = out.at(-1)
    for (let k = 1; k <= 4; k++) { const t = k / 4, e = (1 - Math.cos(Math.PI * t)) / 2; out.push([rJ + (rn - rJ) * Math.sin(Math.PI / 2 * t), yJ + (yN - yJ) * e]) }
    out.push([rn, top - 3.2 * MM])
    const rb = 1.6 * MM // the rim's bead: rolled out round a 1.6 mm radius
    for (let k = 0; k <= (lod ? 3 : 5); k++) { const a = -Math.PI / 2 + Math.PI * k / (lod ? 3 : 5); out.push([rn + rb * 0.25 + rb * Math.cos(a) * 0.8, top - rb + rb * Math.sin(a)]) }
    // the inside, going up: a 3 mm base, the body 1.2 mm in (a sphere 1.2 mm smaller), the neck 1.2 mm in, to the lip
    const yb = 3 * MM, ri = Rs - W
    inn.push([0, yb])
    const b0 = Math.asin((yb - yc) / ri), b1 = Math.asin((54 * MM - yc) / ri)
    const rFoot = ri * Math.cos(b0)
    inn.push([rFoot - 2.5 * MM, yb])
    for (let k = 0; k <= 2 * n; k++) { const a = b0 + (b1 - b0) * k / (2 * n); inn.push([ri * Math.cos(a), yc + ri * Math.sin(a)]) }
    const [rI, yI] = inn.at(-1), rni = rn - W
    for (let k = 1; k <= 4; k++) { const t = k / 4, e = (1 - Math.cos(Math.PI * t)) / 2; inn.push([rI + (rni - rI) * Math.sin(Math.PI / 2 * t), yI + (yN - yI) * e]) }
    inn.push([rni, top])
    return {out, inn, rni, top}
}

/** the vial: a test tube 16 x 150 mm, 1.0 mm wall, a rounded bottom and a beaded rim (chosen) */
function tube(lod, y0) {
    const R = 8 * MM, W = 1.0 * MM, H = 150 * MM, n = lod ? 4 : 8, out = [], inn = []
    for (let k = 0; k <= n; k++) { const a = -Math.PI / 2 + Math.PI / 2 * k / n; out.push([R * Math.cos(a), y0 + R + R * Math.sin(a)]) }
    out.push([R, y0 + H - 1.5 * MM])
    for (let k = 0; k <= 3; k++) { const a = -Math.PI / 2 + Math.PI * k / 3; out.push([R + 0.3 * MM + 0.9 * MM * Math.cos(a), y0 + H - 0.9 * MM + 0.9 * MM * Math.sin(a)]) }
    const ri = R - W
    for (let k = 0; k <= n; k++) { const a = -Math.PI / 2 + Math.PI / 2 * k / n; inn.push([ri * Math.cos(a), y0 + R + ri * Math.sin(a)]) }
    inn.push([ri, y0 + H])
    out[0][0] = 0; inn[0][0] = 0
    return {out, inn, rni: ri, top: y0 + H}
}

export function build(b) {
    const lod = b.lod, vial = !!b.params.vial, seg = [32, 16][lod]
    b.params.slotColors = {...(b.params.slotColors ?? {}), liquid: LIQ[b.params.liquid ?? 'health']}
    const FOOT = 10 * MM // the vial's foot: the tube's bottom sits 10 mm into it on the socket's floor (chosen)
    const v = vial ? tube(lod, FOOT) : flask(lod)
    // the glass: up the outside, over the bead, down the inside
    const glass = [...v.out, ...[...v.inn].reverse()]
    b.lathe('glass', 'glass', glass, {segments: seg, smooth: 40})
    const inside = vol(v.inn)
    // the liquid: 0.3 mm inside the glass, its level solved for 70% of the inside, a meniscus rising 0.8 mm at the wall
    // (the inside's outline offset 0.3 mm inward along its normals; its axis point stays on the axis)
    const offIn = offset([...v.inn, [0, v.top]], -0.3 * MM).slice(0, v.inn.length)
    offIn[0] = [0, offIn[0][1]]
    const liquidProf = y => {
        const pts = offIn.filter(p => p[1] < y).map(p => [...p])
        const rf = rAt(offIn, y)
        pts.push([rf, y], [rAt(offIn, y + 0.8 * MM), y + 0.8 * MM], [rf - 1.2 * MM, y], [0, y]) // the meniscus climbs the wall
        return pts
    }
    let lo = v.inn[0][1] + 2 * MM, hi = v.top - 10 * MM
    for (let it = 0; it < 50; it++) { const mid = (lo + hi) / 2; if (vol(liquidProf(mid)) < 0.7 * inside) lo = mid; else hi = mid }
    const liq = liquidProf((lo + hi) / 2)
    b.lathe('liquid', 'liquid', liq.map(p => [p[0], p[1]]).reverse(), {segments: seg, smooth: 40})
    b.allowOverlap('liquid', 'glass', 'boxes only: the liquid is inside the glass, 0.3 mm off it (checked below)')
    b.touches('liquid', 'glass', 'clear of the glass by 0.3 mm: their real intersection must be empty')
    // the cork: tapered 8% (chosen), its diameter at the lip equal to the neck's bore there, 15 mm in, 10 mm out
    const kTaper = 0.08, inDepth = vial ? 12 * MM : 15 * MM, outH = vial ? 8 * MM : 10 * MM
    const rc = y => v.rni + (y - v.top) * kTaper
    const ck = [[0, v.top - inDepth], [rc(v.top - inDepth), v.top - inDepth], [rc(v.top + outH) - 0.6 * MM, v.top + outH - 0.6 * MM], [rc(v.top + outH) - 1.2 * MM, v.top + outH], [0, v.top + outH]]
    // the cork goes in only as far as its taper meets the lip: above that it widens over the bead
    b.lathe('cork', 'wood-end', ck.reverse(), {segments: [24, 12][lod], smooth: 40})
    b.touches('cork', 'glass', 'pressed into the neck: it meets the lip all round')
    b.allowOverlap('cork', 'liquid', 'boxes only')
    b.allowOverlap('cork', 'string', 'boxes only: the twine is round the neck below the cork\'s top')
    if (!vial && lod === 0) {
        // twine bound round the neck (one closed ring, LOD 0)
        b.run({op: 'primitive', type: 'torus', name: 'string', radius: 13 * MM + 0.8 * MM, tubeRadius: 0.8 * MM, segments: 32, tubeSegments: 6, position: [0, 100 * MM, 0]})
        b.add('string', 'rope'); b.smooth.set('string', 60)
        b.touches('string', 'glass', 'bound round the neck')
    } else if (!vial) b.dropSlot('rope', 'the 1.6 mm twine is under a pixel at 6 m')
    if (vial) {
        // the turned foot: a disc with a bead, its socket 16.4 mm across (0.2 mm play round the tube), 10 mm deep
        const R = 8 * MM, Rf = 18 * MM, Hf = 22 * MM
        const foot = [[0, FOOT], [R + 0.2 * MM, FOOT], [R + 0.2 * MM, Hf], [R + 2 * MM, Hf], [Rf - 4 * MM, Hf - 2 * MM], [Rf - 2 * MM, 8 * MM], [Rf, 5 * MM], [Rf, 1 * MM], [Rf - 1 * MM, 0], [0, 0]]
        b.lathe('foot', 'wood-raw', foot.reverse(), {segments: [32, 16][lod], smooth: 35})
        b.touches('glass', 'foot', 'the tube stands in the socket on its rounded bottom')
        b.touches('liquid', 'foot', 'boxes only')
        b.landmark('the tube stands on the socket floor', 'glass', 'min', 'y', FOOT, 0.05 * MM)
        b.landmark('tube 16 mm across', 'glass', 'size', 'x', 16 * MM + 2 * 1.2 * MM, 0.3 * MM) // the bead stands 1.2 mm out
        b.landmark('tube 150 mm long', 'glass', 'size', 'y', 150 * MM, 0.5 * MM)
    } else {
        b.landmark('outside Ø 64 mm', 'glass', 'size', 'x', 64 * MM, 0.5 * MM)
        b.landmark('height 110 mm', 'glass', 'size', 'y', 110 * MM, 1 * MM)
        b.landmark('stands on its base', 'glass', 'min', 'y', 0, 0.01 * MM)
        b.sectionWidth('neck Ø 26 mm', 'glass', 62 * MM, 'x', 26 * MM, 0.3 * MM)
    }
    // the inside's volume (a closed lathe of the inner profile, measured) and the fill
    const inner = [...v.inn, [0, v.top]]
    b.verify(vial ? 'inside volume (reported)' : 'inside volume >= 100 mL', [{op: 'lathe', name: '__inside', profile: [...inner].reverse(), axis: 'y', segments: seg},
        {op: 'measure', mode: 'topology', object: ['__inside', 'liquid']}, {op: 'delete', object: '__inside'}], r => {
        const d = r[1]?.data ?? [], vin = Math.abs(d.find(x => x.name === '__inside')?.volume ?? 0), vl = d.find(x => x.name === 'liquid')?.volume ?? 0
        return [{label: 'inside', got: `${(vin * 1e6).toFixed(1)} mL`, want: vial ? 'reported' : '>= 100', ok: vial || vin >= 100e-6},
            {label: 'liquid', got: `${(vl * 1e6).toFixed(1)} mL = ${(100 * vl / vin).toFixed(1)}%`, want: '70 ±3%', ok: Math.abs(vl / vin - 0.7) <= 0.03}]
    })
    b.budget([4800, 1600][lod])
    return b
}
