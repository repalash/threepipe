import {
    AnimationAction, AnimationMixer, BufferGeometry, Color, DataTexture, DirectionalLight2, EquirectangularReflectionMapping, Euler, FloatType, Fog, Group, HemisphereLight2,
    InstancedMesh2, type IObject3D, LinearFilter, LoopOnce, Matrix4, Object3D, PhysicalMaterial, Quaternion, RGBAFormat, SphereGeometry, type ThreeViewer, Vector3,
} from 'threepipe'
import {Assets, type PieceName, type Shape} from './assets.js'
import type {Game, GameEvent, Walker} from './game.js'
import {FLAG} from './level.js'

// What one sees of the game: the world built of the kit's pieces, the hero and the animals with their animations, the camera,
// and the small things that make a jump feel like one (dust, a squash, sparks).

const SKY = {top: '#1f74d8', low: '#8fd0f6', under: '#bfe4f7', glow: '#fff0c4', far: '#8accf5'}
const SUN = new Vector3(-0.42, 0.8, 0.52).normalize()

const hash = (a: number, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s) }
const mix = (a: number, b: number, k: number) => a + (b - a) * k
/** the same way to a value in every frame rate; `k` a second */
const follow = (a: number, b: number, k: number, dt: number) => mix(b, a, Math.exp(-k * dt))
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

/** Many of one piece in one draw */
class Crowd {
    private _list: {matrix: Matrix4}[] = []
    readonly meshes: InstancedMesh2[] = []
    constructor(readonly shape: Shape) {}
    add(x: number, y: number, z: number, {turn = 0, scale = 1 as number | [number, number, number], tilt = 0} = {}) {
        const s = typeof scale === 'number' ? [scale, scale, scale] : scale
        this._list.push({matrix: new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(tilt, turn, 0, 'YXZ')), new Vector3(...s as [number, number, number]))})
        return this._list.length - 1
    }
    build(viewer: ThreeViewer, material: PhysicalMaterial, shadow = true) {
        if (!this._list.length) return
        for (const {geometry, at} of this.shape) {
            const mesh = new InstancedMesh2(geometry as any, material as any, this._list.length)
            this._list.forEach(({matrix}, i) => mesh.setMatrixAt(i, new Matrix4().multiplyMatrices(matrix, at)))
            mesh.castShadow = shadow
            mesh.receiveShadow = true
            mesh.frustumCulled = false
            viewer.scene.addObject(mesh as unknown as IObject3D, {addToRoot: true})
            this.meshes.push(mesh)
        }
    }
    tint(colour: string, strong: number) {
        const c = new Color(colour).multiplyScalar(strong)
        for (const mesh of this.meshes) for (let i = 0; i < mesh.count; i++) mesh.setColorAt(i, c)
    }
    private _m = new Matrix4()
    private _q = new Quaternion()
    private _e = new Euler()
    /** moves one of them */
    set(i: number, x: number, y: number, z: number, turn = 0, sx = 1, sy = sx, roll = 0) {
        this._m.compose(V.set(x, y, z), this._q.setFromEuler(this._e.set(0, turn, roll)), W.set(sx, sy, sx))
        this.meshes.forEach((mesh, k) => { mesh.setMatrixAt(i, M.multiplyMatrices(this._m, this.shape[k].at)); mesh.instanceMatrix.needsUpdate = true })
    }
}
/** the hero, a little larger than the kit has it: it is what one looks at */
const SIZE = 1.12
const V = new Vector3(), W = new Vector3(), M = new Matrix4()

/** A model that is alive: one clip goes over into the next */
class Actor {
    readonly root = new Group()
    readonly mixer: AnimationMixer
    private _actions = new Map<string, AnimationAction>()
    private _now = ''
    constructor(readonly model: IObject3D) {
        this.root.add(model as unknown as Object3D)
        this.mixer = new AnimationMixer(model as unknown as Object3D)
        for (const clip of model.animations) this._actions.set(clip.name, this.mixer.clipAction(clip))
    }
    play(name: string, {speed = 1, fade = 0.12, once = false} = {}) {
        const next = this._actions.get(name)
        if (!next) return
        next.timeScale = speed
        if (this._now === name) return
        const old = this._actions.get(this._now)
        next.reset()
        if (once) { next.setLoop(LoopOnce, 1); next.clampWhenFinished = true }
        if (fade) next.fadeIn(fade)
        next.play()
        if (fade) old?.fadeOut(fade)
        else old?.stop()
        this._now = name
    }
}

/** Dust, sparks and confetti: small things that fly for a moment, from one pool */
class Bits {
    private _bits: {x: number, y: number, z: number, vx: number, vy: number, vz: number, age: number, life: number, size: number, grow: number, fall: number, spin: number}[] = []
    private _next = 0
    readonly mesh: InstancedMesh2
    constructor(viewer: ThreeViewer, geometry: BufferGeometry, material: PhysicalMaterial, readonly count: number) {
        this.mesh = new InstancedMesh2(geometry as any, material as any, count)
        this.mesh.frustumCulled = false
        this.mesh.castShadow = false
        for (let i = 0; i < count; i++) { this.mesh.setMatrixAt(i, ZERO); this.mesh.setColorAt(i, new Color('#ffffff')) }
        viewer.scene.addObject(this.mesh as unknown as IObject3D, {addToRoot: true})
    }
    throw(n: number, x: number, y: number, z: number, o: {speed: number, up?: number, life?: number, size?: number, grow?: number, fall?: number, colours?: string[], flat?: boolean}) {
        for (let i = 0; i < n; i++) {
            const a = (i + Math.random() * 0.8) / n * Math.PI * 2, r = o.speed * (0.55 + Math.random() * 0.6), k = this._next++ % this.count
            this._bits[k] = {x, y, z, vx: Math.cos(a) * r, vy: (o.up ?? 0) * (0.6 + Math.random() * 0.7) + (o.flat ? 0 : Math.sin(a) * r), vz: (o.flat ? Math.sin(a) : (Math.random() - 0.5) * 1.6) * r * 0.7, age: 0, life: (o.life ?? 0.5) * (0.7 + Math.random() * 0.5), size: (o.size ?? 0.14) * (0.7 + Math.random() * 0.6), grow: o.grow ?? 0, fall: o.fall ?? 0, spin: Math.random() * 12 - 6}
            this.mesh.setColorAt(k, C.set(o.colours ? o.colours[i % o.colours.length] : '#ffffff'))
        }
        if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
    }
    tick(dt: number) {
        let any = false
        this._bits.forEach((b, i) => {
            if (!b || b.age > b.life) return
            any = true
            b.age += dt
            const k = b.age / b.life, slow = Math.exp(-2.4 * dt), s = k >= 1 ? 0 : b.size * (b.grow ? (0.5 + b.grow * k) * (1 - k * k) : 1 - k * k)
            b.vx *= slow; b.vz *= slow; b.vy = b.vy * (b.fall ? 1 : slow) - b.fall * dt
            b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt
            this.mesh.setMatrixAt(i, M.compose(V.set(b.x, b.y, b.z), Q.setFromAxisAngle(AXIS, b.spin * b.age), W.setScalar(Math.max(1e-4, s))))
        })
        if (any || this._was) this.mesh.instanceMatrix.needsUpdate = true
        this._was = any
    }
    private _was = false
}
const C = new Color(), Q = new Quaternion(), AXIS = new Vector3(0.4, 0.5, 0.77).normalize(), ZERO = new Matrix4().makeScale(1e-4, 1e-4, 1e-4).setPosition(0, -50, 0)

const STILL: PieceName[] = ['block-grass-large', 'block-grass-large-tall', 'arrow', 'barrel', 'fence-straight', 'fence-broken', 'flowers', 'flowers-tall', 'grass', 'hedge', 'mushrooms', 'plant', 'rocks', 'sign', 'stones', 'tree', 'tree-pine', 'tree-pine-small', 'trap-spikes', 'poles', 'chest']
const MOVING: PieceName[] = ['crate', 'crate-item', 'coin-gold', 'star', 'heart', 'spring', 'saw', 'platform', 'block-moving', 'flag']

export class View {
    readonly assets: Assets
    readonly sun = new DirectionalLight2(0xffeccb, 4.2)
    private _hero!: Actor
    private _pets = new Map<Walker, Actor>()
    private _petModels: {hog: IObject3D[], parrot: IObject3D[]} = {hog: [], parrot: []}
    private _c = new Map<PieceName, Crowd>()
    private _dust!: Bits
    private _sparks!: Bits
    private _shadowSpot!: InstancedMesh2
    // the hero as drawn
    private _turn = Math.PI / 2
    private _squash = 1
    private _squashSpeed = 0
    private _lean = 0
    // the camera
    private _look = new Vector3()
    private _ahead = 0
    private _shake = 0
    private _floor = 0
    private _zoom = 1
    /** when each thing was last hit, for its little move */
    private _bumped = new Map<string, number>()
    private _flying: {x: number, y: number, age: number}[] = []

    constructor(readonly viewer: ThreeViewer, readonly game: Game) { this.assets = new Assets(viewer) }

    async build() {
        const {viewer, game} = this, {scene} = viewer
        // light: a warm sun from the left over the shoulder, a blue sky all round
        this._sky()
        const {sun} = this
        sun.castShadow = true
        sun.position.copy(SUN).multiplyScalar(40)
        sun.lookAt(0, 0, 0)
        scene.addObject(sun, {addToRoot: true})
        scene.addObject(new HemisphereLight2(0xbfe0ff, 0x9fcf8a, 0.8), {addToRoot: true})
        scene.environmentIntensity = 0.55
        ;(scene as any).fog = new Fog(SKY.far, 17, 56)

        await Promise.all([
            this.assets.load([...STILL, ...MOVING]),
            this.assets.model('character-oodi').then(m => { this._hero = new Actor(m) }),
            ...game.level.walkers.map(async(_, i) => { this._petModels.hog[i] = await this.assets.model('animal-hog') }),
            ...game.level.fliers.map(async(_, i) => { this._petModels.parrot[i] = await this.assets.model('animal-parrot') }),
        ])
        const m = this.assets.material
        // (materials here leave the fog out unless told)
        Object.assign(m, {roughness: 0.62, metalness: 0, fog: true})
        scene.addObject(this._hero.root as unknown as IObject3D, {addToRoot: true})
        for (const n of [...STILL, ...MOVING]) this._c.set(n, new Crowd(this.assets.shape(n)))

        this._islands()
        this._things()
        this._distance()
        for (const c of this._c.values()) c.build(viewer, m)
        this._pieces()
        // what hurts is red, so it is never taken for a rock
        for (const n of ['trap-spikes', 'saw'] as const) this._c.get(n)!.tint('#ff4a3d', 3)

        const puff = new PhysicalMaterial({color: '#ffffff', roughness: 1}), shine = new PhysicalMaterial({color: '#ffffff', roughness: 0.4, emissive: new Color('#ffb340'), emissiveIntensity: 0.55})
        puff.userData.disposeOnIdle = shine.userData.disposeOnIdle = false
        this._dust = new Bits(viewer, new SphereGeometry(1, 10, 8), puff, 90)
        const star = this.assets.shape('star')[0]
        this._sparks = new Bits(viewer, (star.geometry.clone() as BufferGeometry).applyMatrix4(star.at).translate(0, -0.18, 0).scale(2.6, 2.6, 2.6), shine, 140)
        this.reset()
    }

    /** The camera at once where it belongs, not travelling there */
    reset() {
        const {game} = this
        this._ahead = 1.6 * this._narrow
        this._squash = 1
        this._squashSpeed = this._lean = 0
        this._hero.play('idle', {fade: 0})
        this._hero.mixer.update(0)
        this._floor = game.y
        this._look.set(game.x + this._ahead, game.y + 1.6, 0)
        this._turn = Math.PI * 0.2
        this._aim()
    }

    // ── the world ────────────────────────────────────────────────────────────────────────────────────────────────────
    private _islands() {
        const flat = this._c.get('block-grass-large')!, tall = this._c.get('block-grass-large-tall')!
        // (room for what stands on them by hand: see _things)
        for (const [x, y, z, r] of [[5, 0, -0.75, 0.5], [36, 2, -0.78, 0.5], [24.9, 0, -0.95, 0.4], [100.4, 3, -0.95, 0.4], [FLAG[0], FLAG[1], -0.35, 0.8], [FLAG[0] + 3, FLAG[1], -0.3, 0.8], ...this.game.level.checkpoints.map(([a, b]) => [a, b, -0.5, 0.6]), ...this.game.level.springs.map(([a, b]) => [a, b, 0, 0.55]), ...this.game.level.spikes.map(([a, b]) => [a, b, 0, 0.75]), ...this.game.level.saws.flatMap(([a, b, w]) => [-w, -w / 3, w / 3, w].map(d => [a + d, b - 0.15, 0, 0.75]))]) this._taken.push({x, y, z, r})
        this.game.level.islands.forEach(([x0, x1, y], n) => {
            const wide = (x1 - x0) / 2
            for (let i = 0; i < wide; i++) {
                const x = x0 + 1 + i * 2, inner = i > 0 && i < wide - 1
                // (the row one walks on is as thick as it is solid; the ones behind hang lower)
                if (inner) tall.add(x, y - 2, 0)
                else flat.add(x, y - 1, 0)
                if (wide > 1) {
                    tall.add(x, y - 2, -2)
                }
            }
            this._garden(x0, x1, y, n)
        })
    }
    private _taken: {x: number, y: number, z: number, r: number}[] = []
    /** What grows behind the way, and a little before it: never on it */
    private _garden(x0: number, x1: number, y: number, n: number) {
        const add = (name: PieceName, x: number, z: number, o = {}) => this._c.get(name)!.add(x, y, z, o), {level} = this.game
        // nothing grows into another thing
        const taken = this._taken, room = (x: number, z: number, r: number) => {
            if (taken.some(t => Math.abs(t.y - y) < 2.4 && (t.x - x) ** 2 + (t.z - z) ** 2 < (t.r + r) ** 2)) return false
            taken.push({x, y, z, r})
            return true
        }
        const free = (x: number, d: number) => ![...level.springs, ...level.spikes, ...level.checkpoints, ...level.saws].some(s => Math.abs(s[0] - x) < d && Math.abs(s[1] - y) < 1.5)
        for (let x = x0 + 0.6; x < x1 - 0.4; x += 0.55) {
            const k = hash(x, n), turn = hash(x, 7) * 6.28, z = -1.35 - hash(x, 3) * 0.7
            if (x1 - x0 < 4) { if (k < 0.5) add('grass', x, -0.62, {turn, scale: 0.8}); continue }
            const grow = 1 + hash(x, 9) * 0.3
            if (k < 0.2 && room(x, -2.3, 0.62 * grow)) add('tree', x, -2.3, {turn, scale: grow})
            else if (k < 0.36 && room(x, -2.3, 0.55 * grow)) add('tree-pine', x, -2.3, {turn, scale: grow})
            else if (k < 0.44 && room(x, z - 0.3, 0.42)) add('tree-pine-small', x, z - 0.3, {turn, scale: 1.1})
            else if (k < 0.52 && room(x, z, 0.44)) add('rocks', x, z, {turn, scale: 0.8 + hash(x, 5) * 0.45})
            else if (k < 0.66 && room(x, z + 0.25, 0.36)) add('flowers-tall', x, z + 0.25, {turn})
            else if (k < 0.76 && room(x, z + 0.2, 0.34)) add('mushrooms', x, z + 0.2, {turn})
            else if (room(x, z + 0.3, 0.36)) add('grass', x, z + 0.3, {turn, scale: 0.9 + hash(x, 5) * 0.35})
            // low things along the front edge
            const f = hash(x, 21)
            if (!room(x + 0.2, 0.72, 0.26)) continue
            if (f < 0.4) add('grass', x + 0.2, 0.74, {turn: turn * 2, scale: 0.55 + hash(x, 23) * 0.25})
            else if (f < 0.56) add('flowers', x + 0.2, 0.66, {turn, scale: 0.62})
            else if (f < 0.64 && free(x, 1)) add('stones', x, 0.2, {turn, scale: 0.8})
        }
    }
    private _things() {
        const add = (name: PieceName, x: number, y: number, z: number, o = {}) => this._c.get(name)!.add(x, y, z, o), {level} = this.game
        add('sign', 5, 0, -0.75, {turn: 0.2, scale: 1.5})
        add('arrow', 36, 2, -0.78, {turn: -0.1, scale: 1.4})
        for (const x of [-3.5, -2.5, -1.5]) add('fence-straight', x, 0, 0.2)
        for (const x of [121.5, 122.5, 123.5, 124.5, 132, 133, 134, 135]) add('fence-straight', x, 3, -1.45, {scale: 1.1})
        add('barrel', 55, -40, 0)
        add('barrel', 24.9, 0, -0.95, {scale: 1.2})
        add('barrel', 100.4, 3, -0.95, {scale: 1.2})
        add('chest', FLAG[0] + 3, FLAG[1], -0.3, {turn: -0.5, scale: 1.9})
        for (const [x, y] of level.spikes) add('trap-spikes', x, y, 0, {scale: [1.25, 1.5, 1.25]})
    }
    /** Islands far behind, and clouds below and all round */
    private _distance() {
        const flat = this._c.get('block-grass-large')!, tall = this._c.get('block-grass-large-tall')!, tree = this._c.get('tree')!, pine = this._c.get('tree-pine')!
        const there: {x0: number, x1: number, y0: number, y1: number}[] = []
        for (let i = 0; i < 60; i++) {
            const z = -15 - hash(i, 2) * 22, x = -18 + i * 2.9 + hash(i, 1) * 3, y = -4 + hash(i, 3) * 9 - z * 0.05, wide = 1 + Math.floor(hash(i, 4) * 3), s = 1.2 + hash(i, 5) * 0.7
            // each in its own part of the sky, so none stands in or before another
            const box = {x0: x - s * 2, x1: x + wide * 2 * s + s, y0: y - 2.6 * s, y1: y + 3.4 * s}
            if (there.some(o => o.x0 < box.x1 && o.x1 > box.x0 && o.y0 < box.y1 && o.y1 > box.y0)) continue
            there.push(box)
            for (let k = 0; k < wide; k++) for (const d of [0, -2 * s]) {
                ;(k && k < wide - 1 ? tall : flat).add(x + k * 2 * s, y - (k && k < wide - 1 ? 2 : 1) * s, z + d, {scale: s})
                const t = hash(i * 7 + k, d)
                if (t < 0.62) (t < 0.32 ? tree : pine).add(x + (k * 2 + (hash(i, k) - 0.5) * 0.5) * s, y, z + d, {turn: t * 40, scale: s * 1.15})
            }
        }
        const ball = new SphereGeometry(1, 20, 14), white = new PhysicalMaterial({color: '#ffffff', roughness: 1, emissive: new Color('#a9d2f5'), emissiveIntensity: 0.4})
        const clouds: Matrix4[] = [], cloud = (x: number, y: number, z: number, s: number, n: number) => {
            for (let k = 0; k < 6; k++) {
                const a = k / 5 - 0.5, r = (1 - a * a * 2.4) * (0.75 + hash(n, k) * 0.35)
                clouds.push(new Matrix4().compose(new Vector3(x + a * s * 3.4, y + r * s * 0.24 * hash(n, k + 9), z + (hash(n, k + 20) - 0.5) * s), new Quaternion(), new Vector3(r * s, r * s * 0.72, r * s)))
            }
        }
        for (let i = 0; i < 46; i++) cloud(-26 + i * 4.2 + hash(i, 31) * 3, -8.6 - hash(i, 32) * 2.4, -2 - hash(i, 33) * 26, 2 + hash(i, 34) * 2.4, i)
        for (let i = 0; i < 22; i++) cloud(-20 + i * 8.4 + hash(i, 41) * 5, 5 + hash(i, 42) * 15, -30 - hash(i, 43) * 22, 1.6 + hash(i, 44) * 2.6, i + 100)
        const mesh = new InstancedMesh2(ball as any, white as any, clouds.length)
        clouds.forEach((c, i) => mesh.setMatrixAt(i, c))
        mesh.castShadow = false
        mesh.receiveShadow = false
        mesh.frustumCulled = false
        this.viewer.scene.addObject(mesh as unknown as IObject3D, {addToRoot: true})
    }
    /** The things that move or go, each at its number in the level */
    private _pieces() {
        const {level} = this.game, {viewer} = this, fresh = (name: PieceName, n: number) => {
            const c = new Crowd(this.assets.shape(name))
            for (let i = 0; i < n; i++) c.add(0, -60, 0)
            c.build(viewer, this.assets.material)
            this._c.set(name, c)
        }
        fresh('coin-gold', level.coins.length)
        fresh('star', level.stars.length)
        fresh('heart', level.hearts.length)
        fresh('crate-item', level.crates.length)
        fresh('crate', level.crates.length)
        fresh('spring', level.springs.length)
        fresh('saw', level.saws.length)
        fresh('platform', level.planks.length * 2)
        fresh('block-moving', level.movers.length * 2)
        fresh('flag', level.checkpoints.length + 1)
        // a soft round shade under the hero, so one sees where a jump comes down
        const shade = new PhysicalMaterial({color: '#17304a', transparent: true, opacity: 0.34, roughness: 1, depthWrite: false})
        this._shadowSpot = new InstancedMesh2(new SphereGeometry(1, 24, 12) as any, shade as any, 1)
        this._shadowSpot.castShadow = this._shadowSpot.receiveShadow = this._shadowSpot.frustumCulled = false
        viewer.scene.addObject(this._shadowSpot as unknown as IObject3D, {addToRoot: true})
    }
    private _sky() {
        const w = 256, h = 128, data = new Float32Array(w * h * 4), top = new Color(SKY.top), low = new Color(SKY.low), under = new Color(SKY.under), glow = new Color(SKY.glow), c = new Color()
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            const up = Math.sin(((y + 0.5) / h - 0.5) * Math.PI), flat = Math.sqrt(1 - up * up), a = ((x + 0.5) / w - 0.5) * Math.PI * 2, s = Math.max(0, Math.cos(a) * flat * SUN.x + up * SUN.y + Math.sin(a) * flat * SUN.z)
            c.copy(low).lerp(up > 0 ? top : under, Math.min(1, Math.pow(Math.abs(up), 0.7) * 1.15)).lerp(glow, Math.pow(s, 10) * 0.6)
            const disc = Math.pow(s, 300) * 5
            data.set([c.r + glow.r * disc, c.g + glow.g * disc, c.b + glow.b * disc, 1], (x + y * w) * 4)
        }
        const t = new DataTexture(data, w, h, RGBAFormat, FloatType)
        t.mapping = EquirectangularReflectionMapping
        t.minFilter = t.magFilter = LinearFilter
        t.needsUpdate = true
        this.viewer.scene.environment = t as any
        this.viewer.scene.background = t as any
    }

    // ── what happens ─────────────────────────────────────────────────────────────────────────────────────────────────
    happen(e: GameEvent) {
        const {x, y} = e
        if ('id' in e) this._bumped.set(e.type + e.id, 0)
        switch (e.type) {
        case 'jump': this._squash = 0.78; this._squashSpeed = 5; this._dust.throw(6, x, y + 0.06, 0.1, {speed: 1.6, up: 0.4, life: 0.4, size: 0.11, grow: 1.1, flat: true}); break
        case 'land':
            this._squashSpeed = -5.5 * e.power - 1.2
            this._dust.throw(Math.round(5 + e.power * 8), x, y + 0.05, 0.1, {speed: 1.4 + e.power * 2, up: 0.35, life: 0.45, size: 0.09 + e.power * 0.07, grow: 1.2, flat: true})
            if (e.power > 0.95) this._shake = 0.08
            break
        case 'step': if (e.power > 0.8) this._dust.throw(2, x - this.game.face * 0.2, y + 0.05, 0.05, {speed: 0.5, up: 0.5, life: 0.35, size: 0.075, grow: 1, flat: true}); break
        case 'turn': this._dust.throw(5, x + this.game.vx * 0.04, y + 0.05, 0.1, {speed: 1.2, up: 0.5, life: 0.4, size: 0.1, grow: 1.2, flat: true}); break
        case 'coin': if (e.id < 0) this._flying.push({x, y, age: 0}); this._sparks.throw(6, x, y, 0.2, {speed: 2, life: 0.4, size: 0.14, colours: ['#ffd23f', '#fff1a8']}); break
        case 'star': this._shake = 0.12; this._sparks.throw(26, x, y, 0.2, {speed: 4.6, up: 1, life: 0.9, size: 0.26, fall: 5, colours: ['#ffd23f', '#fff1a8', '#ff8a5c']}); break
        case 'heart': this._sparks.throw(10, x, y, 0.2, {speed: 2.2, life: 0.6, size: 0.16, colours: ['#ff5a5a', '#ffc0b0']}); break
        case 'spring': this._squash = 1.3; this._squashSpeed = 0; this._shake = 0.07; this._dust.throw(10, x, y + 0.45, 0.1, {speed: 2.4, up: 0.6, life: 0.45, size: 0.11, grow: 1.1, flat: true}); break
        case 'bump': this._shake = 0.05; break
        case 'crumble': this._dust.throw(6, x, y - 0.2, 0.3, {speed: 1.2, life: 0.4, size: 0.09, grow: 1}); break
        case 'stomp': this._shake = 0.13; this._squash = 0.75; this._squashSpeed = 6; this._dust.throw(12, x, y + 0.25, 0.2, {speed: 2.8, up: 0.5, life: 0.45, size: 0.14, grow: 1, flat: true}); this._sparks.throw(7, x, y + 0.5, 0.3, {speed: 3, up: 1, life: 0.5, size: 0.17, colours: ['#ffffff', '#ffd23f']}); break
        case 'checkpoint': this._sparks.throw(22, x, y + 1.2, 0.2, {speed: 3.4, up: 1.6, life: 0.9, size: 0.18, fall: 6, colours: ['#ff5a5a', '#ffd23f', '#5cc8ff', '#7be08a']}); break
        case 'hurt': this._shake = 0.22; this._sparks.throw(9, x, y + 0.5, 0.3, {speed: 3.4, life: 0.45, size: 0.17, colours: ['#ff5a5a', '#ffffff']}); break
        case 'die': this._shake = 0.26; break
        case 'respawn': this.reset(); this._dust.throw(14, x, y + 0.4, 0.2, {speed: 2.2, life: 0.5, size: 0.14, grow: 1.1}); break
        case 'win': this._bumped.set('win', 0); break
        }
    }

    // ── every picture ────────────────────────────────────────────────────────────────────────────────────────────────
    /** `x`, `y`: where the hero is between two steps of the game */
    draw(dt: number, x: number, y: number) {
        const {game} = this, t = game.clock, still = game.hold > 0
        for (const [k, v] of this._bumped) this._bumped.set(k, v + dt)
        this._drawHero(still ? dt * 0.15 : dt, x, y)
        this._drawPets(still ? 0 : dt)
        this._drawThings(t, dt)
        this._dust.tick(dt)
        this._sparks.tick(dt)
        if (game.state === 'won' && Math.floor(game.since * 5) !== Math.floor((game.since - dt) * 5) && game.since < 3.2)
            this._sparks.throw(9, FLAG[0] + 1.4 + (Math.random() - 0.5) * 5, FLAG[1] + 4 + Math.random(), 0.4, {speed: 1.8, up: 1, life: 1.6, size: 0.2, fall: 4.5, colours: ['#ff5a5a', '#ffd23f', '#5cc8ff', '#7be08a', '#c58bff']})
        this._follow(dt, x, y)
    }
    private _drawHero(dt: number, x: number, y: number) {
        const {game} = this, h = this._hero, run = Math.abs(game.vx), dead = game.state === 'dead', won = game.state === 'won'
        if (dead) h.play('die', {once: true, fade: 0.06})
        else if (won && game.ground) h.play(game.since < 0.35 ? 'idle' : 'emote-yes', {speed: 1.2})
        else if (!game.ground) h.play(game.vy > 1 ? 'jump' : 'fall', {fade: game.vy > 1 ? 0.05 : 0.16})
        else if (run > 3.4) h.play('sprint', {speed: 0.65 + run / 6.4 * 0.75, fade: 0.1})
        else if (run > 0.35) h.play('walk', {speed: 0.7 + run * 0.42, fade: 0.1})
        else h.play('idle', {fade: 0.18})
        h.mixer.update(dt)
        // turned to where it goes, a little to the one who plays, so the face shows
        const to = won && game.ground ? 0.1 : dead ? 0.2 : game.face * Math.PI * (run > 0.4 || !game.ground ? 0.31 : 0.2)
        this._turn = follow(this._turn, to, 17, dt)
        this._lean = follow(this._lean, clamp((game.ground ? game.vx * 0.022 : game.vx * 0.012) * -1, -0.16, 0.16), 12, dt)
        // a spring from 1: squashed on the ground, drawn out in the air
        const goal = game.ground || dead ? 1 : clamp(1 + Math.abs(game.vy) * 0.011, 1, 1.13)
        this._squashSpeed += ((goal - this._squash) * 340 - this._squashSpeed * 19) * dt
        this._squash = clamp(this._squash + this._squashSpeed * dt, 0.62, 1.32)
        const s = this._squash, wide = 1 / Math.sqrt(s)
        h.root.position.set(x, y, dead ? 0.9 : 0.12)
        h.root.rotation.set(0, this._turn, this._lean, 'ZYX')
        h.root.scale.set(wide * SIZE, s * SIZE, wide * SIZE)
        h.root.visible = !(game.safe > 0 && game.state === 'play' && game.since > 0.2 && Math.floor(game.safe * 14) % 2 === 1)
        // the round shade on whatever is below
        let floor = -99
        for (const o of game.solids) if (!o.off && x > o.x0 - 0.2 && x < o.x1 + 0.2 && o.y1 <= y + 0.05) floor = Math.max(floor, o.y1)
        const high = clamp((y - floor) / 5, 0, 1), r = dead || floor < -90 ? 1e-4 : mix(0.34, 0.2, high)
        this._shadowSpot.setMatrixAt(0, M.compose(V.set(x, floor + 0.012, 0.12), Q.identity(), W.set(r, 0.006, r * 0.8)))
        this._shadowSpot.instanceMatrix.needsUpdate = true
    }
    private _drawPets(dt: number) {
        const {game} = this
        let hog = 0, parrot = 0
        for (const w of game.walkers) {
            const model = w.fly ? this._petModels.parrot[parrot++] : this._petModels.hog[hog++]
            let a = [...this._pets.values()].find(p => p.model === model)
            if (!a) { a = new Actor(model); a.root.userData.turn = -1.3; this.viewer.scene.addObject(a.root as unknown as IObject3D, {addToRoot: true}) }
            if (!this._pets.has(w)) { for (const [k, p] of this._pets) if (p === a) this._pets.delete(k); this._pets.set(w, a) }
            const {root} = a
            root.visible = !w.gone
            if (w.gone) continue
            a.play(w.fly ? 'run' : 'walk', {speed: w.fly ? 1.6 : 1.15})
            a.mixer.update(w.flat ? 0 : dt)
            root.userData.turn = follow(root.userData.turn, w.face * 1.22, 9, dt)
            const f = w.flat ? clamp(w.flat / 0.07, 0, 1) : 0, out = w.flat > 0.32 ? 1 - (w.flat - 0.32) / 0.23 : 1, size = w.fly ? 0.44 : 0.5
            root.position.set(w.x, w.y + (w.fly ? 0 : 0), 0)
            root.rotation.y = root.userData.turn
            root.scale.set(size * mix(1, 1.35, f) * out, size * mix(1, 0.22, f) * out, size * mix(1, 1.35, f) * out)
        }
    }
    private _since(key: string) { return this._bumped.get(key) ?? 99 }
    private _drawThings(t: number, dt: number) {
        const {game} = this, {level} = game, c = (n: PieceName) => this._c.get(n)!, x0 = this._look.x - 16, x1 = this._look.x + 16, gone = -60
        level.coins.forEach(([x, y], i) => { if (x < x0 || x > x1) return; const off = game.coins.has(i); c('coin-gold').set(i, x, off ? gone : y - 0.3 + Math.sin(t * 2.6 + x * 0.7) * 0.05, 0.05, t * 2.6 + x * 0.35, 1.45) })
        level.stars.forEach(([x, y], i) => c('star').set(i, x, game.stars.has(i) ? gone : y - 0.42 + Math.sin(t * 2 + i) * 0.09, 0.05, Math.sin(t * 1.6 + i) * 0.7, 2.2))
        level.hearts.forEach(([x, y], i) => { const beat = 1 + Math.max(0, Math.sin(t * 6)) * 0.07; c('heart').set(i, x, game.hearts.has(i) ? gone : y - 0.28, 0.05, Math.sin(t * 1.4) * 0.5, 1.55 * beat) })
        level.crates.forEach(([x, y], i) => {
            const b = this._since('bump' + i), up = b < 0.24 ? Math.sin(b / 0.24 * Math.PI) * 0.26 : 0, used = game.crates.has(i) && b > 0.1
            c('crate-item').set(i, x, used ? gone : y + up, 0, 0, 1.8)
            c('crate').set(i, x, used ? y + up : gone, 0, 0, 1.8)
        })
        level.springs.forEach(([x, y], i) => { const b = this._since('spring' + i), k = b < 0.9 ? 1 + Math.cos(b * 26) * Math.exp(-b * 6) * 0.75 : 1; c('spring').set(i, x, y, 0, 0, 1.25, 1.1 * k) })
        level.saws.forEach((_, i) => { const [x, y] = game.saw(i); c('saw').set(i, x, y, 0, 0, 1.2, 1.2, -t * 9) })
        for (const s of game.solids) {
            if (s.kind === 'mover') for (const k of [0, 1]) c('block-moving').set(s.id * 2 + k, s.x0 + (s.x1 - s.x0) * (k ? 0.75 : 0.25), s.y1 - 0.42, 0, 0, 1, 1.4)
            if (s.kind === 'plank') {
                const on = game.planks.get(s.id), fall = on !== undefined && on > 0.62 ? (on - 0.62) ** 2 * 16 : 0, shake = on !== undefined && on < 0.62 ? Math.sin(on * 70) * 0.03 : 0, back = on !== undefined && on > 2.8 ? (on - 2.8) / 0.4 : 1
                for (const k of [0, 1]) c('platform').set(s.id * 2 + k, s.x0 + 0.475 + k * 0.95 + shake, on !== undefined && on > 2.8 ? s.y1 - 0.3 * 1 : s.y1 - 0.3 - fall, 0, 0, on !== undefined && on > 2.8 ? 0.95 * back : 0.95, on !== undefined && on > 2.8 ? 1.45 * back : 1.45)
            }
        }
        level.checkpoints.forEach(([x, y], i) => { const on = i <= game.checkpoint, b = this._since('checkpoint' + i), k = b < 0.8 ? 1 + Math.sin(b * 18) * Math.exp(-b * 5) * 0.25 : 1; c('flag').set(i, x, y, -0.5, on ? Math.sin(t * 3) * 0.18 : 1.9, 1.7, 1.7 * k) })
        c('flag').set(level.checkpoints.length, FLAG[0], FLAG[1], -0.35, Math.sin(t * 2.4) * 0.16, 2.6, 2.9)
        // coins out of crates
        this._flying = this._flying.filter(f => (f.age += dt) < 0.45)
        this._flying.forEach(f => { if (f.age - dt < dt) this._sparks.throw(1, f.x, f.y, 0.3, {speed: 0.1, up: 5, life: 0.6, size: 0.4, fall: 12, colours: ['#ffd23f']}) })
    }

    private _follow(dt: number, x: number, y: number) {
        const {game} = this
        this._shake = Math.max(0, this._shake - dt * 0.55)
        // (it stays where it happened)
        if (game.state === 'dead') { this._aim(); return }
        // ahead of the one who runs, and up only when there is ground up there: a jump does not rock the picture
        this._ahead = follow(this._ahead, game.state === 'won' ? 1.2 : (clamp(game.vx * 0.42, -2.4, 2.4) + game.face * 0.7) * this._narrow, game.state === 'won' ? 2 : 1.9, dt)
        if (game.ground) this._floor = y
        else if (y > this._floor + 3.1) this._floor = y - 3.1
        else if (y < this._floor) this._floor = y
        const px = x + this._ahead, py = Math.max(-1.6, this._floor) + 1.55
        this._look.x = follow(this._look.x, px, 9, dt)
        this._look.y = follow(this._look.y, py, game.vy < -8 ? 9 : 4.2, dt)
        this._zoom = follow(this._zoom, game.state === 'won' ? 0.7 : 1, 1.6, dt)
        this._aim()
    }
    private get _aspect() { const {canvas} = this.viewer; return canvas.clientWidth / Math.max(1, canvas.clientHeight) }
    /** less far ahead where the picture is narrow, or the hero would stand at its edge */
    private get _narrow() { return clamp(this._aspect, 0.3, 1) }
    private _aim() {
        const cam = this.viewer.scene.mainCamera, aspect = this._aspect, t = performance.now() / 1000
        // (a phone held upright sees as wide as it can: from further off)
        const far = 13.6 * this._zoom * clamp(1.25 / aspect, 1, 1.9), s = this._shake, sx = Math.sin(t * 61) * s, sy = Math.cos(t * 53) * s
        cam.position.set(this._look.x - 1.1 + sx, this._look.y + 2.1 * this._zoom + sy, far)
        cam.target.set(this._look.x + sx * 0.5, this._look.y + sy * 0.5, 0)
        cam.lookAt(cam.target)
        cam.setDirty()
    }
}
