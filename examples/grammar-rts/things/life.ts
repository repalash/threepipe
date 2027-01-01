import {DoubleSide, type IMaterial, type Material, type MaterialExtension, MeshDepthMaterial, PhysicalMaterial, RGBADepthPacking} from 'threepipe'
import {dressMaterial, KIND} from '../looklab/style.js'
import {YEAR, YEAR_GLSL} from '../motion/year.js'

// What lives in a garden (items/between.ts): plants that come up in spring and are gone in winter, flowers, fruit that is there in autumn, washing
// that hangs in the wind and is taken in when it rains. All of it is one material, and nothing is made anew as the year goes: each corner says
// by two numbers (where others have their place on a texture) what it does, and the graphics card does it.
//   (high, 0): a plant, `high` metres over its foot: it sinks into the earth there
//   (0, r): a flower, a ball of radius r: it closes to its middle; (0, -r): a fruit
//   (-low, 0): a cloth, `low` metres under its line: it goes up to the line when it is taken in

/** (`n`: the way out, `w`: where it stands on the land) */
export const MOVES = /* glsl */`
vec3 gardenMoves(vec3 p, vec3 n, vec2 how, vec3 w) {
    if (how.x == 0.0 && how.y == 0.0) return p;
    // (each patch a little before or after the next)
    float late = (yearNoise(w.xz * 0.9) - 0.5) * 0.3;
    if (how.y != 0.0) return p - n * how.y * (1.0 - smoothstep(0.02, 0.98, clamp(how.y > 0.0 ? labGarden.y * 1.3 - 0.15 + late : labGarden.z * 1.3 - 0.15 + late, 0.0, 1.0))) * sign(how.y);
    float gust = labAir.y > 0.0 ? yearGust(w.xz, labAir.x) : 0.0;
    if (how.x > 0.0) {
        float up = labGarden.x <= 0.0 ? 0.0 : clamp(labGarden.x * 1.15 + late * (1.0 - labGarden.x), 0.0, 1.0);
        p.y -= how.x * (1.0 - up) + min(0.22, how.x * 4.0) * (1.0 - smoothstep(0.0, 0.12, up));
        p.xz += labAir.y * how.x * up * (vec2(0.8, 0.6) * (0.16 * gust + 0.03) + 0.035 * vec2(sin(labAir.x * 3.1 + w.x * 2.7), cos(labAir.x * 2.7 + w.z * 3.1)));
        return p;
    }
    float low = -how.x, out_ = smoothstep(0.0, 1.0, clamp(labGarden.w * 1.6 - 0.6 * yearNoise(w.xz * 2.3 + 9.0), 0.0, 1.0));
    p.y += low * (1.0 - out_);
    low *= out_;
    float blown = labAir.y * (0.05 + 0.75 * gust) * (1.0 + 0.35 * sin(labAir.x * 4.6 + w.x * 1.9 + w.z * 2.3 - low * 2.6));
    p += low * low * vec3(0.8, 0.0, 0.6) * blown * 0.62 + labAir.y * low * 0.035 * vec3(sin(labAir.x * 7.0 + w.x * 5.0 + low * 6.0), 0.0, cos(labAir.x * 6.1 + w.z * 5.0 + low * 5.0));
    p.y += low * low * blown * blown * 0.12;
    return p;
}
`
/** where a corner stands on the land, however its mesh is drawn; then what it does */
const PLACE = /* glsl */`
{
    vec4 livesAt = vec4(transformed, 1.0);
#ifdef USE_BATCHING
    livesAt = batchingMatrix * livesAt;
#endif
#ifdef USE_INSTANCING
    livesAt = instanceMatrix * livesAt;
#endif
    transformed = gardenMoves(transformed, normal, uv, (modelMatrix * livesAt).xyz);
}
`
const EXTENSION = {
    extraUniforms: {labYear: YEAR.labYear, labPeaks: YEAR.labPeaks, labAir: YEAR.labAir, labGarden: YEAR.labGarden, labAirMap: YEAR.labAirMap}, parsVertexSnippet: YEAR_GLSL + MOVES, parsFragmentSnippet: '',
    shaderExtender: (s: {vertexShader: string}) => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>' + PLACE) },
    computeCacheKey: 'garden-life-1', isCompatible: () => true,
} as unknown as MaterialExtension
let depth: MeshDepthMaterial | undefined
/** its shadow does the same */
const shadow = () => {
    if (depth) return depth
    depth = new MeshDepthMaterial({depthPacking: RGBADepthPacking, side: DoubleSide})
    depth.onBeforeCompile = s => { Object.assign(s.uniforms, EXTENSION.extraUniforms); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + YEAR_GLSL + MOVES).replace('#include <begin_vertex>', '#include <begin_vertex>' + PLACE) }
    return depth
}
const shadows = new WeakMap<Material, MeshDepthMaterial>()
/** A material whose corners do so from now on (its shapes have the two numbers as `uv`) */
export function lives<T extends Material>(m: T): T {
    if (!shadows.has(m)) { shadows.set(m, shadow()); (m as unknown as IMaterial).registerMaterialExtensions?.([EXTENSION]) }
    return m
}
/** what draws the shadow of a thing of this material (none: the usual) */
export const shadowOf = (m: Material) => shadows.get(m)
let one: PhysicalMaterial | undefined
/** the material of all that lives, its colours at its corners */
export function life(): PhysicalMaterial {
    if (one) return one
    one = new PhysicalMaterial({vertexColors: true, side: DoubleSide, roughness: 0.88})
    one.name = 'Garden life'
    one.userData.disposeOnIdle = false
    dressMaterial(one as unknown as IMaterial, {kind: KIND.plain})
    return lives(one)
}
