import {BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CylinderGeometry, ExtrudeGeometry, Mesh, Object3D, PhysicalMaterial, PlaneGeometry, PointLight2, Shape, SphereGeometry, SRGBColorSpace, ThreeViewer, TorusGeometry, Vector3} from 'threepipe'
import {Batch} from '../vehicle/geo.js'
import {Noise2, smoothstep} from '../kit/noise.js'
import {phMaterial} from '../kit/phTexture.js'
import {rng} from '../track/procedural.js'
import {bark, bonnets, limb} from './models.js'

const n = new Noise2(71)
type V3 = [number, number, number]

const mats = new Map<string, Promise<PhysicalMaterial>>()
const wood = (viewer: ThreeViewer, tint: V3, normal = 1) => {
    const key = tint.join() + normal
    if (!mats.has(key)) mats.set(key, phMaterial(viewer, 'bark_brown_02', {tint, normal, name: 'Wood ' + key}))
    return mats.get(key)!
}
const plain = (color: string, roughness: number, o: any = {}) => new PhysicalMaterial({color, roughness, ...o})

/** A weathered board: its edges uneven, its face slightly cupped. */
function board(w: number, h: number, d: number, seed: number) {
    const g = new BoxGeometry(w, h, d, Math.max(2, Math.round(w / 0.05)), Math.max(2, Math.round(h / 0.05)), 2)
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i)
        p.setXYZ(i, x + 0.02 * n.noise(y * 7 + seed, 1) * Math.sign(x), y + 0.018 * n.fbm(x * 5 + seed, 2, 2) * Math.sign(y), p.getZ(i) + 0.01 * n.noise(x * 4, y * 9 + seed))
    }
    g.computeVertexNormals()
    return g
}

/** Painted wood: worn through at the edges and along the grain. */
function paintTexture(draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, w = 512, h = 256, wear = 0.5) {
    const c = document.createElement('canvas')
    c.width = w; c.height = h
    const g = c.getContext('2d')!
    draw(g, w, h)
    const img = g.getImageData(0, 0, w, h), d = img.data
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 4
        const grain = 0.5 + 0.5 * n.fbm(x * 0.008, y * 0.16, 3), patch = 0.5 + 0.5 * n.fbm(x * 0.02, y * 0.03 + 5, 4), edge = Math.min(x, y, w - x, h - y) / 26
        const worn = smoothstep(0.62, 0.8, grain * 0.6 + patch * 0.5 + 0.22 * wear + 0.16 * Math.max(0, 1 - edge))
        const k = 0.72 + 0.35 * grain
        const wd = [104 * k, 84 * k, 62 * k]
        for (let i = 0; i < 3; i++) d[o + i] = d[o + i] * (0.82 + 0.2 * patch) * (1 - worn) + wd[i] * worn
    }
    g.putImageData(img, 0, 0)
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    t.anisotropy = 8
    return t
}

const stick = (pts: V3[], r: number, seed: number) => limb(pts.map(p => new Vector3(...p)), t => r * (1.1 - 0.35 * t), 20, 9, 0.18, seed, 0.8)

/** The arrow sign: a cream board with a red arrow, tied to a stick with twine. */
async function sign(viewer: ThreeViewer) {
    const b = new Batch(), w = await wood(viewer, [0.75, 0.66, 0.55], 1.4)
    b.add(stick([[0, -0.4, 0], [0.03, 0.6, 0.02], [-0.04, 1.4, 0], [0.03, 2.15, 0.01]], 0.085, 3), w)
    const s = new Shape()
    ;([[-0.78, -0.23], [0.5, -0.27], [0.52, -0.42], [0.95, 0.02], [0.5, 0.44], [0.48, 0.27], [-0.8, 0.25], [-0.72, 0.05]] as [number, number][]).forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y))
    const g = new ExtrudeGeometry(s, {depth: 0.06, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2}), p = g.attributes.position, uv = g.attributes.uv
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + 0.95) / 1.95, (p.getY(i) + 0.5) / 1)
    const face = plain('#ffffff', 0.78, {map: paintTexture((c, W, H) => {
        c.fillStyle = '#e6dcc4'; c.fillRect(0, 0, W, H)
        c.fillStyle = '#a3281a'
        c.beginPath(); c.moveTo(W * 0.14, H * 0.43); c.lineTo(W * 0.64, H * 0.42); c.lineTo(W * 0.63, H * 0.28); c.lineTo(W * 0.88, H * 0.5); c.lineTo(W * 0.64, H * 0.72); c.lineTo(W * 0.64, H * 0.59); c.lineTo(W * 0.13, H * 0.58); c.fill()
    })})
    face.name = 'Sign'
    b.add(g, face, [0.12, 1.6, 0.06], [0, 0, 0.05])
    const twine = plain('#b59a6a', 0.95)
    for (let i = 0; i < 5; i++) b.add(new TorusGeometry(0.1, 0.012, 6, 18), twine, [0, 1.47 + i * 0.03, 0.02], [Math.PI / 2 + 0.25 * (i % 2 ? 1 : -1), 0, 0], [1, 1.5, 1])
    for (let i = 0; i < 4; i++) b.add(new TorusGeometry(0.105, 0.011, 6, 18), twine, [0, 0.72 + i * 0.03, 0.02], [Math.PI / 2, 0.1, 0])
    b.add(stick([[-0.32, -0.3, 0.1], [-0.2, 0.3, 0.07], [0.02, 0.82, 0.05]], 0.05, 8), w)
    return b.build('Sign') as any as Object3D
}

/** A cloth flag on a stick; update(t) moves it in the wind. */
function flagCloth(w: number, h: number, m: PhysicalMaterial, tail: boolean) {
    const g = new PlaneGeometry(w, h, 22, 10), p = g.attributes.position, rest = (p.array as Float32Array).slice()
    const mesh = new Mesh(g, m)
    mesh.castShadow = mesh.receiveShadow = true
    mesh.userData.wind = (t: number) => {
        for (let i = 0; i < p.count; i++) {
            const u = rest[i * 3] / w + 0.5, v = rest[i * 3 + 1] / h
            const a = u * 5.2 - t * 5.5, droop = 0.16 * u * u * h
            // a pennant narrows to its tail, its free edge frayed
            const y = tail ? v * h * (1 - 0.72 * u) + 0.1 * u : v * h
            p.setXYZ(i, rest[i * 3] * (1 - 0.06 * u) - 0.02 * Math.sin(a) * u, y - droop + 0.03 * Math.sin(a + v * 2) * u, (0.14 * Math.sin(a) + 0.05 * Math.sin(a * 2.3 + v * 3 + 1)) * u * (0.6 + 0.4 * w))
        }
        p.needsUpdate = true
        g.computeVertexNormals()
    }
    mesh.userData.wind(0)
    return mesh
}

async function flag(viewer: ThreeViewer, checkers: boolean) {
    const b = new Batch(), w = await wood(viewer, [0.7, 0.58, 0.45], 1.3), H = checkers ? 2.5 : 2.7
    b.add(stick([[0, -0.5, 0], [0.03, H * 0.4, 0.02], [-0.03, H * 0.75, 0], [0.02, H, 0]], 0.06, checkers ? 21 : 14), w)
    const o = b.build(checkers ? 'Checkered flag' : 'Flag') as any as Object3D
    const m = plain(checkers ? '#ffffff' : '#ab2416', 0.9, {side: 2})
    m.name = checkers ? 'Checkered cloth' : 'Red cloth'
    if (checkers) m.map = paintTexture((c, W, hh) => { for (let y = 0; y < 5; y++) for (let x = 0; x < 7; x++) { c.fillStyle = (x + y) % 2 ? '#1c1a19' : '#ddd3bd'; c.fillRect(x * W / 7, y * hh / 5, W / 7 + 1, hh / 5 + 1) } }, 448, 320, -1.2)
    const cloth = flagCloth(checkers ? 1.05 : 1.15, checkers ? 0.75 : 0.8, m, !checkers)
    cloth.position.set(checkers ? 0.55 : 0.6, H - 0.45, 0)
    o.add(cloth)
    return o
}

/** A round-topped plank door in a frame, with iron straps; 1 m wide, 1.75 m high, its foot at the origin, facing +z. */
async function door(viewer: ThreeViewer, b: Batch) {
    const frameWood = await wood(viewer, [0.95, 0.72, 0.5], 1.1), iron = plain('#26221f', 0.55, {metalness: 0.7})
    const red = plain('#ffffff', 0.62, {map: paintTexture((c, W, H) => { c.fillStyle = '#8e1f15'; c.fillRect(0, 0, W, H) }, 256, 512, 0.1)})
    red.name = 'Door paint'
    const top = (x: number) => 1.15 + Math.sqrt(Math.max(0, 0.25 - x * x)) * 1.1
    for (let i = 0; i < 6; i++) {
        const x = -0.42 + i * 0.168, s = new Shape(), hw = 0.079
        s.moveTo(x - hw, 0); s.lineTo(x + hw, 0); s.lineTo(x + hw, top(Math.min(0.49, Math.abs(x + hw)))); s.lineTo(x, top(Math.abs(x))); s.lineTo(x - hw, top(Math.min(0.49, Math.abs(x - hw))))
        const g = new ExtrudeGeometry(s, {depth: 0.05, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.01, bevelSegments: 2, curveSegments: 4}), p = g.attributes.position, uv = g.attributes.uv
        for (let k = 0; k < p.count; k++) uv.setXY(k, 0.5 + p.getX(k), p.getY(k) / 1.75)
        b.add(g, red, [0, 0, 0.012 * (i % 2)])
    }
    for (const y of [0.35, 1.2]) {
        b.add(new BoxGeometry(0.62, 0.07, 0.03), iron, [-0.16, y, 0.085])
        b.add(new SphereGeometry(0.055, 12, 8), iron, [0.16, y, 0.085], [0, 0, 0], [1, 1, 0.4])
        for (const x of [-0.4, -0.2, 0]) b.add(new SphereGeometry(0.018, 8, 6), iron, [x, y, 0.105])
    }
    b.add(new TorusGeometry(0.055, 0.014, 8, 20), plain('#b08a3c', 0.35, {metalness: 0.9}), [0.33, 0.78, 0.1])
    // the frame: two posts and an arch of short pieces
    for (const s of [-1, 1]) b.add(board(0.17, 1.2, 0.24, 3 + s), frameWood, [s * 0.6, 0.58, 0.03])
    for (let i = 0; i < 9; i++) { const a = Math.PI * (i + 0.5) / 9; b.add(board(0.235, 0.17, 0.24, 10 + i), frameWood, [0.6 * Math.cos(a), 1.15 + 0.66 * Math.sin(a), 0.03], [0, 0, a + Math.PI / 2]) }
}

const glow = plain('#2a1606', 0.3, {emissive: '#ff9a3c', emissiveIntensity: 5})
glow.name = 'Lit window'

/** The round-topped window beside it: panes lit from inside, in a wooden frame. */
async function windowLit(viewer: ThreeViewer, b: Batch, at: V3, k: number) {
    const w = await wood(viewer, [0.95, 0.72, 0.5], 1.1), [x, y, z] = at
    const s = new Shape()
    s.moveTo(-0.36, 0); s.lineTo(0.36, 0); s.lineTo(0.36, 0.55); s.absarc(0, 0.55, 0.36, 0, Math.PI, false)
    const g = new ExtrudeGeometry(s, {depth: 0.02, bevelEnabled: false, curveSegments: 20})
    b.add(g, glow, [x, y, z], [0, 0, 0], k)
    for (const sx of [-1, 1]) b.add(board(0.1, 0.6, 0.16, 31 + sx), w, [x + sx * 0.4 * k, y + 0.28 * k, z + 0.03], [0, 0, 0], k)
    for (let i = 0; i < 7; i++) { const a = Math.PI * (i + 0.5) / 7; b.add(board(0.2, 0.1, 0.16, 40 + i), w, [x + 0.4 * k * Math.cos(a), y + (0.55 + 0.4 * Math.sin(a)) * k, z + 0.03], [0, 0, a + Math.PI / 2], k) }
    b.add(board(1, 0.1, 0.26, 50), w, [x, y - 0.05 * k, z + 0.06], [0, 0, 0], k)
    b.add(board(0.05, 0.92, 0.05, 51), w, [x, y + 0.45 * k, z + 0.05], [0, 0, 0], k)
    for (const yy of [0.3, 0.58]) b.add(board(0.74, 0.045, 0.05, 52 + yy), w, [x, y + yy * k, z + 0.05], [0, 0, 0], k)
}

/**
 * An old tree's foot: a wide trunk on roots that reach over the ground, built on the ground it stands on. `r`: its radius
 * at breast height; groundAt in the tree's own space.
 */
export async function oldTree(viewer: ThreeViewer, r: number, seed: number, groundAt: (x: number, z: number) => number, flat?: {a: number, w: number}) {
    const m = (await bark(viewer, 'pine_bark', [0.56, 0.5, 0.42], 2)).clone() as PhysicalMaterial
    mossy(m, await moss(viewer), 0.62)
    const o = new Object3D(), sides = 96, rows = 70, H = 34, pos: number[] = [], uv: number[] = [], index: number[] = []
    const rand = rng(seed * 31 + 7), lobes = Array.from({length: 9}, (_, i) => ({a: (i + 0.35 * (rand() - 0.5)) / 9 * Math.PI * 2, k: 0.55 + 0.6 * rand(), w: 0.2 + 0.1 * rand()}))
    for (let i = 0; i <= rows; i++) {
        const t = i / rows, y = -1.5 + H * t * t
        for (let j = 0; j <= sides; j++) {
            const a = (j % sides) / sides * Math.PI * 2 - Math.PI, up = Math.max(0, y)
            let f = 0, base = 0.16
            for (const l of lobes) { const d = Math.atan2(Math.sin(a - l.a), Math.cos(a - l.a)) / l.w; f += l.k * Math.exp(-d * d * (1 + up * 0.12)) }
            // a clear face for the door
            if (flat) { const d = Math.atan2(Math.sin(a - flat.a), Math.cos(a - flat.a)) / flat.w; const k = Math.exp(-(d ** 4)); f *= 1 - 0.99 * k; base *= 1 - k }
            const flare = Math.exp(-up / (r * 0.55)), furrow = n.ridged(Math.cos(a) * r * 1.1 + seed, Math.sin(a) * r * 1.1 + y * 0.09, 3)
            const rr = r * (1 - 0.3 * t) * (1 + flare * (base + 0.85 * f) + 0.05 * n.fbm(Math.cos(a) * 2 + seed, Math.sin(a) * 2 + y * 0.16, 3)) + 0.11 * furrow * (1 + flare)
            pos.push(Math.cos(a) * rr, y, Math.sin(a) * rr)
            uv.push(j / sides * Math.round(r * 2 * Math.PI / 2.6), y / 2.6)
            if (i < rows && j < sides) { const q = i * (sides + 1) + j; index.push(q, q + sides + 1, q + 1, q + 1, q + sides + 1, q + sides + 2) }
        }
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
    g.setIndex(index)
    g.computeVertexNormals()
    o.add(new Mesh(g, m))
    // the roots run on from the flares, over the ground and into it
    for (const [i, l] of lobes.entries()) {
        if (flat && Math.abs(Math.atan2(Math.sin(l.a - flat.a), Math.cos(l.a - flat.a))) < flat.w * 0.8) continue
        const pts: Vector3[] = [], L = r * (1.5 + 1.1 * rand())
        let a = l.a, x = Math.cos(a) * r * 1.15, z = Math.sin(a) * r * 1.15
        for (let k = 0; k <= 9; k++) {
            const t = k / 9, gy = groundAt(x, z)
            pts.push(new Vector3(x, Math.max(gy, gy + (1 - t) ** 3 * r * 0.55) + 0.14 * n.noise(k * 1.7, i) - 0.5 * t ** 4, z))
            a += 0.34 * n.noise(k * 0.8, i * 3.1 + seed)
            x += Math.cos(a) * L / 9; z += Math.sin(a) * L / 9
        }
        const r0 = r * 0.17 * (0.8 + l.k * 0.5)
        o.add(new Mesh(limb(pts, t => r0 * (1 - 0.82 * t), 46, 16, 0.3, seed + i, 1.9), m))
    }
    o.traverse((c: any) => { if (c.isMesh) c.castShadow = c.receiveShadow = true })
    return o
}

/** The old tree of the finish: its clear face, for the door, is at the origin. */
export async function homeTree(viewer: ThreeViewer, groundAt: (x: number, z: number) => number) {
    const R = 4.4, tree = await oldTree(viewer, R, 5, (x, z) => groundAt(x, z - R - 0.15), {a: Math.PI / 2, w: 0.62})
    tree.position.set(0, 0, -R - 0.15)
    return tree
}

/** The finish: the door in the old tree, its step, lantern-lit window and lights. */
async function home(viewer: ThreeViewer, groundAt: (x: number, z: number) => number) {
    const o = new Object3D()
    o.add(await homeTree(viewer, groundAt))
    const b = new Batch()
    await door(viewer, b)
    await windowLit(viewer, b, [1.35, 0.95, -0.12], 1)
    o.add(b.build('Door') as any)
    // a flat stone for a step
    const slab = new CylinderGeometry(1, 1.06, 0.2, 48, 3), p = slab.attributes.position
    for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.1 * n.fbm(Math.cos(a) * 2, Math.sin(a) * 2, 3); p.setXYZ(i, p.getX(i) * k * 1.05, p.getY(i) + 0.02 * n.fbm(p.getX(i) * 4, p.getZ(i) * 4, 3), p.getZ(i) * k * 0.62) }
    slab.computeVertexNormals()
    const sm = await phMaterial(viewer, 'rock_face', {tint: [0.7, 0.68, 0.62], name: 'Step stone'}).catch(() => plain('#77736a', 0.9))
    const step = new Mesh(slab, sm)
    step.position.set(0, -0.03, 0.62)
    o.add(step)
    // the window's light on the bark, the step and the truck (Trail takes it out of the model: a light that comes and
    // goes with what is in view would make every material compile again)
    const l = new PointLight2('#ff9440', 20, 9, 1.6)
    l.castShadow = false
    l.position.set(0.95, 1.5, 0.95)
    l.userData.always = true
    o.add(l)
    o.traverse((c: any) => { if (c.isMesh) c.castShadow = c.receiveShadow = true })
    return o
}

/** Builds the model of a place along a track. groundAt: height over the place's own origin, in its space. */
export async function buildPlace(viewer: ThreeViewer, what: string, groundAt: (x: number, z: number) => number): Promise<Object3D | undefined> {
    switch (what) {
    case 'sign': return sign(viewer)
    case 'flag': return flag(viewer, false)
    case 'checkers': return flag(viewer, true)
    case 'bonnets': return bonnets()
    case 'oak': return oldTree(viewer, 2.6, 9, groundAt)
    case 'home': return home(viewer, groundAt)
    default: return undefined
    }
}

const mossMat = {p: undefined as Promise<any> | undefined}
/** Moss as a texture, for the tops of bark and stone. */
export const moss = (viewer: ThreeViewer) => mossMat.p ??= import('../kit/phTexture.js').then(m => m.phTexture(viewer, 'forrest_ground_01', 'diff'))

/** Moss on what faces up, in patches; `amount` 0..1. World space, so it does not turn with the model. */
export function mossy(m: PhysicalMaterial, map: any, amount = 0.5) {
    m.registerMaterialExtensions([{
        extraUniforms: {mossMap: {value: map}, mossAmount: {value: amount}} as any,
        parsVertexSnippet: 'varying vec3 vMossPos;\nvarying vec3 vMossN;\n',
        parsFragmentSnippet: /* glsl */`uniform sampler2D mossMap;
uniform float mossAmount;
varying vec3 vMossPos;
varying vec3 vMossN;
float mossW;
float mossHash(vec3 p) { return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.55); }
float mossNoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(mossHash(i), mossHash(i + vec3(1,0,0)), f.x), mix(mossHash(i + vec3(0,1,0)), mossHash(i + vec3(1,1,0)), f.x), f.y),
        mix(mix(mossHash(i + vec3(0,0,1)), mossHash(i + vec3(1,0,1)), f.x), mix(mossHash(i + vec3(0,1,1)), mossHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
`,
        shaderExtender: (s: any) => {
            s.vertexShader = s.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>
    vMossPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
    vMossN = normalize(mat3(modelMatrix) * objectNormal);
`)
            s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    {
        float big = 0.62 * mossNoise(vMossPos * 0.8) + 0.38 * mossNoise(vMossPos * 3.1);
        mossW = smoothstep(0.42, 0.62, big * 0.75 + 0.34 * vMossN.y - 0.32 + 0.42 * mossAmount);
        vec3 a = texture2D(mossMap, vMossPos.xz * 0.45 + vMossPos.y * 0.3).rgb;
        vec3 green = a * vec3(0.5, 0.62, 0.2) * (0.7 + 0.7 * mossNoise(vMossPos * 14.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, green, mossW * 0.94);
    }
`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n    roughnessFactor = mix(roughnessFactor, 0.95, mossW);\n')
        },
        computeCacheKey: 'mossy',
        isCompatible: (x: any) => !!x.isPhysicalMaterial,
    }])
    return m
}
