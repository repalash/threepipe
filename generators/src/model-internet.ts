import type {GenerateContext, GeneratorInfo} from 'threepipe'
import {recipe} from './internet/recipe.js'
import {garage} from './internet/garage.js'
import {bench} from './internet/bench.js'
import {computer} from './internet/computer.js'

export const generator: GeneratorInfo = {
    name: 'model-internet', label: 'Age of Internet', seed: 1984, version: '3',
    params: {
        view: {type: 'string', default: 'garage', options: ['garage', 'inside', 'computer', 'bench']},
        lot: {type: 'string', default: 'lot-1'},
        equipment: {type: 'string', default: 'crt-1'},
        lod: {type: 'number', default: 3, min: 0, max: 3, step: 1, group: 'detail'},
    },
    extras: {credit: 'Threepipe contributors, Apache-2.0', look: '1975 suburban workshop'},
}

export function generate({provided, seed, params}: Pick<GenerateContext, 'provided' | 'seed' | 'params'>) {
    const tp: typeof import('threepipe') = provided.threepipe
    const {view = 'garage', lod = 3, lot = 'lot-1', equipment = 'crt-1'} = params
    const identity = recipe(seed, lot, equipment)
    const crt = () => computer(identity.computer, lod).build(tp, 'Terminal')
    const object = view === 'computer' ? crt() : view === 'bench' ? bench(tp, lod) : garage(identity.garage, lod, view === 'inside').build(tp, 'Garage')
    const anchors = view === 'computer' || view === 'bench' ? {} : {threshold: [1.7, 0.12, 2.5], bench: [-1.4, 0.12, -1.62]}
    if (view === 'inside') {
        const desk = bench(tp, lod)
        desk.position.fromArray(anchors.bench!)
        const terminal = crt()
        terminal.position.set(-0.24, 0.83, 0)
        desk.add(terminal)
        object.add(desk)
    }
    let triangles = 0
    object.traverse(o => {
        if (o instanceof tp.Mesh) triangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3
    })
    return {object, extras: {identity, anchors, triangles}}
}
