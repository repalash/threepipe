import {ClampToEdgeWrapping, Color, DataTexture, DataUtils, HalfFloatType, type IMaterial, LinearFilter, type MaterialExtension, PhysicalMaterial, RedFormat, Vector2} from 'threepipe'
import type {Table} from '../items/table.js'
import {dressMaterial, KIND} from '../looklab/style.js'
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
    waterBed: {value: null as DataTexture | null}, waterFrom: {value: new Vector2()}, waterSize: {value: 1}, waterLevel: {value: 0},
    waterDeep: {value: new Color()}, waterPale: {value: new Color()}, waterSand: {value: new Color()}, /** metres one sees down */ waterClear: {value: 0.5}, waterFoam: {value: 0.5},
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
    const m = new PhysicalMaterial({color: new Color(0.03, 0.06, 0.06), roughness: 0.12})
    m.name = 'Water'
    m.userData.disposeOnIdle = false
    ;(m as unknown as IMaterial).registerMaterialExtensions([{
        extraUniforms: uniforms, isCompatible: () => true, computeCacheKey: 'field-water-1', priority: -10,
        parsFragmentSnippet: 'uniform sampler2D waterBed; uniform vec2 waterFrom; uniform float waterSize, waterLevel, waterClear, waterFoam; uniform vec3 waterDeep, waterPale, waterSand;',
        shaderExtender: (s: {fragmentShader: string}) => {
            s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
{
    vec2 at = (cameraPosition - vViewPosition * mat3(viewMatrix)).xz;
    labDepth = max(0.0, waterLevel - texture2D(waterBed, (at - waterFrom) / waterSize).r);
    // a thin uneven line of foam at the shore, and the sand seen through shallow water
    labFoam = waterFoam * (1.0 - smoothstep(0.02, 0.05 + 0.07 * labNoise(at * 2.3), labDepth));
    labWet = 0.85 * (1.0 - smoothstep(0.0, max(0.01, waterClear), labDepth));
    labSandy = waterSand;
    labWaterDeep = waterDeep;
    labWaterPale = waterPale;
}`)
        },
    } as unknown as MaterialExtension])
    dressMaterial(m as unknown as IMaterial, {kind: KIND.water})
    return m
}
