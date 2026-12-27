import {_testFinish, _testStart} from 'threepipe'
import {Sound} from '../_age-of-internet-fight/sound.js'
import {
    beds, Building, BUILDINGS, BuildingKind, canPay, Cost, createGame, eraKinds, ERA_NEEDS, Game, GameEvent, idle, isSeen, middleOf, Node, Order,
    people, Res, RESOURCES, SIZE, step, TechKind, TECHS, Thing, TICKS, Town, TOWN_USERS, Unit, UNITS, UnitKind, workersOn,
} from './sim.js'
import {GameView, RES_COLOR} from './view.js'

/**
 * Age of Internet, from the start: a garage, three interns and a courier on a dark map. Gather users, silicon and cash,
 * build, hire, bring towns online, and take the company to the PC era. No rival yet.
 */
const FILES = 'https://files.threepipe.org/p/age-of-internet/'
const BUILDING_NAMES: Record<BuildingKind, [string, string]> = {garage: ['Garage', 'Headquarters'], desks: ['Desks', 'Offices'], depot: ['Depot', 'Warehouse'], list: ['Mailing list', 'Bulletin board'], hub: ['Community hub', 'Computer club']}
const BUILDING_WHY: Record<BuildingKind, string> = {garage: 'Hires people. Everything gathered comes here.', desks: 'Room for five more people.', depot: 'Interns bring things here: a shorter way.', list: 'Gives users for ever, one intern at a time.', hub: 'Teaches new tricks. Needed to grow.'}
const UNIT_NAMES: Record<UnitKind, string> = {intern: 'Intern', courier: 'Courier'}
const TECH_NAMES: Record<TechKind, string> = {coffee: 'Free coffee', mouth: 'Word of mouth', era: 'Enter the PC era'}
const TECH_WHY: Record<TechKind, string> = {coffee: 'Everybody walks and works faster.', mouth: 'Users come 20% faster.', era: 'New buildings, a new look.'}
const NODE_NAMES = {club: 'Hobby club', chips: 'Silicon', cash: 'Cash'}
const NODE_WHY = {club: 'users left to win here', chips: 'silicon left here', cash: 'cash left here'}
const MENU: BuildingKind[] = ['desks', 'depot', 'list', 'hub']

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const html = (s: string) => {
    const t = document.createElement('template')
    t.innerHTML = s.trim()
    return t.content.firstElementChild as HTMLElement
}
const img = (name: string) => `<img src="${FILES}${name}.webp" alt="" draggable="false">`
const price = (c: Cost) => RESOURCES.filter(r => c[r]).map(r => `${c[r]} ${r}`).join('<br>')
interface Point {x: number, y: number}
/** What a tap can be on */
type Spot = Building | Node | Town

/** One thing to do at a time, in the order that makes a good start */
interface Goal {
    say: string
    how: string
    part: (g: Game) => number
    /** What the hand points at */
    at?: (g: Game) => Thing | undefined
    /** The button that glows when it is there */
    button?: string
    /** What has to be picked first */
    needs?: UnitKind | 'garage'
}
const closest = (g: Game, kind: Node['kind']) => g.nodes.filter(n => n.kind === kind && isSeen(g, n)).sort((a, b) => Math.hypot(a.x - SIZE / 2, a.y - SIZE / 2) - Math.hypot(b.x - SIZE / 2, b.y - SIZE / 2))[0]
const on = (g: Game, res: Res) => g.units.filter(u => (u.job?.type === 'gather' || u.job?.type === 'deliver') && u.loadOf === res).length
const has = (g: Game, kind: BuildingKind, done = true) => g.buildings.filter(b => b.kind === kind && (b.done || !done)).length
const GOALS: Goal[] = [
    {say: 'Win your first users', how: 'Your three interns are picked. Tap the hobby club, the people around a computer.', part: g => on(g, 'users') ? 1 : 0, at: g => closest(g, 'club'), needs: 'intern'},
    {say: 'Hire an intern', how: 'Tap the garage, then Intern. It costs 50 users.', part: g => people(g) > 4 ? 1 : 0, needs: 'garage', button: 'intern'},
    {say: 'Gather silicon', how: 'Tap an intern, then tap the green chips. You build with silicon.', part: g => on(g, 'silicon') ? 1 : 0, at: g => closest(g, 'chips'), needs: 'intern'},
    {say: 'Build desks', how: 'Tap an intern, then Desks, and choose a free place. Without desks nobody new can come.', part: g => has(g, 'desks', false) ? 0.5 + has(g, 'desks') * 0.5 : 0, button: 'desks', needs: 'intern'},
    {say: 'Bring a town online', how: 'Tap the courier, then one of the dark houses far away. A new town brings 25 users.', part: g => g.towns.some(t => t.online) ? 1 : 0, at: g => g.towns.filter(t => !t.online).sort((a, b) => Math.hypot(a.x - SIZE / 2, a.y - SIZE / 2) - Math.hypot(b.x - SIZE / 2, b.y - SIZE / 2))[0], needs: 'courier'},
    {say: 'Grow to ten people', how: 'Keep hiring. Put most of them on users, the rest on silicon.', part: g => Math.min(1, g.units.length / 10), button: 'intern', needs: 'garage'},
    {say: 'Build a depot next to the silicon', how: 'The shorter the way back, the more they bring.', part: g => has(g, 'depot', false) ? 0.5 + has(g, 'depot') * 0.5 : 0, button: 'depot', needs: 'intern'},
    {say: 'Gather cash', how: 'Two or three interns are enough.', part: g => on(g, 'cash') ? 1 : 0, at: g => closest(g, 'cash'), needs: 'intern'},
    {say: 'Build a mailing list or a hub', how: 'Clubs run out. A mailing list gives users for ever.', part: g => Math.min(1, eraKinds(g) / ERA_NEEDS), button: 'list', needs: 'intern'},
    {say: 'Enter the PC era', how: 'Save 400 users and 100 cash. Then tap the garage and choose it.', part: g => g.era > 1 ? 1 : g.buildings[0].queue.some(t => t.what === 'era') ? 0.95 : Math.min(0.9, (Math.min(1, g.stock.users / 400) + Math.min(1, g.stock.cash / 100)) * 0.45), button: 'era', needs: 'garage'},
]

async function init() {
    const view = new GameView($<HTMLCanvasElement>('mcanvas')), sound = new Sound(), canvas = view.viewer.canvas
    const query = new URLSearchParams(location.search)
    await view.load()
    let game: Game = createGame(Number(query.get('map')) || 1 + Math.floor(Math.random() * 1000))
    let queue: Order[] = [], playing = false, paused = false, goal = 0, finished = false
    const units = new Set<number>()
    /** The building or resource that is picked */
    let picked = 0
    let placing: {kind: BuildingKind, x: number, y: number, touch: boolean} | undefined

    // ── words ─────────────────────────────────────────────────────────────────────────────────────────────────────────
    const floats = $('float'), toast = $('toast')
    const say = (text: string, x: number, y: number, up = 2.4) => {
        if (floats.childElementCount > 24) return
        const p = view.page(x, y, up), b = document.createElement('b')
        b.textContent = text
        b.style.cssText = `left:${p.x}px;top:${p.y}px`
        b.onanimationend = () => b.remove()
        floats.append(b)
    }
    let toastUntil = 0
    const tell = (text: string) => {
        toast.textContent = text
        toast.hidden = false
        toastUntil = performance.now() + 2600
    }
    const react = (e: GameEvent) => {
        if (e.type === 'brought') {
            say('+' + e.n, e.x, e.y)
            sound.play(e.res === 'cash' ? 'sale' : 'click', 0.12)
            const el = document.querySelector(`#stock [data-res=${e.res}]`)
            el?.classList.add('bump')
            setTimeout(() => el?.classList.remove('bump'), 250)
        } else if (e.type === 'finished') {
            sound.play('hire')
            const m = middleOf(e.building)
            say(BUILDING_NAMES[e.building.kind][game.era - 1] + ' ready', m.x, m.y, 4)
        } else if (e.type === 'trained') {
            sound.play('hire')
            say('New ' + UNIT_NAMES[e.unit.kind].toLowerCase(), e.unit.x, e.unit.y)
            if (!e.unit.job) tell(`A new ${UNIT_NAMES[e.unit.kind].toLowerCase()} waits at the garage`)
        } else if (e.type === 'online') {
            sound.play('crowd')
            const m = middleOf(e.town)
            setTimeout(() => say(`Online! +${TOWN_USERS} users`, m.x, m.y, 4), 1300)
        } else if (e.type === 'refused') {
            sound.play('quit')
            tell(e.why)
        } else if (e.type === 'placed') sound.play('free')
        else if (e.type === 'learned') {
            sound.play('won')
            if (e.what === 'era') document.body.classList.add('pc')
            else tell(`${TECH_NAMES[e.what]}: ${TECH_WHY[e.what].toLowerCase()}`)
        }
    }

    // ── the stock ─────────────────────────────────────────────────────────────────────────────────────────────────────
    const stock = $('stock')
    stock.innerHTML = [['users', 'club', 'Users'], ['silicon', 'chips', 'Silicon'], ['cash', 'cash', 'Cash']].map(([r, i, n]) => `<div data-res="${r}">${img(i)}<span><b></b><small>${n}</small></span></div>`).join('') + '<div data-res="people"><span><b></b><small>People, desks</small></span></div><div data-res="era"><span><b></b><small></small></span></div>'
    const field = (name: string) => stock.querySelector(`[data-res=${name}]`)!
    const showStock = () => {
        for (const r of RESOURCES) {
            field(r).querySelector('b')!.textContent = String(game.stock[r])
            field(r).querySelector('small')!.textContent = `${r[0].toUpperCase() + r.slice(1)}, ${on(game, r)} on it`
        }
        const n = people(game), most = beds(game)
        field('people').querySelector('b')!.textContent = `${n} of ${most}`
        field('people').classList.toggle('short', n >= most)
        field('era').querySelector('b')!.textContent = game.era === 1 ? 'Lab era' : 'PC era'
        field('era').querySelector('small')!.textContent = clock()
    }
    const clock = () => `${Math.floor(game.tick / TICKS / 60)}:${String(Math.floor(game.tick / TICKS) % 60).padStart(2, '0')}`

    // ── what is picked, and what it can do ────────────────────────────────────────────────────────────────────────────
    const who = $('who'), cmds = $('cmds')
    const chosen = () => game.units.filter(u => units.has(u.id))
    const thing = () => picked ? game.buildings.find(b => b.id === picked) ?? game.nodes.find(n => n.id === picked) : undefined
    let shown = ''
    const command = (id: string, picture: string, name: string, c: Cost | string, act: () => void, hot = false) => {
        const cost = typeof c === 'string' ? c : price(c), b = html(`<button type="button" class="cmd ${hot ? 'hot' : ''}" data-id="${id}">${picture ? img(picture) : ''}${name}<span>${cost}</span></button>`)
        if (typeof c !== 'string') b.dataset.cost = JSON.stringify(c)
        b.onclick = act
        cmds.append(b)
    }
    const train = (b: Building, what: UnitKind | TechKind) => queue.push({type: 'train', at: b.id, what})
    const showPanel = () => {
        const us = chosen(), t = thing(), era = game.era
        // built again only when something else is picked; numbers change in place
        const b = t?.type === 'building' ? t : undefined
        const key = [placing?.kind, placing?.touch, us.map(u => u.kind).join(), us.length, picked, era, b?.done, b?.queue.map(q => q.what).join(), [...game.learned].join()].join('|')
        if (key !== shown) {
            shown = key
            who.replaceChildren()
            cmds.replaceChildren()
            if (placing) {
                who.append(html(`<div><b>Where?</b><span>${placing.touch ? 'Drag it to a green place.' : 'Click a green place.'}</span></div>`))
                if (placing.touch) command('place', '', 'Build here', '', place, true)
                command('no', '', 'Cancel', '', stopPlacing)
            } else if (us.length) {
                const interns = us.filter(u => u.kind === 'intern'), kind = interns.length ? 'intern' : 'courier'
                who.append(html(img(kind)), html(`<div><b>${us.length > 1 ? us.length + ' ' + (interns.length === us.length ? 'interns' : 'people') : UNIT_NAMES[kind]}</b><span></span></div>`))
                if (interns.length) for (const k of MENU) command(k, k + era, BUILDING_NAMES[k][era - 1], BUILDINGS[k].cost, () => startPlacing(k))
            } else if (b) {
                who.append(html(img(b.kind + era)), html(`<div><b>${BUILDING_NAMES[b.kind][era - 1]}</b><span></span><div id="queue"></div></div>`))
                const q = who.querySelector('#queue')!
                b.queue.forEach(task => {
                    const el = html(`<button type="button" aria-label="Cancel the last">${task.what in UNITS ? img(task.what) : `<small>${TECH_NAMES[task.what as TechKind].split(' ')[0]}</small>`}<u></u></button>`)
                    el.onclick = () => queue.push({type: 'cancel', at: b.id})
                    q.append(el)
                })
                if (b.done && b.kind === 'garage') {
                    command('intern', 'intern', 'Intern', UNITS.intern.cost, () => train(b, 'intern'))
                    command('courier', 'courier', 'Courier', UNITS.courier.cost, () => train(b, 'courier'))
                }
                for (const [k, tech] of Object.entries(TECHS) as [TechKind, typeof TECHS.era][]) {
                    if (b.done && tech.at === b.kind && !game.learned.has(k) && !b.queue.some(x => x.what === k)) command(k, k === 'era' ? 'garage2' : '', TECH_NAMES[k], tech.cost, () => train(b, k), k === 'era')
                }
            } else if (t?.type === 'node') who.append(html(img(t.kind)), html(`<div><b>${NODE_NAMES[t.kind]}</b><span></span></div>`))
            else who.append(html('<div><b>Nothing picked</b><span>Tap a person or a building.</span></div>'))
        }
        const line = who.querySelector('span')
        if (line && !placing) {
            if (us.length === 1) line.textContent = doing(us[0])
            else if (us.length) line.textContent = 'Tap what they should work on, or choose what to build.'
            else if (b) line.textContent = b.done ? b.kind === 'list' && !workersOn(game, b.id) ? 'Nobody works here. Send an intern.' : BUILDING_WHY[b.kind] : `Being built: ${Math.floor(b.built / BUILDINGS[b.kind].work * 100)}%`
            else if (t?.type === 'node') line.textContent = `${t.left} ${NODE_WHY[t.kind]}`
        }
        cmds.querySelectorAll<HTMLElement>('[data-cost]').forEach(c => c.classList.toggle('no', !canPay(game, JSON.parse(c.dataset.cost!)) || c.dataset.id === 'era' && eraKinds(game) < ERA_NEEDS))
        if (b?.queue.length) {
            const bar = who.querySelector<HTMLElement>('#queue u')
            if (bar) bar.style.width = (1 - b.queue[0].left / b.queue[0].time) * 100 + '%'
        }
        const n = idle(game).length, lazy = $('lazy')
        lazy.textContent = n ? `${n} idle ${n > 1 ? 'interns' : 'intern'}` : 'Nobody idle'
        lazy.classList.toggle('wake', n > 0)
        $('home').textContent = BUILDING_NAMES.garage[era - 1]
    }
    const doing = (u: Unit) => {
        if (u.kind === 'courier') return u.job ? 'On the way.' : 'Fast. Send it into the dark to find towns.'
        const j = u.job, load = u.load ? ` Carries ${u.load} ${u.loadOf}.` : ''
        return !j ? 'Waits for something to do.' : j.type === 'gather' ? `Gathers ${u.loadOf}.${load}` : j.type === 'build' ? 'Builds.' : j.type === 'deliver' ? `Brings ${u.load} ${u.loadOf} home.` : 'On the way.'
    }
    const pick = (ids: number[], other = 0) => {
        units.clear()
        ids.forEach(i => units.add(i))
        picked = other
        if (ids.length || other) sound.play('select')
        const b = game.buildings.find(q => q.id === other)
        view.flag(b?.rally)
        showPanel()
    }

    // ── building ──────────────────────────────────────────────────────────────────────────────────────────────────────
    let touching = matchMedia('(pointer: coarse)').matches
    const ghost = () => placing && view.ghost(game, placing.kind, placing.x, placing.y)
    const moveGhost = (p: Point) => {
        const {w, h} = BUILDINGS[placing!.kind]
        placing!.x = Math.round(p.x / 1000 - w / 2)
        placing!.y = Math.round(p.y / 1000 - h / 2)
        ghost()
    }
    const startPlacing = (kind: BuildingKind) => {
        if (!canPay(game, BUILDINGS[kind].cost)) return tell(`Not enough silicon: ${BUILDINGS[kind].cost.silicon} needed`)
        placing = {kind, x: 0, y: 0, touch: touching}
        // the free place nearest to a good one: the silicon for a depot, else the builder
        const chips = kind === 'depot' && closest(game, 'chips'), near = chips ? middleOf(chips) : chosen()[0] ?? middleOf(game.buildings[0])
        const {w, h} = BUILDINGS[kind]
        let best = Infinity
        for (let y = 0; y < SIZE - h; y++) for (let x = 0; x < SIZE - w; x++) {
            const d = Math.hypot(x + w / 2 - near.x / 1000, y + h / 2 - near.y / 1000)
            if (d < best && view.ghost(game, kind, x, y)) {
                best = d
                placing.x = x
                placing.y = y
            }
        }
        ghost()
        if (touching) {
            view.x = placing.x + w / 2
            view.y = placing.y + h / 2 + 3
        }
        showPanel()
    }
    const stopPlacing = () => {
        placing = undefined
        view.ghost()
        showPanel()
    }
    const place = () => {
        if (!placing) return
        if (!ghost()) return tell('It does not fit there')
        queue.push({type: 'build', ids: [...units], kind: placing.kind, x: placing.x, y: placing.y})
        stopPlacing()
    }

    // ── what is under a finger ────────────────────────────────────────────────────────────────────────────────────────
    const unitAt = (p: Point, reach: number) => {
        let best: Unit | undefined, d = reach
        for (const u of game.units) {
            const s = view.page(u.x, u.y, 1), e = Math.hypot(s.x - p.x, s.y - p.y)
            if (e < d) {
                d = e
                best = u
            }
        }
        return best
    }
    const thingAt = (p: Point): Spot | undefined => {
        const g = view.ground(p.x, p.y), cx = g.x / 1000, cy = g.y / 1000
        const all: Spot[] = [...game.nodes.filter(n => isSeen(game, n)), ...game.buildings, ...game.towns]
        const under = all.find(t => cx >= t.x - 0.4 && cy >= t.y - 0.4 && cx < t.x + t.w + 0.4 && cy < t.y + t.h + 0.4)
        if (under) return under
        // a house is taller than its ground: its walls and roof count too
        return all.filter(t => t.type === 'town' || t.type === 'building' && t.kind !== 'list').find(t => {
            const m = middleOf(t), s = view.page(m.x, m.y, 1.8), r = (t.w + t.h) / 4 * view.scale
            return Math.hypot((s.x - p.x) / r, (s.y - p.y) / (r * 0.8)) < 0.85
        })
    }
    /** The picked people go to work on, or to, what is there */
    const send = (p: Point) => {
        const ids = [...units]
        if (!ids.length) return
        const t = thingAt(p), g = view.ground(p.x, p.y)
        sound.play('order')
        if (t && t.type !== 'town') {
            queue.push({type: 'work', ids, target: t.id})
            const m = middleOf(t)
            view.mark(m.x, m.y, '#ffcf1a')
        } else {
            const to = t ? middleOf(t) : g
            queue.push({type: 'go', ids, x: Math.round(to.x), y: Math.round(to.y)})
            view.mark(to.x, to.y, '#ffffff')
        }
    }
    const rally = (p: Point) => {
        const b = game.buildings.find(q => q.id === picked)
        if (b?.kind !== 'garage') return false
        const t = thingAt(p), g = view.ground(p.x, p.y), work = t && (t.type === 'node' || t.type === 'building' && t.kind === 'list')
        const to = work ? middleOf(t) : g
        queue.push({type: 'rally', at: b.id, x: Math.round(to.x), y: Math.round(to.y), target: work ? t.id : 0})
        view.flag(to)
        sound.play('order')
        tell(work ? 'New interns start there' : 'New people go there')
        return true
    }
    const tap = (p: Point, touch: boolean, double: boolean) => {
        const u = unitAt(p, touch ? 34 : 22)
        if (u) return pick(double ? game.units.filter(o => o.kind === u.kind && onScreen(o)).map(o => o.id) : [u.id])
        const t = thingAt(p)
        const interns = chosen().some(o => o.kind === 'intern')
        if (touch && units.size) {
            // a finger has no second button: with people picked, a tap sends them, except on a finished building
            if (t?.type === 'building' && t.done && !(t.kind === 'list' && interns) && !(BUILDINGS[t.kind].drop && chosen().some(o => o.load))) return pick([], t.id)
            return send(p)
        }
        if (touch && t?.type === 'node' && rally(p)) return
        pick([], t && t.type !== 'town' ? t.id : 0)
    }
    const onScreen = (u: Unit) => {
        const s = view.page(u.x, u.y)
        return s.x > 0 && s.y > 0 && s.x < innerWidth && s.y < innerHeight
    }

    // ── fingers, mouse, keys ──────────────────────────────────────────────────────────────────────────────────────────
    interface Press extends Point {fromX: number, fromY: number, at: number, mode: 'tap' | 'pan' | 'box' | 'ghost' | 'none', touch: boolean, button: number}
    const presses = new Map<number, Press>(), box = $('box')
    let lastTap = {at: 0, x: 0, y: 0}, pinch = 0
    const active = () => playing && !paused
    const pan = (dx: number, dy: number) => {
        const a = view.ground(0, 0), b = view.ground(dx, dy)
        view.x -= (b.x - a.x) / 1000
        view.y -= (b.y - a.y) / 1000
    }
    canvas.addEventListener('contextmenu', e => e.preventDefault())
    canvas.addEventListener('pointerdown', e => {
        sound.unlock()
        if (!active()) return
        const touch = touching = e.pointerType !== 'mouse'
        canvas.setPointerCapture(e.pointerId)
        presses.set(e.pointerId, {x: e.clientX, y: e.clientY, fromX: e.clientX, fromY: e.clientY, at: e.timeStamp, mode: placing && touch ? 'ghost' : 'tap', touch, button: e.button})
        if (presses.size > 1) {
            // two fingers: move and zoom, whatever the first one was doing
            for (const p of presses.values()) p.mode = 'pan'
            box.hidden = true
            pinch = 0
        }
    })
    canvas.addEventListener('pointermove', e => {
        if (!active()) return
        if (placing && !placing.touch && e.pointerType === 'mouse') moveGhost(view.ground(e.clientX, e.clientY))
        const p = presses.get(e.pointerId)
        if (!p) return
        const dx = e.clientX - p.x, dy = e.clientY - p.y
        if (p.mode === 'tap' && Math.hypot(e.clientX - p.fromX, e.clientY - p.fromY) > (p.touch ? 12 : 6)) {
            // a finger that waited first draws a box; one that moves at once moves the map
            p.mode = p.button === 0 && (!p.touch || e.timeStamp - p.at > 380) ? 'box' : 'pan'
        }
        p.x = e.clientX
        p.y = e.clientY
        if (p.mode === 'ghost') return moveGhost(view.ground(p.x, p.y - (p.touch ? 50 : 0)))
        if (presses.size > 1) {
            const [a, b] = [...presses.values()], d = Math.hypot(a.x - b.x, a.y - b.y)
            pan(dx / 2, dy / 2)
            if (pinch) view.zoom *= pinch / d
            pinch = d
            return
        }
        if (p.mode === 'pan') pan(dx, dy)
        else if (p.mode === 'box') {
            box.hidden = false
            Object.assign(box.style, {left: Math.min(p.fromX, p.x) + 'px', top: Math.min(p.fromY, p.y) + 'px', width: Math.abs(p.x - p.fromX) + 'px', height: Math.abs(p.y - p.fromY) + 'px'})
        }
    })
    const release = (e: PointerEvent, cancelled: boolean) => {
        const p = presses.get(e.pointerId)
        presses.delete(e.pointerId)
        pinch = 0
        box.hidden = true
        if (!p || !active() || cancelled) return
        const here = {x: e.clientX, y: e.clientY}
        if (p.mode === 'box') {
            const [x0, x1] = [Math.min(p.fromX, p.x), Math.max(p.fromX, p.x)], [y0, y1] = [Math.min(p.fromY, p.y), Math.max(p.fromY, p.y)]
            const places = game.units.map(u => ({u, at: view.page(u.x, u.y, 1)}))
            const inBox = places.filter(({at}) => at.x >= x0 && at.x <= x1 && at.y >= y0 && at.y <= y1).map(o => o.u)
            const interns = inBox.filter(u => u.kind === 'intern')
            return pick((interns.length ? interns : inBox).map(u => u.id))
        }
        if (p.mode !== 'tap') return
        if (p.button === 2) {
            if (placing) return stopPlacing()
            return units.size ? send(here) : void rally(here)
        }
        if (p.button) return
        if (placing) {
            moveGhost(view.ground(here.x, here.y))
            return place()
        }
        const now = performance.now(), double = now - lastTap.at < 350 && Math.hypot(here.x - lastTap.x, here.y - lastTap.y) < 30
        lastTap = {at: now, ...here}
        tap(here, p.touch, double)
    }
    canvas.addEventListener('pointerup', e => release(e, false))
    canvas.addEventListener('pointercancel', e => release(e, true))
    canvas.addEventListener('wheel', e => {
        e.preventDefault()
        if (active()) view.zoom *= Math.exp(e.deltaY * 0.0012)
    }, {passive: false})
    const keys = new Set<string>()
    window.addEventListener('keydown', e => {
        if (!active() || e.metaKey || e.ctrlKey) return
        keys.add(e.key)
        if (e.key === 'Escape') placing ? stopPlacing() : pick([])
        else if (e.key === '.') $('lazy').click()
        else if (e.key.toLowerCase() === 'h') $('home').click()
    })
    window.addEventListener('keyup', e => keys.delete(e.key))
    window.addEventListener('blur', () => keys.clear())

    $('lazy').onclick = () => {
        const all = idle(game)
        if (!all.length) return
        const u = all[(all.findIndex(o => units.has(o.id)) + 1) % all.length]
        pick([u.id])
        view.x = u.x / 1000
        view.y = u.y / 1000
    }
    $('home').onclick = () => {
        const m = middleOf(game.buildings[0])
        pick([], game.buildings[0].id)
        view.x = m.x / 1000
        view.y = m.y / 1000 + 2
    }

    // ── the small map ─────────────────────────────────────────────────────────────────────────────────────────────────
    const map = $('map').querySelector('canvas')!, pen = map.getContext('2d')!, seenMap = document.createElement('canvas'), small = seenMap.getContext('2d')!
    seenMap.width = seenMap.height = SIZE
    let mapSeen = -1
    const drawMap = () => {
        const k = map.width / SIZE
        if (mapSeen !== game.seenCount + game.era * 1e6) {
            mapSeen = game.seenCount + game.era * 1e6
            const d = small.createImageData(SIZE, SIZE), land = game.era === 1 ? [216, 185, 138] : [205, 198, 174]
            game.seen.forEach((s, i) => d.data.set([...s ? land : [11, 92, 95], 255], i * 4))
            small.putImageData(d, 0, 0)
        }
        pen.imageSmoothingEnabled = false
        pen.drawImage(seenMap, 0, 0, map.width, map.height)
        const dot = (t: Thing, c: string) => {
            pen.fillStyle = c
            pen.fillRect(t.x * k, t.y * k, t.w * k, t.h * k)
        }
        game.nodes.forEach(n => isSeen(game, n) && dot(n, n.kind === 'club' ? RES_COLOR.users : n.kind === 'chips' ? RES_COLOR.silicon : '#d9a800'))
        game.towns.forEach(t => dot(t, t.online ? '#8a5a33' : '#1b8488'))
        game.buildings.forEach(b => dot(b, '#0f8a8d'))
        pen.fillStyle = '#fff'
        game.units.forEach(u => pen.fillRect(u.x / 1000 * k - 1.5, u.y / 1000 * k - 1.5, 3, 3))
        pen.strokeStyle = '#fff'
        pen.lineWidth = 1.5
        pen.beginPath()
        for (const [x, y] of [[0, 0], [innerWidth, 0], [innerWidth, innerHeight], [0, innerHeight]]) {
            const p = view.ground(x, y)
            pen.lineTo(p.x / 1000 * k, p.y / 1000 * k)
        }
        pen.closePath()
        pen.stroke()
    }
    const jump = (e: PointerEvent) => {
        if (!e.buttons && e.type !== 'pointerdown') return
        const r = map.getBoundingClientRect()
        view.x = (e.clientX - r.left) / r.width * SIZE
        view.y = (e.clientY - r.top) / r.height * SIZE
    }
    map.addEventListener('pointerdown', jump)
    map.addEventListener('pointermove', jump)

    // ── goals ─────────────────────────────────────────────────────────────────────────────────────────────────────────
    const card = $('goal'), hand = document.getElementById('hand')!
    let goalShown = -1
    const showGoal = () => {
        while (goal < GOALS.length && GOALS[goal].part(game) >= 1) {
            goal++
            if (goal > 1 || game.tick > 20) sound.play('hire')
            card.classList.remove('done')
            void card.offsetWidth
            card.classList.add('done')
        }
        const g = GOALS[goal]
        card.hidden = !g
        if (!g) return
        if (goalShown !== goal) {
            goalShown = goal
            card.innerHTML = `<small>Step ${goal + 1} of ${GOALS.length}</small><b>${g.say}</b><p>${g.how}</p><i><u></u></i>`
        }
        (card.querySelector('u') as HTMLElement).style.width = g.part(game) * 100 + '%'
    }
    /** The hand taps what the goal is about; when its button is in the panel, the button glows instead */
    const showHand = (time: number) => {
        const g = GOALS[goal]
        let at: Point | undefined
        cmds.querySelectorAll<HTMLElement>('.cmd').forEach(c => c.classList.toggle('point', !!g?.button && c.dataset.id === g.button && !c.classList.contains('no')))
        const button = g?.button && cmds.querySelector(`[data-id=${g.button}]`)
        if (g && active() && !placing && !button && g.part(game) < 0.5) {
            // first the one to pick, then where it goes
            const needs = g.needs, first = chosen()[0]?.kind
            if (needs === 'garage') at = middle(game.buildings[0])
            else if (needs && first !== needs) {
                const u = game.units.filter(o => o.kind === needs).sort((a, b) => Number(!!a.job) - Number(!!b.job))[0]
                at = u && view.page(u.x, u.y, 0.8)
            } else if (g.at) {
                const t = g.at(game)
                at = t && middle(t)
            }
        }
        hand.toggleAttribute('hidden', !at)
        if (!at) return
        // off the screen: at its edge, on the way there
        const x = Math.max(30, Math.min(innerWidth - 60, at.x)), y = Math.max(90, Math.min(innerHeight - 190, at.y))
        hand.style.transform = `translate(${x - 20}px, ${y - 2 + Math.abs(Math.sin(time * 4)) * 14}px)`
    }
    const middle = (t: Thing) => {
        const m = middleOf(t)
        return view.page(m.x, m.y, 1)
    }

    // ── sheets ────────────────────────────────────────────────────────────────────────────────────────────────────────
    const sheet = $('sheet')
    const open = (c?: HTMLElement) => {
        sheet.replaceChildren(...c ? [c] : [])
        sheet.hidden = !c
        ;(c?.querySelector('.go') as HTMLElement | null)?.focus({preventScroll: true})
    }
    const fresh = (seed: number) => {
        game = createGame(seed)
        queue = []
        goal = 0
        goalShown = -1
        finished = false
        mapSeen = -1
        shown = ''
        document.body.classList.remove('pc')
        stopPlacing()
        view.reset(game)
        view.stepped(game)
        pick(game.units.filter(u => u.kind === 'intern').map(u => u.id))
        showStock()
    }
    const play = () => {
        playing = true
        paused = false
        $('hud').hidden = false
        open()
    }
    const best = () => {
        try {
            return Number(localStorage.getItem('aoi-start-best')) || 0
        } catch {
            return 0
        }
    }
    const start = () => {
        playing = false
        $('hud').hidden = true
        const c = html(`<div class="card"><h1>Age of Internet</h1><p>It is 1973. You have a garage, three interns and a courier. Everything around you is offline.</p><p>Win users, build a company, and be ready when the PC era comes.</p>
            <div class="wrap"><button type="button" class="go">Start</button></div></div>`)
        ;(c.querySelector('.go') as HTMLElement).onclick = () => {
            sound.unlock()
            play()
        }
        open(c)
    }
    const end = () => {
        const t = game.tick, towns = game.towns.filter(x => x.online).length, old = best(), record = !old || t < old
        try {
            if (record) localStorage.setItem('aoi-start-best', String(t))
        } catch {/* a page that may not save has no best time */}
        const c = html(`<div class="card"><h2>Welcome to the PC era</h2><p>You got there in ${clock()} with ${game.units.length} people and ${towns} ${towns === 1 ? 'town' : 'towns'} online.${record ? old ? ' Your best time so far.' : '' : ` Your best is ${Math.floor(old / TICKS / 60)}:${String(Math.floor(old / TICKS) % 60).padStart(2, '0')}.`}</p>
            <p>This is as far as the game goes today. Next come a rival company and the fights.</p><div class="wrap"><button type="button" class="go">Play again, a new map</button><button type="button" class="soft">Look around</button></div></div>`)
        const [again, stay] = Array.from(c.querySelectorAll('button'))
        again.onclick = () => {
            fresh(1 + Math.floor(Math.random() * 1000))
            play()
        }
        stay.onclick = () => open()
        open(c)
    }
    $('menu').onclick = () => {
        paused = true
        const c = html('<div class="card"><h2>Paused</h2><p><b>With fingers.</b> Tap to pick, tap again to send. Drag to move the map, pinch to zoom. Hold, then drag, to pick many.</p><p><b>With a mouse.</b> Drag to pick, right click to send. Wheel to zoom, arrow keys or the small map to move. H is the garage, the full stop key finds an idle intern.</p><div class="wrap"><button type="button" class="go">Go on</button><button type="button" class="soft">Start again, a new map</button></div></div>')
        const [back, again] = Array.from(c.querySelectorAll('button'))
        back.onclick = play
        again.onclick = () => {
            fresh(1 + Math.floor(Math.random() * 1000))
            play()
        }
        open(c)
    }
    $('mute').onclick = () => {
        sound.muted = !sound.muted
        $('mute').textContent = sound.muted ? 'Sound off' : 'Sound on'
        $('mute').setAttribute('aria-pressed', String(sound.muted))
    }

    // ── the clock ─────────────────────────────────────────────────────────────────────────────────────────────────────
    let before = performance.now(), owed = 0, slow = 0
    const slice = 1 / TICKS
    const advance = () => {
        step(game, queue)
        queue = []
        view.stepped(game)
        game.events.forEach(react)
        for (const id of units) if (!game.units.some(u => u.id === id)) units.delete(id)
        if (picked && !thing()) picked = 0
        if (game.era > 1 && !finished) {
            finished = true
            setTimeout(end, 4200)
        }
    }
    fresh(Number(query.get('map')) || 1 + Math.floor(Math.random() * 1000))
    start()
    view.viewer.addEventListener('preFrame', () => {
        const now = performance.now(), dt = Math.min(0.1, (now - before) / 1000)
        before = now
        if (active()) {
            owed = Math.min(owed + dt, 0.25)
            const go = view.zoom * dt * 0.9
            // along the screen, not along the map
            for (const [key, dx, dy] of [['ArrowLeft', 1, 0], ['ArrowRight', -1, 0], ['ArrowUp', 0, 1], ['ArrowDown', 0, -1]] as [string, number, number][]) if (keys.has(key)) pan(dx * go * view.scale, dy * go * view.scale)
        }
        while (owed >= slice) {
            owed -= slice
            advance()
        }
        view.draw(game, owed / slice, paused ? 0 : dt, units, new Set(picked ? [picked] : []))
        if (!playing) return
        showHand(now / 1000)
        if (toastUntil && now > toastUntil) {
            toast.hidden = true
            toastUntil = 0
        }
        // the panels need no more than ten looks a second
        if ((slow += dt) < 0.1) return
        slow = 0
        showStock()
        showPanel()
        showGoal()
        drawMap()
    })
    document.addEventListener('visibilitychange', () => {
        if (document.hidden && active() && !sheet.childElementCount) $('menu').click()
    })
    if (query.has('debug')) Object.assign(window, {start: {view, units, get game() {
        return game
    }, get goal() {
        return goal
    }}})
}

_testStart()
init().catch(e => {
    console.error(e)
    const wait = document.getElementById('wait')
    if (wait) wait.textContent = 'It could not start: ' + (e?.message ?? e)
}).finally(_testFinish)
