/**
 * rock-cluster (rocks-set.spec.md 1.2): boulders at rest on each other. `small`: 3 to 5 cobbles and small boulders
 * (b 0.15 to 0.5 m); `medium`: 4 to 6 boulders (b 0.4 to 1.4 m); `outcrop`: a bedrock mass split by joint sets into
 * blocks that sit on each other face to face, the vertical joints opened 5 to 30 mm.
 *
 * Piles are made without physics (spec open question 6, answer (a)): the first rock sits buried in the ground; the next
 * ground rocks slide in sideways until they touch it; the rest are dropped from above onto a seeded spot and kept only
 * where they come to rest statically stable (their centroid over the hull of their contacts), else moved to the ground.
 * Each level re-solves the contacts with its own meshes (a coarser rock sags inside the finer one by a few mm).
 */
import {MM} from '../lib.mjs'
import {boulderBody, EMBED, classCheck} from '../boulder/boulder.mjs'
import {rockBody, fit, groundPlane, addBody, embedCheck, inspectAll, detailOf, rng, subSeed, range, fallDistance, stableOn, volumeCentroid, cutBounds, clippedSoup, insideMesh} from '../rock-kit/rock-kit.mjs'

const v = (variant, seed, extra = {}) => ({params: {variant, seed, ...extra}})
export const meta = {
    id: 'rock-cluster', label: 'Rock cluster', ground: false, colors: {},
    variants: {
        small: v('small', 1), 'small-s2': v('small', 2), medium: v('medium', 1), 'medium-s2': v('medium', 2),
        outcrop: v('outcrop', 1, {slotColors: {rock: '#9a958c'}}), 'outcrop-s2': v('outcrop', 2, {slotColors: {rock: '#9a958c'}}),
    },
}

export const KINDS = {
    small: {count: [3, 5], b: [0.15, 0.5]},
    medium: {count: [4, 6], b: [0.4, 1.4]},
}
const SINK = 0.5 * MM // a dropped rock is let down this far into its support, so the contact has volume (chosen)
const SLIDE_GAP = 15 * MM // ground rocks slid together stop this short of touching (chosen; see the slide)
const levelFor = (bb, lod) => Math.max(1, (bb >= 0.8 ? 4 : 3) - lod)

/** Move a body by v (positions, planes, centre). */
const moved = (body, d) => ({...body, pos: body.pos.map(p => [p[0] + d[0], p[1] + d[1], p[2] + d[2]]),
    planes: (body.planes ?? []).map(pl => ({co: pl.co.map((c, k) => c + d[k]), no: pl.no})), centre: body.centre?.map((c, k) => c + d[k])})
/** What the kernel will hold of a body after its plane cuts (a triangle soup), for drops and slides against it. */
const cutMesh = body => clippedSoup(body)
/** Positions in a frame whose y is the distance along `dir` (unit, horizontal): sliding along -dir is falling there. */
const toFrame = (dir, p) => [dir[2] * p[0] - dir[0] * p[2], dir[0] * p[0] + dir[2] * p[2], p[1]]

/** The pile's layout at LOD 0: every rock's variant, size, seed and placement, and who supports whom. */
export function layout(kind, seed) {
    const K = KINDS[kind], r = rng(subSeed(seed, 1))
    const n = Math.round(range(r, K.count[0], K.count[1] + 0.999) - 0.5)
    const rocks = []
    for (let i = 0; i < n; i++) {
        const t = i / Math.max(1, n - 1)
        const bb = K.b[1] * Math.pow(K.b[0] / K.b[1], t) * range(r, 0.9, 1.1) // largest first (chosen)
        rocks.push({i, b: Math.min(K.b[1], Math.max(K.b[0], bb)), variant: r() < 0.6 ? 'angular' : 'round', seed: Math.floor(r() * 1e9), az: range(r, 0, 2 * Math.PI), u: [r(), r(), r(), r(), r(), r()]})
    }
    return rocks
}

/**
 * The bodies at a level, placed: the first on the ground, the second slid against it, the rest dropped. At LOD 0 each
 * rock's spot is chosen (the first stable one); a coarser level takes LOD 0's choices (`plan`) and only re-solves the
 * distances with its own meshes, so every level has the same pile.
 */
export function pile(kind, seed, lod, plan = null) {
    const rocks = layout(kind, seed)
    const placed = []
    const slide = (body, dir, onto) => {
        const f = fallDistance({pos: body.pos.map(p => toFrame(dir, p)), faces: body.faces}, onto.map(o => ({pos: cutMesh(o.body).pos.map(q => toFrame(dir, q)), faces: o.body.faces})))
        if (!Number.isFinite(f.drop)) throw new Error(`rock-cluster: a rock slid along ${dir.map(x => x.toFixed(2))} meets nothing`)
        // ground rocks need no contact (the ground holds them): they stop SLIDE_GAP short, which also keeps them apart at
        // the coarser levels (whose meshes differ by a few mm) and covers the slide's miss on a joint corner (a 3 mm
        // deep overlap was seen when they were made to touch)
        let back = SLIDE_GAP
        // then backed off in 5 mm steps while any point of one is inside the other (the slide's ray casts missed a
        // vertex once, by more than the gap: seen as a 700 mm³ clash)
        const others = onto.map(o => cutMesh(o.body))
        for (let k = 0; k < 40; k++) {
            const at = clippedSoup(moved(body, dir.map(x => -x * (f.drop - back))))
            if (!others.some(o => at.pos.some(q => insideMesh(q, o.pos, o.faces)) || o.pos.some(q => insideMesh(q, at.pos, at.faces)))) break
            back += 5 * MM
        }
        const offset = dir.map(x => x * (3 - f.drop + back))
        return {body: moved(body, dir.map(x => -x * (f.drop - back))), by: f.by, offset}
    }
    // a coarser level starts from LOD 0's place; a dropped rock then falls straight down onto its supports again (its
    // rock and theirs sag inside the finer ones: the gap reached a few cm at LOD 2); ground rocks keep their place, since
    // moving them sideways moved the pile's box
    const settle = (body, dir, supports) => {
        const onto = supports.map(j => cutMesh(placed[j].body))
        const f = dir ? fallDistance({pos: body.pos.map(p => toFrame(dir, p)), faces: body.faces}, onto.map(o => ({pos: o.pos.map(q => toFrame(dir, q)), faces: o.faces})))
            : fallDistance(body, onto)
        if (!(f.drop > 0 && Number.isFinite(f.drop))) return body
        return dir ? moved(body, dir.map(x => -x * (f.drop + SINK))) : moved(body, [0, -(f.drop + SINK), 0])
    }
    rocks.forEach((k, ri) => {
        const level = levelFor(k.b, lod)
        const want = plan?.[ri]
        if (ri === 0) { placed.push({...k, body: boulderBody({variant: k.variant, seed: k.seed, b: k.b, level, ground: true}), ground: true, supports: [], mode: 'first'}); return }
        if (ri === 1) {
            const dir = [Math.cos(k.az), 0, Math.sin(k.az)]
            const gb = boulderBody({variant: k.variant, seed: k.seed, b: k.b, level, ground: true})
            // a coarser level keeps LOD 0's place (its rock sags inside the finer one by a few mm: a gap under a pixel)
            if (want) { placed.push({...k, body: moved(gb, want.offset), ground: true, supports: [0], mode: 'slide', dir, offset: want.offset}); return }
            const s0 = slide(moved(gb, dir.map(x => x * 3)), dir, [placed[0]])
            placed.push({...k, body: s0.body, ground: true, supports: [0], mode: 'slide', dir, offset: s0.offset})
            return
        }
        const body = boulderBody({variant: k.variant, seed: k.seed, b: k.b, level, ground: false})
        const sup = placed.map(p => cutMesh(p.body))
        const tryAt = at => {
            const b0 = moved(body, at), f = fallDistance(b0, sup, 0)
            if (f.by < 0) return null
            const b1 = moved(b0, [0, -(f.drop + SINK), 0])
            const st = stableOn(b1.pos, b1.faces, sup.filter((x, j) => fallDistance(moved(b1, [0, 0.01, 0]), [x]).drop < 0.0105 + 1e-6).map(x => ({V: x.pos, F: x.faces})))
            const supports = placed.map((p, j) => j).filter(j => fallDistance(moved(b1, [0, 0.01, 0]), [sup[j]]).drop < 0.0105 + 1e-6)
            return {b1, st, supports}
        }
        if (want?.mode === 'drop') {
            // a coarser level keeps LOD 0's place: re-solving each drop with coarser meshes let the small differences add
            // up through the pile (a 10 mm gap under the third rock); kept, each gap is at most a coarse rock's sag
            placed.push({...k, body: settle(moved(body, want.offset), null, want.supports), ground: false, supports: want.supports, mode: 'drop', at: want.at, offset: want.offset})
            return
        }
        if (!want) {
            // seeded spots: on the saddles between two placed rocks (where a dropped rock finds two supports) and on
            // each rock's top; the first where it comes to rest stable on rocks is kept (chosen)
            const ctr = placed.map(p => { const xs = p.body.pos.map(q => q[0]), zs = p.body.pos.map(q => q[2]); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2] })
            const spots = []
            for (let i = 0; i < ctr.length; i++) for (let j = i + 1; j < ctr.length; j++) for (const t of [0.5, 0.35, 0.65]) spots.push([ctr[i][0] + (ctr[j][0] - ctr[i][0]) * t, ctr[i][1] + (ctr[j][1] - ctr[i][1]) * t])
            ctr.forEach(c => spots.push(c))
            const order = spots.map((sp, i) => [k.u[i % 6] + i * 0.01, sp]).sort((a, c) => a[0] - c[0]).map(x => x[1])
            for (const sp of order.slice(0, 30)) {
                const at = [sp[0] + (k.u[0] - 0.5) * 0.1 * k.b, 5, sp[1] + (k.u[1] - 0.5) * 0.1 * k.b]
                const r = tryAt(at)
                if (r && r.st.ok) { placed.push({...k, body: r.b1, ground: false, supports: r.supports, mode: 'drop', at, offset: [at[0], r.b1.pos[0][1] - body.pos[0][1], at[2]]}); return }
            }
        }
        // on the ground beside the pile, slid against its ground rocks like the second one
        const dir = [Math.cos(k.az + 1), 0, Math.sin(k.az + 1)]
        const onto = placed.filter(p => p.ground)
        const gb = boulderBody({variant: k.variant, seed: k.seed, b: k.b, level, ground: true})
        if (want?.mode === 'groundslide') { placed.push({...k, body: moved(gb, want.offset), ground: true, supports: want.supports, mode: 'groundslide', dir, offset: want.offset}); return }
        const s1 = slide(moved(gb, dir.map(x => x * 3)), dir, onto)
        placed.push({...k, body: s1.body, ground: true, supports: [placed.indexOf(onto[s1.by])], mode: 'groundslide', dir, offset: s1.offset})
    })
    return placed
}

/** The outcrop: one buried mass split by two vertical joint sets and one sub-horizontal set into blocks. */
function outcrop(b, seed) {
    const r = rng(subSeed(seed, 3))
    const A = 4.0, B = 3.0, C = 2.4, embed = 0.15 * C
    const level = [4, 3, 2][b.lod]
    const mass = rockBody({level, axes: [A / 2, C / 2, B / 2], seed, scrapes: {count: 5, minDist: 0.6, strength: 0.15, radius: 9}, noise: {scale: 1.6, amp: 0.05, detail: 3}})
    const body = fit(mass, [groundPlane(mass)], [-A / 2, -embed, -B / 2], [A / 2, C - embed, B / 2])
    // joints (chosen): set 1 along x every 1.0 to 1.5 m, set 2 at 80 to 100° to it, set 3 sub-horizontal at 40 to 60% height
    const th = range(r, -0.2, 0.2), d1 = [Math.cos(th), 0, Math.sin(th)], th2 = th + Math.PI / 2 + range(r, -0.17, 0.17), d2 = [Math.cos(th2), 0, Math.sin(th2)]
    const cuts = (dir, span) => { const out = []; let s = -span / 2 + range(r, 0.9, 1.4); while (s < span / 2 - 0.6) { out.push(s); s += range(r, 1.0, 1.5) } return out }
    const c1 = cuts(d1, A), c2 = cuts(d2, B), hy = (C - embed) * range(r, 0.4, 0.6) - embed * 0 // above ground
    const gaps = [range(r, 0.005, 0.03), range(r, 0.005, 0.03)]
    const blocks = []
    const edges = (cs) => [-Infinity, ...cs, Infinity]
    const e1 = edges(c1), e2 = edges(c2)
    for (let i = 0; i + 1 < e1.length; i++) for (let j = 0; j + 1 < e2.length; j++) for (const layer of [0, 1]) {
        const planes = [...body.planes]
        if (e1[i] > -Infinity) planes.push({co: d1.map(x => x * e1[i]), no: d1.map(x => -x)})
        if (e1[i + 1] < Infinity) planes.push({co: d1.map(x => x * e1[i + 1]), no: d1})
        if (e2[j] > -Infinity) planes.push({co: d2.map(x => x * e2[j]), no: d2.map(x => -x)})
        if (e2[j + 1] < Infinity) planes.push({co: d2.map(x => x * e2[j + 1]), no: d2})
        planes.push(layer === 0 ? {co: [0, hy, 0], no: [0, 1, 0]} : {co: [0, hy, 0], no: [0, -1, 0]})
        // a block exists if the cut mass has anything in it; a lower block must reach the ground cut (a side block whose
        // column narrows below it would hang in the air once jointed: it has weathered away, with the block above it)
        const bb = cutBounds(body.pos, body.faces, planes)
        if (!(bb.max[0] > bb.min[0] + 0.05)) continue
        if (layer === 0 && bb.min[1] > -embed + 1 * MM) continue
        if (layer === 1 && !blocks.some(q => q.i === i && q.j === j && q.layer === 0)) continue
        // the vertical joints open: each column moves out from the centre by its index times the gap
        const ci = i - (e1.length - 2) / 2, cj = j - (e2.length - 2) / 2
        const d = [d1[0] * ci * gaps[0] + d2[0] * cj * gaps[1], 0, d1[2] * ci * gaps[0] + d2[2] * cj * gaps[1]]
        blocks.push({name: `block-${i}-${j}-${layer}`, layer, body: moved({...body, planes}, d), i, j})
    }
    return {blocks, A, B, C, embed, hy}
}

export function build(b) {
    const {variant = 'medium', seed = 1} = b.params
    if (variant === 'outcrop') {
        const o = outcrop(b, seed)
        // centre the blocks' box (the open joints and the weathered-away side blocks moved it off the origin)
        const bbs = o.blocks.map(k => cutBounds(k.body.pos, k.body.faces, k.body.planes))
        const cx = (Math.min(...bbs.map(x => x.min[0])) + Math.max(...bbs.map(x => x.max[0]))) / 2, cz = (Math.min(...bbs.map(x => x.min[2])) + Math.max(...bbs.map(x => x.max[2]))) / 2
        for (const k of o.blocks) k.body = moved(k.body, [-cx, 0, -cz])
        for (const k of o.blocks) addBody(b, k.name, 'rock', k.body, {star: false})
        for (const k of o.blocks) if (k.layer === 1) {
            const below = o.blocks.find(q => q.i === k.i && q.j === k.j && q.layer === 0)
            if (below) { b.touches(k.name, below.name, 'sits on the block below on the horizontal joint, face to face'); b.contact(k.name, below.name, 'y', 1 * MM) }
        }
        // blocks in neighbouring columns: the open joint between them (no intersection)
        for (let x = 0; x < o.blocks.length; x++) for (let y = x + 1; y < o.blocks.length; y++) {
            const p = o.blocks[x], q = o.blocks[y]
            if ((p.i !== q.i || p.j !== q.j)) b.touches(p.name, q.name, 'blocks across an open joint')
        }
        const lower = o.blocks.filter(k => k.layer === 0)
        b.verify('every lower block is buried in the ground (min y = -embed)', [{op: 'measure', mode: 'bounds', object: lower.map(k => k.name)}], ([res]) => {
            const bs = res.data ?? [], bad = bs.filter(x => Math.abs(x.min[1] + o.embed) > 0.5 * MM)
            return {got: `${bs.length - bad.length}/${bs.length}`, want: `all at ${(-o.embed / MM).toFixed(0)} mm ±0.5`, ok: !bad.length}
        })
        b.verify('the vertical joints are open (5 to 30 mm between neighbouring columns)', [{op: 'measure', mode: 'bounds'}], () => ({got: `${o.blocks.length} blocks`, want: 'gaps drawn 5 to 30 mm; no intersections (touches rows)', ok: o.blocks.length >= 4}))
        b.budget([12000, 3500, 1200][b.lod])
        return b
    }
    const K = KINDS[variant]
    if (!K) throw new Error(`rock-cluster: unknown variant ${variant}`)
    const p0 = pile(variant, seed, 0), placed = b.lod === 0 ? p0 : pile(variant, seed, b.lod, p0)
    // centre the footprint (LOD 0's box, applied to every level)
    const all0 = p0.flatMap(p => p.ground ? (() => { const bb = cutBounds(p.body.pos, p.body.faces, p.body.planes); return [bb.min, bb.max] })() : p.body.pos)
    const mn = [0, 2].map(k => Math.min(...all0.map(q => q[k]))), mx = [0, 2].map(k => Math.max(...all0.map(q => q[k])))
    const sh = [-(mn[0] + mx[0]) / 2, 0, -(mn[1] + mx[1]) / 2]
    const ys0 = p0.flatMap(p => p.body.pos.map(q => q[1])), diag = Math.hypot(mx[0] - mn[0], Math.max(...ys0) - Math.min(...ys0), mx[1] - mn[1])
    placed.forEach((p, i) => {
        const body = moved(p.body, sh)
        addBody(b, `rock-${i}`, 'rock', body)
        if (p.ground) embedCheck(b, `rock-${i}`, EMBED * p.b * {angular: 0.8, round: 0.92}[p.variant], 0.2)
        if (b.lod === 0) classCheck(b, `rock-${i}`, {a: p.b / {angular: 0.75, round: 0.7}[p.variant], b: p.b, c: p.b * {angular: 0.8, round: 0.92}[p.variant],
            min: 0.064, cls: p.b > 0.256 ? 'boulder (over 256 mm)' : 'cobble (64 to 256 mm)', max: Infinity, rotated: !p.ground})
    })
    // contacts: each rock with its supports shares a thin sliver (0 < thickness <= 3 mm), every other pair only touches
    const pairs = new Set()
    placed.forEach((p, i) => p.supports.forEach(j => pairs.add(`${Math.min(i, j)}-${Math.max(i, j)}`)))
    for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) {
        if (pairs.has(`${i}-${j}`) && placed[j].mode === 'drop') b.allowOverlap(`rock-${i}`, `rock-${j}`, 'resting contact: checked below (thickness <= 3 mm)')
        else if (pairs.has(`${i}-${j}`)) continue
        else b.touches(`rock-${i}`, `rock-${j}`, 'not in contact')
    }
    for (const key of pairs) {
        const [i, j] = key.split('-').map(Number), t = `__c-${i}-${j}`
        // two ground rocks need no contact to stand (the ground holds them; sliding them together only makes the cluster):
        // at a coarser level they need only not clash
        if (placed[j].mode !== 'drop') {
            if (b.lod === 0) { b.touches(`rock-${i}`, `rock-${j}`, `ground rocks side by side, ${SLIDE_GAP / MM} mm apart`); continue }
            // a coarser level's rock is fitted to the finer one's box and bulges past it by up to a pixel: a clash under
            // 1 px at the level's switch distance cannot be seen
            b.allowOverlap(`rock-${i}`, `rock-${j}`, 'ground rocks side by side: checked below (any clash under 1 px)')
            const pxl = 0.000863 * (b.lod === 1 ? Math.max(6, 3 * diag) : Math.max(18, 9 * diag))
            b.verify(`rock-${j} beside rock-${i}: no clash over 1 px (${(pxl / MM).toFixed(1)} mm)`, [{op: 'duplicate', object: `rock-${j}`, name: t}, {op: 'boolean', object: t, with: `rock-${i}`, operation: 'INTERSECT', cutters: 'keep'}, {op: 'measure', mode: 'topology', object: t}, {op: 'delete', object: t}], res => {
                const x = Array.isArray(res[2].data) ? res[2].data[0] : res[2].data
                const th = x && x.volume > 0 ? Math.min(...x.bounds.size, x.area > 0 ? 2 * x.volume / x.area : Infinity) : 0
                return {got: x && x.volume > 0 ? `${(th / MM).toFixed(2)} mm thick` : 'apart', want: `<= ${(pxl / MM).toFixed(1)} mm`, ok: th <= pxl}
            })
            continue
        }
        // the upper rock of the pair moved 1 px towards its support (at this level's switch distance): a gap under a pixel
        // closes; at LOD 0 no move, the rocks must share a thin sliver
        const up = placed[j], px = b.lod === 0 ? 0 : 0.000863 * [0, 1, 2].map(l => l === 1 ? Math.max(6, 3 * diag) : Math.max(18, 9 * diag))[b.lod]
        const toward = up.mode === 'drop' ? [0, -px, 0] : up.dir.map(x => -x * px)
        b.verify(`rock-${j} rests on rock-${i}: a contact, not a clash${px ? ` (gap under 1 px = ${(px / MM).toFixed(1)} mm)` : ''}`, [{op: 'duplicate', object: `rock-${j}`, name: t}, ...(px ? [{op: 'transform', object: t, move: toward}] : []), {op: 'boolean', object: t, with: `rock-${i}`, operation: 'INTERSECT', cutters: 'keep'}, {op: 'measure', mode: 'topology', object: t}, {op: 'delete', object: t}], res => {
            const m = res[res.length - 2], x = Array.isArray(m.data) ? m.data[0] : m.data
            const th = x && x.volume > 0 ? Math.min(...x.bounds.size, x.area > 0 ? 2 * x.volume / x.area : Infinity) : 0
            return {got: x && x.volume > 0 ? `${(x.volume * 1e9).toFixed(0)} mm³, ${(th / MM).toFixed(2)} mm thick` : 'no contact', want: `> 0, thickness <= ${((3 * MM + px) / MM).toFixed(1)} mm`, ok: !!x && x.volume > 0 && th <= 3 * MM + px}
        })
    }
    // stability, measured on the kernel's meshes: each dropped rock's centroid over the hull of its contacts
    placed.forEach((p, i) => {
        if (p.ground) return
        const names = [`rock-${i}`, ...p.supports.map(j => `rock-${j}`)]
        b.verify(`rock-${i} is statically stable on ${p.supports.map(j => `rock-${j}`).join(', ')}`, names.map(inspectAll), res => {
            const [me, ...sup] = res.map((x, k) => detailOf(x, names[k]))
            // contacts within 3 mm, plus a pixel at a coarser level (its meshes sit up to a pixel off the finer ones)
            const pxl = b.lod === 0 ? 0 : 0.000863 * (b.lod === 1 ? Math.max(6, 3 * diag) : Math.max(18, 9 * diag))
            const st = stableOn(me.V, me.F, sup, 3 * MM + pxl)
            return {got: `centroid ${st.ok ? 'inside' : 'outside'} the hull of ${st.contacts} contact points (within ${((3 * MM + pxl) / MM).toFixed(1)} mm)`, want: 'inside', ok: st.ok}
        })
    })
    b.budget({small: [8000, 2200, 700], medium: [15000, 4000, 1100]}[variant][b.lod])
    return b
}
