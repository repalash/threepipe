/** A root of a tree at the surface, along X: it leaves the ground, arches over it and dives back in, with forks */
import type {GenerateContext, GeneratorInfo} from 'threepipe'
import {type Threepipe, Wood} from './wood.js'

export const generator: GeneratorInfo = {
    name: 'tree-root',
    label: 'Tree root',
    version: '1',
    seed: 1,
    doc: 'A root at the surface: it leaves the ground, arches over it and dives back in, with forks',
    params: {
        length: {type: 'number', default: 1.6, min: 0.2, max: 5, step: 0.1, doc: 'Length at the ground (m)'},
        thickness: {type: 'number', default: 0.14, min: 0.02, max: 0.6, step: 0.01, doc: 'Thickness where it is thickest (m)'},
        arch: {type: 'number', default: 0.3, min: 0, max: 1, step: 0.05, doc: 'How high it stands off the ground'},
        bend: {type: 'number', default: 0.5, min: 0, max: 1, step: 0.05, doc: 'How much it winds'},
        forks: {type: 'number', default: 2, min: 0, max: 5, step: 1},
        moss: {type: 'number', default: 0.45, min: 0, max: 1, step: 0.05},
        detail: {type: 'number', default: 1, min: 0.1, max: 1, step: 0.1, doc: 'How fine the mesh is: 0.1 for far away', group: 'detail'},
    },
    presets: {creeping: {arch: 0, bend: 0.9, forks: 3}, buttress: {length: 2.6, thickness: 0.42, arch: 0.6, forks: 3, moss: 0.7}},
    extras: {tags: ['forest', 'procedural', 'root', 'wood']},
}

export async function generate({params, seed, viewer, provided}: GenerateContext) {
    const {length, thickness, arch, bend, forks, moss, detail} = params
    const wood = new Wood(provided.threepipe as Threepipe, seed, moss, detail)
    // (a short one is not thicker than a root can be, and both ends go just under the ground)
    const R = Math.min(thickness / 2, length * 0.14), deep = R * 1.9, high = R * 0.15 + arch * length * 0.16, way = wood.random(0, 6), points: [number, number, number][] = []
    for (let i = 0; i <= 8; i++) {
        const t = i / 8, edge = Math.abs(2 * t - 1) ** 5
        points.push([(t - 0.5) * length * (1 + 0.1 * edge), high * Math.sin(t * Math.PI) - deep * edge + R * wood.random(-0.3, 0.3) * (1 - edge), bend * length * 0.14 * (Math.sin(t * 3.2 + way) - Math.sin(1.6 + way)) + R * wood.random(-0.5, 0.5)])
    }
    // (thin at both ends, which are under the ground)
    const body = wood.limb({points, radius: t => R * (1 - 0.5 * t) * Math.min(1, 0.45 + 4 * t, 0.15 + 5 * (1 - t)), lump: 0.22})
    for (let i = 0; i < forks; i++) {
        const t = 0.2 + 0.55 * (i + wood.random(0.2, 0.8)) / forks, left = i % 2 ? 0 : Math.PI, a = body.at(t, left), r = a.radius * wood.random(0.45, 0.7), far = length * (1 - t) * wood.random(0.45, 0.8)
        const fork: [number, number, number][] = []
        for (let k = 0; k <= 5; k++) {
            const s = k / 5
            fork.push([a.point[0] + a.along[0] * far * s + a.out[0] * far * 0.5 * s, a.point[1] * (1 - s) + (r * 0.6 * Math.sin(s * Math.PI) - r * 3 * s ** 3) + r * wood.random(-0.2, 0.2), a.point[2] + a.along[2] * far * s + a.out[2] * far * (0.3 * s + 0.4 * s * s) + r * wood.random(-0.4, 0.4)])
        }
        wood.limb({points: fork, radius: s => r * (1 - 0.85 * s), lump: 0.2})
    }
    return wood.object('Tree root', viewer, false, body.top)
}
