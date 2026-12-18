/**
 * war-galley: a long, low oared warship. Iron ram at the waterline, curled stem and stern posts, nine oars a side
 * dipping to the water, rowing benches and a gangway, a raised stern deck with a steering oar, team shields along both
 * rails, one mast with a striped square sail. Waterline y = 0, bow +z.
 * Moving part: `war-galley-sail` (yard and sail, pivot on the mast at the yard: braces about y).
 */
import {kit, add, lerp} from './h.mjs'

const L = 19, Z0 = -9.2, N = 17
const OUTER = [[1.9, 0], [1.86, 0.5], [1.6, 1.1], [0.95, 1.55], [0, 1.7], [-0.95, 1.55], [-1.6, 1.1], [-1.86, 0.5], [-1.9, 0]]
const INNER = [[-1.76, 0], [-1.72, 0.48], [-1.48, 1.02], [-0.88, 1.43], [0, 1.57], [0.88, 1.43], [1.48, 1.02], [1.72, 0.48], [1.76, 0]]
const MZ = 1.2, MT = 9.6, YARD_Y = 8.6, OARS = 9

export default async s => {
    const k = kit(s)
    const st = Array.from({length: N}, (_, i) => {
        const t = i / (N - 1), e = 2 * t - 1
        return [Z0 + L * t, 1.0 + 0.35 * e * e + (e < 0 ? 0.9 * e ** 4 : 0.25 * e ** 4), 0.12 + 0.88 * Math.pow(Math.sin(Math.PI * t), 0.5)]
    })
    const H = await k.hull('hull', 'timber', [...OUTER, ...INNER], st)
    const zs = st.map(q => q[0]), mid = zs.slice(1, -1)
    const sheer = z => H.at(z, 0, 0)[1]

    // keel from the ram up into a curled stem, and up the stern into a tall curled sternpost
    const bowTip = H.at(Z0 + L, 0, 0)
    await k.rope('keel', 'timber', [
        [0, sheer(Z0) + 1.5, Z0 - 0.2], [0, sheer(Z0) + 1.75, Z0 + 0.25], [0, sheer(Z0) + 1.2, Z0 + 0.15], add(H.at(Z0, 0, 0), [0, 0, -0.3]),
        H.at(Z0 + 0.35, 0, 1.4), ...mid.map(z => H.at(z, 0, 1.7)), [0, 0.15, Z0 + L - 0.2],
        add(bowTip, [0, 0.0, 0.25]), add(bowTip, [0, 0.75, 0.15]), add(bowTip, [0, 0.95, -0.25])], 0.12, {steps: 6})
    // the ram: an iron beak at the waterline
    await k.lathe('ram', 'iron', [[0, 0], [0.26, 0], [0.3, 0.12], [0.22, 0.55], [0.1, 1.05], [0, 1.15]], [0, 0.12, Z0 + L - 0.45], {dir: [0, 0, 1], seg: 8})
    await k.lathe('ram-collar', 'iron', [[0.28, -0.08], [0.34, 0], [0.28, 0.08]], [0, 0.12, Z0 + L - 0.45], {dir: [0, 0, 1], seg: 8, closed: true})
    // wales along the sides
    for (const sx of [1, -1]) {
        await k.rope('gunwale', 'timber-light', mid.map(z => H.at(z, sx * 1.93, 0.04)), 0.08, {steps: 4})
        await k.rope('wale', 'timber-light', mid.map(z => H.at(z, sx * 1.86, 0.55)), 0.07, {steps: 4})
    }
    // rowing benches, a gangway down the middle, a raised stern deck with its rail, a small foredeck
    const oz = Array.from({length: OARS}, (_, i) => -5.0 + i * 1.18)
    for (const z of oz) {
        const a = H.at(z + 0.3, 1.7, 0.42), b = H.at(z + 0.3, -1.7, 0.42)
        await k.box('bench', 'timber-light', [a[0] - b[0], 0.08, 0.3], [0, a[1], z + 0.3], {bevel: 0})
    }
    await k.box('gangway', 'timber-light', [0.6, 0.1, 10.8], [0, H.at(0, 0, 0.32)[1], -0.2], {bevel: 0.02})
    const deckPiece = (name, z0, z1, drop) => k.hexa(name, 'timber-light', (sx, sy, sz) => {
        const z = sz < 0 ? z0 : z1, p = H.at(z, sx * 1.74, 0)
        return [p[0], p[1] - drop - (sy < 0 ? 0.12 : 0), z]
    }, {bevel: 0.02})
    await deckPiece('stern-deck', -8.2, -6.9, 0.05)
    await deckPiece('stern-deck', -6.9, -5.7, 0.05)
    await deckPiece('foredeck', 7.6, 8.8, 0.1)
    for (const sx of [1, -1]) await k.beam('stern-rail', 'timber', add(H.at(-8.1, sx * 1.6, 0), [0, 0.55, 0]), add(H.at(-5.8, sx * 1.75, 0), [0, 0.55, 0]), [0.1, 0.1], {bevel: 0})
    for (const sx of [1, -1]) for (const z of [-8.0, -6.9, -5.8]) await k.beam('stern-stanchion', 'timber', H.at(z, sx * 1.68, 0.05), add(H.at(z, sx * 1.68, 0), [0, 0.6, 0]), [0.09, 0.09], {bevel: 0})
    // steering oar on the starboard quarter
    await k.cyl('steer-oar', 'timber', add(H.at(-7.2, 1.85, 0), [0.1, 0.9, 0.35]), [2.25, -0.6, -8.9], 0.08, {seg: 6})
    await k.box('steer-blade', 'timber', [0.12, 1.1, 0.5], [2.32, -0.75, -9.05], {rot: [0.55, 0, 0.18], bevel: 0.03})

    // oars: through the rail, out and down into the water
    for (const sx of [1, -1]) for (const z of oz) {
        const lock = H.at(z, sx * 1.9, 0.12)
        const hand = [sx * 0.6, lock[1] + 0.35, z - 0.15], blade = [sx * 4.3, -0.05, z + 0.25]
        await k.cyl('oar', 'timber-light', hand, blade, 0.05, {seg: 5, chamfer: 0.01})
        await k.beam('oar-blade', 'timber-light', lerp(hand, blade, 0.82), lerp(hand, blade, 1.02), [0.26, 0.06], {bevel: 0})
    }
    // team shields along both rails, between the oars
    for (const sx of [1, -1]) for (const z of [...oz.map(z => z + 0.6), -5.6]) {
        const p = H.at(z, sx * 1.93, 0.05)
        await k.lathe('shield', 'team', [[0, -0.03], [0.4, -0.03], [0.4, 0.04], [0, 0.04]], [p[0] + sx * 0.04, p[1] + 0.16, z], {dir: [sx, 0, 0], seg: 8})
        await k.lathe('boss', 'iron', [[0, 0], [0.1, 0], [0, 0.08]], [p[0] + sx * 0.08, p[1] + 0.16, z], {dir: [sx, 0, 0], seg: 6})
    }

    // mast, stays, a pennant
    await k.cyl('mast', 'timber', H.at(MZ, 0, 1.5), [0, MT, MZ], 0.17, {r2: 0.12, seg: 8})
    await k.cyl('pennant-pole', 'timber', [0, MT, MZ], [0, MT + 0.7, MZ], 0.05, {seg: 6})
    await k.flag('pennant', 'team', [0.1, MT + 0.65, MZ], {w: 1.4, h: 0.5, notch: 0.3})
    await k.rope('stay', 'rope', [[0, MT - 0.3, MZ + 0.12], add(bowTip, [0, 0.9, -0.2])], 0.035)
    await k.rope('stay', 'rope', [[0, MT - 0.3, MZ - 0.12], [0, sheer(Z0) + 1.2, Z0 + 0.3]], 0.035)
    for (const sx of [1, -1]) for (const dz of [-1.0, 0]) await k.rope('shroud', 'rope', [[sx * 0.12, MT - 0.4, MZ], H.at(MZ + dz - 0.4, sx * 1.9, 0)], 0.03)

    // the sail: five vertical stripes, team and cloth, billowed forward
    const sail = []
    sail.push(await k.cyl('yard', 'timber', [-3.9, YARD_Y, MZ + 0.25], [3.9, YARD_Y, MZ + 0.25], 0.11, {seg: 8}))
    const SW = 7.2, SH = 4.6, bil = 0.6, NS = 5
    for (let i = 0; i < NS; i++) {
        const x0 = -SW / 2 + SW * i / NS, x1 = x0 + SW / NS
        sail.push(await k.hexa('sail', i % 2 ? 'cloth' : 'team', (sx, sy, sz) => {
            const x = sx < 0 ? x0 : x1, top = sy > 0, edge = Math.abs(x) / (SW / 2)
            const b = (top ? 0.12 : bil) * (1 - 0.55 * edge * edge)
            return [x * (top ? 1 : 0.94), top ? YARD_Y - 0.08 : YARD_Y - SH, MZ + 0.36 + b + (sz < 0 ? 0 : 0.07)]
        }))
    }
    await k.group('war-galley-sail', [0, YARD_Y, MZ], sail)

    await k.deliver('war-galley', ['war-galley-sail'])
}
