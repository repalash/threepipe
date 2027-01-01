// market: a paved square with three stalls under striped awnings (team and linen), tables of produce, crates, sacks and
// barrels, and a market pole with two team banners in the middle. 4x4 tiles (8 x 8 m), front +z.
import {kit} from './kit.mjs'

export default async s => {
    const k = kit(s)
    let seed = 5
    const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280 }
    const PV = 0.18 // paving height

    // ---- the paving: a stone slab with a kerb of bigger stones and a few raised flags
    await k.box('stone', [7.9, PV, 7.9], [0, 0, 0], {bevel: 0.06})
    for (const [x, z, w, d] of [[-1.2, 0.9, 0.9, 0.7], [1.0, 1.9, 0.8, 0.8], [0.4, -0.3, 0.7, 0.9], [-2.6, 2.8, 0.8, 0.7], [2.9, -0.2, 0.7, 0.8], [-0.4, 3.2, 0.9, 0.6]])
        await k.box('stone', [w, 0.05, d], [x, PV, z], {bevel: 0.02})

    // ---- a stall: built at the origin facing +z, painted, joined and moved into place
    let stalls = 0
    const stall = async(at, rotY, {w = 2.6, d = 1.6, goods = 'foliage'} = {}) => {
        const name = `stall-${++stalls}`
        const H0 = 2.35, H1 = 2.85 // awning front and back heights
        // posts: taller at the back
        for (const sx of [-1, 1]) {
            await k.box('timber', [0.16, H0 - PV + 0.05, 0.16], [sx * w / 2, PV, d / 2], {bevel: 0.025})
            await k.box('timber', [0.16, H1 - PV, 0.16], [sx * w / 2, PV, -d / 2], {bevel: 0.025})
        }
        // the counter: a plank top on a boarded front
        await k.box('timber-light', [w - 0.1, 0.12, 0.8], [0, PV + 0.85, d / 2 - 0.4], {bevel: 0.025})
        await k.box('timber', [w - 0.2, 0.75, 0.1], [0, PV + 0.1, d / 2 - 0.08], {bevel: 0.02})
        for (const sx of [-1, 1]) await k.box('timber', [0.1, 0.85, 0.7], [sx * (w / 2 - 0.15), PV, d / 2 - 0.4], {bevel: 0})
        // the awning: stripes down the slope, alternating team and linen, and a scalloped valance
        const n = 6, sw = (w + 0.3) / n
        for (let i = 0; i < n; i++) {
            const x0 = -(w + 0.3) / 2 + i * sw
            const m = i % 2 ? 'cloth' : 'team'
            await k.beam(m, [x0 + sw / 2, H0 - 0.02, d / 2 + 0.5], [x0 + sw / 2, H1 + 0.08, -d / 2 - 0.1], sw + 0.005, {h: 0.06, bevel: 0})
            await k.prism(m, 'z', [[x0, H0 - 0.04], [x0 + sw, H0 - 0.04], [x0 + sw, H0 - 0.25], [x0 + sw / 2, H0 - 0.38], [x0, H0 - 0.25]], d / 2 + 0.47, d / 2 + 0.53, {bevel: 0})
        }
        await k.beam('timber', [-w / 2 - 0.1, H0 - 0.08, d / 2], [w / 2 + 0.1, H0 - 0.08, d / 2], 0.12, {bevel: 0})
        await k.beam('timber', [-w / 2 - 0.1, H1 - 0.08, -d / 2], [w / 2 + 0.1, H1 - 0.08, -d / 2], 0.12, {bevel: 0})
        // goods on the counter: heaps in shallow trays
        for (let i = 0; i < 3; i++) {
            const x = -w / 2 + 0.5 + i * (w - 1.0) / 2
            await k.box('timber-light', [0.62, 0.1, 0.5], [x, PV + 0.97, d / 2 - 0.4], {bevel: 0.015})
            const gm = i === 1 ? 'cloth' : goods
            for (const [dx, dz] of [[-0.14, -0.08], [0.14, -0.08], [0, 0.12]])
                await k.lump(gm, [0.14, 0.11, 0.14], [x + dx, PV + 1.12, d / 2 - 0.4 + dz], {rot: [rnd(), rnd() * 3, 0]})
        }
        await k.paintNow()
        const parts = (await k.run({op: 'inspect'})).data.names.filter(nm => !nm.startsWith('stall-') && !placed.has(nm))
        await k.run({op: 'join', object: parts})
        await k.run({op: 'rename', object: parts[0], name})
        await k.run({op: 'transform', object: name, rotate: [0, rotY, 0], pivot: [0, 0, 0]}) // the stall is built about the world origin
        await k.run({op: 'transform', object: name, move: at})
        placed.add(name)
    }
    const placed = new Set((await k.run({op: 'inspect'})).data.names)
    await stall([-2.15, 0, -2.4], 0, {goods: 'foliage'})
    await stall([2.15, 0, -2.4], 0, {goods: 'timber-light', w: 2.4})
    await stall([2.7, 0, 1.55], -Math.PI / 2, {goods: 'foliage', w: 2.2, d: 1.4})
    await stall([-2.75, 0, 1.75], Math.PI / 2, {goods: 'timber-light', w: 2.0, d: 1.3})

    // ---- the market pole: a stone foot, a tall pole, a cross arm with two team banners
    const PX = -0.6, PZ = 0.4
    await k.lathe('stone', [[0, 0], [0.55, 0], [0.55, 0.25], [0.4, 0.3], [0.32, 0.55], [0, 0.55]], [PX, PV, PZ], {seg: 8})
    await k.cyl('timber', 0.11, 4.6, [PX, PV + 0.5, PZ], {seg: 8})
    await k.beam('timber', [PX - 0.95, PV + 4.2, PZ], [PX + 0.95, PV + 4.2, PZ], 0.12, {bevel: 0})
    for (const sg of [-1, 1]) await k.banner('team', {at: [PX + sg * 0.55, PV + 4.14, PZ], w: 0.62, h: 1.5, bar: null, t: 0.05, trim: 'cloth'})
    await k.lathe('timber-light', [[0, 0], [0.16, 0], [0.16, 0.08], [0, 0.32]], [PX, PV + 5.08, PZ], {seg: 6})

    // ---- props: crates of produce, sacks and barrels round the stalls
    const crateOf = async(at, rotY, goods) => {
        await k.crate(at, {s: 0.6, mat: 'timber-light', frame: 'timber', rotY})
        for (const [dx, dz] of [[-0.13, -0.12], [0.13, 0.1], [0.12, -0.13], [-0.1, 0.13]])
            await k.lump(goods, [0.13, 0.1, 0.13], [at[0] + dx, at[1] + 0.62, at[2] + dz], {rot: [rnd(), rnd() * 3, 0]})
    }
    await crateOf([-3.1, PV, -0.75], 0.2, 'foliage')
    await crateOf([-2.45, PV, -0.65], -0.3, 'cloth')
    await k.crate([-3.05, PV + 0.6, -0.75], {s: 0.5, mat: 'timber-light', frame: 'timber', rotY: 0.5})
    await crateOf([1.85, PV, 3.1], 0.1, 'foliage')
    await k.barrel([0.75, PV, -1.05], {r: 0.32, h: 0.85, wood: 'timber-light', hoop: 'timber', seg: 9})
    await k.barrel([3.3, PV, -0.5], {r: 0.3, h: 0.8, wood: 'timber-light', hoop: 'timber', seg: 9})
    for (const [x, z, r, t] of [[-0.9, 3.0, 0.3, 0], [-1.4, 3.3, 0.8, 0], [-1.3, 2.75, 1.6, 0.2], [3.15, 2.95, 0.4, 0]])
        await k.sack('cloth', [x, PV, z], {r: 0.26, h: 0.6, rotY: r, tilt: t})
    await k.box('timber', [1.4, 0.12, 0.5], [0.6, PV + 0.45, 3.3], {bevel: 0.02}) // a bench
    for (const sx of [-0.55, 0.55]) await k.box('timber', [0.12, 0.45, 0.4], [0.6 + sx, PV, 3.3], {bevel: 0})

    await k.done('market')
}
