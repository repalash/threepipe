/**
 * kitchen-worktop: a 38 mm worktop 600 deep over a run of base cabinets, top at 908 (interior-set.spec.md 1.5), with
 * an inset single-bowl sink and drainer and a single-lever deck mixer. The sink's cut-out (840 x 480) goes through the
 * board; the stainless rim (860 x 500, a 4 mm sheet with rounded edges) sits on the top with the bowl (340 x 400 x
 * 180, a 1.5 mm shell) welded into its opening and hanging through the cut-out, a waste plug in the bowl, pressed
 * ribs on the drainer, the mixer on the rim's back ledge with its outlet over the bowl's centre. The run frame.
 * Params: `length` (0.6..4.2 in 0.3 steps), `sink` (the bowl's centre x, or null for none), `sinkSide` (the drainer
 * 'right' or 'left' of the bowl).
 */
import {MM, spline} from '../lib.mjs'
import {CARCASS_TOP, TOP_T, TOP_D, TOP_Y} from '../interior/kitchen.mjs'

export const meta = {id: 'kitchen-worktop', label: 'Kitchen worktop with sink and tap', origin: 'wall', ground: false}

// the sink (chosen): rim 860 x 500 from 40 behind the... front edge 60 back from the worktop's front, bowl 340 x 400 x 180
export const SINK = {rimW: 0.86, rimD: 0.5, rimZ: 0.04, rimT: 4 * MM, bowlW: 0.34, bowlD: 0.4, bowlZ: 0.1, bowlH: 0.18, shell: 1.5 * MM, cut: [0.84, 0.48]}
export const TAP = {z: 0.07, reach: 0.23, outlet: 0.22}

export function build(b) {
    const lod = b.lod, p = b.params
    const L = p.length ?? 2.4, sx = p.sink === undefined ? -0.3 : p.sink, side = p.sinkSide ?? 'right', ds = side === 'right' ? 1 : -1
    b.box('top', 'worktop', [-L / 2, CARCASS_TOP, 0], [L / 2, TOP_Y, TOP_D], {round: 2 * MM, roundSegments: 2})
    let env = [CARCASS_TOP, TOP_Y], spoutTop = 0
    if (sx !== null) {
        const S = SINK, deck = TOP_Y + S.rimT
        // the rim: the bowl at one end, the drainer at the other
        const rx0 = ds > 0 ? sx - S.bowlW / 2 - 0.06 : sx + S.bowlW / 2 + 0.06 - S.rimW, rx1 = rx0 + S.rimW
        const rz = [S.rimZ, S.rimZ + S.rimD]
        const cx = (rx0 + rx1) / 2, cz = (rz[0] + rz[1]) / 2
        b.box('cutout', null, [cx - S.cut[0] / 2, CARCASS_TOP - 2 * MM, cz - S.cut[1] / 2], [cx + S.cut[0] / 2, TOP_Y + 2 * MM, cz + S.cut[1] / 2])
        b.cut('top', ['cutout'])
        b.opening('sink cut-out 840 x 480 through the top', 'top', [cx - S.cut[0] / 2, CARCASS_TOP, cz - S.cut[1] / 2], [cx + S.cut[0] / 2, TOP_Y, cz + S.cut[1] / 2], 'y')
        const bx = [sx - S.bowlW / 2 - S.shell, sx + S.bowlW / 2 + S.shell], bz = [S.bowlZ - S.shell, S.bowlZ + S.bowlD + S.shell]
        b.box('sink-rim', 'stainless', [rx0, TOP_Y, rz[0]], [rx1, deck, rz[1]], {round: 1.5 * MM, roundSegments: 2})
        b.box('rim-hole', null, [bx[0], TOP_Y - 2 * MM, bz[0]], [bx[1], deck + 2 * MM, bz[1]])
        const cut = ['rim-hole']
        if (lod === 0) for (let k = 0; k < 7; k++) { // pressed ribs on the drainer: 2 mm grooves along z
            const x = ds > 0 ? bx[1] + 0.06 + k * 0.045 : bx[0] - 0.06 - k * 0.045, n = `rib-${k}`
            b.box(n, null, [x - 3 * MM, deck - 2 * MM, rz[0] + 0.07], [x + 3 * MM, deck + 2 * MM, rz[1] - 0.07]); cut.push(n)
        }
        b.cut('sink-rim', cut)
        b.contact('sink-rim', 'top')
        // the bowl: a 1.5 mm shell, its walls welded into the rim's opening, hanging through the cut-out
        const by0 = deck - S.bowlH
        // rounded vertical and bottom edges (18 mm): the boxes run up past the deck, rounded, then cut flat at it
        b.box('sink-bowl', 'stainless', [bx[0], by0, bz[0]], [bx[1], deck + 0.03, bz[1]], {round: 18 * MM, roundSegments: 4})
        const inner = lod < 2 ? by0 + S.shell : deck - 5 * MM // LOD 2: the bowl as a 5 mm recess in a solid
        b.box('bowl-in', null, [bx[0] + S.shell, inner, bz[0] + S.shell], [bx[1] - S.shell, deck + 0.05, bz[1] - S.shell], {round: lod < 2 ? 16.5 * MM : 0, roundSegments: 4})
        b.box('bowl-top', null, [bx[0] - 0.01, deck, bz[0] - 0.01], [bx[1] + 0.01, deck + 0.06, bz[1] + 0.01])
        b.cut('sink-bowl', ['bowl-in', 'bowl-top'])
        b.touches('sink-bowl', 'top', 'hangs through the cut-out, clear of its edges')
        b.touches('sink-bowl', 'sink-rim', 'welded into the rim\'s opening')
        if (lod < 2) {
            b.cyl('waste', 'stainless', [sx, by0 + S.shell, (bz[0] + bz[1]) / 2], 45 * MM, 3 * MM, {segments: [24, 12][lod]})
            b.touches('waste', 'sink-bowl', 'on the bowl\'s floor, inside its shell')
        }
        b.landmark('bowl 180 deep from the deck', 'sink-bowl', 'size', 'y', S.bowlH)
        // the mixer: a base and body on the back ledge, a swept spout arching to an outlet over the bowl's centre
        const tz = TAP.z, ty = deck, seg = [20, 10, 6][lod]
        if (lod < 2) {
            b.cyl('tap-base', 'stainless', [sx, ty, tz], 25 * MM, 10 * MM, {segments: seg})
            b.cyl('tap-body', 'stainless', [sx, ty + 10 * MM, tz], 20 * MM, 110 * MM, {segments: seg})
            const sp = [[0, 0.1], [0, 0.24], [0.03, 0.29], [0.1, 0.31], [0.17, 0.30], [0.215, 0.27], [TAP.reach, 0.24], [TAP.reach, TAP.outlet + 0.015]]
            const path = spline(sp, [6, 3][lod]).map(([z, y]) => [sx, ty + y, tz + z])
            spoutTop = Math.max(...path.map(q => q[1])) + 10 * MM
            b.run({op: 'sweep', name: 'tap-spout', path, radius: 10 * MM, steps: [16, 8][lod], capEnds: true})
            b.add('tap-spout', 'stainless')
            b.smooth.set('tap-spout', 40)
            b.cyl('tap-outlet', 'stainless', [sx, ty + TAP.outlet, tz + TAP.reach], 11 * MM, 15 * MM, {segments: seg})
            b.contact('tap-base', 'sink-rim'); b.contact('tap-body', 'tap-base')
            b.allowOverlap('tap-spout', 'tap-body', 'the spout rises out of the body (welded)')
            b.allowOverlap('tap-outlet', 'tap-spout', 'the aerator in the spout\'s end')
            if (lod === 0) {
                b.box('tap-lever', 'stainless', [sx - 6 * MM, ty + 0.1, tz - 0.06], [sx + 6 * MM, ty + 0.112, tz - 0.005])
                b.allowOverlap('tap-lever', 'tap-body', 'the lever in the body\'s top')
                b.allowOverlap('tap-lever', 'tap-spout', 'the lever sits on the spout\'s root')
            }
            b.landmark('tap outlet 220 over the deck', 'tap-outlet', 'min', 'y', ty + TAP.outlet)
            b.landmark('tap outlet over the bowl\'s centre (z)', 'tap-outlet', 'centre', 'z', (bz[0] + bz[1]) / 2, 20 * MM)
            b.landmark('tap outlet over the bowl\'s centre (x)', 'tap-outlet', 'centre', 'x', sx, 1 * MM)
        } else { // LOD 2: a bent box
            b.box('tap-base', 'stainless', [sx - 20 * MM, ty, tz - 20 * MM], [sx + 20 * MM, ty + 0.32, tz + 20 * MM])
            b.box('tap-spout', 'stainless', [sx - 10 * MM, ty + 0.3, tz + 20 * MM], [sx + 10 * MM, ty + 0.32, tz + TAP.reach + 10 * MM])
            b.box('tap-outlet', 'stainless', [sx - 10 * MM, ty + TAP.outlet, tz + TAP.reach - 10 * MM], [sx + 10 * MM, ty + 0.3, tz + TAP.reach + 10 * MM])
            b.contact('tap-base', 'sink-rim'); b.contact('tap-spout', 'tap-base', 'z'); b.contact('tap-spout', 'tap-outlet')
        }
        env = [by0, lod < 2 ? spoutTop : ty + 0.32]
    }
    b.envelope([L, env[1] - env[0], TOP_D])
    b.landmark('top at 908', 'top', 'max', 'y', TOP_Y)
    b.landmark('underside at 870', 'top', 'min', 'y', CARCASS_TOP)
    b.landmark('600 deep', 'top', 'size', 'z', TOP_D)
    b.landmark('back edge on the wall (z 0)', 'top', 'min', 'z', 0, 0.1 * MM)
    b.budget([4000, 1500, 500][lod])
    return b
}
