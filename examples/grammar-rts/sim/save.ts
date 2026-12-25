// Saving and loading a match: the world's state as JSON (the map is made again from its seed, the flattened lots
// applied in order, the resources, buildings and units put back with their ids, the players' fog run-length coded),
// and the AI players' state. A saved game goes on exactly as it would have.

import {createAi, type AiState} from './ai.js'
import {flatten} from './map.js'
import {type Building, type GameOptions, type Player, type ResourceNode, type Unit, World} from './world.js'

export const SAVE_VERSION = 1

export interface SaveData {
    v: number
    savedAt: number
    options: GameOptions
    tick: number
    rng: number
    nextId: number
    flattens: [number, number, number, number, number, number][]
    prices: World['prices']
    winner: number | null
    winnerTeam: number | null
    players: (Omit<Player, 'explored' | 'visible'> & {explored: number[]})[]
    nodes: ResourceNode[]
    buildings: Building[]
    units: Unit[]
    projectiles: World['projectiles']
    ais: {player: number, state: AiState}[]
}

/** Run-length code of a 0/1 array: alternating run lengths, starting with zeros */
export function rle(a: Uint8Array): number[] {
    const out: number[] = []
    let cur = 0, n = 0
    for (const x of a) {
        const v = x ? 1 : 0
        if (v === cur) n++
        else { out.push(n); cur = v; n = 1 }
    }
    out.push(n)
    return out
}

export function unrle(runs: number[], into: Uint8Array) {
    let i = 0, v = 0
    for (const n of runs) {
        into.fill(v, i, i + n)
        i += n
        v ^= 1
    }
}

export function saveWorld(w: World): SaveData {
    return JSON.parse(JSON.stringify({
        v: SAVE_VERSION, savedAt: Date.now(), options: w.options, tick: w.tick, rng: w.rng.state, nextId: w.nextId, flattens: w.flattens, prices: w.prices,
        winner: w.winner, winnerTeam: w.winnerTeam,
        players: w.players.map(p => {
            const {explored, visible, ...rest} = p
            void visible
            return {...rest, explored: rle(explored)}
        }),
        nodes: [...w.nodes.values()], buildings: [...w.buildings.values()], units: [...w.units.values()], projectiles: w.projectiles,
        ais: w.ais.map(a => ({player: a.player, state: a.state})),
    }))
}

export function loadWorld(d: SaveData): World {
    if (d.v !== SAVE_VERSION) throw new Error(`a save of version ${d.v}, this game reads ${SAVE_VERSION}`)
    const w = new World(d.options, true)
    // each flatten replayed with its level and ring: the same heights as placeBuilding made
    for (const [tx, tz, fw, fh, y, ring] of d.flattens) flatten(w.map, tx, tz, fw, fh, ring, y)
    w.flattens = d.flattens.map(f => [...f] as [number, number, number, number, number, number])
    w.tick = d.tick
    w.time = d.tick / 10
    w.rng.state = d.rng
    w.nextId = d.nextId
    w.prices = {...d.prices}
    w.winner = d.winner
    w.winnerTeam = d.winnerTeam
    d.players.forEach((p, i) => {
        const pl = w.players[i]
        const {explored, ...rest} = p
        Object.assign(pl, rest)
        unrle(explored, pl.explored)
    })
    for (const n of d.nodes) w.insertNode({...n})
    for (const b of d.buildings) w.insertBuilding({...b, queue: b.queue.map(j => ({...j})), garrison: [...(b.garrison ?? [])]})
    for (const u of d.units) w.insertUnit({...u, queue: u.queue.map(o => ({...o})), path: u.path ? [...u.path] : null})
    w.projectiles = d.projectiles.map(p => ({...p}))
    for (const a of d.ais) {
        const ai = createAi(w, a.player, a.state.level)
        Object.assign(ai.state, a.state)
    }
    w.updatePop()
    w.updateVision()
    return w
}
