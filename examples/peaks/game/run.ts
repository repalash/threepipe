import type {Sim} from '../physics/sim.js'
import type {TrackItems} from '../track/items.js'
import {streamLevel} from '../track/profile.js'

export type EndReason = 'crash' | 'fuel' | 'finish' | 'water'

export interface Bonus {
    text: string
    coins: number
    t: number
}

/**
 * One run, as in Hill Climb Racing: fuel drains with time (a bit faster on the throttle), fuel cans fill the tank,
 * coins add up, flips and air time pay bonuses on landing. A crash (the head touched the ground) ends the run after
 * a short beat; out of fuel ends it when the car has stopped; a fixed level ends at its finish line.
 */
export class Run {
    fuel = 1
    coins = 0
    coinCount = 0
    distance = 0
    maxX: number
    readonly startX: number
    time = 0
    flips = 0
    bestAir = 0
    readonly bonuses: Bonus[] = []
    ended: EndReason | null = null
    /** Set when the run ends; the summary shows after a short beat. */
    endAt = 0
    private _pendingEnd: {reason: EndReason, at: number} | null = null
    private _stopped = 0
    private _inWater = 0
    lastCheckpoint: number
    /** Set when a crash or an empty tank happened after a checkpoint: the game puts the car back there (respawn()). */
    respawnDue = false
    respawns = 0

    constructor(public sim: Sim, readonly items: TrackItems, readonly finishX?: number) {
        this.startX = sim.vehicle.chassis.getPosition().x
        this.maxX = this.startX
        this.lastCheckpoint = this.startX
    }

    get hasFuel() {
        return this.fuel > 0
    }

    /** Call after each frame's physics steps. dt: game seconds advanced. */
    update(dt: number) {
        const sim = this.sim, v = sim.vehicle
        if (this.ended) return
        this.time += dt
        const p = v.chassis.getPosition()
        this.maxX = Math.max(this.maxX, p.x)
        this.distance = Math.max(0, this.maxX - this.startX)
        this.items.ensure(p.x)

        if (!this._pendingEnd) {
            // fuel: a full tank lasts tankSeconds on the throttle, twice that coasting (spec 4.3)
            const drain = (v.throttle !== 0 ? 1 : 0.5) / v.cfg.fuel.tankSeconds
            this.fuel = Math.max(0, this.fuel - drain * dt)
            this._pickUp(sim.time)
        }

        for (const e of sim.events.splice(0)) {
            if (e.type === 'crash' && !this._pendingEnd) {
                this._pendingEnd = {reason: 'crash', at: this.time + 1.0}
                if (Math.abs(e.rotation) >= 1.5 * Math.PI) this._award('Neck flip', 1500)
            }
            if (e.type === 'land' && !v.crashed && !this._pendingEnd) this._landed(e.airTime, e.rotation)
        }

        if (this.finishX !== undefined && p.x >= this.finishX && !this._pendingEnd) this._pendingEnd = {reason: 'finish', at: this.time + 1.5}
        for (const c of this.items.checkpoints) if (p.x >= c && c > this.lastCheckpoint && !this._pendingEnd) {
            this.lastCheckpoint = c
            this.bonuses.push({text: 'Checkpoint', coins: 0, t: this.time})
        }

        // in a stream: the water takes the truck
        const wet = v.onGround && v.wheels.every(b => { const q = b.getPosition(); return q.y - 0.3 < streamLevel(sim.profile, q.x) })
        this._inWater = wet ? this._inWater + dt : 0
        if (this._inWater > 0.9 && !this._pendingEnd) this._pendingEnd = {reason: 'water', at: this.time + 0.4}

        // out of fuel: ends when the car has stopped for 1.5 s
        if (!this.hasFuel && !this._pendingEnd) {
            this._stopped = v.chassis.getLinearVelocity().length() < 0.3 ? this._stopped + dt : 0
            if (this._stopped > 1.5) this._pendingEnd = {reason: 'fuel', at: this.time + 0.3}
        }
        if (!this._pendingEnd) this._tricks(dt)
        if (this._pendingEnd && this.time >= this._pendingEnd.at) {
            // after a checkpoint, a crash or an empty tank sends the car back to it (the clock keeps running)
            if (this._pendingEnd.reason !== 'finish' && this.lastCheckpoint > this.startX) {
                this.respawnDue = true
                return
            }
            this.ended = this._pendingEnd.reason
            this.endAt = this.time
        }
    }

    /**
     * Continues the run in a new sim with the car at the last checkpoint: the coins taken stay taken, the tank is
     * at least half full, the clock keeps running.
     */
    respawn(sim: Sim) {
        this.sim = sim
        this._pendingEnd = null
        this.respawnDue = false
        this.respawns++
        this._stopped = 0
        this._inWater = 0
        this.wheelie = 0
        this._wheeliePaid = 0
        this._perfectAt = null
        this.fuel = Math.max(this.fuel, 0.5)
        this.bonuses.push({text: 'Back to the checkpoint', coins: 0, t: this.time})
    }

    /** The reason the run is about to end (during the beat before the summary). */
    get ending() {
        return this._pendingEnd?.reason ?? null
    }

    /** Distance levels (every 200 m, 1500 L + 1000 coins), wheelies (10 coins per 5 m), perfect landings. */
    private _tricks(dt: number) {
        const v = this.sim.vehicle
        if (this.levelEvery > 0) {
            const L = Math.floor(this.distance / this.levelEvery)
            if (L > this.level) {
                this.level = L
                this._award(`Distance ${L * this.levelEvery} m`, 1500 * L + 1000)
            }
        }
        // wheelie: rear wheel down, front wheel up, driving forward
        const vx = v.forwardSpeed()
        if (v.grounded[0] && !v.grounded[1] && vx > 1 && v.compression[1] < -0.05) {
            this.wheelie += vx * dt
            const paid = Math.floor(this.wheelie / 5)
            if (paid > this._wheeliePaid) {
                this.coins += 10 * (paid - this._wheeliePaid)
                this._wheeliePaid = paid
            }
        } else if (v.onGround && v.grounded[1]) {
            if (this.wheelie >= 5) this.bonuses.push({text: `Wheelie ${Math.round(this.wheelie)} m`, coins: 10 * this._wheeliePaid, t: this.time})
            this.wheelie = 0
            this._wheeliePaid = 0
        }
        if (this._perfectAt !== null) {
            if (v.grounded.every(g => g)) {
                this._award('Perfect landing', 100)
                this._perfectAt = null
            } else if (this.time - this._perfectAt > 0.1) this._perfectAt = null
        }
    }

    /** Distance of each level, metres (0 for none: fixed levels). */
    levelEvery = 200
    level = 0
    /** Current wheelie, metres. */
    wheelie = 0
    private _wheeliePaid = 0
    private _perfectAt: number | null = null

    private _landed(airTime: number, rotation: number) {
        // a flip counts once the car has turned 270 degrees (past inverted, a wheel over the other, as in HCR)
        const turns = Math.floor((Math.abs(rotation) + Math.PI / 2) / (2 * Math.PI))
        if (turns > 0) {
            const name = rotation > 0 ? 'Backflip' : 'Front flip'
            this.flips += turns
            this._award(`${turns > 1 ? ['', '', 'Double ', 'Triple ', 'Quad '][Math.min(turns, 4)] : ''}${name}`, 500 * turns)
        }
        if (airTime >= 1) {
            this.bestAir = Math.max(this.bestAir, airTime)
            this._award(airTime >= 4 ? 'Insane air' : airTime >= 2 ? 'Big air' : 'Air time', airBonus(airTime))
            this._perfectAt = this.sim.vehicle.grounded.every(g => g) ? null : this.time
            if (this.sim.vehicle.grounded.every(g => g)) this._award('Perfect landing', 100)
        }
    }

    private _award(text: string, coins: number) {
        this.coins += coins
        this.bonuses.push({text, coins, t: this.time})
    }

    /** Collects the coins and fuel cans the car touches. */
    private _pickUp(t: number) {
        const v = this.sim.vehicle
        const parts = [
            {b: v.chassis, r: 1.15},
            ...v.wheels.map(b => ({b, r: 0.75})),
            {b: v.head, r: 0.5},
        ].map(({b, r}) => ({p: b.getPosition(), r}))
        const x = v.chassis.getPosition().x
        const near = (px: number, py: number, extra: number) => parts.some(({p, r}) => (p.x - px) ** 2 + (p.y - py) ** 2 < (r + extra) ** 2)
        for (const c of this.items.coins) {
            if (c.taken || c.x < x - 4 || c.x > x + 4) continue
            if (near(c.x, c.y, 0.3)) {
                c.taken = true
                c.takenAt = t
                this.coins += c.value
                this.coinCount++
            }
        }
        for (const f of this.items.fuel) {
            if (f.taken || f.x < x - 4 || f.x > x + 4) continue
            if (near(f.x, f.y + 0.4, 0.4)) {
                f.taken = true
                f.takenAt = t
                this.fuel = 1
                this.bonuses.push({text: 'Fuel', coins: 0, t: this.time})
            }
        }
    }
}

/** Air time ladder (spec 4.4): 1 s 25, +25 per 0.25 s to 100; big air 2 s+ 200 to 500; insane 4 s+ 1000 + 500/s, cap 10000. */
export function airBonus(t: number) {
    if (t < 1) return 0
    if (t < 2) return Math.min(100, 25 + 25 * Math.floor((t - 1) / 0.25))
    if (t < 4) return Math.min(500, 200 + 100 * Math.floor((t - 2) / 0.5))
    return Math.min(10000, 1000 + 500 * Math.floor(t - 4))
}

/** Bank and records in localStorage (per browser; a private window or blocked storage just starts empty). */
export const save = {
    get(key: string, d = 0) {
        try {
            const v = localStorage.getItem('peaks.' + key)
            return v === null ? d : Number(v) || d
        } catch {
            return d
        }
    },
    set(key: string, v: number) {
        try { localStorage.setItem('peaks.' + key, String(v)) } catch { /* storage blocked */ }
    },
}
