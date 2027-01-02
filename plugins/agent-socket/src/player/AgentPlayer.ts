/**
 * Somebody else plays along: an AI in a chat, through a link (https://agentsocket.dev). It sits beside the person like a friend at the same screen: it sees what
 * is on the screen, and all that it does it does with a cursor of its own, on what is in front there. It has no orders of its own.
 * Nothing of this is loaded before the person asks for it.
 *
 * It knows nothing of the game: what there is to know is asked from an {@link AgentGame}. `agentGame(viewer, …)` fills in what a viewer knows already.
 * A game that wants something else extends this class: nothing in it is private.
 * The AI has five tools: `look` (what is on the screen), `do` (some steps, one after the other), `ask`, `state` (how the game stands) and `screenshot`
 */
import {type AgentSocketSession, type AgentSocketTool, loadAgentSocketRuntime} from '../runtime'
import {type AgentField, AgentHand, isHidden, type Place, type Point} from './hand'
import {type Control, controls, drag, fill, hover, inFront, press, pressAt, reads, sketch, windows} from './screen'

/** Something on the land that one can point at. `id` is its name: the same one as long as it is there */
export interface AgentThing {id: string, kind: string, /** what it is, and what it does now */ says: string, /** where it is now */ at(): Place, /** metres to its middle */ high: number}
/** What something is for, told the first time that it is used */
export interface AgentAbout {kind: string, title: string, text: string}

/** What a game gives to somebody who plays along */
export interface AgentGame {
    id: string
    name: string
    /** In a sentence, for the AI: what kind of game it is */
    is: string
    field: AgentField
    /** Which parts of the page are windows over the rest (a selector) */
    windows: string
    /** How much of the page is covered at the top and at the bottom */
    room(): {top: number, bottom: number}
    /** What the page shows of the game */
    screen(): {menu?: string, selected: string[], next?: string, says: string, pointer: 'mouse' | 'touch'}
    /** All that the person can know of, the most important first */
    things(): AgentThing[]
    /** The line at the top of the screen, and all of it in numbers */
    top(): Record<string, unknown>
    state(): unknown
    /** What a button or a thing is for (none: nothing has to be said) */
    about?(on: {el?: Element, thing?: AgentThing}): AgentAbout | undefined
    /** The game stands still, while something is explained */
    hold(on: boolean): void
    /** The view was moved, as the person could have done it */
    looked(): void
    /** The picture in the canvas of `field` as it is now (a data URL) */
    shot(): Promise<string>
    /** More for the AI to know: how one does things here with a hand */
    hints?: string
    /** Where the link comes from. Default: https://agentsocket.dev */
    relay?: string
}


/** A name, or a point of the page */
type Where = string | [number, number]
/** A step: what to do, and what to say meanwhile */
interface Step {say?: string, why?: string, tap?: Where, right?: boolean, write?: string, drag?: Where[], look?: Where, far?: number, point?: Where, follow?: string, wait?: number, until?: string}
/** What the cursor goes to. `isAt` says whether a click there would get it */
interface Target {id: string, page: () => Point, isAt: (el: Element | null) => boolean, control?: Control, thing?: AgentThing, bring?: () => Place}
const round = (p: Point) => [Math.round(p.x), Math.round(p.y)]
/** Small letters without accents and signs, in any script (the vowels of Hindi or Thai are marks too, and stay) */
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]|[^\p{L}\p{M}\p{N}+ ]/gu, '').replace(/\s+/g, ' ').trim()

export class AgentPlayer {
    protected _hand: AgentHand
    protected _session?: AgentSocketSession
    protected _connecting: Promise<void> = Promise.resolve()
    protected _gone = new AbortController()
    protected _news: {n: number, text: string}[] = []
    protected _count = 0
    protected _told = 0
    protected _queue: Promise<unknown> = Promise.resolve()
    /** What it said last, the newest first */
    readonly said: string[] = []
    /** What was explained already */
    protected _explained = new Set<string>()
    /** They want no explanations */
    protected _isQuiet = false
    /** What the person did last with their own hand, and when (ms, like `performance.now`) */
    protected _person = {mouse: undefined as Point | undefined, did: -1e9, view: -1e9}
    link = ''
    /** Calls so far: with none yet it has not come */
    calls = 0
    changed: () => void = () => undefined

    constructor(protected _game: AgentGame, page: HTMLElement) {
        reads(_game.windows)
        this._hand = new AgentHand(page, _game.field, () => this._person.view, () => _game.room())
        // what this class presses is not trusted: so one knows whose hand it was
        const p = this._person, sees = (e: Event) => {
            if (!e.isTrusted) return
            const m = e as PointerEvent, isKey = e.type === 'keydown'
            if (!isKey && m.pointerType !== 'touch') p.mouse = {x: m.clientX, y: m.clientY}
            if (e.type === 'pointermove' && !m.buttons) return
            p.did = performance.now()
            if (isKey ? /^(Arrow|[wasdh]$)/.test((e as KeyboardEvent).key) : e.target === _game.field.canvas) p.view = p.did
        }
        for (const type of ['pointerdown', 'pointermove', 'wheel', 'keydown']) addEventListener(type, sees, {capture: true, passive: true, signal: this._gone.signal})
        document.addEventListener('visibilitychange', () => { if (isHidden()) this._hand.halt() }, {signal: this._gone.signal})
        document.documentElement.addEventListener('pointerleave', () => p.mouse = undefined, {signal: this._gone.signal})
    }
    /** Takes the link back, and everything of it off the page */
    dispose() {
        this.stop()
        this._gone.abort()
        this._hand.dispose()
    }
    get name() {
        return this._hand.name
    }
    get isOn() {
        return !!this._session
    }

    // ── the link ─────────────────────────────────────────────────────────────────────────────────────────────────────

    /** Makes the link, or the same one again after the page was loaded again */
    async connect(again = false): Promise<void> {
        // one after the other: the link of before is tried first, and when there is none this makes one
        return this._connecting = this._connecting.catch(() => undefined).then(async() => this._connect(again))
    }
    protected async _connect(again: boolean) {
        if (this._session) return
        const kept = this._kept(), relay = (this._game.relay ?? 'https://agentsocket.dev').replace(/\/+$/, '')
        if (again && !kept) return
        const socket = await loadAgentSocketRuntime(relay + '/apps/runtime.js')
        const app = await socket.connect({
            appId: this._game.id, appDescription: `${this._game.name}: a game that a person and an AI play together`, agentsMd: this._briefing(), tools: this._tools(), baseUrl: relay, boot: () => undefined,
            ...kept ? {resume: {sessionId: kept.sessionId, secret: kept.secret}} : {},
            onSessionChanged: ({tokensRemapped}) => {
                this.link = tokensRemapped?.[this.link] ?? this.link
                this._keep()
                this.changed()
            },
        })
        const session = app.session
        if (!session) throw new Error('this page is in an AI chat already: a game that is played together needs a page of its own')
        if (this._gone.signal.aborted) return session.close()
        // the page was away for too long: the old link is gone
        const isSame = kept?.sessionId === session.sessionId
        if (again && !isSame) {
            session.close()
            this._keep(true)
            return
        }
        const link = isSame ? kept!.link : (await session.mintAgentToken({label: 'game'})).url
        // the plugin went meanwhile
        if (this._gone.signal.aborted) return session.close()
        this.link = link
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
    protected get _place() { return this._game.id + ' together' }
    protected _kept(): {sessionId: string, secret: string, link: string} | undefined {
        try {
            return JSON.parse(sessionStorage.getItem(this._place) ?? 'null') ?? undefined
        } catch {
            return undefined
        }
    }
    protected _keep(gone = false) {
        try {
            if (gone || !this._session?.resumeSecret) sessionStorage.removeItem(this._place)
            else sessionStorage.setItem(this._place, JSON.stringify({sessionId: this._session.sessionId, secret: this._session.resumeSecret, link: this.link}))
        } catch {
            // a page without storage: it needs a new link after it is loaded again
        }
    }
    /** What to paste into a chat */
    get words() {
        return `Play ${this._game.name} with me, in my browser. Use this link (curl, or the agentsocket.dev MCP), and read it first: ${this.link}`
    }

    // ── what happens in the game ─────────────────────────────────────────────────────────────────────────────────────

    /** Something that the page says anyway */
    hears(text: string) {
        if (!this._session || this._news[this._news.length - 1]?.text === text) return
        this._news.push({n: ++this._count, text: text.slice(0, 220)})
        if (this._news.length > 60) this._news.shift()
    }
    protected _heard = 0
    /** Once in every frame */
    draw(dt: number) {
        // what the page says, for `news`
        if (this._session && (this._heard += dt) > 0.6) {
            this._heard = 0
            const {says} = this._game.screen()
            if (says) this.hears(says)
        }
        this._hand.draw(dt)
    }

    // ── the tools ────────────────────────────────────────────────────────────────────────────────────────────────────

    protected _tools(): AgentSocketTool[] {
        const point = {type: 'array', items: {type: 'number'}, minItems: 2, maxItems: 2}, where = {anyOf: [{type: 'string'}, point]}, words = {type: 'string', maxLength: 140}
        const tool = (path: string, description: string, properties: object, handler: (o: any) => unknown): AgentSocketTool => ({
            path, description,
            // eslint-disable-next-line @typescript-eslint/naming-convention
            input_schema: {type: 'object', properties: {...properties, by: {type: 'string', maxLength: 24, description: 'Your name. It is on your cursor'}}},
            handler: async({body}) => {
                // (the link is taken back, and the connection lasts a moment longer)
                if (!this._session) return {error: 'The person ended this.'}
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
                            tap: {...where, description: 'A click: the name of a button or a thing as `look` tells it, or a point [x, y] of the page'}, right: {type: 'boolean', description: 'With `tap`: the right button. It sends those who are selected there'}, write: {type: 'string', description: 'With `tap` on a text field, a slider or a list: what to put in, or what to choose'},
                            look: {...where, description: 'Moves the view: to a thing by its name, also one from `elsewhere`, or to a point of the page'}, far: {type: 'number', description: `With \`look\`: from how many metres (${this._game.field.range.join(' to ')})`}, point: {...where, description: 'Your cursor goes there and presses nothing: to show something'},
                            drag: {type: 'array', items: where, minItems: 2, maxItems: 24, description: 'Presses at the first, goes along all of them and lets go at the last: names, or points [x, y] of the page'},
                            follow: {type: 'string', description: 'The view goes along with somebody, for `wait` seconds'}, wait: {type: 'number', description: 'So many seconds (45 at most)'}, until: {type: 'string', enum: ['news', 'next'], description: 'With `wait`: ends it as soon as something is said, or as soon as the game wants something else'},
                        },
                    },
                },
            }, o => this._inTurn(() => this._does(Array.isArray(o.steps) ? o.steps : [o]))),
            tool('/ask', 'Asks the person something beside your cursor, with two to four answers to click. Returns the answer, or none after `seconds` (60).', {text: words, options: {type: 'array', items: {type: 'string'}, minItems: 2, maxItems: 4}, seconds: {type: 'number'}}, async({text = '', options = ['Yes', 'No'], seconds = 60}) => this._inTurn(async() => {
                if (!await this._looks()) return {answer: null, why: AWAY}
                this._notes(String(text))
                return {answer: await this._hand.ask(String(text), options.map(String), Math.max(5, Math.min(120, Number(seconds) || 60))) ?? null}
            })),
            tool('/state', 'How the game stands, in numbers and in full. For when they ask how things are, or why. Only what the player can know.', {}, () => this._game.screen().menu ? {note: 'A menu is open: the game is not on the screen now.'} : {...this._game.state() as object, ...this._since()}),
            tool('/screenshot', 'A picture of the screen, as a data URL: the field as it is, and a plain drawing of the windows and buttons over it. `look` is faster and says more: use this to see how something looks.', {max: {type: 'number', description: 'Longest side in pixels (900)'}}, o => this._shot(o)),
        ]
    }
    /** One call after the other: there is only one hand */
    protected async _inTurn<T>(f: () => Promise<T>): Promise<T> {
        const next = this._queue.then(f, f)
        this._queue = next.catch(() => undefined)
        return next
    }

    /** What happened since the last answer */
    protected _since() {
        const news = this._news.filter(o => o.n > this._told).map(o => o.text).slice(-10)
        this._told = this._count
        return news.length ? {news} : {}
    }
    /** What one sees at the first glance: also the answer after each step */
    protected _glance() {
        const s = this._game.screen(), all = windows()
        return {
            ...all.length ? {inFront: {window: all[0].id, says: all[0].text}} : {}, ...all.length > 1 ? {windowsBehind: all.slice(1).map(o => o.id)} : {},
            ...s.menu ? {} : {...s.next ? {next: s.next} : {}, says: s.says, ...s.selected.length ? {selected: s.selected} : {}, top: this._game.top()},
        }
    }
    protected _look() {
        const s = this._game.screen(), {mouse, did} = this._person, all = this._game.things(), on = s.menu ? [] : all.map(o => ({o, p: this._pageOf(o)})).filter(({p}) => this._isField(document.elementFromPoint(p.x, p.y)))
        const near = mouse && on.map(({o, p}) => ({o, d: Math.hypot(p.x - mouse.x, p.y - mouse.y)})).sort((a, b) => a.d - b.d)[0], button = mouse && document.elementFromPoint(mouse.x, mouse.y)?.closest('button')
        return {
            person: {
                looksAtThePage: !isHidden(), lastDidSomething: did < 0 ? 'nothing yet' : `${Math.round((performance.now() - did) / 1000)} seconds ago`,
                ...mouse ? {mouse: round(mouse), ...button ? {mouseOn: controls().find(o => o.el === button)?.id} : near && near.d < 90 ? {mouseNear: near.o.id} : {}} : {},
            },
            page: [innerWidth, innerHeight], ...this._glance(),
            buttons: controls().map(({id, el, kind, text, at, of, on: isOn, off, value}) => {
                const about = this._aboutControl(el)
                return {id, ...kind === 'button' ? {} : {kind}, ...text && plain(text) !== plain(id) ? {reads: text} : {}, ...about ? {is: about.text} : {}, ...isOn ? {on: true} : {}, ...off ? {notNow: true} : {}, ...value === undefined ? {} : {value}, ...of ? {in: of} : {}, at: round(at)}
            }),
            ...s.menu ? {} : {
                things: on.slice(0, 45).map(({o, p}) => ({id: o.id, is: o.says, at: round(p)})), elsewhere: all.filter(o => !on.some(k => k.o === o)).map(o => o.id).slice(0, 60), far: Math.round(this._game.field.view.far),
            },
            ...this._since(),
        }
    }
    protected async _shot({max = 900}: {max?: number}) {
        // a page that nobody looks at draws nothing
        if (!await this._looks()) return {image: null, why: AWAY}
        const url = await this._game.shot(), img = new Image()
        await new Promise((resolve, reject) => Object.assign(img, {onload: resolve, onerror: reject, src: url}))
        const k = Math.min(1, Math.max(300, Math.min(1600, max)) / Math.max(innerWidth, innerHeight)), out = Object.assign(document.createElement('canvas'), {width: Math.round(innerWidth * k), height: Math.round(innerHeight * k)}), pen = out.getContext('2d')!
        // where the canvas is on the page, which may be only a part of it
        const r = this._game.field.canvas.getBoundingClientRect()
        for (const color of ['#fff', getComputedStyle(document.body).backgroundColor]) {
            pen.fillStyle = color
            pen.fillRect(0, 0, out.width, out.height)
        }
        pen.drawImage(img, r.left * k, r.top * k, r.width * k, r.height * k)
        sketch(pen, k)
        return {width: out.width, height: out.height, image: out.toDataURL('image/jpeg', 0.8)}
    }

    // ── steps ────────────────────────────────────────────────────────────────────────────────────────────────────────

    protected _notes(text: string) {
        this.said.unshift(text)
        this.said.length = Math.min(this.said.length, 12)
        this.changed()
    }
    protected async _sleep(seconds: number, enough: () => boolean = () => false): Promise<boolean> {
        for (const end = performance.now() + seconds * 1000; performance.now() < end;) {
            if (enough()) return true
            if (!this._session) return false
            await new Promise(resolve => setTimeout(resolve, Math.min(150, end - performance.now())))
        }
        return enough()
    }
    /** The person looks at the page, or comes back to it in a moment */
    protected async _looks(): Promise<boolean> {
        return !isHidden() || this._sleep(40, () => !isHidden())
    }
    protected async _does(steps: Step[]) {
        if (!await this._looks()) return {did: [], notDone: AWAY}
        this._hand.acting = true
        const did: string[] = [], began = performance.now(), time = {read: 0}, spent = (ms: number) => void (time.read += ms)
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
                    did.push(await this._step(step, spent))
                    // a step may do something and then wait for what comes of it
                    if ((step.wait !== undefined || step.until !== undefined) && (step.tap ?? step.drag ?? step.point ?? step.look) !== undefined) did.push(await this._waits(step))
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
            this._game.hold(false)
        }
        return {did, screen: {...this._glance(), buttons: controls().map(o => o.id)}, ...this._since()}
    }
    /** When one has read what it said last (ms). Its cursor goes there meanwhile, but it does not press before */
    protected _readAt = 0
    protected async _isRead() {
        await this._sleep((this._readAt - performance.now()) / 1000)
    }
    protected _isField(el: Element | null) {
        return el === this._game.field.canvas
    }
    /** A thing on the page. People walk: always where they are now */
    protected _pageOf(thing: AgentThing): Point { return this._game.field.page(thing.at(), thing.high) }
    /** The thing of that name; or the first of its kind, or whose name begins so */
    protected _thing(name: string): AgentThing | undefined {
        const all = this._game.things(), n = plain(name)
        return all.find(o => o.id === name) ?? (n ? all.find(o => plain(o.id) === n) ?? all.find(o => plain(o.id).startsWith(n)) ?? all.find(o => plain(o.kind) === n) : undefined)
    }
    /** A button or a thing with this name, or a point of the page */
    protected _target(at: Where): Target {
        if (Array.isArray(at)) {
            const p = {x: Number(at[0]), y: Number(at[1])}
            if (!(p.x >= 0 && p.y >= 0 && p.x < innerWidth && p.y < innerHeight)) throw new Error(`a point is [x, y] of the page, and that is ${innerWidth} wide and ${innerHeight} high.`)
            const el = document.elementFromPoint(p.x, p.y), control = controls().find(o => o.el.contains(el))
            return {id: control?.id ?? round(p).join(', '), page: () => p, isAt: () => true, control}
        }
        const name = plain(String(at)), all = controls(), control = all.find(o => o.id === at) ?? (name ? all.find(o => plain(o.id) === name) : undefined), thing = control ? undefined : this._thing(String(at))
        if (thing) return {id: thing.id, thing, page: () => this._pageOf(thing), isAt: el => this._isField(el), bring: () => thing.at()}
        const like = control ?? (name ? all.find(o => plain(o.id).startsWith(name)) ?? all.find(o => plain(o.text).includes(name)) : undefined)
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
    protected async _awaits(at: Where): Promise<Target> {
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
    /** Nothing more is done once the person pressed Stop or looks elsewhere, whatever it is in the middle of */
    protected _goesOn() {
        if (!this._session) throw new Error('the person ended this.')
        if (isHidden()) throw new Error(AWAY)
    }
    /** The cursor goes there, with the view along when that is needed. Whatever covers it is in the way, as for everybody */
    protected async _goes(to: Target, far?: number) {
        if (to.bring) {
            const {menu} = this._game.screen()
            if (menu) throw new Error(`the menu is in front of the game (${windows()[0]?.id}), and the game stands still.`)
            await this._hand.bring(to.bring, far)
        }
        await this._hand.to(to.page)
        this._reaches(to)
    }
    /** A press at this moment gets it, and the person could press it too */
    protected _reaches(to: Target) {
        const p = to.page(), {el, name, no} = inFront(p)
        this._goesOn()
        if (no) throw new Error(`what is at "${to.id}" ${no}.`)
        if (p.x < 0 || p.y < 0 || p.x > innerWidth || p.y > innerHeight) throw new Error(`"${to.id}" is not on the screen: the person moves the view just now.`)
        if (!to.isAt(el)) throw new Error(`"${to.id}" is behind "${name || 'something'}". ${windows().length ? 'Close that window first, if the person does not need it.' : 'Move the view, or tap another point.'}`)
    }

    /** What this button does, as the game tells it */
    protected _aboutControl(el: Element): AgentAbout | undefined {
        return this._game.about?.({el})
    }
    /**
     * The first time that something is done: the game stands still, the cursor is at it, and one reads what it is and why. It goes on with a button.
     * Returns how long that took (ms)
     */
    protected async _explains({kind, title, text}: AgentAbout, why: string | undefined, el?: Element): Promise<number> {
        if (this._isQuiet || this._explained.has(kind)) return 0
        this._goesOn()
        this._game.hold(true)
        el?.classList.add('agent-shown')
        const from = performance.now(), answer = await this._hand.explain(title, `${text}${why ? ` ${String(why).slice(0, 200)}` : ''}`)
        el?.classList.remove('agent-shown')
        this._game.hold(false)
        if (!answer) throw new Error(`the person has not answered the explanation of "${title}" yet. Ask them in the chat.`)
        if (answer === 'no') throw new Error(`the person does not want this now (${title}). Ask them what they would rather do.`)
        this._explained.add(kind)
        if (answer === 'quiet') this._isQuiet = true
        return performance.now() - from
    }

    protected async _step(o: Step, spent: (ms: number) => void): Promise<string> {
        const {_hand: hand, _game: table} = this
        if (o.tap !== undefined) {
            const to = await this._awaits(o.tap), {pointer} = table.screen()
            await this._goes(to)
            const kind = to.control?.kind
            if (o.write !== undefined && kind !== 'text field' && kind !== 'slider' && kind !== 'list') throw new Error(`one cannot write into "${to.id}".`)
            if (kind === 'list' && o.write === undefined) throw new Error(`"${to.id}" is a list: give \`write\` with one of: ${to.control!.text}.`)
            const about = to.control ? this._aboutControl(to.control.el) : to.thing && table.about?.({thing: to.thing})
            // what the game itself shows there, before one clicks
            const leave = pointer === 'mouse' ? hover(to.page()) : () => undefined
            try {
                await this._isRead()
                await this._sleep(0.15)
                if (about) spent(await this._explains(about, o.why, to.control?.el))
                // the person had time to do something else
                await this._goes(to)
                await hand.click()
                this._reaches(to)
                press(to.page(), {pointer, right: o.right && pointer === 'mouse'})
                if (o.write !== undefined) {
                    // it may be drawn again after the press
                    fill(controls().find(c => c.id === to.id)?.el ?? to.control!.el, String(o.write).slice(0, 60))
                }
            } finally {
                leave()
            }
            // so long until the page shows what came of it
            await this._sleep(0.45)
            return `Tapped "${to.id}"${o.right ? ' with the right button' : ''}${o.write === undefined ? '' : ` and wrote "${String(o.write).slice(0, 60)}"`}.`
        }
        if (o.drag !== undefined) {
            if (!Array.isArray(o.drag) || o.drag.length < 2) throw new Error('a drag needs two places or more.')
            const {pointer} = table.screen(), all: Target[] = []
            for (const at of o.drag.slice(0, 24)) all.push(await this._awaits(at))
            await this._goes(all[0])
            await this._isRead()
            this._reaches(all[0])
            await drag(all.slice(1).map(to => async() => hand.to(to.page).then(() => this._goesOn())), () => hand.at, pointer)
            await this._sleep(0.45)
            return `Drew from "${all[0].id}" to "${all[all.length - 1].id}".`
        }
        if (o.look !== undefined || o.far !== undefined || o.follow !== undefined) {
            if (table.screen().menu) throw new Error('the menu is in front of the game.')
            const {field} = table, at = o.follow ?? o.look, to = at === undefined ? undefined : await this._awaits(at)
            // a point of the page is a place of the land: the one that is there now
            const spot = to && !to.bring ? field.ground(to.page()) ?? field.view : field.view, there = to?.bring ?? (() => spot)
            const went = await hand.bring(there, o.far ?? (to?.bring ? undefined : field.view.far))
            this._goesOn()
            table.looked()
            if (to) void hand.to(() => field.page(there(), to.thing?.high ?? 0))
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
    protected async _waits({wait = 20, until}: Step): Promise<string> {
        const from = this._count, {next, menu} = this._game.screen()
        if (menu) throw new Error('the menu is open: the game stands still, and nothing comes.')
        const came = await this._sleep(Math.max(0.2, Math.min(45, wait)), () => until === 'news' ? this._count > from : until === 'next' && this._game.screen().next !== next)
        return came ? until === 'next' ? 'The game wants something else now.' : 'Something was said.' : `Waited ${wait} seconds.`
    }

    /** What an AI reads first. It says nothing about how one wins: the game says on the screen what it wants, and the two find out the rest */
    protected _briefing() {
        const {name, is, hints} = this._game
        return `# ${name}: play it with me

You sit beside a person at the same screen, like a friend. You have a cursor of your own there, with your name on it. The page is a game in their browser tab: ${is} You two play one side together.

**The person watches your cursor** and wants to understand what happens and why. To win fast is not what counts.

**Find it out together.** You need not know this game. All there is to know is on the screen: \`next\` is what the game wants now, \`says\` is what it says, and each button has a text.

## How it goes

1. \`POST /look\` with \`{"by": "Claude"}\` (your name). Read what is in front: a window lies over the game, and nothing behind it can be pressed. Close it first (it has a button for that), or do what it asks.
2. Say hello, and what you see, in one short sentence.
3. Is there a \`next\`? Do it with them, a step at a time. No \`next\`? Ask with \`POST /ask\` what they would like, and offer two or three things that you see on the screen.
4. \`POST /do\` with one or two steps: say what you are about to do and why, then do it.
   \`{"steps": [{"say": "Let us see what we can build", "tap": "Build", "why": "Our people need a home."}]}\`
   The answer has the screen afterwards. Tell the person what came of it, and go on from that.
5. An answer that takes longer than 5 seconds comes as a task: poll it.

You can do whatever a hand can do there: buttons, menus, a new game, the settings, text fields, people and places on the land, drawing a line (\`drag\`), the right button where they have a mouse (\`"right": true\`).
${hints ? `\n## How this game works with a hand\n\n${hints}\n` : ''}
## Manners

- **One thing at a time, and slowly.** First the words, then the click, then what came of it. Point at a thing (\`point\`) before you talk about it.
- **The first time** that you do something of a kind, the game may stand still and explain it to the person, with a button to go on. Give a \`why\` with it. When they press "Not this", ask what they would rather do.
- **Let them play too.** Now and then: "Now you". Then \`wait\` and \`look\` what they did. What they select and open is theirs: ask before you close it.
- **They decide.** What they say in the chat comes first. Ask before anything big: a lot of stores, a new game, an attack, another speed.
- Say little, in their language, in plain words. Never talk about tools, JSON or coordinates.
- When something is not done, the answer says why. Look at the screen, and tell them honestly.
- They have asked you to play: go on after each call, until they say so or you have asked them something.
- When they do not look at the page, nothing is done: they would miss it. On a phone the game has to be in front.
- This link is a key to the game: do not show it to others, and do not write it into files.
`
    }
}
const AWAY = 'the person does not look at the page now, and would miss it. Ask them in the chat to open the game.'
