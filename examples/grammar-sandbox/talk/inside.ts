import {data} from '../folk/data.js'
import type {Soul, Village} from '../folk/village.js'
import type {Task} from '../folk/words.js'
import {DataView} from './data-view.js'

// The inside, seen from outside, in three tabs. Steps: from what was said to what is done, with the values the code had (folk/trace.ts), and what goes on
// right now. Data: the lists it reads (data-view.ts). Live: what is so at this moment.

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...inner: (Node | string)[]) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...inner); return e }
const SPEEDS: [name: string, speed: number, tip: string][] = [['Pause', 0, 'Everything stands still'], ['Slow', 0.25, 'A quarter as fast'], ['Normal', 1, 'As it is']]
const IN: Partial<Record<Task['act'], string>> = {chop: '_gather()', mine: '_gather()', pick: '_gather()', hunt: '_gather()', farm: '_gather()', go: '_goes()', come: '_goes()', follow: '_follow()', build: '_build()', talk: '_talk()', rest: '_rest()', haul: '_deliver()'}
type Tab = 'Steps' | 'Data' | 'Live'
/** buttons of which one is on */
function choice<T extends string>(cls: string, all: [name: T, tip: string][], on: T, take: (name: T) => void) {
    const buttons = all.map(([name, tip]) => { const b = make('button', '', name); b.type = 'button'; b.title = tip; b.onclick = () => { show(name); take(name) }; return b })
    const show = (name: T) => { for (const b of buttons) b.setAttribute('aria-pressed', String(b.textContent === name)) }
    show(on)
    return {root: make('div', cls, ...buttons), show}
}

export class Inside {
    readonly root = make('section', 'f-inside')
    private _title = make('h3')
    private _now = make('div', 'f-now')
    private _steps = make('ol')
    private _live = make('div', 'f-live')
    private _data = new DataView()
    private _pages: Record<Tab, HTMLElement> = {Steps: make('div', 'f-page', this._now, this._steps), Data: make('div', 'f-page', this._data.root), Live: make('div', 'f-page', this._live)}
    private _tabs = choice<Tab>('f-tabs', [['Steps', 'From what you said to what they do'], ['Data', 'The lists the code reads'], ['Live', 'What is so right now']], 'Steps', t => this._turn(t))
    private _shown = ''
    private _drawn = ''
    private _lived = 0
    /** `time`: how fast it goes (0: it stands) */
    constructor(private _v: Village, time: (speed: number) => void) {
        const speed = choice('f-speed', SPEEDS.map(([name, , tip]) => [name, tip]), 'Normal', name => time(SPEEDS.find(s => s[0] === name)![1]))
        this.root.append(make('div', 'f-head', this._title, speed.root), this._tabs.root, ...Object.values(this._pages))
        // (what is written here is no key of the sandbox's)
        this.root.addEventListener('keydown', e => e.stopPropagation())
        this._turn('Steps')
    }
    private _turn(t: Tab) { for (const [k, e] of Object.entries(this._pages)) e.hidden = k !== t; this._lived = 0 }
    /** a few times a second: of this one */
    draw(s: Soul | null) {
        const title = s ? s.name : 'Inside'
        if (this._title.textContent !== title) this._title.textContent = title
        if (!this._pages.Live.hidden && performance.now() - this._lived > 400) { this._lived = performance.now(); this._lives() }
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
        }))] : [], make('code', '', p.code), ...p.data ? [this._from(p.data)] : [])))
    }
    /** to the list that was read */
    private _from(id: string) {
        const b = make('button', 'f-from', 'Data: ' + (data.sections.find(s => s.id === id)?.title ?? id))
        b.type = 'button'
        b.onclick = () => { this._tabs.show('Data'); this._turn('Data'); this._data.open(id) }
        return b
    }
    private _lives() {
        const v = this._v, at = (p: {x: number, z: number}) => `${p.x.toFixed(1)}, ${p.z.toFixed(1)}`, row = (name: string, ...more: string[]) => make('div', 'f-row', make('span', '', name), make('div', '', ...more.map(m => make('div', '', m))))
        const spots = v.spots().filter(s => s.sort !== 'person'), res = v.world.players[0].res
        this._live.replaceChildren(
            make('h4', '', 'People'), ...[...v.souls.values()].map(s => row(s.name, `at ${at(s.body.at)}`, `jobs: [${[s.body.task, ...s.body.queue].filter(t => !!t).map(t => t.act).join(', ')}]`, s.body.doing)),
            make('h4', '', `On the land: ${spots.length}`), ...spots.slice(0, 60).map(s => row(s.name, `at ${at(s)}`)),
            make('h4', '', 'In store'), ...Object.entries(res).map(([k, n]) => row(k, String(Math.floor(n)))),
        )
    }
}
