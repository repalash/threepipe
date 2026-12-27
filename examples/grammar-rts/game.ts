import {
    Color, type ColorRepresentation, DirectionalLight2, FogExp2, HemisphereLight2, type Material, PCFSoftShadowMap, type RuntimeGeneratorPlugin, SSAOPlugin, type ThreeViewer, TonemapPlugin, Vector3,
} from 'threepipe'
import {createAi} from './sim/ai.js'
import {BUILDINGS, DT, TECHS, TICK_RATE, TILE, UNITS} from './sim/defs.js'
import {heightAt} from './sim/map.js'
import {loadWorld, type SaveData, saveWorld} from './sim/save.js'
import {type GameEvent, type GameOptions, World} from './sim/world.js'
import type {Audio} from './audio.js'
import {BuildingsView} from './view/buildings.js'
import {RtsCamera} from './view/camera.js'
import {WarFog} from './view/fog.js'
import type {Look} from './view/look.js'
import {Fx} from './view/fx.js'
import {NatureView} from './view/nature.js'
import {MeadowView} from './view/meadow.js'
import {TerrainView} from './view/terrain.js'
import {UnitsView} from './view/units.js'
import {TOUCH} from './ui/touch.js'

// A match on the page: the simulation (sim/world.ts) stepped at its fixed rate times the game speed, and its views
// (terrain, nature, buildings from grammars, units, effects, fog) drawn between its ticks. Lighting follows a day:
// the sun swings round and warms at dawn and dusk, windows glow at night. The world's events become effects, sounds
// and notices. `window.__game` drives and inspects it (the tests, the coordinator's checks).

export interface Settings {
    quality: 'low' | 'medium' | 'high'
    shadows: boolean
    ssao: boolean
    dayNight: boolean
    edgePan: boolean
    /** what the scroll wheel does: 'auto' (a trackpad pans, a mouse wheel zooms), or always zoom, or always pan */
    wheel?: 'auto' | 'zoom' | 'pan'
    volume: number
    music: number
    effects: number
    lodDistance: number
    /** buildings drawn as one BatchedMesh per material and chunk (fewer draw calls; from the next match) */
    batching?: boolean
    /** the buildings as made, or the unfinished designs as sketches (`?show=auto`), or all as sketches or blocks */
    show?: 'full' | 'auto' | 'sketch' | 'block'
}
export const DEFAULT_SETTINGS: Settings = {quality: 'high', shadows: true, ssao: true, dayNight: true, edgePan: true, wheel: 'auto', volume: 0.7, music: 0.5, effects: 0.8, lodDistance: 60, batching: true}

/** The light through the day (game.ts _light): each colour [day, golden hour, night]; intensities as factors of the ramps */
export interface Lighting {
    sun: [ColorRepresentation, ColorRepresentation, ColorRepresentation]
    sky: [ColorRepresentation, ColorRepresentation, ColorRepresentation]
    ground: [ColorRepresentation, ColorRepresentation, ColorRepresentation]
    haze: [ColorRepresentation, ColorRepresentation, ColorRepresentation]
    sunIntensity: number
    fillIntensity: number
    envIntensity: number
    /** the haze's density at the closest view (thinner further out) */
    hazeDensity: number
    exposure: number
    /** how much of the sky's light the night takes away (0.55) */
    nightFill?: number
}
/** the Meadow waterfront's ramps (its light2), as the game has them */
export const LIGHTING: Lighting = {
    sun: [0xffe4bf, 0xff9948, 0x96bcff], sky: [0xd5e6ff, 0xa8beec, 0x95b3df], ground: [0xc6ad90, 0xe19261, 0x777185], haze: [0xabb9c5, 0xe7a975, 0x344d71],
    sunIntensity: 0.72, fillIntensity: 0.62, envIntensity: 0.32, hazeDensity: 0.0042, exposure: 1.05,
}

/** A notice for the page (the HUD shows them) */
export interface Notice {text: string, kind: 'info' | 'alert' | 'good' | 'hint', x?: number, z?: number, t: number}

/** the look's sun at noon, an angle on the ground: a quarter turn less from the first view's (camera.ts) */
const SUN_SIDE = -0.1
/** a day and its night (s): two in a match of half an hour */
const DAY = 900

export class Game {
    world: World
    me = 0
    speed = 1
    paused = false
    private _acc = 0
    terrain!: TerrainView
    nature!: NatureView
    /** the tall grass and flowering bushes on the meadows */
    meadow!: MeadowView
    units!: UnitsView
    buildings!: BuildingsView
    fx!: Fx
    fog!: WarFog
    camera!: RtsCamera
    sun!: DirectionalLight2
    fill!: HemisphereLight2
    private _c1 = new Color()
    private _c2 = new Color()
    notices: Notice[] = []
    onNotice: (n: Notice) => void = () => {}
    /** each world event, as the view takes it (the guide and the hints listen) */
    onEvent?: (e: GameEvent) => void
    onEnd: (won: boolean) => void = () => {}
    /** the player reached an age (the page shows its banner) */
    onAge: (age: number) => void = () => {}
    reveal = false
    ready = false
    private _disposed = false
    private _glassLit = -1
    private _lastTread = 0
    private _frameMs: number[] = []
    private _lastInfo = {calls: 0, triangles: 0}
    private _tickMs: number[] = []
    demo: boolean
    /** the title screen's slow tour of the towns */
    attract = false
    /**
     * The view held still (the key art, a photo): no ticks, no effects, no frame asked for unless the camera moves, so
     * the renderer can accumulate its frames (soft shadows, clean occlusion and light)
     */
    still = false
    /** A fixed time of day (0 dawn … 0.8 dusk … 1 the next dawn), the key art's; unset: the day's clock */
    timeOfDay?: number
    /** The light through the day: colours as [day, golden hour, night], intensities as factors (the key art sets its own) */
    lighting: Lighting = {...LIGHTING}
    /** The game's look (view/look.ts): its light in `lighting`, told the sun each frame */
    look?: Look

    constructor(readonly viewer: ThreeViewer, private _generators: RuntimeGeneratorPlugin, options: GameOptions | SaveData, public settings: Settings, public audio: Audio | null, demo = false) {
        this.demo = demo
        if ('v' in options) this.world = loadWorld(options)
        else {
            this.world = new World(options)
            options.players.forEach((p, i) => { if (p.ai) createAi(this.world, i, p.ai) })
        }
        this.me = demo ? 0 : Math.max(0, this.world.players.findIndex(p => !p.ai))
    }

    async start() {
        const v = this.viewer, w = this.world
        const size = w.map.w * TILE
        this.fog = new WarFog(w.map.w, w.map.h, TILE)
        this.fog.enabled = !this.demo
        this.terrain = new TerrainView(v, w.map, this.fog)
        v.scene.addObject(this.terrain.mesh, {addToRoot: true})
        v.scene.addObject(this.terrain.skirt, {addToRoot: true})
        v.scene.addObject(this.terrain.water, {addToRoot: true})
        this.nature = new NatureView(v, w, this.fog)
        // (a phone below high quality too: the European trees double the town's triangles)
        this.nature.light = this.settings.quality === 'low' || (TOUCH && this.settings.quality !== 'high')
        this.meadow = new MeadowView(v, w, this.fog)
        v.scene.addObject(this.nature.root, {addToRoot: true})
        this.units = new UnitsView(v, w, this.fog, () => this.me)
        v.scene.addObject(this.units.root, {addToRoot: true})
        this.buildings = new BuildingsView(v, w, this._generators, this.fog)
        this.buildings.batching = !!this.settings.batching
        this.buildings.show = this.settings.show ?? 'full'
        v.scene.addObject(this.buildings.root, {addToRoot: true})
        this.fx = new Fx(this.fog)
        v.scene.addObject(this.fx.root, {addToRoot: true})
        this.buildings.onRebuilt = (b, first) => {
            // (the town of a new game stands without dust)
            if ((!first || b.done) && w.time > 2) {
                const [fw, fd] = [b.w * TILE, b.h * TILE]
                this.fx.dustRing(b.x, b.y, b.z, fw, fd, Math.round(12 + fw * 1.5))
                if (!first) this.audio?.play('build-done', b.x, b.z, 0.5)
            }
        }

        // the sun: a DirectionalLight2 shines along its own rotation (aimed with lookAt); it follows the camera
        this.sun = new DirectionalLight2(0xfff1dc, 3.2)
        this.sun.castShadow = this.settings.shadows
        this.sun.shadowMapSize.setScalar(this.settings.quality === 'high' ? 4096 : 2048)
        this.sun.shadowNear = 1
        this.sun.shadowFar = 260
        this.sun.shadow.bias = -0.00023
        this.sun.shadow.normalBias = 0.039
        v.scene.addObject(this.sun, {addToRoot: true})
        // the sky's and the ground's light (the Meadow waterfront's balance: a strong hemisphere, the sun over it)
        this.fill = new HemisphereLight2('#d5e6ff', '#c6ad90', 1.36)
        v.scene.addObject(this.fill, {addToRoot: true})
        // the air: distance haze in the fog's colour (its density follows the zoom, _light)
        v.scene.fog = new FogExp2(0xabb9c5, 0.0022)
        v.renderManager.renderer.shadowMap.type = PCFSoftShadowMap

        const me = w.players[this.me]
        const hall = [...w.buildings.values()].find(b => b.owner === this.me && b.type === 'hall')
        const start = hall ? [hall.x, hall.z + 6] : [size / 2, size / 2]
        this.camera = new RtsCamera(v.scene.mainCamera, v.canvas, size, start[0], start[1])
        this.camera.groundAt = (x, z) => Math.max(w.map.waterLevel, heightAt(w.map, x, z))
        this.units.zoom = () => this.camera.distance
        this.camera.edgePan = this.settings.edgePan && !this.demo
        this.camera.wheelMode = this.settings.wheel ?? 'auto'
        if (this.demo) { this.camera.goal.distance = this.camera.distance = 72 }
        this.camera.jump(start[0], start[1])
        void me

        this.fog.snap(w.players[this.me], this.reveal || this.demo)
        // what the player sees of the buildings: its own, and the others' while a tile of theirs is in sight
        this.buildings.sees = b => {
            if (b.owner === this.me || this.reveal || this.demo) return true
            const vis = this.world.players[this.me].visible, W = this.world.map.w
            for (let z = b.tz; z < b.tz + b.h; z++) for (let x = b.tx; x < b.tx + b.w; x++) if (vis[z * W + x]) return true
            return false
        }
        for (const b of w.buildings.values()) this.buildings.touch(b)
        this.applySettings()
        v.addEventListener('preFrame', this._frame)
        await Promise.all([this.nature.load(), this.units.load(), this.meadow.load(this.nature.root)])
        // woods on the land beyond the map: high quality on a computer only (a phone's triangles are spent in the town)
        if (this.settings.quality === 'high' && !TOUCH) this.nature.addBeyond(this.terrain.woodsBeyond(1400))
        for (const b of w.buildings.values()) this.meadow.clear(b.tx, b.tz, b.w, b.h)
        this.ready = true
    }

    applySettings() {
        const s = this.settings
        this.sun.castShadow = s.shadows
        const ssao = this.viewer.getPlugin(SSAOPlugin)
        if (ssao) ssao.enabled = s.ssao
        this.viewer.renderManager.renderScale = s.quality === 'low' ? 0.75 : s.quality === 'medium' ? Math.min(1.5, window.devicePixelRatio) : Math.min(2, window.devicePixelRatio)
        this.camera.edgePan = s.edgePan && !this.demo
        this.camera.wheelMode = s.wheel ?? 'auto'
        this.buildings.interval = s.quality === 'low' ? 160 : 90
        this.buildings.grassScale = s.quality === 'low' ? 0.3 : s.quality === 'medium' ? 0.6 : 1
        this.audio?.setVolumes(s.volume, s.effects, s.music)
    }

    dispose() {
        this._disposed = true
        this.buildings.dispose()
        this.meadow.dispose()
        this.viewer.removeEventListener('preFrame', this._frame)
        for (const o of [this.terrain.mesh, this.terrain.skirt, this.terrain.water, this.nature.root, this.units.root, this.buildings.root, this.fx.root, this.sun, this.fill]) {
            o.removeFromParent()
        }
        this.viewer.setDirty()
    }

    // ── The loop

    private _last = performance.now()
    private _frame = () => {
        if (this._disposed) return
        const now = performance.now()
        const dt = Math.min(0.1, (now - this._last) / 1000)
        this._last = now
        const w = this.world
        if (this.still) {
            // only a camera on the move redraws (its light, the figures' and buildings' detail by distance follow it)
            if (!this.camera.settled) this.redrawStill(dt)
            return
        }
        if (!this.paused && w.winner === null) {
            this._acc += dt * this.speed
            const t0 = performance.now()
            let n = 0
            while (this._acc >= DT && n < 40) {
                w.step()
                this._acc -= DT
                n++
            }
            if (n) this._tickMs.push((performance.now() - t0) / n)
            if (this._acc > DT * 4) this._acc = DT
        }
        const alpha = Math.min(1, this._acc / DT)
        this._handleEvents()
        this._updateView(dt, alpha)
        this._frameMs.push(dt * 1000)
        if (this._frameMs.length > 120) this._frameMs.shift()
        if (this._tickMs.length > 120) this._tickMs.shift()
        this.viewer.setDirty()
    }

    /** The still view drawn again as it stands (after a camera move, a change of the time of day): nothing moves on */
    redrawStill(dt = 0) {
        const w = this.world, me = w.players[this.me]
        this.camera.update(dt)
        this.fx.setCamera(this.viewer.scene.mainCamera)
        const visible = (x: number, z: number) => this.reveal || this.demo || !!me.visible[Math.floor(z / TILE) * w.map.w + Math.floor(x / TILE)]
        this.units.update(0, 1, w.time + this._acc, visible)
        this.buildings.focus.set(this.camera.x, 0, this.camera.z)
        this.buildings.camera.copy(this.viewer.scene.mainCamera.position)
        this.buildings.update(0)
        this._light(0)
        this.viewer.setDirty()
    }

    private _updateView(dt: number, alpha: number) {
        const w = this.world, me = w.players[this.me]
        if (this.attract) {
            // the title's camera: turning slowly, from one town to the other every half minute
            this.camera.goal.yaw += dt * 0.035
            const halls = [...w.buildings.values()].filter(b => b.type === 'hall')
            const h = halls[Math.floor(performance.now() / 30000) % Math.max(1, halls.length)]
            if (h) this.camera.lookAt(h.x, h.z + 6)
        }
        this.camera.update(dt)
        this.fx.setCamera(this.viewer.scene.mainCamera)
        this.fog.update(me, Math.min(1, dt * 6), this.reveal || this.demo)
        const visible = (x: number, z: number) => this.reveal || this.demo || !!me.visible[Math.floor(z / TILE) * w.map.w + Math.floor(x / TILE)]
        this.units.update(dt, alpha, w.time + this._acc, visible)
        this.nature.update(dt, w.time)
        this.meadow.update(w.time + this._acc)
        if (this.terrain.waterUniforms) this.terrain.waterUniforms.waterTime.value = performance.now() / 1000
        this.buildings.focus.set(this.camera.x, 0, this.camera.z)
        this.buildings.camera.copy(this.viewer.scene.mainCamera.position)
        this.buildings.lodDistance = this.settings.lodDistance
        // the buildings whose parameters changed (a level, a wall's links, the age, wear, a field's crop): every half second
        if (Math.floor(w.time * 2) !== Math.floor((w.time - dt) * 2) || !this.ready) {
            for (const b of w.buildings.values()) this.buildings.touch(b)
            this.buildings.checkGhosts()
        }
        this.buildings.update(dt)
        this._drawBuildingFx(dt, visible)
        this._drawProjectiles(alpha)
        this.fx.update(dt)
        this._light(dt)
        // paths worn where units walk (every second)
        if (w.time - this._lastTread > 1) {
            this._lastTread = w.time
            const pts = new Float32Array(w.units.size * 2)
            let n = 0
            for (const u of w.units.values()) if (u.anim === 'walk' || u.anim === 'carry') { pts[n * 2] = u.x; pts[n * 2 + 1] = u.z; n++ }
            this.terrain.tread(pts, n, 0.0005)
        }
    }

    /** Scaffolds on foundations, smoke from chimneys, fire on damaged buildings */
    private _drawBuildingFx(dt: number, visible: (x: number, z: number) => boolean) {
        const w = this.world
        const night = this.nightness()
        for (const b of w.buildings.values()) {
            const own = b.owner === this.me
            if (!own && !this.buildings.sees(b)) continue
            const x0 = b.tx * TILE, z0 = b.tz * TILE, x1 = (b.tx + b.w) * TILE, z1 = (b.tz + b.h) * TILE
            if (!b.done && b.type !== 'wall' && b.type !== 'farm') {
                const h = Math.max(1, this.buildings.heightOf(b.id) * Math.min(1, b.progress * 1.1 + 0.15))
                this.fx.scaffold(x0 + 0.6, z0 + 0.6, x1 - 0.6, z1 - 0.6, b.y, h)
            }
            if (!visible(b.x, b.z)) continue
            const hpf = b.hp / b.maxHp
            if (b.done && hpf < 0.66 && Math.random() < dt * (hpf < 0.33 ? 14 : 6)) {
                const h = this.buildings.heightOf(b.id)
                const fx = x0 + Math.random() * (x1 - x0), fz = z0 + Math.random() * (z1 - z0)
                this.fx.burn(fx, b.y + h * (0.4 + Math.random() * 0.4), fz, hpf < 0.33)
            }
            if (b.done && hpf > 0.4) {
                const vents = this.buildings.smokeOf(b.id)
                const rate = (b.type === 'smithy' ? 3 : 0.8) * (0.6 + night * 0.8)
                for (const p of vents) if (Math.random() < dt * rate) this.fx.chimney(p, b.type === 'smithy' ? 1.4 : 1)
            }
        }
    }

    private _drawProjectiles(alpha: number) {
        for (const p of this.world.projectiles) {
            const k = Math.min(1, (p.t + alpha * DT) / p.flight)
            const x = p.sx + (p.tx - p.sx) * k, z = p.sz + (p.tz - p.sz) * k
            const arc = p.flight * (p.kind === 'stone' ? 6 : 2.2)
            const y = p.sy + (p.ty - p.sy) * k + Math.sin(k * Math.PI) * arc
            if (p.kind === 'arrow') {
                const dy = (p.ty - p.sy) + Math.cos(k * Math.PI) * Math.PI * arc
                this.fx.arrow(x, y, z, (p.tx - p.sx), dy, (p.tz - p.sz))
            } else this.fx.stone(x, y, z)
        }
    }

    /** Where in the day it is (0 dawn … 0.8 dusk … 1 the next dawn): most of a day is day, the night short */
    dayPhase(): number {
        if (this.timeOfDay !== undefined) return this.timeOfDay
        if (!this.settings.dayNight) return 0.32
        return ((this.world.time + DAY * 0.06) % DAY) / DAY
    }

    /** 0 by day, 1 in the night (eased over dusk and dawn) */
    nightness(): number {
        const p = this.dayPhase()
        const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
        return p < 0.5 ? 1 - ss(0, 0.04, p) : ss(0.76, 0.84, p)
    }

    private _light(dt: number) {
        void dt
        const cam = this.camera
        const p = this.dayPhase(), night = this.nightness()
        // the sun's arc over the day (low at dawn and dusk), the moon's over the night: one light, turned and tinted
        const dayT = Math.min(1, p / 0.8), nightT = p < 0.8 ? 0 : (p - 0.8) / 0.2
        const sunElev = 0.18 + Math.sin(dayT * Math.PI) * 0.95, moonElev = 0.35 + Math.sin(nightT * Math.PI) * 0.6
        const elev = sunElev * (1 - night) + moonElev * night
        // (the look's sun stays behind the first view's left shoulder, so that a town shows its lit side; it turns less)
        const turn = this.look ? SUN_SIDE + (dayT - 0.5) * 1.3 : dayT * Math.PI * 0.9 + 0.5
        const az = (1 - night) * turn + night * (this.look ? SUN_SIDE + (nightT - 0.5) : nightT * Math.PI * 0.6 + 2.2)
        const dir = new Vector3(Math.cos(az) * Math.cos(elev), Math.sin(elev), Math.sin(az) * Math.cos(elev)).normalize()
        // the shadow's frustum round the view, and its centre snapped to the shadow map's texels in the light's frame:
        // a centre that slid with every pan moved the map's grid under the town, and its edges crawled and shimmered
        const frustum = Math.round(Math.min(170, cam.distance * 1.5 + 30) / 10) * 10
        const texel = 2 * frustum / this.sun.shadowMapSize.x
        const target = new Vector3(cam.x, this.camera.groundAt(cam.x, cam.z), cam.z)
        const right = new Vector3().crossVectors(dir, new Vector3(0, 1, 0)).normalize(), up = new Vector3().crossVectors(right, dir)
        const u = Math.round(target.dot(right) / texel) * texel, w = Math.round(target.dot(up) / texel) * texel, f = target.dot(dir)
        target.copy(right).multiplyScalar(u).addScaledVector(up, w).addScaledVector(dir, f)
        this.sun.position.copy(target).addScaledVector(dir, 120)
        this.sun.lookAt(target)
        if (this.sun.shadowFrustum !== frustum) this.sun.shadowFrustum = frustum
        // the light's colours through the day (the Meadow waterfront's ramps, its light2: day, the golden hour, night):
        // the gold peaks with the sun just over the horizon
        const L = this.lighting
        const gold = Math.exp(-Math.abs(Math.sin(sunElev) - 0.18) * 4.9) * (1 - night)
        const tone = (out: Color, c: [ColorRepresentation, ColorRepresentation, ColorRepresentation]) => out.set(c[0]).lerp(this._c1.set(c[1]), gold).lerp(this._c2.set(c[2]), night)
        tone(this.sun.color, L.sun)
        this.sun.intensity = Math.max(1.2, 5.81 - 2.21 * gold - 5.32 * night) * L.sunIntensity
        this.fog.uniforms.warFogNight.value = night
        this.look?.sun(this.sun.color, this.sun.intensity)
        tone(this.fill.color, L.sky)
        tone(this.fill.groundColor, L.ground)
        this.fill.intensity = 1.36 * (1 - (L.nightFill ?? 0.55) * night - 0.24 * gold) * L.fillIntensity
        this.viewer.scene.environmentIntensity = Math.max(0.02, L.envIntensity - night * 0.14)
        // the haze: its colour with the light, thinner as the view closes in (distance-adapted, as the waterfront)
        const fog = this.viewer.scene.fog as FogExp2 | null
        if (fog) {
            tone(fog.color, L.haze)
            const d = cam.distance
            fog.density = L.hazeDensity / (1 + d * 0.006 + d * d * 4e-6)
        }
        this.viewer.scene.setBackgroundColor('#' + (fog ? fog.color.getHexString() : 'c8d4de'))
        const tm = this.viewer.getPlugin(TonemapPlugin)
        if (tm) { const e = Math.round((L.exposure + night * 0.46) * 100) / 100; if (tm.exposure !== e) tm.exposure = e }
        // windows glow only in the night (none by day)
        const lit = Math.round(Math.pow(night, 1.5) * 10) / 10
        if (lit !== this._glassLit) {
            this._glassLit = lit
            for (const m of this.buildings.glass) {
                const mm = m as Material & {emissive?: Color, emissiveIntensity?: number}
                mm.emissive?.set('#ffb35a')
                if (mm.emissiveIntensity !== undefined) mm.emissiveIntensity = lit * 1.6
                ;(mm as any).setDirty?.()
            }
        }
    }

    // ── Events: effects, sounds, notices

    private _handleEvents() {
        const w = this.world
        const events = w.events.splice(0)
        const me = this.me
        const camX = this.camera.x, camZ = this.camera.z
        const near = (x: number, z: number) => Math.hypot(x - camX, z - camZ) < this.camera.distance * 1.6
        const visible = (x: number, z: number) => this.reveal || this.demo || !!w.players[me].visible[Math.floor(z / TILE) * w.map.w + Math.floor(x / TILE)]
        for (const e of events) {
            this.onEvent?.(e)
            this.nature.onEvent(e as any)
            switch (e.e) {
            case 'death':
                this.units.onDeath(e)
                if (visible(e.x, e.z)) {
                    const y = heightAt(w.map, e.x, e.z)
                    this.fx.blood(e.x, y + 1, e.z)
                    // a fall in the dust
                    this.fx.dust(e.x, y, e.z, 6, 0.7, '#a89276')
                    if (near(e.x, e.z)) this.audio?.play('death', e.x, e.z)
                }
                break
            case 'impact': {
                if (!visible(e.x, e.z) || !near(e.x, e.z)) break
                const y = heightAt(w.map, e.x, e.z)
                if (e.kind === 'stone') {
                    this.fx.dust(e.x, y, e.z, 16, 1.6, '#8a7e6e')
                    this.fx.chips(e.x, y + 0.4, e.z, '#7d766a', 8)
                    this.camera.shake(0.25, e.x, e.z)
                    this.audio?.play('hit-building', e.x, e.z, 0.8)
                } else if (w.map.ground[Math.floor(e.z / TILE) * w.map.w + Math.floor(e.x / TILE)] === 4) this.fx.splash(e.x, w.map.waterLevel, e.z)
                else this.fx.dust(e.x, y, e.z, 1, 0.2, '#b8a68a')
                break
            }
            case 'destroyed': {
                this.buildings.destroyed(e.id)
                if (visible(e.x, e.z)) {
                    const def = BUILDINGS[e.type]
                    this.fx.dustRing(e.x, heightAt(w.map, e.x, e.z), e.z, def.size[0] * TILE, def.size[1] * TILE, 60)
                    this.fx.dust(e.x, heightAt(w.map, e.x, e.z) + 2, e.z, 30, def.size[0], '#5a5048')
                    this.audio?.play('collapse', e.x, e.z)
                    this.camera.shake(0.7, e.x, e.z)
                }
                if (e.owner === me) this.notice(`Your ${BUILDINGS[e.type].name} was destroyed`, 'alert', e.x, e.z)
                break
            }
            case 'placed': {
                const b = w.buildings.get(e.id)
                if (b) {
                    this.buildings.touch(b)
                    this.meadow.clear(b.tx, b.tz, b.w, b.h)
                    this.terrain.refreshHeights(b.tx - 3, b.tz - 3, b.tx + b.w + 3, b.tz + b.h + 3)
                    if (b.type !== 'wall' && b.type !== 'farm' && this.buildings.sees(b)) this.terrain.wear(b.tx, b.tz, b.w, b.h, 0.55)
                    if (e.owner === me) this.audio?.play('place', b.x, b.z)
                }
                break
            }
            case 'built': {
                const b = w.buildings.get(e.id)
                if (b && e.owner === me) {
                    this.notice(`${BUILDINGS[e.type].name} built`, 'good', b.x, b.z)
                    this.audio?.play('build-done', b.x, b.z)
                }
                break
            }
            case 'trained':
                if (e.owner === me) this.audio?.play('trained', undefined, undefined, 0.6)
                break
            case 'researched':
                if (e.owner === me) { this.notice(`${TECHS[e.tech].name} researched`, 'good'); this.audio?.play('tech') }
                break
            case 'age': {
                const p = w.players[e.owner]
                if (e.owner === me) {
                    this.notice(`The ${['Hearth', 'Kiln', 'Guild', 'Crown'][e.age]} Age dawns. Your town rebuilds.`, 'good')
                    this.audio?.play('age')
                    this.onAge(e.age)
                } else this.notice(`${p.name} has reached the ${['Hearth', 'Kiln', 'Guild', 'Crown'][e.age]} Age`, 'info')
                const hall = [...w.buildings.values()].find(b => b.owner === e.owner && b.type === 'hall')
                if (hall && visible(hall.x, hall.z)) this.fx.motes(hall.x, hall.y, hall.z, 14, '#ffd27a', 60)
                break
            }
            case 'attacked':
                if (e.owner === me) {
                    this.notice('Your people are under attack!', 'alert', e.x, e.z)
                    this.audio?.play('alert')
                }
                break
            case 'hit':
                if (visible(e.x, e.z) && near(e.x, e.z)) {
                    const y = heightAt(w.map, e.x, e.z)
                    if (e.building) {
                        this.fx.chips(e.x + (Math.random() - 0.5) * 3, y + 2 + Math.random() * 2, e.z + (Math.random() - 0.5) * 3, '#8a7a66', 4)
                        this.audio?.play('hit-building', e.x, e.z, 0.6)
                    } else {
                        this.fx.sparks(e.x, y + 1.1, e.z, 3)
                        this.fx.dust(e.x, y, e.z, 2, 0.4, '#b8a68a')
                    }
                }
                break
            case 'swing': {
                const u = w.units.get(e.id)
                if (u && near(u.x, u.z) && visible(u.x, u.z)) this.audio?.play(UNITS[u.type].cls === 'siege' ? 'ram' : 'clash', u.x, u.z, 0.7)
                break
            }
            case 'shoot': {
                const s = w.entities.get(e.id)
                if (s && s.kind !== 'node' && near(s.x, s.z) && visible(s.x, s.z)) this.audio?.play(e.kind === 'stone' ? 'throw' : 'bow', s.x, s.z, 0.6)
                break
            }
            case 'work': {
                if (!near(e.x, e.z) || !visible(e.x, e.z)) break
                const u = w.units.get(e.id)
                const y = heightAt(w.map, e.x, e.z)
                if (e.what === 'tree') {
                    this.fx.chips(u?.x ?? e.x, y + 1, u?.z ?? e.z, '#c8a070', 3)
                    this.audio?.play('chop', e.x, e.z, 0.5)
                } else if (e.what === 'stone' || e.what === 'ore') {
                    this.fx.chips(u?.x ?? e.x, y + 0.8, u?.z ?? e.z, e.what === 'ore' ? '#b07a5a' : '#a8a296', 3)
                    this.audio?.play('mine', e.x, e.z, 0.5)
                } else if (e.what === 'build' || e.what === 'repair') {
                    if (u) this.fx.chips(u.x, y + 1, u.z, '#c8b090', 3)
                    this.audio?.play('hammer', e.x, e.z, 0.5)
                } else if (e.what === 'farm') {
                    if (u) this.fx.chips(u.x, y + 0.3, u.z, '#8a6a44', 3)
                    this.audio?.play('rustle', e.x, e.z, 0.3)
                } else if (e.what === 'fish' && u) this.fx.splash(e.x, w.map.waterLevel, e.z)
                break
            }
            case 'fell': {
                const n = w.nodes.get(e.id)
                if (n && near(n.x, n.z)) this.audio?.play('fell', n.x, n.z, 0.6)
                break
            }
            case 'housing':
                if (e.owner === me) this.notice('More Homesteads are needed to house more people', 'info')
                break
            case 'fallow':
                if (e.owner === me) this.notice('A field has gone fallow: reseed it (40 wood)', 'info')
                break
            case 'lit': {
                const b = w.buildings.get(e.id)
                const p = w.players[e.owner]
                if ((w.options.victory ?? 'conquest') === 'lantern') this.notice(e.owner === me ? 'Your Lantern Spire is lit! Keep it standing.' : `${p.name}'s Lantern Spire is lit: destroy it before it burns long enough!`, e.owner === me ? 'good' : 'alert', b?.x, b?.z)
                break
            }
            case 'resigned':
                if (e.owner !== me) this.notice(`${w.players[e.owner].name} yields: their people lay down their tools and arms`, 'good')
                break
            case 'defeated': {
                const p = w.players[e.owner]
                this.notice(e.owner === me ? 'Your settlement has fallen.' : `${p.name} has been defeated`, e.owner === me ? 'alert' : 'good')
                if (e.owner === me) setTimeout(() => this.onEnd(false), 1500)
                break
            }
            case 'victory':
                setTimeout(() => this.onEnd(w.players[me].team === e.team), 1500)
                break
            case 'outlaws': {
                const dir = (x: number, z: number) => {
                    const c = w.map.w * TILE / 2, a = Math.atan2(z - c, x - c)
                    return ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'][((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8]
                }
                this.notice(`Outlaws come out of the wilds in the ${dir(e.x, e.z)}: a band of ${e.n}`, 'alert', e.x, e.z)
                break
            }
            case 'level': {
                const b = w.buildings.get(e.id)
                if (b) this.buildings.touch(b)
                break
            }
            }
        }
    }

    notice(text: string, kind: Notice['kind'], x?: number, z?: number) {
        if (this.demo) return
        // the same notice not twice within a few seconds
        const recent = this.notices.find(n => n.text === text && this.world.time - n.t < 8)
        if (recent) return
        const n: Notice = {text, kind, x, z, t: this.world.time}
        this.notices.push(n)
        if (this.notices.length > 40) this.notices.shift()
        this.onNotice(n)
    }

    // ── Saves

    save(): SaveData {
        return saveWorld(this.world)
    }

    // ── Stats

    perf() {
        const avg = (a: number[]) => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0
        const fms = avg(this._frameMs)
        // the meshes drawn in the scene's pass (each also draws in the shadow and g-buffer passes), and their triangles
        let calls = 0, triangles = 0
        this.viewer.scene.traverseVisible(o => {
            const m = o as any
            if (!m.isMesh || !m.geometry) return
            const n = m.isInstancedMesh ? m.count : 1
            if (!n) return
            calls++
            const g = m.geometry
            triangles += (g.index ? g.index.count : g.attributes.position?.count ?? 0) / 3 * n
        })
        this._lastInfo = {calls, triangles: Math.round(triangles)}
        const info = {render: this._lastInfo}
        return {
            fps: fms ? Math.round(1000 / fms) : 0, frameMs: Number(fms.toFixed(1)), tickMs: Number(avg(this._tickMs).toFixed(2)),
            units: this.world.units.size, drawnUnits: this.units?.drawn ?? 0, buildings: this.world.buildings.size,
            drawCalls: info.render.calls, triangles: info.render.triangles,
            pools: this.buildings?.stats, ticksPerSecond: TICK_RATE * this.speed,
        }
    }
}
