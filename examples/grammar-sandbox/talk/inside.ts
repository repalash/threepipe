import type {Soul, Village} from '../folk/village.js'
import type {Task} from '../folk/words.js'

// The inside, seen from outside: each step from what was said to what is done, with the values the code had (folk/trace.ts), and what goes on right now.

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...inner: (Node | string)[]) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...inner); return e }
const SPEEDS: [name: string, speed: number, tip: string][] = [['Pause', 0, 'Everything stands still'], ['Slow', 0.25, 'A quarter as fast'], ['Normal', 1, 'As it is']]
const IN: Partial<Record<Task['act'], string>> = {chop: '_gather()', mine: '_gather()', pick: '_gather()', hunt: '_gather()', farm: '_gather()', go: '_goes()', come: '_goes()', follow: '_follow()', build: '_build()', talk: '_talk()', rest: '_rest()', haul: '_deliver()'}

export class Inside {
    readonly root = make('section', 'f-inside')
    private _steps = make('ol')
    private _now = make('div', 'f-now')
    private _title = make('h3')
    private _shown = ''
    private _drawn = ''
    /** `time`: how fast it goes (0: it stands) */
    constructor(private _v: Village, time: (speed: number) => void) {
        const buttons = SPEEDS.map(([name, speed, tip]) => {
            const b = make('button', '', name)
            b.type = 'button'
            b.title = tip
            b.setAttribute('aria-pressed', String(speed === 1))
            b.onclick = () => { time(speed); for (const o of buttons) o.setAttribute('aria-pressed', String(o === b)) }
            return b
        })
        this.root.append(make('div', 'f-head', this._title, make('div', 'f-speed', ...buttons)), this._now, this._steps)
    }
    /** a few times a second: of this one */
    draw(s: Soul | null) {
        const title = s ? s.name : 'What happens inside'
        if (this._title.textContent !== title) this._title.textContent = title
        // what goes on now, and what comes after it
        const line = (t: Task, now: boolean) => { const e = make('div', now ? 'now' : 'next', make('b', '', now ? 'Now' : 'Then'), make('span', '', this._v.wordsFor(t))); if (now && s) e.append(make('i', '', s.body.doing), make('code', '', 'folk/body.ts: ' + (IN[t.act] ?? 'wait()'))); return e }
        const key = s ? [s.id, s.body.doing, s.body.task?.act, s.body.queue.length].join() : ''
        if (key !== this._shown || !this._now.childNodes.length) {
            this._shown = key
            this._now.replaceChildren(...!s ? [make('p', '', 'Tell somebody something, below. Every step from your words to what they do is shown here, as it happens.')]
                : s.body.task ? [line(s.body.task, true), ...s.body.queue.map(t => line(t, false))] : [make('div', 'now', make('b', '', 'Now'), make('span', '', s.body.doing))])
        }
        const t = s?.trace, drawn = t ? `${s.id} ${t.at} ${t.steps.length}` : ''
        if (drawn === this._drawn) return
        this._drawn = drawn
        this._steps.replaceChildren(...(t?.steps ?? []).map(p => make('li', '', make('b', '', p.title), make('p', '', p.says), ...p.rows?.length ? [make('div', 'f-rows', ...p.rows.map((r, k) => {
            const e = make('div', k === p.taken ? 'taken' : '', make('span', '', r.name), make('small', '', r.more ?? ''), make('em', '', Math.round(r.fit * 100) + '%'))
            e.style.setProperty('--fit', (r.fit * 100).toFixed(0) + '%')
            return e
        }))] : [], make('code', '', p.code))))
    }
}
