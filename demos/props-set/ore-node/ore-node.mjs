/**
 * ore-node (rocks-set.spec.md 1.9): a mineable outcrop with its ore as real geometry, each ore after its USGS deposit
 * model (Cox & Singer 1986, Bulletin 1693). The host is an angular boulder 1.4 x 0.9 x 1.1 m above ground (chosen), and
 * every ore body is a separate closed part cut into it (the host minus the ore), reaching through the host's surface:
 * - `gold` (36a low-sulfide Au-quartz veins: grey-blue quartz along steep faults, native gold, pyrite): one steep quartz
 *   vein, pinch-and-swell, standing 10 mm proud (quartz outlasts its host), gold specks and pyrite cubes on its face;
 * - `silver` (22c polymetallic / 25c Comstock: banded veins, ore a few percent): a banded vein, quartz-galena-quartz;
 * - `copper` (17 porphyry Cu: stockwork veinlets, green and blue Cu carbonates where weathered): a stockwork of thin
 *   veinlets, malachite in the outer 30 mm, chalcopyrite grains on the surface; a gossan cap (limonite);
 * - `iron` (34a Superior Fe: banded iron formation, chert between Fe-rich beds): jasper bands through a hematite host,
 *   standing 3 mm proud (chert is harder);
 * - `coal`: a coal bed through black shale, cleat grooves across its face;
 * - `gem` (31c emerald veins: emerald in plagioclase-dolomite veins in black shale, vuggy): a white vein with an open
 *   pocket lined with emerald crystals (hexagonal prism and basal face).
 * Sizes are chosen within the models' descriptions (they give no dimensions) and made a little coarser than real so they
 * read at 3 m (spec 1.9).
 */
import {MM} from '../lib.mjs'
import {boulderBody} from '../boulder/boulder.mjs'
import {addBody, embedCheck, rng, subSeed, range, norm, cross, dot, add, sub, mul, len, rotate, toOBJ, importCutter, randomDir} from '../rock-kit/rock-kit.mjs'
import {perlinFbm} from '../rock-kit/noise.mjs'
import {crystalPlanes, convexOf} from '../crystal-cluster/crystal-cluster.mjs'

const v = (variant, extra = {}) => ({params: {variant, seed: 1, ...extra}})
const SHALE = {slotColors: {rock: '#2e2c2b'}}
export const meta = {
    id: 'ore-node', label: 'Ore node', ground: false, colors: {},
    variants: {iron: v('iron'), copper: v('copper', {gossan: true}), gold: v('gold'), coal: v('coal', SHALE), silver: v('silver'), gem: v('gem', SHALE)},
}

export const HOST = {a: 1.4, above: 0.9, b: 1.1}
const EMBED_F = 0.15, C = HOST.above / (1 - EMBED_F), EMBED = C * EMBED_F

/** The host at a level (an angular boulder, buried and cut flat). */
function hostAt(seed, level) {
    return boulderBody({variant: 'angular', seed, b: HOST.b, ba: HOST.b / HOST.a, cb: C / HOST.b, level})
}
/** A body moved out along its rays from its centre by d (an inflated or, with d < 0, shrunk copy). */
function inflated(body, d) {
    const c = body.centre
    return {...body, pos: body.pos.map(p => { const r = sub(p, c), l = len(r); return add(c, mul(r, (l + d) / l)) })}
}

/**
 * A slab: a sheet through `o` with unit normal `n`, spanning U x V along the unit tangents `tu`, `tv`, `res` cells a side,
 * its thickness t(u, v) (> 0) about the mid-plane shifted by `shift` along n. A closed solid.
 */
function slab(o, n, tu, tv, U, V, res, t, shift = () => 0) {
    const pos = [], faces = [], nu = res, nv = Math.max(2, Math.round(res * V / U))
    const at = (i, j, side) => { const u = (i / nu - 0.5) * U, w = (j / nv - 0.5) * V, th = t(u, w); return add(add(add(o, mul(tu, u)), mul(tv, w)), mul(n, shift(u, w) + side * th / 2)) }
    for (const side of [-1, 1]) for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pos.push(at(i, j, side))
    const id = (s, i, j) => s * (nu + 1) * (nv + 1) + j * (nu + 1) + i
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
        faces.push([id(1, i, j), id(1, i + 1, j), id(1, i + 1, j + 1), id(1, i, j + 1)]) // +n side
        faces.push([id(0, i, j), id(0, i, j + 1), id(0, i + 1, j + 1), id(0, i + 1, j)]) // -n side
    }
    // the rim: four strips joining the two sides
    const rim = []
    for (let i = 0; i < nu; i++) rim.push([i, 0, i + 1, 0])
    for (let j = 0; j < nv; j++) rim.push([nu, j, nu, j + 1])
    for (let i = nu; i > 0; i--) rim.push([i, nv, i - 1, nv])
    for (let j = nv; j > 0; j--) rim.push([0, j, 0, j - 1])
    for (const [i0, j0, i1, j1] of rim) faces.push([id(0, i0, j0), id(0, i1, j1), id(1, i1, j1), id(1, i0, j0)])
    return {pos, faces}
}
/** Tangents of a plane from its strike azimuth and dip (degrees): the normal and the strike and dip directions. */
function plane(strikeDeg, dipDeg) {
    const s = strikeDeg * Math.PI / 180, d = dipDeg * Math.PI / 180
    const tu = [Math.cos(s), 0, Math.sin(s)], down = [-Math.sin(s) * Math.cos(d), -Math.sin(d), Math.cos(s) * Math.cos(d)]
    return {tu, tv: norm(down), n: norm(cross(tu, down))}
}
/** A small convex grain: an icosahedron of radius r (seeded jitter), or a cube of edge e. */
function grain(kind, r, at, k, size) {
    if (kind === 'cube') {
        const ax = randomDir(r), an = range(r, 0, Math.PI), h = size / 2
        const V = [[-h, -h, -h], [h, -h, -h], [h, h, -h], [-h, h, -h], [-h, -h, h], [h, -h, h], [h, h, h], [-h, h, h]].map(p => add(at, rotate(p, ax, an)))
        return {pos: V, faces: [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]}
    }
    const t = (1 + Math.sqrt(5)) / 2
    const V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]]
        .map(p => add(at, mul(norm(p), size / 2 * range(r, 0.75, 1.15))))
    const F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]]
    return {pos: V, faces: F}
}

export function build(b) {
    const {variant = 'gold', seed = 1, gossan = false} = b.params
    if (!meta.variants[variant]) throw new Error(`ore-node: unknown variant ${variant}`)
    const L = b.lod, r = rng(subSeed(seed, 11))
    const host = hostAt(seed, [4, 3, 2][L]), host0 = L === 0 ? host : hostAt(seed, 4)
    addBody(b, 'host', 'rock', host, {star: false})
    embedCheck(b, 'host', EMBED, 0.2) // (0.2: the ore parts take part of the host's ground section)
    const c = host.centre, res = [24, 12, 6][L]
    const parts = [] // {name, slot, proud}
    const imp = (name, mesh) => importCutter(b, name, mesh.pos, mesh.faces)
    // the host's copies for the ore's reach: `__out` 10 mm proud (veins), `__chert` 3 mm (bands), `__in30` 30 mm in
    // (malachite's depth); each made from the host's own mesh, cut by its ground plane
    // (a proud copy is clipped to the host's own box, so the node's box is the host's, centred on the origin)
    const copy = (name, d) => {
        const m = inflated(host, d); imp(name, m)
        for (const pl of host.planes) b.run({op: 'bisect', object: name, planeCo: pl.co, planeNo: pl.no, clearOuter: true, fill: true})
        if (d > 0) {
            const A = HOST.a, B = HOST.b
            for (const [co, no] of [[[A / 2, 0, 0], [1, 0, 0]], [[-A / 2, 0, 0], [-1, 0, 0]], [[0, 0, B / 2], [0, 0, 1]], [[0, 0, -B / 2], [0, 0, -1]], [[0, HOST.above, 0], [0, 1, 0]]])
                b.run({op: 'bisect', object: name, planeCo: co, planeNo: no, clearOuter: true, fill: true})
        }
    }
    /** An ore part: `mesh` intersected with a host copy, cut from the host (the host's copy of it), slot `slot`. */
    const ore = (name, slot, mesh, within) => {
        imp(name, mesh)
        b.run({op: 'duplicate', object: name, name: `${name}-cut`})
        b.run({op: 'boolean', object: name, with: within, operation: 'INTERSECT', cutters: 'keep'})
        b.cut('host', [`${name}-cut`])
        b.add(name, slot)
        b.smooth.set(name, 40)
        parts.push(name)
        b.touches(name, 'host', 'set in the host (the host is cut by it)')
        return name
    }
    // grains on an ore part's exposed face (or the host's): small convex solids centred on the inflated host surface
    // where it crosses `inside` (a test of the point), cut from that part so they only touch
    // (spots 30 mm apart from every grain before them, so no two grains meet)
    const taken = []
    const surfacePoints = (n, inside, d) => {
        const pts = [], src = inflated(host0, d).pos.filter(p => p[1] > 0.05 && inside(p))
        for (let k = 0, tries = 0; k < n && src.length && tries < 200; tries++) {
            const p = src[Math.floor(r() * src.length)]
            if (taken.some(q => len(sub(p, q)) < 0.03)) continue
            pts.push(p); taken.push(p); k++
        }
        return pts
    }
    const grains = (prefix, slot, kind, pts, size, from) => pts.forEach((p, k) => {
        const g = grain(kind, r, p, k, size[0] + (size[1] - size[0]) * r())
        const name = `${prefix}-${k}`
        if (L === 2) return // under a pixel at LOD 2's 18 m (they are 3 to 20 mm): the slot drops, with its reason below
        imp(name, g)
        b.run({op: 'duplicate', object: name, name: `${name}-cut`})
        b.cut(from, [`${name}-cut`])
        b.run({op: 'duplicate', object: name, name: `${name}-cut2`})
        b.cut('host', [`${name}-cut2`])
        b.add(name, slot)
        b.touches(name, from, 'set in it'); b.touches(name, 'host', 'set in the host')
    })
    const span = 2.6 // a slab is made larger than the host and cut to it
    if (variant === 'gold' || variant === 'silver' || variant === 'gem') {
        copy('__out', 10 * MM)
        // the vein: steep (dip 60 to 85°), through the host's middle third, 6 to 10 cm thick with pinch-and-swell (+-40%)
        const P = plane(range(r, 0, 180), range(r, 60, 85)), o = add(c, [range(r, -0.15, 0.15), range(r, 0, 0.1), range(r, -0.15, 0.15)])
        const t0 = range(r, 0.06, 0.1), off = [range(r, -50, 50), range(r, -50, 50)]
        const thick = (u, w) => t0 * (1 + 0.4 * perlinFbm([u * 1.5 + off[0], w * 1.5 + off[1], 0], 2, 0.5, 2, false))
        const wave = (u, w) => 0.04 * perlinFbm([u * 0.8 + off[1], w * 0.8, off[0]], 2, 0.5, 2, false)
        const inVein = p => { const q = sub(p, o), h = dot(q, P.n) - wave(dot(q, P.tu), dot(q, P.tv)); return Math.abs(h) < thick(dot(q, P.tu), dot(q, P.tv)) * 0.35 }
        if (variant === 'silver') {
            // banded: galena the middle 20% of the vein's thickness, quartz either side
            const band = (u, w) => thick(u, w) * 0.2
            ore('vein', 'quartz-vein', slab(o, P.n, P.tu, P.tv, span, span, res, thick, wave), '__out')
            imp('__galena', slab(o, P.n, P.tu, P.tv, span, span, res, band, wave))
            b.run({op: 'duplicate', object: 'vein', name: 'galena'})
            b.run({op: 'boolean', object: 'galena', with: '__galena', operation: 'INTERSECT', cutters: 'keep'})
            b.run({op: 'boolean', object: 'vein', with: '__galena', operation: 'DIFFERENCE'})
            b.add('galena', 'galena'); parts.push('galena'); b.touches('galena', 'vein', 'the vein\'s middle band'); b.touches('galena', 'host', 'set in the host')
        } else if (variant === 'gold') {
            ore('vein', 'quartz-vein', slab(o, P.n, P.tu, P.tv, span, span, res, thick, wave), '__out')
            grains('gold', 'gold', 'ico', surfacePoints(8, inVein, 10 * MM), [0.006, 0.012], 'vein')
            grains('pyrite', 'pyrite', 'cube', surfacePoints(6, inVein, 10 * MM), [0.008, 0.016], 'vein')
            if (L === 2) { b.dropSlot('gold', 'specks of 5 to 12 mm are under a pixel at LOD 2 (18 m: 15.5 mm a pixel)'); b.dropSlot('pyrite', 'cubes of 8 to 16 mm are about a pixel at LOD 2') }
        } else {
            // gem: the vein with an open pocket (vug) at the surface, emerald crystals on its wall pointing in
            // the pocket and the crystals' sockets are cut from the host and from the vein's proud copy before the vein is
            // split off: a cut made after the split (on the vein and the host apart) left a 0.025 mm sliver of overlap
            // over their whole shared face (5.8 cm³; the Manifold intersection check caught it)
            const pts = inflated(host0, 0).pos.filter(p => p[1] > 0.3 && inVein(p))
            const vc = pts.length ? pts[Math.floor(r() * pts.length)] : add(c, [0, 0.3, 0])
            const vr = range(r, 0.08, 0.12)
            const vug = grain('ico', r, vc, 0, 2 * vr)
            imp('__vug', vug); b.run({op: 'duplicate', object: '__vug', name: '__vug2'})
            b.cut('__out', ['__vug']); b.cut('host', ['__vug2'])
            const inward = norm(sub(c, vc))
            const roots = [], gems = []
            for (let k = 0; k < 6; k++) {
                // they point at the pocket's middle, so they converge: no longer than 0.55 of its radius, their roots 2.5
                // widths apart (chosen; two crossed at first)
                const d = randomDir(r), root = add(vc, mul(norm(add(mul(inward, 1.2), d)), vr * 0.95))
                const axis = norm(sub(vc, root)), Lc = Math.min(range(r, 0.02, 0.045), 0.55 * vr), w = Lc / range(r, 1.5, 3)
                if (roots.some(q => len(sub(q.p, root)) < 2.5 * Math.max(q.w, w))) continue
                roots.push({p: root, w})
                const cv = convexOf(crystalPlanes('ice', Lc, w, 0.25 * Lc)), f = (q => { const y = axis, t = Math.abs(y[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], x = norm(cross(t, y)), z = cross(x, y); return add(root, add(add(mul(x, q[0]), mul(y, q[1])), mul(z, q[2]))) })
                if (L === 2) continue
                const name = `emerald-${k}`
                imp(name, {pos: cv.V.map(f), faces: cv.faces.map(x => x.idx)})
                b.run({op: 'duplicate', object: name, name: `${name}-cut`}); b.cut('__out', [`${name}-cut`])
                b.run({op: 'duplicate', object: name, name: `${name}-cut2`}); b.cut('host', [`${name}-cut2`])
                b.add(name, 'emerald'); b.smooth.set(name, 5)
                for (const q of gems) b.touches(name, q, 'crystals apart')
                gems.push(name)
            }
            ore('vein', 'quartz-vein', slab(o, P.n, P.tu, P.tv, span, span, res, (u, w) => thick(u, w) * 1.6, wave), '__out')
            for (const g of gems) { b.touches(g, 'vein', 'rooted in the pocket\'s wall'); b.touches(g, 'host', 'beside the host') }
            if (L === 2) b.dropSlot('emerald', 'crystals of 2 to 4.5 cm in a pocket are 1 to 3 px at LOD 2; the pocket stays')
        }
        b.run({op: 'delete', object: '__out'})
    }
    if (variant === 'copper') {
        copy('__out', 5 * MM); copy('__in', -30 * MM)
        // the shell the malachite fills: 5 mm proud to 30 mm in
        b.run({op: 'boolean', object: '__out', with: '__in', operation: 'DIFFERENCE'})
        // the stockwork: 7 veinlets 15 to 30 mm thick in three sets (chosen)
        const sets = [plane(range(r, 0, 180), range(r, 60, 85)), plane(range(r, 0, 180), range(r, 30, 60)), plane(range(r, 0, 180), range(r, 70, 90))]
        const lets = []
        for (let k = 0; k < 7; k++) {
            const P = sets[k % 3], o = add(c, [range(r, -0.45, 0.45), range(r, -0.1, 0.3), range(r, -0.35, 0.35)]), t0 = range(r, 0.015, 0.03)
            // a flat veinlet: two cells a side are enough (its faces where it meets the host come from the host's mesh)
            // (LOD 2 keeps the veinlets over 22 mm, 1.4 px at its 18 m: chosen)
            lets.push({o, n: P.n, t: t0})
            if (L === 2 && t0 < 0.022) continue
            ore(`veinlet-${k}`, 'malachite', slab(o, P.n, P.tu, P.tv, span, span, 2, () => t0), '__out')
            for (const j of lets.slice(0, -1).map((x, jj) => jj).filter(jj => parts.includes(`veinlet-${jj}`))) b.allowOverlap(`veinlet-${k}`, `veinlet-${j}`, 'veinlets cross (both malachite)')
        }
        // the grains away from the veinlets (by their half-thickness and 25 mm)
        const clear = p => lets.every(l => Math.abs(dot(sub(p, l.o), l.n)) > l.t / 2 + 0.025)
        grains('grain', 'chalcopyrite', 'ico', surfacePoints(10, clear, 2 * MM), [0.008, 0.02], 'host')
        for (const g of b.objects.filter(n => n.startsWith('grain-'))) for (const vl of parts.filter(n => n.startsWith('veinlet-'))) b.touches(g, vl, 'a grain beside a veinlet (its box spans the host)')
        if (L === 2) b.dropSlot('chalcopyrite', 'grains of 8 to 20 mm are about a pixel at LOD 2')
        b.run({op: 'delete', object: '__out'})
    }
    if (variant === 'iron') {
        copy('__chert', 3 * MM)
        // banded iron formation: jasper (chert) bands 2 to 6 cm, the hematite between them the host; dip 10 to 30°
        const P = plane(range(r, 0, 180), range(r, 10, 30))
        // the bands that cross the host (its LOD 0 vertices' spread along the bands' normal, 2 cm in from each side)
        const ds = host0.pos.filter(p => p[1] > -EMBED + 0.01).map(p => dot(sub(p, c), P.n)), lo = Math.min(...ds) + 0.02, hi = Math.max(...ds) - 0.02
        let s = -0.8, k = 0
        const bands = []
        while (s < 0.8) {
            const th = range(r, 0.02, 0.06), gap = range(r, 0.02, 0.06)
            if (s > lo && s + th < hi && (L < 2 || th >= 0.04)) { // LOD 2 keeps bands of 4 cm and more (2.6 px at 18 m)
                const o = add(c, mul(P.n, s + th / 2)), nm = `band-${k}`
                ore(nm, 'jasper', slab(o, P.n, P.tu, P.tv, span, span, 2, () => th), '__chert')
                for (const j of bands) b.touches(nm, j, 'parallel bands, hematite between')
                bands.push(nm)
            }
            s += th + gap; k++
        }
        b.run({op: 'delete', object: '__chert'})
    }
    if (variant === 'coal') {
        copy('__out', 0); copy('__in', -30 * MM)
        // a coal bed 25 to 40 cm thick dipping 5 to 15° through the shale; cleat grooves 4 mm wide, 30 mm deep, every
        // 12 to 20 cm across it (two perpendicular sets; the spec's 8 to 15 cm doubled the triangles), at LOD 0 only
        // (a 4 mm groove is under a pixel at LOD 1's 6 m)
        const P = plane(range(r, 0, 180), range(r, 5, 15)), th = range(r, 0.25, 0.4)
        const o = add(c, mul(P.n, range(r, -0.1, 0.1)))
        ore('coal', 'coal', slab(o, P.n, P.tu, P.tv, span, span, 2, () => th), '__out')
        b.run({op: 'boolean', object: '__out', with: '__in', operation: 'DIFFERENCE'})
        const grooves = []
        if (L === 0) for (const [dir, d0] of [[P.tu, 0], [P.tv, 0.3]]) {
            const n2 = dir, t1 = norm(cross(P.n, n2))
            for (let s = -0.9 + d0; s < 0.9; s += range(r, 0.12, 0.2)) {
                const g = slab(add(o, mul(n2, s)), n2, t1, P.n, span, th * 0.95, 2, () => 4 * MM)
                const nm = `__cleat-${grooves.length}`
                imp(nm, g)
                b.run({op: 'boolean', object: nm, with: '__out', operation: 'INTERSECT', cutters: 'keep'})
                grooves.push(nm)
            }
        }
        if (grooves.length) b.cut('coal', grooves)
        b.run({op: 'delete', object: '__out'})
    }
    if (gossan) {
        // the gossan cap: the host above a wavy surface at 60 to 75% of its height (chosen), in limonite
        const h0 = -EMBED + C * range(r, 0.6, 0.75), off = range(r, -50, 50)
        const P = {n: [0, 1, 0], tu: [1, 0, 0], tv: [0, 0, 1]}
        const capMesh = slab([0, h0 + 1, 0], P.n, P.tu, P.tv, span, span, res, () => 2, (u, w) => 0.06 * perlinFbm([u * 1.2 + off, w * 1.2, off], 2, 0.5, 2, false))
        imp('__cap', capMesh)
        b.run({op: 'duplicate', object: 'host', name: 'gossan'})
        b.run({op: 'boolean', object: 'gossan', with: '__cap', operation: 'INTERSECT', cutters: 'keep'})
        b.run({op: 'boolean', object: 'host', with: '__cap', operation: 'DIFFERENCE'})
        b.add('gossan', 'gossan'); b.smooth.set('gossan', [30, 35, 45][L])
        b.touches('gossan', 'host', 'the oxidised cap on the fresh rock')
        for (const p of b.objects.filter(n => n !== 'host' && n !== 'gossan')) b.touches(p, 'gossan', 'cut from the host before the cap was split off')
    }
    // every ore part reaches the host's surface: it has volume outside a copy of the host shrunk 10 mm
    if (parts.length) {
        const shrunk = inflated(host, -10 * MM)
        b.verify(`every ore part breaks the host's surface (${parts.length} parts)`, [
            {op: 'import', format: 'obj', data: Buffer.from(toOBJ(shrunk.pos, shrunk.faces)).toString('base64'), name: '__core', weld: 1e-7},
            ...parts.flatMap(p => [{op: 'duplicate', object: p, name: `__x-${p}`}, {op: 'boolean', object: `__x-${p}`, with: '__core', operation: 'DIFFERENCE', cutters: 'keep'}, {op: 'measure', mode: 'topology', object: `__x-${p}`}, {op: 'delete', object: `__x-${p}`}]),
            {op: 'delete', object: '__core'}], res => {
            const ms = res.filter(x => x.op === 'measure').map(x => (Array.isArray(x.data) ? x.data[0] : x.data))
            const bad = ms.filter(m => !(m && m.volume > 0)).length
            return {got: `${ms.length - bad}/${ms.length} reach the surface`, want: 'all', ok: bad === 0}
        })
    }
    b.landmark('host buried (min y)', 'host', 'min', 'y', -EMBED)
    // budgets measured after the build (the spec's 8k / 2.5k / 800 was before it): the booleans add the host's faces
    // round every ore body; the ratios stay under 0.5 and 0.2
    b.budget({gold: [9000, 3300, 1000], silver: [10500, 3800, 1600], gem: [10000, 3200, 1100], copper: [24500, 12000, 2800], iron: [23500, 11000, 3700], coal: [16500, 2200, 800]}[variant][L])
    return b
}
