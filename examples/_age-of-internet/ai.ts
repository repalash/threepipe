/**
 * Somebody else plays along: an AI in a chat, through a link (https://agentsocket.dev). It sits beside the person like a friend at the same screen: it sees what
 * is on the screen, and all that it does it does with the cursor, on what is in front there. It has no orders of its own and need not know the game.
 * Nothing of this is loaded before the person asks for it.
 *
 * The AI has five tools: `look` (what is on the screen), `do` (some steps, one after the other), `ask`, `state` (how the company stands) and `screenshot`
 */
import {Hand, isHidden} from './hand.js'
import type {Point} from './map.js'
import {About, aboutButton, aboutField, saysOf, stateReport, Thing, thingAt, thingsOf} from './report.js'
import {Control, controls, fill, hover, inFront, press, pressAt, sketch, windows} from './screen.js'
import {amount, Game, hourOf, inStock, onStands, PHASES, phaseAt, rankOf, sizeOf, STUFF, stockOf} from './sim.js'
import type {GameView} from './view.js'

/** What the page gives to somebody who plays along */
export interface Table {
    game(): Game
    view: GameView
    room(): {top: number, bottom: number}
    /** What the page shows of the game */
    screen(): {menu?: string, selected: string[], looksAt?: string, next?: string, says: string, pointer: 'mouse' | 'touch'}
    /** The game stands still, while something is explained */
    hold(on: boolean): void
    /** The view was moved, as the person could have done it */
    looked(): void
}
const RELAY = 'https://agentsocket.dev', KEPT = 'age-of-internet ai'

interface Call {body?: string}
interface Tool {path: string, description: string, /* eslint-disable-next-line @typescript-eslint/naming-convention */ input_schema?: object, handler: (call: Call) => unknown}
interface Session {sessionId: string, resumeSecret?: string, mintAgentToken(o: {label: string}): Promise<{url: string}>, revokeAgentToken(token: string): Promise<unknown>, close(): void}

/** A name, or a point of the page */
type Where = string | [number, number]
/** A step: what to do, and what to say meanwhile */
interface Step {say?: string, why?: string, tap?: Where, right?: boolean, write?: string, look?: Where, zoom?: number, point?: Where, follow?: string, wait?: number, until?: string}
/** What the cursor goes to. `isAt` says whether a click there would get it */
interface Target {id: string, page: () => Point, isAt: (el: Element | null) => boolean, control?: Control, thing?: Thing, bring?: () => Point}
const round = (p: Point) => [Math.round(p.x), Math.round(p.y)]
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9+ ]/g, '').replace(/\s+/g, ' ').trim()

export class Ai {
    private _hand: Hand
    private _session?: Session
    private _news: {n: number, text: string}[] = []
    private _count = 0
    private _told = 0
    private _sales = {n: 0, cash: 0}
    private _queue: Promise<unknown> = Promise.resolve()
    /** What it said last, the newest first */
    readonly said: string[] = []
    /** What was explained already */
    private _explained = new Set<string>()
    /** They want no explanations */
    private _isQuiet = false
    /** What the person did last with their own hand, and when (ms, like `performance.now`) */
    private _person = {mouse: undefined as Point | undefined, did: -1e9, view: -1e9}
    link = ''
    /** Calls so far: with none yet it has not come */
    calls = 0
    changed: () => void = () => undefined

    constructor(private _table: Table, page: HTMLElement) {
        this._hand = new Hand(page, _table.view, () => this._person.view, () => _table.room())
        // what this class presses is not trusted: so one knows whose hand it was
        const p = this._person, sees = (e: Event) => {
            if (!e.isTrusted) return
            const m = e as PointerEvent, isKey = e.type === 'keydown'
            if (!isKey && m.pointerType !== 'touch') p.mouse = {x: m.clientX, y: m.clientY}
            if (e.type === 'pointermove' && !m.buttons) return
            p.did = performance.now()
            if (isKey ? /^(Arrow|[wasdh]$)/.test((e as KeyboardEvent).key) : (e.target as Element).closest?.('canvas, #eye')) p.view = p.did
        }
        for (const type of ['pointerdown', 'pointermove', 'wheel', 'keydown']) addEventListener(type, sees, {capture: true, passive: true})
        document.documentElement.addEventListener('pointerleave', () => p.mouse = undefined)
    }
    get name() {
        return this._hand.name
    }
    get isOn() {
        return !!this._session
    }

    // ── the link ─────────────────────────────────────────────────────────────────────────────────────────────────────

    /** Makes the link, or the same one again after the page was loaded again */
    async connect(again = false) {
        if (this._session) return
        const kept = this._kept()
        if (again && !kept) return
        const socket = await runtime()
        const app = await socket.connect({
            appId: 'age-of-internet', appDescription: 'A strategy game that a person and an AI play together', agentsMd: this._briefing(), tools: this._tools(), baseUrl: RELAY, boot: () => undefined,
            ...kept ? {resume: {sessionId: kept.sessionId, secret: kept.secret}} : {},
            onSessionChanged: ({tokensRemapped}: {tokensRemapped?: Record<string, string>}) => {
                this.link = tokensRemapped?.[this.link] ?? this.link
                this._keep()
                this.changed()
            },
        })
        const session = app.session as Session
        // the page was away for too long: the old link is gone
        const isSame = kept?.sessionId === session.sessionId
        if (again && !isSame) {
            session.close()
            this._keep(true)
            return
        }
        this.link = isSame ? kept!.link : (await session.mintAgentToken({label: 'game'})).url
        this._session = session
        this._keep()
        this.changed()
    }
    /** The link does not work any more: it is taken back first, and then the connection ends */
    stop() {
        const session = this._session, token = /\/t\/([^/]+)/.exec(this.link)?.[1]
        if (session) void Promise.race([token ? session.revokeAgentToken(token).catch(() => undefined) : undefined, new Promise(resolve => setTimeout(resolve, 3000))]).then(() => session.close())
        this._session = undefined
        this.link = ''
        this.calls = 0
        this._keep(true)
        this._hand.show(false)
        this.changed()
    }
    private _kept(): {sessionId: string, secret: string, link: string} | undefined {
        try {
            return JSON.parse(sessionStorage.getItem(KEPT) ?? 'null') ?? undefined
        } catch {
            return undefined
        }
    }
    private _keep(gone = false) {
        try {
            if (gone || !this._session?.resumeSecret) sessionStorage.removeItem(KEPT)
            else sessionStorage.setItem(KEPT, JSON.stringify({sessionId: this._session.sessionId, secret: this._session.resumeSecret, link: this.link}))
        } catch {
            // a page without storage: it needs a new link after it is loaded again
        }
    }
    /** What to paste into a chat */
    get words() {
        return `Play Age of Internet with me, in my browser. Use this link (curl, or the agentsocket.dev MCP), and read it first: ${this.link}`
    }

    // ── what happens in the game ─────────────────────────────────────────────────────────────────────────────────────

    /** Something that the page says anyway */
    hears(text: string) {
        if (!this._session || this._news[this._news.length - 1]?.text === text) return
        this._news.push({n: ++this._count, text: text.slice(0, 220)})
        if (this._news.length > 60) this._news.shift()
    }
    sold(cash: number) {
        this._sales.n++
        this._sales.cash += cash
    }
    draw(dt: number) {
        this._hand.draw(dt)
    }

    // ── the tools ────────────────────────────────────────────────────────────────────────────────────────────────────

    private _tools(): Tool[] {
        const point = {type: 'array', items: {type: 'number'}, minItems: 2, maxItems: 2}, where = {anyOf: [{type: 'string'}, point]}, words = {type: 'string', maxLength: 140}
        const tool = (path: string, description: string, properties: object, handler: (o: any) => unknown): Tool => ({
            path, description,
            // eslint-disable-next-line @typescript-eslint/naming-convention
            input_schema: {type: 'object', properties: {...properties, by: {type: 'string', maxLength: 24, description: 'Your name. It is on your cursor'}}},
            handler: async({body}) => {
                const o = body ? JSON.parse(body) : {}
                this.calls++
                if (typeof o.by === 'string' && o.by.trim()) this._hand.name = o.by.trim().slice(0, 24)
                if (!this._hand.isShown) this._hand.show(true)
                this.changed()
                return handler(o)
            },
        })
        return [
            tool('/look', 'What is on the screen right now: the window in front, what the game wants next (`next`), what it says, every button that can be pressed, every thing on the field that is not covered, and what the person does. Look first, and after everything that surprises you.', {}, () => this._look()),
            tool('/do', 'Does some steps with your cursor, one after the other, slowly enough to follow. Your cursor presses for real: whatever is in front gets it, and what something covers cannot be pressed. The first time that you do something of a kind the game stands still, explains it to the person, and waits until they press a button. Returns what came of each step, and the screen afterwards.', {
                steps: {
                    type: 'array', minItems: 1, maxItems: 8, items: {
                        type: 'object', properties: {
                            say: {...words, description: 'A short sentence beside your cursor, in the language of the person. It is said before the step is done'}, why: {type: 'string', maxLength: 200, description: 'Why you do this now, in one or two short sentences. It stands in the explanation'},
                            tap: {...where, description: 'A click: the name of a button or a thing as `look` tells it, or a point [x, y] of the page'}, right: {type: 'boolean', description: 'With `tap`: the right button. It sends those who are selected there'}, write: {type: 'string', description: 'With `tap` on a text field or a slider: what to put in'},
                            look: {...where, description: 'Moves the view: to a thing by its name, also one from `elsewhere`, or to a point of the page'}, zoom: {type: 'number', description: 'With `look`: so many metres from top to bottom (20 near, 60 usual, 200 all)'}, point: {...where, description: 'Your cursor goes there and presses nothing: to show something'},
                            follow: {type: 'string', description: 'The view goes along with somebody, for `wait` seconds'}, wait: {type: 'number', description: 'So many seconds (45 at most)'}, until: {type: 'string', enum: ['news', 'next', 'waits'], description: 'With `wait`: ends it as soon as something is said, as soon as the game wants something else, or when one of your people has nothing to do'},
                        },
                    },
                },
            }, o => this._inTurn(() => this._does(Array.isArray(o.steps) ? o.steps : [o]))),
            tool('/ask', 'Asks the person something beside your cursor, with two to four answers to click. Returns the answer, or none after `seconds` (60).', {text: words, options: {type: 'array', items: {type: 'string'}, minItems: 2, maxItems: 4}, seconds: {type: 'number'}}, async({text = '', options = ['Yes', 'No'], seconds = 60}) => {
                if (!await this._looks()) return {answer: null, why: AWAY}
                this._notes(String(text))
                return {answer: await this._hand.ask(String(text), options.map(String), Math.max(5, Math.min(120, seconds))) ?? null}
            }),
            tool('/state', 'The company in numbers: time, stock, all of the people and what they wait for, offices, stands, scrap heaps, customers, what can be bought. For when they ask how things are, or why. Only what the player can know.', {}, () => this._table.screen().menu ? {note: 'A menu is open: the game is not on the screen now.'} : {...stateReport(this._table.game()), ...this._since()}),
            tool('/screenshot', 'A picture of the screen, as a data URL: the field as it is, and a plain drawing of the windows and buttons over it. `look` is faster and says more: use this to see how something looks.', {max: {type: 'number', description: 'Longest side in pixels (900)'}}, o => this._shot(o)),
        ]
    }
    /** One call after the other: there is only one hand */
    private async _inTurn<T>(f: () => Promise<T>): Promise<T> {
        const next = this._queue.then(f, f)
        this._queue = next.catch(() => undefined)
        return next
    }

    /** What happened since the last answer */
    private _since() {
        if (this._sales.n) {
            this._news.push({n: ++this._count, text: `Sold ${this._sales.n} for ${this._sales.cash} cash.`})
            this._sales = {n: 0, cash: 0}
        }
        const news = this._news.filter(o => o.n > this._told).map(o => o.text).slice(-10)
        this._told = this._count
        return news.length ? {news} : {}
    }
    /** The line at the top of the screen */
    private _top() {
        const g = this._table.game(), hour = hourOf(g), place = rankOf(sizeOf(g))
        return {clock: `${Math.floor(hour)}:${String(Math.floor(hour % 1 * 60)).padStart(2, '0')}`, part: PHASES[phaseAt(hour)].name.toLowerCase(), cash: Math.floor(amount(g.you.has, 'money')), ...Object.fromEntries(STUFF.map(k => [k, stockOf(g, k)])), [g.age ? 'desktops' : 'computers']: inStock(g) + onStands(g), place: place ? `No. ${place}` : 'not in the top 500'}
    }
    /** What one sees at the first glance: also the answer after each step */
    private _glance() {
        const s = this._table.screen(), all = windows()
        return {
            ...all.length ? {inFront: {window: all[0].id, says: all[0].text}} : {}, ...all.length > 1 ? {windowsBehind: all.slice(1).map(o => o.id)} : {},
            ...s.menu ? {} : {...s.next ? {next: s.next} : {}, says: s.says, ...s.selected.length ? {selected: s.selected} : {}, ...s.looksAt ? {lookedAt: s.looksAt} : {}, top: this._top()},
        }
    }
    private _look() {
        const s = this._table.screen(), {mouse, did} = this._person, all = thingsOf(this._table.game()).filter(o => !(o.kind === 'person' && o.says.includes('At home until'))), on = s.menu ? [] : all.map(o => ({o, p: this._pageOf(o)})).filter(({p}) => this._isField(document.elementFromPoint(p.x, p.y)))
        const near = mouse && on.map(({o, p}) => ({o, d: Math.hypot(p.x - mouse.x, p.y - mouse.y)})).sort((a, b) => a.d - b.d)[0], button = mouse && document.elementFromPoint(mouse.x, mouse.y)?.closest('button')
        return {
            person: {
                looksAtThePage: !isHidden(), lastDidSomething: did < 0 ? 'nothing yet' : `${Math.round((performance.now() - did) / 1000)} seconds ago`,
                ...mouse ? {mouse: round(mouse), ...button ? {mouseOn: controls().find(o => o.el === button)?.id} : near && near.d < 90 ? {mouseNear: near.o.id} : {}} : {},
            },
            page: [innerWidth, innerHeight], ...this._glance(),
            buttons: controls().map(({id, el, kind, text, at, of, on: isOn, off, value}) => {
                const about = this._aboutControl(el)
                return {id, ...kind === 'button' ? {} : {kind}, ...text && plain(text) !== plain(id) ? {reads: text} : {}, ...about && about.kind !== 'select' ? {is: about.text} : {}, ...isOn ? {on: true} : {}, ...off ? {notNow: true} : {}, ...value === undefined ? {} : {value}, ...of ? {in: of} : {}, at: round(at)}
            }),
            ...s.menu ? {} : {
                things: on.slice(0, 45).map(({o, p}) => ({id: o.id, is: o.says, at: round(p)})), elsewhere: all.filter(o => !on.some(k => k.o === o)).map(o => o.id).slice(0, 60), metresFromTopToBottom: Math.round(this._table.view.zoom),
            },
            ...this._since(),
        }
    }
    private async _shot({max = 900}: {max?: number}) {
        const url = await this._table.view.shot(), img = new Image()
        await new Promise((resolve, reject) => Object.assign(img, {onload: resolve, onerror: reject, src: url}))
        const k = Math.min(1, Math.max(300, Math.min(1600, max)) / Math.max(innerWidth, innerHeight)), out = Object.assign(document.createElement('canvas'), {width: Math.round(innerWidth * k), height: Math.round(innerHeight * k)}), pen = out.getContext('2d')!
        pen.drawImage(img, 0, 0, out.width, out.height)
        sketch(pen, k)
        return {width: out.width, height: out.height, image: out.toDataURL('image/jpeg', 0.8)}
    }

    // ── steps ────────────────────────────────────────────────────────────────────────────────────────────────────────

    private _notes(text: string) {
        this.said.unshift(text)
        this.said.length = Math.min(this.said.length, 12)
        this.changed()
    }
    private async _sleep(seconds: number, enough: () => boolean = () => false): Promise<boolean> {
        for (const end = performance.now() + seconds * 1000; performance.now() < end;) {
            if (enough()) return true
            await new Promise(resolve => setTimeout(resolve, Math.min(150, end - performance.now())))
        }
        return enough()
    }
    /** The person looks at the page, or comes back to it in a moment */
    private async _looks(): Promise<boolean> {
        return !isHidden() || this._sleep(40, () => !isHidden())
    }
    private async _does(steps: Step[]) {
        if (!await this._looks()) return {did: [], notDone: AWAY}
        this._hand.acting = true
        const did: string[] = [], began = performance.now(), time = {read: 0}, reads = (ms: number) => void (time.read += ms)
        try {
            for (const [i, step] of steps.slice(0, 8).entries()) {
                if (!this._session) return {did, stopped: 'The person ended this.'}
                if (isHidden()) {
                    did.push(`Not done: ${AWAY}`)
                    break
                }
                if (performance.now() - began - time.read > 80000) {
                    did.push(`${steps.length - i} steps are left: that was enough for one call.`)
                    break
                }
                if (step.say) {
                    const text = String(step.say).slice(0, 140)
                    // what was said before one has read by now
                    await this._isRead()
                    this._hand.say(text)
                    this._notes(text)
                    this._readAt = performance.now() + Math.min(3500, 600 + text.length * 35)
                }
                try {
                    did.push(await this._step(step, reads))
                    // a step may do something and then wait for what comes of it
                    if ((step.wait !== undefined || step.until !== undefined) && (step.tap ?? step.point ?? step.look) !== undefined) did.push(await this._waits(step))
                } catch (e: any) {
                    did.push(`Not done: ${e?.message ?? e}`)
                    // what comes after it counted on it
                    if (i < steps.length - 1) did.push('The steps after it are not done either.')
                    break
                }
            }
        } finally {
            this._hand.acting = false
            this._hand.follow()
            this._table.hold(false)
        }
        return {did, screen: {...this._glance(), buttons: controls().map(o => o.id)}, ...this._since()}
    }
    /** When one has read what it said last (ms). Its cursor goes there meanwhile, but it does not press before */
    private _readAt = 0
    private async _isRead() {
        await this._sleep((this._readAt - performance.now()) / 1000)
    }
    private _isField(el: Element | null) {
        return el === this._table.view.viewer.canvas
    }
    /** A thing on the page. People walk: always where they are now */
    private _pageOf(thing: Thing): Point {
        const p = this._fieldOf(thing)
        return this._table.view.page(p.x, p.y, thing.high)
    }
    private _fieldOf(thing: Thing): Point {
        const g = this._table.game()
        return thing.kind !== 'person' ? thing : thing.at === undefined ? g.you : g.workers.find(w => w.id === thing.at) ?? thing
    }
    /** A button or a thing with this name, or a point of the page */
    private _target(at: Where): Target {
        if (Array.isArray(at)) {
            const p = {x: Number(at[0]), y: Number(at[1])}
            if (!(p.x >= 0 && p.y >= 0 && p.x < innerWidth && p.y < innerHeight)) throw new Error(`a point is [x, y] of the page, and that is ${innerWidth} wide and ${innerHeight} high.`)
            const el = document.elementFromPoint(p.x, p.y), control = controls().find(o => o.el.contains(el))
            return {id: control?.id ?? round(p).join(', '), page: () => p, isAt: () => true, control}
        }
        const name = plain(String(at)), all = controls(), control = all.find(o => plain(o.id) === name), thing = control ? undefined : thingAt(this._table.game(), String(at))
        if (thing) return {id: thing.id, thing, page: () => this._pageOf(thing), isAt: el => this._isField(el), bring: () => this._fieldOf(thing)}
        const like = control ?? all.find(o => plain(o.id).startsWith(name)) ?? all.find(o => plain(o.text).includes(name))
        if (!like) throw new Error(`there is no "${at}" on the screen. ${windows().length ? `"${windows()[0].id}" lies in front: what it covers one cannot press.` : 'Look again: it may have another name now.'}`)
        // it may have moved, or be drawn again meanwhile
        const el = () => like.el.isConnected ? like.el : controls().find(o => o.id === like.id)?.el
        return {
            id: like.id, control: like, isAt: hit => !!hit && !!el()?.contains(hit), page: () => {
                const e = el()
                return e && pressAt(e) || like.at
            },
        }
    }
    /** The same, and it may take a moment until it is there: a menu that opens, a stand that was just bought */
    private async _awaits(at: Where): Promise<Target> {
        let to: Target | undefined
        const finds = () => {
            try {
                to = this._target(at)
            } catch {
                return false
            }
            return true
        }
        await this._sleep(3, finds)
        return to ?? this._target(at)
    }
    /** The cursor goes there, with the view along when that is needed. Whatever covers it is in the way, as for everybody */
    private async _goes(to: Target, zoom?: number) {
        if (to.bring) {
            const {menu} = this._table.screen()
            if (menu) throw new Error(`the menu is in front of the game (${windows()[0]?.id}), and the game stands still.`)
            await this._hand.bring(to.bring, zoom)
        }
        await this._hand.to(to.page)
        const p = to.page(), {el, name} = inFront(p)
        if (p.x < 0 || p.y < 0 || p.x > innerWidth || p.y > innerHeight) throw new Error(`"${to.id}" is not on the screen: the person moves the view just now.`)
        if (!to.isAt(el)) throw new Error(`"${to.id}" is behind "${name || 'something'}". ${windows().length ? 'Close that window first, if the person does not need it.' : 'Move the view, or tap another point.'}`)
    }

    /** What this button does, as the game tells it */
    private _aboutControl(el: Element): About | undefined {
        return aboutButton(this._table.game(), el.closest<HTMLElement>('[data-id], [data-do]')?.dataset ?? {}, !!this._table.screen().looksAt)
    }
    /**
     * The first time that something is done: the game stands still, the cursor is at it, and one reads what it is and why. It goes on with a button.
     * Returns how long that took (ms)
     */
    private async _explains({kind, title, text, always}: About, why: string | undefined, el?: Element): Promise<number> {
        if (!always && (this._isQuiet || this._explained.has(kind))) return 0
        this._table.hold(true)
        el?.classList.add('shown')
        const from = performance.now(), answer = await this._hand.explain(title, `${text}${why ? ` ${String(why).slice(0, 200)}` : ''}`)
        el?.classList.remove('shown')
        this._table.hold(false)
        if (!answer) throw new Error(`the person has not answered the explanation of "${title}" yet. Ask them in the chat.`)
        if (answer === 'no') throw new Error(`the person does not want this now (${title}). Ask them what they would rather do.`)
        this._explained.add(kind)
        if (answer === 'quiet') this._isQuiet = true
        return performance.now() - from
    }

    private async _step(o: Step, reads: (ms: number) => void): Promise<string> {
        const {_hand: hand, _table: table} = this
        if (o.tap !== undefined) {
            const to = await this._awaits(o.tap), {pointer, selected} = table.screen(), field = !to.control && this._isField(inFront(to.page()).el)
            await this._goes(to)
            const about = to.control ? this._aboutControl(to.control.el) : to.thing || field ? aboutField(to.thing, selected.length > 0, !!o.right) : undefined
            // what the game itself shows there, before one clicks
            const leave = pointer === 'mouse' ? hover(to.page()) : () => undefined
            try {
                await this._isRead()
                await this._sleep(0.15)
                if (about) reads(await this._explains(about, o.why, to.control?.el))
                // the person had time to do something else
                await this._goes(to)
                await hand.click()
                press(to.page(), {pointer, right: o.right && pointer === 'mouse'})
                if (o.write !== undefined) {
                    const c = to.control
                    if (!c || c.kind !== 'text field' && c.kind !== 'slider') throw new Error(`one cannot write into "${to.id}".`)
                    fill(c.el, String(o.write).slice(0, 60))
                }
            } finally {
                leave()
            }
            // so long until the page shows what came of it
            await this._sleep(0.45)
            return `Tapped "${to.id}"${o.right ? ' with the right button' : ''}${o.write === undefined ? '' : ` and wrote "${String(o.write).slice(0, 60)}"`}.`
        }
        if (o.look !== undefined || o.zoom !== undefined || o.follow !== undefined) {
            if (table.screen().menu) throw new Error('the menu is in front of the game.')
            const {view} = table, at = o.follow ?? o.look, to = at === undefined ? undefined : await this._awaits(at)
            // a point of the page is a place of the field: the one that is there now
            const spot = to && !to.bring ? view.ground(to.page().x, to.page().y) : {x: view.x * 1000, y: (view.y - view.zoom * 0.08) * 1000}, there = to?.bring ?? (() => spot)
            const went = await hand.bring(there, o.zoom ?? (to?.bring ? undefined : view.zoom))
            table.looked()
            if (to) void hand.to(() => view.page(there().x, there().y, to.thing?.high ?? 0))
            if (o.follow !== undefined) {
                hand.follow(there)
                const came = await this._waits({wait: o.wait ?? 8, until: o.until})
                hand.follow()
                return `Went along with ${to!.id}. ${came}`
            }
            await this._sleep(0.3)
            return went ? `The view shows ${to?.id ?? 'it'}.` : 'The view stayed: the person moves it just now.'
        }
        if (o.point !== undefined) {
            const to = await this._awaits(o.point)
            await this._goes(to)
            await this._sleep(0.4)
            return `Your cursor is at "${to.id}".`
        }
        if (o.wait !== undefined || o.until !== undefined) return this._waits(o)
        if (o.say) return 'Said.'
        throw new Error('this step has nothing to do. See tools.json for what there is.')
    }
    private async _waits({wait = 20, until}: Step): Promise<string> {
        const g = () => this._table.game(), from = this._count, {next, menu} = this._table.screen(), idle = () => g().workers.find(w => w.role && !w.job && !w.path.length && !w.away)
        if (menu) throw new Error('the menu is open: the game stands still, and nothing comes.')
        let since = 0
        const came = await this._sleep(Math.max(0.2, Math.min(45, wait)), () => {
            // a moment without work is nothing
            since = until === 'waits' && idle() ? since + 1 : 0
            return until === 'news' ? this._count > from : until === 'next' ? this._table.screen().next !== next : since > 20
        })
        const w = idle()
        return came ? until === 'waits' && w ? `${w.name} waits: ${saysOf(g(), w)}` : until === 'next' ? 'The game wants something else now.' : 'Something was said.' : `Waited ${wait} seconds.`
    }

    /** What an AI reads first. It says nothing about how one wins: the game says on the screen what it wants, and the two find out the rest */
    private _briefing() {
        return `# Age of Internet: play it with me

You sit beside a person at the same screen, like a friend, or like Jarvis. You have a cursor of your own there, with your name on it. The page is a strategy game in their browser tab. You two run one company in it.

**You play it to show it.** The person watches your cursor and wants to understand what happens and why. To win fast is not what counts.

**Find it out together.** You need not know this game. Everything there is to know is on the screen: \`next\` is what the game wants now, \`says\` is what it says, and each button has a text. When you do know something about games like this, use it, but the screen is right.

## How it goes

1. \`POST /look\` with \`{"by": "Claude"}\` (your name). Read what is in front: a window lies over the game, and nothing behind it can be pressed. Close it first (it has a button for that), or do what it asks.
2. Say hello, and what you see, in one short sentence.
3. Is there a \`next\`? That is the objective. Do it with them, a step at a time. No \`next\`? Ask with \`POST /ask\` what they would like, and offer two or three things that you see on the screen.
4. \`POST /do\` with one or two steps: say what you are about to do and why, then do it.
   \`{"steps": [{"say": "The game wants a stand. I will open that", "tap": "Stand", "why": "Our computers are ready, and nobody can buy them yet."}]}\`
   The answer has the screen afterwards. Read what the game says there, tell the person what came of it, and go on from that.
5. An answer that takes longer than 5 seconds comes as a task: poll it.

You can do whatever a hand can do there: buttons, menus, a new game, the settings, text fields (\`{"tap": "Your company", "write": "Acme"}\`), people and places on the field, the right button (\`"right": true\`: it sends those who are selected there. On a touch screen there is none: tap "Walk" first, and then the place), and move the view (\`look\`, \`zoom\`).

## Manners

- **One thing at a time, and slowly.** First the words, then the click, then what came of it. Point at a thing (\`point\`) before you talk about it.
- **The first time** that you do something of a kind, the game stands still and explains it to the person, with a button to go on. Give a \`why\` with it. When they press "Not this", ask what they would rather do.
- **Let them play too.** Now and then: "Now you: tap Vito, then the heap". Then \`wait\` and \`look\` what they did. What they select and open is theirs: ask before you close it, unless it is in the way of what they asked for.
- **They decide.** What they say in the chat comes first. Ask before anything big: a lot of cash, a new game, another speed.
- When they say "this" or "here", \`look\` tells what is near their mouse and what is selected.
- Say little, in their language, in plain words. Never talk about tools, JSON or coordinates.
- When something is not done, the answer says why. Look at the screen, and tell them honestly.
- They have asked you to play: go on after each call, until they say so or you have asked them something.
- When they do not look at the page, nothing is done: they would miss it. Ask them to put the game beside the chat.
- This link is a key to the game: do not show it to others, and do not write it into files.
`
    }
}
const AWAY = 'the person does not look at the page now, and would miss it. Ask them in the chat to open the game, best beside the chat.'

let loading: Promise<any> | undefined
/** The runtime of Agent Socket, from the relay: the page and the relay have the same version that way. The same as @threepipe/plugin-agent-socket does it */
function runtime(): Promise<any> {
    const there = () => (globalThis as any).AgentSocket
    if (there()?.connect) return Promise.resolve(there())
    loading ??= new Promise((resolve, reject) => {
        const el = Object.assign(document.createElement('script'), {src: RELAY + '/apps/runtime.js', crossOrigin: 'anonymous'})
        el.onload = () => there()?.connect ? resolve(there()) : reject(new Error('it did not start'))
        el.onerror = () => reject(new Error('no connection'))
        document.head.append(el)
    })
    loading.catch(() => loading = undefined)
    return loading
}
