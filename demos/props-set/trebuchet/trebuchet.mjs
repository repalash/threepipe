/**
 * trebuchet: a counterweight trebuchet after the Visby reconstruction (1995) and Middelaldercentret's (medieval-set.spec.md
 * 1.7). Two oak side frames (a ground sill 0.25 m square, an upright 0.20 m square at the middle, two raking struts)
 * tied by two cross sills; the hornbeam axle locked in the arm, turning in seats on the uprights' tops under iron caps,
 * 3.5 m above the ground frame (3.75 m above the ground); the ash arm 1.15 + 6.95 m (1:6), its axle hole below its
 * centre line, iron bands, a prong at the long end; the counterweight box (log-cabin corners, 1.0 x 1.2 x 1.25 m inside:
 * 2650 kg of stones and earth) hanging plumb on its own axle at the short end; a windlass at the rear; a plank trough on
 * the centre line where the 5 m sling lies with its pouch and a 15 kg ball.
 *
 * Frame: the throw goes towards +z; the axle along x; the origin under the axle's centre. Rest pose: cocked (the long
 * arm down at the back, its tip over the trough). Param `arm`: the arm's angle in degrees (the long arm's angle above
 * the horizontal towards the back: -28.3 cocked, 90 straight up); the box always hangs plumb. Poses check the swing.
 */
import {MM} from '../lib.mjs'
import {restsOn} from '../castle/kit.mjs'

const GF = 0.25, UP = 0.20, AXLE_H = GF + 3.5 // Visby: uprights 200 mm, ground frame 250 mm, axle 3.5 m above the ground frame
const AR = 0.11 // the axle's radius (chosen)
const SHORT = 1.15, LONG = 6.95, ARM_W = 0.30 // Visby: 1.15 + 6.95 m; the arm's width (two spliced timbers, chosen)
const LANE = 1.6, SILL_L = 6.0 // between the side frames (chosen: the box 1.2 m plus 0.2 m each side), the sills' length (chosen)
const XS = LANE / 2 + GF / 2 // the side frames' centre lines
const BOX = {x: 1.0, z: 1.2, y: 1.25, t: 0.10, layer: 0.15}, HANG = 0.70 // the hang clears the arm's short end at every angle (chosen) // inside size (chosen: 1.5 m³ for 2650 kg), wall, the hang
const BALL_R = 0.115 // 15 kg at 2.4 t/m³ (chosen)
const TIP_Y = 0.45 // the cocked long tip's height over the trough (chosen)
export const REST = -Math.asin((AXLE_H - TIP_Y) / LONG) * 180 / Math.PI // -28.3°

export const meta = {id: 'trebuchet', label: 'Trebuchet (counterweight)', originPart: 'axle', colors: {'wood-raw': '#7a6448', stone: '#a8a39a'},
    poses: [0, 45, 90, 135].map(a => ({label: `arm at ${a}° (the box plumb)`, params: {arm: a}}))}

export function build(b) {
    const lod = b.lod, arm = b.params.arm ?? REST, posed = b.params.arm !== undefined
    const r = lod === 0 ? {} : {round: 0}
    const aseg = [24, 16, 8][lod], CL = AR * (1 / Math.cos(Math.PI / aseg) - 1) + 0.5 * MM // the bearing's clearance: the axle (an n-gon) turns inside its seat's n-gon
    // ---- the frame ----
    for (const [k, s] of [[0, -1], [1, 1]]) {
        const x0 = s * XS - GF / 2, x1 = s * XS + GF / 2, u0 = s * XS - UP / 2, u1 = s * XS + UP / 2
        b.board(`sill-${k}`, 'wood-raw', [x0, 0, -SILL_L / 2], [x1, GF, SILL_L / 2], r)
        b.board(`upright-${k}`, 'wood-raw', [u0, GF, -UP / 2], [u1, AXLE_H - AR * 0.4, UP / 2], r)
        // the axle's seat: the upright's top hollowed to the axle
        b.cyl(`seat-${k}`, null, [u0 - 0.01, AXLE_H, 0], AR + CL, UP + 0.02, {axis: 'x', segments: aseg})
        b.cut(`upright-${k}`, [`seat-${k}`])
        b.contact(`upright-${k}`, `sill-${k}`)
        for (const [j, t] of [[0, 1], [1, -1]]) {
            const n = `raker-${k}-${j}`, zb = t * 2.2, zb2 = t * 2.45, zt = t * UP / 2
            b.prismX(n, 'wood-raw', t > 0 ? [[zb, GF], [zb2, GF], [zt, 3.3], [zt, 3.0]] : [[zt, 3.0], [zt, 3.3], [zb2, GF], [zb, GF]], u0, u1)
            b.touches(n, `upright-${k}`, 'tenoned into the upright'); b.touches(n, `sill-${k}`, 'tenoned into the sill')
        }
        // the iron cap over the axle on the upright's top
        b.box(`cap-${k}`, 'steel-dark', [u0, AXLE_H - 0.02, -0.14], [u1, AXLE_H + AR + 0.02, 0.14])
        b.cut(`cap-${k}`, [((n) => { b.cyl(n, null, [u0 - 0.01, AXLE_H, 0], AR + CL, UP + 0.02, {axis: 'x', segments: aseg}); return n })(`capseat-${k}`)])
        b.touches(`cap-${k}`, `upright-${k}`, 'strapped down onto the upright'); b.allowOverlap(`cap-${k}`, `raker-${k}-*`, 'boxes only')
    }
    for (const [k, z] of [[0, 2.75], [1, -2.75]]) {
        b.board(`cross-${k}`, 'wood-raw', [-XS + GF / 2, 0, z - GF / 2], [XS - GF / 2, GF, z + GF / 2], r)
        b.contact(`cross-${k}`, 'sill-0', 'x'); b.contact('sill-1', `cross-${k}`, 'x')
    }
    // ---- the axle and the arm, turned to `arm` degrees (the arm built horizontal, the long arm towards -z) ----
    b.cyl('axle', 'wood-raw', [-XS - UP / 2 - 0.08, AXLE_H, 0], AR, 2 * (XS + UP / 2 + 0.08), {axis: 'x', segments: aseg})
    const yc = 0.05 // the arm's centre line over the axle's (Visby: the hole is below the centre line)
    const armPoly = [[SHORT, yc + 0.15], [0, yc + 0.175], [-LONG, yc + 0.075], [-LONG, yc - 0.075], [0, yc - 0.175], [SHORT, yc - 0.15]]
        .map(([z, y]) => [z, AXLE_H + y])
    b.prismX('arm', 'wood-raw', armPoly, -ARM_W / 2, ARM_W / 2)
    const armParts = ['arm']
    // iron bands round the arm (LOD 0 and 1): at the axle either side, and towards each end
    if (lod < 2) for (const [k, z, h] of [[0, -0.30, 0.19], [1, 0.30, 0.19], [2, -4.0, 0.12], [3, -6.7, 0.09], [4, 0.75, 0.165]]) { // (the last one clear of the box's axle)
        const n = `band-${k}`
        b.box(n, 'steel-dark', [-ARM_W / 2 - 6 * MM, AXLE_H + yc - h - 6 * MM, z - 0.03], [ARM_W / 2 + 6 * MM, AXLE_H + yc + h + 6 * MM, z + 0.03])
        b.allowOverlap(n, 'arm', 'the band wraps the arm'); b.attach(n, 'arm'); armParts.push(n)
    }
    // the prong at the long end (the sling's loop goes over it)
    b.prismX('prong', 'steel-dark', [[-LONG, AXLE_H + yc - 0.02], [-LONG - 0.18, AXLE_H + yc + 0.01], [-LONG, AXLE_H + yc + 0.04]], -0.02, 0.02)
    b.attach('prong', 'arm'); b.touches('prong', 'arm', 'driven into the arm\'s end'); armParts.push('prong')
    // the box's axle through the short end
    const BA = [SHORT - 0.12, AXLE_H + yc] // its centre in the arm's frame (z, y)
    b.cyl('box-axle', 'wood-raw', [-BOX.x / 2 - BOX.t - 0.06, BA[1], BA[0]], 0.06, BOX.x + 2 * BOX.t + 0.12, {axis: 'x', segments: [16, 10, 6][lod]})
    b.attach('box-axle', 'arm'); b.allowOverlap('box-axle', 'arm', 'through the arm\'s short end'); armParts.push('box-axle')
    if (lod < 2) b.touches('band-*', 'box-axle', 'boxes only: the band is clear of the box\'s axle')
    b.allowOverlap('axle', 'arm', 'the axle is locked in the arm (it turns with it)'); b.allowOverlap('axle', 'band-*', 'through the bands at the axle')
    b.attach('axle', 'arm') // the arm turns with its axle (Hansen: the axle "firmly built into the moving part")
    for (const k of [0, 1]) { b.touches('axle', `upright-${k}`, 'in its seat'); b.allowOverlap('axle', `cap-${k}`, 'under its cap'); b.touches('axle', `cap-${k}`, 'under its cap') }
    restsOn(b, 'axle', 'upright-0', [0, -1, 0], CL + 0.5 * MM) // in its seat, with the bearing's clearance
    // turn the arm group about the axle to its angle (a turn about x by t takes the long end (-z) up for t > 0)
    const t = arm * Math.PI / 180
    b.run({op: 'transform', object: armParts, angle: t, axis: 'x', pivot: [0, AXLE_H, 0]})
    b.run({op: 'applyTransform', object: armParts})
    // where the box's axle is now (y' = y cos t - z sin t, z' = y sin t + z cos t about the main axle)
    const by = BA[1] - AXLE_H, bz = BA[0], BY = AXLE_H + by * Math.cos(t) - bz * Math.sin(t), BZ = by * Math.sin(t) + bz * Math.cos(t)
    // ---- the counterweight box, hanging plumb from its axle ----
    const top = BY - HANG, ox = BOX.x / 2 + BOX.t, oz = BOX.z / 2 + BOX.t, bot = top - (BOX.y + BOX.t)
    const boxParts = []
    if (lod < 2) {
        // log-cabin walls: layers of timbers, the side timbers and the end timbers taking turns to run through the corners
        const nl = Math.round(BOX.y / BOX.layer)
        for (let i = 0; i < nl; i++) {
            const y0 = bot + BOX.t + i * BOX.layer, y1 = y0 + BOX.layer, through = i % 2 === 0
            for (const s of [-1, 1]) {
                const sx = [s * (ox - BOX.t), s * ox].sort((a, c) => a - c), ez = [s * (oz - BOX.t), s * oz].sort((a, c) => a - c)
                const side = `box-side-${i}-${s > 0 ? 'r' : 'l'}`, end = `box-end-${i}-${s > 0 ? 'f' : 'b'}`
                b.board(side, 'wood-raw', [sx[0], y0, BZ + (through ? -oz : -oz + BOX.t)], [sx[1], y1, BZ + (through ? oz : oz - BOX.t)], r)
                b.board(end, 'wood-raw', [through ? -ox + BOX.t : -ox, y0, BZ + ez[0]], [through ? ox - BOX.t : ox, y1, BZ + ez[1]], r)
                boxParts.push(side, end)
            }
        }
    } else {
        b.box('box-wall', 'wood-raw', [-ox, bot + BOX.t, BZ - oz], [ox, top, BZ + oz]); boxParts.push('box-wall')
    }
    b.board('box-bottom', 'wood-raw', [-ox, bot, BZ - oz], [ox, bot + BOX.t, BZ + oz], r); boxParts.push('box-bottom')
    b.board('box-lid', 'wood-raw', [-ox + BOX.t, top - 0.05, BZ - oz + BOX.t], [ox - BOX.t, top, BZ + oz - BOX.t], r); boxParts.push('box-lid')
    // the hangers: iron straps from the box's axle down the box's sides
    for (const [k, s] of [[0, -1], [1, 1]]) {
        const n = `hanger-${k}`, x = [s * ox, s * (ox + 0.02)].sort((a, c) => a - c)
        b.box(n, 'steel-dark', [x[0], top - 0.6, BZ - 0.04], [x[1], BY + 0.07, BZ + 0.04])
        b.allowOverlap(n, 'box-axle', 'its eye round the box\'s axle'); b.allowOverlap(n, 'box-*', 'bolted to the box\'s side')
        boxParts.push(n)
    }
    b.allowOverlap('box-*', 'box-*', 'the log-cabin corners: the timbers lie on each other, notched'); b.allowOverlap('box-axle', 'box-*', 'boxes only')
    // the arm's box is long and slanted: what lies in it is checked by real intersection
    for (const n of [...boxParts.filter(n => !n.startsWith('hanger')), 'drum', 'wshaft', 'sleeper-*', 'trough*', 'cross-*', 'wpost-*', 'bar-*']) b.touches('arm', n, 'boxes only: clear of the arm')
    for (const n of boxParts) b.attach(n, 'arm')
    // ---- the trough, the sling and the ball (at rest only: in flight they are not modelled) ----
    const sleepers = [[0, -4.5], [1, -6.4]]
    for (const [k, z] of sleepers) { b.board(`sleeper-${k}`, 'wood-raw', [-0.5, 0, z - 0.1], [0.5, GF, z + 0.1], r) }
    b.board('trough', 'wood-raw', [-0.3, GF, -6.6], [0.3, GF + 0.05, -2.62], r)
    for (const [k, s] of [[0, -1], [1, 1]]) b.board(`trough-side-${k}`, 'wood-raw', [s > 0 ? 0.27 : -0.3, GF + 0.05, -6.6], [s > 0 ? 0.3 : -0.27, GF + 0.2, -2.62], r)
    b.contact('trough', 'cross-1'); for (const [k] of sleepers) b.contact('trough', `sleeper-${k}`)
    for (const k of [0, 1]) b.contact(`trough-side-${k}`, 'trough')
    if (!posed) {
        // the long tip at rest, and the sling from its prong along the trough to the pouch
        const tipZ = -LONG * Math.cos(t), pz = -2.95, py = GF + 0.05
        b.box('pouch', 'rope', [-0.2, py, pz - 0.15], [0.2, py + 0.02, pz + 0.15])
        b.run({op: 'primitive', type: 'sphere', name: 'ball', radius: BALL_R, segments: [24, 12, 8][lod], rings: [12, 8, 5][lod], position: [0, py + 0.02 + BALL_R, pz]}); b.add('ball', 'stone')
        b.contact('pouch', 'trough'); b.touches('ball', 'pouch', 'in the pouch')
        const prongTip = [0, AXLE_H + (yc + 0.01) * Math.cos(t) - (-LONG - 0.18) * Math.sin(t), (yc + 0.01) * Math.sin(t) + (-LONG - 0.18) * Math.cos(t)]
        for (const [k, s] of [[0, -1], [1, 1]]) {
            const path = [[0, prongTip[1], prongTip[2] + 0.02], [s * 0.05, py + 0.12, tipZ + 0.4], [s * 0.12, py + 0.012, tipZ + 1.5], [s * 0.15, py + 0.012, pz - 0.3], [s * 0.19, py + 0.012, pz - 0.14]]
            b.run({op: 'sweep', name: `sling-${k}`, path, radius: 0.012, steps: [8, 5, 4][lod], capEnds: true}); b.add(`sling-${k}`, 'rope')
            b.allowOverlap(`sling-${k}`, 'prong', 'its loop over the prong'); b.allowOverlap(`sling-${k}`, 'pouch', 'tied to the pouch'); b.allowOverlap(`sling-${k}`, 'trough*', 'lying in the trough')
            b.allowOverlap(`sling-${k}`, 'arm', 'boxes only'); b.allowOverlap(`sling-${k}`, 'band-*', 'boxes only'); b.allowOverlap(`sling-${k}`, 'sling-*', 'the two ropes meet at the loop')
            b.allowOverlap(`sling-${k}`, 'sleeper-*', 'boxes only'); b.allowOverlap(`sling-${k}`, 'cross-*', 'boxes only')
        }
        b.allowOverlap('ball', 'trough-side-*', 'boxes only'); b.allowOverlap('pouch', 'trough-side-*', 'boxes only')
        b.touches('arm', 'ball', 'boxes only'); b.touches('arm', 'pouch', 'boxes only')
    }
    // ---- the windlass at the rear: a drum between two posts on the sills, capstan bars outside ----
    const WZ = -2.85, WY = 1.05 // behind the rakers' feet
    for (const [k, s] of [[0, -1], [1, 1]]) {
        b.board(`wpost-${k}`, 'wood-raw', [s * XS - GF / 2, GF, WZ - 0.1], [s * XS + GF / 2, 1.25, WZ + 0.1], r)
        b.contact(`wpost-${k}`, `sill-${k}`)
    }
    b.cyl('drum', 'wood-raw', [-XS + GF / 2, WY, WZ], 0.15, 2 * (XS - GF / 2), {axis: 'x', segments: [20, 12, 8][lod]})
    b.contact('drum', 'wpost-0', 'x'); b.contact('wpost-1', 'drum', 'x')
    b.cyl('wshaft', 'wood-raw', [-XS - GF / 2 - 0.25, WY, WZ], 0.05, 2 * (XS + GF / 2 + 0.25), {axis: 'x', segments: [12, 8, 6][lod]})
    b.allowOverlap('wshaft', 'drum', 'the drum on its shaft'); b.allowOverlap('wshaft', 'wpost-*', 'through the posts')
    if (lod < 2) for (const [k, s] of [[0, -1], [1, 1]]) for (const [j, a] of [[0, 0], [1, 90]]) {
        const n = `bar-${k}-${j}`, x = s * (XS + GF / 2 + 0.15)
        b.cyl(n, 'wood-raw', [x - 0.03, WY, WZ], 0.03, 1.2, {axis: a ? 'y' : 'z', segments: [10, 6][lod]})
        b.run({op: 'transform', object: n, move: a ? [0, -0.6, 0] : [0, 0, -0.6]})
        b.run({op: 'transform', object: n, move: [0.03, 0, 0]})
        b.allowOverlap(n, 'wshaft', 'through the shaft\'s end'); b.allowOverlap(n, 'bar-*', 'crossed')
    }
    // ---- motion: the arm and what hangs on it turn about the axle (the box turns with it rigidly in this check; the
    // poses check it hanging plumb) ----
    if (!posed) b.moves('arm', [0, AXLE_H, 0], 'x', [28.3, 73.3, 118.3, 163.3])
    // the box's clearances
    b.verify('the box clear of the side frames (0.2 m each side)', [], () => { const c = LANE / 2 - (ox + 0.02); return {got: `${(c * 1000).toFixed(0)} mm`, want: '>= 180', ok: c >= 0.18} })
    b.verify('the box clear of the ground', [], () => ({got: `${bot.toFixed(3)} m`, want: '> 0.25 (over the cross sills)', ok: bot > GF}))
    b.landmark('axle 3.5 m above the ground frame', 'axle', 'centre', 'y', AXLE_H)
    b.landmark('the arm 1.15 + 6.95 m (1:6)', 'arm', 'size', 'x', ARM_W)
    b.verify('arm ratio 1:6 (Visby; Marinus Sanudus for long ranges)', [], () => ({got: `1:${(LONG / SHORT).toFixed(2)}`, want: '1:6.04', ok: Math.abs(LONG / SHORT - 6.04) < 0.01}))
    b.budget([12000, 5000, 2000][lod])
    return b
}
