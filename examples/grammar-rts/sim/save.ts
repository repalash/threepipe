// Saving and loading a match: the world's state as JSON (the map is made again from its seed, the flattened lots
// applied in order, the resources, buildings and units put back with their ids, the players' fog run-length coded),
// and the AI players' state. A saved game goes on exactly as it would have.

import {createAi, type AiState} from './ai.js'
import {flatten} from './map.js'
import {type Building, type GameOptions, type Own, type Player, type ResourceNode, type Unit, World} from './world.js'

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

/** `own`: what the page plays by instead of the older game's (its map as it was made, before anything stood on it) */
export function loadWorld(d: SaveData, own?: Own): World {
    if (d.v !== SAVE_VERSION) throw new Error(`a save of version ${d.v}, this game reads ${SAVE_VERSION}`)
    const w = new World(d.options, true, own)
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

// ── A save as a file (the pause menu's and the title's Download and Load from file: a page served sandboxed keeps its
// slots in memory only)

/** What a save file says it is (beside the slot's data) */
export const SAVE_FILE_KIND = 'gablecrown-save'

/** A save as a file's text: the slot's data, marked as Gablecrown's */
export function saveFileText(d: SaveData): string {
    return JSON.stringify({kind: SAVE_FILE_KIND, ...d})
}

/** A file name for a save: the player, the age and the game time */
export function saveFileName(d: SaveData): string {
    const me = d.players.find(p => !p.ai), t = Math.floor(d.tick / 10)
    const name = (me?.name ?? 'save').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'save'
    return `gablecrown-${name}-${Math.floor(t / 60)}m${String(t % 60).padStart(2, '0')}s.json`
}

/**
 * A file's text read as a save: the data, or why it is not one this game can load (not JSON, another program's file, a
 * save of another version, a part missing), in words for the player
 */
export function readSaveFile(text: string): {ok: true, data: SaveData} | {ok: false, why: string} {
    let o: any
    try {
        o = JSON.parse(text)
    } catch {
        return {ok: false, why: 'This file is not a Gablecrown save (it is not JSON).'}
    }
    if (!o || typeof o !== 'object' || Array.isArray(o)) return {ok: false, why: 'This file is not a Gablecrown save.'}
    if (o.kind !== undefined && o.kind !== SAVE_FILE_KIND) return {ok: false, why: `This file is not a Gablecrown save (it says "${String(o.kind).slice(0, 40)}").`}
    if (typeof o.v !== 'number') return {ok: false, why: 'This file is not a Gablecrown save (no version in it).'}
    if (o.v !== SAVE_VERSION) return {ok: false, why: `This save is from ${o.v > SAVE_VERSION ? 'a newer' : 'an older'} version of Gablecrown (save version ${o.v}; this game reads version ${SAVE_VERSION}).`}
    const arrays = ['flattens', 'players', 'nodes', 'buildings', 'units', 'projectiles', 'ais'] as const
    const lacking = [
        ...!o.options || typeof o.options !== 'object' || !Array.isArray(o.options.players) || typeof o.options.seed !== 'number' ? ['options'] : [],
        ...['tick', 'rng', 'nextId'].filter(k => typeof o[k] !== 'number'),
        ...arrays.filter(k => !Array.isArray(o[k])),
    ]
    if (lacking.length) return {ok: false, why: `This save is damaged or incomplete (missing: ${lacking.join(', ')}).`}
    // (the players as the options name them, and the outlaws' after them)
    if (o.players.length < o.options.players.length || o.players.some((p: any) => !p || !Array.isArray(p.explored) || !p.res || typeof p.res !== 'object')) {
        return {ok: false, why: 'This save is damaged (its players do not read).'}
    }
    const {kind, ...data} = o
    void kind
    return {ok: true, data: data as SaveData}
}

// ── A save as a code: text to copy and paste (where a page may not save a file: iOS Safari in a sandboxed page opens a
// download link as a page). The save file's JSON, gzipped and base64-coded behind a prefix (a town of a few minutes:
// ~240 kB of JSON, ~30 kB of code); the plain JSON where the browser has no CompressionStream. Either pastes back.

/** A save code's prefix (the version of the coding, not of the save) */
export const SAVE_CODE_PREFIX = 'GABLECROWN1:'

const toBase64 = (b: Uint8Array) => {
    let s = ''
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
    return btoa(s)
}
const fromBase64 = (t: string) => Uint8Array.from(atob(t), c => c.charCodeAt(0))

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
    const out = new Response(new Blob([bytes as BlobPart]).stream().pipeThrough(stream as unknown as ReadableWritablePair<Uint8Array, Uint8Array>))
    return new Uint8Array(await out.arrayBuffer())
}

/** A save file's text as a save code (gzipped, base64), or the text itself without CompressionStream */
export async function saveCode(fileText: string): Promise<string> {
    if (typeof CompressionStream === 'undefined') return fileText
    return SAVE_CODE_PREFIX + toBase64(await pipe(new TextEncoder().encode(fileText), new CompressionStream('gzip')))
}

/** A pasted save code (or a save file's JSON pasted as it is) back to the file's text; throws in words if it is neither */
export async function saveCodeText(code: string): Promise<string> {
    const t = code.trim()
    if (t.startsWith('{')) return t
    const i = t.indexOf(SAVE_CODE_PREFIX)
    if (i < 0) throw new Error('This is not a Gablecrown save code (it starts with ' + SAVE_CODE_PREFIX + ', or is a save file\'s text).')
    if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot unpack a save code (no DecompressionStream).')
    let bytes: Uint8Array
    try {
        bytes = fromBase64(t.slice(i + SAVE_CODE_PREFIX.length).replace(/\s+/g, ''))
    } catch {
        throw new Error('This save code is damaged (it is not base64: part of it may be missing).')
    }
    try {
        return new TextDecoder().decode(await pipe(bytes, new DecompressionStream('gzip')))
    } catch {
        throw new Error('This save code is damaged or cut short (copy all of it).')
    }
}
