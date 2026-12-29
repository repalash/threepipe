import {_testFinish, _testStart} from 'threepipe'
import {type Game, GAMES, type Input, type Key, type Thing} from './games/index.js'
import {BASE, EVEN, type Layer, LAYER_IDS, LAYERS, type Look, option, type Preset, PRESETS, sheet, type Tune} from './looks.js'
import {createPanel, type PanelState} from './panel.js'
import {Stage} from './stage.js'

// The look playground: four games everyone knows, in any look. The games never change; what is explored is the look,
// taken apart into nine layers (looks.ts), each of which can be swapped while one plays.
//
// Address: #game=runner&look=clay&light=night&line=1.5 (a preset, then single layers and strengths over it).
// ?still=6 plays six seconds by itself and stops there (pictures), ?clean hides the controls. ?engine=auto (or low, medium,
// high, ultra) leaves the picture's quality to the engine's RenderQualityPlugin instead of the stage's own set-up.

const STEP = 1 / 60
const ENGINE = ['auto', 'low', 'medium', 'high', 'ultra'] as const
const pick = <T>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]

async function init() {
    const query = new URLSearchParams(location.search), phone = matchMedia('(max-width: 760px), (pointer: coarse)').matches
    if (query.has('clean')) document.body.classList.add('clean')
    const stage = new Stage(document.getElementById('mcanvas') as HTMLCanvasElement, phone, ENGINE.find(e => e === query.get('engine'))), {viewer} = stage
    const games = GAMES.map(G => new G())
    let game: Game = games[0]
    const state: PanelState = {game: game.id, look: {...PRESETS[0].look}, tune: {...EVEN}, preset: PRESETS[0], layers: LAYER_IDS.length, locked: new Set()}

    // ── the address says it all
    function read() {
        const h = new URLSearchParams(location.hash.slice(1)), p = PRESETS.find(q => q.id === h.get('look'))
        if (p || h.has('look')) state.preset = p
        state.look = {...(p ?? state.preset ?? PRESETS[0]).look}
        for (const l of LAYER_IDS) { const v = h.get(l); if (v && LAYERS[l].options.some(o => o.id === v)) state.look[l] = v }
        for (const k of Object.keys(EVEN) as (keyof Tune)[]) { const v = Number(h.get(k) ?? 1); state.tune[k] = Number.isFinite(v) ? Math.min(2, Math.max(0, v)) : 1 }
        const n = Number(h.get('layers') ?? LAYER_IDS.length)
        state.layers = Number.isInteger(n) && n >= 0 && n <= LAYER_IDS.length ? n : LAYER_IDS.length
        return games.find(g => g.id === h.get('game'))
    }
    function write() {
        const h = new URLSearchParams({game: state.game, look: state.preset?.id ?? 'own'}), from = state.preset?.look ?? PRESETS[0].look
        for (const l of LAYER_IDS) if (state.look[l] !== from[l]) h.set(l, state.look[l])
        for (const [k, v] of Object.entries(state.tune)) if (v !== 1) h.set(k, String(v))
        if (state.layers < LAYER_IDS.length) h.set('layers', String(state.layers))
        history.replaceState(null, '', '#' + h)
    }

    // ── the look: the first layers of it, over the plain grey one
    let laying = Promise.resolve()
    function lay() {
        const look = Object.fromEntries(LAYER_IDS.map((l, i) => [l, i < state.layers ? state.look[l] : BASE[l]])) as Look, tune = {...state.tune}
        panel.show(state)
        write()
        document.body.style.background = option('palette', look.palette).paper
        laying = laying.then(async() => stage.setLook(look, tune)).then(() => { due = true }).catch(e => console.error(e))
        return laying
    }
    const panel = createPanel(document.getElementById('panel')!, games.map(({id, name}) => ({id, name})), {
        game: id => start(games.find(g => g.id === id)!),
        preset: (p: Preset) => { state.preset = p; state.look = {...p.look}; state.tune = {...EVEN}; state.layers = LAYER_IDS.length; void lay() },
        layer: (l, id) => { state.look[l] = id; state.layers = Math.max(state.layers, LAYER_IDS.indexOf(l) + 1); void lay() },
        layers: n => { state.layers = n; void lay() },
        tune: (k, v) => { state.tune[k] = v; void lay() },
        lock: l => { if (state.locked.has(l)) state.locked.delete(l); else state.locked.add(l); panel.show(state) },
        shuffle: () => {
            state.preset = undefined
            // (what to avoid, no light at all and the heavy one are for choosing, not for chance)
            const skip = ['brown', 'none', 'bounce', 'grey', 'top']
            for (const l of LAYER_IDS) if (!state.locked.has(l)) state.look[l] = pick((LAYERS[l].options as readonly {id: string}[]).filter(o => !skip.includes(o.id))).id
            state.layers = LAYER_IDS.length
            void lay()
        },
        mix: () => {
            const other = pick(PRESETS.filter(p => p !== state.preset))
            const took = LAYER_IDS.filter(l => !state.locked.has(l) && other.look[l] !== state.look[l] && Math.random() < 0.5)
            for (const l of took) state.look[l] = other.look[l]
            state.layers = LAYER_IDS.length
            panel.say(took.length ? `From ${other.name}: ${took.map(l => LAYERS[l].name.toLowerCase()).join(', ')}` : 'Nothing taken this time')
            void lay()
        },
        copy: what => {
            const text = what === 'link' ? location.href : sheet(state.look, state.tune, state.preset)
            navigator.clipboard.writeText(text).then(() => panel.say(what === 'link' ? 'Link copied' : 'Copied as text'), () => panel.say('The browser did not allow copying'))
        },
    })

    // ── the game: a bot plays until someone does
    const input: Input = {held: {}, hit: {}}, message = document.getElementById('message')!, score = document.getElementById('score')!, pads = document.getElementById('pads')!
    let demo = true, clock = 0, picture = 0, drawn = -1, due = true, over = 0, time = 0, paused = false
    function start(g: Game, keep = false) {
        game = g
        state.game = g.id
        game.reset(1 + Math.floor(Math.random() * 1e6 * (query.has('still') ? 0 : 1)))
        demo = !keep
        over = 0
        due = true
        stage.setPlane(g.plane)
        pads.dataset.game = g.id
        say()
        panel.show(state)
        write()
    }
    function say() {
        message.textContent = game.over && !demo ? `${'won' in game && game.won ? 'You made it' : 'Over'}: ${game.score}. Press or tap to play again.` : demo ? `The computer is playing. ${phone ? 'Tap the game' : 'Press a key'} to take over.` : game.hint
        message.classList.toggle('faint', !demo && !game.over)
    }
    function advance(dt: number) {
        time += dt
        if (game.over) {
            if (!over) say()
            over += dt
            if (demo && over > 0.9) start(game)
            return
        }
        clock = Math.min(clock + dt, 0.1)
        while (clock >= STEP) {
            clock -= STEP
            game.step(STEP, demo ? game.bot() : input)
            input.hit = {}
        }
        const s = game.score
        if (score.textContent !== s) score.textContent = s
    }
    const things: Thing[] = []
    function draw() {
        const {fps} = option('motion', stage.look.motion)
        // (a look of few pictures a second holds each one: things and camera together)
        const now = fps ? Math.floor(time * fps) : ++picture
        if (fps && now === drawn && !due) return
        drawn = now
        due = false
        things.length = 0
        game.things(things)
        stage.time = fps ? now / fps : time
        stage.show(things, game.frame(), now)
    }

    /** a key as the game means it: seen from behind, left is the left of the one who plays */
    function press(key: Key, down: boolean) {
        const behind = option('view', stage.look.view).behind
        let k = key
        if (behind && game.id === 'snake' && (key === 'left' || key === 'right')) {
            const dir = (Math.round(-game.frame().heading / (Math.PI / 2)) + 8 + (key === 'left' ? -1 : 1)) % 4
            k = (['right', 'down', 'left', 'up'] as const)[dir]
        } else if (behind && game.id === 'platformer') k = key === 'up' ? 'right' : key === 'down' ? 'left' : key
        if (down) input.hit[k] = true
        input.held[k] = down
    }
    function take() {
        if (!demo && !(game.over && over > 0.4)) return false
        input.held = {}
        input.hit = {}
        start(game, true)
        return true
    }
    const KEYS: Record<string, Key> = {ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', KeyA: 'left', KeyD: 'right', KeyW: 'up', KeyS: 'down', Space: 'jump'}
    addEventListener('keydown', e => {
        const k = KEYS[e.code], at = e.target as HTMLElement
        if (!k || e.metaKey || e.ctrlKey || e.altKey || at.matches?.('input, textarea') || at.closest?.('#panel') && k === 'jump') return
        e.preventDefault()
        if (e.repeat) return
        take()
        press(k, true)
    })
    addEventListener('keyup', e => { const k = KEYS[e.code]; if (k) { press(k, false); input.held[k] = false } })
    addEventListener('blur', () => { input.held = {} })

    // a finger: a swipe steers the snake, a tap jumps, buttons do the rest
    const canvas = viewer.canvas
    let from: [number, number] | undefined
    canvas.addEventListener('pointerdown', e => {
        from = [e.clientX, e.clientY]
        if (take()) return
        if (game.touch === 'tap') press('jump', true)
    })
    addEventListener('pointermove', e => {
        if (!from || demo) return
        const dx = e.clientX - from[0], dy = e.clientY - from[1]
        if (game.touch === 'tap' && dy > 40) press('down', true)
        if (game.touch !== 'swipe' || Math.hypot(dx, dy) < 24) return
        press(Math.abs(dx) > Math.abs(dy) ? dx > 0 ? 'right' : 'left' : dy > 0 ? 'down' : 'up', true)
        from = [e.clientX, e.clientY]
    })
    const lift = () => { if (from && game.touch !== 'pad') input.held = {}; from = undefined }
    addEventListener('pointerup', lift)
    addEventListener('pointercancel', lift)
    for (const b of pads.querySelectorAll<HTMLButtonElement>('button')) {
        const k = b.dataset.key as Key
        b.addEventListener('pointerdown', e => { e.preventDefault(); take(); press(k, true) })
        for (const type of ['pointerup', 'pointercancel', 'pointerleave'] as const) b.addEventListener(type, () => { press(k, false) })
    }
    const fold = document.getElementById('fold') as HTMLButtonElement
    fold.onclick = () => {
        const f = document.body.classList.toggle('folded')
        fold.textContent = f ? 'Show controls' : 'Hide controls'
        fold.setAttribute('aria-expanded', String(!f))
        viewer.resize()
    }
    addEventListener('hashchange', () => { const g = read(); if (g && g !== game) start(g); void lay() })

    const first = read() ?? game
    start(first)
    await lay()
    /** plays on by itself for so many seconds, then stands still (pictures, tests) */
    const still = (seconds: number) => {
        paused = true
        for (let i = 0; i < seconds * 60; i++) advance(STEP + 1e-6)
        due = true
        draw()
    }
    // (the picture tests wait for a still picture)
    if (query.has('still') || (window as any).TESTING) still(Number(query.get('still')) || 6)
    // a device that can't keep up gets fewer pixels, a step at a time, never less than three quarters of a dot a dot
    let slow = 0, since = 0
    const keepUp = (dt: number) => {
        since += dt
        // (the first moment is for loading: not counted)
        if (since < 2) return
        slow = dt > 0.027 ? slow + dt : Math.max(0, slow - dt * 2)
        const {renderManager: r} = viewer
        if (slow < 1.3 || r.renderScale <= 0.75) return
        r.renderScale = Math.max(0.75, r.renderScale * 0.8)
        slow = since = 0
    }
    let last = performance.now()
    viewer.addEventListener('preFrame', () => {
        const now = performance.now(), took = (now - last) / 1000, dt = Math.min(0.1, took)
        last = now
        // (a tab that was hidden comes back with one long frame)
        if (!paused && took < 3 && !stage.engine) keepUp(took)
        if (!paused) advance(dt)
        if (!paused || due) draw()
    })
    // (the next picture is asked for after each one)
    const go = () => { if (!paused) viewer.setDirty(); requestAnimationFrame(go) }
    go()
    /** one frame of play, drawn (pictures in motion) */
    const step = () => { paused = true; advance(STEP + 1e-6); due = true; draw() }
    ;(window as any).__looks = {step, stage, viewer, state, PRESETS, LAYERS, LAYER_IDS, games, lay, still, start: (id: string) => start(games.find(g => g.id === id)!), get game() { return game }, resume: () => { paused = false },
        async set(id: string, over_: Partial<Record<Layer, string>> = {}) { const p = PRESETS.find(q => q.id === id)!; state.preset = p; state.look = {...p.look, ...over_}; state.layers = LAYER_IDS.length; await lay(); due = true; draw() }}
}

_testStart()
init().catch(e => {
    console.error(e)
    document.getElementById('message')!.textContent = 'Could not start: ' + (e?.message ?? e)
}).finally(_testFinish)
