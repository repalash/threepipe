/**
 * oar: a 7'6" spoon-blade rowing oar for the St. Lawrence skiff (boats-set.spec.md 1.9).
 *
 * Truth: HAER NY-561 data pages: "7-1/2' oars with grips that overlap"; the Model No. 1 had "7 1/2' spoon blade oars that
 * were leathered and tipped with copper"; the basic model "a pair of straight blade oars". Length 2.286 m. Chosen: loom
 * Ø 45 mm, handle Ø 32 mm, the blade 0.60 x 0.14 m spooned 15 mm, the leather 0.40 m long centred on the pivot, the pivot
 * at 0.29 of the length from the handle end (the usual inboard of an oar, about 7/25 of it), a copper tip 25 mm deep.
 *
 * Frame: the oar along +x (handle at -x, blade at +x), its blade flat (feathered: the blade's face up, +y); the origin at
 * the pivot, the leather's centre, where the oar turns on its tholepin. Variant `straight`: a flat (unspooned) blade.
 * `oarParts(lod, opts)` gives the meshes in this frame, so a boat can place the pair at any angle.
 */
import {MM} from '../lib.mjs'
import {grid, outward, revolve, importMesh} from '../hull-kit/mesh.mjs'

export const L = 2.286, PIVOT = 0.29 * L // HAER NY-561: 7'6"; the pivot (chosen: 7/25 of the length inboard)
export const R_LOOM = 0.045 / 2, R_HANDLE = 0.032 / 2, LEATHER = 0.40, LEATHER_T = 2 * MM
const BLADE_L = 0.60, BLADE_W = 0.14, SPOON = 0.015, TIP = 0.025
const X0 = -PIVOT, XH = X0 + 0.14, XT = X0 + L - BLADE_L, XE = X0 + L // handle end, handle/loom, throat, tip

export const meta = {id: 'oar', label: 'Oar (7 ft 6 in, spoon blade)', ground: false, originPart: 'leather', colors: {'wood-raw': '#d9bf8f'},
    variants: {straight: {params: {blade: 'straight'}}}}

/** the loom's radius at x: full from the handle shoulder through the leather, tapering to the throat */
const loomR = x => {
    if (x <= LEATHER / 2) return R_LOOM
    const t = (x - LEATHER / 2) / (XT - LEATHER / 2)
    return R_LOOM - (R_LOOM - 0.016) * t * t * (3 - 2 * t)
}

/** the blade's half width and centre thickness at s (0 at the throat, 1 at the tip) */
const bladeW = s => (0.016 + (BLADE_W / 2 - 0.016) * Math.min(1, Math.sin(Math.PI / 2 * Math.min(1, s / 0.45)) ** 0.7))
const bladeT = s => 0.030 - 0.020 * Math.min(1, s / 0.5) ** 0.7 // 30 mm at the throat (the loom's 32), 10 mm from mid-blade

/** The oar's parts in its own frame: [{name, slot, mesh}]. */
export function oarParts(lod, {straight = false} = {}) {
    const seg = [12, 8, 4][lod] // multiples of 4: the round parts' extents are their diameters
    const out = []
    // the handle: a lathe, rounded at its end, its shoulder meeting the loom
    const hp = lod === 0
        ? [[0, X0], [R_HANDLE * 0.7, X0], [R_HANDLE * 0.95, X0 + 0.006], [R_HANDLE, X0 + 0.02], [R_HANDLE, XH], [0, XH]]
        : [[0, X0], [R_HANDLE, X0 + 0.01], [R_HANDLE, XH], [0, XH]]
    out.push({name: 'handle', slot: 'wood-raw', mesh: revolve(hp, seg, {axis: 'x'})})
    // the loom from the handle (its shoulder swelling from the handle's 32 mm to 45 mm) to the throat; the leather sleeve wraps it at the pivot (same stations and
    // segments, so the sleeve's bore is the loom's surface)
    const xs = [-LEATHER / 2, LEATHER / 2]
    const nTaper = [8, 4, 1][lod]
    for (let i = 1; i <= nTaper; i++) xs.push(LEATHER / 2 + (XT - LEATHER / 2) * i / nTaper)
    const lp = [[0, XH], [R_HANDLE, XH], [R_LOOM, XH + 0.025], ...xs.map(x => [loomR(x), x]), [0, XT]]
    out.push({name: 'loom', slot: 'wood-raw', mesh: revolve(lp, seg, {axis: 'x'})})
    { // every level: its 2 mm is under a pixel at 6.9 m, but its colour over 0.4 m is not (spec 4 said drop it: corrected)
        const sl = [[R_LOOM, -LEATHER / 2], [R_LOOM, LEATHER / 2], [R_LOOM + LEATHER_T, LEATHER / 2 - 0.004], [R_LOOM + LEATHER_T, -LEATHER / 2 + 0.004]]
        out.push({name: 'leather', slot: 'leather', mesh: revolve(sl, seg, {axis: 'x', loop: true})})
    }
    // the blade: a grid along its length (throat to tip) and across its width, a lens section, the face spooned
    const ns = [10, 5, 2][lod], nw = [5, 3, 1][lod] // half-width columns
    const spoon = (s, u) => straight ? 0 : SPOON * Math.sin(Math.PI / 2 * Math.min(1, s / 0.6)) * (1 - u * u) // u across, -1..1
    const sTip = 1 - TIP / BLADE_L
    const station = s => {
        const x = XT + BLADE_L * s, hw = bladeW(s), t = bladeT(s)
        const top = [], bot = []
        for (let j = -nw; j <= nw; j++) {
            const u = j / nw, z = hw * u, th = Math.max(0.006, t * (1 - u * u) ** 0.6) / 2, c = spoon(s, u)
            top.push([x, c + th, z]); bot.push([x, c - th, z])
        }
        return [...top, ...bot.reverse()] // a closed loop round the section
    }
    const bladeSS = [0, ...Array.from({length: ns}, (_, i) => sTip * (i + 1) / ns)]
    const rings = bladeSS.map(station)
    // its first station, at the throat, is a lens as wide as the loom there (32 mm), its face on the loom's end
    out.push({name: 'blade', slot: 'wood-raw', mesh: outward(grid(rings, {closed: true, capStart: true, capEnd: true}))})
    // the copper tip: the blade's last 25 mm, its tip rounded off in plan (a fan of stations), sharing the blade's end face
    const tipSS = [sTip, ...Array.from({length: [4, 2, 1][lod]}, (_, i) => sTip + (1 - sTip) * (i + 1) / [4, 2, 1][lod])]
    const tipRings = tipSS.map((s, i) => {
        const r = station(s)
        if (i === 0) return r
        // round the corners: narrow the outer columns toward the very end
        const k = (s - sTip) / (1 - sTip)
        return r.map(([x, y, z]) => [x, y, z * (1 - 0.35 * k * k)])
    })
    out.push({name: 'tip', slot: 'copper', mesh: outward(grid(tipRings, {closed: true, capStart: true, capEnd: true}))})
    return out
}

export function build(b) {
    const lod = b.lod, straight = b.params.blade === 'straight'
    const parts = oarParts(lod, {straight})
    for (const p of parts) importMesh(b, p.name, p.slot, p.mesh, {smooth: p.name === 'blade' || p.name === 'tip' ? 60 : 50})
    b.touches('handle', 'loom', 'one piece of spruce: the handle\'s shoulder is the loom\'s end')
    b.touches('loom', 'blade', 'one piece: the throat')
    b.allowOverlap('loom', 'blade', 'boxes only: the blade begins where the loom ends')
    b.touches('blade', 'tip', 'the copper tip bent over the blade\'s end')
    b.touches('leather', 'loom', 'sewn round the loom'); b.allowOverlap('leather', 'loom', 'the sleeve wraps the loom')
    b.socket('pivot', 'loom', [0, 0, 0])
    b.socket('grip', 'handle', [X0 + 0.07, 0, 0])
    // checks
    b.verify('overall length 7 ft 6 in (HAER NY-561)', [{op: 'measure', mode: 'bounds', object: ['handle', 'loom', 'blade', 'tip']}], r => {
        const bs = r[0].data, l = Math.max(...bs.map(x => x.max[0])) - Math.min(...bs.map(x => x.min[0]))
        return {got: `${(l / MM).toFixed(1)} mm`, want: '2286.0 ±2', ok: Math.abs(l - L) <= 2 * MM}
    })
    b.landmark('loom diameter 45 mm at the pivot', 'loom', 'size', 'z', 2 * R_LOOM, 0.5 * MM)
    b.landmark('blade width 140 mm', 'blade', 'size', 'z', BLADE_W, 1 * MM)
    b.landmark('blade from the throat: 600 mm to the tip', 'tip', 'max', 'x', XE, 0.5 * MM)
    b.landmark('handle diameter 32 mm', 'handle', 'size', 'y', 2 * R_HANDLE, 0.5 * MM)
    b.landmark('leather 400 mm, centred on the pivot', 'leather', 'centre', 'x', 0, 0.5 * MM)
    // the spoon, from the mesh: at the blade's last station, the mid-surface's depth at the middle below... above its edges
    const bl = parts.find(p => p.name === 'blade').mesh, xw = Math.max(...bl.V.map(v => v[0]))
    const at = bl.V.filter(v => Math.abs(v[0] - xw) < 1e-7)
    const mid = z => { const c = at.filter(v => Math.abs(v[2] - z) < 1e-7).map(v => v[1]); return (Math.max(...c) + Math.min(...c)) / 2 }
    const zs = at.map(v => v[2]), camber = mid(0) - (mid(Math.min(...zs)) + mid(Math.max(...zs))) / 2
    const want = straight ? 0 : SPOON * Math.sin(Math.PI / 2 * Math.min(1, ((xw - XT) / BLADE_L) / 0.6))
    b.verify(`blade ${straight ? 'flat' : `spooned ${SPOON / MM} mm`} (the mid-surface at the blade's end, middle over edges)`, [], () =>
        ({got: `${(camber / MM).toFixed(2)} mm`, want: `${(want / MM).toFixed(2)} ±0.1`, ok: Math.abs(camber - want) <= 0.1 * MM && (straight || camber > 0.014)}))
    b.budget([1500, 600, 200][lod])
    return b
}
