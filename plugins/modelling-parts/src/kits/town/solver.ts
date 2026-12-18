/**
 * The town solver: from an occupancy grid (which cells are building) and a seed to the modules that build it.
 *
 * It is quarter-tile autotiling (each cell split into four quarters; a quarter's module depends on the cell and its
 * three neighbours towards that corner: the two beside it and the diagonal one), which is the dual-grid / marching-
 * squares tiling cut along the base grid. Per level:
 * - every face of a cell whose neighbour is empty gets two wall bays; a bay's end at a cell corner is `open` (the
 *   neighbour along the face is building and the diagonal is not), `outer`, `inner` or `saddle` (two cells touching
 *   at a corner only). Outer and saddle corners get a corner post in the cell, inner corners a post in the cell whose
 *   corner is left over, so walls and posts tile each storey exactly;
 * - a cell with nothing above it gets a roof: one slab per quarter whose underside is the roof pitch times the
 *   L-infinity distance to the empty cells it falls towards, capped at half a cell. Over axis-aligned outlines that
 *   distance is the straight skeleton's roof (hips and valleys at 45 degrees), so neighbouring quarters always meet
 *   edge to edge. A rectangular roof area may instead be a gable roof (distance across the ridge only) or flat;
 * - an empty cell under a building cell is an arcade: corner pillars, arches on its open faces, a soffit slab;
 * - stairs climb from the ground to flat roofs; balconies, doors, chimneys and colours come from the seed.
 *
 * Every random choice is a hash of the seed and a cell, block or roof area, so the same grid and seed give the same
 * town, and toggling one cell changes the storeys next to it and the choices of its block and roof area only.
 */

import type {Vec3} from '../../types'
import type {Placement} from '../connect'
import {CELL, QUARTER as Q, ROOF, slope, STAIR, STOREY, TERRACE, WALL, ARCADE, CHIMNEY} from './dims'
import type {EndType, RoofSide, StripEnd, TerraceSide} from './parts'

/** Occupancy: `grid[level][row z][column x]`, true where the cell is building. */
export type TownGrid = boolean[][][]

/** A grid from text layers, bottom level first: each layer is rows of `#` (building) and `.` (empty). */
export function gridFromLayers(layers: string[][]): TownGrid {
    return layers.map(rows => rows.map(r => [...r].map(c => c === '#')))
}

export type MaterialKind = 'plaster' | 'trim' | 'stone' | 'roof' | 'terrace' | 'frame' | 'glass' | 'wood' | 'brick'

export interface TownBlock {
    id: string
    /** Plan columns [x, z] of the block (neighbouring columns with the same levels built). */
    columns: [number, number][]
    plaster: string
    roof: string
    door: string
}

export interface TownSolution {
    placements: Placement[]
    /** Material of every placed part, by placement id: kind and an sRGB colour. */
    materials: Record<string, {kind: MaterialKind, colour: string}>
    blocks: TownBlock[]
    /** Roof areas: level, style and cells. */
    roofs: {level: number, style: 'hip' | 'gable' | 'flat', ridge?: 'x' | 'z', parapet: boolean, cells: [number, number][]}[]
}

export interface TownOptions {
    /** Probability that a free upper-floor bay gets a balcony. Default 0.2. */
    balconies?: number
    /** Probability that a block with a pitched roof gets a chimney. Default 0.8. */
    chimneys?: number
}

// ---- deterministic hashing

function hash(...v: (number | string)[]): number {
    let h = 0x811c9dc5
    for (const x of v) {
        const s = String(x)
        for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) }
        h ^= 0x2c; h = Math.imul(h, 0x01000193)
    }
    // final avalanche (murmur3 fmix32)
    h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16
    return (h >>> 0) / 4294967296
}

// ---- palettes (our own)

const PLASTER = ['#e9dcc0', '#dca47e', '#c9d7bf', '#b9cbd9', '#e8c4bf', '#f1ece0', '#dcc47c', '#aebda4', '#e6b58f', '#d0c7de']
const ROOFS = ['#9d4b36', '#5e6168', '#7b5b41', '#46604f']
const DOORS = ['#6c3f27', '#30506f', '#3e5f3b', '#7b2f2f', '#4a4a52']
const FIXED: Record<Exclude<MaterialKind, 'plaster' | 'roof' | 'wood'>, string> = {
    trim: '#efe9dd', stone: '#bcb4a4', terrace: '#a9a195', frame: '#f4f1ea', glass: '#59788b', brick: '#8b4c3a',
}

// ---- directions

type Dir = [number, number]
const DIRS: Dir[] = [[1, 0], [0, 1], [-1, 0], [0, -1]]
const DIR_NAME = (d: Dir) => d[0] === 1 ? 'px' : d[0] === -1 ? 'nx' : d[1] === 1 ? 'pz' : 'nz'
/** Rotation about y that turns part +z to `d` (bays face +z). */
const faceAngle = (d: Dir) => d[1] === 1 ? 0 : d[0] === 1 ? Math.PI / 2 : d[1] === -1 ? Math.PI : -Math.PI / 2
/** Part +x in the world for a bay facing `d` (its right-hand direction seen from outside). */
const rightOf = (d: Dir): Dir => [d[1], -d[0]]
/** Rotation that turns part +x to `d`. */
const xAngle = (d: Dir) => d[0] === 1 ? 0 : d[1] === -1 ? Math.PI / 2 : d[0] === -1 ? Math.PI : -Math.PI / 2
/** The quarter tiles of a cell: (e1, e2) with the rotation that turns part +x to e1 and +z to e2. */
const QUARTERS: {e1: Dir, e2: Dir, angle: number}[] = [
    {e1: [1, 0], e2: [0, 1], angle: 0}, {e1: [0, -1], e2: [1, 0], angle: Math.PI / 2},
    {e1: [-1, 0], e2: [0, -1], angle: Math.PI}, {e1: [0, 1], e2: [-1, 0], angle: -Math.PI / 2},
]

const r6 = (v: number) => Math.round(v * 1e9) / 1e9
const pos = (x: number, y: number, z: number): Vec3 => [r6(x), r6(y), r6(z)]

export function solveTown(grid: TownGrid, seed: number, opts: TownOptions = {}): TownSolution {
    const ny = grid.length, nz = grid[0]?.length ?? 0, nx = grid[0]?.[0]?.length ?? 0
    const occ = (x: number, y: number, z: number) => y >= 0 && y < ny && z >= 0 && z < nz && x >= 0 && x < nx && !!grid[y][z][x]
    const ck = (x: number, y: number, z: number) => `${x},${y},${z}`
    const placements: Placement[] = []
    const materials: TownSolution['materials'] = {}
    const add = (p: Placement, kind: MaterialKind, colour: string) => { placements.push(p); materials[p.id] = {kind, colour} }

    // ---- blocks: neighbouring columns with the same built levels
    const profile = (x: number, z: number) => Array.from({length: ny}, (_, y) => occ(x, y, z) ? '1' : '0').join('')
    const blockOf = new Map<string, TownBlock>()
    const blocks: TownBlock[] = []
    for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
        const pr = profile(x, z)
        if (!pr.includes('1') || blockOf.has(`${x},${z}`)) continue
        const cols: [number, number][] = []
        const stack: [number, number][] = [[x, z]]
        blockOf.set(`${x},${z}`, null as never)
        while (stack.length) {
            const [cx, cz] = stack.pop()!
            cols.push([cx, cz])
            for (const [dx, dz] of DIRS) {
                const tx = cx + dx, tz = cz + dz
                if (tx < 0 || tz < 0 || tx >= nx || tz >= nz || blockOf.has(`${tx},${tz}`) || profile(tx, tz) !== pr) continue
                blockOf.set(`${tx},${tz}`, null as never); stack.push([tx, tz])
            }
        }
        cols.sort((a, b) => a[1] - b[1] || a[0] - b[0])
        const [bx, bz] = cols[0]
        // colours from the seed, stepped on past any colour a neighbouring block already has
        const near = new Set<TownBlock>()
        for (const [cx, cz] of cols) for (const [dx, dz] of DIRS) { const o = blockOf.get(`${cx + dx},${cz + dz}`); if (o) near.add(o) }
        const choose = (list: string[], tag: string, key: 'plaster' | 'roof' | 'door') => {
            const start = Math.floor(hash(seed, tag, bx, bz) * list.length)
            for (let i = 0; i < list.length; i++) { const c = list[(start + i) % list.length]; if (![...near].some(o => o[key] === c)) return c }
            return list[start]
        }
        const b: TownBlock = {id: `b${bx}.${bz}`, columns: cols, plaster: choose(PLASTER, 'plaster', 'plaster'), roof: choose(ROOFS, 'roof-colour', 'roof'), door: choose(DOORS, 'door-colour', 'door')}
        blocks.push(b)
        for (const [cx, cz] of cols) blockOf.set(`${cx},${cz}`, b)
    }
    const block = (x: number, z: number) => blockOf.get(`${x},${z}`)!

    // ---- arcades: empty cells under building cells; pillars down to the ground or a roof
    const busy = new Set<string>()
    const undercroft = (x: number, y: number, z: number) => !occ(x, y, z) && occ(x, y + 1, z)
    const archFace = (x: number, y: number, z: number, d: Dir) => !occ(x + d[0], y, z + d[1]) && !occ(x + d[0], y + 1, z + d[1])
    const pillars: {x: number, y: number, z: number, c: Dir, base: number, top: number}[] = []
    for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
        if (!undercroft(x, y, z)) continue
        busy.add(ck(x, y, z))
        for (const q of QUARTERS) {
            if (!archFace(x, y, z, q.e1) && !archFace(x, y, z, q.e2)) continue
            const c: Dir = [q.e1[0] + q.e2[0], q.e1[1] + q.e2[1]]
            pillars.push({x, y, z, c, base: occ(x, y - 1, z) ? TERRACE.thickness : 0, top: STOREY - ARCADE.soffit})
            for (let k = y - 1; k >= 0 && !occ(x, k, z); k--) {
                busy.add(ck(x, k, z))
                pillars.push({x, y: k, z, c, base: occ(x, k - 1, z) ? TERRACE.thickness : 0, top: STOREY})
            }
        }
    }

    // ---- roof areas: building cells with nothing above, grouped by level
    const roofed = (x: number, y: number, z: number) => occ(x, y, z) && !occ(x, y + 1, z)
    const taller = (x: number, y: number, z: number) => occ(x, y, z) && occ(x, y + 1, z)
    const roofOf = new Map<string, TownSolution['roofs'][number]>()
    const roofs: TownSolution['roofs'] = []
    for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
        if (!roofed(x, y, z) || roofOf.has(ck(x, y, z))) continue
        const cells: [number, number][] = []
        const stack: [number, number][] = [[x, z]]
        const area = {level: y, style: 'hip' as 'hip' | 'gable' | 'flat', parapet: false, cells, ridge: undefined as 'x' | 'z' | undefined}
        roofOf.set(ck(x, y, z), area)
        while (stack.length) {
            const [cx, cz] = stack.pop()!
            cells.push([cx, cz])
            for (const [dx, dz] of DIRS) {
                const tx = cx + dx, tz = cz + dz
                if (!roofed(tx, y, tz) || roofOf.has(ck(tx, y, tz))) continue
                roofOf.set(ck(tx, y, tz), area); stack.push([tx, tz])
            }
        }
        cells.sort((a, b) => a[1] - b[1] || a[0] - b[0])
        const [mx, mz] = cells[0]
        const xs = cells.map(c => c[0]), zs = cells.map(c => c[1])
        const w = Math.max(...xs) - Math.min(...xs) + 1, d = Math.max(...zs) - Math.min(...zs) + 1
        const underBusy = cells.some(([cx, cz]) => busy.has(ck(cx, y + 1, cz)))
        const wing = y === 0 && cells.some(([cx, cz]) => DIRS.some(([dx, dz]) => taller(cx + dx, y, cz + dz)))
        const r = hash(seed, 'roof', mx, y, mz)
        // a gable needs one ridge direction: a rectangle whose cells along the ridge have the same neighbours across it
        const ridge: 'x' | 'z' = w > d ? 'x' : d > w ? 'z' : hash(seed, 'ridge', mx, y, mz) < 0.5 ? 'x' : 'z'
        const along: Dir = ridge === 'x' ? [1, 0] : [0, 1], across: Dir = ridge === 'x' ? [0, 1] : [1, 0]
        const gableOk = w * d === cells.length && cells.every(([cx, cz]) => {
            const nxt = [cx + along[0], cz + along[1]] as const
            if (!roofOf.has(ck(nxt[0], y, nxt[1])) || roofOf.get(ck(nxt[0], y, nxt[1])) !== area) return true
            return [1, -1].every(s => occ(cx + s * across[0], y, cz + s * across[1]) === occ(nxt[0] + s * across[0], y, nxt[1] + s * across[1]))
        })
        if (underBusy) { area.style = 'flat'; area.parapet = false }
        else if (wing) { area.style = 'flat'; area.parapet = true }
        else if (gableOk && r < 0.55) { area.style = 'gable'; area.ridge = ridge }
        else if (r < (gableOk ? 0.9 : 0.82)) area.style = 'hip'
        else { area.style = 'flat'; area.parapet = true }
        roofs.push(area)
    }

    // ---- stairs: from the ground up to a flat roof with parapets, one per roof area
    const stairs = new Map<string, {x: number, z: number, d: Dir, to: [number, number]}>()
    const stairArrivals = new Map<string, Dir>() // terrace cell -> direction of its face the stair arrives at
    for (const area of roofs) {
        if (area.level !== 0 || area.style !== 'flat' || !area.parapet) continue
        const cands: {x: number, z: number, d: Dir, to: [number, number]}[] = []
        for (const [cx, cz] of area.cells) for (const d of DIRS) {
            // the stair cell s is next to the terrace cell n (= s + d), climbing towards it, with room to walk on behind it
            const sx = cx - d[0], sz = cz - d[1]
            if (sx < 0 || sz < 0 || sx >= nx || sz >= nz) continue
            if (occ(sx, 0, sz) || occ(sx, 1, sz) || occ(sx, 2, sz) || busy.has(ck(sx, 0, sz)) || stairs.has(ck(sx, 0, sz))) continue
            const bx = sx - d[0], bz = sz - d[1]
            if (bx < 0 || bz < 0 || bx >= nx || bz >= nz || occ(bx, 0, bz) || busy.has(ck(bx, 0, bz))) continue
            cands.push({x: sx, z: sz, d, to: [cx, cz]})
        }
        if (!cands.length) continue
        const [mx, mz] = area.cells[0]
        const s = cands[Math.floor(hash(seed, 'stair', mx, mz) * cands.length)]
        stairs.set(ck(s.x, 0, s.z), s)
        busy.add(ck(s.x, 0, s.z))
        stairArrivals.set(`${s.to[0]},${s.to[1]}`, [-s.d[0], -s.d[1]])
    }

    // ---- corner types
    /** End type of a bay of cell (x, y, z) on face d at its corner towards e. */
    const cornerType = (x: number, y: number, z: number, d: Dir, e: Dir): EndType => {
        const na = occ(x + e[0], y, z + e[1]), dg = occ(x + e[0] + d[0], y, z + e[1] + d[1])
        return !na ? (dg ? 'saddle' : 'outer') : (dg ? 'inner' : 'open')
    }
    const cellPos = (x: number, y: number, z: number): Vec3 => [x * CELL, y * STOREY, z * CELL]

    // ---- doors: one per block, on a ground-floor bay facing open ground
    const doorBay = new Map<string, string>()
    const bayId = (x: number, y: number, z: number, d: Dir, side: number) => `${x}.${y}.${z}.${DIR_NAME(d)}${side > 0 ? 'r' : 'l'}`
    for (const b of blocks) {
        const cands: string[] = []
        for (const [x, z] of b.columns) {
            if (!occ(x, 0, z)) continue
            for (const d of DIRS) {
                const ex = x + d[0], ez = z + d[1]
                if (occ(ex, 0, ez) || stairs.has(ck(ex, 0, ez)) || (busy.has(ck(ex, 0, ez)) && !undercroft(ex, 0, ez))) continue
                if (stairArrivals.has(`${x},${z}`) && DIR_NAME(stairArrivals.get(`${x},${z}`)!) === DIR_NAME(d)) continue
                for (const side of [-1, 1]) cands.push(bayId(x, 0, z, d, side))
            }
        }
        if (cands.length) doorBay.set(b.id, cands[Math.floor(hash(seed, 'door', b.id) * cands.length)])
    }

    // ---- storeys: wall bays with their openings, plinths, balconies; corner posts
    const balconyP = opts.balconies ?? 0.2
    for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
        if (!occ(x, y, z)) continue
        const b = block(x, z)
        const c = cellPos(x, y, z)
        for (const d of DIRS) {
            const ex = x + d[0], ez = z + d[1]
            if (occ(ex, y, ez)) continue
            const r = rightOf(d)
            for (const side of [-1, 1]) {
                const e: Dir = [r[0] * side, r[1] * side]
                const corner = cornerType(x, y, z, d, e)
                const id = bayId(x, y, z, d, side)
                const p = pos(c[0] + d[0] * Q + e[0] * Q / 2, c[1], c[2] + d[1] * Q + e[1] * Q / 2)
                // the opening: blank where a roof or a stair is right outside, a door per block, a balcony door upstairs
                let opening: 'none' | 'window' | 'door' = 'window'
                let withBalcony = false
                const arrival = stairArrivals.get(`${x},${z}`)
                if (occ(ex, y - 1, ez) && !busy.has(ck(ex, y, ez))) opening = 'none'
                else if (y === 0 && arrival && arrival[0] === d[0] && arrival[1] === d[1]) opening = 'none'
                else if (y === 0 && doorBay.get(b.id) === id) opening = 'door'
                else if (y > 0 && balconyFree(ex, y, ez, x, z) && hash(seed, 'balcony', id) < balconyP) { opening = 'door'; withBalcony = true }
                add({id: `wall.${id}`, type: 'kit/town/wall', params: {left: side < 0 ? corner : 'open', right: side > 0 ? corner : 'open', opening},
                    position: p, rotation: [0, faceAngle(d), 0]}, 'plaster', b.plaster)
                if (opening === 'window') {
                    add({id: `window.${id}`, type: 'kit/town/window', params: {}, attach: {parent: `wall.${id}`, to: 'sill', via: 'sill'}}, 'frame', FIXED.frame)
                    add({id: `pane.${id}`, type: 'kit/town/pane', params: {}, attach: {parent: `window.${id}`, to: 'glazing', via: 'glazing'}}, 'glass', FIXED.glass)
                } else if (opening === 'door') {
                    add({id: `door.${id}`, type: 'kit/town/door', params: {}, attach: {parent: `wall.${id}`, to: 'sill', via: 'sill'}}, 'wood', b.door)
                    if (withBalcony) add({id: `balcony.${id}`, type: 'kit/town/balcony', params: {}, attach: {parent: `wall.${id}`, to: 'balcony', via: 'mount'}}, 'plaster', b.plaster)
                }
                // plinth along the ground floor, mitred round corners, left out in front of arcades and stairs
                if (y === 0 && !busy.has(ck(ex, 0, ez))) {
                    const pe = plinthEnd(x, z, d, e, corner)
                    add({id: `plinth.${id}`, type: 'kit/town/plinth', params: {left: side < 0 ? pe : 'open', right: side > 0 ? pe : 'open', ...(opening === 'door' ? {gap: 0.95} : {})},
                        position: p, rotation: [0, faceAngle(d), 0]}, 'stone', FIXED.stone)
                }
            }
        }
        corners(x, y, z, STOREY, 'post')
    }

    /** A balcony in front of cell (x, y, z)'s face into the empty cell e needs open air round it (no roofs, walls or arcades). */
    function balconyFree(ex: number, y: number, ez: number, fromX: number, fromZ: number) {
        if ([y - 1, y, y + 1].some(k => occ(ex, k, ez) || busy.has(ck(ex, k, ez)))) return false
        return DIRS.every(([dx, dz]) => {
            const lx = ex + dx, lz = ez + dz
            if (lx === fromX && lz === fromZ) return true
            return !occ(lx, y, lz) && !occ(lx, y - 1, lz) && !busy.has(ck(lx, y, lz))
        })
    }

    /** Plinth end at a corner: mitred like the wall, but only where the plinth it meets is there too. */
    function plinthEnd(x: number, z: number, d: Dir, e: Dir, corner: EndType): EndType {
        const free = (cx: number, cz: number) => !busy.has(ck(cx, 0, cz))
        if (corner === 'outer') return free(x + e[0], z + e[1]) && free(x + e[0] + d[0], z + e[1] + d[1]) ? 'outer' : 'end'
        if (corner === 'open') return free(x + e[0] + d[0], z + e[1] + d[1]) ? 'open' : 'end'
        return 'inner'
    }

    /** Corner posts of cell (x, y, z): outer corners (both neighbours empty) and inner corners (both built, diagonal empty). */
    function corners(x: number, y: number, z: number, h: number, what: string, at = y, level = y) {
        const c = cellPos(x, at, z)
        for (const q of QUARTERS) {
            const n1 = occ(x + q.e1[0], level, z + q.e1[1]), n2 = occ(x + q.e2[0], level, z + q.e2[1])
            const dg = occ(x + q.e1[0] + q.e2[0], level, z + q.e1[1] + q.e2[1])
            if (!((!n1 && !n2) || (n1 && n2 && !dg))) continue
            const k = Q - WALL / 2
            add({id: `${what}.${x}.${at}.${z}.${DIR_NAME(q.e1)}${DIR_NAME(q.e2)}`, type: 'kit/town/post', params: {height: h},
                position: pos(c[0] + (q.e1[0] + q.e2[0]) * k, c[1], c[2] + (q.e1[1] + q.e2[1]) * k)}, 'trim', FIXED.trim)
        }
    }

    // ---- roofs
    const s = slope()
    const chimneyP = opts.chimneys ?? 0.8
    const chimneyCands = new Map<string, {id: string, place: Placement}[]>()
    for (const area of roofs) {
        const y = area.level
        for (const [x, z] of area.cells) {
            const b = block(x, z)
            const c = cellPos(x, y + 1, z)
            const sideOf = (d: Dir): 'open' | 'join' | 'wall' => !occ(x + d[0], y, z + d[1]) ? 'open' : roofed(x + d[0], y, z + d[1]) ? 'join' : 'wall'
            /** An overhang may go into the cell beside the roof only if that cell and the one under it are free. */
            const overOk = (cx: number, cz: number) => !occ(cx, y + 1, cz) && !busy.has(ck(cx, y + 1, cz)) && !busy.has(ck(cx, y, cz))
            if (area.style === 'flat') {
                const parapet = area.parapet
                for (const q of QUARTERS) {
                    const side = (d: Dir): TerraceSide => { const k = sideOf(d); return k === 'open' ? (parapet ? 'parapet' : 'edge') : k }
                    const u = side(q.e1), v = side(q.e2)
                    const notch = parapet && occ(x + q.e1[0], y, z + q.e1[1]) && occ(x + q.e2[0], y, z + q.e2[1]) && !occ(x + q.e1[0] + q.e2[0], y, z + q.e1[1] + q.e2[1])
                    add({id: `terrace.${x}.${y}.${z}.${DIR_NAME(q.e1)}${DIR_NAME(q.e2)}`, type: 'kit/town/terrace', params: {u, v, ...(notch ? {notch} : {})},
                        position: c, rotation: [0, q.angle, 0]}, 'terrace', FIXED.terrace)
                }
                if (parapet) {
                    const h = TERRACE.thickness + TERRACE.guard
                    const arrival = stairArrivals.get(`${x},${z}`)
                    for (const d of DIRS) {
                        if (occ(x + d[0], y, z + d[1])) continue
                        const r = rightOf(d)
                        for (const side of [-1, 1]) {
                            const e: Dir = [r[0] * side, r[1] * side]
                            let corner = cornerType(x, y, z, d, e)
                            // a parapet running on into a taller neighbour meets that neighbour's corner post, not a parapet
                            if ((corner === 'open' || corner === 'inner') && taller(x + e[0], y, z + e[1])) corner = 'end'
                            const gap = arrival && arrival[0] === d[0] && arrival[1] === d[1] ? STAIR.width / 2 : 0
                            add({id: `parapet.${bayId(x, y + 1, z, d, side)}`, type: 'kit/town/wall', params: {
                                height: h, left: side < 0 ? corner : 'open', right: side > 0 ? corner : 'open', opening: 'none',
                                ...(gap ? (side < 0 ? {gapRight: gap} : {gapLeft: gap}) : {}),
                            }, position: pos(c[0] + d[0] * Q + e[0] * Q / 2, c[1], c[2] + d[1] * Q + e[1] * Q / 2), rotation: [0, faceAngle(d), 0]}, 'plaster', b.plaster)
                        }
                    }
                    corners(x, y, z, h, 'parapet-post', y + 1, y)
                }
                continue
            }
            // pitched: one slab per quarter
            const gableAxis: Dir | null = area.style === 'gable' ? (area.ridge === 'x' ? [1, 0] : [0, 1]) : null
            const isGable = (d: Dir) => !!gableAxis && d[0] * gableAxis[0] + d[1] * gableAxis[1] !== 0
            const roofSide = (d: Dir): RoofSide => { const k = sideOf(d); return k === 'open' ? (isGable(d) ? 'gable' : 'eave') : k }
            for (const q of QUARTERS) {
                const u = roofSide(q.e1), v = roofSide(q.e2)
                const exposed = (k: RoofSide) => k === 'eave' || k === 'gable'
                const uStrip = exposed(u) && overOk(x + q.e1[0], z + q.e1[1])
                const vStrip = exposed(v) && overOk(x + q.e2[0], z + q.e2[1])
                const dgx = x + q.e1[0] + q.e2[0], dgz = z + q.e1[1] + q.e2[1]
                /** How the strip along face a ends towards b. */
                const stripEnd = (a: Dir, bDir: Dir, other: boolean): StripEnd => {
                    const t = cornerType(x, y, z, a, bDir)
                    if (t === 'outer') return other && overOk(dgx, dgz) ? 'outer' : 'end'
                    if (t === 'saddle' || t === 'inner') return 'inner'
                    // runs on along the neighbour's face: only if the neighbour has a roof here with its own strip
                    const nbx = x + bDir[0], nbz = z + bDir[1]
                    return roofed(nbx, y, nbz) && overOk(nbx + a[0], nbz + a[1]) ? 'open' : 'end'
                }
                let uEnd = uStrip ? stripEnd(q.e1, q.e2, vStrip) : 'end'
                let vEnd = vStrip ? stripEnd(q.e2, q.e1, uStrip) : 'end'
                if (uEnd === 'outer' && vEnd !== 'outer') uEnd = 'end'
                if (vEnd === 'outer' && uEnd !== 'outer') vEnd = 'end'
                const diag = area.style === 'hip' && !occ(dgx, y, dgz)
                const qid = `${x}.${y}.${z}.${DIR_NAME(q.e1)}${DIR_NAME(q.e2)}`
                add({id: `roof.${qid}`, type: 'kit/town/roof', params: {
                    u, v, ...(diag ? {diag} : {}), uEnd, vEnd, ...(exposed(u) && !uStrip ? {uOver: 0} : {}), ...(exposed(v) && !vStrip ? {vOver: 0} : {}),
                }, position: c, rotation: [0, q.angle, 0]}, 'roof', b.roof)
                // a chimney can stand in the middle of a quarter that is one plane: one eave, the other side covered
                for (const [a, other] of [[u, v], [v, u]] as const) {
                    if (a !== 'eave' || other === 'eave' || other === 'gable') continue
                    const eave = a === u ? q.e1 : q.e2, inward = a === u ? q.e2 : q.e1
                    const centre = pos(c[0] + (eave[0] + inward[0]) * Q / 2, c[1] + ROOF.thickness + s * Q / 2, c[2] + (eave[1] + inward[1]) * Q / 2)
                    const ridgeTop = ROOF.thickness + s * Q, here = ROOF.thickness + s * Q / 2
                    const height = Math.max(CHIMNEY.aboveRoof, ridgeTop - here + CHIMNEY.aboveRidge)
                    const list = chimneyCands.get(b.id) ?? []
                    list.push({id: `chimney.${qid}`, place: {id: `chimney.${qid}`, type: 'kit/town/chimney', params: {height: r6(height)}, position: centre, rotation: [0, xAngle(eave), 0]}})
                    chimneyCands.set(b.id, list)
                }
            }
            // gable ends: infill between the wall tops and the slab, bay by bay
            if (gableAxis) for (const d of DIRS) {
                if (!isGable(d) || occ(x + d[0], y, z + d[1])) continue
                const r = rightOf(d)
                for (const side of [-1, 1]) {
                    const e: Dir = [r[0] * side, r[1] * side]
                    const hMid = s * Q, hCorner = occ(x + e[0], y, z + e[1]) ? s * Q : 0
                    const joinCorner = roofed(x + e[0], y, z + e[1]) && !occ(x + e[0] + d[0], y, z + e[1] + d[1])
                    add({id: `gable.${bayId(x, y + 1, z, d, side)}`, type: 'kit/town/gable', params: {
                        hLeft: r6(side < 0 ? hCorner : hMid), hRight: r6(side > 0 ? hCorner : hMid),
                        joinLeft: side < 0 ? joinCorner : true, joinRight: side > 0 ? joinCorner : true,
                    }, position: pos(c[0] + d[0] * Q + e[0] * Q / 2, c[1], c[2] + d[1] * Q + e[1] * Q / 2), rotation: [0, faceAngle(d), 0]}, 'plaster', b.plaster)
                }
            }
        }
    }
    for (const b of blocks) {
        const list = chimneyCands.get(b.id)
        if (!list?.length || hash(seed, 'chimney?', b.id) >= chimneyP) continue
        const pickd = list[Math.floor(hash(seed, 'chimney', b.id) * list.length)]
        add(pickd.place, 'brick', FIXED.brick)
    }

    // ---- arcades
    for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
        if (!undercroft(x, y, z)) continue
        const b = block(x, z)
        const c = cellPos(x, y, z)
        const joins = Object.fromEntries(DIRS.filter(d => undercroft(x + d[0], y, z + d[1])).map(d => [DIR_NAME(d), true]))
        add({id: `soffit.${x}.${y}.${z}`, type: 'kit/town/soffit', params: joins, position: pos(c[0], c[1] + STOREY - ARCADE.soffit, c[2])}, 'plaster', b.plaster)
        for (const d of DIRS) {
            if (!archFace(x, y, z, d)) continue
            add({id: `arch.${x}.${y}.${z}.${DIR_NAME(d)}`, type: 'kit/town/arch', params: {}, position: pos(c[0] + d[0] * Q, c[1], c[2] + d[1] * Q), rotation: [0, faceAngle(d), 0]}, 'plaster', b.plaster)
        }
    }
    for (const p of pillars) {
        const c = cellPos(p.x, p.y, p.z), k = Q - ARCADE.pillar / 2
        add({id: `pillar.${p.x}.${p.y}.${p.z}.${p.c[0] > 0 ? 'p' : 'n'}x${p.c[1] > 0 ? 'p' : 'n'}z`, type: 'kit/town/pillar', params: {height: r6(p.top - p.base)},
            position: pos(c[0] + p.c[0] * k, c[1] + p.base, c[2] + p.c[1] * k)}, 'stone', FIXED.stone)
    }

    // ---- stairs
    for (const st of stairs.values()) {
        const c = cellPos(st.x, 0, st.z)
        add({id: `stair.${st.x}.0.${st.z}`, type: 'kit/town/stair', params: {}, position: pos(c[0] - st.d[0] * Q, 0, c[2] - st.d[1] * Q), rotation: [0, faceAngle(st.d), 0]}, 'stone', FIXED.stone)
    }

    return {placements, materials, blocks, roofs}
}
