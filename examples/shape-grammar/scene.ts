import {
    BufferGeometry, Color, DirectionalLight2, DoubleSide, EquirectangularReflectionMapping, Float32BufferAttribute, FogExp2, HemisphereLight2, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, PCFSoftShadowMap, PhysicalMaterial, PlaneGeometry, ProgressivePlugin, RepeatWrapping, SRGBColorSpace, SSAAPlugin, SSAOPlugin, TextureLoader, ThreeViewer, Vector3,
} from 'threepipe'

// The place: a meadow on a clear afternoon, from the Meadow house editor (files.threepipe.org/s/meadow-eras-01, MIT, Palash
// Bansal); its sky is Poly Haven's kloofendal_48d_partly_cloudy_puresky (CC0).

const TUFTS = 22000, WIDE = 46
const TURF = 'https://files.threepipe.org/a/7f1d5350b5ac290d/meadow-clover.jpg', SKY = 'https://files.threepipe.org/a/d5403068bbb5b8ac/kloofendal-sky.webp', AIR = '#c3d0e2'
/** how many pictures are added up while nothing moves */
const REST = 48
/** the i-th of numbers spread evenly between 0 and 1 */
const halton = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b) } return r }

export class Place {
    private _grass = meadow()
    private _plot = ''
    readonly sun: DirectionalLight2
    /** the light of the sky: from everywhere at once while things move; at rest from one side after the other, each with its shadows */
    private _air: HemisphereLight2
    private _sky: DirectionalLight2
    private _to = new Vector3(0, 1, 0)
    private _reach = 58
    private _sampled = true
    private _fog = new FogExp2(AIR, 0.009)
    /** where the light comes from (degrees round), and how high it stands */
    bearing = 0
    height = 36

    constructor(private readonly _viewer: ThreeViewer) {
        const {scene, renderManager} = _viewer
        scene.setBackgroundColor(AIR)
        scene.environmentIntensity = 0.5
        scene.fog = this._fog
        const sun = this.sun = scene.addObject(new DirectionalLight2(0xffe8c8, 4.3), {addToRoot: true})
        sun.castShadow = true
        sun.shadowMapSize.setScalar(_viewer.canvas.clientWidth > 640 ? 3072 : 2048)
        sun.shadowNear = 1
        sun.shadowFar = 240
        sun.shadow.bias = -0.00017
        sun.shadowRadius = 3
        renderManager.renderer.shadowMap.type = PCFSoftShadowMap
        this._air = scene.addObject(new HemisphereLight2(0xa9c4ee, 0xe2cc98, 1.7), {addToRoot: true})
        const sky = this._sky = scene.addObject(new DirectionalLight2(0xa9c8ff, 0), {addToRoot: true})
        sky.castShadow = true
        sky.shadowMapSize.setScalar(1024)
        sky.shadowNear = 1
        sky.shadowFar = 200
        sky.shadow.bias = -0.0003
        sky.shadowRadius = 2
        _viewer.addPluginSync(new ProgressivePlugin(REST))
        _viewer.addPluginSync(SSAAPlugin)
        _viewer.addEventListener('preRender', () => this._refine(renderManager.frameCount))
        const cam = scene.mainCamera as any
        cam.fov = 29
        // one looks at it from above the ground, not through it
        const controls = cam.controls
        controls.maxPolarAngle = Math.PI / 2 - 0.05
        controls.minDistance = 2
        controls.maxDistance = 450
        controls.clampMin.y = 0.1
        cam.setDirty()
        scene.addObject(this._grass.mesh as any, {addToRoot: true})
        const ao = _viewer.getPlugin(SSAOPlugin)?.pass as any
        if (ao) { ao.intensity = 0.76; ao.numSamples = 16; ao.occlusionWorldRadius = 0.56 }
        this.light()
    }

    /** the sun and its shadows for a thing so many metres large */
    light(side = 1, large = 26) {
        const a = this.bearing * Math.PI / 180, e = this.height * Math.PI / 180, reach = this._reach = Math.max(58, large * 1.2), r = reach * Math.cos(e), {sun} = this
        // (at noon of the story: from the right, over one's shoulder)
        const turned = a + 0.72
        sun.shadowFar = reach * 2.6
        this._sky.shadowFar = reach * 2.8
        sun.position.set(r * Math.sin(turned) * side, reach * Math.sin(e), r * Math.cos(turned) * side)
        sun.lookAt(0, 0, 0)
        this._to.copy(sun.position).normalize()
        sun.shadowFrustum = large
        this._sky.shadowFrustum = large * 1.15
        this._sky.shadow.normalBias = 0.02 + 0.001 * large
        sun.shadow.normalBias = 0.008 + 0.00039 * large
        this._fog.density = 0.07 / Math.max(17, large * 0.72)
        this._viewer.renderManager.resetShadows()
    }

    /** Picture `k` since something moved: the sun from another point of its disc, the sky from another side */
    private _refine(k: number) {
        const {sun, _sky: sky, _air: air, _to: to} = this, rest = k > 0 && k < REST
        if (k >= REST) return
        // (while only the view moves, the shadows stay as they are)
        if (!k && !this._sampled) return
        this._sampled = rest
        air.intensity = rest ? 0.95 : 1.7
        sky.intensity = rest ? 1.5 : 0
        const r = rest ? 0.017 * Math.sqrt(halton(k, 2)) : 0, f = halton(k, 3) * 6.2832, side = new Vector3(0, 1, 0).cross(to).normalize(), up = to.clone().cross(side)
        sun.position.copy(to).addScaledVector(side, Math.cos(f) * r).addScaledVector(up, Math.sin(f) * r).multiplyScalar(this._reach)
        sun.lookAt(0, 0, 0)
        if (rest) {
            // as much from each part of it as that part lights a floor; warmer near the sun
            const high = Math.sqrt(1 - (k * 0.618 % 1) * 0.92), out = Math.sqrt(1 - high * high), g = halton(k, 5) * 6.2832
            sky.position.set(Math.cos(g) * out, high, Math.sin(g) * out)
            const near = Math.max(0, sky.position.dot(to))
            sky.color.set('#9fc3ff').lerp(new Color('#ffe2bd'), near * near * 0.9)
            sky.position.multiplyScalar(this._reach * 1.2)
            sky.lookAt(0, 0, 0)
        }
        this._viewer.renderManager.resetShadows()
    }

    /** the meadow stands high round a plot, which is mown */
    plot(width: number, depth: number, others: readonly {at: Vector3, params: Record<string, number>}[] = []) {
        const key = width + ' ' + depth + ' ' + others.length
        if (key === this._plot) return
        this._plot = key
        const {mesh, at, sizes} = this._grass
        let n = 0
        at.forEach((p, i) => {
            const out = Math.hypot(Math.max(0, Math.abs(p.x) - width / 2), Math.max(0, Math.abs(p.z) - depth / 2))
            if (out < 0.16 || others.some(o => Math.abs(p.x - o.at.x) < o.params.width / 2 && Math.abs(p.z - o.at.z) < o.params.depth / 2)) return
            // it grows best along the edge, where nobody walks or mows
            mesh.setMatrixAt(n, place.makeRotationY(i).scale(size.setScalar(sizes[i] * (out < 0.6 ? 1.3 : 1))).setPosition(p))
            mesh.instanceColor!.setXYZ(n++, ...this._grass.colors[i])
        })
        mesh.count = n
        mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true
    }

    async load() {
        const [turf, sky] = await Promise.all([TURF, SKY].map(async u => new TextureLoader().loadAsync(u).catch(() => { console.warn('The meadow goes without', u); return null })))
        if (sky) {
            sky.mapping = EquirectangularReflectionMapping
            sky.colorSpace = SRGBColorSpace
            this._viewer.scene.background = sky as any
        }
        const land = new PlaneGeometry(420, 420, 180, 180), tint: number[] = [], pos = land.attributes.position
        if (turf) {
            turf.wrapS = turf.wrapT = RepeatWrapping
            turf.repeat.setScalar(420 / 3.2)
            turf.colorSpace = SRGBColorSpace
            turf.anisotropy = 8
        }
        for (let i = 0; i < pos.count; i++) {
            // paler and darker patches, and low hills further off, so that it does not look laid out in squares
            const x = pos.getX(i), y = pos.getY(i), r = Math.hypot(x, y), f = Math.min(1, Math.max(0, (r - 13) / 10)), v = 1 + f * (0.12 * Math.sin(x * 0.6 + y * 0.24) + 0.1 * Math.sin(y * 0.97 + Math.cos(x * 0.5)) + 0.08 * Math.cos(y * 0.3 - x * 0.15))
            tint.push(v, v, 0.93 * v)
            pos.setZ(i, Math.max(0, Math.min(1, (r - 57) / 15)) * (Math.cos(x * 0.12) + Math.sin(y * 0.17)) * 0.74)
        }
        land.computeVertexNormals()
        land.setAttribute('color', new Float32BufferAttribute(tint, 3))
        const ground = new Mesh(land, new PhysicalMaterial({color: new Color(turf ? '#cfbfa8' : '#5f7434'), map: turf, roughness: 1, vertexColors: true}))
        ground.rotation.x = -Math.PI / 2
        ground.position.y = -0.03
        ground.receiveShadow = true
        this._viewer.scene.addObject(ground as any, {addToRoot: true})
    }
}

/** Leaves and blades: too thin for ambient occlusion, which takes them for something buried */
export function thin(material: {userData: Record<string, any>}) { material.userData.ssaoDisabled = material.userData.ssaoCastDisabled = true }

const place = new Matrix4(), size = new Vector3()
/** Tufts of ten blades, thick near the middle and thinner outwards */
function meadow() {
    let seed = 248
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647
    const points: number[] = [], normals: number[] = [], shades: number[] = []
    for (let j = 0; j < 10; j++) {
        const a = rand() * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), x = 0.085 * c, z = 0.085 * s, len = 0.38 + rand() * 0.75, r = 0.009 + rand() * 0.015
        points.push(x - s * r, 0, z + c * r, x + c * len * 0.1, len * 0.2, z + s * len * 0.1, x + s * r, 0, z - c * r)
        for (const k of [0.62, 1, 0.87]) { shades.push(k, k, k); normals.push(0.34 * c, 0.88, 0.34 * s) }
    }
    const blades = new BufferGeometry()
    for (const [k, l] of [['position', points], ['normal', normals], ['color', shades]] as const) blades.setAttribute(k, new Float32BufferAttribute(l, 3))
    const mesh = new InstancedMesh(blades, new PhysicalMaterial({color: '#ffffff', side: DoubleSide, vertexColors: true, roughness: 0.9, emissive: new Color('#3f4118')}) as any, TUFTS)
    thin(mesh.material as any)
    mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(TUFTS * 3), 3)
    mesh.frustumCulled = false
    mesh.receiveShadow = true
    mesh.name = 'Meadow'
    const at: Vector3[] = [], sizes: number[] = [], colors: [number, number, number][] = []
    while (at.length < TUFTS) {
        const a = rand() * Math.PI * 2, r = WIDE * Math.pow(rand(), 0.75), hue = rand(), l = 0.68 + rand() * 0.6, x = r * Math.cos(a), z = r * Math.sin(a)
        // in patches, as grass grows
        if (rand() > 0.55 + 0.45 * Math.sin(x * 0.9 + Math.sin(z * 0.7) * 2) * Math.cos(z * 0.8 - x * 0.3)) continue
        at.push(new Vector3(r * Math.cos(a), -0.02, r * Math.sin(a)))
        sizes.push((0.35 + rand() * 0.6) * Math.min(1, (WIDE - r) / 14 + 0.12))
        colors.push([(0.135 + 0.18 * hue) * l, (0.245 + 0.12 * hue) * l, 0.039 * l])
    }
    return {mesh, at, sizes, colors}
}

/** One picture goes over into the next: the last one is kept over the new one, and fades. For what is no movement: a step back, other numbers */
export class Blend {
    private _still = document.createElement('canvas')
    private _begun = 0

    constructor(private readonly _viewer: ThreeViewer) {
        this._still.className = 'last-picture'
        this._still.setAttribute('aria-hidden', 'true')
        this._still.hidden = true
        _viewer.canvas.after(this._still)
    }

    /** Keeps the picture as it is now; `go` then lets it fade */
    async keep(): Promise<void> {
        const {canvas} = this._viewer
        if (!canvas.width || document.hidden) return
        await new Promise<void>(done => {
            const read = () => {
                this._viewer.removeEventListener('postFrame', read)
                clearTimeout(late)
                const k = Math.min(1, 2200 / canvas.width)
                this._still.width = Math.round(canvas.width * k)
                this._still.height = Math.round(canvas.height * k)
                this._still.getContext('2d')!.drawImage(canvas, 0, 0, this._still.width, this._still.height)
                this._still.style.transition = 'none'
                this._still.style.opacity = '1'
                this._still.hidden = false
                done()
            }
            const late = setTimeout(() => { this._viewer.removeEventListener('postFrame', read); done() }, 150)
            this._viewer.addEventListener('postFrame', read)
            this._viewer.setDirty()
        })
    }
    go(ms = 420) {
        if (this._still.hidden) return
        const mine = this._begun = performance.now()
        requestAnimationFrame(() => requestAnimationFrame(() => {
            this._still.style.transition = `opacity ${ms}ms ease`
            this._still.style.opacity = '0'
            setTimeout(() => { if (this._begun === mine) this._still.hidden = true }, ms + 40)
        }))
    }
}
