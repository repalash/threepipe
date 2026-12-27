import type {GenerateContext, GeneratorInfo} from 'threepipe'
import {buildHome, collection, home, type Params, SHOWS, specs, styles} from './home/index.js'
import type {Threepipe} from './lib/pixels.js'

/** Home (model): a house in its garden, of any year from 1100 to 2500 (home/index.ts) */
export const generator: GeneratorInfo = {
    name: 'model-home', label: 'Home', version: '1', seed: 7,
    doc: 'A house in its garden: style, footprint, roof shape, finishes, rooms, and what the years add.',
    params: {
        ...specs,
        show: {type: 'string', default: 'home', options: SHOWS, label: 'Show', doc: 'All of it, the house alone, a part, or one thing that stands in it', group: 'detail'},
    },
    presets: Object.fromEntries([1500, 1900, 2000, 2100].flatMap((year, i) => [styles[i + 1], ...collection[year].map(c => c.name)].map((name, k) => [name, {...home(year, k)}]))),
}

export async function generate({params, provided}: GenerateContext) {
    const {show, ...numbers} = params
    return {object: await buildHome(provided.threepipe as Threepipe, numbers as unknown as Partial<Params>, String(show ?? 'home'))}
}
