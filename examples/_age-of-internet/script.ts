import {_testFinish, _testStart} from 'threepipe'
import {Sound} from './sound.js'
import {
    canPay, inOffice, doorOf, briefly, TIME, AGES, amount, BASES, BETTER, BRIDGES, canPlace, CITY, clock, costOf, count, craftOf, createGame, DATA, DAY, Doer, EACH, FIELD, FIRMS, FLOWS, Game, GameEvent, GARDENS, Good, GOODS, goodsOf, HALL, hallRect, HEAPS, HOMES, hourOf, inStock, isFound, isPlaced, isSeen, isA, isConnected, isOut, isResting, SIGHTS_THERE, LevelId, lifeOf, lineOf, MEADOWS,
    NETS, nextAge, dataComes, nextServer, Npc, NPCS, officesOf, online, onStands, Order, owns, packs, PATHS, Person, phaseAt, PHASES, Placed, planned, Point, priceOf, progress, Rect, ResourceId, RESOURCES, RIVERS, RoleId, ROLES, ROUTE_OF, ROUTES, SEEN, serversOf, sides, SIZES, StageId, STAGES, biggerThan, LIST, rankOf, sizeOf, sizeOfFirm, yearOf, InOffice, PLACES, placesOf, tablesOf, STUFF, StuffId, Stuff, stockOf, takesOf, lacksFor, renewed, SIGHTS, SQUARE, START, step, team, things, thoseWho, TICKS, tieOf, TradeId, usersOf, VIEW, waitsFor, waresOf, WIRES, wishOf, Worker, whyNot, YEARS, grownToday, wantsOf,
} from './sim.js'
import {GameView, Mine, YAW} from './view.js'
import {icon} from './icons.js'
import {isSame, listed as inWords, Look, seenOf, Told, told} from './looks.js'
import {DOING, HOUSES, stateOf} from './report.js'
import {Ai} from './ai.js'
import {codeFrom, fetchGame, newCode, spelled, store} from './cloud.js'
import {COLORS} from './models.js'
import {Menu, readSettings, Result} from './menu.js'
import {Music} from './music.js'
import {play, siteFor, think} from './rival.js'

/**
 * Age of Internet: your people bring metal, wires and chips, make computers from them, and sell them at your stands. With somebody selected you say what they
 * are and where they go; with nobody selected you buy things. Nothing here changes the game: it draws what is, and sends orders.
 */
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
/** What a computer costs */
const PRICE = priceOf('computers')
const cashOf = (p: Person) => amount(p.has, 'money')
/** So many people know of your stands */
const knownBy = (g: Game) => g.npcs.filter(n => tieOf(g, n).knows).length
/** How it goes, in a sentence */
function status(g: Game): string {
    const at = thoseWho(g, 'pays', 'thinks', 'looks')[0]
    if (!g.stands.length) return `${g.workers.length ? 'Your people make' : 'You make'} computers from metal, wires and chips. To sell them you need a stand, near other people.`
    if (at) return at.doing === 'pays' ? `${at.name} buys one.` : at.doing === 'thinks' ? `${at.name} would like one, but has too little cash now.` : `${at.name} looks at what you sell.`
    if (g.npcs.every(n => !wishOf(g, n))) return nextAge(g) ? `Everybody has what you sell. It is time for the ${nextAge(g)!.name}.` : 'Everybody has a desktop now. Connect their homes.'
    return `${knownBy(g)} of ${g.npcs.length} people know your ${g.stands.length > 1 ? 'stands' : 'stand'}. Who walks past sees it, and your people tell everybody they meet.`
}

/** What somebody says when you tap them at home, in the yard, and once the computer is theirs */
interface Talk {home: string, first: string, wants: string, has: string}
/** The same about something else that they want from you: everybody says that */
const MORE: Partial<Record<ResourceId, Omit<Talk, 'home'>>> = {
    desktop: {first: 'Oh, it has colours! And what is that little thing with a tail?', wants: 'I point at it, and it does it? Take my old one away, I want this!', has: 'I just point and click. The old one is on the scrap heap now.'},
}
const TALK: Record<TradeId, Talk> = {
    writer: {
        home: 'I write books, and people buy them. But after one wrong letter I have to type the whole page again.',
        first: 'A typewriter with a window? What is that?',
        wants: `I just fix the letter? Then I want it! Here is ${PRICE}.`,
        has: 'I fix a letter, and the rest of the page stays. Now I finish a book in less than half the time!',
    },
    grower: {
        home: 'I sell apples. I write down who still has to pay on bits of paper, and then I lose them.',
        first: 'Could this keep a list for me?',
        wants: `A list that I cannot lose! I take it. Here is ${PRICE}.`,
        has: 'Everybody who buys apples is on my list now. No more looking for paper, more time to pick!',
    },
    puzzler: {
        home: 'I make chess puzzles and sell them. But nobody here plays, so I have to try them out against myself.',
        first: 'What does it do? Does it play chess?',
        wants: `Somebody to play with, and more puzzles too! Here is ${PRICE}.`,
        has: 'It tries out my puzzles with me. I make two in the time of one, and it still beats me!',
    },
    mapper: {
        home: 'I draw maps of the stars and sell them. But the sums for one star take me all day.',
        first: 'A TV with buttons? What is it good for?',
        wants: `One star in a minute, not in a day! I take it. Here is ${PRICE}.`,
        has: 'It does the sums, I draw. I make two maps in the time of one!',
    },
    cinema: {
        home: 'I show films. The tickets are paper, and sometimes two people have the same seat.',
        first: 'Another screen? What does this one show?',
        wants: `Then nobody sits on somebody else any more! Here is ${PRICE}.`,
        has: 'It knows who sits where. Now I have time to look for good films!',
    },
    cafe: {
        home: 'I bake cake for everybody who comes by. But I am so slow with numbers!',
        first: 'Is that an oven?',
        wants: `No more sums on a napkin! Here is ${PRICE}.`,
        has: 'It does the sums, and I bake. The cake was never so fresh!',
    },
    firm: {
        home: '',
        first: 'Would that do for a whole company?',
        wants: `We take one! And then some more. Here is ${PRICE}.`,
        has: 'We want one on every desk!',
    },
    none: {
        home: 'I have no work. Maybe somebody needs me one day.',
        first: 'Could I learn something with that?',
        wants: `Then I will learn it! Here is ${PRICE}.`,
        has: 'I learn something new on it each day. Maybe somebody needs that.',
    },
}
const talkOf = (n: Npc): Talk => ({...TALK[NPCS[n.id].trade], ...NPCS[n.id].firm !== undefined && {home: FIRMS[NPCS[n.id].firm!][owns(n, 'computers') ? 'then' : 'says']}})
const doesOf = (n: Npc) => FLOWS[craftOf(n)!]
/** In the middle of a sentence */
const small = (text: string) => text[0].toLowerCase() + text.slice(1)
/** 14.5 as 14:30 */
const hours = (hour: number) => `${Math.floor(hour) % 24}:${String(Math.floor(hour % 1 * 60)).padStart(2, '0')}`
/** The garden, cinema or café around a point */
const placeOf = (p: Point) => GARDENS.find(o => p.x > o.x && p.x < o.x + o.w && p.y > o.y && p.y < o.y + o.h)
/** What somebody is out for */
function outing(n: Npc, g: Game): string {
    const o = n.goal, there = !n.path.length
    if (!o) return isOut(lifeOf(n), hourOf(g)) ? 'Thinks about where to go' : 'Goes home'
    if (o.what === 'garden') {
        const {what} = placeOf(o)!
        return there ? {cinema: 'Watches a film', cafe: 'Eats cake at the café', pond: 'Sits by the pond', flowers: 'Sits by the flowers'}[what] : {cinema: 'Looks for a seat in the cinema', cafe: 'Looks for a table at the café', pond: 'Goes to a garden', flowers: 'Goes to a garden'}[what]
    }
    if (o.what === 'visit') return `${there ? 'Talks to' : 'Goes to see'} ${NPCS[o.who!].name}`
    if (o.what === 'seek') return 'Looks for work'
    if (o.what === 'sight') return there ? 'Has a look around' : 'Goes for a walk'
    return o.what === 'stand' ? there ? 'Finds your stand closed' : 'Goes to your stand, to look once more' : 'Strolls around, just like that'
}
/** What somebody does now, how they are, and the plan of their day */
function day(n: Npc, g: Game): string {
    const life = lifeOf(n), hour = hourOf(g), work = craftOf(n) ? doesOf(n) : undefined
    const now = n.doing === 'sleeps' ? 'Sleeps' : n.doing === 'bed' ? 'Goes to bed' : n.doing === 'eats' ? planned(life, hour) >= life.dinner ? 'Eats dinner' : 'Eats breakfast'
        : n.doing === 'home' ? isResting(life, hour) ? 'Rests after dinner' : n.tired ? 'Is tired, and rests' : !work ? 'Has no work' : packs(n, waresOf(n)) >= work.most! ? 'Has enough to sell, and waits for buyers' : `${work.does}: ${Math.floor(progress(n.work) * 100)}%`
            : n.doing === 'strolls' ? outing(n, g) : n.doing === 'shops' || n.doing === 'buys' ? `Buys ${RESOURCES[waresOf(g.npcs[n.to])].one} from ${NPCS[n.to].name}`
                : n.doing === 'back' || n.doing === 'brings' ? 'Goes home' : n.doing === 'works' ? 'Works for you' : 'At your stand'
    return now
}
/** `neighbourHas`: who they visit owns a computer */
function talk(g: Game, n: Npc, asked: boolean, neighbourHas = false): string {
    const wish = wishOf(g, n), thing = wish && things(wish.what)[0], price = wish ? priceOf(wish.what) : 0, more = MORE, last = things('desktops').findLast(k => owns(n, k) && k in MORE)
    const t = {...talkOf(n), ...last && more[last], ...thing && AT_STAND.includes(n.doing) && more[thing]}, own = owns(n, 'computers'), cash = cashOf(n)
    if (n.doing === 'pays') return t.wants
    if (n.doing === 'looks') return t.first
    if (n.doing === 'thinks') return `I would like it! But I have only ${cash}, and it costs ${price}. I come back when I have more.`
    if (!asked) return ''
    if (n.doing === 'sleeps' || n.doing === 'bed') return 'Zzz…'
    if (n.doing === 'eats') return 'Mmm, apples.'
    if (n.doing === 'strolls' && n.goal?.what === 'garden') {
        const {what} = placeOf(n.goal)!
        return what === 'cinema' ? n.path.length ? 'The film begins!' : 'Shh! This is the best part.' : what === 'cafe' ? n.path.length ? 'Cake!' : 'Mmm, cake.' : n.path.length ? 'I want to sit in the garden for a while.' : 'It is lovely here.'
    }
    if (n.doing === 'strolls' && n.goal?.who !== undefined && !n.path.length && !own && neighbourHas) return `${NPCS[n.goal.who].name} shows me the new computer. I want to see that stand!`
    if (n.doing === 'strolls' && n.goal?.who !== undefined) return `${n.path.length ? 'I want to see how' : 'We talk about this and that,'} ${NPCS[n.goal.who].name} ${n.path.length ? 'is doing' : 'and I'}.`
    if (n.doing === 'strolls' && n.goal?.what === 'seek') return 'I am looking for work. Do you need somebody?'
    if (n.doing === 'strolls' && n.goal?.what === 'stand' && !n.path.length) return 'Closed? Then I come back another day.'
    if (n.doing === 'strolls') return own ? 'I am just out for a walk.' : n.ties[0].knows ? 'Out for a walk. I keep thinking about that computer of yours.' : 'My work is done for now. I am just out for a walk.'
    if (n.doing === 'shops' || n.doing === 'buys') return isA(waresOf({...n, id: n.to}), 'food') ? 'I am running out of food.' : isA(waresOf({...n, id: n.to}), 'treats') ? 'Today I want to have some fun.' : `I have some cash to spare, and I like what ${NPCS[n.to].name} makes.`
    if (n.doing === 'back') return n.holds ? `I bought ${RESOURCES[n.holds.what].one}.` : 'That was a nice walk. Now I have work to do.'
    return n.doing === 'home' ? own ? t.has : t.home + (thing && n.ties[0].knows && cash < price ? ` I have saved ${cash} of ${price} for ${RESOURCES[thing].one}.` : '') : ''
}

/** Is before your stand, and has to do with you */
const AT_STAND: Npc['doing'][] = ['looks', 'thinks', 'pays']

async function init() {
    const view = new GameView($<HTMLCanvasElement>('mcanvas')), sound = new Sound(), music = new Music(), canvas = view.viewer.canvas
    let game = createGame(), queue: Order[] = [], speed = 1, note = '', noteUntil = 0
    /** The place for the stand while you choose it */
    let placing: Point | undefined
    /** At the start two companies play by themselves behind the menu: there everything can be seen */
    let showing = false
    /** What you choose a place for, and whether it can be there, as far as one can see */
    let placed: Placed = 'stand'
    const fits = (p: Point) => isSeen(game, p) && canPlace(game, p.x, p.y, placed)
    const place = (at?: Point) => {
        placing = at
        view.ghost(at, !!at && fits(at), placed)
    }
    const names = (i: number) => game.names[i]
    /** Somebody else who plays along, through a link */
    let ai = undefined as Ai | undefined
    const say = (text: string) => {
        ai?.hears(text)
        note = text
        noteUntil = performance.now() + 5000
    }

    /** With what somebody plays: words and hints fit that. A trackpad shows itself by how it scrolls */
    let plays: 'touch' | 'mouse' | 'pad' = matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse', moved = false
    const isTouch = () => plays === 'touch'
    /** The same sentence for a finger and for a mouse */
    const fit = (text: string) => isTouch() ? text : text.replace(/\bTap\b/g, 'Click').replace(/\btap\b/g, 'click')

    // ── the camera is yours: nothing moves it but you ────────────────────────────────────────────────────────────────
    const tall = () => canvas.clientWidth / Math.max(1, canvas.clientHeight) < 1
    /** So far you have seen no more than your own land */
    let landed = 0
    const seenNow = () => game.seen.reduce((n, o) => n + (o ? 1 : 0), 0)
    /** Your garage and the office */
    const home = () => Object.assign(view, !game.offices[0].level ? tall() ? {x: 28, y: 25, zoom: 52} : {x: 30.5, y: 23.5, zoom: Math.max(29, 38 * canvas.clientHeight / canvas.clientWidth)} : tall() ? {x: 41, y: 26, zoom: 58} : {x: 37.5, y: 26.5, zoom: Math.max(34, 44 * canvas.clientHeight / canvas.clientWidth)})
    const lookAt = (p: Point) => Object.assign(view, {x: p.x / 1000, y: p.y / 1000 + view.zoom * 0.08})
    /** By so many points of the page */
    const pan = (dx: number, dy: number) => {
        const a = view.ground(0, 0), b = view.ground(dx, dy)
        view.x -= (b.x - a.x) / 1000
        view.y -= (b.y - a.y) / 1000
        moved = true
    }
    /** Nearer or further, and what is under the pointer stays there */
    const zoomBy = (k: number, at?: Point) => {
        const p = at && view.ground(at.x, at.y)
        view.zoom = Math.max(9, Math.min(230, view.zoom * k))
        if (!at || !p) return
        view.aim()
        const q = view.ground(at.x, at.y)
        view.x += (p.x - q.x) / 1000
        view.y += (p.y - q.y) / 1000
    }
    const held = new Set<string>(), ARROWS: Record<string, [number, number]> = {ArrowLeft: [1, 0], a: [1, 0], ArrowRight: [-1, 0], d: [-1, 0], ArrowUp: [0, 1], w: [0, 1], ArrowDown: [0, -1], s: [0, -1]}
    const glide = (dt: number) => held.forEach(k => pan(ARROWS[k][0] * dt * 900, ARROWS[k][1] * dt * 900))

    // ── who you give orders to ───────────────────────────────────────────────────────────────────────────────────────
    const doer = (k: Mine): Doer | undefined => k === 'you' ? game.you : game.workers.find(w => w.id === k)
    const nameOf = (k: Mine) => k === 'you' ? 'You' : game.workers.find(w => w.id === k)?.name ?? NPCS[k].name
    const chosen = () => [...view.selected]
    /** You, and nobody else */
    const isNobody = () => !view.selected.size
    /** What you look at, while nobody of yours is selected: anything on the field, or nothing */
    let looks: Look | undefined
    /** The next tap says where those who are selected shall go */
    let sending = false
    const select = (all: Mine[]) => {
        view.selected = new Set(all)
        looks = undefined
        sending = false
        noteUntil = 0
    }
    /** Your first office is the headquarters: there you buy, for everybody */
    const HQ: Look = {what: 'office', at: 0, side: 0}, isHQ = () => isSame(looks, HQ)
    const lookInto = (it?: Look) => {
        select([])
        looks = it
    }
    /** One of your stands or offices, or your server hall: there you can do something */
    const yours = () => looks && !looks.side && (looks.what === 'stand' || looks.what === 'office' || looks.what === 'hall') ? looks as Look & {what: Placed} : undefined
    /** What is under this point of the page */
    const lookAtPoint = (p: Point): Look | undefined => {
        const who = view.onOther(game, p.x, p.y)
        if (who) return who
        const it = view.first(seenOf(game), p.x, p.y)
        return it && {what: it.what, at: it.at, side: it.side}
    }
    const toggle = (k: Mine) => select(view.selected.has(k) ? chosen().filter(o => o !== k) : [...chosen(), k])
    /** Everybody who is selected is this from now on, and works at this place first */
    const give = (role: RoleId, at?: number) => {
        // a stand has one seller: the others find another one
        chosen().forEach((k, i) => queue.push({type: 'role', role, at: role === 'seller' && i ? undefined : at, ...k === 'you' ? {} : {who: k}}))
        sound.play('order')
    }
    /** The work at this point of the page: for which role, at which place, and in words. A home is work only for cable layers */
    const workAt = (p: Point): {role: RoleId, at?: number, says: string} | undefined => {
        const stand = view.onStand(game.stands, p.x, p.y), heap = stand < 0 ? view.onHeap(p.x, p.y) : -1
        if (stand >= 0) return {role: 'seller', at: stand, says: 'Sell at this stand'}
        if (heap >= 0) return {role: 'collector', at: heap, says: `Bring ${HEAPS[heap].what ?? 'what is needed'} from this heap`}
        const hall = view.onHall(p.x, p.y)
        if (hall >= 0) return {role: 'builder', at: hall, says: 'Make servers for this hall'}
        // who builds already builds in every office
        if (view.onOffice(p.x, p.y) >= 0 && chosen().some(k => !doer(k)?.role)) return {role: 'builder', says: 'Make computers in the office'}
        const home_ = chosen().every(k => doer(k)?.role === 'layer') ? view.onHome(p.x, p.y) : -1, at = home_ < 0 ? -1 : ROUTE_OF[home_]
        return at < 0 ? undefined : {role: 'layer', at, says: 'Connect this home first'}
    }
    /** Why there is nothing to do at that home */
    const whyNoCable = (route: number) => isConnected(game, route) ? 'Your cable is there already.' : lineOf(game, route) > 0 && !owns(game.you, 'fastCable') ? `${names(1)} has connected this home. With faster cable you can win them over.` : ''
    /** They can do that: it is their role, or they have none yet. A role that somebody has changes only when its picture is pressed */
    const isTheirs = (role: RoleId) => chosen().every(k => (doer(k)?.role ?? role) === role)
    const send = (p: Point) => {
        sending = false
        const to = view.ground(p.x, p.y), one = chosen().length === 1 ? doer(chosen()[0]) : undefined
        // side by side, not all on one spot
        chosen().forEach((k, i) => queue.push({type: 'go', x: to.x + (i % 3 - (i ? 1 : 0)) * 1100, y: to.y + (i / 3 | 0) * 1100, ...k === 'you' ? {} : {who: k}}))
        if (one?.role) say(`${nameOf(chosen()[0])}: on the way. After that the work as a ${ROLES[one.role].name.toLowerCase()} goes on.`)
        view.mark(to)
        sound.play('order')
    }
    /** An order for those who are selected, at a point of the page: where they work, or go there */
    const command = (on: Point) => {
        const p = through(on), here = isNobody() ? undefined : workAt(p), work = here && isTheirs(here.role) ? here : undefined
        noteUntil = 0
        if (work) {
            const {role, at, says} = work, why = role === 'layer' ? whyNoCable(at!) : ''
            if (why) return say(why)
            give(role, at)
            say(`${chosen().length > 1 ? `${chosen().length} of you` : nameOf(chosen()[0])}: ${says}.`)
            view.mark(view.ground(p.x, p.y))
            return
        }
        if (isNobody()) return say(fit('Nobody is selected. Tap somebody first, then say where they shall go.'))
        send(p)
    }
    let last = {at: 0, who: undefined as Mine | undefined}
    /** What the labels on the page stand for: where on the page that is */
    const labels = new Map<HTMLElement, () => Point>()
    /** A tap on a label means the thing under it */
    const through = (p: Point): Point => {
        for (const [el, at] of labels) {
            if (el.hidden) continue
            const r = el.getBoundingClientRect()
            if (p.x >= r.left - 4 && p.x <= r.right + 4 && p.y >= r.top - 4 && p.y <= r.bottom + 4) return at()
        }
        return p
    }
    const tap = (on: Point, more = false) => {
        // while one chooses a place it is the ground that counts
        const p = placing || sending ? on : through(on)
        if (placing) {
            place(view.ground(p.x, p.y))
            sound.play('click')
            return
        }
        if (sending) return send(p)
        const mine = view.onMine(game, p.x, p.y)
        if (mine === undefined) {
            // somebody with the role for it works there. Else a tap selects what is there, and on empty ground nothing
            const work = isNobody() ? undefined : workAt(p)
            if (work && isTheirs(work.role)) return command(p)
            const it = lookAtPoint(p)
            lookInto(isTouch() && isSame(it, looks) ? undefined : it)
            if (it) sound.play('select')
            return
        }
        sound.play('select')
        const now = performance.now(), twice = mine !== 'you' && last.who === mine && now - last.at < 400
        last = {at: now, who: mine}
        // the same one again with a finger: nobody
        const same = isTouch() && view.selected.size === 1 && view.selected.has(mine)
        if (twice) select(game.workers.filter(w => !w.away).map(w => w.id))
        else if (more) toggle(mine)
        else select(same ? [] : [mine])
    }

    // ── fingers and mouse. A finger moves the field, and a long press and then a drag selects. With a mouse a drag selects, and the right button moves the field or gives an order
    interface Press extends Point {fromX: number, fromY: number, moved: boolean, slack: number, boxes: boolean, button: number, timer?: number}
    const presses = new Map<number, Press>(), frame = $('box')
    let pinch = 0, space = false
    /** Where the mouse is, while no button is down */
    let over: Point | undefined
    canvas.addEventListener('pointerleave', () => over = undefined)
    const showBox = (p?: Press) => {
        frame.hidden = !p
        if (p) Object.assign(frame.style, {left: Math.min(p.x, p.fromX) + 'px', top: Math.min(p.y, p.fromY) + 'px', width: Math.abs(p.x - p.fromX) + 'px', height: Math.abs(p.y - p.fromY) + 'px'})
    }
    canvas.addEventListener('contextmenu', e => e.preventDefault())
    canvas.addEventListener('pointerdown', e => {
        sound.unlock()
        if (e.pointerType !== 'mouse') plays = 'touch'
        else if (isTouch()) plays = 'mouse'
        // from here on the keys are for the field again
        ;(document.activeElement as HTMLElement | null)?.blur?.()
        // the cursor of an AI is no real pointer
        if (e.isTrusted) canvas.setPointerCapture(e.pointerId)
        // on a Mac a click with ctrl is the right button. With the space bar held a drag moves the field
        const mouse = e.pointerType === 'mouse', button = mouse && e.ctrlKey ? 2 : e.button, p: Press = {x: e.clientX, y: e.clientY, fromX: e.clientX, fromY: e.clientY, moved: false, slack: mouse ? 6 : 12, boxes: mouse && !button && !space, button}
        if (!mouse) p.timer = window.setTimeout(() => {
            if (p.moved || presses.size > 1) return
            p.boxes = true
            navigator.vibrate?.(15)
            showBox(p)
        }, 380)
        presses.set(e.pointerId, p)
        pinch = 0
        if (presses.size > 1) for (const o of presses.values()) {
            o.moved = true
            o.boxes = false
            showBox()
        }
    })
    canvas.addEventListener('pointermove', e => {
        const p = presses.get(e.pointerId)
        over = e.pointerType === 'mouse' && !p ? {x: e.clientX, y: e.clientY} : undefined
        if (!p) return
        const dx = e.clientX - p.x, dy = e.clientY - p.y
        p.x = e.clientX
        p.y = e.clientY
        p.moved ||= Math.hypot(p.x - p.fromX, p.y - p.fromY) > p.slack
        if (!p.moved) return
        if (p.boxes) return showBox(p)
        pan(dx / presses.size, dy / presses.size)
        if (presses.size < 2) return
        const [a, b] = [...presses.values()], d = Math.hypot(a.x - b.x, a.y - b.y)
        if (pinch) view.zoom *= pinch / d
        pinch = d
    })
    const release = (e: PointerEvent, cancelled: boolean) => {
        const p = presses.get(e.pointerId)
        clearTimeout(p?.timer)
        presses.delete(e.pointerId)
        pinch = 0
        showBox()
        if (!p || cancelled) return
        if (p.moved && p.boxes) {
            const all = view.within(game, p, {x: p.fromX, y: p.fromY})
            // like everywhere: those who work for you, and you only if there is nobody else
            select(all.length > 1 ? all.filter(k => k !== 'you') : all)
            if (all.length) sound.play('select')
        } else if (!p.moved) {
            if (p.button === 2 && !placing) command(p)
            else tap(p, e.shiftKey || p.boxes && e.pointerType !== 'mouse')
        }
    }
    canvas.addEventListener('pointerup', e => release(e, false))
    canvas.addEventListener('pointercancel', e => release(e, true))
    // two fingers on a trackpad move the field, and a pinch zooms. The wheel of a mouse zooms: it turns in steps of 120
    let padUntil = 0
    addEventListener('wheel', e => {
        if ((e.target as HTMLElement).closest?.('#help, #team, #skills')) return
        e.preventDefault()
        const now = performance.now(), {wheelDeltaY = 0} = e as WheelEvent & {wheelDeltaY?: number}, steps = e.deltaMode !== 0 || !e.deltaX && Math.abs(wheelDeltaY) >= 120 && wheelDeltaY % 120 === 0
        if (e.ctrlKey || e.metaKey) return zoomBy(Math.exp(Math.max(-40, Math.min(40, e.deltaY)) * 0.012), {x: e.clientX, y: e.clientY})
        if (steps && now > padUntil) return zoomBy(Math.exp(Math.sign(e.deltaY) * 0.14), {x: e.clientX, y: e.clientY})
        padUntil = now + 400
        plays = 'pad'
        pan(-e.deltaX, -e.deltaY)
    }, {passive: false})
    // Safari tells of a pinch in its own way
    let before_ = 1
    const pinches = (ev: Event) => {
        const e = ev as MouseEvent & {scale: number}
        e.preventDefault()
        if (isTouch()) return
        if (ev.type === 'gesturechange') zoomBy(before_ / e.scale, {x: e.clientX, y: e.clientY})
        before_ = ev.type === 'gesturechange' ? e.scale : 1
    }
    for (const name of ['gesturestart', 'gesturechange', 'gestureend']) addEventListener(name, pinches, {passive: false})
    /** The next one who has no role */
    const nextIdle = () => {
        const idle = game.workers.filter(w => !w.role && !w.away), w = idle[(idle.findIndex(o => view.selected.has(o.id)) + 1) % Math.max(1, idle.length)]
        if (!w) return say('Everybody has a role.')
        select([w.id])
        lookAt(w)
    }
    addEventListener('keydown', e => {
        if (menu.screen || e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement).closest?.('input')) return
        const k = e.key.length === 1 ? e.key.toLowerCase() : e.key
        if (k in ARROWS) held.add(k)
        else if (k === ' ') {
            if ((e.target as HTMLElement).closest?.('button')) return
            e.preventDefault()
            space = true
        } else if (k === 'Escape') placing ? place() : isNobody() && !looks ? openMenu() : select([])
        else if (k === 'p') pause(!paused)
        else if (k === '+' || k === '=') zoomBy(0.85)
        else if (k === '-') zoomBy(1 / 0.85)
        else if (k === 'h') {
            // the same key as for the town center
            lookInto(HQ)
            home()
        } else if (k === 'c') colours()
        else if (k === '.') nextIdle()
    })
    addEventListener('keyup', e => {
        if (e.key === ' ') space = false
        held.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key)
    })
    addEventListener('blur', () => {
        held.clear()
        space = false
    })

    // ── the page over the picture ────────────────────────────────────────────────────────────────────────────────────
    const line = $('line'), bar = $('bar'), buyHere = $('buyHere')
    const newTag = () => $('tags').appendChild(Object.assign(document.createElement('div'), {className: 'tag'}))
    const tags = HOMES.map(newTag), crewTags: HTMLElement[] = [], heapTags = HEAPS.map(newTag), pinTags: HTMLElement[] = []
    /** From further away than this (m) names would only be in the way */
    const NEAR = 62
    const write = (el: Element, html: string) => {
        if (el.getAttribute('data-says') === html) return
        el.setAttribute('data-says', html)
        el.innerHTML = html
    }
    /** The same for a list of buttons that stay: a click is not lost when one of them changes in that moment */
    const writeButtons = (el: Element, html: string) => {
        if (el.getAttribute('data-says') === html) return
        el.setAttribute('data-says', html)
        const next = Object.assign(document.createElement('template'), {innerHTML: html}).content, all = (o: ParentNode) => [...o.querySelectorAll<HTMLElement>('button')], planOf = (o: ParentNode) => [...o.querySelectorAll<HTMLElement>('h4, button')].map(k => k.dataset.id ?? k.textContent).join()
        const now = all(el)
        if (planOf(next) !== planOf(el)) return void el.replaceChildren(next)
        all(next).forEach((o, k) => {
            const b = now[k]
            for (const {name, value} of o.attributes) if (b.getAttribute(name) !== value) b.setAttribute(name, value)
            if (b.innerHTML !== o.innerHTML) b.innerHTML = o.innerHTML
        })
    }
    /** Buttons that belong together, under a name that says what they are for */
    const group = (name: string, buttons: string[]) => buttons.length ? `<div class="group"><h4>${name}</h4><div>${buttons.join('')}</div></div>` : ''
    const button = (id: string, look: string, html: string) => `<button type="button" data-id="${id}" class="${look}">${html}</button>`
    const idOf = (e: Event) => (e.target as HTMLElement).closest('button')?.dataset.id

    // ── whose is what: the same colours on the small map, and on the field when you want to see it ────────────────────
    const STATES = {
        online: {color: COLORS[0][0], says: 'Yours, and online with you'},
        cable: {color: '#8fd6cf', says: 'Your cable is there, but nobody has a desktop'},
        owns: {color: '#f4c430', says: 'Have a computer, but no cable'},
        none: {color: '#8d8272', says: 'Have no computer now'},
        theirs: {color: COLORS[1][0], says: ''},
    }
    const legend = $('legend'), coloursEl = $('colours')
    let coloured = false
    const colours = (on = !view.colours) => {
        sound.play('select')
        coloured ||= on
        view.colours = on ? people => NPCS[people[0]].building === 'quarters' ? COLORS[NPCS[people[0]].house.side!][0] : STATES[stateOf(game, people)].color : undefined
        legend.hidden = !on
        coloursEl.setAttribute('aria-pressed', String(on))
        list.hidden = true
    }
    coloursEl.onclick = () => colours()
    legend.onclick = () => colours(false)
    const showLegend = () => {
        if (legend.hidden) return
        const found = HOUSES.filter(o => isFound(game, o.house)), states = found.map(o => stateOf(game, o.people)), rival = known()[1]
        write(legend, Object.entries(STATES).filter(([k]) => k === 'theirs' ? rival : k !== 'cable' || game.age > 1).map(([k, {color, says}]) => `<div><i style="background:${color}"></i><b>${states.filter(o => o === k).length}</b>${k === 'theirs' ? `${safe(names(1))}, and online with them` : k === 'online' && game.age < 2 ? 'Yours' : k === 'owns' && game.age < 2 ? 'Have a computer' : says}</div>`).join('') + `<p>So many buildings of the ${found.length} that you have found.</p>`)
    }

    // ── at the top: what you have. One thing becomes the next ────────────────────────────────────────────────────────
    const showHave = () => {
        const one = (k: ResourceId, name: string, n: number) => `<div class="${k}">${icon(k)}<b>${n}</b><small>${name}</small></div>`
        write($('have'), STUFF.map(k => one(k, RESOURCES[k].name, stockOf(game, k))).join('') + '<i>→</i>' + one(game.age ? 'desktop' : 'computer', game.age ? 'Desktops' : 'Computers', inStock(game) + onStands(game)) + '<i>→</i>' + one('cash', 'Cash', cashOf(game.you)) + (game.age > 2 ? `<div class="data">${icon('data')}<b>${game.data}</b><small>Data</small></div>` : ''))
    }
    // ── on the left: you and those who work for you ──────────────────────────────────────────────────────────────────
    const crew = $('team')
    crew.onclick = e => {
        const id = idOf(e), k: Mine = id === 'you' ? 'you' : Number(id)
        if (!id) return
        sound.play('select')
        if (id === 'hq') {
            // there already: look at it
            if (isHQ()) home()
            return lookInto(HQ)
        }
        if (id === 'all') return select(game.workers.map(w => w.id))
        if (id.startsWith('role ')) {
            const all = game.workers.filter(w => (w.role ?? 'none') === id.slice(5)).map(w => w.id)
            // already selected: nobody
            return select(all.length === view.selected.size && all.every(o => view.selected.has(o)) ? [] : all)
        }
        // already selected: look at them
        if (view.selected.has(k) && view.selected.size === 1) lookAt(doer(k)!)
        if ((e as MouseEvent).shiftKey) toggle(k)
        else select([k])
    }
    /** Since when each of them has a role and nothing to do, and when that was last said */
    const idleSince = new Map<Doer, number>()
    let saidIdle = -1e9
    const isIdle = (u: Doer) => performance.now() - (idleSince.get(u) ?? Infinity) > 2500
    const watchIdle = () => {
        for (const u of team(game)) {
            if (u.away || u.job && u.job !== 'stuck' || u.path.length || !u.role || menu.screen || phaseAt(hourOf(game))) idleSince.delete(u)
            else if (!idleSince.has(u)) idleSince.set(u, performance.now())
        }
        const u = team(game).find(isIdle)
        // not over what you are looking at
        if (!u || looks || !isNobody() || performance.now() - saidIdle < 40000) return
        saidIdle = performance.now()
        say(`${nameOf(u === game.you ? 'you' : (u as Worker).id)}: ${waitsFor(game, u)}`)
    }
    /** So many workers have a line of their own in the list */
    const EACH_NAME = 7
    const showTeam = () => {
        watchIdle()
        if (chosen().some(k => !doer(k))) select(chosen().filter(k => doer(k)))
        const all = game.workers, on = (k: Mine) => view.selected.has(k) ? 'on' : ''
        const one = (k: Mine, u: Doer) => button(String(k), `${on(k)} ${u !== game.you && !u.role || isIdle(u) ? 'free' : ''} ${u.away ? 'gone' : ''}`, `${icon('worker')}<span>${nameOf(k)}</span>${u.role ? icon(u.role) : k === 'you' ? '' : '<em>?</em>'}${isIdle(u) ? '<em>!</em>' : ''}`)
        // many of them are one line for each role
        const those_ = (role: RoleId | 'none') => {
            const those = all.filter(w => (w.role ?? 'none') === role), idle = those.filter(isIdle).length
            return those.length ? button('role ' + role, `${those.every(w => view.selected.has(w.id)) ? 'on' : ''} ${idle || role === 'none' ? 'free' : ''}`, `${role === 'none' ? icon('worker') : icon(role)}<span>${role === 'none' ? 'No role' : ROLES[role].name + (those.length > 1 ? 's' : '')}</span><b>${those.length}</b>${idle ? `<em>${idle}!</em>` : ''}`) : ''
        }
        const list = all.length > EACH_NAME ? [...Object.keys(ROLES) as RoleId[], 'none' as const].map(those_) : all.map(w => one(w.id, w))
        writeButtons(crew, button('hq', isHQ() ? 'on' : '', `${icon('office')}<span>Headquarters</span>`) + one('you', game.you) + list.join('') + (all.length > 1 ? button('all', '', `<span>All ${all.length} workers</span>`) : ''))
    }
    // ── at the bottom left: what belongs to that which is selected. People have a role, and in the headquarters you buy ───────────────────────────
    const panel = $('skills')
    const signOf = (what: Good) => what === 'worker' ? 'hire' : what
    const wordsOf = (what: Good): {name: string, says: string} => what === 'age' ? {name: nextAge(game)?.name ?? '', says: nextAge(game)?.news ?? ''} : what in GOODS ? GOODS[what as keyof typeof GOODS] : {name: RESOURCES[what as ResourceId].name, says: RESOURCES[what as ResourceId].says ?? ''}
    /** What a button says about the costs: cash, and what else it takes. While it is set aside how much of it is there */
    const costs = (what: Good, at?: number) => {
        const saving = isSaving(what, at)
        return `<b class="${cashOf(game.you) < costOf(game, what, at) ? 'lacks' : ''}">${costOf(game, what, at)}</b>` + Object.entries(takesOf(game, what, at)).map(([k, n]) => `<small>${icon(k as StuffId)}${saving ? `${Math.min(n, stockOf(game, k as StuffId))}/${n}` : n}</small>`).join('')
    }
    /** On a gray button: in two or three words why */
    const short = (what: Good, at?: number) => {
        // too little cash: then the price is red, and that is enough
        const why = isSaving(what, at) || cashOf(game.you) < costOf(game, what, at) && (at !== undefined || goodsOf(game).includes(what)) ? '' : briefly(game, what, at)
        return why && `<em>${why}</em>`
    }
    const isSaving = (what: Good, at?: number) => game.saving?.what === what && game.saving.at === at
    const listOf = (o: Stuff) => Object.entries(o).map(([k, n]) => `${n} ${k}`).join(' and ')
    const lookOfGood = (what: Good, at?: number) => `good ${isSaving(what, at) ? 'saves' : whyNot(game, what, at) ? 'off' : ''}`
    /** Again on what is set aside: they use it up again */
    const drops = (what: Good, at?: number) => {
        if (!isSaving(what, at)) return false
        queue.push({type: 'drop'})
        say('Your people use everything again.')
        return true
    }
    /** What would help, for a moment: see `showHere` */
    let helps: {ids: string[], until: number} | undefined
    /** It is not possible: the button shakes, one reads why, and what would help is pointed at */
    const refuses = (id: string, why: string, ids: string[] = []) => {
        const el = panel.querySelector(`[data-id="${id}"]`)
        el?.classList.remove('no')
        requestAnimationFrame(() => el?.classList.add('no'))
        if (ids.length) helps = {ids, until: performance.now() + 7000}
        say(why)
    }
    const buy = (what: Good) => {
        if (drops(what)) return
        const why = whyNot(game, what), {name, says} = wordsOf(what)
        if (why) return refuses(what, `${name}: ${why} ${says}`)
        if (!isPlaced(what)) return void queue.push({type: 'buy', what})
        // where shall it be? The first stand near the people that you have found, then where you look, and an office on open ground
        placed = what
        const mid = view.ground(innerWidth / 2, innerHeight * 0.42), open_ = what !== 'stand' ? MEADOWS.filter(fits).sort((a, b) => Math.hypot(a.x - mid.x, a.y - mid.y) - Math.hypot(b.x - mid.x, b.y - mid.y))[0] : undefined
        if (what !== 'stand' && !open_ && !fits(mid)) return say(`${name} needs open ground, and you know none. Send somebody to look around.`)
        const at = open_ ?? ((game.stands.length || what !== 'stand') && fits(mid) ? mid : nearPeople(mid))
        if (!game.stands.length || what !== 'stand') lookAt(at)
        place(at)
    }
    /** Builders who make servers for this hall, and the next one who could: rather somebody who has nothing to do, and else somebody without a role */
    const makers = (at: number) => team(game).filter(u => u.role === 'builder' && u.first === at)
    const nextMaker = () => {
        const all = team(game).filter(u => u.role === 'builder' && (u.first === undefined || !game.halls[u.first]))
        return all.find(u => (!u.job || u.job === 'stuck') && !u.away) ?? all[0] ?? game.workers.find(w => !w.role)
    }
    const sendMaker = (at: number, isBack: boolean) => {
        const u = isBack ? makers(at).pop() : nextMaker(), name = u && nameOf(u === game.you ? 'you' : (u as Worker).id)
        if (!u) return say('You have no builder who could do it. Hire a worker in the headquarters. Or select somebody, and press Builder.')
        queue.push({type: 'role', role: 'builder', at: isBack ? undefined : at, ...u === game.you ? {} : {who: (u as Worker).id}})
        sound.play('order')
        // what happens now is said in the panel
        noteUntil = 0
        if (isBack) say(`${name} makes desktops again.`)
    }
    panel.onclick = e => {
        const id = idOf(e)
        if (!id) return
        sound.play('select')
        place()
        noteUntil = 0
        const was = sending
        sending = false
        if (id === 'walk') sending = !was
        else if (id === 'send' || id === 'back') sendMaker(looks!.at, id === 'back')
        else if (id === 'cancel') {
            queue.push({type: 'drop'})
            lookInto()
        } else if (id === 'hire') {
            const why = whyNot(game, 'worker')
            if (why) return say(`All of your builders are here already, and you cannot hire one more. ${why}`)
            queue.push({type: 'buy', what: 'worker', role: 'builder', first: looks!.at})
        } else if (id.startsWith('hire-')) {
            const why = whyNot(game, 'worker'), role = id.slice(5) as RoleId
            if (why) return refuses(id, `You cannot hire a ${ROLES[role].name.toLowerCase()} now. ${why}`, cashOf(game.you) >= costOf(game, 'worker') ? ['bigger', 'office'] : [])
            queue.push({type: 'buy', what: 'worker', role})
        } else if (id === 'bigger') {
            const o = yours()
            if (!o) return
            const it = {what: o.what, at: o.at}, why = whyNot(game, it.what, it.at)
            if (drops(it.what, it.at)) return
            if (why) refuses(id, why)
            else queue.push({type: 'buy', ...it})
        } else if (id in ROLES) give(id as RoleId)
        else buy(id as Good)
    }
    const nameOfBigger = ({what, at}: Look) => what === 'stand' ? 'Bigger stand' : what === 'hall' ? 'Bigger hall' : at ? 'Bigger office' : 'Bigger HQ'
    const showPanel = () => {
        const roles = (Object.keys(ROLES) as RoleId[]).filter(k => (ROLES[k].age ?? 0) <= game.age), all = chosen()
        const it = yours(), next = it && biggerThan(game, it.what, it.at), bigger = it && next ? [button('bigger', lookOfGood(it.what, it.at), `${icon(it.what)}<span>${nameOfBigger(it)}</span>${costs(it.what, it.at)}${short(it.what, it.at)}`)] : []
        const good = (k: Good) => button(k, `${lookOfGood(k)} ${k === 'age' ? 'next' : ''}`, `${icon(signOf(k))}<span>${wordsOf(k).name}</span>${costs(k)}${short(k)}`), goods = goodsOf(game), has = (...those: Good[]) => those.filter(k => goods.includes(k)).map(good)
        panel.setAttribute('aria-label', all.length ? 'What they shall be' : isHQ() ? 'Headquarters: what you can buy' : it ? 'What you can do with it' : 'Nothing to do here')
        if (all.length) {
            return writeButtons(panel, group(all.length > 1 ? 'Their role' : all[0] === 'you' ? 'Your role' : `Role of ${nameOf(all[0])}`, roles.map(k => button(k, `role ${all.every(o => doer(o)?.role === k) ? 'on' : ''}`, `${icon(k)}<span>${ROLES[k].name}</span>`))) +
                group('Go', [button('walk', `role walk ${sending ? 'on' : ''}`, `${icon('shoes')}<span>Walk</span>`)]))
        }
        if (looks?.what === 'plan') return writeButtons(panel, group('Do you still want it?', [button('cancel', '', `${icon(game.saving?.what as Placed ?? 'hall')}<span>Cancel it</span>`)]))
        if (it?.what === 'hall') {
            const n = makers(it.at).length, canHire = !whyNot(game, 'worker')
            return writeButtons(panel, group(`Who makes servers: ${n || 'nobody'}`, [
                // when all builders are here already, a new one can come
                nextMaker() ? button('send', '', `${icon('builder')}<span>Send a builder</span><b>+1</b>`) : button('hire', canHire ? '' : 'off', `${icon('hire')}<span>Hire one more</span><b class="${cashOf(game.you) < costOf(game, 'worker') ? 'lacks' : ''}">${costOf(game, 'worker')}</b>${short('worker')}`), ...n ? [button('back', '', `${icon('builder')}<span>Send one back</span><b>−1</b>`)] : [],
            ]) + group('Make it bigger', bigger))
        }
        if (!isHQ()) return writeButtons(panel, group('Make it bigger', bigger))
        // who you need: they come as that. While one is on the way the first bar runs
        const coming = (k: RoleId) => game.hires.filter(h => h.role === k).length
        const hire = (k: RoleId) => button('hire-' + k, `good ${whyNot(game, 'worker') ? 'off' : ''}`, `${icon(k)}<span>${ROLES[k].name}${coming(k) > 1 ? ` ×${coming(k)}` : ''}</span><b class="${cashOf(game.you) < costOf(game, 'worker') ? 'lacks' : ''}">${costOf(game, 'worker')}</b>${short('worker')}${game.hires[0]?.role === k ? `<u><i style="width:${Math.round(10 - game.hires[0].left / TIME.hire * 10) * 10}%"></i></u>` : ''}`)
        writeButtons(panel, group('Hire', roles.map(hire)) + group('Build', [...has('stand', 'office', 'hall'), ...bigger]) + (game.sold || game.age ? group('Better for everybody', BETTER.filter(k => goods.includes(k)).map(good)) + group('Next age', has('age')) : ''))
    }
    // ── in the middle: who that is and what they do, or how it goes ──────────────────────────────────────────────────
    /** The step that you do not want to see */
    let hiddenGoal = -1
    /** What the button in that line does */
    let answers: (() => void) | undefined
    $('goal').onclick = e => {
        if (!(e.target as HTMLElement).closest('button')) return void (hiddenGoal = goalAt)
        sound.play('select')
        answers?.()
    }
    $('mapButton').onclick = () => {
        sound.play('select')
        document.body.classList.toggle('mapped')
    }
    // on a phone the slider for the speed is behind the clock
    $('time').addEventListener('click', e => {
        if ((e.target as HTMLElement).id === 'speed' || !matchMedia('(max-width: 760px), (max-height: 520px)').matches) return
        e.preventDefault()
        $('time').classList.toggle('open')
    })
    // one of those who are selected
    $('who').onclick = e => {
        const id = idOf(e)
        if (!id) return
        sound.play('select')
        select([id === 'you' ? 'you' : Number(id)])
    }
    $('none').onclick = () => {
        sound.play('select')
        select([])
    }
    const shouts: HTMLElement[] = []
    /** What somebody shouts who is stuck, in a few words */
    const shoutOf = ({stuck, holds}: Doer) => {
        const {why, what} = stuck!
        return {
            parts: what === 'metal' ? 'No metal left!' : `No ${what} left!`, full: 'Full of computers! Who sells them?', room: holds ? 'No room! Where do I put this?' : 'No room for more!', heaps: 'Where is more scrap?',
            stand: 'I need a stand!', goods: 'Nothing to sell!', homes: 'All connected! Where next?', data: 'We need data!', hall: 'The hall is full!',
        }[why]
    }
    /** What one reads about what you look at. People say something themselves */
    const aboutLook = (): Told | undefined => {
        if (!looks) return undefined
        const n = looks.what === 'neighbour' ? game.npcs[looks.at] : undefined
        if (!n) return told(game, looks)
        const friend = game.npcs[n.goal?.who ?? -1] as Npc | undefined, words = talk(game, n, true, !!friend && owns(friend, 'computers'))
        return {name: n.name, has: [['cash', String(cashOf(n))], ...(['desktop', 'computer'] as const).flatMap((k): Told['has'] => amount(n.has, k) ? [[k, String(amount(n.has, k))]] : [])], says: `${day(n, game)}.${words ? ` “${words}”` : ''}`}
    }
    const showWho = () => {
        if (wasPlaced && !queue.length) {
            const {what, x, y} = wasPlaced, at = what === 'hall' ? game.halls.length - 1 : -1
            if (at >= 0 && isHQ()) lookInto({what: 'hall', at, side: 0})
            else if (game.saving?.x !== undefined && Math.abs(game.saving.x - x) + Math.abs(game.saving.y! - y) < 2 && isHQ()) lookInto({what: 'plan', at: 0, side: 0})
            wasPlaced = undefined
        }
        // the plan became what it was the plan of
        if (looks?.what === 'plan' && !game.saving && game.halls.length) lookInto({what: 'hall', at: 0, side: 0})
        // it is gone, or works for you now
        if (looks && !(yours() ? game[`${yours()!.what}s`][looks.at] : looks.what === 'neighbour' ? game.npcs[looks.at].doing !== 'works' : told(game, looks))) looks = undefined
        view.looksAt = !looks ? undefined : looks.what === 'neighbour' || looks.what === 'other' ? looks as typeof view.looksAt : seenOf(game).find(o => isSame(o, looks))?.rect
        const all = chosen(), one = all.length === 1 ? doer(all[0]) : undefined
        const it = yours()
        $('head').hidden = isNobody() && !looks
        if (isNobody() && !it) {
            const o = aboutLook()
            if (o) write($('who'), `<b>${safe(o.name)}</b>${o.has.map(([k, n]) => `<i>${icon(k)}${safe(n)}</i>`).join('')}`)
            bar.hidden = true
            return
        }
        if (it) {
            const {what, at} = it, i = (picture: string, n: number, of: number) => `<i>${icon(picture as RoleId)}${n} of ${of}</i>`
            if (what === 'stand') {
                const s = game.stands[at], who = team(game).find(u => u.at === at)
                write($('who'), `<b>${SIZES.stand[s.level].name}</b>${i(game.age ? 'desktop' : 'computer', count(s.shelf), s.shelf.length)}<i>${icon('seller')}${who ? nameOf(who === game.you ? 'you' : (who as Worker).id) : 'nobody'}</i>`)
            } else if (what === 'hall') {
                const h = game.halls[at]
                const work_ = makers(at).map(u => game.tables[u.table]).find(t => t.work?.flow === 'server' || t.ready === 'server'), isBuilding = !!work_, isFull = !h.racks.includes(undefined)
                // like in every strategy game: what comes next, what it takes, and how far it is
                write($('who'), `<b>${SIZES.hall[h.level].name}</b>${i('server', count(h.racks), h.racks.length)}<i>${icon('users')}${usersOf(game)}</i>${isFull ? '' : `<span class="next">Next server:</span>${nextServer(game).map(o => `<i class="${isBuilding || o.has >= o.of ? 'there' : 'short'}">${icon(o.what)}${isBuilding ? o.of : Math.min(o.has, o.of)} of ${o.of}</i>`).join('')}`}`)
                bar.hidden = !isBuilding
                ;(bar.firstElementChild as HTMLElement).style.width = (work_?.ready ? 1 : progress(work_?.work)) * 100 + '%'
                return
            } else {
                const has = (k: InOffice) => placesOf(game, k, at).filter(o => game.places[k][o]).length, tables = tablesOf(game, at)
                write($('who'), `<b>${at ? SIZES.office[game.offices[at].level].name : 'Headquarters'}</b>${STUFF.map(k => i(k, has(k), placesOf(game, k, at).length)).join('')}${i(game.age ? 'desktop' : 'computer', has('done'), placesOf(game, 'done', at).length)}${i('worker', team(game).filter(u => tables.includes(u.table)).length, tables.length)}`)
            }
            bar.hidden = true
            return
        }
        if (one) write($('who'), `<b>${nameOf(all[0])}</b>${one.role ? `<i>${icon(one.role)}${ROLES[one.role].name}</i>` : ''}`)
        else write($('who'), `<b>${all.length} selected</b>${all.map(k => `<button type="button" data-id="${k}">${nameOf(k)}</button>`).join('')}`)
        const t = one && game.tables[one.table], part = !one ? 0 : one.job === 'raise' ? progress(game.stands[one.at!]?.work) : one.job === 'connect' ? progress(t!.poles) : one.job === 'build' || one.job === 'desktop' || one.job === 'server' || one.job === 'wire' ? t!.ready ? 1 : progress(t!.work) : 0
        bar.hidden = !part
        ;(bar.firstElementChild as HTMLElement).style.width = part * 100 + '%'
    }
    const saysOf = (u: Doer) => u.away ? 'At home until the morning.' : u.job && u.job !== 'stuck' ? DOING[u.job] : u.path.length ? u.role ? `On the way. After that the work as a ${ROLES[u.role].name.toLowerCase()} goes on.` : 'On the way.' : u.role ? waitsFor(game, u) : u === game.you ? 'You are free to walk around and find things. Or take a role yourself.' : 'Has no role yet. Tap a picture.'
    const saysAbout = ({what, at, side}: Look) => {
        if (side || what !== 'stand' && what !== 'office' && what !== 'hall') return aboutLook()?.says ?? ''
        const next = biggerThan(game, what, at)
        if (what === 'hall') {
            const mine = serversOf(game), other = known()[1] as Game | undefined, theirs = other ? serversOf(other) : 0, all = makers(at), isBuilding = all.find(u => game.tables[u.table].work?.flow === 'server' || game.tables[u.table].ready === 'server'), brings = all.find(u => u.holds?.what === 'server'), lacks = nextServer(game).find(o => o.has < o.of), nameOf_ = (u: Doer) => nameOf(u === game.you ? 'you' : (u as Worker).id)
            const now = !game.halls[at].racks.includes(undefined) ? 'The hall is full. When an old server breaks there is room again.' : !all.length ? 'Nobody makes servers. Press Send a builder.' : all.every(u => u.away) ? 'Everybody sleeps. They go on in the morning.' : brings ? `${nameOf_(brings)} brings a server.` : isBuilding ? `${nameOf_(isBuilding)} builds a server.` : lacks ? lacks.what === 'data' ? `The next server waits for data. ${dataComes(game)}` : `The next server waits for ${lacks.what}. ${whoBrings(lacks.what)}` : `${nameOf_(all[0])} begins with the next server.`
            return `${now} ${mine ? usersOf(game) ? `${usersOf(game)} desktops search with you, and each brings ${DATA.ads} cash every morning.` : 'Nobody searches with you yet. Everybody who is online looks at it once a day.' : 'With the first one your search machine runs.'}${theirs ? ` ${names(1)} has ${theirs} ${theirs === 1 ? 'server' : 'servers'} and ${usersOf(other!)} desktops.` : ''}`
        }
        if (what === 'stand') return (!team(game).some(u => u.at === at) ? 'Nobody sells here. Select somebody, and tap Seller. ' : '') + (next ? `Made bigger it has room for ${(next as typeof SIZES.stand[number]).shelves} computers, and people see its sign from further away.` : 'It does not get any bigger.')
        if (!next) return 'It does not get any bigger. For more people buy another office.'
        const {tables, room} = next as typeof SIZES.office[number]
        return `${at ? '' : 'Here you hire people, and buy everything for all of them. '}Made bigger it has tables for ${tables} people, and room for ${PLACES.metal.room * room} of each: metal, wires and chips.`
    }
    const showLine = (news: boolean) => {
        const all = chosen(), one = all.length === 1 ? doer(all[0]) : undefined
        const text = placing ? fits(placing) ? placed === 'hall' ? 'Your server hall can be here. Or tap another place on open ground: near an office your builders walk less.' : placed === 'office' ? 'Your office can be here. Or tap another place: near a scrap heap or many homes your people walk less.' : 'Your stand can be here. Or tap another place beside a path, near houses: people see it when they walk past.' : 'It does not fit here. Tap another place.' : sending ? 'Where to? Tap the place.' : news ? note : one ? saysOf(one) : all.length ? 'What shall they be? Tap a picture. Or tap a name, to give only that one another role.' : looks ? saysAbout(looks) : status(game)
        if (line.textContent !== fit(text)) line.textContent = fit(text)
        buyHere.hidden = !placing
        $('later').hidden = !placing && !sending
        if (!placing) return
        buyHere.textContent = `Build it here: ${costOf(game, placed)} cash, ${listOf(takesOf(game, placed))}`
        buyHere.toggleAttribute('disabled', !fits(placing))
    }
    /** Somewhere beside the path at this home, or at the first one that you have found, where the stand fits */
    const nearPeople = (or: Point, near?: Rect): Point => {
        const found = near ?? HOMES.find((h, i) => NPCS[i].building !== 'quarters' && isFound(game, h.house))?.house, to = found ? {x: found.x - 4000, y: found.y + found.h + 9000} : or
        let best = to, d = Infinity
        for (let x = to.x - 16000; x <= to.x + 16000; x += 1000) for (let y = to.y - 14000; y <= to.y + 14000; y += 1000) {
            const e = Math.hypot(x - to.x, y - to.y)
            if (e >= d || !fits({x, y})) continue
            d = e
            best = {x, y}
        }
        return best
    }
    /** What was placed last: as soon as it is there, or its plan, it is selected */
    let wasPlaced: {what: Placed, x: number, y: number} | undefined
    buyHere.onclick = () => {
        if (!placing || !fits(placing)) return
        queue.push({type: 'buy', what: placed, ...placing})
        // whoever puts it there goes and builds it, when there is nobody else who sells
        if (placed === 'stand' && !have('seller') && !Object.keys(lacksFor(game, 'stand')).length) queue.push({type: 'role', role: 'seller'})
        wasPlaced = {what: placed, ...placing}
        place()
    }
    $('later').onclick = () => {
        place()
        sending = false
    }
    const show = (time: number) => {
        const hour = hourOf(game)
        showTeam()
        showWho()
        showPanel()
        showLine(time * 1000 < noteUntil)
        showHave()
        write($('clock'), `<em>${AGES[game.age].name} · </em>${yearOf(game)}, ${hours(hour)}`)
        showPhase(hour)
        showPlace()
        showLegend()
        map.hidden = seenNow() < landed + 60
        showMap(time)
        showHint(time)
        findsPlaces()
        const next = goalNow(), goal = $('goal')
        showSays()
        // one voice at a time
        goal.hidden = !next || hiddenGoal === goalAt || !bubble.hidden
        if (next) write(goal, `<b>Next</b> ${next.text}${next.button ? ` <button type="button">${next.button[0]}${next.button[2] ? ` · ${next.button[2]}` : ''}</button>` : ''}`)
        answers = next?.button?.[1]
        showHere()
        // on a phone there is one line: what is new, or what comes next
        document.body.classList.toggle('quiet', isNobody() && !looks && !placing && time * 1000 >= noteUntil)
        $('mapButton').hidden = map.hidden
        game.npcs.forEach((n, i) => {
            const p = view.over(i, n.doing === 'home' && NPCS[n.id].seat === 'sits' ? 2.3 : 2.7)
            // who is at your stand: do they buy, or have they too little cash?
            tags[i].hidden = !view.shows(i) || n.shop !== 0 || n.at < 0 || view.zoom > NEAR || p.x < -80 || p.y < -20 || p.x > innerWidth + 80 || p.y > innerHeight + 60
            if (tags[i].hidden) return
            write(tags[i], n.doing === 'thinks' ? `too little${icon('cash')}` : n.doing === 'looks' || n.doing === 'comes' ? '?' : icon(game.age ? 'desktop' : 'computer'))
            tags[i].style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`
        })
        while (crewTags.length < game.workers.length + 1) crewTags.push(newTag())
        crewTags.forEach((el, i) => {
            const u = team(game).filter(o => !o.away)[i] as Doer | undefined, k: Mine = u === game.you ? 'you' : (u as Worker)?.id
            // from far away only who is selected
            el.hidden = !u || view.zoom > NEAR && !view.selected.has(k)
            if (el.hidden || !u) return
            write(el, `<span>${nameOf(k)}</span>` + (u.role ? icon(u.role) : k === 'you' ? '' : ' ?'))
            el.className = `tag crew${view.selected.has(k) ? ' chosen' : ''}`
            labels.set(el, () => view.over(k === 'you' ? k : u as Worker, 1.1))
            const p = view.over(k === 'you' ? k : u as Worker, 2.7)
            el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`
        })
        // who is stuck shouts why: one for all who stand there for the same reason
        const loud = phaseAt(hourOf(game)) || hourOf(game) < START ? [] : team(game).filter((u, i, all) => u !== saysNow?.who && u.stuck && u.job === 'stuck' && !u.path.length && !u.away && all.findIndex(o => o.stuck?.why === u.stuck!.why && o.stuck.what === u.stuck!.what && o.stuck.at === u.stuck!.at && o.job === 'stuck' && !o.path.length) === i)
        while (shouts.length < loud.length) shouts.push(newTag())
        const said: Point[] = []
        shouts.forEach((el, i) => {
            const u = loud[i] as Doer | undefined
            el.hidden = !u || view.zoom > 1.6 * NEAR
            if (el.hidden || !u) return
            write(el, shoutOf(u))
            el.className = 'tag shout'
            // above each other when they are close
            const p = view.over(u === game.you ? 'you' : u as Worker, 2.9), at = {x: p.x, y: p.y}
            while (said.some(o => Math.abs(o.x - at.x) < 190 && Math.abs(o.y - at.y) < 34)) at.y -= 36
            said.push(at)
            el.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -100%)`
        })
        if (comes && (performance.now() > comes.until || menu.screen)) {
            comes = undefined
            come.hidden = true
        }
        // over each stand and office: whose it is, and from near what is in it
        const thing = icon(game.age ? 'desktop' : 'computer'), far = view.zoom > NEAR, pins = known().flatMap(c => {
            const mine = !c.side, name = `<span>${safe(names(c.side))}</span>`
            return [
                ...c.offices.map((_, k) => {
                    const {office} = officesOf(c)[k], n = (place_: InOffice) => placesOf(c, place_, k).filter(p => c.places[place_][p]).length
                    return {side: c.side, on: isSame(looks, {what: 'office', at: k, side: c.side}), x: office.x + office.w / 2, y: office.y, mid: office.y + office.h / 2, high: 3.6, seen: mine || isFound(game, office), html: far ? icon('office') : mine ? `${STUFF.map(what => icon(what) + n(what)).join('')}${thing}${n('done')}` : icon('office') + name}
                }),
                ...c.halls.map((h, k) => ({side: c.side, on: isSame(looks, {what: 'hall', at: k, side: c.side}), x: h.x, y: h.y - HALL.h / 2, mid: h.y, high: 4, seen: mine || isFound(game, hallRect(h)), html: far ? icon('hall') : mine ? `${icon('server')}${count(h.racks)} of ${h.racks.length}` : icon('hall') + name})),
                ...c.stands.map((o, k) => {
                    const alone = mine && !team(game).some(u => u.at === k)
                    return {side: c.side, on: isSame(looks, {what: 'stand', at: k, side: c.side}), x: o.x, y: o.y, mid: o.y, high: 3.8 + o.level * 0.8, seen: mine || isSeen(game, o), html: alone ? `${icon('stand')}${far ? '!' : 'Needs a seller'}` : far ? icon('stand') : mine ? `${thing}${count(o.shelf)} of ${o.shelf.length}` : icon('stand') + name}
                }),
            ].filter(o => o.seen)
        })
        // what will stand there as soon as all of it is there
        const wants = game.saving as {what: string, at?: number, x?: number, y?: number} | undefined
        // the plan of it on the ground, and over it what is missing
        const isPlan = !!wants && wants.x !== undefined && wants.at === undefined && isPlaced(wants.what as Good)
        view.plan(isPlan ? {x: wants.x!, y: wants.y!} : undefined, wants?.what as Placed)
        if (isPlan) pins.push({side: 0, on: isSame(looks, {what: 'plan', at: 0, side: 0}), x: wants.x!, y: wants.y!, mid: wants.y!, high: 3, seen: true, html: `${icon(wants.what as Placed)}${(Object.entries(takesOf(game, wants.what as Good)) as [StuffId, number][]).filter(([k, n]) => stockOf(game, k) < n).map(([k, n]) => `${icon(k)}${stockOf(game, k)} of ${n}`).join('') || 'comes now'}`})
        while (pinTags.length < pins.length) pinTags.push(newTag())
        pinTags.forEach((el, k) => {
            const o = pins[k]
            el.hidden = !o
            if (!o) return
            write(el, o.html)
            labels.set(el, () => view.page(o.x, o.mid, 0.1))
            el.className = `tag pin ${far ? 'far' : ''} ${o.side ? 'theirs' : ''} ${o.on ? 'chosen' : ''}`
            const p = view.page(o.x, o.y, o.high)
            el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`
        })
        heapTags.forEach((el, k) => {
            const o = HEAPS[k]
            labels.set(el, () => view.page(o.x + o.w / 2, o.y + o.h / 2, 0.3))
            const h = view.page(o.x + o.w / 2, o.y + o.h / 2, 2.6), has = (what: StuffId) => count(game.places.heap.slice(k * EACH, (k + 1) * EACH), what)
            write(el, STUFF.filter(what => has(what)).map(what => icon(what) + has(what)).join('') || 'Nothing left')
            el.style.transform = `translate(${h.x}px, ${h.y}px) translate(-50%, -100%)`
            el.hidden = view.zoom > NEAR || !isFound(game, o)
        })
    }
    /** What was just earned rises there */
    const rise = (at: Point, text: string) => {
        const el = $('tags').appendChild(Object.assign(document.createElement('div'), {className: 'plus', textContent: text})), p = view.page(at.x, at.y, 3.3)
        el.style.left = p.x + 'px'
        el.style.top = p.y + 'px'
        setTimeout(() => el.remove(), 1500)
    }
    // ── the parts of the day: you play while everybody works, and the rest passes by ─────────────────────────────────
    const phaseBar = $('phase'), report = $('report'), lasts_ = PHASES.map((p, i) => ((PHASES[i + 1]?.from ?? START + 24) - p.from) / p.times)
    phaseBar.innerHTML = PHASES.map((p, i) => `<i style="flex:${lasts_[i]}" class="${p.name.toLowerCase()}"></i>`).join('') + '<u></u>'
    let phaseWas = 0
    const showPhase = (hour: number) => {
        const at = phaseAt(hour), {name, from, times} = PHASES[at], gone = lasts_.slice(0, at).reduce((a, b) => a + b, 0) + ((hour - from + 24) % 24) / times
        ;(phaseBar.lastElementChild as HTMLElement).style.left = gone / lasts_.reduce((a, b) => a + b) * 100 + '%'
        const text = at ? `${name}: ${PHASES[at].says}` : `Work until ${PHASES[1].from}:00`
        if ($('phaseIs').textContent !== text) $('phaseIs').textContent = text
        if (at === phaseWas) return
        // a new part of the day begins: what was done in this one, or a new day
        phaseWas = at
        document.body.dataset.phase = name.toLowerCase()
        if (at === 1) {
            const {deals, earned, got, made} = game.today, what = things('goods').filter(k => made[k]).map(k => `<li>${icon(k)}<b>${made[k]}</b> ${RESOURCES[k].name.toLowerCase()}${made[k] === 1 || k === 'cable' ? '' : 's'} made</li>`).join('')
            sound.play('hire')
            report.innerHTML = `<h2>${yearOf(game)} is over</h2><ul>${rankOf(sizeOf(game)) ? `<li>${icon('age')}<b>No. ${rankOf(sizeOf(game))}</b> of the biggest companies</li>` : ''}<li>${icon('cash')}<b>+${earned}</b> cash, from ${deals} sold</li>${what}${got ? `<li>${icon('collector')}<b>${got}</b> pieces brought in from the scrap heaps</li>` : ''}${game.today.broke ? `<li>${icon(game.age ? 'desktop' : 'computer')}<b>${game.today.broke}</b> wore out in the area. ${game.today.broke > 1 ? 'They are' : 'It is'} on the scrap heaps, and people want new ones</li>` : ''}${game.ads !== undefined && game.halls.length ? `<li>${icon('users')}<b>${usersOf(game)}</b> desktops search with you${known()[1]?.halls.length ? `, and ${usersOf(known()[1])} with ${safe(names(1))}` : ''}</li>` : ''}${game.today.worn ? `<li>${icon('server')}<b>${game.today.worn}</b> old servers broke this morning</li>` : ''}</ul>`
            report.hidden = false
        } else report.hidden = true
        if (!at) {
            sound.play('order')
            say(`${yearOf(game)}. Work begins.`)
        }
    }
    // ── your place on the list of the biggest companies. Tap it and you see who else is on it ────────────────────────
    const placeEl = $('place'), list = $('list'), safe = (text: string) => text.replace(/</g, '&lt;')
    placeEl.onclick = () => {
        sound.play('select')
        const opens = list.hidden
        // the colours close the list, so they go first
        if (opens && view.colours) colours(false)
        list.hidden = !opens
    }
    list.onclick = () => list.hidden = true
    /** The other one, once you know of them */
    const known = () => sides(game).filter(c => c.side === 0 || !c.over && (sides(game).some(o => o.age) || isFound(game, BASES[c.side].garage)))
    const firms = () => game.npcs.filter(n => NPCS[n.id].firm !== undefined), foundFirms = () => firms().filter(n => isFound(game, HOMES[n.id].house))
    const placed_ = (size: number) => rankOf(size) ?? '–'
    const showPlace = () => {
        const all = known()
        write(placeEl, all.map(c => `<span style="--c:${COLORS[c.side][0]}">${all.length > 1 ? `<small>${c.side ? safe(names(c.side)) : 'You'}</small>` : ''}${rankOf(sizeOf(c)) ? `<b>No. ${rankOf(sizeOf(c))}</b>` : `<b class="none">Not in the top ${LIST.long}</b>`}</span>`).join(''))
        overtakes()
        if (list.hidden) return
        const rows = [
            ...all.map(c => ({size: sizeOf(c), html: `<b>${safe(names(c.side))}</b><span>${AGES[c.age].name}</span>`, look: c.side ? 'other' : 'you'})),
            ...foundFirms().map(n => ({size: sizeOfFirm(game, n), html: `<b>${NPCS[n.id].name}</b><span>${icon('desktop')}${amount(n.has, 'desktops')} of ${wantsOf(game, n.id)}</span>`, look: ''})),
        ].sort((a, b) => b.size - a.size)
        const hiding = firms().length - foundFirms().length
        write(list, `<h2>The ${LIST.long} biggest companies</h2><ol>${rows.map(o => `<li class="${o.look}"><em>${placed_(o.size)}</em>${o.html}</li>`).join('')}</ol><p>${hiding ? `${hiding} more in the area that you have not found yet. ` : ''}All the cash that you earn counts, and each desktop online counts ${LIST.online}${game.age > 2 ? `, and each that searches with you ${LIST.users}` : ''}. ${game.level === 'alone' ? `Get to No. ${LIST.top}.` : `Who is No. ${LIST.top} first has won.`}</p>`)
    }
    /** Those in the city that you were bigger than already, and whether you were on the list */
    let smaller: Set<number> | undefined, listed = false
    const overtakes = () => {
        const size = sizeOf(game), now = foundFirms().filter(n => sizeOfFirm(game, n) < size && rankOf(size)), place_ = rankOf(size)
        if (smaller) {
            const next = now.find(n => !smaller!.has(n.id))
            if (place_ && !listed) say(`You are on the list of the ${LIST.long} biggest companies now: No. ${place_}!`)
            else if (next) say(`You are bigger than ${NPCS[next.id].name} now: No. ${place_}.`)
            if (place_ && !listed || next) sound.play('won')
        }
        smaller = new Set([...smaller ?? [], ...now.map(n => n.id)])
        listed ||= !!place_
    }
    /** What one hears of another company */
    const hears = (c: Game, e: GameEvent) => {
        if (e === 'age') {
            sound.play('order')
            say(`${names(c.side)} is in the ${AGES[c.age].name} now.${c.age > game.age ? ' Hurry!' : ''}`)
        } else if (e === 'online') {
            sound.play('order')
            say(`${names(c.side)} has connected a home. The people there get online with them.`)
        } else if (e === 'won') finish(false)
    }
    let had = new Set<ResourceId>()
    const daysNow = () => Math.floor(clock(game) / DAY) + 1
    const finish = (won: boolean) => {
        sound.play(won ? 'won' : 'lost')
        place()
        const all = sides(game).filter(c => c.side === 0 || game.level !== 'alone'), days = daysNow(), first = won && !!game.won && menu.record(`${game.stage} ${game.level}`, days)
        const homes = (c: Game) => NETS[c.side].routes.filter((_, i) => lineOf(game, i) === c.side).length
        const result: Result = {
            won, goesOn: !game.over, rows: ['Place on the list', 'Desktops online', 'Search with them', 'Buildings connected', 'Things sold', 'Cash earned'],
            title: won ? `You are No. ${rankOf(sizeOf(game))}!` : `${names(1)} was faster`,
            text: won ? `Of the ${LIST.long} biggest companies, in ${yearOf(game)}. It began in ${YEARS.first} in a garage.${first ? ' That is your best game so far.' : ''}` : `They are No. ${rankOf(sizeOf(sides(game)[1]))} of the biggest companies in ${yearOf(game)}, and you are ${rankOf(sizeOf(game)) ? `No. ${rankOf(sizeOf(game))}` : 'not on the list yet'}. Next time connect the companies and the blocks of flats first, and build your server hall earlier.`,
            companies: all.map(c => ({name: names(c.side), color: ['#3fd0cf', '#ff8a5a'][c.side], values: [placed_(sizeOf(c)), online(c), usersOf(c), homes(c), c.deals, c.earned], line: [...game.log.map(o => o[c.side]?.[0] ?? 0), c.earned]})),
        }
        setTimeout(() => menu.show('end', result), won ? 1600 : 600)
    }
    /** Who has just been hired: one can look at them, wherever one is */
    let comes: {id: number, until: number} | undefined
    const come = $('come')
    come.onclick = () => {
        const w = game.workers.find(o => o.id === comes?.id)
        come.hidden = true
        sound.play('select')
        if (!w) return
        lookAt(w)
        select([w.id])
    }
    const react = (e: GameEvent) => {
        if (e === 'made') sound.play('free')
        else if (e === 'stand') sound.play('hire')
        else if (e === 'server') {
            sound.play('free')
            // the first one: now it runs
            if (serversOf(game) === 1) say('Your search machine runs! From now on people look at it during the day, and some begin to use it.')
        } else if (e === 'saves') {
            const {what, at} = game.saving as {what: Good, at?: number}, lacks = lacksFor(game, what, at)
            sound.play('order')
            say(`It takes ${listOf(takesOf(game, what, at))}, and ${Object.values(lacks)[0]} ${Object.values(lacks)[0] === 1 ? 'is' : 'are'} missing. Your people set it aside, and you get it as soon as all is there. Tap it again if you do not want it any more.`)
        } else if (e === 'drops') say('There is not enough cash or room for it any more. Your people use everything again.')
        else if (e === 'age') {
            sound.play('won')
            const {name, news} = AGES[game.age], banner = $('banner')
            banner.innerHTML = `<b>${name}</b><span>${news}</span><button type="button" class="big">Go on</button>`
            banner.hidden = false
        } else if (e === 'online') {
            sound.play('won')
            const n = online(game)
            say(`A home is connected! ${n ? `${n} ${n === 1 ? 'desktop is' : 'desktops are'} online now. Each pays you every morning, and counts ${LIST.online} for your place on the list.` : 'Who buys a desktop there is online, and pays you every morning.'}`)
        } else if (e === 'bill') {
            sound.play('sale')
            rise(BASES[0].mid, `+${game.bill}`)
            if (game.ads) say(`${game.ads} cash came in from those who want to be found with your search machine.`)
        } else if (e === 'won') finish(true)
        else if (e === 'better') {
            sound.play('won')
            const k = BETTER.filter(o => amount(game.you.has, o)).find(o => !had.has(o))
            if (k) say(`${RESOURCES[k].name}: ${RESOURCES[k].says}`)
            had = new Set(BETTER.filter(o => amount(game.you.has, o)))
        } else if (e === 'hired') {
            // what shall they be? That is the next question
            const w = game.workers[game.workers.length - 1]
            sound.play('won')
            rise(w, w.name)
            comes = {id: w.id, until: performance.now() + 9000}
            write(come, `${icon(w.role ?? 'worker')}<span>${w.name} comes to work${w.role ? `, as a ${ROLES[w.role].name.toLowerCase()}` : ''}</span><button type="button">Look</button>`)
            come.hidden = false
        } else if (e === 'hires') {
            sound.play('order')
            const {role} = game.hires[game.hires.length - 1], who = role ? ROLES[role].name.toLowerCase() : 'worker'
            say(phaseAt(hourOf(game)) || hourOf(game) < START ? `A ${who} begins tomorrow morning. Everybody sleeps now.` : `The sign is out. A ${who} comes in a few seconds, from the house of your workers.`)
        } else if (e === 'sold') {
            sound.play('sale')
            ai?.sold(game.sold!.cash)
            soldAt = performance.now()
            rise(game.sold!.at, `+${game.sold!.cash}`)
            $('have').classList.add('got')
            setTimeout(() => $('have').classList.remove('got'), 900)
        } else if (e === 'grown') {
            // who has room for more desktops since last night
            const all = grownToday(game)
            sound.play('hire')
            for (const n of all) rise({x: HOMES[n.id].house.x + HOMES[n.id].house.w / 2, y: HOMES[n.id].house.y + HOMES[n.id].house.h}, '+1 computer')
            say(`${inWords(all.map(n => NPCS[n.id].name))} ${all.length === 1 ? 'has' : 'have'} a new floor, and ${all.length === 1 ? 'wants' : 'each want'} one more computer.`)
        } else if (e === 'told' || e === 'sees') sound.play('click')
    }
    // ── one thing after the other ────────────────────────────────────────────────────────────────────────────────────
    /** What comes next at the beginning: until it is so. Who has done all of it knows how it goes */
    const saves = () => `you have ${Math.min(cashOf(game.you), costOf(game, 'age'))} of ${costOf(game, 'age')} cash`
    /** What is still missing for something that they want to buy, in words */
    const stillTakes = (what: Good) => (Object.entries(takesOf(game, what)) as [StuffId, number][]).filter(([k, n]) => stockOf(game, k) < n).map(([k, n]) => `${n - stockOf(game, k)} more ${k}`).join(' and ')
    /** Who is on the way with what is missing */
    const whoBrings = (k: StuffId) => {
        const all = team(game).filter(u => u.job === 'fetch' && u.gets === k), u = all.find(o => o.holds) ?? all[0], name = u && nameOf(u === game.you ? 'you' : (u as Worker).id)
        return !u ? team(game).some(o => o.role === 'collector') ? `A collector gets ${k} as soon as they can.` : `Nobody collects ${k}: make somebody a collector.` : u.holds ? `${name} brings ${k} now.` : `${name} is on the way to get ${k}${k === 'chips' ? ' in the city' : ''}.`
    }
    const firstServer = () => {
        const lacks = nextServer(game).find(o => o.has < o.of), isBuilding = team(game).some(u => game.tables[u.table].work?.flow === 'server' || game.tables[u.table].ready === 'server' || u.holds?.what === 'server')
        return isBuilding || !lacks ? 'Your builders make the first server now' : lacks.what === 'data' ? `Your first server waits for data. ${dataComes(game).slice(0, -1)}` : `Your first server waits for ${lacks.of - lacks.has} more ${lacks.what}. ${whoBrings(lacks.what).slice(0, -1)}`
    }
    const makersOfAll = () => team(game).some(u => u.role === 'builder' && u.first !== undefined && !!game.halls[u.first])
    /** What a button says, what it does, and what that costs */
    type Choice = [label: string, press: () => void, cost?: number]
    /** What comes next: in a few words, when it is done, and a button that does it */
    type Goal = [says: () => string, isDone: () => boolean, button?: () => Choice | undefined]
    /** Somebody has this role, or comes for it */
    const have = (k: RoleId) => team(game).some(u => u.role === k) || game.hires.some(h => h.role === k)
    const canHire = () => !whyNot(game, 'worker')
    const hireIt = (k: RoleId): Choice => [`Hire a ${ROLES[k].name.toLowerCase()}`, () => queue.push({type: 'buy', what: 'worker', role: k}), costOf(game, 'worker')]
    const buyIt = (label: string, what: Good, at?: number): Choice => [label, () => at === undefined ? buy(what) : void queue.push({type: 'buy', what, at}), costOf(game, what, at)]
    /** Goes there only when that is not in the picture, or right at its side */
    const showPlaceOf = (p: Point) => {
        const q = view.page(p.x, p.y, 0), {width: w, height: h} = canvas.getBoundingClientRect()
        if (q.x < w * 0.2 || q.x > w * 0.85 || q.y < h * 0.25 || q.y > h * 0.7) lookAt(p)
    }
    const middle = ({x, y, w, h}: Rect): Point => ({x: x + w / 2, y: y + h / 2})
    /** You do this yourself from now on. One sees where that is said, in the panel, and the place where it happens */
    const doIt = (label: string, role: RoleId): Choice => [label, () => {
        select(['you'])
        give(role)
        showPlaceOf(role === 'seller' && game.stands.length ? game.stands[0] : middle(officesOf(game)[0].office))
    }]
    /** The nearest home that is too far from each of your stands: one that you have found, or else one that you have not */
    const homeWithoutStand = () => {
        const from = officesOf(game)[0].office, all = HOMES.flatMap(({house}, id) => NPCS[id].building === 'quarters' || NPCS[id].building === 'firm' || game.stands.some(o => Math.hypot(o.x - house.x, o.y - house.y) < 35000) ? [] : [{id, house, d: Math.hypot(house.x - from.x, house.y - from.y), known: isFound(game, house)}])
        return all.sort((a, b) => Number(b.known) - Number(a.known) || a.d - b.d)[0] as {id: number, house: Rect, known: boolean} | undefined
    }
    /** Somebody goes to see who lives there */
    const goTo = (label: string, id: number): Choice => [label, () => {
        queue.push({type: 'go', ...doorOf(HOMES[id])})
        select(['you'])
        lookAt(game.you)
    }]
    /** Where the next people are, and the way there in one press: first somebody has to see where they live, and then a stand can be there */
    const morePeople = (): {says: string, button?: Choice} => {
        const there = homeWithoutStand(), cost = costOf(game, 'stand'), {you} = game
        if (!there) return {says: 'There is a stand near every home'}
        const {house, id} = there, n = HOMES.filter(h => h.house.x === house.x && h.house.y === house.y).length
        if (!there.known) return you.path.length && !you.job ? {says: 'I go and see who lives there'} : {says: game.stands.length ? 'Only a few people live near my stand. Who lives further along the path?' : 'I know nobody here yet. Who lives along the path?', button: you.away ? undefined : goTo('Go and look', id)}
        return {says: `${n} people live in ${NPCS[id].building === 'house' ? 'this house' : 'these flats'}${game.stands.length ? ', far from my stand' : ''}`, button: cashOf(you) < cost ? ['Show me', () => lookAt(house)] : ['Put up a stand there', () => putStand(house), cost]}
    }
    /** Chooses a place for a stand, near this home */
    const putStand = (house: Rect) => {
        placed = 'stand'
        const p = nearPeople({x: house.x, y: house.y}, house)
        lookAt(p)
        place(p)
    }
    const MORE_: Goal = [() => morePeople().says, () => game.stands.length > 1 || game.age > 1, () => morePeople().button]
    const LOOK: Goal = [() => `Look around: ${isTouch() ? 'drag with a finger' : 'move two fingers on the trackpad, or drag with the right mouse button'}`, () => moved || game.age > 0]
    const BETTER_: Goal = [() => 'Buy something that helps all of you', () => BETTER.some(k => owns(game.you, k)) || game.age > 0, () => ['Show me', () => lookInto(HQ)]]
    const toAge = (n: number): Goal => [() => whyNot(game, 'age') ? `Get to the ${AGES[n]?.name}: ${saves()}` : `The ${AGES[n]?.name} can begin`, () => game.age >= n || !!game.won, () => whyNot(game, 'age') ? undefined : buyIt('Begin it', 'age')]
    const LATE: Goal[] = [
        [() => `Get on the list of the ${LIST.long} biggest companies: you have earned ${game.earned} of ${LIST.from} cash`, () => sizeOf(game) >= LIST.from],
        [() => 'Cross a bridge to the city. Companies there buy several each, and there are chips', () => FIRMS.some((_, i) => isFound(game, HOMES[NPCS.findIndex(n => n.firm === i)].house)) || game.age > 1, () => goTo('Go and look', NPCS.findIndex(n => n.firm !== undefined))],
        toAge(2),
        [() => 'Homes can be connected now, with cable', () => have('layer') || !!game.won, () => canHire() ? hireIt('layer') : ['Show me', () => lookInto(HQ)]],
        [() => 'Your cable layer puts up poles, until the first home is connected', () => ROUTES.some((_, i) => isConnected(game, i))],
        [() => 'See who is online with you', () => coloured || online(game) > 20, () => ['Show me', () => $('colours').click()]],
        toAge(3),
        [() => game.saving?.what === 'hall' ? `Your server hall comes as soon as there are ${stillTakes('hall') || 'enough chips'}. ${whoBrings((Object.keys(takesOf(game, 'hall')) as StuffId[]).find(k => stockOf(game, k) < takesOf(game, 'hall')[k]!) ?? 'chips').slice(0, -1)}` : placing ? 'Build it here, or tap another place' : 'Buy a server hall: your search machine', () => game.halls.length > 0 || !!game.won, () => placing || game.saving?.what === 'hall' || whyNot(game, 'hall') ? undefined : buyIt('Choose a place', 'hall')],
        [() => makersOfAll() ? firstServer() : 'Your server hall is empty: somebody has to make servers', () => serversOf(game) > 0 || !!game.won, () => makersOfAll() ? undefined : ['Send a builder', () => sendMaker(0, false)]],
        [() => `Get more users than ${known()[1] ? names(1) : 'the other company'}, and at least 30: ${game.halls.some(h => h.racks.includes(undefined)) ? 'make more servers' : 'tap the server hall, and make it bigger'}. You have ${usersOf(game)}`, () => usersOf(game) >= 30 && sides(game).every(c => !c.side || usersOf(c) < usersOf(game)) || !!game.won],
        [() => `Get to No. ${LIST.top} of the biggest companies${rankOf(sizeOf(game)) ? `. You are No. ${rankOf(sizeOf(game))}` : ''}: ${game.halls.some(h => h.racks.includes(undefined)) ? 'make more servers' : 'tap the server hall and make it bigger'}, connect more homes, and sell more desktops`, () => !!game.won],
    ]
    /** Who has sold something and has somebody for each kind of work knows how it goes: what is left is to grow */
    const goals = () => game.stage === 'garage' || game.stage === 'team' ? EARLY : LATE
    const EARLY: Goal[] = [LOOK, MORE_, BETTER_, toAge(1), ...LATE]
    let goalAt = 0
    const goalNow = (): {text: string, button?: Choice} | undefined => {
        if (!game.age && goals() === EARLY && (!game.sold || !isCrew())) return undefined
        while (goals()[goalAt]?.[1]()) {
            goalAt++
            sound.play('won')
        }
        const [says, , helps_] = goals()[goalAt] ?? []
        return says && {text: fit(says()), button: helps_?.()}
    }
    const CREW: RoleId[] = ['collector', 'builder', 'seller'], isCrew = () => CREW.every(k => game.workers.some(w => w.role === k) || game.hires.some(h => h.role === k))

    // ── what somebody says, right where they stand ───────────────────────────────────────────────────────────────────
    /** There are no lessons. Whoever has an idea or a problem says so, and what helps is a button beside it. Nothing is said to who has done it already */
    interface Says {/** the same as long as it is about the same */ key: string, who: Doer, says: string, does?: Choice[]}
    /** So many want a computer now, know of you, and can pay */
    const wanting = () => game.npcs.filter(n => tieOf(game, n).knows && canPay(game, n)).length
    const sets = () => Math.min(...STUFF.map(k => count(game.places[k])))
    const makes_ = (u: Doer) => !!game.tables[u.table].work || !!game.tables[u.table].ready || Object.keys(game.tables[u.table].lies).length > 0
    let knowsSpeed = false, soldAt = 0
    /** Who began alone: all of it with their own hands, and then somebody for each part of it */
    const founder = (): Says | undefined => {
        const {you, stands, deals} = game, works = (k: RoleId) => game.workers.some(w => w.role === k) || game.hires.some(h => h.role === k), is = (key: string, says: string, ...does: Choice[]): Says => ({key, who: you, says, does})
        const stock = inStock(game) + onStands(game) + (you.holds && isA(you.holds.what, 'computers') ? 1 : 0), isStuck = you.job === 'stuck' && !you.path.length, isFirst = !deals, n = wanting(), isSmall = !game.offices[0].level
        if (performance.now() - soldAt < 5000 && deals === 1) return is('sold', `${game.sold!.cash} cash! Somebody bought what I made!`)
        // more than one person can do: first room, and then people
        if (deals && isSmall && !whyNot(game, 'office', 0) && !Object.keys(lacksFor(game, 'office', 0)).length && !game.saving) return is('room', `${n > 1 ? `${n} people want one, and I have only two hands` : 'I cannot do all of it alone'}. I need room for more people!`, ['Bigger headquarters', () => {
            queue.push({type: 'buy', what: 'office', at: 0})
            showPlaceOf(middle(officesOf(game)[0].office))
        }, costOf(game, 'office', 0)])
        if (!isSmall && canHire() && !isCrew() && !game.hires.length) return is('hire ' + game.workers.length, game.workers.length ? 'That helps! Whom do I hire next?' : 'Now there is room. Whom do I hire?', ...CREW.filter(k => !works(k)).map((k): Choice => [icon(k) + ROLES[k].name, hireIt(k)[1], hireIt(k)[2]]))
        if (!stands.length && stock && !game.saving) {
            const there = morePeople()
            return is('stand', there.button?.[2] ? 'It works! The people over there would like one' : `It works! ${there.says}`, ...there.button?.[2] ? [['Put up a stand', there.button[1], there.button[2]] as Choice] : there.button ? [there.button] : [])
        }
        if (stands.length && stock && !works('seller') && you.role !== 'seller' && (isStuck || !sets() && !makes_(you) || works('builder'))) return is('sell', `${stock === 1 ? 'One computer is' : `${stock} computers are`} ready. Now I sell ${stock === 1 ? 'it' : 'them'}`, doIt('Sell', 'seller'))
        if (you.role !== 'builder' && !works('builder') && sets() && (isFirst && !stock || sets() > 2 || isStuck) && (you.role !== 'seller' || !stock)) return is('build', isFirst ? 'I have all of it. Will it work?' : `Enough for ${sets() === 1 ? 'one computer' : `${sets()} computers`}`, doIt(isFirst ? 'Build it' : 'Build', 'builder'))
        if (you.role !== 'collector' && !works('collector') && !stock && !sets() && !makes_(you) && !you.holds) return is('parts', isFirst ? 'Metal and wires I have. With a chip from that heap I can make a computer!' : n ? `Sold out, and ${n} ${n === 1 ? 'person still wants' : 'people still want'} one. I need parts!` : 'Sold out. I need more parts!', doIt(isFirst ? 'Get chips' : 'Get parts', 'collector'))
        // the moments in which there is nothing to do: on the way to the stand, and until somebody comes
        if (isFirst && !knowsSpeed && stands.length && you.role === 'seller' && (you.opened ? !thoseWho(game, 'comes', 'looks', 'pays').length : !!you.path.length && !inOffice(game, you) && Math.hypot(stands[0].x - you.x, stands[0].y - you.y) > 12000)) return is('wait', you.opened ? 'Now I wait until somebody walks past' : 'That is a long way', ['Faster', () => {
            slider_(4)
            helps = {ids: ['speed'], until: performance.now() + 5000}
        }])
        return
    }
    /** When people are stuck, and it is not a matter of a moment: one of them says what would help */
    let stuckFor = {key: '', since: 0}
    const trouble = (): Says | undefined => {
        const all = team(game).filter(u => u.stuck && u.job === 'stuck' && !u.path.length), of = (why: string) => all.filter(u => u.stuck!.why === why), isOpen_ = game.stands.some((_, i) => !team(game).some(u => u.at === i)), one = (why: string) => of(why)[0] as Doer | undefined
        const say_ = (key: string, who: Doer, says: string, ...does: (Choice | undefined)[]): Says => ({key, who, says, does: does.filter(o => !!o)}), there = morePeople(), hireOr = (k: RoleId) => canHire() ? hireIt(k) : game.you.role !== k && !game.you.away ? doIt(`I do it: be a ${ROLES[k].name.toLowerCase()}`, k) : undefined
        const lacks = one('parts'), isStand = one('stand'), full = one('full'), goods = one('goods'), room = one('room'), what = lacks?.stuck?.what
        const o = lacks && !have('collector') ? say_('collector', lacks, `No ${what} left! Who brings more?`, hireOr('collector')) :
            lacks && of('parts').length > 1 + team(game).filter(u => u.role === 'collector').length && canHire() ? say_('more', lacks, `${of('parts').length} of us wait for ${what}!`, hireIt('collector')) :
                isStand ? say_('stand', isStand, game.stands.length ? `I have no stand! ${there.says}` : 'I need a stand, where people see me!', there.button?.[2] ? ['Put up a stand', there.button[1], there.button[2]] : there.button) :
                    full && isOpen_ ? say_('seller', full, 'Full of computers! Who sells them?', hireOr('seller')) :
                        full && of('full').length > 1 ? say_('full', full, `Nobody here needs more computers. ${there.says}`, there.button) :
                            goods && !have('builder') ? say_('builder', goods, 'Nothing to sell! Who makes computers?', hireOr('builder')) :
                                room && !have('builder') ? say_('room', room, 'No room for more! Who builds something from it?', hireOr('builder')) : undefined
        if ((o?.key ?? '') !== stuckFor.key) stuckFor = {key: o?.key ?? '', since: performance.now()}
        return performance.now() - stuckFor.since > 1500 ? o : undefined
    }
    const bubble = $('says'), quiet = new Set<string>()
    let saysNow: Says | undefined, saidAt: Point & {key: string} | undefined
    /** One at a time, above who says it. When they are not in the picture it waits at the side where they are */
    const showSays = () => {
        const isDay = !phaseAt(hourOf(game)) && hourOf(game) >= START
        saysNow = menu.screen || showing || placing || sending || !isDay || !$('banner').hidden || !report.hidden ? undefined : game.stage === 'garage' && !game.age && !game.you.away && founder() || trouble()
        if (saysNow && quiet.has(saysNow.key)) saysNow = undefined
        bubble.hidden = !saysNow
        if (!saysNow) return
        const {who, says, does} = saysNow
        write(bubble, `<p>${who === game.you ? '' : `<b>${nameOf((who as Worker).id)}</b> `}${fit(says)}</p>${does?.length ? `<div>${does.map(([label, , cost], i) => `<button type="button" data-i="${i}">${label}${cost ? `<i>${icon('cash')}${cost}</i>` : ''}</button>`).join('')}</div>` : ''}`)
        // while they walk it stays where they had the idea: nobody hits a button that runs away
        if (!saidAt || saidAt.key !== saysNow.key || !who.path.length || !does?.length) saidAt = {key: saysNow.key, x: who.x, y: who.y}
        const isGone = Math.hypot(who.x - saidAt.x, who.y - saidAt.y) > 400, p = isGone ? view.page(saidAt.x, saidAt.y, 2.9) : view.over(who === game.you ? 'you' : who as Worker, 2.9), w = bubble.offsetWidth, h = bubble.offsetHeight, crowd = $('team').getBoundingClientRect(), from = innerWidth > 760 ? crowd.right + 8 : 8
        const top_ = $('top').getBoundingClientRect().bottom + 8, deck_ = $('deck').getBoundingClientRect(), low = Math.min(innerHeight, deck_.height ? deck_.top : innerHeight) - 14
        const x = Math.max(from + w / 2, Math.min(innerWidth - 62 - w / 2, p.x)), y = Math.max(top_ + h, Math.min(low, p.y - 14))
        bubble.classList.toggle('away', isGone || Math.abs(x - p.x) > w / 2 - 22 || Math.abs(y - p.y + 14) > 30)
        bubble.style.setProperty('--tail', `${Math.round(Math.max(-w / 2 + 22, Math.min(w / 2 - 22, p.x - x)))}px`)
        bubble.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`
    }
    bubble.onclick = e => {
        const el = (e.target as HTMLElement).closest('button'), o = saysNow
        if (!o) return
        // who knows it already taps on it, and it is gone
        if (!el) return void (o.does?.length ? quiet.add(o.key) : undefined)
        sound.play('select')
        o.does?.[Number(el.dataset.i)]?.[1]()
    }
    /** So many times as fast, as if somebody had pulled the slider */
    const slider_ = (k: number) => {
        const el = $<HTMLInputElement>('speed')
        el.value = String(k)
        el.dispatchEvent(new Event('input'))
        knowsSpeed = true
    }

    // ── what helps, after a gray button was pressed: a ring around it, and a hand that points there ──────────────────
    const hand = $('here')
    const showHere = () => {
        const el = helps && performance.now() < helps.until ? helps.ids.map(id => id === 'speed' ? matchMedia('(max-width: 760px), (max-height: 520px)').matches ? $('time') : $('speed') : panel.querySelector(`[data-id="${id}"]`)).find(o => o && !o.classList.contains('off')) : undefined, r = el?.getBoundingClientRect()
        hand.hidden = !!menu.screen || !$('banner').hidden || !r || !r.width || r.right < 20 || r.left > innerWidth - 20
        if (hand.hidden || !r) return
        const box = {left: r.left - 5, top: r.top - 5, width: r.width + 10, height: r.height + 10}
        hand.className = box.top < 64 ? 'up' : ''
        for (const k of ['left', 'top', 'width', 'height'] as const) hand.style[k] = Math.round(box[k]) + 'px'
    }
    /** Everything out there, and whether you have found it. In one building live several */
    const PLACES_THERE: [string, Rect][] = [
        ...[...new Set(HOMES.map(h => h.house))].flatMap((house, _, all): [string, Rect][] => all.findIndex(o => o.x === house.x && o.y === house.y) !== all.indexOf(house) ? [] : [[({house: 'a house with a family', block: 'a block of flats, where eight people live', tower: 'a high-rise, where six people live', firm: FIRMS[NPCS[HOMES.findIndex(h => h.house === house)].firm ?? 0].name, quarters: ''})[NPCS[HOMES.findIndex(h => h.house === house)].building], house]]).filter(([name]) => name),
        ...GARDENS.map((o): [string, Rect] => [({pond: 'a garden with a pond', flowers: 'a garden with flowers', cinema: 'a cinema', cafe: 'a café'})[o.what], o]), ...HEAPS.map((o): [string, Rect] => [o.what ? `a scrap heap with ${o.what}` : 'a scrap heap', o]), ...BASES.slice(1).map((b): [string, Rect] => ['the garage of the other company', b.garage]), ...SIGHTS.map((o): [string, Rect] => [SIGHTS_THERE[o.what].name, o]), ...RIVERS.slice(0, 1).map((o): [string, Rect] => ['a river. Look for a bridge', o]), ...CITY ? [['the city', CITY] as [string, Rect]] : [],
    ]
    let unknown: typeof PLACES_THERE = []
    const findsPlaces = () => {
        const found = unknown.filter(([, o]) => isFound(game, o))
        if (!found.length) return
        unknown = unknown.filter(o => !found.includes(o))
        sound.play('hire')
        const all = [...new Set(found.map(([name]) => name))], more = all.length - 3
        const parts = [...all.slice(0, 3), ...more > 0 ? [`${more} more`] : []]
        say(`You have found ${parts.slice(0, -1).join(', ')}${parts.length > 1 ? ' and ' : ''}${parts[parts.length - 1]}.`)
    }
    // ── saving: by itself. In this browser, and where that is not allowed in the address of the page: close it or load it again, and go on ──
    const SAVED = 'age-of-internet 10', VERSION = 10
    /** The code of this game in the database, and when it was last put there */
    let code_ = newCode(), stored = 0
    /** When somebody last played it: a break does not make a game newer than the same one on another device */
    const played = {tick: -1, at: 0}
    const pack = async(text: string) => {
        const bytes = new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer())
        let out = ''
        for (let i = 0; i < bytes.length; i += 4096) out += String.fromCharCode(...bytes.subarray(i, i + 4096))
        return btoa(out).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    }
    const unpack = async(text: string) => new Response(new Blob([Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()
    const keep = (text: string) => {
        try {
            if (text) localStorage.setItem(SAVED, text)
            else localStorage.removeItem(SAVED)
        } catch {
            history.replaceState(null, '', text ? '#' + text : location.pathname + location.search)
        }
    }
    const kept = () => {
        try {
            return localStorage.getItem(SAVED) ?? ''
        } catch {
            return location.hash.slice(1)
        }
    }
    const bits = (c: {seen: boolean[]}) => c.seen.map(Number).join('')
    let saving = false, once_more = false
    const save = async(now = false) => {
        if (showing) return
        // what happens in the meantime is saved right after it
        if (saving) return void (once_more = true)
        saving = true
        if (game.tick !== played.tick) Object.assign(played, {tick: game.tick, at: Date.now()})
        const of = game, {at} = played
        try {
            // not before something has been done, and not once it is over
            const text = game.over || game.tick < 200 ? '' : await pack(JSON.stringify({version: VERSION, code: code_, at, people: NPCS.length, wires: game.wires.length, goalAt, game: {...game, seen: bits(game), others: game.others.map(c => ({...c, seen: bits(c), places: {...c.places, heap: []}}))}}))
            // another game has begun in the meantime
            if (of === game) {
                keep(text)
                // not every few seconds: once in a while, and when somebody stops
                if (text && (now || performance.now() - stored > 20000)) {
                    stored = performance.now()
                    const there = await store(code_, {label: labelOf(game), at, data: text})
                    if (of === game) menu.code = there ? spelled(code_) : undefined
                    if (menu.screen === 'pause') menu.show('pause')
                }
            }
        } catch {
            // then it is only not saved
        }
        saving = false
        if (!once_more) return
        once_more = false
        await save(now)
    }
    const labelOf = (g: Game) => `${AGES[g.age].name}, ${yearOf(g)}`
    const read = async(text: string) => {
        try {
            // scrap had another name in games from before, and was all the same
            const o = JSON.parse((await unpack(text)).replace(/"tv"/g, '"scrap"'))
            o.wires = renewed(o.game).wires.length
            return o
        } catch {
            return undefined
        }
    }
    /** The game in this browser, or the same one from the database, if somebody went on with it elsewhere */
    const load = async(): Promise<boolean> => {
        const here = kept(), o = here ? await read(here) : undefined
        if (!o) return false
        const there = o.code ? await fetchGame(o.code) : undefined
        return !!there && there.at > (o.at ?? 0) && await open(there.data, o.code) || open(here, o.code)
    }
    const open = async(text: string, itsCode?: string): Promise<boolean> => {
        try {
            const o = await read(text)
            if (o?.version !== VERSION || o.people !== NPCS.length || o.wires !== WIRES.length || o.game.seen.length !== SEEN.cols * SEEN.rows) return false
            const g = o.game as Game
            for (const c of [g, ...g.others]) {
                c.seen = [...c.seen as unknown as string].map(k => k === '1')
                // who works there is the same person as before, with the same things
                for (const w of c.workers) if (g.npcs[w.id]) g.npcs[w.id].has = w.has
            }
            fresh(g)
            code_ = itsCode ?? newCode()
            Object.assign(played, {tick: g.tick, at: o.at ?? 0})
            menu.code = itsCode && spelled(itsCode)
            // those that are done go by at once
            goalAt = 0
            moved = true
            landed = 0
            return true
        } catch {
            return false
        }
    }
    setInterval(() => void save(), 5000)
    document.addEventListener('visibilitychange', () => {
        void save(document.visibilityState === 'hidden')
        // the screen stays on while you play
        if (document.visibilityState === 'visible') void navigator.wakeLock?.request('screen').catch(() => undefined)
    })
    const fresh = (from?: Game, level: LevelId = 'normal', name = 'Your company', stage: StageId = 'team') => {
        showing = false
        VIEW.on = true
        // another day, other walks
        game = from ?? createGame(1 + Math.floor(Math.random() * 1e6), level, name, stage)
        place()
        $('banner').hidden = true
        queue = []
        noteUntil = 0
        had = new Set(BETTER.filter(k => amount(game.you.has, k)))
        phaseWas = phaseAt(hourOf(game))
        report.hidden = true
        document.body.dataset.phase = PHASES[phaseWas].name.toLowerCase()
        goalAt = 0
        landed = seenNow()
        unknown = PLACES_THERE.filter(([, o]) => !isFound(game, o))
        view.reset(game)
        view.stepped(game)
        select([])
        moved = false
        home()
    }
    // ── the map: the whole field, turned like the picture ────────────────────────────────────────────────────────────
    const map = $<HTMLCanvasElement>('map'), pen = map.getContext('2d')!, SQUASH = 0.68, cos = Math.cos(YAW), sin = Math.sin(YAW), DOTS = 2
    const turned = (x: number, y: number): [number, number] => [x * cos - y * sin, (x * sin + y * cos) * SQUASH], corners = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => turned(FIELD.x + a * FIELD.w, FIELD.y + b * FIELD.h))
    const left = Math.min(...corners.map(c => c[0])), top = Math.min(...corners.map(c => c[1])), scale = Math.min(map.width / (Math.max(...corners.map(c => c[0])) - left), map.height / (Math.max(...corners.map(c => c[1])) - top))
    const onMap = (x: number, y: number): [number, number] => {
        const [a, b] = turned(x, y)
        return [(a - left) * scale, (b - top) * scale]
    }
    const shape = (points: [number, number][], inside?: string, stroke?: string, width = 1) => {
        pen.beginPath()
        points.forEach(([x, y], i) => pen[i ? 'lineTo' : 'moveTo'](x, y))
        if (inside) {
            pen.closePath()
            pen.fillStyle = inside
            pen.fill()
        }
        if (!stroke) return
        pen.strokeStyle = stroke
        pen.lineWidth = width
        pen.stroke()
    }
    const rect = (o: Rect, color: string) => shape([onMap(o.x, o.y), onMap(o.x + o.w, o.y), onMap(o.x + o.w, o.y + o.h), onMap(o.x, o.y + o.h)], color)
    /** What never changes, drawn once */
    const land = (() => {
        rect(FIELD, '#a7bd68')
        for (const way of PATHS) shape(way.map(([x, y]) => onMap(x, y)), undefined, '#e3d3a0', 2.5)
        if (CITY) rect(CITY, '#cfcbbd')
        for (const o of RIVERS) rect(o, '#5fb4cf')
        for (const o of BRIDGES) rect(o, '#c4472f')
        for (const o of SIGHTS) rect(o, '#8a5aa8')
        for (const o of GARDENS) rect(o, {pond: '#5fb4cf', flowers: '#c45fb0', cinema: '#7d2f4a', cafe: '#d8567a'}[o.what])
        new Set(HOMES.map(h => h.house)).forEach(o => rect(o, '#8a5a45'))
        for (const o of HEAPS) rect({x: o.x - 1500, y: o.y - 1500, w: o.w + 3000, h: o.h + 3000}, o.what ? RESOURCES[o.what].color! : '#5a4632')
        BASES.forEach((b, i) => {
            rect(b.lot, '#ffffff30')
            rect(b.garage, COLORS[i][0])
        })
        const copy = Object.assign(document.createElement('canvas'), {width: map.width, height: map.height})
        copy.getContext('2d')!.drawImage(map, 0, 0)
        return copy
    })()
    /** The paper over it: the same picture as on the field, turned like the map */
    const cover = () => {
        const [x0, y0] = onMap(FIELD.x, FIELD.y), [x1, y1] = onMap(FIELD.x + SQUARE, FIELD.y), [x2, y2] = onMap(FIELD.x, FIELD.y + SQUARE)
        pen.save()
        pen.setTransform(x1 - x0, y1 - y0, x2 - x0, y2 - y0, x0, y0)
        pen.drawImage(view.paper, 0, 0, SEEN.cols, SEEN.rows)
        pen.restore()
    }
    const dot = (p: Point, r_: number, color: string) => {
        pen.beginPath()
        pen.arc(...onMap(p.x, p.y), r_ * DOTS, 0, 7)
        pen.fillStyle = color
        pen.fill()
    }
    const hint = $('hint')
    let hinted = 0
    /** Beside the mouse: what is there, and what a click does */
    const showHint = (time: number) => {
        if (time - hinted < 0.08) return
        hinted = time
        const p = over, mine = p && !placing ? view.onMine(game, p.x, p.y) : undefined, work_ = p && mine === undefined && !placing && !sending && !isNobody() ? workAt(p) : undefined, work = work_ && isTheirs(work_.role) ? work_ : undefined
        const it = p && mine === undefined && !work && !placing && !sending ? lookAtPoint(p) : undefined, name = it && (it.what === 'neighbour' ? game.npcs[it.at].name : isSame(it, HQ) ? 'your headquarters' : !it.side && (it.what === 'stand' || it.what === 'office' || it.what === 'hall') ? `your ${it.what === 'hall' ? 'server hall' : it.what}` : told(game, it)?.name)
        const text = mine !== undefined ? view.selected.has(mine) ? '' : `Click: select ${mine === 'you' ? 'yourself' : nameOf(mine)}` : work ? `Click: ${small(work.says)}` : name ? `Click: look at ${name}` : ''
        hint.hidden = !text
        canvas.style.cursor = placing || sending ? 'crosshair' : text ? 'pointer' : 'default'
        if (!p || !text) return
        if (hint.textContent !== text) hint.textContent = text
        hint.style.transform = `translate(${Math.min(p.x + 16, innerWidth - hint.offsetWidth - 8)}px, ${p.y + 20}px)`
    }
    let drawn = 0
    const showMap = (time: number) => {
        if (time - drawn < 0.1) return
        drawn = time
        if (map.hidden) return
        pen.clearRect(0, 0, map.width, map.height)
        pen.drawImage(land, 0, 0)
        cover()
        game.npcs.forEach((n, i) => view.shows(i) && dot(n, 1.3, '#3c4a35'))
        for (const {house, people} of HOUSES) {
            const state = isFound(game, house) ? stateOf(game, people) : 'none'
            if (state !== 'none') rect({x: house.x - 1500, y: house.y - 1500, w: house.w + 3000, h: house.h + 3000}, STATES[state].color)
        }
        // the others first, so that yours lies on top
        ;[...sides(game)].reverse().forEach(c => {
            const mine = !c.side, {wires} = NETS[c.side], color = COLORS[c.side][0]
            wires.forEach(({line: way}, i) => c.wires[i] && (mine || way.some(p => isSeen(game, p))) && shape(way.map(p => onMap(p.x, p.y)), undefined, color, 3))
            // an office is a square, and a stand a dot. Both have a white edge
            for (const {office: o} of officesOf(c)) if (mine || isFound(game, o)) shape([[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]].map(([a, b]) => onMap(o.x + a * o.w, o.y + b * o.h)), color, '#fff', 3)
            for (const h of c.halls) if (mine || isFound(game, hallRect(h))) dot(h, 6.5, '#fff'), dot(h, 5, '#2b3740'), dot(h, 2.6, color)
            for (const o of c.stands) if (mine || isSeen(game, o)) {
                dot(o, 5.2, '#fff')
                dot(o, 3.8, color)
            }
        })
        for (const w of game.workers) if (!w.away) dot(w, view.selected.has(w.id) ? 3 : 2.3, view.selected.has(w.id) ? '#ffcf1a' : '#0f8a8d')
        if (!game.you.away) dot(game.you, 3, view.selected.has('you') ? '#ffcf1a' : '#0f8a8d')
        // what the picture shows
        const r_ = canvas.getBoundingClientRect(), seen = ([[r_.left, r_.top], [r_.right, r_.top], [r_.right, r_.bottom], [r_.left, r_.bottom], [r_.left, r_.top]] as const).map(([x, y]) => {
            const p = view.ground(x, y)
            return onMap(p.x, p.y)
        })
        shape(seen, undefined, '#10201f', 3)
    }
    const goThere = (e: PointerEvent) => {
        const o = map.getBoundingClientRect(), a = (e.clientX - o.left) / o.width * map.width / scale + left, b = ((e.clientY - o.top) / o.height * map.height / scale + top) / SQUASH
        moved = true
        view.x = (a * cos + b * sin) / 1000
        view.y = (b * cos - a * sin) / 1000
    }
    map.onpointerdown = e => {
        if (e.isTrusted) map.setPointerCapture(e.pointerId)
        goThere(e)
    }
    // the big map of a phone closes by itself
    map.onpointerup = () => document.body.classList.remove('mapped')
    map.onpointermove = e => {
        if (e.buttons) goThere(e)
    }
    // ── all of the controls, for who wants to read them ──────────────────────────────────────────────────────────────
    const help = $('help'), CONTROLS: [string, string, string][] = [
        ['Select somebody', 'Click them, or their name on the left', 'Tap them, or their name on the left'],
        ['Select several', 'Drag a box around them, or click with shift', 'Press long, then drag a box'],
        ['See what something is', 'Click it: a house, a scrap heap, somebody on the way, the other company', 'Tap it: a house, a scrap heap, somebody on the way, the other company'],
        ['Select nothing', 'Click on empty ground, or press Esc', 'Tap empty ground, or Done beside their name'],
        ['Give them a role', 'Click a picture at the bottom left', 'Tap a picture at the bottom'],
        ['Say where they work', 'Click the place: a scrap heap for a collector, a stand for a seller, a home for a cable layer, the server hall for a builder', 'Tap the place: a scrap heap for a collector, a stand for a seller, a home for a cable layer, the server hall for a builder'],
        ['Send them somewhere', 'Right-click, on a trackpad with two fingers. Or click Walk, and then the place', 'Tap Walk, and then the place'],
        ['Move the field', 'Two fingers on a trackpad. Or drag with the right mouse button, the arrow keys, or the map', 'Drag with a finger, or tap the map'],
        ['Zoom', 'Pinch on a trackpad, turn the mouse wheel, or + and −', 'Pinch'],
        ['Play with an AI', 'The arrow on the right: it gives you a link for your AI chat', 'The arrow on the right: it gives you a link for your AI chat'],
        ['See whose is what', 'Press C, or the three colours on the right', 'The three colours on the right'],
        ['Back to your land', 'Press H, or the house on the right. That selects the headquarters too', 'The house on the right'],
        ['Buy something', 'Headquarters, above your people. Or click the office with the sign HQ, or press H', 'Headquarters, beside your people. Or tap the office with the sign HQ'],
        ['Pause', 'Press P, or the button at the top right. You can still give orders', 'The button at the top right. You can still give orders'],
        ['Who has no role', 'A red ? shows it. Press . for the next one', 'A red ? shows it'],
        ['Who has nothing to do', 'A red ! shows it. Select them to read why', 'A red ! shows it. Select them to read why'],
    ]
    const controls = () => `<dl>${CONTROLS.map(([what, mouse, finger]) => `<dt>${what}</dt><dd>${isTouch() ? finger : mouse}</dd>`).join('')}</dl>`
    $('helpme').onclick = () => {
        sound.play('select')
        help.hidden = !help.hidden
        help.innerHTML = `<header><b>Controls</b><button type="button">Close</button></header>${controls()}`
    }
    help.onclick = e => {
        if ((e.target as HTMLElement).closest('button')) help.hidden = true
    }
    $('nearer').onclick = () => zoomBy(0.8)
    $('further').onclick = () => zoomBy(1.25)
    $('house').onclick = () => {
        lookInto(HQ)
        sound.play('select')
        home()
    }
    $('banner').onclick = e => {
        if ((e.target as HTMLElement).closest('button')) $('banner').hidden = true
    }
    // ── around the game ──────────────────────────────────────────────────────────────────────────────────────────────
    const settings = readSettings()
    const awake = () => void navigator.wakeLock?.request('screen').catch(() => undefined)
    const fits_ = () => {
        sound.muted = !settings.sound
        music.volume = settings.music ? 0.55 : 0
        view.picture(settings.picture)
    }
    /** Behind the start: two companies far into a game, that go on by themselves */
    const demo = () => {
        fresh(undefined, 'hard')
        showing = true
        VIEW.on = false
        sides(game).forEach(c => {
            c.age = 2
            c.seen.fill(true)
            c.you.has.cash = 400
            c.stands = [{...siteFor(c) ?? {x: 0, y: 0}, done: true, level: 0, shelf: Array.from({length: SIZES.stand[0].shelves}, () => 'desktop' as const)}]
            c.places.done.fill('desktop', 0, 3)
            c.places.cables.fill('cable', 0, 4)
            const {routes} = NETS[c.side]
            routes.map((_, k) => k).sort((a, b) => routes[a].wires.length - routes[b].wires.length).slice(0, 4).forEach(i => {
                routes[i].wires.forEach(k => c.wires[k] = true)
                c.since[i] = c.side
            })
        })
        game.npcs.forEach((n, i) => i % 3 && n.doing !== 'works' && (n.has.desktop = 1))
        view.reset(game)
        view.stepped(game)
        Object.assign(view, {x: 62, y: 36, zoom: 62})
    }
    const menu: Menu = new Menu($('menu'), settings, {
        async start(level, name, stage) {
            keep('')
            if (STAGES[stage].age) {
                // it is stored like a saved game, and loaded only when somebody wants it
                const {STARTS} = await import('./starts.js')
                if (!await open(STARTS[`${stage} ${level}`])) throw new Error('This start does not fit to this version')
                game.names[0] = name
                // another day, other walks
                game.seed = 1 + Math.floor(Math.random() * 1e6)
            } else fresh(undefined, level, name, stage)
            goalAt = 0
            moved = false
            code_ = newCode()
            stored = 0
            menu.code = undefined
            paused = false
            slider.value = '1'
            setSpeed()
            menu.show()
            awake()
        },
        goOn() {
            menu.show()
            awake()
        },
        leave() {
            void save(true).then(async() => {
                menu.saved = await isSaved()
                demo()
                menu.show('start')
            })
        },
        async open(text) {
            const typed = codeFrom(text)
            if (!typed) return 'A code has twelve letters and digits, like ABCD-EFGH-JKLM.'
            const there = await fetchGame(typed)
            if (!there) return there === null ? 'There is no connection now. Try again in a moment.' : 'There is no game with this code. Is every letter right?'
            if (!await open(there.data, typed)) return 'This game is from another version, and cannot go on here.'
            keep(there.data)
            menu.show()
            awake()
            return undefined
        },
        changed: fits_,
        click() {
            sound.unlock()
            music.start()
            sound.play('select')
        },
        controls,
    })
    /** A few words about the saved game, if there is one */
    const isSaved = async(): Promise<string | undefined> => {
        try {
            const o = await read(kept())
            return o?.version === VERSION && o.people === NPCS.length ? `${AGES[o.game.age].name}, ${yearOf(o.game)}` : undefined
        } catch {
            return undefined
        }
    }
    const openMenu = () => {
        if (menu.screen || showing) return
        void save(true)
        menu.show('pause')
    }
    $('menuButton').onclick = () => {
        sound.play('select')
        openMenu()
    }
    addEventListener('keydown', e => {
        if (e.key === 'Escape' && menu.screen) {
            menu.back()
            e.stopImmediatePropagation()
        }
    }, true)
    addEventListener('pointerdown', () => settings.music && music.start())
    /** The game stands still, and one can look around and give orders */
    let paused = false
    const slider = $<HTMLInputElement>('speed'), pauseButton = $('pause'), setSpeed = () => {
        speed = paused ? 0 : Number(slider.value)
        const text = paused ? 'Paused' : `${slider.value}×`
        $('speedIs').textContent = text
        slider.setAttribute('aria-valuetext', paused ? text : `${slider.value} times`)
        pauseButton.setAttribute('aria-label', paused ? 'Go on' : 'Pause')
        pauseButton.classList.toggle('on', paused)
        $('paused').hidden = !paused
    }
    const pause = (on: boolean) => {
        paused = on
        setSpeed()
        sound.play('select')
    }
    pauseButton.onclick = () => pause(!paused)
    $('paused').onclick = () => pause(false)
    slider.oninput = () => {
        paused = false
        knowsSpeed = true
        setSpeed()
    }
    // the arrow keys are for the field
    slider.onchange = () => slider.blur()
    setSpeed()
    fits_()
    if (await load()) {
        // one sees where one was, and goes on with a tap
        menu.saved = labelOf(game)
        menu.show('start')
    } else {
        demo()
        menu.show('start')
    }

    // ── the clock ────────────────────────────────────────────────────────────────────────────────────────────────────
    let before = performance.now(), owed = 0
    const ticks = () => {
        if (showing) step(game, ...sides(game).map(think))
        else play(game, queue)
        queue = []
        view.stepped(game)
        if (showing) return
        const [mine, ...rest] = sides(game)
        mine.events.forEach(react)
        for (const c of rest) for (const e of c.events) hears(c, e)
        // the small sound of tools
        if (game.you.busy && game.tick % 9 === 0) sound.play('click', 0.12)
    }
    /** So many seconds of yours go by. There are more ticks in each of them at another speed: the rules stay the same. When the work is over the time passes by */
    let isHeld = false
    const passes = (dt: number) => {
        if (isHeld) return 0
        const {times} = PHASES[phaseAt(hourOf(game))], fast = game.over ? 0 : menu.screen ? showing ? times : 0 : speed && Math.max(speed, Math.min(40, speed * times))
        // an order takes effect at once, also in a pause: in one moment of the game
        if (!speed && queue.length && !menu.screen && !showing && !game.over) ticks()
        owed += dt * fast
        while (owed >= 1 / TICKS) {
            owed -= 1 / TICKS
            ticks()
        }
        return fast
    }
    // something went wrong in one frame: try again a little later, not never
    view.viewer.addEventListener('renderError' as any, () => setTimeout(() => view.viewer.renderEnabled = true, 500))
    view.viewer.addEventListener('preFrame', () => {
        const now = performance.now(), passed = (now - before) / 1000, dt = Math.min(0.1, passed)
        before = now
        const fast = passes(dt)
        if (!menu.screen) glide(dt)
        // behind the menu the picture wanders slowly from one company to the other
        if (showing) {
            const k = now / 1000 * 0.03
            view.x = 190 + Math.sin(k + 4) * 120
            view.y = 95 + Math.sin(k * 0.8 + 4.2) * 60
            view.zoom = 72 + Math.sin(k * 1.3) * 10
        }
        music.age = game.age
        music.night = hourOf(game) < 6 || hourOf(game) > 20.5
        // legs and hands would only flicker at ten times the speed
        view.draw(game, owed * TICKS, dt * Math.min(3, fast))
        if (!showing) show(now / 1000)
        // a cursor takes its time, however many pictures there are
        ai?.draw(Math.min(0.5, passed))
    })
    // ── an AI that plays along ───────────────────────────────────────────────────────────────────────────────────────
    const friend = $('friend'), aiButton = $('aiButton')
    ai = new Ai({
        game: () => game, view, hold: on => void (isHeld = on), looked: () => void (moved = true),
        room: () => ({top: $('top').getBoundingClientRect().bottom, bottom: innerHeight - $('deck').getBoundingClientRect().top}),
        screen: () => ({
            ...menu.screen ? {menu: menu.screen} : {}, selected: chosen().map(k => k === 'you' ? k : nameOf(k)), ...looks ? {looksAt: isHQ() ? 'Headquarters' : yours() ? `${looks.what} ${looks.at + 1}` : aboutLook()?.name ?? ''} : {}, ...$('goal').hidden ? {} : {next: $('goal').textContent?.replace(/^(Next|Stuck)\s*/, '') ?? ''},
            says: line.textContent ?? '', pointer: isTouch() ? 'touch' : 'mouse',
        }),
    }, document.body)
    /** It has come: then the window with the link has done its work, and is out of the way */
    let hasCome = false
    const showFriend = () => {
        if (!ai!.calls !== !hasCome) {
            hasCome = !hasCome
            if (hasCome) friend.hidden = true
        }
        const {isOn, calls, name, said, words} = ai!
        aiButton.classList.toggle('on', isOn)
        friend.innerHTML = '<button type="button" data-do="close" aria-label="Close">✕</button>' + (isOn ? `<h2>${calls ? `${safe(name)} plays with you` : 'Give this to your AI chat'}</h2>${calls ? `<ol>${said.slice(0, 6).map(o => `<li>${safe(o)}</li>`).join('') || '<li>It looks around.</li>'}</ol>` : '<p>Paste it into Claude or another AI chat that can use the web. Then tell it there what you want.</p>'}
            <textarea data-private readonly rows="3" aria-label="What to paste into the chat">${safe(words)}</textarea><div><button type="button" class="big" data-do="copy">Copy</button><button type="button" class="big soft" data-private data-do="stop">Stop</button></div><small>Whoever has this link can play too, until you stop.</small>` :
            '<h2>Play with an AI</h2><p>It sees your game and plays with you. You see its cursor, and what it does and why. You tell it in the chat what you want.</p><div><button type="button" class="big" data-do="connect">Make a link</button></div><small>This connects the game to agentsocket.dev, which passes on what the AI asks and does.</small>')
    }
    ai.changed = showFriend
    showFriend()
    aiButton.onclick = () => {
        sound.play('select')
        friend.hidden = !friend.hidden
    }
    friend.onclick = async e => {
        const b = (e.target as HTMLElement).closest('button'), what = b?.dataset.do
        if (!b || !what) return
        sound.play('select')
        if (what === 'close') return void (friend.hidden = true)
        if (what === 'stop') return ai!.stop()
        if (what === 'connect') {
            b.textContent = 'One moment…'
            return ai!.connect().catch(() => b.textContent = 'It did not work. Try again')
        }
        const text = friend.querySelector('textarea')!
        const done = await navigator.clipboard?.writeText(text.value).then(() => true).catch(() => false)
        text.select()
        // eslint-disable-next-line @typescript-eslint/no-deprecated
        b.textContent = done || document.execCommand('copy') ? 'Copied' : 'Copy it by hand'
    }
    // the page was loaded again: the same link goes on
    ai.connect(true).catch(() => undefined)
    $('wait').hidden = true
    if (new URLSearchParams(location.search).has('debug')) Object.assign(window, {start: {view, get game() {
        return game
    }, /** so many seconds of the game at once, also in a tab that nobody looks at */ run: (seconds: number) => {
        for (let i = 0; i < seconds * TICKS; i++) ticks()
    }}})
}

_testStart()
init().catch(e => {
    console.error(e)
    $('wait').textContent = 'It could not start: ' + (e?.message ?? e)
}).finally(_testFinish)
