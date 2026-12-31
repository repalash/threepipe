import {MathUtils} from 'threepipe'

/** The numbers of a person when one place of the face is moved by x, y, z, in metres. See {@link makePull} */
export type Pull = (x: number, y: number, z: number) => Float32Array

/** A place of a face (mm), and how it moves with each of the numbers of a person: three rows, for x, y and z (mm) */
export interface PullPlace {at: ArrayLike<number>, moves: () => Float64Array}

/** Lengths in mm that say what a pull is: how exactly it follows the hand, and how much the rest of the face may move */
const FOLLOW = 0.25, REST = 1.1
/** Around the place all may move, from here on it should stay (mm) */
const NEAR = 16, FAR = 60
/** People differ from the average by about 1. A pull does not go beyond this, where faces stop to look human */
const MOST = 1.75

const unusual = (modes: ArrayLike<number>) => Math.sqrt(Array.from(modes).reduce((s, v) => s + v * v, 0) / modes.length)

/**
 * Finds the most likely person that has a place of the face somewhere else: least squares, for numbers near those of now and the rest
 * of the face where it is.
 * @param mirrored the same place on the other side, when both sides move
 * @param rest places all over the face that should stay
 */
export function makePull(modes: ArrayLike<number>, place: PullPlace, mirrored: PullPlace | undefined, rest: PullPlace[]): Pull {
    const n = modes.length, start = Float32Array.from(modes), far = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
    // on the middle line both are the same place
    const two = !!mirrored && far(place.at, mirrored.at) > 4, middle = !!mirrored && !two
    const A = new Float64Array(n * n), J = place.moves(), samples: Float64Array[] = []
    for (let k = 0; k < n; k++) A[k * n + k] = 1
    for (const p of rest) {
        const w = MathUtils.smoothstep(Math.min(far(p.at, place.at), two ? far(p.at, mirrored!.at) : Infinity), NEAR, FAR)
        if (w > 0) samples.push(p.moves().map(v => v * Math.sqrt(w)))
    }
    const much = 3 * n / 4 / (REST * REST * Math.max(1, samples.length))
    for (const s of samples) {
        for (let c = 0; c < 3; c++) {
            for (let i = 0; i < n; i++) {
                const v = much * s[c * n + i]
                if (v) for (let j = 0; j <= i; j++) A[i * n + j] += v * s[c * n + j]
            }
        }
    }
    const L = cholesky(A, n), rows: Float64Array[] = [0, 1, 2].map(c => J.slice(c * n, c * n + n))
    if (two) {
        const K = mirrored!.moves()
        for (let c = 0; c < 3; c++) rows.push(K.slice(c * n, c * n + n))
    }
    // how the numbers follow the hand: the same for the whole pull
    const r = rows.length, back = rows.map(j => solve(L, n, j)), S = new Float64Array(r * r)
    for (let i = 0; i < r; i++) for (let j = 0; j < r; j++) S[i * r + j] = rows[i].reduce((s, v, k) => s + v * back[j][k], 0) + (i === j ? FOLLOW * FOLLOW : 0)
    const LS = cholesky(S, r), most = Math.max(MOST, unusual(modes))
    return (x, y, z) => {
        const asked = (two ? [x, y, z, -x, y, z] : [middle ? 0 : x, y, z]).map(v => 1000 * v), to = Float32Array.from(start)
        // At the limit a pull goes along it: all else about the person gets a bit more usual, to make room for what the hand does.
        // That moves the place too, so the rest of the way is asked for again
        for (let turn = 0; turn < 6; turn++) {
            const left = Float64Array.from(rows, (row, i) => asked[i] - row.reduce((s, v, k) => s + v * (to[k] - start[k]), 0)), y0 = solve(LS, r, left)
            for (let i = 0; i < r; i++) for (let k = 0; k < n; k++) to[k] += y0[i] * back[i][k]
            const u = unusual(to)
            if (u <= most) break
            for (let k = 0; k < n; k++) to[k] *= most / u
        }
        return to
    }
}

/** The lower triangle L of A = L Lᵀ, from the lower triangle of A */
function cholesky(A: Float64Array, n: number) {
    const L = new Float64Array(n * n)
    for (let i = 0; i < n; i++) {
        for (let j = 0; j <= i; j++) {
            let s = A[i * n + j]
            for (let k = 0; k < j; k++) s -= L[i * n + k] * L[j * n + k]
            L[i * n + j] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / L[j * n + j]
        }
    }
    return L
}
function solve(L: Float64Array, n: number, b: ArrayLike<number>) {
    const x = Float64Array.from(b)
    for (let i = 0; i < n; i++) {
        for (let k = 0; k < i; k++) x[i] -= L[i * n + k] * x[k]
        x[i] /= L[i * n + i]
    }
    for (let i = n - 1; i >= 0; i--) {
        for (let k = i + 1; k < n; k++) x[i] -= L[k * n + i] * x[k]
        x[i] /= L[i * n + i]
    }
    return x
}
