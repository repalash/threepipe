import {type BatchedMesh, Box3, Color, DynamicDrawUsage, IcosahedronGeometry, InstancedMesh, Matrix4, Object3D, PhysicalMaterial, Quaternion, type ThreeViewer, Vector3} from 'threepipe'
import {instancesOf} from './batch.js'
import {bit, ITEM} from '../view/figure-rig.js'
import type {FigureCrowds} from '../view/figures.js'

// The wait as a building site: a building goes up piece by piece from the ground (Rise), builders hammer round it with
// little puffs of dust (Crew), and a line says what they are at, from the files that are really coming (Work).

const {sin, cos, PI, min, max, random, floor, abs} = Math, tau = PI * 2
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const clamp = (v: number) => min(1, max(0, v))
/** out, a little past the end, and back */
const pop = (t: number) => t >= 1 ? 1 : 1 + 2.3 * (t - 1) ** 3 + 1.3 * (t - 1) ** 2

interface Part {mesh: BatchedMesh, i: number, at: number, matrix: Matrix4, foot: Vector3, now: number}

/** An object of batched meshes shown from the ground up: set(0) nothing of it, set(1) all of it */
export class Rise {
    private _parts: Part[] = []
    private _whole: boolean
    private _last = -1

    constructor(readonly object: Object3D, private _down = false) {
        const all: Part[] = []
        let y0 = Infinity, y1 = -Infinity
        object.traverse(o => {
            const mesh = o as BatchedMesh
            if (!(mesh as any).isBatchedMesh) return
            const boxes: Vector3[][] = []
            for (const [i, id] of instancesOf(mesh).entries()) {
                const matrix = mesh.getMatrixAt(i, new Matrix4()) as Matrix4, b = boxes[id] ??= (() => { const x = mesh.getBoundingBoxAt(id, new Box3())!; return [x.min.clone(), x.max.clone()] })()
                const c = b[0].clone().add(b[1]).multiplyScalar(0.5).applyMatrix4(matrix), foot = b[0].clone().lerp(b[1], 0.5).setY(b[0].y).applyMatrix4(matrix)
                all.push({mesh, i, at: c.y, matrix, foot, now: 1})
                y0 = min(y0, c.y)
                y1 = max(y1, c.y)
            }
            mesh.frustumCulled = false
        })
        // few large pieces (the kit's): they grow, instead of coming one by one
        this._whole = all.length < 24
        for (const p of all) p.at = clamp((p.at - y0) / max(0.5, y1 - y0)) * 0.86 + random() * 0.14
        this._parts = all
    }

    set(k: number) {
        k = clamp(k)
        if (k === this._last) return
        this._last = k
        if (this._whole) {
            this.object.scale.y = this._down ? max(0.001, 1 - k) : max(0.001, pop(k))
            this.object.updateMatrixWorld(true)
            return
        }
        const m = new Matrix4(), s = new Matrix4()
        for (const p of this._parts) {
            const t = clamp((k * 1.12 - p.at) / 0.12), v = this._down ? 1 - t : t
            if (v === p.now) continue
            p.now = v
            const size = v <= 0 ? 0 : this._down ? v : pop(v)
            if (size === 1) m.copy(p.matrix)
            else {
                // from its own foot
                s.makeScale(size, size, size).setPosition(p.foot.x * (1 - size), p.foot.y * (1 - size), p.foot.z * (1 - size))
                m.multiplyMatrices(s, p.matrix)
            }
            p.mesh.setMatrixAt(p.i, m)
            p.mesh.setVisibleAt(p.i, size > 0)
        }
    }

    /** all there, as it was */
    done() {
        this.set(this._down ? 0 : 1)
        this.object.scale.y = 1
        for (const m of new Set(this._parts.map(p => p.mesh))) { m.computeBoundingSphere(); m.frustumCulled = true }
    }
}

export interface Site {x: number, z: number, w: number, d: number, /** how many work there */ hands: number}
interface Puff {x: number, y: number, z: number, vx: number, vy: number, vz: number, age: number, life: number, size: number}
const COATS = ['#f7c62f', '#f28468', '#5d7fd0', '#5fae72'], SKINS = ['#c98f6b', '#e1b18a', '#99623f', '#d19a72'], HAIRS = ['#5a3a26', '#7a4c2c', '#3a2920', '#8a6a52']

/** The builders: drawn into a crowd of figures each frame, between its last push and its flush */
export class Crew {
    private _puffs: Puff[] = []
    readonly dust: InstancedMesh
    private _beat = new Map<string, number>()

    constructor() {
        const m = new PhysicalMaterial({color: '#fff6e6', roughness: 1, transparent: true, opacity: 0.85, emissive: new Color('#fff6e6'), emissiveIntensity: 0.25})
        m.name = 'Dust'
        m.userData.disposeOnIdle = false
        this.dust = new InstancedMesh(new IcosahedronGeometry(1, 1), m, 160)
        this.dust.instanceMatrix.setUsage(DynamicDrawUsage)
        this.dust.count = 0
        this.dust.frustumCulled = false
        this.dust.userData.userSelectable = false
    }

    puff(x: number, y: number, z: number, n = 4, size = 0.14, wide = 0.5) {
        for (let i = 0; i < n && this._puffs.length < 160; i++) {
            const a = random() * tau, v = wide * (0.5 + random())
            this._puffs.push({x, y, z, vx: cos(a) * v, vy: 0.5 + random() * 0.8, vz: sin(a) * v, age: 0, life: 0.5 + random() * 0.45, size: size * (0.6 + random() * 0.8)})
        }
    }

    /** a ring of dust round a lot: something has come down on it, or gone up */
    ring(s: Site, y = 0.1) {
        for (let i = 0; i < 26; i++) { const a = i / 26 * tau, r = 1 / max(abs(cos(a)) / (s.w / 2 + 0.3), abs(sin(a)) / (s.d / 2 + 0.3)); this.puff(s.x + cos(a) * r, y, s.z + sin(a) * r, 1, 0.3, 0.9) }
    }

    /** the builders of each site at `now` (s); `leave` 0 at work … 1 gone */
    push(crowd: FigureCrowds, sites: (Site & {leave?: number, key?: string})[], now: number) {
        const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), p = new Vector3(), one = new Vector3()
        for (const s of sites) for (let i = 0; i < s.hands; i++) {
            // each at a place of its own round the lot; now and then on to the next
            const n = (s.hands * 2 + 1), shift = now / 5.2 + i * 0.37, step = floor(shift), f = min(1, (shift - step) * 3.2), walking = f < 1
            const where = (k: number) => {
                const a = ((i * 2 + k) % n) / n * tau - PI / 2 - 0.5, r = 1 / max(abs(cos(a)) / (s.w / 2 + 0.45), abs(sin(a)) / (s.d / 2 + 0.45))
                return [s.x + cos(a) * r, s.z + sin(a) * r]
            }
            const [ax, az] = where(step), [bx, bz] = where(step + 1), out = (s.leave ?? 0) * 3
            // (a walk goes round the corner, not through the lot)
            let x = ax + (bx - ax) * f, z = az + (bz - az) * f
            const push = walking ? sin(f * PI) * min(s.w, s.d) * 0.22 : 0, dx = x - s.x, dz = z - s.z, l = Math.hypot(dx, dz) || 1
            x += dx / l * (push + out)
            z += dz / l * (push + out)
            const away = out > 0, turn = walking && !away ? Math.atan2(bx - ax, bz - az) : away ? Math.atan2(dx, dz) : Math.atan2(-dx, -dz), size = away ? 1 - clamp((s.leave! - 0.5) * 2) : 1
            if (size <= 0) continue
            const clip = walking || away ? 'walk' : (i + step) % 4 === 3 ? 'chop' : 'hammer', key = (s.key ?? '') + i
            crowd.push(i % 3 === 1 ? 'folkWoman' : 'folkMan', m.compose(p.set(x, 0.03, z), q.setFromAxisAngle(up, turn), one.setScalar(size)), crowd.row(clip, now + i * 0.41), {
                mask: bit(clip === 'chop' ? ITEM.axe : walking && i % 2 ? ITEM.loadWood : ITEM.hammer) | bit(i % 3 === 1 ? ITEM.bonnet : i % 2 ? ITEM.cap : ITEM.felt),
                coat: new Color(COATS[i % 4]), skin: new Color(SKINS[i % 4]), hair: new Color(HAIRS[i % 4]), cloth: new Color('#efe6d8'),
            })
            // dust where the hammer lands
            const beat = floor((now + i * 0.41) / 0.62)
            if (clip !== 'walk' && this._beat.get(key) !== beat) this.puff(x - dx / l * 0.55, 0.35 + random() * 0.8, z - dz / l * 0.55, 2, 0.06, 0.35)
            this._beat.set(key, beat)
        }
    }

    step(dt: number) {
        const m = new Matrix4()
        this._puffs = this._puffs.filter(p => (p.age += dt) < p.life)
        this._puffs.forEach((p, i) => {
            const t = p.age / p.life, s = p.size * (0.5 + 1.3 * t) * (1 - t * t)
            p.x += p.vx * dt
            p.y += p.vy * dt * (1 - t)
            p.z += p.vz * dt
            this.dust.setMatrixAt(i, m.makeScale(s, s, s).setPosition(p.x, p.y, p.z))
        })
        this.dust.count = this._puffs.length
        this.dust.instanceMatrix.needsUpdate = true
        return this._puffs.length > 0
    }
}

const WORDS: [RegExp, string][] = [
    [/thatch|reed/i, 'Bundling the thatch'], [/plaster/i, 'Mixing the plaster'], [/slate/i, 'Splitting the slates'], [/tile/i, 'Firing the roof tiles'], [/brick/i, 'Laying the bricks'],
    [/plank/i, 'Sawing the planks'], [/wood|timber|log/i, 'Raising the timber frame'], [/cobble|paving/i, 'Laying the cobbles'], [/rock|stone|boulder/i, 'Carrying the stones'], [/iron/i, 'Hammering the nails'],
    [/gold|copper/i, 'Polishing the brass'], [/grass|meadow|turf/i, 'Rolling out the lawn'], [/dirt|soil/i, 'Raking the yard'], [/oak|beech|birch|pine|spruce|elderberry/i, 'Planting the trees'],
    [/boulder|gneiss|limestone|granite/i, 'Rolling in the rocks'], [/^(idle|walk|trot|run|eating|rear|model)\.glb/i, 'Feeding the horses'], [/building\.js/i, 'Unpacking the building kit'], [/hdr/i, 'Hanging up the sky'],
]

/** What is being fetched: how far along, and a line for it */
export class Work {
    private _all = new Set<string>()
    private _done = new Set<string>()
    text = 'Calling the builders'
    constructor(viewer: ThreeViewer, changed: () => void) {
        let said = 0
        viewer.assetManager.importer.addEventListener('importFile', (e: any) => {
            this._all.add(e.path)
            if (e.state === 'done' || e.state === 'error') this._done.add(e.path)
            const w = WORDS.find(([r]) => r.test(e.path.split('/').pop() ?? '')), now = performance.now()
            // (each line long enough to be read)
            if (w && w[1] !== this.text && now - said > 850) { this.text = w[1]; said = now }
            changed()
        })
    }

    /** a new piece of work: from nothing */
    restart() { this._all.clear(); this._done.clear() }
    get progress() { return this._all.size ? this._done.size / this._all.size : 0 }
}
