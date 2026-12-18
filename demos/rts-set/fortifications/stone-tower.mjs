/**
 * stone-tower: a round stone tower on 2 x 2 tiles (4 x 4 m) that sits in a wall run: runs join at x = -2 and x = 2
 * on the wall's centre line, through walkway doors at the wall's walk height (4.5 m). A battered plinth, a string
 * course, cross slits in three tiers, a machicolated crown of ten merlons on corbels at 8.6 m, and a roofed watch room
 * with a conical tile roof and a team flag; a team banner hangs on the front, a door up a flight of steps on the inner side.
 */
import {deliver, finish} from '../lib.mjs'
import {Kit, W, banner, flag, group, tris, tagTris} from './fort.mjs'

const R = 1.8, RC = 2.0, TOP = 8.6, SEG = 16

export async function build(k) {
    k.tag = 'body'
    await k.lathe(null, 'stone-dark', {axis: 'y', segments: SEG, profile: [[0, 0], [2.0, 0], [2.0, 0.35], [R + 0.03, 1.3], [0, 1.3]]})
    const body = await k.cyl(null, 'stone', [0, 1.2, 0], R, TOP - 1.2, {seg: SEG})
    // slits: three tiers, staggered round the outer half; walkway doors at +-x; a ground door at -z
    const cut = []
    const slit = async(ang, y, h = 0.95) => {
        const g = await group(k, async() => {
            await k.box(null, null, [-0.07, y - h / 2, R - 0.3], [0.07, y + h / 2, R + 0.2])
            await k.box(null, null, [-0.21, y + h * 0.12 - 0.065, R - 0.3], [0.21, y + h * 0.12 + 0.065, R + 0.2])
        })
        await k.rotY(g, ang); cut.push(...g)
    }
    for (const a of [0.45, -0.45]) await slit(a, 2.7)
    for (const a of [0, Math.PI * 0.62, -Math.PI * 0.62]) await slit(a, 6.4)
    for (const a of [Math.PI * 0.4, -Math.PI * 0.4]) await slit(a, 7.7, 0.7)
    for (const sx of [-1, 1]) {
        const xa = sx > 0 ? R - 0.4 : -R - 0.2, xb = sx > 0 ? R + 0.2 : -R + 0.4
        cut.push(await k.box(null, null, [xa, W.walk, -0.7], [xb, W.walk + 1.5, 0.2]))
        cut.push(await k.cyl(null, null, [xa, W.walk + 1.5, -0.25], 0.45, xb - xa, {axis: 'x', seg: 10}))
    }
    cut.push(await k.box(null, null, [-0.55, 1.3, -R - 0.2], [0.55, 2.8, -R + 0.35]))
    cut.push(await k.cyl(null, null, [0, 2.8, -R - 0.2], 0.55, 0.55, {axis: 'z', seg: 10}))
    await k.cut(body, cut); k.forget(cut)
    k.tag = 'spurs'
    // wall spurs from the round face out to the joints at x = +-2, in the wall's section, so a run meets it flush
    for (const sx of [-1, 1]) {
        const [x0, x1] = sx > 0 ? [1.3, 2] : [-2, -1.3]
        await k.prismX(null, 'stone-dark', [[-W.foot, 0], [W.foot, 0], [W.foot, 0.35], [W.half, W.batter], [-W.half, W.batter], [-W.foot, 0.35]], x0, x1)
        await k.box(null, 'stone', [x0, W.batter, -W.half], [x1, W.walk, W.half])
        await k.box(null, 'stone', [x0, W.walk, W.parIn], [x1, W.parTop, W.parOut], {bevel: 0.05, top: true, keepEnds: 'x'})
        await k.prismX(null, 'stone-dark', [[W.half - 0.01, W.walk - 0.55], [W.half - 0.01, W.walk], [W.parOut, W.walk], [W.parOut, W.walk - 0.24]], x0, x1)
        await k.box(null, 'stone-dark', [x0, W.walk, -W.half], [x1, W.walk + 0.22, -W.half + 0.22])
        await k.box(null, 'stone-dark', [x0, 2.5, W.half - 0.02], [x1, 2.68, W.half + 0.07]) // the wall's string course
    }
    k.tag = 'doors'
    for (const sx of [-1, 1]) await k.box(null, 'timber', [sx * (R - 0.36) - 0.03, W.walk, -0.7], [sx * (R - 0.36) + 0.03, W.walk + 1.95, 0.2])
    await k.box(null, 'timber', [-0.6, 1.3, -R + 0.25], [0.6, 3.35, -R + 0.31])
    for (const y of [1.8, 2.8]) await k.box(null, 'iron', [-0.55, y, -R + 0.2], [0.55, y + 0.1, -R + 0.25])
    for (const [i, z] of [-2.0, -1.88, -1.76].entries()) await k.box(null, 'stone-dark', [-0.8, 0, z], [0.8, 0.44 * (i + 1) - 0.02, -R + 0.1], {bevel: 0.02, top: true}) // steep steps up to the door, inside the footprint
    k.tag = 'trim'
    await k.lathe(null, 'stone-dark', {axis: 'y', segments: SEG, profile: [[R - 0.02, 4.25], [R + 0.08, 4.25], [R + 0.08, 4.45], [R - 0.02, 4.45]], closed: true})
    k.tag = 'crown'
    // corbels round the top: one made at +z and arrayed round the axis
    const corb = await k.prismX(null, 'stone-dark', [[R - 0.05, TOP - 0.6], [R - 0.05, TOP], [RC, TOP], [RC, TOP - 0.26]], -0.17, 0.17)
    await k.run({op: 'array', object: corb, count: 10, angle: Math.PI * 2, axis: 'y', pivot: [0, 0, 0], merge: false})
    await k.lathe(null, 'stone', {axis: 'y', segments: SEG, profile: [[1.55, TOP], [RC, TOP], [RC, TOP + 0.9], [1.55, TOP + 0.9]], closed: true})
    const mer = await k.box(null, 'stone', [-0.32, TOP + 0.9, 1.57], [0.32, TOP + 1.55, RC - 0.01], {bevel: 0.06, top: true})
    await k.run({op: 'applyTransform', object: mer}) // the radial array turns about the object origin: put it on the axis
    await k.run({op: 'array', object: mer, count: 10, angle: Math.PI * 2, axis: 'y', pivot: [0, 0, 0], merge: false})
    k.tag = 'watch-room'
    // the roofed watch room in the crown, ringed by a walk behind the merlons
    await k.cyl(null, 'stone', [0, TOP, 0], 1.1, 2.3, {seg: 10})
    await k.cyl(null, 'roof-tile', [0, TOP + 2.3, 0], 1.75, 0.22, {seg: 10, bevel: 0.03})
    const apex = TOP + 2.52 + 2.4
    await k.cyl(null, 'roof-tile', [0, TOP + 2.52, 0], 1.62, 2.4, {seg: 10, rTop: 0.05})
    for (const a of [0.4, Math.PI * 0.4 + 0.9, -1.4]) {
        const g = await group(k, () => k.box(null, 'timber', [-0.22, TOP + 1.05, 1.02], [0.22, TOP + 1.75, 1.14]))
        await k.rotY(g, a)
    }
    k.tag = 'team'
    await banner(k, 0, 4.15, R, {w: 0.85, h: 2.2, tail: 0.38, trim: null})
    await flag(k, 0, apex - 0.3, 0, {h: 1.6, fw: 1.0, fh: 0.6})
}

export default async s => {
    const k = new Kit(s, 'st-')
    k.remap = {gold: 'iron'}
    await build(k)
    if (process.env.TRI_DEBUG) console.log(JSON.stringify(await tagTris(s, k)))
    await k.paintAll()
    await deliver(s, 'stone-tower')
    await finish(s)
    console.log('tris', JSON.stringify(await tris(s)))
}
