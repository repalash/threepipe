import {type Character, data} from './data.js'
import {pick} from './lines.js'
import type {Soul, Village} from './village.js'
import type {Task} from './words.js'

// Who somebody is, and what happened to them lately: for when they are asked. They decide nothing: they do what they are told, and else they stand there.

export class Memory {
    /** what happened, the newest last */
    readonly all: string[] = []
    /** `who`: which of the characters in data.json */
    constructor(private _soul: Soul, readonly who: string, private _v: Village) {}
    get character(): Character { return data.characters[this.who] }
    remember(what: string) { if (this.all.at(-1) === what) return; this.all.push(what); if (this.all.length > 8) this.all.shift() }
    /** a task was done, or could not be: it is said once there is no more to do */
    did(t: Task, well: boolean) {
        const what = this._v.wordsFor(t), l = this.character
        if (t.told) this._soul.trace?.add({title: `${well ? 'Done' : 'Could not be done'}: ${t.act}`, says: well ? `They finished ${what}.` : `They gave up ${what}.`, code: 'folk/body.ts: step()'})
        this.remember(well ? `you finished: ${what}` : `you could not do it: ${what}`)
        if (!this._soul.body.queue.length && t.act !== 'say' && t.act !== 'stop') this._soul.says(pick(well ? l.done : l.cannot, this._v.random))
    }
}
