import {type Frame, type Game, hash, type Input, mix, random, surroundings, type Thing} from './types.js'

// Snake: a board of 15 × 13, the snake a cell a step, a little quicker with each apple.

const W = 15, H = 13, START = 0.17
type Cell = [number, number]
const same = (a: Cell, b: Cell) => a[0] === b[0] && a[1] === b[1]
const DIRS: Cell[] = [[1, 0], [0, 1], [-1, 0], [0, -1]]

export class Snake implements Game {
    id = 'snake'
    name = 'Snake'
    hint = 'Arrows or swipe to turn. Eat, and don’t bite yourself.'
    plane = 'board' as const
    touch = 'swipe' as const
    over = false
    get score() { return `${this.body.length - 4} eaten` }

    /** head first */
    body: Cell[] = []
    apple: Cell = [0, 0]
    private _was: Cell[] = []
    private _dir = 0
    private _turns: number[] = []
    private _clock = 0
    private _ate = 1
    private _time = 0
    private _dead = 0
    private _rnd = random(1)

    reset(seed = 1) {
        this._rnd = random(seed)
        this.body = [[6, 6], [5, 6], [4, 6], [3, 6]]
        this._was = this.body.map(c => [...c] as Cell)
        this._dir = 0
        this._turns = []
        this._clock = 0
        this._ate = 1
        this._time = 0
        this._dead = 0
        this.over = false
        this.apple = [10, 6]
    }
    private get _pace() { return Math.max(0.085, START - this.body.length * 0.0022) }

    step(dt: number, {hit}: Input) {
        this._time += dt
        this._ate = Math.min(1, this._ate + dt * 3)
        if (this._dead > 0) {
            this._dead += dt
            if (this._dead > 1.1) this.over = true
            return
        }
        const want = hit.right ? 0 : hit.down ? 1 : hit.left ? 2 : hit.up ? 3 : -1
        const last = this._turns.length ? this._turns[this._turns.length - 1] : this._dir
        if (want >= 0 && want !== last && want !== (last + 2) % 4 && this._turns.length < 2) this._turns.push(want)
        this._clock += dt
        if (this._clock < this._pace) return
        this._clock -= this._pace
        this._dir = this._turns.shift() ?? this._dir
        const head: Cell = [this.body[0][0] + DIRS[this._dir][0], this.body[0][1] + DIRS[this._dir][1]]
        const eats = same(head, this.apple)
        if (!this._free(head, eats)) {
            this._dead = 0.001
            this._was = this.body
            return
        }
        this._was = this.body
        this.body = [head, ...eats ? this.body : this.body.slice(0, -1)]
        if (!eats) return
        this._ate = 0
        const free: Cell[] = []
        for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) if (!this.body.some(c => same(c, [x, y]))) free.push([x, y])
        if (free.length) this.apple = free[Math.floor(this._rnd() * free.length)]
        else this.over = true
    }
    private _free(c: Cell, grows: boolean) {
        if (c[0] < 0 || c[1] < 0 || c[0] >= W || c[1] >= H) return false
        // (the tail moves on, unless the snake grows)
        return !this.body.slice(0, grows ? undefined : -1).some(b => same(b, c))
    }

    /** the shortest way to the apple; with none, where there is the most room */
    bot(): Input {
        const none = {held: {}, hit: {}}
        if (this._turns.length || this._dead) return none
        const key = (c: Cell) => c[0] + c[1] * W, blocked = new Set(this.body.slice(0, -1).map(key)), head = this.body[0]
        const reach = (from: Cell, goal?: Cell) => {
            const seen = new Map([[key(from), 0]]), queue: Cell[] = [from]
            for (const c of queue) {
                if (goal && same(c, goal)) return {steps: seen.get(key(c))!, room: seen.size}
                for (const d of DIRS) {
                    const n: Cell = [c[0] + d[0], c[1] + d[1]]
                    if (n[0] < 0 || n[1] < 0 || n[0] >= W || n[1] >= H || blocked.has(key(n)) || seen.has(key(n))) continue
                    seen.set(key(n), seen.get(key(c))! + 1)
                    queue.push(n)
                }
            }
            return {steps: Infinity, room: seen.size}
        }
        let best = this._dir, cost = Infinity
        for (let d = 0; d < 4; d++) {
            const n: Cell = [head[0] + DIRS[d][0], head[1] + DIRS[d][1]]
            if (d === (this._dir + 2) % 4 || !this._free(n, false)) continue
            const {steps} = reach(n, this.apple), {room} = reach(n)
            const c = (room < this.body.length ? 1e4 - room * 10 : 0) + Math.min(steps, 500) + (d === this._dir ? 0 : 0.1)
            if (c < cost) { cost = c; best = d }
        }
        return best === this._dir ? none : {held: {}, hit: {[(['right', 'down', 'left', 'up'] as const)[best]]: true}}
    }

    private _at(i: number): [number, number] {
        const k = this._dead ? 1 : this._clock / this._pace, a = this._was[Math.min(i, this._was.length - 1)], b = this.body[i]
        return [mix(a[0], b[0], k) - (W - 1) / 2, mix(a[1], b[1], k) - (H - 1) / 2]
    }
    things(out: Thing[]) {
        surroundings(out, W, H, 3)
        for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) out.push({m: (x + y) % 2 ? 'tile' : 'tileB', x: x - (W - 1) / 2, y: 0, z: y - (H - 1) / 2, seed: x + y * W, still: true})
        for (let x = -1; x <= W; x++) for (const y of [-1, H]) out.push({m: 'rim', x: x - (W - 1) / 2, y: 0, z: y - (H - 1) / 2, seed: x * 3 + y, still: true})
        for (let y = 0; y < H; y++) for (const x of [-1, W]) out.push({m: 'rim', x: x - (W - 1) / 2, y: 0, z: y - (H - 1) / 2, seed: x + y * 7, still: true})
        const n = this.body.length, shake = this._dead ? Math.sin(this._dead * 60) * 0.06 * Math.max(0, 1 - this._dead) : 0
        for (let i = n - 1; i >= 0; i--) {
            const [x, z] = this._at(i), to = i ? this._at(i - 1) : null
            const yaw = to ? Math.atan2(-(to[1] - z), to[0] - x) : -this._dir * Math.PI / 2
            // the last bite runs down the body as a bulge
            const bulge = this._ate < 1 ? Math.max(0, 1 - Math.abs(this._ate * (n + 2) - i) / 1.5) : 0
            out.push({m: i ? i === n - 1 ? 'snakeTail' : i % 2 ? 'snakeBodyB' : 'snakeBody' : 'snakeHead', x: x + shake, y: 0, z, yaw, s: 1 + bulge * 0.28, seed: i, flash: this._dead ? Math.max(0, 1 - this._dead) : 0, t: this._time})
        }
        const hop = Math.abs(Math.sin(this._time * 3.2))
        out.push({m: 'apple', x: this.apple[0] - (W - 1) / 2, y: hop * 0.14, z: this.apple[1] - (H - 1) / 2, yaw: this._time * 0.8, squash: hop * 0.5 - 0.3, seed: Math.floor(hash(this.body.length) * 9)})
    }
    frame(): Frame {
        const [x, z] = this._at(0)
        return {focus: [0, 0, 0], half: [W / 2 + 1.2, 0.8, H / 2 + 1.2], hero: [x, 0.3, z], heading: -this._dir * Math.PI / 2, clear: [W / 2 + 1, H / 2 + 1]}
    }
}
