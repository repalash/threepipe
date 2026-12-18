/**
 * A corrugated steel grain bin (farm-set.spec.md 1.6): 30 ft Ø, seven 44 in rings of 4 in corrugated sheet (Sukup),
 * eave 25'9" and peak 34'10" (Sukup's table), a 30° roof of sheets with 3 in ribs that act as rafters, a 38 in fill
 * hole with a domed cap on rods, a 20 x 35.5 in manhole, an eave-to-peak roof ladder (Sukup); outside stiffeners, two a
 * sheet (GSI 40 series); a one-ring door 26 x 38 in (Chief); a side ladder; an aeration fan (chosen); on a slab.
 *
 * Frame: the bin's axis on y, the door facing +z, the ladders on +x, y up from the grade.
 */
import {MM, IN} from '../lib.mjs'
import {FT, Near, PROFILES} from './farm.mjs'

export const D = 30 * FT, RINGS = 7, RING_H = 44 * IN, EAVE = 25 * FT + 9 * IN, PEAK = 34 * FT + 10 * IN, ROOF_DEG = 30
const CORR = {pitch: 4 * IN, depth: 11.4 * MM}, SHEET = 1.0 * MM, SHEETS = 10, FILL = 38 * IN, SLAB = 0.15
export const DIAG = 17.7

export function buildBin(b) {
    const lod = b.lod, R = new Near(b), seg = [80, 40, 20][lod]
    const ro = D / 2 + CORR.depth // the crests
    const r = D / 2, base = EAVE - RINGS * RING_H // 1 in: Sukup's eave less 7 rings, the base angle under the first ring
    const yE = SLAB + EAVE, yP = SLAB + PEAK // the eave and the peak over the slab's top
    const tan = Math.tan(ROOF_DEG * Math.PI / 180), rc = FILL / 2 + 0.03 // the peak collar's outer radius
    const yRoof = rr => yE + (ro - rr) * tan // the roof sheet's underside: through the crests at the eave
    const collarH = yP - yRoof(rc) - 0.05 // the collar stands to the peak, under a 50 mm cap rise (chosen to meet 34'10")
    // ---- slab (with a curb under the wall) ----
    b.cyl('slab', 'concrete', [0, 0, 0], r + 0.3, SLAB, {segments: seg}); R.add('slab', [-r - 0.3, 0, -r - 0.3], [r + 0.3, SLAB, r + 0.3])
    b.lathe('base-angle', 'steel-galv', [[r - 0.04, SLAB], [ro, SLAB], [ro, SLAB + base], [r - 0.04, SLAB + base]], {segments: seg, closed: true}); R.add('base-angle', [-ro, SLAB, -ro], [ro, SLAB + base, ro])
    b.contact('base-angle', 'slab')
    const yB = SLAB + base // the rings stand on the base angle
    // ---- the rings: each a corrugated band (the outside corrugated; the inside drawn flat), 4 points a corrugation ----
    const mode = lod === 0 ? 'full' : 'coarse', per = mode === 'full' ? 4 : 2
    for (let k = 0; k < RINGS; k++) {
        const ya = yB + k * RING_H, n = Math.round(RING_H / CORR.pitch), prof = [[r - SHEET, ya], [r - SHEET, ya + RING_H]]
        const outer = []
        if (lod < 2) for (let i = 0; i <= n * per; i++) { const y = ya + RING_H * i / (n * per), v = 0.5 + 0.5 * Math.sin(2 * Math.PI * i / per); outer.push([r + CORR.depth * (mode === 'full' ? v : (i % 2 ? 1 : 0)), y]) }
        else outer.push([r + CORR.depth / 2, ya], [r + CORR.depth / 2, ya + RING_H]) // LOD 2: flat at the mean (1.3 px pitch at 159 m)
        const nm = `ring-${k}`
        b.lathe(nm, 'steel-galv', [[r - SHEET, ya], ...outer.slice().reverse().reverse(), [r - SHEET, ya + RING_H]].reverse(), {segments: seg, closed: true})
        R.add(nm, [-ro, ya, -ro], [ro, ya + RING_H, ro])
        b.contact(nm, k ? `ring-${k - 1}` : 'base-angle')
    }
    // ---- stiffeners: two a sheet, hat sections on the crests from the slab to the eave ----
    const rotBox = (nm, ra, rb, w, ya, yb, a) => {
        b.run({op: 'primitive', type: 'cube', name: nm, width: rb - ra, height: yb - ya, depth: w, position: [(ra + rb) / 2, (ya + yb) / 2, 0]})
        b.run({op: 'transform', object: nm, angle: a, axis: 'y', pivot: [0, 0, 0]}); b.run({op: 'applyTransform', object: nm})
        const c = [Math.cos(a), -Math.sin(a)], tz = [Math.sin(a), Math.cos(a)], pts = [ra, rb].flatMap(q => [-w / 2, w / 2].map(u => [q * c[0] + u * tz[0], q * c[1] + u * tz[1]]))
        return R.add(nm, [Math.min(...pts.map(p => p[0])), ya, Math.min(...pts.map(p => p[1]))], [Math.max(...pts.map(p => p[0])), yb, Math.max(...pts.map(p => p[1]))])
    }
    const nS = SHEETS * 2, aS = k => 2 * Math.PI * (k + 0.5) / nS // between the door (at -90°) and its neighbours
    for (let k = 0; k < nS; k++) { const nm = rotBox(`stiffener-${k}`, ro + 0.5 * MM, ro + 60 * MM, 0.10, yB, yRoof(ro + 60 * MM) - 1 * MM, aS(k)); b.add(nm, 'steel-galv') } // up under the roof's overhang
    // ---- roof: a cone of sheets from the eave up to the collar, ribs every sheet (40), the collar, the domed cap ----
    const eaveOver = 0.06 // (chosen) the roof sheets overhang the wall
    const rE = ro + eaveOver, tR = SHEET / Math.cos(ROOF_DEG * Math.PI / 180)
    b.lathe('roof', 'steel-galv', [[rE, yRoof(rE)], [rE, yRoof(rE) + tR], [rc, yRoof(rc) + tR], [rc, yRoof(rc)]], {segments: seg, closed: true})
    R.add('roof', [-rE, yRoof(rE), -rE], [rE, yRoof(rc) + tR, rE])
    const yTop = rr => yRoof(rr) + tR
    if (lod < 2) for (let k = 0; k < 40; k++) { // 3 in ribs (rafters) on the roof sheets' laps
        const nm = `rib-${k}`, a = 2 * Math.PI * (k + 0.5) / 40, h = 3 * IN, w = 30 * MM
        b.prismZ(nm, 'steel-galv', [[rE - 0.01, yTop(rE - 0.01)], [rc + 0.01, yTop(rc + 0.01)], [rc + 0.01, yTop(rc + 0.01) + h * 0.3], [rE - 0.01, yTop(rE - 0.01) + h]], -w / 2, w / 2)
        b.run({op: 'transform', object: nm, angle: a, axis: 'y', pivot: [0, 0, 0]}); b.run({op: 'applyTransform', object: nm})
        const c = [Math.cos(a), -Math.sin(a)], pts = [rc, rE].map(q => [q * c[0], q * c[1]])
        R.add(nm, [Math.min(...pts.map(p => p[0])) - 0.02, yTop(rE), Math.min(...pts.map(p => p[1])) - 0.02], [Math.max(...pts.map(p => p[0])) + 0.02, yTop(rc) + h, Math.max(...pts.map(p => p[1])) + 0.02])
    }
    const yC = yRoof(rc) // the collar: a ring from the roof's inner edge up
    b.lathe('collar', 'steel-galv', [[FILL / 2, yC], [rc, yC], [rc, yC + collarH], [FILL / 2, yC + collarH]], {segments: seg, closed: true}); R.add('collar', [-rc, yC, -rc], [rc, yC + collarH, rc])
    b.lathe('fill-cap', 'steel-galv', [[0, yP], [rc + 0.04, yC + collarH + 0.01], [rc + 0.04, yC + collarH], [0, yP - 0.01]], {segments: [48, 24, 12][lod]}) // the domed cap: an open profile, axis to axis
    R.add('fill-cap', [-rc - 0.04, yC + collarH, -rc - 0.04], [rc + 0.04, yP, rc + 0.04])
    b.slides('fill-cap', [0, 1, 0], [0.1, 0.25]) // it rises on its rods (Sukup: it slides on steel rods)
    // ---- the manhole (20 x 35.5 in) near the eave on +x, its cover hinged on its upper edge ----
    const mr = r - 0.7, mw = 20 * IN, ml = 35.5 * IN, ang = ROOF_DEG * Math.PI / 180
    const lowR = mr + ml / 2 * Math.cos(ang), hiR = mr - ml / 2 * Math.cos(ang)
    b.prismZ('manhole', 'steel-galv', [[lowR, yTop(lowR)], [hiR, yTop(hiR)], [hiR, yTop(hiR) + 0.04], [lowR, yTop(lowR) + 0.04]], -mw / 2, mw / 2)
    R.add('manhole', [hiR, yTop(lowR), -mw / 2], [lowR, yTop(hiR) + 0.04, mw / 2])
    b.moves('manhole', [hiR, yTop(hiR) + 0.04, 0], 'z', [45, 100]) // lifts about its upper edge (+ turns +x towards +y)
    // ---- the roof ladder (eave to collar) and the side ladder (slab to eave) on +x, beside the manhole ----
    const lz = 0.47, lzs = 0 // the roof ladder beside the manhole; the side ladder between the stiffeners at ±9°
    for (const sz of [-1, 1]) {
        const z = lz + sz * 0.2, nm = `rladder-rail-${sz > 0 ? 'a' : 'b'}`, so = 0.09 // over the 3 in ribs
        b.prismZ(nm, 'steel-galv', [[rE - 0.05, yTop(rE - 0.05) + so], [rc + 0.15, yTop(rc + 0.15) + so], [rc + 0.15, yTop(rc + 0.15) + so + 0.04], [rE - 0.05, yTop(rE - 0.05) + so + 0.04]], z - 0.01, z + 0.01)
        R.add(nm, [rc + 0.15, yTop(rE) + so, z - 0.01], [rE - 0.05, yTop(rc + 0.15) + so + 0.04, z + 0.01])
        for (const [k, rr] of [['lo', rE - 0.15], ['hi', rc + 0.45]]) { const st = `${nm}-standoff-${k}`; const yb0 = yTop(Math.hypot(rr - 0.02, Math.abs(z) - 0.01)); R.box(st, 'steel-galv', [rr - 0.02, yb0, z - 0.01], [rr + 0.02, yTop(rr + 0.02) + so, z + 0.01]) } // from the cone (at its highest corner) up to the rail
    }
    const lenR = (rE - rc - 0.2) / Math.cos(ang), nr = Math.floor(lenR / 0.3)
    if (lod < 2) for (let i = 1; i < nr; i++) {
        const rr = rE - 0.05 - (i * 0.3) * Math.cos(ang), y = yTop(rr) + 0.09 + 0.04 + 0.0095, nm = `rladder-rung-${i}`
        b.cyl(nm, 'steel-galv', [rr, y, lz - 0.19], 0.0095, 0.38, {axis: 'z', segments: 8}); R.add(nm, [rr - 0.01, y - 0.01, lz - 0.19], [rr + 0.01, y + 0.01, lz + 0.19])
    }
    // side ladder: rails 7 in off the crests on brackets, rungs every 12 in, from 0.3 m over the slab to the eave
    const lx = ro + 7 * IN, ly0 = yB + 0.3
    for (const sz of [-1, 1]) {
        const z = lzs + sz * 0.2, nm = `sladder-rail-${sz > 0 ? 'a' : 'b'}`
        R.box(nm, 'steel-galv', [lx - 0.03, ly0, z - 0.01], [lx + 0.03, yE + 1.0, z + 0.01])
        for (const y of [ly0 + 0.5, (ly0 + yE) / 2, yE - 0.3]) { const br = `${nm}-bracket-${Math.round(y * 10)}`; R.box(br, 'steel-galv', [Math.sqrt(ro * ro - (z + 0.01) ** 2) + 1 * MM, y, z - 0.01], [lx - 0.03, y + 0.04, z + 0.01]) } // from the crests out
    }
    if (lod < 2) for (let y = ly0 + 0.3, i = 0; y < yE + 0.9; y += 12 * IN, i++) { const nm = `sladder-rung-${i}`; b.cyl(nm, 'steel-galv', [lx, y, lzs - 0.19], 0.0095, 0.38, {axis: 'z', segments: 8}); R.add(nm, [lx - 0.01, y - 0.01, lzs - 0.19], [lx + 0.01, y + 0.01, lzs + 0.19]) }
    // ---- the door: a 26 x 38 in opening in the first ring facing +z, a frame, an outer cover hinged on its -x side ----
    const dw = 26 * IN, dh = 38 * IN, dy = yB + 0.04 // within the first ring (44 in) with its frame
    const F = 0.03
    b.run({op: 'primitive', type: 'cube', name: 'door-hole', width: dw + 2 * F, height: dh + 2 * F, depth: 0.5, position: [0, dy + dh / 2, r]})
    b.cut('ring-0', ['door-hole'])
    b.opening('the door frame\'s hole (26 x 38 in clear inside the frame)', 'ring-0', [-dw / 2 - F, dy - F, r - 0.2], [dw / 2 + F, dy + dh + F, r + 0.2], 'z')
    const zf = Math.sqrt(r * r - (dw / 2 + F) ** 2) - SHEET // the frame's back: inside the sheet at the frame's corners
    const fr = (n, x0, x1, ya, yb2) => { R.box(n, 'steel-galv', [x0, ya, zf], [x1, yb2, ro + 0.03]); return n }
    fr('door-frame-l', -dw / 2 - F, -dw / 2, dy - F, dy + dh + F); fr('door-frame-r', dw / 2, dw / 2 + F, dy - F, dy + dh + F)
    fr('door-frame-b', -dw / 2, dw / 2, dy - F, dy); fr('door-frame-t', -dw / 2, dw / 2, dy + dh, dy + dh + F)
    R.box('door', 'steel-galv', [-dw / 2 - F, dy - F, ro + 0.03], [dw / 2 + F, dy + dh + F, ro + 0.05])
    b.moves('door', [-dw / 2 - F, 0, ro + 0.05], 'y', [-60, -120, -160]) // swings out on its -x edge
    // ---- an aeration fan on -x: a transition duct from the wall, the fan housing on a stand (chosen; LOD 0, 1) ----
    { // kept at LOD 2: it sets the bounds (at -x) and the steel-dark slot
        R.box('fan-duct', 'steel-galv', [-ro - 0.6, yB + 0.1, -0.3], [-r + 0.05, yB + 0.7, 0.3])
        b.run({op: 'primitive', type: 'cylinder', name: 'fan-duct-cut', radius: ro + 0.5 * MM, height: 1.2, segments: seg, position: [0, yB + 0.4, 0]})
        b.cut('fan-duct', ['fan-duct-cut']) // the duct's inner end cut to the ring
        b.cyl('fan', 'steel-dark', [-ro - 1.4, yB + 0.5, 0], 0.4, 0.8, {axis: 'x', segments: [32, 16, 10][lod]}); R.add('fan', [-ro - 1.4, yB + 0.1, -0.4], [-ro - 0.6, yB + 0.9, 0.4])
        R.box('fan-stand', 'steel-dark', [-ro - 1.3, 0, -0.3], [-ro - 0.7, yB + 0.1, 0.3]) // on the grade, beyond the slab
    }
    R.allPairs('where two parts\' boxes overlap they may only touch (real intersection)')
    return {r, ro, yB, yRoof, yTop, rc, collarH, mr}
}
