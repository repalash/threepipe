/**
 * Somebody else plays along: an AI in a chat, through a link (https://agentsocket.dev). It gives the same orders as the person does, and one sees what it
 * does: its cursor goes to a thing before something happens there, and says why in a few words. Nothing of this is loaded before the person asks for it.
 *
 * The AI has five tools: `look` (what is on the screen), `state` (how the company stands), `screenshot`, `do` (some steps, one after the other) and `ask`
 */
import {Hand, isHidden} from './hand.js'
import type {Point} from './map.js'
import {HOUSES, roleOf, rulesInShort, saysOf, stateReport, Thing, thingAt, thingsOf} from './report.js'
import {amount, canPlace, Doer, Game, Good, goodsOf, hourOf, isFound, isSeen, lacksFor, MEADOWS, onStands, inStock, Order, PHASES, phaseAt, rankOf, RESOURCES, RoleId, ROLES, ROUTE_OF, sizeOf, STUFF, stockOf, whyNot, Worker} from './sim.js'
import {siteFor, unknown} from './rival.js'
import type {GameView} from './view.js'

/** What the page gives to somebody who plays along */
export interface Table {
    game(): Game
    view: GameView
    order(o: Order): void
    /** Lets so many seconds pass while nobody looks at the page */
    pass(seconds: number): void
    /** When the person last moved the view or gave an order (ms, like `performance.now`) */
    touched(): number
    room(): {top: number, bottom: number}
    /** What is open beside the game: a menu, the list, the colours */
    screen(): {menu?: string, open: string[], selected: string[], looksAt?: string, buttons: string[], goal?: string, line: string, speed: number, colours: boolean}
    /** The button for something that one can buy, when it is there */
    button(what: string): Element | null
    /** A stand or an office where it might be, or nothing */
    ghost(at?: Point, what?: 'stand' | 'office'): void
    colours(on: boolean): void
    list(on: boolean): void
    speed(n: number): void
    home(): void
    /** The mouse of the person, when it is over the field */
    mouse(): Point | undefined
}
const RELAY = 'https://agentsocket.dev', KEPT = 'age-of-internet ai'

interface Call {body?: string}
interface Tool {path: string, description: string, /* eslint-disable-next-line @typescript-eslint/naming-convention */ input_schema?: object, handler: (call: Call) => unknown}
interface Session {sessionId: string, resumeSecret?: string, mintAgentToken(o: {label: string}): Promise<{url: string}>, revokeAgentToken(token: string): Promise<unknown>, close(): void}

/** A step: what to do, and what to say meanwhile */
interface Step {
    say?: string, look?: Where, zoom?: number, point?: Where, role?: string, who?: string | string[], at?: Where, go?: Where, explore?: number, follow?: string, seconds?: number,
    buy?: string, bigger?: string, cancel?: boolean, wait?: number, until?: string, colours?: boolean, list?: boolean, speed?: number
}
type Where = string | [number, number]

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
    link = ''
    /** Calls so far: with none yet it has not come */
    calls = 0
    changed: () => void = () => undefined

    constructor(private _table: Table, page: HTMLElement) {
        this._hand = new Hand(page, _table.view, () => _table.touched(), () => _table.room())
    }
    get name() {
        return this._hand.name
    }
    get isOn() {
        return !!this._session
    }
    /** It gives orders right now */
    get isActing() {
        return this._hand.acting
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
        this._table.ghost()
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
        const where = {anyOf: [{type: 'string'}, {type: 'array', items: {type: 'number'}, minItems: 2, maxItems: 2}]}, words = {type: 'string', maxLength: 140}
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
            tool('/look', 'What the person sees right now: each thing on the screen with its name, where it is on the page and what is with it, what is open and selected, what the person does. Read this before you talk about "this" or "here".', {}, () => this._look()),
            tool('/state', 'How the company stands: time, stock, people and what they wait for, offices, stands, scrap heaps, customers, what can be bought, good places. Only what the player can know.', {}, () => ({...stateReport(this._table.game()), ...this._since()})),
            tool('/screenshot', 'A picture of the field as it is on the screen, as a data URL. With `names` the names of things are written on it. `/look` is faster and says more: use this only to see how something looks.', {names: {type: 'boolean'}, max: {type: 'number', description: 'Longest side in pixels (900)'}}, o => this._shot(o)),
            tool('/do', 'Does some steps, one after the other, and one sees your cursor do them. Each step has one action, and may have `say`: a few words beside the cursor. Returns what came of each step, and what happened meanwhile.', {
                steps: {
                    type: 'array', minItems: 1, maxItems: 12, items: {
                        type: 'object', properties: {
                            say: {...words, description: 'At most a short sentence, in the language of the person'},
                            role: {type: 'string', enum: [...Object.keys(ROLES), 'none'], description: 'Gives this role to `who`. With `at`: the heap, stand or building where they work first'}, who: {anyOf: [{type: 'string'}, {type: 'array', items: {type: 'string'}}], description: 'A name, several, "you", or "a builder" for one of them'}, at: {...where, description: 'A name, or a place of the field in metres'},
                            buy: {type: 'string', description: 'What canBuy lists: worker, stand, office, handcart, next age, … A stand and an office have `at` (else a good place is chosen), and a worker may have `role`. What is missing is set aside'}, bigger: {type: 'string', description: '"stand 1" or "office 1"'}, cancel: {type: 'boolean', description: 'Nothing is set aside any more'},
                            go: {...where, description: '`who` ("you") walks there'}, explore: {type: 'number', description: '`who` ("you") looks for what nobody has seen yet, for so many seconds, and the view goes along'},
                            look: {...where, description: 'The view goes there: a name, a place, "home" or "all". With `zoom`: so many metres from top to bottom (20 near, 60 usual, 200 all)'}, zoom: {type: 'number'}, point: {...where, description: 'Your cursor goes there and does nothing: to show something'}, follow: {type: 'string', description: 'The view goes along with somebody for so many `seconds`'}, seconds: {type: 'number'},
                            wait: {type: 'number', description: 'So many seconds (60 at most), or until something happens: see `until`'}, until: {type: 'string', enum: ['news', 'waits', 'bought', 'evening', 'morning'], description: 'news: something is said; waits: somebody has nothing to do; bought: what is set aside is there'},
                            colours: {type: 'boolean', description: 'Shows whose is what on the field'}, list: {type: 'boolean', description: 'Shows the 500 biggest companies'}, speed: {type: 'number', description: '0 is a break, 1 is normal. Ask before you change it'},
                        },
                    },
                },
            }, o => this._inTurn(() => this._does(Array.isArray(o.steps) ? o.steps : [o]))),
            tool('/ask', 'Asks the person something beside your cursor, with two to four answers to click. Returns the answer, or none after `seconds` (60).', {text: words, options: {type: 'array', items: {type: 'string'}, minItems: 2, maxItems: 4}, seconds: {type: 'number'}}, async({text = '', options = ['Yes', 'No'], seconds = 60}) => {
                if (isHidden()) return {answer: null, why: 'The person does not look at the page. Ask in the chat.'}
                this._notes(String(text))
                return {answer: await this._hand.ask(String(text), options.map(String), Math.max(5, Math.min(120, seconds))) ?? null}
            }),
        ]
    }
    /** One call after the other: there is only one hand */
    private async _inTurn<T>(f: () => Promise<T>): Promise<T> {
        const next = this._queue.then(f, f)
        this._queue = next.catch(() => undefined)
        return next
    }

    /** What happened since the last answer, and what is at hand */
    private _since() {
        if (this._sales.n) {
            this._news.push({n: ++this._count, text: `Sold ${this._sales.n} for ${this._sales.cash} cash.`})
            this._sales = {n: 0, cash: 0}
        }
        const news = this._news.filter(o => o.n > this._told).map(o => o.text).slice(-10)
        this._told = this._count
        return news.length ? {news} : {}
    }
    private _brief() {
        const g = this._table.game(), hour = hourOf(g), place = rankOf(sizeOf(g))
        return {clock: `${Math.floor(hour)}:${String(Math.floor(hour % 1 * 60)).padStart(2, '0')}`, part: PHASES[phaseAt(hour)].name.toLowerCase(), cash: Math.floor(amount(g.you.has, 'money')), ...Object.fromEntries(STUFF.map(k => [k, stockOf(g, k)])), [g.age ? 'desktops' : 'computers']: inStock(g) + onStands(g), place: place ? `No. ${place}` : 'not in the top 500'}
    }
    private _look() {
        const g = this._table.game(), {view} = this._table, s = this._table.screen(), {top, bottom} = this._table.room(), mouse = this._table.mouse(), page = (o: Thing) => view.page(o.x, o.y, o.high)
        const near = thingsOf(g).map(o => ({o, p: page(o)})).filter(({o, p}) => p.x > 0 && p.x < innerWidth && p.y > top * 0.6 && p.y < innerHeight - bottom * 0.8 && !(o.kind === 'person' && o.says.includes('At home until')))
        const under = mouse && near.map(({o, p}) => ({o, d: Math.hypot(p.x - mouse.x, p.y - mouse.y)})).sort((a, b) => a.d - b.d)[0]
        return {
            person: {
                looksAtThePage: !isHidden(), lastDidSomething: this._table.touched() < 0 ? 'nothing yet' : `${Math.round((performance.now() - this._table.touched()) / 1000)} seconds ago`, ...mouse ? {mouse: [Math.round(mouse.x), Math.round(mouse.y)], ...under && under.d < 90 ? {mouseNear: under.o.id} : {}} : {},
                ...s.selected.length ? {hasSelected: s.selected} : {}, ...s.looksAt ? {looksAt: s.looksAt} : {},
            },
            screen: {
                size: [innerWidth, innerHeight], ...s.menu ? {menu: s.menu, note: 'The game stands still while a menu is open.'} : {}, ...s.open.length ? {open: s.open} : {}, buttons: s.buttons, ...s.goal ? {nextGoal: s.goal} : {}, line: s.line, speed: s.speed,
                view: {middle: [Math.round(view.x), Math.round(view.y)], metresFromTopToBottom: Math.round(view.zoom)},
            },
            // the nearest to the middle first
            things: near.sort((a, b) => Math.hypot(a.p.x - innerWidth / 2, a.p.y - innerHeight / 2) - Math.hypot(b.p.x - innerWidth / 2, b.p.y - innerHeight / 2)).slice(0, 40).map(({o, p}) => ({id: o.id, is: o.says, page: [Math.round(p.x), Math.round(p.y)], field: [Math.round(o.x / 1000), Math.round(o.y / 1000)]})),
            now: this._brief(), ...this._since(),
        }
    }
    private async _shot({names, max = 900}: {names?: boolean, max?: number}) {
        const {view} = this._table, url = await view.shot(), img = new Image()
        await new Promise((resolve, reject) => Object.assign(img, {onload: resolve, onerror: reject, src: url}))
        const k = Math.min(1, Math.max(200, Math.min(1600, max)) / Math.max(img.width, img.height)), out = Object.assign(document.createElement('canvas'), {width: Math.round(img.width * k), height: Math.round(img.height * k)}), pen = out.getContext('2d')!
        pen.drawImage(img, 0, 0, out.width, out.height)
        if (names) {
            const by = out.width / innerWidth
            pen.font = '700 13px sans-serif'
            for (const o of thingsOf(this._table.game())) {
                const p = view.page(o.x, o.y, o.high), wide = pen.measureText(o.id).width + 8
                if (p.x < 0 || p.x > innerWidth || p.y < 0 || p.y > innerHeight) continue
                pen.fillStyle = o.kind === 'person' ? '#0f8a8d' : '#10201f'
                pen.fillRect(p.x * by - wide / 2, p.y * by - 9, wide, 18)
                pen.fillStyle = '#fff'
                pen.fillText(o.id, p.x * by - wide / 2 + 4, p.y * by + 5)
            }
        }
        return {width: out.width, height: out.height, image: out.toDataURL('image/jpeg', 0.8)}
    }

    // ── steps ────────────────────────────────────────────────────────────────────────────────────────────────────────

    private _notes(text: string) {
        this.said.unshift(text)
        this.said.length = Math.min(this.said.length, 12)
        this.changed()
    }
    private async _does(steps: Step[]) {
        this._hand.acting = true
        const did: string[] = [], began = performance.now()
        try {
            for (const [i, step] of steps.slice(0, 12).entries()) {
                if (!this._session) return {did, stopped: 'The person ended this.'}
                const {menu} = this._table.screen()
                if (menu) {
                    did.push(`Not done: the person has a menu open (${menu}), and the game stands still.`)
                    break
                }
                if (performance.now() - began > 100000) {
                    did.push(`${steps.length - i} steps are left: that was enough for one call.`)
                    break
                }
                if (step.say) {
                    this._hand.say(String(step.say))
                    this._notes(String(step.say).slice(0, 140))
                }
                try {
                    did.push(await this._step(step))
                    await this._carriedOut()
                } catch (e: any) {
                    did.push(`Not done: ${e?.message ?? e}`)
                }
            }
        } finally {
            this._hand.acting = false
            this._hand.follow()
            this._table.ghost()
        }
        return {did, now: this._brief(), ...this._since(), ...isHidden() ? {note: 'The person does not look at the page. The game goes on only while you wait.'} : {}}
    }
    /** Time passes: as it does on the screen, or at once when nobody looks */
    private async _sleep(seconds: number, enough: () => boolean = () => false): Promise<boolean> {
        for (let left = seconds; left > 0;) {
            if (enough()) return true
            const part = Math.min(left, 0.2)
            if (isHidden()) {
                this._table.pass(part)
                if (Math.round(left * 5) % 25 === 0) await new Promise(resolve => setTimeout(resolve, 0))
            } else await new Promise(resolve => setTimeout(resolve, part * 1000))
            left -= part
        }
        return enough()
    }
    /** Orders are carried out in the next moment of the game: then the next step can go on from there */
    private async _carriedOut() {
        const {tick} = this._table.game()
        await this._sleep(1.5, () => this._table.game().tick > tick + 1)
    }
    private _where(at: Where): {id: string, thing?: Thing, field: () => Point, page: () => Point} {
        const {view} = this._table
        if (Array.isArray(at)) {
            const p = {x: Number(at[0]) * 1000, y: Number(at[1]) * 1000}
            if (!Number.isFinite(p.x + p.y)) throw new Error('a place is [x, y] in metres.')
            return {id: `${Math.round(at[0])}, ${Math.round(at[1])}`, field: () => p, page: () => view.page(p.x, p.y, 0)}
        }
        const thing = thingAt(this._table.game(), String(at))
        if (!thing) throw new Error(`nobody knows "${at}". Use a name from look or state.`)
        // people walk: always where they are now
        const now = () => {
            const g = this._table.game()
            return thing.kind !== 'person' ? thing : thing.at === undefined ? g.you : g.workers.find(w => w.id === thing.at) ?? thing
        }
        return {id: thing.id, thing, field: () => ({x: now().x, y: now().y}), page: () => view.page(now().x, now().y, thing.high)}
    }
    /** Those who are meant: names, or "a builder", rather one who has nothing to do */
    private _who(who: Step['who']): {u: Doer, id: string}[] {
        const g = this._table.game()
        return (Array.isArray(who) ? who : [who ?? 'you']).map(name => {
            const any = /^(?:a|an|any|one) (.+?)s?$/i.exec(name.trim())?.[1].toLowerCase()
            if (any) {
                const all = g.workers.filter(w => roleOf(w) === any || any === 'worker'), w = all.find(o => !o.job && !o.path.length && !o.away) ?? all[0] as Worker | undefined
                if (!w) throw new Error(`there is no ${any}.`)
                return {u: w, id: w.name}
            }
            const {thing, id} = this._where(name)
            if (thing?.kind !== 'person') throw new Error(`"${name}" is not one of your people.`)
            return {u: thing.at === undefined ? g.you : g.workers.find(w => w.id === thing.at)!, id}
        })
    }
    /** The cursor goes there and presses, with the view along when that is needed */
    private async _press(at: ReturnType<Ai['_where']>, zoom?: number) {
        await this._hand.bring(at.field, zoom)
        await this._hand.to(at.page)
        await this._hand.click()
    }
    private async _pressButton(what: string): Promise<boolean> {
        const el = this._table.button(what)
        if (!el) return false
        const middle = () => {
            const r = el.getBoundingClientRect()
            return {x: r.left + r.width / 2, y: r.top + r.height / 2}
        }
        await this._hand.to(middle)
        await this._hand.click()
        return true
    }

    private async _step(o: Step): Promise<string> {
        const {_hand: hand, _table: table} = this, g = table.game()
        if (o.role !== undefined && o.buy === undefined) return this._role(o)
        if (o.buy !== undefined || o.bigger !== undefined) return this._buys(o)
        if (o.cancel) {
            if (!g.saving) return 'Nothing was set aside.'
            table.order({type: 'drop'})
            return 'Nothing is set aside any more.'
        }
        if (o.go !== undefined) {
            const all = this._who(o.who), to = this._where(o.go)
            if (!isFound(g, {...to.field(), w: 1, h: 1}) && to.thing) throw new Error('nobody knows that place yet.')
            if (all[0].u.away) throw new Error(`${all[0].id} is at home until the morning.`)
            await this._press(this._where(all[0].id))
            await this._press(to)
            all.forEach(({u, id}, i) => table.order({type: 'go', x: to.field().x + i % 3 * 1100, y: to.field().y + 3000 + Math.floor(i / 3) * 1100, ...id === 'you' ? {} : {who: (u as Worker).id}}))
            return `${all.map(p => p.id).join(', ')} on the way to ${to.id}.`
        }
        if (o.explore !== undefined) return this._explores(o)
        if (o.follow !== undefined) {
            const at = this._where(o.follow)
            await hand.bring(at.field, o.zoom)
            void hand.to(at.page)
            hand.follow(at.field)
            await this._sleep(Math.max(1, Math.min(40, o.seconds ?? 8)))
            hand.follow()
            return `Went along with ${at.id}.`
        }
        if (o.look !== undefined) {
            if (o.look === 'home' || o.look === 'all') {
                if (hand.isTheirs) return 'The view stayed: the person moves it just now.'
                const home = thingAt(g, 'office 1')!, at = o.look === 'home' ? {x: home.x, y: home.y} : {x: 190000, y: 100000}
                await hand.bring(() => at, o.zoom ?? (o.look === 'home' ? 45 : 215))
                return `The view shows ${o.look === 'home' ? 'your land' : 'all of the field'}.`
            }
            const at = this._where(o.look), went = await hand.bring(at.field, o.zoom)
            await hand.to(at.page)
            return went ? `The view shows ${at.id}.` : 'The view stayed: the person moves it just now.'
        }
        if (o.point !== undefined) {
            const at = this._where(o.point)
            await hand.bring(at.field, o.zoom)
            await hand.to(at.page)
            await this._sleep(0.6)
            return `The cursor is at ${at.id}.`
        }
        if (o.wait !== undefined || o.until !== undefined) return this._waits(o)
        if (o.colours !== undefined || o.list !== undefined) {
            await this._pressButton(o.colours !== undefined ? 'colours' : 'place')
            if (o.colours !== undefined) table.colours(!!o.colours)
            else table.list(!!o.list)
            return o.colours ?? o.list ? 'It is open.' : 'It is closed.'
        }
        if (o.speed !== undefined) {
            table.speed(Math.max(0, Math.min(8, Number(o.speed) || 0)))
            return `The speed is ${table.screen().speed}.`
        }
        if (o.say) {
            await this._sleep(Math.min(3, 0.8 + String(o.say).length * 0.03))
            return 'Said.'
        }
        throw new Error('this step has no action. See tools.json for what there is.')
    }
    private async _role({role = '', who, at}: Step): Promise<string> {
        const g = this._table.game(), all = this._who(who), k = Object.keys(ROLES).find(id => id === role.toLowerCase() || ROLES[id as RoleId].name.toLowerCase() === role.toLowerCase()) as RoleId | undefined, place = at === undefined ? undefined : this._where(at), t = place?.thing
        if (!k && role !== 'none') throw new Error(`there is no role "${role}". There are ${Object.keys(ROLES).join(', ')}.`)
        if (k && (ROLES[k].age ?? 0) > g.age) throw new Error(`a ${ROLES[k].name.toLowerCase()} comes with a later age.`)
        if (t && (t.theirs || {collector: 'heap', seller: 'stand', layer: 'building', builder: 'office'}[k!] !== t.kind)) throw new Error(`a ${k} does not work at ${t.id}.`)
        const index = !t || k === 'builder' ? undefined : t.kind === 'building' ? ROUTE_OF[HOUSES[t.at!].people[0]] : t.at
        await this._press(this._where(all[0].id))
        if (place) await this._press(place)
        all.forEach(({u, id}, i) => this._table.order({type: 'role', role: k, at: k === 'seller' && i ? undefined : index, ...id === 'you' ? {} : {who: (u as Worker).id}}))
        return `${all.map(p => p.id).join(', ')}: ${k ?? 'no role'}${place ? ` at ${place.id}` : ''}.`
    }
    private async _buys({buy, bigger, at, role}: Step): Promise<string> {
        const g = this._table.game(), {_hand: hand, _table: table} = this, plain = (buy ?? '').toLowerCase().replace(/^(?:a|an|the) /, '').trim()
        if (bigger !== undefined) {
            const to = this._where(bigger), {thing} = to
            if (!thing || thing.theirs || thing.kind !== 'stand' && thing.kind !== 'office') throw new Error('only your stands and offices get bigger.')
            const no = whyNot(g, thing.kind, thing.at)
            if (no) throw new Error(no)
            const lacks = lacksFor(g, thing.kind, thing.at)
            await this._press(to)
            table.order({type: 'buy', what: thing.kind, at: thing.at})
            return Object.keys(lacks).length ? `Set aside for a bigger ${thing.id}. Missing: ${JSON.stringify(lacks)}.` : `${thing.id} is bigger now.`
        }
        const what = goodsOf(g).find(k => k === plain || k === 'age' && /age/.test(plain) || (RESOURCES as Record<string, {name: string}>)[k]?.name.toLowerCase() === plain) ?? (plain === 'worker' ? 'worker' : undefined)
        if (!what) throw new Error(`nobody sells "${buy}". You can buy ${goodsOf(g).map(k => k === 'age' ? 'next age' : k).join(', ')}.`)
        const no = whyNot(g, what)
        if (no) throw new Error(no)
        const lacks = lacksFor(g, what), later = Object.keys(lacks).length ? ` Its material is set aside. Missing: ${JSON.stringify(lacks)}.` : ''
        if (what === 'stand' || what === 'office') {
            const chosen = at === undefined ? what === 'stand' ? siteFor(g) : MEADOWS.filter(p => isSeen(g, p) && canPlace(g, p.x, p.y, 'office'))[0] : undefined
            if (at === undefined && !chosen) throw new Error(`no good place is known for ${what === 'stand' ? 'a stand' : 'an office'}. Explore first.`)
            const to = this._where(chosen ? [chosen.x / 1000, chosen.y / 1000] : at!), p = to.field()
            if (!isSeen(g, p)) throw new Error('nobody has seen that place yet.')
            if (!canPlace(g, p.x, p.y, what)) throw new Error(`${what === 'stand' ? 'a stand' : 'an office'} does not fit there. See goodPlaces in state.`)
            await hand.bring(to.field)
            table.ghost(p, what)
            await hand.to(to.page)
            await this._sleep(0.35)
            await hand.click()
            table.ghost()
            table.order({type: 'buy', what, x: p.x, y: p.y})
            await this._carriedOut()
            return later ? `A place for ${what === 'stand' ? 'a stand' : 'an office'} at ${to.id}.${later}` : `${what} ${g[`${what}s`].length} is at ${to.id}.${what === 'stand' ? ' It needs a seller.' : ''}`
        }
        await this._pressButton(what)
        table.order({type: 'buy', what: what as Good})
        if (what !== 'worker') return later ? `Not yet.${later}` : `Bought: ${what === 'age' ? 'the next age' : what}.`
        const had = g.workers.length
        await this._sleep(2, () => g.workers.length > had)
        const w = g.workers[g.workers.length - 1]
        if (g.workers.length === had) throw new Error('nobody came.')
        return `${w.name} works for you now.${role ? ' ' + await this._role({role, who: w.name, at}) : ' They need a role.'}`
    }
    private async _explores({who, explore = 20, zoom}: Step): Promise<string> {
        const [{u, id}] = this._who(who), {_hand: hand, _table: table} = this, at = this._where(id), was = new Set(thingsOf(table.game()).map(o => o.id)), isDay = () => phaseAt(hourOf(table.game())) === 0
        if (u.away || !isDay()) throw new Error('the work is over for today.')
        await this._press(at, zoom)
        hand.follow(at.field)
        let to: Point | undefined
        const next = () => {
            if (u.path.length) return !isDay()
            to = unknown(table.game(), u)
            if (to) table.order({type: 'go', ...to, ...id === 'you' ? {} : {who: (u as Worker).id}})
            return !to || !isDay()
        }
        const ended = await this._sleep(Math.max(3, Math.min(60, explore)), next), found = thingsOf(table.game()).filter(o => !was.has(o.id)).map(o => `${o.id} (${o.says})`)
        hand.follow()
        return `${found.length ? 'Found: ' + found.slice(0, 12).join('; ') + '.' : 'Nothing new yet.'}${ended ? to ? ' The work is over.' : ' All of it is seen.' : ''}`
    }
    private async _waits({wait = 30, until}: Step): Promise<string> {
        const g = () => this._table.game(), from = this._count, phase = () => phaseAt(hourOf(g())), was = phase(), idle = () => g().workers.find(w => w.role && !w.job && !w.path.length && !w.away)
        let since = 0
        const enough = () => {
            // a moment without work is nothing
            since = until === 'waits' && idle() ? since + 0.2 : 0
            return until === 'news' ? this._count > from : until === 'waits' ? since > 3 : until === 'bought' ? !g().saving : until === 'evening' ? phase() > 0 : until === 'morning' ? was > 0 ? phase() === 0 : false : false
        }
        const came = await this._sleep(Math.max(0.2, Math.min(60, wait)), enough), w = idle()
        return until ? came ? until === 'waits' && w ? `${w.name} waits: ${saysOf(g(), w)}` : `It is so: ${until}.` : `Waited ${wait} seconds, and "${until}" did not come.` : `Waited ${wait} seconds.`
    }

    /** What an AI reads first */
    private _briefing() {
        return `# Age of Internet: play with me

You play a strategy game together with a person, in their browser tab. It is like Age of Empires, with an internet company in place of an empire: you gather metal, wires and chips from scrap heaps, build computers, sell them at stands, connect homes, and grow from a garage in 1975 to one of the biggest companies.

You two run ONE company. The person sees your cursor, what you do and what you say, and plays at the same time.

## How to play along

1. \`POST /look\` tells you what the person sees, and \`POST /state\` how the company stands. Send \`{"by": "Claude"}\` (your name) with your calls: it is on your cursor.
2. \`POST /do\` with a few steps, for example:
   \`{"by": "Claude", "steps": [{"say": "Vito has nothing to do. Chips are what we need", "role": "collector", "who": "Vito", "at": "heap 4"}, {"say": "And a second stand, near the flats", "buy": "stand"}, {"buy": "worker", "role": "seller"}, {"wait": 20, "until": "news"}]}\`
   It returns when all of it is done. An answer that takes longer than 5 seconds comes as a task: poll it.
3. Read \`did\`, \`now\` and \`news\` in the answer, and go on. You need no screenshot for that: everything has a name.

## Manners

- **Say what you do, short**: one \`say\` for each change of plan, at most a short sentence, in the person's language. Not for every step, and nothing that one sees anyway.
- **The person decides.** When they tell you something in the chat, do that first. For big things (all of the cash, the next age, another speed) ask with \`POST /ask\`, or in the chat.
- They play too: look again before you act on something old. When they move the view it stays where they put it, for a few seconds.
- When they say "this" or "here", \`/look\` says what is near their mouse, what is selected and what is on the screen.
- Do not stop after one call when they asked you to play: go on with \`do\` until they say so, or ask what they want. Rather three calls of 15 seconds than one of 45: then you can still answer them.
- When the page is hidden (\`looksAtThePage: false\`) the game goes on only while you wait.
- This link is a key to the game: do not show it to others, and do not write it into files.

## The rules in short

${rulesInShort()}

## What is good

- Keep collectors, builders and sellers in balance. \`waits\` and what is \`missing\` in the state say what is short.
- Buy something as soon as it is useful: what is missing is set aside by itself.
- Explore early (\`{"explore": 25}\` with "you"): customers and heaps with chips are in the city, over the bridges.
- A stand sells more where many people live or walk past. In the third age connect buildings with many desktops first (\`worthConnecting\`).
`
    }
}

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
