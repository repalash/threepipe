import {_testFinish, _testStart, LoadingScreenPlugin, ThreeViewer, NeutralToneMapping, TonemapPlugin} from 'threepipe'
import {BloomPlugin, RenderQualityPlugin} from '@threepipe/webgi-plugins'
import {Game, type Input, STEP} from './game.js'
import {Sound} from './sound.js'
import {View} from './view.js'

// Island Hop: one small platformer, finished. The rules are in game.ts, the level in level.ts, what one sees in view.ts, what
// one hears in sound.ts. This file has the keys, the clock and the counters.

async function init() {
    const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T, testing = !!(window as any).TESTING
    const viewer = new ThreeViewer({canvas: get<HTMLCanvasElement>('mcanvas'), msaa: true, tonemap: true, plugins: [LoadingScreenPlugin, RenderQualityPlugin, new BloomPlugin()]})
    // (the world is in the scene itself, not in its model root, which the loading screen would take for an empty scene)
    viewer.getPlugin(LoadingScreenPlugin)!.showOnSceneEmpty = false
    const camera = viewer.scene.mainCamera
    camera.controlsMode = ''
    camera.fov = 30
    camera.autoNearFar = false
    camera.near = 4
    camera.far = 95
    const quality = viewer.getPlugin(RenderQualityPlugin)!
    // sharp edges matter more here than bounced light; on a slow machine it lowers this by itself
    quality.levels.medium.pixelRatio = 1.5
    quality.maxQuality = 'medium'
    if (testing) quality.quality = 'medium'
    Object.assign(viewer.getPlugin(TonemapPlugin)!, {toneMapping: NeutralToneMapping, exposure: 1, saturation: 1.14, contrast: 1.06})
    Object.assign(viewer.getPlugin(BloomPlugin)!.pass!, {intensity: 0.16, threshold: 1.1})

    const game = new Game(), view = new View(viewer, game), sound = new Sound()
    await view.build()

    // ── keys, a pad, or thumbs
    const held = new Set<string>(), touch: Input = {left: false, right: false, jump: false}
    const LEFT = ['ArrowLeft', 'KeyA'], RIGHT = ['ArrowRight', 'KeyD'], JUMP = ['Space', 'ArrowUp', 'KeyW', 'KeyZ', 'KeyX']
    const read = (): Input => {
        const pad = navigator.getGamepads?.().find(p => p), on = (...k: number[]) => k.some(i => pad?.buttons[i]?.pressed), side = pad?.axes[0] ?? 0, any = (k: string[]) => k.some(c => held.has(c))
        return {left: any(LEFT) || touch.left || side < -0.35 || on(14), right: any(RIGHT) || touch.right || side > 0.35 || on(15), jump: any(JUMP) || touch.jump || on(0, 1)}
    }
    const begin = () => { sound.start(); document.body.classList.add('playing') }
    addEventListener('keydown', e => {
        if (e.metaKey || e.ctrlKey || e.altKey) return
        if ([...LEFT, ...RIGHT, ...JUMP].includes(e.code)) { e.preventDefault(); held.add(e.code); begin() }
        if (e.repeat) return
        if (e.code === 'KeyM') mute()
        if (e.code === 'KeyR' || e.code === 'Enter' && game.state === 'won') again()
    })
    addEventListener('keyup', e => { held.delete(e.code) })
    addEventListener('blur', () => { held.clear(); touch.left = touch.right = touch.jump = false })
    document.addEventListener('visibilitychange', () => { sound.pause(document.hidden) })
    for (const b of document.querySelectorAll<HTMLButtonElement>('#pads button')) {
        const k = b.dataset.key as keyof Input
        b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); touch[k] = true; begin() })
        for (const t of ['pointerup', 'pointercancel'] as const) b.addEventListener(t, () => { touch[k] = false })
        b.addEventListener('contextmenu', e => { e.preventDefault() })
    }
    const muteButton = get<HTMLButtonElement>('mute')
    const mute = () => { sound.mute(!sound.muted); muteButton.setAttribute('aria-pressed', String(sound.muted)); muteButton.textContent = sound.muted ? 'Sound off' : 'Sound on' }
    muteButton.onclick = () => { mute(); muteButton.blur() }
    const again = () => { game.restart(); view.reset(); document.body.classList.remove('won'); show() }
    get<HTMLButtonElement>('again').onclick = () => { begin(); again() }

    // ── the counters
    const coins = get('coins'), stars = [...document.querySelectorAll('#stars i')], hearts = [...document.querySelectorAll('#hearts i')], all = game.level.coins.length + game.level.crates.length
    const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
    const show = () => {
        coins.textContent = String(game.coins.size + game.crates.size)
        stars.forEach((s, i) => { s.classList.toggle('on', game.stars.has(i)) })
        hearts.forEach((h, i) => { h.classList.toggle('on', i < game.health) })
    }
    const pop = (el: Element) => { el.classList.remove('pop'); void (el as HTMLElement).offsetWidth; el.classList.add('pop') }
    show()

    // ── the clock: the game goes in equal small steps, the picture shows where things are between two of them
    let left = 0, wasX = game.x, wasY = game.y, shown = false
    const tick = (dt: number, input = read()) => {
        left = Math.min(left + dt, 0.1)
        while (left > STEP - 1e-6) {
            left -= STEP
            wasX = game.x
            wasY = game.y
            game.step(input)
            for (const e of game.events.splice(0)) {
                if (e.type === 'respawn') { wasX = game.x; wasY = game.y }
                view.happen(e)
                sound.happen(e)
                if (e.type === 'coin') pop(coins)
                if (e.type === 'star') pop(stars[e.id])
                if (e.type === 'hurt' || e.type === 'die') pop(get('hearts'))
                if ('id' in e || ['hurt', 'die', 'respawn'].includes(e.type)) show()
            }
        }
        const k = left / STEP
        view.draw(dt, wasX + (game.x - wasX) * k, wasY + (game.y - wasY) * k)
        if (game.state === 'won' && game.since > 1.5 !== shown) {
            shown = !shown
            get('result').textContent = `${game.coins.size + game.crates.size} of ${all} coins, ${game.stars.size} of 3 stars, in ${clock(game.time)}`
            document.body.classList.toggle('won', shown)
            if (shown) get('again').focus()
        } else if (game.state !== 'won') shown = false
        viewer.setDirty()
    }
    // (the picture tests wait for a still picture)
    let paused = testing
    if (testing) for (let i = 0; i < 90; i++) tick(1 / 60)
    viewer.addEventListener('preFrame', (e: {deltaTime?: number}) => { if (!paused) tick(Math.min(0.1, (e.deltaTime ?? 16) / 1000)) })
    ;(window as any).islandHop = {viewer, game, view, sound, tick, pause: (on: boolean) => { paused = on }}
    document.body.classList.add('ready')
    viewer.setDirty()
}

_testStart()
init().catch(e => { console.error(e); document.body.classList.add('ready'); document.getElementById('hint')!.textContent = 'Could not start: ' + (e?.message ?? e) }).finally(_testFinish)
