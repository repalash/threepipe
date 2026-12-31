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
import {data, type Data, hasExamples, type ModelId, onData, useData} from './folk/data.js'
import {Sense} from './folk/sense.js'
import {Village} from './folk/village.js'
import {inIt, nothingPlaced, setTable} from './start.js'
import {Bar} from './talk/bar.js'
import {Bubbles} from './talk/bubbles.js'
import {anyChanged, putAllBack, withChanges} from './talk/data-view.js'
import {Ears} from './talk/ears.js'
import {Models} from './talk/models.js'
import {Inside} from './talk/inside.js'
import {Wagon} from './wagon.js'
import {Way} from './way.js'

// A small place to try things in: the sandbox of the game (../grammar-rts) on level ground, while time goes on. Its land, light, things, hands
// and brushes are the game's own; who is here does what he is told (folk/), in writing or by voice (talk/).
// ?models=0: none is loaded by itself. ?seed=: another land.

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const YAW = 34.4 * Math.PI / 180

/** only grass on it */
const plain = (f: Field) => { f.plain = true; return f }

async function init() {
    const q = new URLSearchParams(location.search), canvas = el<HTMLCanvasElement>('mcanvas'), stage = el('stage'), phone = Math.min(innerWidth, innerHeight) < 640
    const busy = (text: string, part: number) => { el('busy').textContent = text; el('loading').style.setProperty('--part', String(part)) }
    kitSoon()
    gardenSoon()
    // (all that is known, before anything reads it)
    useData(withChanges(await fetch(new URL('./data.json', import.meta.url).href).then(async r => r.json() as Promise<Data>)))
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
    Object.assign(play.world.players[0].res, data.stock)

    // ── who lives here
    let over: {x: number, y: number} | null = null
    canvas.addEventListener('pointermove', e => { const r = canvas.getBoundingClientRect(); over = {x: (e.clientX - r.left) / r.width * 2 - 1, y: 1 - (e.clientY - r.top) / r.height * 2} })
    canvas.addEventListener('pointerleave', () => { over = null })
    let sandbox: Sandbox | null = null
    const village = new Village(play, {
        things: () => game.things.all, look: part => game.lookOf(part), hour: () => field.time.hour, carried: () => sandbox?.carried ?? null,
        here: how => { const p = how === 'point' && over ? field.under(over.x, over.y) : null; return p ? {x: p.x, z: p.z} : {x: controls.goal.x, z: controls.goal.z} },
    })
    const bubbles = new Bubbles(), models = new Models(), ears = new Ears()
    stage.append(bubbles.root)
    village.said = (who, text) => { bubbles.put(who.id, who.name, text); sounds.voice('order', who.wagon ? 'scout' : 'villager') }
    // (what was understood is shown where it is)
    village.heard = (_, h) => { for (const t of h.tasks) if (t.to && t.act !== 'say') { const s = village.spot(t.to) ?? t.to; game.flash(s.x, s.z, '#ffd24a') } }
    const changed = game.things.changed
    game.things.changed = () => { changed(); village.solid() }
    village.solid()

    // ── the sandbox, open from the start
    let ui: Bar | null = null
    sandbox = new Sandbox({
        viewer, canvas, camera: cam, controls, game, field, table, over: stage, time: {get: () => weather.now, set: (h, y) => { weather.now = [h, y] }}, turned: on => { document.body.classList.toggle('sandbox', on) },
        lands: {all: [], now: () => ({land: 'flat', seed: 1}), go: async() => { /* one land only */ }}, live: {picked: () => { ui?.draw() }, name: id => village.souls.get(id)?.name},
    })
    const pick = (id: number | null) => { sandbox!.pick(id); const s = id === null ? undefined : village.spotOf(id); if (s) controls.flyTo({x: s.x, z: s.z, dist: Math.min(controls.goal.dist, 34)}) }
    const load = async(m: ModelId) => {
        if (!await models.load(m)) return
        if (m !== 'sense' || village.helps.understand) return
        const sense = await new Sense(models.embed).load()
        village.helps.understand = sense.understand
        onData(() => void sense.load())
    }
    /** who was told something last: shown when nobody is picked */
    let last: number | null = null
    const say = (text: string, voice?: {seconds: number, took: number}) => { bar.said(); void village.hear(text, sandbox!.picked, voice).then(who => { last = who[0]?.id ?? last; if (!who.length) bar.tell('Nobody is here to hear it.') }) }
    const bar: Bar = new Bar({village, models, ears, picked: () => sandbox!.picked, pick, say})
    ui = bar
    models.changed = () => bar.draw()
    const inside = new Inside(village, speed => { game.paused = !speed; game.speed = speed || 1 }), way = new Way()
    game.root.add(way.mesh)
    stage.append(bar.root, inside.root)
    village.step()
    sandbox.enter()
    bar.draw()

    // ── each picture
    const wagons = new Map<number, Wagon>(), v = new Vector3()
    let looked = '', then = performance.now(), drawn = 0
    const head = (id: number): [number, number] | null => {
        const air = game.hanging.people.find(a => a.id === id), p = air ? {x: air.root.position.x, z: air.root.position.z} : play.state.people.find(o => o.id === id)
        if (!p) return null
        v.set(p.x, (air ? air.root.position.y : high(p.x, p.z)) + (village.souls.get(id)?.wagon ? 2.5 : 2.1), p.z).project(cam as any)
        return v.z > 1 ? null : [(v.x + 1) / 2 * canvas.clientWidth, (1 - v.y) / 2 * canvas.clientHeight]
    }
    const draws = () => {
        for (const [id, o] of wagons) if (!village.souls.has(id)) { o.root.removeFromParent(); wagons.delete(id) }
        for (const s of village.souls.values()) {
            if (!s.wagon) continue
            let o = wagons.get(s.id)
            if (!o) { wagons.set(s.id, o = new Wagon()); game.root.add(o.root) }
            const air = game.hanging.people.find(a => a.id === s.id), p = play.state.people.find(a => a.id === s.id), at = air?.root.position
            if (at) o.step({x: at.x, z: at.z, angle: air!.angle}, high, s.load, data.limits.wagon, Math.max(0, at.y - high(at.x, at.z))); else if (p) o.step(p, high, s.load, data.limits.wagon)
        }
    }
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
        if (!game.paused) village.step()
        draws()
        if (game.further(now)) { if (strength.shadow) viewer.renderManager.resetShadows(); viewer.setDirty(); pace.moved(now) }
        sandbox!.step()
        bubbles.step(head)
        const seen = village.souls.get(sandbox!.picked ?? -1) ?? village.souls.get(last ?? -1) ?? null
        bubbles.tags([...village.souls.values()].map(o => ({id: o.id, name: o.name, does: o.body.task ? o.body.doing : '', one: o === seen})), head)
        if (now - drawn > 150) { drawn = now; bar.draw(); inside.draw(seen); way.draw([...village.souls.values()].map(o => o.body.way), high); sounds.outdoors(!document.hidden, field.time.hour) }
    })
    cam.fov = table.number('camera-view', 'lens')
    controls.flyTo({x: 0, z: -11, dist: phone ? 60 : 44, yaw: YAW, pitch: 36 * Math.PI / 180}, true)
    ;(window as any).__sandbox = {viewer, field, game, village, sandbox, controls, weather, models, load, say, pick, bar, wagons}
    // (gone once it was drawn)
    busy('', 1)
    requestAnimationFrame(() => requestAnimationFrame(() => { el('loading').classList.add('gone'); setTimeout(() => el('loading').remove(), 700) }))
    // the one that understands comes by itself (not on a line that is paid by what goes through it: there one asks for them)
    if (q.get('models') !== '0' && !(navigator as any).connection?.saveData) {
        // (once it has examples to compare with: before that it is of no use)
        const wants = () => { if (hasExamples() && models.state.sense === 'none') void load('sense') }
        onData(wants)
        wants()
    }
}

_testStart()
init().catch(e => {
    console.error(e)
    el('busy').textContent = 'Could not start: ' + (e?.message ?? e)
    if (!anyChanged()) return
    // (it may be what was written in the lists)
    const b = document.createElement('button')
    b.textContent = 'Put the data back and try again'
    b.style.padding = '8px 16px'
    b.onclick = () => { putAllBack(); location.reload() }
    el('loading').append(b)
}).finally(_testFinish)
