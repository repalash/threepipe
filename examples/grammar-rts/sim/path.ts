// Pathfinding on the tile grid: A* (8 neighbours, no corner cutting, octile distance) with a binary heap over typed
// arrays, to a tile or to the ring of tiles round a rectangle (a building's footprint, a tree), then smoothed by line
// of sight into a few waypoints. Gates are open to their owner.

import {TILE} from './defs.js'

/** Why a tile is blocked (bits): terrain (water, rock), a building, a resource (tree, rock, bush), a wall */
export const BLOCK_TERRAIN = 1, BLOCK_BUILDING = 2, BLOCK_NODE = 4

export class PathGrid {
    readonly block: Uint8Array
    /** the owner whose gate is on the tile (they pass it), else −1 */
    readonly gate: Int8Array
    // the search's arrays, reused (a generation stamp marks the tiles of the current search)
    private _g: Float32Array
    private _came: Int32Array
    private _stamp: Uint32Array
    private _closed: Uint32Array
    private _gen = 0
    private _heap: Int32Array
    private _heapF: Float32Array
    private _heapSize = 0
    /** nodes expanded by the last search (for the tests and the budget) */
    expanded = 0

    /** `cell`: a square's side in metres */
    constructor(readonly w: number, readonly h: number, readonly cell = TILE) {
        const n = w * h
        this.block = new Uint8Array(n)
        this.gate = new Int8Array(n).fill(-1)
        this._g = new Float32Array(n)
        this._came = new Int32Array(n)
        this._stamp = new Uint32Array(n)
        this._closed = new Uint32Array(n)
        this._heap = new Int32Array(n + 1)
        this._heapF = new Float32Array(n + 1)
    }

    inside(tx: number, tz: number) {
        return tx >= 0 && tz >= 0 && tx < this.w && tz < this.h
    }
    /** Whether a unit of `owner` may stand on the tile */
    passable(tx: number, tz: number, owner = -1): boolean {
        if (!this.inside(tx, tz)) return false
        const i = tz * this.w + tx
        const b = this.block[i]
        if (b === 0) return true
        return b === BLOCK_BUILDING && owner >= 0 && this.gate[i] === owner
    }

    private _push(i: number, f: number) {
        let k = ++this._heapSize
        const heap = this._heap, hf = this._heapF
        while (k > 1) {
            const p = k >> 1
            if (hf[p] <= f) break
            heap[k] = heap[p]; hf[k] = hf[p]
            k = p
        }
        heap[k] = i; hf[k] = f
    }
    private _pop(): number {
        const heap = this._heap, hf = this._heapF
        const top = heap[1]
        const i = heap[this._heapSize], f = hf[this._heapSize]
        this._heapSize--
        let k = 1
        const n = this._heapSize
        while (true) {
            let c = k * 2
            if (c > n) break
            if (c + 1 <= n && hf[c + 1] < hf[c]) c++
            if (hf[c] >= f) break
            heap[k] = heap[c]; hf[k] = hf[c]
            k = c
        }
        heap[k] = i; hf[k] = f
        return top
    }

    /**
     * Tiles from (sx, sz) to a goal: the tiles touching (or inside, where passable) the rectangle x0..x1, z0..z1
     * (inclusive tiles; a single tile for a point). `reach` tiles around the rectangle count as arrived (1: next to it).
     * The start may be blocked (a unit inside a new foundation walks out). Returns the tile indices, start first, or
     * the path to the tile nearest the goal when it cannot be reached (`partial`), or null when the start is boxed in.
     */
    find(sx: number, sz: number, x0: number, z0: number, x1: number, z1: number, owner: number, reach = 0, maxNodes = 12000): {tiles: number[], partial: boolean} | null {
        const w = this.w
        if (++this._gen === 0xffffffff) { this._stamp.fill(0); this._closed.fill(0); this._gen = 1 }
        const gen = this._gen
        sx = Math.max(0, Math.min(w - 1, sx)); sz = Math.max(0, Math.min(this.h - 1, sz))
        const start = sz * w + sx
        const hOf = (x: number, z: number) => {
            const dx = Math.max(x0 - x, 0, x - x1), dz = Math.max(z0 - z, 0, z - z1)
            return Math.max(dx, dz) + 0.41421356 * Math.min(dx, dz)
        }
        const arrived = (x: number, z: number) => Math.max(x0 - x, 0, x - x1) <= reach && Math.max(z0 - z, 0, z - z1) <= reach
        this._heapSize = 0
        this._g[start] = 0
        this._stamp[start] = gen
        this._came[start] = -1
        this._push(start, hOf(sx, sz))
        let best = start, bestH = hOf(sx, sz)
        this.expanded = 0
        let goal = -1
        while (this._heapSize > 0) {
            const i = this._pop()
            if (this._closed[i] === gen) continue
            this._closed[i] = gen
            const x = i % w, z = (i - x) / w
            if (arrived(x, z) && (i === start || this.passable(x, z, owner))) { goal = i; break }
            const hi = hOf(x, z)
            if (hi < bestH) { bestH = hi; best = i }
            if (++this.expanded > maxNodes) break
            const gi = this._g[i]
            for (let d = 0; d < 8; d++) {
                const dx = DX[d], dz = DZ[d]
                const nx = x + dx, nz = z + dz
                if (!this.passable(nx, nz, owner)) continue
                // diagonals only when both sides are open (no cutting a corner of a building)
                if (dx && dz && (!this.passable(x + dx, z, owner) || !this.passable(x, z + dz, owner))) continue
                const j = nz * w + nx
                if (this._closed[j] === gen) continue
                const ng = gi + (dx && dz ? 1.41421356 : 1)
                if (this._stamp[j] === gen && ng >= this._g[j]) continue
                this._stamp[j] = gen
                this._g[j] = ng
                this._came[j] = i
                this._push(j, ng + hOf(nx, nz) * 1.001)
            }
        }
        const end = goal >= 0 ? goal : best
        if (end === start && goal < 0 && !arrived(sx, sz)) return null
        const tiles: number[] = []
        for (let i = end; i >= 0; i = this._came[i]) {
            tiles.push(i)
            if (i === start) break
        }
        tiles.reverse()
        return {tiles, partial: goal < 0}
    }

    /** Whether a straight walk from a to b (metres) stays on passable tiles, with a body of half-width r */
    lineOfSight(ax: number, az: number, bx: number, bz: number, owner: number, r = 0.5): boolean {
        const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz)
        if (len < 1e-6) return true
        const nx = -dz / len * r, nz = dx / len * r
        return this._ray(ax + nx, az + nz, bx + nx, bz + nz, owner) && this._ray(ax - nx, az - nz, bx - nx, bz - nz, owner) && this._ray(ax, az, bx, bz, owner)
    }

    /** The tiles a segment crosses (Amanatides and Woo's traversal), all passable */
    private _ray(ax: number, az: number, bx: number, bz: number, owner: number): boolean {
        const C = this.cell
        let tx = Math.floor(ax / C), tz = Math.floor(az / C)
        const ex = Math.floor(bx / C), ez = Math.floor(bz / C)
        const dx = bx - ax, dz = bz - az
        const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1
        const tdx = dx !== 0 ? Math.abs(C / dx) : Infinity, tdz = dz !== 0 ? Math.abs(C / dz) : Infinity
        let tmx = dx !== 0 ? ((dx > 0 ? (tx + 1) * C - ax : ax - tx * C) / Math.abs(dx)) : Infinity
        let tmz = dz !== 0 ? ((dz > 0 ? (tz + 1) * C - az : az - tz * C) / Math.abs(dz)) : Infinity
        for (let k = 0; k < 400; k++) {
            if (!this.passable(tx, tz, owner)) return false
            if (tx === ex && tz === ez) return true
            if (tmx < tmz) { tmx += tdx; tx += sx } else { tmz += tdz; tz += sz }
        }
        return true
    }

    /**
     * A tile path as waypoints (metres): the tiles' centres, each kept only when the one after it is out of sight
     * of the last kept (string pulling), the last point `end` when given
     */
    smooth(tiles: number[], fromX: number, fromZ: number, owner: number, end?: [number, number]): number[] {
        const C = this.cell
        const pts: number[] = []
        for (let k = 1; k < tiles.length; k++) {
            const i = tiles[k], x = i % this.w, z = (i - x) / this.w
            pts.push((x + 0.5) * C, (z + 0.5) * C)
        }
        if (end) {
            if (pts.length) { pts[pts.length - 2] = end[0]; pts[pts.length - 1] = end[1] } else pts.push(end[0], end[1])
        }
        const out: number[] = []
        let ax = fromX, az = fromZ
        let k = 0
        const n = pts.length / 2
        while (k < n) {
            // the furthest point in sight of (ax, az)
            let far = k
            for (let j = Math.min(n - 1, k + 24); j > k; j--) {
                if (this.lineOfSight(ax, az, pts[j * 2], pts[j * 2 + 1], owner)) { far = j; break }
            }
            out.push(pts[far * 2], pts[far * 2 + 1])
            ax = pts[far * 2]; az = pts[far * 2 + 1]
            k = far + 1
        }
        return out
    }

    /** The passable tile nearest (tx, tz) within `radius` tiles (rings outward), or null */
    nearestPassable(tx: number, tz: number, owner = -1, radius = 12): [number, number] | null {
        if (this.passable(tx, tz, owner)) return [tx, tz]
        for (let r = 1; r <= radius; r++) {
            let best: [number, number] | null = null, bd = Infinity
            for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
                if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue
                if (!this.passable(tx + dx, tz + dz, owner)) continue
                const d = dx * dx + dz * dz
                if (d < bd) { bd = d; best = [tx + dx, tz + dz] }
            }
            if (best) return best
        }
        return null
    }
}

const DX = [1, -1, 0, 0, 1, 1, -1, -1]
const DZ = [0, 0, 1, -1, 1, -1, 1, -1]
