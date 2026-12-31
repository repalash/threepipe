import type {HairStrands, Steps} from '@threepipe/plugin-human'
import {BufferAttribute, BufferGeometry2, MathUtils} from 'threepipe'

/** Haircuts that were made by people, as files of scripts/haircuts. Only from meshes whose licence lets everyone use them: see plans/character-studio.md of plugin-human */
export const HAIRCUTS: Record<string, string> = {}

/** A haircut on the head of the model at rest */
export interface Haircut {strands: number, /** Points of each strand */ each: number, triangles: Uint32Array, points: Float32Array}

export function readHaircut(file: ArrayBuffer): Haircut {
    const [magic, version, strands, each] = new Uint32Array(file, 0, 4)
    if (magic !== 0x54554348 || version !== 1) throw new Error('Face: this is not a haircut')
    const range = new Float32Array(file, 16, 6), triangles = new Uint32Array(file, 40, strands), places = new Uint16Array(file, 40 + 4 * strands, 3 * strands * each)
    return {strands, each, triangles, points: Float32Array.from(places, (v, i) => range[i % 3] + v / 65535 * range[3 + i % 3])}
}

/** A head: the places of its vertices at rest and on this person, and their normals there */
export interface HeadPlaces {rest: ArrayLike<number>, now: ArrayLike<number>, normal: ArrayLike<number>}

const SAMPLES = 400, CELL = 0.012, CLEAR = 0.0035

/**
 * A haircut on a person. It moves as a whole, by a smooth field that follows how the head differs from the one at rest: strands that
 * followed the skin one by one would lose each other. Then what is in the skin comes out of it.
 * @param share how many of the strands
 */
export function *fitHaircut({strands, each, triangles, points: from}: Haircut, {rest, now, normal}: HeadPlaces, share = 1): Steps<Haircut> {
    const many = Math.round(strands * MathUtils.clamp(share, 0, 1)), points = from.slice(0, 3 * many * each)
    // some places all over the scalp, not in the face, and how they moved
    let top = -Infinity
    for (let i = 1; i < rest.length; i += 3) top = Math.max(top, rest[i])
    const scalp: number[] = []
    for (let i = 0; i < rest.length; i += 3) if (rest[i + 1] > top - 0.2 && rest[i + 2] < 0.075) scalp.push(i)
    const step = Math.max(1, Math.floor(scalp.length / SAMPLES)), at: number[] = []
    for (let k = 0; k < scalp.length; k += step) for (const a of [rest, now]) for (let c = 0; c < 3; c++) at.push(a[scalp[k] + c] - (a === now ? rest[scalp[k] + c] : 0))
    const field = Float64Array.from(at)
    for (let i = 0; i < points.length; i += 3) {
        if (i % 24000 === 23997) yield
        const px = points[i], py = points[i + 1], pz = points[i + 2]
        let near = Infinity
        for (let k = 0; k < field.length; k += 6) near = Math.min(near, (field[k] - px) ** 2 + (field[k + 1] - py) ** 2 + (field[k + 2] - pz) ** 2)
        // the further away, the wider the part of the head that moves it
        const wide = 2 * Math.max(0.03, 0.7 * Math.sqrt(near)) ** 2
        let x = 0, y = 0, z = 0, all = 0
        for (let k = 0; k < field.length; k += 6) {
            const w = Math.exp(-((field[k] - px) ** 2 + (field[k + 1] - py) ** 2 + (field[k + 2] - pz) ** 2 - near) / wide)
            x += w * field[k + 3]
            y += w * field[k + 4]
            z += w * field[k + 5]
            all += w
        }
        points[i] += x / all
        points[i + 1] += y / all
        points[i + 2] += z / all
    }
    yield
    const cells = new Map<number, number[]>(), cell = (x: number, y: number, z: number) => (Math.floor(x / CELL) + 64) * 16384 + (Math.floor(y / CELL) + 64) * 128 + Math.floor(z / CELL) + 64
    for (let i = 0; i < now.length; i += 3) {
        const key = cell(now[i], now[i + 1], now[i + 2]), list = cells.get(key)
        if (list) list.push(i)
        else cells.set(key, [i])
    }
    for (let round = 0; round < 2; round++) for (let i = 0; i < points.length; i += 3) {
        if (i % 24000 === 23997) yield
        // the roots stay
        if (i % (3 * each) === 0) continue
        const x = points[i], y = points[i + 1], z = points[i + 2]
        let near = 2 * CELL * CELL, v = -1
        for (let k = 0; k < 27; k++) for (const j of cells.get(cell(x + (k % 3 - 1) * CELL, y + (Math.floor(k / 3) % 3 - 1) * CELL, z + (Math.floor(k / 9) - 1) * CELL)) ?? []) {
            const d = (now[j] - x) ** 2 + (now[j + 1] - y) ** 2 + (now[j + 2] - z) ** 2
            if (d < near) {
                near = d
                v = j
            }
        }
        if (v < 0) continue
        // rises from the root on, and lies on the skin nowhere
        const out = (x - now[v]) * normal[v] + (y - now[v + 1]) * normal[v + 1] + (z - now[v + 2]) * normal[v + 2], want = CLEAR * Math.min(1, (i / 3 % each) / 2)
        if (out < want) for (let c = 0; c < 3; c++) points[i + c] += (want - out) * normal[v + c]
    }
    return {strands: many, each, triangles: triangles.slice(0, many), points}
}

/** The strands of a haircut with what else hair needs, in one with those that grow under it */
export function haircutStrands({strands, each, triangles, points}: Haircut, under: HairStrands, o: {pigment: [number, number], grey: number, radius: number}, random: () => number): HairStrands {
    const n = strands + under.counts.length, pigment = new Float32Array(2 * n), radius = new Float32Array(n), taper = new Float32Array(strands * each)
    for (let i = 0; i < strands; i++) {
        const white = random() < o.grey, k = 0.75 + 0.5 * random()
        pigment[2 * i] = white ? 0.04 : o.pigment[0] * k
        pigment[2 * i + 1] = white ? 0 : o.pigment[1] * k
        radius[i] = o.radius * (0.8 + 0.4 * random())
        for (let j = 0; j < each; j++) taper[i * each + j] = 1 - 0.6 * (j / (each - 1)) ** 3
    }
    pigment.set(under.pigment as Float32Array, 2 * strands)
    radius.set(under.radius as Float32Array, strands)
    const joined = <T extends Float32Array | Uint32Array>(a: T, b: ArrayLike<number>): T => {
        const c = new (a.constructor as any)(a.length + b.length)
        c.set(a)
        c.set(b, a.length)
        return c
    }
    const counts = new Uint16Array(n).fill(each, 0, strands)
    counts.set(under.counts, strands)
    return {points: joined(points, under.points), counts, triangles: joined(triangles, under.triangles!), taper: joined(taper, under.taper!), pigment, radius}
}

/** The surface of a head with other places for its vertices, to grow hair on */
export function headWith(rest: BufferGeometry2, now: Float32Array, normal: Float32Array): BufferGeometry2 {
    const g = new BufferGeometry2()
    for (const name of ['uv', 'scalp']) g.setAttribute(name, rest.attributes[name])
    g.setIndex(rest.index)
    g.setAttribute('position', new BufferAttribute(now, 3))
    g.setAttribute('normal', new BufferAttribute(normal, 3))
    return g
}
