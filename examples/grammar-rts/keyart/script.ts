import {
    ACESFilmicToneMapping, _testFinish, _testStart, GBufferPlugin, GLTFMeshOptDecodePlugin, ProgressivePlugin, RuntimeGeneratorPlugin, SSAAPlugin, SSAOPlugin, ThreeViewer, TonemapPlugin, Vector3, VignettePlugin,
} from 'threepipe'
import {BloomPlugin, DepthOfFieldPlugin, SSContactShadowsPlugin, SSGIPlugin} from '@threepipe/webgi-plugins'
import {DEFAULT_SETTINGS, Game, LIGHTING, type Settings} from '../game.js'
import {GENERATORS} from '../view/buildings.js'
import {buildWorld, SHOTS, type Shot, type Look} from './shots.js'
import {dress} from './dress.js'
import {Albedos, GRADES, type Grade} from './grades.js'

// Gablecrown's key art: finished-looking stills of the game, drawn in real time by the game's own renderer and views
// (terrain, nature, meadow, buildings from grammars, figures) from the game's camera, over one authored world (a
// seeded map grown by two computer players, then units placed and posed for each shot: shots.ts). Nothing simulates
// while a shot stands: the view is held still (Game.still) so the renderer accumulates frames (soft shadows, clean
// occlusion and light). The look of each shot (light, post-processing) is its `look` (ART-DIRECTION.md).
//
// URL: ?shot=close|town|battle|river|dusk|wide, ?look=game (the game's own settings, the "before"), ?clean=1 (no
// buttons), ?frames=N (accumulated frames). window.__keyart drives it (tools/keyart.mjs).

async function init() {
    const q = new URLSearchParams(location.search)
    const info = document.getElementById('ka-info')!
    if (q.get('clean') === '1') document.body.classList.add('clean')
    const viewer = new ThreeViewer({
        canvas: document.getElementById('mcanvas') as HTMLCanvasElement,
        msaa: true,
        renderScale: Number(q.get('scale')) || 1,
        plugins: [GBufferPlugin, SSAOPlugin, GLTFMeshOptDecodePlugin, ProgressivePlugin, SSAAPlugin, SSGIPlugin, SSContactShadowsPlugin, BloomPlugin, DepthOfFieldPlugin, VignettePlugin],
    })
    viewer.renderManager.stableNoise = true
    const cam = viewer.scene.mainCamera
    cam.controlsMode = ''
    cam.autoNearFar = false
    cam.near = 1
    cam.far = 1200
    cam.fov = 38
    cam.updateProjectionMatrix()
    await viewer.setEnvironmentMap('https://samples.threepipe.org/minimal/venice_sunset_1k.hdr').catch(e => console.warn('environment', e))
    viewer.scene.environmentIntensity = 0.62
    const generators = viewer.addPluginSync(RuntimeGeneratorPlugin)
    generators.trustedUrls.push(GENERATORS)

    const settings: Settings = {...DEFAULT_SETTINGS, quality: 'high', edgePan: false, dayNight: true}
    info.textContent = 'Growing the valley…'
    const options = buildWorld.options
    const game = new Game(viewer, generators, options, settings, null, true)
    game.reveal = true
    buildWorld.grow(game.world)
    await game.start()
    // nothing steps from here: the authored world stands as placed (idle soldiers would otherwise go to fight)
    game.paused = true
    const authored = buildWorld.author(game.world)
    for (const b of game.world.buildings.values()) game.buildings.touch(b)
    // the view catches up with the authored world (buildings rebuilt, units in place), then holds still
    info.textContent = 'Raising the buildings…'
    const t0 = performance.now()
    while (game.buildings.pending > 0 && performance.now() - t0 < 60000) await new Promise(r => setTimeout(r, 100))
    game.paused = true
    // the key art's dressing (the editor's meadow, the kit's buildings, …: dress.ts)
    info.textContent = 'Dressing the scene…'
    const dressing = await dress(game, authored, q)
    console.log('keyart dressing', JSON.stringify(dressing.stats))

    let shot: Shot = SHOTS.find(s => s.id === q.get('shot')) ?? SHOTS[0]
    let lookName: 'keyart' | 'game' = q.get('look') === 'game' ? 'game' : 'keyart'
    let grade: Grade = GRADES.find(g => g.id === q.get('grade')) ?? GRADES[0]
    const albedos = new Albedos()
    const VENICE = 'https://samples.threepipe.org/minimal/venice_sunset_1k.hdr'
    let envUrl = VENICE
    const frames = Number(q.get('frames')) || 64

    const plugins = {
        ssao: viewer.getPlugin(SSAOPlugin)!, ssgi: viewer.getPlugin(SSGIPlugin)!, sscs: viewer.getPlugin(SSContactShadowsPlugin)!, bloom: viewer.getPlugin(BloomPlugin)!,
        dof: viewer.getPlugin(DepthOfFieldPlugin)!, vignette: viewer.getPlugin(VignettePlugin)!, progressive: viewer.getPlugin(ProgressivePlugin)!, ssaa: viewer.getPlugin(SSAAPlugin)!,
        tonemap: viewer.getPlugin(TonemapPlugin)!,
    }

    /** The look: the game's own (SSAO, no accumulation) or a shot's key-art settings */
    async function applyLook(l: Look | null, g: Grade | null) {
        const P = plugins
        const k = !!l
        P.progressive.maxFrameCount = k ? frames : 1
        P.ssaa.enabled = k
        P.ssao.enabled = l ? l.ssao !== false : true
        Object.assign(P.ssao.pass!, {intensity: 0.25, occlusionWorldRadius: 1, falloff: 1.3, numSamples: 8}, l?.ssaoPass ?? {})
        game.lighting = {...LIGHTING, ...l?.lighting ?? {}, ...g?.lighting ?? {}}
        Object.assign(P.tonemap, {exposure: 1, saturation: 1, contrast: 1}, l?.tonemap ?? {}, g?.tonemap ?? {})
        P.tonemap.toneMapping = g?.toneMapping ?? ACESFilmicToneMapping
        if (g?.ao !== undefined) P.ssao.pass!.intensity *= g.ao
        const env = g?.env ?? VENICE
        if (env !== envUrl) { envUrl = env; await viewer.setEnvironmentMap(env).catch(e => console.warn('environment', e)) }
        P.ssgi.enabled = !!l?.ssgi
        if (l?.ssgi) Object.assign(P.ssgi, l.ssgi)
        P.sscs.enabled = !!l?.contact
        if (l?.contact) Object.assign(P.sscs, l.contact)
        const bloom = g?.bloom && !(l?.bloom && (l.bloom.intensity as number) > (g.bloom.intensity)) ? g.bloom : l?.bloom
        P.bloom.enabled = !!bloom
        if (bloom) Object.assign(P.bloom.pass, bloom)
        P.dof.enabled = !!l?.dof
        if (l?.dof) {
            Object.assign(P.dof.pass, l.dof.pass ?? {})
            // focused on the camera's target (a shot's own point if it names one)
            const t = l.dof.focus ? new Vector3(...l.dof.focus) : new Vector3(game.camera.x, game.camera.groundAt(game.camera.x, game.camera.z) + 1, game.camera.z)
            P.dof.setFocalPoint(t, false)
        }
        const gu = game.terrain.grassUniforms
        gu.saturation.value = g?.grass?.saturation ?? l?.grass?.saturation ?? 1
        gu.tint.value.setRGB(...(g?.grass?.tint ?? l?.grass?.tint ?? [1, 1, 1]))
        const lu = game.terrain.lawnUniforms
        lu.lawn.value = l?.lawn?.mix ?? 0
        lu.scale.value = l?.lawn?.scale ?? 3.2
        lu.color.value.set(l?.lawn ? g?.lawn ?? l.lawn.color : '#ffffff')
        // the grade's albedos on every material in the scene
        const mats = new Set<any>()
        viewer.scene.traverse((o: any) => { if (o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) mats.add(m) })
        albedos.apply(mats, g?.albedo)
        P.vignette.enabled = !!l?.vignette
        if (l?.vignette) Object.assign(P.vignette, l.vignette)
    }

    async function show(s: Shot, look = lookName, g = grade) {
        shot = s
        lookName = look
        grade = g
        gradeSel.value = g.id
        for (const b of bar.querySelectorAll('button[data-shot]')) b.classList.toggle('on', (b as HTMLElement).dataset.shot === s.id)
        game.still = false
        game.timeOfDay = s.time
        const c = s.camera(authored)
        game.camera.goal.yaw = c.yaw
        game.camera.goal.distance = c.distance
        game.camera.jump(c.x, c.z)
        // a shot's own pitch (radians down), else the game's curve by the distance
        game.camera.pitchNear = c.pitch ?? 0.55
        game.camera.pitchFar = c.pitch ?? 1.14
        game.camera.update(0)
        await applyLook(look === 'keyart' ? s.look : null, look === 'keyart' ? g : null)
        // a second of the view running (smoke rises, the figures settle), then held still to accumulate
        game.paused = true
        await new Promise(r => setTimeout(r, Number(q.get('warm')) || 1500))
        game.still = true
        game.redrawStill()
        info.textContent = `${s.name} · ${look} · ${g.name} · ${s.time.toFixed(2)} of the day · distance ${c.distance} m`
    }

    // ── The page's controls: the shots, the look, a PNG; drag to turn, shift-drag to pan, the wheel zooms
    const bar = document.getElementById('ka-bar')!
    for (const s of SHOTS) {
        const b = document.createElement('button')
        b.textContent = s.name
        b.dataset.shot = s.id
        b.onclick = () => void show(s)
        bar.appendChild(b)
    }
    const lookB = document.createElement('button')
    const lookText = () => { lookB.textContent = lookName === 'keyart' ? 'Look: key art' : 'Look: the game now' }
    lookB.onclick = () => { void show(shot, lookName === 'keyart' ? 'game' : 'keyart').then(lookText) }
    lookText()
    bar.appendChild(lookB)
    // the grade (grades.ts): the whole picture's style
    const gradeSel = document.createElement('select')
    for (const g of GRADES) { const o = document.createElement('option'); o.value = g.id; o.textContent = g.name; gradeSel.appendChild(o) }
    gradeSel.value = grade.id
    gradeSel.onchange = () => void show(shot, lookName, GRADES.find(g => g.id === gradeSel.value) ?? GRADES[0])
    bar.appendChild(gradeSel)
    const png = document.createElement('button')
    png.textContent = 'Export PNG'
    png.onclick = async() => {
        const url = await viewer.getScreenshotDataUrl({mimeType: 'image/png'})
        if (!url) return
        const a = document.createElement('a')
        a.href = url
        a.download = `gablecrown-${shot.id}.png`
        a.click()
    }
    bar.appendChild(png)
    let drag: {x: number, y: number, pan: boolean} | null = null
    viewer.canvas.addEventListener('pointerdown', e => { drag = {x: e.clientX, y: e.clientY, pan: e.shiftKey || e.button !== 0}; viewer.canvas.setPointerCapture(e.pointerId) })
    viewer.canvas.addEventListener('pointermove', e => {
        if (!drag) return
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y
        drag.x = e.clientX; drag.y = e.clientY
        if (drag.pan) game.camera.panPixels(dx, dy)
        else game.camera.rotate(-dx * 0.005)
    })
    viewer.canvas.addEventListener('pointerup', () => { drag = null })
    viewer.canvas.addEventListener('contextmenu', e => e.preventDefault())

    ;(window as any).__keyart = {
        viewer, game, plugins, authored, SHOTS, dressing,
        get shot() { return shot.id },
        GRADES,
        show: (id: string, look?: 'keyart' | 'game', g?: string) => show(SHOTS.find(s => s.id === id) ?? SHOTS[0], look, GRADES.find(x => x.id === g) ?? grade),
        /** frames accumulated so far, and how many the shot wants */
        get progress() { return {frame: viewer.renderManager.frameCount, of: plugins.progressive.maxFrameCount} },
        /** the camera as it is (to author a shot) */
        get camera() { return game.camera.state },
        perf: () => game.perf(),
    }
    await show(shot)
}

_testStart()
init().catch(e => {
    console.error(e)
    const l = document.getElementById('ka-info')
    if (l) l.textContent = 'Could not start: ' + (e?.message ?? e)
}).finally(_testFinish)
