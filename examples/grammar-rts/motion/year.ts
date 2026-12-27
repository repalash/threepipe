import {Color, type Texture, Vector4} from 'threepipe'

// The day and the year. The year is a number (0 spring, 1 summer, 2 autumn, 3 winter, 4 spring again), the day its hour. All of
// it lies in a few numbers that every material reads (looklab/style.ts): so a season comes over the whole land at once, but in
// its own time at each place: tree by tree, patch by patch.

/** autumn, snow, blossom, lamps (each 0 … 1); the air: time (seconds), wind, the clouds' shadows; the lamps: where, how strong */
export const YEAR = {
    labYear: {value: new Vector4()}, labAir: {value: new Vector4()},
    labLamps: {value: Array.from({length: 12}, () => new Vector4(0, -999, 0, 0))},
}
export type YearUniforms = typeof YEAR & Record<string, {value: Texture | Vector4 | Vector4[]}>
/** in GLSL, for vertices and for dots alike: how much snow lies at a place, how strong the wind is there */
export const YEAR_GLSL = /* glsl */`
#ifndef LAB_YEAR
#define LAB_YEAR
uniform vec4 labYear; uniform vec4 labAir;
float yearHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float yearNoise(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f); return mix(mix(yearHash(i), yearHash(i + vec2(1.0, 0.0)), u.x), mix(yearHash(i + vec2(0.0, 1.0)), yearHash(i + vec2(1.0, 1.0)), u.x), u.y); }
/* snow comes in patches, large ones that small ones run into, and goes the same way */
float yearSnow(vec2 p) {
    if (labYear.y <= 0.0) return 0.0;
    float n = yearNoise(p * 0.14) * 0.56 + yearNoise(p * 0.55 + 7.0) * 0.29 + yearNoise(p * 2.3 + 3.0) * 0.15;
    return smoothstep(n - 0.03, n + 0.05, labYear.y);
}
/* gusts: long fronts that go over the land */
float yearGust(vec2 p, float t) {
    float a = dot(p, vec2(0.8, 0.6)), b = dot(p, vec2(-0.6, 0.8));
    return smoothstep(0.42, 0.80, yearNoise(vec2(a * 0.11 - t * 0.55, b * 0.045 + 0.4 * yearNoise(p * 0.07))));
}
#endif
`
const smooth = (a: number, b: number, v: number) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k) }
/** what of the year is there at a time of it */
export function yearAt(season: number) {
    const s = (season % 4 + 4) % 4
    return {
        autumn: s < 1 ? 0 : smooth(1.95, 2.85, s) * (1 - smooth(3.45, 3.8, s)),
        // (it lies until the year has turned)
        snow: s < 1 ? 1 - smooth(0, 0.3, s + 0.1) : smooth(2.95, 3.4, s) * (1 - smooth(3.7, 4.2, s) * 0.98),
        bloom: smooth(0.2, 0.6, s) * (1 - smooth(1, 1.45, s)),
    }
}
/** what falls through the air at a time of the year (0 … 1) */
export function fallsAt(season: number) {
    const s = (season % 4 + 4) % 4
    return {petals: smooth(0.6, 0.9, s) * (1 - smooth(1.05, 1.5, s)), leaves: smooth(2.2, 2.6, s) * (1 - smooth(2.8, 3.05, s)), snow: smooth(2.95, 3.1, s) * (1 - smooth(3.45, 3.7, s))}
}
export interface Lights {/** degrees */ height: number, side: number}
/** the light at an hour: at eleven it is what the table says */
export function dayAt(hour: number, base: Lights) {
    const h = (hour % 24 + 24) % 24, up = Math.sin(Math.PI * (h - 5) / 14) / Math.sin(Math.PI * 6 / 14), day = h > 5 && h < 19, height = day ? Math.max(19, base.height * up) : 52
    const low = day ? 1 - smooth(0.12, 0.75, up) : 0, sun = day ? smooth(0.02, 0.24, up) : 0, night = day ? 0 : Math.min(smooth(19, 20.2, h < 12 ? h + 24 : h), 1 - smooth(27.8, 29, h < 12 ? h + 24 : h))
    // (between the two there is only the sky)
    const dusk = Math.max(low, day ? 0 : 1 - night)
    return {day, height, side: day ? base.side + (h - 11) * 9 : base.side + 32, strength: day ? sun : night, low, dusk, night: day ? 0 : night, lamps: h > 12 ? smooth(17.8, 19.4, h) : 1 - smooth(5, 6.3, h)}
}
const mix = (a: string, b: string, k: number) => new Color(a).lerp(new Color(b), k)
/** its colours: of the sun or the moon, of the sky above and what comes back from below */
export function coloursAt(d: ReturnType<typeof dayAt>, sun: string, above: string, below: string) {
    return {
        sun: d.day ? mix(sun, '#ffb870', d.low * 0.7) : new Color('#a9c0ff'), power: d.day ? d.strength * (1 + 0.45 * d.low) : 0.44 * d.strength,
        above: mix(above, '#c08fd8', d.dusk * 0.6).lerp(new Color('#4f6fe0'), d.night), below: mix(below, '#e08a86', d.dusk * 0.6).lerp(new Color('#3a3f8a'), d.night),
        sky: 1 + 0.25 * d.dusk + 0.05 * d.night, around: 1 - 0.65 * Math.max(d.night, d.dusk * 0.5),
    }
}
