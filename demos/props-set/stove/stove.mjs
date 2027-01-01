/**
 * stove: a freestanding 60 cm electric cooker (interior-set.spec.md 1.7): 596 wide to fit a 600 gap, the hob at 908 (the
 * worktop line). An enamel body on four feet with a real oven cavity (shelf ladders, a wire shelf) and a storage drawer
 * cavity; a stainless hob frame with a 4 mm black ceramic glass top and its four zones etched; a control strip with
 * five knobs; the oven door (a frame with a dark outer pane and a clear inner pane over a 400 x 260 window, a bar
 * handle 40 off it) turning down about its bottom front edge; the storage drawer on slides. Centred on its footprint
 * (handle included); front +z.
 */
import {MM} from '../lib.mjs'
import {handle} from '../interior/hardware.mjs'
import {restsOn} from '../castle/kit.mjs'

export const meta = {id: 'stove', label: 'Cooker (freestanding, 60 cm)', colors: {}}

export const W = 0.596, H = 0.908, D = 0.6, HANDLE = 40 * MM
const ZB = -(D + HANDLE) / 2, ZF = ZB + D - 35 * MM // the back; the body's front face (doors and panel 35 thick)
const DOOR = [0.175, 0.735], DRAWER = [0.025, 0.17], PANEL = [0.74, 0.88], HOB = 0.88

export function build(b) {
    const lod = b.lod, p = b.params, seg = [24, 12, 6][lod]
    const x = W / 2, ft = 35 * MM, zfront = ZF + ft
    // feet behind the drawer front, the body with its two cavities
    for (const [i, [fx, fz]] of [[-x + 0.04, ZB + 0.05], [x - 0.04, ZB + 0.05], [-x + 0.04, ZF - 0.05], [x - 0.04, ZF - 0.05]].entries()) {
        b.cyl(`foot-${i}`, 'plastic-hdpe', [fx, 0, fz], 15 * MM, 20 * MM, {segments: [12, 8, 6][lod]})
        b.contact('body', `foot-${i}`)
    }
    b.box('body', 'paint-white', [-x, 0.02, ZB], [x, HOB, ZF], {round: 2 * MM})
    const cav = [[-0.24, 0.215, ZB + 0.06], [0.24, 0.695, ZF + 2 * MM]]
    b.box('oven-cav', null, ...cav)
    b.box('drawer-cav', null, [-0.25, 0.03, ZB + 0.1], [0.25, 0.165, ZF + 2 * MM])
    b.cut('body', ['oven-cav', 'drawer-cav'])
    b.opening('oven cavity open at the front', 'body', [cav[0][0], cav[0][1], ZF - 0.01], [cav[1][0], cav[1][1], ZF], 'z')
    // the hob: a stainless frame with a pocket, the glass in it flush at 908, four zones etched 0.3 mm (LOD 0)
    b.box('hob-frame', 'stainless', [-x, HOB, ZB], [x, H, zfront], {round: lod === 0 ? 1.5 * MM : 0})
    const gz = [ZB + 0.015, zfront - 0.015], gx = x - 0.015
    b.box('hob-pocket', null, [-gx, H - 4 * MM, gz[0]], [gx, H + 2 * MM, gz[1]])
    b.cut('hob-frame', ['hob-pocket'])
    b.box('hob', 'glass-dark', [-gx, H - 4 * MM, gz[0]], [gx, H, gz[1]], {round: 1 * MM})
    if (lod === 0) {
        const zc = (gz[0] + gz[1]) / 2, rings = []
        for (const [i, [cx, cz, r]] of [[-0.14, zc - 0.12, 0.09], [0.14, zc - 0.12, 0.075], [-0.14, zc + 0.12, 0.075], [0.14, zc + 0.12, 0.1]].entries()) {
            const n = `ring-${i}`
            b.lathe(n, null, [[r - 1 * MM, H - 0.3 * MM], [r + 1 * MM, H - 0.3 * MM], [r + 1 * MM, H + 2 * MM], [r - 1 * MM, H + 2 * MM]], {center: [cx, 0, cz], segments: 48, closed: true})
            rings.push(n)
        }
        b.cut('hob', rings)
    }
    b.contact('hob-frame', 'body')
    b.touches('hob', 'hob-frame', 'the glass in the frame\'s pocket')
    // the control strip and five knobs (a cylinder with a grip bar)
    b.box('panel', 'paint-white', [-x, PANEL[0], ZF], [x, PANEL[1], zfront], {round: lod === 0 ? 1.5 * MM : 0})
    b.contact('panel', 'body', 'z')
    const ky = (PANEL[0] + PANEL[1]) / 2
    for (let k = 0; k < 5; k++) {
        const kx = -0.2 + k * 0.1, n = `knob-${k}`
        if (lod < 2) {
            b.cyl(n, 'plastic-hdpe', [kx, ky, zfront], 19 * MM, 22 * MM, {axis: 'z', segments: [32, 8][lod]})
            b.box(`${n}-grip`, 'plastic-hdpe', [kx - 3 * MM, ky - 15 * MM, zfront + 22 * MM], [kx + 3 * MM, ky + 15 * MM, zfront + 30 * MM])
            b.contact(`${n}-grip`, n, 'z')
        } else b.box(n, 'plastic-hdpe', [kx - 17 * MM, ky - 17 * MM, zfront], [kx + 17 * MM, ky + 17 * MM, zfront + 30 * MM])
        b.contact(n, 'panel', 'z')
    }
    // the oven door: a frame with the window, a dark outer pane and a clear inner pane in rebates, the bar handle
    const dw = [-0.2, 0.36, 0.2, 0.62]
    b.box('door', 'paint-white', [-x, DOOR[0], ZF], [x, DOOR[1], zfront], {round: lod === 0 ? 3 * MM : 0, roundSegments: 2})
    b.box('door-win', null, [dw[0], dw[1], ZF - 2 * MM], [dw[2], dw[3], zfront + 2 * MM])
    b.box('door-reb-o', null, [dw[0] - 0.04, dw[1] - 0.04, zfront - 4 * MM], [dw[2] + 0.04, dw[3] + 0.04, zfront + 2 * MM])
    b.box('door-reb-i', null, [dw[0] - 0.02, dw[1] - 0.02, ZF - 2 * MM], [dw[2] + 0.02, dw[3] + 0.02, ZF + 4 * MM])
    b.cut('door', ['door-win', 'door-reb-o', 'door-reb-i'])
    b.opening('oven door window 400 x 260', 'door', [dw[0], dw[1], ZF], [dw[2], dw[3], zfront], 'z')
    b.part('door-glass', 'glass-dark', 'glazing/pane', {width: dw[2] - dw[0] + 0.08, height: dw[3] - dw[1] + 0.08, thickness: 4}, {position: [0, dw[1] - 0.04, zfront - 2 * MM]})
    b.part('door-glass-in', 'glass', 'glazing/pane', {width: dw[2] - dw[0] + 0.04, height: dw[3] - dw[1] + 0.04, thickness: 4}, {position: [0, dw[1] - 0.02, ZF + 2 * MM]})
    b.touches('door-glass', 'door', 'in its front rebate'); b.touches('door-glass-in', 'door', 'in its back rebate')
    const hy = DOOR[1] - 0.045
    if (lod < 2) handle(b, 'door-handle', 'stainless', {x: 0, y: hy, zf: zfront, centres: 0.4, projection: HANDLE, d: 16 * MM})
    else b.box('door-handle', 'stainless', [-0.224, hy - 8 * MM, zfront], [0.224, hy + 8 * MM, zfront + HANDLE])
    b.contact('door-handle', 'door', 'z')
    b.contact('door', 'body', 'z')
    const dkids = ['door-glass', 'door-glass-in', 'door-handle']
    b.moves('door', [0, DOOR[0], zfront], 'x', [30, 60, 90])
    for (const k of dkids) b.attach(k, 'door')
    // the door at 90° stays off the floor (its handle lowest)
    b.verify('oven door at 90°: clear of the floor', [
        ...['door', ...dkids].map((n, i) => ({op: 'duplicate', object: n, name: `__od-${i}`})),
        {op: 'transform', object: ['door', ...dkids].map((_, i) => `__od-${i}`), angle: Math.PI / 2, axis: 'x', pivot: [0, DOOR[0], zfront]},
        {op: 'measure', mode: 'bounds', object: ['door', ...dkids].map((_, i) => `__od-${i}`)},
        {op: 'delete', object: ['door', ...dkids].map((_, i) => `__od-${i}`)},
    ], r => { const lo = Math.min(...(r.at(-2)?.data ?? []).map(o => o.min[1])); return {got: `lowest ${(lo / MM).toFixed(1)} mm`, want: '> 0', ok: lo > 0} })
    // inside the oven: two shelf ladders on the side walls and a wire shelf on them (LOD 0)
    if (lod === 0) {
        for (const [s, sx] of [['l', 1], ['r', -1]]) {
            const wx = sx > 0 ? cav[0][0] : cav[1][0], v = [], zs = [ZB + 0.1, ZF - 0.05]
            const xs = (a, c) => [Math.min(wx + sx * a, wx + sx * c), Math.max(wx + sx * a, wx + sx * c)]
            zs.forEach((z, i) => { const n = `ladder-${s}-v${i}`; const [a, c] = xs(0, 5 * MM); b.box(n, 'steel-galv', [a, 0.25, z - 2.5 * MM], [c, 0.65, z + 2.5 * MM]); v.push(n); restsOn(b, n, 'body', [-sx, 0, 0]) })
            for (let k = 0; k < 4; k++) {
                const n = `ladder-${s}-r${k}`, y = 0.3 + k * 0.09, [a, c] = xs(5 * MM, 10 * MM)
                b.box(n, 'steel-galv', [a, y - 2.5 * MM, zs[0] - 2.5 * MM], [c, y + 2.5 * MM, zs[1] + 2.5 * MM])
                for (const vv of v) if (sx > 0) b.contact(n, vv, 'x'); else b.contact(vv, n, 'x')
                b.touches(n, 'body', 'inside the cavity (the boxes overlap the hollow body)')
            }
            for (const vv of v) b.touches(vv, 'body', 'on the cavity wall')
        }
        const sy = 0.3 + 0.09 + 2.5 * MM, s0 = cav[0][0] + 7 * MM, s1 = cav[1][0] - 7 * MM, sz = [ZB + 0.08, ZF - 0.03]
        b.box('shelf', 'steel-galv', [s0, sy, sz[0]], [s1, sy + 4 * MM, sz[1]])
        b.box('shelf-in', null, [s0 + 6 * MM, sy - 1 * MM, sz[0] + 6 * MM], [s1 - 6 * MM, sy + 5 * MM, sz[1] - 6 * MM])
        b.cut('shelf', ['shelf-in'])
        b.contact('shelf', 'ladder-l-r1'); b.contact('shelf', 'ladder-r-r1')
        b.touches('shelf', 'body', 'inside the cavity')
        for (let k = 0; k < 9; k++) {
            const n = `shelf-wire-${k}`, wx = s0 + 0.03 + k * (s1 - s0 - 0.06) / 8
            b.box(n, 'steel-galv', [wx - 1.5 * MM, sy + 4 * MM, sz[0]], [wx + 1.5 * MM, sy + 7 * MM, sz[1]])
            b.contact(n, 'shelf'); b.touches(n, 'body', 'inside the cavity')
        }
    } else b.dropSlot('steel-galv', 'the oven shelf and ladders are behind the door glass')
    // the storage drawer: a front and a tray, sliding 300
    b.box('drawer', 'paint-white', [-x, DRAWER[0], ZF], [x, DRAWER[1], zfront], {round: lod === 0 ? 3 * MM : 0, roundSegments: 2})
    b.box('drawer-tray', 'paint-white', [-0.245, 0.035, ZF - 0.4], [0.245, 0.155, ZF])
    b.box('tray-in', null, [-0.24, 0.04, ZF - 0.395], [0.24, 0.17, ZF - 5 * MM])
    b.cut('drawer-tray', ['tray-in'])
    b.contact('drawer', 'drawer-tray', 'z')
    b.touches('drawer-tray', 'body', 'in its cavity')
    b.slides('drawer', [0, 0, 1], [0.15, 0.3])
    b.attach('drawer-tray', 'drawer')
    // checks
    b.envelope([W, H, D + HANDLE])
    b.landmark('596 wide (a 600 gap)', 'body', 'size', 'x', W)
    b.landmark('hob top at 908 (the worktop)', 'hob', 'max', 'y', H)
    b.landmark('oven door 560 high', 'door', 'size', 'y', DOOR[1] - DOOR[0])
    b.landmark('door front 600 from the back', 'door', 'max', 'z', ZB + D)
    b.budget([8000, 2500, 800][lod])
    return b
}
