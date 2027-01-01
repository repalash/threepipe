import {
    BackSide, type BufferGeometry, Color, type DataArrayTexture, DataTexture, DoubleSide, FloatType, FrontSide, type IMaterial, LinearFilter, LinearMipmapLinearFilter, type Material, type MaterialExtension, Mesh, NearestFilter, NoBlending, NoColorSpace, OrthographicCamera,
    PhysicalMaterial, PlaneGeometry, RedFormat, RepeatWrapping, RGBAFormat, RGFormat, Scene, ShaderMaterial, type Texture, WebGLArrayRenderTarget, type WebGLRenderer, WebGLRenderTarget,
} from 'threepipe'
import {KIND, LAB, surfaces} from './style.js'

// One material for all that stands. A home is made of some fourteen materials, a wood of sixty: each was a drawing of its own, three
// times over (its shadow, its depth, its colour). But in our look (style.ts) they are one shader with other numbers. So here those
// numbers are a row in a table, each corner says which row is its own, and the textures, of which the look reads only the lights and
// darks, lie in one pile. What can be drawn so is drawn at once (things of one piece: items/afar.ts; things many of which are alike:
// field/many.ts). Three ways remain: seen from outside only, seen from both sides, and cut out by a picture's alpha (leaves).

export type Way = 'front' | 'double' | 'cut'
export interface Stuff {way: Way, row: number}

/** texels a row has */
const WIDE = 9, ROWS = 512
const table = new Float32Array(WIDE * ROWS * 4)
const rows = new DataTexture(table, WIDE, ROWS, RGBAFormat, FloatType)
rows.minFilter = rows.magFilter = NearestFilter
rows.generateMipmaps = false
rows.userData.disposeOnIdle = false
rows.needsUpdate = true

let lights: ShaderMaterial | undefined
/** a pile of pictures of one size, each worked out from a texture on the card itself */
class Pile {
    readonly uniform: {value: DataArrayTexture | null} = {value: null}
    private _of: Texture[] = []
    private _target?: WebGLArrayRenderTarget
    private _done = 0
    /** one shader for all of them, made once: it sorts a texture into its layer; the other tells how light it is as a whole */
    private _sorts?: ShaderMaterial
    constructor(private _side: number, private _room: number, private _format: typeof RedFormat | typeof RGFormat | typeof RGBAFormat, private _shader: string) {}
    /** where a texture lies in it */
    layer(t: Texture): number { const k = this._of.indexOf(t); return k >= 0 ? k : this._of.push(t) - 1 }
    get waits() { return this._done < this._of.length }
    /** draws those that are not in it yet; true: something was done */
    make(renderer: WebGLRenderer): boolean {
        if (!this.waits) return false
        if (!this._target || this._room < this._of.length) {
            while (this._room < this._of.length) this._room *= 2
            this._target?.dispose()
            const target = this._target = new WebGLArrayRenderTarget(this._side, this._side, this._room, {depthBuffer: false}), t = target.texture
            Object.assign(t, {format: this._format, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, generateMipmaps: false, anisotropy: 6, colorSpace: NoColorSpace})
            t.userData = {disposeOnIdle: false}
            this.uniform.value = t as DataArrayTexture
            this._done = 0
        }
        const first = this._done, m = this._sorts ??= new ShaderMaterial({uniforms: {from: {value: null}}, vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }', fragmentShader: `uniform sampler2D from; varying vec2 at; const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722); void main() { ${this._shader} }`, blending: NoBlending, depthTest: false, depthWrite: false})
        const quad = new Mesh(new PlaneGeometry(1, 1), m), scene = new Scene(), camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1), was = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), level = renderer.getActiveMipmapLevel(), clear = renderer.autoClear
        quad.frustumCulled = false
        scene.add(quad)
        renderer.autoClear = false
        for (; this._done < this._of.length; this._done++) {
            m.uniforms.from.value = this._of[this._done]
            renderer.setRenderTarget(this._target, this._done)
            renderer.render(scene, camera)
        }
        // (how light each is as a whole: two bytes each, read back once)
        const many = this._of.length - first, line = new WebGLRenderTarget(many, 1, {depthBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false}), read = new Uint8Array(many * 4)
        const light = quad.material = lights ??= new ShaderMaterial({uniforms: {from: {value: null}}, vertexShader: m.vertexShader, blending: NoBlending, depthTest: false, depthWrite: false, fragmentShader: 'uniform sampler2D from; varying vec2 at; void main() { float k = clamp(dot(textureLod(from, vec2(0.5), 14.0).rgb, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0) * 255.0; gl_FragColor = vec4(floor(k) / 255.0, fract(k), 0.0, 1.0); }'})
        for (let k = 0; k < many; k++) { light.uniforms.from.value = this._of[first + k]; line.viewport.set(k, 0, 1, 1); renderer.setRenderTarget(line); renderer.render(scene, camera) }
        renderer.readRenderTargetPixels(line, 0, 0, many, 1, read)
        for (let k = 0; k < many; k++) averages.set(this._of[first + k], Math.max(0.01, (read[k * 4] + read[k * 4 + 1] / 255) / 255))
        line.dispose()
        m.uniforms.from.value = light.uniforms.from.value = null
        renderer.setRenderTarget(was, face, level)
        renderer.autoClear = clear
        // (three.js makes the smaller sizes of a flat picture only)
        const gl = renderer.getContext() as WebGL2RenderingContext, on = (renderer.properties.get(this._target.texture) as {__webglTexture: WebGLTexture}).__webglTexture
        renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, on as never)
        gl.generateMipmap(gl.TEXTURE_2D_ARRAY)
        renderer.state.unbindTexture()
        quad.geometry.dispose()
        return true
    }
    /** the card lost all it had */
    lost() { this._target?.dispose(); this._target = undefined; this._done = 0 }
    get layers() { return this._of.length }
    /** Those that are in it need not be on the card a second time. (Who still draws with one by itself has it sent again) */
    free() { for (const t of this._of.slice(0, this._done)) if (!this._freed.has(t)) { this._freed.add(t); t.dispose() } }
    private _freed = new WeakSet<Texture>()
}
/** How light a texture is at each place beside its average (half: as the average), and how solid */
const TONE = 'vec4 t = texture2D(from, at); float mean = max(0.01, dot(textureLod(from, at, 14.0).rgb, LUMA)), k = 0.5 * dot(t.rgb, LUMA) / mean;'
const tones = new Pile(1024, 16, RedFormat, TONE + 'gl_FragColor = vec4(k, 0.0, 0.0, 1.0);')
const small = new Pile(128, 64, RGFormat, TONE + 'gl_FragColor = vec4(k, t.a, 0.0, 1.0);')
const normals = new Pile(512, 8, RGBAFormat, 'gl_FragColor = vec4(texture2D(from, at).rgb, 1.0);')

/** an extension of the look, or one that says nothing of corners. (The weather of the kit and of the grammars works on colours that the look
 * puts its own in place of) */
const known = (e: MaterialExtension) => { const key = typeof e.computeCacheKey === 'string' ? e.computeCacheKey : ''; return /^(look-lab|architecture-climate|grammar-weather|garden-life)/.test(key) || !key && !e.parsVertexSnippet }
const found = new WeakMap<object, Stuff | null>()
/** the average light of a texture (linear), as its smallest size on the card has it; before it is known, a middling one */
const averages = new WeakMap<object, number>()
const average = (t: Texture) => averages.get(t) ?? 0.2
const WHITE = [1, 1, 1]
const hues = new WeakMap<object, number[]>()
/** what a picture's colour as a whole is beside its light */
function hue(t: Texture): number[] {
    let h = hues.get(t)
    if (h) return h
    const c = document.createElement('canvas'), g = c.getContext('2d', {willReadFrequently: true})!, n = 16, one = new Color(), sum = [0, 0, 0]
    c.width = c.height = n
    g.drawImage(t.image as CanvasImageSource, 0, 0, n, n)
    const d = g.getImageData(0, 0, n, n).data
    for (let k = 0; k < d.length; k += 4) { one.setRGB(d[k] / 255, d[k + 1] / 255, d[k + 2] / 255, 'srgb'); sum[0] += one.r; sum[1] += one.g; sum[2] += one.b }
    const light = Math.max(1e-4, sum[0] * 0.2126 + sum[1] * 0.7152 + sum[2] * 0.0722)
    hues.set(t, h = sum.map(v => v / light))
    return h
}
const all: [PhysicalMaterial, Stuff, {sway?: number} | undefined][] = []
let next = 0
/** a kind of number for how a thing goes with the wind: 0 not at all, 1 as leaves, 2 as reeds */
export const SWAYS = {none: 0, leaf: 1, reed: 2, garden: 3} as const
/** it moves in a way that only the store knows (field/many.ts): plants that come and go, washing (things/life.ts) */
export const moves = (m: Material) => ((m as unknown as IMaterial).materialExtensions ?? []).some(e => typeof e.computeCacheKey === 'string' && e.computeCacheKey.startsWith('garden-life'))

/** What a material is in the one for all; null: it cannot be drawn so. `as`: it is, whatever its extensions say (a caller who knows better) */
export function stuffOf(m: Material, as?: {sway?: number}): Stuff | null {
    const was = found.get(m)
    if (was !== undefined) { if (was) written(m as PhysicalMaterial, was, as); return was }
    const p = m as PhysicalMaterial, s = surfaces.get(m), map = p.map
    let way: Way | null = null
    if (s && s.kind !== KIND.water && !(s.kind === KIND.figure && map) && s.kind !== KIND.ground && !m.transparent && !p.transmission && !p.emissiveMap && !p.flatShading && (as || ((m as unknown as IMaterial).materialExtensions ?? []).every(known)) && p.side !== BackSide && next < ROWS) {
        const image = map?.image as {width: number} | undefined
        if (map && !image?.width) way = null
        else if (m.alphaTest) way = map && image!.width <= 256 ? 'cut' : null
        else way = m.userData.renderToGBuffer === false ? 'cut' : p.side === DoubleSide ? 'double' : 'front'
    }
    const r = way && {way, row: next++}
    // (a picture that is not loaded yet: asked again)
    if (!r && map && !(map.image as {width?: number} | undefined)?.width) return null
    found.set(m, r)
    if (r) { all.push([p, r, as]); written(p, r, as) }
    return r
}
function written(m: PhysicalMaterial, {way, row}: Stuff, as?: {sway?: number}) {
    const s = surfaces.get(m)!, g = LAB.greens(s), c = LAB.linear(s.clean), a = LAB.linear(s.accent), k = row * WIDE * 4, map = m.map, tiny = !!map && ((map.image as {width: number}).width <= 256)
    const layer = map ? (tiny ? 1000 + small.layer(map) : tones.layer(map)) : -1, bumps = m.normalMap && way === 'front' ? normals.layer(m.normalMap) : -1, up = s.up ?? [0, 1]
    // (a photo whose own colours are seen: as a whole it has them still; leaves give no light of their own, whatever they say)
    const tint = map && !s.clean && !s.accent && (s.kind === KIND.plain || s.kind === KIND.painted) ? hue(map) : WHITE, glows = s.kind === KIND.leaf || s.kind === KIND.green ? 0 : m.emissiveIntensity ?? 1
    const now = [
        m.color.r * tint[0], m.color.g * tint[1], m.color.b * tint[2], m.metalness, c.x, c.y, c.z, s.kind, a.x, a.y, a.z, s.ref ?? 0.2, ...g.labDeep.value.toArray(), s.span ?? 1.76, ...g.labSunny.value.toArray(), layer, ...g.labCool.value.toArray(), bumps,
        up[0], up[1], s.up ? 29.6 : 0, s.plain ? 1 : 0, s.shore ?? -1e6, m.normalScale?.x ?? 1, map ? average(map) : 1, (as?.sway ?? (moves(m) ? SWAYS.garden : s.kind === KIND.leaf ? SWAYS.leaf : SWAYS.none)) + (m.alphaTest ? 10 : 0),
        m.emissive.r * glows, m.emissive.g * glows, m.emissive.b * glows, 0,
    ]
    let same = true
    for (let n = 0; n < now.length; n++) { const v = Math.fround(now[n]); if (table[k + n] !== v) { table[k + n] = v; same = false } }
    if (!same) rows.needsUpdate = true
}

/** The pictures that came since are laid on the piles. Before a picture is drawn, not while it is */
export function pile(renderer: WebGLRenderer): boolean {
    let some = false
    for (const p of [tones, small, normals]) some = p.make(renderer) || some
    if (some) for (const a of all) written(...a)
    return some
}
export const piling = () => tones.waits || small.waits || normals.waits
/** the textures that lie in the piles go from the card, each once: what stands is drawn without them */
export function pilesFreed() { for (const p of [tones, small, normals]) p.free() }
export function pilesLost() { for (const p of [tones, small, normals]) p.lost() }
/** how much there is of it */
export const stuffs = () => ({rows: next, tones: tones.layers, small: small.layers, normals: normals.layers})

export const UNIFORMS = {stuffRows: {value: rows}, stuffTones: tones.uniform, stuffSmall: small.uniform, stuffNormals: normals.uniform}
/** the corner's own, for the dots between */
const GIVES = /* glsl */`
flat varying int stuffRow; varying vec3 stuffColour; varying vec2 stuffUv;
`
export const STUFF_VERTEX = GIVES + /* glsl */`
uniform highp sampler2D stuffRows;
`
const FRAGMENT = (way: Way) => GIVES + /* glsl */`
#define LAB_STUFF
uniform highp sampler2D stuffRows; uniform mediump sampler2DArray stuffTones, stuffSmall, stuffNormals;
int labKind; float stuffLayer, stuffMean, stuffMetal, stuffBumps, stuffBump;
float stuffLight(float bias) { return 2.0 * stuffMean * (stuffLayer >= 1000.0 ? texture(stuffSmall, vec3(stuffUv, stuffLayer - 1000.0), bias).r : texture(stuffTones, vec3(stuffUv, stuffLayer), bias).r); }
#define LAB_MAPPED (stuffLayer >= 0.0)
#define LAB_UV stuffUv
#define LAB_LIGHT(b) ((b) > 10.0 ? stuffMean : stuffLight(b))
#define LAB_COLOUR stuffColour
` + LAB.pars.replace(/uniform (float|vec3) (labRef|labSpan|labUp|labShore, labPlain|labClean|labAccent|labDeep|labSunny|labCool);/g, '$1 $2;') + `
#define STUFF_${way.toUpperCase()}
`
/** what the row says, before all else */
const READ = /* glsl */`
#ifndef STUFF_READ
{
    vec4 r0 = texelFetch(stuffRows, ivec2(0, stuffRow), 0), r1 = texelFetch(stuffRows, ivec2(1, stuffRow), 0), r2 = texelFetch(stuffRows, ivec2(2, stuffRow), 0), r3 = texelFetch(stuffRows, ivec2(3, stuffRow), 0), r4 = texelFetch(stuffRows, ivec2(4, stuffRow), 0), r5 = texelFetch(stuffRows, ivec2(5, stuffRow), 0), r6 = texelFetch(stuffRows, ivec2(6, stuffRow), 0), r7 = texelFetch(stuffRows, ivec2(7, stuffRow), 0);
    stuffMetal = r0.w; labClean = r1.xyz; labKind = int(r1.w); labAccent = r2.xyz; labRef = r2.w; labDeep = r3.xyz; labSpan = r3.w; labSunny = r4.xyz; stuffLayer = r4.w; labCool = r5.xyz; stuffBumps = r5.w; labUp = r6.xyz; labPlain = r6.w; labShore = r7.x; stuffBump = r7.y; stuffMean = r7.z;
#ifdef STUFF_CUT
    if (r7.w >= 10.0 && texture(stuffSmall, vec3(stuffUv, stuffLayer - 1000.0)).g < 0.42) discard;
#endif
    totalEmissiveRadiance = texelFetch(stuffRows, ivec2(8, stuffRow), 0).rgb;
    diffuseColor.rgb = r0.rgb * stuffColour;
    if (stuffLayer >= 0.0) diffuseColor.rgb *= stuffLight(0.0);
}
#endif
`
const BUMPS = /* glsl */`
#ifndef DEPTH_NORMAL
#ifdef STUFF_FRONT
if (stuffBumps >= 0.0) {
    // (three.js' own: normalmap_pars_fragment, after http://www.thetenthplanet.de/archives/1180)
    vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition), b1 = cross(q1, normal), b0 = cross(normal, q0);
    vec2 st0 = dFdx(stuffUv), st1 = dFdy(stuffUv);
    vec3 T = b1 * st0.x + b0 * st1.x, B = b1 * st0.y + b0 * st1.y;
    float det = max(dot(T, T), dot(B, B)), scale = det == 0.0 ? 0.0 : inversesqrt(det);
    vec3 n = texture(stuffNormals, vec3(stuffUv, stuffBumps)).xyz * 2.0 - 1.0;
    n.xy *= stuffBump;
    normal = normalize(mat3(T * scale, B * scale, normal) * n);
}
#endif
metalnessFactor = stuffMetal;
#endif
`
/** how the corner gets what it gives on: `pars` declares, `begin` is run first of all */
export interface Corner {key: string, pars: string, begin: string, uniforms?: Record<string, {value: unknown}>, /** after the place in its own frame is known */ place?: string, /** after which way it looks is */ normal?: string}
/** The material for all that is seen this way, its corners told of in such a manner */
export function stuffMaterial(way: Way, corner: Corner): PhysicalMaterial {
    const m = new PhysicalMaterial({color: '#ffffff', roughness: 0.9, metalness: 0, side: way === 'front' ? FrontSide : DoubleSide})
    m.name = 'Stuff ' + way
    m.userData.disposeOnIdle = false
    m.userData.lookLab = true
    if (way === 'cut') m.userData.renderToGBuffer = false
    ;(m as unknown as IMaterial).registerMaterialExtensions([{
        extraUniforms: {...LAB.uniforms, ...UNIFORMS, ...corner.uniforms},
        parsVertexSnippet: LAB.year + STUFF_VERTEX + corner.pars,
        parsFragmentSnippet: FRAGMENT(way),
        shaderExtender: (shader: {fragmentShader: string, vertexShader: string}) => {
            shader.vertexShader = shader.vertexShader
                .replace('#include <uv_vertex>', corner.begin + '\nint labKind = int(texelFetch(stuffRows, ivec2(1, stuffRow), 0).w);\n#include <uv_vertex>')
                .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + (corner.normal ?? ''))
                .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (corner.place ?? '') + LAB.sway)
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <alphamap_fragment>', READ + LAB.albedo + '\n#include <alphamap_fragment>')
                .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + BUMPS)
                .replace('#include <lights_physical_fragment>', LAB.surface + '\n#include <lights_physical_fragment>')
                .replace('vec3 totalDiffuse =', LAB.light + '\nvec3 totalDiffuse =')
                .replace('#include <opaque_fragment>', LAB.out + '\n#include <opaque_fragment>')
        },
        computeCacheKey: `stuff-1-${way}-${corner.key}`,
        isCompatible: () => true,
    } as unknown as MaterialExtension])
    return m
}

/** of a thing made of one piece: each corner has its colour and its row (`stuff`) and its place on the textures (`stuffUv`) */
const WHOLE: Corner = {key: 'whole', pars: 'attribute vec4 stuff; attribute vec2 stuffUv0;\n', begin: 'stuffRow = int(stuff.w + 0.5); stuffColour = stuff.rgb; stuffUv = stuffUv0;'}
const wholes = new Map<Way, PhysicalMaterial>()
export const wholeStuff = (way: Way) => { let m = wholes.get(way); if (!m) wholes.set(way, m = stuffMaterial(way, WHOLE)); return m }

/** how a texture lies on a thing, worked into its corners: [a, b, c, d, e, f], u = a x + b y + c, v = d x + e y + f */
export function laidBy(m: Material): [number, number, number, number, number, number] {
    const t = (m as PhysicalMaterial).map ?? (m as PhysicalMaterial).normalMap
    if (!t) return [1, 0, 0, 0, 1, 0]
    if (t.matrixAutoUpdate) t.updateMatrix()
    const e = t.matrix.elements
    return [e[0], e[3], e[6], e[1], e[4], e[7]]
}
/** whether a shape has all that it takes */
export const shaped = (g: BufferGeometry) => !!g.attributes.position && !!g.attributes.normal && !Object.keys(g.morphAttributes).length && !g.attributes.skinIndex
