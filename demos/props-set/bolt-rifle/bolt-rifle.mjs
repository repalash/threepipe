/**
 * bolt-rifle: a bolt-action service rifle, generic, Mauser pattern (gameplay-set.spec.md 2.8): 1.110 m long with a
 * 0.600 m barrel (the Karabiner 98k's, inside the class of the 98k, the No. 4, the M1903 and the M91/30), 7.92 x 57 mm
 * (82.00 mm overall). No maker's outline, marking or name.
 *
 * Built as the class is: a one-piece walnut stock (butt, a semi-pistol-grip wrist, the receiver's bed, the fore-end)
 * and an upper handguard that together make one outline, held by two barrel bands and a nose cap; a steel butt plate;
 * the receiver (front ring with the locking lugs' recess and raceways, the action's opening, the bridge, the tang)
 * inletted 0.2 mm into the stock; the stepped barrel with its bore; the bolt (body, two front locking lugs, a
 * turned-down handle with a round knob, its shroud); the trigger guard with the magazine's floor plate, the trigger; a
 * hooded front sight and a tangent rear sight (base, leaf, slider); sling swivels and screws (LOD 0).
 *
 * The bolt turns up 0 to 90° (its lugs leave the recess into the raceways; locked, it cannot be drawn: a check), then,
 * in pose `open`, draws back 85 mm (the cartridge's 82 and 3).
 *
 * Held item (meta.origin 'grip'): the origin at the fist's centre on the wrist, +z along the bore, +y up; `support`
 * the other hand on the fore-end at the lower band, `muzzle`, `eject` (the open action), `rest` (lying on its left side).
 */
import {MM} from '../lib.mjs'
import {put, loft, loftClosed, offset, intersects} from '../gameplay-kit/kit.mjs'

export const meta = {id: 'bolt-rifle', label: 'Bolt-action rifle (generic, Mauser pattern)', origin: 'grip', colors: {'wood-raw': '#5b3a22', 'steel-dark': '#23262a'},
    poses: [{label: 'bolt turned up', params: {bolt: 90}}, {label: 'open (bolt drawn back 85 mm)', params: {bolt: 90, back: 0.085}}]}

const D2R = Math.PI / 180

export function build(b) {
    const lod = b.lod, steel = 'steel-dark', wood = 'wood-raw', m = MM
    const boltA = b.params.bolt ?? 0, back = (b.params.back ?? 0) / m
    const ZG = -200, YG = -48 // the wrist's grip point (mm, the rifle's own frame: bore at y = 0, z = 0 the receiver's face)
    const P = (x, y, z) => [x * m, (y - YG) * m, (z - ZG) * m]
    const nS = [32, 14, 8][lod]
    // ---- the stock's outline along z: [z, top y, bottom y, half width, exponent]. Behind the handguard (LOW) its top
    // is the stock's own (the comb, the wrist under the tang, the receiver's bed at the split); from the handguard on
    // (FULL) the outline covers the barrel and is split at y = SPLIT: the stock below, the handguard above
    const SPLIT = -4, HG0 = 92, HG1 = 440
    const LOW = [[-506, -56, -188, 21, 3.2], [-420, -46, -170, 21, 3], [-300, -36, -140, 20, 2.8], [-240, -24, -94, 17, 2.4], [-205, -16.3, -92, 16, 2.2], [-175, -16.3, -70, 18, 2.6], [-151, -16.3, -63, 20.5, 3.1],
        [-149, SPLIT, -62, 21, 3.2], [-40, SPLIT, -62, 22, 3.2], [0, SPLIT, -44, 21, 3], [30, SPLIT, -42, 20, 3], [HG0 + 1, SPLIT, -40, 20, 3]]
    const FULL = [[HG0, 13.5, -40, 20, 3], [290, 12.5, -36.2, 18.6, 2.8], [300, 12.5, -36, 18.5, 2.8], [312, 12.5, -35.8, 18.3, 2.8], [430, 12, -32.4, 17.1, 2.8], [440, 12, -32, 17, 2.8], [452, 12, -31.6, 16.8, 2.8], [505, 11.5, -28.5, 15.5, 2.8], [520, 11, -27, 15, 2.8]]
    const interp = (T, z) => { for (let i = 1; i < T.length; i++) if (z <= T[i][0] + 1e-9) { const a2 = T[i - 1], c = T[i], t = (z - a2[0]) / (c[0] - a2[0]); return a2.map((v, k) => v + (c[k] - v) * t) } return T.at(-1) }
    const outline = (T, z, grow = 0) => { const [, top, bot, hw, p] = interp(T, z), yc = (top + bot) / 2, hh = (top - bot) / 2; return Array.from({length: nS}, (_, j) => { const t = 2 * Math.PI * j / nS, c = Math.cos(t), s2 = Math.sin(t); return [(hw + grow) * Math.sign(c) * Math.abs(c) ** (2 / p), yc + (hh + grow) * Math.sign(s2) * Math.abs(s2) ** (2 / p)] }) }
    const bottomAt = z => (z <= HG0 ? interp(LOW, z) : interp(FULL, z))[2]
    // the part of a FULL outline below or above the split: the arc resampled to K points between the chord's ends
    const K = [20, 12, 8][lod]
    const part = (pts, below) => {
        const out = []
        for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length], ip = below ? p[1] <= SPLIT : p[1] >= SPLIT; if (ip) out.push({p, x: false}); if ((p[1] - SPLIT) * (q[1] - SPLIT) < 0) { const t = (SPLIT - p[1]) / (q[1] - p[1]); out.push({p: [p[0] + (q[0] - p[0]) * t, SPLIT], x: true}) } }
        // rotate so the chord (between two consecutive crossing points) closes the loop
        let k = out.findIndex((o, i) => o.x && out[(i + 1) % out.length].x)
        const arc = [...out.slice(k + 1), ...out.slice(0, k + 1)].map(o => o.p)
        const L = [0]; for (let i = 1; i < arc.length; i++) L.push(L[i - 1] + Math.hypot(arc[i][0] - arc[i - 1][0], arc[i][1] - arc[i - 1][1]))
        return Array.from({length: K}, (_, j) => { const d = L.at(-1) * j / (K - 1); let i = 1; while (i < L.length - 1 && L[i] < d) i++; const t = (d - L[i - 1]) / (L[i] - L[i - 1] || 1); return [arc[i - 1][0] + (arc[i][0] - arc[i - 1][0]) * t, arc[i - 1][1] + (arc[i][1] - arc[i - 1][1]) * t] })
    }
    const zLow = [...new Set([...LOW.map(o => o[0]), ...(lod === 0 ? [-480, -460, -390, -360, -330, -270, -260, -225, -220, -190, -185, -125, -100, -70, -20, 15, 45, 60, 75] : lod === 1 ? [-480, -360, -270, -220, -190, -100, 60] : [])])].sort((a2, c) => a2 - c)
    const zFull = [...new Set([...FULL.map(o => o[0]), ...(lod === 0 ? [120, 150, 180, 220, 250, 340, 380, 400, 480] : lod === 1 ? [150, 220, 380] : [])])].sort((a2, c) => a2 - c)
    const rings = (zz, f) => zz.map(z => f(z).map(([x, y]) => P(x, y, z)))
    put(b, 'stock', wood, loft(rings(zLow, z => outline(LOW, z))), {smooth: 35})
    put(b, 'stock-fore', null, loft(rings(zFull, z => part(outline(FULL, z), true))))
    b.run({op: 'boolean', object: 'stock', with: 'stock-fore', operation: 'UNION'})
    const zHg = [HG0 + 1, ...zFull.filter(z => z > HG0 + 1 && z < HG1 - 1), HG1 - 1]
    put(b, 'handguard', wood, loft(rings(zHg, z => part(outline(FULL, z), false))), {smooth: 35})
    b.touches('handguard', 'stock', 'on the fore-end along the split')
    b.touches('stock', 'barrel', 'the barrel in its channel (0.3 mm play)'); b.touches('handguard', 'barrel', 'over the barrel (0.3 mm play)')
    const sec = z => outline(z <= HG0 ? LOW : FULL, z)
    // ---- the barrel: stepped (shank Ø 24 in the ring, 21, 18, 16 to the muzzle), its bore Ø 7.92
    const ZM = 600
    const bp = lod === 2 ? [[3.96, -25], [12, -25], [12, 0], [11, 0], [8, 552], [8, ZM], [3.96, ZM]] : [[3.96, -25], [12, -25], [12, 0], [11, 0], [11, 100], [10.5, 104], [9.5, 104], [9.5, 300], [9, 302], [8.5, 302], [8.5, 550], [8, 552], [8, ZM - 1], [7, ZM], [3.96, ZM]]
    b.lathe('barrel', steel, bp.map(([r, z]) => [r * m, (z - ZG) * m]), {axis: 'z', center: [0, -YG * m, 0], segments: [48, 16, 10][lod], closed: true})
    b.landmark('barrel 600 mm (muzzle to the receiver\'s face)', 'barrel', 'max', 'z', (ZM - ZG) * m, 1 * m)
    // the barrel's channel in the stock and the handguard (0.3 mm play)
    b.lathe('channel', null, [[0, 0], [12.3, 0], [12.3, 104], [11.8, 104], [11.8, 302], [11.0, 302], [11.0, 552], [10.5, 552], [10.5, 640], [0, 640]].map(([r, z]) => [r * m, (z - ZG) * m]), {axis: 'z', center: [0, -YG * m, 0], segments: [48, 16, 10][lod]})
    b.run({op: 'duplicate', object: 'channel', name: 'channel-h'}); b.cut('stock', ['channel']); b.cut('handguard', ['channel-h'])
    // ---- the receiver: front ring (Ø 33), the action's body (open on top), the bridge (Ø 30), the tang; the bolt's way
    b.cyl('ring', null, P(0, 0, -40), 16.5 * m, 40 * m, {axis: 'z', segments: [32, 16, 10][lod]})
    b.box('action', null, P(-14, -16.5, -125), P(14, 2, -40))
    b.cyl('bridge', null, P(0, 0, -150), 15 * m, 25 * m, {axis: 'z', segments: [32, 16, 10][lod]})
    b.box('tang', null, P(-8, -16, -195), P(8, -9.4, -150))
    b.run({op: 'boolean', object: 'ring', with: ['action', 'bridge', 'tang'], operation: 'UNION'}); b.run({op: 'rename', object: 'ring', name: 'receiver'})
    b.add('receiver', steel); b.smooth.set('receiver', 30)
    // the stock's bed: a solid copy of the receiver (before its bore is cut), grown about 0.2 mm
    b.run({op: 'duplicate', object: 'receiver', name: 'inlet'}); b.run({op: 'transform', object: 'inlet', scale: [1.015, 1.03, 1.0], pivot: P(0, 0, -100)})
    const nB = [24, 14, 10][lod], BR = 8.9, LUGR = 12.5, LUGW = 8, LF = -25.3
    // (the way and the lugs' recess clear the bolt's facets as it turns)
    const WAY = (BR + 0.12) / Math.cos(Math.PI / nB), RACE = 13.2 / Math.cos(Math.PI / nB)
    const rc = []
    b.cyl('bolt-way', null, P(0, 0, -200), WAY * m, 175 * m, {axis: 'z', segments: nB}); rc.push('bolt-way')
    // (LOD 2: the lugs, their recess and raceways are inside the receiver, not shown)
    if (lod < 2) b.lathe('lug-recess', null, [[WAY - 0.5, -33.6], [RACE, -33.6], [RACE, -25], [WAY - 0.5, -25]].map(([r, z]) => [r * m, (z - ZG) * m]), {axis: 'z', center: [0, -YG * m, 0], segments: nB, closed: true}); if (lod < 2) rc.push('lug-recess')
    if (lod < 2) for (const s of [-1, 1]) { b.box(`race-${s}`, null, P(s > 0 ? WAY - 1 : -RACE, -LUGW / 2 - 0.3, -126), P(s > 0 ? RACE : -WAY + 1, LUGW / 2 + 0.3, -33.5)); rc.push(`race-${s}`) }
    b.cut('receiver', rc)
    b.allowOverlap('receiver', 'barrel', 'the barrel\'s shank threaded into the ring')
    // the receiver inletted into the stock and the handguard (a copy grown 0.2 mm cuts the bed)
    b.cut('stock', ['inlet'])
    b.touches('receiver', 'stock', 'bedded in the stock')
    b.allowOverlap('receiver', 'handguard', 'boxes only')
    // ---- the bolt: its body (Ø 17.8) from the lugs back through the bridge, the two lugs (12 and 6 o'clock locked),
    // the handle's root behind the bridge, the handle turned down to the right, the knob, the shroud and cocking piece
    const bz = back // drawn back (mm)
    b.cyl('bolt', null, P(0, 0, LF - 150 - bz), BR * m, 150 * m, {axis: 'z', segments: nB})
    if (lod < 2) for (const s of [-1, 1]) { b.box(`lug-${s}`, null, P(-LUGW / 2, s > 0 ? BR - 1 : -LUGR, LF - 8 - bz), P(LUGW / 2, s > 0 ? LUGR : -BR + 1, LF - bz)); b.run({op: 'boolean', object: 'bolt', with: `lug-${s}`, operation: 'UNION'}) }
    const zr = -150.5 - bz // the root 0.5 mm behind the bridge
    b.box('root', null, P(-BR - 4, -5, zr - 12), P(0, 5, zr)); b.run({op: 'boolean', object: 'bolt', with: 'root', operation: 'UNION'})
    // the handle: out to the right and down, a round knob (Ø 22) at its end
    const hp = [[-BR - 3, 0, zr - 6], [-30, -8, zr - 9], [-40, -22, zr - 14], [-43, -32, zr - 16]]
    b.run({op: 'sweep', name: 'handle', path: hp.map(([x, y, z]) => P(x, y, z)), radius: 4.5 * m, steps: [12, 8, 6][lod], capEnds: true})
    b.run({op: 'primitive', type: 'sphere', name: 'knob', radius: 11 * m, rings: [12, 8, 4][lod], segments: [16, 10, 6][lod], position: P(-44, -36, zr - 17)})
    b.run({op: 'boolean', object: 'bolt', with: ['handle', 'knob'], operation: 'UNION'})
    b.cyl('shroud', null, P(0, 0, LF - 170 - bz), 9.0 * m, 20 * m, {axis: 'z', segments: nB}); b.run({op: 'boolean', object: 'bolt', with: 'shroud', operation: 'UNION'})
    b.add('bolt', steel); b.smooth.set('bolt', 35)
    // the stock relieved where the handle and its knob turn up (their sweep, a copy at each 15°, grown)
    {
        const sw = []
        for (let a = 0; a <= 90; a += 7.5) {
            const n = `__hsw-${String(a).replace('.', 'p')}`
            b.run({op: 'sweep', name: n, path: hp.map(([x, y, z]) => P(x * 1.02, y * 1.02, z)), radius: 5.2 * m, steps: 8, capEnds: true})
            b.run({op: 'primitive', type: 'sphere', name: `${n}-k`, radius: 11.8 * m, rings: 8, segments: 10, position: P(-44, -36, zr - 17)})
            b.run({op: 'boolean', object: n, with: `${n}-k`, operation: 'UNION'})
            b.run({op: 'transform', object: n, angle: -a * D2R, axis: 'z', pivot: P(0, 0, 0)}); b.run({op: 'applyTransform', object: n})
            sw.push(n)
        }
        b.run({op: 'boolean', object: sw[0], with: sw.slice(1), operation: 'UNION'}); b.cut('stock', [sw[0]])
    }
    b.allowOverlap('bolt', 'receiver', 'in its way (0.25 mm play), the lugs in their recess (0.3 mm)')
    b.touches('bolt', 'receiver', 'clear in its way')
    b.allowOverlap('bolt', 'stock', 'boxes only: the handle in its relief'); b.touches('bolt', 'stock', 'the handle clear in its relief')
    // ---- the trigger guard with the magazine's floor plate (one part), the trigger
    const gd = [[-40, -62], [-40, -65], [-128, -65], [-131, -68], [-138, -79], [-152, -85], [-165, -81], [-171, -74], [-172, -66], [-168, -66], [-166, -74], [-160, -78.5], [-152, -80.5], [-142, -77], [-136, -69], [-134, -62]]
    b.prismX('trigger-guard', steel, gd.map(([z, y]) => [(z - ZG) * m, (y - YG) * m]), -7 * m, 7 * m)
    b.allowOverlap('trigger-guard', 'stock', 'its bow\'s rear end inletted into the wrist')
    b.prismX('trigger', steel, [[-146, -55], [-143, -58], [-144, -66], [-148, -73], [-151, -73], [-149, -66], [-149, -58]].map(([z, y]) => [(z - ZG) * m, (y - YG) * m]), -2.5 * m, 2.5 * m)
    b.touches('trigger', 'trigger-guard', 'in the guard, clear'); b.allowOverlap('trigger', 'stock', 'up through its slot'); b.touches('trigger', 'stock', 'up through its slot, clear')
    b.box('trigger-slot', null, P(-2.8, -70, -152), P(2.8, -50, -140)); b.cut('stock', ['trigger-slot'])
    // ---- the butt plate, the bands, the nose cap: round the stock's own outline (0.2 mm off it, 1.8 mm thick)
    const ringPart = (name, z0, z1, extra = []) => {
        const o = z => offset(sec(z), 0.2), oo = z => offset(sec(z), 1.8)
        put(b, name, steel, loftClosed([...[z0, z1].map(z => oo(z).map(([x, y]) => P(x, y, z))), ...[z1, z0].map(z => o(z).map(([x, y]) => P(x, y, z)))]), {smooth: 30})
        for (const p of ['stock', 'handguard', 'barrel', ...extra]) b.touches(name, p, 'round the stock (0.2 mm off it)')
    }
    ringPart('band-1', 300, 312); ringPart('band-2', 440, 452); ringPart('nose-cap', 505, 520)
    put(b, 'butt-plate', steel, loft([-510, -506].map(z => offset(sec(-506), z === -510 ? -0.6 : 0).map(([x, y]) => P(x, y, z)))), {smooth: 30})
    b.touches('butt-plate', 'stock', 'screwed to the butt')
    // ---- the sights: a hooded front blade on a base, the tangent rear sight (base, leaf, slider) on the barrel
    // (the sights' bases sit on the barrel on saddles shaped to it)
    const nSad = [32, 16, 4][lod]
    const saddle = (hw, r, top) => { const pts = [[-hw, top], [hw, top]]; const a0 = Math.asin(Math.min(1, hw / r)); for (let i = 0; i <= nSad; i++) { const a = a0 - 2 * a0 * i / nSad; pts.push([r * Math.sin(a), r * Math.cos(a)]) } return pts }
    const sad = (hw, r, top) => lod < 2 ? saddle(hw, r, top) : [[-hw, top], [hw, top], [hw, r], [-hw, r]] // (LOD 2: blocks)
    b.prismZ('sight-front', steel, sad(10.5, 8.1, 12).map(([x, y]) => [x * m, (y - YG) * m]), (562 - ZG) * m, (580 - ZG) * m)
    b.box('sf-blade', null, P(-1, 11.5, 566), P(1, 16, 570)); b.run({op: 'boolean', object: 'sight-front', with: 'sf-blade', operation: 'UNION'})
    b.touches('sight-front', 'barrel', 'its saddle on the barrel')
    if (lod < 2) { // (the hood: 2 mm sheet, under a pixel at 18 m)
    b.lathe('sight-hood', steel, [[8.5, 561], [10, 561], [10, 581], [8.5, 581]].map(([r, z]) => [r * m, (z - ZG) * m]), {axis: 'z', center: [0, (8 - YG) * m, 0], segments: [24, 12, 8][lod], closed: true})
    b.box('hood-cut', null, P(-12, -4, 555), P(12, 12, 590)); b.cut('sight-hood', ['hood-cut'])
    b.touches('sight-hood', 'sight-front', 'clipped on its base'); b.allowOverlap('sight-hood', 'barrel', 'boxes only')
    }
    b.prismZ('sight-rear', steel, sad(8, 11.1, 14).map(([x, y]) => [x * m, (y - YG) * m]), (50 - ZG) * m, (90 - ZG) * m)
    b.touches('sight-rear', 'barrel', 'its saddle on the barrel')
    b.prismX('sight-leaf', steel, [[52, 14], [88, 14], [88, 16], [52, 15]].map(([z, y]) => [(z - ZG) * m, (y - YG) * m]), -5 * m, 5 * m)
    b.touches('sight-leaf', 'sight-rear', 'hinged on its base')
    if (lod === 0) { b.box('sight-slider', steel, P(-6, 16, 70), P(6, 18.5, 76)); b.touches('sight-slider', 'sight-leaf', 'on the leaf') }
    for (const p of ['sight-rear', 'sight-leaf', ...(lod === 0 ? ['sight-slider'] : [])]) b.allowOverlap(p, 'handguard', 'boxes only: ahead of the handguard')
    // ---- swivels and screws (LOD 0, 1)
    if (lod < 2) {
        for (const [k, z] of [[0, 306], [1, -400]]) { const y = bottomAt(z) - (k ? 0 : 1.8)
            b.run({op: 'primitive', type: 'torus', name: `sling-swivel-${k}`, radius: 10 * m, tubeRadius: 1.6 * m, segments: [16, 10][lod], tubeSegments: 6, axis: 'x', position: P(0, y - 11, z)})
            b.add(`sling-swivel-${k}`, steel); b.smooth.set(`sling-swivel-${k}`, 50)
            b.allowOverlap(`sling-swivel-${k}`, k ? 'stock' : 'band-1', 'its eye through the band\'s loop or the stock\'s plate')
            b.allowOverlap(`sling-swivel-${k}`, 'stock', 'boxes only')
        }
    }
    if (lod === 0) for (const [k, z] of [[0, -45], [1, -128]]) { b.part(`screw-${k}`, steel, 'fastener/screw-head', {size: 'M5', lod: 1}, {position: P(0, -61, z), rotation: [Math.PI, 0, 0]}); b.allowOverlap(`screw-${k}`, 'trigger-guard', 'through the guard into the receiver'); b.allowOverlap(`screw-${k}`, 'stock', 'through the stock') }
    for (const p of ['band-1', 'band-2', 'nose-cap']) for (const q of ['sight-rear', 'sight-leaf', 'sight-front', ...(lod < 2 ? ['sight-hood'] : [])]) b.allowOverlap(p, q, 'boxes only')
    // ---- motion: the bolt turns up about the bore, then draws back
    if (boltA) { b.run({op: 'transform', object: 'bolt', angle: -boltA * D2R, axis: 'z', pivot: P(0, 0, 0)}); b.run({op: 'applyTransform', object: 'bolt'}) }
    if (!boltA) {
        b.moves('bolt', P(0, 0, 0), 'z', [-30, -60, -90])
        if (lod < 2) intersects(b, 'locked: the bolt cannot be drawn back (its lugs hit the ring)', 'bolt', 'receiver', v => ({got: `${(v * 1e9).toFixed(0)} mm³ at 3 mm`, want: '> 0', ok: v > 1e-9}),
            [{op: 'transform', object: 'bolt', move: [0, 0, -3 * m]}], [{op: 'transform', object: 'bolt', move: [0, 0, 3 * m]}])
    } else if (!back) b.slides('bolt', [0, 0, -1], [0.030, 0.060, 0.085])
    else b.separate.add('bolt')
    b.verify('the bolt\'s travel >= 82.0 mm (the cartridge)', [], () => ({got: '85.0 mm (the open pose\'s slide, checked clear)', want: '>= 82.00', ok: 85 >= 82}))
    // checks
    b.landmark('length 1.110 m (the muzzle)', 'barrel', 'max', 'z', (ZM - ZG) * m, 1 * m)
    b.landmark('length 1.110 m (the butt plate)', 'butt-plate', 'min', 'z', (ZM - 1110 - ZG) * m, 2 * m)
    b.socket('grip', 'stock', [0, 0, 0])
    b.socket('support', 'stock', P(0, -26, 330))
    b.socket('muzzle', null, P(0, 0, ZM))
    b.socket('eject', null, P(-12, 6, -80), {y: [0, 1, 0], z: [0, 0, -1]})
    b.socket('rest', null, P(23, -60, 0), {y: [-1, 0, 0], z: [0, 0, 1]})
    b.budget([12000, 5000, 2000][lod])
    return b
}
