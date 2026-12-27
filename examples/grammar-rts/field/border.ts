import {ClampToEdgeWrapping, Color, DataTexture, DataUtils, HalfFloatType, LinearFilter, type MaterialExtension, RedFormat, Vector2, Vector3, Vector4} from 'threepipe'

// Where two materials of the ground meet. Each cell says how much of the second one it has (0 … 1). Nothing draws the squares:
// the shares are evened out between the cells, and the border is where they are half and half: a line that is straight
// along a straight row of cells, a curve where they turn, and never has a corner. What is kept of it is the distance to that line,
// in metres, so that how it looks is a matter of its own: how wide it fades, how much it wanders.

/** A shape kept as what it is (a middle and a radius …), not in cells: how far a place is inside it, in metres (under 0: outside).
 *  Shapes and the cells' own line are put together by these numbers: the greater of two is both of them, a hole is the lesser
 *  of one and the other turned round. */
export type Outline = (x: number, z: number) => number
export const circle = (cx: number, cz: number, r: number): Outline => (x, z) => r - Math.hypot(x - cx, z - cz)
export const box = (cx: number, cz: number, w: number, d: number): Outline => (x, z) => { const a = Math.abs(x - cx) - w / 2, b = Math.abs(z - cz) - d / 2; return -(Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(0, Math.max(a, b))) }
/** a way along points, so wide */
export const way = (points: [number, number][], wide: number): Outline => (x, z) => {
    let near = Infinity
    for (let k = 1; k < points.length; k++) { const [ax, az] = points[k - 1], dx = points[k][0] - ax, dz = points[k][1] - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); near = Math.min(near, Math.hypot(x - ax - dx * t, z - az - dz * t)) }
    return wide / 2 - near
}
export const both = (a: Outline, b: Outline): Outline => (x, z) => Math.max(a(x, z), b(x, z))
export const without = (a: Outline, b: Outline): Outline => (x, z) => Math.min(a(x, z), -b(x, z))

export class Shares {
    private _even: Float32Array

    /** `cells`: n × n shares, along x first */
    constructor(readonly cells: ArrayLike<number>, readonly n: number, readonly cell: number) {
        const w = [1, 2, 1], c = (v: number) => Math.min(n - 1, Math.max(0, v))
        this._even = new Float32Array(n * n)
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
            let s = 0
            for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) s += w[a] * w[b] * cells[c(j + b - 1) * n + c(i + a - 1)]
            this._even[j * n + i] = s / 16
        }
    }

    /** nothing but one side about a cell: how far, without reckoning (else null) */
    plain(i: number, j: number): number | null {
        const {n, _even: e} = this, c = (v: number) => Math.min(n - 1, Math.max(0, v)), v = e[j * n + i]
        if (v !== 0 && v !== 1) return null
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (e[c(j + b) * n + c(i + a)] !== v) return null
        return v ? 9 : -9
    }

    /** at a place, in metres from the first cell's corner: the share there, and how far it is to the border (over 0 on the second's side) */
    at(x: number, z: number): [share: number, metres: number] {
        const {n, cell} = this, fx = x / cell - 0.5, fz = z / cell - 0.5, i = Math.round(fx), j = Math.round(fz), u = fx - i, v = fz - j
        const wx = [0.5 * (0.5 - u) ** 2, 0.75 - u * u, 0.5 * (0.5 + u) ** 2], wz = [0.5 * (0.5 - v) ** 2, 0.75 - v * v, 0.5 * (0.5 + v) ** 2], dx = [u - 0.5, -2 * u, 0.5 + u], dz = [v - 0.5, -2 * v, 0.5 + v]
        let share = 0, gx = 0, gz = 0
        for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) {
            const s = this._even[Math.min(n - 1, Math.max(0, j + b - 1)) * n + Math.min(n - 1, Math.max(0, i + a - 1))]
            share += wx[a] * wz[b] * s
            gx += dx[a] * wz[b] * s
            gz += wx[a] * dz[b] * s
        }
        // (by how fast the share changes; far from any border it hardly does: far enough)
        return [share, Math.max(-9, Math.min(9, (share - 0.5) / Math.max(0.01, Math.hypot(gx, gz) / cell)))]
    }

    /** the distances as a texture, so many to a metre; with exact shapes over what the cells say */
    texture(fine = 8, over?: Outline): DataTexture {
        const side = Math.round(this.n * this.cell * fine), d = new Uint16Array(side * side)
        const line: Outline = (x, z) => this.at(x, z)[1], all = over ? both(line, over) : line
        for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) d[j * side + i] = DataUtils.toHalfFloat(all((i + 0.5) / fine, (j + 0.5) / fine))
        const t = new DataTexture(d, side, side, RedFormat, HalfFloatType)
        t.minFilter = t.magFilter = LinearFilter
        t.wrapS = t.wrapT = ClampToEdgeWrapping
        t.needsUpdate = true
        return t
    }
}

export interface BorderUniforms {
    borderMap: {value: DataTexture | null}
    /** the first cell's corner, and the metres of a side */
    borderFrom: {value: Vector2}
    borderSize: {value: number}
    /** metres: how wide it fades, how far it wanders, over what length */
    borderFade: {value: number}
    borderRough: {value: number}
    borderWave: {value: number}
    borderSand: {value: Color}
    /** over how many metres the grass thins out into sand (0: it ends at the line) */
    borderThin: {value: number}
    /** the sand's ripples: how high, how far apart (metres) */
    sandRipple: {value: number}
    sandApart: {value: number}
    /** how much of it is rippled; its hues, streaks, crust (0..1 each); and wet: the water's level, how far above it a wave reaches, how wide the damp is, 1 (0: no water) */
    sandRippled: {value: number}
    sandLike: {value: Vector3}
    sandWet: {value: Vector4}
}
export const borderUniforms = (): BorderUniforms => ({borderMap: {value: null}, borderFrom: {value: new Vector2()}, borderSize: {value: 1}, borderFade: {value: 0}, borderRough: {value: 0}, borderThin: {value: 0}, borderWave: {value: 1}, borderSand: {value: new Color()}, sandRipple: {value: 0}, sandApart: {value: 0.3}, sandRippled: {value: 0.5}, sandLike: {value: new Vector3(1, 1, 1)}, sandWet: {value: new Vector4()}})

/** `borderMetres(p)`: how far a place on the ground is inside the sand, its wandering in it; `borderShare`: how much of it is sand */
export const BORDER = /* glsl */`
uniform sampler2D borderMap; uniform vec2 borderFrom; uniform float borderThin, borderSize, borderFade, borderRough, borderWave; uniform vec3 borderSand; uniform float sandRipple, sandApart, sandRippled; uniform vec3 sandLike; uniform vec4 sandWet;
float borderHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float borderNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(borderHash(i), borderHash(i + vec2(1.0, 0.0)), f.x), mix(borderHash(i + vec2(0.0, 1.0)), borderHash(i + vec2(1.0, 1.0)), f.x), f.y); }
float borderMetres(vec2 p) {
    float metres = texture2D(borderMap, (p - borderFrom) / borderSize).r;
    return metres + borderRough * ((borderNoise(p / borderWave) - 0.5) * 1.5 + (borderNoise(p / borderWave * 2.7 + 7.0) - 0.5) * 0.7);
}
/* how much of the grass still stands so far inside the sand: it goes in tongues and islands, not in a line */
float borderGrass(vec2 p, float metres, float pixel) {
    if (borderThin <= 0.0) { float f = max(borderFade, pixel) * 0.5; return 1.0 - smoothstep(-f, f, metres); }
    float m = metres / borderThin + (borderNoise(p / borderThin / 1.4) - 0.5) * 1.7 + (borderNoise(p / borderThin * 2.1 + 9.0) - 0.5) * 0.8;
    return 1.0 - smoothstep(-0.55, 0.55, m);
}
float borderShare(float metres, float pixel) { float fade = max(borderFade, pixel) * 0.5; return smoothstep(-fade, fade, metres); }
`

/** (after the colour is known) the ripples' slopes in the normal: long low waves across the wind, none where they would be finer than a few pixels */
export const RIPPLES = /* glsl */`
#include <normal_fragment_maps>
if (sandRipple > 0.0) {
    vec2 p = (cameraPosition - vViewPosition * mat3(viewMatrix)).xz, along = vec2(0.8, 0.6);
    float there = labSand * (1.0 - labGrass) * (1.0 - smoothstep(0.12, 0.35, length(fwidth(p)) / sandApart));
    float bend = 1.5 * borderNoise(p * 0.55 / sandApart * 0.3) + 0.5 * borderNoise(p * 1.1 / sandApart * 0.6 + 9.0);
    float turn = 6.2832 * (dot(p, along) / sandApart * 1.0 + bend);
    // (they come and go, in large patches with smooth sand between)
    there *= smoothstep(0.92 - sandRippled, 1.12 - sandRippled, 0.1 + 0.9 * borderNoise(p / 7.0 + 21.0));
    // (none where it slides down a dune's lee, few where it is wet)
    there *= smoothstep(0.86, 0.94, dot(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)) * (1.0 - 0.75 * labSandWet);
    float steep = sandRipple / sandApart * 6.2832 * (0.35 + 0.65 * smoothstep(0.25, 0.65, borderNoise(p * 0.7 + 3.0)));
    float rise = steep * (cos(turn) + 0.35 * cos(2.0 * turn + 0.9));
    // and the sand itself lies in low drifts, each with a lit and a shaded side
    vec2 e = vec2(0.35, 0.0), q = p / 3.4 + 0.6 * vec2(borderNoise(p / 6.0), borderNoise(p / 6.0 + 5.0));
    vec2 drift = vec2(borderNoise(q + e.xy) - borderNoise(q - e.xy), borderNoise(q + e.yx) - borderNoise(q - e.yx));
    normal = normalize(normal - labSand * (1.0 - labGrass) * (1.0 - labSandWet) * 0.42 * (viewMatrix * vec4(drift.x, 0.0, drift.y, 0.0)).xyz);
    normal = normalize(normal - there * rise * (viewMatrix * vec4(along.x, 0.0, along.y, 0.0)).xyz);
}
`

/** a lawn material with sand on the other side of the border (looklab/style.ts paints both) */
export const borderOf = (uniforms: BorderUniforms): MaterialExtension => ({
    extraUniforms: uniforms, isCompatible: () => true, computeCacheKey: 'field-border-6', priority: -10, parsFragmentSnippet: BORDER,
    shaderExtender: (s: {fragmentShader: string}) => {
        s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', RIPPLES).replace('#include <color_fragment>', `#include <color_fragment>
{
    float metres = borderMetres((cameraPosition - vViewPosition * mat3(viewMatrix)).xz);
    // (never narrower than a pixel: no steps in the line)
    labGrass = borderGrass((cameraPosition - vViewPosition * mat3(viewMatrix)).xz, metres, fwidth(metres) * 1.5);
    labBare = labSandy = borderSand;
    labSand = 1.0;
    labSandLike = sandLike;
}`)
    },
} as unknown as MaterialExtension)
