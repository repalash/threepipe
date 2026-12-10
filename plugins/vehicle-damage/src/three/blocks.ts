import {BufferAttribute, BufferGeometry, InterleavedBufferAttribute} from 'three'
import type {RigidBlock} from '../lattice'

/** A connected piece of a geometry: its triangles (indices of their first corner in the index) and its box. */
export interface GeometryPiece {triangles: number[], lo: [number, number, number], hi: [number, number, number]}

/** Which way a geometry's triangles are listed: its index, or 0..n-1 for a non-indexed one. */
function indexOf(g: BufferGeometry) {
    const n = g.getAttribute('position').count
    return g.index ? g.index.array : Uint32Array.from({length: n}, (_, i) => i)
}

/**
 * The connected pieces of a geometry (triangles sharing a corner, with corners at the same position welded: a
 * flat-shaded mesh lists each corner once per face).
 */
export function geometryPieces(g: BufferGeometry): GeometryPiece[] {
    const p = g.getAttribute('position'), n = p.count, idx = indexOf(g)
    const weld = new Map<string, number>(), id = new Int32Array(n)
    for (let i = 0; i < n; i++) {
        const k = `${p.getX(i).toFixed(5)},${p.getY(i).toFixed(5)},${p.getZ(i).toFixed(5)}`
        let w = weld.get(k)
        if (w === undefined) weld.set(k, w = i)
        id[i] = w
    }
    const par = Int32Array.from({length: n}, (_, i) => i)
    const find = (x: number): number => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x] } return x }
    for (let t = 0; t + 2 < idx.length; t += 3) { const a = find(id[idx[t]]); par[find(id[idx[t + 1]])] = a; par[find(id[idx[t + 2]])] = a }
    const at = new Map<number, GeometryPiece>(), out: GeometryPiece[] = []
    for (let t = 0; t + 2 < idx.length; t += 3) {
        const r = find(id[idx[t]])
        let c = at.get(r)
        if (!c) { at.set(r, c = {triangles: [], lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity]}); out.push(c) }
        c.triangles.push(t)
        for (let j = 0; j < 3; j++) {
            const v = idx[t + j], q = [p.getX(v), p.getY(v), p.getZ(v)]
            for (let k = 0; k < 3; k++) { c.lo[k] = Math.min(c.lo[k], q[k]); c.hi[k] = Math.max(c.hi[k], q[k]) }
        }
    }
    return out
}

interface Box {lo: ArrayLike<number>, hi: ArrayLike<number>}

/** The share of box `a`'s volume inside box `b`. */
function within(a: Box, b: Box) {
    let v = 1, w = 1
    for (let k = 0; k < 3; k++) { v *= Math.max(0, Math.min(a.hi[k], b.hi[k]) - Math.max(a.lo[k], b.lo[k])); w *= a.hi[k] - a.lo[k] }
    return w > 0 ? v / w : 0
}

const blockBox = (b: RigidBlock): Box => ({lo: [b.center.x - b.half.x, b.center.y - b.half.y, b.center.z - b.half.z], hi: [b.center.x + b.half.x, b.center.y + b.half.y, b.center.z + b.half.z]})

/**
 * The rigid block of a model part (its geometry in the body's frame), for {@link RigidBlock}: an engine group is more
 * than the block (the radiator in front, a plate a few cm deep; hoses, belts; a pickup's even holds the frame rails).
 * The block is the part's largest compact piece (a connected piece with no side under `compact` m: plates, hoses and
 * rails are not) with the compact pieces at least half inside its box (a block modelled in several pieces; one that
 * only touches it, an air box reaching to the radiator, is not part of it). Null when no piece is compact.
 */
export function findRigidBlock(g: BufferGeometry, name: string, compact = 0.15): RigidBlock | null {
    const side = (c: GeometryPiece) => [0, 1, 2].map(k => c.hi[k] - c.lo[k])
    const pieces = geometryPieces(g).filter(c => Math.min(...side(c)) >= compact)
    if (!pieces.length) return null
    pieces.sort((a, b) => side(b).reduce((s, v) => s * v) - side(a).reduce((s, v) => s * v))
    const core = pieces[0], parts = pieces.filter(c => c === core || within(c, core) >= 0.5)
    const lo = [0, 1, 2].map(k => Math.min(...parts.map(c => c.lo[k]))), hi = [0, 1, 2].map(k => Math.max(...parts.map(c => c.hi[k])))
    return {name, center: {x: (lo[0] + hi[0]) / 2, y: (lo[1] + hi[1]) / 2, z: (lo[2] + hi[2]) / 2}, half: {x: (hi[0] - lo[0]) / 2, y: (hi[1] - lo[1]) / 2, z: (hi[2] - lo[2]) / 2}}
}

/** A geometry of some of `g`'s triangles (their corners' indices in `g`'s index), only the vertices they use. */
function subset(g: BufferGeometry, idx: ArrayLike<number>, triangles: number[]) {
    const remap = new Map<number, number>(), order: number[] = [], index: number[] = []
    for (const t of triangles) for (let j = 0; j < 3; j++) {
        const v = idx[t + j]
        let r = remap.get(v)
        if (r === undefined) { remap.set(v, r = order.length); order.push(v) }
        index.push(r)
    }
    const out = new BufferGeometry()
    for (const [key, a] of Object.entries(g.attributes) as [string, BufferAttribute | InterleavedBufferAttribute][]) {
        // the stored values, copied as they are into the same array type (a normalized Uint8 colour stays one: read
        // through getComponent it is decoded to 0-1, and 255 written back as 1). An interleaved attribute's values sit
        // in its buffer at its offset, a stride apart; the copy is a plain attribute.
        const s = a.itemSize, inter = a instanceof InterleavedBufferAttribute
        const src = inter ? a.data.array : a.array, stride = inter ? a.data.stride : s, offset = inter ? a.offset : 0
        const Ctor = (src as Float32Array).constructor as new (n: number) => Float32Array
        const dst = new Ctor(order.length * s)
        for (let i = 0; i < order.length; i++) for (let k = 0; k < s; k++) dst[i * s + k] = src[order[i] * stride + offset + k]
        out.setAttribute(key, new BufferAttribute(dst, s, a.normalized))
    }
    out.setIndex(index)
    return out
}

/**
 * Splits a model part's geometry (the body's frame) into the pieces at least half inside a rigid block's box (they move
 * with the block: a deformer's rigid group named after it) and the rest (bent with the lattice like the body: the
 * radiator and hoses in front of an engine block follow the crushed nose). Null for a side with no triangles. Groups
 * (multi-material ranges) are not kept: split a part per material first.
 */
export function splitByBlock(g: BufferGeometry, block: RigidBlock): {block: BufferGeometry | null, rest: BufferGeometry | null} {
    const idx = indexOf(g), box = blockBox(block), inside: number[] = [], rest: number[] = []
    for (const c of geometryPieces(g)) {
        // appended one by one: a spread passes each triangle as an argument (a large piece passes the engine's limit)
        const side = within(c, box) >= 0.5 ? inside : rest
        for (const t of c.triangles) side.push(t)
    }
    return {block: inside.length ? subset(g, idx, inside) : null, rest: rest.length ? subset(g, idx, rest) : null}
}
