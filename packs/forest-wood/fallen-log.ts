/** A fallen log on the ground, along X: bark, sawn ends, the stubs of its branches, moss on its top */
import type {GenerateContext, GeneratorInfo} from 'threepipe'
import {type Threepipe, Wood} from './wood.js'

export const generator: GeneratorInfo = {
    name: 'fallen-log',
    label: 'Fallen log',
    version: '1',
    seed: 1,
    doc: 'A fallen log: bark, sawn ends, the stubs of its branches and moss on its top',
    params: {
        length: {type: 'number', default: 3, min: 0.3, max: 8, step: 0.1, doc: 'Length (m)'},
        thickness: {type: 'number', default: 0.42, min: 0.04, max: 1.2, step: 0.01, doc: 'Thickness at its foot (m)'},
        taper: {type: 'number', default: 0.25, min: 0, max: 0.7, step: 0.05, doc: 'How much thinner it gets to its top'},
        bend: {type: 'number', default: 0.35, min: 0, max: 1, step: 0.05, doc: 'How crooked it grew'},
        stubs: {type: 'number', default: 3, min: 0, max: 8, step: 1, label: 'Branch stubs'},
        moss: {type: 'number', default: 0.55, min: 0, max: 1, step: 0.05},
        detail: {type: 'number', default: 1, min: 0.1, max: 1, step: 0.1, doc: 'How fine the mesh is: 0.1 for far away', group: 'detail'},
    },
    presets: {branch: {length: 1.4, thickness: 0.08, bend: 0.8, stubs: 5, moss: 0.3}, trunk: {length: 6, thickness: 0.9, taper: 0.15, bend: 0.15, stubs: 4, moss: 0.7}, fresh: {moss: 0, stubs: 2}},
    extras: {tags: ['forest', 'log', 'procedural', 'wood']},
}

export async function generate({params, seed, viewer, provided}: GenerateContext) {
    const {length, thickness, taper, bend, stubs, moss, detail} = params
    const wood = new Wood(provided.threepipe as Threepipe, seed, moss, detail), R = thickness / 2
    const way = wood.random(0, Math.PI * 2), side = bend * Math.min(length * 0.1, thickness * 2), points: [number, number, number][] = []
    for (let i = 0; i <= 6; i++) {
        const t = i / 6
        points.push([(t - 0.5) * length, side * 0.3 * Math.sin(t * 4 + way), side * (Math.sin(t * Math.PI * 1.3 + way) - Math.sin(way) * 0.5) + side * wood.random(-0.15, 0.15)])
    }
    const log = wood.limb({points, radius: t => R * (1 - taper * t), ends: ['sawn', 'sawn']})
    for (let i = 0; i < stubs; i++) {
        // to the sides and up: what grew below is broken off under it
        const t = 0.12 + 0.78 * (i + wood.random(0.15, 0.85)) / stubs, a = log.at(t, wood.random(0.15, Math.PI - 0.15)), r = a.radius * wood.random(0.17, 0.3), far = a.radius * wood.random(0.5, 1.9)
        const p = (d: number, lean: number): [number, number, number] => [0, 1, 2].map(k => a.point[k] + a.out[k] * d + a.along[k] * lean) as any
        wood.limb({points: [p(a.radius * 0.55, 0), p(a.radius + far * 0.4, far * 0.25), p(a.radius + far, far * 0.75)], radius: s => r * (1.25 - 0.55 * s), ends: ['open', 'sawn'], lump: 0.12})
    }
    return wood.object('Fallen log', viewer, true, log.top)
}
