/**
 * villa-modern: a modern villa (town-set.spec.md 1.8; every size chosen, its sources the weakest of the set): two rendered
 * boxes with flat roofs, the upper (14 x 10 m) set on the lower (18 x 12 m) so it cantilevers 2.0 m over the front
 * terrace; storeys 3.3 and 3.0 m; walls of multi-slide glass (panels 2.7 m tall, two sliding); the kit's 2 m balcony on
 * the upper glass wall; a roof terrace on the lower roof behind a parapet and the kit's guard (42 in); a pivot door in a
 * recess under the cantilever. Origin: the centre of the lower box; front +z.
 */
import {MM, IN} from '../lib.mjs'
import {railing, T as KIT_T} from '../kit/kit.mjs'
import * as balcony from '../balcony/balcony.mjs'
import {Parts} from '../town/common.mjs'
import {probe, finishProbes} from '../castle/kit.mjs'
import {finishTerrace} from '../town/terrace-checks.mjs'

export const meta = {id: 'villa-modern', label: 'Modern villa', originPart: 'slab-0', colors: {plaster: '#f1efea', aluminium: '#5d6166', concrete: '#c9c6bf'},
    poses: [{label: 'glass walls open', params: {open: 1}}]}

const G = [18.0, 12.0], U = [14.0, 10.0], CANT = 2.0, W = 0.3, H0 = 3.3, H1 = 3.0, FL = 0.15, SLAB1 = 0.45, PAR = 0.3, FIN = 0.1

export function build(b) {
    const lod = b.lod, R = new Parts(b), open = b.params.open ?? 0
    const gx = G[0] / 2, gz = G[1] / 2, ux = U[0] / 2, uz1 = gz + CANT, uz0 = uz1 - U[1]
    const y1 = FL + H0, y1b = y1 - SLAB1, y2 = y1 + H1, y2b = y2 - 0.3 // floor 1's top and bottom; the roof slab's
    // ---- the ground slab and the front terrace (level with the floor) ----
    R.box('slab-0', 'concrete', [-gx, 0, -gz], [gx, FL, gz])
    R.box('terrace', 'concrete', [-gx, 0, gz], [gx, FL, gz + 3.5])
    // ---- the lower box: rendered walls; the front: a door recess, a multi-slide glass wall; windows at the back ----
    const wall = (n, mn, mx) => R.box(n, 'plaster', mn, mx)
    wall('w0-l', [-gx, FL, -gz], [-gx + W, y1b, gz]); wall('w0-r', [gx - W, FL, -gz], [gx, y1b, gz])
    wall('w0-b', [-gx + W, FL, -gz], [gx - W, y1b, -gz + W])
    // the front: render either side, the recess (1.0 m deep) for the pivot door, the glass wall
    const rec = [-5.2, -2.8], gw = [-1.8, 8.2] // (x) the recess; the glass wall
    wall('w0-f1', [-gx + W, FL, gz - W], [rec[0], y1b, gz]); wall('w0-f2', [rec[1], FL, gz - W], [gw[0], y1b, gz]); wall('w0-f3', [gw[1], FL, gz - W], [gx - W, y1b, gz])
    wall('rec-l', [rec[0], FL, gz - W - 1.0], [rec[0] + W, y1b - 0.02, gz - W]); wall('rec-r', [rec[1] - W, FL, gz - W - 1.0], [rec[1], y1b - 0.02, gz - W])
    wall('rec-back-a', [rec[0] + W, FL, gz - W - 1.0], [rec[0] + W + 0.3, y1b - 0.02, gz - 1.0]); wall('rec-back-b', [rec[1] - W - 0.3, FL, gz - W - 1.0], [rec[1] - W, y1b - 0.02, gz - 1.0])
    wall('rec-head', [rec[0] + W + 0.3, FL + 2.7, gz - W - 1.0], [rec[1] - W - 0.3, y1b - 0.02, gz - 1.0])
    // the pivot door 1.2 x 2.7 at the recess's back, turning on a pivot 0.3 m in from its edge
    const dx0 = rec[0] + W + 0.3 + 0.003, dx1 = rec[1] - W - 0.3 - 0.003, dz = [gz - 1.0 - 0.06 - 0.12, gz - 1.0 - 0.12]
    R.box('door', 'aluminium', [dx0, FL + 0.003, dz[0]], [dx1, FL + 2.7 - 0.003, dz[1]])
    b.moves('door', [dx0 + 0.3, 0, (dz[0] + dz[1]) / 2], 'y', [30, 60, 90])
    // the glass walls: frames (head, sill, jambs: aluminium), panels 2.7 tall in two tracks, the inner two sliding
    const glassWall = (p, x0, x1, z, yb, h, n) => {
        const fz = [z - 0.15, z], pw = (x1 - x0 - 0.1) / n
        R.box(`${p}-head`, 'aluminium', [x0, yb + h + 0.05, fz[0]], [x1, yb + h + 0.12, fz[1]]); R.box(`${p}-sill`, 'aluminium', [x0, yb, fz[0]], [x1, yb + 0.05, fz[1]])
        R.box(`${p}-jl`, 'aluminium', [x0, yb + 0.05, fz[0]], [x0 + 0.05, yb + h + 0.05, fz[1]]); R.box(`${p}-jr`, 'aluminium', [x1 - 0.05, yb + 0.05, fz[0]], [x1, yb + h + 0.05, fz[1]])
        R.join(`${p}-frame`, [`${p}-head`, `${p}-sill`, `${p}-jl`, `${p}-jr`])
        // LOD 2 (spec 1.8: panel frames go, the glass merged): one sheet in the frame
        if (lod === 2) { R.box(`${p}-glass`, 'glass', [x0 + 0.05, yb + 0.05, z - 0.079], [x1 - 0.05, yb + h + 0.05, z - 0.071]); return }
        for (let i = 0; i < n; i++) {
            const a = x0 + 0.05 + i * pw, t = i % 2 ? [fz[0] + 0.01, fz[0] + 0.06] : [fz[1] - 0.06, fz[1] - 0.01], q = `${p}-panel${i}`
            const sl = i === 1 || i === 2 // the two middle panels slide (one panel's width) behind their neighbours
            const ax = a + (sl ? open * pw * (i === 1 ? -1 : 1) * 0.98 : 0)
            const parts = [R.box(`${q}-fr`, 'aluminium', [ax, yb + 0.05, t[0]], [ax + pw - (i < n - 1 ? 0 : 0), yb + h + 0.05, t[1]])]
            b.cut(`${q}-fr`, [R.cutter(`${q}-lite`, [ax + 0.04, yb + 0.09, t[0] - 0.002], [ax + pw - 0.04, yb + h + 0.01, t[1] + 0.002])])
            R.box(`${q}-glass`, 'glass', [ax + 0.04, yb + 0.09, (t[0] + t[1]) / 2 - 0.004], [ax + pw - 0.04, yb + h + 0.01, (t[0] + t[1]) / 2 + 0.004])
            if (sl) { b.slides(parts[0], [i === 1 ? -1 : 1, 0, 0], [0.3, 0.6, 0.98 * pw].map(d => d - open * 0.98 * pw).filter(d => d > 0.01)); b.attach(`${q}-glass`, parts[0]) }
        }
    }
    glassWall('gw0', gw[0], gw[1], gz, FL, 2.7, 4)
    wall('gw0-over', [gw[0], FL + 2.82, gz - W], [gw[1], y1b, gz]) // the wall over the glass wall's head
    // back windows (strip) in the lower back wall
    b.cut('w0-b', [R.cutter('w0-b-win', [-4, 1.0, -gz - 0.002], [4, 2.4, -gz + W + 0.002])])
    R.box('w0-b-frame', 'aluminium', [-4, 1.0, -gz + 0.1], [4, 1.05, -gz + 0.2]); R.box('w0-b-glass', 'glass', [-4, 1.05, -gz + 0.147], [4, 2.4, -gz + 0.153])
    // ---- floor 1: a 0.45 m slab over the lower box, out over the terrace under the upper box (the cantilever) ----
    R.box('slab-1', 'concrete', [-gx, y1b, -gz], [gx, y1, gz])
    R.box('slab-1c', 'plaster', [-ux, y1b, gz], [ux, y1, uz1]) // the cantilever's edge: a crisp rendered fascia 0.45 tall
    // the lower roof (a terrace round the upper box): its finish, parapet, coping and the kit's guard
    const yR = y1 + FIN
    const fin = [R.box('fin-b', 'concrete', [-gx + W, y1, -gz + W], [gx - W, yR, uz0]), R.box('fin-l', 'concrete', [-gx + W, y1, uz0], [-ux, yR, gz - W]), R.box('fin-r', 'concrete', [ux, y1, uz0], [gx - W, yR, gz - W])]
    R.join('roof-finish-1', fin)
    const par = [R.box('par1-b', 'plaster', [-gx, y1, -gz], [gx, yR + PAR, -gz + W]), R.box('par1-l', 'plaster', [-gx, y1, -gz + W], [-gx + W, yR + PAR, gz]), R.box('par1-r', 'plaster', [gx - W, y1, -gz + W], [gx, yR + PAR, gz]),
        R.box('par1-fl', 'plaster', [-gx + W, y1, gz - W], [-ux, yR + PAR, gz]), R.box('par1-fr', 'plaster', [ux, y1, gz - W], [gx - W, yR + PAR, gz])]
    R.join('parapet-1', par)
    // the guard: the kit's railing, 42 in over the terrace's finish, inside the parapet (along x at the back; along z at the sides)
    railing(b, 'guard-b-', {x0: -gx + W, x1: gx - W, z: -gz + W + 0.05, y0: yR, slot: 'steel-dark', posts: [true, true], flatFrom: 1})
    for (const n of b.objects.filter(o => o.startsWith('guard-b-'))) R.add(n, [-gx + W, yR, -gz + W + 0.02], [gx - W, yR + 42 * IN, -gz + W + 0.08])
    for (const [k, xg] of [['l', -gx + W + 0.05], ['r', gx - W - 0.05]]) {
        // a proxy builder: the kit's railing runs along x; here x and z swap
        const sw = v => [v[2], v[1], v[0]], px = {lod, box: (n, slot, mn, mx, o) => { const a = sw(mn), c = sw(mx); return R.box(n, slot, [0, 1, 2].map(i => Math.min(a[i], c[i]) + (i === 0 ? xg : 0)), [0, 1, 2].map(i => Math.max(a[i], c[i]) + (i === 0 ? xg : 0)), o) }, contact: (t, s, ax) => b.contact(t, s, ax === 'x' ? 'z' : ax ?? 'y')}
        railing(px, `guard-${k}-`, {x0: -gz + W + 0.08, x1: gz - W, z: 0, y0: yR, slot: 'steel-dark', posts: [false, true], flatFrom: 1}) // (balusters at LOD 0; a panel from LOD 1, as the kit does from 2: 100 mm gaps are 1.4 px at 70 m)
    }
    // ---- the upper box: rendered walls, the full-width glass wall at the front, the kit's balcony on it ----
    const wall1 = (n, mn, mx) => R.box(n, 'plaster', mn, mx)
    wall1('w1-l', [-ux, y1, uz0], [-ux + W, y2b, uz1]); wall1('w1-r', [ux - W, y1, uz0], [ux, y2b, uz1]); wall1('w1-b', [-ux + W, y1, uz0], [ux - W, y2b, uz0 + W])
    const g1 = [-ux + W, ux - W]
    glassWall('gw1', g1[0], g1[1], uz1, y1, 2.55, 4)
    wall1('gw1-over', [g1[0], y1 + 2.67, uz1 - W], [g1[1], y2b, uz1])
    for (const [k, s] of [['l', -1], ['r', 1]]) { b.cut(`w1-${k}`, [R.cutter(`w1-${k}-win`, [s < 0 ? -ux - 0.002 : ux - W - 0.002, y1 + 0.9, uz0 + 2.0], [s < 0 ? -ux + W + 0.002 : ux + 0.002, y1 + 2.3, uz0 + 7.0])]); R.box(`w1-${k}-glass`, 'glass', [s * ux - s * 0.153 - 0.003, y1 + 0.9, uz0 + 2.0], [s * ux - s * 0.153 + 0.003, y1 + 2.3, uz0 + 7.0]) }
    if (lod < 2) { b.place(balcony, 'balcony', {move: [2.5, y1, uz1 - KIT_T / 2]}); R.group('balcony/*', [1.5, y1 - 0.2, uz1], [3.5, y1 + 42 * IN + 0.01, uz1 + 1.3]) }
    else { // the kit's balcony ships one level (740 triangles): at LOD 2 a stand-in in its slots, its slab and its guard as panels
        const z0 = uz1, z1 = uz1 + 1.2, H = 42 * IN
        R.box('balcony/slab', 'concrete', [1.5, y1 - 0.15, z0], [3.5, y1, z1])
        R.box('balcony/guard-f', 'steel-dark', [1.5, y1, z1 - 0.06], [3.5, y1 + H, z1]); R.box('balcony/guard-l', 'steel-dark', [1.5, y1, z0], [1.56, y1 + H, z1 - 0.06]); R.box('balcony/guard-r', 'steel-dark', [3.44, y1, z0], [3.5, y1 + H, z1 - 0.06])
    }
    // the roof: its slab, finish, the parapet 0.3 over the finish, an aluminium coping
    R.box('slab-2', 'concrete', [-ux, y2b, uz0], [ux, y2, uz1])
    R.box('roof-finish-2', 'concrete', [-ux + W, y2, uz0 + W], [ux - W, y2 + FIN, uz1 - W])
    const p2 = [R.box('par2-b', 'plaster', [-ux, y2, uz0], [ux, y2 + FIN + PAR, uz0 + W]), R.box('par2-f', 'plaster', [-ux, y2, uz1 - W], [ux, y2 + FIN + PAR, uz1]), R.box('par2-l', 'plaster', [-ux, y2, uz0 + W], [-ux + W, y2 + FIN + PAR, uz1 - W]), R.box('par2-r', 'plaster', [ux - W, y2, uz0 + W], [ux, y2 + FIN + PAR, uz1 - W])]
    R.join('parapet-2', p2)
    R.box('coping-2', 'aluminium', [-ux - 0.02, y2 + FIN + PAR, uz0 - 0.02], [ux + 0.02, y2 + FIN + PAR + 0.04, uz1 + 0.02])
    b.cut('coping-2', [R.cutter('coping-2-in', [-ux + W - 0.02, y2 + FIN + PAR - 0.01, uz0 + W - 0.02], [ux - W + 0.02, y2 + FIN + PAR + 0.05, uz1 - W + 0.02])])
    R.box('coping-1', 'aluminium', [-gx - 0.02, yR + PAR, -gz - 0.02], [gx + 0.02, yR + PAR + 0.04, gz + 0.02])
    b.cut('coping-1', [R.cutter('coping-1-in', [-gx + W - 0.02, yR + PAR - 0.01, -gz + W - 0.02], [gx - W + 0.02, yR + PAR + 0.05, gz - W + 0.02]), R.cutter('coping-1-up', [-ux - 0.002, yR + PAR - 0.01, uz0 - 0.002], [ux + 0.002, yR + PAR + 0.05, gz + 0.03])])
    // ---- inside: ceilings, one core wall ----
    R.box('ceiling-0', 'plaster', [-gx + W, y1b - 0.02, -gz + W], [gx - W, y1b, gz - W])
    R.box('core-wall', 'plaster', [-1.0, FL, -2.5], [-0.8, y1b - 0.02, 2.0])
    R.box('ceiling-1', 'plaster', [-ux + W, y2b - 0.02, uz0 + W], [ux - W, y2b, uz1 - W])
    // ---- checks (spec 3) ----
    b.landmark('ground storey 3300 (floor 0.15 to floor 3.45)', 'slab-1', 'max', 'y', FL + H0, 1 * MM)
    b.landmark('upper storey 3000 (to the roof slab\'s top)', 'slab-2', 'max', 'y', FL + H0 + H1, 1 * MM)
    b.landmark('the cantilever: 2000 over the terrace', 'slab-1c', 'size', 'z', CANT, 1 * MM)
    b.landmark('roof-terrace guard 42 in (1067) over its finish', 'guard-b-top', 'max', 'y', yR + 42 * IN, 1 * MM)
    probe(b, 'nothing under the cantilever but the door\'s recess', [-ux + 0.01, FL + 0.01, gz + 0.01], [ux - 0.01, y1b - 0.01, uz1 - 0.01])
    finishProbes(b)
    finishTerrace(b, {R}, {budget: [40000, 14000, 5000]})
    return b
}
