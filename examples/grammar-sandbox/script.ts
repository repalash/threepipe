import {_testFinish, _testStart, type PerspectiveCamera, Vector3} from 'threepipe'
import {gardenSoon} from '../grammar-rts/board/garden.js'
import {MapControls} from '../grammar-rts/board/map-controls.js'
import {Field} from '../grammar-rts/field/field.js'
import {Game} from '../grammar-rts/items/game.js'
import {olderIn} from '../grammar-rts/items/older.js'
import {Pace} from '../grammar-rts/items/pace.js'
import {Sandbox} from '../grammar-rts/items/sandbox.js'
import {Sounds} from '../grammar-rts/items/sounds.js'
import {Strength} from '../grammar-rts/items/strength.js'
import {loadTable} from '../grammar-rts/items/table.js'
import {Weather} from '../grammar-rts/items/weather.js'
import {kitSoon} from '../grammar-rts/looklab/hall.js'
import {makeViewer} from '../grammar-rts/review/look.js'
import {messages, onSend, use} from './agent.js'
import {data} from './data.js'
import {loadQwen, tokenizer, writes} from './model.js'
import {Panel} from './panel.js'
import {inIt, nothingPlaced, setTable, STOCK} from './start.js'

// A clean, flat land with four people on it: the sandbox of the game (../grammar-rts) on level ground, while time goes on. Click one and type: an agent
// loop (agent.ts) does it, with a table of answers or a small model. They stand where they are otherwise.
// ?seed=: another land.

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const YAW = 34.4 * Math.PI / 180

/** only grass on it */
const plain = (f: Field) => { f.plain = true; return f }

async function init() {
    const q = new URLSearchParams(location.search), canvas = el<HTMLCanvasElement>('mcanvas'), stage = el('stage'), phone = Math.min(innerWidth, innerHeight) < 640
    const busy = (text: string, part: number) => { el('busy').textContent = text; el('loading').style.setProperty('--part', String(part)) }
    kitSoon()
    gardenSoon()
    const [made, table, played] = await Promise.all([makeViewer(canvas, phone, phone ? 12 : 24), loadTable(), fetch(new URL('../grammar-rts/items/play.json', import.meta.url).href).then(async r => r.json() as Promise<string[]>)]), {viewer} = made, has = inIt(played)
    setTable(table)
    busy('Growing the grass…', 0.35)
    olderIn(viewer)
    const field = await plain(new Field(made, table, phone ? 0.6 : 1)).load(), cam = viewer.scene.mainCamera, size = table.number('map-shape', 'size'), high = (x: number, z: number) => field.land.height(x, z)
    cam.autoNearFar = false
    const controls = new MapControls(viewer, cam, canvas, {x0: -size / 2, x1: size / 2, z0: -size / 2, z1: size / 2}, 1.4, size * 1.3), target = new Vector3()
    controls.ground = high
    // (nothing pushes the view when the mouse is at the edge: there are cards there)
    controls.edge = false
    const weather = new Weather(field, table, viewer.scene as any), strength = new Strength(made, field), pace = new Pace(viewer, strength)
    const game = new Game(viewer, field, table, i => has(i.id) ? 'final' : 'scratch'), {play} = game
    game.drawn = false
    game.moved = nothingPlaced()
    const sounds = new Sounds(table, has, () => ({x: controls.goal.x, z: controls.goal.z, d: controls.goal.dist}))
    play.heard = (e, metres) => sounds.heard(e, metres, play)
    game.town.heard = (id, x, z) => sounds.play(id, x, z, id === 'laying-sound' ? 0.4 : 0.8)

    busy('One moment…', 0.6)
    await game.start({battle: false, people: 'lowland', rivals: 0, level: 'normal', land: 'flat', seed: Number(q.get('seed') ?? 1) || 1, known: true})
    Object.assign(play.world.players[0].res, STOCK)
    // (nobody does anything by themselves)
    play.minds = true

    let sandbox: Sandbox | null = null

    // ── click one, type something
    let running = false, loading = ''
    const half = size / 2, unit = () => { const u = play.world.units.get(sandbox?.picked ?? -1); return u?.owner === 0 ? u : undefined }
    const ready = () => panel.tell(loading ? loading : running ? 'Running…' : unit() ? 'Tell this one something' : 'Click one of the four first', !loading && !running && !!unit())
    /** walks there, by the game's own path finding; says where it got to */
    const walker = (id: number) => ({walkTo: async(x: number, z: number) => new Promise<string>(done => {
        play.world.obey({c: 'move', p: 0, ids: [id], x: x + half, z: z + half})
        const order = play.world.units.get(id)?.order, wait = setInterval(() => {
            const u = play.world.units.get(id)
            if (u?.order && u.order === order) return
            clearInterval(wait)
            done(!u ? 'gone' : Math.hypot(u.x - half - x, u.z - half - z) < 1.5 ? `arrived at x ${x}, z ${z}` : `stopped at x ${(u.x - half).toFixed(1)}, z ${(u.z - half).toFixed(1)}`)
        }, 100)
    })})
    const panel = new Panel(text => {
        const u = unit()
        if (!u || running || loading) return
        running = true
        ready()
        panel.show('you', text)
        void onSend(walker(u.id), text, (what, value) => panel.show(what, value)).catch(e => { console.warn('agent:', e); panel.show('error', String(e?.message ?? e)) }).finally(() => { running = false; ready() })
    }, to => {
        use.now = to
        loading = ''
        ready()
        if (to === 'table') return
        // (a switch back meanwhile: it goes on loading, unseen)
        const say = (text: string) => { if (use.now === 'model') { loading = text; ready() } }
        say('Loading the model…')
        loadQwen(p => { say(`Loading the model… ${Math.round(p * 100)}%`) }).then(() => { say('') }, e => { console.warn('model:', e); panel.show('error', String(e?.message ?? e)); use.now = 'table'; loading = ''; panel.turned('table'); ready() })
    })
    stage.append(panel.root, panel.line)
    // (what makes the text is there when it is needed)
    writes.piece = t => panel.show('piece', t)
    void tokenizer().catch(e => { console.warn('tokenizer:', e) })

    // ── the sandbox, open from the start
    sandbox = new Sandbox({
        viewer, canvas, camera: cam, controls, game, field, table, over: stage, time: {get: () => weather.now, set: (h, y) => { weather.now = [h, y] }}, turned: on => { document.body.classList.toggle('sandbox', on) },
        lands: {all: [], now: () => ({land: 'flat', seed: 1}), go: async() => { /* one land only */ }}, live: {picked: () => ready(), name: () => undefined},
    })
    sandbox.enter()
    ready()

    // ── each picture
    let looked = '', then = performance.now(), drawn = 0
    viewer.renderManager.addEventListener('preRender', () => { viewer.scene.updateMatrixWorld(); viewer.scene.matrixWorldAutoUpdate = false })
    viewer.renderManager.addEventListener('postRender', () => { viewer.scene.matrixWorldAutoUpdate = true })
    viewer.addEventListener('preFrame', () => {
        const dist = cam.position.distanceTo(target.copy(cam.target)), key = [target.x, target.z, dist, cam.position.x, cam.position.z, cam.aspect].map(n => n.toFixed(2)).join(), now = performance.now(), dt = Math.min(0.1, (now - then) / 1000), was = field.time.hour
        then = now
        if (weather.step(dt, has, game.paused ? 0 : dt * game.speed, controls.goal, () => game.lamps())) { viewer.setDirty(); pace.moved(now) }
        if (key !== looked || was !== field.time.hour) {
            looked = key
            cam.near = Math.max(0.1, dist * 0.12)
            cam.far = dist * 4 + 60
            cam.updateProjectionMatrix()
            field.look(target, dist, cam as unknown as PerspectiveCamera)
        }
        field.update()
        if (game.further(now)) { if (strength.shadow) viewer.renderManager.resetShadows(); viewer.setDirty(); pace.moved(now) }
        sandbox!.step()
        if (now - drawn > 150) { drawn = now; sounds.outdoors(!document.hidden, field.time.hour) }
    })
    cam.fov = table.number('camera-view', 'lens')
    controls.flyTo({x: 0, z: -11, dist: phone ? 60 : 44, yaw: YAW, pitch: 36 * Math.PI / 180}, true)
    ;(window as any).__sandbox = {viewer, field, game, sandbox, controls, weather, data, messages}
    // (gone once it was drawn)
    busy('', 1)
    requestAnimationFrame(() => requestAnimationFrame(() => { el('loading').classList.add('gone'); setTimeout(() => el('loading').remove(), 700) }))
}

_testStart()
init().catch(e => {
    console.error(e)
    el('busy').textContent = 'Could not start: ' + (e?.message ?? e)
}).finally(_testFinish)
