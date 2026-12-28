import {clamp, type Frame, type Game, type Input, random, surroundings, type Thing} from './types.js'

// Paddle: two bats, one ball, quicker with each return; where it meets the bat says where it goes. First to seven.

const X = 8.5, Z = 5.5, BAT = 1.25, R = 0.35

export class Paddle implements Game {
    id = 'paddle'
    name = 'Paddle'
    hint = 'Up and down (or drag) to move your bat. First to seven.'
    plane = 'board' as const
    touch = 'pad' as const
    over = false
    get score() { return `${this.points[0]} : ${this.points[1]}` }

    points = [0, 0]
    ball = {x: 0, z: 0, vx: 7, vz: 2}
    bats = [0, 0]
    private _hit = [0, 0]
    private _wait = 0.8
    private _time = 0
    private _spin = 0
    private _rnd = random(1)

    reset(seed = 1) {
        this._rnd = random(seed)
        this.points = [0, 0]
        this.bats = [0, 0]
        this.over = false
        this._serve(1)
    }
    private _serve(to: number) {
        this.ball = {x: 0, z: 0, vx: 7.5 * to, vz: (this._rnd() - 0.5) * 7}
        this._wait = 0.8
    }
    /** how far off both sides aim: more, the quicker the ball */
    private get _nerves() { return 0.3 + 0.7 * Math.min(1, Math.hypot(this.ball.vx, this.ball.vz) / 20) }
    /** where the ball will be when it comes to x, off the walls */
    private _where(x: number) {
        const {ball: b} = this, room = Z - R, t = (x - b.x) / b.vx
        if (t < 0) return 0
        const span = room * 2, u = ((b.z + b.vz * t + room) % (span * 2) + span * 2) % (span * 2)
        return (u > span ? span * 2 - u : u) - room
    }

    step(dt: number, {held}: Input) {
        this._time += dt
        this._hit = this._hit.map(h => Math.max(0, h - dt * 4))
        const b = this.ball, lim = Z - BAT
        this.bats[0] = clamp(this.bats[0] + ((held.down || held.right ? 1 : 0) - (held.up || held.left ? 1 : 0)) * 11 * dt, -lim, lim)
        // the other side follows the ball, not quite fast enough for a steep one
        const aim = b.vx > 0 ? this._where(X) + Math.sin(this._time * 1.7) * this._nerves * 2.1 : 0
        this.bats[1] = clamp(this.bats[1] + clamp(aim - this.bats[1], -5.4 * dt, 5.4 * dt), -lim, lim)
        if (this._wait > 0) { this._wait -= dt; return }
        b.x += b.vx * dt
        b.z += b.vz * dt
        this._spin += Math.hypot(b.vx, b.vz) * dt / R
        if (Math.abs(b.z) > Z - R) { b.z = Math.sign(b.z) * (Z - R); b.vz = -b.vz }
        for (const i of [0, 1]) {
            const side = i ? 1 : -1, off = b.z - this.bats[i]
            if (b.vx * side <= 0 || b.x * side < X - 0.2 - R || b.x * side > X + 0.3 || Math.abs(off) > BAT + R) continue
            const speed = Math.min(26, Math.hypot(b.vx, b.vz) * 1.06), angle = clamp(off / BAT, -1, 1) * 0.95
            b.vx = -side * speed * Math.cos(angle)
            b.vz = speed * Math.sin(angle)
            b.x = side * (X - 0.2 - R)
            this._hit[i] = 1
        }
        if (Math.abs(b.x) > X + 2.2) {
            const won = b.x > 0 ? 0 : 1
            this.points[won]++
            if (this.points[won] >= 7) this.over = true
            this._serve(won ? -1 : 1)
        }
    }
    bot(): Input {
        const aim = this.ball.vx < 0 ? this._where(-X) + Math.sin(this._time * 2.3) * this._nerves * 1.8 : 0, d = aim - this.bats[0]
        return {held: {down: d > 0.15, up: d < -0.15}, hit: {}}
    }

    things(out: Thing[]) {
        surroundings(out, 20, 13, 8)
        for (let x = -9; x <= 9; x++) for (let z = -5; z <= 5; z++) out.push({m: x === 0 ? 'tileLine' : (x + z) % 2 ? 'tile' : 'tileB', x, y: 0, z, seed: x * 13 + z, still: true})
        for (let x = -9; x <= 9; x++) for (const z of [-6, 6]) out.push({m: 'rim', x, y: 0, z, seed: x + z * 5, still: true})
        this.bats.forEach((z, i) => out.push({m: i ? 'batB' : 'bat', x: i ? X : -X, y: 0, z, squash: -this._hit[i] * 0.5, flash: this._hit[i]}))
        // each side's points, as pieces along the far rim
        this.points.forEach((n, i) => { for (let k = 0; k < n; k++) out.push({m: 'coin', x: (i ? 1 : -1) * (8.6 - k * 0.95), y: 0.75, z: -6, yaw: this._time + k * 0.4, seed: k}) })
        const b = this.ball, v = Math.hypot(b.vx, b.vz)
        if (Math.abs(b.x) < 11) out.push({m: 'ball', x: b.x, y: 0, z: b.z, yaw: Math.atan2(-b.vz, b.vx), pose: 'run', t: this._spin, squash: clamp((v - 9) / 14, 0, 0.6), seed: 1})
    }
    frame(): Frame {
        return {focus: [0, 0, 0], half: [X + 1.6, 0.8, 7], hero: [-X - 0.6, 0.6, this.bats[0] * 0.5], heading: 0, clear: [9.5, 6.5]}
    }
}
