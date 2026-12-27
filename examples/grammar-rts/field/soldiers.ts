import {bit, type FigureKind, ITEM} from '../view/figure-rig.js'

// How those who fight are drawn: which figure, what they wear in each age, how they stand, walk and strike (view/figure-rig.ts has
// them). Used by their pictures (items/older.ts) and by the game (people.ts).

/** what is on their heads and over their coats, by the age */
export const HELMETS = [bit(ITEM.coif), bit(ITEM.kettle) | bit(ITEM.tabard), bit(ITEM.nasal) | bit(ITEM.tabard), bit(ITEM.greathelm) | bit(ITEM.tabard) | bit(ITEM.plate)]
export interface Arms {kind: FigureKind, clips: [guard: string, march: string, fight: string], /** how long the drawn blow or shot takes (seconds) */ blow: number}
export const ARMS: Record<string, Arms> = {
    'axe': {kind: 'hewer', clips: ['guard', 'march', 'strike'], blow: 0.9}, 'spear': {kind: 'pikeward', clips: ['guard-spear', 'march-spear', 'thrust'], blow: 1}, 'bow': {kind: 'yewbow', clips: ['guard-bow', 'march-bow', 'shoot'], blow: 1.1}, 'sword-on-a-horse': {kind: 'outrider', clips: ['ride', 'ride', 'ride-strike'], blow: 0.9},
}
