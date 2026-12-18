/**
 * fishing-boat: a small open clinker boat with one mast and a square sail (team stripe, team gunwale strakes), a net
 * heaped in the stern and drawn over the side with floats, a basket of fish, oars on the thwarts. Waterline y = 0.
 * No moving parts.
 */
import {kit} from './h.mjs'

const L = 5.0, Z0 = -2.4, N = 11
const OUTER = [[0.9, 0], [0.88, 0.28], [0.74, 0.55], [0.42, 0.74], [0, 0.8], [-0.42, 0.74], [-0.74, 0.55], [-0.88, 0.28], [-0.9, 0]]
const INNER = [[-0.81, 0], [-0.79, 0.26], [-0.67, 0.49], [-0.38, 0.66], [0, 0.71], [0.38, 0.66], [0.67, 0.49], [0.79, 0.26], [0.81, 0]]

export default async s => {
    const k = kit(s)
    const st = Array.from({length: N}, (_, i) => {
        const t = i / (N - 1), e = 2 * t - 1
        return [Z0 + L * t, 0.42 + 0.3 * e * e + (e > 0 ? 0.12 * e * e * e : 0), 0.13 + 0.87 * Math.pow(Math.sin(Math.PI * t), 0.6)]
    })
    const H = await k.hull('hull', 'timber', [...OUTER, ...INNER], st)
    const zs = st.map(q => q[0])
    // keel running up into the stem and stern posts; strakes along the sides (the top one in team colour)
    const keel = zs.slice(1, -1).map(z => H.at(z, 0, 0.8))
    await k.rope('keel', 'timber', [add(H.at(Z0, 0, -0.18), [0, 0.05, -0.12]), H.at(Z0 + 0.15, 0, 0.6), ...keel, H.at(Z0 + L - 0.15, 0, 0.6), add(H.at(Z0 + L, 0, -0.25), [0, 0.1, 0.16])], 0.075, {steps: 6})
    for (const sx of [1, -1]) {
        await k.rope('strake', 'team', zs.slice(1, -1).map(z => H.at(z, sx * 0.915, 0.06)), 0.055, {steps: 6})
        await k.rope('strake', 'timber-light', zs.slice(1, -1).map(z => H.at(z, sx * 0.895, 0.3)), 0.04, {steps: 4})
    }
    // thwarts, a foredeck and a stern seat
    const beamAt = (z, py, t, name, mat = 'timber-light') => {
        const a = H.at(z, 0.8, py), b = H.at(z, -0.8, py)
        return k.box(name, mat, [a[0] - b[0], 0.07, t], [0, a[1], z], {bevel: 0.02})
    }
    await beamAt(-0.75, 0.14, 0.3, 'thwart')
    await beamAt(0.45, 0.14, 0.3, 'thwart')
    await k.hexa('foredeck', 'timber-light', (sx, sy, sz) => {
        const z = sz < 0 ? 1.65 : 2.3, p = H.at(z, 0.8 * sx, 0)
        return [p[0], p[1] - 0.02 - (sy < 0 ? 0.08 : 0), z]
    }, {bevel: 0.015})
    await k.hexa('stern-seat', 'timber-light', (sx, sy, sz) => {
        const z = sz < 0 ? -2.0 : -1.55, p = H.at(z, 0.8 * sx, 0)
        return [p[0], p[1] - 0.1 - (sy < 0 ? 0.08 : 0), z]
    }, {bevel: 0.015})

    // mast, yard and a square sail with a team stripe; stays to the stem and stern
    const MZ = 0.45, MT = 4.3, foot = H.at(MZ, 0, 0.7)
    await k.cyl('mast', 'timber', foot, [0, MT, MZ], 0.075, {seg: 8, r2: 0.055})
    await k.cyl('yard', 'timber', [-1.0, MT - 0.35, MZ + 0.1], [1.0, MT - 0.35, MZ + 0.1], 0.05, {seg: 6})
    await k.box('sail', 'cloth', [1.8, 1.75, 0.05], [0, MT - 0.35 - 0.9, MZ + 0.17], {bevel: 0.015})
    await k.box('sail-stripe', 'team', [0.5, 1.75, 0.06], [0, MT - 0.35 - 0.9, MZ + 0.18], {bevel: 0.015})
    await k.rope('stay', 'rope', [[0, MT - 0.1, MZ + 0.05], add(H.at(Z0 + L, 0, -0.2), [0, 0.05, 0.05])], 0.025)
    await k.rope('stay', 'rope', [[0, MT - 0.1, MZ - 0.05], H.at(Z0 + 0.1, 0, -0.1)], 0.025)
    for (const sx of [1, -1]) await k.rope('shroud', 'rope', [[0, MT - 0.3, MZ], H.at(MZ - 0.15, sx * 0.9, 0)], 0.025)
    await k.flag('pennant', 'team', [0.06, MT + 0.0, MZ], {w: 0.55, h: 0.28, notch: 0.14})

    // the net: heaped in the stern, drawn over the starboard side with a row of floats
    const nz = -1.15, g = H.at(nz, 0.92, 0)
    await k.ball('net-heap', 'rope', 0.42, add(H.at(nz - 0.05, 0.25, 0.45), [0, 0.08, 0]), {scale: [1.25, 0.5, 1.0]})
    await k.box('net-drape', 'rope', [0.09, g[1] - 0.06, 1.15], [g[0] + 0.03, g[1] / 2 + 0.02, nz], {bevel: 0.03})
    for (const dz of [-0.4, 0, 0.4]) await k.ball('float', 'timber-light', 0.08, [g[0] + 0.13, 0.12, nz + dz])
    // oars resting on the thwarts, a basket of fish forward
    for (const sx of [0.32, -0.32]) {
        await k.cyl('oar', 'timber-light', [sx, H.at(0, 0, 0.14)[1] + 0.08, -1.5], [sx * 1.15, H.at(0, 0, 0.14)[1] + 0.08, 1.05], 0.035, {seg: 6, chamfer: 0.01})
        await k.box('oar-blade', 'timber-light', [0.16, 0.05, 0.6], [sx * 1.17, H.at(0, 0, 0.14)[1] + 0.08, 1.3], {bevel: 0.015})
    }
    const bf = H.at(1.15, 0, 0.71)
    await k.lathe('basket', 'timber-light', [[0, 0], [0.24, 0], [0.3, 0.3], [0.25, 0.3], [0.2, 0.05], [0, 0.05]], [0, bf[1], 1.15], {seg: 9})
    for (const [x, z, a] of [[-0.06, 1.1, 0.4], [0.08, 1.2, -0.5], [0, 1.14, 1.4]]) {
        await k.box('fish', 'steel', [0.09, 0.06, 0.34], [x, bf[1] + 0.31, z], {rot: [0.1, a, 0], bevel: 0.025})
    }

    await k.deliver('fishing-boat')
}

const add = (a, b) => a.map((v, i) => v + b[i])
