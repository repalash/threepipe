/**
 * transport-ship: a broad merchant cog. Deep round hull with straight raked stem and sternpost, a planked deck with
 * cargo (crates, barrels, sacks), a castle on the stern with team shields and merlons, a fighting top on the mast and
 * one big striped team square sail. Waterline y = 0, bow +z.
 * Moving part: `transport-ship-sail` (yard and sail, pivot on the mast at the yard: braces about y).
 */
import {kit, add, lerp} from './h.mjs'

const L = 13, Z0 = -6.3, N = 13
const OUTER = [[2.3, 0], [2.26, 0.8], [2.02, 1.7], [1.4, 2.35], [0, 2.6], [-1.4, 2.35], [-2.02, 1.7], [-2.26, 0.8], [-2.3, 0]]
const INNER = [[-2.12, 0], [-2.08, 0.8], [-1.86, 1.6], [-1.3, 2.2], [0, 2.44], [1.3, 2.2], [1.86, 1.6], [2.08, 0.8], [2.12, 0]]
const DECK = 0.75 // deck below the sheer, in profile units
const MZ = 0.9, MT = 12.2, YARD_Y = 10.4

export default async s => {
    const k = kit(s)
    const st = Array.from({length: N}, (_, i) => {
        const t = i / (N - 1), e = 2 * t - 1
        return [Z0 + L * t, 1.6 + 0.55 * e * e + (e < 0 ? 0.35 * e * e : 0), 0.14 + 0.86 * Math.pow(Math.sin(Math.PI * t), 0.42)]
    })
    const H = await k.hull('hull', 'timber', [...OUTER, ...INNER], st)
    const zs = st.map(q => q[0]), mid = zs.slice(1, -1)
    // keel, stem and sternpost; wales; the team top strake
    await k.rope('keel', 'timber', [add(H.at(Z0, 0, -0.4), [0, 0.1, -0.35]), H.at(Z0 + 0.2, 0, 2.3), ...mid.map(z => H.at(z, 0, 2.6)), H.at(Z0 + L - 0.2, 0, 2.2), add(H.at(Z0 + L, 0, -0.5), [0, 0.2, 0.5])], 0.14, {steps: 6})
    for (const sx of [1, -1]) {
        await k.rope('top-strake', 'team', mid.map(z => H.at(z, sx * 2.33, 0.1)), 0.11, {steps: 6})
        await k.rope('wale', 'timber-light', mid.map(z => H.at(z, sx * 2.3, 0.75)), 0.09, {steps: 4})
        await k.rope('wale', 'timber-light', mid.map(z => H.at(z, sx * 2.12, 1.55)), 0.08, {steps: 4})
    }
    // deck in pieces between the stations, following the hull
    for (let i = 1; i < N - 2; i++) {
        await k.hexa('deck', 'timber-light', (sx, sy, sz) => {
            const z = zs[sz < 0 ? i : i + 1], p = H.at(z, sx * 2.08, DECK)
            return [p[0], p[1] - (sy < 0 ? 0.12 : 0), z]
        })
    }
    const deckY = z => H.at(z, 0, DECK)[1]

    // stern castle: a raised box on the stern with merlons and team shields, a ladder down to the deck
    const C0 = -5.1, C1 = -2.7, CH = 1.15
    await k.hexa('castle', 'timber-light', (sx, sy, sz) => {
        const z = sz < 0 ? C0 : C1, p = H.at(z, sx * 2.25, 0)
        return [p[0], sy < 0 ? deckY(z) : H.at(C1, 0, 0)[1] + CH, z]
    }, {bevel: 0.04})
    for (const sx of [1, -1]) for (const t of [0.12, 0.38, 0.62, 0.88]) {
        const z = C0 + (C1 - C0) * t, p = H.at(z, sx * 2.25, 0), top = H.at(C1, 0, 0)[1] + CH
        await k.box('merlon', 'timber', [0.2, 0.42, 0.36], [p[0] - sx * 0.08, top + 0.2, z], {bevel: 0.03})
        if (t > 0.1 && t < 0.9) {
            await k.lathe('shield', 'team', [[0, -0.03], [0.34, -0.03], [0.38, 0.01], [0.34, 0.05], [0, 0.05]], [p[0] + sx * 0.02, top - 0.45, z], {dir: [sx, 0, 0], seg: 12})
            await k.lathe('boss', 'iron', [[0, 0], [0.09, 0], [0.06, 0.05], [0, 0.06]], [p[0] + sx * 0.06, top - 0.45, z], {dir: [sx, 0, 0], seg: 8})
        }
    }
    for (const x of [-1.2, 0, 1.2]) await k.box('merlon', 'timber', [0.36, 0.42, 0.2], [x, H.at(C1, 0, 0)[1] + CH + 0.2, C1 - 0.08], {bevel: 0.03})
    for (const x of [-0.6, 0.6]) await k.box('merlon', 'timber', [0.36, 0.42, 0.2], [x, H.at(C1, 0, 0)[1] + CH + 0.2, C0 + 0.1], {bevel: 0.03})
    await k.box('castle-rail', 'timber', [4.2, 0.14, 0.16], [0, H.at(C1, 0, 0)[1] + CH - 0.02, C1 + 0.02], {bevel: 0.03})
    for (const x of [0.5, 1.0]) await k.beam('ladder', 'timber', [x, deckY(C1 + 1.0), C1 + 1.0], [x, H.at(C1, 0, 0)[1] + CH, C1 + 0.1], [0.08, 0.1], {bevel: 0})
    // rudder on the sternpost, a bowsprit
    // the rudder hangs on the sternpost (the keel sweep's first two points), blade aft of the post
    const T = add(H.at(Z0, 0, -0.4), [0, 0.1, -0.35]), B = H.at(Z0 + 0.2, 0, 2.3)
    // aft: the post's perpendicular in the y-z plane with -z (the post rises aft, so (0, vz, -vy) points aft)
    const dl = Math.hypot(T[1] - B[1], T[2] - B[2]), aft = [0, (T[2] - B[2]) / dl, -(T[1] - B[1]) / dl]
    const ra = add(lerp(T, B, 0.25), aft.map(v => v * 0.42)), rb = add(lerp(T, B, 1.0), aft.map(v => v * 0.42))
    await k.beam('rudder', 'timber', ra, rb, [0.18, 0.62], {bevel: 0.04})
    for (const t of [0.35, 0.7]) await k.beam('pintle', 'iron', add(lerp(T, B, t), aft.map(v => v * 0.05)), add(lerp(T, B, t), aft.map(v => v * 0.3)), [0.22, 0.08], {bevel: 0.015})
    await k.cyl('tiller', 'timber', add(H.at(Z0, 0, -0.1), [0, 0.15, -0.5]), add(H.at(Z0 + 1.6, 0, -0.1), [0, 0.35, 0]), 0.06, {seg: 6})
    await k.cyl('bowsprit', 'timber', H.at(Z0 + L - 1.6, 0, 0.3), add(H.at(Z0 + L, 0, -0.5), [0, 1.0, 1.6]), 0.12, {r2: 0.08, seg: 8})

    // mast with a fighting top, stays and shrouds
    await k.cyl('mast', 'timber', [0, deckY(MZ) - 0.2, MZ], [0, MT, MZ], 0.2, {r2: 0.14, seg: 10})
    await k.lathe('top', 'timber-light', [[0.18, 0], [0.62, 0], [0.7, 0.55], [0.6, 0.55], [0.55, 0.12], [0.18, 0.12]], [0, MT - 1.2, MZ], {seg: 12, closed: true})
    await k.flag('pennant', 'team', [0.12, MT + 0.75, MZ], {w: 1.3, h: 0.55, notch: 0.3})
    await k.cyl('pennant-pole', 'timber', [0, MT, MZ], [0, MT + 0.8, MZ], 0.06, {seg: 6})
    await k.rope('stay', 'rope', [[0, MT - 1.3, MZ + 0.15], add(H.at(Z0 + L, 0, -0.5), [0, 0.95, 1.5])], 0.04)
    await k.rope('stay', 'rope', [[0, MT - 1.3, MZ - 0.15], [0, H.at(C1, 0, 0)[1] + CH, C0 + 0.4]], 0.04)
    for (const sx of [1, -1]) for (const dz of [-1.4, -0.7, 0]) await k.rope('shroud', 'rope', [[sx * 0.15, MT - 1.3, MZ], H.at(MZ + dz - 0.6, sx * 2.3, 0)], 0.035)

    // cargo on the deck: a stack of crates, barrels, sacks
    const crate = async (x, y, z, sz = 0.8, a = 0) => {
        await k.box('crate', 'timber', [sz, sz, sz], [x, y + sz / 2, z], {rot: [0, a, 0], bevel: 0.04})
        await k.box('crate-band', 'timber-light', [sz + 0.04, 0.12, sz + 0.04], [x, y + sz * 0.5, z], {rot: [0, a, 0], bevel: 0.02})
    }
    const barrel = async (at, h = 1.0, r = 0.38) => {
        await k.lathe('barrel', 'timber-light', [[0, 0], [r * 0.82, 0], [r, h / 2], [r * 0.82, h], [0, h]], at, {seg: 10})
        for (const t of [0.2, 0.8]) await k.lathe('hoop', 'iron', [[r * 0.9, h * t - 0.05], [r * 0.96 + 0.025, h * t], [r * 0.9, h * t + 0.05]], at, {seg: 10, closed: true})
    }
    const dY = deckY(-1.2)
    await crate(0.9, dY, -1.3); await crate(-0.1, dY, -1.5, 0.85, 0.2); await crate(0.6, dY + 0.8, -1.4, 0.7, -0.25)
    await barrel([-1.2, deckY(-0.8), -0.8]); await barrel([-1.2, deckY(-1.7), -1.75]); await barrel([1.25, deckY(2.4), 2.5])
    for (const [x, z, a] of [[0.4, 2.6, 0.3], [-0.7, 2.9, -0.4], [-0.1, 3.4, 1.2]]) {
        await k.lathe('sack', 'cloth', [[0, 0], [0.3, 0.01], [0.4, 0.2], [0.37, 0.55], [0.17, 0.72], [0.12, 0.8], [0.17, 0.88], [0, 0.9]], [x, deckY(z) + 0.36, z], {dir: [Math.sin(a), 0, Math.cos(a)], seg: 7})
    }

    // the sail and its yard: a billowed striped team sail
    const sail = []
    sail.push(await k.cyl('yard', 'timber', [-3.6, YARD_Y, MZ + 0.3], [3.6, YARD_Y, MZ + 0.3], 0.13, {r2: 0.13, seg: 8}))
    const SW = 6.6, SH = 5.6, bil = 0.65
    const stripes = [[-SW / 2, -SW / 6, 'team'], [-SW / 6, SW / 6, 'cloth'], [SW / 6, SW / 2, 'team']]
    for (const [x0, x1, mat] of stripes) sail.push(await k.hexa('sail', mat, (sx, sy, sz) => {
        const x = sx < 0 ? x0 : x1, top = sy > 0, edge = Math.abs(x) / (SW / 2)
        const b = (top ? 0.15 : bil) * (1 - 0.55 * edge * edge)
        return [x * (top ? 1 : 0.92), top ? YARD_Y - 0.08 : YARD_Y - SH, MZ + 0.42 + b + (sz < 0 ? 0 : 0.07)]
    }))
    for (const sx of [1, -1]) sail.push(await k.rope('sheet', 'rope', [[sx * SW * 0.46, YARD_Y - SH + 0.05, MZ + 0.5], H.at(MZ - 2.8, sx * 2.2, 0)], 0.035))
    await k.group('transport-ship-sail', [0, YARD_Y, MZ], sail)

    await k.deliver('transport-ship', ['transport-ship-sail'])
}
