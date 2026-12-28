import {BoxGeometry, BufferGeometry, type Camera, IcosahedronGeometry, InstancedMesh, type Material, Matrix4, Mesh, Object3D, type PhysicalMaterial, PlaneGeometry, Quaternion, UnlitMaterial, Vector3} from 'threepipe'
import type {House, Match, Person} from '../play/match.js'
import {joined, type Piece, pieces} from './buildings.js'
import {paint} from './general.js'
import {KIND} from '../looklab/style.js'
import {inColour, siegeEngine} from './older.js'
import {sketches, sketchOf} from './sketch.js'
import type {Table} from './table.js'

// What a fight has beside its people: arrows and stones in the air, the siege engines with their turning wheels, and how whole
// someone or something still is, over those that were hit or are picked.

type Moves = 'frame' | 'wheel' | 'ram' | 'arm'
interface EnginePart {moves: Moves, made: Object3D, paper?: Object3D, /** what it turns about */ pivot: Vector3}
interface Engine {parts: EnginePart[]}
/** a wheel of theirs, across the half */
const WHEEL = 0.41
const X = new Vector3(1, 0, 0), m4 = new Matrix4(), q = new Quaternion(), v = new Vector3(), one = new Vector3(1, 1, 1)
const ease = (t: number) => t * t * (3 - 2 * t)
const MOST = 160

export class Fight {
    readonly root = new Object3D()
    private _arrows: InstancedMesh
    private _stones: InstancedMesh
    private _back: InstancedMesh
    private _bar: InstancedMesh
    private _low: InstancedMesh
    private _engines = new Map<string, Engine | Promise<Engine>>()
    private _shown = new Map<number, {key: string, root: Object3D, parts: Object3D[]}>()

    constructor(private _table: Table) {
        this.root.name = 'Fight'
        const many = (g: BufferGeometry, m: Material, shadow: boolean) => {
            const o = new InstancedMesh(g, m, MOST)
            o.count = 0
            o.frustumCulled = false
            o.castShadow = shadow
            o.userData.__keepShadowDef = true
            o.userData.userSelectable = false
            this.root.add(o)
            return o
        }
        const flat = (color: string, order: number) => { const m = new UnlitMaterial({color, depthTest: false, transparent: true}) as unknown as Material; m.userData.disposeOnIdle = false; return [new PlaneGeometry(1, 1), m, order] as const }
        this._arrows = many(new BoxGeometry(0.05, 0.05, 0.95), paint('Arrow', {kind: KIND.painted, clean: '#8a6a4e'}), true)
        this._stones = many(new IcosahedronGeometry(0.34, 1), paint('Boulders', {kind: KIND.painted, clean: '#aaa4b8'}), true)
        const bars = [flat('#1c2038', 900), flat('#55d66b', 901), flat('#ff5a4a', 901)].map(([g, m, order]) => { const o = many(g, m, false); o.renderOrder = order; return o })
        ;[this._back, this._bar, this._low] = bars
    }

    /** Everything as it is now; whether there was anything */
    draw(play: Match, height: (x: number, z: number) => number, camera: Camera, paper: (item: string) => boolean) {
        const s = play.state, down = v.set(0, 0, 1)
        // in the air
        let arrows = 0, stones = 0
        for (const f of s.flying) {
            if (f.kind === 'arrow' && arrows < MOST) this._arrows.setMatrixAt(arrows++, m4.compose(new Vector3(f.x, f.y, f.z), q.setFromUnitVectors(down.set(0, 0, 1), new Vector3(f.dx, f.dy, f.dz).normalize()), one))
            else if (f.kind === 'stone' && stones < MOST) this._stones.setMatrixAt(stones++, m4.compose(new Vector3(f.x, f.y, f.z), q.setFromAxisAngle(X, s.time * 5), one))
        }
        for (const [m, n] of [[this._arrows, arrows], [this._stones, stones]] as const) { m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true }
        // engines
        const all = [...s.people, ...s.foes].filter(p => p.kind === 'battering-ram' || p.kind === 'stone-thrower'), here = new Set(all.map(p => p.id))
        for (const [id, e] of this._shown) if (!here.has(id)) { e.root.removeFromParent(); this._shown.delete(id) }
        for (const p of all) this._engine(p, height(p.x, p.z), paper(p.kind))
        this._bars(s.people, s.foes, [...s.houses, ...s.theirs], s.picked, s.pickedHouse, s.time, height, camera)
    }

    private _bars(people: Person[], foes: Person[], houses: House[], picked: number[], house: number | null, time: number, height: (x: number, z: number) => number, camera: Camera) {
        const turn = camera.getWorldQuaternion(new Quaternion()), right = X.clone().applyQuaternion(turn), n = [0, 0, 0], far = new Vector3().setFromMatrixPosition(camera.matrixWorld)
        const put = (x: number, y: number, z: number, wide: number, share: number) => {
            if (n[0] >= MOST) return
            const at = new Vector3(x, y, z), k = Math.max(1, at.distanceTo(far) / 60), w = wide * k, h = 0.13 * k, low = share < 0.35 ? 2 : 1, m = [this._back, this._bar, this._low]
            m[0].setMatrixAt(n[0]++, m4.compose(at, turn, new Vector3(w + 0.07 * k, h + 0.07 * k, 1)))
            m[low].setMatrixAt(n[low]++, m4.compose(at.addScaledVector(right, -w * (1 - share) / 2), turn, new Vector3(Math.max(0.001, w * share), h, 1)))
        }
        for (const p of [...people, ...foes]) if (p.why !== 'sheltering-rule.2' && (picked.includes(p.id) || p.health < 0.999 && (time - p.hitAt < 7 || p.foe))) put(p.x, height(p.x, p.z) + (p.kind === 'rider' || p.kind === 'scout' ? 3.1 : 2.3), p.z, 0.9, p.health)
        for (const h of houses) if (h.done && (h.id === house || h.health < 0.995 && time - h.hitAt < 7)) put(h.x, height(h.x, h.z) + (h.type === 'hall' ? 13 : h.type === 'wall' ? 3.2 : 7), h.z, h.type === 'wall' ? 1.4 : 3.4, h.health)
        for (const [k, m] of [this._back, this._bar, this._low].entries()) { m.count = n[k]; m.visible = n[k] > 0; m.instanceMatrix.needsUpdate = true }
    }

    /** an engine taken apart into what turns, slides and stands (by the names its grammar gives its pieces) */
    private async _make(kind: string, age: number): Promise<Engine> {
        const [o] = await Promise.all([siegeEngine(this._table, kind, 'full', age), sketches()])
        const all = pieces(o).pieces, moves = (p: Piece): Moves => /^(Wheel|Hub)/.test(p.id) ? 'wheel' : /^Ram/.test(p.id) ? 'ram' : /^Arm/.test(p.id) && p.id !== 'ArmAxle' ? 'arm' : 'frame'
        // (its front to +z, as people look; its middle that of its wheels)
        const wheels = all.filter(p => p.id === 'Wheel'), mid = wheels.reduce((a, p) => a.add(p.box.getCenter(new Vector3())), new Vector3()).divideScalar(Math.max(1, wheels.length)), F = new Matrix4().makeRotationY(Math.PI).multiply(new Matrix4().makeTranslation(-mid.x, 0, -mid.z))
        for (const p of all) { p.matrix.premultiply(F); p.box.applyMatrix4(F) }
        const parts = new Map<string, {moves: Moves, all: Piece[], pivot: Vector3}>(), axle = all.find(p => p.id === 'ArmAxle')?.box.getCenter(new Vector3()) ?? new Vector3(0, 1.6, 0)
        for (const p of all) {
            const k = moves(p), at = p.box.getCenter(new Vector3()), wheel = k === 'wheel' ? wheels.map(w => w.box.getCenter(new Vector3())).sort((a, b) => a.distanceTo(at) - b.distanceTo(at))[0] ?? at : null, key = wheel ? 'wheel' + wheel.toArray().map(c => c.toFixed(1)) : k
            let g = parts.get(key)
            if (!g) parts.set(key, g = {moves: k, all: [], pivot: wheel ?? (k === 'arm' ? axle : new Vector3())})
            g.all.push(p)
        }
        return {parts: [...parts.values()].map(g => {
            const made = new Object3D()
            for (const p of joined(g.all)) { const m = new Mesh(p.geometry.translate(-g.pivot.x, -g.pivot.y, -g.pivot.z), p.material as PhysicalMaterial); m.castShadow = m.receiveShadow = true; made.add(m) }
            return {moves: g.moves, made, pivot: g.pivot}
        })}
    }
    private _engine(p: Person, y: number, paper: boolean) {
        const age = Math.max(2, p.age), key = `${p.kind} ${age} ${JSON.stringify(this._table.get(p.kind).settings?.wear)}`, e = this._engines.get(key)
        if (!e) { this._engines.set(key, this._make(p.kind, age).then(r => { this._engines.set(key, r); return r })); return }
        if (e instanceof Promise) return
        const look = key + paper + p.colour
        let s = this._shown.get(p.id)
        if (s?.key !== look) {
            s?.root.removeFromParent()
            const root = new Object3D(), parts = e.parts.map(q_ => { if (paper && !q_.paper) q_.paper = sketchOf(q_.made, false); const o = (paper ? q_.paper! : q_.made).clone(); o.position.copy(q_.pivot); if (p.colour) inColour(o, p.colour); root.add(o); return o })
            this._shown.set(p.id, s = {key: look, root, parts})
            this.root.add(root)
        }
        s.root.position.set(p.x, y, p.z)
        s.root.rotation.y = p.angle
        const fights = p.doing === 'fight', t = p.since, back = fights ? t < 0.6 ? t / 0.6 * 0.5 : Math.max(0, 0.5 - (t - 0.6) * 4) : 0, every = this._table.number(p.kind, 'every'), thrown = fights ? t < 0.35 ? ease(t / 0.35) : Math.max(0, 1 - (t - 0.35) / Math.max(0.5, every - 0.8)) : 0
        e.parts.forEach((q_, k) => {
            const o = s.parts[k]
            if (q_.moves === 'wheel') o.rotation.x = p.gone / WHEEL
            else if (q_.moves === 'ram') o.position.z = q_.pivot.z - back * 1.2
            else if (q_.moves === 'arm') o.rotation.x = -0.75 + thrown * 2.05
        })
    }
    clear() { for (const e of this._shown.values()) e.root.removeFromParent(); this._shown.clear() }
}
