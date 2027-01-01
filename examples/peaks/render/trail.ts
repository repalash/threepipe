import {plantForest} from '../forest/landmarks.js'
import {Group, Mesh, Object3D, PhysicalMaterial, ThreeViewer, Vector3} from 'threepipe'
import {Noise2, smoothstep} from '../kit/noise.js'
import {bark, limb} from '../forest/models.js'
import {buildPlace, moss, mossy} from '../forest/props.js'
import {fogify, GroundBand} from './ground.js'
import {logGeometry} from './logs.js'
import type {TrackProfile} from '../track/profile.js'

const n = new Noise2(47)

/** What a designed track carries: its fallen logs, the roots and steps across it, and the models placed along it. Built once; what is far is hidden. */
export class Trail {
    private _parts: {x: number, reach: number, o: Object3D}[] = []
    private _wind: ((t: number) => void)[] = []
    private _lights: Object3D[] = []
    private _gone = false

    constructor(readonly viewer: ThreeViewer, readonly profile: TrackProfile, readonly ground: GroundBand) {}

    async init(mode?: string) {
        const {viewer, profile} = this
        const grove = await plantForest(viewer, this.ground, mode, (x, reach, mesh) => this._add(x, reach, mesh))
        const bare = await bark(viewer, 'bark_brown_02', [0.62, 0.5, 0.4], 1.8)
        const originals = (profile.logs ?? []).filter(log => !grove.logs.has(log))
        if (originals.length) {
            const logMat = (await bark(viewer, 'pine_bark', [0.85, 0.66, 0.5], 2)).clone() as PhysicalMaterial
            logMat.vertexColors = true
            logMat.name = 'Fallen log'
            mossy(logMat, await moss(viewer), 0.3)
            for (const log of originals) this._add((log.x0 + log.x1) / 2, log.x1 - log.x0, new Mesh(logGeometry(log), logMat))
        }
        for (const [i, r] of (profile.roots ?? []).entries()) {
            if (r.kind === 'step' && grove.replaced.has('step')) continue
            this._add(r.x, 12, new Mesh(r.kind === 'step' ? this._step(r.x, r.h, i) : this._root(r.x, r.h, i), bare))
        }
        await Promise.all((profile.places ?? []).map(async p => {
            if (grove.replaced.has(p.what)) return
            const y = this.ground.groundAt(p.x, p.z) + (p.up ?? 0), c = Math.cos(p.yaw ?? 0), s = Math.sin(p.yaw ?? 0), k = p.scale ?? 1
            const o = await buildPlace(viewer, p.what, (x, z) => (this.ground.groundAt(p.x + k * (x * c + z * s), p.z + k * (z * c - x * s)) - y) / k)
            if (!o) return
            o.position.set(p.x, y, p.z)
            o.rotation.y = p.yaw ?? 0
            o.scale.setScalar(k)
            this._add(p.x, 30, o)
        }))
        if (this._gone) this.dispose()
    }

    private _add(x: number, reach: number, o: Object3D) {
        const lights: Object3D[] = []
        o.traverse((m: any) => {
            if (m.userData.always) lights.push(m)
            if (m.isMesh) m.castShadow = m.receiveShadow = true
            if (m.userData.wind) this._wind.push(m.userData.wind)
        })
        const g = new Group()
        g.add(o)
        this.viewer.scene.addObject(g as any)
        // Keep the light count stable as a visible group enters and leaves the camera range.
        for (const l of lights) {
            g.updateMatrixWorld(true)
            this.viewer.scene.attach(l)
            this._lights.push(l)
        }
        fogify(this.viewer, g)
        this._parts.push({x, reach, o: g})
    }

    /** A root across the track, on the ground it crosses: its crest is the bump the wheels climb. */
    private _root(x0: number, h: number, i: number) {
        const pts: Vector3[] = [], r = 0.13 + h * 0.5, lean = 1.6 * n.noise(i * 3.7, 2), a = -4.6 - 2 * Math.abs(n.noise(i, 9)), b = 3.4 + 2 * Math.abs(n.noise(i, 5))
        const N = 15
        for (let k = 0; k <= N; k++) {
            const t = k / N, z = a + (b - a) * t, off = smoothstep(0.9, 3, Math.abs(z))
            const x = x0 + off * (lean * z / 4 + 0.9 * n.fbm(z * 0.35, i * 5.3, 2)) + 0.06 * n.noise(z * 0.9, i)
            const dive = smoothstep(0.72, 1, Math.abs(2 * t - 1))
            pts.push(new Vector3(x, this.ground.groundAt(x, z) - r + (1 - off) * 0.03 + off * (0.5 * r + 0.3 * r * n.noise(z, i * 2)) - dive * r * 2, z))
        }
        return limb(pts, t => r * (1.25 - 0.55 * t) * (0.5 + 0.5 * smoothstep(0, 0.12, t) * smoothstep(1, 0.85, t)), 60, 12, 0.32, i + 3, 1.3)
    }

    /** A step cut from a branch, laid across the track. */
    private _step(x0: number, h: number, i: number) {
        const pts: Vector3[] = [], r = 0.19
        for (let k = 0; k <= 6; k++) { const z = -1.25 + 2.5 * k / 6; pts.push(new Vector3(x0 + 0.05 * z * (i % 2 ? 1 : -1), this.profile.height(x0) + 0.01 - r + 0.01 * n.noise(z * 2, i), z)) }
        void h
        return limb(pts, t => r * (1 + 0.05 * Math.sin(t * 9 + i)) * (t < 0.002 || t > 0.998 ? 0.05 : 1), 40, 16, 0.14, i, 1.1)
    }

    update(x: number, time: number) {
        for (const p of this._parts) p.o.visible = Math.abs(p.x - x) < 52 + p.reach
        for (const w of this._wind) w(time)
    }

    dispose() {
        this._gone = true
        for (const p of this._parts) {
            p.o.removeFromParent()
            p.o.traverse((m: any) => {
                m.geometry?.dispose()
                if (m.userData.groveMaterial) m.material.dispose()
            })
        }
        for (const l of this._lights) l.removeFromParent()
        this._parts = []
        this._lights = []
        this._wind = []
    }
}
