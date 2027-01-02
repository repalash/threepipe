import {Color, ConeGeometry, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial, Object3D, PhysicalMaterial, Quaternion, TetrahedronGeometry, Vector3} from 'threepipe'
import {extent, type Pose} from './motion.js'

// Dust that is knocked up where a thing touches down, and flakes that fly off where stone is worked. Both go by the clock
// of the page, so that they are the same each time.

interface Puff {at: Vector3, v: Vector3, size: number, born: number, life: number, color: Color}
interface Flake {at: Vector3, v: Vector3, spin: Vector3, size: number, born: number, ground: number, color: Color}

const m = new Matrix4(), q = new Quaternion(), p = new Vector3(), s = new Vector3()
const MANY = 900

export class Dust extends Object3D {
    private _puffs: Puff[] = []
    private _flakes: Flake[] = []
    private _now = 0
    private _soft: InstancedMesh
    private _hard: InstancedMesh
    private _seed = 1

    constructor() {
        super()
        const soft = new PhysicalMaterial({color: '#ffffff', roughness: 1, transparent: true, depthWrite: false})
        soft.userData.renderToGBuffer = false
        soft.registerMaterialExtensions([{
            isCompatible: () => true,
            computeCacheKey: 'dust-soft',
            // a cloud: thick in the middle, nothing at its edge, and never dark
            shaderExtender: shader => {
                shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', 'float thick = abs(dot(normalize(vNormal), normalize(vViewPosition)));\noutgoingLight = mix(outgoingLight, diffuseColor.rgb * 1.15, .5);\ndiffuseColor.a *= .075 * pow(smoothstep(.1, 1., thick), 1.7);\n#include <opaque_fragment>')
            },
        }])
        const make = (g: any, material: any) => {
            const o = new InstancedMesh(g, material, MANY)
            o.instanceColor = new InstancedBufferAttribute(new Float32Array(MANY * 3), 3)
            o.frustumCulled = false
            o.count = 0
            this.add(o)
            return o
        }
        this._soft = make(new IcosahedronGeometry(1, 2), soft)
        this._hard = make(new TetrahedronGeometry(1), new PhysicalMaterial({color: '#ffffff', roughness: 0.9}))
        this._hard.castShadow = true
    }

    /** the same numbers every time */
    private _r() { return (this._seed = this._seed * 16807 % 2147483647) / 2147483647 }

    settle() { this._puffs = []; this._flakes = []; this._seed = 1 }

    /** dust from under a thing that has just touched down; more under a heavy one */
    ring(o: Pose, color: Color, much = 1) {
        const half = extent(o), y = o.p.y - half.y + 0.04, round = 4 * (half.x + half.z), n = Math.min(120, Math.round((6 + round * 3.4) * much)), heavy = Math.min(1.5, 0.5 + 0.3 * Math.cbrt(o.s.x * o.s.y * o.s.z))
        for (let k = 0; k < n; k++) {
            const a = (k + this._r()) / n * Math.PI * 2, c = Math.cos(a), d = Math.sin(a), edge = 1 / Math.max(Math.abs(c), Math.abs(d)), go = (0.5 + this._r()) * heavy
            this._puffs.push({at: new Vector3(o.p.x + c * edge * half.x, y, o.p.z + d * edge * half.z), v: new Vector3(c * go, 0.1 + this._r() * 0.25 * heavy, d * go), size: (0.3 + this._r() ** 2 * 0.6) * heavy, born: this._now, life: 0.6 + this._r() * 0.8, color})
        }
        if (this._puffs.length > MANY) this._puffs.splice(0, this._puffs.length - MANY)
    }

    /** smoke that rolls away over the ground from under engines */
    smoke(o: Pose, color: Color, much: number) {
        for (let k = 0; k < 16; k++) {
            const a = this._r() * Math.PI * 2, go = (4 + this._r() * 7) * much
            this._puffs.push({at: new Vector3(o.p.x + Math.cos(a) * 1.2, o.p.y + this._r() * 0.6, o.p.z + Math.sin(a) * 1.2), v: new Vector3(Math.cos(a) * go, 0.5 + this._r() * 1.6, Math.sin(a) * go), size: 1.1 + this._r() * 1.7, born: this._now, life: 1.6 + this._r() * 1.8, color})
        }
        if (this._puffs.length > MANY) this._puffs.splice(0, this._puffs.length - MANY)
    }

    /** a few flakes off a worked block, with a little dust; they fall to `ground` */
    chips(o: Pose, color: Color, n: number, ground: number) {
        const half = extent(o)
        for (let k = 0; k < n; k++) {
            const a = this._r() * Math.PI * 2, c = Math.cos(a), d = Math.sin(a)
            this._flakes.push({at: new Vector3(o.p.x + c * half.x, o.p.y + (this._r() - 0.2) * half.y, o.p.z + d * half.z), v: new Vector3(c * (0.6 + this._r() * 1.3), 0.6 + this._r() * 1.6, d * (0.6 + this._r() * 1.3)), spin: new Vector3(this._r() * 14 - 7, this._r() * 14 - 7, this._r() * 14 - 7), size: 0.025 + this._r() * 0.05, born: this._now, ground, color})
        }
        this._puffs.push({at: o.p.clone(), v: new Vector3(0, 0.25, 0), size: 0.25 + 0.4 * Math.cbrt(o.s.x * o.s.y * o.s.z), born: this._now, life: 0.55, color})
        if (this._flakes.length > MANY) this._flakes.splice(0, this._flakes.length - MANY)
    }

    /** `dt` later; whether anything is still in the air */
    step(dt: number): boolean {
        this._now += dt
        const now = this._now
        this._puffs = this._puffs.filter(o => now - o.born < o.life)
        this._flakes = this._flakes.filter(o => now - o.born < 1.5)
        this._puffs.forEach((o, i) => {
            // the air stops it quickly
            const t = now - o.born, k = t / o.life, slow = (1 - Math.exp(-3.4 * t)) / 3.4, size = o.size * Math.min(1, 0.35 + k * 4) * Math.sqrt(Math.max(0, 1 - k * k))
            this._soft.setMatrixAt(i, m.compose(p.copy(o.at).addScaledVector(o.v, slow), q.identity(), s.set(size, size * 0.5, size)))
            this._soft.setColorAt(i, o.color)
        })
        this._flakes.forEach((o, i) => {
            const t = now - o.born, h = o.at.y - o.ground, down = (o.v.y + Math.sqrt(o.v.y * o.v.y + 19.62 * Math.max(0, h))) / 9.81, fly = Math.min(t, down), slide = Math.max(0, t - down)
            p.copy(o.at).addScaledVector(o.v, fly)
            p.y = Math.max(o.ground + o.size * 0.4, o.at.y + o.v.y * fly - 4.905 * fly * fly) - Math.max(0, slide - 0.8) * 0.15
            const roll = Math.min(0.12, slide * 0.4)
            p.x += o.v.x * roll
            p.z += o.v.z * roll
            q.setFromAxisAngle(s.copy(o.spin).normalize(), o.spin.length() * (fly + roll))
            this._hard.setMatrixAt(i, m.compose(p, q, s.setScalar(o.size)))
            this._hard.setColorAt(i, o.color)
        })
        for (const [o, l] of [[this._soft, this._puffs], [this._hard, this._flakes]] as const) {
            o.count = Math.min(MANY, l.length)
            o.visible = !!l.length
            o.instanceMatrix.needsUpdate = true
            o.instanceColor!.needsUpdate = true
        }
        return !!(this._puffs.length + this._flakes.length)
    }
}

/** Flames under engines: two cones each, the inner one bright, never quite still */
export class Fire extends Object3D {
    private _outer: InstancedMesh
    private _inner: InstancedMesh

    constructor(most = 40) {
        super()
        const make = (color: Color, opacity: number) => {
            const material = new MeshBasicMaterial({color, transparent: true, opacity, depthWrite: false})
            material.toneMapped = false
            const o = new InstancedMesh(new ConeGeometry(0.5, 1, 20, 1, true).rotateX(Math.PI).translate(0, -0.5, 0), material, most)
            o.frustumCulled = false
            o.visible = false
            this.add(o)
            return o
        }
        this._outer = make(new Color(3, 1.1, 0.25), 0.75)
        this._inner = make(new Color(4, 3.4, 2), 0.95)
    }

    draw(engines: readonly Pose[], t: number) {
        const on = Math.min(1, Math.max(0, t) * 3)
        for (const [o, wide, long] of [[this._outer, 1, 1], [this._inner, 0.55, 0.6]] as const) {
            o.visible = on > 0 && !!engines.length
            o.count = engines.length
            engines.forEach((e, i) => {
                const wave = 1 + 0.13 * Math.sin(t * 47 + i * 2.1) + 0.08 * Math.sin(t * 83 + i)
                o.setMatrixAt(i, m.compose(p.set(e.p.x, e.p.y - e.s.y / 2 + 0.05, e.p.z), q.identity(), s.set(e.s.x * 0.92 * wide, e.s.y * 3.2 * long * on * wave, e.s.z * 0.92 * wide)))
            })
            o.instanceMatrix.needsUpdate = true
        }
    }
}
