import {type V3} from '../lib/grammar/pieces-mesh.js'
import {type Finish, oak, Parts} from './parts.js'

const walnut: Finish = ['wood', '#855132']
const pull: Finish = ['metal', '#806856']
const gap: Finish = ['paint', '#38271d']

// Grain follows the stock rather than the world axes. Offset board faces so a
// single stain on the worktop doesn't recur on every leg and drawer front.
function board(p: Parts, finish: Finish, centre: V3, size: V3, grain = 0, offset = 0, bevel = 0.003) {
    const [x, y, z] = centre, [w, h, d] = size.map(v => v / 2)
    p.batch(finish).addBox([x - w, y - h, z - d], [x + w, y + h, z + d], {
        grain, radius: p.lod >= 2 ? bevel : 0, segments: p.lod === 3 ? 2 : 1,
        uvOffset: [0.92 + offset, 0.48 + offset * 0.6],
    })
}

// Pressed half-shell, with the open side underneath for fingers.
function cup(p: Parts) {
    const m = p.batch(pull)
    const steps = p.lod === 3 ? 12 : 6
    const profile = (i: number, j: number): V3 => {
        const a = Math.PI * i / steps, b = Math.PI * j / 10
        const r = 0.28 + 0.72 * Math.sin(a)
        return [-0.086 * Math.cos(a), -0.014 + 0.042 * r * Math.cos(b), 0.021 + 0.042 * r * Math.sin(b)]
    }
    for (let i = 0; i < steps; i++) for (let j = 0; j < 5; j++) {
        const a = profile(i, j), b = profile(i + 1, j), c = profile(i + 1, j + 1), d = profile(i, j + 1)
        m.flatTriangle(a, c, b, 2, 0)
        m.flatTriangle(a, d, c, 2, 0)
    }
    p.box(gap, [0, -0.006, 0.022], [0.16, 0.024, 0.005], 0.002)
    for (const x of [-0.089, 0.089]) {
        p.box(pull, [x, -0.005, 0.026], [0.025, 0.028, 0.012], 0.005)
        if (p.lod === 3) p.box(gap, [x, -0.005, 0.032], [0.009, 0.0015, 0.001])
    }
}

function drawer(lod: number, index: number) {
    const p = new Parts(lod)
    board(p, oak, [0, 0, 0], [0.475, 0.192, 0.043], 0, index * 0.39, 0.006)
    if (lod >= 2) {
        cup(p)
        board(p, walnut, [0, -0.078, -0.35], [0.443, 0.018, 0.656], 0, 0.32)
        for (const s of [-1, 1]) board(p, oak, [s * 0.222, 0.003, -0.35], [0.017, 0.161, 0.656], 2, s * 0.25)
        board(p, walnut, [0, 0, -0.68], [0.461, 0.163, 0.018])
    } else p.box(pull, [0, 0, 0.033], [0.176, 0.026, 0.026])
    return p
}

export function bench(tp: typeof import('threepipe'), lod: number) {
    const p = new Parts(lod)
    const planks = lod >= 2 ? 7 : 1
    const width = 0.96 / planks
    for (let i = 0; i < planks; i++) {
        // Keep the outer edges exactly ±0.48 m. The gaps belong between boards.
        const lo = -0.48 + i * width + (i ? 0.0007 : 0)
        const hi = -0.48 + (i + 1) * width - (i + 1 < planks ? 0.0007 : 0)
        board(p, oak, [0, 0.795, (lo + hi) / 2], [1.84, 0.07, hi - lo], 0, 0, 0.004)
    }
    if (planks > 1) p.box(gap, [0, 0.789, 0], [1.83, 0.045, 0.95])
    for (const x of [-0.82, 0.267, 0.816]) {
        for (const z of [-0.384, 0.384]) {
            board(p, oak, [x, 0.38, z], [0.07, 0.76, 0.07], 1, x + z, 0.005)
            if (lod === 3) for (const y of [0.19, 0.702]) {
                p.box(pull, [x, y, Math.sign(z) * 0.419], [0.012, 0.012, 0.005], 0.002)
            }
        }
        for (const y of [0.18, 0.72]) board(p, walnut, [x, y, 0], [0.059, 0.08, 0.702], 2, x)
    }
    board(p, walnut, [-0.276, 0.718, 0.378], [1.02, 0.084, 0.045])
    board(p, walnut, [0, 0.17, -0.39], [1.61, 0.077, 0.046])
    const count = lod >= 2 ? 10 : 1
    for (let i = 0; i < count; i++) {
        const w = 1.6 / count
        board(p, walnut, [-0.8 + (i + 0.5) * w, 0.48, -0.383], [w - 0.001, 0.55, 0.022], 1, i * 0.13)
    }
    for (const x of [0.264, 0.812]) board(p, walnut, [x, 0.418, 0], [0.034, 0.66, 0.703], 1, x)
    board(p, walnut, [0.542, 0.101, 0.366], [0.48, 0.071, 0.094])
    p.box(gap, [0.542, 0.445, -0.333], [0.48, 0.62, 0.015])
    const group = p.build(tp, 'Workbench')
    for (let i = 0; i < 3; i++) {
        const part = drawer(lod, i).build(tp, 'Drawer ' + (i + 1))
        part.position.set(0.542, 0.242 + 0.205 * i, 0.397)
        group.add(part)
    }
    return group
}
