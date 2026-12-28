import {clamp, type Frame, type Game, hash, type Input, type Thing} from './types.js'
import {scenery} from './runner.js'

// Platformer: run right, jump, hold for a higher jump, land on heads, hit blocks from below, reach the flag.

type Tile = '#' | 'B' | '?' | 'u' | 'P' | 'H' | '^'
interface Walker {x: number, y: number, vx: number, vy: number, flat: number, home: number}
interface Coin {x: number, y: number, got: number}

const FAST = 6.6, JUMP = 14.8, W = 0.34, TALL = 1.25

/** The one level, written from left to right */
function level() {
    const ground: number[] = [], tiles = new Map<string, Tile>(), walkers: [number, number][] = [], coins: [number, number][] = [], pipes: [number, number, number][] = []
    let h = 0
    const run = (n: number, to = h) => { h = to; for (let i = 0; i < n; i++) ground.push(h) }
    const gap = (n: number) => { for (let i = 0; i < n; i++) ground.push(-99) }
    const row = (dx: number, y: number, s: string) => [...s].forEach((c, i) => c !== ' ' && (c === 'c' ? coins.push([ground.length + dx + i, h + y]) : tiles.set(`${ground.length + dx + i},${h + y}`, c as Tile)))
    const foe = (dx: number, y = 0) => walkers.push([ground.length + dx, h + y])
    const pipe = (tall: number) => { pipes.push([ground.length, h, tall]); for (let y = 0; y < tall; y++) for (const x of [0, 1]) tiles.set(`${ground.length + x},${h + y}`, 'P'); run(2) }

    run(10)
    row(2, 3, '?'); run(4); row(1, 3, 'B?B?B'); row(3, 7, '?'); foe(6); run(9)
    pipe(2); run(4); foe(2); run(5); pipe(3); row(2, 1, 'ccc'); run(6)
    gap(3); run(5, 1); row(0, 3, 'BBB?'); foe(3); run(8)
    gap(2); run(4, 2); row(0, 4, 'ccc'); run(3); run(4, 1); foe(1); run(5, 0)
    row(1, 0, '^^'); run(6); row(0, 3, 'B?BB'); foe(5); foe(7); run(10)
    for (let i = 0; i < 4; i++) { for (let y = 0; y <= i; y++) tiles.set(`${ground.length},${h + y}`, 'H'); run(1) }
    row(0, 6, 'cc'); gap(2)
    for (let i = 3; i >= 0; i--) { for (let y = 0; y <= i; y++) tiles.set(`${ground.length},${h + y}`, 'H'); run(1) }
    run(5); pipe(2); foe(3); run(7); row(0, 3, '?B?'); row(1, 7, 'c'); run(6)
    gap(3); run(4, 1); gap(3); run(5, 2); foe(2); run(6, 1); row(1, 3, 'BB?BB'); foe(4); run(9, 0)
    for (let i = 0; i < 6; i++) { for (let y = 0; y <= i; y++) tiles.set(`${ground.length},${h + y}`, 'H'); run(1) }
    run(7)
    const flag = ground.length
    run(26)
    return {ground, tiles, walkers, coins, pipes, flag}
}

export class Platformer implements Game {
    id = 'platformer'
    name = 'Platformer'
    hint = 'Arrows to run, space to jump: hold it to go higher. Reach the flag.'
    plane = 'side' as const
    touch = 'pad' as const
    over = false
    won = false
    get score() { return `${this.coins} coin${this.coins === 1 ? '' : 's'}` }

    x = 2
    y = 0
    coins = 0
    private _vx = 0
    private _vy = 0
    private _face = 1
    private _ground = true
    private _late = 0
    private _early = 0
    private _land = 0
    private _steps = 0
    private _time = 0
    private _dead = 0
    private _end = 0
    private _level = level()
    private _tiles = new Map<string, Tile>()
    private _walkers: Walker[] = []
    private _coins: Coin[] = []
    private _bumps = new Map<string, number>()
    private _pops: Coin[] = []
    private _camera = 2
    private _rise = 0

    get flag() { return this._level.flag }
    reset() {
        this._level = level()
        this._tiles = new Map(this._level.tiles)
        this._walkers = this._level.walkers.map(([x, y]) => ({x, y, vx: -1.6, vy: 0, flat: 0, home: x}))
        this._coins = this._level.coins.map(([x, y]) => ({x, y, got: 0}))
        this._bumps.clear()
        this._plan = {right: true, hold: 0, wait: 0}
        this._pops = []
        this.x = this._camera = 2
        this._rise = 0
        this.y = this.coins = this._vx = this._vy = this._late = this._early = this._land = this._steps = this._time = this._dead = this._end = 0
        this._face = 1
        this._ground = true
        this.over = this.won = false
    }

    private _solid(x: number, y: number) {
        const i = Math.round(x), j = Math.floor(y), t = this._tiles.get(`${i},${j}`)
        if (i < 0) return true
        return t !== undefined && t !== '^' || j < (this._level.ground[i] ?? 0) && j >= (this._level.ground[i] ?? 0) - 4
    }
    /** a box in the tiles, one axis at a time; says what it met */
    private _move(o: {x: number, y: number}, dx: number, dy: number, w: number, tall: number) {
        const met = {side: false, floor: false, head: [] as number[]}
        o.x += dx
        const sx = Math.sign(dx), edge = o.x + sx * w
        if (sx && [0.05, tall / 2, tall - 0.05].some(k => this._solid(edge, o.y + k))) { o.x = Math.round(edge) - sx * (0.501 + w); met.side = true }
        o.y += dy
        const feet = [o.x - w + 0.03, o.x + w - 0.03]
        if (dy <= 0 && feet.some(f => this._solid(f, o.y))) {
            o.y = Math.floor(o.y) + 1
            met.floor = true
        } else if (dy > 0) {
            const hit = feet.filter(f => this._solid(f, o.y + tall))
            // (the one over the middle first)
            if (hit.length) { met.head = [this._solid(o.x, o.y + tall) ? o.x : hit[0]]; o.y = Math.floor(o.y + tall) - tall - 0.001 }
        }
        return met
    }

    step(dt: number, {held, hit}: Input) {
        this._time += dt
        this._land = Math.max(0, this._land - dt * 5)
        for (const [k, v] of this._bumps) {
            if (v <= dt * 4) this._bumps.delete(k)
            else this._bumps.set(k, v - dt * 4)
        }
        for (const p of this._pops) p.got += dt * 1.8
        this._pops = this._pops.filter(p => p.got < 1)
        for (const c of this._coins) if (c.got) c.got += dt * 3
        if (this._dead) {
            this._dead += dt
            this._vy -= 40 * dt
            this.y += this._vy * dt
            if (this._dead > 1.4) this.over = true
            return
        }
        const go = this._end ? 1 : (held.right ? 1 : 0) - (held.left ? 1 : 0)
        this._vx += clamp(go * FAST - this._vx, -(this._ground ? 38 : 24) * dt, (this._ground ? 38 : 24) * dt)
        if (go) this._face = go
        this._early = hit.jump || hit.up ? 0.12 : Math.max(0, this._early - dt)
        this._late = this._ground ? 0.09 : Math.max(0, this._late - dt)
        if (this._early > 0 && this._late > 0 && !this._end) { this._vy = JUMP; this._early = this._late = 0 }
        this._vy = Math.max(-19, this._vy - (this._vy > 0 && (held.jump || held.up) ? 25 : 52) * dt)
        const fell = this._vy, met = this._move(this, this._vx * dt, this._vy * dt, W, TALL)
        if (met.side) this._vx = 0
        if (met.floor) { if (!this._ground && fell < -6) this._land = 1; this._vy = 0 }
        this._ground = met.floor
        this._steps += Math.abs(this._vx) * dt
        for (const x of met.head) {
            this._vy = 0
            const i = Math.round(x), j = Math.floor(this.y + TALL + 0.1), k = `${i},${j}`, t = this._tiles.get(k)
            this._bumps.set(k, 1)
            if (t === '?') { this._tiles.set(k, 'u'); this.coins++; this._pops.push({x: i, y: j + 1, got: 0}) }
            for (const f of this._walkers) if (Math.abs(f.x - i) < 0.9 && Math.abs(f.y - j - 1) < 0.3) f.flat = f.flat || 0.001
        }
        for (const c of this._coins) if (!c.got && Math.abs(c.x - this.x) < 0.7 && Math.abs(c.y + 0.4 - this.y - TALL / 2) < 0.9) { c.got = 0.001; this.coins++ }
        for (const f of this._walkers) {
            if (f.flat) { f.flat += dt; continue }
            if (Math.abs(f.x - this.x) > 16) continue
            f.vy = Math.max(-19, f.vy - 40 * dt)
            const m = this._move(f, f.vx * dt, f.vy * dt, 0.38, 0.8)
            if (m.floor) f.vy = 0
            if (m.side || m.floor && !this._solid(f.x + Math.sign(f.vx) * 0.5, f.y - 0.5)) f.vx = -f.vx
            if (Math.abs(f.x - this.x) > 0.68 || this.y > f.y + 0.85 || this.y + TALL < f.y) continue
            if (fell < -1 && this.y > f.y + 0.2) { f.flat = 0.001; this._vy = held.jump ? 13 : 9; this.y = f.y + 0.86 } else this._die()
        }
        this._walkers = this._walkers.filter(f => f.flat < 0.7 && f.y > -9)
        const spike = this._tiles.get(`${Math.round(this.x)},${Math.floor(this.y + 0.1)}`) === '^' && this.y % 1 < 0.45
        if (this.y < -5 || spike) this._die()
        if (!this._end && this.x > this._level.flag) { this._end = 0.001; this.won = true }
        if (this._end) { this._end += dt; if (this._end > 2.4) this.over = true }
        this._camera += (this.x - this._camera) * Math.min(1, dt * 6)
        // (it goes up with the one who is high, not with every jump)
        this._rise += (Math.max(0, this.y - 2.4) * 0.75 - this._rise) * Math.min(1, dt * 5)
    }
    private _die() {
        if (this._dead) return
        this._dead = 0.001
        this._vy = 13
    }
    /** the game as it is now, to try something out on */
    private _copy(): Platformer {
        const maps = {_tiles: new Map(this._tiles), _bumps: new Map(this._bumps)}
        return Object.assign(Object.create(Platformer.prototype), this, maps, {_walkers: this._walkers.map(f => ({...f})), _coins: this._coins.map(c => ({...c})), _pops: []})
    }
    private _plan = {right: true, hold: 0, wait: 0}
    /** tries what it could do (run on, jumps from short to long, a few steps, wait, step back) a second ahead; takes the first that goes well */
    bot(): Input {
        const p = this._plan
        p.hold -= 1 / 60
        p.wait -= 1 / 60
        if (!this._ground || p.wait > 0 || this._dead || this._end) return {held: {right: p.right, left: !p.right && p.wait > 0.2, jump: p.hold > 0}, hit: {}}
        let best = {right: true, hold: 0}, far = -Infinity
        for (const [go, hold] of [[1, 0], [1, 0.06], [1, 0.14], [1, 0.26], [1, 0.45], [0.5, 0], [0, 0], [-1, 0]]) {
            const g = this._copy()
            // (three quarters of a second at least, then until it has stood on the ground for a quarter: after
            // a jump it can stop)
            for (let i = 0, stood = 0; (i < 48 || stood < 15) && i < 130 && !g._dead; i++) {
                g.step(1 / 60, {held: {right: go === 1 && !(hold && i > 9 && stood) || go === 0.5 && i < 18, left: go < 0 && i < 24, jump: i / 60 < hold}, hit: {jump: !i && hold > 0}})
                stood = g._ground ? stood + 1 : 0
            }
            // (ends short of a pit or a wall: a poor place to go on from)
            const tight = [0.5, 1, 1.5].some(d => !this._solid(g.x + d, g.y - 0.5) && !this._solid(g.x + d, g.y - 1.5) && !this._solid(g.x + d, g.y - 2.5))
            const score = g._dead ? -1000 + g.x : g.x + (g.coins - this.coins) * 0.8 - hold * 0.5 - (tight ? 2.5 : 0)
            if (score > far + 0.4) { far = score; best = {right: go > 0, hold} }
        }
        this._plan = {...best, wait: best.right ? 0.025 : 0.4}
        return {held: {right: best.right, jump: best.hold > 0}, hit: {jump: best.hold > 0}}
    }

    things(out: Thing[]) {
        const from = Math.max(-14, Math.floor(this._camera) - 20), to = from + 48, {ground, flag, pipes} = this._level
        scenery(out, this._camera)
        for (let i = from; i < to; i++) {
            const h = ground[i] ?? 0
            if (h < -9) continue
            out.push({m: ['ground', 'groundB', 'groundC'][Math.floor(hash(i, 3) * 3)], x: i, y: h, z: 0, s: [1, 1, 3], seed: i, still: true})
            if (i % 7 === 3 && !this._tiles.has(`${i},${h}`)) out.push({m: '@tiny', x: i, y: h, z: -1.1, seed: i, s: 0.7, still: true})
        }
        for (const [k, t] of this._tiles) {
            const [i, j] = k.split(',').map(Number)
            if (i < from || i >= to || t === 'P') continue
            out.push({m: {'B': 'brick', '?': 'prize', 'u': 'spent', 'H': 'hard', '^': 'spikes', '#': 'hard'}[t], x: i, y: j + Math.sin((this._bumps.get(k) ?? 0) * Math.PI) * 0.35, z: 0, seed: i * 7 + j, still: !this._bumps.has(k)})
        }
        for (const [i, j, tall] of pipes) if (i > from - 3 && i < to) out.push({m: 'pipe', x: i + 0.5, y: j, z: 0, s: [1, tall / 2, 1], seed: i, still: true})
        for (const c of this._coins) if (c.got < 1 && c.x > from && c.x < to) out.push({m: 'coin', x: c.x, y: c.y + c.got, z: 0, yaw: this._time * 3 + c.x * 0.3, s: 1 - c.got * 0.9, seed: c.x})
        for (const p of this._pops) out.push({m: 'coin', x: p.x, y: p.y + Math.sin(p.got * Math.PI * 0.8) * 1.6, z: 0, yaw: p.got * 16, s: 1 - p.got ** 4, flash: 0.4, seed: 1})
        for (const f of this._walkers) out.push({m: 'walker', x: f.x, y: f.y, z: 0, yaw: f.vx < 0 ? Math.PI + 0.6 : -0.6, pose: 'run', t: this._time * 5 + f.home, squash: f.flat ? -1 : 0, seed: f.home})
        out.push({m: 'flag', x: flag, y: ground[flag], z: 0, t: this._time, pose: this.won ? 'run' : 'idle', seed: 1})
        out.push({m: 'keep', x: flag + 8, y: ground[flag], z: -0.4, seed: 1, still: true})
        const air = !this._ground
        out.push({m: 'hero', x: this.x, y: this.y, z: 0, yaw: this._face > 0 ? -0.5 : Math.PI + 0.5, pose: this._dead ? 'flat' : air ? 'air' : Math.abs(this._vx) > 0.6 ? 'run' : 'idle', t: air ? this._time : Math.abs(this._vx) > 0.6 ? this._steps * 1.9 : this._time,
            squash: air ? clamp(this._vy / 34, -0.25, 0.4) : -this._land * 0.5, flash: this._dead ? Math.max(0, 1 - this._dead * 2) : 0})
    }
    frame(): Frame {
        return {focus: [this._camera + 2.2, 2.1 + this._rise, 0], half: [5.4, 4.3, 1], hero: [this._camera, this.y * 0.5 + 0.9, 0], heading: 0, who: [this.x, this.y + 0.8, 0]}
    }
}
