import {clamp, type Frame, type Game, hash, type Input, mix, random, type Thing} from './types.js'

// Runner: it runs by itself, ever quicker. Jump over what stands, duck under what flies.

const G = 62, JUMP = 18.5
interface Obstacle {x: number, w: number, h: number, y: number, kind: 'hurdle' | 'flyer', seed: number}

export class Runner implements Game {
    id = 'runner'
    name = 'Runner'
    hint = 'Tap, space or up to jump. Down to duck.'
    plane = 'side' as const
    touch = 'tap' as const
    over = false
    get score() { return `${Math.floor(this.x)} m` }

    x = 0
    y = 0
    private _vy = 0
    private _duck = false
    private _early = 0
    private _time = 0
    private _dead = 0
    private _land = 0
    private _next = 0
    obstacles: Obstacle[] = []
    private _rnd = random(1)

    get speed() { return Math.min(17, 9 + this.x * 0.009) }
    reset(seed = 1) {
        this._rnd = random(seed)
        this.x = this.y = this._vy = this._early = this._time = this._dead = this._land = 0
        this._duck = this.over = false
        this.obstacles = []
        this._next = 16
        this._spawn()
    }
    private _spawn() {
        while (this._next < this.x + 45) {
            const r = this._rnd, flies = this._next > 120 && r() < 0.28, seed = Math.floor(r() * 997)
            if (flies) this.obstacles.push({x: this._next, w: 0.9, h: 0.6, y: r() < 0.5 ? 1.15 : 0.35, kind: 'flyer', seed})
            else {
                const n = 1 + Math.floor(r() * (this._next > 60 ? 3 : 2)), h = n > 2 ? 0.95 : 0.95 + 0.45 * Math.floor(r() * 2)
                for (let i = 0; i < n; i++) this.obstacles.push({x: this._next + i * 0.8, w: 0.6, h, y: 0, kind: 'hurdle', seed: seed + i})
            }
            const pace = Math.min(17, 9 + this._next * 0.009)
            this._next += pace * (0.95 + r() * 0.75) + 2
        }
        while (this.obstacles.length && this.obstacles[0].x < this.x - 16) this.obstacles.shift()
    }

    step(dt: number, {held, hit}: Input) {
        this._time += dt
        if (this._dead) {
            this._dead += dt
            this._vy -= G * dt
            this.y = Math.max(0, this.y + this._vy * dt)
            if (this._dead > 1) this.over = true
            return
        }
        this.x += this.speed * dt
        this._land = Math.max(0, this._land - dt * 5)
        // (a press just before it lands counts)
        this._early = hit.jump || hit.up ? 0.12 : Math.max(0, this._early - dt)
        this._duck = !!held.down
        if (this.y <= 0 && this._early > 0) { this._vy = JUMP; this._early = 0; this.y = 0.001 }
        if (this.y > 0) {
            const up = held.jump || held.up
            this._vy -= G * (this._vy > 0 && !up ? 1.9 : this._duck ? 2.2 : 1) * dt
            this.y += this._vy * dt
            if (this.y <= 0) { this.y = 0; this._vy = 0; this._land = 1 }
        }
        this._spawn()
        const h = this._duck && !this.y ? 0.75 : 1.35
        if (this.obstacles.some(o => Math.abs(o.x - this.x) < o.w / 2 + 0.26 && this.y < o.y + o.h - 0.12 && this.y + h > o.y + 0.08)) {
            this._dead = 0.001
            this._vy = 11
        }
    }
    bot(): Input {
        const lead = this.speed * 0.17 + 0.35, o = this.obstacles.find(b => b.x > this.x - 0.6)
        const input: Input = {held: {}, hit: {}}
        if (!o) return input
        if (o.kind === 'flyer' && o.y > 1) input.held.down = o.x - this.x < 3.2
        else {
            if (this.y <= 0 && o.x - this.x < lead + 0.4) input.hit.jump = true
            input.held.jump = true
        }
        return input
    }

    things(out: Thing[]) {
        const from = Math.floor(this.x) - 12, to = from + 44
        scenery(out, this.x)
        for (let i = from; i < to; i++) {
            out.push({m: ['ground', 'groundB', 'groundC'][Math.floor(hash(i, 3) * 3)], x: i, y: 0, z: 0, s: [1, 1, 3], seed: i, still: true})
            if (hash(i, 2) < 0.12) out.push({m: '@tiny', x: i, y: 0, z: -1.1, seed: i, s: 0.7, still: true})
        }
        for (const o of this.obstacles) {
            if (o.kind === 'flyer') out.push({m: 'flyer', x: o.x, y: o.y + Math.sin(this._time * 5 + o.seed) * 0.05, z: 0, yaw: Math.PI, pose: 'air', t: this._time * 9, seed: o.seed})
            else out.push({m: '@hurdle', x: o.x, y: 0, z: 0, s: [1, o.h, 1], seed: o.seed, still: true})
        }
        const air = this.y > 0
        out.push({m: 'lizard', x: this.x, y: this.y, z: 0, yaw: -0.25, pose: this._dead ? 'flat' : air ? 'air' : this._duck ? 'duck' : 'run', t: this.x * 1.5,
            squash: air ? clamp(this._vy / 40, -0.2, 0.45) : -this._land * 0.6, flash: this._dead ? Math.max(0, 1 - this._dead * 2) : 0})
    }
    frame(): Frame {
        return {focus: [this.x + 4.2, 1.4, 0], half: [6.4, 3.4, 1], hero: [this.x, this.y * 0.5 + 0.8, 0], heading: 0, who: [this.x, this.y + 0.8, 0]}
    }
}

/** What lies behind and before a side-on game: the land, what stands on it nearer and further, hills and clouds */
export function scenery(out: Thing[], x: number) {
    const at = Math.round(x / 8) * 8
    out.push({m: 'field', x: at, y: -3.02, z: -61.5, s: [400, 6, 120], still: true}, {m: 'field', x: at, y: -3.5, z: 61.5, s: [400, 1, 120], still: true})
    for (let i = Math.floor(x) - 34; i < x + 44; i++) {
        // (what stands between the lens and the game: low, blurred, only at the picture's foot)
        const close = hash(i, 41)
        if (close < 0.5) out.push({m: '@near', x: i, y: 0.1 - hash(i, 44) * 0.5, z: 8 + hash(i, 42) * 2, yaw: hash(i, 43) * 6.28, s: 1 + hash(i, 45) * 0.7, seed: i, still: true})
        const near = hash(i, 21), back = hash(i, 24), turn = (hash(i, 23) - 0.5) * 1.3
        // (tall things keep their distance from each other, and houses look this way)
        // (small ones right behind the way; what is as high as the one who plays stands further off, or they are lost in it)
        const m = near < 0.14 && i % 4 === 0 ? '@tall' : near < 0.22 ? '@low' : '@tiny'
        if (near < 0.34) out.push({m, x: i, y: 0, z: (m === '@tiny' ? -2.4 : m === '@low' ? -5.4 : -7) - hash(i, 22) * 2.6, yaw: turn, s: 0.8 + hash(i, 25) * 0.4, seed: i, still: true})
        if (back < 0.7 && i % 2 === 0) out.push({m: back < 0.48 ? '@back' : '@low', x: i, y: 0, z: -9 - hash(i, 26) * 17, yaw: turn, s: 1 + hash(i, 28) * 0.6, seed: i + 7, still: true})
    }
    for (let i = Math.floor(x / 13) - 6; i < x / 13 + 8; i++) {
        out.push({m: '@far', x: i * 13 + hash(i, 31) * 7, y: 0, z: -42 - hash(i, 32) * 26, s: 0.9 + hash(i, 33) * 0.9, seed: i, still: true})
        out.push({m: '@sky', x: i * 13 + hash(i, 34) * 8, y: mix(6.5, 13, hash(i, 35)), z: -26 - hash(i, 36) * 28, s: 1.1 + hash(i, 37), seed: i, still: true})
    }
}
