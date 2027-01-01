import {
    BufferAttribute,
    BufferGeometry,
    CanvasTexture,
    Color,
    DirectionalLight,
    DoubleSide,
    Group,
    InstancedBufferGeometry,
    Mesh,
    MeshBasicMaterial,
    MeshDepthMaterial,
    MeshPhysicalMaterial,
    MeshPhysicalMaterialParameters,
    NeutralToneMapping,
    PCFShadowMap,
    PerspectiveCamera,
    PlaneGeometry,
    PMREMGenerator,
    RGBADepthPacking,
    Scene,
    ShadowMaterial,
    SRGBColorSpace,
    Vector4,
    WebGLRenderer,
} from 'three'
import {logoBack, logoBands, logoBox, logoOutline, LogoPreset, logoPresets} from './logo'

// The scene has the size and the place of the logo: `scale` units of its paths are 1, and `center` is at the origin
const scale = 177.2, center = [935.1, 356.5]
const turn = Math.PI * 2

// Both kinds of shape are changed on the gpu, for the picture and for the shadows. `a` and `b` are the values of a mesh.
interface Hook {uniforms: Record<string, {value: any}>, vertexHead: string, vertex: string, normal?: string, fragmentHead?: string, fragment?: string, emissive?: string, metal?: string, foil?: string}
function hook<T extends MeshPhysicalMaterial | MeshDepthMaterial>(material: T, h: Hook, key: string): T {
    material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, h.uniforms)
        shader.vertexShader = h.vertexHead + shader.vertexShader.replace('#include <begin_vertex>', h.vertex)
            .replace('#include <beginnormal_vertex>', h.normal ?? '#include <beginnormal_vertex>')
        shader.fragmentShader = (h.fragmentHead ?? '') + shader.fragmentShader
            .replace('#include <map_fragment>', '#include <map_fragment>\n' + (h.fragment ?? ''))
            .replace('#include <emissivemap_fragment>', h.emissive ?? '')
            .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + (h.metal ?? ''))
            // a coat is a full mirror at its very edge: there it would be specks in the grey of the studio
            .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoatF90 = .25;\n#endif\n' + (h.foil ?? ''))
    }
    material.customProgramCacheKey = () => key
    return material
}

function mesh(geometry: BufferGeometry, material: MeshPhysicalMaterial, h: Hook, key: string) {
    const m = new Mesh(geometry, hook(material, h, key))
    m.customDepthMaterial = hook(new MeshDepthMaterial({depthPacking: RGBADepthPacking, map: material.map, alphaTest: material.alphaTest, side: DoubleSide}), h, key)
    m.castShadow = m.receiveShadow = true
    m.frustumCulled = false
    return m
}

// ---- The solid logo: a tube along a rounded triangle. Its section is a triangle with cut corners in three parts, and turns
// once on the way around, so each part is a closed pipe. The numbers are fitted to the outline of the flat logo.

const rings = 180, side = 0.74, curve = 0.642, tube = 0.479

/** The section of a pipe as points, and how open each one is to the light */
function pipeSection(index: number) {
    const edges = [-21.5, 46.6, 93, 135.9, 219.6, 286.1, 338.5]
    const at = (degrees: number, r = tube) => [r * Math.cos(degrees * turn / 360), r * Math.sin(degrees * turn / 360)]
    const base = index * 120, corners = [[0, 0], at(edges[index * 2] - base), at(edges[index * 2 + 1] - base), at(edges[index * 2 + 2] - base)]
    const round = 0.018, points: number[][] = []
    corners.forEach((c, i) => {
        // a round corner, and a slightly round face up to the next one
        const [p, n] = [corners[(i + 3) % 4], corners[(i + 1) % 4]].map(o => {
            const l = Math.hypot(o[0] - c[0], o[1] - c[1])
            return [(o[0] - c[0]) / l, (o[1] - c[1]) / l, l]
        })
        const inset = round * 1.6
        for (let k = 0; k <= 6; k++) {
            const t = k / 6, u = (1 - t) ** 2 * inset, v = t * t * inset
            points.push([c[0] + p[0] * u + n[0] * v, c[1] + p[1] * u + n[1] * v, i ? 1 : 0.1])
        }
        const open = i === 1 || i === 2, bulge = open ? 0.4 * (tube - Math.sqrt(tube * tube - n[2] * n[2] / 4)) : 0
        for (let k = 1; k < 8; k++) {
            const t = inset / n[2] + (1 - 2 * inset / n[2]) * k / 8, h = 4 * bulge * t * (1 - t)
            points.push([c[0] + n[0] * n[2] * t + n[1] * h, c[1] + n[1] * n[2] * t - n[0] * h, open ? 1 : 0.12])
        }
    })
    return points
}

/** The middle of the tube at even steps, clockwise from the top: x, y, the angle of its outer side and the turn of the section */
function middleLine(steps: number) {
    const arc = curve * turn / 3, straight = 2 * (side - curve) * Math.sqrt(3), third = arc + straight, step = 3 * third / steps
    const soft = Math.round(curve / 2 / step), line: number[][] = []
    // straight sides and round corners, with a smooth change between them, or it shows in a reflection
    const bend = Array.from({length: steps}, (_, i) => {
        let sum = 0
        for (let k = -soft; k <= soft; k++) {
            const x = ((i + k + 0.5) * step + third) % third
            if (x < arc / 2 || x > third - arc / 2) sum += 1 + Math.cos(Math.PI * k / soft)
        }
        return sum
    })
    const total = bend.reduce((a, b) => a + b)
    let x = 0, y = 0, a = turn / 4, mx = 0, my = 0
    for (let i = 0; i <= steps; i++) {
        line.push([x, y, a, 0.378 * (a - turn / 4) - 0.622 * turn * i / steps])
        const d = bend[i % steps] / total * turn
        x += Math.sin(a - d / 2) * step
        y -= Math.cos(a - d / 2) * step
        a -= d
        mx += x / steps
        my += y / steps
    }
    return line.map(p => [p[0] - mx, p[1] - my, p[2], p[3]])
}

function pipeGeometry(index: number, line: number[][]) {
    const section = pipeSection(index), w = section.length, count = (rings + 1) * w, ids: number[] = []
    const position = new Float32Array(count * 3), mid = new Float32Array(count * 4), color = new Float32Array(count * 3)
    const cx = section.reduce((s, p) => s + p[0] / w, 0), cy = section.reduce((s, p) => s + p[1] / w, 0), steps = line.length - 1
    for (let r = 0; r <= rings; r++) {
        const [lx, ly, angle, twist] = line[Math.round(r / rings * steps + index / 3 * steps) % steps]
        const nx = Math.cos(angle), ny = Math.sin(angle), spread = 2 * (side - curve), f = index * turn / 3 - twist
        const size = 1 + 0.146 * Math.cos(3 * (angle - turn / 4)), cos = Math.cos(f) * size, sin = Math.sin(f) * size
        const place = (x: number, y: number) => {
            // at `u` out from the middle is a triangle too, with its own round corners: less and less towards the hole
            let u = x * cos - y * sin
            if (u < 0) u /= (1 + (u / tube / 0.97) ** 10) ** 0.1
            const q = u / tube, c = curve + q * 0.425 - q * q * 0.237, corner = 0.02 + 0.5 * (c + Math.sqrt(c * c + 0.004)), s = 2 * (side + u - corner)
            return [((lx - curve * nx) / spread * s + corner * nx) * 1.021, (ly - curve * ny) / spread * s + corner * ny, x * sin + y * cos]
        }
        const m = place(cx, cy)
        section.forEach(([x, y, open], i) => {
            const a = r * w + i, b = r * w + (i + 1) % w
            position.set(place(x, y), a * 3)
            mid.set(m, a * 4)
            mid[a * 4 + 3] = r / rings
            color.fill(open, a * 3, a * 3 + 3)
            if (r < rings) ids.push(a, b, a + w, b, b + w, a + w)
        })
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(position, 3))
    g.setAttribute('mid', new BufferAttribute(mid, 4))
    g.setAttribute('color', new BufferAttribute(color, 3))
    g.setIndex(ids)
    g.computeVertexNormals()
    // the last ring is the first one: the same normals, so there is no line
    const n = g.attributes.normal as BufferAttribute, end = rings * w
    for (let i = 0; i < w; i++) {
        const v = [0, 1, 2].map(k => n.array[i * 3 + k] + n.array[(end + i) * 3 + k]), l = Math.hypot(...v)
        n.setXYZ(i, v[0] / l, v[1] / l, v[2] / l)
        n.setXYZ(end + i, v[0] / l, v[1] / l, v[2] / l)
    }
    return g
}

function pipes(group: Group, colors: Color[], track: Color, params: MeshPhysicalMaterialParameters) {
    const line = middleLine(rings * 6)
    // a: how far the pipe goes, 0 to 1, and its thickness
    const vertex = 'float e = a.x < 1. ? clamp(min(a.x - mid.w, mid.w) / .03, 0., 1.) : 1.; vec3 transformed = mix(mid.xyz, position, sqrt(1. - (1. - e) * (1. - e)) * a.y);'
    const add = (i: number, color: Color | string, thickness: number, p: MeshPhysicalMaterialParameters) => {
        const a = {value: new Vector4(1, thickness)}
        const m = mesh(geometries[i], new MeshPhysicalMaterial({vertexColors: true, color, ...p}), {uniforms: {a}, vertexHead: 'attribute vec4 mid; uniform vec4 a;\n', vertex}, 'pipe')
        group.add(m)
        return {m, a: a.value}
    }
    const geometries = [0, 1, 2].map(i => pipeGeometry(i, line))
    const parts = geometries.map((_, i) => add(i, colors[i], 1, {roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.06, ...params}))
    const tracks = geometries.map((_, i) => add(i, track, 0.88, {...params, metalness: 0, roughness: 0.75, clearcoat: params.clearcoat === 0 ? 0 : 0.1, iridescence: params.iridescence ? 0.01 : 0}))
    group.children.forEach(m => m.rotation.z = 1.777 * turn / 360)
    return (progress: number) => {
        parts.forEach(p => p.a.x = progress)
        tracks.forEach(t => t.m.visible = progress < 1)
    }
}

// ---- The flat logo: sheets that bend. Each one is a grid with the drawing of the logo on it, cut out by its transparency.

const sheetHead = 'uniform vec4 a; uniform vec4 b; uniform float thick, time; varying vec2 vAt; varying float vLayer;\n'
// a: how far it is made (the angle around the hole, or the height), where that starts, how high it lies, its curl · b: the radius of the roll, peel, bump
const sheetAt = `
vec3 sheetAt(vec2 q) {
    vec3 p = vec3(q, 0.); vec2 r = q - vec2(0., .065); float s = a.y - a.x, d = mod(a.y - atan(r.y, r.x), 6.28319) - a.x, k = dot(q, q);
    if (b.x > 0. && d > 0. && d < 1.5) sheetRoll(p, vec2(sin(s), -cos(s)), length(r) * sin(d), b.x, 99.);
    if (b.y > 0.) sheetRoll(p, vec2(.8, -.6), dot(q, vec2(.8, -.6)) - 1.72 + b.y * 3.5, .2 + .12 * b.y, 3.05);
    p.z += a.z - float(gl_InstanceID) * thick + b.z * exp(-d * d * 11.) + a.w * k * (k * .055 + .012 * sin(q.x * 1.9 + time * 1.7) + .008 * sin(q.y * 2.3 - time * 1.3));
    return p;
}
`
// the sheet beyond a line, at the distance d, goes around a tube with the curve r, for at most m of its angle
const sheetRoll = 'void sheetRoll(inout vec3 p, vec2 n, float d, float r, float m) { if (d > 0.) { float k = min(d / r, m), e = d - k * r; p.xy += n * (r * sin(k) + e * cos(k) - d); p.z += r * (1. - cos(k)) + e * sin(k); } }\n'
const sheetFront = 'if (vLayer > .5) diffuseColor.rgb *= .6; else if (!gl_FrontFacing) diffuseColor.rgb = vec3(.85); vec2 r = vAt - vec2(0., .065); float d = mod(a.y - atan(r.y, r.x), 6.28319) - a.x;'
const sheetFill = {
    // rolled up in front of the line, and nothing after the roll
    paper: 'if (d > 0. && (d > 1. || length(r) * sin(d) > b.x * 5.5)) discard;',
    // blank. The cuts of a cardboard glow where the laser is
    cardboard: 'float cut = 1. - smoothstep(.0, .3, diffuseColor.r); if (d > 0.) diffuseColor.rgb = board;',
    sticker: 'if (d > 0. && gl_FrontFacing) diffuseColor.rgb = mix(vec3(.9), diffuseColor.rgb, .08);',
    // a liquid that rises between the lines
    pin: 'float w = vAt.y - a.x - .03 * sin(vAt.x * 5. + time * 3.2) - .018 * sin(vAt.x * 9.5 - time * 4.3); bool empty = w > 0. || !gl_FrontFacing || vLayer > .5; if (empty) diffuseColor.rgb = board * (vLayer > .5 ? .6 : 1.); else diffuseColor.rgb += .35 * smoothstep(-.05, 0., w);',
}

/** The logo, or a part of it, on a canvas */
function drawing(draw: (x: CanvasRenderingContext2D) => void, size = 1024) {
    const c = document.createElement('canvas'), x = c.getContext('2d')!
    c.width = c.height = size
    x.scale(size / logoBox[2], size / logoBox[2])
    x.translate(-logoBox[0], -logoBox[1])
    x.lineJoin = 'round'
    draw(x)
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    t.anisotropy = 8
    return t
}

function sheets(group: Group, shape: NonNullable<LogoPreset['shape']>, colors: Color[], track: Color, params: MeshPhysicalMaterialParameters) {
    const outline = new Path2D(logoOutline), back = new Path2D(logoBack), bands = logoBands.map(([d, i, light]) => ({path: new Path2D(d), i, light}))
    const isPaper = shape === 'paper', isBoard = shape === 'cardboard', isPin = shape === 'pin', layered = isPaper || isBoard
    const white = new Color('#fff'), gold = new Color('#ffb83c'), time = {value: 0}
    const css = (i: number, light: number) => '#' + colors[i].clone().lerp(white, params.iridescence ? 0.25 : 0).multiplyScalar(isBoard && light < 1 ? light + 0.3 : light).getHexString()
    const fill = (x: CanvasRenderingContext2D, path: Path2D, color: string) => {
        x.fillStyle = color
        x.fill(path, 'evenodd')
    }
    const drawBack = (x: CanvasRenderingContext2D) => {
        fill(x, outline, css(1, 0.5))
        x.save()
        x.clip(back)
        fill(x, outline, css(2, 0.5))
        x.restore()
    }
    const geometry = new InstancedBufferGeometry(), grid = isPaper ? 140 : isBoard || isPin ? 24 : 80
    const plane = new PlaneGeometry(logoBox[2] / scale, logoBox[2] / scale, grid, grid)
    plane.translate((logoBox[0] + logoBox[2] / 2 - center[0]) / scale, -(logoBox[1] + logoBox[2] / 2 - center[1]) / scale, 0)
    Object.assign(geometry, {index: plane.index, attributes: plane.attributes})
    geometry.instanceCount = isPin ? 9 : isBoard ? 5 : 1

    const add = (map: CanvasTexture, start = turn / 4, fillAs: keyof typeof sheetFill = shape) => {
        const a = new Vector4(99, start, 0, 0), b = new Vector4()
        const uniforms = {a: {value: a}, b: {value: b}, time, thick: {value: 0.011}, board: {value: isPin ? gold : colors[0]}}
        const m = mesh(geometry, new MeshPhysicalMaterial({map, alphaTest: 0.5, alphaToCoverage: true, premultipliedAlpha: true, side: DoubleSide, roughness: 0.95, ...params}), {
            uniforms, vertexHead: sheetHead + sheetRoll + sheetAt, vertex: 'vec3 transformed = sheetAt(position.xy); vAt = position.xy; vLayer = float(gl_InstanceID);',
            normal: 'vec2 q = position.xy; vec3 q0 = sheetAt(q), objectNormal = normalize(cross(sheetAt(q + vec2(.01, 0.)) - q0, sheetAt(q + vec2(0., .01)) - q0));', fragmentHead: sheetHead + 'uniform vec3 board;\n', fragment: sheetFront + sheetFill[fillAs],
            emissive: fillAs === 'cardboard' ? 'totalEmissiveRadiance += vec3(9., 2.2, .3) * (exp(-d * d * 150.) * cut + .12 * exp(-d * d * 4000.));' : '',
            metal: isPin ? 'if (empty) metalnessFactor = 1.;' : '',
            // the colours of a foil run over it in waves
            foil: params.iridescence ? 'material.iridescenceThickness = 480. + 260. * sin(vAt.x * 5. + vAt.y * 4. + 2. * sin(vAt.x * 2. - vAt.y * 3.));' : '',
        }, 'sheet' + fillAs + !!params.iridescence)
        group.add(m)
        return {m, a, b}
    }

    if (layered) {
        const parts = [add(drawing(drawBack)), ...bands.map(({path, i, light}, n) => add(drawing(x => fill(x, path, css(i, light))), [3.1, 3.05, 4.36, -0.06][n]))]
        const spans = [turn, 5.57, 3.89, 5.09, 4.74], gap = isBoard ? 0.066 : 0.052
        // what lies there before: a grey sheet, or the board with the lines to cut
        const under = add(drawing(x => {
            fill(x, outline, isBoard ? css(0, 1) : '#' + track.getHexString())
            if (!isBoard) return
            x.clip(outline, 'evenodd')
            x.strokeStyle = '#140800'
            x.lineWidth = 4
            bands.forEach(({path}) => x.stroke(path))
        }))
        return (progress: number, rest: number, t: number) => {
            time.value = t
            const done = progress >= 1
            under.m.visible = !done
            under.a.x = isBoard ? progress * turn : 99
            under.a.z = isBoard ? 0 : -0.15
            parts.forEach(({m, a, b}, i) => {
                const p = Math.min(1, Math.max(0, (progress - i * 0.155) / 0.38))
                m.visible = done || isPaper && p > 0
                a.set(done || p >= 1 ? 99 : p * spans[i], a.y, (i - 2) * gap * (isBoard ? rest : 1), isPaper ? rest * 0.45 * (0.35 + i * 0.28) : 0)
                b.x = done ? 0 : 0.055 * Math.min(1, p * 8, (1 - p) * 8) // the roll grows out of the edge, and into it
            })
        }
    }
    // the border, then the bands with their lines
    const draw = (line: string, fills = true) => drawing(x => {
        const band = (path: Path2D, color = '#000') => fill(x, path, fills ? color : '#000')
        x.strokeStyle = line
        x.lineWidth = isPin ? 20 : 30
        x.stroke(outline)
        if (fills) drawBack(x)
        else band(outline)
        x.clip(outline, 'evenodd')
        x.lineWidth = isPin ? 7 : 4
        bands.forEach(({path, i, light}) => {
            band(path, css(i, light))
            x.stroke(path)
        })
    })
    // the lines of the pin are metal, and higher than the enamel
    if (isPin) params.metalnessMap = params.bumpMap = draw('#fff', false)
    const sheet = add(draw(isPin ? '#' + gold.getHexString() : '#fff'))
    return (progress: number, rest: number, t: number) => {
        time.value = t
        const done = progress >= 1
        sheet.a.set(done ? 99 : isPin ? progress * 2.95 - 1.2 : progress * 6.6 - 0.16, turn / 4, 0, isPin ? -0.12 : rest * 0.12)
        if (!isPin) sheet.b.set(0, rest * (0.28 + 0.04 * Math.sin(t * 1.4)), 0.2 * Math.min(1, progress * 9, (1 - progress) * 9), 0)
    }
}

/** What is not loaded yet: the text of the look over its background, as the svg has it. So it shows on any of them, and is not taken for a part of the logo */
function trackColor({background, text}: LogoPreset) {
    const [b, t] = [background, text].map(c => new Color(c).convertLinearToSRGB())
    return b.lerp(t, 0.24).convertSRGBToLinear()
}

/** The logo in 3D, on its own transparent canvas in an element. It fills with `progress` (0 to 1), and settles when that is 1. */
export class Logo3D {
    readonly canvas: HTMLCanvasElement
    private readonly _renderer: WebGLRenderer
    private readonly _scene = new Scene()
    private readonly _camera = new PerspectiveCamera(20, 1, 1, 30)
    private readonly _body = new Group()
    private _update!: (progress: number, rest: number, time: number) => void
    private readonly _solid: boolean
    private _shown = 0
    private _last = 0
    private _time = 0
    private _frame = 0
    // how far it has settled, and the turn to the side: springs, [value, speed]
    private _rest = [0, 0]
    private _yaw = [0, 0]

    constructor(readonly element: HTMLElement, readonly progress: () => number, private readonly _look: LogoPreset) {
        const renderer = this._renderer = new WebGLRenderer({antialias: true, alpha: true})
        renderer.toneMapping = NeutralToneMapping
        renderer.shadowMap.enabled = true
        // (not VSM: in three.js r168 its shadows have stripes on some graphics drivers, a NaN that newer versions avoid)
        renderer.shadowMap.type = PCFShadowMap
        this.canvas = renderer.domElement
        // the browser took its context (a page has only a few): the svg under it shows again
        this.canvas.addEventListener('webglcontextlost', () => this.dispose())
        // and when a graphics driver does not take one of the shaders
        renderer.debug.onShaderError = (gl, program) => {
            console.warn('No 3D logo, a shader failed', gl.getProgramInfoLog(program))
            this.dispose()
        }
        const scene = this._scene, camera = this._camera, shape = _look.shape

        // a photo studio for the reflections: lights above, at the sides and behind the camera, over a grey room
        const studio = new Scene(), light = new PlaneGeometry()
        studio.background = new Color(0.4, 0.41, 0.43)
        ;[[0, 7, 5, 9, 3, 6], [-8, 2, 2, 2, 9, 7], [8, 1, 3, 1.5, 7, 6], [0, 4, -8, 9, 3, 4], [0, 1, 14, 16, 12, 0.7], [0, -6, 2, 14, 9, 0.12]].forEach(([x, y, z, w, h, power]) => {
            const m = new Mesh(light, new MeshBasicMaterial({color: new Color(power, power, power), side: DoubleSide}))
            m.position.set(x, y, z)
            m.scale.set(w, h, 1)
            m.lookAt(0, 0, 0)
            studio.add(m)
        })
        const pmrem = new PMREMGenerator(renderer)
        scene.environment = pmrem.fromScene(studio, 0.02).texture
        scene.environmentIntensity = shape === 'paper' || shape === 'cardboard' ? 0.6 : 0.75
        pmrem.dispose()

        // a lamp at the front, and the sky above for a second, softer shadow close to the logo
        const floor = new Mesh(new PlaneGeometry(6, 5).rotateX(-turn / 4), new ShadowMaterial({opacity: 0.32}))
        floor.position.y = -1.22
        floor.receiveShadow = true
        scene.add(floor, this._body)
        ;([['#fff6ea', 2.6, shape ? -3 : 2, 6, shape ? 5 : 3.4, 512, 5], ['#eaf1ff', 0.6, 0, 8, 1.5, 128, 3]] as [string, number, number, number, number, number, number][]).forEach(([color, power, x, y, z, size, radius]) => {
            const lamp = new DirectionalLight(color, power), shadow = lamp.shadow
            lamp.position.set(x, y, z)
            lamp.castShadow = true
            shadow.mapSize.set(size, size)
            shadow.radius = radius
            shadow.bias = -0.0008
            Object.assign(shadow.camera, {left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 16})
            scene.add(lamp)
        })

        this._solid = !shape || shape === 'pin'
        // the camera is level, so upright lines stay upright, and its lens is moved to see the floor from above
        camera.position.set(0, 1.1, 11.6)
        camera.updateProjectionMatrix()
        camera.projectionMatrix.elements[9] = -camera.projectionMatrix.elements[5] * 1.25 / 11.6
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    }

    /** Makes the logo and compiles its shaders, in steps that do not block the page for long, then shows it */
    async start() {
        await new Promise(resolve => setTimeout(resolve))
        if (this._disposed) return
        const {colors, shape, material = {}} = this._look, track = trackColor(this._look), three = [0, 1, 2].map(i => new Color(colors[i % colors.length]))
        this._update = !shape ? pipes(this._body, three, track, material) : sheets(this._body, shape, three, track, {
            ...shape === 'sticker' ? {roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.12} : shape === 'pin' ? {roughness: 0.22, metalness: 1, bumpScale: 3, clearcoat: 0.6, clearcoatRoughness: 0.03} : {},
            ...material,
        })
        await new Promise(resolve => setTimeout(resolve))
        if (this._disposed) return
        this._update(0.5, 0, 0)
        await (this._compiling = this._renderer.compileAsync(this._scene, this._camera))
        this._compiling = undefined
        if (this._disposed) return
        // it is small: twice the pixels on every screen, for smooth edges
        this._renderer.setPixelRatio(2)
        this._frame = requestAnimationFrame(this._draw)
        this.element.appendChild(this.canvas)
    }

    private _draw = (now: number) => {
        this._frame = requestAnimationFrame(this._draw)
        const size = this.element.clientWidth
        if (!size) return // it is not on the screen
        if (this.canvas.clientWidth !== size) this._renderer.setSize(size, size)
        this.step(Math.min(0.05, (now - (this._last || now)) / 1000))
        this._last = now
    }

    step(dt: number) {
        const t = this._time += dt, done = this._shown >= 1, progress = this.progress()
        this._shown = progress >= 1 ? Math.min(1, this._shown + dt * 2.5) : this._shown + (progress - this._shown) * Math.min(1, dt * 7)
        if (progress < this._shown - 0.3) this._shown = progress // the next load
        if (!done && this._shown >= 1) this._yaw[1] = this._solid ? 0 : 2.6
        for (const [s, to, k, c] of [[this._rest, this._shown >= 1 ? 1 : 0, 90, 9], [this._yaw, this._solid && this._shown >= 1 ? turn : 0, 30, 6]] as [number[], number, number, number][]) {
            if (this._shown < 1) s[0] = s[1] = 0
            for (let i = 0; i < 4; i++) {
                s[1] += ((to - s[0]) * k - s[1] * c) * dt / 4
                s[0] += s[1] * dt / 4
            }
        }
        this._body.rotation.set(0.045 * Math.sin(t * 0.63 + 1) - 0.02, this._yaw[0] + 0.2 * Math.sin(t * 0.8), 0)
        this._body.position.y = 0.035 * Math.sin(t * 1.1)
        this._update(this._shown, this._rest[0], t)
        this._renderer.render(this._scene, this._camera)
    }

    private _compiling?: Promise<unknown>
    private _disposed = false
    get disposed() {
        return this._disposed
    }
    dispose() {
        if (this._disposed) return
        this._disposed = true
        cancelAnimationFrame(this._frame)
        this.canvas.remove()
        // everything on the gpu is only used here, so it goes with the context
        const free = () => {
            this._renderer.dispose()
            this._renderer.forceContextLoss()
        }
        // (three.js looks at the shaders that it compiles until they are ready: it fails when they are gone)
        if (this._compiling) this._compiling.then(free, free)
        else free()
    }
}

// One 3D logo at a time on a page. A browser has only a few WebGL contexts (16 in Chrome) and drops the oldest one for a
// new one, which can be a viewer: a page with many viewers that load together has the svg in the others
let current: Logo3D | undefined

/**
 * Shows the logo in 3D in an element while something loads, as the `LoadingScreenPlugin` does. For a page with its own
 * loading state: it adds only a canvas to the element, as large as the element is wide, and no css.
 *
 * It takes some time to start, so it does that only when the load still goes on after the delay, and while the page has
 * nothing else to do. A page has one at a time. Without WebGL, or while another one shows, nothing is added. Keep
 * something else there, like the logo as an svg.
 *
 * ```typescript
 * const stop = showLogo3D(element, () => loaded / total)
 * await load()
 * stop()
 * ```
 *
 * @param element - an empty element with a width, `position: relative`
 * @param progress - the progress now, 0 to 1. It is asked for on each frame. At 1 the logo settles
 * @param look - one of {@link logoPresets}, or your own
 * @param delay - in ms
 * @returns removes it
 */
export function showLogo3D(element: HTMLElement, progress: () => number, look: LogoPreset = logoPresets['Car paint'], delay = 400) {
    let logo: Logo3D | undefined, stopped = false
    const failed = (e: unknown) => console.warn('No 3D logo', e)
    const idle = globalThis.requestIdleCallback ?? setTimeout
    const timer = setTimeout(() => idle(() => {
        if (stopped || progress() >= 1 || current && !current.disposed) return
        try {
            logo = current = new Logo3D(element, progress, look)
            logo.start().catch(failed)
        } catch (e) {
            failed(e) // no WebGL
        }
    }), delay)
    return () => {
        stopped = true
        clearTimeout(timer)
        logo?.dispose()
    }
}
