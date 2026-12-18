/**
 * wall-gate: a gatehouse on 4 x 2 tiles (8 x 4 m): two square towers flanking a round-arched passage (2.6 m wide,
 * 4.2 m to the apex), a machicolated battlement over the arch, a raised portcullis, voussoirs and quoins, team banners
 * on the tower fronts, flags on top and torches either side. Wall runs join at x = -4 and x = 4 (the wall's section,
 * walkway doors in the towers). Moving parts: `wall-gate-leaf-l` and `wall-gate-leaf-r`, two plank leaves with their
 * pivots on the hinge lines (x = -1.28 and 1.28, z = 0.6); they swing inwards (-z).
 */
import {deliver, finish} from '../lib.mjs'
import {Kit, W, crownRect, plinthRect, slitCutters, accentStones, battlement, banner, flag, torch, tris, tagTris} from './fort.mjs'

// six materials: stone, stone-dark, timber, iron, team, fire
export const GATE_REMAP = {'gold': 'iron', 'timber-light': 'timber', 'team-dark': 'team'}

export const G = {
    tx0: 1.4, tx1: 4.0, tz0: -1.6, tz1: 2.0, // tower plinth (footprint) rectangle, mirrored to -x
    inset: 0.15, top: 7.0, // tower body top: the crown floor
    bz0: -1.1, bz1: 1.45, walk: 5.6, // gate block section and its walkway
    open: 1.3, spring: 2.9, // half width of the opening and the arch's springing
    hinge: 1.28, hz: 0.6, // leaf hinge line
}

async function tower(k, sx) {
    const X = (a, b) => sx > 0 ? [a, b] : [-b, -a]
    const [px0, px1] = X(G.tx0, G.tx1), [bx0, bx1] = X(G.tx0 + G.inset, G.tx1 - G.inset)
    const bz0 = G.tz0 + G.inset, bz1 = G.tz1 - G.inset
    k.tag = 'tower-plinth'
    await plinthRect(k, {x0: px0, x1: px1, z0: G.tz0, z1: G.tz1, inset: G.inset})
    k.tag = 'tower-body'
    const body = await k.box(null, 'stone', [bx0, W.batter, bz0], [bx1, G.top, bz1], {bevel: 0.04})
    const cx = sx * 2.7, outer = sx > 0 ? bx1 : bx0
    const cut = [
        ...await slitCutters(k, 'z+', bz1, cx, 6.0, {h: 0.9}),
        ...await slitCutters(k, sx > 0 ? 'x+' : 'x-', outer, 1.4, 3.0),
    ]
    // walkway door on the side a wall run joins (round-headed, recessed)
    const dx0 = sx > 0 ? outer - 0.35 : outer - 0.1, dx1 = sx > 0 ? outer + 0.1 : outer + 0.35
    cut.push(await k.box(null, null, [dx0, W.walk, -0.7], [dx1, W.walk + 1.5, 0.2]))
    cut.push(await k.cyl(null, null, [dx0, W.walk + 1.5, -0.25], 0.45, dx1 - dx0, {axis: 'x', seg: 10}))
    // a ground door on the inner (-z) face for the garrison
    cut.push(await k.box(null, null, [cx - 0.55, 0.3, bz0 - 0.1], [cx + 0.55, 2.0, bz0 + 0.3]))
    cut.push(await k.cyl(null, null, [cx, 2.0, bz0 - 0.1], 0.55, 0.4, {axis: 'z', seg: 10}))
    await k.cut(body, cut); k.forget(cut)
    k.tag = 'tower-doors'
    const dxa = sx > 0 ? outer - 0.3 : outer + 0.24
    await k.box(null, 'timber', [dxa, W.walk, -0.7], [dxa + 0.06, W.walk + 1.95, 0.2])
    await k.box(null, 'timber', [cx - 0.6, 0.3, bz0 + 0.24], [cx + 0.6, 2.55, bz0 + 0.3])
    await k.box(null, 'iron', [cx - 0.5, 1.6, bz0 + 0.2], [cx + 0.5, 1.7, bz0 + 0.24])
    await k.box(null, 'iron', [cx - 0.5, 0.8, bz0 + 0.2], [cx + 0.5, 0.9, bz0 + 0.24])
    await k.box(null, 'stone-dark', [cx - 0.75, 0, bz0 - 0.45], [cx + 0.75, 0.3, bz0 + 0.05]) // door step
    k.tag = 'tower-crown'
    await crownRect(k, {x0: px0, x1: px1, z0: G.tz0, z1: G.tz1, y: G.top, t: 0.42, inset: G.inset, pitch: 1.15, mw: 0.6})
    k.tag = 'banner-flag-torch'
    await banner(k, cx, 5.25, bz1, {w: 1.0, h: 2.6, tail: 0.4, trim: null})
    await flag(k, cx, G.top, 0.2, {h: 3.4, fw: 1.3, fh: 0.8})
    k.tag = 'stones'
    await accentStones(k, sx > 0 ? bx0 : bx0, sx > 0 ? bx1 : bx1, sx > 0 ? 21 : 22, [[cx - 0.75, cx + 0.75]], {out: bz1, inn: -9, nOut: 4, nIn: 0, y0: 1.4, y1: 2.3})
}

/** One plank leaf, built round its hinge at the origin and placed there: the leaf runs from the hinge towards x = 0. */
async function leaf(s, side) {
    const sx = side === 'l' ? -1 : 1, k = new Kit(s, `lf${side}-`); k.remap = GATE_REMAP
    const hinge = [sx * G.hinge, 0, G.hz], R = G.hinge - 0.02, W0 = G.hinge - 0.02
    const yTop = u => G.spring + Math.sqrt(Math.max(0, R * R - (G.hinge - u) ** 2)) // u: distance from the hinge
    const lx = u => -sx * u // local x of a point u from the hinge
    const planks = 4, gap = 0.015, pw = (W0 - gap * (planks - 1)) / planks
    const names = []
    for (let i = 0; i < planks; i++) {
        const u0 = i * (pw + gap), u1 = u0 + pw, pts = [[lx(u0), 0.03], [lx(u1), 0.03]]
        for (let j = 0; j <= 3; j++) { const u = u1 - (u1 - u0) * j / 3; pts.push([lx(u), yTop(u) - 0.02]) }
        names.push(await k.prismZ(null, i % 2 ? 'timber-light' : 'timber', pts, -0.06, 0.06, {position: hinge}))
    }
    // iron straps on the outer face, battens on the inner face, a ring pull near the meeting edge
    for (const y of [0.55, 1.95, 3.2]) {
        const yt = y + 0.13, umin = yt > G.spring ? G.hinge - Math.sqrt(R * R - (yt - G.spring) ** 2) + 0.04 : 0.03
        const xa = lx(umin), xb = lx(W0 - 0.04)
        names.push(await k.box(null, 'iron', [Math.min(xa, xb), y, 0.06], [Math.max(xa, xb), yt, 0.09]))
    }
    for (const y of [0.9, 2.6]) names.push(await k.box(null, 'timber', [Math.min(lx(0.05), lx(W0 - 0.05)), y, -0.12], [Math.max(lx(0.05), lx(W0 - 0.05)), y + 0.2, -0.06]))
    names.push(await k.lathe(null, 'iron', {axis: 'z', profile: [[0.1, 0.095], [0.14, 0.095], [0.14, 0.125], [0.1, 0.125]], segments: 8, center: [lx(W0 - 0.25), 1.45, 0]}))
    // the iron straps were placed in hinge-local coordinates: move them (and the battens, ring) onto the hinge
    const local = names.slice(planks)
    await k.move(local, hinge)
    await k.paintAll()
    const name = `wall-gate-leaf-${side}`
    await k.run({op: 'join', object: names, name})
    return name
}

export async function build(s, k, {leaves = true} = {}) {
    await tower(k, 1); await tower(k, -1)
    // the gate block between the towers, the arched passage cut through it
    k.tag = 'block'
    const block = await k.box(null, 'stone', [-1.6, 0, G.bz0], [1.6, G.walk, G.bz1], {bevel: 0.03})
    const c1 = await k.box(null, null, [-G.open, -0.1, G.bz0 - 0.2], [G.open, G.spring, G.bz1 + 0.2])
    const c2 = await k.cyl(null, null, [0, G.spring, G.bz0 - 0.2], G.open, G.bz1 - G.bz0 + 0.4, {axis: 'z', seg: 16})
    await k.cut(block, [c1, c2]); k.forget([c1, c2])
    k.tag = 'arch-trim'
    // voussoirs and keystone round the arch, quoins down the jambs, a threshold
    await k.lathe(null, 'stone-dark', {axis: 'z', profile: [[G.open, G.bz1 - 0.02], [G.open + 0.4, G.bz1 - 0.02], [G.open + 0.4, G.bz1 + 0.1], [G.open, G.bz1 + 0.1]], segments: 8, angle: Math.PI, center: [0, G.spring, 0]})
    await k.box(null, 'stone', [-0.24, G.spring + G.open - 0.08, G.bz1 - 0.02], [0.24, G.spring + G.open + 0.5, G.bz1 + 0.16], {bevel: 0.03})
    for (const sx of [-1, 1]) for (const [i, y] of [0.35, 1.25, 2.15].entries()) {
        const w = i % 2 ? 0.25 : 0.38
        const xa = sx * G.open, xb = sx * (G.open + w)
        await k.box(null, 'stone-dark', [Math.min(xa, xb), y, G.bz1 - 0.02], [Math.max(xa, xb), y + 0.55, G.bz1 + 0.08])
    }
    await k.box(null, 'stone-dark', [-G.open, 0, G.bz0], [G.open, 0.06, G.bz1 + 0.3], {bevel: 0.02})
    k.tag = 'banner-flag-torch'
    for (const sx of [-1, 1]) await torch(k, sx * 1.5, 2.3, G.bz1 + 0.08, 1) // on the jamb quoins, inside the footprint
    k.tag = 'gate-crown'
    // machicolated battlement over the gate (front) and a low parapet behind
    await battlement(k, -1.6, 1.6, {walk: G.walk, zin: G.bz1 - 0.45, zout: G.bz1 + 0.15, body: G.bz1, keepEnds: '', at: [-1.0, 0, 1.0]})
    await k.box(null, 'stone', [-1.6, G.walk, G.bz0], [1.6, G.walk + 0.5, G.bz0 + 0.3], {bevel: 0.03})
    k.tag = 'portcullis'
    // the raised portcullis, its spiked bars showing under the arch
    for (let i = -3; i <= 3; i++) {
        const x = i * 0.35
        await k.box(null, 'iron', [x - 0.04, 3.5, 1.08], [x + 0.04, 4.6, 1.16])
    }
    await k.box(null, 'iron', [-1.25, 3.72, 1.06], [1.25, 3.8, 1.18])
    // spike tips (cones pointing down)
    for (let i = -3; i <= 3; i++) await k.cyl(null, 'iron', [i * 0.35, 3.3, 1.12], 0.0, 0.2, {seg: 4, rTop: 0.055})
    await k.paintAll()
    const keep = []
    if (leaves) { keep.push(await leaf(s, 'l'), await leaf(s, 'r')) }
    return keep
}

export default async s => {
    const k = new Kit(s, 'wg-')
    k.remap = GATE_REMAP
    const keep = await build(s, k)
    if (process.env.TRI_DEBUG) console.log(JSON.stringify(await tagTris(s, k)))
    await deliver(s, 'wall-gate', {keep})
    await finish(s)
    console.log('tris', JSON.stringify(await tris(s)))
}
