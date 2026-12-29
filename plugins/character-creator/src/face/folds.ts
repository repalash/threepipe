import {MathUtils} from 'threepipe'
import {gaussian, seededRandom} from '@threepipe/plugin-human'
import {FACE_LINES, type FaceLines} from '../sculpt/wrinkles'
import type {FaceModelInfo} from './FaceModel'

const {smoothstep, clamp, lerp} = MathUtils
const TAU = 2 * Math.PI, mm = 1e-3

/** The lines and folds of one person: each a strength, where 1 is usual for the age, 0 none and 1.5 strong */
export interface FaceFolds extends FaceLines {
    /** Another number, other lines. Else they go with the seed of the person */
    seed?: number
}

interface Head {base: Float32Array, normal: Float32Array, uv: ArrayLike<number>, index: Uint32Array, unique: Uint32Array, own: Uint32Array, move: {index: Uint16Array, weight: Uint16Array}, info: FaceModelInfo}
/** What differs in the lines of one person, for each of the own vertices. `shift`: where their folds are, in uv */
interface Person {seed: number, shift: Float32Array, swap: Float32Array, lines: Float32Array, ages: Map<number, Float32Array>}

/** A groove, and the skin that it pushes up beside it. `d`: distance from its middle, `w`: its width */
const groove = (d: number, w: number) => {
    const a = d / w, b = (Math.abs(d) - 2.1 * w) / (1.1 * w)
    return (a * a < 30 ? -Math.exp(-0.5 * a * a) : 0) + (b * b < 30 ? 0.5 * Math.exp(-0.5 * b * b) : 0)
}

/**
 * Age for one person in place of that of the head the model was made from. What the ages of the model do is taken apart: the sagging,
 * which is what the coarse mesh can follow, and the folds, which are the rest. The folds of a person are those folds a few mm away and
 * on the other side here and there, with lines from rules on the forehead and between the brows, where people differ most.
 * Then each region has a strength of its own.
 */
export class FoldMaker {
    /** Share of each region (rows of the order of FACE_LINES) and of the rest (the last row), in 1/255 */
    private _regions: Uint8Array
    /** 0 to 1: where folds may move. Not at eyes, mouth, nose and ears, where the shape has to fit */
    private _free: Float32Array
    private _split = new Map<number, {broad: Float32Array, fine: Float32Array, map: Int16Array}>()
    private _person?: Person
    /** How u and v change along the skin at each vertex, for 1 m in x, y and z */
    private _along: Float32Array

    constructor(private _head: Head) {
        const {base, own, info} = _head, n = own.length, {mouth, nose, earL, earR} = info.places, eyes = info.eyes[info.ages[0]], rows = FACE_LINES.length + 1
        this._regions = new Uint8Array(rows * n)
        this._free = new Float32Array(n)
        const far = (p: number[], x: number, y: number, z: number) => Math.sqrt((x - p[0]) ** 2 + (y - p[1]) ** 2 + (z - p[2]) ** 2), bell = (x: number, r: number) => Math.exp(-0.5 * (x / r) ** 2), w = new Float32Array(rows), near = Math.abs(eyes[0][0]), high = eyes[0][1]
        for (let i = 0; i < n; i++) {
            const o = 3 * own[i], x = base[o], y = base[o + 1], z = base[o + 2], side = Math.abs(x), up = y - high, front = smoothstep(z, 0, 0.035)
            // from beside the nose to below the corner of the mouth
            const ax = 0.018, ay = nose[1] + 0.005, bx = 0.037, by = mouth[1] - 0.008, t = clamp(((side - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1)
            w.set([
                smoothstep(up, 0.0235, 0.0355) * front,
                bell(side, 0.012) * smoothstep(up, -0.0045, 0.0075) * (1 - smoothstep(up, 0.0285, 0.0395)) * front,
                bell(side - near - 0.0235, 0.014) * bell(up + 0.0025, 0.015) * bell(z - 0.055, 0.02),
                bell(side - near - 0.0015, 0.017) * bell(up + 0.0245, 0.011) * front,
                bell(Math.hypot(side - ax - t * (bx - ax), y - ay - t * (by - ay)), 0.009) * front,
                bell(side - 0.031, 0.01) * bell(y - mouth[1] + 0.019, 0.012) * front,
                1 - smoothstep(y, -0.11, -0.09),
                bell(side - 0.057, 0.016) * bell(y + 0.035, 0.024) * bell(z - 0.05, 0.03) + bell(side - 0.07, 0.012) * bell(y - 0.035, 0.018) * bell(z - 0.04, 0.025),
                0.15,
            ])
            let sum = 0
            for (let k = 0; k < rows; k++) sum += w[k]
            const eye = Math.min(far(eyes[0], x, y, z), far(eyes[1], x, y, z)), away = smoothstep(eye, 0.0135, 0.02)
            for (let k = 0; k < rows; k++) this._regions[k * n + i] = Math.round(255 * w[k] / sum * away)
            const ear = Math.min(far(earL, x, y, z), far(earR, x, y, z))
            this._free[i] = smoothstep(eye, 0.015, 0.026) * smoothstep(Math.hypot(0.62 * (x - mouth[0]), 1.6 * (y - mouth[1]), z - mouth[2]), 0.012, 0.024) * smoothstep(ear, 0.022, 0.036) *
                smoothstep(Math.hypot(x - nose[0], y - nose[1], z - nose[2]), 0.013, 0.028) * smoothstep(z, -0.03, 0.005) * smoothstep(y, -0.135, -0.115)
        }
        this._along = gradients(_head)
    }

    /** What an age moves, in sagging that the coarse mesh can follow, and folds */
    private _parts(age: number, moved: Float32Array) {
        let parts = this._split.get(age)
        if (!parts) {
            const {own, move: {index, weight}, info} = this._head, K = info.neighbours, n = own.length, low = new Float32Array(3 * info.modes.vertices), sum = new Float32Array(info.modes.vertices)
            for (let i = 0; i < n; i++) {
                for (let k = K * i; k < K * i + K; k++) {
                    const w = weight[k], j = index[k]
                    sum[j] += w
                    for (let c = 0; c < 3; c++) low[3 * j + c] += w * moved[3 * own[i] + c]
                }
            }
            for (let j = 0; j < sum.length; j++) if (sum[j]) for (let c = 0; c < 3; c++) low[3 * j + c] /= sum[j]
            const broad = new Float32Array(3 * n), fine = new Float32Array(3 * n)
            for (let i = 0; i < n; i++) {
                let all = 0
                for (let k = K * i; k < K * i + K; k++) {
                    const w = weight[k]
                    all += w
                    for (let c = 0; c < 3; c++) broad[3 * i + c] += w * low[3 * index[k] + c]
                }
                for (let c = 0; c < 3; c++) {
                    if (all) broad[3 * i + c] /= all
                    fine[3 * i + c] = moved[3 * own[i] + c] - broad[3 * i + c]
                }
            }
            this._split.set(age, parts = {broad, fine, map: this._draw(fine)})
        }
        return parts
    }

    /** The folds, drawn into the layout of the skin: there one can read them a bit beside each vertex */
    private _draw(fine: Float32Array) {
        const {uv, index, unique, own} = this._head, map = new Int16Array(3 * SIZE * SIZE), row = new Uint32Array(unique.length)
        own.forEach((v, i) => { row[v] = i })
        for (let t = 0; t < index.length; t += 3) {
            const i = index[t], j = index[t + 1], l = index[t + 2], a = 3 * row[unique[i]], b = 3 * row[unique[j]], c = 3 * row[unique[l]]
            const ax = uv[2 * i] * SIZE - 0.5, ay = uv[2 * i + 1] * SIZE - 0.5, bx = uv[2 * j] * SIZE - 0.5, by = uv[2 * j + 1] * SIZE - 0.5, cx = uv[2 * l] * SIZE - 0.5, cy = uv[2 * l + 1] * SIZE - 0.5, area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
            if (Math.abs(area) < 1e-9) continue
            for (let y = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.02)); y <= Math.min(SIZE - 1, Math.max(ay, by, cy) + 0.02); y++) {
                for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.02)); x <= Math.min(SIZE - 1, Math.max(ax, bx, cx) + 0.02); x++) {
                    const p = ((bx - x) * (cy - y) - (cx - x) * (by - y)) / area, q = ((cx - x) * (ay - y) - (ax - x) * (cy - y)) / area, r = 1 - p - q
                    if (p < -0.02 || q < -0.02 || r < -0.02) continue
                    for (let k = 0; k < 3; k++) map[3 * (y * SIZE + x) + k] = clamp((p * fine[a + k] + q * fine[b + k] + r * fine[c + k]) / DEEP, -1, 1) * 32767
                }
            }
        }
        return map
    }

    private _personOf(seed: number): Person {
        if (this._person?.seed === seed) return this._person
        const {base, normal, own, info} = this._head, n = own.length, random = seededRandom(seed * 3571 + 29), between = (a: number, b: number) => a + (b - a) * random(), phase = () => between(0, TAU)
        const waves = Array.from({length: 9}, () => {
            const d = [gaussian(random), gaussian(random), gaussian(random)], f = TAU / between(0.038, 0.07) / (Math.hypot(...d) || 1)
            return [d[0] * f, d[1] * f, d[2] * f, phase()]
        })
        const swapped = random() < 0.8, often = TAU * between(8, 16), first = phase(), high = info.eyes[info.ages[0]][0][1]
        // the forehead: a few lines or many, level or bent, some of them broken
        const many = 2 + Math.floor(4 * random()), gap = 0.034 / many, bent = between(-9, 3)
        const level = Array.from({length: many}, (_, k) => ({y: high + 0.0335 + gap * (k + 0.5) + 0.0012 * gaussian(random), p: [phase(), phase(), phase(), phase()], wide: 1.1 * mm * between(0.8, 1.3), deep: mm * between(0.35, 0.75)}))
        // between the brows: one, two or three
        const kind = random(), frown = (kind < 0.25 ? [0] : kind < 0.8 ? [-1, 1] : [-1, 0, 1]).map(s => ({x: s * between(0.0055, 0.008) + 0.0006 * gaussian(random), top: high + between(0.0215, 0.0355), p: phase(), deep: mm * between(0.4, 0.9)}))
        const shift = new Float32Array(2 * n), swap = new Float32Array(n), lines = new Float32Array(n), s = [0, 0, 0]
        for (let i = 0; i < n; i++) {
            const o = 3 * own[i], x = base[o], y = base[o + 1], z = base[o + 2], free = this._free[i], side = Math.abs(x)
            if (free) {
                for (let c = 0; c < 3; c++) {
                    s[c] = 0
                    for (let k = 3 * c; k < 3 * c + 3; k++) s[c] += 2.1 * mm * free * Math.sin(waves[k][0] * x + waves[k][1] * y + waves[k][2] * z + waves[k][3])
                }
                // along the skin
                const out = s[0] * normal[o] + s[1] * normal[o + 1] + s[2] * normal[o + 2]
                for (let k = 0; k < 2; k++) for (let c = 0; c < 3; c++) shift[2 * i + k] += (s[c] - out * normal[o + c]) * this._along[2 * o + 3 * k + c]
                if (swapped) swap[i] = free * smoothstep(Math.sin(often * y + first), -0.3, 0.3)
            }
            const front = smoothstep(z, 0, 0.035), brow = this._regions[i] / 255
            if (brow > 0.01) {
                for (const l of level) {
                    const at = l.y + 1.1 * mm * Math.sin(70 * x + l.p[0]) + 0.6 * mm * Math.sin(150 * x + l.p[1]) + bent * Math.min(x * x, 0.0016)
                    lines[i] += l.deep * clamp(0.75 + 0.45 * Math.sin(55 * x + l.p[2]) + 0.25 * Math.sin(23 * x + l.p[3]), 0, 1.2) * groove(y - at, l.wide) * (1 - smoothstep(side, 0.03, 0.052)) * brow
                }
            }
            if (front && side < 0.016) {
                const up = y - high
                for (const f of frown) lines[i] += f.deep * groove(x - f.x * (1 + 9 * (up - 0.0135)) - 0.5 * mm * Math.sin(260 * y + f.p), 1.3 * mm) * smoothstep(up, 0.0035, 0.0125) * (1 - smoothstep(y, f.top - 0.008, f.top + 0.004)) * front
            }
        }
        return this._person = {seed, shift, swap, lines, ages: new Map()}
    }

    /**
     * What an age moves for a person, in place of `moved`, what it moves in the model.
     * @param age one of the ages of the model
     */
    async move(age: number, moved: Float32Array, folds: FaceFolds, seed: number, rest?: () => Promise<void>): Promise<Float32Array> {
        const {normal, own, uv, unique, info} = this._head, n = own.length, {broad, fine, map} = this._parts(age, moved)
        await rest?.()
        const person = this._personOf(folds.seed ?? seed)
        let field = person.ages.get(age)
        if (!field) {
            await rest?.()
            field = broad.slice()
            // the lines from rules are half there in the middle of life
            const {ages} = info, much = lerp(0.5, 0.9, (age - ages[1]) / (ages[ages.length - 1] - ages[1] || 1)), a = [0, 0, 0], b = [0, 0, 0]
            for (let i = 0; i < n; i++) {
                if (rest && i % 4096 === 4095) await rest()
                const o = 3 * own[i], free = this._free[i], s = person.swap[i], keep = 1 - 0.65 * (this._regions[i] + this._regions[n + i]) / 255
                for (let c = 0; c < 3; c++) a[c] = b[c] = fine[3 * i + c]
                if (free) {
                    const x = uv[2 * own[i]] + person.shift[2 * i], y = uv[2 * own[i] + 1] + person.shift[2 * i + 1]
                    if (s < 1) read(map, x, y, a)
                    if (s > 0) {
                        read(map, 1 - x, y, b)
                        b[0] *= -1
                    }
                }
                for (let c = 0; c < 3; c++) field[3 * i + c] += keep * (a[c] * (1 - s) + b[c] * s) + much * person.lines[i] * normal[o + c]
            }
            person.ages.set(age, field)
        }
        const strength = this._strength(folds), out = new Float32Array(3 * unique.length)
        for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) out[3 * own[i] + c] = strength[i] * field[3 * i + c]
        for (let i = 0; i < unique.length; i++) if (unique[i] !== i) for (let c = 0; c < 3; c++) out[3 * i + c] = out[3 * unique[i] + c]
        return out
    }

    private _strength(folds: FaceFolds) {
        const n = this._head.own.length, s = new Float32Array(n).fill(1), given = FACE_LINES.map(k => (folds[k] ?? 1) - 1)
        given.push(given.reduce((a, b) => a + b, 0) / given.length)
        given.forEach((g, k) => {
            if (g) for (let i = 0; i < n; i++) s[i] += g * this._regions[k * n + i] / 255
        })
        return s
    }

    /** For the maps of the skin, so that they go with the folds. For each vertex: the shift in uv, and in 1/255 half of the strength and the share of the other side */
    skin(folds: FaceFolds, seed: number): {shift: Float32Array, strength: Uint8Array} {
        const {own, unique} = this._head, person = this._personOf(folds.seed ?? seed), s = this._strength(folds), shift = new Float32Array(2 * unique.length), strength = new Uint8Array(2 * unique.length)
        own.forEach((v, i) => {
            shift[2 * v] = person.shift[2 * i]
            shift[2 * v + 1] = person.shift[2 * i + 1]
            strength[2 * v] = 127.5 * clamp(s[i], 0, 2)
            strength[2 * v + 1] = 255 * person.swap[i]
        })
        unique.forEach((u, i) => {
            if (u !== i) for (const a of [shift, strength]) for (let c = 0; c < 2; c++) a[2 * i + c] = a[2 * u + c]
        })
        return {shift, strength}
    }
}

/** Texels on a side of the map of the folds, and the deepest that it holds, m */
const SIZE = 1024, DEEP = 0.004

/** Reads the map of the folds, smooth between its texels */
function read(map: Int16Array, u: number, v: number, out: number[]) {
    const x = clamp(u * SIZE - 0.5, 0, SIZE - 1.001), y = clamp(v * SIZE - 0.5, 0, SIZE - 1.001), i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, o = 3 * (j * SIZE + i), d = 3 * SIZE
    for (let c = 0; c < 3; c++) out[c] = ((map[o + c] * (1 - f) + map[o + 3 + c] * f) * (1 - g) + (map[o + d + c] * (1 - f) + map[o + d + 3 + c] * f) * g) * DEEP / 32767
}

/** The gradients of u and v along the skin at each vertex, from the triangles around it */
function gradients({base: p, uv, index, unique}: Head) {
    const n = unique.length, out = new Float32Array(6 * n), sum = new Float32Array(n)
    for (let t = 0; t < index.length; t += 3) {
        const v = [3 * index[t], 3 * index[t + 1], 3 * index[t + 2]], [a, b, c] = v
        const ex = p[b] - p[a], ey = p[b + 1] - p[a + 1], ez = p[b + 2] - p[a + 2], fx = p[c] - p[a], fy = p[c + 1] - p[a + 1], fz = p[c + 2] - p[a + 2]
        const nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx, l = Math.sqrt(nx * nx + ny * ny + nz * nz)
        if (l < 1e-12) continue
        // the step along each edge, across the other one
        for (let k = 0; k < 2; k++) {
            const at = (o: number) => uv[o / 3 * 2 + k], d1 = (at(b) - at(a)) / l, d2 = (at(c) - at(a)) / l
            const x = d2 * (ny * ez - nz * ey) - d1 * (ny * fz - nz * fy), y = d2 * (nz * ex - nx * ez) - d1 * (nz * fx - nx * fz), z = d2 * (nx * ey - ny * ex) - d1 * (nx * fy - ny * fx)
            for (const o of v) {
                out[2 * o + 3 * k] += x
                out[2 * o + 3 * k + 1] += y
                out[2 * o + 3 * k + 2] += z
            }
        }
        for (const o of v) sum[o / 3] += l
    }
    for (let i = 0; i < n; i++) if (sum[i]) for (let q = 0; q < 6; q++) out[6 * i + q] /= sum[i]
    return out
}
