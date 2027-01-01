/**
 * A log over a gap, along X: it lies on both banks at y = 0 (the second one higher by `rise`), sags between them, is worn
 * flat on its top and holds on with its roots at the far end. What is between the banks is below 0.
 */
import type {GenerateContext, GeneratorInfo} from 'threepipe'
import {clamp, smoothstep} from './noise.js'
import {type Threepipe, Wood} from './wood.js'

export const generator: GeneratorInfo = {
    name: 'log-bridge',
    label: 'Log bridge',
    version: '1',
    seed: 1,
    doc: 'A log over a gap: it lies on both banks at y = 0, sags between them, is worn flat on its top and holds on with its roots at the far end',
    params: {
        span: {type: 'number', default: 4, min: 0.4, max: 12, step: 0.1, doc: 'From bank to bank (m)'},
        thickness: {type: 'number', default: 0.5, min: 0.05, max: 1.4, step: 0.01, doc: 'Thickness (m)'},
        sag: {type: 'number', default: 0.06, min: 0, max: 0.25, step: 0.01, doc: 'How deep it hangs, as a part of the span'},
        rise: {type: 'number', default: 0, min: -0.3, max: 0.3, step: 0.01, doc: 'How much higher the far bank is, as a part of the span'},
        worn: {type: 'number', default: 0.6, min: 0, max: 1, step: 0.05, doc: 'How flat its top is worn'},
        roots: {type: 'number', default: 5, min: 0, max: 8, step: 1, doc: 'Roots at the far end (none: it is sawn off)'},
        moss: {type: 'number', default: 0.6, min: 0, max: 1, step: 0.05},
        detail: {type: 'number', default: 1, min: 0.1, max: 1, step: 0.1, doc: 'How fine the mesh is: 0.1 for far away', group: 'detail'},
    },
    presets: {footbridge: {span: 5, thickness: 0.6, sag: 0.02, worn: 0.9}, branch: {span: 1.3, thickness: 0.11, sag: 0.16, rise: 0.15, worn: 0.1}},
    extras: {tags: ['bridge', 'forest', 'procedural', 'wood']},
}

export async function generate({params, seed, viewer, provided}: GenerateContext) {
    const {span, thickness, sag, rise, worn, roots, moss, detail} = params
    const wood = new Wood(provided.threepipe as Threepipe, seed, moss, detail), R = thickness / 2, over = Math.max(R * 1.6, span * 0.06), length = span + 2 * over
    // (with roots it swells to its foot)
    const radius = (t: number) => R * (0.88 + 0.12 * t + (roots ? 0.3 * smoothstep(1 - 2 * thickness / length, 1, t) : 0))
    const points: [number, number, number][] = [], way = wood.random(0, 6)
    for (let i = 0; i <= 10; i++) {
        const t = i / 10, x = (t - 0.5) * length, u = clamp(x / span + 0.5)
        points.push([x, R * (0.88 + 0.12 * t) - sag * span * 4 * u * (1 - u) + rise * span * u, R * 0.5 * Math.sin(t * 5 + way)])
    }
    const log = wood.limb({
        points, radius, ends: ['sawn', roots ? 'round' : 'sawn'],
        // feet wear the top flat and light, and no moss grows where they step
        shape: (p, c, r, up) => up > 0 ? [p[0], Math.min(p[1], c[1] + r * (1 - 0.28 * worn)), p[2]] : p,
        moss: (_t, up, side) => 1 - worn * smoothstep(0.55, 0.9, up) * smoothstep(0.85, 0.35, Math.abs(side)),
    })
    const bank = rise * span, foot = points[10]
    for (let i = 0; i < roots; i++) {
        // spread as a fan around the foot, away from the gap: out of the trunk, along the bank, into the ground
        const a = ((i + 0.5) / roots - 0.5) * Math.PI * 1.2 + wood.random(-0.15, 0.15), far = thickness * wood.random(1.5, 2.8), r = R * wood.random(0.34, 0.55), bend = wood.random(-0.5, 0.5)
        const root: [number, number, number][] = []
        for (let k = 0; k <= 7; k++) {
            const s = k / 7, d = far * s, b = a + bend * s * s, y = foot[1] + (bank + r * 0.45 - foot[1]) * smoothstep(0, 0.45, s) - r * 3.2 * smoothstep(0.5, 1, s)
            root.push([foot[0] - R * 0.6 + Math.cos(b) * d, y + r * wood.random(-0.12, 0.12), foot[2] + Math.sin(b) * d + r * wood.random(-0.3, 0.3) * s])
        }
        wood.limb({points: root, radius: s => r * (1.3 - 1.1 * s), lump: 0.22})
    }
    return wood.object('Log bridge', viewer, false, log.top)
}
