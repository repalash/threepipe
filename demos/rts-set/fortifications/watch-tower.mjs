/**
 * watch-tower: a timber lookout on a stone base, 2 x 2 tiles (4 x 4 m). Four splayed posts with X bracing in two
 * stages carry a plank-walled lookout at 7.3 m under an oversized thatch roof; a ladder climbs the +x side through a
 * gap in the lookout wall; a team banner hangs from the lookout front and a team flag tops the roof. Story props: a
 * warning bell under the roof, a barrel, a crate and a spear rack at the foot.
 */
import {deliver, finish} from '../lib.mjs'
import {Kit, plinthRect, post, ladder, barrel, crate, banner, flag, roofPyramid, tris, tagTris} from './fort.mjs'

const B = 1.45, BASE = 1.5, LEG0 = 1.15, LEG1 = 0.95, DECK = 7.3, WALL = 1.05, EAVE = 9.7

export async function build(k) {
    k.tag = 'base'
    await plinthRect(k, {x0: -1.65, x1: 1.65, z0: -1.65, z1: 1.65, inset: 0.2, yb: 0.9, mat: 'stone'})
    await k.box(null, 'stone', [-B, 0.9, -B], [B, BASE, B], {bevel: 0.05})
    // a few proud stones on the visible faces
    for (const [x0, y0, x1, y1] of [[-1.1, 1.0, -0.5, 1.28], [0.2, 1.12, 0.85, 1.4], [-0.3, 0.95, 0.15, 1.18]]) {
        await k.box(null, 'stone', [x0, y0, B - 0.02], [x1, y1, B + 0.05])
        await k.box(null, 'stone', [B - 0.02, y0, -x1], [B + 0.05, y1, -x0])
    }
    k.tag = 'frame'
    const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]]
    for (const [sx, sz] of C) await post(k, 'timber', [sx * LEG0, BASE, sz * LEG0], [sx * LEG1, DECK, sz * LEG1], 0.15)
    const at = (y, sx, sz) => { const t = (y - BASE) / (DECK - BASE), r = LEG0 + (LEG1 - LEG0) * t; return [sx * r, y, sz * r] }
    for (const y of [4.4, DECK - 0.25]) for (let i = 0; i < 4; i++) {
        const a = at(y, ...C[i]), b = at(y, ...C[(i + 1) % 4])
        await k.beam(null, 'timber', a, b, 0.11, {seg: 4})
    }
    for (const [y0, y1] of [[BASE + 0.2, 4.4], [4.4, DECK - 0.25]]) for (let i = 0; i < 4; i++) {
        const [c0, c1] = [C[i], C[(i + 1) % 4]]
        if (i === 1 && y0 < 4) continue // keep the +x lower bay open behind the ladder's foot
        await k.beam(null, 'timber-light', at(y0, ...c0), at(y1, ...c1), 0.075, {seg: 4})
        await k.beam(null, 'timber-light', at(y0, ...c1), at(y1, ...c0), 0.075, {seg: 4})
    }
    k.tag = 'lookout'
    // deck on joists that show their ends, a plank wall with corner posts, a gap at +x for the ladder
    await k.box(null, 'timber', [-1.75, DECK, -1.75], [1.75, DECK + 0.18, 1.75], {bevel: 0.03})
    for (const z of [-1.2, 0, 1.2]) await k.box(null, 'timber', [-1.95, DECK - 0.22, z - 0.1], [1.95, DECK, z + 0.1])
    const y0 = DECK + 0.18, y1 = y0 + WALL, T = 0.1, E = 1.7
    await k.box(null, 'timber-light', [-E, y0, E - T], [E, y1, E], {bevel: 0.02})
    await k.box(null, 'timber-light', [-E, y0, -E], [E, y1, -E + T], {bevel: 0.02})
    await k.box(null, 'timber-light', [-E, y0, -E + T], [-E + T, y1, E - T], {bevel: 0.02})
    await k.box(null, 'timber-light', [E - T, y0, -E + T], [E, y1, -0.45], {bevel: 0.02})
    await k.box(null, 'timber-light', [E - T, y0, 0.45], [E, y1, E - T], {bevel: 0.02})
    for (const [sx, sz] of C) await k.box(null, 'timber', [sx * 1.6 - 0.12, y0, sz * 1.6 - 0.12], [sx * 1.6 + 0.12, EAVE + 0.05, sz * 1.6 + 0.12], {bevel: 0.025})
    for (const [x0, z0, x1, z1] of [[-E - 0.03, E - 0.03, E + 0.03, E + 0.05], [-E - 0.03, -E - 0.05, E + 0.03, -E + 0.03], [-E - 0.05, -E, -E + 0.03, E], [E - 0.03, -E, E + 0.05, -0.45], [E - 0.03, 0.45, E + 0.05, E]]) {
        await k.box(null, 'timber', [x0, y1 - 0.12, z0], [x1, y1 + 0.04, z1]) // top rail
    }
    // vertical battens over the plank walls: board-and-batten reads as timber, not as a painted box
    for (const u of [-1.05, 1.05]) {
        await k.box(null, 'timber', [u - 0.06, y0 + 0.05, E - 0.01], [u + 0.06, y1 - 0.12, E + 0.05])
        await k.box(null, 'timber', [u - 0.06, y0 + 0.05, -E - 0.05], [u + 0.06, y1 - 0.12, -E + 0.01])
        await k.box(null, 'timber', [-E - 0.05, y0 + 0.05, u - 0.06], [-E + 0.01, y1 - 0.12, u + 0.06])
    }
    for (const u of [-1.05, 1.05]) await k.box(null, 'timber', [E - 0.01, y0 + 0.05, u - 0.06], [E + 0.05, y1 - 0.12, u + 0.06])
    k.tag = 'roof'
    const apex = await roofPyramid(k, 0, 0, 2.25, EAVE, 2.3, {mat: 'thatch', eave: 0.3, finial: null})
    await k.box(null, 'timber', [-0.6, EAVE - 0.18, -0.1], [0.6, EAVE, 0.1]) // bell beam
    await k.lathe(null, 'iron', {axis: 'y', segments: 8, center: [0, EAVE - 0.75, 0], profile: [[0, 0.6], [0.12, 0.58], [0.16, 0.35], [0.26, 0.02], [0.27, 0], [0, 0]]})
    k.tag = 'ladder'
    await ladder(k, [2.0, 0.0, 0], [1.75, y1 - 0.1, 0], {across: 'z', w: 0.55})
    k.tag = 'team'
    await banner(k, 0, y1 - 0.1, E, {w: 1.1, h: 2.4, tail: 0.45, trim: null})
    await flag(k, 0, apex - 0.35, 0, {h: 1.7, fw: 1.1, fh: 0.65})
    k.tag = 'props'
    await barrel(k, -1.55, 0, 2.0 - 0.32)
    await crate(k, -0.85, 0, 1.95 - 0.32, 0.55, {rot: 0.3})
    // spear rack in front of the base, beside the ladder
    await k.box(null, 'timber', [0.05, 0.55, 1.88], [1.25, 0.65, 1.98])
    for (const x of [0.2, 0.5, 0.8, 1.1]) {
        await k.beam(null, 'timber-light', [x, 0, 1.78], [x + 0.03, 2.1, 1.96], 0.03, {seg: 4})
        await k.cyl(null, 'iron', [x + 0.03, 2.1, 1.96], 0.05, 0.22, {seg: 4, rTop: 0})
    }
}

export default async s => {
    const k = new Kit(s, 'wt-')
    k.remap = {gold: 'iron'}
    await build(k)
    if (process.env.TRI_DEBUG) console.log(JSON.stringify(await tagTris(s, k)))
    await k.paintAll()
    await deliver(s, 'watch-tower')
    await finish(s)
    console.log('tris', JSON.stringify(await tris(s)))
}
