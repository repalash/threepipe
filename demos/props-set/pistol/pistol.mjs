/**
 * pistol: a full-size semi-automatic pistol, generic (gameplay-set.spec.md 2.6): the median proportions of five service
 * pistols (Beretta 92, SIG P226, CZ 75, HK USP, M1911: Wikipedia infoboxes): 205 mm long, 138 mm high (the sights' top
 * to the magazine's base), 34 mm over the grip panels, a 24 mm slide, a 118 mm barrel, the grip raked 18°, 9 x 19 mm.
 * No maker's outline, marking or name.
 *
 * Parts as built: the slide (bevelled top edges, a 34 x 11 mm ejection port, 12 cocking serrations each side, sights in
 * dovetails), the barrel inside it (its chamber hood in the port, the bore Ø 9.0, the crown 1 mm inside the slide's
 * face), the frame (rails, dust cover, the trigger guard's loop, the raked grip with its magazine well, the
 * beavertail), the recoil guide's end under the muzzle, two grip panels (chequered at LOD 0, a screw each), the trigger,
 * the hammer, the slide stop, the safety, the magazine. The outside only: what shows through openings is real.
 *
 * Moving: the slide (and the barrel with it, simplified) slides back 34 mm (the cartridge's 29.69 mm and 4); the
 * trigger turns 0 to 12°, the hammer 0 to 75° (cocking: the spec's 60° leaves it in the slide's path), the magazine
 * slides out 120 mm. At rest the hammer is down against the slide, so the slide's travel is checked in pose `cocked`;
 * pose `locked-back` shows the slide back.
 *
 * Held item (meta.origin 'grip'): the origin at the fist's centre on the grip's axis (the middle finger), +z along the
 * bore, +y up (the bore's normal: the grip's rake is built in). `muzzle`, `eject`, `rest` (lying on its right side).
 */
import {MM} from '../lib.mjs'
import {Mesh, put, loft, prism, intersects, offset} from '../gameplay-kit/kit.mjs'

export const meta = {id: 'pistol', label: 'Semi-automatic pistol (generic)', origin: 'grip', colors: {'plastic-hdpe': '#1c1d1f'},
    poses: [{label: 'cocked', params: {hammer: 75}}, {label: 'locked back', params: {hammer: 75, slide: 0.034}}]}

const D2R = Math.PI / 180, RAKE = 18 * D2R, TR = Math.tan(RAKE)

export function build(b) {
    const lod = b.lod, steel = 'steel-blued', m = MM
    const hammerA = b.params.hammer ?? 0, slideX = b.params.slide ?? 0
    // the grip's lines in the pistol's own coordinates (mm, bore at y = 0, z forward): front strap and backstrap
    const zFS = y => 3 - (-47 - Math.min(y, -47)) * TR, zBS = y => -68 + (y + 118) * TR
    const yG = -50, zG = (zFS(yG) + zBS(yG)) / 2 // the fist's centre: the origin
    const P = (x, y, z) => [x * m, (y - yG) * m, (z - zG) * m] // pistol mm -> model metres (origin at the grip)
    const P2 = ([z, y]) => [(z - zG) * m, (y - yG) * m] // a [z, y] profile point for prismX ([z, y] in metres)
    // ---- the frame, one part: the upper frame (22 mm wide: rails, dust cover, the beavertail's sweep), the trigger
    // guard's loop (11 mm wide, a rounded front), the grip frame (a loft of rounded sections with a palm swell)
    const arc = (cz, cy, r, a0, a1, n) => Array.from({length: n + 1}, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * D2R; return [cz + r * Math.cos(a), cy + r * Math.sin(a)] })
    const upper = [[98, -14], [98, -22.5], ...arc(96, -22.5, 2.5, 0, -90, 3).slice(1), [54, -25], [50, -26.5], [8, -26.5], [4, -30], [zFS(-44), -44], [zBS(-44), -44], [zBS(-32), -32],
        [-66, -30.6], [-80, -29.9], [-92, -29.6], [-100, -29.4], ...arc(-101.5, -28.2, 1.6, -120, -270, 4), [-98.5, -27.2], [-96, -27], [-96, -14]]
    b.prismX('frame', steel, upper.map(P2), -11 * m, 11 * m)
    const gOut = [[56, -24], ...arc(41, -35, 15, 47, -90, lod ? 6 : 12).slice(1), [14, -50], ...arc(14, -42, 8, -90, -160, lod ? 2 : 4).slice(1), [2, -36], [2, -24]]
    const gIn = offset(gOut, -3.5).map(([z, y]) => [z, y > -28 ? -21 : y])
    b.prismX('guard', null, gOut.map(P2), -5.5 * m, 5.5 * m)
    b.prismX('guard-hole', null, gIn.map(P2), -7 * m, 7 * m); b.cut('guard', ['guard-hole'])
    // the grip: horizontal rounded sections (superellipse) between the straps; the backstrap swells 2.5 mm for the palm
    const swell = y => 2.5 * Math.sin(Math.PI * Math.min(1, Math.max(0, (y + 118) / 78)))
    const fz = y => zFS(y) + 0.8 * Math.sin(Math.PI * Math.min(1, Math.max(0, (y + 118) / 78))), bz = y => zBS(y) - swell(y)
    const gsec = (y, hw, inset, p) => { const zc = (fz(y) + bz(y)) / 2, hz = (fz(y) - bz(y)) / 2 - inset, n = [28, 14, 8][lod]; return Array.from({length: n}, (_, j) => { const t = 2 * Math.PI * j / n, c = Math.cos(t), sn = Math.sin(t); return P(hw * Math.sign(c) * Math.abs(c) ** (2 / p), y, zc + hz * Math.sign(sn) * Math.abs(sn) ** (2 / p)) }) }
    const gy = Array.from({length: [14, 7, 4][lod] + 1}, (_, i) => -118 + (78 - 0.01) * i / [14, 7, 4][lod])
    put(b, 'grip-frame', null, loft(gy.map(y => gsec(y, 14 + 0.6 * (1 - (y + 118) / 78), 0, 3.4))))
    b.run({op: 'duplicate', object: 'grip-frame', name: 'grip-solid'}) // (the panels are cut from a solid copy: the well is not theirs)
    b.run({op: 'boolean', object: 'frame', with: ['grip-frame', 'guard'], operation: 'UNION'})
    const guard = [[45, -24], [46, -34], [44, -41], [39, -46.5], [33, -48], [12, -48], [8, -45.5], [6.2, -38], [6.2, -24]]
    b.prismX('guard-cut', null, gIn.map(P2), -13 * m, 13 * m)
    void guard
    b.box('trigger-slot', null, P(-3.3, -26, 17), P(3.3, -17, 35))
    b.box('hammer-slot', null, P(-4.3, -30, -100), P(4.3, -13, -80))
    const cuts = ['guard-cut', 'trigger-slot', 'hammer-slot']
    // the magazine and its well on the grip's straight rake
    const magRing = (y, hw, hd, grow = 0) => { const zc = (3 - (-47 - y) * TR + zBS(y)) / 2 + 1.5; return [[hw + grow, y, zc + hd + grow], [-hw - grow, y, zc + hd + grow], [-hw - grow, y, zc - hd - grow], [hw + grow, y, zc - hd - grow]].map(([x, yy, z]) => P(x, yy, z)) }
    if (lod < 2) { put(b, 'mag-well', null, loft([magRing(-121, 11, 16.5, 0.3), magRing(-40, 11, 16.5, 0.3)])); cuts.push('mag-well') }
    b.cut('frame', cuts)
    // ---- the slide: 24 wide, its top edges bevelled 2 mm, on the frame's rails (y = -14); a channel for the barrel
    const sz0 = -95 + (slideX ? -slideX / m : 0), sz1 = 100 + (slideX ? -slideX / m : 0)
    const slideSec = [[-11.2, -14], [11.2, -14], [12, -13.2], [12, 8], [8.5, 12], [-8.5, 12], [-12, 8], [-12, -13.2]] // its top edges bevelled 4 mm, its lower edges 0.8 mm
    b.prismZ('slide', steel, slideSec.map(([x, y]) => [x * m, (y - yG) * m]), (sz0 - zG) * m, (sz1 - zG) * m)
    const sc = []
    b.cyl('barrel-way', null, P(0, 0, -19 + sz0 + 95 - 0.5), 7.3 * m, 125 * m, {axis: 'z', segments: [24, 16, 12][lod]}); sc.push('barrel-way')
    // the ejection port on the right (-x) side and top: 34 x 11 mm (chosen), from the breech forward
    // (across the top: the barrel's hood shows in it)
    b.box('port', null, P(-14, 1, -19 + sz0 + 95), P(6.6, 14, 15 + sz0 + 95)); sc.push('port'); sc.push('port')
    // the cocking serrations: 12 grooves 1 mm wide, 0.8 mm deep, 2.5 mm apart, both sides (LOD 0)
    if (lod === 0) for (let k = 0; k < 12; k++) for (const s of [-1, 1]) { const z = -90 + 2.5 * k + sz0 + 95, n = `serr-${k}-${s > 0 ? 'l' : 'r'}`; b.box(n, null, P(s > 0 ? 11.2 : -14, -12, z - 0.5), P(s > 0 ? 14 : -11.2, 8.5, z + 0.5)); sc.push(n) }
    // the sights' dovetails
    b.box('dt-front', null, P(-4, 10.5, 86 + sz0 + 95), P(4, 14, 92 + sz0 + 95)); b.box('dt-rear', null, P(-6, 10.5, -88 + sz0 + 95), P(6, 14, -82 + sz0 + 95)); sc.push('dt-front', 'dt-rear')
    // the slide's nose: its top front edge chamfered (6 x 7 mm) as the class's slides are
    b.prismX('nose', null, [[sz1 + 0.5, 12.5], [sz1 + 0.5, 5], [sz1 - 6, 12.5]].map(P2), -13 * m, 13 * m); sc.push('nose')
    b.cut('slide', sc)
    // the barrel: Ø 14 with the bore (Ø 9.0), 118 mm from the breech to the crown 1 mm inside the slide's face; its
    // chamber hood in the port
    const zb0 = 99 - 118 + sz0 + 95, zb1 = 99 + sz0 + 95
    b.lathe('barrel', steel, [[4.5 * m, zb0 * m], [7 * m, zb0 * m], [7 * m, (zb1 - 1) * m], [6.2 * m, zb1 * m], [4.5 * m, zb1 * m]].map(([r, z]) => [r, z - zG * m]), {axis: 'z', center: [0, -yG * m, 0], segments: [24, 16, 12][lod], closed: true})
    b.box('hood', null, P(-6, 0, zb0), P(6, 10.5, zb0 + 34))
    b.cyl('hood-bore', null, P(0, 0, zb0 - 2), 4.5 * m, 40 * m, {axis: 'z', segments: [24, 16, 12][lod]})
    b.cut('hood', ['hood-bore'])
    b.run({op: 'boolean', object: 'barrel', with: 'hood', operation: 'UNION'})
    b.allowOverlap('barrel', 'slide', 'in the slide\'s channel (0.3 mm play), its hood in the port')
    b.touches('barrel', 'slide', 'clear of the slide inside its channel')
    b.landmark('barrel 118 mm', 'barrel', 'size', 'z', 0.118, 0.5 * m)
    b.opening('the bore Ø 9.0 through the barrel', 'barrel', P(-3.15, -3.15, zb0 + 2), P(3.15, 3.15, zb1 - 2), 'z')
    // the sights in their dovetails
    b.box('sight-front', steel, P(-4, 10.5, 86 + sz0 + 95), P(4, 14, 92 + sz0 + 95))
    b.box('sight-front-blade', null, P(-1.5, 13.5, 86.5 + sz0 + 95), P(1.5, 17, 91.5 + sz0 + 95)); b.run({op: 'boolean', object: 'sight-front', with: 'sight-front-blade', operation: 'UNION'})
    b.box('sight-rear', steel, P(-6, 10.5, -88 + sz0 + 95), P(6, 14, -82 + sz0 + 95))
    b.box('sight-rear-top', null, P(-7, 13.5, -88 + sz0 + 95), P(7, 17, -83 + sz0 + 95))
    if (lod < 2) { b.box('sight-notch', null, P(-1.6, 15, -90 + sz0 + 95), P(1.6, 18, -80 + sz0 + 95)); b.cut('sight-rear-top', ['sight-notch']) }
    b.run({op: 'boolean', object: 'sight-rear', with: 'sight-rear-top', operation: 'UNION'})
    b.touches('sight-front', 'slide', 'in its dovetail'); b.touches('sight-rear', 'slide', 'in its dovetail')
    b.touches('slide', 'frame', 'on the frame\'s rails')
    // the recoil guide's end under the muzzle, in the dust cover (Ø 8)
    b.cyl('rg-hole', null, P(0, -20, 60), 4 * m, 40 * m, {axis: 'z', segments: [16, 12, 8][lod]}); b.cut('frame', ['rg-hole'])
    b.cyl('recoil-guide', steel, P(0, -20, 60), 4 * m, 38 * m, {axis: 'z', segments: [16, 12, 8][lod]})
    b.touches('recoil-guide', 'frame', 'in the dust cover')
    // the grip panels: shells over the grip frame's sides, their outer faces bulging (a rounder section, 16.8 mm out),
    // 2.5 mm short of the straps; chequered (LOD 0: pyramids on the face's own curve); a screw each
    const PX = 16.6, PP = 2.5
    const py = Array.from({length: [12, 6, 3][lod] + 1}, (_, i) => -114 + 71 * i / [12, 6, 3][lod])
    put(b, 'panels', null, loft(py.map(y => gsec(y, PX, 2.5, PP))))
    b.cut('panels', ['grip-solid'])
    for (const [n, s] of [['grip-panel-l', 1], ['grip-panel-r', -1]]) {
        b.run({op: 'duplicate', object: 'panels', name: n})
        b.box(`${n}-half`, null, P(s > 0 ? 0 : -30, -130, -140), P(s > 0 ? 30 : 0, -30, 40)); b.run({op: 'boolean', object: n, with: `${n}-half`, operation: 'INTERSECT'})
        b.add(n, 'plastic-hdpe'); b.smooth.set(n, 40)
        b.touches(n, 'frame', 'screwed to the grip frame')
        if (lod === 0) { // chequering: 2.3 mm pyramids, 0.35 mm proud of the panel's curved face, 6 mm in from its edges
            const ch = new Mesh()
            const surf = (y, z) => { const zc = (fz(y) + bz(y)) / 2, hz = (fz(y) - bz(y)) / 2 - 2.5, u = Math.min(1, Math.abs(z - zc) / hz); return PX * (1 - u ** PP) ** (1 / PP) }
            for (let y = -108; y <= -50; y += 2.5) { const zc = (fz(y) + bz(y)) / 2, hz = (fz(y) - bz(y)) / 2 - 2.5; for (let z = zc - hz + 7; z <= zc + hz - 7; z += 2.5) {
                const xF = (() => { const zc2 = (fz(y) + bz(y)) / 2, hz2 = (fz(y) - bz(y)) / 2, u = Math.min(1, Math.abs(z - zc2) / hz2); return (14 + 0.6 * (1 - (y + 118) / 78)) * (1 - u ** 3.4) ** (1 / 3.4) })()
                if (surf(y, z) - xF < 1.2 || [[-1.15, -1.15], [1.15, 1.15], [-1.15, 1.15], [1.15, -1.15]].some(([dy, dz]) => surf(y + dy, z + dz) - xF < 1.0)) continue // (only where the panel is thick enough)
                const c = [[y - 1.15, z - 1.15], [y - 1.15, z + 1.15], [y + 1.15, z + 1.15], [y + 1.15, z - 1.15]].map(([yy, zz]) => ch.v(P(s * (surf(yy, zz) - 0.2), yy, zz))), a2 = ch.v(P(s * (surf(y, z) + 0.35), y, z))
                ch.f(c[3], c[2], c[1], c[0]).f(c[0], c[1], a2).f(c[1], c[2], a2).f(c[2], c[3], a2).f(c[3], c[0], a2)
            } }
            put(b, `${n}-chequer`, 'plastic-hdpe', ch, {smooth: 10})
            b.allowOverlap(`${n}-chequer`, n, 'moulded in the panel\'s face (0.2 mm into it)'); b.touches(`${n}-chequer`, 'frame', 'on the panel, clear of the frame')
            const yS = -78, zS = (fz(yS) + bz(yS)) / 2
            b.part(`${n}-screw`, steel, 'fastener/screw-head', {size: 'M3', lod: 1}, {position: P(s * (PX - 1.4), yS, zS), rotation: [0, 0, -s * Math.PI / 2]})
            b.allowOverlap(`${n}-screw`, n, 'in its counterbore through the panel'); b.allowOverlap(`${n}-screw`, `${n}-chequer`, 'the screw\'s boss in the chequering')
        }
    }
    b.run({op: 'delete', object: 'panels'})
    // the trigger: a curved blade, 6 mm thick, on its pin; pulled, its foot comes back
    const trig = [[30, -18.5], [33.5, -21], [34, -27], [32, -34], [29, -40], [25, -44], [22.5, -43.5], [24.5, -39], [26.5, -33], [27.5, -27], [26, -21], [25.5, -18.5]]
    b.prismX('trigger', steel, trig.map(P2), -3 * m, 3 * m)
    const tPivot = P(0, -20.5, 29)
    b.allowOverlap('trigger', 'frame', 'in its slot (0.3 mm play): checked by real intersection, turning')
    b.touches('trigger', 'frame', 'in its slot, clear')
    // the hammer: down against the slide's back (0.2 mm), its spur above the slide's line; on its pin in the frame
    const ham = [[-86, -20], [-87, -24.5], [-92, -25.5], [-95.2, -22], [-95.2, 6], [-97, 11], [-101, 14], [-104.5, 13.5], [-105, 10], [-101, 6], [-99, -2], [-98, -14], [-95.5, -17], [-94, -24], [-91, -26.5], [-86.5, -25]]
    b.prismX('hammer', steel, [[-86, -16], [-95.2, -16], ...ham.slice(4, 14), [-86, -26]].map(P2), -4 * m, 4 * m)
    const hPivot = P(0, -21, -90)
    b.touches('hammer', 'frame', 'in its slot, clear'); b.allowOverlap('hammer', 'frame', 'in its slot (0.3 mm play)')
    b.allowOverlap('hammer', 'slide', 'boxes only: 0.2 mm behind it')
    // the slide stop and the safety: levers on the frame's left (+x) side; their pins
    b.prismX('slide-stop', steel, [[-2, -15], [30, -15], [33, -18], [30, -21], [8, -21], [-2, -19]].map(P2), 11 * m, 13 * m)
    b.touches('slide-stop', 'frame', 'on the frame\'s side')
    b.prismX('safety', steel, [[-88, -18], [-76, -18], [-74, -21], [-80, -26], [-88, -24]].map(P2), 11 * m, 12.5 * m)
    b.touches('safety', 'frame', 'on the frame\'s side')
    if (lod === 0) for (const [k, [y, z], part] of [[0, [-20.5, 29], 'trigger'], [1, [-21, -90], 'hammer'], [2, [-18, 14], 'slide-stop']]) {
        b.cyl(`pin-${k}`, steel, P(-11.3, y, z), 1.5 * m, 22.6 * m, {axis: 'x', segments: 8}); b.allowOverlap(`pin-${k}`, 'frame', 'driven through the frame')
        // the part turns on its pin: a hole clearing the pin's facets
        b.cyl(`pin-hole-${k}`, null, P(-6, y, z), (1.5 / Math.cos(Math.PI / 8) + 0.15) * m, 12 * m, {axis: 'x', segments: 8}); if (part !== 'slide-stop') { b.cut(part, [`pin-hole-${k}`]); b.allowOverlap(`pin-${k}`, part, 'boxes only: it turns on the pin') } else { b.run({op: 'delete', object: `pin-hole-${k}`}); b.allowOverlap(`pin-${k}`, part, 'the stop\'s pin through it') }
    }
    // the magazine: its body in the well (0.3 mm play), its base plate under the grip
    if (lod < 2) put(b, 'magazine', steel, loft([magRing(-118, 11, 16.5), magRing(-42, 11, 16.5)]), {smooth: 20})
    put(b, 'mag-base', steel, loft([magRing(-121, 12.5, 19, 0), magRing(-118, 12.5, 19, 0)]), {smooth: 20})
    if (lod < 2) { b.allowOverlap('magazine', 'mag-base', 'one part: the body in its base plate'); b.touches('magazine', 'frame', 'in its well'); b.attach('mag-base', 'magazine') }
    b.contact('frame', 'mag-base', 'y', 0.5 * m) // the grip frame's foot on the base plate
    b.allowOverlap('mag-base', 'frame', 'boxes only'); for (const s of ['l', 'r']) { b.allowOverlap('mag-base', `grip-panel-${s}`, 'boxes only'); b.allowOverlap('magazine', `grip-panel-${s}`, 'boxes only') }
    for (const p of ['slide', 'barrel', 'sight-front', 'sight-rear']) b.allowOverlap(p, 'frame', 'boxes only: above the rails')
    for (const p of ['trigger', 'slide-stop']) b.allowOverlap(p, 'slide-stop' === p ? 'trigger' : 'slide-stop', 'boxes only')
    b.allowOverlap('recoil-guide', 'slide', 'boxes only'); b.allowOverlap('recoil-guide', 'barrel', 'boxes only')
    b.allowOverlap('slide-stop', 'slide', 'boxes only'); b.allowOverlap('safety', 'slide', 'boxes only'); b.allowOverlap('safety', 'hammer', 'boxes only'); b.allowOverlap('sight-rear', 'hammer', 'boxes only'); b.allowOverlap('slide-stop', 'pin-*', 'boxes only')
    // moving parts
    for (const p of ['barrel', 'sight-front', 'sight-rear']) b.attach(p, 'slide')
    if (hammerA) { b.run({op: 'transform', object: 'hammer', angle: -hammerA * D2R, axis: 'x', pivot: hPivot}); b.run({op: 'applyTransform', object: 'hammer'}) }
    b.moves('hammer', hPivot, 'x', hammerA ? [] : [-37.5, -75])
    b.moves('trigger', tPivot, 'x', [6, 12])
    if (slideX) b.separate.add('slide')
    else b.slides('slide', [0, 0, -1], hammerA ? [0.017, 0.034] : [])
    if (lod < 2) b.slides('magazine', [0, -Math.cos(RAKE), -Math.sin(RAKE)], slideX ? [] : [0.06, 0.12])
    else b.slides('mag-base', [0, -Math.cos(RAKE), -Math.sin(RAKE)], slideX ? [] : [0.06, 0.12])
    if (hammerA) for (const p of ['slide', 'barrel', 'sight-front', 'sight-rear']) b.allowOverlap(p, 'hammer', 'boxes only: the cocked hammer under the slide\'s path')
    // checks
    if (!hammerA) b.envelope([0.034, 0.138, 0.205], 1 * m)
    b.verify('the ejection port: open 34 x 11 mm (>= 29.69, the cartridge)', ['in', 'out'].flatMap(w => {
        const g = w === 'in' ? -0.25 : 0.5, a = P(-13, 1.5 - g, -19 + sz0 + 95 - g), c = P(-9, 12.5 + g, 15 + sz0 + 95 + g)
        return [{op: 'primitive', type: 'cube', name: `__port-${w}`, width: c[0] - a[0], height: c[1] - a[1], depth: c[2] - a[2], position: a.map((v, i) => (v + c[i]) / 2)},
            {op: 'boolean', object: `__port-${w}`, with: 'slide', operation: 'INTERSECT', cutters: 'keep'}, {op: 'measure', mode: 'topology', object: `__port-${w}`}, {op: 'delete', object: `__port-${w}`}]
    }), r => { const vi = r[2]?.data?.[0]?.volume ?? 0, vo = r[6]?.data?.[0]?.volume ?? 0; return {got: `inside ${vi > 1e-9 ? 'touches' : 'clear'}, outside ${vo > 1e-9 ? 'touches' : 'clear'}`, want: 'clear, touches', ok: vi <= 1e-9 && vo > 1e-9} })
    b.socket('grip', lod < 2 ? 'magazine' : 'frame', [0, 0, 0])
    b.socket('muzzle', null, P(0, 0, zb1 + 1), {y: [0, 1, 0], z: [0, 0, 1]})
    b.socket('eject', null, P(-12, 7, -2 + sz0 + 95), {y: [0, 1, 0], z: [0, 0, -1]})
    b.socket('rest', null, P(-PX, -50, 0), {y: [1, 0, 0], z: [0, 0, 1]})
    b.budget([9000, 3000, 1300][lod])
    void prism; void intersects
    return b
}
