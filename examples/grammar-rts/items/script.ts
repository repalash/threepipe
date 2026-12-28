import {_testFinish, _testStart, Mesh, type Object3D, type PhysicalMaterial, Ray, SSAOPlugin, Vector3, TorusGeometry, UnlitMaterial} from 'threepipe'
import {MapControls} from '../board/map-controls.js'
import {Store} from '../board/store.js'
import {Field} from '../field/field.js'
import {makeViewer} from '../review/look.js'
import {Notes} from '../review/notes.js'
import {Alone, GROUND_PIECE} from './alone.js'
import {icon} from '../ui/icons.js'
import {Game, type NewGame} from './game.js'
import {Blend} from './blend.js'
import {HALL_GRAMMAR} from './hall.js'
import {Handles} from './handles.js'
import {AS_MADE, idleNow, release, rulesOf} from './homes.js'
import {type Kept, Keeper, type Slot} from './keep.js'
import {olderIdle, olderIn} from './older.js'
import {SHEETS} from './sheets.js'
import {SOUND_IDS, Sounds} from './sounds.js'
import {Interface, type PanelId, PANELS} from './interface.js'
import {Pace} from './pace.js'
import {layoutNow, PLOT_GRAMMAR} from './plot.js'
import {pulling} from './pull.js'
import {represent} from './represent.js'
import {GLYPHS, HEADS, type Scale, scale, type Stop, svg, SWATCHES, TOOLS} from './scales.js'
import {LOOK, NOWHERE, ONE, type Place, PLACES, WALKERS} from './places.js'
import {seenBox} from './names.js'
import {meant} from './pick.js'
import {Sandbox} from './sandbox.js'
import {Weather} from './weather.js'
import {gardenSoon} from '../board/garden.js'
import {kitSoon} from '../looklab/hall.js'
import {Orbit} from './orbit.js'
import {hold, plotLike, preview, type Shown, spot} from './preview.js'
import {AGE_ITEMS, BUILT, type Fit, isSoldier, ITEM_OF} from '../play/match.js'
import type {BuildingType} from '../sim/defs.js'
import {faceRot} from '../sim/world.js'
import {readJson, writeJson} from '../storage.js'
import {FROM, type Item, KINDS, loadTable, type Setting, type Stage, STAGES, type Surface, SURFACES} from './table.js'

// The table of what the game is made of, to look through: every item from the base up, what it is made of and where it is
// used, its settings to try on the field at once, Palash's notes. #<id> or ?item=<id>; #me=<key> keeps notes and settings.

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const make = (tag: string, cls = '', ...inner: (Node | string)[]) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...inner); return e }

async function init() {
    const q = new URLSearchParams(location.search), canvas = el<HTMLCanvasElement>('mcanvas'), phone = Math.min(innerWidth, innerHeight) < 640
    const store = new Store(), status = (s: string) => { el('status').textContent = s }, notes = new Notes(store, status)
    // (?play=1: the game by itself, as made, with what was out of scratch when it was published: tools/play-list.mjs)
    const played: Set<string> | null = q.has('play') ? new Set(await fetch(new URL('./play.json', import.meta.url).href).then(async r => r.json())) : null
    if (played) { q.set('item', 'gablecrown'); q.set('view', 'game'); document.body.classList.add('bare', 'played'); kitSoon(); gardenSoon() }
    const [made, table] = await Promise.all([makeViewer(canvas, phone, phone ? 12 : 24), loadTable(), notes.load().catch(() => notes)]), {viewer} = made
    const items = [...table.items.values()], order = Object.keys(KINDS)
    items.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || table.level(a.id) - table.level(b.id))

    // ── settings tried here: over the table's, kept for the agents to put in it
    const own = new Map(items.flatMap(i => Object.entries(i.settings ?? {}).map(([k, s]) => [i.id + '.' + k, s.value] as const))), SLOT = 'items-settings'
    const tried: Record<string, number | string> = JSON.parse(await store.get(SLOT).catch(() => null) ?? '{}')
    const setting = (key: string): Setting | undefined => { const [id, k] = key.split('.'); return table.items.get(id)?.settings?.[k] }
    // (the map's size was the ground's until 0.3.13; and settings kept under an item's former id)
    if ('ground.size' in tried) { tried['map-shape.size'] ??= tried['ground.size']; delete tried['ground.size'] }
    for (const key of Object.keys(tried)) { const [id, k] = key.split('.'), i = table.find(id); if (i && i.id !== id) { tried[i.id + '.' + k] ??= tried[key]; delete tried[key] } }
    for (const [key, v] of Object.entries(tried)) { const s = setting(key); if (s && typeof s.value === typeof v && (!('options' in s) || s.options.includes(v as string))) s.value = v as never; else delete tried[key] }
    // (a link made with Share: the numbers it was made with)
    for (const pair of (q.get('set') ?? '').split('~~')) { const [key, v] = pair.split('~'), s = v === undefined ? undefined : setting(key); if (!s) continue; const n = typeof s.value === 'number' ? Number(v) : v; if (typeof n === 'number' ? !Number.isFinite(n) || !('min' in s) || n < s.min || n > s.max : 'options' in s ? !(s.options as string[]).includes(n) : !/^#[0-9a-f]{6}$/.test(n)) continue; s.value = n as never; tried[key] = n }
    q.delete('set')
    let keep = 0
    const kept = () => { status('Saving…'); clearTimeout(keep); keep = window.setTimeout(() => void store.put(SLOT, JSON.stringify(tried), 'Items: settings tried', true).then(() => status(store.key ? 'Saved' : 'Saved on this device only'), e => status('Not saved: ' + e.message)), 800) }

    olderIn(viewer)
    const field = await new Field(made, table, phone ? 0.6 : 1).load(), cam = viewer.scene.mainCamera, size = table.number('map-shape', 'size')
    cam.autoNearFar = false
    const controls = new MapControls(viewer, cam, canvas, {x0: -size / 2, x1: size / 2, z0: -size / 2, z1: size / 2}, 1.4, 190), target = new Vector3()
    controls.ground = (x, z) => field.land.height(x, z)
    let looked = ''
    const weather = new Weather(field, table, viewer.scene as any)
    let weathered = performance.now(), begun = false, sandbox: Sandbox | null = null
    const still = q.has('still')
    const orbit = new Orbit(cam, canvas, () => { orbit.apply(); viewer.setDirty() })
    viewer.addEventListener('preFrame', () => {
        const d = cam.position.distanceTo(target.copy(cam.target)), key = [target.x, target.z, d].map(v => v.toFixed(2)).join()
        if (key !== looked) {
            looked = key
            cam.near = Math.max(0.1, d * 0.12)
            cam.far = d * 4 + 60
            cam.updateProjectionMatrix()
            field.look(target, d)
            if (orbit.on) itemLight()
            if (!orbit.on && inGame) { if (!game.has('sun-light')) made.sun.intensity = 0; if (!game.has('sky-light')) made.sky.intensity = 0 }
        }
        const now = performance.now(), tick = orbit.on ? alone.object?.userData.tick as ((t: number) => void) | undefined : undefined
        if (tick) tick(now / 1000)
        else if (!orbit.on) {
            // (in the game time goes; on a movement's own page only what one sets)
            const dt = Math.min(0.1, (now - weathered) / 1000), was = field.time.hour
            weathered = now
            if (begun && !paperOn && weather.step(dt, id => game.has(id) && (inGame || ['world', 'gablecrown'].includes(at.id)) || at.id === id, inGame && !still && !game.paused, controls.goal, () => game.lamps())) { viewer.setDirty(); if (tick === undefined) pace.moved(now) }
            if (was !== field.time.hour) looked = ''
            field.update()
        }
        // (what moves: a new picture each time, its shadows too)
        if (tick || !orbit.on && !paperOn && game.further(now)) { viewer.renderManager.resetShadows(); viewer.setDirty(); pace.moved(now) }
        if (inGame && now - drawnAt > 180) { drawnAt = now; face.draw(); keepBy(now) }
        if (!begun) return
        sounds.outdoors(inGame && !game.paused && !document.hidden, field.time.hour)
        sandbox?.step()
        if (sandbox?.on && !inGame) sandbox.leave()
        face.guide.show(inGame && !face.sheet)
        game.point(inGame && !face.sheet ? face.guide.at : null)
    })
    // while a slider moves the item alone follows; the field, which can take a while, when it is let go. The light and the
    // lens cost nothing: at once
    /** those whose own picture is the land itself */
    const SANDS = new Set(['sandy-ground', ...table.variants('sandy-ground').map(i => i.id), 'rocky-coast']), OUTDOORS = new Set(['made-map', 'field', 'world', 'camera-view', 'gablecrown', 'day-movement', 'year-movement', 'wind-movement', ...SANDS])
    const LIGHT = new Set(['sun-light', 'sky-light', 'camera-view'])
    let soon = false, late = false
    const follow = (id: string) => { if (madeBy(id) && orbit.on) { rebuild(); return } if (LIGHT.has(id)) { apply(); return } late = true; if (soon) return; soon = true; requestAnimationFrame(() => { soon = false; if (orbit.on) itself(); else if (paperOn) { face.look(); paper() } if (at.steps) el('steps').replaceChildren(make('h2', '', 'Its steps'), steps(at)) }) }
    /** a house takes the kit a moment: built again when a slider rests or is let go, the newest numbers last */
    const madeBy = (id: string) => { const i = table.items.get(id); return !!i && (i.kind === 'general' || !!i.set) }
    let building = 0
    const rebuild = () => { clearTimeout(building); if (handles.plain) return; building = window.setTimeout(() => void show(true), 90) }
    const settle = () => { if (late && !orbit.on) { late = false; apply() } }
    let due = false
    const apply = () => { if (due) return; due = true; requestAnimationFrame(() => { due = false; field.apply(); face.forget(); face.look(); lens(); if (orbit.on) itself(); else void game.sync(everything, !inGame && at.id === 'world').then(() => { grip(); viewer.renderManager.resetShadows(); viewer.setDirty() }) }) }
    const lens = () => { cam.fov = table.number('camera-view', 'lens'); cam.updateProjectionMatrix(); cam.setDirty() }

    const alone = new Alone(viewer, field, table), blend = new Blend(viewer), pace = new Pace(viewer)
    // ── the big view: just the item, or the game with all that is out of scratch
    const game = new Game(viewer, field, table, i => stage(i))
    let drawnAt = 0, paperOn = false, inGame = false
    const sounds = new Sounds(table, id => game.has(id), () => ({x: controls.goal.x, z: controls.goal.z, d: controls.goal.dist})), keeper = new Keeper(store)
    game.play.heard = (e, metres) => { if (inGame) sounds.heard(e, metres, game.play) }
    game.play.refused = () => sounds.play('refusal-sound')
    game.town.heard = (id, x, z) => { if (inGame) sounds.play(id, x, z, id === 'laying-sound' ? 0.4 : 0.8) }
    /** those with no shape to see: a rule is read, a panel is a piece of the page */
    const onPaper = (i: Item) => ['rule', 'panel', 'technology', 'sound'].includes(i.kind) || ['panel-colour', 'panel-shape', 'icon-shape', 'game-rules', 'game-interface'].includes(i.id)
    const face = new Interface(game.play, table, {
        land: () => {
            // the land from above: grass, sand, bare, water, lighter where it is higher (as the camera sees it: right is less x)
            const L = field.land, n = 256, picture = document.createElement('canvas'), g = picture.getContext('2d')!, img = g.createImageData(n, n), S = L.like.size, w = L.water
            picture.width = picture.height = n
            const base = (x: number, z: number): number[] => { const h = L.height(x, z), i = Math.min(L.side - 1, Math.max(0, Math.round((x + S / 2) * 4))), j = Math.min(L.side - 1, Math.max(0, Math.round((z + S / 2) * 4))); if (w && h < w.level && Math.hypot(x - w.at[0], z - w.at[1]) < w.side) return [72, 138, 172]; if (L.sand[j * L.side + i] > 0) return [238, 208, 150]; if (L.samples[(j * L.side + i) * 2 + 1] < 0.5) return [150, 112, 80]; return [104, 158, 78] }
            for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const x = (0.5 - (a + 0.5) / n) * S, z = (0.5 - (b + 0.5) / n) * S, c = base(x, z), k = Math.max(0.6, Math.min(1.35, 1 + (L.height(x, z) - L.height(x - 1.6, z - 1.6)) * 0.35 + L.height(x, z) * 0.02)); img.data.set([c[0] * k, c[1] * k, c[2] * k, 255], (b * n + a) * 4) }
            g.putImageData(img, 0, 0)
            return {picture, size: S}
        },
        view: () => ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).flatMap(([a, b]) => { const p = field.under(a, b) ?? field.under(a, b * 0.4); return p ? [[p.x, p.z] as [number, number]] : [] }),
        look: (x, z) => { controls.touched = true; controls.flyTo({x, z}) },
        begin: async n => newGame(n), keeper, sounds, keep: async s => keepGame(s), goOn: async s => { const k = await keeper.get(s); await newGame(k.chosen, k) },
        speed: v => { if (v) game.speed = v; return game.speed }, camera: () => ({x: controls.goal.x, z: controls.goal.z, dist: controls.goal.dist}), minute: () => table.number('raiding-rule', 'first'), shop: () => false,
        dot: (x, up, z) => { const v = new Vector3(x, field.land.height(x, z) + up, z).project(cam as any); return v.z > 1 ? null : [(v.x + 1) / 2 * canvas.clientWidth, (1 - v.y) / 2 * canvas.clientHeight] },
        canFight: () => game.canFight, has: id => game.has(id), covered: on => { game.paused = on || !!sandbox?.on; if (on && innerWidth < 1000) document.body.classList.add('bare') },
        place: type => chooseSite(type), placing: () => site && {type: site.type, fit: site.fit}, turn: () => turnSite(), here: () => buildHere(), soldiers: () => { const p = game.play; p.pick(p.state.people.filter(u => isSoldier(u.kind)).map(u => u.id)) },
        on: rule => game.has(rule), seen: (x, z) => game.play.seen(x, z), playerColour: () => table.colour('coat-fabric', 'player'),
    })
    el('stage').append(face.root)
    /** a game with what was chosen: the cards out of the way, the camera at the new town */
    const newGame = async(n: NewGame, old?: Kept) => {
        chooseSite(null)
        controls.touched = false
        if (at.id !== 'gablecrown') go(table.get('gablecrown'))
        look(false)
        document.body.classList.add('bare')
        // (the page may be putting the game together still: one after the other)
        await inIt(true, async() => game.start(n, old?.game, old?.land))
        face.forget()
        if (old) { weather.now = [old.hour, old.season]; settled = String(game.home); controls.flyTo(old.look, true) } else { weather.now = [game.has('day-movement') ? table.number('day-movement', 'hour') : 11, game.has('year-movement') ? table.number('year-movement', 'season') : 1.6]; toTown() }
        keptAt = game.play.state.time
        looked = ''
        viewer.renderManager.resetShadows()
        viewer.setDirty()
    }
    /** the game written down in a place; what it is called there says how far it is */
    const keepGame = async(s: Pick<Slot, 'id' | 'far'>) => {
        const p = game.play, {state} = p, c = game.chosen ?? {battle: false, people: 'lowland', rivals: 1, level: 'normal', land: table.choice('made-map', 'land'), seed: table.number('made-map', 'seed'), known: false}, [hour, season] = weather.now, {x, z, dist} = controls.goal
        await keeper.put(s, `${Math.max(1, Math.round(state.time / 60))} min, ${table.get(AGE_ITEMS[state.age]).name}, ${state.rivals.length ? 'against ' + state.rivals.map(r => r.name).join(', ') : 'a peaceful town'}`, {v: 1, chosen: c, game: p.save(), ...game.changed ? {land: game.changed} : {}, hour, season, look: {x, z, dist}})
    }
    /** kept by itself: only a game one has begun, every few minutes and when the page is left */
    let keptAt = 0
    const worth = () => !!game.chosen && game.has('saving-rule') && !game.play.state.over && game.play.state.time - keptAt > 5
    const byItself = () => { keptAt = game.play.state.time; keepGame({id: 'auto', far: false}).catch(e => game.play.tell((e as Error).message)) }
    const keepBy = (_now: number) => { if (worth() && game.play.state.time - keptAt > table.number('saving-rule', 'every') * 60) byItself() }
    document.addEventListener('visibilitychange', () => { if (document.hidden && worth()) byItself() })
    addEventListener('pagehide', () => { if (worth()) byItself() })
    /** the camera to one's own town */
    const toTown = () => { const c = game.play.state.town; if (!c) return; settled = String(game.home); controls.flyTo({x: c.x, z: c.z - 6, dist: phone ? 95 : 74, yaw: 34.4 * Math.PI / 180, pitch: 38 * Math.PI / 180}, true) }
    // ── a number changed, by a scale or by a grip: kept, its scales moved, and the picture after it. 50 steps to go back
    const scales = new Map<string, Scale[]>()
    const put = (key: string, v: number | string) => {
        const s = setting(key)!
        s.value = v as never
        if (v === own.get(key)) delete tried[key]; else tried[key] = v
        for (const o of scales.get(key) ?? []) o.sync()
        idle()
        // (while it is pulled blocks follow, where there are any)
        if (!pulling() || handles.plain || key.split('.')[0] !== at.id || !handles.follow(key.split('.')[1])) follow(key.split('.')[0])
        if (key === 'camera-view.tilt') controls.flyTo({pitch: Number(v) * Math.PI / 180}, true)
        kept()
    }
    let before: Record<string, number | string> | null = null
    const undone: Record<string, number | string>[] = [], redone: Record<string, number | string>[] = []
    const begin = () => { before = {...tried} }
    const ended = () => {
        const b = before
        before = null
        if (!b || JSON.stringify(Object.entries(b).sort()) === JSON.stringify(Object.entries(tried).sort())) return
        undone.push(b)
        if (undone.length > 50) undone.shift()
        redone.length = 0
        buttons()
    }
    const goBack = (from: typeof undone, to: typeof undone) => {
        const s = from.pop()
        if (!s || pulling()) return
        to.push({...tried})
        for (const key of new Set([...Object.keys(tried), ...Object.keys(s)])) { const v = s[key] ?? own.get(key)!; if (setting(key)!.value !== v) put(key, v) }
        settle()
        buttons()
    }
    const buttons = () => {
        el<HTMLButtonElement>('undo').disabled = !undone.length
        el<HTMLButtonElement>('redo').disabled = !redone.length
        el<HTMLButtonElement>('reset').disabled = !Object.keys(tried).some(k => k.startsWith(at.id + '.'))
    }
    /** the part of the picture that no card covers */
    const free = () => {
        const w = canvas.clientWidth, h = canvas.clientHeight
        if (document.body.classList.contains('clean')) return {left: 0, right: w, top: 0, bottom: h}
        const card = el('panel').getBoundingClientRect(), side = card.top < h * 0.5 && card.width ? w - card.left + 6 : 0, deck = el('deck').getBoundingClientRect()
        return {left: side, right: w - side, top: el('bar').getBoundingClientRect().bottom, bottom: deck.height && !inGame ? deck.top : h}
    }
    // ── grips on the thing itself: pulling one is moving its scale (handles.ts)
    const handles: Handles = new Handles(viewer, cam, canvas, table, {
        begin, put: (of, key, v) => put(`${of}.${key}`, v),
        pieces: id => layoutNow(plotLike(table, id)),
        live: () => follow(at.id),
        done: changed => { ended(); if (!changed) return; clearTimeout(building); if (orbit.on) void show(true); else { late = true; settle() } },
        frame: free,
    }, el('stage'))
    /** grips or names on the picture: both at once hide it */
    let gripping = true
    const grips = () => gripping && Handles.has(at) && !paperOn && !document.body.classList.contains('clean')
    const grip = () => {
        const can = Handles.has(at) && !paperOn && (orbit.on || inGame && !!game.one(at.id, spotted))
        el('handles').hidden = !can
        el('handles').setAttribute('aria-pressed', String(grips()))
        handles.show(can ? at : null, orbit.on ? alone.object : inGame ? game.one(at.id, spotted) : null, grips())
    }
    /** what is on show in place of a picture: the steps of a rule, a panel by itself */
    const paper = () => {
        const box = el('paper')
        paperOn = !inGame && onPaper(at)
        box.hidden = !paperOn
        document.body.classList.toggle('gaming', inGame)
        el('drawn').hidden = !inGame && !['gablecrown', 'world'].includes(at.id)
        if (inGame) { face.show(PANELS.filter(p => game.has(p))); return }
        const only: PanelId[] = !paperOn ? [] : at.kind === 'panel' ? PANELS.filter(p => p === at.id) : at.id === 'game-interface' ? PANELS.filter(p => !(SHEETS as readonly string[]).includes(p)) : at.id === 'panel-colour' || at.id === 'panel-shape' ? ['stock-panel', 'picked-panel', 'order-panel'] : []
        face.show(only, true)
        if (at.kind === 'rule' || at.kind === 'technology') box.replaceChildren(make('div', 'steps card-steps', make('h2', '', at.name), steps(at)))
        else if (at.kind === 'sound') { const b = make('button', 'show', 'Play it') as HTMLButtonElement; b.disabled = !SOUND_IDS.includes(at.id); b.onclick = () => void sounds.alone(at.id); box.replaceChildren(make('div', 'steps card-steps', make('h2', '', at.name), make('p', '', at.says), b)) } else if (at.kind === 'panel' && at.from === 'later') box.replaceChildren(make('div', 'steps card-steps', make('h2', '', at.name), make('p', '', at.says), make('p', '', at.see!)))
        else if (at.id === 'game-rules') box.replaceChildren(make('div', 'steps card-steps', make('h2', '', 'The rules'), make('ol', '', ...at.made!.map(m => { const i = table.get(m.item), b = make('button', `chip ${stage(i)}`, i.name); b.onclick = () => go(i); return make('li', '', b, ' ' + i.says) }))))
        else if (at.id === 'icon-shape') { const b = make('div', 'big-icon'); b.innerHTML = icon(table.choice('icon-shape', 'shown')); (b.firstElementChild as SVGElement).style.strokeWidth = String(table.number('icon-shape', 'line')); b.style.color = table.colour('panel-colour', 'ink'); b.style.background = table.colour('panel-colour', 'paper'); box.replaceChildren(b, make('p', '', `In the game: ${table.number('icon-shape', 'size')} px`)) } else box.replaceChildren()
    }
    /** a rule's steps, its numbers in them, those being followed marked */
    const steps = (i: Item) => make('ol', '', ...i.steps!.map((t, k) => { const n = inGame ? game.play.state.people.filter(p => p.why === `${i.id}.${k + 1}`).length : 0, e = make('li', n ? 'now' : '', ...t.split(/(\{\w+\})/).map(u => { const w = /^\{(\w+)\}$/.exec(u)?.[1]; return w ? make('b', '', String(+table.number(i.id, w).toFixed(2))) : u })); if (n) e.append(make('small', '', ` now: ${n}`)); return e }))
    let just = !['game', 'field'].includes(q.get('view') ?? ''), naming = true
    const sun_ = new Vector3()
    const ssao = viewer.getPlugin(SSAOPlugin)!.pass!, around = ssao.occlusionWorldRadius
    /** the light on an item alone: all of it sharp; a light shows what it does by itself */
    function itemLight() {
        made.dof.enabled = false
        // (the homes of the library in the light they were made in)
        const asMade = !!alone.object?.userData.asMade
        viewer.scene.environmentIntensity = asMade ? AS_MADE.around : 0.12
        if (asMade) { made.sky.intensity = 0; made.sun.color.set(AS_MADE.sun); made.sun.intensity = AS_MADE.strength }
        if (at.id === 'sun-light') made.sky.intensity = 0
        if (at.id === 'sky-light') made.sun.intensity = 0
        // a wide one (all of the land): the sun far enough off to be over all of it
        const {reach, middle} = alone.frame, {sun} = made
        sun.shadowFar = 160
        if (reach > 40) {
            sun.position.sub(sun_.copy(cam.target)).normalize().multiplyScalar(reach * 1.6).add(middle)
            sun.lookAt(middle)
            sun.shadowFrustum = reach * 2.1
            sun.shadowFar = reach * 3.4
        }
    }
    /** the item by itself in the big view, if that is asked for and there is anything to see; made again when a setting changes */
    function itself() {
        if (shown && (just || stage(at) === 'scratch')) hold(shown)
        ring()
        // (the game itself can be played as far as it is, wherever its own item stands)
        const has = !onPaper(at) && alone.show(at, shown), scratch = stage(at) === 'scratch' && at.id !== 'gablecrown', wide = OUTDOORS.has(at.id), was = orbit.on
        inGame = !just && !scratch
        const on = has && !inGame, all = inGame || ['world', 'gablecrown', 'made-map', 'day-movement', 'year-movement', 'wind-movement'].includes(at.id)
        for (const b of el('views').children as Iterable<HTMLButtonElement>) {
            const mine = b.dataset.view === 'item'
            b.setAttribute('aria-pressed', String(mine !== inGame))
            b.disabled = mine ? !has && !wide && !onPaper(at) : scratch
            if (!mine) b.title = scratch ? 'In scratch: not in the game' : ''
        }
        orbit.on = on
        controls.on = !on
        // (a kind of sand: a land of it alone)
        field.only(!inGame && SANDS.has(at.id) ? at.id : null)
        paper()
        gameOnly()
        if (inGame && at.id === 'gablecrown' && !greeted && !game.chosen && game.has('start-panel')) { greeted = true; void Promise.race([keeper.known(), new Promise(r => setTimeout(r, 2500))]).then(() => face.open('start-panel')) }
        const o = alone.object
        field.ground.root.visible = !on
        game.root.visible = !on
        if (on) field.grass.root.visible = field.grains.root.visible = marker.visible = false
        else void inIt(all).then(() => { if (settled !== String(game.home) && !controls.touched && !orbit.on) place(); if (settled !== String(game.home)) face.forget(); settled = String(game.home); field.ground.root.visible = !orbit.on; looked = ''; viewer.renderManager.resetShadows(); viewer.setDirty() })
        if (shown) { shown.visible = on && o === shown; if (shown.visible) hold(shown) }
        viewer.scene.setBackgroundColor(on ? '#ebeadd' : '#abb9c5')
        // what one sees: a made one's own words, else what the picture has to say
        const n = String(Math.round(table.number('map-shape', 'size') / table.number('ground-cell', 'size'))), fill: Record<string, string> = {shown: String(GROUND_PIECE), all: n, size: String(table.number('map-shape', 'size'))}
        el('note').textContent = inGame ? where() : at.see && (on || !has) ? at.see.replace(/\{(\w+)\}/g, (_, k) => fill[k]) : noted
        el('note').hidden = on && o !== shown && !at.see || paperOn && !at.see
        // the parts named in the picture: each opens its own item; the one set is marked
        const named = on && (Handles.has(at) ? !gripping : naming) ? alone.tags : []
        el('names').hidden = !on || !alone.tags.length
        el('names').setAttribute('aria-pressed', String(Handles.has(at) ? !gripping : naming))
        el('lines').replaceChildren(...named.map(() => document.createElementNS('http://www.w3.org/2000/svg', 'path')))
        el('tags').replaceChildren(...named.length ? named.map(t => { const set = t.id.split('.')[1], b = make('button', '', set ? at.settings![set].label.split(':')[0] : table.get(t.id).name); b.setAttribute('aria-current', String(t.id === table.choice('ground-cell', 'edge') + '-edge')); b.onclick = () => { if (set) el('s-' + t.id).scrollIntoView({block: 'center', behavior: 'smooth'}); else go(table.get(t.id)) }; return b }) : [])
        if (on && o) {
            if (o !== shown) viewer.scene.addObject(o as any, {addToRoot: true})
            o.traverse(c => { if ((c as Mesh).isMesh) c.castShadow = c.receiveShadow = true })
            // (all of it in the part that no card covers; the names over it need a little more)
            const f = alone.frame, {left, right, top, bottom} = free(), h = Math.max(1, canvas.clientHeight), again = was && seen === at.id && !refit, half = Math.tan((cam.fov ?? 20) * Math.PI / 360), part = Math.max(0.2, Math.min((bottom - top) / h, (right - left) / h))
            orbit.shift = (top + bottom - h) / (2 * h)
            // (still during a pull: bigger looks bigger; it fits when that is let go)
            if (!again || !orbit.touched && !pulling()) orbit.frame(f.middle, f.reach / Math.sin(Math.atan(half * part)) * (named.length ? 1.2 : 1.04), again ? undefined : f.turn, again ? undefined : at.settings?.view && table.choice(at.id, 'view') === 'cutaway' ? 1.12 : f.tilt, again || refit)
            refit = false
            orbit.apply()
            // (the shade in corners by the thing's own size: a blade of grass is ten centimetres)
            ssao.occlusionWorldRadius = Math.min(around, f.reach * 0.4)
        } else {
            if (o && o !== shown) o.removeFromParent()
            ssao.occlusionWorldRadius = around
            // (to where this item is seen: once for each, whatever was on show before)
            if (was || fresh) place()
            spotLight()
            fresh = false
            // (what was changed while only the item was on show)
            if (late) { late = false; apply() }
        }
        values()
        represented()
        grip()
        seen = at.id
        looked = ''
        viewer.renderManager.resetShadows()
        viewer.setDirty()
    }
    /** the game put together; the first time its things are loaded: said, if it takes a while */
    let everything = false
    /** where the town was when the camera was last put: the land it is on is known only once the game is together */
    let settled = '0,0'
    /** the game was opened: what to play is asked once */
    let greeted = false
    const inIt = async(all: boolean, how = async() => game.sync(all, !inGame && at.id === 'world', !inGame && at.id === 'made-map')) => {
        everything = all
        const n = el('note'), was = n.textContent, wait = setTimeout(() => { n.textContent = 'Putting the game together…'; n.hidden = false }, 300)
        await how()
        grip()
        clearTimeout(wait)
        if (n.textContent === 'Putting the game together…' || inGame) n.textContent = inGame ? where() : was
    }
    // ── how it is represented: its class, and its objects as they are at this moment
    const represented = () => {
        const box = el('represent'), open = new Set([...box.querySelectorAll('details')].filter(d => d.open).map(d => d.dataset.of)), L = field.land, sunAt = made.sun.position.clone().sub(target).normalize()
        const r = represent(at, table, {shape: orbit.on ? alone.object ?? undefined : undefined, play: game.play, places: PLACES[at.id] && !WALKERS.includes(at.id) && at.id !== 'pond' && game.has(at.id) ? game.places(at.id) : null, inGame, light: () => ({towards: sunAt.toArray(), strength: made.sun.intensity}), land: () => ({n: L.n, size: L.like.size})})
        const rows = r.fields.map(([k, v]) => make('div', 'field', make('span', '', k), make('span', '', v))), o = r.objects
        const cls = make('details', '', make('summary', '', at.kind === 'thing' || at.kind === 'place' ? 'The class' : 'What it holds'), ...rows) as HTMLDetailsElement
        cls.dataset.of = 'class'
        cls.open = !box.firstChild || open.has('class')
        box.replaceChildren(make('h2', '', 'How it is represented'), make('p', '', r.is), ...rows.length ? [cls] : [],
            ...o ? [make('h3', '', `${o.of} (${o.rows.length})`), make('div', 'table', make('table', '', make('tr', '', ...o.head.map(h => make('th', '', h))), ...o.rows.map(row_ => make('tr', '', ...row_.map(c => make('td', '', c))))))] : [])
    }
    setInterval(() => { if (document.hidden || !el('all').hidden) return; if (inGame) { const y = el('panel').scrollTop; represented(); if (at.steps) el('steps').replaceChildren(make('h2', '', 'Its steps'), steps(at)); el('panel').scrollTop = y; if (BUILT.some(t => ITEM_OF[t] === at.id)) el('note').textContent = where(); if (!game.has('message-panel') && placing === null) { const p = game.play.state, said = p.time - p.saidAt < 6 ? p.said : ''; el('note').textContent = said || where() } } }, 500)
    // ── where a thing stands: seen, moved, turned, added and taken away on its page; kept with the settings tried
    const PLACED = 'items-places'
    game.moved = Object.fromEntries(Object.entries(JSON.parse(await store.get(PLACED).catch(() => null) ?? '{}') as Record<string, Place[]>).filter(([id, p]) => PLACES[id] && Array.isArray(p)))
    /** the one looked at, and the one waiting for a tap on the ground */
    let spotted = 0, placing: number | null = null, keepPlaces = 0
    const marker = new Mesh(new TorusGeometry(1, 0.05, 6, 60).rotateX(Math.PI / 2), new UnlitMaterial({color: '#ffd94a'}) as any)
    marker.visible = false
    viewer.scene.addObject(marker as any, {addToRoot: true})
    const spotLight = () => { const p = inGame && PLACES[at.id] && !WALKERS.includes(at.id) ? game.places(at.id)[spotted] : undefined; marker.visible = !!p; if (p) { marker.position.set(p[0], field.land.height(p[0], p[1]) + 0.12, p[1]); marker.scale.setScalar(1.4) } if (inGame) { el('note').textContent = placing === null ? where() : 'Tap the ground where it should stand. Drag to look elsewhere first.'; el('note').hidden = false } viewer.setDirty() }
    const setPlaces = (list: Place[] | null) => {
        game.move(at.id, list)
        spotted = Math.max(0, Math.min(spotted, game.places(at.id).length - 1))
        panel()
        void game.sync(everything, false, !inGame && at.id === 'made-map').then(() => { spotLight(); looked = ''; viewer.renderManager.resetShadows(); viewer.setDirty() })
        clearTimeout(keepPlaces)
        keepPlaces = window.setTimeout(() => void store.put(PLACED, JSON.stringify(game.moved), 'Items: where things stand', true).then(() => status(store.key ? 'Saved' : 'Kept in this browser only'), (e: Error) => status('Not saved: ' + e.message)), 700)
    }
    const toGame = () => { if (just) look(false) }
    function placesOf() {
        const box = el('places')
        if (!PLACES[at.id] || WALKERS.includes(at.id)) { box.replaceChildren(...WALKERS.includes(at.id) ? [make('h2', '', 'Places'), make('p', '', 'They walk about, so they have no fixed place.')] : []); return }
        const list = game.places(at.id), off = stage(at) === 'scratch', change = (f: (l: Place[]) => void) => { const l = game.places(at.id).map(p => [...p] as Place); f(l); setPlaces(l) }
        const button = (text: string, label: string, f: () => void, on = false) => { const b = make('button', '', text) as HTMLButtonElement; b.disabled = off; b.setAttribute('aria-label', label); b.setAttribute('aria-pressed', String(on)); b.onclick = f; return b }
        const rows = list.map(([x, z], k) => make('div', 'place' + (k === spotted && !off ? ' on' : ''), make('span', '', `${k + 1}`), make('span', '', `${x.toFixed(1)}, ${z.toFixed(1)}`),
            button('Show', `Show number ${k + 1}`, () => { spotted = k; placing = null; toGame(); place(); spotLight(); grip(); panel() }),
            button(placing === k ? 'Tap…' : 'Move', `Move number ${k + 1}`, () => { spotted = k; placing = placing === k ? null : k; toGame(); spotLight(); panel() }, placing === k),
            ...at.id === 'pond' ? [] : [button('Turn', `Turn number ${k + 1} by an eighth`, () => { spotted = k; toGame(); change(l => { l[k][2] = ((l[k][2] ?? 0) + Math.PI / 4) % (Math.PI * 2) }) })],
            ...ONE.includes(at.id) ? [] : [button('✕', `Take number ${k + 1} away`, () => { placing = null; toGame(); change(l => { l.splice(k, 1) }) })]))
        box.replaceChildren(make('h2', '', `Places (${list.length})`),
            make('p', '', off ? 'Where it will stand, once it is out of scratch: metres across and up from the middle of the map.' : 'Where each one stands: metres across and up from the middle of the map.'), ...rows,
            make('div', 'choice', ...ONE.includes(at.id) ? [] : [button(placing === list.length ? 'Tap the ground' : 'Add one', 'Add one', () => { placing = placing === list.length ? null : list.length; toGame(); spotLight(); panel() }, placing === list.length)],
                ...game.moved[at.id] ? [button('Back to the first places', 'Back to the first places', () => { placing = null; setPlaces(null) })] : []))
    }
    // ── a tap on the game: whom you mean, or where they should go (the Picking, Sending and Gathering rules)
    let last = {id: -1, t: 0}
    const tapped = (cx: number, cy: number) => {
        const c = canvas.getBoundingClientRect(), play = game.play, s = play.state, v = new Vector3(), dots = (x: number, y: number, z: number): [number, number] => { v.set(x, y, z).project(cam as any); return [(v.x + 1) / 2 * c.width + c.left, (1 - v.y) / 2 * c.height + c.top] }
        const h = (x: number, z: number) => field.land.height(x, z), near = (x: number, z: number, up: number) => { const [ax, ay] = dots(x, h(x, z), z), [bx, by] = dots(x, h(x, z) + up, z), dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((cx - ax) * dx + (cy - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(cx - ax - dx * t, cy - ay - dy * t) }
        const done = () => { face.draw(); viewer.setDirty() }
        if (!game.has('picking-rule')) { play.say('A tap does nothing yet: the Picking rule is in scratch.'); done(); return }
        const reach = table.number('picking-rule', 'reach'), tall = (k: string) => k === 'scout' || k === 'rider' || k === 'stone-thrower' ? 2.5 : 1.7, who = s.people.filter(p => p.why !== 'sheltering-rule.2').map(p => ({p, d: near(p.x, p.z, tall(p.kind))})).filter(u => u.d < reach).sort((a, b) => a.d - b.d)[0]?.p
        const ground = field.under((cx - c.left) / c.width * 2 - 1, 1 - (cy - c.top) / c.height * 2)
        // (a foe, with soldiers picked, before anyone else)
        const foe = s.foes.map(p => ({p, d: near(p.x, p.z, tall(p.kind))})).filter(u => u.d < reach).sort((a, b) => a.d - b.d)[0]?.p
        if (foe && play.chosen.some(p => isSoldier(p.kind))) { play.attack(foe.id); sounds.voice('attack', play.chosen.find(p => isSoldier(p.kind))?.kind); done(); return }
        // (something to gather, with villagers picked, before the one who stands beside it)
        const give = s.sources.filter(o => o.left > 0).map(o => ({o, d: Math.min(near(o.x, o.z, o.what === 'wood' ? 4 : 1), ground && Math.hypot(ground.x - o.x, ground.z - o.z) < o.wide / 2 + 0.5 ? 0 : Infinity)})).filter(u => u.d < Math.max(20, reach * 0.8)).sort((a, b) => a.d - b.d)[0]
        // what the ray itself meets, before what is only near it
        const from = cam.getWorldPosition(new Vector3()), way = new Ray(from, new Vector3((cx - c.left) / c.width * 2 - 1, 1 - (cy - c.top) / c.height * 2, 0.5).unproject(cam as any).sub(from).normalize())
        const met = game.hit(way), away = (o: {x: number, z: number}, up: number) => from.distanceTo(v.set(o.x, h(o.x, o.z) + up, o.z))
        const means = meant({person: who && {of: who, off: near(who.x, who.z, tall(who.kind)), far: away(who, 1)}, source: give && {of: give.o, off: give.d, far: away(give.o, 1)}, house: met ? {of: met.house, far: met.far} : undefined}, play.chosen.length > 0, reach)
        if (who && means === 'person') {
            const again = last.id === who.id && performance.now() - last.t < 450
            last = {id: who.id, t: performance.now()}
            if (again && who.kind !== 'scout') play.pick(s.people.filter(p => { const [x, y] = dots(p.x, h(p.x, p.z) + 1, p.z); return p.kind === who.kind && x > c.left && x < c.right && y > c.top && y < c.bottom }).map(p => p.id))
            else play.pick([who.id])
            sounds.voice('select', who.kind)
            done()
            return
        }
        if (give && means === 'source') { play.gather(give.o.id); sounds.voice('order', play.chosen[0].kind); done(); return }
        const house = means === 'house' ? met?.house : undefined
        if (house?.owner) {
            if (play.attack(house.id)) sounds.voice('attack', play.chosen[0]?.kind)
            else play.tell(`${house.done ? '' : 'Being built: '}the ${play.nameOf(house.type)} of ${s.rivals.find(r => r.id === house.owner)?.name}`.replace(/^./, a => a.toUpperCase()))
            done()
            return
        }
        if (house) {
            if (play.help(house.id)) sounds.voice('order', play.chosen[0]?.kind)
            else { play.pickHouse(house.id); sounds.play('picking-sound') }
            done()
            return
        }
        if (!ground || !play.chosen.length) play.pick([])
        else { sounds.voice('order', play.chosen[0].kind); play.send(ground.x, ground.z) }
        done()
    }
    // ── a building chosen: where it goes. With a mouse it goes along and a click builds it; a finger puts it somewhere, a button builds
    let site: {type: BuildingType, x: number, z: number, rot: number, turned: boolean, fit: Fit} | null = null
    const siteAt = (x: number, z: number) => {
        if (!site || site.type === 'wall') return
        const t = game.play.state.town, along = site.type === 'gate' ? game.play.gateAlong(x, z) : null, rot = site.turned || !t ? site.rot : along ?? faceRot(x, z, t.x, t.z)
        Object.assign(site, {x, z, rot, fit: game.play.fit(site.type, x, z, rot)})
        game.site(site.type, site.fit, rot)
        viewer.renderManager.resetShadows()
        viewer.setDirty()
    }
    const chooseSite = (type: BuildingType | null) => {
        points = []
        painter = null
        game.line(null)
        if (type === 'wall') { game.site(null); site = {type, x: 0, z: 0, rot: 0, turned: false, fit: {x: 0, z: 0, wide: 2, deep: 2, no: game.play.cannotBuild('wall')}}; return }
        site = type && {type, x: 0, z: 0, rot: 0, turned: false, fit: {x: 0, z: 0, wide: 0, deep: 0, no: null}}
        if (site) siteAt(controls.goal.x, controls.goal.z)
        else { game.site(null); viewer.renderManager.resetShadows(); viewer.setDirty() }
    }
    const turnSite = () => { if (site) { site.turned = true; site.rot = (site.rot + 1) % 4; siteAt(site.x, site.z) } }
    const buildHere = (more = false) => { if (site && game.play.build(site.type, site.x, site.z, site.rot)) { if (more) siteAt(site.x, site.z); else chooseSite(null) } face.draw() }
    // (a wall: drawn with the finger or the mouse held down; let go, it is begun)
    let points: [x: number, z: number][] = []
    const drawTo = (e: PointerEvent) => {
        const p = groundAt(e), end = points.at(-1)
        if (!site || !p || end && Math.hypot(p.x - end[0], p.z - end[1]) < 1.2) return
        points.push([p.x, p.z])
        const w = game.play.wall(points)
        site.fit = {...site.fit, no: w.no}
        game.line(w.steps)
        viewer.setDirty()
        face.draw()
    }
    // (the first finger or the left button draws; a second finger, the wheel and the right button move the land)
    let painter: {id: number, x: number, y: number} | null = null
    const noWall = () => { points = []; painter = null; if (site) site.fit.no = null; game.line(null); viewer.setDirty(); face.draw() }
    controls.yields = e => {
        if (e.pointerType === 'mouse' && e.shiftKey && e.button === 0 && inGame && !site) return true
        if (site?.type !== 'wall' || e.pointerType === 'mouse' && (e.button !== 0 || e.ctrlKey)) return false
        if (!painter && e.isPrimary) return true
        if (painter) { const {id, x, y} = painter; noWall(); controls.take(id, x, y) }
        return false
    }
    canvas.addEventListener('pointerdown', e => { if (site?.type !== 'wall' || !e.isPrimary || e.button || e.ctrlKey) return; points = []; painter = {id: e.pointerId, x: e.clientX, y: e.clientY}; canvas.setPointerCapture(e.pointerId); drawTo(e) })
    canvas.addEventListener('pointermove', e => { if (site?.type === 'wall' && painter?.id === e.pointerId) { painter.x = e.clientX; painter.y = e.clientY; drawTo(e) } })
    canvas.addEventListener('pointerup', e => { if (site?.type !== 'wall' || !points.length || painter?.id !== e.pointerId) return; painter = null; const ok = game.play.buildWall(points); points = []; game.line(null); if (ok) chooseSite(null); else site.fit.no = null; face.draw() })
    canvas.addEventListener('pointercancel', () => { if (site?.type === 'wall') noWall(); if (lasso) endBox(null) })
    // ── several at once: a box round them, with Shift held, or drawn with a finger that was held still
    let lasso: {x: number, y: number, el: HTMLElement} | null = null, holding = 0, boxed = false
    const beginBox = (x: number, y: number) => { controls.drop(); lasso = {x, y, el: make('div', 'g-box')}; face.root.append(lasso.el); boxed = true }
    const drawBox = (e: {clientX: number, clientY: number}) => { if (!lasso) return; const o = face.root.getBoundingClientRect(); Object.assign(lasso.el.style, {left: Math.min(lasso.x, e.clientX) - o.left + 'px', top: Math.min(lasso.y, e.clientY) - o.top + 'px', width: Math.abs(e.clientX - lasso.x) + 'px', height: Math.abs(e.clientY - lasso.y) + 'px'}) }
    const endBox = (e: PointerEvent | null) => {
        if (!lasso) return
        const {x, y} = lasso, c = canvas.getBoundingClientRect()
        lasso.el.remove()
        lasso = null
        if (!e || Math.hypot(e.clientX - x, e.clientY - y) < 12) return
        const v = new Vector3(), all = game.play.state.people.filter(p => { v.set(p.x, field.land.height(p.x, p.z) + 1, p.z).project(cam as any); const a = (v.x + 1) / 2 * c.width + c.left, b = (1 - v.y) / 2 * c.height + c.top; return p.why !== 'sheltering-rule.2' && a > Math.min(x, e.clientX) && a < Math.max(x, e.clientX) && b > Math.min(y, e.clientY) && b < Math.max(y, e.clientY) })
        // (soldiers before villagers: one draws round a fight)
        const war = all.filter(p => isSoldier(p.kind)), who = war.length ? war : all
        game.play.pick(who.map(p => p.id))
        if (who.length) sounds.voice('select', who[0].kind)
        face.draw()
        viewer.setDirty()
    }
    canvas.addEventListener('pointerdown', e => {
        clearTimeout(holding)
        boxed = false
        if (sandbox?.on || !inGame || site || placing !== null || face.sheet || !game.has('picking-rule')) return
        if (!e.isPrimary) { endBox(null); return }
        if (e.pointerType === 'mouse') { if (e.shiftKey && !e.button) { canvas.setPointerCapture(e.pointerId); beginBox(e.clientX, e.clientY) } return }
        const {clientX, clientY, pointerId} = e
        holding = window.setTimeout(() => { canvas.setPointerCapture(pointerId); beginBox(clientX, clientY); navigator.vibrate?.(12) }, 380)
    })
    canvas.addEventListener('pointermove', e => { if (lasso) drawBox(e); else if (holding && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) { clearTimeout(holding); holding = 0 } })
    canvas.addEventListener('pointerup', e => { clearTimeout(holding); holding = 0; if (lasso && e.isPrimary) endBox(e) })
    const groundAt = (e: PointerEvent) => { const c = canvas.getBoundingClientRect(); return field.under((e.clientX - c.left) / c.width * 2 - 1, 1 - (e.clientY - c.top) / c.height * 2) }
    canvas.addEventListener('pointermove', e => { if (!site || site.type === 'wall' || e.pointerType !== 'mouse' || e.buttons) return; const p = groundAt(e); if (p) { siteAt(p.x, p.z); face.draw() } })
    addEventListener('keydown', e => { if ((e.target as HTMLElement).matches('textarea, input, select')) return; if (!site) { if (e.key === 'Escape' && inGame) { if (face.sheet) face.open(null); else { game.play.pick([]); face.draw() } } return } if (e.key === 'Escape') chooseSite(null); else if (e.key.toLowerCase() === 'r') turnSite(); else return; face.draw() })
    let press = {x: 0, y: 0}
    canvas.addEventListener('pointerdown', e => { press = {x: e.clientX, y: e.clientY} })
    canvas.addEventListener('pointerup', e => {
        if (sandbox?.on || !inGame || boxed || face.sheet || site?.type === 'wall' || Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) return
        if (site) { const p = groundAt(e); if (p) { siteAt(p.x, p.z); if (e.pointerType === 'mouse') buildHere(e.shiftKey); else face.draw() } return }
        if (placing === null) { tapped(e.clientX, e.clientY); return }
        const c = canvas.getBoundingClientRect(), p = field.under((e.clientX - c.left) / c.width * 2 - 1, 1 - (e.clientY - c.top) / c.height * 2), half = field.land.like.size / 2 - 2
        if (!p || Math.abs(p.x) > half || Math.abs(p.z) > half) return
        const l = game.places(at.id).map(o => [...o] as Place), k = placing, x = +p.x.toFixed(2), z = +p.z.toFixed(2)
        l[k] = l[k] ? [x, z, l[k][2] ?? 0] : [x, z, 0]
        spotted = k
        placing = null
        setPlaces(l)
    })
    /** how far the villager or the scout on show sees: a ring round them, in the game */
    let sees: Mesh | null = null
    const ring = () => {
        sees?.removeFromParent()
        sees = null
        if (just || stage(at) === 'scratch' || !['villager', 'scout'].includes(at.id)) return
        const far = table.number(at.id, 'sight')
        sees = new Mesh(new TorusGeometry(far, 0.06, 6, 160).rotateX(Math.PI / 2), new UnlitMaterial({color: '#fff4c2'}) as any)
        viewer.scene.addObject(sees as any, {addToRoot: true})
    }
    // (and the camera goes with the one on show, until it is moved by hand)
    viewer.addEventListener('preFrame', () => { const w = inGame ? game.where(at.id) : null; if (w && !controls.touched) controls.flyTo({x: w[0], z: w[1]}, true); if (sees) { sees.visible = !!w; if (w) sees.position.set(w[0], field.land.height(w[0], w[1]) + 0.25, w[1]) } })
    /** in the game: what there is to say of the item there */
    const where = () => {
        const s = game.seenIn(at.id)
        if (s === at.id || at.id === 'gablecrown') return ''
        if (s) return `In the game as a part of: ${table.get(s).name}`
        if (BUILT.some(t => ITEM_OF[t] === at.id)) return game.has('building-rule') ? 'None stands yet: press Build, and choose a place for one' : 'Out of scratch: it is built once the Building rule is out of scratch too'
        if (at.from === 'older') return NOWHERE.includes(at.id) ? 'Out of scratch: it comes into the game with the step that needs it' : 'Out of scratch: it comes with what is made of it'
        if (at.from === 'later') return 'Out of scratch: it counts once its step of the game is made'
        const waiting = table.usedIn(at.id).filter(u => stage(u) === 'scratch').map(u => u.name)
        return waiting.length ? `Out of scratch, but not to be seen in the game yet: what is made of it is still in scratch (${waiting.join(', ')})` : 'Out of scratch, but it has no place in the game yet'
    }
    const spotOf = new Vector3(), TAG = 30
    viewer.addEventListener('postFrame', () => {
        if (!orbit.on) return
        // each over its place, a line to it; moved up or down where two would lie on each other
        const w = canvas.clientWidth, h = canvas.clientHeight, room_ = free(), laid: {x: number, y: number, w: number}[] = []
        const all = [...el('tags').children].map((b, k) => { spotOf.copy(alone.tags[k].at).project(cam as any); return {b: b as HTMLElement, line: el('lines').children[k], px: (spotOf.x + 1) / 2 * w, py: (1 - spotOf.y) / 2 * h, wide: (b as HTMLElement).offsetWidth, side: alone.tags[k].side ?? 0} })
        for (const t of all.sort((a, b) => a.py - b.py)) {
            const x = Math.min(room_.right - t.wide / 2 - 8, Math.max(room_.left + t.wide / 2 + 8, t.px + t.side * (t.wide / 2 + (room_.right - room_.left) * 0.09)))
            // (the nearest free place, up or down, between the buttons and the words below)
            const low = room_.bottom - 8, high = room_.top + 36, first = Math.min(low, Math.max(high, t.py - 16)), open = (v: number) => v >= high && v <= low && !laid.some(o => Math.abs(o.x - x) < (o.w + t.wide) / 2 + 4 && Math.abs(o.y - v) < TAG + 3)
            let y = first
            for (let k = 0; k < 12 && !open(y); k++) y = first + (k % 2 ? -1 : 1) * (Math.floor(k / 2) + 1) * (TAG + 4) / 2
            // (no room for it: it is in the list of parts all the same)
            const room = open(y)
            t.b.style.visibility = room ? '' : 'hidden'
            if (!room) { t.line.setAttribute('d', ''); continue }
            laid.push({x, y, w: t.wide})
            t.b.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`
            t.line.setAttribute('d', `M${x.toFixed(1)} ${(y - TAG / 2).toFixed(1)}L${t.px.toFixed(1)} ${t.py.toFixed(1)}m-2.5 0a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0`)
        }
    })
    let refit = false
    let seen = '', noted = '', fresh = false, place = () => { /* the camera to where the item is in the game */ }
    const look = (item: boolean) => { just = item; fresh = true; itself(); tell() }
    for (const b of el('views').children) (b as HTMLElement).onclick = () => look((b as HTMLElement).dataset.view === 'item')
    let at = table.find(q.get('item') ?? '') ?? table.get('field'), shown: Object3D | undefined, turn = 0
    const go = (i: Item, push = true) => {
        at = i
        spotted = 0
        placing = null
        const s = new URLSearchParams({...Object.fromEntries(q), item: i.id})
        history[push ? 'pushState' : 'replaceState']({item: i.id}, '', '?' + s + store.tail)
        el('all').hidden = true
        panel()
        void show()
        tell()
    }
    /** the one address that is always the newest (tools/now) keeps what is on show */
    const tell = () => { if (parent !== window) parent.postMessage({gablecrown: new URLSearchParams({...Object.fromEntries(q), item: at.id, view: just ? 'item' : 'game'}).toString()}, '*') }
    addEventListener('popstate', e => { const i = table.find(e.state?.item ?? ''); if (i) go(i, false) })

    /** from where a place in the field is looked at */
    const isPerson = () => ['villager', 'scout'].includes(at.id)
    const eye = (p: Shown, further = 1) => ({x: p.at?.[0] ?? 26, z: p.at?.[1] ?? 22, dist: p.far * further, yaw: (p.turn ?? 34.4) * Math.PI / 180, pitch: (p.tilt ?? (at.id === 'grass-blade-shape' ? 24 : table.number('camera-view', 'tilt'))) * Math.PI / 180})
    /** what is looked at from close by (the setting whose Show was pressed), and the view to go back to */
    let from: {key: string, view: typeof controls.goal} | null = null
    const near = () => { for (const b of document.querySelectorAll<HTMLElement>('.row .show')) { const on = b.dataset.key === from?.key; b.textContent = on ? 'Back' : 'Show'; b.setAttribute('aria-pressed', String(on)) } }
    const goNear = (key: string) => {
        if (from?.key === key) { controls.flyTo(from.view); from = null } else { from = {key, view: from?.view ?? {...controls.goal}}; controls.flyTo(key.endsWith('.sight') ? {dist: Math.min(190, table.number(at.id, 'sight') * 7.5)} : eye(spot(key)!)) }
        near()
    }

    /** `again`: the same item, only built anew: the camera stays */
    async function show(again = false) {
        const me = ++turn, blocks = handles.shown
        // (the picture as it is, over the new one until that is there)
        if (again && orbit.on && !pulling()) await blend.before()
        if (me !== turn) return
        const p = await preview(at, table).catch(e => { console.error(e); return {far: 30, note: 'It did not load'} as Awaited<ReturnType<typeof preview>> })
        if (me !== turn) return
        if (shown) { shown.removeFromParent(); shown.position.x -= 26; shown.position.z -= 22; if (shown !== p.object) release(shown) }
        shown = p.object
        if (shown) {
            shown.traverse(o => { if ((o as any).isMesh) o.castShadow = o.receiveShadow = true })
            viewer.scene.addObject(shown as any, {addToRoot: true})
            // (on the flat of the land)
            shown.position.x += 26
            shown.position.z += 22
            shown.updateMatrixWorld(true)
            // (all of it in the picture, up to its top)
            const b = seenBox(shown), s = b.getSize(new Vector3())
            if (s.lengthSq() === 0) console.warn('items: nothing to see of', at.id)
            if (!p.at) p.far = Math.max(p.far, b.max.y * 5.8, Math.hypot(s.x, s.z) * 3)
        }
        noted = p.note ?? ''
        // a long picture shows a thing from further off
        const open = free(), tall = Math.max(1, 1.15 * canvas.clientHeight / Math.max(1, open.right - open.left))
        lens()
        place = () => {
            controls.touched = false
            // (on a made land the hill and the sand of the one drawn by hand are not there: the town is looked at)
            const [hx, hz] = game.home, home = (o: Shown): Shown => hx || hz ? {...o, at: at.id === 'made-map' ? [0, 0] : [27 + hx, 17 + hz], tilt: o.tilt ?? 34} : o
            // (a thing at its place in the game; a part where the thing made of it is)
            const s = game.seenIn(at.id), now = s ? game.where(s) : null, there = now ? [now] : s ? game.places(s).slice(spotted) : undefined
            controls.flyTo(there?.length && s ? eye({...p, at: [there[0][0] + (LOOK[s]?.[0] ?? 0), there[0][1] + (LOOK[s]?.[1] ?? 0)], far: Math.max(p.far, s === at.id ? 0 : 16)}, shown ? tall : 1) : eye(home(p), shown ? tall : 1), true)
        }
        if (!again) from = null
        fresh = !again
        viewer.renderManager.resetShadows()
        viewer.setDirty()
        inside()
        itself()
        blend.after(blocks ? 145 : 310)
        Object.assign((window as any).__items, {shown: at.id, pictured: !!p.object || !p.note || onPaper(at)})
    }

    /** a material's insides, off the one on show: its photos, how it shines */
    /** ground is a grid of numbers: they are shown, lying as the picture does (its far corner on top, seen from the sunny side) */
    function values() {
        const g = alone.piece, box = el('values')
        if (at.id === 'soil-border') {
            // the shares of its cells: a tap changes one, and the line with it
            const n = GROUND_PIECE, set = (f: (x: number, z: number) => number) => { alone.cells.forEach((_, k) => { alone.cells[k] = f(k % n, Math.floor(k / n)) }); itself() }
            const grid = make('div', 'cells'), shapes: [string, (x: number, z: number) => number][] = [
                ['All grass', () => 0], ['Diagonal', (x, z) => x + z < n - 1 ? 1 : 0], ['Straight', x => x < n / 2 ? 1 : 0], ['Arc', (x, z) => Math.hypot(x + 0.5, z + 0.5) < n * 0.62 ? 1 : 0], ['Corner', (x, z) => x < n / 2 && z < n / 2 ? 1 : 0], ['Pond', (x, z) => Math.hypot(x - 4.5, (z - 4.5) * 1.5) + Math.sin(x * 1.3) < 3.2 ? 1 : 0]]
            grid.style.gridTemplateColumns = `repeat(${n}, 1fr)`
            for (let r = 0; r < n; r++) for (let a = 0; a < n; a++) {
                const k = (n - 1 - r) * n + n - 1 - a, v = alone.cells[k], b = make('button', '', v === 1 ? 'S' : v === 0 ? 'G' : '½')
                b.style.background = v === 1 ? '#f0dcae' : v === 0 ? '#b9d8a0' : '#d6daa7'
                b.setAttribute('aria-label', v === 1 ? 'Sand' : v === 0 ? 'Grass' : 'Half sand')
                b.onclick = () => { alone.cells[k] = v === 0 ? 0.5 : v === 1 ? 0 : 1; itself() }
                grid.append(b)
            }
            box.replaceChildren(make('h2', '', 'As it is kept: what each cell has'), make('div', 'choice', ...shapes.map(([name, f]) => { const b = make('button', '', name); b.onclick = () => set(f); return b })), grid,
                make('p', '', 'G grass, S sand, ½ half of each. Tap a cell to change it and see the line move. The line itself is kept nowhere: it is where the two are half and half.'))
            box.append(make('h2', '', 'Exact shapes, over the cells'), make('div', 'choice', ...Object.keys(Alone.EXACT).map(name => { const b = make('button', '', name); b.setAttribute('aria-pressed', String(alone.exact.has(name))); b.onclick = () => { if (!alone.exact.delete(name)) alone.exact.add(name); itself() }; return b })),
                make('p', '', 'Kept as what they are, a middle and a radius, not in cells. Press more than one: they join, with each other and with the cells. Blend and roughness work on all of them.'))
            return
        }
        if (!g) { box.replaceChildren(); return }
        const {land, from: first, cells, mark} = g, cell = (down: number, along: number): [number, number] => [first + cells - 1 - along, first + cells - 1 - down], of = (x: number, z: number) => land.level[z * land.n + x]
        if (cells > 16) {
            // too many to read: a dot for each, lighter the higher
            const c = document.createElement('canvas'), k = c.getContext('2d')!, img = k.createImageData(cells, cells), low = land.level.reduce((a, b) => Math.min(a, b)), high = land.level.reduce((a, b) => Math.max(a, b))
            c.width = c.height = cells
            for (let r = 0; r < cells; r++) for (let a = 0; a < cells; a++) { const v = 30 + 225 * (of(...cell(r, a)) - low) / Math.max(0.001, high - low), n = (r * cells + a) * 4; img.data.set([v, v, v, 255], n) }
            k.putImageData(img, 0, 0)
            c.setAttribute('aria-label', 'The height of every cell, lighter where it is higher')
            box.replaceChildren(make('h2', '', 'As it is kept: a grid of heights'), c, make('p', '', `One dot for each of its ${cells} × ${cells} = ${(cells * cells).toLocaleString('en')} cells, lighter where it is higher: from ${+low.toFixed(2)} to ${+high.toFixed(2)} m. The gentle waves are added after.`))
            return
        }
        const top = Math.max(...land.level.map(Math.abs)) || 1, grid = make('div', 'cells')
        grid.style.gridTemplateColumns = `repeat(${cells}, 1fr)`
        for (let r = 0; r < cells; r++) for (let a = 0; a < cells; a++) {
            const [x, z] = cell(r, a), v = of(x, z), b = make('span', mark && mark[0] === x && mark[1] === z ? 'mark' : '', String(+v.toFixed(2)))
            b.style.background = v > 0 ? `rgba(217, 154, 32, ${0.55 * v / top})` : v < 0 ? `rgba(59, 68, 136, ${0.45 * -v / top})` : '#fff'
            grid.append(b)
        }
        box.replaceChildren(make('h2', '', 'As it is kept: a grid of heights'), grid, make('p', '', 'One number for each cell in the picture, its height in metres, lying the same way round. The marked one is the marked cell. Each cell also keeps its edge and what grows on it.'))
    }
    function inside() {
        const box = el('inside')
        box.replaceChildren()
        if (at.kind !== 'material') return
        let m: PhysicalMaterial | undefined
        const grounds = ['grass-soil', 'bare-soil', 'grass-colour'].includes(at.id)
        ;(grounds ? field.ground.root : shown)?.traverse(o => { m ??= (o as Mesh).material as PhysicalMaterial })
        if (!m) return
        const photos = ([['Colour', m.map], ['Bumps', m.normalMap], ['Roughness', m.roughnessMap]] as const).flatMap(([name, t]) => {
            const image = at.id === 'bare-soil' || at.id === 'grass-colour' ? null : t?.image as CanvasImageSource & {width: number} | undefined
            if (!image) return []
            const c = document.createElement('canvas')
            c.width = c.height = 160
            c.getContext('2d')!.drawImage(image, 0, 0, image.width / 2, image.width / 2, 0, 0, 160, 160)
            return [make('figure', '', c, make('figcaption', '', name))]
        })
        // (the table's word against the material itself)
        const is = photos.length === 3 ? 'pbr' : photos.length ? 'photo' : 'painted'
        if (is !== at.surface) console.warn(`items: ${at.id} is ${is}, the table says ${at.surface}`)
        const says = photos.length === 3 ? 'A full PBR material: three photos of one real surface. The look paints over the colour photo in clean tones.' : photos.length ? 'One photo, of its colour. Its bumps and roughness are not there: it is even all over.' : 'No photo: a clean colour with painted strokes over it.'
        const shine = m.roughness < 0.3 ? 'glossy' : m.roughness < 0.65 ? 'satin' : 'matt'
        box.append(make('h2', '', 'What it is made with'), make('p', '', make('span', 'tag', SURFACES[at.surface!]), ' ', says), ...photos.length ? [make('div', 'photos', ...photos)] : [], make('p', '', `Surface: ${shine}${m.metalness > 0.4 ? ', metal' : ''}.${at.photo ? ` Photos: ${at.photo}.` : ''}`))
    }

    // ── the panel; a thing's colour is its stage, a dot before its name says that it is made of nothing else
    /** his marks: those under the id it had before too, until there are newer ones */
    const marks = (i: Item): Partial<ReturnType<Notes['of']>> => played ? {stage: played.has(i.id) ? 'final' : 'scratch'} : ({...i.was ? notes.of('item:' + i.was) : {}, ...notes.of('item:' + i.id)})
    /** as he marked it. (What he moved out stays out when it is taken apart later: its page says which parts he has not seen) */
    const marked = (i: Item): Stage => { const s = marks(i).stage as Stage; return STAGES[s] ? s : i.stage ?? 'scratch' }
    const stage = (i: Item): Stage => { return marked(i) }
    /** its parts in scratch, but for those that go along */
    const waits = (i: Item, along: ReadonlySet<string> = new Set()) => table.waitsFor(i.id, stage).filter(p => !along.has(p.id))
    /** items moved: up only when no part of theirs stays in scratch; what a thing gone back to scratch is in goes back with it */
    function moveAll(ids: string[], to: Stage) {
        const along = new Set(ids)
        if (to !== 'scratch') for (let n = -1; n !== along.size;) { n = along.size; for (const id of along) if (waits(table.get(id), along).length) along.delete(id) }
        const back = to === 'scratch' ? [...new Set(ids.flatMap(id => [...table.above(id)]))].filter(id => !along.has(id) && stage(table.get(id)) !== 'scratch') : []
        for (const id of [...along, ...back]) notes.set('item:' + id, {stage: to})
        said = back.length ? `Back in scratch too, as made of it: ${back.map(id => table.get(id).name).join(', ')}.` : ''
    }
    let said = ''
    const chip = (i: Item, count?: number) => { const b = make('button', `chip ${stage(i)}${table.leaf(i.id) ? ' leaf' : ''}`, i.name + (count ? ` ×${count}` : '')); b.onclick = () => go(i); return b }
    const step = (d: number) => go(items[(items.indexOf(at) + d + items.length) % items.length])
    el('prev').onclick = () => step(-1)
    el('next').onclick = () => step(1)
    addEventListener('keydown', e => { if ((e.target as HTMLElement).matches('textarea, select, input')) return; if (e.key === '[') step(-1); if (e.key === ']') step(1) })

    /** the first few by name, how many more */
    const some = (l: Item[]) => l.length > 7 ? `${l.slice(0, 5).map(i => i.name).join(', ')} and ${l.length - 5} more` : l.map(i => i.name).join(', ')
    function panel() {
        const n = marks(at), users = table.usedIn(at.id)
        el('name').textContent = at.name
        el('name').className = stage(at)
        el('says').textContent = at.says
        for (const b of el('stages').children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.stage === stage(at)))
        const w = waits(at)
        for (const b of el('stages').children) (b as HTMLButtonElement).disabled = !!w.length && !['scratch', stage(at)].includes((b as HTMLElement).dataset.stage!)
        el('waits').textContent = said || (w.length ? marked(at) === 'scratch' ? `Waits for its parts to leave scratch: ${some(w)}.` : `It is in the game, as you moved it out. New in it, not seen by you yet: ${some(w)}.` : '')
        el('waits').hidden = !el('waits').textContent
        said = ''
        el('type').replaceChildren(make('span', 'tag', at.code?.type ?? 'Not made yet'), ...at.code?.object && at.code.object !== at.code.type ? [make('code', '', at.code.object)] : [])
        el('from').textContent = FROM[at.from]
        el('made').replaceChildren(...at.made?.length ? [make('h2', '', 'Made of'), make('div', 'chips', ...at.made.map(m => chip(table.get(m.item), m.count)))] : [make('h2', '', 'Made of'), make('p', '', at.kind === 'game' ? 'Not taken apart yet.' : at.from === 'older' ? 'Not taken apart: it is made anew later, of the items of this table.' : 'Nothing else: a leaf, where taking things apart ends.')])
        // a general thing and its variants
        const kinds = table.variants(at.id), of = at.of ? table.get(at.of) : null
        el('kin').replaceChildren(...kinds.length ? [make('h2', '', at.id === 'home' ? 'Its variants' : 'Its variants, used in the game'), make('div', 'chips', ...kinds.map(v => chip(v))), make('p', '', at.settings ? 'Each has a name and numbers of its own. The sliders here change only this picture.' : 'Each is this, and more.')] : of ? [make('h2', '', 'A variant of'), make('div', 'chips', chip(of)), make('p', '', at.set ? `It is the general ${of.name.toLowerCase()} with the numbers below. They change this variant only.` : `It is a ${of.name.toLowerCase()}, with more.`)] : [])
        // (what has left scratch and has a place stands in the world: said on both pages)
        const standing = game.standing
        if (at.id === 'world' && standing.length) el('made').append(make('h2', '', 'Standing in it now'), make('div', 'chips', ...standing.map(([id, many]) => chip(table.get(id), many > 1 ? many : undefined))), make('p', '', 'You moved these out of scratch, so each is in the world at its place. Move one back and it is gone.'))
        const used = [...users, ...standing.some(([id]) => id === at.id) ? [table.get('world')] : []]
        el('used').replaceChildren(...used.length ? [make('h2', '', 'Used in'), make('div', 'chips', ...used.map(u => chip(u)))] : [])
        // what it is in the code
        const c = at.code, file = c && make('a', '', c.file.startsWith('https:') ? 'building.js, in the kit' : c.file.replace('../../', '')) as HTMLAnchorElement | undefined
        if (file) Object.assign(file, {href: c!.file.startsWith('https:') ? c!.file : new URL(c!.file, 'https://github.com/repalash/threepipe/blob/feat/grammar-rts/examples/grammar-rts/').href, target: '_blank', rel: 'noopener'})
        const entry = {...at, settings: at.settings && Object.fromEntries(Object.entries(at.settings).map(([k, s]) => [k, s.value]))}
        el('code').replaceChildren(make('h2', '', 'In the code'),
            make('p', '', c ? c.is + '.' : 'Not made yet.', ...c?.object ? [' Its class: ', make('code', '', c.object), '.'] : []), ...file ? [make('p', '', 'Made in ', file)] : [],
            make('p', '', at.from === 'older' && !at.made ? 'Its entry has no “made” list yet.' : table.leaf(at.id) ? 'A leaf: its entry has no “made” list.' : `Not a leaf: its entry is “made” of ${at.made!.length} ${at.made!.length === 1 ? 'item' : 'items'}.`),
            make('details', '', make('summary', '', 'Its entry in items.json'), make('pre', '', JSON.stringify(entry, null, 2))))
        scales.clear()
        const rows = headed(at)
        el('settings').replaceChildren(...rows.length ? [...at.from === 'scene' ? [make('p', '', 'As the cottage scene has it. To be changed here once it is built from the table.')] : [], ...rows] : [])
        // those of its parts, and of theirs: the same settings, wherever a part is used
        const below = (i: Item, out = new Map<string, Item>()): Map<string, Item> => { for (const m of i.made ?? []) if (!out.has(m.item) && !(i.set && m.item === i.of)) { const p = table.get(m.item); out.set(p.id, p); below(p, out) } return out }
        // (a variant has numbers of its own: those of its general thing do nothing to it)
        const parts = [...below(at).values()].filter(p => ['table', 'older'].includes(p.from) && Object.keys(p.settings ?? {}).length)
        placesOf()
        el('steps').replaceChildren(...at.steps ? [make('h2', '', 'Its steps'), steps(at)] : [])
        const grammar = (at.of ?? at.id) === 'plot' ? PLOT_GRAMMAR : at.settings?.plan && (at.of ?? at.id) === 'timber-building' ? table.choice(at.id, 'plan') === 'hall' ? HALL_GRAMMAR : null : at.kind === 'style' || (at.of ?? at.id) === 'home' ? rulesOf(table, at.id) : null
        el('rules').replaceChildren(...grammar ? [make('details', '', make('summary', '', 'Its grammar: the rules that lay it out'), make('pre', '', grammar.trim()))] : [])
        represented()
        el('partly').replaceChildren(...parts.length ? [make('details', '', make('summary', '', `Settings of its parts (${parts.length})`), make('p', '', 'A change here changes the part everywhere it is used.'),
            ...parts.map(p => make('section', '', make('h3', '', p.name), ...Object.entries(p.settings!).map(([k, s]) => row(p.id + '.' + k, s)))))] : [])
        // (a few: open; the whole world's: when asked for)
        const few = el('partly').querySelector('details')
        if (few) few.open = parts.length <= 6
        idle()
        el('numbers').hidden = !rows.length && !at.steps && !parts.length && !['soil-border', 'ground-cell', 'ground', 'land'].includes(at.id)
        timeline()
        buttons()
        el<HTMLTextAreaElement>('text').value = n.text ?? ''
        el('panel').scrollTop = 0
    }
    /** in a big place a setting may be out of the picture: a button that goes there */
    function showing(key: string, name: string): HTMLElement[] {
        if (key.endsWith('.sight') ? !isPerson() || stage(at) === 'scratch' : !['field', 'world', 'gablecrown'].includes(at.id) || !spot(key)) return []
        const b = make('button', 'show', from?.key === key ? 'Back' : 'Show')
        b.dataset.key = key
        b.setAttribute('aria-label', `Show where ${name} is seen`)
        b.onclick = () => goNear(key)
        return [b]
    }
    /** what is seen in the game only is off in the item's own picture */
    const gameOnly = () => { for (const b of document.querySelectorAll<HTMLButtonElement>('.show[data-key$=".sight"]')) b.disabled = !inGame; idle() }
    /** a setting that does nothing (another is 0, it is for the game, or the item is not built from the table): off for as long */
    const idle = () => {
        for (const [key, list] of scales) {
            const s = setting(key)!, [id, k] = key.split('.'), i = table.get(id)
            const why = s.waits ? s.waits : s.in === 'game' && i.kind === 'general' ? 'Each kind has a number of its own for this, on its own page' : s.unless && table.choice(id, s.unless.key) === s.unless.is ? s.unless.why : (i.of ?? id) === 'home' ? idleNow(table, id, k) : olderIdle(table, id, k)
            for (const o of list) { o.off(!!why || i.from === 'scene' || 'with' in s && !!s.with && table.number(id, s.with) === 0 || s.in === 'game' && !inGame); o.root.title = why ?? '' }
        }
    }
    /** one setting: a scale, or for a colour its swatch */
    function row(key: string, s: Setting): HTMLElement {
        const name = s.label + (s.in === 'game' ? ' (seen in the game)' : ''), more = 'options' in s && s.options.length < 2 ? [] : showing(key, s.label)
        if (!('options' in s) && !('min' in s)) {
            const input = document.createElement('input'), out = make('b'), say = () => { input.value = String(s.value); out.textContent = String(s.value) }, root = make('label', 'control colour', make('div', 'read', make('span', '', name), out), input)
            input.type = 'color'
            input.disabled = table.get(key.split('.')[0]).from === 'scene'
            input.oninput = () => { if (!before) begin(); put(key, input.value) }
            input.onchange = () => { ended(); settle() }
            say()
            scales.set(key, [...scales.get(key) ?? [], {root, id: key, sync: say, off: () => { /* its own */ }}])
            return more.length ? make('div', 'with', root, ...more) : root
        }
        const stops: Stop[] | undefined = 'options' in s ? s.options.map(o => ({value: o, label: o[0].toUpperCase() + o.slice(1).replace(/-/g, ' '), icon: s.options.every(v => GLYPHS[v]) ? GLYPHS[o] : undefined, color: s.options.every(v => SWATCHES[v]) ? SWATCHES[o] : undefined})) : undefined, unit = 'unit' in s && s.unit ? (s.unit === '°' ? '' : ' ') + s.unit : ''
        const o = scale({
            id: key, label: name, stops, ...'min' in s ? {min: s.min, max: s.max, step: s.step} : {min: 0, max: 0, step: 1},
            value: () => stops ? stops.findIndex(p => p.value === s.value) : s.value as number,
            text: () => stops ? stops.find(p => p.value === s.value)?.label ?? '' : s.value === 0 && s.none ? s.none : 'min' in s && s.min === 0 && s.max === 1 && !unit ? Math.round(s.value * 100) + '%' : `${+(s.value as number).toFixed(3)}${unit}`,
            begin, set: v => put(key, stops ? stops[v].value : v),
            // (a cutaway is looked into from above)
            end: changed => { ended(); if (changed && key.endsWith('.view')) refit = true; if (changed) { if (orbit.on && madeBy(at.id)) { clearTimeout(building); void show(true) } else if (orbit.on) itself(); settle() } },
        })
        scales.set(key, [...scales.get(key) ?? [], o])
        return more.length ? make('div', 'with', o.root, ...more) : o.root
    }
    /** its settings under their headings */
    const headed = (i: Item) => {
        const by = new Map<string, HTMLElement[]>()
        for (const [k, s] of Object.entries(i.settings ?? {})) { const g = s.group ?? 'Settings'; by.set(g, [...by.get(g) ?? [], row(i.id + '.' + k, s)]) }
        return [...by].flatMap(([g, rows]) => { const h = make('h2', 'head', g); h.insertAdjacentHTML('afterbegin', svg(HEADS[g] ?? HEADS.Settings, 17)); return [h, ...rows] })
    }
    // ── in the game: what is not final as a sketch, or all as made
    const drawn = (on: boolean, now = true) => {
        for (const b of el('drawn').children as Iterable<HTMLButtonElement>) b.setAttribute('aria-pressed', String((b.dataset.drawn === 'yes') === on))
        if (!now) { game.drawn = on; return }
        writeJson(DRAWN, on)
        void game.show(on).then(() => { viewer.renderManager.resetShadows(); viewer.setDirty() })
    }
    const DRAWN = 'gablecrown-items-drawn'
    for (const b of el('drawn').children as Iterable<HTMLButtonElement>) b.onclick = () => drawn((b.dataset.drawn === 'yes') !== (b.getAttribute('aria-pressed') === 'true' && [...el('drawn').children].some(o => !(o as HTMLElement).offsetWidth)))
    drawn(!played && readJson(DRAWN, true), false)
    // ── the tools over the picture
    for (const [id, label, f] of [
        ['undo', 'Undo (Ctrl Z)', () => goBack(undone, redone)], ['redo', 'Redo (Shift Ctrl Z)', () => goBack(redone, undone)], ['fit', 'Fit it in the picture', () => { refit = true; if (orbit.on) itself(); else { fresh = true; itself() } }],
        ['reset', 'Its own settings again', () => { begin(); for (const k of Object.keys(tried)) if (k.startsWith(at.id + '.')) put(k, own.get(k)!); ended(); settle() }], ['share', 'Copy a link to it as it is', () => void share()],
        ['handles', 'Grips on it', () => { gripping = !gripping; itself() }], ['names', 'Names of its parts', () => { if (Handles.has(at)) gripping = !gripping; else naming = !naming; itself() }], ['hide', 'Hide the cards (H)', () => hide()],
    ] as const) { const b = make('button', 'tool'); b.id = id; b.title = label; b.setAttribute('aria-label', label); b.innerHTML = svg(TOOLS[id], 18); b.onclick = () => { if (!pulling()) f() }; el('tools').append(b) }
    const hide = () => { document.body.classList.toggle('bare'); refit = !orbit.touched; requestAnimationFrame(() => itself()) }
    el('show').onclick = hide
    /** a link to this item with the numbers it has now (without the key of whoever made it) */
    const share = async() => {
        const u = new URL(/\/p\/gablecrown\/v\//.test(location.href) ? location.href.replace(/\/v\/.*/, '/items/') : location.href.replace(/[?#].*/, '')), of = [at.id, ...at.settings?.house ? [table.choice(at.id, 'house')] : []]
        u.searchParams.set('item', at.id)
        const set = Object.entries(tried).filter(([k]) => of.includes(k.split('.')[0])).map(([k, v]) => `${k}~${v}`).join('~~')
        if (set) u.searchParams.set('set', set)
        const n = el('note'), text = u.href
        try { await navigator.clipboard.writeText(text); n.textContent = 'The link is copied.' } catch { const i = make('input') as HTMLInputElement; i.value = text; i.readOnly = true; i.setAttribute('aria-label', 'The link'); n.replaceChildren(i); i.select() }
        n.hidden = false
    }
    addEventListener('keydown', e => {
        if ((e.target as HTMLElement).matches('textarea, select, input') || e.altKey) return
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) goBack(redone, undone); else goBack(undone, redone) } else if (e.key.toLowerCase() === 'h' && !e.ctrlKey && !e.metaKey) hide()
    })
    // ── the general thing and its variants on one line: pulled along, the other is shown when it is let go
    const timeline = () => {
        const general = at.set ? table.get(at.of!) : at, all = [general, ...table.variants(general.id).filter(v => v.set)], box = el('timeline')
        const k = all.indexOf(at), n = items.indexOf(at)
        el('era').textContent = all.length > 1 ? `${k + 1} / ${all.length}` : `${n + 1} / ${items.length}`
        el('design').textContent = at.name
        el('kind').textContent = all.length > 1 && !k ? 'The general one' : at.set ? 'Variant of ' + general.name : KINDS[at.kind]
        box.hidden = all.length < 2
        if (box.hidden) { box.replaceChildren(); return }
        let to = k
        const o = scale({id: 'timeline', label: 'Variants', kind: 'home', stops: all.map(i => ({value: i.id, label: i.name})), min: 0, max: 0, step: 1, value: () => to, text: () => all[to].name, begin: () => { /* */ }, set: v => { to = v; el('design').textContent = all[v].name; el('era').textContent = `${v + 1} / ${all.length}` }, end: changed => { if (changed) go(all[to]) }})
        box.replaceChildren(o.root, make('div', 'epochs', ...(all.length > 8 ? [] : all).map((i, j) => make('span', j === k ? 'current' : '', i.name))))
    }
    const text = el<HTMLTextAreaElement>('text')
    text.oninput = () => notes.set('item:' + at.id, {text: text.value})
    text.onblur = () => void notes.flush()
    const move = (to: Stage) => { moveAll([at.id], to); panel(); itself() }
    for (const [s, name] of Object.entries(STAGES)) { const b = make('button', s, name); b.dataset.stage = s; b.onclick = () => move(s as Stage); el('stages').append(b) }

    // ── all of them, from the base up
    // (tools/pictures.mjs takes them)
    const pictures = new Set<string>(await fetch(new URL('./pictures/list.json', import.meta.url).href).then(async r => r.json()).catch(() => []))
    const card = (i: Item) => {
        const b = make('button', `card ${stage(i)}${table.leaf(i.id) ? ' leaf' : ''}`)
        if (pictures.has(i.id)) { const m = document.createElement('img'); m.src = new URL(`./pictures/${i.id}.jpg`, import.meta.url).href; m.alt = ''; m.loading = 'lazy'; b.append(m) } else b.append(make('span', 'none', 'No picture yet'))
        const w = waits(i, picking ? picked : undefined)
        b.append(make('span', 'label', i.name, make('small', '', i.code?.type ?? 'Not made yet'), ...i.code?.object && i.code.object !== i.code.type ? [make('small', 'class', i.code.object)] : [], ...w.length ? [make('small', 'wait', `Waits for ${w.length} ${w.length === 1 ? 'part' : 'parts'}`)] : []))
        if (w.length) b.classList.add('waiting')
        if (picking) { b.setAttribute('aria-pressed', String(picked.has(i.id))); (b as HTMLButtonElement).disabled = !!w.length && !picked.has(i.id) }
        b.onclick = () => { if (!picking) { go(i); return } if (!picked.delete(i.id)) picked.add(i.id); for (const id of picked) if (waits(table.get(id), picked).length) picked.delete(id); const y = el('all').scrollTop; sheet(); el('all').scrollTop = y; tray() }
        return b
    }
    // ── several at once: picked in the grid, moved together
    const picked = new Set<string>()
    let picking = false
    const tray = () => {
        el('pick').setAttribute('aria-pressed', String(picking))
        el('pick').textContent = picking ? 'Done' : 'Select'
        el('tray').hidden = !picking
        el('picked').textContent = picked.size ? `Move ${picked.size} to:` : 'Tap the items to move.'
        for (const b of el('moves').children) (b as HTMLButtonElement).disabled = !picked.size
    }
    for (const [s, name] of Object.entries(STAGES)) { const b = make('button', s, name); b.dataset.stage = s; b.onclick = () => together(s as Stage); el('moves').append(b) }
    const together = (to: Stage) => { moveAll([...picked], to); picked.clear(); sheet(); tray(); panel(); itself() }
    el('pick').onclick = () => { picking = !picking; picked.clear(); tray(); sheet() }

    let only: Stage | Surface | 'leaf' | null = null
    const sheet = () => {
        const has = (i: Item, f: typeof only) => !f || (f === 'leaf' ? table.leaf(i.id) : f in SURFACES ? i.surface === f : stage(i) === f)
        const pick = (f: NonNullable<typeof only>, name: string) => { const b = make('button', 'count ' + f, `${items.filter(i => has(i, f)).length} ${name}`); b.setAttribute('aria-pressed', String(only === f)); b.onclick = () => { only = only === f ? null : f; sheet() }; return b }
        const shown_ = items.filter(i => has(i, only))
        el('sheet').replaceChildren(make('div', 'counts', ...Object.entries(STAGES).map(([k, name]) => pick(k as Stage, name.toLowerCase())), pick('leaf', 'leaves')), make('div', 'counts small', ...Object.entries(SURFACES).map(([k, name]) => pick(k as Surface, name))),
            make('p', 'key', make('i', 'dot'), ' A leaf: made of nothing else. Things without the dot are made of others.'),
            ...Object.entries(KINDS).flatMap(([k, name]) => { const l = shown_.filter(i => i.kind === k); return l.length ? [make('section', '', make('h2', '', name), make('div', 'grid', ...l.map(card)))] : [] }), ...shown_.length ? [] : [make('p', '', 'None yet.')])
    }
    el('list').onclick = () => { sheet(); el('all').hidden = false }
    el('close').onclick = () => { el('all').hidden = true }
    if (q.get('clean') === '1') document.body.classList.add('clean')
    if (!store.key) status('Open your own link to keep notes and settings for the agents.')
    // ── the sandbox: time stands, everything can be taken in hand
    sandbox = new Sandbox({viewer, canvas, camera: cam, controls, game, field, table, over: el('stage'), time: {get: () => weather.now, set: (h, y) => { weather.now = [h, y] }}, turned: on => { document.body.classList.toggle('sandbox', on); face.draw() }})
    el('sandbox').onclick = () => { if (!inGame || !game.play.state.houses.length) return; face.open(null); sandbox!.enter() }
    begun = true
    ;(window as any).__items = {sandbox, viewer, table, field, alone, game, handles, pace, go: (id: string) => go(table.get(id)), ids: items.map(i => i.id), tried, shown: '', orbit, controls, /** (tools/pictures.mjs) */ alonePicture: () => alone.show(at, shown) ? alone.picture() : null}
    go(at, false)
    // (the table first, unless the address names an item)
    if (!q.has('item')) { sheet(); el('all').hidden = false }
    el('busy').remove()
}

_testStart()
init().catch(e => {
    console.error(e)
    el('busy').textContent = 'Could not start: ' + (e?.message ?? e)
}).finally(_testFinish)
