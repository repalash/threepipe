import {
    BufferGeometry, Color, DirectionalLight2, DoubleSide, Float32BufferAttribute, FogExp2, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, PCFSoftShadowMap, PhysicalMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace, SSAOPlugin, TextureLoader, ThreeViewer, Vector3,
} from 'threepipe'

// The place: a meadow in the evening sun, from the Meadow house editor (files.threepipe.org/s/meadow-eras-01, MIT, Palash
// Bansal).

const TUFTS = 22000, WIDE = 46
const TURF = 'https://files.threepipe.org/a/7f1d5350b5ac290d/meadow-clover.jpg', AIR = '#e7e4cf'

export class Place {
    private _grass = meadow()
    private _plot = ''
    readonly sun: DirectionalLight2
    private _fog = new FogExp2(AIR, 0.009)
    /** where the light comes from (degrees round), and how high it stands */
    bearing = 0
    height = 36

    constructor(private readonly _viewer: ThreeViewer) {
        const {scene, renderManager} = _viewer
        scene.setBackgroundColor(AIR)
        scene.environmentIntensity = 0.78
        scene.fog = this._fog
        const sun = this.sun = scene.addObject(new DirectionalLight2(0xffe5be, 4.19), {addToRoot: true})
        sun.castShadow = true
        sun.shadowMapSize.setScalar(_viewer.canvas.clientWidth > 640 ? 3072 : 2048)
        sun.shadowNear = 1
        sun.shadowFar = 240
        sun.shadow.bias = -0.00017
        sun.shadowRadius = 3
        renderManager.renderer.shadowMap.type = PCFSoftShadowMap
        const cam = scene.mainCamera as any
        cam.fov = 29
        cam.setDirty()
        scene.addObject(this._grass.mesh as any, {addToRoot: true})
        const ao = _viewer.getPlugin(SSAOPlugin)?.pass as any
        if (ao) { ao.intensity = 0.76; ao.numSamples = 16; ao.occlusionWorldRadius = 0.56 }
        this.light()
    }

    /** the sun and its shadows for a thing so many metres large */
    light(side = 1, large = 26) {
        const a = this.bearing * Math.PI / 180, e = this.height * Math.PI / 180, r = 58 * Math.cos(e), {sun} = this
        // (at noon of the story: from the right, over one's shoulder)
        const turned = a + 0.72
        sun.position.set(r * Math.sin(turned) * side, 58 * Math.sin(e), r * Math.cos(turned) * side)
        sun.lookAt(0, 0, 0)
        sun.shadowFrustum = large
        sun.shadow.normalBias = 0.008 + 0.00039 * large
        this._fog.density = 0.145 / Math.max(17, large * 0.72)
        this._viewer.renderManager.resetShadows()
    }

    /** the meadow stands high round a plot, which is mown */
    plot(width: number, depth: number) {
        const key = width + ' ' + depth
        if (key === this._plot) return
        this._plot = key
        const {mesh, at, sizes} = this._grass
        let n = 0
        at.forEach((p, i) => {
            const out = Math.hypot(Math.max(0, Math.abs(p.x) - width / 2), Math.max(0, Math.abs(p.z) - depth / 2))
            if (out < 0.16) return
            // it grows best along the edge, where nobody walks or mows
            mesh.setMatrixAt(n, place.makeRotationY(i).scale(size.setScalar(sizes[i] * (out < 0.6 ? 1.3 : 1))).setPosition(p))
            mesh.instanceColor!.setXYZ(n++, ...this._grass.colors[i])
        })
        mesh.count = n
        mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true
    }

    async load() {
        const turf = await new TextureLoader().loadAsync(TURF), land = new PlaneGeometry(420, 420, 180, 180), tint: number[] = [], pos = land.attributes.position
        turf.wrapS = turf.wrapT = RepeatWrapping
        turf.repeat.setScalar(420 / 3.2)
        turf.colorSpace = SRGBColorSpace
        turf.anisotropy = 8
        for (let i = 0; i < pos.count; i++) {
            // paler and darker patches, and low hills further off, so that it does not look laid out in squares
            const x = pos.getX(i), y = pos.getY(i), r = Math.hypot(x, y), f = Math.min(1, Math.max(0, (r - 13) / 10)), v = 1 + f * (0.12 * Math.sin(x * 0.6 + y * 0.24) + 0.1 * Math.sin(y * 0.97 + Math.cos(x * 0.5)) + 0.08 * Math.cos(y * 0.3 - x * 0.15))
            tint.push(v, v, 0.93 * v)
            pos.setZ(i, Math.max(0, Math.min(1, (r - 57) / 15)) * (Math.cos(x * 0.12) + Math.sin(y * 0.17)) * 0.74)
        }
        land.computeVertexNormals()
        land.setAttribute('color', new Float32BufferAttribute(tint, 3))
        const ground = new Mesh(land, new PhysicalMaterial({color: new Color('#cfbfa8'), map: turf, roughness: 1, vertexColors: true}))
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
