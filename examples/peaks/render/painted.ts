import {BufferAttribute, BufferGeometry, CanvasTexture, Color, LinearFilter, LinearMipmapLinearFilter, LinearSRGBColorSpace, Mesh, PlaneGeometry, SRGBColorSpace, Texture, ThreeViewer, UnlitMaterial} from 'threepipe'
import type {TrackProfile} from '../track/profile.js'

/** One slice of a painted stage: a picture seen straight on along the view, between two depths (tools/bridge/scene.py). */
interface Slice {name: string, /** Out of focus: blended over the rest, not cut. */ soft?: boolean, /** How far down it looks, radians. */ pitch?: number, x0: number, x1: number, v0: number, v1: number, y: number, near: number, far: number, w: number, h: number}

/**
 * A stage rendered offline (Blender, tools/bridge) in slices from the lens to the far trees. Each slice is a picture with
 * its depth: here it becomes a surface of that shape, so the truck drives between leaves and trunks, and everything shifts
 * as it should when the camera moves along the road. Its water runs and its leaves stir in the shader. The track only
 * gives the physics; what it looks like is in the pictures.
 */
export class PaintedStage {
    private _meshes: Mesh[] = []
    private _shadow?: Mesh
    private _shade = new Color('#12140b')
    private _sky: ThreeViewer['scene']['background'] = null
    private _time = {value: 0}
    readonly waters = {any: false, buildAll: () => undefined}

    constructor(readonly viewer: ThreeViewer, readonly profile: TrackProfile, readonly o: {url: string, at: [number, number]}, readonly small = false) {}

    async init() {
        const man = await (await fetch(this.o.url + 'stage.json')).json() as {pitch?: number, range: number, slices: Slice[]}
        await Promise.all(man.slices.map(async(s, i) => {
            const [pic, depth] = await Promise.all([this._load(s.name + '.webp'), this._load(s.name + '_d.webp')])
            const mesh = new Mesh(this._shape(s, s.pitch ?? man.pitch ?? 0.1, depth), this._material(pic, depth, man.range, s))
            mesh.name = 'Slice ' + s.name
            mesh.castShadow = false
            mesh.userData.__keepShadowDef = true // threepipe sets castShadow on add otherwise
            mesh.frustumCulled = false
            mesh.renderOrder = (mesh.material as any).transparent ? 20 : i - 20 // near to far: what is hidden is not drawn
            this.viewer.scene.addObject(mesh as any)
            this._meshes.push(mesh)
        }))
        this._shadow = this._blob()
        // behind a gap between slices: the colour of deep shade, not black
        this._sky = this.viewer.scene.background
        this.viewer.scene.background = this._shade
    }

    private async _load(name: string) {
        const res = await fetch(this.o.url + name)
        if (!res.ok) throw new Error(`painted stage: ${res.status} ${name}`)
        return createImageBitmap(await res.blob(), {premultiplyAlpha: 'none', colorSpaceConversion: 'none'})
    }

    private _texture(img: ImageBitmap, srgb: boolean) {
        const t = new Texture(img as any)
        t.colorSpace = srgb ? SRGBColorSpace : LinearSRGBColorSpace
        t.flipY = false
        t.generateMipmaps = true
        t.minFilter = LinearMipmapLinearFilter
        t.magFilter = LinearFilter
        t.anisotropy = 4
        t.needsUpdate = true
        return t
    }

    /** The surface of a slice, from its depth. */
    private _shape(s: Slice, pitch: number, depth: ImageBitmap) {
        const step = this.small ? 0.34 : 0.22, nx = Math.ceil((s.x1 - s.x0) / step) + 1, ny = Math.ceil((s.v1 - s.v0) / step) + 1
        const c = document.createElement('canvas')
        c.width = nx; c.height = ny
        const g = c.getContext('2d', {willReadFrequently: true})!
        g.imageSmoothingQuality = 'high'
        g.drawImage(depth, 0, 0, nx, ny)
        const px = g.getImageData(0, 0, nx, ny).data, cp = Math.cos(pitch), sp = Math.sin(pitch), [X, Y] = this.o.at
        const pos = new Float32Array(nx * ny * 3), uv = new Float32Array(nx * ny * 2), nor = new Float32Array(nx * ny * 3), index = new Uint32Array((nx - 1) * (ny - 1) * 6)
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
            const k = j * nx + i, u = i / (nx - 1), v = j / (ny - 1), d = s.near + (s.far - s.near) * px[k * 4] / 255, up = s.v1 + (s.v0 - s.v1) * v
            // Blender: y away from the camera, z up; the picture's axes are tilted by the camera's pitch
            const y = s.y + up * sp + d * cp, z = up * cp - d * sp
            pos.set([X + s.x0 + (s.x1 - s.x0) * u, Y + z, -y], k * 3)
            uv.set([u, v], k * 2)
            nor.set([0, sp, cp], k * 3)
        }
        let q = 0
        for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = a + nx; index.set([a, b, a + 1, a + 1, b, b + 1], q); q += 6 }
        const geo = new BufferGeometry()
        geo.setAttribute('position', new BufferAttribute(pos, 3))
        geo.setAttribute('normal', new BufferAttribute(nor, 3))
        geo.setAttribute('uv', new BufferAttribute(uv, 2))
        geo.setIndex(new BufferAttribute(index, 1))
        geo.computeBoundingSphere()
        return geo
    }

    private _material(pic: ImageBitmap, depth: ImageBitmap, range: number, s: Slice) {
        // soft edges lie over the rest; the others are cut, and hide what is behind
        const m = new UnlitMaterial((s.soft ? {transparent: true, depthWrite: false} : {alphaTest: 0.4}) as any)
        if (s.soft) m.userData.renderToGBuffer = false
        m.map = this._texture(pic, true)
        m.color.setScalar(range)
        m.name = 'Painted ' + s.name
        ;(m as any).fog = false
        const mask = {value: this._texture(depth, false)}
        m.registerMaterialExtensions([{
            extraUniforms: {paintTime: this._time, paintMask: mask, paintSize: {value: [s.x1 - s.x0, s.v1 - s.v0]}} as any,
            parsFragmentSnippet: /* glsl */`
uniform float paintTime;
uniform sampler2D paintMask;
uniform vec2 paintSize;
float paintHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float paintNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(paintHash(i), paintHash(i + vec2(1, 0)), f.x), mix(paintHash(i + vec2(0, 1)), paintHash(i + vec2(1, 1)), f.x), f.y); }
// the picture with its water carried along and its leaves stirred; the cut-out stays where it is
vec4 paintSample(sampler2D tex, vec2 uv) {
    // the size of a pixel in the picture, taken here: inside the branches it would be wrong along their edges
    vec2 dx = dFdx(uv), dy = dFdy(uv);
    vec4 still = texture2D(tex, uv);
    vec4 k = texture2D(paintMask, uv);
    vec2 p = uv * paintSize;
    if (k.g > 0.04) {
        // two copies of the water carried downstream (down the picture), fading into each other before they stretch
        float t = paintTime * 0.42 + 0.35 * paintNoise(p * 0.7), a = fract(t), b = fract(t + 0.5);
        vec2 wob = vec2(paintNoise(p * 1.7 + vec2(0.0, -paintTime * 1.1)) - 0.5, 0.6 * (paintNoise(p * 2.3 + vec2(5.0, -paintTime * 1.5)) - 0.5)) * 0.34;
        vec2 flow = vec2(0.1, 0.75) * k.g;
        vec3 A = textureGrad(tex, uv - (flow * (a - 0.5) + wob * k.g) / paintSize, dx, dy).rgb, B = textureGrad(tex, uv - (flow * (b - 0.5) + wob * k.g) / paintSize, dx, dy).rgb;
        still.rgb = mix(still.rgb, mix(A, B, abs(1.0 - 2.0 * a)), smoothstep(0.1, 0.6, k.g));
    } else if (k.b > 0.05) {
        float gust = 0.5 + 0.5 * sin(paintTime * 0.6 - p.x * 0.18);
        vec2 sway = vec2(sin(paintTime * 1.9 + p.x * 1.3 + p.y * 0.8), 0.5 * cos(paintTime * 1.5 + p.x * 0.9)) * 0.035 * gust;
        still.rgb = mix(still.rgb, textureGrad(tex, uv + sway / paintSize, dx, dy).rgb, k.b);
    }
    return still;
}
`,
            shaderExtender: (shader: any) => {
                shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', '#ifdef USE_MAP\n    diffuseColor *= paintSample(map, vMapUv);\n#endif\n')
            },
            computeCacheKey: 'painted',
            isCompatible: (x: any) => !!x.isMeshBasicMaterial,
        }])
        return m
    }

    /** The truck's soft shadow on the log. */
    private _blob() {
        const c = document.createElement('canvas')
        c.width = 128; c.height = 64
        const g = c.getContext('2d')!, r = g.createRadialGradient(64, 32, 2, 64, 32, 62)
        r.addColorStop(0, 'rgba(0,0,0,0.85)'); r.addColorStop(0.55, 'rgba(0,0,0,0.55)'); r.addColorStop(1, 'rgba(0,0,0,0)')
        g.setTransform(1, 0, 0, 0.5, 0, 16)
        g.fillStyle = r; g.fillRect(0, -32, 128, 128)
        const m = new UnlitMaterial({map: new CanvasTexture(c), color: new Color('#050403'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8} as any)
        m.userData.renderToGBuffer = false
        const mesh = new Mesh(new PlaneGeometry(4.6, 2.4).rotateX(-Math.PI / 2), m)
        mesh.name = 'Truck shadow'
        mesh.castShadow = false
        mesh.userData.__keepShadowDef = true
        this.viewer.scene.addObject(mesh as any)
        return mesh
    }

    /** The shadow under the truck, fainter as it leaves the ground. */
    shade(p: {x: number, y: number}) {
        const s = this._shadow
        if (!s) return
        const at = (x: number) => this.profile.deck?.(x) ?? this.profile.height(x), y = at(p.x), h = Math.max(0, p.y - y - 0.8)
        s.position.set(p.x, y + 0.05, 0)
        s.rotation.z = Math.atan((at(p.x + 0.9) - at(p.x - 0.9)) / 1.8)
        ;(s.material as any).opacity = Math.max(0, 1 - h * 0.5)
        s.visible = h < 2
    }

    // ---- what the game asks of a stage's ground
    groundAt(x: number, _z = 0) { return this.profile.height(x) }
    wetAt() { return -99 }
    puddleAt() { return false }
    async ensure() { /* all of it is there */ }
    update() { /* nothing streams */ }
    cull() { /* nothing to cull */ }
    flow(_x: number, time: number) { this._time.value = time }
    stats() { return {chunks: 0, draws: this._meshes.length, tris: this._meshes.reduce((a, m) => a + m.geometry.index!.count / 3, 0)} }
    weights() { return [] as string[] }

    dispose() {
        for (const m of this._meshes) { m.removeFromParent(); m.geometry.dispose(); (m.material as any).map?.dispose(); (m.material as any).dispose() }
        if (this._shadow) {
            this._shadow.removeFromParent()
            this._shadow.geometry.dispose()
            ;(this._shadow.material as any).map?.dispose()
            ;(this._shadow.material as any).dispose()
            // the next stage may have set its own sky by now
            if (this.viewer.scene.background === this._shade) this.viewer.scene.background = this._sky
        }
        this._meshes = []
    }
}
