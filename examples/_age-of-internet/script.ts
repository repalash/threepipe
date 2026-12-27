import {_testFinish, _testStart} from 'threepipe'
import {Sound} from '../_age-of-internet-fight/sound.js'
import {
    affords, Building, BUILDINGS, BuildingKind, canPay, COMPUTER, Cost, createGame, ERA_USERS, Game, GameEvent, Heap, homePeople, idle, isSeen, jobless,
    middleOf, Order, people, Place, PLACES, Res, RESOURCES, room, SHOP_PRICE, SIZE, staffOf, step, TechKind, TECHS, Thing, TICKS, Unit, UNITS, UnitKind,
    users, wants, workersOn,
} from './sim.js'
import {GameView} from './view.js'

/**
 * Age of Internet, from the start: a garage in a small city. Fetch scrap, make computers, sell them to the companies,
 * hire people, and take the company to the PC era. Everybody in the city has cash and things of their own. No rival yet.
 */
const FILES = 'https://files.threepipe.org/p/age-of-internet/'
const BUILDING_NAMES: Record<BuildingKind, [string, string]> = {garage: ['Garage', 'Headquarters'], office: ['Office', 'Office'], store: ['Storage', 'Warehouse'], work: ['Workshop', 'Factory'], oven: ['Pizza oven', 'Pizza oven']}
const BUILDING_WHY: Record<BuildingKind, string> = {
    garage: 'People start here. Its bench makes computers from parts.', office: 'Desks for five more people.', store: 'People bring things here too: a shorter way.',
    work: 'A second bench: twice as many computers.', oven: 'Your own pizza. One intern bakes, and nobody has to be paid.',
}
const UNIT_NAMES: Record<UnitKind, string> = {intern: 'Intern', courier: 'Courier'}
const TECH_NAMES: Record<TechKind, string> = {coffee: 'Free coffee', era: 'Enter the PC era'}
const TECH_WHY: Record<TechKind, string> = {coffee: 'Everybody walks and works faster.', era: 'New buildings, a new look.'}
const MENU: BuildingKind[] = ['office', 'store', 'work', 'oven']

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const html = (s: string) => {
    const t = document.createElement('template')
    t.innerHTML = s.trim()
    return t.content.firstElementChild as HTMLElement
}
const pictureOf = (kind: BuildingKind, era: number) => kind + (kind === 'oven' ? 1 : era)
const img = (name: string) => `<img src="${FILES}${name}.webp" alt="" draggable="false">`
const price = (c: Cost) => RESOURCES.filter(r => c[r]).map(r => `${c[r]} ${r}`).join('<br>')
interface Point {x: number, y: number}
/** What a tap can be on */
type Spot = Building | Heap | Place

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
const near = <T extends Thing>(g: Game, all: T[]) => {
    const home = middleOf(g.buildings[0]), d = (t: Thing) => Math.hypot(middleOf(t).x - home.x, middleOf(t).y - home.y)
    return all.filter(t => isSeen(g, t)).sort((a, b) => d(a) - d(b))[0]
}
const on = (g: Game, res: Res) => g.units.filter(u => (u.job?.type === 'gather' || u.job?.type === 'deliver') && u.loadOf === res).length
const has = (g: Game, kind: BuildingKind, done = true) => g.buildings.filter(b => b.kind === kind && (b.done || !done)).length
const customers = (g: Game) => g.places.filter(p => p.customer)
const GOALS: Goal[] = [
    {say: 'Fetch some parts', how: 'Your three interns are picked. Tap a heap of old televisions: it is free, and full of parts.', part: g => on(g, 'parts') ? 1 : 0, at: g => near(g, g.heaps), needs: 'intern'},
    {say: 'Make a computer', how: 'The bench in your garage does it by itself: 20 parts become one computer.', part: g => g.computers || customers(g).length || g.units.some(u => u.computers) ? 1 : 1 - (g.buildings[0].bench || COMPUTER.time) / COMPUTER.time},
    {say: 'Sell it to the corner shop', how: 'Tap the courier, then the shop. It pays 40, and sells it on to the people around.', part: g => customers(g).length ? 1 : 0, at: g => near(g, g.places.filter(p => p.kind === 'shop')), needs: 'courier'},
    {say: 'Buy pizza', how: 'Tap an intern, then the pizzeria. Ten pizzas cost 5 cash. Nobody starts here without pizza.', part: g => on(g, 'pizza') || g.stock.pizza > 10 ? 1 : 0, at: g => near(g, g.places.filter(p => p.kind === 'pizzeria')), needs: 'intern'},
    {say: 'Hire somebody', how: 'Tap the garage, then Intern. Somebody without a job comes out of a house near you.', part: g => people(g) > 4 ? 1 : 0, needs: 'garage', button: 'intern'},
    {say: 'Build an office', how: 'Tap an intern, then Office, and choose a free place. It has desks for five more people.', part: g => has(g, 'office', false) ? 0.5 + has(g, 'office') * 0.5 : 0, button: 'office', needs: 'intern'},
    {say: 'Look around the city', how: 'Send the courier down a street into the dark. Find a school, a newspaper or a bank.', part: g => g.places.some(p => ['school', 'news', 'bank'].includes(p.kind) && isSeen(g, p)) ? 1 : 0, at: g => g.places.filter(p => ['school', 'news', 'bank'].includes(p.kind)).sort((a, b) => Math.hypot(a.x - g.buildings[0].x, a.y - g.buildings[0].y) - Math.hypot(b.x - g.buildings[0].x, b.y - g.buildings[0].y))[0], needs: 'courier'},
    {say: 'Win three customers', how: 'Every company has its own cash and wants its own number of computers. Tap one to see.', part: g => Math.min(1, customers(g).length / 3), at: g => near(g, g.places.filter(p => !p.customer && affords(p) > 0)), needs: 'courier'},
    {say: 'Build a workshop', how: 'A second bench. Keep enough interns on the scrap for both.', part: g => has(g, 'work', false) ? 0.5 + has(g, 'work') * 0.5 : 0, button: 'work', needs: 'intern'},
    {say: `${ERA_USERS} people use your computers`, how: 'Companies count, and so do families: they save their wages and buy in the shop. Keep it stocked.', part: g => Math.min(1, users(g) / ERA_USERS)},
    {say: 'Enter the PC era', how: `Save ${TECHS.era.cost.cash} cash. Then tap the garage and choose it.`, part: g => g.era > 1 ? 1 : g.buildings[0].queue.some(t => t.what === 'era') ? 0.95 : Math.min(0.9, g.stock.cash / TECHS.era.cost.cash! * 0.9), button: 'era', needs: 'garage'},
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
            say(`+${e.n} ${e.res}`, e.x, e.y)
            sound.play(e.res === 'cash' ? 'sale' : 'click', 0.12)
            const el = document.querySelector(`#stock [data-res=${e.res}]`)
            el?.classList.add('bump')
            setTimeout(() => el?.classList.remove('bump'), 250)
        } else if (e.type === 'made') {
            const m = middleOf(e.building)
            say('A new computer', m.x, m.y, 4)
            sound.play('free')
        } else if (e.type === 'sold') {
            const m = middleOf(e.place)
            say(`Sold ${e.n} for ${e.cash}`, m.x, m.y, 5)
            sound.play('sale')
        } else if (e.type === 'user' && e.place.kind === 'house') {
            if (isSeen(game, e.place)) {
                const m = middleOf(e.place)
                say('Our first computer!', m.x, m.y, 4)
                sound.play('crowd', 1)
            }
        } else if (e.type === 'found') {
            say(`An investor! +${e.cash} cash`, e.x, e.y, 4)
            sound.play('won')
        } else if (e.type === 'told') {
            tell(e.text)
        } else if (e.type === 'finished') {
            sound.play('hire')
            const m = middleOf(e.building)
            say(BUILDING_NAMES[e.building.kind][game.era - 1] + ' ready', m.x, m.y, 4)
        } else if (e.type === 'hired') {
            sound.play('hire')
            say('Count me in!', e.unit.x, e.unit.y)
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
    stock.innerHTML = [['parts', 'heap1'], ['pizza', 'boxpizza'], ['cash', 'cash'], ['computers', 'computer']].map(([r, i]) => `<div data-res="${r}">${img(i)}<span><b></b><small></small></span></div>`).join('') + ['people', 'users', 'era'].map(r => `<div data-res="${r}"><span><b></b><small></small></span></div>`).join('')
    const field = (name: string) => stock.querySelector(`[data-res=${name}]`)!
    const showStock = () => {
        const put = (name: string, value: string | number, under: string) => {
            field(name).querySelector('b')!.textContent = String(value)
            field(name).querySelector('small')!.textContent = under
        }
        const n = people(game), most = room(game), making = game.buildings.some(b => b.bench)
        put('parts', game.stock.parts, `Parts (${on(game, 'parts')} on it)`)
        put('pizza', game.stock.pizza, `Pizza (${on(game, 'pizza')} on it)`)
        put('cash', game.stock.cash, 'Cash')
        put('computers', game.computers, making ? 'Making one' : game.computers >= COMPUTER.shelf ? 'Shelf full' : 'Needs parts')
        put('people', `${n} of ${most}`, 'People, desks')
        put('users', users(game), 'Users')
        put('era', game.era === 1 ? 'Lab era' : 'PC era', clock())
        field('people').classList.toggle('short', n >= most)
    }
    const clock = () => `${Math.floor(game.tick / TICKS / 60)}:${String(Math.floor(game.tick / TICKS) % 60).padStart(2, '0')}`

    // ── what is picked, and what it can do ────────────────────────────────────────────────────────────────────────────
    const who = $('who'), cmds = $('cmds')
    const chosen = () => game.units.filter(u => units.has(u.id))
    const thing = () => picked ? game.buildings.find(b => b.id === picked) ?? game.heaps.find(n => n.id === picked) ?? game.places.find(p => p.id === picked) : undefined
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
                if (interns.length) for (const k of MENU) command(k, pictureOf(k, era), BUILDING_NAMES[k][era - 1], BUILDINGS[k].cost, () => startPlacing(k))
            } else if (b) {
                who.append(html(img(pictureOf(b.kind, era))), html(`<div><b>${BUILDING_NAMES[b.kind][era - 1]}</b><span></span><div id="queue"></div></div>`))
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
            } else if (t?.type === 'heap') who.append(html(img('heap1')), html('<div><b>Scrap heap</b><span></span></div>'))
            else if (t?.type === 'place') {
                who.append(html(img(t.kind === 'house' ? 'house' + (t.look + 1) : t.kind)), html(`<div><b>${t.name}</b><span></span></div>`))
                cmds.append(html('<dl></dl>'))
            } else who.append(html('<div><b>Nothing picked</b><span>Tap a person or a building.</span></div>'))
        }
        const line = who.querySelector('span')
        if (line && !placing) {
            if (us.length === 1) line.textContent = doing(us[0])
            else if (us.length) line.textContent = 'Tap what they should work on, or choose what to build.'
            else if (b) line.textContent = b.done ? b.kind === 'oven' && !workersOn(game, b.id) ? 'Nobody bakes. Send an intern.' : b.kind === 'garage' ? `${BUILDING_WHY.garage} ${jobless(game).length} people you know look for a job.` : BUILDING_WHY[b.kind] : `Being built: ${Math.floor(b.built / BUILDINGS[b.kind].work * 100)}%`
            else if (t?.type === 'heap') line.textContent = `Old televisions and radios nobody wants. ${t.left} parts left, free to take.`
            else if (t?.type === 'place') aboutPlace(t, line)
        }
        cmds.querySelectorAll<HTMLElement>('[data-cost]').forEach(c => c.classList.toggle('no', !canPay(game, JSON.parse(c.dataset.cost!)) || c.dataset.id === 'era' && users(game) < ERA_USERS))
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
        const j = u.job, in_ = u.load ? ` Carries ${u.load} ${u.loadOf}.` : ''
        if (j?.type === 'sell') {
            const p = game.places.find(o => o.id === j.target)!
            return j.leg === 'there' ? `Brings ${u.computers > 1 ? u.computers + ' computers' : 'a computer'} to the ${p.name.toLowerCase()}.` : j.leg === 'back' ? `Brings ${u.cash} cash home.` : game.computers ? 'Waits: nobody you know can buy one now.' : 'Waits at the garage for a computer.'
        }
        if (u.kind === 'courier') return j ? 'On the way.' : 'Sells computers, and sees new streets. Tap a company, or the dark.'
        return !j ? 'Waits for something to do.' : j.type === 'gather' ? `Fetches ${u.loadOf}.${in_}` : j.type === 'build' ? 'Builds.' : j.type === 'deliver' ? `Brings ${u.load} ${u.loadOf} home.` : 'On the way.'
    }
    const jobName = (id: number) => PLACES[game.places.find(o => o.id === id)!.kind].name.toLowerCase()
    /** What a house or a company has: everybody here has things of their own */
    const aboutPlace = (p: Place, line: Element) => {
        const rows: [string, string | number][] = [['Cash', p.cash]]
        if (p.kind === 'house') {
            const here = homePeople(game, p), work = here.filter(c => c.work).map(c => jobName(c.work))
            const look = here.length - work.length
            line.textContent = p.computers ? 'They have a computer and love it.' : work.length ? `Saving for a computer: ${Math.min(p.cash, SHOP_PRICE)} of ${SHOP_PRICE}.` : 'No wages come in here, so no computer either.'
            rows.push(['People', here.length], ['Work', work.length ? `at the ${work.join(', ')}` : 'nobody'], ['Look for a job', look], ['Computer', p.computers ? 'yes' : 'no'])
        } else {
            const want = wants(p), can = affords(p)
            line.textContent = !want ? p.kind === 'shop' ? 'Its shelf is full. People buy here when they have saved enough.' : 'Has all the computers it wants.' : can ? `Wants ${want} more ${want > 1 ? 'computers' : 'computer'}. Send the courier.` : `Wants ${want} more, but has to earn the cash first.`
            rows.push([p.kind === 'shop' ? 'Pays you' : 'Pays', `${PLACES[p.kind].price} each`], [p.kind === 'shop' ? 'Computers to sell' : 'Computers', p.computers], ['People who work here', staffOf(game, p).length])
            if (p.kind === 'pizzeria') rows.push(['Pizzas ready', p.pizza])
        }
        const list = cmds.querySelector('dl')
        if (list) list.innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')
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
        if (!canPay(game, BUILDINGS[kind].cost)) return tell(`Not enough cash: ${BUILDINGS[kind].cost.cash} needed`)
        placing = {kind, x: 0, y: 0, touch: touching}
        // the free place nearest to a good one: the scrap for a storage, else the garage
        const heap = kind === 'store' && near(game, game.heaps), good = middleOf(heap || game.buildings[0])
        const {w, h} = BUILDINGS[kind]
        let best = Infinity
        for (let y = 0; y < SIZE - h; y++) for (let x = 0; x < SIZE - w; x++) {
            const d = Math.hypot(x + w / 2 - good.x / 1000, y + h / 2 - good.y / 1000)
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
        const all: Spot[] = [...game.heaps, ...game.buildings, ...game.places].filter(t => isSeen(game, t))
        const under = all.find(t => cx >= t.x - 0.4 && cy >= t.y - 0.4 && cx < t.x + t.w + 0.4 && cy < t.y + t.h + 0.4)
        if (under) return under
        // a house is taller than its ground: its walls and roof count too
        return all.filter(t => t.type !== 'heap').find(t => {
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
        if (t) {
            queue.push({type: 'work', ids, target: t.id})
            const m = middleOf(t)
            view.mark(m.x, m.y, '#ffcf1a')
        } else {
            queue.push({type: 'go', ids, x: g.x, y: g.y})
            view.mark(g.x, g.y, '#ffffff')
        }
    }
    const rally = (p: Point) => {
        const b = game.buildings.find(q => q.id === picked)
        if (b?.kind !== 'garage') return false
        const t = thingAt(p), g = view.ground(p.x, p.y), work = t && (t.type === 'heap' || t.type !== 'building' && t.kind === 'pizzeria' || t.type === 'building' && t.kind === 'oven')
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
            // and on a house, which has nothing to do for them
            if (t?.type === 'building' && t.done && !(t.kind === 'oven' && interns) && !(BUILDINGS[t.kind].drop && chosen().some(o => o.load)) || t?.type === 'place' && t.kind === 'house') return pick([], t.id)
            return send(p)
        }
        if (touch && t?.type === 'heap' && rally(p)) return
        pick([], t ? t.id : 0)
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
        glide = {x: 0, y: 0}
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
            game.seen.forEach((s, i) => d.data.set([...s ? game.road[i] ? [150, 140, 122] : land : [11, 92, 95], 255], i * 4))
            small.putImageData(d, 0, 0)
        }
        pen.imageSmoothingEnabled = false
        pen.drawImage(seenMap, 0, 0, map.width, map.height)
        const dot = (t: Thing, c: string) => {
            pen.fillStyle = c
            pen.fillRect(t.x * k, t.y * k, t.w * k, t.h * k)
        }
        game.heaps.forEach(n => isSeen(game, n) && dot(n, '#6f7a74'))
        const colors = {house: '#b98a62', shop: '#d9793a', pizzeria: '#c4372a', school: '#2d57b0', news: '#2b3236', bank: '#3f7a5a'}
        game.places.forEach(p => isSeen(game, p) && dot(p, colors[p.kind]))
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

    // ── a sign over every company: what it wants, or that it is served ────────────────────────────────────────────────
    const signs = $('signs'), signOf = new Map<number, HTMLElement>()
    const drawSigns = () => {
        for (const p of game.places) {
            if (p.kind === 'house' || !isSeen(game, p)) continue
            let el = signOf.get(p.id)
            if (!el) {
                signs.append(el = html('<div class="sign"></div>'))
                signOf.set(p.id, el)
            }
            const want = wants(p), can = affords(p), text = `${p.name}|${want ? can ? `wants ${want}, pays ${PLACES[p.kind].price}` : `wants ${want}, saves up` : p.kind === 'shop' ? 'stocked' : 'has all it wants'}`
            if (el.dataset.text !== text) {
                el.dataset.text = text
                el.innerHTML = `<b>${text.split('|')[0]}</b>${text.split('|')[1]}`
                el.classList.toggle('buys', can > 0)
            }
            const m = middleOf(p), s = view.page(m.x, m.y, p.kind === 'news' ? 9.4 : p.kind === 'bank' || p.kind === 'school' ? 7.4 : 6.2)
            el.hidden = s.x < -80 || s.x > innerWidth + 80 || s.y < 40 || s.y > innerHeight || view.zoom > 56
            el.style.transform = `translate(${s.x}px, ${s.y}px) translate(-50%, -100%)`
        }
    }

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
    /** What a step is about comes into view, once: the way still to glide, in pixels. A touch ends it */
    let glide = {x: 0, y: 0}, glideFor = -1
    const showWhere = (dt: number) => {
        if (glideFor !== goal && active() && !placing) {
            glideFor = goal
            const t = GOALS[goal]?.at?.(game), p = t && middle(t)
            // clear of the bars, and of the card of the steps
            const to = p && {x: Math.max(Math.min(400, innerWidth / 2), Math.min(innerWidth - 120, p.x)), y: Math.max(230, Math.min(innerHeight - 220, p.y))}
            glide = to ? {x: to.x - p.x, y: to.y - p.y} : {x: 0, y: 0}
        }
        if (Math.abs(glide.x) + Math.abs(glide.y) < 1) return
        const part = Math.min(1, dt * 4), x = glide.x * part, y = glide.y * part
        pan(x, y)
        glide = {x: glide.x - x, y: glide.y - y}
    }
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
        glideFor = -1
        finished = false
        mapSeen = -1
        shown = ''
        document.body.classList.remove('pc')
        stopPlacing()
        view.reset(game)
        view.stepped(game)
        signs.replaceChildren()
        signOf.clear()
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
        const c = html(`<div class="card"><h1>Age of Internet</h1><p>It is 1973, and nobody in this city has a computer. You have a garage, three interns and a courier with a bike.</p><p>Make computers from scrap. Sell them to the shop, the school, the bank. People work there, save their wages, and one day buy one too.</p>
            <div class="wrap"><button type="button" class="go">Start</button></div></div>`)
        ;(c.querySelector('.go') as HTMLElement).onclick = () => {
            sound.unlock()
            play()
        }
        open(c)
    }
    const end = () => {
        const t = game.tick, homes = game.places.filter(p => p.kind === 'house' && p.computers).length, old = best(), record = !old || t < old
        try {
            if (record) localStorage.setItem('aoi-start-best', String(t))
        } catch {/* a page that may not save has no best time */}
        const c = html(`<div class="card"><h2>Welcome to the PC era</h2><p>You got there in ${clock()} with ${game.units.length} people. ${users(game)} people use your computers, ${homes} ${homes === 1 ? 'family' : 'families'} among them.${record ? old ? ' Your best time so far.' : '' : ` Your best is ${Math.floor(old / TICKS / 60)}:${String(Math.floor(old / TICKS) % 60).padStart(2, '0')}.`}</p>
            <p>This is as far as the game goes today. Next come cables between the computers, and a rival who wants the same customers.</p><div class="wrap"><button type="button" class="go">Play again, a new map</button><button type="button" class="soft">Look around</button></div></div>`)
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
        showWhere(dt)
        showHand(now / 1000)
        drawSigns()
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
