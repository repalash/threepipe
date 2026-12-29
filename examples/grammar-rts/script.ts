import {BloomPlugin} from '@threepipe/webgi-plugins'
import {_testFinish, _testStart, GLTFMeshOptDecodePlugin, RuntimeGeneratorPlugin, SSAOPlugin, ThreeViewer, Vector3} from 'threepipe'
import {heightAt} from './sim/map.js'
import {Audio} from './audio.js'
import {DEFAULT_SETTINGS, Game, type Settings} from './game.js'
import {Input} from './input.js'
import {createAi} from './sim/ai.js'
import {loadWorld, SAVE_VERSION, saveCode, type SaveData, saveFileText, saveWorld} from './sim/save.js'
import {cloudKey, cloudPut} from './ui/cloud.js'
import type {Command, GameOptions} from './sim/world.js'
import {Hud} from './ui/hud.js'
import {gameOptions, Menus, type NewGame, readSave, writeSave} from './ui/menus.js'
import {ControlsCard, Guide, Hints} from './ui/tutorial.js'
import {GENERATORS} from './view/buildings.js'
import {Look, LOOK_LIGHT} from './view/look.js'
import {photos} from './items/photos.js'
import {readJson} from './storage.js'

// Gablecrown: a settlement and strategy game whose buildings are shape grammars that rebuild themselves as the game
// goes on (see DESIGN.md). This page: the viewer, the title over a live match of two computer players, new games,
// saves, settings, and `window.__game` to drive and inspect it.
//
// URL options: ?start=1 starts a game at once (&seed=, &size=, &kind=vale|highlands|fens, &ai=easy|normal|hard,
// &opponents=1..3, &folk=meadow|fell|sun, &victory=conquest|lantern); ?watch=1 a match of computer players with the map
// shown; ?demo=0 no live match behind the title; ?look=old the look before view/look.ts.

// no page zoom in the game: iOS Safari ignores the viewport's user-scalable=no, so its pinch (gesture events) and a
// double tap's zoom are stopped here as well as by touch-action (index.html); a double tap on a button still clicks
for (const t of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(t, e => e.preventDefault(), {passive: false})
let lastTouchEnd = 0
document.addEventListener('touchend', e => {
    const now = performance.now()
    if (now - lastTouchEnd < 320 && !(e.target as Element | null)?.closest?.('button, input, select, label, a, textarea')) e.preventDefault()
    lastTouchEnd = now
}, {passive: false})
document.addEventListener('dblclick', e => e.preventDefault(), {passive: false})

async function init() {
    const q = new URLSearchParams(location.search)
    const loading = document.getElementById('gc-loading')!
    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        renderScale: 'auto',
        // (meshopt: some catalog clips are compressed with it, the horse's gallop among them)
        plugins: [SSAOPlugin, GLTFMeshOptDecodePlugin, ...new URLSearchParams(location.search).get('look') === 'old' ? [] : [BloomPlugin]],
    })
    viewer.scene.mainCamera.controlsMode = ''
    viewer.scene.mainCamera.autoNearFar = false
    viewer.scene.mainCamera.near = 1
    viewer.scene.mainCamera.far = 1200
    viewer.scene.mainCamera.fov = 38
    viewer.scene.mainCamera.updateProjectionMatrix()
    // (its buildings' photos as small copies: 100 MB of them were waited for before the first house stood; ?photos=full: as they are)
    if (q.get('photos') !== 'full') await photos(viewer, true)
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr').catch(e => console.warn('environment', e))
    viewer.scene.environmentIntensity = 0.62
    // (the house project's stronger ambient occlusion, intensity .7 with 11 samples, was tried and left out: its noise
    // changes every frame, and a game that draws every frame without accumulating showed it as speckle flicker,
    // 0.02 % of the pixels on a still town against 0.000 with the defaults: tools/visual.mjs)
    const generators = viewer.addPluginSync(RuntimeGeneratorPlugin)
    generators.trustedUrls.push(GENERATORS)

    // a phone or a tablet (a touch screen, no fine pointer): medium quality without the ambient occlusion until the
    // player chooses (a phone's GPU memory: full-resolution targets at three device pixels a point, the occlusion's and
    // the shadows' on top of the town's textures, ran it out on an iPhone: textures white, buildings missing)
    const coarse = matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches
    const stored = readJson<Partial<Settings> | null>('gablecrown.settings', null)
    const settings: Settings = {...DEFAULT_SETTINGS, ...coarse && !stored ? {quality: 'medium', ssao: false} : {}, ...stored ?? {}}
    // ?quality=low|medium|high, ?shadows=0, ?ssao=0 for this visit (a slow machine, a headless check)
    if (q.get('quality')) settings.quality = q.get('quality') as Settings['quality']
    if (q.get('shadows')) settings.shadows = q.get('shadows') !== '0'
    if (q.get('ssao')) settings.ssao = q.get('ssao') !== '0'
    if (q.get('lod')) settings.lodDistance = Number(q.get('lod'))
    if (q.get('batch')) settings.batching = q.get('batch') !== '0'
    if (['full', 'auto', 'sketch', 'block'].includes(q.get('show') ?? '')) settings.show = q.get('show') as Settings['show']
    // a phone: images over 1024 px scaled down before the GPU gets them (three.js does it on upload for anything over
    // the renderer's largest texture size; a phone reports 16384). The catalog's 2k maps, forty of them in a town
    // (~920 MB on the GPU with their mipmaps), ran an iPhone out of memory: the ground's dirt white, the hall never
    // built. ?textures=N for this visit (any machine)
    const texCap = Number(q.get('textures')) || (coarse ? 1024 : 0)
    if (texCap) viewer.renderManager.webglRenderer.capabilities.maxTextureSize = Math.min(texCap, viewer.renderManager.webglRenderer.capabilities.maxTextureSize)
    // the graphics context lost (out of memory on a phone): say so, and what helps
    viewer.canvas.addEventListener('webglcontextlost', () => {
        const l = document.getElementById('gc-loading')
        if (l) { l.style.display = 'flex'; l.querySelector('p')!.textContent = 'The graphics memory ran out. Reload, then choose Settings → Graphics: Low.' }
    })
    // the game's look (view/look.ts); ?look=old: as it was before, to compare
    const look = q.get('look') === 'old' ? undefined : new Look(viewer, settings.quality, texCap ? Math.min(texCap, 512) : 0)
    const audio = new Audio()
    const unlock = () => audio.unlock()
    window.addEventListener('pointerdown', unlock)
    window.addEventListener('keydown', unlock)

    const menus = new Menus(settings)
    let game: Game | null = null, hud: Hud | null = null, input: Input | null = null, tutorial: Guide | null = null, hints: Hints | null = null, controls: ControlsCard | null = null
    let autosaveAt = 0
    let cloudSaveAt = 0, cloudSaving = false, cloudFailed = false

    const stop = () => {
        hud?.dispose(); input?.dispose(); tutorial?.dispose(); controls?.dispose(); game?.dispose()
        game = null; hud = null; input = null; tutorial = null; hints = null; controls = null
    }

    /** A match: a new one, a saved one, or the title's live one (two computer players, the map shown) */
    async function play(options: GameOptions | SaveData, mode: {demo?: boolean, tutorial?: boolean, watch?: boolean} = {}) {
        stop()
        // (behind the title the town comes up by itself: the menu can be used at once)
        loading.style.display = mode.demo ? 'none' : 'flex'
        loading.querySelector('p')!.textContent = 'Generating the map and raising the towns…'
        const g = new Game(viewer, generators, options, settings, audio, mode.demo || mode.watch)
        g.attract = !!mode.demo
        if (look) { g.look = look; g.lighting = {...LOOK_LIGHT} }
        game = g
        // (the autosaves count from this match's time: a long match before left them waiting for its time)
        autosaveAt = cloudSaveAt = g.world.time
        await g.start()
        if (game !== g) return
        audio.listener = () => ({x: g.camera.x, z: g.camera.z, d: g.camera.distance})
        if (!mode.demo) {
            input = new Input(g, viewer.canvas)
            hud = new Hud(g, input)
            hud.onMenu = () => { g.paused = true; menus.pause() }
            if (mode.watch) g.reveal = true
            controls = new ControlsCard()
            const card = controls
            hud.onControls = () => card.toggle()
            if (!mode.watch) {
                hints = new Hints(g, (text, x, z) => g.notice(text, 'hint', x, z))
                const h = hints
                g.onEvent = e => h.onEvent(e)
            }
            if (mode.tutorial) startGuide()
            g.onEnd = won => {
                g.paused = true
                menus.end(g.world, g.me, won)
            }
            menus.hide()
        }
        // wait until the first buildings stand (the title and the tests see a town)
        const t0 = performance.now()
        while (g.buildings.pending > 0 && performance.now() - t0 < 20000 && game === g) await new Promise(r => setTimeout(r, 100))
        loading.style.display = 'none'
    }

    /** The guide in the match that runs (the first match's, or again from the pause menu) */
    function startGuide() {
        if (!game || !input || !hud) return
        tutorial?.dispose()
        const g = game
        tutorial = new Guide(g, input, hud, (x, y, z) => api.screenOf(x, y, z) as [number, number] | null)
        tutorial.onEnd = () => { tutorial = null }
        g.paused = false
    }

    function newGame(n: NewGame) {
        play(gameOptions(n), {tutorial: n.tutorial})
    }

    menus.onNew = newGame
    menus.onLoad = d => play(d)
    menus.onResume = () => { if (game) game.paused = false }
    menus.onQuit = () => { title() }
    menus.onSave = slot => !!game && writeSave(slot, game.save())
    menus.onDownload = () => game && !game.demo ? game.save() : null
    menus.onSettings = () => game?.applySettings()
    menus.onGuide = () => startGuide()
    menus.onResign = () => { if (game) { game.world.command({c: 'resign', p: game.me}); game.paused = false } }

    async function title() {
        menus.matchBehind = q.get('demo') !== '0'
        menus.title()
        if (q.get('demo') !== '0') {
            const seed = 1 + Math.floor(Math.random() * 999)
            const opts: GameOptions = {seed, size: 96, kind: (['vale', 'highlands', 'fens'] as const)[seed % 3], players: [
                {name: 'Ashwick', folk: 'meadow', ai: 'normal', colour: 0}, {name: 'Dunmere', folk: 'sun', ai: 'normal', colour: 1}], revealMap: true}
            await play(opts, {demo: true})
            // a few minutes in: a village already stands
            game?.world.run(240)
        } else stop()
        loading.style.display = 'none'
    }

    // each frame: the HUD, the selection's rings, the ghost, the guide; an autosave every two minutes
    viewer.addEventListener('preFrame', () => {
        if (!game || !game.ready) return
        if (input) {
            input.updateGhost()
            input.drawSelection(1)
            tutorial?.update()
            if (hints) {
                hints.held = !!tutorial
                hints.update()
            }
        }
        hud?.update()
        audio.setNight(game.nightness())
        if (!game.demo && game.world.time - autosaveAt > 120 && game.world.winner === null) {
            autosaveAt = game.world.time
            writeSave('auto', game.save())
        }
        // the cloud autosave every three minutes of play, once the player has a save key (their first cloud save made
        // it, or Use a save key), when online; a failure said once until one works again
        if (!game.demo && cloudKey() && navigator.onLine !== false && game.world.winner === null && game.world.time - cloudSaveAt > 180 && !cloudSaving) {
            cloudSaveAt = game.world.time
            cloudSaving = true
            const g = game, d = g.save(), me = d.players.find(p => !p.ai), t = Math.floor(d.tick / 10)
            saveCode(saveFileText(d))
                .then(code => cloudPut(cloudKey()!, 'auto', `${me?.name ?? '?'} · autosave · ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, code, 'save' + SAVE_VERSION))
                .then(() => { if (cloudFailed) g.notice('Cloud autosave works again.', 'info'); cloudFailed = false })
                .catch(e => { if (!cloudFailed) g.notice('Cloud autosave failed: ' + (e as Error).message + ' (it tries again in three minutes)', 'alert'); cloudFailed = true })
                .finally(() => { cloudSaving = false })
        }
    })

    // (the page is left, or put away on a phone: the match as it is now)
    const leaving = () => { if (game?.ready && !game.demo && game.world.winner === null) { autosaveAt = game.world.time; writeSave('auto', game.save()) } }
    addEventListener('pagehide', leaving)
    document.addEventListener('visibilitychange', () => { if (document.hidden) leaving() })

    // ── window.__game: the tests' and the coordinator's handle
    const api = {
        get ready() { return !!game?.ready && (game?.buildings.pending ?? 1) === 0 },
        get game() { return game },
        get world() { return game?.world },
        /** Runs `minutes` of game time at once (the view catches up after) */
        simulate(minutes: number) {
            if (!game) return null
            const t0 = performance.now()
            game.world.run(minutes * 60)
            return {ms: Math.round(performance.now() - t0), ...api.summary()}
        },
        speed(s: number) { if (game) game.speed = s },
        pause(p = true) { if (game) game.paused = p },
        reveal(r = true) { if (game) game.reveal = r },
        command(c: Command) { game?.world.command(c) },
        /** Gives the player an AI of its own (a scripted player, for testing) */
        autoplay(level: 'easy' | 'normal' | 'hard' = 'normal') { if (game) { game.world.players[game.me].ai = level; createAi(game.world, game.me, level) } },
        camera(x: number, z: number, distance?: number, yaw?: number) {
            if (!game) return
            game.camera.lookAt(x, z, distance)
            if (yaw !== undefined) game.camera.goal.yaw = yaw
            game.camera.jump(x, z)
        },
        start(o: Partial<NewGame> = {}) { return play(gameOptions({folk: 'meadow', size: 128, kind: 'vale', opponents: 1, difficulty: 'normal', victory: 'conquest', seed: 7, tutorial: false, name: 'You', ...o})) },
        watch(o: Partial<GameOptions> = {}) {
            return play({seed: 11, size: 112, kind: 'vale', players: [{name: 'Ashwick', folk: 'meadow', ai: 'normal', colour: 0}, {name: 'Dunmere', folk: 'fell', ai: 'normal', colour: 1}], ...o}, {watch: true})
        },
        save(slot = '1') { return !!game && writeSave(slot, game.save()) },
        load(slot = '1') { const d = readSave(slot); return d ? play(d) : null },
        perf() { return game?.perf() },
        /** The match as saved now (a slot's data, a save file's) */
        saveData() { return game ? game.save() : null },
        /**
         * A save played on headless for `minutes` (a world of its own, no view): its state after, as a save without its
         * time stamp (to compare with the match loaded from the same save and run as long)
         */
        runSave(d: SaveData, minutes: number) {
            const w = loadWorld(JSON.parse(JSON.stringify(d)))
            w.run(minutes * 60)
            const out = saveWorld(w) as Partial<SaveData>
            delete out.savedAt
            return out
        },
        /** This match run on for `minutes` at once, then its state as runSave gives it */
        runOn(minutes: number) {
            if (!game) return null
            game.world.run(minutes * 60)
            const out = game.save() as Partial<SaveData>
            delete out.savedAt
            return out
        },
        /** Where an entity (or a world point) is on the screen, in CSS pixels: for scripted clicks */
        screenOf(idOrX: number, y?: number, z?: number) {
            if (!game) return null
            let p: Vector3
            if (y === undefined) {
                const e = game.world.entities.get(idOrX)
                if (!e) return null
                p = new Vector3(e.x, heightAt(game.world.map, e.x, e.z) + (e.kind === 'unit' ? 1 : 0.5), e.z)
            } else p = new Vector3(idOrX, y, z)
            const v = p.project(viewer.scene.mainCamera)
            const r = viewer.canvas.getBoundingClientRect()
            return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]
        },
        get input() { return input },
        get hud() { return hud },
        /** The ground's height at a world point (for scripted strokes) */
        heightAt: (x: number, z: number) => game ? heightAt(game.world.map, x, z) : 0,
        get guide() { return tutorial },
        get hints() { return hints },
        get controls() { return controls },
        /** The guide in this match (as the pause menu's Show the tutorial) */
        showGuide() { startGuide(); return !!tutorial },
        summary() {
            if (!game) return null
            const w = game.world
            return {
                time: Math.round(w.time), winner: w.winner, me: game.me,
                players: w.players.filter(p => !p.neutral).map(p => ({name: p.name, age: p.age, pop: p.pop, cap: p.popCap, res: Object.fromEntries(Object.entries(p.res).map(([k, v]) => [k, Math.round(v)])), alive: p.alive, score: w.score(p.id),
                    buildings: [...w.buildings.values()].filter(b => b.owner === p.id).length, killed: p.stats.killed, lost: p.stats.lost})),
                perf: game.perf(),
            }
        },
    }
    ;(window as any).__game = api

    if (q.get('start') === '1') {
        await api.start({seed: Number(q.get('seed') ?? 7), size: Number(q.get('size') ?? 128), kind: (q.get('kind') ?? 'vale') as never, difficulty: (q.get('ai') ?? 'normal') as never,
            opponents: Number(q.get('opponents') ?? 1), folk: (q.get('folk') ?? 'meadow') as never, victory: (q.get('victory') ?? 'conquest') as never})
    } else if (q.get('watch') === '1') {
        await api.watch({seed: Number(q.get('seed') ?? 11)})
    } else await title()
}

_testStart()
init().catch(e => {
    console.error(e)
    const l = document.getElementById('gc-loading')
    if (l) { l.style.display = 'flex'; l.querySelector('p')!.textContent = 'Could not start: ' + (e?.message ?? e) }
}).finally(_testFinish)
