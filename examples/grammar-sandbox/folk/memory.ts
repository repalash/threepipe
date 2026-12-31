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
    /** a job was done, or could not be: it is said once there is no more to do */
    did(t: Task, /** why it could not be */ why: string | null) {
        const l = this.character, steps = data.jobs.find(j => j.name === t.job)?.steps ?? []
        t.trace?.add({title: `${why === null ? 'Done' : 'Could not be done'}: ${t.job}`, says: why ?? 'All its steps are done.', code: 'folk/body.ts: step()'})
        this.remember(why === null ? `you finished: ${t.text}` : `you could not do it: ${t.text}`)
        if (!this._soul.body.queue.length && !steps.every(s => /^(?:wait|answer)\b/.test(s))) this._soul.says(pick(why === null ? l.done : l.cannot, this._v.random))
    }
}
