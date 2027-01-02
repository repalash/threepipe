/**
 * The hand of somebody else who plays along: a cursor that moves like a person moves one, with a few words beside it, and the view that goes along. It
 * knows nothing of the rules. Whoever sits at the screen comes first: when they move the view, it stays where they put it
 */
export interface Point {x: number, y: number}
/** A place of the land (metres) */
export interface Place {x: number, z: number}
/** The land as one sees it: whoever has a camera over some ground can give this */
export interface AgentField {
    canvas: HTMLElement
    /** The place as a point of the page; `high` over the ground */
    page(at: Place, high?: number): Point
    /** The place at a point of the page */
    ground(p: Point): Place | null
    /** What is looked at, and from how far. Setting it moves the view at once */
    view: Place & {far: number}
    /** Nearest and farthest */
    range: [number, number]
}

const STYLE = `
#agent-hand { position: fixed; z-index: 60; left: 0; top: 0; pointer-events: none; transition: opacity .8s; font: 500 15px/1.3 system-ui, sans-serif; }
#agent-hand[hidden] { display: none; }
#agent-hand svg { width: 28px; height: 32px; transform-origin: 4px 3px; filter: drop-shadow(0 2px 3px #0005); }
#agent-hand .words { position: absolute; left: 22px; top: 26px; width: max-content; max-width: 260px; background: #6b4fd8; color: #fff; border-radius: 4px 14px 14px 14px; padding: 5px 12px 7px; box-shadow: 0 3px 10px #0004; }
#agent-hand .words b { font-size: 12px; font-weight: 750; opacity: .85; display: block; } #agent-hand .words span:empty { display: none; } #agent-hand .dots span { letter-spacing: 2px; line-height: .8; }
#agent-hand .left { left: auto; right: 6px; border-radius: 14px 4px 14px 14px; } #agent-hand .up { top: auto; bottom: 6px; border-radius: 14px 14px 14px 4px; } #agent-hand .left.up { border-radius: 14px 14px 4px 14px; }
#agent-hand .lesson { max-width: 330px; padding: 10px 15px 12px; font-size: 16px; } #agent-hand .lesson b { font-size: 19px; opacity: 1; margin-bottom: 2px; }
#agent-hand .choices { display: flex; flex-wrap: wrap; gap: 6px; } #agent-hand .choices:not(:empty) { margin: 7px 0 3px; }
#agent-hand .choices button { pointer-events: auto; background: #fff; color: #3b2a92; border: 0; border-radius: 9px; min-height: 40px; padding: 0 14px; font: 700 14px system-ui, sans-serif; }
.agent-press { position: fixed; z-index: 59; left: -14px; top: -14px; width: 28px; height: 28px; border-radius: 50%; border: 3px solid #6b4fd8; pointer-events: none; animation: agent-press .6s ease-out forwards; }
@keyframes agent-press { from { scale: .3; opacity: 1; } to { scale: 1.7; opacity: 0; } }
.agent-shown { box-shadow: 0 0 0 4px #6b4fd8, 0 0 0 9px #6b4fd855 !important; }
`

/** Slow at both ends, like a hand */
const ease = (t: number) => t * t * t * (10 + t * (6 * t - 15))
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
/** Nobody looks: then nothing has to be shown, and things take no time */
export const isHidden = () => document.hidden

export class AgentHand {
    protected _el: HTMLElement
    protected _style = document.createElement('style')
    protected _arrow: HTMLElement
    protected _words: HTMLElement
    protected _choices: HTMLElement
    protected _at: Point = {x: innerWidth + 60, y: innerHeight * 0.4}
    /** What it points at, as a point of the page. It goes along when that moves */
    protected _target?: () => Point
    protected _way?: {from: Point, t: number, lasts: number, bend: number, done: () => void}
    protected _view?: {from: AgentField['view'], to: () => AgentField['view'], t: number, lasts: number, since: number, done: (went: boolean) => void}
    protected _follows?: {at: () => Place, since: number}
    protected _tilt = 0
    protected _time = 0
    protected _said = {at: -99, text: '', lasts: 0}
    /** When it was last busy (s of its own clock) */
    protected _busy = 0
    /** A call is running */
    acting = false
    name = 'AI'
    /** What it explains, in place of its name */
    protected _title = ''
    /** Ends the question that it asks now, without an answer */
    protected _asks?: () => void
    /** So far its words are moved to be on the page */
    protected _shift = [0, 0]

    /** `touched` says when the person last moved the view, and `room` how much of the page is covered at the top and at the bottom */
    constructor(protected _page: HTMLElement, protected _field: AgentField, protected _touched: () => number, protected _room: () => {top: number, bottom: number}) {
        this._style.textContent = STYLE
        document.head.append(this._style)
        this._el = _page.appendChild(document.createElement('div'))
        this._el.id = 'agent-hand'
        this._el.hidden = true
        this._el.innerHTML = '<svg viewBox="0 0 28 32" aria-hidden="true"><path d="M3 2l21 15.500-9.200 1.300 5.300 9.600-4.300 2.200-5.200-9.700L3 27z" fill="#6b4fd8" stroke="#fff" stroke-width="2.200" stroke-linejoin="round"/></svg><div class="words" role="status"><b></b><span></span><div class="choices"></div></div>'
        this._arrow = this._el.querySelector('svg') as unknown as HTMLElement
        this._words = this._el.querySelector('.words')!
        this._choices = this._el.querySelector('.choices')!
    }

    dispose() {
        this._el.remove()
        this._style.remove()
    }
    show(on: boolean) {
        this._el.hidden = !on
        if (on) this._busy = this._time
        this._follows = undefined
        if (on) return
        // it goes: nobody waits for an answer, or for it to arrive
        this._asks?.()
        this.halt()
        this._at = {x: innerWidth + 60, y: innerHeight * 0.4}
    }
    /** Ends the way that it is on, and the one of the view. No frame comes to a page that nobody looks at, so they would never end */
    halt() {
        this._view?.done(false)
        this._way?.done()
    }
    /** Where it is on the page */
    get at(): Point { return {...this._at} }
    get isShown() {
        return !this._el.hidden
    }

    /** A few words beside the cursor. They stay as long as one needs to read them */
    say(text: string, longest = 140) {
        this._said = {at: this._time, text: text.slice(0, longest), lasts: clamp(1.8 + text.length * 0.065, 3, 9)}
        this._busy = this._time
    }
    /** A question with answers to click */
    ask(text: string, options: string[], seconds: number, longest = 140): Promise<string | undefined> {
        if (this._el.hidden) return Promise.resolve(undefined)
        this.say(text, longest)
        this._said.lasts = seconds
        return new Promise(resolve => {
            const end = (answer?: string) => {
                clearTimeout(timer)
                this._asks = undefined
                this._choices.replaceChildren()
                this._said.lasts = 0
                resolve(answer)
            }
            const timer = setTimeout(() => end(), seconds * 1000)
            this._asks = end
            this._choices.replaceChildren(...options.slice(0, 4).map(o => {
                const b = Object.assign(document.createElement('button'), {type: 'button', textContent: o.slice(0, 40)})
                b.onclick = () => end(o)
                return b
            }))
        })
    }

    /** Explains something, and waits until the person has read it. Nothing: they did not answer */
    async explain(title: string, text: string): Promise<'go' | 'no' | 'quiet' | undefined> {
        const NAMES = {go: 'Go on', no: 'Not this', quiet: 'Explain nothing more'} as const
        this._title = title
        this._words.classList.add('lesson')
        const answer = await this.ask(text, Object.values(NAMES), 240, 400)
        this._words.classList.remove('lesson')
        this._title = ''
        return (Object.keys(NAMES) as (keyof typeof NAMES)[]).find(k => NAMES[k] === answer)
    }

    /** Goes there, and stays with it. Done when it is there */
    to(target: () => Point): Promise<void> {
        this._way?.done()
        this._busy = this._time
        this._target = target
        const from = {...this._at}, p = this._shown(target()), far = Math.hypot(p.x - from.x, p.y - from.y)
        if (this._el.hidden || isHidden() || far < 3) {
            this._at = p
            return Promise.resolve()
        }
        return new Promise(resolve => this._way = {
            from, t: 0, lasts: clamp(0.4 + far * 0.0009, 0.45, 1.2), bend: clamp(far * 0.13, 6, 90) * (p.x > from.x === p.y > from.y ? 1 : -1), done: () => {
                this._way = undefined
                resolve()
            },
        })
    }
    /** Presses the button: a ring spreads from it */
    async click() {
        if (isHidden()) return
        this._arrow.animate([{transform: 'scale(1)'}, {transform: 'scale(.78)'}, {transform: 'scale(1)'}], {duration: 220, easing: 'ease-out'})
        const ring = this._page.appendChild(Object.assign(document.createElement('i'), {className: 'agent-press'}))
        ring.style.transform = `translate(${this._at.x}px, ${this._at.y}px)`
        setTimeout(() => ring.remove(), 600)
        await new Promise(resolve => setTimeout(resolve, 240))
    }

    /** One sees this point of the page, and nothing covers it */
    protected _isFree(p: Point) {
        const {top, bottom} = this._room()
        return p.x > 50 && p.x < innerWidth - 70 && p.y > top + 20 && p.y < innerHeight - bottom - 20
    }
    /** On the page, also when what it points at is not */
    protected _shown(p: Point): Point {
        const {top, bottom} = this._room()
        return {x: clamp(p.x, 14, innerWidth - 30), y: clamp(p.y, Math.min(top, p.y < top ? 14 : top), innerHeight - Math.min(bottom, 24))}
    }
    /** The person moved the view a moment ago: it is theirs */
    get isTheirs() {
        return performance.now() - this._touched() < 5000
    }
    /**
     * Brings a place into sight, and says whether it did. If one sees it already nothing moves, unless it is to be seen from so `far`.
     * On a long way it goes up first and comes down again
     */
    bring(at: () => Place, far?: number): Promise<boolean> {
        const f = this._field, v = f.view, [near, most] = f.range
        this._follows = undefined
        if (far === undefined && this._isFree(f.page(at()))) return Promise.resolve(true)
        if (this._el.hidden || this.isTheirs && !isHidden()) return Promise.resolve(false)
        this._view?.done(false)
        const goal = () => ({...at(), far: clamp(far ?? v.far, near, most)})
        if (isHidden()) {
            f.view = goal()
            return Promise.resolve(true)
        }
        const to = goal(), way = Math.hypot(to.x - v.x, to.z - v.z) / Math.max(v.far, to.far) + Math.abs(Math.log(to.far / v.far))
        return new Promise(resolve => this._view = {
            from: {...v}, to: goal, t: 0, lasts: clamp(0.55 + way * 0.7, 0.6, 2.2), since: performance.now(), done: went => {
                this._view = undefined
                resolve(went)
            },
        })
    }
    /** The view stays with somebody who walks, until something else is brought or the person moves it */
    follow(at?: () => Place) {
        this._follows = at && !this.isTheirs ? {at, since: performance.now()} : undefined
    }

    /** Once in every frame */
    draw(dt: number) {
        this._time += dt
        const f = this._field
        if (this._view) {
            const k = this._view, to = k.to()
            if (this._touched() > k.since) k.done(false)
            else {
                k.t = Math.min(1, k.t + dt / k.lasts)
                const e = ease(k.t), way = Math.hypot(to.x - k.from.x, to.z - k.from.z) / Math.max(k.from.far, to.far)
                f.view = {x: k.from.x + (to.x - k.from.x) * e, z: k.from.z + (to.z - k.from.z) * e, far: Math.min(f.range[1], k.from.far * (to.far / k.from.far) ** e * (1 + clamp(way - 0.8, 0, 1.4) * 0.6 * Math.sin(Math.PI * e)))}
                if (k.t >= 1) k.done(true)
            }
        } else if (this._follows) {
            if (this._touched() > this._follows.since) this._follows = undefined
            else {
                const p = this._follows.at(), v = f.view, k = 1 - Math.exp(-dt * 2.2)
                f.view = {x: v.x + (p.x - v.x) * k, z: v.z + (p.z - v.z) * k, far: v.far}
            }
        }
        if (this._el.hidden) return
        const was = this._at
        if (this._way && this._target) {
            const w = this._way, p = this._shown(this._target())
            w.t = Math.min(1, w.t + dt / w.lasts)
            const e = ease(w.t), dx = p.x - w.from.x, dy = p.y - w.from.y, far = Math.hypot(dx, dy) || 1, side = Math.sin(Math.PI * e) * w.bend
            this._at = {x: w.from.x + dx * e - dy / far * side, y: w.from.y + dy * e + dx / far * side}
            if (w.t >= 1) w.done()
        } else if (this._target) this._at = this._shown(this._target())
        else this._at = {x: Math.min(was.x, innerWidth - 40), y: was.y}
        if (this.acting) this._busy = this._time
        // it leans a little into the way, and breathes while it waits
        const speed = (this._at.x - was.x) / Math.max(dt, 0.001), rests = this._time - this._busy
        this._tilt += (clamp(speed * 0.012, -14, 14) - this._tilt) * Math.min(1, dt * 9)
        const bob = this._way ? 0 : Math.sin(this._time * 2.1) * 2.5
        this._el.style.transform = `translate(${this._at.x.toFixed(1)}px, ${(this._at.y + bob).toFixed(1)}px)`
        this._arrow.style.rotate = `${this._tilt.toFixed(1)}deg`
        this._el.style.opacity = rests > 45 ? '.4' : '1'
        this._write(rests)
    }
    protected _write(rests: number) {
        const {at, text, lasts} = this._said, age = this._time - at, talks = age < lasts, dots = !talks && rests > 0.8 && rests < 45
        const [name, line] = [this._words.children[0], this._words.children[1]] as HTMLElement[]
        // letter by letter, faster than one reads
        const now = talks ? this._title ? text : text.slice(0, Math.ceil(age * 55)) : dots ? '•'.repeat(1 + Math.floor(this._time * 2.5) % 3) : ''
        if (name.textContent !== (this._title || this.name)) name.textContent = this._title || this.name
        if (line.textContent !== now) line.textContent = now
        this._words.classList.toggle('dots', dots)
        // on the side where there is room, by how long it will be and not by how much of it is there
        const wide = this._title ? 320 : Math.min(260, 60 + text.length * 7.5)
        this._words.classList.toggle('left', this._at.x + wide + 40 > innerWidth)
        this._words.classList.toggle('up', this._at.y + (this._title ? 230 : 130) > innerHeight - (this._title ? 0 : this._room().bottom))
        // all of it is on the page, also on a narrow one
        const r = this._words.getBoundingClientRect(), [x, y] = this._shift, left = r.left - x, top = r.top - y
        this._shift = [Math.max(8 - left, Math.min(0, innerWidth - 8 - left - r.width)), Math.max(8 - top, Math.min(0, innerHeight - 8 - top - r.height))]
        this._words.style.translate = `${this._shift[0].toFixed(1)}px ${this._shift[1].toFixed(1)}px`
    }
}
