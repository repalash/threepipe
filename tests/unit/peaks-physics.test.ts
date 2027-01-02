/**
 * The Peaks game's physics without a browser (examples/peaks/physics, track, game): the car on test profiles, a bot on
 * the tracks. The cases run once when this file loads, as they share a car and a bot; each is then a test of its own.
 */
import {expect, test} from 'vitest'
import {Sim} from '../../examples/peaks/physics/sim.js'
import {FixedProfile, Knot} from '../../examples/peaks/track/profile.js'
import {ProceduralProfile} from '../../examples/peaks/track/procedural.js'
import type {Input} from '../../examples/peaks/physics/vehicle.js'
import {loadLevel, MEADOW_RUN} from '../../examples/peaks/track/levels.js'
import {WAY_HOME} from '../../examples/peaks/track/wayHome.js'
import {LOG_BRIDGE} from '../../examples/peaks/forest/bridge.js'
import {PICKUP} from '../../examples/peaks/forest/pickup.js'
import {Run} from '../../examples/peaks/game/run.js'
import {RULES} from '../../examples/peaks/track/rules.js'
import {Surface} from '../../examples/peaks/track/surface.js'
import {CARS, JEEP, WORLD} from '../../examples/peaks/physics/config.js'

const DEG = Math.PI / 180
const GAS: Input = {gas: true, brake: false}
const NONE: Input = {gas: false, brake: false}
const results: {name: string, ok: boolean, info: string}[] = []
const check = (name: string, ok: boolean, info: string) => { results.push({name, ok, info}) }

/** A straight line of knots (interior knots get the line's own slope, so the section is exactly straight). */
function line(x0: number, y0: number, x1: number, y1: number, n: number): Knot[] {
    const out: Knot[] = []
    for (let i = 0; i <= n; i++) out.push({x: x0 + (x1 - x0) * i / n, y: y0 + (y1 - y0) * i / n})
    return out
}

const flat = (x0: number, x1: number, y = 0): Knot[] => [{x: x0, y}, {x: (x0 + x1) / 2, y}, {x: x1, y}]
const wall = (): Knot[] => [{x: -60, y: 12}, {x: -45, y: 0, sharp: true}]

function run(sim: Sim, seconds: number, input: Input | ((s: Sim) => Input), until?: (s: Sim) => boolean) {
    const n = Math.round(seconds / sim.cfg.dt)
    for (let i = 0; i < n; i++) {
        sim.step(typeof input === 'function' ? input(sim) : input)
        if (until?.(sim)) return true
    }
    return false
}

/** A simple driver: gas, eases off when the nose is too high; in the air it levels the car with the pedals. */
function bot(s: Sim): Input {
    const a = s.vehicle.chassis.getAngle()
    const slope = Math.atan(s.profile.slope(s.vehicle.chassis.getPosition().x + 3))
    if (!s.vehicle.onGround) {
        const rel = a - slope
        return rel > 0.3 ? {gas: false, brake: true} : rel < -0.3 ? GAS : NONE
    }
    return a > 0.75 ? NONE : GAS
}

const cx = (s: Sim) => s.vehicle.chassis.getPosition().x
const cy = (s: Sim) => s.vehicle.chassis.getPosition().y
const crashed = (s: Sim) => s.events.some(e => e.type === 'crash')

// 1. Climb a 30 degree hill from a 60 m run-up, gas held.
{
    const H = 14, L = H / Math.tan(30 * DEG)
    const profile = new FixedProfile({
        knots: [...wall(), ...flat(-40, 60).slice(0, 2), {x: 60, y: 0}, {x: 63, y: 0.45}, ...line(66, 1.0, 66 + L, 1.0 + H, 8).slice(0), {x: 66 + L + 3, y: H + 1.55}, ...flat(66 + L + 7, 200, H + 1.7)],
        startX: 0, finishX: 190,
    })
    const sim = new Sim(profile)
    let vAtFoot = 0, minV = Infinity
    const ok = run(sim, 20, s => {
        const x = cx(s)
        if (x > 58 && x < 60) vAtFoot = s.vehicle.forwardSpeed()
        if (x > 70 && x < 60 + L) minV = Math.min(minV, s.vehicle.forwardSpeed())
        return GAS
    }, s => cx(s) > 66 + L + 15)
    check('climb 30 deg hill (14 m high) from a 60 m run-up', ok && !crashed(sim),
        `top reached at t=${sim.time.toFixed(1)} s, speed at the foot ${vAtFoot.toFixed(1)} m/s, slowest on the slope ${minV.toFixed(1)} m/s`)
}

// 1b. The same hill from a standing start at its foot (no momentum): HCR's jeep cannot always do that; report only.
{
    const H = 14, L = H / Math.tan(30 * DEG)
    const profile = new FixedProfile({
        knots: [...wall(), ...flat(-40, 6).slice(0, 2), {x: 6, y: 0}, {x: 9, y: 0.45}, ...line(12, 1.0, 12 + L, 1.0 + H, 8), {x: 12 + L + 3, y: H + 1.55}, ...flat(12 + L + 7, 200, H + 1.7)],
        startX: 0, finishX: 190,
    })
    const sim = new Sim(profile)
    const ok = run(sim, 25, GAS, s => cx(s) > 12 + L + 10)
    console.log(`info  30 deg hill from a standing start 6 m before the foot: ${ok ? 'climbed' : 'did not climb'} (x=${cx(sim).toFixed(1)}, t=${sim.time.toFixed(1)} s)`)
}

// 2a. Drop from 3 m onto flat ground, wheels down.
{
    const profile = new FixedProfile({knots: [...wall(), ...flat(-40, 200)], startX: 0, finishX: 190})
    const sim = new Sim(profile, JEEP, undefined, {x: 0, drop: 3})
    let minClear = Infinity, maxComp = 0
    run(sim, 3, NONE, s => {
        // lowest hull point above the ground
        const c = s.vehicle.chassis
        for (const poly of JEEP.hull) for (const [px, py] of poly) {
            const p = c.getWorldPoint({x: px, y: py} as any)
            minClear = Math.min(minClear, p.y - profile.height(p.x))
        }
        maxComp = Math.max(maxComp, ...s.vehicle.compression)
        return false
    })
    const a = Math.abs(sim.vehicle.chassis.getAngle())
    check('drop 3 m onto flat ground', !crashed(sim) && a < 10 * DEG && minClear > -0.02,
        `no crash, angle ${(a / DEG).toFixed(1)} deg, max suspension compression ${maxComp.toFixed(2)} m, lowest hull clearance ${minClear.toFixed(2)} m`)
}

// 2b. Drive off a 3 m ledge at speed.
{
    const profile = new FixedProfile({knots: [...wall(), ...flat(-40, 60), {x: 60.4, y: -0.1, sharp: true}, {x: 61.2, y: -3, sharp: true}, ...flat(64, 260, -3)], startX: 0, finishX: 250})
    const sim = new Sim(profile)
    let vEdge = 0
    run(sim, 10, s => {
        if (cx(s) > 58 && cx(s) < 60) vEdge = s.vehicle.forwardSpeed()
        return cx(s) < 55 ? GAS : NONE
    })
    const a = Math.abs(sim.vehicle.chassis.getAngle())
    check('drive off a 3 m ledge', !crashed(sim) && a < 15 * DEG && cx(sim) > 70,
        `no crash, edge speed ${vEdge.toFixed(1)} m/s, settled at x=${cx(sim).toFixed(0)} angle ${(a / DEG).toFixed(1)} deg`)
}

// 3. Backflip: a kicker into a valley, gas held in the air.
{
    const profile = new FixedProfile({
        knots: [...wall(), ...flat(-40, 50), {x: 54, y: 0.6}, {x: 58, y: 2.6}, {x: 60, y: 3.8, sharp: true},
            {x: 62, y: 3.5, sharp: true}, {x: 72, y: -6}, {x: 92, y: -14}, {x: 112, y: -18}, ...flat(124, 300, -18.5)],
        startX: 0, finishX: 290,
    })
    const sim = new Sim(profile)
    let maxRot = 0, landedRot = 0, air = 0
    run(sim, 14, s => {
        maxRot = Math.max(maxRot, s.airRotation)
        return GAS
    }, s => {
        const land = s.events.find(e => e.type === 'land' && e.airTime > 0.5)
        if (land && land.type === 'land') { landedRot = land.rotation; air = land.airTime; return true }
        return false
    })
    check('backflip with air control (gas held after a kicker)', maxRot >= 2 * Math.PI,
        `max rotation in the air ${(maxRot / DEG).toFixed(0)} deg, air time ${air.toFixed(2)} s, rotation at landing ${(landedRot / DEG).toFixed(0)} deg, crashed: ${crashed(sim)}`)
}

// 3b. Air control both ways on one jump: brake tips the nose down.
{
    const profile = new FixedProfile({
        knots: [...wall(), ...flat(-40, 50), {x: 54, y: 0.6}, {x: 58, y: 2.6}, {x: 60, y: 3.8, sharp: true},
            {x: 62, y: 3.5, sharp: true}, {x: 72, y: -6}, {x: 92, y: -14}, ...flat(110, 300, -16)],
        startX: 0, finishX: 290,
    })
    const sim = new Sim(profile)
    let minRot = 0
    run(sim, 10, s => {
        minRot = Math.min(minRot, s.airRotation)
        return s.vehicle.onGround ? GAS : {gas: false, brake: true}
    }, s => s.events.some(e => e.type === 'land' && e.airTime > 0.5))
    check('front flip direction (brake in the air)', minRot < -90 * DEG, `rotation ${(minRot / DEG).toFixed(0)} deg (negative = nose down)`)
}

// 4. Head sensor: the car lands on its roof.
{
    const profile = new FixedProfile({knots: [...wall(), ...flat(-40, 200)], startX: 0, finishX: 190})
    const sim = new Sim(profile, JEEP, undefined, {x: 0, angle: Math.PI, drop: 2.2})
    const hit = run(sim, 3, NONE, crashed)
    const e = sim.events.find(x => x.type === 'crash')
    check('roof landing ends the run (head sensor)', hit, e ? `crash at t=${e.t.toFixed(2)} s, driver goes limp: ${sim.vehicle.crashed}` : 'no crash event')
}

// 4c. Every stage's rules (gravity, grip, bounce, drag, surface patches) stay drivable: the bot covers the first
// 400 m of a procedural track without a crash, through ice and oil patches included (they start after 150 m).
{
    for (const [id, r] of Object.entries(RULES)) {
        const profile = new ProceduralProfile(3)
        const surface = new Surface(r, 4, profile.startX)
        const sim = new Sim(profile, JEEP, {...WORLD, gravity: r.gravity ?? WORLD.gravity, groundFriction: r.friction ?? WORLD.groundFriction,
            groundRestitution: r.restitution ?? WORLD.groundRestitution, drag: r.drag, surface})
        run(sim, 90, bot, s => crashed(s) || cx(s) > 400)
        const n = surface.patches(0, 400).length
        check(`stage rules drivable: ${id}`, !crashed(sim) && cx(sim) > 400, `x=${cx(sim).toFixed(0)} m at t=${sim.time.toFixed(1)} s, ${n} patches on the way`)
    }
}

// 4d. Every car of the garage drives: the bot covers the first 400 m of two procedural tracks without a crash.
{
    for (const [id, car] of Object.entries(CARS)) for (const seed of [1, 7]) {
        const sim = new Sim(new ProceduralProfile(seed), car)
        run(sim, 120, bot, s => crashed(s) || cx(s) > 400)
        check(`car drives: ${id}, seed ${seed}`, !crashed(sim) && cx(sim) > 400, `x=${cx(sim).toFixed(0)} m at t=${sim.time.toFixed(1)} s`)
    }
}

// 4e. An editor track: features in the placed order (repeating), and the bot drives it.
{
    const seq = ['hill', 'bumps', 'jump', 'climb', 'descent'] as const
    const profile = new ProceduralProfile(9, {sequence: [...seq]})
    const kinds = profile.features(25, 900).filter(f => f.kind !== 'start').map(f => f.kind)
    const inOrder = kinds.slice(0, 10).every((k, i) => k === seq[i % seq.length])
    const sim = new Sim(profile)
    run(sim, 90, bot, s => crashed(s) || cx(s) > 400)
    check('editor track: placed features in order, drivable', inOrder && !crashed(sim) && cx(sim) > 400, `${kinds.slice(0, 10).join(' ')}; x=${cx(sim).toFixed(0)} m`)
}

// 4b. No false crash: the first 400 m of the procedural track (easy hills), driven by the simple bot below, must not
// touch the head; and full gas from the start, reported.
{
    for (const seed of [1, 7, 11]) {
        const sim = new Sim(new ProceduralProfile(seed))
        run(sim, 60, bot, s => crashed(s) || cx(s) > 400)
        check(`no crash on the first 400 m (seed ${seed}, bot)`, !crashed(sim), `x=${cx(sim).toFixed(0)} m at t=${sim.time.toFixed(1)} s`)
    }
    const sim = new Sim(new ProceduralProfile(7))
    run(sim, 30, GAS, crashed)
    console.log(`info  full gas, no lean control, seed 7: ${crashed(sim) ? 'flipped and crashed' : 'no crash'} at x=${cx(sim).toFixed(0)} m, t=${sim.time.toFixed(1)} s`)
}

// 5. Speed, wheelie, suspension numbers (reported).
{
    const profile = new FixedProfile({knots: [...wall(), ...flat(-40, 2000)], startX: 0, finishX: 1990})
    const sim = new Sim(profile)
    let t20 = 0, maxPitch = 0, frontUp = 0
    run(sim, 14, s => {
        const v = s.vehicle.forwardSpeed() * 3.6
        if (!t20 && v >= 60) t20 = s.time
        maxPitch = Math.max(maxPitch, s.vehicle.chassis.getAngle())
        if (!s.vehicle.grounded[1] && s.vehicle.grounded[0]) frontUp += s.cfg.dt
        return GAS
    })
    const sag = sim.vehicle.compression.map(c => c.toFixed(3)).join(' / ')
    console.log(`info  flat: 0-60 km/h ${t20.toFixed(1)} s, speed after 14 s ${(sim.vehicle.forwardSpeed() * 3.6).toFixed(0)} km/h, ` +
        `max pitch (nose up) ${(maxPitch / DEG).toFixed(1)} deg, front wheel up ${frontUp.toFixed(2)} s, static compression rear/front ${sag} m, y=${cy(sim).toFixed(2)}`)
}

// 6. Determinism: the same input sequence twice gives the same state, bit for bit.
{
    const go = () => {
        const sim = new Sim(new ProceduralProfile(3))
        let k = 0
        run(sim, 12, () => ({gas: (k++ % 300) < 220, brake: (k % 300) > 260}))
        const p = sim.vehicle.chassis.getPosition()
        return [p.x, p.y, sim.vehicle.chassis.getAngle()]
    }
    const a = go(), b = go()
    check('deterministic stepping', a.every((v, i) => v === b[i]), `chassis ${a.map(v => v.toFixed(6)).join(', ')}`)
}

// 7. A simple bot on the procedural track (gas, eases off when the nose is too high): how far does it get?
{
    for (const seed of [1, 2, 3]) {
        const sim = new Sim(new ProceduralProfile(seed))
        let stuck = 0, lastX = 0
        run(sim, 120, bot, s => {
            if (s.steps % 120 === 0) { stuck = cx(s) - lastX < 1 ? stuck + 1 : 0; lastX = cx(s) }
            return crashed(s) || stuck > 6
        })
        console.log(`info  bot on seed ${seed}: ${cx(sim).toFixed(0)} m in ${sim.time.toFixed(0)} s, ${crashed(sim) ? 'crashed' : stuck > 6 ? 'stuck' : 'still going'}`)
    }
}

// 8. The fixed level Meadow Run can be finished by the simple bot (no crash, within the fuel it gets).
{
    const {profile, items} = loadLevel(MEADOW_RUN)
    const sim = new Sim(profile)
    const game = new Run(sim, items, profile.finishX)
    game.levelEvery = 0
    for (let i = 0; i < 120 * 120 && !game.ended; i++) {
        sim.step(bot(sim), game.hasFuel)
        game.update(sim.cfg.dt)
    }
    check('Meadow Run: the bot reaches the finish', game.ended === 'finish',
        `ended: ${game.ended} at x=${cx(sim).toFixed(0)} m, t=${game.time.toFixed(1)} s, coins ${game.coins}, fuel left ${(game.fuel * 100).toFixed(0)} %`)
}

// 9. The plank bridge of Meadow Run carries the car across the ravine (from a standing start before it, and slowly).
for (const speed of ['full gas', 'crawl'] as const) {
    const {profile} = loadLevel(MEADOW_RUN)
    const sim = new Sim(profile, JEEP, undefined, {x: 398})
    let minY = Infinity, sag = 0
    const ok = run(sim, 25, s => {
        const x = cx(s)
        if (x > 411 && x < 426) {
            minY = Math.min(minY, cy(s))
            const br = s.bridges[0]
            if (br) for (const p of br.planks) sag = Math.max(sag, profile.height(411) - 0.08 - p.getPosition().y)
        }
        if (speed === 'crawl') return s.vehicle.forwardSpeed() > 2.5 ? NONE : GAS
        return bot(s)
    }, s => cx(s) > 432 || crashed(s) || cy(s) < 22)
    check(`plank bridge (${speed}): the car crosses`, ok && cx(sim) > 432 && !crashed(sim),
        `x=${cx(sim).toFixed(1)} m at t=${sim.time.toFixed(1)} s, lowest chassis y on the bridge ${minY.toFixed(2)} (lips 27.2 / 27.0), max plank sag ${sag.toFixed(2)} m, planks ${sim.bridges[0]?.planks.length ?? 0}`)
}

// 10. Checkpoint respawn: a crash after Meadow Run's checkpoint puts the car back there; the run goes on to the finish.
{
    const {profile, items} = loadLevel(MEADOW_RUN)
    let sim = new Sim(profile, JEEP, undefined, {x: 360})
    const game = new Run(sim, items, profile.finishX)
    game.levelEvery = 0
    game.fuel = 0.2
    let crashedAt = -1, respawnX = NaN, fuelAfter = NaN
    for (let i = 0; i < 120 * 120 && !game.ended; i++) {
        sim.step(bot(sim), game.hasFuel)
        // a crash forced on the plateau, after the checkpoint
        if (crashedAt < 0 && cx(sim) > 395) {
            sim.vehicle.crash()
            sim.events.push({type: 'crash', t: sim.time, rotation: 0})
            crashedAt = game.time
        }
        game.update(sim.cfg.dt)
        if (game.respawnDue) {
            sim = new Sim(profile, JEEP, undefined, {x: game.lastCheckpoint, drop: 0.15})
            game.respawn(sim)
            respawnX = cx(sim)
            fuelAfter = game.fuel
        }
    }
    check('checkpoint respawn: back at the checkpoint after a crash, then the finish', game.respawns === 1 && Math.abs(respawnX - 375) < 0.5 && fuelAfter >= 0.5 && game.ended === 'finish',
        `respawns ${game.respawns} at x=${respawnX.toFixed(1)} (checkpoint ${game.lastCheckpoint}), fuel after ${(fuelAfter * 100).toFixed(0)} %, ended: ${game.ended}, run time ${game.time.toFixed(1)} s`)
}

// 11. Bridges on the endless track (after 500 m): the bot crosses the first one of a few seeds from a run-up.
{
    const found: string[] = []
    let crossed = 0, tried = 0
    for (let seed = 1; seed <= 12 && tried < 5; seed++) {
        const profile = new ProceduralProfile(seed)
        const br = profile.features(0, 4000).find(f => f.kind === 'bridge')
        if (!br) continue
        tried++
        const sim = new Sim(profile, JEEP, undefined, {x: br.x0 - 11})
        const ok = run(sim, 20, bot, s => cx(s) > br.x1 + 6 || crashed(s) || (cx(s) > br.x0 && cy(s) < profile.height(br.x0) - 3))
        if (ok && cx(sim) > br.x1 + 6) crossed++
        found.push(`seed ${seed}: ${br.x0.toFixed(0)}-${br.x1.toFixed(0)} m ${cx(sim) > br.x1 + 6 ? 'crossed' : 'FAILED at x=' + cx(sim).toFixed(1) + (crashed(sim) ? ' (crash)' : '') + ' t=' + sim.time.toFixed(1)}`)
    }
    check('endless bridges: the bot crosses them', tried > 0 && crossed === tried, found.join('; '))
}

// 12. The Way Home: the bot gets the jeep to the door over the roots, the log and the jump, at different starting speeds.
for (const [name, gasShare] of [['full gas', 1], ['gentle', 0.7], ['slow', 0.5]] as const) {
    const {profile, items} = loadLevel(WAY_HOME)
    let sim = new Sim(profile)
    const game = new Run(sim, items, profile.finishX)
    game.levelEvery = 0
    const where: string[] = []
    for (let i = 0; i < 120 * 200 && !game.ended; i++) {
        const top = 20 * gasShare, in0 = bot(sim)
        sim.step(sim.vehicle.onGround && sim.vehicle.forwardSpeed() > top ? NONE : in0, game.hasFuel)
        game.update(sim.cfg.dt)
        if (game.respawnDue) {
            where.push(cx(sim).toFixed(0))
            sim = new Sim(profile, JEEP, undefined, {x: game.lastCheckpoint, drop: 0.15})
            game.respawn(sim)
        }
    }
    check(`The Way Home (${name}): the bot reaches the door`, game.ended === 'finish' && game.respawns <= (gasShare === 1 ? 2 : 0),
        `ended: ${game.ended} at x=${cx(sim).toFixed(0)} m, t=${game.time.toFixed(1)} s, respawns at ${where.join(', ') || 'none'}, items ${game.coinCount}/${items.coins.length}, fuel ${(game.fuel * 100).toFixed(0)} %`)
}

// 13. The Log Bridge: the pickup crosses on the log at every speed, never down in the stream.
for (const top of [5, 9, 14, 20]) {
    const {profile} = loadLevel(LOG_BRIDGE), sim = new Sim(profile, PICKUP)
    let low = Infinity
    for (let i = 0; i < 120 * 40 && cx(sim) < profile.finishX!; i++) {
        sim.step({gas: sim.vehicle.forwardSpeed() < top && sim.vehicle.chassis.getAngle() < 0.8, brake: false})
        low = Math.min(low, sim.vehicle.chassis.getPosition().y)
    }
    check(`The Log Bridge (${top} m/s): the pickup crosses on the log`, cx(sim) >= profile.finishX! && !sim.vehicle.crashed && low > 2, `x=${cx(sim).toFixed(1)}, lowest ${low.toFixed(1)}, t=${sim.time.toFixed(1)} s`)
}

if (process.env.PEAKS_LOG) for (const r of results) console.log(r.ok, r.name, r.info)
for (const r of results) test(r.name, () => expect(r.ok, r.info).toBe(true))
