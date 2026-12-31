import type {BuildingType} from '../../grammar-rts/sim/defs.js'

// All that is known and not worked out: the lists in ../data.json. The code only reads them, each time it needs them, so what is changed on the screen
// (talk/data-view.ts) counts at once.

export type Act = 'go' | 'come' | 'follow' | 'stop' | 'rest' | 'chop' | 'mine' | 'pick' | 'hunt' | 'farm' | 'build' | 'talk' | 'wave' | 'dance' | 'haul' | 'say'
export type ModelId = 'sense' | 'ears'
export interface ModelLike {for: string, id: string, task: string, dtype: string, mb: number, host: string, licence: string}
export interface Character {yes: string[], done: string[], cannot: string[], lifted: string[], landed: string[], what: string[], hello: string[], thanks: string[], well: string[], chats: string[], answers: string[], jokes: string[]}
export interface Section {id: string, title: string, says: string, /** who reads it */ read: string, /** counts only once the page is loaded anew */ reload?: boolean, /** only shown */ fixed?: boolean}
export interface Data {
    sections: Section[]
    rules: {job: Act, words: string[]}[]
    get: string[], split: string[], polite: string[], onlyTalk: string[], need: string[], here: string[], everyone: string[], ignored: string[]
    examples: Record<Act, string[]>
    limits: {sure: number, alike: number, carry: number, wagon: number}
    things: Record<string, {words: string[], like: string}>
    buildings: Partial<Record<BuildingType, {words: string[], like: string}>>
    nature: Record<string, {words: string[]}>
    worksOn: Partial<Record<Act, string[]>>
    stores: Record<'food' | 'wood' | 'stone' | 'ore', string[]>
    answers: {about: string, words: string[]}[]
    characters: Record<string, Character>
    names: string[], horses: string[]
    settings: {what: string, item: string, key: string, value: number | string}[]
    stock: Record<'food' | 'wood' | 'stone' | 'ore', number>
    leftOut: string[]
    models: Record<ModelId, ModelLike>
    hints: string[]
}
export const data = {} as Data
const heard: (() => void)[] = []
/** told whenever something of it was changed */
export const onData = (f: () => void) => { heard.push(f) }
/** whether the small model has anything to compare with */
export const hasExamples = () => Object.values(data.examples).some(l => l.length)
export const changed = () => { for (const f of heard) f() }
export function useData(d: Data) { Object.assign(data, d); changed() }
