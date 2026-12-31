import {MathUtils} from 'threepipe'
import type {HeadCage} from './HeadCage'

const {smoothstep} = MathUtils

/**
 * What age does to the shape of a face, each as a strength from 0 to 1. Lines run across the pull of the muscle that makes
 * them: the brow muscle pulls up, so the forehead has lines from side to side.
 */
export interface FaceLines {
    /** Lines from side to side */
    forehead?: number
    /** The two between the brows */
    frown?: number
    /** The fan at the corners of the eyes */
    crowsFeet?: number
    /** Folds and bags under the eyes */
    eyeBags?: number
    /** From the nose down past the mouth */
    smileFolds?: number
    /** From the corners of the mouth to the chin */
    mouthCorners?: number
    /** Rings around the neck */
    neck?: number
    /** Cheeks and temples lose their fat */
    hollows?: number
}
export type FaceLine = keyof FaceLines
export const FACE_LINES: FaceLine[] = ['forehead', 'frown', 'crowsFeet', 'eyeBags', 'smileFolds', 'mouthCorners', 'neck', 'hollows']

/** When each starts to show, and when it is all there */
const AGES: Record<FaceLine, [number, number]> = {
    forehead: [28, 85], frown: [34, 85], crowsFeet: [30, 80], eyeBags: [36, 88], smileFolds: [26, 82], mouthCorners: [42, 90], neck: [38, 88], hollows: [45, 95],
}
/** The strengths that go with an age */
export const linesOfAge = (age: number) => Object.fromEntries(FACE_LINES.map(k => [k, smoothstep(age, ...AGES[k])])) as Required<FaceLines>

/** A line in the skin: a narrow groove, and the skin that it pushes up beside it. `d`: distance from its middle, `w`: its width */
const groove = (d: number, w: number) => {
    const a = d / w, b = (Math.abs(d) - 2.1 * w) / (1.1 * w)
    return (a * a < 30 ? -Math.exp(-0.5 * a * a) : 0) + (b * b < 30 ? 0.55 * Math.exp(-0.5 * b * b) : 0)
}
/** Distance to a line of points, positive on its outer side, and how far along it is (0 to 1) */
function along(x: number, y: number, line: number[][]): [number, number] {
    let best = Infinity, side = 1, at = 0
    for (let i = 0; i < line.length - 1; i++) {
        const [ax, ay] = line[i], dx = line[i + 1][0] - ax, dy = line[i + 1][1] - ay
        const t = MathUtils.clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1), ex = x - ax - t * dx, ey = y - ay - t * dy, d = Math.hypot(ex, ey)
        if (d < best) {
            best = d
            side = dx * ey - dy * ex < 0 ? -1 : 1
            at = (i + t) / (line.length - 1)
        }
    }
    return [side * best, at]
}

/**
 * The height that each kind of line gives to each point, in metres, at full strength. They are laid out by the regions of the head
 * model on the average head, so they fit every person.
 * @param rest points of the average head, x y z for each
 * @param spread gives a value of the cage to each of these points, with an edge that is `soft` quads wide
 */
export function lineHeights(cage: HeadCage, rest: Float32Array, spread: (values: Float32Array, soft?: number) => Float32Array, seed = 1): Record<FaceLine, Float32Array> {
    const n = rest.length / 3, mm = 1e-3, out = Object.fromEntries(FACE_LINES.map(k => [k, new Float32Array(n)])) as Record<FaceLine, Float32Array>
    const points = cage.points, mean = (name: string, side = 0) => {
        const r = cage.region(name), sum = [0, 0, 0]
        let many = 0
        r.forEach((v, i) => {
            if (!v || side && points[3 * i] * side < 0) return
            many++
            for (let c = 0; c < 3; c++) sum[c] += points[3 * i + c]
        })
        return sum.map(s => s / many)
    }
    const top = (name: string) => cage.region(name).reduce((m, v, i) => v ? Math.max(m, points[3 * i + 1]) : m, -Infinity)
    const wide = (name: string) => cage.region(name).reduce((m, v, i) => v ? Math.max(m, Math.abs(points[3 * i])) : m, 0)
    const wobble = (x: number, s: number) => 0.5 * Math.sin(62 * x + s) + 0.28 * Math.sin(131 * x + 2.1 * s) + 0.6 * Math.sin(23 * x - s)
    const eyes = cage.info.eyes.map(e => e.center), brow = top('brow'), mouth = [wide('upper_lip'), (mean('upper_lip')[1] + mean('lower_lip')[1]) / 2], nose = mean('nose')
    // the wings of the nose, from the mouth and the tip of the nose: the region of the nose is wider than the nose
    const tip = cage.region('nose').reduce((m, v, i) => v && points[3 * i + 2] > points[3 * m + 2] ? i : m, cage.region('nose').indexOf(1)), wing = 0.74 * mouth[0], wingY = points[3 * tip + 1] - 5 * mm
    const chin = mean('chin'), soft = Object.fromEntries(([['forehead', 2], ['cheek', 5], ['temple', 4], ['infraorbital', 3]] as const).map(([k, wideEdge]) => [k, spread(cage.region(k), wideEdge)]))
    const fold = [[wing + 0.5 * mm, wingY + 8 * mm], [wing + 4.5 * mm, wingY + 1 * mm], [(wing + mouth[0]) / 2 + 7 * mm, (wingY + mouth[1]) / 2], [mouth[0] + 8.5 * mm, mouth[1] + 2 * mm], [mouth[0] + 9.5 * mm, mouth[1] - 6 * mm]]
    const corner = [[mouth[0] + 1.5 * mm, mouth[1] - 2 * mm], [mouth[0] + 3.5 * mm, mouth[1] - 9 * mm], [mouth[0] + 2 * mm, mouth[1] - 22 * mm]]
    for (let i = 0; i < n; i++) {
        const x = rest[3 * i], y = rest[3 * i + 1], z = rest[3 * i + 2], side = Math.abs(x), front = smoothstep(z, 10 * mm, 35 * mm)
        const f = soft.forehead[i]
        if (f > 0.01) {
            for (let k = 0; k < 4; k++) {
                // higher ones are weaker, and all bend down at the sides
                const at = brow + (10 + 9.2 * k) * mm + 1.6 * mm * wobble(x, seed + 1.7 * k) - 6 * Math.min(x * x, 0.0016) * (0.4 + 0.2 * k)
                out.forehead[i] += 0.55 * mm * (1 - 0.13 * k) * (0.75 + 0.25 * Math.sin(90 * x + 4 * k + seed)) * groove(y - at, 1.15 * mm) * f * (1 - smoothstep(side, 35 * mm, 55 * mm))
            }
        }
        const b = smoothstep(y, brow - 34 * mm, brow - 20 * mm) * (1 - smoothstep(y, brow - 4 * mm, brow + 6 * mm)) * front
        if (b > 0) out.frown[i] = 0.8 * mm * b * groove(side - (6.2 + 1.2 * Math.sin(170 * y + (x > 0 ? 0 : 1.3))) * mm - 0.12 * Math.max(0, y - brow + 16 * mm), 1.25 * mm) * (x > 0 ? 1 : 0.8)
        for (const e of eyes) {
            const s = Math.sign(e[0]), dx = (x - e[0]) * s, dy = y - e[1]
            const fx = dx - 14.5 * mm, fy = dy + 1 * mm, r = Math.hypot(fx, fy), a = Math.atan2(fy, fx)
            const fan = smoothstep(r, 5 * mm, 12 * mm) * (1 - smoothstep(r, 17 * mm, 32 * mm)) * (Math.abs(a) < 1.3 ? 1 : 0)
            if (fan > 0) for (const a0 of [-0.62, -0.22, 0.18, 0.55]) out.crowsFeet[i] += 0.5 * mm * fan * groove((a - a0 - 0.05 * Math.sin(300 * r + seed)) * r, (0.75 + 12 * r) * mm)
            // under the eye: two folds, and the bag between them
            const q = Math.hypot(dx / 1.25, dy), low = smoothstep(-dy, 4 * mm, 12 * mm) * (1 - smoothstep(Math.abs(dx), 13 * mm, 22 * mm)) * front
            if (low > 0) out.eyeBags[i] += mm * low * (0.42 * groove(q - 14.8 * mm, 0.95 * mm) + 0.7 * groove(q - 22 * mm, 1.5 * mm) + 1.3 * Math.exp(-0.5 * ((q - 18.4 * mm) / (2.4 * mm)) ** 2))
        }
        if (front > 0 && y < nose[1] + 5 * mm && y > chin[1] - 20 * mm && side < 60 * mm) {
            const [d, t] = along(side, y, fold), w = smoothstep(t, 0, 0.12) * (1 - smoothstep(t, 0.62, 0.95)) * front
            // the cheek hangs over it: a groove with a step
            out.smileFolds[i] = mm * w * (1.2 * groove(d, 2 * mm) + 1.6 * smoothstep(d, -1.5 * mm, 4 * mm) * Math.exp(-0.5 * (Math.max(0, d - 4 * mm) / (6 * mm)) ** 2))
            const [c, u] = along(side, y, corner), v = smoothstep(u, 0.02, 0.3) * (1 - smoothstep(u, 0.55, 1)) * front
            out.mouthCorners[i] = 0.8 * mm * v * groove(c, 2 * mm)
        }
        const down = chin[1] - y
        if (down > 22 * mm) {
            const around = smoothstep(z, -45 * mm, 0) * (1 - smoothstep(down, 75 * mm, 95 * mm))
            for (let k = 0; k < 3; k++) out.neck[i] += 0.8 * mm * around * groove(down - (34 + 15 * k) * mm - 1.8 * mm * wobble(x, seed + 3 * k) + 10 * x * x, 1.5 * mm)
        }
        out.hollows[i] = -mm * (5 * soft.cheek[i] + 5 * soft.temple[i] + 1.4 * soft.infraorbital[i])
    }
    return out
}
