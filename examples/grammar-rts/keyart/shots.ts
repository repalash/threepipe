import type {Lighting} from '../game.js'
import {TILE, type UnitType} from '../sim/defs.js'
import {Ground, heightAt} from '../sim/map.js'
import type {Building, GameOptions, Unit, World} from '../sim/world.js'

// The key art's world and shots. One world for all of them: a river vale (seed 7) grown by two computer players for
// eleven minutes of play (both towns in the Kiln Age: cottages, clay tiles, the first stone walls), then authored: the
// home town's people set to work where the camera looks, a stone wall with a gate on the side the raiders come from,
// a Guild Age host of the other town at it (hewers, pikes, bows, riders, a ram and a stonecaster), and the defenders
// behind it. Each shot: where the camera is (the game's own RtsCamera: a point, a distance, a turn), the time of day,
// and its look (the renderer's settings: ART-DIRECTION.md).

export interface Authored {
    hall: Building
    enemyHall: Building
    /** the house with the most room round it */
    openHouse: Building
    /** the home town's houses, nearest the hall first */
    houses: Building[]
    /** the gate's centre, the wall's way out (unit vector from the town to the raiders), along the wall */
    gate: {x: number, z: number, out: [number, number], along: [number, number]}
    /** a ford of the river nearest the home town */
    ford: {x: number, z: number} | null
    /** the river's bank nearest the home town, clear of woods */
    river: {x: number, z: number}
    market?: Building
}

export interface Look {
    ssao?: boolean
    ssaoPass?: Record<string, number>
    lighting?: Partial<Lighting>
    ssgi?: Record<string, number | boolean>
    contact?: Record<string, number | boolean>
    bloom?: Record<string, number | boolean>
    dof?: {pass?: Record<string, number>, focus?: [number, number, number]}
    vignette?: Record<string, number | boolean | object>
    tonemap?: Record<string, number | boolean>
    /** the terrain's grass grade (TerrainView.grassUniforms) */
    grass?: {saturation: number, tint: [number, number, number]}
    /** the cottage editor's lawn on the terrain (TerrainView.lawnUniforms): its share, the image's scale (m), its tint */
    lawn?: {mix: number, scale: number, color: string}
}

export interface Shot {
    id: string
    name: string
    /** the time of day: 0 dawn … 0.8 dusk … 1 the next dawn (Game.dayPhase) */
    time: number
    camera: (a: Authored) => {x: number, z: number, distance: number, yaw: number, pitch?: number}
    look: Look
}

const OPTIONS: GameOptions = {seed: 7, size: 128, kind: 'vale', outlaws: false, bonusResources: 1500, revealMap: true, players: [
    {name: 'Ashwick', folk: 'meadow', ai: 'hard', colour: 0}, {name: 'Dunmere', folk: 'fell', ai: 'hard', colour: 1}]}

const GROW_MINUTES = 11

/** Sets a unit to an action, its pose `phase` seconds into it, facing (fx, fz) */
function pose(w: World, u: Unit, anim: Unit['anim'], phase: number, fx: number, fz: number, gather?: Unit['gatherType']) {
    u.order = null
    u.queue = []
    u.path = null
    u.anim = anim
    u.animAt = w.time - phase
    u.angle = Math.atan2(fx - u.x, fz - u.z)
    if (gather !== undefined) u.gatherType = gather
    u.px = u.x
    u.pz = u.z
}

function put(w: World, owner: number, type: UnitType, x: number, z: number, anim: Unit['anim'], phase: number, fx: number, fz: number, gather?: Unit['gatherType']) {
    const u = w.spawnUnit(owner, type, x, z)
    pose(w, u, anim, phase, fx, fz, gather)
    return u
}

/** A deterministic jitter in [-0.5, 0.5) */
const jit = (i: number, k: number) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s) - 0.5 }

export const buildWorld = {
    options: OPTIONS,
    /** the towns grown by their computer players */
    grow(w: World) {
        w.run(GROW_MINUTES * 60)
    },
    author(w: World): Authored {
        const home = w.players[0], foe = w.players[1]
        // the towns stop where they are (the computer players would go on giving orders)
        home.ai = foe.ai = null
        foe.age = Math.max(foe.age, 2)
        const all = [...w.buildings.values()]
        const hall = all.find(b => b.owner === 0 && b.type === 'hall')!
        const enemyHall = all.find(b => b.owner === 1 && b.type === 'hall')!
        const d2 = (b: {x: number, z: number}) => (b.x - hall.x) ** 2 + (b.z - hall.z) ** 2
        const houses = all.filter(b => b.owner === 0 && b.type === 'house' && b.done).sort((a, b) => d2(a) - d2(b))
        const market = all.find(b => b.owner === 0 && b.type === 'market')

        // ── The wall: across the way from the home town to the other, axis-aligned, where most of its tiles are free
        let ox = enemyHall.x - hall.x, oz = enemyHall.z - hall.z
        const ol = Math.hypot(ox, oz)
        ox /= ol; oz /= ol
        const alongX = Math.abs(oz) >= Math.abs(ox)
        const out: [number, number] = alongX ? [0, Math.sign(oz)] : [Math.sign(ox), 0]
        const along: [number, number] = alongX ? [1, 0] : [0, 1]
        const HALF = 9
        let best: {r: number, free: number} = {r: 30, free: -1}
        for (let r = 24; r <= 60; r += 2) {
            const cx = Math.floor((hall.x + out[0] * r) / TILE), cz = Math.floor((hall.z + out[1] * r) / TILE)
            let free = 0
            for (let k = -HALF; k <= HALF; k++) if (w.canPlace(0, 'wall', cx + along[0] * k, cz + along[1] * k, 0, true).ok) free++
            if (free > best.free) best = {r, free}
            if (free === HALF * 2 + 1) break
        }
        const cx = Math.floor((hall.x + out[0] * best.r) / TILE), cz = Math.floor((hall.z + out[1] * best.r) / TILE)
        // the gate in the middle (3 tiles), the wall either side
        const gate = w.placeBuilding(0, 'gate', cx - along[0], cz - along[1], alongX ? 0 : 1, true)
        for (let k = -HALF; k <= HALF; k++) {
            if (Math.abs(k) <= 1 && gate) continue
            w.placeBuilding(0, 'wall', cx + along[0] * k, cz + along[1] * k, 0, true)
        }
        const gx = (cx + 0.5) * TILE, gz = (cz + 0.5) * TILE
        const at = (o: number, s: number): [number, number] => [gx + out[0] * o + along[0] * s, gz + out[1] * o + along[1] * s]

        // ── The battle at the wall: the raiders outside (out > 0), the defenders inside
        let i = 0
        const host = (owner: number, type: UnitType, o: number, s: number, anim: Unit['anim'], face: [number, number]) => {
            const [x, z] = at(o + jit(i, 1) * 1.2, s + jit(i, 2) * 1.2)
            i++
            return put(w, owner, type, x, z, anim, Math.abs(jit(i, 3)) * 2, face[0], face[1])
        }
        const gateIn = at(-2, 0), gateOut = at(2.5, 0)
        // a ram at the gate; hewers and pikes packed at it and pressing along the wall's face; bows behind them; riders
        // wheeling on the flank; a caster further back. The defenders hold the gate from inside
        host(1, 'gatebreaker', 3.4, 0, 'attack', gateIn)
        for (let k = 0; k < 14; k++) {
            const s = (k % 7 - 3) * 1.05 + (k < 7 ? 0 : 0.5), o = 2 + Math.floor(k / 7) * 1.4 + Math.abs(s) * 0.3
            host(1, k % 3 === 2 ? 'pikeward' : 'hewer', o, s + (s > 0 ? 2.2 : -2.2), k % 4 === 3 ? 'walk' : 'attack', at(0, s + (s > 0 ? 2.2 : -2.2)))
        }
        for (let k = 0; k < 8; k++) host(1, 'hewer', 1.3 + (k % 2) * 0.9, -12 + k * 1.2, 'attack', at(0, -12 + k * 1.2))
        for (let k = 0; k < 6; k++) host(1, 'pikeward', 1.4 + (k % 2) * 0.9, 7 + k * 1.3, k % 2 ? 'walk' : 'attack', at(0, 7 + k * 1.3))
        for (let k = 0; k < 10; k++) host(1, 'yewbow', 11 + (k % 2) * 1.4, -9 + k * 1.9, 'attack', at(-4, -9 + k * 1.9))
        for (let k = 0; k < 5; k++) host(1, 'outrider', 8 + k * 1.8, 12 + (k % 2) * 2.2, 'walk', at(1, 2))
        host(1, 'stonecaster', 21, -4, 'attack', at(-6, 0))
        host(1, 'stonecaster', 22, 5, 'idle', at(-6, 0))
        // the defenders: bows on the inside, hewers and pikes behind the gate
        for (let k = 0; k < 7; k++) host(0, 'yewbow', -2.2 - (k % 2) * 1.2, -8 + k * 2.6, 'attack', at(8, -8 + k * 2.6))
        for (let k = 0; k < 6; k++) host(0, 'pikeward', -1.6 - (k % 2) * 1.1, -1.6 + k * 0.65, 'attack', gateOut)
        for (let k = 0; k < 4; k++) host(0, 'hewer', -4.5, -3 + k * 2, 'walk', gateIn)
        // the gate burning (its fire and smoke while the view warms up)
        if (gate) gate.hp = gate.maxHp * 0.3
        // arrows in the air both ways
        for (let k = 0; k < 10; k++) {
            const from = k % 2 ? at(10.5, -8 + k * 1.6) : at(-2.6, -8 + k * 1.6), to = k % 2 ? at(-3, -7 + k * 1.4) : at(9, -7 + k * 1.6)
            const sy = heightAt(w.map, from[0], from[1]) + 1.5, ty = heightAt(w.map, to[0], to[1]) + 1
            w.projectiles.push({id: w.nextId++, kind: 'arrow', owner: k % 2, from: 0, x: from[0], z: from[1], y: sy, sx: from[0], sz: from[1], sy, tx: to[0], tz: to[1], ty,
                target: 0, t: 0.25 + 0.5 * Math.abs(jit(k, 7)), flight: 1.1, damage: 0, dkind: 'pierce', bonus: {}, splash: 0})
        }

        // ── The home town at work: Folk at the houses nearest the hall (building, carrying, at the woodpiles)
        const folk = [...w.units.values()].filter(u => u.owner === 0 && u.type === 'folk')
        let f = 0
        for (const h of houses.slice(0, 4)) {
            const near = folk.slice(f, f + 2)
            f += 2
            near.forEach((u, k) => {
                const a = (k ? 0.6 : -0.9) + h.id
                u.x = h.x + Math.cos(a) * (h.w * TILE * 0.5 + 1.6)
                u.z = h.z + Math.sin(a) * (h.h * TILE * 0.5 + 1.6)
                pose(w, u, k ? 'carry' : 'build', 0.4 + k, h.x, h.z)
                if (k) { u.carry = 'wood'; u.carryN = 10; u.angle += Math.PI / 2 }
            })
        }

        // a ford of the river nearest the hall
        let ford: Authored['ford'] = null, fd = Infinity
        const m = w.map
        for (let tz = 0; tz < m.h; tz++) for (let tx = 0; tx < m.w; tx++) {
            if (m.ground[tz * m.w + tx] !== Ground.Ford) continue
            const x = (tx + 0.5) * TILE, z = (tz + 0.5) * TILE, d = (x - hall.x) ** 2 + (z - hall.z) ** 2
            if (d < fd) { fd = d; ford = {x, z} }
        }
        // the river's bank nearest the hall with no trees within 10 m
        let river = {x: hall.x, z: hall.z}, rd = Infinity
        const trees = [...w.nodes.values()].filter(n => n.type === 'tree')
        for (let tz = 0; tz < m.h; tz++) for (let tx = 0; tx < m.w; tx++) {
            if (m.ground[tz * m.w + tx] !== Ground.Water) continue
            const x = (tx + 0.5) * TILE, z = (tz + 0.5) * TILE, d = (x - hall.x) ** 2 + (z - hall.z) ** 2
            if (d >= rd || trees.some(n => (n.x - x) ** 2 + (n.z - z) ** 2 < 100)) continue
            rd = d; river = {x, z}
        }
        const bank = (dx: number, dz: number) => {
            const x = river.x + dx, z = river.z + dz
            return m.ground[Math.floor(z / TILE) * m.w + Math.floor(x / TILE)] !== Ground.Water ? [x, z] : null
        }
        let n = 0
        for (let a = 0; a < 24 && n < 4; a++) {
            const ang = a * 0.785 + 0.3, r = 3 + (a >> 3) * 1.5
            const p = bank(Math.cos(ang) * r, Math.sin(ang) * r)
            if (!p) continue
            const u = folk[f++] ?? w.spawnUnit(0, 'folk', p[0], p[1])
            u.x = p[0]; u.z = p[1]
            pose(w, u, 'gather', n * 1.3, river.x, river.z, 'fish')
            n++
        }
        // the house with the most room round it (the close shot's)
        const room = (h: Building) => Math.min(...all.filter(b => b !== h && b.type !== 'wall').map(b => Math.hypot(b.x - h.x, b.z - h.z)))
        const openHouse = houses.slice(0, 10).sort((a, b) => room(b) - room(a))[0] ?? hall
        // its people: one hammering at the house, one bringing wood, one at the door
        ;([['build', -0.6, 0], ['carry', 0.9, 0.7], ['idle', 2.2, 1.6]] as const).forEach(([anim, a, ph]) => {
            const u = folk[f++] ?? w.spawnUnit(0, 'folk', openHouse.x, openHouse.z)
            u.x = openHouse.x + Math.cos(a) * (openHouse.w * TILE * 0.5 + 1.2)
            u.z = openHouse.z + Math.sin(a) * (openHouse.h * TILE * 0.5 + 1.2)
            pose(w, u, anim, ph, openHouse.x, openHouse.z)
            if (anim === 'carry') { u.carry = 'wood'; u.carryN = 10; u.angle += Math.PI / 2 }
        })
        w.updateVision()
        return {hall, enemyHall, openHouse, houses, gate: {x: gx, z: gz, out, along}, ford, market, river}
    },
}

/** The camera's turn (RtsCamera.yaw) that looks at a building's front (its door: local -z after its quarter turns) */
export function frontYaw(b: Building): number {
    const t = b.rot * Math.PI / 2
    return Math.atan2(Math.sin(t), -Math.cos(t))
}

/** The camera's turn (RtsCamera.yaw) that looks from where the sun is at `time` (game.ts _light: the day's arc) */
export function sunYaw(time: number): number {
    const az = Math.min(1, time / 0.8) * Math.PI * 0.9 + 0.5
    return Math.atan2(Math.cos(az), Math.sin(az))
}

/**
 * The key art's look (ART-DIRECTION.md): accumulated frames (soft shadows, clean occlusion), a stronger and wider
 * occlusion, the sun over a sky light that keeps the shadowed walls readable, a denser haze for depth, a little less
 * saturation. (SSGI darkened every shadow to black and contact shadows added little at these distances: both off)
 */
const DAY: Look = {
    ssao: true,
    ssaoPass: {intensity: 0.45, occlusionWorldRadius: 1.4, falloff: 1.3, numSamples: 11},
    bloom: {intensity: 0.1, threshold: 1.6},
    lighting: {sunIntensity: 0.9, fillIntensity: 0.75, envIntensity: 0.3, hazeDensity: 0.0062},
    tonemap: {saturation: 0.95, contrast: 1.04},
    grass: {saturation: 1, tint: [1, 1, 1]},
    lawn: {mix: 1, scale: 3.2, color: '#c6d2bc'},
}

export const SHOTS: Shot[] = [
    {id: 'close', name: '1 · Town, close', time: 0.7, look: {...DAY, dof: {pass: {depthRange: 2.4, nearBlurScale: 0.12, farBlurScale: 0.18}}},
        // in front of the house at three quarters (its door faces local -z, turned by its quarter turns)
        camera: a => { const h = a.openHouse; return {x: h.x, z: h.z, distance: 18, yaw: frontYaw(h) + 0.6, pitch: 0.44} }},
    {id: 'town', name: '2 · Town, mid zoom', time: 0.7, look: DAY,
        camera: a => ({x: a.hall.x, z: a.hall.z + 4, distance: 58, yaw: sunYaw(0.7) - 0.7, pitch: 0.52})},
    {id: 'battle', name: '3 · Battle at the wall', time: 0.66, look: DAY,
        camera: a => ({x: a.gate.x + a.gate.out[0] * 3, z: a.gate.z + a.gate.out[1] * 3, distance: 24, pitch: 0.5,
            yaw: Math.atan2(a.gate.out[0] * 0.82 + a.gate.along[0] * 0.57, a.gate.out[1] * 0.82 + a.gate.along[1] * 0.57)})},
    {id: 'river', name: '4 · The river', time: 0.12, look: DAY,
        // from across the river, the town beyond it
        camera: a => ({x: a.river.x * 0.88 + a.hall.x * 0.12, z: a.river.z * 0.88 + a.hall.z * 0.12, distance: 46, pitch: 0.44,
            yaw: Math.atan2(a.river.x - a.hall.x, a.river.z - a.hall.z)})},
    {id: 'dusk', name: '5 · Dusk', time: 0.775, look: {...DAY, bloom: {intensity: 0.3, threshold: 1.0}, lighting: {...DAY.lighting, fillIntensity: 1.05, envIntensity: 0.36, exposure: 1.2}},
        camera: a => ({x: a.hall.x, z: a.hall.z + 4, distance: 40, yaw: sunYaw(0.79) + 2.4, pitch: 0.5})},
    {id: 'wide', name: '6 · The settlement', time: 0.7, look: DAY,
        camera: a => ({x: (a.hall.x * 2 + a.gate.x) / 3, z: (a.hall.z * 2 + a.gate.z) / 3, distance: 130, yaw: sunYaw(0.7) - 0.6, pitch: 0.62})},
]
