import {BufferAttribute, BufferGeometry, Mesh, PhysicalMaterial, ThreeViewer} from 'threepipe'
import {phTexture} from '../kit/phTexture.js'
import {Noise2, smoothstep} from '../kit/noise.js'
import {TrackProfile, waterLevel, WaterSpec} from '../track/profile.js'

/** Ground height at (x, z) without the water's own changes to it. */
type Ground = (x: number, z: number) => number

const Z0 = -44, Z1 = 27, DZ = 0.5, ROWS = Math.round((Z1 - Z0) / DZ) + 1

interface Body {spec: WaterSpec, mesh?: Mesh, /** Surface height per row of z (a stream). */ rows?: Float32Array, /** The channel's middle per row. */ mid?: Float32Array}

/**
 * The water of a track: streams that run across it toward the camera, and puddles on it. A stream finds its own level:
 * in each row of its channel the water stands `depth` over the lowest ground, and never rises downstream, so a step in
 * the bed is a small fall. The surface is an opaque mesh that shows its bed refracted and absorbed by the depth, ripples
 * carried by the flow, and foam where it falls or meets a stone; opaque, so it is in the G-buffer and reflects (SSR).
 */
export class Waters {
    private readonly _list: Body[]
    private readonly _n = new Noise2(5)
    private static _time = {value: 0}
    private _mat?: PhysicalMaterial

    constructor(readonly viewer: ThreeViewer, readonly profile: TrackProfile) {
        this._list = (profile.water ?? []).map(spec => ({spec}))
    }

    get any() { return this._list.length > 0 }

    /** How far inside a stream's valley (x, z) is, 0..1: `by` metres of margin around the channel. x is the warped x (the profile's). */
    valley(x: number, by: number) {
        let v = 0
        for (const {spec: w} of this._list) if (w.kind === 'stream') v = Math.max(v, smoothstep(w.x0 - by, w.x0, x) * (1 - smoothstep(w.x1, w.x1 + by, x)))
        return v
    }

    /** Ground under and around a puddle: a shallow bowl with a rim that holds the water. */
    bowl(x: number, z: number, y: number) {
        for (const {spec: w} of this._list) {
            if (w.kind !== 'puddle' || x < w.x0 - 3 || x > w.x1 + 3) continue
            const e = this._ellipse(w, x, z), L = waterLevel(this.profile, w)
            if (e > 1.7) continue
            const rim = L + 0.05 + 0.25 * (e - 1), inside = L - w.depth * (1 - e * e)
            // the road keeps its own height where the wheels run
            const road = 1 - smoothstep(1.5, 2.3, Math.abs(z))
            const want = e < 1 ? inside : Math.max(y, rim)
            y += (want - y) * (1 - road) * (1 - smoothstep(1.35, 1.7, e))
        }
        return y
    }

    private _ellipse(w: WaterSpec, x: number, z: number) {
        const hx = (w.x1 - w.x0) / 2, wob = 1 + 0.22 * this._n.fbm(x * 0.5, z * 0.5, 2)
        return Math.hypot((x - w.x0 - hx) / hx, (z + 0.2) / (w.wide ?? 2)) * wob
    }

    /** Finds the streams' levels (once, with the finished ground). toWorld: the x where the channel's profile x lies at z. */
    private _solve(b: Body, ground: Ground, toWorld: (px: number, z: number) => number) {
        if (b.rows) return
        const w = b.spec, rows = b.rows = new Float32Array(ROWS), mid = b.mid = new Float32Array(ROWS)
        let L = Infinity
        for (let i = 0; i < ROWS; i++) {
            const z = Z0 + i * DZ
            let low = Infinity
            for (let px = w.x0; px <= w.x1; px += 0.5) {
                const x = toWorld(px, z), y = ground(x, z)
                if (y < low) { low = y; mid[i] = x }
            }
            L = Math.min(L, low + w.depth)
            rows[i] = L
        }
        // soften the steps a little: a fall is a slope of water, not a wall
        const c = rows.slice()
        for (let i = 2; i < ROWS - 2; i++) rows[i] = (c[i - 2] + 2 * c[i - 1] + 3 * c[i] + 2 * c[i + 1] + c[i + 2]) / 9
    }

    /** Depth of water at (x, z): positive under it, negative beside it (height over the water), -99 far from any. */
    depth(x: number, px: number, z: number, y: number, ground: Ground, toWorld: (px: number, z: number) => number) {
        let d = -99
        for (const b of this._list) {
            const w = b.spec
            if (px < w.x0 - 3 || px > w.x1 + 3) continue
            if (w.kind === 'puddle') {
                const e = this._ellipse(w, x, z)
                d = Math.max(d, e < 1.02 ? waterLevel(this.profile, w) - y : -0.3 * (e - 1) - 0.01)
                continue
            }
            this._solve(b, ground, toWorld)
            d = Math.max(d, this._level(b, z) - y)
        }
        return d
    }

    private _level(b: Body, z: number) {
        const f = Math.min(ROWS - 1.001, Math.max(0, (z - Z0) / DZ)), i = Math.floor(f)
        return b.rows![i] + (b.rows![i + 1] - b.rows![i]) * (f - i)
    }

    private _make?: (b: Body) => Mesh

    /** All surfaces now, not when they come near. */
    buildAll() { for (const b of this._list) b.mesh ??= this._make?.(b) }

    /** Makes the surfaces near x and hides the far ones. */
    update(x: number, time: number, ground: Ground, toWorld: (px: number, z: number) => number) {
        this._make ??= b => this._build(b, ground, toWorld)
        Waters._time.value = time
        for (const b of this._list) {
            const near = b.spec.x1 > x - 60 && b.spec.x0 < x + 90
            if (near && !b.mesh) b.mesh = this._build(b, ground, toWorld)
            if (b.mesh) b.mesh.visible = near
        }
    }

    private _build(b: Body, ground: Ground, toWorld: (px: number, z: number) => number) {
        const w = b.spec, stream = w.kind === 'stream'
        if (stream) this._solve(b, ground, toWorld)
        const z0 = stream ? Z0 : -(w.wide ?? 2) - 1, z1 = stream ? Z1 : (w.wide ?? 2) + 1
        const x0 = w.x0 - 1, x1 = w.x1 + 1, dx = stream ? 0.35 : 0.25, dz = stream ? 0.3 : 0.25
        const nx = Math.ceil((x1 - x0) / dx) + 1, nz = Math.ceil((z1 - z0) / dz) + 1
        const pos = new Float32Array(nx * nz * 3), nor = new Float32Array(nx * nz * 3), data = new Float32Array(nx * nz * 3), index: number[] = []
        for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
            const k = j * nx + i, z = z0 + (z1 - z0) * j / (nz - 1), px = x0 + (x1 - x0) * i / (nx - 1), x = stream ? toWorld(px, z) : px
            const y = stream ? this._level(b, z) : waterLevel(this.profile, w)
            const s = stream ? (this._level(b, z + 0.4) - this._level(b, z - 0.4)) / 0.8 : 0
            pos.set([x, y, z], k * 3)
            const l = Math.hypot(s, 1)
            nor.set([0, 1 / l, -s / l], k * 3)
            let depth = y - ground(x, z)
            if (!stream && this._ellipse(w, x, z) > 1.15) depth = -1
            // depth, speed (steeper water runs faster), how much it falls
            data.set([depth, stream ? 0.9 + 3 * Math.min(1, -s * 1.3) : 0, smoothstep(0.18, 0.7, -s)], k * 3)
        }
        for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
            const a = j * nx + i, c = a + nx
            // only where there is water
            if (Math.max(data[a * 3], data[a * 3 + 3], data[c * 3], data[c * 3 + 3]) < -0.15) continue
            index.push(a, c, a + 1, a + 1, c, c + 1)
        }
        const g = new BufferGeometry()
        g.setAttribute('position', new BufferAttribute(pos, 3))
        g.setAttribute('normal', new BufferAttribute(nor, 3))
        g.setAttribute('water', new BufferAttribute(data, 3))
        g.setIndex(index)
        g.computeBoundingSphere()
        const m = new Mesh(g, this._material())
        m.name = stream ? 'Stream' : 'Puddle'
        m.castShadow = false
        m.userData.__keepShadowDef = true // threepipe sets castShadow on add otherwise
        m.receiveShadow = true
        this.viewer.scene.addObject(m as any)
        return m
    }

    private _material() {
        if (this._mat) return this._mat
        const m = this._mat = new PhysicalMaterial({color: '#ffffff', roughness: 0.05, metalness: 0})
        m.name = 'Water'
        m.fog = !!(this.viewer.scene as any).fog
        const bed = {value: null as any}
        phTexture(this.viewer, 'ganges_river_pebbles', 'diff').then(t => { bed.value = t ?? null; m.setDirty?.() })
        m.registerMaterialExtensions([{
            extraUniforms: {waterTime: Waters._time, waterBed: bed} as any,
            parsVertexSnippet: 'attribute vec3 water;\nvarying vec3 vWater;\nvarying vec3 vWaterPos;\n',
            parsFragmentSnippet: WATER_HEAD,
            shaderExtender: (s: any) => {
                s.vertexShader = s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n    vWater = water;\n    vWaterPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\n')
                s.fragmentShader = s.fragmentShader
                    .replace('#include <map_fragment>', WATER_COLOR)
                    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n    roughnessFactor = mix(roughnessFactor, 0.7, waterFoam);\n')
                    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n    normal = normalize(normal + (viewMatrix * vec4(-waterSlope.x, 0.0, -waterSlope.y, 0.0)).xyz);\n')
            },
            computeCacheKey: 'peaks-water',
            isCompatible: (x: any) => !!x.isPhysicalMaterial || !!x.isGBufferMaterial,
        }])
        return m
    }

    dispose() {
        for (const b of this._list) { b.mesh?.removeFromParent(); b.mesh?.geometry.dispose(); b.mesh = undefined }
    }
}

const WATER_HEAD = /* glsl */`
uniform float waterTime;
uniform sampler2D waterBed;
varying vec3 vWater;
varying vec3 vWaterPos;
vec2 waterSlope;
float waterFoam;
vec2 wHash(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return -1.0 + 2.0 * fract(sin(p) * 43758.5453); }
// gradient noise with its derivatives (Inigo Quilez, "Gradient noise derivatives", MIT)
vec3 wNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
    vec2 ga = wHash(i), gb = wHash(i + vec2(1, 0)), gc = wHash(i + vec2(0, 1)), gd = wHash(i + vec2(1, 1));
    float va = dot(ga, f), vb = dot(gb, f - vec2(1, 0)), vc = dot(gc, f - vec2(0, 1)), vd = dot(gd, f - vec2(1, 1));
    return vec3(va + u.x * (vb - va) + u.y * (vc - va) + u.x * u.y * (va - vb - vc + vd),
        ga + u.x * (gb - ga) + u.y * (gc - ga) + u.x * u.y * (ga - gb - gc + gd) + du * (u.yx * (va - vb - vc + vd) + vec2(vb, vc) - va));
}
// ripples drawn out along the flow (+z)
vec3 wRipples(vec2 p, float fast) {
    vec2 q = p * vec2(1.0, mix(0.8, 0.42, fast));
    vec3 a = wNoise(q * 1.3), b = wNoise(q * 2.9 + 11.0 + 0.4 * a.yz), c = wNoise(q * 6.7 + 3.0);
    return 0.5 * a + 0.34 * b + vec3(0.18, 0.22, 0.22) * c;
}
void waterSurface() {
    float speed = vWater.y, fast = clamp((speed - 0.9) / 2.0, 0.0, 1.0), depth = max(vWater.x, 0.0);
    vec2 flow = vec2(0.12 * sin(vWaterPos.z * 0.7), 1.0) * speed;
    // two copies of the ripples carried by the flow, fading into each other before they stretch (Vlachos, "Water flow in Portal 2")
    float t = waterTime * 0.55, p0 = fract(t), p1 = fract(t + 0.5);
    vec3 r0 = wRipples(vWaterPos.xz - flow * (p0 - 0.5) / 0.55, fast), r1 = wRipples(vWaterPos.xz - flow * (p1 - 0.5) / 0.55 + 17.3, fast);
    vec3 r = mix(r0, r1, abs(1.0 - 2.0 * p0));
    // still water: rings of a light breeze only
    float calm = speed < 0.1 ? 0.05 : mix(0.2, 0.55, fast) * smoothstep(0.0, 0.25, depth);
    waterSlope = r.yz * calm;
    // foam: on the falls in streaks, along the shore and round the stones in a thin broken line
    float shore = (1.0 - smoothstep(0.0, 0.10, depth)) * step(0.1, speed);
    float fall = vWater.z;
    waterFoam = clamp(smoothstep(0.12, 0.5, r.x + 0.75 * fall) * fall * 1.3 + smoothstep(0.08, 0.34, r.x + 0.2) * shore * 0.55
        + smoothstep(0.30, 0.42, r.x) * 0.5 * clamp(speed - 0.5, 0.0, 1.0), 0.0, 1.0);
}
`

const WATER_COLOR = /* glsl */`
    {
        waterSurface();
        float depth = max(vWater.x, 0.0);
        // the bed through the surface: refracted, wet, and darker and greener with depth
        vec3 view = normalize(cameraPosition - vWaterPos);
        vec2 off = (-view.xz / max(view.y, 0.3) * 0.55 - waterSlope * 1.5) * depth;
        vec3 bed = texture2D(waterBed, (vWaterPos.xz + off) * 0.3).rgb;
        bed = bed * bed * 0.75 + bed * 0.06;
        vec3 deep = vec3(0.016, 0.017, 0.009);
        vec3 c = mix(deep, bed * vec3(0.9, 0.8, 0.62), exp(-depth * vec3(1.9, 1.7, 2.4) * 1.5));
        diffuseColor.rgb = mix(c, vec3(0.62, 0.64, 0.6), waterFoam);
    }
`
