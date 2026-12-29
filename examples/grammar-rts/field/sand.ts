import {BufferGeometry, Color, Float32BufferAttribute, type ICamera, type IMaterial, InstancedMesh, type MaterialExtension, Matrix4, Mesh, Object3D, type PerspectiveCamera, PhysicalMaterial, Quaternion, Vector3} from 'threepipe'
import type {Table} from '../items/table.js'
import {random} from '../looklab/plants.js'
import {dressMaterial, KIND} from '../looklab/style.js'
import {type Grass, SHARE, TILE, type Span, tilesInSight} from './grass.js'

// What lies on sand soil, as grass stands on its own: grains, very many specks and few small pebbles, gathered here and
// there as wind and feet leave them. The soil under them, its colour and its ripples, is painted (border.ts).

export interface GrainLike {
    perMetre: number
    /** 0: evenly spread, 1: all in drifts */
    gather: number
    /** metres across: the smallest and the largest */
    small: number
    large: number
    /** three colours of them */
    colours: [string, string, string]
}
export const grainLike = (t: Table): GrainLike => ({
    perMetre: t.number('sand-grains', 'perMetre'), gather: t.number('sand-grains', 'gather'), small: t.number('sand-grain-shape', 'small'), large: Math.max(t.number('sand-grain-shape', 'small'), t.number('sand-grain-shape', 'large')),
    colours: [t.colour('sand-grain-colour', 'pale'), t.colour('sand-grain-colour', 'warm'), t.colour('sand-grain-colour', 'dark')],
})

const fract = (v: number) => v - Math.floor(v), hash = (x: number, z: number) => fract(Math.sin(x * 127.1 + z * 311.7) * 43758.5453)
const noise = (x: number, z: number) => {
    const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v)
    return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b
}

export interface Grain {x: number, z: number, across: number, colour: number}
/** the grains of a square about 0, 0, so many metres a side; `there` says where any may lie */
export function scatter(like: GrainLike, side: number, there: (x: number, z: number) => boolean = () => true, seed = 7): Grain[] {
    const r = random(seed), out: Grain[] = [], n = Math.round(side * side * like.perMetre)
    for (let k = 0; k < n; k++) {
        const x = (r() - 0.5) * side, z = (r() - 0.5) * side, big = r() ** 9, pick = r(), keep = r(), drift = noise(x * 1.9 + 40, z * 1.9 + 40) * 0.65 + noise(x * 5.3, z * 5.3) * 0.35
        // (few in the open, most in the drifts, about as many in all)
        if (keep > 1 - like.gather + like.gather * Math.max(0, drift - 0.38) * 4 || !there(x, z)) continue
        out.push({x, z, across: like.small + (like.large - like.small) * big, colour: pick < 0.5 ? 0 : pick < 0.82 ? 1 : 2})
    }
    return out
}

/** how many sides, and its rings from the ground up (how wide, how high) */
const form = (across: number): [number, number[][]] => across > 0.05 ? [9, [[0.86, -0.1], [1, 0.3], [0.66, 0.78]]] : across > 0.02 ? [6, [[0.95, 0], [0.7, 0.7]]] : [4, [[1, 0]]]
const corners = (across: number) => { const [around, rings] = form(across); return around * (6 * (rings.length - 1) + 3) }

/** one worn stone each: a speck's four sides, a pebble's rounder form, lying in the ground by a third of its height */
export function grainShapes(grains: Grain[], colours: GrainLike['colours'], seed = 3): BufferGeometry {
    const r = random(seed), p: number[] = [], n: number[] = [], c: number[] = [], tint = colours.map(v => new Color(v))
    for (const g of grains) {
        const [around, rings] = form(g.across)
        const turn = r() * 6.283, long = 0.75 + r() * 0.5, high = g.across * (0.32 + r() * 0.16), k = 0.8 + r() * 0.4, t = tint[g.colour], wob = Array.from({length: around}, () => 0.88 + r() * 0.24)
        const at = (ring: number, i: number): number[] => {
            const [w, h] = rings[ring], a = i / around * 6.283, q = wob[i % around] * w * g.across / 2, x = Math.cos(a) * q * long, z = Math.sin(a) * q / long
            return [g.x + x * Math.cos(turn) - z * Math.sin(turn), h * high, g.z + x * Math.sin(turn) + z * Math.cos(turn)]
        }
        const top = [g.x, high, g.z], put = (...v: number[][]) => { for (const q of v) { p.push(...q); const nx = q[0] - g.x, ny = (q[1] - high * 0.25) * 1.3, nz = q[2] - g.z, l = Math.hypot(nx, ny, nz) || 1; n.push(nx / l, ny / l, nz / l); const low = 0.62 + 0.38 * Math.min(1, Math.max(0, q[1] / high * 1.6)); c.push(t.r * k * low, t.g * k * low, t.b * k * low) } }
        for (let i = 0; i < around; i++) {
            for (let q = 1; q < rings.length; q++) put(at(q - 1, i), at(q, i), at(q - 1, i + 1), at(q - 1, i + 1), at(q, i), at(q, i + 1))
            put(at(rings.length - 1, i), top, at(rings.length - 1, i + 1))
        }
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(p, 3))
    g.setAttribute('normal', new Float32BufferAttribute(n, 3))
    g.setAttribute('color', new Float32BufferAttribute(c, 3))
    return g
}

let material: PhysicalMaterial | undefined
export function grainMesh(grains: Grain[], like: GrainLike): Mesh {
    if (!material) {
        material = new PhysicalMaterial({vertexColors: true, roughness: 0.85})
        material.name = 'Grains'
        material.userData.disposeOnIdle = false
        dressMaterial(material as unknown as IMaterial, {kind: KIND.plain})
    }
    const m = new Mesh(grainShapes(grains, like.colours), material)
    m.name = 'Grains'
    return m
}

// ── over a whole map, as the grass is grown: tiles where the camera looks and sand is, the largest grains first, so that
// from far off only those are drawn that can be seen

const KINDS = 3, SHARES = [1, 0.5, 0.25, 0.12, 0.05]
const PLACE = /* glsl */`
#include <begin_vertex>
{
    vec2 at = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xz;
    // (in the drifts of field/sand.ts \`scatter\`, by the place and not by the tile)
    float drift = borderNoise(at * 1.9 + 40.0) * 0.65 + borderNoise(at * 5.3) * 0.35;
    float stands = step(grainKeep, 1.0 - grainGather + grainGather * max(0.0, drift - 0.38) * 4.0);
    // (and those in a few large places, with clean sand between)
    stands *= step(grainKeep * 0.9 + 0.1, 0.10 + 1.1 * smoothstep(0.50, 0.74, borderNoise(at / 4.6 + 13.0) * 0.75 + borderNoise(at / 1.9) * 0.25));
    stands *= smoothstep(0.02, 0.12, borderMetres(at) - borderFade * 0.35) * (1.0 - smoothstep(0.7, 1.0, length(landRise(at))));
    stands *= smoothstep(0.02, 0.2, landGreens(at, stateAt(at), 9.0)) * (1.0 - landWorn(at, stateAt(at))) * (1.0 - step(0.45, cropAt(at).r));
    vec3 ground = vec3(at.x, landAt(at).x, at.y);
    stands *= smoothstep(1.5, 2.6, grain.w * grassPixels / max(1.0, distance(ground, cameraPosition)));
    transformed = position + grain.xyz * stands + vec3(0.0, ground.y, 0.0);
}
`

export class SandGrains {
    readonly root = new Object3D()
    readonly material: PhysicalMaterial
    private _gather = {value: 0.8}
    private _meshes: InstancedMesh[][] = []
    /** by kind: the grains' sizes, largest first */
    private _sizes: number[][] = []
    private _key = ''
    private _made = ''
    private _has = new Map<number, boolean>()

    /** `sandy`: whether any sand is on a tile, by its corner */
    constructor(readonly size: number, uniforms: Grass['uniforms'], private _dense: number, public sandy: (x: number, z: number, side: number) => boolean) {
        this.root.name = 'Sand grains'
        const m = this.material = new PhysicalMaterial({vertexColors: true, roughness: 0.85})
        m.name = 'Field grains'
        m.userData.disposeOnIdle = false
        m.userData.renderToGBuffer = false
        ;(m as unknown as IMaterial).registerMaterialExtensions([{
            extraUniforms: {...uniforms, grainGather: this._gather}, computeCacheKey: 'field-grains-15', isCompatible: () => true,
            parsVertexSnippet: SHARE + 'attribute vec4 grain; attribute float grainKeep; uniform float grainGather;', parsFragmentSnippet: '',
            shaderExtender: (s: {vertexShader: string}) => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', PLACE) },
        } as MaterialExtension])
        dressMaterial(m as unknown as IMaterial, {kind: KIND.plain})
    }

    set(like: GrainLike) {
        this._gather.value = like.gather
        const made = JSON.stringify([like.perMetre, like.small, like.large, like.colours])
        if (made === this._made) return
        this._made = made
        this._key = ''
        for (const o of this._meshes.flat()) { o.removeFromParent(); o.geometry.dispose(); o.dispose() }
        this._sizes = []
        this._meshes = Array.from({length: KINDS}, (_, k) => {
            const grains = scatter({...like, gather: 0, perMetre: like.perMetre * this._dense}, TILE, undefined, 31 + k).sort((a, b) => b.across - a.across), whole = tile(grains, like.colours, 5 + k)
            this._sizes.push(grains.map(g => g.across))
            return SHARES.map((s, i) => {
                const g = i ? new BufferGeometry() : whole.geometry
                if (i) for (const [n, a] of Object.entries(whole.geometry.attributes)) g.setAttribute(n, a)
                g.setDrawRange(0, whole.ends[Math.min(grains.length, Math.ceil(grains.length * s)) - 1] ?? 0)
                const mesh = new InstancedMesh(g, this.material, 400)
                mesh.name = `Sand grains ${k} ${s}`
                mesh.count = 0
                mesh.castShadow = false
                mesh.receiveShadow = true
                mesh.userData.__keepShadowDef = true
                mesh.frustumCulled = false
                mesh.userData.userSelectable = false
                this.root.add(mesh)
                return mesh
            })
        })
    }

    /** the land under them changed */
    refresh() { this._key = ''; this._has.clear() }

    get triangles() { return this._meshes.flat().reduce((s, m) => s + m.count * m.geometry.drawRange.count / 3, 0) }

    /** The tiles in sight, as the camera stands; true when they changed */
    update(camera: ICamera, height: number, span: Span, ground: (x: number, z: number, side: number) => [number, number]): boolean {
        const c = camera as unknown as PerspectiveCamera, px = height / (2 * Math.tan(c.fov * Math.PI / 360))
        c.updateMatrixWorld()
        const key = [...c.position.toArray(), ...c.quaternion.toArray(), c.fov, c.aspect, height].map(v => v.toFixed(3)).join()
        if (key === this._key) return false
        this._key = key
        const counts = this._meshes.map(m => m.map(() => 0)), at = new Matrix4(), turn = new Quaternion(), UP = new Vector3(0, 1, 0), one = new Vector3(1, 1, 1), p = new Vector3(), q = new Vector3()
        tilesInSight(c, this.size, span, ground, (x, z, tx, tz, near) => {
            const id = (tz + 5000) * 10000 + tx + 5000
            let has = this._has.get(id)
            if (has === undefined) this._has.set(id, has = this.sandy(x, z, TILE))
            if (!has) return
            const h = Math.abs((tx * 73856093) ^ (tz * 19349663)), kind = h % KINDS, sizes = this._sizes[kind], least = 1.5 * Math.max(1, near) / px
            // how many of them are more than a pixel and a half (a smaller one is lost in the soil's own grain)
            let a = 0, b = sizes.length
            while (a < b) { const m = (a + b) >> 1; if (sizes[m] > least) a = m + 1; else b = m }
            if (!a) return
            let s = 0
            while (s < SHARES.length - 1 && SHARES[s + 1] * sizes.length >= a) s++
            const mesh = this._meshes[kind][s], i = counts[kind][s]
            if (i >= mesh.instanceMatrix.count) return
            turn.setFromAxisAngle(UP, (h >> 4) % 4 * Math.PI / 2)
            p.set(0, 0, 0).add(q.set(x + TILE / 2, 0, z + TILE / 2))
            mesh.setMatrixAt(i, at.compose(p, turn, one))
            counts[kind][s]++
        })
        this._meshes.forEach((m, k) => m.forEach((mesh, s) => { mesh.count = counts[k][s]; mesh.visible = mesh.count > 0; mesh.instanceMatrix.needsUpdate = true }))
        return true
    }
}

/** a tile's grains: every corner at its grain's middle (so that nothing is drawn of it where only places are asked for), and how far it goes from there */
function tile(grains: Grain[], colours: GrainLike['colours'], seed: number): {geometry: BufferGeometry, ends: number[]} {
    const from = grainShapes(grains, colours, seed), p = from.attributes.position, n = p.count, places = new Float32Array(n * 3), off = new Float32Array(n * 4), keep = new Float32Array(n), ends: number[] = [], r = random(seed + 90)
    let v = 0
    for (const g of grains) {
        const count = corners(g.across), k = r()
        for (const end = v + count; v < end; v++) {
            places.set([g.x, 0, g.z], v * 3)
            off.set([p.getX(v) - g.x, p.getY(v), p.getZ(v) - g.z, g.across], v * 4)
            keep[v] = k
        }
        ends.push(v)
    }
    from.setAttribute('position', new Float32BufferAttribute(places, 3))
    from.setAttribute('grain', new Float32BufferAttribute(off, 4))
    from.setAttribute('grainKeep', new Float32BufferAttribute(keep, 1))
    return {geometry: from, ends}
}
