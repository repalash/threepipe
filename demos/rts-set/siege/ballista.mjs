/**
 * ballista: a big torsion crossbow on a swivel post, on a two-wheeled carriage with a long trail. The bow is spanned
 * (string drawn back to the claw) with a bolt loaded; a team mantlet shields the front, spare bolts ride on the trail.
 * Moving parts: `ballista-bow` (pivot on the swivel post top, turns about y), `ballista-wheels` (axle).
 */
import {kit, lerp} from './h.mjs'

const WR = 0.55, WX = 0.86, AXZ = 0.4
const SW = [0, 1.2, 0.45] // swivel top
const SY = 1.35, SKZ = 1.0, LIFT = 0.42 // stock centre height, skein frame z

export default async s => {
    const k = kit(s)
    // a bolt along +z from `tail`, length L: shaft, iron head, three team fletchings
    const bolt = async (tail, L, r = 0.05) => {
        const [x, y, z] = tail, p = []
        p.push(await k.cyl('bolt', 'timber-light', [x, y, z], [x, y, z + L], r, {seg: 6, chamfer: 0.01}))
        p.push(await k.lathe('bolt-head', 'iron', [[0, 0], [r * 2.1, 0.04], [0, 0.32]], [x, y, z + L - 0.04], {dir: [0, 0, 1], seg: 4}))
        for (let i = 0; i < 3; i++) {
            const a = i * 2 * Math.PI / 3, c = Math.cos(a), sn = Math.sin(a), R = r + 0.06
            p.push(await k.box('fletch', 'team', [0.04, 0.13, 0.34], [x + sn * R, y + c * R, z + 0.25], {rot: [0, 0, -a], bevel: 0.012}))
        }
        return p
    }

    // --- carriage: two cheeks sloping down into the trail, transoms, a bolster and deck under the swivel post
    for (const sx of [1, -1]) {
        await k.beam('cheek', 'timber', [sx * 0.5, 0.76, 1.02], [sx * 0.22, 0.16, -2.1], [0.2, 0.26], {bevel: 0.04})
        await k.box('spade', 'iron', [0.24, 0.06, 0.34], [sx * 0.22, 0.04, -2.02], {bevel: 0.015})
    }
    for (const [z, w, y] of [[0.88, 1.12, 0.74], [-0.6, 0.86, 0.45], [-1.5, 0.62, 0.28]]) await k.beam('transom', 'timber', [-w / 2, y, z], [w / 2, y, z], [0.18, 0.2], {bevel: 0.03})
    await k.beam('bolster', 'timber', [-0.58, 0.72, 0.15], [0.58, 0.72, 0.15], [0.2, 0.22], {bevel: 0.03})
    for (let i = 0; i < 3; i++) await k.box('deck', 'timber-light', [1.12, 0.07, 0.29], [0, 0.865, 0.14 + i * 0.31], {bevel: 0.015})
    await k.cyl('swivel', 'timber', [SW[0], 0.9, SW[2]], [SW[0], SW[1] + LIFT - 0.04, SW[2]], 0.15, {seg: 10, chamfer: 0.03})
    await k.cyl('swivel-ring', 'iron', [SW[0], 0.9, SW[2]], [SW[0], 0.99, SW[2]], 0.19, {seg: 10, chamfer: 0.015})
    // team mantlet across the front, two struts back to the cheeks
    await k.box('mantlet', 'team', [1.36, 0.56, 0.1], [0, 0.75, 1.18], {bevel: 0.03})
    await k.box('mantlet-rail', 'timber', [1.44, 0.1, 0.14], [0, 1.05, 1.18], {bevel: 0.025})
    for (const x of [-0.45, 0.45]) await k.box('mantlet-batten', 'timber', [0.1, 0.56, 0.05], [x, 0.72, 1.255], {bevel: 0.015})
    for (const x of [0.5, -0.5]) await k.beam('strut', 'timber', [x, 0.95, 1.12], [x, 0.7, 0.9], [0.08, 0.08], {bevel: 0.015})
    // spare bolts tied in a bundle on the trail
    for (const x of [-0.11, 0, 0.11]) for (const p of await bolt([x, x === 0 ? 0.6 : 0.52, -1.75], 1.5, 0.045)) await k.run({op: 'transform', object: p, angle: -0.19, axis: 'x', pivot: [0, 0.52, -1.0]})
    for (const z of [-1.45, -0.8]) await k.cyl('bundle-tie', 'rope', [0, 0.55 + (z + 1.0) * 0.19, z - 0.04], [0, 0.55 + (z + 1.0) * 0.19, z + 0.04], 0.14, {seg: 8, chamfer: 0.01})

    // --- wheels
    const axle = await k.cyl('axle', 'timber', [-WX - 0.1, WR, AXZ], [WX + 0.1, WR, AXZ], 0.08, {seg: 8})
    const wl = await k.wheel('wheel', [WX, WR, AXZ], {r: WR}), wr = await k.wheel('wheel', [-WX, WR, AXZ], {r: WR})
    await k.group('ballista-wheels', [0, WR, AXZ], [axle, wl, wr])

    // --- the bow: saddle, stock, skein frame, arms drawn back, string to the claw, winch, the loaded bolt
    const bow = []
    bow.push(await k.box('saddle', 'timber', [0.42, 0.12, 0.6], [0, SW[1] + 0.02, SW[2]], {bevel: 0.03}))
    bow.push(await k.beam('stock', 'timber-light', [0, SY, -1.0], [0, SY, 1.38], [0.24, 0.2], {bevel: 0.035}))
    bow.push(await k.box('stock-cap', 'iron', [0.28, 0.24, 0.1], [0, SY, 1.36], {bevel: 0.015}))
    for (const y of [1.08, 1.66]) bow.push(await k.beam('frame', 'timber', [-0.56, y, SKZ], [0.56, y, SKZ], [0.2, 0.18], {bevel: 0.035}))
    for (const x of [0.56, -0.56]) bow.push(await k.beam('frame-post', 'timber', [x, 0.99, SKZ], [x, 1.75, SKZ], [0.16, 0.2], {bevel: 0.03}))
    for (const x of [0.3, -0.3]) {
        bow.push(await k.cyl('skein', 'rope', [x, 1.17, SKZ], [x, 1.57, SKZ], 0.12, {seg: 8, chamfer: 0.02}))
        for (const y of [1.0, 1.74]) bow.push(await k.cyl('washer', 'iron', [x, y - 0.04, SKZ], [x, y + 0.04, SKZ], 0.14, {seg: 8, chamfer: 0.015}))
        const mid = [x * 2.9, 1.4, SKZ - 0.08], tip = [x * 5.2, 1.46, SKZ - 0.5]
        bow.push(await k.cyl('bow-arm', 'timber-light', [x, 1.37, SKZ], mid, 0.15, {r2: 0.12, seg: 4, roll: Math.PI / 4, chamfer: 0.015}))
        bow.push(await k.cyl('bow-arm', 'timber-light', mid, tip, 0.12, {r2: 0.08, seg: 4, roll: Math.PI / 4, chamfer: 0.015}))
        bow.push(await k.cyl('arm-band', 'iron', lerp(mid, [x, 1.37, SKZ], 0.06), lerp(mid, tip, 0.06), 0.15, {seg: 4, roll: Math.PI / 4, chamfer: 0.01}))
        bow.push(await k.cyl('arm-tip', 'iron', lerp(mid, tip, 0.9), lerp(mid, tip, 1.06), 0.1, {seg: 4, roll: Math.PI / 4, chamfer: 0.01}))
        bow.push(await k.rope('string', 'rope', [lerp(mid, tip, 1.02), [x * 0.12, 1.51, -0.36]], 0.04))
    }
    bow.push(await k.box('claw', 'iron', [0.26, 0.14, 0.24], [0, 1.5, -0.42], {bevel: 0.02}))
    bow.push(await k.cyl('winch', 'timber', [-0.34, SY, -0.82], [0.34, SY, -0.82], 0.09, {seg: 8}))
    for (const x of [0.36, -0.36]) for (const a of [0.5, 0.5 + Math.PI / 2]) {
        const c = Math.cos(a) * 0.26, sn = Math.sin(a) * 0.26
        bow.push(await k.beam('handspike', 'timber-light', [x, SY - sn, -0.82 - c], [x, SY + sn, -0.82 + c], [0.06, 0.06], {bevel: 0}))
    }
    bow.push(...await bolt([0, 1.51, -0.32], 2.3, 0.06))
    // the bow rides 0.25 m higher on a taller swivel post, well clear of the mantlet
    for (const p of bow) await k.run({op: 'transform', object: p, move: [0, LIFT, 0]})
    await k.group('ballista-bow', [SW[0], SW[1] + LIFT, SW[2]], bow)

    await k.deliver('ballista', ['ballista-bow', 'ballista-wheels'])
}
