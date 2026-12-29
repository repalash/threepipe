import {BufferGeometry, Color, Float32BufferAttribute, type ICamera, type IMaterial, InstancedMesh, type MaterialExtension, Matrix4, Object3D, type PerspectiveCamera, PhysicalMaterial, Quaternion, type Texture, Vector3, Vector4} from 'threepipe'
import {random} from '../looklab/plants.js'
import {dressMaterial, KIND} from '../looklab/style.js'
import {RIPE, TICK} from './state.js'
import {type Grass, SHARE, TILE, type Span, tilesInSight} from './grass.js'

// Wheat: every stalk drawn, in the rows it was sown in. It comes up green, gets ears, turns gold from the top; the wind goes
// through it in waves, pale where they pass; it bends from the foot away from whoever walks in it, and stands up again;
// cut, it is stubble. Where it is, how far it has grown and whether it is cut says the ground's state (state.ts: `crop`).

/** from row to row, metres */
const ROW = 0.21
export interface CropLike {perMetre: number, high: number, ripe: string, green: string}
export const WHEAT: CropLike = {perMetre: 96, high: 0.92, ripe: '#eec262', green: '#6fa544'}
const SHARES = [1, 0.55, 0.3, 0.16, 0.08], KINDS = 2
/** as many can part it at once */
export const FEET = 12

export const cropUniforms = () => ({cropMap: {value: null as Texture | null}, /** now, in ticks (state.ts) */ cropTick: {value: 0}, cropTime: {value: 0}, cropHigh: {value: 1}, cropRipe: {value: new Color()}, cropGreen: {value: new Color()},
    /** who stands in it: x, z, how far they push (metres), how much (0..1) */
    cropFeet: {value: Array.from({length: FEET}, () => new Vector4())}})

/** One stalk's corners: how far up it (0..1), across it (metres), what it is of (0 stem, 1 ear, 2 beard, 3 leaf), a tone */
type Corner = [t: number, side: number, part: number, tone: number]
/** its triangles, one flat sheet: the ear turns to who looks */
function stalk(r: () => number): {at: Corner, turn: number}[] {
    const out: {at: Corner, turn: number}[] = [], tri = (turn: number, ...c: Corner[]) => { for (const at of c) out.push({at, turn}) }
    const w = 0.0052, ear = 0.80
    tri(0, [0, -w, 0, 1], [0, w, 0, 1], [0.45, w * 0.9, 0, 1])
    tri(0, [0, -w, 0, 1], [0.45, w * 0.9, 0, 1], [0.45, -w * 0.9, 0, 1])
    tri(0, [0.45, -w * 0.9, 0, 1], [0.45, w * 0.9, 0, 1], [ear + 0.02, 0, 0, 1])
    // the ear: fat in the middle, its two sides of two tones (it turns to who looks: PLACE)
    const e = 0.0205
    for (const s of [-1, 1]) {
        const k = s > 0 ? 1.08 : 0.86
        tri(0, [ear, 0, 1, k * 0.66], [ear + 0.06, s * e, 1, k * 0.9], [ear + 0.13, 0, 1, k])
        tri(0, [ear + 0.06, s * e, 1, k * 0.9], [ear + 0.15, s * e * 0.78, 1, k * 1.08], [ear + 0.13, 0, 1, k])
        tri(0, [ear + 0.13, 0, 1, k], [ear + 0.15, s * e * 0.78, 1, k * 1.08], [ear + 0.21, 0, 1, k * 1.22])
    }
    // its beard: a few fine hairs
    for (let k = 0; k < 4; k++) { const s = (k - 1.5) * 0.026 + (r() - 0.5) * 0.01; tri(0, [ear + 0.10, s * 0.35 - 0.0022, 2, 1.16], [ear + 0.10, s * 0.35 + 0.0022, 2, 1.16], [ear + 0.33, s, 2, 1.36]) }
    // one long narrow leaf, hanging over
    const from = 0.22 + r() * 0.28, s = r() < 0.5 ? -1 : 1, turn = 2.2 * r()
    tri(turn, [from, 0, 3, 0.9], [from + 0.15, s * 0.055, 3, 0.95], [from + 0.128, s * 0.062, 3, 0.95])
    tri(turn, [from + 0.15, s * 0.055, 3, 0.95], [from + 0.128, s * 0.062, 3, 0.95], [from + 0.06, s * 0.15, 3, 1.05])
    return out
}

function tile(seed: number, perMetre: number): {geometry: BufferGeometry, ends: number[]} {
    const r = random(seed), rows = Math.round(TILE / ROW), each = Math.round(TILE * TILE * perMetre / rows), p: number[] = [], s: number[] = [], o: number[] = [], nn: number[] = []
    // (in an order of chance, so that any first share of them is spread evenly)
    const all = Array.from({length: rows * each}, (_, k) => ({x: (Math.floor(k / each) + 0.5) / rows * TILE + (r() - 0.5) * 0.05, z: (k % each + r()) / each * TILE, by: r()})).sort((a, b) => a.by - b.by), ends: number[] = []
    all.forEach(({x, z}, i) => {
        const face = r() * 6.283, own = r(), high = 0.86 + r() * 0.22
        for (const {at: [t, side, part, tone], turn} of stalk(r)) { p.push(x, 0, z); nn.push(0, 1, 0); s.push(t, side, part, tone); o.push(face + turn, own, high, i / all.length) }
        ends.push(p.length / 3)
    })
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(p, 3))
    g.setAttribute('normal', new Float32BufferAttribute(nn, 3))
    g.setAttribute('stalk', new Float32BufferAttribute(s, 4))
    g.setAttribute('own', new Float32BufferAttribute(o, 4))
    return {geometry: g, ends}
}

/** in GLSL: `cropAt(p)`: sown, grown, cut; `cropGrown`: how far, 0..1, each stalk a little by itself */
export const CROP = /* glsl */`
uniform sampler2D cropMap; uniform float cropTick;
/* (its times are numbers, not shades: of the nearest sample, never between two) */
vec4 cropAt(vec2 p) { vec2 uv = (p - borderFrom) / borderSize; float n = float(textureSize(cropMap, 0).x); vec4 c = texture2D(cropMap, uv); c.gb = texture2D(cropMap, (floor(uv * n) + 0.5) / n).gb; return c; }
float cropGrown(vec4 c, float own) { float code = floor(c.g * 255.0 + 0.5), g = code > 127.5 ? (code - 128.0) / 127.0 : min(1.0, mod(cropTick - code + 128.0, 128.0) * ${(TICK / RIPE).toFixed(5)}); return clamp(g * 1.06 - 0.06 * own, 0.0, 1.0); }
`

const WIND = /* glsl */`
/* the wind over the crop, at a place: gusts as long fronts that travel, and how it trembles between them */
float cropGust(vec2 p, float t) {
    float along = dot(p, vec2(0.8, 0.6)), across = dot(p, vec2(-0.6, 0.8));
    float front = along * 0.155 - t * 0.62 + 1.5 * borderNoise(vec2(across * 0.075, along * 0.03 + t * 0.03)), wave = fract(front);
    float body = smoothstep(0.0, 0.34, wave) * (1.0 - smoothstep(0.44, 0.60, wave));
    return body * smoothstep(0.32, 0.66, borderNoise(vec2(across * 0.09 + floor(front) * 7.3, along * 0.05 - t * 0.12)));
}
`
const PLACE = /* glsl */`
#include <begin_vertex>
{
    vec3 at = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
    vec4 crop = cropAt(at.xz);
    float px = grassPixels / max(1.0, distance(vec3(at.x, landAt(at.xz).x, at.z), cameraPosition)), share = clamp(pow(px / 60.0, 1.1), 0.05, 1.0);
    float stands = step(0.5, crop.r) * smoothstep(0.0, 0.1 * share + 0.004, share - own.w);
    float grown = cropGrown(crop, own.y), cut = step(0.5, crop.b);
    // up first, then its ear, then gold
    float high = cropHigh * own.z * mix(0.10 + 0.90 * smoothstep(0.0, 0.62, grown), 0.21, cut), t = stalk.x;
    float eared = smoothstep(0.48, 0.70, grown) * (1.0 - cut), part = stalk.z;
    float shown = stands * (part < 0.5 ? 1.0 : part < 2.5 ? eared : (1.0 - cut) * smoothstep(0.05, 0.3, grown));
    // (fewer of them from afar: each wider)
    float wide = min(3.2, 1.0 / max(0.05, share)) * (part < 0.5 ? 1.4 : 1.25);
    if (part < 2.5 && part > 0.5) t = mix(0.8, t, 1.0);
    vec2 seen = normalize(cameraPosition.xz - at.xz), side = vec2(-seen.y, seen.x);
    // (stem and ear show their flat to who looks, a little turned each)
    vec2 face = (part > 2.5 ? vec2(cos(own.x), sin(own.x)) : normalize(side + 0.45 * vec2(cos(own.x), sin(own.x)))) * stalk.y * wide * shown;
    float gust = cropGust(at.xz, cropTime) * (1.0 - cut), tremble = sin(cropTime * 2.6 + own.y * 40.0 + at.x * 1.3) * 0.035;
    // it leans from the foot, most at the top: with the wind, with its own weight, away from who stands there
    vec2 lean = vec2(0.8, 0.6) * (0.12 + 0.52 * gust + tremble) + vec2(cos(own.x), sin(own.x)) * (0.10 + 0.16 * eared) * (0.5 + own.y);
    float trod = 0.0;
    for (int i = 0; i < ${FEET}; i++) {
        vec4 f = cropFeet[i];
        if (f.w <= 0.0) continue;
        vec2 d = at.xz - f.xy;
        float l = length(d), k = (1.0 - smoothstep(f.z * 0.35, f.z, l)) * f.w;
        lean = mix(lean, d / max(0.05, l) * 1.35 + 0.25 * lean, k);
        trod = max(trod, k);
    }
    lean *= mix(1.0, 0.12, cut);
    float bend = length(lean), down = 1.0 - 0.42 * min(1.6, bend) * min(1.6, bend) * t * t;
    // (the ear hangs over the end)
    float droop = max(0.0, t - 0.78) * eared * 0.35;
    vec2 off = lean * t * t * high + normalize(lean + 0.001) * droop * high * 0.5;
    transformed = position + vec3(off.x + face.x, landAt(at.xz).x + (t * down - droop * 0.25) * high * shown, off.y + face.y) ;
    if (shown <= 0.0) transformed = vec3(position.x, -99.0, position.z);
    // colour: green below and while young, gold from the ear down; pale where the wind lays it over
    float gold = mix(smoothstep(0.66, 0.98, grown + 0.10 * (own.y - 0.5)) * mix(part > 2.5 ? 0.25 : 0.55, 1.0, smoothstep(0.15, 0.85, t)), 1.0, cut);
    vec3 c = mix(cropGreen * (part > 0.5 ? 1.12 : 0.92), cropRipe, gold) * stalk.w * (0.80 + 0.36 * fract(own.y * 7.3));
    // (some riper, some paler, stalk by stalk)
    c *= mix(vec3(1.0, 0.90, 0.72), vec3(1.0, 1.04, 1.16), fract(own.y * 3.7));
    c *= mix(vec3(1.0), vec3(1.03, 0.94, 0.80), 0.7 * smoothstep(0.55, 0.9, borderNoise(at.xz / 6.0 + 9.0)));
    // (its light: little at the foot, all of it at the top; the side of the field is open)
    c *= mix(vec3(0.20, 0.32, 0.25), vec3(1.0), smoothstep(0.12, mix(0.92, 0.3, cut), t));
    c = mix(c, vec3(0.86, 0.90, 0.72) * (0.8 + 0.2 * stalk.w), gust * 0.55 * smoothstep(0.55, 0.95, t) * smoothstep(0.5, 0.8, grown));
    vCrop = c;
}
`
export class Crops {
    readonly root = new Object3D()
    readonly material: PhysicalMaterial
    readonly uniforms: ReturnType<typeof cropUniforms>
    private _meshes: InstancedMesh[][] = []
    private _key = ''
    private _has = new Map<number, boolean>()

    /** `any`: whether any crop is on a tile, by its corner */
    constructor(readonly size: number, uniforms: Grass['uniforms'], dense: number, public any: (x: number, z: number, side: number) => boolean, like = WHEAT) {
        this.root.name = 'Crops'
        this.uniforms = uniforms
        const m = this.material = new PhysicalMaterial({color: '#ffffff', roughness: 0.8, side: 2})
        m.name = 'Crop'
        m.userData.disposeOnIdle = false
        m.userData.renderToGBuffer = false
        ;(m as unknown as IMaterial).registerMaterialExtensions([{
            extraUniforms: uniforms, isCompatible: () => true, computeCacheKey: 'field-crop-10', priority: -10,
            parsVertexSnippet: SHARE + WIND + `attribute vec4 stalk; attribute vec4 own; varying vec3 vCrop; uniform float cropTime, cropHigh; uniform vec4 cropFeet[${FEET}];`, parsFragmentSnippet: 'varying vec3 vCrop;',
            shaderExtender: (s: {vertexShader: string, fragmentShader: string}) => {
                s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', PLACE)
                s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = vCrop;')
                    // (a thin thing is lit as the mass it stands in, whichever side of it one sees)
                    .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= faceDirection; nonPerturbedNormal *= faceDirection;')
            },
        } as unknown as MaterialExtension])
        dressMaterial(m as unknown as IMaterial, {kind: KIND.plain})
        const u = this.uniforms
        u.cropHigh.value = like.high
        u.cropRipe.value.set(like.ripe)
        u.cropGreen.value.set(like.green)
        this._meshes = Array.from({length: KINDS}, (_, k) => {
            const whole = tile(71 + k, like.perMetre * dense)
            return SHARES.map((share, i) => {
                const g = i ? new BufferGeometry() : whole.geometry
                if (i) for (const [n, a] of Object.entries(whole.geometry.attributes)) g.setAttribute(n, a)
                g.setDrawRange(0, whole.ends[Math.ceil(whole.ends.length * share) - 1])
                const mesh = new InstancedMesh(g, m, 260)
                mesh.name = `Crop ${k} ${share}`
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

    dispose() { this.root.removeFromParent(); for (const m of this._meshes.flat()) { m.geometry.dispose(); m.dispose() } this.material.dispose() }
    refresh() { this._key = ''; this._has.clear() }
    get triangles() { return this._meshes.flat().reduce((s, m) => s + m.count * m.geometry.drawRange.count / 3, 0) }

    update(camera: ICamera, height: number, span: Span, ground: (x: number, z: number, side: number) => [number, number]): boolean {
        const c = camera as unknown as PerspectiveCamera, px = height / (2 * Math.tan(c.fov * Math.PI / 360))
        c.updateMatrixWorld()
        const key = [...c.position.toArray(), ...c.quaternion.toArray(), c.fov, c.aspect, height].map(v => v.toFixed(3)).join()
        if (key === this._key) return false
        this._key = key
        const counts = this._meshes.map(m => m.map(() => 0)), at = new Matrix4(), no = new Quaternion(), one = new Vector3(1, 1, 1), p = new Vector3()
        tilesInSight(c, this.size, span, ground, (x, z, tx, tz, near) => {
            const id = (tz + 5000) * 10000 + tx + 5000
            let has = this._has.get(id)
            if (has === undefined) this._has.set(id, has = this.any(x, z, TILE))
            if (!has) return
            // (as many as the shader lets stand there: PLACE)
            const share = Math.min(1, Math.max(0.05, (px / Math.max(1, near) / 60) ** 1.1))
            let s = 0
            while (s < SHARES.length - 1 && SHARES[s + 1] >= share) s++
            const kind = (tx & 1) ^ (tz & 1), mesh = this._meshes[kind][s], i = counts[kind][s]
            if (i >= mesh.instanceMatrix.count) return
            // (never turned: its rows run on from tile to tile)
            mesh.setMatrixAt(i, at.compose(p.set(x, 0, z), no, one))
            counts[kind][s]++
        })
        this._meshes.forEach((m, k) => m.forEach((mesh, s) => { mesh.count = counts[k][s]; mesh.visible = mesh.count > 0; mesh.instanceMatrix.needsUpdate = true }))
        return true
    }
}
