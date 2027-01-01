import {ClampToEdgeWrapping, Color, DataTexture, DataUtils, HalfFloatType, type IMaterial, LinearFilter, type MaterialExtension, PhysicalMaterial, RedFormat, Vector2} from 'threepipe'
import type {Table} from '../items/table.js'
import {dressMaterial, KIND} from '../looklab/style.js'
import {BEYOND, beyondUniforms} from './beyond.js'
import {circle, type Outline, way} from './border.js'

// Water: a flat sheet at one level. It has no outline of its own: it shows wherever the ground is lower, so its shore draws
// itself. How deep it is at a place says how it looks there. And a pond: an outline (border.ts), the ground lowered inside it.

export interface PondLike {
    shape: string
    /** metres: from side to side, how deep in the middle, how wide the way down is, how far the water lies under the ground, how wide the sand about it is */
    across: number
    depth: number
    shore: number
    under: number
    sand: number
}

export const pondLike = (t: Table): PondLike => ({shape: t.choice('pond', 'shape'), across: t.number('pond', 'across'), depth: t.number('pond', 'depth'), shore: t.number('pond', 'shore'), under: t.number('pond', 'under'), sand: t.number('pond', 'sand')})

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
/** both of two shapes, the corner between them filled as far as `k` metres */
const melted = (a: Outline, b: Outline, k: number): Outline => (x, z) => { const p = a(x, z), q = b(x, z), h = Math.max(0, k - Math.abs(p - q)) / k; return Math.max(p, q) + h * h * k / 4 }

/** the outlines a pond can have, `w` metres across, about 0, 0 */
export const PONDS: Record<string, (w: number) => Outline> = {
    round: w => circle(0, 0, w / 2),
    bean: w => melted(circle(-w * 0.21, w * 0.06, w * 0.28), circle(w * 0.24, -w * 0.08, w * 0.25), w * 0.3),
    long: w => way(Array.from({length: 25}, (_, k) => { const t = k / 24 - 0.5; return [t * w * 0.74, Math.sin(t * 6) * w * 0.1] }), w * 0.26),
    odd: w => [circle(w * 0.2, w * 0.17, w * 0.2), circle(w * 0.26, -w * 0.18, w * 0.15), circle(-w * 0.02, -w * 0.24, w * 0.12)].reduce((a, b) => melted(a, b, w * 0.18), circle(-w * 0.2, 0, w * 0.27)),
}

export const pond = (like: PondLike) => {
    const inside = PONDS[like.shape](like.across)
    return {
        inside,
        /** the ground's height at a place */
        bed: ((x, z) => -like.depth * smooth(0, like.shore, inside(x, z))) as Outline,
        /** how far inside its sand */
        sandy: ((x, z) => inside(x, z) + like.sand) as Outline,
        level: -like.under,
    }
}

export const waterUniforms = () => ({
    ...beyondUniforms(),
    waterBed: {value: null as DataTexture | null}, waterFrom: {value: new Vector2()}, waterSize: {value: 1}, waterLevel: {value: 0},
    waterDeep: {value: new Color()}, waterPale: {value: new Color()}, waterSand: {value: new Color()}, /** metres one sees down */ waterClear: {value: 0.5}, waterFoam: {value: 0.5},
    /** how high a wave runs up a shore (metres; 0: still water), and the time (seconds) */
    waterRun: {value: 0}, waterTime: {value: 0},
    /** how near a rock in it is (the ground's state, its last number) */
    waterRocks: {value: null as DataTexture | null},
    /** 1: what lies under it does not know of it (an item's picture): it reckons the depth itself, by its bed */
    waterOwn: {value: 0},
})

/** the ground's heights on a square as a texture: `n` samples a side, from (x, z), so many metres */
export function heights(of: Outline, from: [x: number, z: number], size: number, n: number): DataTexture {
    const d = new Uint16Array(n * n)
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) d[j * n + i] = DataUtils.toHalfFloat(of(from[0] + (i + 0.5) / n * size, from[1] + (j + 0.5) / n * size))
    const t = new DataTexture(d, n, n, RedFormat, HalfFloatType)
    t.minFilter = t.magFilter = LinearFilter
    t.wrapS = t.wrapT = ClampToEdgeWrapping
    t.unpackAlignment = 2
    t.needsUpdate = true
    return t
}

export function waterMaterial(uniforms: ReturnType<typeof waterUniforms>): PhysicalMaterial {
    const m = new PhysicalMaterial({color: new Color(0.03, 0.06, 0.06), roughness: 0.12, transmission: 1, thickness: 0})
    m.name = 'Water'
    // (what is left out of the sheet must not count as a surface: shade in corners would lie on dry sand)
    m.userData.renderToGBuffer = false
    m.userData.disposeOnIdle = false
    ;(m as unknown as IMaterial).registerMaterialExtensions([{
        extraUniforms: uniforms, isCompatible: () => true, computeCacheKey: 'field-water-9', priority: -10,
        parsFragmentSnippet: BEYOND + 'uniform sampler2D waterBed, waterRocks; uniform vec2 waterFrom; uniform float waterSize, waterLevel, waterClear, waterFoam, waterRun, waterTime, waterOwn; uniform vec3 waterDeep, waterPale, waterSand;',
        shaderExtender: (s: {fragmentShader: string}) => {
            s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
{
    vec2 at = (cameraPosition - vViewPosition * mat3(viewMatrix)).xz;
    vec4 under = texture2D(waterBed, (at - waterFrom) / waterSize);
    float away = beyondFar(at), bed = under.r, breaks = 0.0;
    // (past the map's edge its own depth: beyond.ts)
    if (away > 0.0) { bed = mix(bed, beyondAt(at).r, away); under.ba *= 1.0 - away; }
    if (waterRun > 0.0) {
        // each stretch of the shore has its own turn: the sheet runs up, slower than it came it draws back
        float turn = waterTime * 0.75 + 3.2 * labNoise(vec2(at.x * 0.055, 2.0)) + 1.1 * labNoise(at * 0.21), swash = sin(turn + 0.45 * sin(turn));
        float level = waterLevel + waterRun * (swash * 0.9 + 0.22 * (labNoise(at * 0.9 + 0.12 * waterTime) - 0.5));
        labDepth = level - bed;
        if (labDepth < 0.0) discard;
        // waves come in where it is shallow: a crest is a line of one depth, broken along its length
        float phase = labDepth * 15.0 + waterTime * 0.95 + 2.4 * labNoise(at * vec2(0.07, 0.10)) + 0.7 * labNoise(at * 0.5), crest = 1.0 - fract(phase / 6.2832);
        // (foam in torn strands, not in squares)
        vec2 torn = at + 0.55 * vec2(labNoise(at * 1.3 + 3.0), labNoise(at * 1.3 + 19.0)) + 0.18 * vec2(labNoise(at * 4.1), labNoise(at * 4.1 + 7.0));
        float where = smoothstep(0.10, 0.28, labDepth) * (1.0 - smoothstep(0.7, 1.3, labDepth)) * smoothstep(0.30, 0.52, labNoise(vec2(at.x * 0.07, floor(phase / 6.2832) * 3.7)));
        // (a wave breaks where the ground comes up, not over a level bed: there one depth is all of it)
        where *= smoothstep(0.025, 0.075, length(under.ba));
        labSea = 1.0;
        labSeaTime = waterTime;
        // (the back of a wave, darker, before its crest)
        labSwell = smoothstep(0.10, 0.28, labDepth) * (smoothstep(0.55, 0.80, crest) - smoothstep(0.80, 0.97, crest));
        where *= 1.0 - smoothstep(1.0 - clamp(fwidth(labDepth) * 15.0 / 6.2832 * 2.5, 0.03, 0.3), 1.0, crest);
        breaks = where * (smoothstep(0.80, 0.97, crest) * (0.55 + 0.45 * smoothstep(0.30, 0.55, labNoise(torn * 3.1))) + smoothstep(0.25, 0.97, crest) * 0.6 * (1.0 - smoothstep(0.03, 0.10, abs(labNoise(torn * 1.5 + 0.08 * waterTime) - 0.5))));
        // the sheet's own edge: a lip of foam, and lace behind it that thins as it draws back
        float lace = 1.0 - smoothstep(0.03, 0.09, abs(labNoise(torn * 1.9 + 0.05 * waterTime) - 0.5));
        breaks = max(breaks, max(1.0 - smoothstep(0.006, 0.022, labDepth), 0.75 * lace * (1.0 - smoothstep(0.06, 0.24, labDepth))));
        // about a rock: white where it breaks on it, lace beyond
        float rock = texture2D(waterRocks, (at - waterFrom) / waterSize).a * (1.0 - away) + 0.14 * swash * 0.6;
        breaks = max(breaks, max(smoothstep(0.80, 0.93, rock + 0.30 * (labNoise(torn * 2.2) - 0.5)) * (0.45 + 0.55 * smoothstep(0.35, 0.6, labNoise(torn * 4.0))), 0.8 * lace * smoothstep(0.30, 0.62, rock)));
    } else labDepth = max(0.0, waterLevel - bed);
    // a thin uneven line of foam at the shore, and the sand seen through shallow water
    labFoam = waterFoam * (1.0 - smoothstep(0.02, 0.05 + 0.07 * labNoise(at * 2.3), labDepth));
    labFoam = waterRun > 0.0 ? clamp(breaks, 0.0, 1.0) * 0.95 : labFoam;
    labWet = 0.85 * (1.0 - smoothstep(0.0, max(0.01, waterClear), labDepth));
    // (sand under a wave is wet sand)
    labSandy = waterSand * (waterRun > 0.0 ? vec3(0.60, 0.55, 0.52) : vec3(1.0));
    labWaterDeep = waterDeep;
    labWaterPale = waterPale;
    // its waves; lower where it is shallow; too fine ones are left out from afar
    float fine = 1.0 - smoothstep(0.03, 0.16, fwidth(at.x) + fwidth(at.y)), t = waterRun > 0.0 ? waterTime : waterTime * 0.4;
    vec2 slope = labSlopes(at, t, fine) * (waterRun > 0.0 ? 0.62 : 0.24) * smoothstep(-0.05, 0.7, labDepth);
    labWave = vec3(-slope.x, 1.0, -slope.y);
    labClearWater = waterOwn > 0.5 ? 2.0 : 1.0;
}`)
        },
    } as unknown as MaterialExtension])
    dressMaterial(m as unknown as IMaterial, {kind: KIND.water})
    return m
}
