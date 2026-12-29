import {FLAG, LEVEL, type Level} from './level.js'

// The game itself: what is solid, how the hero moves, what hurts and what is won. No picture and no sound here: what happens
// is told in `events`, and view.ts and sound.ts make it seen and heard. One unit is one block; x to the right, y up.

export interface Input {left: boolean, right: boolean, jump: boolean}
export type GameEvent =
    | {type: 'jump' | 'land' | 'step' | 'turn', x: number, y: number, power: number}
    | {type: 'coin' | 'star' | 'heart' | 'spring' | 'bump' | 'checkpoint' | 'crumble', x: number, y: number, id: number}
    | {type: 'stomp', x: number, y: number, id: number, chain: number}
    | {type: 'hurt' | 'die' | 'respawn' | 'win', x: number, y: number}

/** Something one stands on. `top` only: it is passed from below and from the sides */
export interface Solid {x0: number, x1: number, y0: number, y1: number, top?: boolean, kind: 'ground' | 'crate' | 'mover' | 'plank', id: number, dx: number, dy: number, off?: boolean}
export interface Walker {x: number, y: number, home: [number, number], speed: number, face: number, flat: number, gone: boolean, fly?: {high: number, wide: number, at: number}}

// how it feels
const RUN = 6.4, SPEED_UP = 46, SLOW_DOWN = 58, TURN = 92, IN_AIR = 34
const HIGH = 2.55, UP = 0.37, GRAVITY = 2 * HIGH / UP ** 2, JUMP = 2 * HIGH / UP
const FALL = 1.55, CUT = 2.6, HANG = 0.55, FASTEST = 15
/** a jump just after the edge, or just before the ground, counts */
const LATE = 0.1, EARLY = 0.13
const WIDE = 0.26, TALL = 0.8
export const STEP = 1 / 120

const near = (a: number, b: number, d: number) => Math.abs(a - b) < d

export class Game {
    readonly level: Level = LEVEL
    solids: Solid[] = []
    walkers: Walker[] = []
    /** per coin, star, heart, crate: taken (or bumped) */
    coins = new Set<number>()
    stars = new Set<number>()
    hearts = new Set<number>()
    crates = new Set<number>()
    /** seconds since a plank was stepped on, by its id */
    planks = new Map<number, number>()
    checkpoint = -1
    events: GameEvent[] = []

    x = 0
    y = 0
    vx = 0
    vy = 0
    face = 1
    ground: Solid | undefined
    health = 3
    /** seconds left that nothing hurts */
    safe = 0
    time = 0
    state: 'play' | 'dead' | 'won' = 'play'
    /** seconds in this state */
    since = 0
    deaths = 0
    /** the picture stands still for a moment on a hit */
    hold = 0

    private _late = 0
    private _early = 0
    private _held = false
    private _rising = false
    private _walked = 0
    private _chain = 0

    constructor() { this.restart() }

    /** From the start, with everything back */
    restart() {
        this.coins.clear()
        this.stars.clear()
        this.hearts.clear()
        this.crates.clear()
        this.checkpoint = -1
        this.time = this.deaths = this._clock = 0
        this._build()
        this._place()
    }
    private _build() {
        const {islands, crates, movers, planks, walkers, fliers} = this.level
        let id = 0
        const s = (x0: number, x1: number, y0: number, y1: number, kind: Solid['kind'], n = id++, top = false): Solid => ({x0, x1, y0, y1, kind, id: n, top, dx: 0, dy: 0})
        this.solids = [
            // (as thick as it looks: its ends are one block, its middle two)
            ...islands.flatMap(([x0, x1, y]) => [s(x0, x1, y - 1, y, 'ground'), ...x1 - x0 > 4 ? [s(x0 + 2, x1 - 2, y - 2, y, 'ground')] : []]),
            ...crates.map(([x, y], i) => s(x - 0.45, x + 0.45, y, y + 0.9, 'crate', i)),
            ...movers.map((m, i) => s(m.from[0] - m.wide / 2, m.from[0] + m.wide / 2, m.from[1] - 0.4, m.from[1], 'mover', i, true)),
            ...planks.map(([x, y], i) => s(x - 0.95, x + 0.95, y - 0.35, y, 'plank', i, true)),
        ]
        this.planks.clear()
        this.walkers = [
            ...walkers.map(([x, y, a, b]) => ({x, y, home: [a, b] as [number, number], speed: 1.5, face: -1, flat: 0, gone: false})),
            ...fliers.map(([x, y, wide, high]) => ({x, y, home: [x - wide, x + wide] as [number, number], speed: 1.7, face: -1, flat: 0, gone: false, fly: {high, wide, at: y}})),
        ]
    }
    private _place() {
        const [x, y] = this.checkpoint < 0 ? this.level.start : this.level.checkpoints[this.checkpoint]
        Object.assign(this, {x: x + (this.checkpoint < 0 ? 0 : 0.9), y, vx: 0, vy: 0, face: 1, ground: undefined, health: 3, safe: 0, state: 'play', since: 0, hold: 0, _late: 0, _early: 0, _rising: false, _chain: 0})
    }

    /** One small step in time ({@link STEP}) */
    step(input: Input) {
        const dt = STEP
        if (this.hold > 0) { this.hold -= dt; if (input.jump && !this._held) this._early = EARLY; this._held = input.jump; return }
        this.since += dt
        if (this.state === 'play') this.time += dt
        this._moveWorld(dt)
        if (this.state === 'dead') {
            this.vy = Math.max(-FASTEST, this.vy - GRAVITY * dt)
            this.y += this.vy * dt
            if (this.since > 1.15) {
                this._build()
                this._place()
                this._say({type: 'respawn', x: this.x, y: this.y})
            }
            return
        }
        this._run(this.state === 'won' ? {left: false, right: false, jump: false} : input, dt)
        this._meet()
    }
    private _say(e: GameEvent) { this.events.push(e) }

    private _run(input: Input, dt: number) {
        this.safe = Math.max(0, this.safe - dt)
        const pressed = input.jump && !this._held
        this._held = input.jump
        this._early = pressed ? EARLY : Math.max(0, this._early - dt)
        this._late = this.ground ? LATE : Math.max(0, this._late - dt)

        // sideways: quick off the mark, quicker to turn round
        const go = (input.right ? 1 : 0) - (input.left ? 1 : 0), want = go * RUN, back = go !== 0 && this.vx * go < -0.5
        const rate = !this.ground ? go ? IN_AIR : IN_AIR * 0.45 : back ? TURN : go ? SPEED_UP : SLOW_DOWN
        if (back && this.ground && go !== this.face && Math.abs(this.vx) > 4) this._say({type: 'turn', x: this.x, y: this.y, power: 1})
        this.vx += Math.max(-rate * dt, Math.min(rate * dt, want - this.vx))
        if (go) this.face = go

        // up and down
        if (this._early > 0 && this._late > 0) {
            this.vy = JUMP + Math.max(0, this.ground?.dy ?? 0) / dt * 0.6
            this._early = this._late = 0
            this._rising = true
            this.ground = undefined
            this._say({type: 'jump', x: this.x, y: this.y, power: 1})
        }
        if (this.vy <= 0) this._rising = false
        const cut = this._rising && !input.jump, hang = !this.ground && Math.abs(this.vy) < 1.7 && input.jump
        this.vy = Math.max(-FASTEST, this.vy - GRAVITY * (cut ? CUT : hang ? HANG : this.vy < 0 ? FALL : 1) * dt)

        // what one stands on takes one along
        if (this.ground) {
            this.x += this.ground.dx
            this.y += this.ground.dy
        }
        const was = this.ground, fell = this.vy
        this._sideways(this.vx * dt)
        this._upDown(this.vy * dt)
        if (this.ground && !was && fell < -2) this._say({type: 'land', x: this.x, y: this.y, power: Math.min(1, -fell / FASTEST)})
        if (this.ground) {
            this._chain = 0
            this._walked += Math.abs(this.vx) * dt
            if (this._walked > 1.05) { this._walked = 0; this._say({type: 'step', x: this.x, y: this.y, power: Math.abs(this.vx) / RUN}) }
        }
        if (this.y < this.level.bottom) this._die(false)
    }
    private _hits(s: Solid, x = this.x, y = this.y) { return !s.off && x + WIDE > s.x0 && x - WIDE < s.x1 && y + TALL > s.y0 && y < s.y1 }
    private _sideways(d: number) {
        this.x += d
        for (const s of this.solids) {
            if (s.top || !this._hits(s)) continue
            // a low step is no wall
            if (this.vy <= 0 && s.y1 - this.y < 0.22 && !this.solids.some(o => o !== s && !o.top && this._hits(o, this.x, s.y1 + 0.001))) { this.y = s.y1; continue }
            this.x = d > 0 ? s.x0 - WIDE - 1e-4 : s.x1 + WIDE + 1e-4
            this.vx = 0
        }
        this.x = Math.max(this.level.start[0] - 2.6, this.x)
    }
    private _upDown(d: number) {
        const from = this.y
        this.y += d
        this.ground = undefined
        for (const s of this.solids) {
            if (!this._hits(s)) continue
            if (s.top && (d > 0 || from < s.y1 - Math.max(0, s.dy) - 0.03)) continue
            if (d <= 0 && from >= s.y0) {
                this.y = s.y1
                this.vy = 0
                this.ground = s
                if (s.kind === 'plank' && !this.planks.has(s.id)) { this.planks.set(s.id, 0); this._say({type: 'crumble', x: (s.x0 + s.x1) / 2, y: s.y1, id: s.id}) }
            } else if (d > 0) {
                // the corner of a block over the head: past it, rather than against it
                const right = this.x + WIDE - s.x0, left = s.x1 - this.x + WIDE
                if (right < 0.2 && !this._blocked(s.x0 - WIDE - 1e-3)) { this.x = s.x0 - WIDE - 1e-3; continue }
                if (left < 0.2 && !this._blocked(s.x1 + WIDE + 1e-3)) { this.x = s.x1 + WIDE + 1e-3; continue }
                this.y = s.y0 - TALL - 1e-4
                this.vy = -1
                this._rising = false
                if (s.kind === 'crate') this._bump(s)
            }
        }
    }
    private _blocked(x: number) { return this.solids.some(s => !s.top && this._hits(s, x)) }
    private _bump(s: Solid) {
        const x = (s.x0 + s.x1) / 2
        this._say({type: 'bump', x, y: s.y0, id: s.id})
        if (!this.crates.has(s.id)) {
            this.crates.add(s.id)
            this._say({type: 'coin', x, y: s.y1 + 0.4, id: -1 - s.id})
        }
        // who stands on it is thrown off
        for (const w of this.walkers) if (!w.gone && !w.flat && near(w.x, x, 0.8) && near(w.y, s.y1, 0.2)) this._squash(w)
    }
    private _squash(w: Walker) {
        w.flat = 1e-3
        this._chain++
        this._say({type: 'stomp', x: w.x, y: w.y, id: this.walkers.indexOf(w), chain: this._chain})
    }

    private _moveWorld(dt: number) {
        const t = this._clock += dt
        for (const s of this.solids) {
            s.dx = s.dy = 0
            if (s.kind === 'mover') {
                const m = this.level.movers[s.id], k = 0.5 - 0.5 * Math.cos(Math.min(1, Math.max(0, wave(t / m.time + m.shift) * 1.24 - 0.12)) * Math.PI)
                const x = m.from[0] + (m.to[0] - m.from[0]) * k - m.wide / 2, y = m.from[1] + (m.to[1] - m.from[1]) * k
                s.dx = x - s.x0
                s.dy = y - s.y1
                s.x0 += s.dx; s.x1 += s.dx; s.y0 += s.dy; s.y1 += s.dy
            } else if (s.kind === 'plank' && this.planks.has(s.id)) {
                const on = this.planks.get(s.id)! + dt, home = this.level.planks[s.id][1]
                this.planks.set(s.id, on)
                s.off = on > 0.62
                if (on > 3.2) { this.planks.delete(s.id); s.off = false; s.y1 = home; s.y0 = home - 0.35 }
            }
        }
        for (const w of this.walkers) {
            if (w.gone) continue
            if (w.flat) { w.flat += dt; if (w.flat > 0.55) w.gone = true; continue }
            w.x += w.speed * w.face * dt
            if (w.x < w.home[0]) w.face = 1
            else if (w.x > w.home[1]) w.face = -1
            if (w.fly) w.y = w.fly.at + Math.sin(t * 2.1 + w.fly.at) * w.fly.high
        }
    }
    private _clock = 0
    /** seconds the world has moved, for what turns and floats */
    get clock() { return this._clock }

    /** where a saw is */
    saw(i: number): [number, number] {
        const [x, y, wide, high, time] = this.level.saws[i], a = this._clock / time * Math.PI * 2
        return [x + Math.sin(a) * wide, y + Math.cos(a) * high]
    }

    private _meet() {
        if (this.state !== 'play') return
        const {level, x} = this, mid = this.y + TALL / 2
        level.coins.forEach(([cx, cy], i) => { if (!this.coins.has(i) && near(cx, x, 0.55) && near(cy, mid, 0.68)) { this.coins.add(i); this._say({type: 'coin', x: cx, y: cy, id: i}) } })
        level.stars.forEach(([cx, cy], i) => { if (!this.stars.has(i) && near(cx, x, 0.62) && near(cy, mid, 0.75)) { this.stars.add(i); this.hold = 0.12; this._say({type: 'star', x: cx, y: cy, id: i}) } })
        level.hearts.forEach(([cx, cy], i) => { if (!this.hearts.has(i) && this.health < 3 && near(cx, x, 0.55) && near(cy, mid, 0.7)) { this.hearts.add(i); this.health++; this._say({type: 'heart', x: cx, y: cy, id: i}) } })
        level.checkpoints.forEach(([cx, cy], i) => { if (i > this.checkpoint && near(cx, x, 0.7) && near(cy, this.y, 2)) { this.checkpoint = i; this.health = 3; this._say({type: 'checkpoint', x: cx, y: cy, id: i}) } })
        level.springs.forEach(([sx, sy, power], i) => {
            if (!near(sx, x, 0.55) || this.vy > 0.1 || this.y > sy + 0.5 || this.y < sy - 0.1) return
            this.y = sy + 0.5
            this.vy = power
            this.ground = undefined
            this._rising = false
            this._late = 0
            this._say({type: 'spring', x: sx, y: sy, id: i})
        })
        for (const w of this.walkers) {
            if (w.gone || w.flat || !near(w.x, x, 0.68) || this.y > w.y + 0.72 || this.y + TALL < w.y) continue
            if (this.vy < -0.5 && this.y > w.y + 0.22) {
                this._squash(w)
                this.hold = 0.06
                this.y = w.y + 0.72
                this.vy = this._held ? JUMP * 1.02 : JUMP * 0.66
                this._rising = this._held
                this.ground = undefined
            } else this._hurt(w.x)
        }
        for (const [sx, sy, wide] of level.spikes) if (near(sx, x, wide / 2 + 0.08) && this.y < sy + 0.24 && this.y > sy - 0.3) this._hurt(sx)
        for (let i = 0; i < level.saws.length; i++) {
            const [sx, sy] = this.saw(i), dx = Math.max(0, Math.abs(sx - x) - WIDE), dy = Math.max(0, Math.abs(sy - mid) - TALL / 2)
            if (dx * dx + dy * dy < 0.34 * 0.34) this._hurt(sx)
        }
        if (near(x, FLAG[0], 0.5) && this.y < FLAG[1] + 3 && this.y > FLAG[1] - 0.5) {
            this.state = 'won'
            this.since = 0
            this._say({type: 'win', x: FLAG[0], y: FLAG[1]})
        }
    }
    private _hurt(from: number) {
        if (this.safe > 0) return
        if (--this.health <= 0) { this._die(true); return }
        this.safe = 1.4
        this.hold = 0.09
        this.vx = (this.x < from ? -1 : 1) * 5.4
        this.vy = 7.2
        this._rising = false
        this.ground = undefined
        this._say({type: 'hurt', x: this.x, y: this.y})
    }
    private _die(up: boolean) {
        if (this.state !== 'play') return
        this.state = 'dead'
        this.since = 0
        this.health = 0
        this.deaths++
        this.vx = 0
        this.vy = up ? 10 : -4
        this._say({type: 'die', x: this.x, y: this.y})
    }
}

/** 0 to 1 and back, once in a time of 1 */
const wave = (t: number) => { const f = (t % 1 + 1) % 1; return f < 0.5 ? f * 2 : 2 - f * 2 }
