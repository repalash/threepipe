import {
    AdditiveBlending, BoxGeometry, CanvasTexture, Color, CylinderGeometry, type ICamera, InstancedBufferAttribute, InstancedMesh, type Material,
    type MaterialExtension, Matrix4, Mesh, Object3D, PhysicalMaterial, PlaneGeometry, Quaternion, RingGeometry, SphereGeometry, UnlitMaterial, Vector3,
} from 'threepipe'
import type {WarFog} from './fog.js'

// Effects: particles (dust, smoke, fire, sparks, wood chips, stone chips, splashes), arrows and stones in flight,
// selection rings and footprints, health bars, scaffolding on foundations and rebuilds, move markers, the rally flag
// and the placement ghost. All instanced, refilled each frame.

const _m = new Matrix4(), _q = new Quaternion(), _v = new Vector3(), _s = new Vector3(), _c = new Color()
const UP = new Vector3(0, 1, 0)

/** A soft round sprite drawn on a canvas */
function softTexture(): CanvasTexture {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d')!
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    grad.addColorStop(0, 'rgba(255,255,255,1)')
    grad.addColorStop(0.45, 'rgba(255,255,255,0.55)')
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, 64, 64)
    const t = new CanvasTexture(c)
    t.userData.disposeOnIdle = false
    return t
}

/** A per-instance alpha for an UnlitMaterial (the attribute `aAlpha`) */
const ALPHA_EXT: MaterialExtension = {
    parsVertexSnippet: 'attribute float aAlpha;\nvarying float vAlpha;',
    parsFragmentSnippet: 'varying float vAlpha;',
    shaderExtender: (shader: {vertexShader: string, fragmentShader: string}) => {
        shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvAlpha = aAlpha;')
        shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vAlpha;')
    },
    computeCacheKey: 'rts-alpha-1',
    isCompatible: () => true,
} as MaterialExtension

interface Particle {x: number, y: number, z: number, vx: number, vy: number, vz: number, age: number, life: number, s0: number, s1: number, a0: number, r: number, g: number, b: number, grav: number, drag: number}

class Particles {
    mesh: InstancedMesh
    alpha: InstancedBufferAttribute
    list: Particle[] = []
    constructor(root: Object3D, private _cap: number, additive: boolean, tex: CanvasTexture) {
        const mat = new UnlitMaterial({map: tex, transparent: true, depthWrite: false, color: '#ffffff'})
        if (additive) mat.blending = AdditiveBlending
        mat.name = additive ? 'Fire' : 'Smoke'
        mat.userData.disposeOnIdle = false
        ;(mat as any).registerMaterialExtensions([ALPHA_EXT])
        const geo = new PlaneGeometry(1, 1)
        this.alpha = new InstancedBufferAttribute(new Float32Array(_cap), 1)
        geo.setAttribute('aAlpha', this.alpha)
        this.mesh = new InstancedMesh(geo, mat, _cap)
        this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(_cap * 3), 3)
        this.mesh.frustumCulled = false
        this.mesh.renderOrder = additive ? 3 : 2
        this.mesh.count = 0
        this.mesh.userData.userSelectable = false
        root.add(this.mesh)
    }
    add(p: Particle) {
        if (this.list.length >= this._cap) this.list.shift()
        this.list.push(p)
    }
    update(dt: number, camQ: Quaternion) {
        let n = 0
        const keep: Particle[] = []
        for (const p of this.list) {
            p.age += dt
            if (p.age >= p.life) continue
            const k = Math.exp(-p.drag * dt)
            p.vx *= k; p.vz *= k; p.vy = p.vy * k - p.grav * dt
            p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt
            keep.push(p)
            const t = p.age / p.life
            const s = p.s0 + (p.s1 - p.s0) * t
            this.mesh.setMatrixAt(n, _m.compose(_v.set(p.x, p.y, p.z), camQ, _s.set(s, s, s)))
            this.mesh.setColorAt(n, _c.setRGB(p.r, p.g, p.b))
            this.alpha.setX(n, p.a0 * (t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85))
            n++
        }
        this.list = keep
        this.mesh.count = n
        this.mesh.instanceMatrix.needsUpdate = true
        this.mesh.instanceColor!.needsUpdate = true
        this.alpha.needsUpdate = true
    }
}

/** A batch of instances refilled every frame */
class Batch {
    mesh: InstancedMesh
    n = 0
    constructor(root: Object3D, geometry: any, material: Material, private _cap: number, shadows = false) {
        this.mesh = new InstancedMesh(geometry, material, _cap)
        this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(_cap * 3).fill(1), 3)
        this.mesh.frustumCulled = false
        this.mesh.castShadow = shadows
        this.mesh.count = 0
        this.mesh.userData.userSelectable = false
        root.add(this.mesh)
    }
    push(m: Matrix4, c?: Color) {
        if (this.n >= this._cap) return
        this.mesh.setMatrixAt(this.n, m)
        if (c) this.mesh.setColorAt(this.n, c)
        this.n++
    }
    flush() {
        this.mesh.count = this.n
        this.mesh.instanceMatrix.needsUpdate = true
        this.mesh.instanceColor!.needsUpdate = true
        this.n = 0
    }
}

export class Fx {
    readonly root = new Object3D()
    private _smoke: Particles
    private _fire: Particles
    arrows: Batch
    stones: Batch
    rings: Batch
    edges: Batch
    barsBack: Batch
    barsFill: Batch
    poles: Batch
    planks: Batch
    markers: Batch
    private _markerList: {x: number, y: number, z: number, t: number, c: Color}[] = []
    ghost: Mesh
    ghostMaterial: Material
    ghostEdge: Batch
    rally: Object3D
    private _camQ = new Quaternion()

    constructor(fog: WarFog) {
        this.root.name = 'Effects'
        const tex = softTexture()
        this._smoke = new Particles(this.root, 1800, false, tex)
        this._fire = new Particles(this.root, 900, true, tex)
        const mat = (c: string, rough = 0.8, extra: Record<string, unknown> = {}) => {
            const m = new PhysicalMaterial({color: c, roughness: rough, ...extra})
            m.userData.disposeOnIdle = false
            fog.apply(m)
            return m
        }
        const unlit = (c: string, extra: Record<string, unknown> = {}) => {
            const m = new UnlitMaterial({color: c, ...extra})
            m.userData.disposeOnIdle = false
            return m
        }
        this.arrows = new Batch(this.root, new CylinderGeometry(0.018, 0.018, 0.85, 4).rotateX(Math.PI / 2), mat('#d8c8a0'), 400)
        this.stones = new Batch(this.root, new SphereGeometry(0.28, 8, 6), mat('#8a857a'), 100, true)
        const ringMat = unlit('#ffffff', {transparent: true, opacity: 0.9, depthWrite: false})
        this.rings = new Batch(this.root, new RingGeometry(0.85, 1, 28).rotateX(-Math.PI / 2), ringMat, 500)
        this.rings.mesh.renderOrder = 1
        this.edges = new Batch(this.root, new BoxGeometry(1, 0.12, 1), unlit('#ffffff', {transparent: true, opacity: 0.85, depthWrite: false}), 200)
        const barMat = unlit('#ffffff', {depthTest: false, transparent: true})
        this.barsBack = new Batch(this.root, new PlaneGeometry(1, 1), barMat, 400)
        this.barsFill = new Batch(this.root, new PlaneGeometry(1, 1).translate(0.5, 0, 0), barMat, 400)
        this.barsBack.mesh.renderOrder = 10
        this.barsFill.mesh.renderOrder = 11
        const timber = mat('#9a7a52', 0.9)
        this.poles = new Batch(this.root, new CylinderGeometry(0.06, 0.07, 1, 5).translate(0, 0.5, 0), timber, 800, true)
        this.planks = new Batch(this.root, new BoxGeometry(1, 0.06, 0.3), timber, 800, true)
        this.markers = new Batch(this.root, new RingGeometry(0.7, 1, 24).rotateX(-Math.PI / 2), unlit('#ffffff', {transparent: true, opacity: 0.85, depthWrite: false}), 60)
        const gm = unlit('#5cd65c', {transparent: true, opacity: 0.35, depthWrite: false})
        this.ghostMaterial = unlit('#5cd65c', {transparent: true, opacity: 0.42, depthWrite: false})
        this.ghost = new Mesh(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0), gm)
        this.ghost.visible = false
        this.ghost.userData.userSelectable = false
        this.root.add(this.ghost)
        this.ghostEdge = new Batch(this.root, new BoxGeometry(1, 0.15, 1), unlit('#5cd65c', {transparent: true, opacity: 0.7, depthWrite: false}), 400)
        // the rally flag: a pole and a cloth
        this.rally = new Object3D()
        const pole = new Mesh(new CylinderGeometry(0.05, 0.05, 2.6, 6).translate(0, 1.3, 0), mat('#5a4632'))
        const flag = new Mesh(new BoxGeometry(0.9, 0.55, 0.03).translate(0.45, 2.25, 0), mat('#ffffff', 0.85))
        flag.name = 'flag'
        this.rally.add(pole, flag)
        this.rally.visible = false
        this.root.add(this.rally)
    }

    setCamera(camera: ICamera) {
        this._camQ.copy(camera.quaternion)
    }

    // ── Emitters

    dust(x: number, y: number, z: number, n = 14, radius = 2, colour = '#b8a68a') {
        _c.set(colour)
        for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2, r = Math.random() * radius
            this._smoke.add({x: x + Math.cos(a) * r, y: y + 0.2, z: z + Math.sin(a) * r, vx: Math.cos(a) * (1 + Math.random() * 2), vy: 0.6 + Math.random() * 1.2, vz: Math.sin(a) * (1 + Math.random() * 2),
                age: 0, life: 1.4 + Math.random() * 1.4, s0: 0.8, s1: 2.2 + Math.random() * 1.2, a0: 0.28, r: _c.r, g: _c.g, b: _c.b, grav: -0.1, drag: 1.6})
        }
    }

    /** A ring of dust round a footprint (a rebuild, a new building) */
    dustRing(x: number, y: number, z: number, w: number, d: number, n = 40) {
        for (let i = 0; i < n; i++) {
            const side = i % 4, t = Math.random() - 0.5
            const px = side < 2 ? x + t * w : x + (side === 2 ? -w / 2 : w / 2)
            const pz = side < 2 ? z + (side === 0 ? -d / 2 : d / 2) : z + t * d
            const dx = px - x, dz = pz - z, l = Math.hypot(dx, dz) || 1
            this._smoke.add({x: px, y: y + 0.3, z: pz, vx: dx / l * 2.5, vy: 0.8 + Math.random(), vz: dz / l * 2.5, age: 0, life: 1.6 + Math.random(), s0: 1, s1: 3.5,
                a0: 0.3, r: 0.74, g: 0.68, b: 0.58, grav: -0.15, drag: 1.4})
        }
    }

    chimney(p: Vector3, strength = 1) {
        this._smoke.add({x: p.x + (Math.random() - 0.5) * 0.2, y: p.y, z: p.z + (Math.random() - 0.5) * 0.2, vx: 0.35 + Math.random() * 0.2, vy: 0.9 + Math.random() * 0.4, vz: 0.15,
            age: 0, life: 3.5 + Math.random() * 2, s0: 0.35, s1: 1.8 * strength, a0: 0.16, r: 0.72, g: 0.72, b: 0.74, grav: -0.05, drag: 0.4})
    }

    burn(x: number, y: number, z: number, big: boolean) {
        this._fire.add({x: x + (Math.random() - 0.5) * 1.2, y, z: z + (Math.random() - 0.5) * 1.2, vx: (Math.random() - 0.5) * 0.4, vy: 1.6 + Math.random() * 1.5, vz: (Math.random() - 0.5) * 0.4,
            age: 0, life: 0.6 + Math.random() * 0.5, s0: big ? 1.6 : 1.0, s1: 0.3, a0: 0.9, r: 1, g: 0.45 + Math.random() * 0.2, b: 0.12, grav: -0.5, drag: 0.8})
        if (Math.random() < 0.6) this._smoke.add({x, y: y + 1, z, vx: 0.4, vy: 1.4, vz: 0.1, age: 0, life: 3 + Math.random() * 2, s0: 1, s1: big ? 4.5 : 3, a0: 0.42, r: 0.22, g: 0.2, b: 0.19, grav: -0.05, drag: 0.4})
    }

    chips(x: number, y: number, z: number, colour: string, n = 5) {
        _c.set(colour)
        for (let i = 0; i < n; i++) {
            this._smoke.add({x, y, z, vx: (Math.random() - 0.5) * 3, vy: 1.5 + Math.random() * 2, vz: (Math.random() - 0.5) * 3, age: 0, life: 0.6 + Math.random() * 0.3,
                s0: 0.22, s1: 0.12, a0: 1, r: _c.r, g: _c.g, b: _c.b, grav: 9, drag: 0.5})
        }
    }

    sparks(x: number, y: number, z: number, n = 6) {
        for (let i = 0; i < n; i++) {
            this._fire.add({x, y, z, vx: (Math.random() - 0.5) * 4, vy: 1 + Math.random() * 2.5, vz: (Math.random() - 0.5) * 4, age: 0, life: 0.35 + Math.random() * 0.25,
                s0: 0.25, s1: 0.05, a0: 1, r: 1, g: 0.8, b: 0.45, grav: 8, drag: 1})
        }
    }

    blood(x: number, y: number, z: number) {
        for (let i = 0; i < 5; i++) {
            this._smoke.add({x, y, z, vx: (Math.random() - 0.5) * 2, vy: 1 + Math.random() * 1.5, vz: (Math.random() - 0.5) * 2, age: 0, life: 0.5, s0: 0.25, s1: 0.1, a0: 0.9,
                r: 0.55, g: 0.1, b: 0.08, grav: 7, drag: 0.5})
        }
    }

    splash(x: number, y: number, z: number) {
        for (let i = 0; i < 6; i++) {
            this._smoke.add({x, y, z, vx: (Math.random() - 0.5) * 1.5, vy: 1.5 + Math.random(), vz: (Math.random() - 0.5) * 1.5, age: 0, life: 0.7, s0: 0.3, s1: 0.15, a0: 0.8,
                r: 0.85, g: 0.93, b: 0.98, grav: 6, drag: 0.4})
        }
    }

    /** A gentle glow rising for an age's dawn */
    motes(x: number, y: number, z: number, radius: number, colour: string, n = 30) {
        _c.set(colour)
        for (let i = 0; i < n; i++) {
            const a = Math.random() * Math.PI * 2, r = Math.random() * radius
            this._fire.add({x: x + Math.cos(a) * r, y: y + Math.random() * 2, z: z + Math.sin(a) * r, vx: 0, vy: 1 + Math.random() * 1.5, vz: 0, age: 0, life: 2 + Math.random() * 1.5,
                s0: 0.5, s1: 0.1, a0: 0.8, r: _c.r, g: _c.g, b: _c.b, grav: -0.2, drag: 0.2})
        }
    }

    marker(x: number, y: number, z: number, colour: string) {
        this._markerList.push({x, y, z, t: 0, c: new Color(colour)})
    }

    // ── Per frame

    /** A health bar over a point: `w` wide, `f` full (0..1), coloured */
    bar(x: number, y: number, z: number, w: number, f: number, colour: Color) {
        this.barsBack.push(_m.compose(_v.set(x, y, z), this._camQ, _s.set(w + 0.12, 0.26, 1)), BAR_BACK)
        // the fill starts at the left of the bar, along the camera's right
        const right = _v.set(1, 0, 0).applyQuaternion(this._camQ)
        const sx = x - right.x * w / 2, sy = y - right.y * w / 2 + 0.0, sz = z - right.z * w / 2
        this.barsFill.push(_m.compose(new Vector3(sx, sy, sz), this._camQ, _s.set(Math.max(0.01, w * f), 0.16, 1)), colour)
    }

    ring(x: number, y: number, z: number, r: number, colour: Color) {
        this.rings.push(_m.compose(_v.set(x, y + 0.08, z), _q.identity(), _s.set(r, 1, r)), colour)
    }

    /** A rectangle's outline on the ground (a selected building, the ghost's edge) */
    frame(batch: Batch, x0: number, z0: number, x1: number, z1: number, y: number, colour: Color, t = 0.14) {
        const w = x1 - x0, d = z1 - z0
        batch.push(_m.compose(_v.set((x0 + x1) / 2, y, z0), _q.identity(), _s.set(w, 1, t)), colour)
        batch.push(_m.compose(_v.set((x0 + x1) / 2, y, z1), _q.identity(), _s.set(w, 1, t)), colour)
        batch.push(_m.compose(_v.set(x0, y, (z0 + z1) / 2), _q.identity(), _s.set(t, 1, d)), colour)
        batch.push(_m.compose(_v.set(x1, y, (z0 + z1) / 2), _q.identity(), _s.set(t, 1, d)), colour)
    }

    /** Scaffolding round a footprint up to a height: poles at a spacing, plank decks every 1.8 m */
    scaffold(x0: number, z0: number, x1: number, z1: number, y: number, h: number) {
        if (h < 0.3) return
        const step = 2.2
        const nx = Math.max(1, Math.round((x1 - x0) / step)), nz = Math.max(1, Math.round((z1 - z0) / step))
        const pole = (x: number, z: number) => this.poles.push(_m.compose(_v.set(x, y, z), _q.identity(), _s.set(1, h + 0.6, 1)))
        for (let i = 0; i <= nx; i++) { pole(x0 + (x1 - x0) * i / nx, z0 - 0.4); pole(x0 + (x1 - x0) * i / nx, z1 + 0.4) }
        for (let i = 1; i < nz; i++) { pole(x0 - 0.4, z0 + (z1 - z0) * i / nz); pole(x1 + 0.4, z0 + (z1 - z0) * i / nz) }
        for (let ly = 1.8; ly <= h; ly += 1.8) {
            const py = y + ly
            this.planks.push(_m.compose(_v.set((x0 + x1) / 2, py, z0 - 0.4), _q.identity(), _s.set(x1 - x0 + 0.8, 1, 1)))
            this.planks.push(_m.compose(_v.set((x0 + x1) / 2, py, z1 + 0.4), _q.identity(), _s.set(x1 - x0 + 0.8, 1, 1)))
            this.planks.push(_m.compose(_v.set(x0 - 0.4, py, (z0 + z1) / 2), _q.setFromAxisAngle(UP, Math.PI / 2), _s.set(z1 - z0 + 0.8, 1, 1)))
            this.planks.push(_m.compose(_v.set(x1 + 0.4, py, (z0 + z1) / 2), _q.setFromAxisAngle(UP, Math.PI / 2), _s.set(z1 - z0 + 0.8, 1, 1)))
        }
    }

    arrow(x: number, y: number, z: number, dx: number, dy: number, dz: number) {
        const l = Math.hypot(dx, dy, dz) || 1
        _q.setFromUnitVectors(FWD, _v.set(dx / l, dy / l, dz / l))
        this.arrows.push(_m.compose(new Vector3(x, y, z), _q, _s.set(1, 1, 1)))
    }

    stone(x: number, y: number, z: number) {
        this.stones.push(_m.compose(_v.set(x, y, z), _q.identity(), _s.set(1, 1, 1)))
    }

    update(dt: number) {
        this._smoke.update(dt, this._camQ)
        this._fire.update(dt, this._camQ)
        this._markerList = this._markerList.filter(m => (m.t += dt) < 0.7)
        for (const m of this._markerList) {
            const s = 1.2 * (1 - m.t / 0.7) + 0.2
            this.markers.push(_m.compose(_v.set(m.x, m.y + 0.1, m.z), _q.identity(), _s.set(s, 1, s)), m.c)
        }
        for (const b of [this.arrows, this.stones, this.rings, this.edges, this.barsBack, this.barsFill, this.poles, this.planks, this.markers, this.ghostEdge]) b.flush()
    }
}

const FWD = new Vector3(0, 0, 1)
const BAR_BACK = new Color('#1a1a1a')
