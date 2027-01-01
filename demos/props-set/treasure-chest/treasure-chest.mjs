/**
 * treasure-chest: an iron-bound chest of clamped-front construction (medieval-set.spec.md 1.8). Default the 14th-century
 * coffer, 1.40 x 0.705 x 0.635 m (V&A O109550); preset `strongbox` 0.47 x 0.25 x 0.26 m (Science Museum A242952);
 * preset `gilded`: the iron in the brass slot. Four stiles run down past the box as feet; the front and back boards are
 * tenoned into them, the end boards butt between them, the bottom sits between the boards. The lid is two boards with
 * end clamps. Iron: two strap hinges from the back over the lid, bands round the box, a lock plate with its staple, the
 * hasp hanging from the lid over the staple, a drop ring handle at each end, nail heads on the straps (LOD 0).
 * The lid opens 0 to 100° about its back edge (the hasp, the lid straps and the nails go with it).
 */
import {MM} from '../lib.mjs'
import {restsOn} from '../castle/kit.mjs'

export const meta = {id: 'treasure-chest', label: 'Treasure chest (iron-bound coffer)', originPart: 'bottom', colors: {'wood-raw': '#6f5d48', 'wood-end': '#9c7b55'}, // origin part: the open lid moves the box; oak as the spec's section 5
    variants: {strongbox: {params: {width: 0.47, height: 0.25, depth: 0.26}}, gilded: {params: {gilded: true}}},
    poses: [{label: 'lid open 100°', params: {open: 100}}]}

export function build(b) {
    const lod = b.lod, W = b.params.width ?? 1.40, H = b.params.height ?? 0.705, D = b.params.depth ?? 0.635
    const s = Math.min(1, W / 1.40) // fittings scale down on a small chest (chosen)
    const iron = b.params.gilded ? 'brass' : 'steel-dark'
    // stile width and the front board's bottom over the ground, measured on the V&A's front photograph of O109550 with its
    // solved camera (0.27 and 0.16 m; the 12-18 build's chosen 0.20 and 0.08 were narrower and lower); stile depth (chosen)
    const ST = 0.27 * s, SD = 0.06 * s, FT = 0.16 * s
    const CW = 0.10 * s // the feet: below the boards each stile's inner side curves out (a quarter ellipse) to a 0.17 m foot (photos)
    const BT = 0.03 * Math.max(s, 0.6), LT = BT, IT = 4 * MM, SW = 0.05 * s // board, lid, iron thickness; strap width
    const yb = H - LT - IT // the box's top (the lid's bottom); the straps on the lid make up the height
    const zF = D / 2, zB = -D / 2, x1 = W / 2
    const rec = Math.max(0.015 * s, 2 * IT + 2 * MM) // the front and back boards sit 15 mm back from the stiles' faces (room for the lock plate)
    const r = {round: lod === 0 ? 3 * MM : 0}
    // stiles (feet at the bottom)
    for (const [k, x, z] of [[0, -1, 1], [1, 1, 1], [2, -1, -1], [3, 1, -1]]) {
        const xs = [x * (x1 - ST), x * x1].sort((a, c) => a - c), zs = [z * (D / 2 - SD), z * D / 2].sort((a, c) => a - c)
        b.board(`stile-${k}`, 'wood-raw', [xs[0], 0, zs[0]], [xs[1], yb, zs[1]], r)
        // the foot: the stile's inner edge (xi) runs down to the boards' bottom (FT), then curves out to the foot's width at the ground
        const xi = x * (x1 - ST), seg = [6, 3, 1][lod], arc = [] // LOD 2: a straight cut (18 m away)
        for (let i = 0; i <= seg; i++) { const t = Math.PI / 2 * i / seg; arc.push([xi + x * CW * Math.sin(t), FT * Math.cos(t)]) }
        const e = 0.01 // the cutter runs past the stile (DIFFERENCE slivers on shared faces)
        const cut = [[xi + x * CW, -e], [xi - x * e, -e], [xi - x * e, FT], ...arc]
        b.prismZ(`foot-cut-${k}`, null, x < 0 ? cut : cut.reverse(), zs[0] - 2 * MM, zs[1] + 2 * MM)
        b.cut(`stile-${k}`, [`foot-cut-${k}`])
    }
    // the front and back boards between the stiles, the end boards between front and back stiles
    b.board('front', 'wood-raw', [-x1 + ST, FT, zF - rec - BT], [x1 - ST, yb, zF - rec], r)
    b.board('back', 'wood-raw', [-x1 + ST, FT, zB + rec], [x1 - ST, yb, zB + rec + BT], r)
    for (const [k, x] of [[0, -1], [1, 1]]) b.board(`end-${k}`, 'wood-raw', [x > 0 ? x1 - BT : -x1, FT, zB + SD], [x > 0 ? x1 : -x1 + BT, yb, zF - SD], r)
    b.board('bottom', 'wood-raw', [-x1 + BT, FT, zB + rec + BT], [x1 - BT, FT + BT, zF - rec - BT], {round: 0})
    // the bottom is notched round the stiles at its corners
    const notch = []
    for (const [x, z] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) { const n = `notch-${notch.length}`; const xs = [x * (x1 - ST), x * x1 * 1.01].sort((a, c) => a - c), zs = [z * (D / 2 - SD), z * D / 2 * 1.01].sort((a, c) => a - c); b.box(n, null, [xs[0], FT - 0.01, zs[0]], [xs[1], FT + BT + 0.01, zs[1]]); notch.push(n) }
    b.cut('bottom', notch)
    for (const k of [0, 1, 2, 3]) b.touches('bottom', `stile-${k}`, 'notched round the stile')
    b.contact('front', 'stile-0', 'x'); b.contact('stile-1', 'front', 'x'); b.contact('back', 'stile-2', 'x'); b.contact('stile-3', 'back', 'x')
    for (const [e, st] of [['end-0', ['stile-0', 'stile-2']], ['end-1', ['stile-1', 'stile-3']]]) for (const t of st) b.touches(e, t, 'between the stiles')
    b.touches('bottom', 'front', 'nailed into the rebate'); b.touches('bottom', 'back', 'nailed into the rebate')
    for (const e of ['end-0', 'end-1']) b.touches('bottom', e, 'between the ends')
    restsOn(b, 'bottom', 'front', [0, 0, 1])
    // the lid: two boards along x and the end clamps, on the box top
    const CL = 0.06 * s, lid = ['lid']
    b.board('lid', 'wood-raw', [-x1 + CL, yb, zB], [x1 - CL, yb + LT, 0], r)
    b.board('lid-b', 'wood-raw', [-x1 + CL, yb, 0], [x1 - CL, yb + LT, zF], r)
    b.board('clamp-l', 'wood-raw', [-x1, yb, zB], [-x1 + CL, yb + LT, zF], r)
    b.board('clamp-r', 'wood-raw', [x1 - CL, yb, zB], [x1, yb + LT, zF], r)
    for (const n of ['lid-b', 'clamp-l', 'clamp-r']) { b.attach(n, 'lid'); lid.push(n) }
    const ang = b.params.open ?? 0
    if (!ang) { b.contact('lid', 'back'); b.contact('lid-b', 'front'); b.contact('clamp-l', 'stile-0'); b.contact('clamp-r', 'stile-1') }
    b.touches('lid', 'lid-b', 'the boards edge to edge'); b.touches('clamp-l', 'lid', 'tongued'); b.touches('clamp-r', 'lid', 'tongued')
    b.touches('clamp-l', 'lid-b', 'tongued'); b.touches('clamp-r', 'lid-b', 'tongued')
    // iron: strap hinges (a leaf on the back fixed to the box, a strap on the lid), bands round the box at two heights
    const hx = [-x1 + 0.3 * W, x1 - 0.3 * W]
    hx.forEach((x, k) => {
        b.box(`hinge-back-${k}`, iron, [x - SW / 2, yb - 0.25 * H, zB - IT], [x + SW / 2, yb, zB])
        b.box(`hinge-lid-${k}`, iron, [x - SW / 2, yb + LT, zB], [x + SW / 2, yb + LT + IT, zF - 0.12 * D])
        b.attach(`hinge-lid-${k}`, 'lid'); lid.push(`hinge-lid-${k}`)
        b.touches(`hinge-back-${k}`, 'back', 'nailed to the back board'); b.touches(`hinge-back-${k}`, 'stile-2', 'boxes only'); b.touches(`hinge-back-${k}`, 'stile-3', 'boxes only')
        if (!ang) b.contact(`hinge-lid-${k}`, 'lid'); else { b.touches(`hinge-lid-${k}`, 'lid', 'on the lid'); b.touches(`hinge-lid-${k}`, 'lid-b', 'on the lid') }
    })
    // bands: on the front board and the ends, between the stiles (the stiles stand proud)
    const bands = []
    for (const [k, y] of [[0, FT + 0.25 * (yb - FT)], [1, FT + 0.75 * (yb - FT)]]) {
        b.box(`band-front-${k}`, iron, [-x1 + ST, y - SW / 2, zF - rec], [x1 - ST, y + SW / 2, zF - rec + IT])
        b.touches(`band-front-${k}`, 'front', 'nailed on'); bands.push(`band-front-${k}`)
        for (const [e, x] of [[0, -1], [1, 1]]) {
            const n = `band-end-${e}-${k}`
            b.box(n, iron, [x > 0 ? x1 : -x1 - IT, y - SW / 2, zB + SD], [x > 0 ? x1 + IT : -x1, y + SW / 2, zF - SD])
            b.touches(n, `end-${e}`, 'nailed on'); bands.push(n)
        }
    }
    // the lock plate and its staple on the front board; the hasp hangs from the lid's front edge over the staple
    const ly0 = yb - 0.33 * H, ly1 = yb - 0.08 * H, lw = 0.075 * s
    b.box('lock', iron, [-lw, ly0, zF - rec], [lw, ly1, zF - rec + 2 * IT])
    // a band that runs across the lock plate stops at its edges
    const bandY = k => FT + (k ? 0.75 : 0.25) * (yb - FT)
    for (const k of [0, 1]) if (bandY(k) + SW / 2 > ly0 && bandY(k) - SW / 2 < ly1) {
        b.allowOverlap('lock', `band-front-${k}`, 'boxes only: the band stops at the lock plate')
        b.cut(`band-front-${k}`, ((n) => { b.box(n, null, [-lw - 1 * MM, 0, zF - rec - 0.01], [lw + 1 * MM, yb, zF + 0.01]); return [n] })(`band-gap-${k}`))
    }
    const sy = (ly0 + ly1) / 2
    b.box('staple', iron, [-0.012 * s, sy - 0.015 * s, zF - rec + 2 * IT], [0.012 * s, sy + 0.015 * s, zF])
    b.contact('staple', 'lock', 'z')
    b.box('hasp', iron, [-0.025 * s, ly0 + 0.02 * H, zF], [0.025 * s, yb + LT, zF + IT])
    b.attach('hasp', 'lid'); lid.push('hasp')
    b.touches('hasp', 'staple', 'the hasp lies on the staple'); b.touches('hasp', 'lid-b', 'hinged to the lid\'s front edge')
    b.touches('lock', 'front', 'nailed to the front board')
    for (const n of ['hasp', 'staple']) for (const k of [0, 1]) b.allowOverlap(n, `band-front-${k}`, 'boxes only: across the band\'s gap')
    b.allowOverlap('hasp', 'lock', 'boxes only: in front of the plate'); b.allowOverlap('hasp', 'front', 'boxes only'); b.allowOverlap('staple', 'front', 'boxes only')
    // drop ring handles at each end: a staple and an iron ring hanging against the end board
    const rings = [], R = 0.05 * s, t = 0.006 * s, ry = yb - 0.18 * H
    for (const [e, x] of [[0, -1], [1, 1]]) {
        b.box(`ring-staple-${e}`, iron, [x > 0 ? x1 + IT : -x1 - IT - 2 * t, ry - 0.01, -0.012], [x > 0 ? x1 + IT + 2 * t : -x1 - IT, ry + 0.01, 0.012])
        b.touches(`ring-staple-${e}`, `band-end-${e}-1`, 'driven through the band'); b.allowOverlap(`ring-staple-${e}`, `end-${e}`, 'boxes only')
        if (lod === 2) continue // the ring (6 mm iron) is under a pixel at 18 m; its staple stays
        b.run({op: 'primitive', type: 'torus', name: `ring-${e}`, radius: R, tubeRadius: t, segments: [20, 12][lod], tubeSegments: [8, 5][lod], axis: 'x',
            position: [x * (x1 + IT + t), ry - 0.01 - R - t, 0]})
        b.add(`ring-${e}`, iron)
        b.touches(`ring-${e}`, `ring-staple-${e}`, 'hangs from its staple'); b.allowOverlap(`ring-${e}`, `end-${e}`, 'boxes only'); b.allowOverlap(`ring-${e}`, `band-end-${e}-*`, 'boxes only: hangs over the band')
        rings.push(`ring-${e}`)
    }
    // nail heads on the straps and bands (LOD 0): 12 mm domes every 0.10 m
    if (lod === 0) {
        let k = 0
        const nail = (x, y, z, rot, host) => {
            const n = `nail-${k++}`
            b.part(n, iron, 'fastener/rivet', {d: 0.007 * Math.max(s, 0.7), length: 0.02 * s, lod: 1}, {position: [x, y, z], rotation: rot}) // a 12 mm head: the rivet's middle level is round enough
            b.allowOverlap(n, host, 'driven through the iron into the wood'); return n
        }
        for (const bf of bands.filter(n => n.startsWith('band-front'))) {
            const y = bf.endsWith('0') ? FT + 0.25 * (yb - FT) : FT + 0.75 * (yb - FT)
            for (let x = -x1 + ST + 0.05; x < x1 - ST - 0.04; x += 0.10 * Math.max(s, 0.6)) if (Math.abs(x) > lw + 0.02 || y + SW / 2 < ly0) { const n = nail(x, y, zF - rec + IT, [Math.PI / 2, 0, 0], bf); b.allowOverlap(n, 'front', 'driven in') }
        }
        hx.forEach((x, h) => {
            for (let z = zB + 0.06; z < zF - 0.12 * D - 0.03; z += 0.10 * Math.max(s, 0.6)) { const n = nail(x, yb + LT + IT, z, [0, 0, 0], `hinge-lid-${h}`); b.attach(n, 'lid'); lid.push(n); b.allowOverlap(n, 'lid', 'driven in'); b.allowOverlap(n, 'lid-b', 'driven in') }
        })
    }
    // the lid turns about its back edge (x axis at the box top, the back face)
    // the hinges' pin line: behind the back face by the leaf and the knuckle (6 mm), at the box top
    const pivot = [0, yb, zB - 6 * MM]
    if (!ang) b.moves('lid', pivot, 'x', [-45, -90, -100])
    else b.run({op: 'transform', object: lid, angle: -ang * Math.PI / 180, axis: 'x', pivot})
    if (ang) { // posed open: the lid's parts against the box's back parts, by real intersection
        for (const n of lid) for (const o of ['back', 'stile-2', 'stile-3', 'hinge-back-0', 'hinge-back-1', 'end-0', 'end-1', 'band-end-0-1', 'band-end-1-1']) b.touches(n, o, 'the open lid stands clear of the box')
        for (const n of lid) for (const o of lid) if (n < o) b.allowOverlap(n, o, 'the lid\'s own parts, turned together (checked closed)')
    } else {
        const nailUp = lod === 0 ? 0.6 * 0.007 * Math.max(s, 0.7) : 0 // the dome heads on the lid straps
        b.envelope([W + 2 * (IT + 2 * t), H + nailUp, D + 2 * IT], 1 * MM)
        b.landmark('box top (the lid\'s bottom)', 'lid', 'min', 'y', yb)
    }
    b.landmark('feet on the ground', 'stile-0', 'min', 'y', 0)
    b.budget([5000, 1500, 400][lod])
    return b
}
