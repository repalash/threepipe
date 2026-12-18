/**
 * castle: the faction's late-game stronghold on 6 x 6 tiles (12 x 12 m). A curtain wall ring (1.2 m thick, walk at
 * 4 m) between four round corner towers with conical tile roofs; a gatehouse on the front (+z) with two corbelled
 * bartizans, a raised portcullis and plank gate leaves; a square keep behind a paved courtyard, crenellated on corbels,
 * with four corner turrets roofed in the team colour (the castle's team read from the RTS camera), arched windows, a door up a stair, a big team banner and a team flag. Story props: a
 * well, a weapon rack and stacked barrels and crates. Moving parts: `castle-gate-leaf-l` and `-r`, pivots on the hinge
 * lines (x = -1.05 and 1.05, z = 5.05), swinging inwards (-z).
 */
import {deliver, finish} from '../lib.mjs'
import {Kit, battlement, banner, flag, barrel, crate, group, rng, tris, tagTris} from './fort.mjs'

const C = {line: 5.0, half: 0.6, foot: 0.8, walk: 4.0, ct: 4.75, keep: {x0: -2.6, x1: 2.6, z0: -3.4, z1: 1.2, top: 9.4}}
// six materials: stone, stone-dark, roof-tile, timber, iron, team
export const REMAP = {'gold': 'iron', 'timber-light': 'timber', 'team-dark': 'team', fire: 'team', dirt: 'stone-dark'}

/** A straight curtain run along x from x0 to x1, outer face +z, centred on z = 0 (then turned and moved into place). */
async function curtain(k, x0, x1) {
    const h = C.half, f = C.foot, w = C.walk
    await k.prismX(null, 'stone-dark', [[-f, 0], [f, 0], [f, 0.3], [h, 0.9], [-h, 0.9], [-f, 0.3]], x0, x1)
    await k.box(null, 'stone', [x0, 0.9, -h], [x1, w, h])
    const n = Math.max(1, Math.round((x1 - x0) / 1.0)), at = [...Array(n).keys()].map(i => x0 + (x1 - x0) * (i + 0.5) / n)
    await battlement(k, x0, x1, {walk: w, zin: h - 0.4, zout: h + 0.15, body: h, keepEnds: 'x', at})
    const r = rng(Math.round(Math.abs(x0) * 100 + x1 * 10 + 7))
    for (let i = 0; i < Math.round((x1 - x0) * 0.9); i++) { // proud stones on the outer face
        const wd = 0.3 + r() * 0.25, x = x0 + 0.3 + r() * (x1 - x0 - 0.6 - wd), y = 1.2 + r() * 1.9
        await k.box(null, r() < 0.5 ? 'stone-dark' : 'stone', [x, y, h - 0.02], [x + wd, y + 0.2 + r() * 0.1, h + 0.05])
    }
}

/** A round tower centred at (cx, cz): plinth, shaft with slits, corbelled crown with merlons, a conical roof on a drum. */
async function roundTower(k, cx, cz, {r = 1.12, rp = 1.25, rc = 1.27, top = 6.6, seg = 12, mer = 7, roofH = 2.6, slits = []} = {}) {
    await k.lathe(null, 'stone-dark', {axis: 'y', segments: seg, center: [cx, 0, cz], profile: [[0, 0], [rp, 0], [rp, 0.3], [r + 0.02, 1.0], [0, 1.0]]})
    const body = await k.cyl(null, 'stone', [cx, 0.9, cz], r, top - 0.9, {seg})
    if (slits.length) {
        const cut = []
        for (const [ang, y] of slits) {
            const g = await group(k, async() => {
                await k.box(null, null, [cx - 0.06, y - 0.42, cz + r - 0.25], [cx + 0.06, y + 0.42, cz + r + 0.2])
                await k.box(null, null, [cx - 0.19, y + 0.05, cz + r - 0.25], [cx + 0.19, y + 0.17, cz + r + 0.2])
            })
            await k.rotY(g, ang, [cx, 0, cz]); cut.push(...g)
        }
        await k.cut(body, cut); k.forget(cut)
    }
    await k.lathe(null, 'stone-dark', {axis: 'y', segments: seg, center: [cx, 0, cz], profile: [[r - 0.05, top - 0.45], [rc, top - 0.12], [rc, top], [r - 0.05, top]], closed: true})
    await k.lathe(null, 'stone', {axis: 'y', segments: seg, center: [cx, 0, cz], profile: [[rc - 0.38, top], [rc, top], [rc, top + 0.75], [rc - 0.38, top + 0.75]], closed: true})
    const m = await k.box(null, 'stone', [cx - 0.24, top + 0.75, cz + rc - 0.37], [cx + 0.24, top + 1.3, cz + rc - 0.01], {bevel: 0.05, top: true})
    await k.run({op: 'applyTransform', object: m}) // the radial array turns about the object origin
    await k.run({op: 'array', object: m, count: mer, angle: Math.PI * 2, axis: 'y', pivot: [cx, 0, cz], merge: false})
    await k.cyl(null, 'stone', [cx, top, cz], rc - 0.42, 1.55, {seg: 8}) // the roof stands on a drum inside the merlons
    await k.cyl(null, 'roof-tile', [cx, top + 1.55, cz], rc + 0.25, 0.2, {seg: 8, bevel: 0.03})
    await k.cyl(null, 'roof-tile', [cx, top + 1.75, cz], rc + 0.12, roofH, {seg: 8, rTop: 0.04})
    await flag(k, cx, top + 1.75 + roofH - 0.3, cz, {h: 1.3, fw: 0.85, fh: 0.5})
}

/** A small corbelled turret (bartizan) standing at (cx, y, cz): corbel cone, shaft, cone roof. */
async function bartizan(k, cx, y, cz, {r = 0.5, h = 1.7, roofH = 1.4, seg = 8, roof = 'roof-tile'} = {}) {
    await k.cyl(null, 'stone-dark', [cx, y - 0.8, cz], 0.12, 0.8, {seg, rTop: r})
    await k.cyl(null, 'stone', [cx, y, cz], r, h, {seg})
    await k.cyl(null, roof, [cx, y + h, cz], r + 0.2, roofH, {seg, rTop: 0.03})
}

/** An arched opening cutter pair (box + half cylinder) through a face: `ax` 'x' or 'z', u along the face. */
async function arched(k, ax, face, s, u, y, w, h, depth = 0.22) {
    const a = Math.min(face - s * depth, face + s * 0.2), b = Math.max(face - s * depth, face + s * 0.2)
    if (ax === 'z') return [await k.box(null, null, [u - w / 2, y, a], [u + w / 2, y + h, b]), await k.cyl(null, null, [u, y + h, a], w / 2, b - a, {axis: 'z', seg: 8})]
    return [await k.box(null, null, [a, y, u - w / 2], [b, y + h, u + w / 2]), await k.cyl(null, null, [a, y + h, u], w / 2, b - a, {axis: 'x', seg: 8})]
}

async function gatehouse(k) {
    const z0 = C.line - 1.0, z1 = C.line + 0.85, x = 1.9, top = 6.0
    const block = await k.box(null, 'stone', [-x, 0, z0], [x, top, z1], {bevel: 0.04})
    const cut = await arched(k, 'z', z1, 1, 0, -0.1, 2.2, 2.5, 2.2)
    for (const sx of [-1, 1]) {
        cut.push(await k.box(null, null, [sx * 1.5 - 0.06, 3.6, z1 - 0.25], [sx * 1.5 + 0.06, 4.5, z1 + 0.1]))
        cut.push(await k.box(null, null, [sx * 1.5 - 0.19, 4.05, z1 - 0.25], [sx * 1.5 + 0.19, 4.17, z1 + 0.1]))
    }
    await k.cut(block, cut); k.forget(cut)
    await k.lathe(null, 'stone-dark', {axis: 'z', segments: 7, angle: Math.PI, center: [0, 2.4, 0], profile: [[1.1, z1 - 0.02], [1.42, z1 - 0.02], [1.42, z1 + 0.08], [1.1, z1 + 0.08]]})
    await k.box(null, 'stone-dark', [-x - 0.1, 0, z0 - 0.1], [x + 0.1, 0.3, z1 + 0.15], {bevel: 0.03, top: true})
    await battlement(k, -x, x, {walk: top, zin: z1 - 0.4, zout: z1 + 0.15, body: z1, keepEnds: '', at: [-1.35, -0.45, 0.45, 1.35]})
    await k.box(null, 'stone', [-x, top, z0], [x, top + 0.55, z0 + 0.35], {bevel: 0.04, top: true})
    for (const sx of [-1, 1]) await bartizan(k, sx * (x - 0.05), top + 0.4, z1 + 0.05, {r: 0.5, h: 1.6, roofH: 1.5})
    for (let i = -2; i <= 2; i++) { // raised portcullis teeth under the arch
        await k.box(null, 'iron', [i * 0.38 - 0.04, 2.95, z1 - 0.55], [i * 0.38 + 0.04, 3.7, z1 - 0.47])
        await k.cyl(null, 'iron', [i * 0.38, 2.75, z1 - 0.51], 0, 0.2, {seg: 4, rTop: 0.05})
    }
    await k.box(null, 'iron', [-1.1, 3.1, z1 - 0.57], [1.1, 3.17, z1 - 0.45])
    await banner(k, 0, 5.4, z1 + 0.02, {w: 0.8, h: 1.6, tail: 0.3, trim: null})
}

async function leaf(s, side) {
    const sx = side === 'l' ? -1 : 1, k = new Kit(s, `cl${side}-`); k.remap = REMAP
    const hz = C.line + 0.05, hinge = [sx * 1.05, 0, hz], R = 1.06, sp = 2.4
    const lx = u => -sx * u, top = u => sp + Math.sqrt(Math.max(0, R * R - (1.05 - u) ** 2)) - 0.02
    const pts = [[lx(0), 0.02], [lx(1.03), 0.02]]
    for (let j = 0; j <= 4; j++) { const u = 1.03 - 1.03 * j / 4; pts.push([lx(u), top(u)]) }
    const names = [await k.prismZ(null, 'timber', pts, -0.06, 0.06, {position: hinge})]
    for (const y of [0.5, 1.6, 2.55]) {
        const yt = y + 0.12, umin = yt > sp ? 1.05 - Math.sqrt(R * R - (yt - sp) ** 2) + 0.04 : 0.03
        names.push(await k.box(null, 'iron', [Math.min(lx(umin), lx(1.0)) + hinge[0], y, hz + 0.06], [Math.max(lx(umin), lx(1.0)) + hinge[0], yt, hz + 0.09]))
    }
    await k.paintAll()
    const name = `castle-gate-leaf-${side}`
    await k.run({op: 'join', object: names, name})
    return name
}

async function keep(k) {
    const {x0, x1, z0, z1, top} = C.keep, ins = 0.18
    await k.box(null, 'stone-dark', [x0 - ins, 0, z0 - ins], [x1 + ins, 0.9, z1 + ins], {bevel: 0.04, top: true})
    const body = await k.box(null, 'stone', [x0, 0.9, z0], [x1, top, z1], {bevel: 0.04})
    const cut = []
    for (const u of [-1.4, 1.4]) cut.push(...await arched(k, 'z', z1, 1, u, 6.0, 0.55, 1.0))
    cut.push(...await arched(k, 'z', z1, 1, 0, 6.0, 0.7, 1.3))
    for (const u of [-2.0, -0.4]) cut.push(...await arched(k, 'x', x1, 1, u, 3.2, 0.55, 1.0))
    cut.push(...await arched(k, 'x', x1, 1, -1.2, 6.3, 0.55, 1.0))
    for (const u of [-1.0, 1.0]) cut.push(...await arched(k, 'z', z0, -1, u, 6.0, 0.55, 1.0))
    cut.push(...await arched(k, 'z', z1, 1, 0, 0.9, 1.2, 1.7, 0.25)) // the door
    await k.cut(body, cut); k.forget(cut)
    await k.box(null, 'timber', [-0.65, 0.9, z1 - 0.2], [0.65, 3.25, z1 - 0.14])
    for (const y of [1.5, 2.5]) await k.box(null, 'iron', [-0.6, y, z1 - 0.15], [0.6, y + 0.1, z1 - 0.1])
    for (let i = 0; i < 3; i++) await k.box(null, 'stone-dark', [-0.9, 0, z1 + 0.18 + i * 0.35 - 0.001], [0.9, 0.9 - i * 0.3, z1 + 0.18 + (i + 1) * 0.35], {bevel: 0.02, top: true}) // stair
    // crown: string course, breastwork ring on corbels, merlons, corner turrets
    const o = 0.18, X0 = x0 - o, X1 = x1 + o, Z0 = z0 - o, Z1 = z1 + o, t = 0.42, ph = 0.85, mh = 0.6
    await k.box(null, 'stone-dark', [x0 - 0.06, 4.6, z0 - 0.06], [x1 + 0.06, 4.82, z1 + 0.06])
    for (const [a, b] of [[[X0, top, Z1 - t], [X1, top + ph, Z1]], [[X0, top, Z0], [X1, top + ph, Z0 + t]], [[X0, top, Z0 + t], [X0 + t, top + ph, Z1 - t]], [[X1 - t, top, Z0 + t], [X1, top + ph, Z1 - t]]]) {
        await k.box(null, 'stone', a, b, {bevel: 0.05, top: true})
    }
    const along = (a, b, n) => [...Array(n).keys()].map(i => a + (b - a) * (i + 0.5) / n)
    for (const x of along(X0 + 0.9, X1 - 0.9, 4)) for (const z of [Z1 - t / 2, Z0 + t / 2]) await k.box(null, 'stone', [x - 0.3, top + ph, z - t / 2], [x + 0.3, top + ph + mh, z + t / 2], {bevel: 0.05, top: true})
    for (const z of along(Z0 + 0.9, Z1 - 0.9, 3)) for (const x of [X0 + t / 2, X1 - t / 2]) await k.box(null, 'stone', [x - t / 2, top + ph, z - 0.3], [x + t / 2, top + ph + mh, z + 0.3], {bevel: 0.05, top: true})
    const corbel = (b, out) => [[b - Math.sign(out) * 0.01, top - 0.5], [b - Math.sign(out) * 0.01, top], [out, top], [out, top - 0.22]]
    for (const x of along(X0 + 0.6, X1 - 0.6, 5)) for (const [b, out] of [[z1, Z1], [z0, Z0]]) await k.prismX(null, 'stone-dark', corbel(b, out), x - 0.16, x + 0.16)
    for (const z of along(Z0 + 0.6, Z1 - 0.6, 4)) for (const [b, out] of [[x1, X1], [x0, X0]]) await k.prismZ(null, 'stone-dark', corbel(b, out), z - 0.16, z + 0.16)
    for (const [cx, cz] of [[X0, Z0], [X1, Z0], [X1, Z1], [X0, Z1]]) await bartizan(k, cx, top - 0.2, cz, {r: 0.62, h: 2.2, roofH: 2.0, roof: 'team'})
    // a roofed stair hut on the roof lifts the keep's middle; the great banner and the flag
    await k.box(null, 'stone', [-0.9, top, -1.9], [0.9, top + 1.6, -0.3], {bevel: 0.04})
    await k.cyl(null, 'team', [0, top + 1.6, -1.1], 1.6, 1.6, {seg: 4, rot: Math.PI / 4, rTop: 0.04})
    await flag(k, 0, top + 3.1, -1.1, {h: 2.4, fw: 1.6, fh: 0.95})
    await banner(k, 0, 5.5, z1 + 0.01, {w: 1.4, h: 3.2, tail: 0.5, trim: null})
}

async function props(k) {
    const wx = 2.6, wz = 3.1 // well: stone ring, two posts, a little roof, a bucket
    await k.lathe(null, 'stone', {axis: 'y', segments: 10, center: [wx, 0, wz], profile: [[0.45, 0], [0.7, 0], [0.7, 0.75], [0.45, 0.75]], closed: true})
    await k.cyl(null, 'stone-dark', [wx, 0.04, wz], 0.46, 0.55, {seg: 10})
    for (const sx of [-1, 1]) await k.box(null, 'timber', [wx + sx * 0.62 - 0.06, 0.75, wz - 0.06], [wx + sx * 0.62 + 0.06, 2.0, wz + 0.06])
    await k.cyl(null, 'timber', [wx - 0.7, 1.75, wz], 0.06, 1.4, {axis: 'x', seg: 6})
    await k.prismX(null, 'roof-tile', [[wz - 0.6, 1.95], [wz + 0.6, 1.95], [wz, 2.45]], wx - 0.85, wx + 0.85)
    await k.cyl(null, 'timber', [wx, 1.0, wz], 0.14, 0.24, {seg: 6})
    const rx = -3.85 // weapon rack against the left curtain
    for (const z of [1.3, 2.9]) await k.box(null, 'timber', [rx - 0.05, 0, z - 0.05], [rx + 0.05, 1.3, z + 0.05])
    await k.box(null, 'timber', [rx - 0.06, 1.05, 1.25], [rx + 0.06, 1.17, 2.95])
    for (let i = 0; i < 4; i++) {
        const z = 1.55 + i * 0.36
        await k.beam(null, 'timber', [rx + 0.12, 0, z], [rx - 0.05, 1.9, z + 0.04], 0.03, {seg: 4})
        await k.cyl(null, 'iron', [rx - 0.05, 1.9, z + 0.04], 0.05, 0.25, {seg: 4, rTop: 0})
    }
    await barrel(k, 3.65, 0, -1.2); await barrel(k, 3.65, 0, -0.55); await barrel(k, 3.65, 0.8, -0.88, {h: 0.75})
    await crate(k, 3.5, 0, 0.35, 0.65, {rot: 0.2}); await crate(k, 3.45, 0.65, 0.3, 0.5, {rot: -0.25})
}

export async function build(s, k) {
    k.tag = 'courtyard'
    await k.box(null, 'stone-dark', [-4.4, 0, -4.4], [4.4, 0.06, 4.4])
    k.tag = 'curtain'
    const side = async(angle, runs) => {
        const g = await group(k, async() => { for (const [a, b] of runs) await curtain(k, a, b) })
        if (angle) await k.rotY(g, angle)
        await k.move(g, [Math.round(Math.sin(angle) * C.line * 1e6) / 1e6, 0, Math.round(Math.cos(angle) * C.line * 1e6) / 1e6])
    }
    await side(0, [[-3.8, -1.8], [1.8, 3.8]])
    await side(Math.PI / 2, [[-3.8, 3.8]]); await side(Math.PI, [[-3.8, 3.8]]); await side(-Math.PI / 2, [[-3.8, 3.8]])
    k.tag = 'towers'
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const out = Math.atan2(sx, sz)
        await roundTower(k, sx * C.ct, sz * C.ct, {slits: [[out, 2.5], [out + 0.9, 4.8], [out - 0.9, 4.8]]})
    }
    k.tag = 'gatehouse'; await gatehouse(k)
    k.tag = 'keep'; await keep(k)
    k.tag = 'props'; await props(k)
    await k.paintAll()
    return [await leaf(s, 'l'), await leaf(s, 'r')]
}

export default async s => {
    const k = new Kit(s, 'cs-')
    k.remap = REMAP
    const keepNames = await build(s, k)
    if (process.env.TRI_DEBUG) console.log(JSON.stringify(await tagTris(s, k)))
    await deliver(s, 'castle', {keep: keepNames})
    await finish(s)
    console.log('tris', JSON.stringify(await tris(s)))
}
