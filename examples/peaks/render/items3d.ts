import {
    AdditiveBlending,
    BoxGeometry,
    BufferGeometry,
    CanvasTexture,
    Color,
    CylinderGeometry,
    ExtrudeGeometry,
    InstancedMesh,
    LatheGeometry,
    Matrix4,
    Mesh,
    PlaneGeometry,
    mergeGeometries,
    Object3D,
    PhysicalMaterial,
    Quaternion,
    Shape,
    SphereGeometry,
    UnlitMaterial,
    RepeatWrapping,
    SRGBColorSpace,
    ThreeViewer,
    TorusGeometry,
    Vector2,
    Vector3,
} from 'threepipe'
import {Batch, palette, Part} from '../vehicle/geo.js'
import {rng} from '../track/procedural.js'
import type {CoinValue, TrackItems} from '../track/items.js'
import type {TrackProfile} from '../track/profile.js'

const VALUES: CoinValue[] = [5, 25, 100, 500]
/** All coins are gold; the value shows in the size and the shade (pale, yellow, deep, red gold). */
const STYLE: Record<CoinValue, {color: string, size: number, rough: number}> = {
    5: {color: '#f0cf7a', size: 0.3, rough: 0.2},
    25: {color: '#ffd35a', size: 0.34, rough: 0.18},
    100: {color: '#ffbe3a', size: 0.38, rough: 0.16},
    500: {color: '#ff9e5e', size: 0.48, rough: 0.14},
}

/**
 * A coin facing +z: a disc with a raised, rounded rim and a reeded (milled) edge, a five-pointed star in a ring of
 * beads on both faces.
 */
function coinGeometry() {
    const prof = [new Vector2(0, 0.06), new Vector2(0.66, 0.06), new Vector2(0.72, 0.075), new Vector2(0.78, 0.115), new Vector2(0.86, 0.13),
        new Vector2(0.94, 0.12), new Vector2(0.99, 0.09), new Vector2(1, 0.05),
        new Vector2(1, -0.05), new Vector2(0.99, -0.09), new Vector2(0.94, -0.12), new Vector2(0.86, -0.13), new Vector2(0.78, -0.115),
        new Vector2(0.72, -0.075), new Vector2(0.66, -0.06), new Vector2(0, -0.06)]
    const disc = new LatheGeometry(prof, 72).rotateX(Math.PI / 2)
    // reeding: the edge ring (radius 1) pushed in and out around the circumference
    {
        const p = disc.attributes.position
        for (let i = 0; i < p.count; i++) {
            const x = p.getX(i), y = p.getY(i), r = Math.hypot(x, y)
            if (r < 0.985) continue
            const a = Math.atan2(y, x), k = 1 + 0.018 * Math.sign(Math.sin(a * 36))
            p.setXY(i, x * k, y * k)
        }
        disc.computeVertexNormals()
    }
    const beads: BufferGeometry[] = []
    for (let i = 0; i < 20; i++) {
        const a = i / 20 * Math.PI * 2
        for (const z of [0.06, -0.06]) {
            const b = new SphereGeometry(0.035, 6, 4).scale(1, 1, 0.6).translate(Math.cos(a) * 0.62, Math.sin(a) * 0.62, z)
            beads.push(b.toNonIndexed())
        }
    }
    const star = new Shape()
    for (let i = 0; i < 10; i++) {
        const a = Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? 0.26 : 0.6
        if (i) star.lineTo(Math.cos(a) * rr, Math.sin(a) * rr)
        else star.moveTo(Math.cos(a) * rr, Math.sin(a) * rr)
    }
    const st = new ExtrudeGeometry(star, {depth: 0.04, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2})
    const front = st.clone().translate(0, 0, 0.05)
    const back = st.clone().rotateY(Math.PI).translate(0, 0, -0.05)
    const all = [disc.toNonIndexed(), front.toNonIndexed(), back.toNonIndexed(), ...beads]
    for (const g of all) for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k)
    return mergeGeometries(all)!
}

/** A red jerry can with a handle and a cap, base at the origin, about 0.6 m tall. */
function fuelCan(m: {red: Part, cap: Part, white: Part}): Batch {
    const b = new Batch()
    const s = new Shape()
    const w = 0.42, h = 0.56, r = 0.05
    s.moveTo(-w / 2 + r, 0)
    s.lineTo(w / 2 - r, 0); s.quadraticCurveTo(w / 2, 0, w / 2, r)
    s.lineTo(w / 2, h - 0.12); s.lineTo(w / 2 - 0.12, h); s.lineTo(-w / 2 + r, h)
    s.quadraticCurveTo(-w / 2, h, -w / 2, h - r); s.lineTo(-w / 2, r); s.quadraticCurveTo(-w / 2, 0, -w / 2 + r, 0)
    b.add(new ExtrudeGeometry(s, {depth: 0.2, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.025, bevelSegments: 3}), m.red, [0, 0, -0.1])
    // pressed X on the side
    for (const a of [0.85, -0.85]) b.add(new BoxGeometry(0.5, 0.035, 0.02), m.red, [0, 0.27, 0.135], [0, 0, a])
    b.add(new TorusGeometry(0.07, 0.022, 8, 16, Math.PI), m.red, [-0.08, h + 0.02, 0], [0, 0, 0])
    b.add(new CylinderGeometry(0.045, 0.05, 0.08, 14), m.cap, [0.14, h + 0.02, 0], [0, 0, -0.6])
    b.add(new BoxGeometry(0.2, 0.08, 0.005), m.white, [0, 0.12, 0.138])
    return b
}

function checkerTexture() {
    const c = document.createElement('canvas')
    c.width = 256
    c.height = 64
    const g = c.getContext('2d')!
    for (let y = 0; y < 4; y++) for (let x = 0; x < 16; x++) {
        g.fillStyle = (x + y) % 2 ? '#111' : '#f4f4f4'
        g.fillRect(x * 16, y * 16, 16, 16)
    }
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    t.wrapS = t.wrapT = RepeatWrapping
    return t
}

/** A soft four-pointed star with a glow, white on black (drawn additively). */
function starTexture() {
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d')!
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    r.addColorStop(0, 'rgba(255,255,255,1)')
    r.addColorStop(0.15, 'rgba(255,240,200,0.8)')
    r.addColorStop(0.5, 'rgba(255,200,120,0.12)')
    r.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = r
    g.fillRect(0, 0, 64, 64)
    g.globalCompositeOperation = 'lighter'
    for (const [w, h] of [[30, 2.2], [2.2, 30]]) {
        const lg = g.createRadialGradient(32, 32, 0, 32, 32, Math.max(w, h))
        lg.addColorStop(0, 'rgba(255,255,255,1)')
        lg.addColorStop(1, 'rgba(255,255,255,0)')
        g.fillStyle = lg
        g.beginPath()
        g.ellipse(32, 32, w, h, 0, 0, Math.PI * 2)
        g.fill()
    }
    const t = new CanvasTexture(c)
    t.colorSpace = SRGBColorSpace
    return t
}

/**
 * Glints that burst from a coin when it is taken: additive star sprites flying out and fading, bright enough for the
 * bloom. One draw (main pass only, as a transparent), none while nothing sparkles.
 */
class Sparkles {
    private _im: InstancedMesh
    private _parts: {x: number, y: number, z: number, vx: number, vy: number, vz: number, age: number, life: number, size: number, spin: number}[] = []
    private _m = new Matrix4()
    private _q = new Quaternion()
    private _s = new Vector3()
    private _p = new Vector3()
    private _c = new Color()
    private _z = new Vector3(0, 0, 1)

    constructor(viewer: ThreeViewer) {
        const mat = new UnlitMaterial({color: '#ffffff', transparent: true, depthWrite: false, blending: AdditiveBlending})
        mat.map = starTexture()
        mat.name = 'Sparkles'
        mat.toneMapped = false
        this._im = new InstancedMesh(new PlaneGeometry(1, 1), mat, 256)
        this._im.count = 0
        this._im.visible = false
        this._im.frustumCulled = false
        this._im.castShadow = false
        this._im.userData.__keepShadowDef = true // threepipe sets castShadow on add otherwise
        this._im.name = 'Sparkles'
        this._im.renderOrder = 3
        this._im.setColorAt(0, new Color())
        viewer.scene.addObject(this._im as any)
    }

    burst(x: number, y: number, big: boolean) {
        // seeded by the coin's place: a filmed run sparkles the same every time
        const rand = rng(Math.round(x * 100 + y * 7))
        const n = big ? 16 : 9
        for (let i = 0; i < n && this._parts.length < 256; i++) {
            const a = rand() * Math.PI * 2, v = (big ? 2.4 : 1.6) * (0.5 + rand())
            this._parts.push({x, y, z: 1.3, vx: Math.cos(a) * v, vy: Math.sin(a) * v + 0.8, vz: (rand() - 0.3) * v * 0.5,
                age: 0, life: 0.35 + rand() * 0.3, size: (big ? 0.5 : 0.32) * (0.6 + 0.6 * rand()), spin: rand() * 6})
        }
        // a flash where the coin was
        this._parts.push({x, y, z: 1.35, vx: 0, vy: 0, vz: 0, age: 0, life: 0.22, size: big ? 1.8 : 1.1, spin: 0})
    }

    update(dt: number) {
        let n = 0
        for (let i = this._parts.length - 1; i >= 0; i--) {
            const p = this._parts[i]
            p.age += dt
            if (p.age >= p.life) { this._parts[i] = this._parts[this._parts.length - 1]; this._parts.pop(); continue }
            p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt
            p.vx *= 1 - 3 * dt; p.vy = p.vy * (1 - 3 * dt) - 1.5 * dt
            const t = p.age / p.life
            const k = p.size * (p.vx === 0 && p.vy === 0 ? 0.4 + t : 1 - 0.5 * t)
            this._q.setFromAxisAngle(this._z, p.spin + p.age * 4)
            this._im.setMatrixAt(n, this._m.compose(this._p.set(p.x, p.y, p.z), this._q, this._s.set(k, k, k)))
            // HDR gold, fading out (additive: darker is more transparent)
            const f = (1 - t) * (1 - t) * 4
            this._im.setColorAt(n, this._c.setRGB(f * 1.0, f * 0.8, f * 0.45))
            n++
        }
        this._im.count = n
        this._im.visible = n > 0
        if (n) {
            this._im.instanceMatrix.needsUpdate = true
            if (this._im.instanceColor) this._im.instanceColor.needsUpdate = true
        }
    }

    dispose() {
        this._im.removeFromParent()
    }
}

/**
 * Coins, fuel cans and the finish gate in 3D. Coins are one instanced mesh per value (copper 5s, silver 25s, gold
 * 100s, big rose-gold 500s) that spin on their vertical axis; a taken coin flies up and shrinks. Only the items near
 * the camera are drawn.
 */
export class ItemsView {
    private _coins: InstancedMesh
    private _cans: InstancedMesh
    private _gate?: Object3D
    private _flags: {x: number, root: Object3D, cloth: PhysicalMaterial, on?: boolean}[] = []
    private _m = new Matrix4()
    private _q = new Quaternion()
    private _s = new Vector3()
    private _p = new Vector3()
    private _up = new Vector3(0, 1, 0)
    private _zAxis = new Vector3(0, 0, 1)
    private _first = 0
    private _tints = new Map<CoinValue, Color>(VALUES.map(v => [v, new Color(STYLE[v].color)]))
    private _sparkles: Sparkles
    private _sparkled = new WeakSet<object>()
    private _lastTime = NaN

    constructor(readonly viewer: ThreeViewer, readonly items: TrackItems, readonly profile: TrackProfile, markers?: {checkpoints: Set<number>, finish: boolean}) {
        // all coins in one instanced mesh, the value as the instance colour and size (one draw call per pass)
        const mat = new PhysicalMaterial({color: '#ffffff', metalness: 1, roughness: 0.17, clearcoat: 0.6, clearcoatRoughness: 0.08})
        mat.envMapIntensity = 2.2
        mat.name = 'Coins'
        this._coins = new InstancedMesh(coinGeometry(), mat, 512)
        this._coins.count = 0
        this._coins.castShadow = true
        this._coins.receiveShadow = true
        this._coins.frustumCulled = false
        this._coins.name = 'Coins'
        this._coins.setColorAt(0, new Color())
        viewer.scene.addObject(this._coins as any)
        this._sparkles = new Sparkles(viewer)
        const pal = palette()
        const red = {mat: pal.paint, color: '#d42416'}
        const can = fuelCan({red, cap: {mat: pal.paint, color: '#2a2a2a'}, white: {mat: pal.paint, color: '#f2f2f2'}})
        this._cans = new InstancedMesh(can.geometries().get(pal.paint)!, pal.paint, 4)
        this._cans.count = 0
        this._cans.castShadow = true
        this._cans.receiveShadow = true
        this._cans.frustumCulled = false
        this._cans.name = 'Fuel cans'
        viewer.scene.addObject(this._cans as any)
        if (profile.finishX !== undefined) this._gate = this._buildGate(profile.finishX, !markers?.finish)
        for (const x of items.checkpoints) {
            if (!markers?.checkpoints.has(x)) this._flags.push(this._buildFlag(x))
        }
    }

    /** A checkpoint: a pole behind the road with a pennant, orange until the car passes it, then green. */
    private _buildFlag(x: number) {
        const b = new Batch()
        const pal = palette()
        b.add(new CylinderGeometry(0.05, 0.06, 3.4, 10), {mat: pal.metal, color: '#d9d9d9'}, [0, 1.7, -2.6])
        b.add(new CylinderGeometry(0.22, 0.26, 0.12, 14), {mat: pal.paint, color: '#3a3a3a'}, [0, 0.06, -2.6])
        b.add(new LatheGeometry([new Vector2(0, 0), new Vector2(0.09, 0), new Vector2(0, 0.1)], 12), {mat: pal.metal, color: '#e8c25a'}, [0, 3.4, -2.6])
        const root = b.build('Checkpoint ' + x)
        // the pennant: a waved strip, double sided
        const cloth = new PhysicalMaterial({color: new Color('#ff7a1a'), roughness: 0.75, side: 2})
        cloth.name = 'Checkpoint pennant'
        const g = new PlaneGeometry(1.3, 0.8, 12, 1)
        const pos = g.attributes.position
        for (let i = 0; i < pos.count; i++) {
            const u = (pos.getX(i) + 0.65) / 1.3
            pos.setZ(i, 0.12 * Math.sin(u * 5.5) * u)
            pos.setY(i, pos.getY(i) * (1 - 0.55 * u))
        }
        g.computeVertexNormals()
        const m = new Mesh(g, cloth)
        m.position.set(0.68, 2.95, -2.6)
        m.castShadow = true
        m.receiveShadow = true
        root.add(m)
        root.position.set(x, this.profile.height(x), 0)
        this.viewer.scene.addObject(root as any)
        return {x, root, cloth}
    }

    /** Colours the checkpoints up to x as passed. */
    passed(x: number) {
        for (const f of this._flags) {
            const on = f.x <= x
            if (f.on === on) continue
            f.on = on
            f.cloth.color.set(on ? 0x3ccf4e : 0xff7a1a)
            f.cloth.setDirty?.()
        }
    }

    /** The finish: a chequered banner on two poles behind the road, facing the camera, and a chequered line across it. */
    private _buildGate(x: number, overhead: boolean) {
        const b = new Batch()
        const banner = new PhysicalMaterial({color: new Color('#ffffff'), roughness: 0.6})
        banner.map = checkerTexture()
        const y = this.profile.height(x)
        if (overhead) {
            const pole = new PhysicalMaterial({color: new Color('#e6e6e6'), roughness: 0.3, metalness: 0.8})
            for (const dx of [-2.2, 2.2]) b.add(new CylinderGeometry(0.07, 0.08, 4.6, 12), pole, [dx, 2.3, -3.2])
            b.add(new BoxGeometry(4.6, 1, 0.05), banner, [0, 3.9, -3.2])
        }
        b.add(new BoxGeometry(0.8, 0.03, 3.4), banner, [0, 0.02, 0])
        const g = b.build('Finish gate')
        g.position.set(x, y, 0)
        this.viewer.scene.addObject(g as any)
        // map the chequer on the banner's front face and on the line
        g.traverse((o: any) => {
            if (!o.isMesh || o.material !== banner) return
            const pos = o.geometry.attributes.position, uv = o.geometry.attributes.uv
            for (let i = 0; i < pos.count; i++) {
                const py = pos.getY(i)
                if (py > 1) uv.setXY(i, (pos.getX(i) + 2.3) / 4.6, (py - 3.4))
                else uv.setXY(i, (pos.getX(i) + 0.4) / 0.8, (pos.getZ(i) + 1.7) / 3.4 * 2)
            }
            uv.needsUpdate = true
        })
        return g
    }

    update(camX: number, time: number) {
        const dt = isNaN(this._lastTime) ? 0 : Math.max(0, Math.min(0.1, time - this._lastTime))
        this._lastTime = time
        this._sparkles.update(dt)
        const coins = this.items.coins
        // coins are generated in x order: start from the first one near the camera
        while (this._first > 0 && coins[this._first - 1].x > camX - 30) this._first--
        while (this._first < coins.length && coins[this._first].x < camX - 30) this._first++
        let n = 0
        for (let ci = this._first; ci < coins.length && n < 512; ci++) {
            const c = coins[ci]
            if (c.x > camX + 45) break
            let k = 1, dy = 0
            if (c.taken && !this._sparkled.has(c)) {
                this._sparkled.add(c)
                this._sparkles.burst(c.x, c.y, c.value >= 100)
            }
            if (c.taken) {
                const t = (time - (c.takenAt ?? time)) / 0.35
                if (t >= 1) continue
                k = 1 - t
                dy = 1.5 * t
            }
            const st = STYLE[c.value]
            this._q.setFromAxisAngle(this._up, time * 2.6 + c.x * 0.35 + (c.taken ? time * 20 : 0))
            this._s.setScalar(st.size * k)
            this._p.set(c.x, c.y + dy + 0.05 * Math.sin(time * 2 + c.x), 0)
            this._coins.setMatrixAt(n, this._m.compose(this._p, this._q, this._s))
            this._coins.setColorAt(n, this._tints.get(c.value)!)
            n++
        }
        this._coins.count = n
        this._coins.instanceMatrix.needsUpdate = true
        if (this._coins.instanceColor) this._coins.instanceColor.needsUpdate = true
        let ci = 0
        for (const f of this.items.fuel) {
            if (f.x < camX - 30 || f.x > camX + 45 || ci >= 4) continue
            let k = 1
            if (f.taken) {
                const t = (time - (f.takenAt ?? time)) / 0.4
                if (t >= 1) continue
                k = 1 - t
            }
            this._q.setFromAxisAngle(this._zAxis, Math.atan(this.profile.slope(f.x)))
            this._p.set(f.x, f.y - 0.03 + (1 - k) * 1.2, 0.1)
            this._cans.setMatrixAt(ci++, this._m.compose(this._p, this._q, this._s.setScalar(1.15 * k)))
        }
        this._cans.count = ci
        this._cans.instanceMatrix.needsUpdate = true
    }

    dispose() {
        this._coins.removeFromParent()
        this._cans.removeFromParent()
        this._sparkles.dispose()
        this._gate?.removeFromParent()
        for (const f of this._flags) f.root.removeFromParent()
    }

    get finishGate() {
        return this._gate
    }
}
