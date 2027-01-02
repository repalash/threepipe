import {
    _testFinish,
    _testStart,
    GBufferPlugin,
    getUrlQueryParam,
    HalfFloatType,
    PCFSoftShadowMap,
    SSAAPlugin,
    SSAOPlugin,
    ThreeViewer,
    Vector3,
    VignettePlugin,
} from 'threepipe'
import {BloomPlugin, DepthOfFieldPlugin, SSGIPlugin, SSReflectionPlugin, TemporalAAPlugin, VelocityBufferPlugin} from '@threepipe/webgi-plugins'
import {ColorGradePlugin} from './kit/grade.js'
import {applyLook, Sun} from './kit/look.js'
import {Sim} from './physics/sim.js'
import {WORLD, WorldConfig} from './physics/config.js'
import {Surface} from './track/surface.js'
import {ProceduralProfile} from './track/procedural.js'
import {ProceduralItems, TrackItems} from './track/items.js'
import {LEVELS, loadLevel} from './track/levels.js'
import type {TrackProfile} from './track/profile.js'
import {Run, save} from './game/run.js'
import {BIOMES} from './biomes/index.js'
import {GroundBand} from './render/ground.js'
import {PaintedStage} from './render/painted.js'
import {CarLights} from './render/lights.js'
import {ItemsView} from './render/items3d.js'
import {CAMERA_STYLES, CameraStyle, GameCamera, Shot, SHOTS} from './render/camera.js'
import {nextTask} from './render/tasks.js'
import {buildCar} from './vehicle/jeep.js'
import {DESIGNS} from './vehicle/designs.js'
import type {CarDesign} from './vehicle/jeep.js'
import {Controls} from './ui/input.js'
import {Loader} from './ui/loader.js'
import {Editor} from './ui/editor.js'
import {CustomDef, customCar, customCharacter, customRules, decodeDef, defKey, encodeDef} from './game/custom.js'
import {Hud} from './ui/hud.js'
import {GpuTimer} from './render/perf.js'
import {Dirt, Dust} from './render/effects.js'
import {maxTexture} from './kit/models.js'
import {BridgeView} from './render/bridge.js'
import {giScale, pickTier, Quality} from './render/quality.js'
import {Shafts} from './forest/air.js'
import {Trail} from './render/trail.js'
import {TyreTracks} from './render/tracks.js'
import {leafWind} from './forest/leafLight.js'
import {Sound} from './ui/sound.js'
import {macroLens} from './forest/macroLens.js'

/**
 * Peaks: a hill-climb racer with a toy truck on a forest floor. Physics in the vertical plane (planck.js, physics/),
 * an endless track from a seed (track/), a world built around it in chunks (render/), one stage per file (forest/).
 * SSGI, TAA with the velocity buffer, reflections, bloom and a macro lens from @threepipe/webgi-plugins.
 *
 * URL: ?mode=endless|meadow (skips the menu), ?seed=<n>|daily (endless), ?car=<id>, ?q=low|mid|high|ultra,
 * ?gi=half|full|off, ?scale=<render scale>, ?perf=1 (frame times).
 */

interface Mode {
    id: string
    label: string
    sub: string
    /** 'stage' (an endless track in a biome), 'level' (a fixed level with a finish) or 'custom' (made in the editor). */
    kind: 'stage' | 'level' | 'custom'
    biome: string
    make: () => {profile: TrackProfile, items: TrackItems, biome: string, levelEvery: number, name: string}
}

const seedParam = getUrlQueryParam('seed')
const daySeed = () => {
    const d = new Date()
    return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate()
}
/** A seed for every endless stage (?seed=<n>|daily, or a film's seed, overrides it). */
let seedOverride: number | null = seedParam === 'daily' ? daySeed() : seedParam ? Number(seedParam) || 1 : null
const STAGE_SEEDS: Record<string, number> = {forest: 11}
const seedOf = (biome: string) => seedOverride ?? STAGE_SEEDS[biome] ?? 1
/** The endless stages: the first one has the mode id 'endless' (links and the film API use it). */
const stageId = (biome: string) => biome === Object.keys(BIOMES)[0] ? 'endless' : biome

const MODES: Mode[] = [
    ...Object.values(BIOMES).filter(b => !b.painted).map((b): Mode => ({
        id: stageId(b.id), label: b.name, sub: (b.blurb ?? 'How far can you get?') + (b.rules ? ' · ' + b.rules.label : ''), kind: 'stage', biome: b.id,
        make: () => {
            const seed = seedOf(b.id)
            const profile = new ProceduralProfile(seed, b.character)
            return {profile, items: new ProceduralItems(profile, seed), biome: b.id, levelEvery: 200, name: b.name}
        },
    })),
    ...Object.values(LEVELS).map((def): Mode => ({
        id: def.id, label: def.name, sub: def.blurb ?? `Level, ${def.finishX - def.startX} m to the flag`, kind: 'level', biome: def.biome,
        make: () => ({...loadLevel(def), biome: def.biome, levelEvery: 0, name: def.name}),
    })),
    // the stage and car made in the editor (ui/editor.ts), from #custom=<definition> or the editor's Drive
    {id: 'custom', label: 'My track', sub: 'Made in the editor', kind: 'custom', biome: 'forest',
        make: () => {
            const d = custom!
            const profile = new ProceduralProfile(d.seed, customCharacter(d))
            return {profile, items: new ProceduralItems(profile, d.seed), biome: d.biome, levelEvery: 200, name: d.name}
        }},
]
/** The editor's current stage and car (from the URL's #custom= or the editor). */
let custom: CustomDef | null = (() => {
    const m = /[#&]custom=([A-Za-z0-9_-]+)/.exec(location.hash)
    return m ? decodeDef(m[1]) : null
})()
/** A number for a definition (the world is rebuilt when it changes). */
const customSeed = () => custom ? parseInt(defKey(custom), 36) % 1e9 : 0
const modeOf = (id: string) => MODES.find(m => m.id === id || (m.kind === 'stage' && m.biome === id))
/** The key of a mode's best distance (endless stages per seed). */
const bestKey = (id: string) => {
    const m = modeOf(id)
    if (m?.kind === 'custom') return 'best.custom.' + (custom ? defKey(custom) : '')
    return 'best.' + (m?.id ?? id) + (m?.kind === 'stage' ? '.' + seedOf(m.biome) : '')
}

async function init() {
    const giMode = getUrlQueryParam('gi') ?? 'half'
    const gi = giScale()
    const small = pickTier() === 'low'
    maxTexture.size = small ? 1024 : 0
    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: false,
        rgbm: true,
        maxHDRIntensity: 8,
        zPrepass: getUrlQueryParam('zp') !== '0',
        // a phone gets only the effects of its level: the others hold their buffers even while they are off
        plugins: [GBufferPlugin, SSAAPlugin, TemporalAAPlugin, new VignettePlugin(false), ColorGradePlugin, new DepthOfFieldPlugin(false),
            ...small ? [] : [new SSAOPlugin(undefined, 1, false), BloomPlugin, SSReflectionPlugin, new VelocityBufferPlugin(HalfFloatType), new SSGIPlugin(HalfFloatType, gi, giMode !== 'off')]],
    })
    // A camera study is driven by film.advance from its first frame. A hard cut has no temporal history.
    const study = getUrlQueryParam('groveStudy') === '1'
    if (study) {
        viewer.renderManager.webglRenderer.setAnimationLoop(null)
        const taa = viewer.getPlugin(TemporalAAPlugin)
        if (taa) taa.enabled = false
    }
    viewer.renderManager.stableNoise = true
    // threepipe stops rendering after an exception in a frame; a game should try again (a few times)
    let renderErrors = 0
    viewer.addEventListener('renderError' as any, () => {
        if (++renderErrors <= 5) setTimeout(() => { viewer.renderEnabled = true }, 300)
    })
    viewer.renderManager.renderer.shadowMap.type = PCFSoftShadowMap
    const sun = new Sun(viewer)
    const camera = new GameCamera(viewer)
    // the game view's style: ?cam=side|low|high, else the one picked in the menu (default side)
    const storedCam = (() => { try { return localStorage.getItem('peaks.cam') } catch { return null } })()
    camera.setStyle((getUrlQueryParam('cam') ?? storedCam ?? 'side') as CameraStyle)
    // the camera at its framing from the first frame (the jeep is built at the origin: never start inside it)
    camera.reset(0, 1)
    // the loading screen (index.html): the stage's name and colours, progress, a fade into the first frame
    const loader = new Loader(viewer)
    const controls = new Controls()
    const hud = new Hud()
    controls.pedal(hud.gasEl, 'gas')
    controls.pedal(hud.brakeEl, 'brake')
    const perf = new GpuTimer(viewer)
    // quality tier (?q=low|mid|high) and dynamic resolution; ?emulate=390x844 renders into a phone-sized canvas
    const emu = getUrlQueryParam('emulate')?.split('x').map(Number)
    if (emu?.length === 2) {
        const c = document.getElementById('canvas-container')!
        c.style.cssText = `width:${emu[0]}px;height:${emu[1]}px;position:absolute;left:0;top:0`
        dispatchEvent(new Event('resize'))
    }
    const quality = new Quality(viewer, pickTier(viewer), perf)

    // the car of the garage (vehicle/designs.ts): ?car=<id>, else the last one picked in the menu; its visual is built
    // when it is picked, its physics with each run
    const storedCar = (() => { try { return localStorage.getItem('peaks.car') } catch { return null } })()
    let car = DESIGNS[getUrlQueryParam('car') ?? storedCar ?? ''] ?? DESIGNS.pickup
    /** The car picked in the menu (a custom stage drives its own tuned car, then this one comes back). */
    let picked = car.id
    let jeep = buildCar(viewer, car)
    // headlights, lamp glow, brake lights (render/lights.ts)
    const carLights = new CarLights(viewer, car.lamps)
    /** Picks a car: its visual and lamps now, its physics from the next run on. */
    function setCar(id: string) {
        const d = DESIGNS[id]
        if (!d) return false
        picked = id
        try { localStorage.setItem('peaks.car', id) } catch { /* storage blocked */ }
        return setDesign(d)
    }
    /** The car in use: its visual and lamps now, its physics from the next run on. */
    function setDesign(d: CarDesign) {
        if (d === car || (d.id === car.id && JSON.stringify(d.config) === JSON.stringify(car.config))) return false
        car = d
        jeep.dispose()
        jeep = buildCar(viewer, car)
        carLights.setLamps(car.lamps)
        return true
    }
    const bridges = new BridgeView(viewer)
    const dirt = new Dirt(viewer)
    const dust = new Dust(viewer)
    // exhaust puffs on the throttle (Prime Peaks' black smoke), from the pipe under the tail
    const smoke = new Dust(viewer, '#2e2c2a', 0.4)
    // water thrown up by the wheels: drops, and a little mist
    const splash = new Dust(viewer, '#8f9488', 0.3), drops = new Dirt(viewer, '#3a372c', true)
    const tracks = new TyreTracks(viewer), sound = new Sound()
    controls.onAny = () => sound.wake()
    hud.sound = sound
    addEventListener('pointerdown', () => sound.wake())
    addEventListener('keydown', e => { if (e.key.toLowerCase() === 'm') { sound.toggle(); hud.refreshSound() } })
    let smokeAcc = 0
    /** While the loading screen is up: every mesh is drawn, wherever it is (see Loader.finish). */
    let warming = false
    const hidden: [any, boolean, boolean, number][] = []
    viewer.addEventListener('postFrame', () => {
        for (const [o, v, f, n] of hidden.splice(0)) { o.visible = v; o.frustumCulled = f; if (o.isInstancedMesh) o.count = n }
    })
    const drawAll = () => viewer.scene.traverse((o: any) => {
        if (!o.isMesh && !o.isGroup) return
        hidden.push([o, o.visible, o.frustumCulled, o.count])
        o.visible = true
        o.frustumCulled = false
        if (o.isInstancedMesh) o.count = Math.max(1, o.count)
    })
    /** Per wheel: was it out of the water (a splash when it drops in). */
    const dry = [true, true]

    let biomeId = ''
    let modeId = ''
    let worldSeed = 0
    let world: {profile: TrackProfile, wcfg: WorldConfig, ground: GroundBand | PaintedStage, shafts?: Shafts, trail?: Trail, soft: boolean, levelEvery: number, name: string} | null = null
    let sim!: Sim
    let run!: Run
    let itemsView: ItemsView | null = null
    let state: 'menu' | 'play' | 'over' | 'pause' = 'menu'

    async function setBiome(id: string) {
        if (biomeId === id) return
        biomeId = id
        const b = BIOMES[id]
        await applyLook(viewer, sun, {...b.look, fill: b.look.fill * quality.s.fill}, quality.s.shadowMap)
        quality.reflective = !!b.ground.puddles
        quality.apply()
    }

    async function loadMode(id: string) {
        const mode = modeOf(id) ?? MODES[0]
        const made = mode.make()
        const seed = mode.kind === 'stage' ? seedOf(mode.biome) : mode.kind === 'custom' ? customSeed() : 0
        const rebuild = !(world && modeId === mode.id && worldSeed === seed)
        if (rebuild) {
            loader.show(made.name, mode.kind === 'custom' ? 'Your rules, your car' : BIOMES[made.biome].rules?.label)
            loader.begin('Painting the sky', 0.02, 0.16)
        }
        await setBiome(made.biome)
        if (!rebuild) return made
        if (world) {
            world.ground.dispose()
            world.shafts?.dispose()
            world.trail?.dispose()
        }
        modeId = mode.id
        worldSeed = seed
        loader.begin('Loading the ground', 0.16, 0.76)
        // the stage's own physics: gravity, grip, bounce, drag and surface patches (track/surface.ts)
        const rules = mode.kind === 'custom' ? customRules(custom!) : BIOMES[made.biome].rules
        const surface = new Surface(rules, seed + 1, made.profile.startX)
        const wcfg: WorldConfig = {...WORLD, gravity: rules?.gravity ?? WORLD.gravity, groundFriction: rules?.friction ?? WORLD.groundFriction,
            groundRestitution: rules?.restitution ?? WORLD.groundRestitution, drag: rules?.drag, surface}
        const painted = BIOMES[made.biome].painted
        const ground = painted ? new PaintedStage(viewer, made.profile, painted, small)
            : new GroundBand(viewer, made.profile, BIOMES[made.biome], quality.s.scatter, quality.s.moss, surface)
        await ground.init()
        const real = BIOMES[made.biome].real
        let trail: Trail | undefined
        if (ground instanceof GroundBand) {
            trail = new Trail(viewer, made.profile, ground)
            await trail.init(made.biome === 'forest' && mode.kind !== 'custom' ? mode.id : undefined)
        }
        world = {trail, soft: !!BIOMES[made.biome].softGround, profile: made.profile, wcfg, ground, levelEvery: made.levelEvery, name: made.name, shafts: real.shafts && new Shafts(viewer, sun.dir, real.shafts)}
        return made
    }

    /** A fresh run of a mode (same track as last time for the same mode and seed). */
    async function start(id: string) {
        // a custom stage drives its own tuned car; the other modes the car picked in the menu
        if (modeOf(id)?.kind === 'custom' && custom) setDesign({...DESIGNS[custom.car] ?? DESIGNS.jeep, id: 'custom', config: customCar(custom)})
        else setDesign(DESIGNS[getUrlQueryParam('car') ? picked : BIOMES[modeOf(id)?.biome ?? '']?.real?.car ?? picked] ?? DESIGNS.jeep)
        const made = await loadMode(id)
        await jeep.ready
        camera.setFraming(BIOMES[made.biome].real.camera)
        camera.frame = BIOMES[made.biome].real.frame
        jeep.dirty?.(-1)
        jeep.dirty?.(BIOMES[made.biome].real.mud ?? 0.3)
        const w = world!
        // the items are made again (coins come back), from a profile identical to the world's (same seed or level)
        const items = made.items
        sim = new Sim(w.profile, car.config, w.wcfg)
        run = new Run(sim, items, w.profile.finishX)
        run.levelEvery = w.levelEvery
        if (itemsView) itemsView.dispose()
        itemsView = new ItemsView(viewer, items, w.profile)
        const p = sim.vehicle.chassis.getPosition()
        camera.view = viewAt(p.x)
        camera.reset(p.x, p.y)
        // build the ground around the start before the first frame (in slices with yields: the page stays live)
        if (loader.visible) loader.begin('Building the track', 0.76, 0.86)
        const win = BIOMES[made.biome].real.window ?? [80, 100]
        await w.ground.ensure(p.x - win[0], p.x + win[1])
        // shaders and a few frames with the camera in place under the loading screen, then the fade (the run starts
        // after it: the clock does not run while the screen is up)
        await loader.finish(film.starting || study, on => { warming = on })
        hud.resetPops()
        hud.hidePanel()
        dirt.clear()
        dust.clear()
        smoke.clear()
        splash.clear()
        drops.clear()
        tracks.clear()
        state = 'play'
        if (!film.active) hud.showHelp()
    }

    /** After a crash or an empty tank past a checkpoint: the car goes back to the checkpoint, the run goes on. */
    function respawn() {
        sim = new Sim(world!.profile, car.config, world!.wcfg, {x: run.lastCheckpoint, drop: 0.15})
        run.respawn(sim)
        const p = sim.vehicle.chassis.getPosition()
        camera.reset(p.x, p.y)
        dirt.clear()
        dust.clear()
        smoke.clear()
    }

    function finish() {
        state = 'over'
        const key = bestKey(modeId)
        const best = save.get(key)
        const newBest = run.distance > best
        if (newBest) save.set(key, Math.floor(run.distance))
        const bank = save.get('acorns') + run.coinCount
        save.set('acorns', bank)
        hud.summary({reason: run.ended!, distance: run.distance, coins: run.coinCount, total: world?.profile.finishX !== undefined ? run.items.coins.length : undefined, time: run.time, best: Math.max(best, run.distance), newBest, bank,
            bonuses: run.bonuses, level: world?.name, respawns: run.respawns}, () => start(modeId), menu)
    }

    function menu() {
        state = 'menu'
        hud.menu(MODES.filter(m => m.kind !== 'custom').map(m => ({id: m.id, label: m.label, sub: m.sub, kind: m.kind as 'stage' | 'level', best: save.get(bestKey(m.id))})), save.get('acorns'), (id) => start(id),
            {cars: Object.values(DESIGNS).map(d => ({id: d.id, label: d.name, sub: d.blurb})), car: picked, editor: () => editor.open(custom ?? undefined),
                cams: Object.entries(CAMERA_STYLES).map(([id, c]) => ({id, label: c.label})), cam: camera.style,
                pickCam: (id) => {
                    camera.setStyle(id as CameraStyle)
                    try { localStorage.setItem('peaks.cam', id) } catch { /* storage blocked */ }
                    const p = sim.vehicle.chassis.getPosition()
                    camera.reset(p.x, p.y)
                    menu()
                },
                // a new car: the run behind the menu restarts with it (same track), and the menu shows it picked
                pick: (id) => {
                    if (setCar(id)) start(modeId).then(menu)
                    else menu()
                }})
    }

    /** A level's framing at x: blended between its views. */
    function viewAt(x: number) {
        const v = world?.profile.views, c = BIOMES[biomeId]?.real
        if (!v?.length || !c) return undefined
        let i = v.findIndex(a => a.x > x)
        if (i < 0) i = v.length
        const a = v[Math.max(0, i - 1)], b = v[Math.min(v.length - 1, i)], t = b.x > a.x ? (x - a.x) / (b.x - a.x) : 0, mix = (p: number, q: number) => p + (q - p) * Math.max(0, t)
        return {width: mix(a.width, b.width), pitch: mix(a.pitch ?? c.camera.pitch, b.pitch ?? c.camera.pitch), far: mix(a.far ?? c.focus.far, b.far ?? c.focus.far)}
    }

    function pause() {
        if (state !== 'play' && state !== 'pause') return
        state = state === 'play' ? 'pause' : 'play'
        if (state === 'pause') hud.pausePanel(world!.name, pause, () => start(modeId), menu)
        else hud.hidePanel()
    }
    hud.onPause = pause
    controls.onPause = pause
    // a hidden tab does not drive on
    document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'play' && !film.active) pause() })

    controls.onRestart = () => { if (modeId) start(modeId) }

    // the editor: Drive puts the definition in the URL (a reload or a shared link opens it) and starts it
    const editor = new Editor(hud, {
        biomes: Object.values(BIOMES).filter(b => !b.painted).map(b => ({id: b.id, name: b.name})),
        cars: Object.values(DESIGNS).map(d => ({id: d.id, name: d.name})),
        drive: (d) => {
            custom = d
            history.replaceState(null, '', location.pathname + location.search + '#custom=' + encodeDef(d))
            start('custom')
        },
        back: () => menu(),
        shareUrl: (e) => location.origin + location.pathname + '#custom=' + e,
    })

    // the game loop: fixed physics steps, then everything that draws follows the interpolated state
    const fixed = {dt: 0}
    const dof = viewer.getPlugin(DepthOfFieldPlugin), focalPoint = new Vector3()
    let last = performance.now()
    viewer.addEventListener('preFrame', () => {
        const now = performance.now()
        try { frame(now) } finally { perf.update.push(performance.now() - now); if (perf.update.length > 3000) perf.update.shift() }
    })
    const frame = (now: number) => {
        const dt = fixed.dt > 0 ? fixed.dt : Math.min(0.1, (now - last) / 1000)
        last = now
        if (!sim || !world) return
        if (state === 'play' && run.ended) finish()
        // over the line the truck rolls out and stops by itself
        const home = state === 'play' && run.ending === 'finish'
        if (home) for (const b of sim.vehicle.bodies) b.setLinearDamping(1.5)
        const input = home ? {gas: false, brake: false} : state === 'play' ? controls.input : {gas: false, brake: false}
        if (state !== 'pause') sim.advance(dt, input, () => run.hasFuel)
        // a puff of dirt on landings (read before the run consumes the events)
        const landed = sim.events.reduce((n, e) => n + (e.type === 'land' && e.airTime > 0.4 ? Math.min(24, Math.round(e.airTime * 10)) : 0), 0)
        if (state === 'play' && (input.gas || input.brake) && !film.active) hud.hideHelp()
        const heard = {n: run.coinCount, b: run.bonuses.length, end: run.ending}
        if (state === 'play') {
            for (const e of sim.events) if (e.type === 'land') sound.play('land', Math.min(1, 0.2 + e.airTime * 0.6)); else if (e.type === 'crash') sound.play('crash')
            run.update(dt)
            if (run.coinCount > heard.n) sound.play('acorn', (run.coinCount % 8) / 20)
            for (const b of run.bonuses.slice(heard.b)) if (b.text === 'Fuel') sound.play('fuel'); else if (b.text === 'Checkpoint') sound.play('checkpoint')
            if (run.ending !== heard.end && run.ending === 'finish') sound.play('finish')
            if (run.respawnDue) respawn()
        } else sim.events.length = 0
        dirt.update(sim, dt, landed)
        const dusty = !world.soft && !(world.ground instanceof PaintedStage)
        dust.update(sim, dt, dusty ? landed : 0, dusty)
        {
            const v = sim.vehicle, c = v.chassis
            let wet = 0
            if (v.throttle !== 0 && !v.crashed) {
                smokeAcc += dt * (v.throttle > 0 ? 9 : 4)
                while (smokeAcc >= 1) {
                    smokeAcc -= 1
                    const p = c.getWorldPoint({x: car.exhaust[0], y: car.exhaust[1]} as any), vel = c.getLinearVelocity()
                    smoke.emit(p.x, p.y, vel.x * 0.4 - 0.8, 0.6 + Math.random() * 0.4, 0.35, 0.9)
                }
            }
            smoke.update(sim, dt, 0, false)
            for (let i = 0; i < v.wheels.length; i++) {
                const w = v.wheels[i], wv = w.getLinearVelocity()
                const p = w.getPosition(), r = v.cfg.wheels[i].radius, k = Math.min(1, Math.abs(wv.x) / 12)
                // (a log over the stream keeps the wheels dry)
                const deep = world.ground.waters.any && p.y - r < world.ground.groundAt(p.x, 0) + 0.3 ? world.ground.wetAt(p.x, 0) : -1
                wet = Math.max(wet, Math.min(1, deep * 8))
                if (deep > 0.03 && dry[i] && Math.abs(wv.x) + Math.abs(wv.y) > 2) { sound.play('splash', 0.3 + 0.7 * k); drops.splash(p.x, p.y - r * 0.6, wv.x, Math.max(0.5, k), 45) }
                dry[i] = deep <= 0.03
                if (state !== 'pause' && deep > 0.03 && Math.abs(wv.x) > 0.8) drops.splash(p.x - Math.sign(wv.x) * r * 0.5, p.y - r * 0.75, wv.x, k, Math.ceil(5 * k))
                if (!v.grounded[i] || Math.abs(wv.x) < 1.5 || !(deep > 0.03 || world.ground.puddleAt(p.x))) continue
                for (let j = 0; j < 1; j++) {
                    const s = Math.sign(wv.x)
                    splash.emit(p.x - s * r * (0.3 + 0.5 * Math.random()), p.y - r * 0.8, -s * (0.5 + 2.5 * Math.random()) * k + wv.x * 0.2,
                        1.5 + 2.5 * Math.random() * k, 0.18 + 0.2 * Math.random(), 0.45 + 0.3 * Math.random())
                }
            }
            splash.update(sim, dt, 0, false)
            drops.update(sim, state === 'pause' ? 0 : dt)
            // the truck in the world: the plants it pushes, the tracks it leaves, the mud it picks up and the water that washes it off
            const at = c.getPosition(), sp = Math.min(1, Math.abs(c.getLinearVelocity().x) / 9)
            leafWind.time.value = now / 1000
            leafWind.truck.value.set(at.x, at.y - 0.3, 0, sp)
            const wood = (x: number) => !!world!.profile.logs?.some(l => x > l.x0 && x < l.x1)
            if (world.soft) tracks.update(sim, (x, z) => world!.ground.groundAt(x, z), x => wood(x) || world!.ground.wetAt(x, 0.76) > 0 ? 0 : 0.85)
            const inMud = world.profile.features(at.x, at.x).some(f => f.kind === 'mud')
            if (v.onGround && state === 'play') jeep.dirty?.(dt * sp * (wet > 0.3 && !inMud ? -0.5 : inMud ? 0.16 : 0.003))
            let stream = 99
            for (const w of world.profile.water ?? []) if (w.kind === 'stream') stream = Math.min(stream, Math.max(0, w.x0 - at.x, at.x - w.x1))
            sound.update(dt, sim, {playing: state === 'play', fuel: run.hasFuel, wet, wood: wood(at.x), stream})
        }
        jeep.update(sim)
        const v = sim.vehicle
        carLights.update(sim, input.brake, 0)
        const follow = v.crashed ? v.head : v.chassis
        const fp = sim.pose(follow)
        const lv = follow.getLinearVelocity()
        // after a crash the camera eases in on the driver (real time: the car and the ragdoll settle), then the summary
        camera.focus = v.crashed ? 1 : 0
        const view = viewAt(fp.x)
        camera.view = view
        const cam = camera.update(dt, fp.x, fp.y, lv.x, lv.y, Math.abs(v.forwardSpeed()) / car.config.engine.topSpeed, v.airTime)
        // a filmed run builds the ground ahead at once (no time slicing), so every frame has its ground
        const win = BIOMES[biomeId]?.real.window ?? [80, 100]
        world.ground.update(cam.x - win[0], cam.x + win[1], film.active)
        world.ground.cull(cam.x, cam.w, cam.d)
        if (world.ground instanceof PaintedStage) world.ground.shade(fp)
        world.ground.flow(cam.x, now / 1000)
        world.trail?.update(cam.x, sim.time)
        itemsView?.update(cam.x, sim.time)
        bridges.update(sim, cam.x)
        if (state === 'play') itemsView?.passed(run.lastCheckpoint)
        sun.follow(cam.x, fp.y, -4)
        world.shafts?.update(cam.x, fp.y, sim.time)
        const focus = BIOMES[biomeId]?.real.focus
        if (dof) {
            dof.enabled = !!focus && quality.s.lens > 0
            if (focus && dof.pass) {
                macroLens(dof, {sharp: focus.sharp, taps: quality.s.lens, radius: 20 * Math.min(1, viewer.canvas.height / 852)})
                dof.setFocalPoint(focalPoint.set(fp.x, fp.y, 0), false)
                Object.assign(dof.pass, {depthRange: focus.range, nearBlurScale: focus.near, farBlurScale: view?.far ?? focus.far})
            }
        }
        if (warming) { world.ground.waters.buildAll(); drawAll() }
        viewer.renderManager.resetShadows()
        hud.set({coins: run.coinCount, distance: Math.min(run.distance, (world.profile.finishX ?? Infinity) - run.startX), time: run.time, fuel: run.fuel, best: save.get(bestKey(modeId)),
            progress: world.profile.finishX !== undefined ? (v.chassis.getPosition().x - world.profile.startX) / (world.profile.finishX - world.profile.startX) : undefined,
            gas: input.gas, brake: input.brake, wheelie: run.wheelie})
        hud.pops(run.bonuses)
        viewer.setDirty()
    }

    /**
     * Scripted, frame-exact runs for videos (window.peaks.film). The browser's animation loop is stopped; each
     * film.advance() renders exactly the frames asked for, each one fixed.dt of game time, with the pedals from a
     * timeline (or the bot) at that frame's time.
     */
    type Timeline = 'bot' | [number, 'gas' | 'brake' | 'both' | 'none'][] | ((t: number, s: Sim) => {gas: boolean, brake: boolean} | null)
    const bot = () => {
        const v = sim.vehicle, a = v.chassis.getAngle()
        const slope = Math.atan(world!.profile.slope(v.chassis.getPosition().x + 3))
        if (!v.onGround) {
            const rel = a - slope
            return rel > 0.3 ? {gas: false, brake: true} : rel < -0.3 ? {gas: true, brake: false} : {gas: false, brake: false}
        }
        return {gas: a < 0.75, brake: false}
    }
    const film = {
        active: false,
        /** Set while film.start() loads the stage (the ground builds in slices). */
        starting: false,
        frame: 0,
        /** Encoded frames waiting for film.pull(). */
        frames: [] as Blob[],
        /** Video time, seconds (frames * fixed.dt). */
        time: 0,
        timeline: 'bot' as Timeline,
        clock: 0,
        /** Where film.start is (load, ground, compile, warmup n, ready): a capture that stalls can say where. */
        phase: '',
        saved: {dynres: true},
        inputAt(t: number) {
            const tl = film.timeline
            if (tl === 'bot') return bot()
            // a function of the video time and the sim (null: the bot drives)
            if (typeof tl === 'function') return tl(t, sim) ?? bot()
            let k = 'none' as string
            for (const [at, what] of tl) if (at <= t) k = what
            return {gas: k === 'gas' || k === 'both', brake: k === 'brake' || k === 'both'}
        },
        /**
         * Starts a scripted run. mode: 'meadow' (default) or 'endless' (with seed); at: start x (metres) instead of
         * the start line; fps: frames per second of the video (fixed.dt = 1 / fps); timeline: 'bot' or
         * [[seconds, 'gas' | 'brake' | 'both' | 'none'], ...] (each entry holds until the next); camera: 'cinematic'
         * (default), 'game' or a shot preset of SHOTS (render/camera.ts: hero, low3q, side, high, follow, beauty) with
         * shot: {...} overriding its fields, and tripod: [x, height above the track at x, z] for a fixed camera that
         * turns to follow the car; hud: show the HUD (default false); warmup: frames rendered first, not counted (TAA
         * and GI history settle; the car holds still).
         */
        async start(o: {mode?: string, biome?: string, car?: string, seed?: number, at?: number, fps?: number, timeline?: Timeline, camera?: string, shot?: Partial<Shot>, tripod?: [number, number, number], hud?: boolean, warmup?: number} = {}) {
            if (o.seed !== undefined) seedOverride = o.seed
            if (o.car) setCar(o.car)
            film.stop()
            film.frames = []
            film.starting = true
            film.phase = 'load'
            try {
                await start(o.biome ?? o.mode ?? 'meadow')
                film.phase = 'ground'
                if (o.at !== undefined) {
                    api.at(o.at, false)
                    const x = sim.vehicle.chassis.getPosition().x
                    await world!.ground.ensure(x - 80, x + 100)
                }
            } finally {
                film.starting = false
            }
            film.timeline = o.timeline ?? 'bot'
            const cm = o.camera ?? 'cinematic'
            if (cm === 'game' || cm === 'cinematic') camera.mode = cm
            else {
                if (!SHOTS[cm] && !o.shot) throw new Error('unknown camera ' + cm + ' (' + Object.keys(SHOTS).join(', ') + ')')
                camera.mode = 'shot'
                camera.shot = {...(SHOTS[cm] ?? SHOTS.low3q), ...o.shot}
                if (o.tripod) camera.shot.tripod = [o.tripod[0], world!.profile.height(o.tripod[0]) + o.tripod[1], o.tripod[2]]
            }
            const p = sim.vehicle.chassis.getPosition()
            camera.reset(p.x, p.y)
            hud.el.style.display = o.hud ? '' : 'none'
            film.saved.dynres = quality.enabled
            quality.enabled = false
            fixed.dt = 1 / (o.fps ?? 60)
            viewer.renderManager.webglRenderer.setAnimationLoop(null)
            film.active = true
            film.frame = 0
            film.time = 0
            film.clock = performance.now()
            // shaders: compiled in parallel before the first frame (KHR_parallel_shader_compile), not in one long task
            const r = viewer.renderManager.webglRenderer as any
            // (a hidden tab polls the compile with throttled timers: compile at once there)
            film.phase = 'compile'
            // (bounded: a parallel compile that never settles, or a tab hidden while it polls, must not stall a capture)
            if (r.compileAsync && document.visibilityState === 'visible') {
                const done = await Promise.race([r.compileAsync(viewer.scene, viewer.scene.mainCamera).then(() => true), new Promise<boolean>(res => setTimeout(() => res(false), 8000))])
                if (!done) r.compile(viewer.scene, viewer.scene.mainCamera)
            } else r.compile(viewer.scene, viewer.scene.mainCamera)
            // warm-up: render with the car held (no game time passes), yielding after every frame
            const dt = fixed.dt
            fixed.dt = 1e-6
            controls.override = {gas: false, brake: false}
            for (let i = 0; i < (o.warmup ?? 30); i++) {
                film.phase = 'warmup ' + i
                await film.rendering()
                film.render()
                await nextTask()
            }
            fixed.dt = dt
            film.phase = 'ready'
            return film.status()
        },
        /**
         * Waits while rendering is off (another agent's GPU timing turn pauses the viewer): a filmed frame is drawn only
         * when the viewer may render. A hidden tab needs nothing else: the film draws each frame itself (no rAF).
         */
        async rendering() {
            while (!viewer.renderEnabled) await new Promise(res => setTimeout(res, 250))
        },
        render() {
            viewer.setDirty()
            film.clock += 1000 * fixed.dt
            viewer.renderManager.animationLoop(film.clock)
        },
        /**
         * Renders n frames. onFrame(i, canvas) runs right after each frame is drawn (the WebGL drawing buffer is
         * valid then: drawImage it or toDataURL it there). grab: also returns the last frame as a data URL.
         */
        async advance(n = 1, opts: {onFrame?: (i: number, canvas: HTMLCanvasElement) => void, grab?: string, quality?: number} = {}) {
            if (!film.active) throw new Error('peaks.film.start() first')
            let image: string | undefined, final = false
            const post = () => {
                opts.onFrame?.(film.frame, viewer.canvas)
                if (final && opts.grab) image = viewer.canvas.toDataURL(opts.grab, opts.quality ?? 0.92)
            }
            for (let i = 0; i < n; i++) {
                // the ground ahead first, in slices (the frame itself then has nothing heavy to build)
                const cx = sim.vehicle.chassis.getPosition().x
                await world!.ground.ensure(cx - 85, cx + 110)
                controls.override = film.inputAt(film.time)
                final = i === n - 1
                await film.rendering()
                viewer.addEventListener('postFrame', post)
                try { film.render() } finally { viewer.removeEventListener('postFrame', post) }
                film.frame++
                film.time += fixed.dt
                await nextTask()
            }
            return {...film.status(), image}
        },
        /**
         * Renders n frames and keeps each one encoded (JPEG by default) off the main thread (canvas.toBlob), for
         * film.pull(). The safe way to capture over a socket: record a few frames per call, pull a few per call.
         */
        async record(n = 1, o: {type?: string, quality?: number} = {}) {
            const c = document.createElement('canvas')
            const g = c.getContext('2d')!
            const pending: Promise<void>[] = []
            await film.advance(n, {onFrame: (_i, canvas) => {
                if (c.width !== canvas.width || c.height !== canvas.height) { c.width = canvas.width; c.height = canvas.height }
                g.drawImage(canvas, 0, 0)
                const k = film.frames.length
                film.frames.push(new Blob())
                pending.push(new Promise(res => c.toBlob(b => { if (b) film.frames[k] = b; res() }, o.type ?? 'image/jpeg', o.quality ?? 0.92)))
                // toBlob reads the 2D canvas when it is called: the next frame may reuse it
            }})
            await Promise.all(pending)
            return {...film.status(), stored: film.frames.length}
        },
        /** Takes up to k recorded frames, oldest first, as data URLs (keep k small: each is a few hundred kB). */
        async pull(k = 2) {
            const out: string[] = []
            for (const b of film.frames.splice(0, k)) {
                out.push(await new Promise<string>(res => {
                    const fr = new FileReader()
                    fr.onload = () => res(fr.result as string)
                    fr.readAsDataURL(b)
                }))
            }
            return out
        },
        status() {
            const v = sim.vehicle, c = v.chassis.getPosition()
            return {frame: film.frame, time: +film.time.toFixed(4), x: c.x, y: c.y, crashed: v.crashed, ended: run.ended, ending: run.ending,
                coins: run.coins, distance: run.distance, fuel: run.fuel, respawns: run.respawns}
        },
        /** Ends the scripted run: the browser loop, the HUD, the camera and dynamic resolution come back. */
        stop() {
            if (!film.active) return
            film.active = false
            fixed.dt = 0
            controls.override = null
            camera.mode = 'game'
            hud.el.style.display = ''
            quality.enabled = film.saved.dynres
            viewer.renderManager.webglRenderer.setAnimationLoop(viewer.renderManager.animationLoop)
        },
    }

    // ?biome=<id> (or ?mode=<id>) skips the menu: an endless stage by biome id, or a mode id (endless, meadow)
    const first = custom ? 'custom' : getUrlQueryParam('biome') ?? getUrlQueryParam('mode')
    await start(first && modeOf(first) ? first : 'endless')
    if (getUrlQueryParam('edit') !== null) {
        state = 'menu'
        editor.open(custom ?? undefined)
    } else if (!first) {
        state = 'menu'
        menu()
    }

    // scripted driving and inspection: window.peaks
    const api = {
        viewer, sun, camera, controls, hud, perf, dirt, quality, MODES, DESIGNS, setCar,
        get jeep() { return jeep }, get car() { return car },
        get sim() { return sim }, get run() { return run }, get world() { return world }, get state() { return state },
        start, menu,
        /** Hold the pedals from a script (null gives them back to the player). */
        drive: (gas: boolean, brake = false) => { controls.override = {gas, brake} },
        release: () => { controls.override = null },
        /** Advance a fixed time per frame (for frame-exact captures); 0 = real time. */
        fixed,
        ground: () => world?.ground.stats(),
        /** Scripted frame-exact runs for videos: see film above. */
        film,
        /** Puts the car at x on the current track (inspection and captures; the run goes on). */
        at: (x: number, buildNow = true) => {
            sim = new Sim(world!.profile, car.config, world!.wcfg, {x})
            run.sim = sim
            const p = sim.vehicle.chassis.getPosition()
            camera.view = viewAt(p.x)
            camera.reset(p.x, p.y)
            if (buildNow) world!.ground.update(p.x - 80, p.x + 100, true)
        },
    }
    ;(window as any).peaks = api
}

_testStart()
init().finally(_testFinish)
