/**
 * gas-station: a fuel canopy over 2 x 2 islands of set 3's fuel dispenser, and a kiosk (town-set.spec.md 1.5).
 * Canopy (AAFES Fuel System Standard Design, two bays fewer): 12'-5" + 32' + 12'-5" along x by 12'-5" + 24' + 12'-5"
 * along z, out to out of the fascia (17.32 x 14.88 m); clearance 15'-6" (4724) from the forecourt to the fascia's bottom
 * and the deck; fascia 4'-0" (1219), white, with a blank accent band; one column per island, on a pad butted to the
 * island's +x end (question 5: set 3 untouched). The kiosk 6.0 m behind the canopy. Variant `rural`: one island under a
 * 7.57 m square canopy on two columns, a 6 x 6 m kiosk.
 *
 * Origin: the centre of the forecourt slab under the canopy; front +z (the street), the kiosk at the back.
 */
import {MM, IN} from '../lib.mjs'
import {T as KIT_T, DOOR as KIT_DOOR} from '../kit/kit.mjs'
import * as fuelPump from '../fuel-pump/fuel-pump.mjs'
import * as kitDoor from '../door/door.mjs'
import {Parts} from '../town/common.mjs'
import {probe, finishProbes} from '../castle/kit.mjs'
import {finishTerrace} from '../town/terrace-checks.mjs'

const FT = 12 * IN
export const meta = {id: 'gas-station', label: 'Gas station (canopy, islands, kiosk)', originPart: 'forecourt',
    colors: {concrete: '#b5b2aa', 'paint-red': '#b3261e', aluminium: '#c9ccce'},
    variants: {standard: {params: {}}, rural: {params: {rural: true}}}}

const SLAB = 0.10, CLEAR = (15 * 12 + 6) * IN, FASCIA = 4 * FT // the forecourt; AAFES clearance and fascia
const COL = 0.30, PAD = [0.6, 0.15, 1.2], GIRDER = 0.45, PURLIN = 0.20, SOFFIT = 0.02, ROOFDECK = 0.05, FT_T = 0.05 // (chosen)
const ISLAND = 3.0 // set 3's island length

export function build(b) {
    const lod = b.lod, R = new Parts(b), rural = !!b.params.rural
    const over = (12 + 5 / 12) * FT
    const bayX = rural ? 0 : 32 * FT, bayZ = rural ? 0 : 24 * FT
    const HX = over + bayX / 2, HZ = over + bayZ / 2 // the fascia's outer faces: half sizes
    const gx = rural ? [-(ISLAND / 2 + PAD[0] / 2), ISLAND / 2 + PAD[0] / 2] : [-bayX / 2, bayX / 2], gz = rural ? [0] : [-bayZ / 2, bayZ / 2]
    const yF0 = SLAB + CLEAR, yF1 = yF0 + FASCIA // the fascia's bottom and top
    const yG0 = yF0 + SOFFIT, yG1 = yG0 + GIRDER, yP1 = yG1 + PURLIN, yR1 = yP1 + ROOFDECK
    // ---- the forecourt slab under the canopy (the origin part) ----
    R.box('forecourt', 'concrete', [-HX, 0, -HZ], [HX, SLAB, HZ])
    // ---- islands (set 3's dispensers, placed whole), pads, columns on base plates ----
    const islands = [] // [cx, cz] of each island
    if (rural) islands.push([0, 0])
    else for (const x of gx) for (const z of gz) islands.push([x - PAD[0] / 2 - ISLAND / 2, z])
    const pumps = []
    islands.forEach(([cx, cz], i) => {
        b.place(fuelPump, `pump-${i}`, {move: [cx, SLAB, cz]})
        R.group(`pump-${i}/*`, [cx - ISLAND / 2, SLAB, cz - 0.6], [cx + ISLAND / 2, SLAB + 2.55, cz + 0.6])
        pumps.push(`pump-${i}`)
    })
    const cols = []
    const colAt = rural ? gx.map(x => [x, 0]) : gx.flatMap(x => gz.map(z => [x, z]))
    colAt.forEach(([x, z], i) => {
        R.box(`pad-${i}`, 'concrete', [x - PAD[0] / 2, SLAB, z - PAD[2] / 2], [x + PAD[0] / 2, SLAB + PAD[1], z + PAD[2] / 2], {round: lod === 0 ? 0.04 : 0, roundSegments: 3})
        // (LOD 2: the 20 mm base plate goes, the column stands on the pad)
        const yc = SLAB + PAD[1] + (lod < 2 ? 0.02 : 0)
        if (lod < 2) { R.box(`plate-${i}`, 'steel-dark', [x - 0.225, SLAB + PAD[1], z - 0.225], [x + 0.225, yc, z + 0.225]); b.contact(`plate-${i}`, `pad-${i}`) }
        R.box(`column-${i}`, 'paint-white', [x - COL / 2, yc, z - COL / 2], [x + COL / 2, yG0, z + COL / 2])
        b.contact(`column-${i}`, lod < 2 ? `plate-${i}` : `pad-${i}`)
        cols.push(`column-${i}`)
    })
    // a rural pad's -x end butts the island's +x end; the other pad stands at the island's -x end
    // ---- the canopy: girders along x on the columns, purlins along z on them, the roof deck, the soffit under the
    // girders (panel joints as 1 mm steps at LOD 0) with flush lights, the fascia all round with its accent band ----
    const xi = HX - FT_T, zi = HZ - FT_T // the fascia's inside faces
    for (const [j, z] of (rural ? [0] : gz).entries()) R.box(`girder-${j}`, 'steel-dark', [-xi, yG0, z - 0.1], [xi, yG1, z + 0.1])
    const ps = [], np = Math.max(2, Math.round(2 * xi / 1.5))
    for (let k = 0; k <= np; k++) { const x = -xi + 0.05 + (2 * xi - 0.1) * k / np; ps.push(R.box(`purlin-${k}`, 'steel-dark', [x - 0.05, yG1, -zi], [x + 0.05, yP1, zi])) }
    if (lod < 2) R.join('purlins', ps); else { for (const n of ps) { b.run({op: 'delete', object: n}); R.boxes.delete(n) } b.objects = b.objects.filter(n => !ps.includes(n)); for (const [s2, ns] of b.slots) b.slots.set(s2, ns.filter(n => !ps.includes(n))); b.checks.closed = b.checks.closed.filter(n => !ps.includes(n)) }
    // LOD 2 (266 mm a pixel, behind the fascia and over the deck): the purlins go, the roof deck lies on the girders
    const yRd0 = lod < 2 ? yP1 : yG1
    R.box('roof-deck', 'paint-white', [-xi, yRd0, -zi], [xi, yRd0 + ROOFDECK, zi])
    const ribs = lod === 0 ? Math.round(2 * zi / 0.6) : 0, sec = [[-zi, yF0 + SOFFIT], [zi, yF0 + SOFFIT]]
    if (ribs) { for (let k = ribs; k >= 0; k--) { const z = -zi + 2 * zi * k / ribs; sec.push([z, yF0 + 0.001 * (k % 2)]) } } else sec.push([zi, yF0], [-zi, yF0])
    // the soffit: a prism along x whose underside steps 1 mm at each 0.6 m panel joint (LOD 0)
    const soff = ribs ? [[-zi, yF0 + SOFFIT], [zi, yF0 + SOFFIT], ...Array.from({length: ribs}, (_, k) => { const za = zi - 2 * zi * k / ribs, zb = zi - 2 * zi * (k + 1) / ribs, y = yF0 + (k % 2 ? 0.001 : 0); return [[za, y], [zb, y]] }).flat()] : [[-zi, yF0 + SOFFIT], [zi, yF0 + SOFFIT], [zi, yF0], [-zi, yF0]]
    void sec
    b.prismX('soffit', 'paint-white', soff, -xi, xi); R.add('soffit', [-xi, yF0, -zi], [xi, yF0 + SOFFIT, zi])
    // holes round the columns, and the lights (flush, 0.6 x 0.6, two a bay)
    const lights = []
    const lx = rural ? [-1.5, 1.5] : [-6.5, -2.2, 2.2, 6.5], lz = rural ? [-1.9, 1.9] : [-5.4, 0, 5.4]
    for (const x of lx) for (const z of lz) lights.push([x, z])
    b.cut('soffit', [...colAt.map(([x, z], i) => R.cutter(`soffit-col-${i}`, [x - COL / 2, yF0 - 0.002, z - COL / 2], [x + COL / 2, yG0 + 0.002, z + COL / 2])),
        ...(lod < 2 ? lights.map(([x, z], i) => R.cutter(`soffit-light-${i}`, [x - 0.3, yF0 - 0.002, z - 0.3], [x + 0.3, yG0 + 0.002, z + 0.3])) : [])])
    // flush in the soffit (LOD 0-1); at LOD 2 a 2 mm panel on its face (the cut-outs cost more than they show at 300 m)
    const ls = lights.map(([x, z], i) => lod < 2 ? R.box(`light-${i}`, 'led', [x - 0.3, yF0 + 0.001, z - 0.3], [x + 0.3, yG0, z + 0.3]) : R.box(`light-${i}`, 'led', [x - 0.3, yF0 - 0.002, z - 0.3], [x + 0.3, yF0, z + 0.3]))
    R.join('lights', ls)
    // the fascia: four panels, the band 10 mm proud at mid height, a box gutter inside along the front and back
    R.box('fascia-f', 'paint-white', [-HX, yF0, zi], [HX, yF1, HZ]); R.box('fascia-b', 'paint-white', [-HX, yF0, -HZ], [HX, yF1, -zi])
    R.box('fascia-l', 'paint-white', [-HX, yF0, -zi], [-xi, yF1, zi]); R.box('fascia-r', 'paint-white', [xi, yF0, -zi], [HX, yF1, zi])
    const yb = (yF0 + yF1) / 2
    for (const [k, mn, mx] of [['f', [-HX - 0.01, yb - 0.125, HZ], [HX + 0.01, yb + 0.125, HZ + 0.01]], ['b', [-HX - 0.01, yb - 0.125, -HZ - 0.01], [HX + 0.01, yb + 0.125, -HZ]], ['l', [-HX - 0.01, yb - 0.125, -HZ], [-HX, yb + 0.125, HZ]], ['r', [HX, yb - 0.125, -HZ], [HX + 0.01, yb + 0.125, HZ]]]) R.box(`band-${k}`, 'paint-red', mn, mx)
    R.join('fascia-band', ['band-f', 'band-b', 'band-l', 'band-r'])
    if (lod < 2) for (const [k, s] of [['f', 1], ['b', -1]]) R.box(`gutter-${k}`, 'steel-dark', [-xi, yRd0 + ROOFDECK, s > 0 ? zi - 0.2 : -zi], [xi, yRd0 + ROOFDECK + 0.15, s > 0 ? zi : -zi + 0.2])
    // ---- the kiosk: block walls, an aluminium storefront with a door pair, a canopy over the doors, a parapet with a
    // coping, a roof unit; the kit door and an obscured back-office window at the back; a counter and shelves inside ----
    const KW = rural ? 6.0 : 12.0, KD = rural ? 6.0 : 8.0, KH = 4.0, PAR = 0.6, BLK = 0.2
    const kz1 = -HZ - 6.0, kz0 = kz1 - KD, kx = KW / 2
    R.box('kiosk-slab', 'concrete', [-kx, 0, kz0], [kx, SLAB, kz1])
    const sfW = rural ? 3.6 : 7.5 // the storefront's width, centred
    const wall = (n, mn, mx) => R.box(n, 'concrete', mn, mx)
    wall('k-wall-l', [-kx, SLAB, kz0], [-kx + BLK, KH + PAR, kz1]); wall('k-wall-r', [kx - BLK, SLAB, kz0], [kx, KH + PAR, kz1])
    wall('k-wall-b', [-kx + BLK, SLAB, kz0], [kx - BLK, KH + PAR, kz0 + BLK])
    wall('k-wall-fl', [-kx + BLK, SLAB, kz1 - BLK], [-sfW / 2, KH + PAR, kz1]); wall('k-wall-fr', [sfW / 2, SLAB, kz1 - BLK], [kx - BLK, KH + PAR, kz1])
    wall('k-wall-fh', [-sfW / 2, KH - 0.6, kz1 - BLK], [sfW / 2, KH + PAR, kz1]) // the header over the storefront
    // split-face block: 200 mm courses with 10 mm joints as 3 mm grooves on the outside (LOD 0)
    if (lod === 0) for (const n of ['k-wall-l', 'k-wall-r', 'k-wall-b']) {
        const [mn, mx] = R.boxes.get(n), cuts = []
        for (let y = SLAB + 0.2, i = 0; y < KH + PAR - 0.05; y += 0.2, i++) {
            const g = 0.003
            if (n === 'k-wall-l') cuts.push(R.cutter(`${n}-j${i}`, [mn[0] - 0.002, y - 0.005, mn[2] - 0.002], [mn[0] + g, y + 0.005, mx[2] + 0.002]))
            if (n === 'k-wall-r') cuts.push(R.cutter(`${n}-j${i}`, [mx[0] - g, y - 0.005, mn[2] - 0.002], [mx[0] + 0.002, y + 0.005, mx[2] + 0.002]))
            if (n === 'k-wall-b') cuts.push(R.cutter(`${n}-j${i}`, [mn[0] - 0.002, y - 0.005, mn[2] - 0.002], [mx[0] + 0.002, y + 0.005, mn[2] + g]))
        }
        b.cut(n, cuts)
    }
    R.box('k-roof', 'concrete', [-kx + BLK, KH - 0.25, kz0 + BLK], [kx - BLK, KH, kz1 - BLK])
    for (const [k, mn, mx] of [['l', [-kx - 0.03, KH + PAR, kz0 - 0.03], [-kx + BLK + 0.03, KH + PAR + 0.05, kz1 + 0.03]], ['r', [kx - BLK - 0.03, KH + PAR, kz0 - 0.03], [kx + 0.03, KH + PAR + 0.05, kz1 + 0.03]], ['b', [-kx + BLK + 0.03, KH + PAR, kz0 - 0.03], [kx - BLK - 0.03, KH + PAR + 0.05, kz0 + BLK + 0.03]], ['f', [-kx + BLK + 0.03, KH + PAR, kz1 - BLK - 0.03], [kx - BLK - 0.03, KH + PAR + 0.05, kz1 + 0.03]]]) R.box(`coping-${k}`, 'aluminium', mn, mx)
    R.join('coping', ['coping-l', 'coping-r', 'coping-b', 'coping-f'])
    if (lod < 2) R.box('rtu-curb', 'steel-dark', [-0.8, KH, kz0 + 2.0], [0.8, KH + 0.2, kz0 + 3.1])
    R.box('rtu', 'aluminium', [-0.75, KH + (lod < 2 ? 0.2 : 0), kz0 + 2.05], [0.75, KH + 1.3, kz0 + 3.05]) // (LOD 2: on the roof, its curb in it)
    // the storefront: the door pair's bay in the middle, glazed bays either side (mullions 50 x 150, a transom at 2.4 m)
    const yT = 2.4, yTop = KH - 0.6, sfz = [kz1 - 0.15, kz1], mw = 0.05, DW = 36 * IN, DH = 84 * IN
    const dB = 2 * DW + 3 * 0.003 + 2 * 0.05 + mw // the door bay between mullion centres: two leaves, gaps, two stiles
    const nSide = rural ? 1 : 2, sw = (sfW - dB) / 2 / nSide
    const xs = [-sfW / 2]; for (let k = 1; k <= nSide; k++) xs.push(-sfW / 2 + k * sw); xs.push(dB / 2); for (let k = 1; k <= nSide; k++) xs.push(dB / 2 + k * sw)
    const mul = [], gls = []
    xs.forEach((x, k) => mul.push(R.box(`mullion-${k}`, 'aluminium', [Math.max(-sfW / 2, x - mw / 2), SLAB, sfz[0]], [Math.min(sfW / 2, x + mw / 2), yTop, sfz[1]])))
    for (let k = 0; k < xs.length - 1; k++) {
        const a = xs[k] + mw / 2 * (k === 0 ? 2 : 1) - (k === 0 ? mw / 2 : 0), c = xs[k + 1] - mw / 2
        if (k === nSide) continue // the door bay
        mul.push(R.box(`sill-${k}`, 'aluminium', [a, SLAB, sfz[0]], [c, SLAB + 0.1, sfz[1]]), R.box(`trans-${k}`, 'aluminium', [a, yT, sfz[0]], [c, yT + 0.1, sfz[1]]))
        gls.push(R.box(`sfg-${k}`, 'glass', [a, SLAB + 0.1, kz1 - 0.08], [c, yT, kz1 - 0.074]), R.box(`sfg-t${k}`, 'glass', [a, yT + 0.1, kz1 - 0.08], [c, yTop, kz1 - 0.074]))
    }
    const bayA = -dB / 2 + mw / 2, bayC = dB / 2 - mw / 2
    const lA = -DW - 0.0015, lC = DW + 0.0015
    mul.push(R.box('d-stile-l', 'aluminium', [bayA, SLAB, sfz[0]], [lA - 0.003, SLAB + DH + 0.003, sfz[1]]), R.box('d-stile-r', 'aluminium', [lC + 0.003, SLAB, sfz[0]], [bayC, SLAB + DH + 0.003, sfz[1]]))
    mul.push(R.box('d-head', 'aluminium', [bayA, SLAB + DH + 0.003, sfz[0]], [bayC, SLAB + DH + 0.103, sfz[1]]))
    gls.push(R.box('d-transom-glass', 'glass', [bayA, SLAB + DH + 0.103, kz1 - 0.08], [bayC, yTop, kz1 - 0.074]))
    R.join('storefront-glass', gls) // (the frame members stay separate parts: joined touching shells fed the motion check's union a false clash)
    for (const [k, x0, x1, hx] of [['l', lA, lA + DW, lA - 0.0015], ['r', lC - DW, lC, lC + 0.0015]]) {
        const n = `k-door-${k}`, z0 = kz1 - 0.12, z1 = kz1 - 0.075
        R.box(n, 'aluminium', [x0, SLAB + 0.003, z0], [x1, SLAB + DH, z1])
        b.cut(n, [R.cutter(`${n}-lite`, [x0 + 0.1, SLAB + 0.25, z0 - 0.002], [x1 - 0.1, SLAB + DH - 0.1, z1 + 0.002])])
        R.box(`${n}-glass`, 'glass', [x0 + 0.1, SLAB + 0.25, (z0 + z1) / 2 - 0.003], [x1 - 0.1, SLAB + DH - 0.1, (z0 + z1) / 2 + 0.003])
        b.attach(`${n}-glass`, n)
        // the leaves swing out (an exit door), on their outer stiles
        b.moves(n, [hx, 0, z1], 'y', (k === 'l' ? [-30, -60, -90] : [30, 60, 90]))
    }
    // a canopy over the doors on two tie rods
    const cz = kz1 + 1.5, cx0 = (bayA + bayC) / 2 - 1.5, cx1 = (bayA + bayC) / 2 + 1.5
    R.box('k-canopy', 'aluminium', [cx0, 3.05, kz1], [cx1, 3.2, cz])
    if (lod < 2) for (const [k, x] of [['l', cx0 + 0.1], ['r', cx1 - 0.1]]) b.prismX(`tie-${k}`, 'steel-dark', [[kz1, 3.95], [kz1, 4.0], [cz - 0.05, 3.2], [cz - 0.1, 3.2]], x - 0.01, x + 0.01), R.add(`tie-${k}`, [x - 0.01, 3.2, kz1], [x + 0.01, 4.0, cz - 0.05])
    // the back: the kit door and an obscured back-office window
    const ro = KIT_DOOR.ro, bdx = kx - 1.5
    b.cut('k-wall-b', [R.cutter('k-door-ro', [bdx - ro[0] / 2, SLAB, kz0 - 0.002], [bdx + ro[0] / 2, SLAB + ro[1], kz0 + BLK + 0.002]),
        R.cutter('k-win-ro', [-kx + 1.5, 1.2, kz0 - 0.002], [-kx + 2.7, 2.2, kz0 + BLK + 0.002])])
    b.place(kitDoor, 'k-back-door', {rotY: 2, move: [bdx, SLAB, kz0 + KIT_T / 2]})
    R.group('k-back-door/*', [bdx - ro[0] / 2 - 0.06, SLAB, kz0 - 0.05], [bdx + ro[0] / 2 + 0.06, SLAB + ro[1] + 0.06, kz0 + BLK + 0.01])
    R.box('k-win-frame-l', 'aluminium', [-kx + 1.5, 1.2, kz0 + 0.05], [-kx + 1.55, 2.2, kz0 + 0.15]); R.box('k-win-frame-r', 'aluminium', [-kx + 2.65, 1.2, kz0 + 0.05], [-kx + 2.7, 2.2, kz0 + 0.15])
    R.box('k-win-frame-t', 'aluminium', [-kx + 1.55, 2.15, kz0 + 0.05], [-kx + 2.65, 2.2, kz0 + 0.15]); R.box('k-win-frame-s', 'aluminium', [-kx + 1.55, 1.2, kz0 + 0.05], [-kx + 2.65, 1.25, kz0 + 0.15])
    R.join('k-win-frame', ['k-win-frame-l', 'k-win-frame-r', 'k-win-frame-t', 'k-win-frame-s'])
    R.box('k-win-glass', 'glass-etched', [-kx + 1.55, 1.25, kz0 + 0.097], [-kx + 2.65, 2.15, kz0 + 0.103])
    R.overlap('k-win-glass', 'k-win-frame', 'the pane sits in the frame\'s rebate')
    // inside: a sales counter, gondola shelves (LOD 0-1); the ceiling under the roof slab
    R.box('k-ceiling', 'plaster', [-kx + BLK, KH - 0.27, kz0 + BLK], [kx - BLK, KH - 0.25, kz1 - BLK])
    if (lod < 2) {
        R.box('counter', 'paint-white', [kx - 3.2, SLAB, kz1 - 2.2], [kx - 1.0, SLAB + 1.0, kz1 - 1.6])
        const sh = []
        for (const [k, x] of (rural ? [-1.2] : [-4.0, -2.0, 0.0]).entries()) sh.push(R.box(`shelf-${k}`, 'aluminium', [x - 0.45, SLAB, kz0 + 2.0], [x + 0.45, SLAB + 1.6, kz1 - 3.0]))
        R.join('shelves', sh)
    }
    // the pylon sign at the forecourt's front corner: a plinth, two posts, a box with two blank faces
    const pyx = HX + 1.5, pyz = HZ + 1.0
    R.box('pylon-base', 'concrete', [pyx - 0.6, 0, pyz - 0.25], [pyx + 0.6, 0.3, pyz + 0.25])
    if (lod < 2) for (const [k, x] of [['l', pyx - 0.4], ['r', pyx + 0.4]]) R.box(`pylon-post-${k}`, 'steel-dark', [x - 0.05, 0.3, pyz - 0.05], [x + 0.05, 1.2, pyz + 0.05])
    else R.box('pylon-post', 'steel-dark', [pyx - 0.45, 0.3, pyz - 0.05], [pyx + 0.45, 1.2, pyz + 0.05]) // LOD 2: the two posts as their outline
    R.box('pylon-box', 'paint-white', [pyx - 0.6, 1.2, pyz - 0.15], [pyx + 0.6, 2.4, pyz + 0.15])
    R.box('pylon-face-f', 'paint-red', [pyx - 0.55, 1.25, pyz + 0.15], [pyx + 0.55, 2.35, pyz + 0.16]); R.box('pylon-face-b', 'paint-red', [pyx - 0.55, 1.25, pyz - 0.16], [pyx + 0.55, 2.35, pyz - 0.15])
    // ---- checks (spec 3) ----
    b.landmark('clearance 15\'-6" (4724) from the forecourt to the fascia\'s bottom', 'fascia-f', 'min', 'y', yF0, 1 * MM)
    b.landmark('and to the deck (the soffit\'s underside)', 'soffit', 'min', 'y', yF0, 1 * MM)
    b.landmark('fascia 4\'-0" (1219)', 'fascia-f', 'size', 'y', FASCIA, 1 * MM)
    b.landmark(`canopy out to out along x: ${(2 * HX / MM).toFixed(0)}`, 'fascia-f', 'size', 'x', 2 * HX, 2 * MM)
    b.landmark(`canopy out to out along z: ${(2 * HZ / MM).toFixed(0)}`, 'fascia-l', 'size', 'z', 2 * zi, 2 * MM)
    b.landmark('the front fascia\'s outer face (half the depth)', 'fascia-f', 'max', 'z', HZ, 1 * MM)
    if (!rural) {
        b.landmark('column centres 9754 apart along x', 'column-2', 'centre', 'x', bayX / 2, 1 * MM)
        b.landmark('column centres 7315 apart along z', 'column-1', 'centre', 'z', bayZ / 2, 1 * MM)
    }
    b.verify('each dispenser stands wholly under the deck', [{op: 'measure', mode: 'bounds'}], r => {
        const bs = r[0].data, out = []
        for (const p of pumps) { const ps = bs.filter(x => x.name.startsWith(`${p}/`)); const x0 = Math.min(...ps.map(q => q.min[0])), x1 = Math.max(...ps.map(q => q.max[0])), z0 = Math.min(...ps.map(q => q.min[2])), z1 = Math.max(...ps.map(q => q.max[2])); out.push({label: p, got: `x ${x0.toFixed(2)}..${x1.toFixed(2)}, z ${z0.toFixed(2)}..${z1.toFixed(2)}`, want: `inside ±${xi.toFixed(2)}, ±${zi.toFixed(2)}`, ok: x0 > -xi && x1 < xi && z0 > -zi && z1 < zi}) }
        return out
    })
    // cars beside each island's sides (fuelling positions) and trucks along each lane
    islands.forEach(([cx, cz], i) => {
        for (const s of [-1, 1]) { const z0 = cz + s * (0.6 + 0.4), z1 = z0 + s * 2.0; probe(b, `a car (2.0 x 1.6 x 5.0 m) beside island ${i}, ${s > 0 ? '+z' : '-z'} side`, [cx - 2.5, SLAB + 0.001, Math.min(z0, z1)], [cx + 2.5, SLAB + 1.6, Math.max(z0, z1)]) }
    })
    const lanes = rural ? [[-3.6, -1.0], [1.0, 3.6]] : [[-2.6, 2.6], [4.5, 7.1], [-7.1, -4.5]]
    lanes.forEach(([z0, z1], i) => probe(b, `a truck (13'-6" = 4115 tall) along lane ${i} clears the canopy`, [-HX - 1, SLAB + 0.001, z0], [HX + 1, SLAB + 13.5 * FT, z1]))
    finishProbes(b)
    // the envelope: from the canopy's -x face to the pylon, the fascia's top, from the kiosk's back (the kit door's
    // brickmould, 32 mm out) to the pylon's base
    const t = {R, env: [HX + 0.01 + pyx + 0.6, yF1, pyz + 0.25 - (kz0 - 0.032)]} // (the fascia's band stands 10 mm out)
    finishTerrace(b, t, {budget: [40000, 14000, 5000]})
    return b
}
