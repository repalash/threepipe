import {ClampToEdgeWrapping, Color, DataTexture, DataUtils, HalfFloatType, LinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType, Vector4} from 'threepipe'

// The day and the year. The year is a number (0 spring, 1 summer, 2 autumn, 3 winter, 4 spring again), the day its hour. All of
// it lies in a few numbers that every material reads (looklab/style.ts): so a season comes over the whole land at once, but in
// its own time at each place: tree by tree, patch by patch.

/** The air as a picture that repeats: clouds (red) and gusts (green), 16 patches of noise a side. One look at it is all a dot of
 *  the screen pays for either */
function airMap(): DataTexture {
    const n = 256, data = new Uint8Array(n * n * 4), hash = (x: number, y: number, k: number) => { const v = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v) }
    const noise = (x: number, y: number, cells: number, k: number) => {
        const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), w = g * g * (3 - 2 * g), at = (a: number, b: number) => hash((i + a) % cells, (j + b) % cells, k)
        return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - w) + (at(0, 1) * (1 - u) + at(1, 1) * u) * w
    }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const a = x / n * 16, b = y / n * 16, k = (y * n + x) * 4
        data[k] = 255 * (0.75 * noise(a, b, 16, 1) + 0.25 * noise(a * 4, b * 4, 64, 2))
        data[k + 1] = 255 * noise(a, b, 16, 3)
        data[k + 3] = 255
    }
    const t = new DataTexture(data, n, n, RGBAFormat, UnsignedByteType)
    t.wrapS = t.wrapT = RepeatWrapping
    t.minFilter = t.magFilter = LinearFilter
    t.needsUpdate = true
    return t
}
/** autumn, snow, blossom, lamps (each 0 … 1); the air: time (seconds), wind, the clouds' shadows; the lamps: where, how strong */
export const YEAR = {
    labYear: {value: new Vector4()}, /** snow lies all year from about this height on (metres; 0: nowhere) */ labPeaks: {value: 0}, labAir: {value: new Vector4()}, labAirMap: {value: airMap()},
    /** gardens: how far what is sown has grown, flowers, fruit (each 0 … 1), how much of the washing hangs out (things/life.ts) */ labGarden: {value: new Vector4(1, 1, 0, 1)},
    /** all lamps' light, drawn into one picture seen from above (however many there are, it costs the same): how much, and from how high; the
     *  square it covers: its corner, one over its side */
    labPools: {value: poolMap(4)}, labPoolsAt: {value: new Vector4(0, 0, 1, 0)},
}
function poolMap(n: number, data = new Uint16Array(n * n * 4)) {
    const t = new DataTexture(data, n, n, RGBAFormat, HalfFloatType)
    t.minFilter = t.magFilter = LinearFilter
    t.wrapS = t.wrapT = ClampToEdgeWrapping
    t.needsUpdate = true
    return t
}
/** how far a lamp's light reaches, metres */
const REACH = 12
/** The lamps of a land `side` metres wide, a dot a metre. (After the lamps of MiniWorld's city kit, themini.world/city-kit, by Marcelo Eduardo) */
export function lampLight(all: [x: number, y: number, z: number, strong: number][], side: number) {
    const n = Math.min(1024, Math.ceil(side)), k = side / n, sum = new Float32Array(n * n), high = new Float32Array(n * n), r = Math.ceil(REACH / k)
    for (const [x, y, z, strong] of all) {
        const cx = (x + side / 2) / k - 0.5, cz = (z + side / 2) / k - 0.5
        for (let j = Math.max(0, Math.floor(cz - r)); j <= Math.min(n - 1, cz + r); j++) for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(n - 1, cx + r); i++) {
            const d = Math.hypot(i - cx, j - cz) * k / REACH
            if (d >= 1) continue
            const v = strong * (1 - d) ** 2 / (1 + 5 * d * d)
            sum[j * n + i] += v
            high[j * n + i] += v * y
        }
    }
    const was = YEAR.labPools.value, same = was.image.width === n, data = same ? was.image.data as unknown as Uint16Array<ArrayBuffer> : new Uint16Array(n * n * 4), one = DataUtils.toHalfFloat(1)
    for (let q = 0; q < n * n; q++) {
        // (two lamps are brighter than one, ten not ten times)
        data[q * 4] = DataUtils.toHalfFloat(sum[q] / (1 + 0.35 * sum[q]))
        data[q * 4 + 1] = DataUtils.toHalfFloat(sum[q] ? high[q] / sum[q] : 0)
        data[q * 4 + 3] = one
    }
    if (same) was.needsUpdate = true; else { was.dispose(); YEAR.labPools.value = poolMap(n, data) }
    YEAR.labPoolsAt.value.set(-side / 2, -side / 2, 1 / side, all.length ? 1 : 0)
}
/** in GLSL, for vertices and for dots alike: how much snow lies at a place, how strong the wind is there */
export const YEAR_GLSL = /* glsl */`
#ifndef LAB_YEAR
#define LAB_YEAR
uniform vec4 labYear; uniform float labPeaks; uniform vec4 labAir; uniform vec4 labGarden; uniform sampler2D labAirMap;
float yearHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
/* (soft noise, one patch a unit: looked up, not reckoned, as a dot of the screen asks for it many times) */
float yearNoise(vec2 p) { return texture2D(labAirMap, p / 16.0).g; }
/* how deep snow lies (0 none, 1 all of it). It comes in patches, large ones that small ones run into, grows deeper there while it
   spreads, and goes the same way: the last of it lies where the first fell */
float yearDeep(vec2 p, float much) {
    if (much <= 0.0) return 0.0;
    float n = yearNoise(p * 0.14) * 0.56 + yearNoise(p * 0.55 + 7.0) * 0.29 + yearNoise(p * 2.3 + 3.0) * 0.15;
    return clamp((much * 1.4 - smoothstep(0.24, 0.76, n)) / 0.4, 0.0, 1.0);
}
float yearSnow(vec2 p) { return smoothstep(0.0, 0.14, yearDeep(p, labYear.y)); }
/* and on high mountains, whatever the season */
float yearDeepAt(vec3 w) { return yearDeep(w.xz, labPeaks > 0.0 ? max(labYear.y, 0.85 * smoothstep(labPeaks - 5.0, labPeaks + 7.0, w.y)) : labYear.y); }
/* gusts: long fronts that go over the land */
float yearGust(vec2 p, float t) {
    float a = dot(p, vec2(0.8, 0.6)), b = dot(p, vec2(-0.6, 0.8));
    // (two winds, each its own way and pace: only where both blow it is felt, so no front comes twice the same)
    float one = texture2D(labAirMap, vec2(a * 0.061 - t * 0.19, b * 0.047 + 0.3) / 16.0).g, two = texture2D(labAirMap, vec2(b * 0.083 + t * 0.07, a * 0.071 - t * 0.27) / 16.0).r;
    return smoothstep(0.16, 0.46, one * two);
}
/* the clouds' shadow at a place (0 … 1): large, soft, going with the wind */
float yearCloud(vec2 p) { return smoothstep(0.50, 0.68, texture2D(labAirMap, (p - vec2(0.8, 0.6) * labAir.x * 0.8) * 0.011 / 16.0).r); }
#endif
`
const smooth = (a: number, b: number, v: number) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k) }
/** what of the year is there at a time of it */
export function yearAt(season: number) {
    const s = (season % 4 + 4) % 4, after = s < 2 ? s + 4 : s
    return {
        autumn: s < 1 ? 0 : smooth(1.95, 2.85, s) * (1 - smooth(3.45, 3.8, s)),
        // (it lies until the year has turned, and goes slowly)
        snow: smooth(2.9, 3.45, after) * (1 - smooth(3.6, 4.45, after)),
        bloom: smooth(0.2, 0.6, s) * (1 - smooth(1, 1.45, s)),
    }
}
/** What grows in gardens at a time of the year (0 … 1): sown in spring, high in summer, taken in as autumn ends; flowers; fruit, ripe in autumn */
export function gardenAt(season: number) {
    const s = (season % 4 + 4) % 4
    return {greens: (0.25 + 0.75 * smooth(0.15, 1.3, s)) * (1 - smooth(2.55, 3, s)) + 0.25 * smooth(3.75, 4, s), flowers: smooth(0.35, 0.9, s) * (1 - smooth(2.3, 2.8, s)), fruit: 0.55 * smooth(1.3, 1.7, s) * (1 - smooth(2.6, 2.95, s)) + 0.45 * smooth(1.8, 2.2, s) * (1 - smooth(2.6, 2.95, s))}
}
/** what falls through the air at a time of the year (0 … 1) */
export function fallsAt(season: number) {
    const s = (season % 4 + 4) % 4
    return {petals: smooth(0.6, 0.9, s) * (1 - smooth(1.05, 1.5, s)), leaves: smooth(2.2, 2.6, s) * (1 - smooth(2.8, 3.05, s)), snow: smooth(2.95, 3.1, s) * (1 - smooth(3.45, 3.7, s))}
}
export interface Lights {/** degrees */ height: number, side: number}
/** the light at an hour: at eleven it is what the table says */
export function dayAt(hour: number, base: Lights) {
    const h = (hour % 24 + 24) % 24, up = Math.sin(Math.PI * (h - 5) / 14) / Math.sin(Math.PI * 6 / 14), day = h > 5 && h < 19, height = day ? Math.max(15, base.height * up) : 52
    const low = day ? 1 - smooth(0.12, 0.75, up) : 0, sun = day ? smooth(0.02, 0.24, up) : 0, night = day ? 0 : Math.min(smooth(19, 20.2, h < 12 ? h + 24 : h), 1 - smooth(27.8, 29, h < 12 ? h + 24 : h))
    // (between the two there is only the sky)
    const dusk = Math.max(low, day ? 0 : 1 - night)
    return {day, height, side: day ? base.side + (h - 11) * 12 : base.side + 32, strength: day ? sun : night, low, dusk, night: day ? 0 : night, lamps: h > 12 ? smooth(17.8, 19.4, h) : 1 - smooth(5, 6.3, h)}
}
const mix = (a: string, b: string, k: number) => new Color(a).lerp(new Color(b), k)
/** its colours: of the sun or the moon, of the sky above and what comes back from below */
export function coloursAt(d: ReturnType<typeof dayAt>, sun: string, above: string, below: string) {
    return {
        sun: d.day ? mix(sun, '#ffd29a', d.low * 0.7) : new Color('#9fb9ff'), power: d.day ? d.strength * (1 + 0.45 * d.low) : 0.5 * d.strength,
        above: mix(above, '#c08fd8', d.dusk * 0.6).lerp(new Color('#3c58d0'), d.night), below: mix(below, '#e08a86', d.dusk * 0.6).lerp(new Color('#262c72'), d.night),
        // (a night one can play in: deep blue, so that what is lit is what one sees; never black)
        sky: 1 + 1.1 * d.dusk * (1 - d.night) - 0.2 * d.night, around: 1 - 0.4 * Math.max(d.night, d.dusk * 0.5),
    }
}
