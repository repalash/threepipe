import type {Tone} from './lines.js'
import {LINES, pick} from './lines.js'
import type {Soul, Village} from './village.js'
import type {Task} from './words.js'

// Who somebody is, and what happened to them lately: for when they are asked. They decide nothing: they do what they are told, and else they stand there.

export interface Trait {tone: Tone, /** who they are, in words (for the talking model) */ is: string}
export const TRAITS: Trait[] = [
    {tone: 'cheerful', is: 'cheerful and hard-working'}, {tone: 'dry', is: 'clever and curious'}, {tone: 'grumpy', is: 'grumpy, but strong'}, {tone: 'dreamy', is: 'gentle and dreamy'},
]
export const WAGON: Trait = {tone: 'horse', is: 'a patient talking horse that pulls a wagon'}

export class Memory {
    /** what happened, the newest last */
    readonly all: string[] = []
    constructor(private _soul: Soul, readonly trait: Trait, private _v: Village) {}
    remember(what: string) { if (this.all.at(-1) === what) return; this.all.push(what); if (this.all.length > 8) this.all.shift() }
    /** a task was done, or could not be: it is said once there is no more to do */
    did(t: Task, well: boolean) {
        const what = this._v.wordsFor(t), l = LINES[this.trait.tone]
        this.remember(well ? `you finished: ${what}` : `you could not do it: ${what}`)
        if (!this._soul.body.queue.length && t.act !== 'say' && t.act !== 'stop') this._soul.says(pick(well ? l.done : l.cannot, this._v.random))
    }
}
