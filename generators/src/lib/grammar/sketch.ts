/**
 * Sketch and block views of a derived model: what is not finished is drawn as a sketch (its main shapes as paper-white
 * volumes with ink lines) or as a block (one box on its lot), so a scene shows at a glance what is done and what stands
 * in. This is not a level of detail: that says how far a thing is, this says whether its design is finished.
 *
 * A registry says what is finished with `final`: `true`, or the ranges of the attrs it is finished for
 * (`{"Age": [0, 1]}`: the first two ages are, the others are not). Without it nothing is: a new grammar is a sketch
 * until someone decides otherwise.
 *
 * The lines are drawn by the material from an `edge` attribute (the distance to the triangle's sides, the sides inside
 * a flat face left out), not as line objects: a sketch is ordinary meshes, instanced and batched as the finished ones.
 */
import type {BufferGeometry, Material, MaterialExtension, Object3D} from 'threepipe'
import type {ShapeModel, Terminal} from './model.js'
import type {Threepipe} from '../pixels.js'

/** How a module draws its model: as made, as a sketch, as a block, or as made where it is final and else a sketch */
export const GRAMMAR_SHOWS = ['full', 'sketch', 'block', 'auto'] as const
export type GrammarShow = typeof GRAMMAR_SHOWS[number]

/** What a registry's `final` says: all of it, or the ranges of the attrs it is finished for (every one must hold) */
export type GrammarFinal = boolean | Record<string, [number, number]>

/** Whether a grammar is finished for these parameters */
export function isFinal(final: GrammarFinal | undefined, params: Record<string, unknown>): boolean {
    if (!final) return false
    if (final === true) return true
    return Object.entries(final).every(([k, [min, max]]) => {
        const v = Number(params[k])
        return v >= min && v <= max
    })
}

/** The view drawn for a `show` and the registry's `final` */
export function resolveShow(show: unknown, final: GrammarFinal | undefined, params: Record<string, unknown>): 'full' | 'sketch' | 'block' {
    if (show === undefined || show === 'full') return 'full'
    if (show === 'sketch' || show === 'block') return show
    if (show === 'auto') return isFinal(final, params) ? 'full' : 'sketch'
    throw new Error(`grammar: show is one of ${GRAMMAR_SHOWS.join(', ')}, not ${JSON.stringify(show)}`)
}

/** A terminal's sides, the longest first */
function sides(t: Terminal): number[] {
    return t.scope.size.map(Math.abs).sort((a, b) => b - a)
}

/** A flat thing on the ground: the lot, a yard, a path */
function isGround(t: Terminal): boolean {
    return Math.abs(t.scope.size[1]) < 0.12 && t.scope.position[1] < 0.2
}

/**
 * The terminals a sketch keeps: its main shapes (walls, roofs, chimneys, the lot), those with a face of about a square
 * metre on a building, less on a small thing (a cart, an engine), and the posts that hold a roof up; no flags (they
 * would hang in the air: their poles are too thin)
 */
export function sketchTerminals(model: ShapeModel): Terminal[] {
    // how big the whole is: the farthest its parts reach (their positions, and the largest part)
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
    let largest = 0
    for (const t of model.terminals) {
        largest = Math.max(largest, sides(t)[0])
        t.scope.position.forEach((v, i) => {
            min[i] = Math.min(min[i], v)
            max[i] = Math.max(max[i], v)
        })
    }
    const size = Math.max(largest, ...max.map((v, i) => v - min[i]))
    const side = Math.min(0.35, size * 0.04), face = Math.min(1.1, (size * 0.1) ** 2)
    return model.terminals.filter(t => {
        if (/Flag|Banner|Rag/.test(t.mesh_id)) return false
        const [a, b] = sides(t)
        const post = Math.abs(t.scope.size[1]) === a && a >= size * 0.13 && b >= side * 0.4
        return post || a * b >= face && b >= side
    })
}

const CREASE = Math.cos(20 * Math.PI / 180)
const PAPER = '#fdfbf6'

/**
 * A mesh's triangles, unshared, with `edge`: for each corner the barycentric coordinates, those of a side to leave
 * undrawn (both its triangles lie in one plane) raised by one so that they never come near zero.
 */
export function sketchGeometry(tp: Threepipe, source: BufferGeometry): BufferGeometry {
    const pos = source.attributes.position, index = source.index
    const n = index ? index.count : pos.count
    const at = (i: number) => index ? index.getX(i) : i
    const positions = new Float32Array(n * 3), normals = new Float32Array(n * 3), edge = new Float32Array(n * 3)
    const key = (i: number) => [pos.getX(i), pos.getY(i), pos.getZ(i)].map(v => Math.round(v * 1e4)).join(',')
    const flat: [number, number, number][] = []
    const sideOf = new Map<string, number[]>()
    const names = Array.from({length: n}, (_, i) => key(at(i)))
    for (let t = 0; t < n / 3; t++) {
        const p = [0, 1, 2].map(k => [pos.getX(at(t * 3 + k)), pos.getY(at(t * 3 + k)), pos.getZ(at(t * 3 + k))])
        const u = p[1].map((v, i) => v - p[0][i]), w = p[2].map((v, i) => v - p[0][i])
        const c = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
        const l = Math.hypot(c[0], c[1], c[2]) || 1
        flat.push([c[0] / l, c[1] / l, c[2] / l])
        for (let k = 0; k < 3; k++) {
            positions.set(p[k], (t * 3 + k) * 3)
            normals.set(flat[t], (t * 3 + k) * 3)
            const s = [names[t * 3 + k], names[t * 3 + (k + 1) % 3]].sort().join('|')
            const list = sideOf.get(s)
            if (list) list.push(t)
            else sideOf.set(s, [t])
        }
    }
    for (let t = 0; t < n / 3; t++) {
        // the coordinate that is zero along the side k → k+1 is the opposite corner's
        for (let k = 0; k < 3; k++) {
            const s = [names[t * 3 + k], names[t * 3 + (k + 1) % 3]].sort().join('|')
            const hidden = sideOf.get(s)!.some(o => o !== t && flat[o][0] * flat[t][0] + flat[o][1] * flat[t][1] + flat[o][2] * flat[t][2] > CREASE)
            const opposite = (k + 2) % 3
            for (let c = 0; c < 3; c++) edge[(t * 3 + c) * 3 + opposite] = (c === opposite ? 1 : 0) + (hidden ? 1 : 0)
        }
    }
    const g = new tp.BufferGeometry()
    g.setAttribute('position', new tp.BufferAttribute(positions, 3))
    g.setAttribute('normal', new tp.BufferAttribute(normals, 3))
    g.setAttribute('uv', new tp.BufferAttribute(new Float32Array(n * 2), 2))
    g.setAttribute('edge', new tp.BufferAttribute(edge, 3))
    return g
}

const sketchExtension: MaterialExtension = {
    extraUniforms: {},
    parsVertexSnippet: 'attribute vec3 edge;\nvarying vec3 vSketchEdge;\nvarying vec3 vSketchPos;\n',
    parsFragmentSnippet: /* glsl */`
varying vec3 vSketchEdge;
varying vec3 vSketchPos;
float sketchWave(vec3 p) { return sin(p.x * 3.1 + p.y * 1.7) * 0.5 + sin(p.z * 2.3 - p.y * 2.9 + 1.3) * 0.5; }
`,
    shaderExtender: (shader: {vertexShader: string, fragmentShader: string}) => {
        shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvSketchEdge = edge;\nvSketchPos = position;')
        // a line about 1.6 pixels wide, a little thicker and thinner along its way as a pen's
        shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
vec3 sketchD = vSketchEdge / max(fwidth(vSketchEdge), vec3(1e-6));
float sketchLine = 1.0 - smoothstep(0.9, 2.0, min(sketchD.x, min(sketchD.y, sketchD.z)) - 0.45 * sketchWave(vSketchPos * 7.0));
// far off, where a face is a few pixels, the lines thin out: a small thing stays paper, not a blot of ink
vec3 sketchW = fwidth(vSketchEdge);
sketchLine *= 1.0 - 0.8 * smoothstep(0.12, 0.5, max(sketchW.x, max(sketchW.y, sketchW.z)));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.018, 0.052, 0.156), sketchLine);
`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 1.0 - sketchLine;')
    },
    computeCacheKey: 'grammar-sketch-2',
    isCompatible: (m: Material) => (m as {isMeshStandardMaterial?: boolean}).isMeshStandardMaterial === true,
} as unknown as MaterialExtension

interface Shared {material?: Material, box?: BufferGeometry, geometries: WeakMap<BufferGeometry, BufferGeometry>}
const shared = new WeakMap<object, Shared>()
function sharedOf(tp: Threepipe): Shared {
    let s = shared.get(tp)
    if (!s) shared.set(tp, s = {geometries: new WeakMap()})
    return s
}

/** The paper and ink of every sketch: one material a page, so that all of them are drawn together */
export function sketchMaterial(tp: Threepipe): Material {
    const s = sharedOf(tp)
    if (s.material) return s.material
    const m = new tp.PhysicalMaterial({roughness: 1, metalness: 0}) as any
    m.name = 'Sketch'
    // half its brightness its own: paper stays paper in any light
    m.color.setStyle(PAPER, tp.SRGBColorSpace).multiplyScalar(0.7)
    m.emissive.setStyle(PAPER, tp.SRGBColorSpace)
    m.emissiveIntensity = 0.68
    m.userData.disposeOnIdle = false
    m.registerMaterialExtensions?.([sketchExtension])
    return s.material = m as Material
}

/** Every mesh of an object (a built grammar, a loaded model) in paper and ink: its shape as it is */
export function sketchObject(tp: Threepipe, object: Object3D): Object3D {
    const s = sharedOf(tp), material = sketchMaterial(tp)
    object.traverse(o => {
        const mesh = o as import('threepipe').Mesh
        if (!mesh.isMesh) return
        let g = s.geometries.get(mesh.geometry)
        if (!g) {
            s.geometries.set(mesh.geometry, g = sketchGeometry(tp, mesh.geometry))
            g.userData.disposeOnIdle = false
        }
        mesh.geometry = g as typeof mesh.geometry
        mesh.material = material as typeof mesh.material
    })
    return object
}

/**
 * A model as a block: the box of its main shapes, on its lot (`width` × `depth`, a thin slab). `terminals`: a part of a
 * model instead, whose box is where the part is, without the lot
 */
export function blockObject(tp: Threepipe, model: ShapeModel, width: number, depth: number, terminals?: readonly Terminal[]): Object3D {
    const s = sharedOf(tp), material = sketchMaterial(tp)
    if (!s.box) {
        s.box = sketchGeometry(tp, new tp.BoxGeometry(1, 1, 1) as unknown as BufferGeometry)
        s.box.userData.disposeOnIdle = false
    }
    const box = new tp.Box3(), v = new tp.Vector3(), q = new tp.Quaternion()
    for (const t of terminals ?? sketchTerminals(model)) {
        if (!terminals && isGround(t)) continue
        const {position: p, rotation: r, size} = t.scope
        q.set(r[0], r[1], r[2], r[3])
        for (let i = 0; i < 8; i++) box.expandByPoint(v.set(i & 1 ? size[0] : 0, i & 2 ? size[1] : 0, i & 4 ? size[2] : 0).applyQuaternion(q).add({x: p[0], y: p[1], z: p[2]} as typeof v))
    }
    const root = new tp.Group()
    const add = (name: string, min: number[], max: number[]) => {
        const m = new tp.Mesh(s.box as any, material as any)
        m.name = name
        m.position.set((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2)
        m.scale.set(Math.max(max[0] - min[0], 0.02), Math.max(max[1] - min[1], 0.02), Math.max(max[2] - min[2], 0.02))
        root.add(m)
    }
    if (terminals) {
        if (!box.isEmpty()) add('SketchBlock', box.min.toArray(), box.max.toArray())
        return root as unknown as Object3D
    }
    add('SketchLot', [0, 0, 0], [width, 0.04, depth])
    if (!box.isEmpty()) add('SketchBlock', [Math.max(box.min.x, 0), 0.04, Math.max(box.min.z, 0)], [Math.min(box.max.x, width), box.max.y, Math.min(box.max.z, depth)])
    return root as unknown as Object3D
}
