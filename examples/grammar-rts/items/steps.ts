import type {Field} from '../field/field.js'
import type {Gait} from '../field/wear.js'
import type {State} from '../play/match.js'
import type {Table} from './table.js'
import {fallsAt, yearAt} from '../motion/year.js'

// Who walks in the game leaves traces on the land (field/wear.ts): each step that is really taken, where it is taken. Time that stands
// still wears nothing; somebody set down elsewhere by hand did not walk there.

const ON: Record<string, Gait> = {'scout': 'hoof', 'rider': 'hoof', 'battering-ram': 'wheel', 'stone-thrower': 'wheel'}
export class Steps {
    constructor(private _field: Field, private _table?: Table) {}
    /** `dt`: so many seconds of the game went by; `wet`: how wet the land is */
    go(s: Pick<State, 'people' | 'foes' | 'sources'>, dt: number, wet: number) {
        if (dt <= 0) return
        const t = this._table, {wear, time} = this._field, year = yearAt(time.season), q = (time.season % 4 + 4) % 4
        if (t) wear.like = {wears: 50 / t.number('wearing-rule', 'passes'), grows: 25 / t.number('wearing-rule', 'grows')}
        for (const l of [s.people, s.foes]) for (const p of l) if (p.why !== 'sheltering-rule.2') wear.goes(p.id, ON[p.kind] ?? 'foot', p.x, p.z)
        for (const o of s.sources) if (o.kind === 'deer' && o.left > 0 && o.moves) wear.goes(o.id, 'deer', o.x, o.z)
        // (grass grows best from spring to summer, in winter not at all)
        this._field.pass(dt, {snow: year.snow, falls: fallsAt(time.season).snow, wet, grows: (1 - year.snow) * (q < 2 ? 1 : 0.5)})
    }
}
