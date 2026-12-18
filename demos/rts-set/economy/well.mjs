// well: a round stone well head on a stone apron with water inside, two timber posts carrying a little tile roof and a
// windlass with a crank, the rope down to a bucket resting on the rim, a team pennant on the ridge. 1x1 tile
// (2 x 2 m), front +z.
import {kit} from './kit.mjs'

export default async s => {
    const k = kit(s)
    const R = 0.72, RI = 0.5, H = 0.85

    // apron, the well head (a ring of stone with a lip), the water
    await k.lathe('stone', [[0, 0], [0.98, 0], [0.98, 0.1], [0.9, 0.16], [0, 0.16]], [0, 0, 0], {seg: 10})
    await k.lathe('stone', [[RI, 0.1], [R, 0.1], [R, H - 0.1], [R + 0.08, H - 0.08], [R + 0.08, H + 0.04], [RI - 0.04, H + 0.04], [RI - 0.04, H - 0.06], [RI, H - 0.12]], [0, 0, 0], {seg: 12, closed: true})
    // a band of bigger stones half way up, for a coursed look
    for (let i = 0; i < 8; i++) {
        const a = (i + 0.5) * Math.PI / 4
        await k.box('stone', [0.36, 0.22, 0.16], [Math.sin(a) * (R + 0.02), 0.38, Math.cos(a) * (R + 0.02)], {bevel: 0.03, rot: [0, a, 0]})
    }
    await k.cyl('water', RI + 0.01, 0.1, [0, 0.45, 0], {seg: 12})

    // two posts on the rim, a cross beam, the windlass with a crank
    for (const sx of [-1, 1]) {
        await k.box('timber', [0.16, 2.15, 0.16], [sx * (R - 0.02), 0.15, 0], {bevel: 0.025})
        await k.beam('timber', [sx * (R - 0.02), 1.65, 0.08], [sx * (R - 0.32), 2.2, 0.08], 0.1, {bevel: 0})
    }
    await k.cyl('timber', 0.11, 1.75, [0, 1.48, 0], {seg: 8, axis: 'x', bevel: 0.015})
    await k.cyl('rope', 0.14, 0.5, [0, 1.48, 0], {seg: 8, axis: 'x'})
    await k.beam('timber', [R + 0.13, 1.48, 0], [R + 0.13, 1.2, 0.05], 0.07, {bevel: 0})
    await k.beam('timber', [R + 0.13, 1.2, 0.05], [R + 0.3, 1.2, 0.05], 0.06, {bevel: 0})
    // the rope down to the bucket standing on the rim
    await k.beam('rope', [0.0, 1.36, 0.08], [0.0, H + 0.38, 0.6], 0.045, {bevel: 0})
    const BX = 0, BZ = R - 0.05
    await k.lathe('timber', [[0, 0], [0.15, 0], [0.19, 0.3], [0.16, 0.3], [0.13, 0.04], [0, 0.04]], [BX, H + 0.04, BZ], {seg: 8})
    await k.lathe('rope', [[0.165, 0.05], [0.19, 0.05], [0.2, 0.12], [0.175, 0.12]], [BX, H + 0.04, BZ], {seg: 8, closed: true})
    await k.beam('rope', [BX - 0.17, H + 0.34, BZ], [BX, H + 0.42, BZ], 0.045, {bevel: 0})
    await k.beam('rope', [BX, H + 0.42, BZ], [BX + 0.17, H + 0.34, BZ], 0.045, {bevel: 0})

    // the roof: a small gable of tile, courses, a ridge; a team pennant on a spike at the front end
    const roof = {w: 1.5, d: 1.3, eave: 2.32, ridge: 2.95, over: 0.3, at: [0, 0, 0]}
    await k.box('timber', [1.7, 0.16, 0.16], [0, 2.2, 0], {bevel: 0.02})
    await k.gableRoof('roof-tile', {...roof, t: 0.14, bevel: 0.03})
    await k.roofCourses('roof-tile', {...roof, n: 2, tb: 0.09, bevel: 0.02})
    await k.beam('roof-tile', [-0.98, 2.97, 0], [0.98, 2.97, 0], 0.16, {bevel: 0.03})
    await k.beam('timber', [0.98, 2.85, 0], [0.98, 3.55, 0], 0.05, {bevel: 0})
    await k.banner('team', {at: [0.98, 3.5, 0.24], w: 0.4, h: 0.3, rotY: Math.PI / 2, bar: null, t: 0.04})

    await k.done('well')
}
