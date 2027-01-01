/**
 * pressure-plate: a floor pressure plate (gameplay-set.spec.md 1.6). A surface-mounted steel frame (four bars, 30 mm
 * high with a 45° ramp on their outer edges, mitred at the corners) round a floor tray; a 0.60 m chequer plate (8 mm,
 * raised lozenges 2 mm high, 25 x 8 mm at 30 mm pitch, LOD 0) on four coil springs, in a 5 mm reveal. At rest its top
 * stands 20 mm above the frame (travel 20 mm: MIL-STD-1472F Figure 21, pedals, 13 to 65 mm); pressed it is flush.
 * Variant `stone`: a 60 mm stone slab in a stone kerb (no tread), for fantasy levels.
 *
 * The springs deform as the plate goes down, so the plate's travel is checked in two poses (10 and 20 mm) with the
 * springs compressed to match; at LOD 1 and 2 (no springs) it is also checked as a slide.
 */
import {MM} from '../lib.mjs'
import {Mesh, put, loft, coilSpring, boundsOf} from '../gameplay-kit/kit.mjs'

export const meta = {id: 'pressure-plate', label: 'Floor pressure plate', variants: {stone: {params: {stone: true}}},
    poses: [{label: 'half pressed (10 mm)', params: {pressed: 0.010}}, {label: 'pressed (20 mm)', params: {pressed: 0.020}}]}

export function build(b) {
    const lod = b.lod, stone = !!b.params.stone, down = b.params.pressed ?? 0
    const P = 0.60, REV = 5 * MM, IN = P / 2 + REV // the plate, the reveal, the frame's inner half width
    const TRAVEL = 0.020, TRAY = 3 * MM
    const FH = stone ? 0.080 : 0.030, FW = stone ? 0.070 : 0.045, PT = stone ? 0.060 : 8 * MM
    const metal = stone ? 'stone' : 'steel-galv' // galvanised chequer plate
    // the frame's section across a bar, from its inner face outward [s, y]: steel ramped 45°, stone kerb with a chamfer
    const sec = stone ? [[0, 0], [FW, 0], [FW, FH - 0.02], [FW - 0.02, FH], [0, FH]] : [[0, 0], [FW, 0], [FW - FH, FH], [0, FH]]
    const bars = []
    for (const [i, name] of ['n', 'e', 's', 'w'].entries()) {
        // a bar along its side, mitred: a section point s out from the inner edge reaches IN + s along the bar each way
        const place = ([s, y], end) => { const along = end * (IN + s), out = IN + s; return [[along, y, out], [out, y, -along], [-along, y, -out], [-out, y, along]][i] }
        const m = loft([sec.map(p => place(p, -1)), sec.map(p => place(p, 1))])
        put(b, `frame-${name}`, metal, m, {smooth: 20}); bars.push(`frame-${name}`)
        b.landmark(`frame ${name} on the ground`, `frame-${name}`, 'min', 'y', 0, 0.01 * MM)
    }
    for (let i = 0; i < 4; i++) b.touches(bars[i], bars[(i + 1) % 4], 'mitred corner')
    b.box('base', metal, [-IN, 0, -IN], [IN, TRAY, IN])
    for (const f of bars) b.touches('base', f, 'the tray between the frame bars')
    // the plate: at rest its top TRAVEL above the frame's top; pressed by `down`
    const yTop = FH + TRAVEL - down, yBot = yTop - PT
    b.box('plate', metal, [-P / 2, yBot, -P / 2], [P / 2, yTop, P / 2], {round: lod === 0 ? (stone ? 4 * MM : 1 * MM) : 0, roundSegments: stone ? 2 : 1})
    for (const f of bars) b.allowOverlap('plate', f, 'boxes only: in the frame\'s opening, a 5 mm reveal all round (checked below)')
    const moving = ['plate']
    // the tread (LOD 0, steel): raised lozenges 25 x 8 x 2 mm at 30 mm pitch, alternately turned ±45° (chequer plate)
    if (!stone && lod === 0) {
        const m = new Mesh(), L = 0.0125, Wd = 0.004, Hh = 0.002, n = 20
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
            const cx = -P / 2 + 0.015 + 0.030 * i, cz = -P / 2 + 0.015 + 0.030 * j, a = (i + j) % 2 ? Math.PI / 4 : -Math.PI / 4
            const u = [Math.cos(a), Math.sin(a)], w = [-u[1], u[0]], at = (s, t, y) => [cx + u[0] * s + w[0] * t, y, cz + u[1] * s + w[1] * t]
            const y0 = yTop - 0.3 * MM, y1 = yTop + Hh
            const v = [m.v(at(L, 0, y0)), m.v(at(0, Wd, y0)), m.v(at(-L, 0, y0)), m.v(at(0, -Wd, y0)), m.v(at(0.6 * L, 0, y1)), m.v(at(-0.6 * L, 0, y1))]
            // a ridged lozenge: the base, two ends, two sides (each edge used once each way; put winds it outward)
            m.f(v[0], v[1], v[2], v[3]).f(v[1], v[0], v[4]).f(v[2], v[1], v[4], v[5]).f(v[3], v[2], v[5]).f(v[0], v[3], v[5], v[4])
        }
        put(b, 'tread', metal, m, {smooth: 20})
        b.attach('tread', 'plate'); moving.push('tread')
        b.allowOverlap('tread', 'plate', 'raised from the plate (rolled in one with it): sunk 0.3 mm into it')
        for (const f of bars) b.allowOverlap('tread', f, 'boxes only')
    }
    // the springs (LOD 0): four coil springs (coil Ø 30, wire Ø 4, 3 turns: chosen) from the tray to the plate
    if (lod === 0) {
        for (const [k, [x, z]] of [[-1, -1], [1, -1], [1, 1], [-1, 1]].entries()) {
            const {m} = coilSpring(x * 0.2, z * 0.2, 0.015, 0.002, 3, TRAY, yBot, {perTurn: 16, sides: 8})
            put(b, `spring-${k}`, 'steel-dark', m, {smooth: 50})
            b.touches(`spring-${k}`, 'base', 'stands on the tray'); b.touches(`spring-${k}`, 'plate', 'carries the plate')
        }
    } else b.dropSlot('steel-dark', 'the springs (black spring steel) are hidden under the plate (under a pixel at 6 m between plate and frame)')
    // checks
    b.landmark(down ? `the plate's top ${((TRAVEL - down) / MM).toFixed(0)} mm above the frame` : 'the plate stands 20 mm proud of the frame at rest', 'plate', 'max', 'y', FH + TRAVEL - down, 0.5 * MM)
    boundsOf(b, 'the reveal round the plate (5 mm each side)', ['plate', ...bars], B => {
        const g = [B.plate.min[0] - B['frame-w'].max[0], B['frame-e'].min[0] - B.plate.max[0], B.plate.min[2] - B['frame-s'].max[2], B['frame-n'].min[2] - B.plate.max[2]]
        return {got: g.map(v => (v / MM).toFixed(2)).join(', '), want: '5.00 ±0.5 each', ok: g.every(v => Math.abs(v - REV) <= 0.5 * MM)}
    })
    // the plate's travel: the springs deform with it (left out of the motion check); the poses check them compressed
    if (!down) b.slides('plate', [0, -1, 0], [0.010, TRAVEL], {ignore: [0, 1, 2, 3].map(k => `spring-${k}`)})
    else b.separate.add('plate')
    b.envelope([2 * (IN + FW), yTop + (moving.includes('tread') ? 0.002 : 0), 2 * (IN + FW)], 0.5 * MM)
    b.budget([stone ? 3500 : 9000, 400, 200][lod])
    return b
}
