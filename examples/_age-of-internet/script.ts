import {_testFinish, _testStart} from 'threepipe'
import {Sound} from '../_age-of-internet-fight/sound.js'
import {
    agePrice, AGES, amount, asking, BASES, betterNow, BETTER, can, canGet, canMake, canMove, canPlace, clock, count, craftOf, createGame, DAY, Doer, EACH, energyOf, FIELD, fedOf, Flow, FLOWS, forSale, Game, GameEvent, GARDENS, grower, HEAPS, hired, HOMES, HOUR, hourOf, isFound, isSeen, isA, isBuilt, isConnected, isConvinced, isLow, isMine, LevelId, phaseAt, PHASES, RoleId, roleOf, ROLES, lineOf, NETS, sides, step,
    isOn, isOpen, isOut, isResting, isTired, isTooHard, Job, keeper, knowsFood, knowsHeap, knowsPeople, lasts, lifeOf, Make, nextAge, Npc, NPCS, online, ONLINE, onGrass, Order, owns, packs, PATHS, Person, PIECES, PLACES, planned, PLANS, Point, postsLeft, priceOf, progress, questionOf, Rect, ResourceId, RESOURCES, SEEN, SQUARE,
    RoutineId, ROUTES, ROUTINES, STAND, START, stepOf, stuck, TABLES, team, things, TICKS, timeLeft, TradeId, trait, TypeId, TYPES, VIEW, walkSpeed, wantsMeal, waresOf, What, whenOf, WIRES, wishOf, Worker, WORKDAY, WORKERS, wagesOf, workSpeed, yours,
} from './sim.js'
import {GameView, Mine, YAW} from './view.js'
import {icon} from './icons.js'
import {codeFrom, fetchGame, newCode, spelled, store} from './cloud.js'
import {COLORS} from './models.js'
import {Menu, readSettings, Result} from './menu.js'
import {Music} from './music.js'
import {play, think} from './rival.js'

/**
 * Age of Internet: a garage, an office beside it, you, and some who work for you. Select one or more of them, then tap what they shall work on:
 * the office, a scrap heap, the stand, or a picture at the bottom left. People stroll about in their free time: who walks past your stand looks,
 * and buys, or not. Nothing here changes the game: it draws what is, and sends orders.
 */
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
/** What a computer costs */
const PRICE = priceOf('computers')
const cashOf = (p: Person) => amount(p.has, 'money'), foodOf = (p: Person) => amount(p.has, 'food'), scrapOf = (g: Game) => count(g.places.heap, 'computerParts'), tvsOf = (g: Game) => count(g.places.parts, 'computerParts')
const PIECE_SAYS: Record<typeof PIECES[number], string> = {
    board: 'You put in the board with the chips. It does the thinking.',
    power: 'You put in the power supply.',
    screen: 'You put in the screen.',
    case: 'You close the case.',
}

/** So many people know of your stand */
const knownBy = (g: Game) => g.npcs.filter(n => n.ties[0].visits).length

const MORE_HEAPS = 'There are no old TVs left on the scrap heaps that you know. There are others out there: go and find them.'
/** What you do now, in a sentence */
function says(g: Game): string {
    const u = g.you, held = u.holds?.what, b = g.tables[u.table], s = g.stand, done = onGrass(g), who = (...doing: Npc['doing'][]) => g.npcs.find(n => n.shop === 0 && doing.includes(n.doing)), idle = hired(g).filter(w => !w.task && !w.away)
    if (u.job === 'stand' || held === 'wood') {
        if (!s!.work) return held ? 'You carry the wood to its place.' : 'You get wood from beside the garage.'
        if (!u.busy) return 'You go to the stand.'
        return s!.work.step < 2 ? 'You build a table.' : 'You put up a sign: for sale.'
    }
    if (u.asleep) return `You sleep in your garage until ${hourOf(g) >= 8 && hourOf(g) < 20 ? 'you are rested' : 'the morning'}. Tap anything to get up.`
    if (u.job === 'sleep') return 'You go to bed.'
    if (u.job === 'eat') return 'You eat.'
    if (u.job === 'buy') return u.lift ? 'You buy apples.' : `You go to ${grower(g).name} to buy food.`
    if (u.job === 'fetch') return held === 'tv' ? 'You carry the old TV to the office.' : u.path.length ? 'You walk to the scrap heap.' : 'You pull out an old TV.'
    if (u.job === 'stock') return held ? 'You put it on the stand.' : 'You get a computer from the office.'
    if (u.job === 'code') {
        if (held) return 'It works! You put the program on the shelf.'
        if (!u.busy) return 'You go to your table.'
        return ['You think about what the program has to do.', 'You type it in, line by line.', 'You try it out. A mistake! You fix it.', 'It works! You copy it to a disk.'][b.work?.step ?? 3]
    }
    if (u.job === 'desktop') {
        if (held === 'desktop') return 'It works! You put it with the finished ones.'
        if (held) return `You bring ${RESOURCES[held].one} to your table.`
        if (!b.work && !b.ready) return 'You get an old TV, and two programs for it.'
        if (!u.busy) return 'You go to your table.'
        return ['You take the old TV apart.', 'You put the programs in, so that they are there when one switches it on.', 'You add a mouse, and a screen with colours.', 'You try it out. A window opens!'][b.work?.step ?? 3]
    }
    if (u.job === 'wire') return held === 'cable' ? 'You put the roll with the others.' : held ? 'You bring the old TV to your table.' : !b.work && !b.ready ? 'You get an old TV. There is copper in it.' : !u.busy ? 'You go to your table.' : ['You open the old TV.', 'You pull out the copper.', 'You roll it up.'][b.work?.step ?? 2]
    if (u.job === 'connect') return !held ? 'You get a roll of cable.' : !b.poles ? 'You carry the cable to where the next piece belongs.' : b.poles.step ? 'You hang up the cable.' : 'You put up a pole.'
    if (u.job === 'advance') return !g.plan ? 'You go to your table to think.' : ['You think about what people will want next.', 'You draw a plan.', 'You order what you need. The cash goes to the people around you.', 'You set everything up.'][g.plan.step]
    if (u.job === 'build') {
        if (held === 'computer') return 'It works! You put it with the finished ones.'
        if (held) return `You bring ${held === 'tv' ? 'the old TV' : RESOURCES[held].one} to your table.`
        if (!b.work && !b.ready) return `You go and get what you need for ${RESOURCES.computer.one}.`
        if (b.ready) return 'It works!'
        if (!u.busy) return 'You go to your table.'
        const {step: at} = b.work!
        if (!at) return 'You take the old TV apart. Its pieces will make a computer.'
        return at <= PIECES.length ? PIECE_SAYS[PIECES[at - 1]] : 'You switch it on…'
    }
    const asks = isOn(g, 'answer') || !isMine(g) ? undefined : asking(g)[0], pays = who('pays'), thinks = who('thinks'), looks = who('looks'), comes = who('comes'), takes = who('fetches', 'brings')
    // the talk; what they think of it they say themselves
    const said = (n: Npc) => n.heard && `${n.name} asked: “${n.heard.asks}” ${isMine(g) ? 'You' : keeper(g) ? (keeper(g) as Worker).name : 'You'} said: “${n.heard.words}”`
    if (asks) return `What do you tell ${asks.name}?`
    if (pays) return said(pays) ?? `${pays.name} takes it, and gets out ${priceOf(wishOf(pays)!.what)} cash.`
    if (looks) return `${looks.name} looks at what you sell.`
    if (thinks) return said(thinks) ?? (isConvinced(thinks) ? `${thinks.name} wants one, but has too little cash.` : `${thinks.name} does not want it. Maybe another day.`)
    if (takes && g.sold) return `Sold for ${g.sold.cash} cash! ${takes.name} takes ${RESOURCES[g.sold.what].one.replace(/^an? /, 'the ')} home.`
    if (comes) return `${comes.name} was out for a walk, and has seen your stand.`
    if (u.job === 'tend' && isOpen(g) && knownBy(g) < g.npcs.length / 2) return `Your stand is open. ${knownBy(g)} of ${g.npcs.length} people know of it. Send somebody along the paths: they tell everybody they meet.`
    if (u.job === 'tend') return isOpen(g) ? 'Your stand is open while you stand here. Who walks past will see it, and ask you things.' : 'You go to your stand, to open it.'
    if (held) return `You are holding ${RESOURCES[held].one}. Tap the office to go on.`
    if (isTired(u)) return 'You are very tired. Rest a while, or go to sleep.'
    if (idle.length) return `${idle.length === 1 ? `${idle[0].name} waits` : `${idle.length} workers wait`} for a role. Tap ${idle.length === 1 ? 'them' : 'one'}, and choose what they shall be.`
    if (!knowsPeople(g)) return 'Nobody else lives on your land. Follow the path and find out who is there.'
    if (!s) return done ? 'These people have no computer yet. Build a stand near them, where they walk past.' : 'Build a computer first. Then you can sell it.'
    if (!isBuilt(g)) return 'Your stand is not finished. Tap it to go on.'
    if (forSale(g)) return keeper(g) ? 'Your stand is open.' : 'Your stand is closed. People can only buy while somebody stands there.'
    if (done) return `Your stand is empty. Put ${done > 1 ? 'the computers' : 'the computer'} on it, so that people can buy ${done > 1 ? 'them' : 'it'}.`
    if (g.npcs.every(n => !wishOf(n, 0))) return nextAge(g) ? `Everybody here has all that they want from you. It is time for the ${nextAge(g)!.name}.` : `Everybody here has all that they want from you. You have ${cashOf(u)} cash.`
    const without = g.npcs.filter(n => !owns(n, 'computers')).length
    if (!tvsOf(g)) return knowsHeap(g) ? 'You have no old TVs left. There are more on the scrap heap.' : scrapOf(g) ? MORE_HEAPS : 'There are no old TVs left, not even on the scrap heaps.'
    return `${without} people here have no computer yet.`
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
    none: {
        home: 'I have no work. When I see a job post I will take it.',
        first: 'Could I learn something with that?',
        wants: `Then I will learn it! Here is ${PRICE}.`,
        has: 'I learn something new on it each day. Maybe somebody needs that.',
    },
}
const talkOf = (n: Npc): Talk => TALK[NPCS[n.id].trade]
const doesOf = (n: Npc) => FLOWS[craftOf(n)!] as Make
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
    return o.what === 'stand' ? there ? 'Finds your stand closed' : 'Goes to your stand, to look once more' : 'Strolls around, just like that'
}
const speedOf = (p: Person) => `${Math.round(workSpeed(p) * 100)}%`
/** What somebody does now, how they are, and the plan of their day */
function day(n: Npc, g: Game): string {
    const life = lifeOf(n), hour = hourOf(g), work = craftOf(n) ? doesOf(n) : undefined
    const now = n.doing === 'sleeps' ? 'Sleeps' : n.doing === 'bed' ? 'Goes to bed' : n.doing === 'eats' ? planned(life, hour) >= life.dinner ? 'Eats dinner' : 'Eats breakfast'
        : n.doing === 'home' ? isResting(life, hour) ? 'Rests after dinner' : n.tired ? 'Is tired, and rests' : !work ? 'Has no work' : packs(n, waresOf(n)) >= work.most! ? 'Has enough to sell, and waits for buyers' : `${work.does}: ${Math.floor(progress(n.work) * 100)}%`
            : n.doing === 'strolls' ? outing(n, g) : n.doing === 'shops' || n.doing === 'buys' ? `Buys ${RESOURCES[waresOf(g.npcs[n.to])].one} from ${NPCS[n.to].name}`
                : n.doing === 'back' || n.doing === 'brings' ? 'Goes home' : n.doing === 'reads' ? 'Reads your job post' : n.doing === 'works' ? 'Works for you' : 'At your stand'
    return `${now}\nFood level ${Math.round(fedOf(n))}, energy ${Math.round(energyOf(n))}, work speed ${speedOf(n)}\nUp ${hours(life.wakes)}, out ${life.out.map(([a, b]) => `${hours(a)} to ${hours(b)}`).join(' and ')}, dinner ${hours(life.dinner)}, bed ${hours(life.sleeps)}`
}
/** `neighbourHas`: who they visit owns a computer */
function talk(n: Npc, asked: boolean, neighbourHas = false): string {
    const wish = wishOf(n), thing = wish && things(wish.what)[0], price = wish ? priceOf(wish.what) : 0, more = MORE, last = things('desktops').findLast(k => owns(n, k) && k in MORE)
    const t = {...talkOf(n), ...last && more[last], ...thing && AT_STAND.includes(n.doing) && more[thing]}, own = owns(n, 'computers'), cash = cashOf(n)
    if (n.doing === 'asks') return questionOf(n)!.asks
    if (n.doing === 'pays') return t.wants
    if (n.doing === 'looks') return isConvinced(n) ? 'Here it is again!' : t.first
    if (n.doing === 'thinks') return isConvinced(n) ? `I would like it! But I have only ${cash}, and it costs ${price}. I have to earn more first.` : 'Hm. That does not help me. I will think about it.'
    if (!asked) return ''
    if (n.doing === 'sleeps' || n.doing === 'bed') return 'Zzz…'
    if (n.doing === 'eats') return 'Mmm, apples.'
    if (n.doing === 'reads') return 'A job? That is what I am looking for!'
    if (n.doing === 'strolls' && n.goal?.what === 'garden') {
        const {what} = placeOf(n.goal)!
        return what === 'cinema' ? n.path.length ? 'The film begins!' : 'Shh! This is the best part.' : what === 'cafe' ? n.path.length ? 'Cake!' : 'Mmm, cake.' : n.path.length ? 'I want to sit in the garden for a while.' : 'It is lovely here.'
    }
    if (n.doing === 'strolls' && n.goal?.who !== undefined && !n.path.length && !own && neighbourHas) return `${NPCS[n.goal.who].name} shows me the new computer. I want to see that stand!`
    if (n.doing === 'strolls' && n.goal?.who !== undefined) return `${n.path.length ? 'I want to see how' : 'We talk about this and that,'} ${NPCS[n.goal.who].name} ${n.path.length ? 'is doing' : 'and I'}.`
    if (n.doing === 'strolls' && n.goal?.what === 'stand' && !n.path.length) return 'Closed? Then I come back another day.'
    if (n.doing === 'strolls') return own ? 'I am just out for a walk.' : n.ties[0].visits ? 'Out for a walk. I keep thinking about that computer of yours.' : 'My work is done for now. I am just out for a walk.'
    if (n.doing === 'shops' || n.doing === 'buys') return isA(waresOf({...n, id: n.to}), 'food') ? 'I am running out of food.' : isA(waresOf({...n, id: n.to}), 'treats') ? 'Today I want to have some fun.' : `I have some cash to spare, and I like what ${NPCS[n.to].name} makes.`
    if (n.doing === 'back') return n.holds ? `I bought ${RESOURCES[n.holds.what].one}.` : 'That was a nice walk. Now I have work to do.'
    return n.doing === 'home' ? own ? t.has : t.home + (thing && n.ties[0].visits && cash < price ? ` I have saved ${cash} of ${price} for ${RESOURCES[thing].one}.` : '') : ''
}

/** Is before your stand, and has to do with you */
const AT_STAND: Npc['doing'][] = ['looks', 'asks', 'thinks', 'pays']

async function init() {
    const view = new GameView($<HTMLCanvasElement>('mcanvas')), sound = new Sound(), music = new Music(), canvas = view.viewer.canvas
    let game = createGame(), queue: Order[] = [], tapped = false, asked = -1, askedUntil = 0, speed = 1, note = '', noteUntil = 0
    /** The place for the stand while you choose it */
    let placing: Point | undefined
    /** At the start two companies play by themselves behind the menu: there everything can be seen */
    let showing = false
    const place = (at?: Point) => {
        placing = at
        view.ghost(at, !!at && canPlace(at.x, at.y))
    }
    const names = (i: number) => game.names[i]
    const say = (text: string) => {
        note = text
        noteUntil = performance.now() + 5000
    }

    /** With what somebody plays: words and hints fit that. A trackpad shows itself by how it scrolls */
    let plays: 'touch' | 'mouse' | 'pad' = matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse', moved = false
    const isTouch = () => plays === 'touch'
    const RIGHT = () => plays === 'pad' ? 'tap with two fingers' : 'right-click'
    /** The same sentence for a finger and for a mouse */
    const fit = (text: string) => isTouch() ? text : text.replace(/\bTap\b/g, 'Click').replace(/\btap\b/g, 'click')

    // ── the camera is yours: nothing moves it but you ────────────────────────────────────────────────────────────────
    const tall = () => canvas.clientWidth / Math.max(1, canvas.clientHeight) < 1
    /** So far you have seen no more than your own land */
    let landed = 0
    const seenNow = () => game.seen.reduce((n, o) => n + (o ? 1 : 0), 0)
    /** Your garage and the office */
    const home = () => Object.assign(view, tall() ? {x: 43.5, y: 25, zoom: 48} : {x: 37.5, y: 26.5, zoom: Math.max(34, 44 * canvas.clientHeight / canvas.clientWidth)})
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
        view.zoom = Math.max(9, Math.min(170, view.zoom * k))
        if (!at || !p) return
        view.aim()
        const q = view.ground(at.x, at.y)
        view.x += (p.x - q.x) / 1000
        view.y += (p.y - q.y) / 1000
    }
    const held = new Set<string>(), ARROWS: Record<string, [number, number]> = {ArrowLeft: [1, 0], a: [1, 0], ArrowRight: [-1, 0], d: [-1, 0], ArrowUp: [0, 1], w: [0, 1], ArrowDown: [0, -1], s: [0, -1]}
    const glide = (dt: number) => held.forEach(k => pan(ARROWS[k][0] * dt * 900, ARROWS[k][1] * dt * 900))

    // ── who you give orders to ───────────────────────────────────────────────────────────────────────────────────────
    const doer = (k: Mine): Doer | undefined => k === 'you' ? game.you : hired(game).find(w => w.id === k)
    const nameOf = (k: Mine) => k === 'you' ? 'You' : NPCS[k].name
    const chosen = () => [...view.selected]
    /** You, and nobody else */
    const isMe = () => view.selected.size === 1 && view.selected.has('you')
    const isNobody = () => !view.selected.size
    /** The one worker that is selected, and nobody else */
    const worker = () => view.selected.size === 1 ? hired(game).find(w => view.selected.has(w.id)) : undefined
    const select = (all: Mine[]) => {
        view.selected = new Set(all)
        tapped = true
        noteUntil = 0
    }
    const toggle = (k: Mine) => select(view.selected.has(k) ? chosen().filter(o => o !== k) : [...chosen(), k])
    /** You are at it, or will go on with it */
    const isWanted = (job: Job) => game.you.job === job || game.you.task?.job === job || game.you.todo.some(w => w.job === job)
    /** The role that this job belongs to */
    const roleFor = (job: Job) => (Object.keys(ROLES) as RoleId[]).find(k => ROLES[k].does.includes(job))
    const hasJob = (k: Mine, job: Job) => k === 'you' ? isWanted(job) : !!roleFor(job) && roleOf(doer(k)!) === roleFor(job) || !!doer(k)?.todo.some(w => w.job === job)
    /** Work for more than you: what goes on, and to build the stand */
    const isForAll = (job: Job) => lasts(job) || job === 'stand'
    /** Everybody who is selected shall do this. Again: they shall stop. Only one at a time can keep the stand or build it */
    const give = (job: Job, at?: Point) => {
        const one = job === 'stand', all = chosen().filter(k => k === 'you' || isForAll(job)), stop = !lasts(job) && !(FLOWS[job] as Make).stacks && all.length && all.every(k => k === 'you' ? game.you.job === job : hasJob(k, job))
        for (const k of one ? all.slice(0, 1) : all) {
            if (k !== 'you') queue.push({type: 'task', who: k, job: stop ? undefined : job, ...at})
            else if (stop) queue.push({type: 'stop', job} as Order)
            else {
                const why = canGet(game, job) ? '' : whyNot(job)
                if (why && !at && all.length < 2) say(why)
                else queue.push({type: job, ...at} as Order)
            }
        }
    }
    /** What somebody does at this point of the page */
    const jobAt = (p: Point): Job | undefined => view.onStand(game.stand, p.x, p.y) ? !isBuilt(game) ? 'stand' : can(game, {type: 'stock'}) ? 'stock' : 'tend' : view.onHeap(p.x, p.y) ? 'fetch' : view.onOffice(p.x, p.y) ? 'build' : isMe() && view.onGarage(p.x, p.y) ? 'sleep' : undefined
    /** An order for those who are selected, at a point of the page: work, a talk, or go there */
    const command = (p: Point) => {
        const job = isNobody() ? undefined : jobAt(p)
        tapped = true
        noteUntil = 0
        if (job) {
            sound.play('select')
            // who is at it already stays
            if (!chosen().every(k => hasJob(k, job))) give(job)
            view.mark(view.ground(p.x, p.y))
            return
        }
        const who = view.onNeighbour(p.x, p.y)
        if (who >= 0) {
            asked = who
            askedUntil = performance.now() + 8000
            sound.play('select')
            return
        }
        if (isNobody()) return say(fit('Nobody is selected. Tap somebody first, then say where they shall go.'))
        const to = view.ground(p.x, p.y)
        // side by side, not all on one spot
        chosen().forEach((k, i) => queue.push({type: 'go', x: to.x + (i % 3 - (i ? 1 : 0)) * 1100, y: to.y + (i / 3 | 0) * 1100, ...k === 'you' ? {} : {who: k}}))
        view.mark(to)
        sound.play('order')
    }
    let last = {at: 0, who: undefined as Mine | undefined}
    const tap = (p: Point, more = false) => {
        if (placing) {
            place(view.ground(p.x, p.y))
            sound.play('click')
            return
        }
        const mine = view.onMine(game, p.x, p.y)
        if (mine === undefined) {
            // like in every strategy game: a click on nothing selects nobody, and the right button sends them there. A finger has only one button
            if (isTouch() || !isNobody() && jobAt(p) || view.onNeighbour(p.x, p.y) >= 0) command(p)
            else {
                select([])
                askedUntil = 0
            }
            return
        }
        sound.play('select')
        const now = performance.now(), twice = mine !== 'you' && last.who === mine && now - last.at < 400
        last = {at: now, who: mine}
        // the same one again with a finger: nobody
        const same = isTouch() && view.selected.size === 1 && view.selected.has(mine)
        if (twice) select(hired(game).filter(w => !w.away).map(w => w.id))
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
        canvas.setPointerCapture(e.pointerId)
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
        if ((e.target as HTMLElement).closest?.('#routines, #help')) return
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
    /** The next one who waits for a task */
    const nextIdle = () => {
        const idle = hired(game).filter(w => !w.task && !w.away), w = idle[(idle.findIndex(o => view.selected.has(o.id)) + 1) % Math.max(1, idle.length)]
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
        } else if (k === 'Escape') placing ? place() : isNobody() ? pause() : select([])
        else if (k === '+' || k === '=') zoomBy(0.85)
        else if (k === '-') zoomBy(1 / 0.85)
        else if (k === 'h') home()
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
    const line = $('line'), bar = $('bar'), hand = document.getElementById('hand')!, again = $('again'), plan = $('plan'), bubble = $('bubble')
    const newTag = () => $('tags').appendChild(Object.assign(document.createElement('div'), {className: 'tag'}))
    const tags = HOMES.map(newTag), crewTags = Array.from({length: WORKERS.most + 1}, newTag), heapTags = HEAPS.map(newTag)
    /** From further away than this (m) names would only be in the way */
    const NEAR = 62
    /** Who sells food is not there */
    const away = () => {
        if (!knowsFood(game)) return 'You do not know anybody who sells food yet. Follow the paths and find somebody.'
        const n = grower(game), {wakes, out, sleeps} = lifeOf(n)
        return `${n.name} is not there now. Try between ${hours(wakes)} and ${hours(sleeps)}, but not from ${hours(out[0][0])} to ${hours(out[0][1])}.`
    }
    // ── skills: what you have done once, you can do from here ────────────────────────────────────────────────────────
    /** For each: which job it is, whether you can do that now, and why not */
    const SKILLS: [ResourceId, Job, () => boolean, () => string][] = ([
        ['canBuild', 'build', () => canMake(game), () => onGrass(game) >= game.places.done.length ? `There is no room for another computer. ${game.stand ? 'Put some on your stand' : 'Build a stand'} first.` : knowsHeap(game) ? 'You need an old TV for that. There are some on the scrap heap.' : MORE_HEAPS],
        ['canFetch', 'fetch', () => canMove(game, 'fetch'), () => knowsHeap(game) ? 'There is no room for more old TVs in the office.' : scrapOf(game) ? MORE_HEAPS : 'There are no old TVs left on the heaps.'],
        ['canStock', 'stock', () => can(game, {type: 'stock'}), () => !isBuilt(game) ? 'You need a stand for that.' : onGrass(game) || count(game.places.disks ?? []) ? 'Your stand is full.' : 'There is nothing to put on it. Build a computer or write a program.'],
        ['canTend', 'tend', () => can(game, {type: 'tend'}), () => isBuilt(game) && forSale(game) ? `${hired(game).find(w => w.job === 'tend')?.name ?? 'Somebody'} stands there already.` : isBuilt(game) ? 'There is nothing on your stand. Put something on it first.' : 'You need a stand for that.'],
        ['canCode', 'code', () => can(game, {type: 'code'}), () => 'There is no room for another program on the shelf.'],
        ['canDesktop', 'desktop', () => canMake(game, undefined, 'desktop'), () => onGrass(game) >= game.places.done.length ? 'There is no room for another one. Put some on your stand first.' : `For a desktop you need ${Object.keys((FLOWS.desktop as Make).takes).filter(k => k !== 'energy').map(k => RESOURCES[k as ResourceId].one).join(' and ')}.`],
        ['canWire', 'wire', () => canMake(game, undefined, 'wire'), () => game.places.cables.every(Boolean) ? 'There is no room for more cable. Put some up first.' : 'You need an old TV for that. There is copper in it.'],
        ['canConnect', 'connect', () => can(game, {type: 'connect'}), () => ROUTES.every((o, i) => isConnected(game, i) || !isFound(game, o.house)) ? ROUTES.every((_, i) => isConnected(game, i)) ? 'All homes are connected.' : 'All homes that you know are connected. Go and find more.' : 'You need a roll of cable for that. Make some from old TVs.'],
        ['canAdvance', 'advance', () => can(game, {type: 'advance'}), () => {
            const next = nextAge(game), wages = agePrice(game) - (next?.costs.cash ?? 0)
            return next ? `The ${next.name} costs ${next.costs.cash} cash${wages ? `, and you need ${wages} more to pay your workers` : ''}. You have ${cashOf(game.you)}.` : 'This is the last age so far.'
        }],
        ['canStand', 'stand', () => !!game.stand && !game.stand.open, () => 'You have a stand already, and there is no more wood for a second one.'],
        ['canHire', 'post', () => postsLeft(game) > 0, () => game.places.posts.includes(undefined) ? `${WORKERS.most} is the most that can work for you.` : 'There is no room for another job post.'],
        ['canEat', 'eat', () => can(game, {type: 'eat'}), () => foodOf(game.you) ? 'You are full.' : knowsFood(game) ? `You have no food left. ${grower(game).name} sells some.` : 'You have no food left. Find somebody who sells some.'],
        ['canBuy', 'buy', () => can(game, {type: 'buy'}), () => cashOf(game.you) < priceOf(waresOf(grower(game))) ? 'You have no cash for food.' : away()],
        ['canSleep', 'sleep', () => true, () => ''],
    ] as [ResourceId, Job, () => boolean, () => string][]).filter(([id]) => id in RESOURCES)
    const skillFor = (job?: Job) => SKILLS.find(([, j]) => j === job)
    /** What you order now, or are about to */
    const ordering = () => game.order?.what ?? game.you.todo.find(w => w.job === 'improve')?.what
    /** The picture and the name for a job */
    const signFor = (job?: Job): ResourceId | undefined => job === 'improve' ? ordering() : skillFor(job)?.[0]
    /** Why you cannot do that now */
    const whyNot = (job: Job) => {
        if (job in FLOWS && isTooHard(game, job)) return 'You are too tired for that. Rest a while, or go to sleep.'
        const o = skillFor(job)
        return o && !o[2]() ? o[3]() : ''
    }
    /** What goes into each job, and what comes out: from the tables */
    const pills = (a: Record<string, number>) => Object.entries(a).map(([k, n]) => {
        // a type with one thing in it is shown as that
        const all = things(k as What), {name} = all.length === 1 && k !== 'food' ? RESOURCES[all[0]] : TYPES[k as TypeId]
        return `<i>${icon(all[0])}${n > 0 ? n + ' ' : ''}${name}</i>`
    }).join('')
    const flowOf = (job: Job) => {
        // at the stand: each kind of thing that is there, and its price
        const kindsThere = [...new Set(game.places.stand.filter(k => !!k))] as ResourceId[]
        if (job === 'tend' && kindsThere.length) return kindsThere.map(k => `${pills({[k]: 1})} → ${pills({cash: priceOf(k)})}`).join(' &nbsp; ')
        if (job === 'advance') return `${pills(nextAge(game)?.costs as Record<string, number> ?? {})} → ${nextAge(game)?.name ?? ''}`
        if (job === 'improve' && ordering()) return `${pills({cash: priceOf(ordering()!)})} → ${RESOURCES[ordering()!].says}`
        const f = FLOWS[job] as Flow
        return f.kind === 'move' ? `${pills({[f.what]: 0})} ${PLACES[f.from].name} → ${PLACES[f.to].name}` : `${pills(f.takes as Record<string, number>)} → ${Object.keys(f.gives).length ? pills(f.gives as Record<string, number>) : f.does}`
    }
    const skillOf = (job: Job) => RESOURCES[signFor(job)!].name
    const isNow = (id: RoleId) => (ROLES[id].age ?? 0) <= game.age
    /** What is missing for a role: one sentence, and who can help */
    const LACKS: Record<RoleId, () => string> = {
        collector: () => canMove(game, 'fetch') ? '' : count(game.places.parts) === game.places.parts.length ? 'The shelves are full of old TVs. More builders would use them up.' : knowsHeap(game) || scrapOf(game) ? MORE_HEAPS : 'There are no old TVs left on the heaps.',
        programmer: () => 'The shelf is full of programs. More builders would use them up.',
        builder: () => onGrass(game) >= game.places.done.length ? game.stand ? 'The office is full of computers. Somebody has to sell them.' : 'The office is full of computers. Build a stand to sell them.' : !tvsOf(game) ? 'There are no old TVs in the office. A collector brings some.' : 'There are too few programs. A programmer writes some.',
        seller: () => !isBuilt(game) ? 'You need a stand first.' : onGrass(game) || forSale(game) ? 'Somebody sells there already, and the stand is full.' : 'There are no computers to sell. A builder makes some.',
        layer: () => tvsOf(game) ? 'All homes that you know are connected. Go and find more.' : 'There is no copper for cable. A collector brings old TVs.',
    }
    const roleName = (u: Doer) => roleOf(u) ? ROLES[roleOf(u)!].name : ''
    /** Why their task cannot go on */
    const waitsFor = (u: Doer) => !u.task ? '' : u.worn || isTooHard(game, u.task.job, u) ? u === game.you ? 'You rest until you have more energy.' : 'They rest until they have more energy.' : LACKS[roleOf(u)!]()
    /** With no food and hardly anything left in you: what is about to happen */
    const danger = () => {
        const left = Math.ceil(fedOf(game.you) / -(trait('fed', 'perHour') as number))
        if (foodOf(game.you) || left > 6) return ''
        return `You have no food left. In ${left === 1 ? 'an hour' : `${left} hours`} the game is over! ${whyNot('buy') || 'Buy some now.'}`
    }
    /** Not enough for what the workers get at the end of the day */
    const wagesDue = () => {
        const due = game.workers.filter(w => !w.quits && !w.paid).length * FLOWS.shop.gives.cash!, hour = hourOf(game)
        return due && hour > 11 && hour < 18 && cashOf(game.you) < due ? `Your workers get ${due} cash this evening, and you have ${cashOf(game.you)}. Who gets nothing two days in a row leaves.` : ''
    }
    /** How it ended */
    const ending = () => {
        const today = Math.floor(clock(game) / DAY) + 1, sold = game.npcs.reduce((n, o) => n + amount(o.has, 'computers') + amount(o.has, 'programs'), 0)
        return `The game is over. You had no food left, and your food level was 0. You made it to day ${today} and sold ${sold || 'nothing'}${sold ? sold === 1 ? ' thing' : ' things' : ''}.`
    }
    // ── you and those who work for you: a button each, to select them ────────────────────────────────────────────────
    const ALSO: Partial<Record<Job, string>> = {come: 'Comes to the office', lunch: 'Eats lunch', shop: 'Is out shopping', leave: 'Goes home'}
    const doingOf = (w: Worker) => w.away ? `At home, back at ${WORKDAY[0].when.at}:00` : w.job && ALSO[w.job] || (w.job ? skillOf(w.job) : w.task ? 'Waits' : 'Has no role yet')
    /** Job posts that are there, or that you are about to put up */
    const notices = () => count(game.places.posts) + game.you.todo.filter(w => w.job === 'post').length
    const whyNoHire = () => game.over ? 'The game is over.' : !amount(game.you.has, 'canHire') && !game.you.open.includes('canHire') ? `You can hire once you have ${(trait('canHire', 'opens')![0] as {to: number}).to} cash. Then a worker costs ${FLOWS.shop.gives.cash} a day.` : postsLeft(game) > 0 ? '' : 'Enough job posts are up. Wait until somebody comes.'
    const crew = $('team')
    crew.onclick = e => {
        const id = (e.target as HTMLElement).closest('button')?.dataset.id, k = id === 'you' ? 'you' : Number(id), u = id && id !== 'all' ? doer(k) : undefined
        if (!id) return
        sound.play('select')
        if (id === 'hire') {
            const why = whyNoHire()
            if (why) return say(why)
            tapped = true
            queue.push({type: 'post'})
            return say(`You put up a job post beside your path. Somebody without work will see it and start here, for ${FLOWS.shop.gives.cash} cash a day.`)
        }
        if (id === 'all') return select(hired(game).map(w => w.id))
        // already selected: look at them
        if (u && view.selected.has(k) && view.selected.size === 1) lookAt(u)
        if ((e as MouseEvent).shiftKey) toggle(k)
        else select([k])
    }
    /** Since when each worker has a task that cannot be done now, and when that was last said */
    const idleSince = new Map<number, number>()
    let saidIdle = -1e9
    const isIdle = (w: Worker) => performance.now() - (idleSince.get(w.id) ?? Infinity) > 2500
    const watchIdle = () => {
        for (const w of hired(game)) {
            if (w.away || w.job || !w.task || menu.screen || phaseAt(hourOf(game))) idleSince.delete(w.id)
            else if (!idleSince.has(w.id)) idleSince.set(w.id, performance.now())
        }
        const w = hired(game).find(isIdle)
        if (!w || performance.now() - saidIdle < 40000) return
        saidIdle = performance.now()
        say(`${w.name} has nothing to do. ${LACKS[roleOf(w)!]()}`)
    }
    const SIGNS: Record<RoleId, ResourceId> = {collector: 'canFetch', programmer: 'canCode', builder: 'canBuild', seller: 'canTend', layer: 'canConnect'}
    const signOf = (u?: Doer) => u && roleOf(u) ? icon(SIGNS[roleOf(u)!]) : ''
    const showTeam = () => {
        watchIdle()
        // who does not work for you any more is not selected any more
        if (chosen().some(k => !doer(k))) select(chosen().filter(k => doer(k)))
        const all = hired(game), {you} = game, on = (k: Mine) => view.selected.has(k) ? 'on' : ''
        writeButtons(crew, `<button type="button" data-id="you" class="${on('you')}" aria-pressed="${view.selected.has('you')}">${icon('worker')}<span>You</span>${you.asleep ? icon('canSleep') : signOf(you)}</button>${all.map(w => `<button type="button" data-id="${w.id}" class="${on(w.id)} ${w.task && !isIdle(w) ? '' : 'free'} ${w.away ? 'gone' : ''}" aria-pressed="${view.selected.has(w.id)}">${icon('worker')}<span>${w.name}</span>${signOf(w) || '<em>?</em>'}${isIdle(w) ? '<em>!</em>' : ''}</button>`).join('')}${all.length > 1 ? '<button type="button" data-id="all"><span>All workers</span></button>' : ''}${all.length < WORKERS.most ? `<button type="button" data-id="hire" class="${whyNoHire() ? 'later' : ''}"><span>+ Hire</span>${notices() ? `<small>${notices()} ${notices() > 1 ? 'posts' : 'post'} up</small>` : ''}</button>` : ''}`)
    }
    /** Who is selected: their levels, or who they are when there are several */
    const showWho = () => {
        const all = chosen(), one = all.length === 1 ? doer(all[0]) : undefined, card = $('who')
        $('body').hidden = !one
        $('none').hidden = isNobody()
        if (isNobody()) return write(card, '<b>Nobody is selected</b>')
        if (!one) return write(card, `<b>${all.length} selected</b>${all.map(k => `<i>${icon('worker')}${nameOf(k)}${signOf(doer(k))}</i>`).join('')}`)
        write(card, `<b>${nameOf(all[0])}</b>${roleOf(one) ? `<i>${icon(SIGNS[roleOf(one)!])}${roleName(one)}</i>` : ''}${isMe() ? hired(game).length ? `<i>${icon('cash')}${wagesOf(game)} a day for your workers</i>` : '' : purse(one)}`)
        for (const [id, value, half, slow] of [['fed', fedOf(one), wantsMeal(one), `work ${speedOf(one)}`], ['energy', energyOf(one), energyOf(one) < 50, `walk ${Math.round(walkSpeed(one) * 100)}%`]] as const) {
            const scale = $(id), low = isLow(one, id)
            scale.className = low ? 'low' : half ? 'half' : ''
            scale.querySelector('u')!.style.width = value + '%'
            write(scale.querySelector('span')!, `${Math.round(value)}${low ? `, ${slow}` : ''}`)
        }
    }
    let shownJob: string | undefined
    /** The job of who is selected, and which of its steps */
    const showJob = () => {
        const u = worker() ?? (isMe() ? game.you : undefined), card = $('now')
        card.hidden = !u || !!placing || !tapped || !!game.over
        if (!u) return void (shownJob = undefined)
        const {job, task} = u, skill = signFor(job), key = `${chosen()[0]} ${job}`, me = u === game.you
        if (key !== shownJob) {
            shownJob = key
            // what was said before is over
            if (job && me) noteUntil = 0
            card.className = job && skill ? '' : 'idle'
            card.innerHTML = job && skill ? `<div>${icon(skill)}<b>${RESOURCES[skill].name}</b><span>${flowOf(job)}</span><em hidden></em></div><ol>${PLANS[job].map(([name]) => `<li>${name}</li>`).join('')}</ol>` : '<div><b></b></div>'
        }
        const by = card.querySelector<HTMLElement>('div > em'), routine = me ? game.you.routine : undefined
        if (by) {
            // why, and what comes after it
            const then = task && roleOf(u) !== (job && roleFor(job)) ? `then ${small(roleName(u))} again` : '', text = [routine && `Routine: ${small(whenOf(ROUTINES[routine]))}`, then].filter(Boolean).join(', ')
            by.hidden = !text
            if (by.textContent !== text) by.textContent = text
        }
        if (job && skill) card.querySelectorAll('li').forEach((el, i) => {
            const at = stepOf(game, job, u), is = i < at ? 'done' : i === at ? 'at' : ''
            if (el.className !== is) el.className = is
        })
        else {
            const idle = !me ? doingOf(u as Worker) : u.path.length ? 'Walking' : task ? `${roleName(u)}: waits. ${LACKS[roleOf(u)!]()}` : 'Waiting for you to choose'
            if (card.textContent !== idle) card.querySelector('b')!.textContent = idle
        }
    }
    /** What somebody can be: a picture each */
    const roleButtons = (Object.keys(ROLES) as RoleId[]).map(id => {
        const {name, says: does} = ROLES[id], box = $('skills').appendChild(Object.assign(document.createElement('div'), {hidden: true, className: 'role'}))
        const main = Object.assign(document.createElement('button'), {type: 'button', className: 'paper', id: 'be-' + id, title: does, innerHTML: `${icon(SIGNS[id])}<span>${name}</span>`, onclick: () => {
            sound.play('order')
            tapped = true
            place()
            for (const k of chosen()) queue.push(k === 'you' ? {type: ROLES[id].does[0]} as Order : {type: 'task', who: k, job: ROLES[id].does[0]})
            say(`${chosen().length > 1 ? `${name} for ${chosen().length}` : name}: ${does}`)
        }})
        box.append(main)
        return {id, box, main}
    })
    const showRoles = () => roleButtons.forEach(({id, box, main}) => {
        const on = !isNobody() && chosen().every(k => doer(k) && roleOf(doer(k)!) === id)
        box.hidden = isNobody() || !isNow(id)
        main.classList.toggle('on', on)
        main.setAttribute('aria-pressed', String(on))
    })
    const skillButtons = SKILLS.map(([id, job]) => {
        const {name} = RESOURCES[id], box = $('skills').appendChild(Object.assign(document.createElement('div'), {hidden: true})), times = document.createElement('b')
        const main = Object.assign(document.createElement('button'), {type: 'button', className: 'paper', id: 'do-' + job, innerHTML: `${icon(id)}<span>${name}</span>`, onclick: () => {
            sound.play('select')
            tapped = true
            place()
            noteUntil = 0
            give(job)
        }})
        box.append(main, times)
        return {box, main, times}
    })
    /** Improvements that can be had: a picture each, with the price */
    const betterButtons = BETTER.map(k => {
        const {name, says: use} = RESOURCES[k], box = $('skills').appendChild(Object.assign(document.createElement('div'), {hidden: true, className: 'better'})), cost = Object.assign(document.createElement('b'), {textContent: String(priceOf(k))})
        const main = Object.assign(document.createElement('button'), {type: 'button', className: 'paper', id: 'do-' + k, title: use, innerHTML: `${icon(k)}<span>${name}</span>`, onclick: () => {
            sound.play('select')
            place()
            noteUntil = 0
            if (cashOf(game.you) < priceOf(k)) return say(`${name}: ${use} It costs ${priceOf(k)} cash, and you have ${cashOf(game.you)}.`)
            queue.push({type: 'improve', what: k})
        }})
        box.append(main, cost)
        return [k, box, main] as const
    })
    /** Not before you can pay for one: then it stays */
    let offered = new Set<ResourceId>()
    const showBetter = () => {
        const all = betterNow(game), now = ordering()
        for (const k of all) if (game.earned && cashOf(game.you) >= priceOf(k)) offered.add(k)
        for (const [k, box, main] of betterButtons) {
            box.hidden = !isMe() || !all.includes(k) || !offered.has(k)
            main.classList.toggle('off', now !== k && cashOf(game.you) < priceOf(k))
            main.classList.toggle('on', now === k)
        }
    }
    let known = new Set<ResourceId>()
    $('none').onclick = () => {
        sound.play('select')
        select([])
    }
    /** What those who are selected can do: which of it now, and which your body asks for */
    const showSkills = (due?: ResourceId) => SKILLS.forEach(([id, job, now], i) => {
        const {box, main, times} = skillButtons[i], n = amount(game.you.has, id), has = (!!n || game.you.open.includes(id)) && (job !== 'advance' || !!nextAge(game)), me = isMe(), all = chosen(), on = me ? game.you.job === job : all.every(k => hasJob(k, job)), label = me && n ? String(n) : ''
        if (n && !known.has(id)) {
            known.add(id)
            // those that open tell more about themselves
            if (!game.you.open.includes(id) && !lasts(job)) {
                say(`New skill: ${small(RESOURCES[id].name)}. Its picture is at the bottom left now.`)
                sound.play('won')
            }
        }
        // what goes on and on belongs to a role
        box.hidden = !has || !me || lasts(job)
        main.classList.toggle('due', me && id === due)
        main.classList.toggle('off', !on && !now())
        main.classList.toggle('on', on)
        main.setAttribute('aria-pressed', String(on))
        if (times.textContent !== label) times.textContent = label
    })
    // ── routines: what you do by yourself ────────────────────────────────────────────────────────────────────────────
    const auto = $('auto'), panel = $('routines'), ids = Object.keys(ROUTINES) as RoutineId[]
    /** What begins it and what you do then, as pictures and in words */
    const routineOf = (id: RoutineId) => {
        const o = ROUTINES[id], {when, does} = o, skill = skillFor(does as Job)?.[0]
        const [sign, short] = 'at' in when ? ['clock', `${when.at}:00`] as const : 'low' in when ? [things(when.low)[0], String(when.to)] as const : ['question', ''] as const
        return {short: `${icon(sign)}<span>${short}</span>→${icon(skill ?? 'say')}`, when: whenOf(o), does: skill ? RESOURCES[skill].name : 'Say the best answer'}
    }
    auto.onclick = () => {
        sound.play('select')
        panel.hidden = false
    }
    /** You have done something by yourself: from then on you see the routines */
    let routines = false
    const hide = () => {
        panel.hidden = true
    }
    let shownRoutines = ''
    const showRoutines = () => {
        const mine = game.you.routines, cannot = stuck(game), key = JSON.stringify([ids.map(k => mine[k]?.on), game.you.routine, cannot])
        if (key === shownRoutines) return
        shownRoutines = key
        const state = (k: RoutineId) => !mine[k]!.on ? 'paused' : game.you.routine === k ? 'now' : cannot.includes(k) ? 'stuck' : '', own_ = ids.filter(k => mine[k]), gone = game.you.known.filter(k => !mine[k])
        auto.innerHTML = `<b>Routines</b>${own_.map(k => `<i class="${state(k)}">${routineOf(k).short}</i>`).join('')}<small>${own_.filter(k => mine[k]!.on).length} on${cannot.length ? `, ${cannot.length} cannot start` : ''}</small>`
        const row = (k: RoutineId, buttons: string) => `<li class="${mine[k] ? state(k) : ''}"><i>${routineOf(k).short}</i><p><b>${routineOf(k).when}</b>${routineOf(k).does}</p><div>${buttons}</div></li>`
        const does = (k: RoutineId, set: string, text: string) => `<button type="button" data-id="${k}" data-set="${set}" aria-label="${text}: ${routineOf(k).when}, ${small(routineOf(k).does)}">${text}</button>`
        panel.innerHTML = `<header><b>Routines</b><button type="button" data-set="close">Close</button></header><p>You do these by yourself, and then go on with your task. While a level is 0, that comes before what you tap. To change that, pause it.</p><ul>${own_.map(k => row(k, mine[k]!.on ? does(k, 'pause', 'Pause') + does(k, 'remove', 'Remove') : does(k, 'on', 'Go on') + does(k, 'remove', 'Remove'))).join('')}</ul>${gone.length ? `<b>Removed</b><ul>${gone.map(k => row(k, does(k, 'on', 'Add'))).join('')}</ul>` : ''}`
    }
    panel.onclick = e => {
        const {id, set} = (e.target as HTMLElement).closest('button')?.dataset ?? {}
        if (!set) return
        sound.play('select')
        if (set === 'close') hide()
        else queue.push({type: 'routine', id, set} as Order)
    }
    /** What you can say to who asks, one button each */
    const answers = $('answers')
    let shown = ''
    const showAnswers = () => {
        const n = placing || isOn(game, 'answer') || !isMine(game) ? undefined : asking(game)[0], q = n && questionOf(n), key = q ? n.name + q.answers.join() : ''
        answers.hidden = !q
        document.body.classList.toggle('asked', !!q)
        document.body.classList.toggle('talks', game.npcs.some(o => o.shop === 0 && AT_STAND.includes(o.doing)))
        if (key === shown) return
        shown = key
        answers.replaceChildren(...(q?.answers ?? []).map((textContent, choice) => {
            const el = Object.assign(document.createElement('button'), {type: 'button', className: 'big', textContent})
            el.onclick = () => queue.push({type: 'answer', to: n!.id, choice})
            return el
        }))
    }
    /** A place where the stand fits, near the first people that you have found */
    const nearPeople = (): Point => {
        const o = HOMES.find((h, i) => NPCS[i].building !== 'quarters' && isFound(game, h.house))!.house, to = {x: o.x - 4000, y: o.y + o.h + 9000}
        let best = to, d = Infinity
        for (let x = to.x - 20000; x <= to.x + 26000; x += 1000) for (let y = to.y - 14000; y <= to.y + 12000; y += 1000) {
            const e = (x - to.x) ** 2 + (y - to.y) ** 2
            if (e >= d || !canPlace(x, y)) continue
            d = e
            best = {x, y}
        }
        return best
    }
    plan.onclick = () => {
        sound.play('select')
        if (!placing) {
            const at = nearPeople()
            lookAt(at)
            return place(at)
        }
        if (!canPlace(placing.x, placing.y)) return
        if (isNobody()) select(['you'])
        give('stand', placing)
        place()
    }
    $('later').onclick = () => place()
    const put = (el: HTMLElement, p: Point) => {
        // on the page, whole
        const half = el.offsetWidth / 2 + 8, x = Math.max(half, Math.min(innerWidth - half, p.x)), y = Math.max(el.offsetHeight + 90, p.y)
        el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`
    }
    /** What is yours, in your pocket or on your ground. These always show, the others when there are some */
    const ALWAYS: ResourceId[] = ['cash', 'apples', 'computer', 'tv'], have = [...ALWAYS, ...things('goods').filter(k => !ALWAYS.includes(k)), 'post' as const].map(k => {
        const el = $('have').appendChild(Object.assign(document.createElement('button'), {type: 'button', title: RESOURCES[k].name}))
        el.innerHTML = icon(k) + '<b></b>'
        el.onclick = () => {
            sound.play('select')
            say(`${RESOURCES[k].name}: you have ${yours(game, k)}.`)
        }
        return [k, el] as const
    })
    for (const k of ['fed', 'energy'] as const) $(k).insertAdjacentHTML('afterbegin', icon(k))
    const showHave = () => have.forEach(([k, el]) => {
        const n = String(yours(game, k)), b = el.lastElementChild!
        el.hidden = n === '0' && !ALWAYS.includes(k)
        if (b.textContent === n) return
        b.textContent = n
        el.setAttribute('aria-label', `${RESOURCES[k].name}: ${n}`)
    })
    /** The same for somebody else, beside their name: a picture and a number each */
    const purse = (p: Person, food = true) => `${icon('cash')}${cashOf(p)}${food ? icon('apples') + foodOf(p) : ''}`
    const write = (el: Element, html: string) => {
        if (el.getAttribute('data-says') === html) return
        el.setAttribute('data-says', html)
        el.innerHTML = html
    }
    /** The same for a list of buttons that stay: a click is not lost when one of them changes in that moment */
    const writeButtons = (el: Element, html: string) => {
        if (el.getAttribute('data-says') === html) return
        el.setAttribute('data-says', html)
        const next = Object.assign(document.createElement('template'), {innerHTML: html}).content.children, idsOf = (all: HTMLCollection) => [...all].map(o => (o as HTMLElement).dataset.id).join()
        if (idsOf(next) !== idsOf(el.children)) return void el.replaceChildren(...next)
        ;[...next].forEach((o, i) => {
            const b = el.children[i]
            for (const {name, value} of o.attributes) if (b.getAttribute(name) !== value) b.setAttribute(name, value)
            if (b.innerHTML !== o.innerHTML) b.innerHTML = o.innerHTML
        })
    }
    const forWorker = (w: Worker) => w.away ? 'They come back in the morning.' : !w.task ? `What shall ${w.name} be? Tap a picture on the left.` : w.job && !ALSO[w.job] ? `${roleName(w)}: ${ROLES[roleOf(w)!].says} Tap another picture to change that.` : w.job ? `Then they are a ${small(roleName(w))} again.` : waitsFor(w)
    const letGo = $('letgo')
    letGo.onclick = () => {
        sound.play('select')
        queue.push({type: 'dismiss', who: worker()!.id})
        select([])
    }
    const show = (time: number) => {
        showTeam()
        showWho()
        // not a choice for the first minutes
        letGo.hidden = !worker() || !!placing || !!game.over || game.age < 1
        const w = worker(), nobody = isNobody(), me = isMe() || nobody, {you} = game, news = time * 1000 < noteUntil, fits = !!placing && canPlace(placing.x, placing.y)
        const text = game.over ? ending() : placing ? 'Where should your stand be? Tap a place. People see it when they walk past, so near a path is good.' : !speed ? 'Paused. Move the slider to go on.' : news ? note :
            !tapped ? 'This is your land: your garage, your office, and your four workers. Each has a role. Tap one of them.' : w ? forWorker(w) : !me ? 'What shall they be? Tap a picture on the left.' :
                danger() || wagesDue() || (you.task && !you.job && !you.path.length ? waitsFor(you) : '') || says(game)
        if (line.textContent !== fit(text)) line.textContent = fit(text)
        showHave()
        // or how long somebody still waits for what you say
        const at = w ?? you, t = game.tables[at.table], asks = isOn(game, 'answer') || !isMine(game) ? undefined : asking(game)[0]
        const part = asks ? timeLeft(asks) : !w && !me ? 0 : at.job === 'stand' ? progress(game.stand?.work) : at.job === 'advance' ? progress(game.plan) : at.job === 'connect' ? progress(t.poles) : at.job === 'improve' ? progress(game.order?.work) : at.job !== 'build' && at.job !== 'desktop' && at.job !== 'wire' && at.job !== 'code' ? 0 : t.ready ? 1 : progress(t.work)
        bar.hidden = !part || !!game.over
        ;(bar.firstElementChild as HTMLElement).style.width = part * 100 + '%'
        showAnswers()
        const hour = hourOf(game)
        $('clock').textContent = `${AGES[game.age].name} · Day ${daysNow()}, ${hours(hour)}`
        showPhase(hour)
        plan.hidden = !!game.over || !!game.stand || !onGrass(game) || !knowsPeople(game)
        const does = !placing ? 'Build a stand' : fits ? 'Build it here' : 'It does not fit here'
        if (plan.textContent !== does) plan.textContent = does
        plan.toggleAttribute('disabled', !!placing && !fits)
        $('later').hidden = !placing
        again.hidden = !game.over
        // the hand shows how it goes: first somebody, then what they shall do
        const idle = hired(game).find(o => !o.task && !o.away), to = game.over || placing || !speed || team(game).some(o => o.task || o.todo.length) || !idle ? undefined : nobody || !tapped || me && !game.stand ? view.over(idle, 1.2) : w === idle ? view.page(TABLES[w.table].x, TABLES[w.table].y, 1) : undefined
        hand.toggleAttribute('hidden', !to || to.x < 20 || to.x > innerWidth - 40 || to.y > $('deck').getBoundingClientRect().top - 30)
        if (to) hand.style.transform = `translate(${to.x - 20}px, ${to.y + Math.abs(Math.sin(time * 4)) * 14}px)`
        document.body.classList.toggle('over', !!game.over)
        // what your body asks for
        showRoles()
        showSkills(foodOf(you) < 2 && can(game, {type: 'buy'}) && you.job !== 'buy' ? 'canBuy' : foodOf(you) && wantsMeal(you) && you.job !== 'eat' ? 'canEat' : (hour >= 21 || hour < 5 || isLow(you, 'energy')) && you.job !== 'sleep' ? 'canSleep' : undefined)
        showBetter()
        $('skills').hidden = isNobody()
        showRace()
        showJob()
        showRoutines()
        // each of these is there from the time that it is of use
        auto.hidden = !routines || !panel.hidden
        map.hidden = seenNow() < landed + 60
        showMap(time)
        showHint(time)
        findsPlaces()
        const next = game.over || placing ? undefined : goalNow(), goal = $('goal')
        goal.hidden = !next
        if (next) write(goal, `<b>Next</b> ${next}`)
        // everybody's name and cash; and one of them speaks: who you tapped, else who is in the yard for a computer
        const heard = time * 1000 < askedUntil ? asked : -1, speaks = heard >= 0 && talk(game.npcs[heard], true) ? heard : placing ? -1 : AT_STAND.map(d => game.npcs.findIndex(n => n.shop === 0 && n.doing === d)).sort((a, b) => b - a)[0]
        game.npcs.forEach((n, i) => {
            const p = view.over(i, n.doing === 'home' && NPCS[n.id].seat === 'sits' ? 2.3 : 2.7)
            // only who is at your stand has a name over them. Tap the others
            tags[i].hidden = i === speaks || !view.shows(i) || n.spot < 0 && !AT_STAND.includes(n.doing) || view.zoom > NEAR || p.x < -80 || p.y < -20 || p.x > innerWidth + 80 || p.y > innerHeight + 60
            if (tags[i].hidden) return
            write(tags[i], n.name + purse(n))
            tags[i].style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`
        })
        crewTags.forEach((el, i) => {
            const u = team(game).filter(o => o === game.you ? !game.you.asleep : !(o as Worker).away)[i], k: Mine = u === game.you ? 'you' : (u as Worker)?.id
            // from far away only who is selected
            el.hidden = !u || view.zoom > NEAR && !view.selected.has(k)
            if (el.hidden) return
            write(el, nameOf(k) + (signOf(u) || (k === 'you' ? '' : ' ?')))
            el.className = `tag crew${view.selected.has(k) ? ' chosen' : ''}`
            const p = view.over(k === 'you' ? k : u as Worker, 2.7)
            el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`
        })
        heapTags.forEach((el, k) => {
            const o = HEAPS[k], h = view.page(o.x + o.w / 2, o.y + o.h / 2, 2.6), n = count(game.places.heap.slice(k * EACH, (k + 1) * EACH))
            write(el, `Scrap heap${icon('tv')}${n}`)
            el.style.transform = `translate(${h.x}px, ${h.y}px) translate(-50%, -100%)`
            el.hidden = view.zoom > NEAR || !isFound(game, o)
        })
        bubble.hidden = speaks < 0
        if (speaks < 0) return
        const n = game.npcs[speaks], friend = game.npcs[n.goal?.who ?? -1], words = talk(n, speaks === heard, !!friend && owns(friend, 'computers')), now = day(n, game), nowEl = $('day')
        if (nowEl.textContent !== now) nowEl.textContent = now
        // to you they talk, and that is enough to read
        nowEl.hidden = AT_STAND.includes(n.doing)
        write(bubble.firstElementChild!, n.name + purse(n))
        if (bubble.lastElementChild!.textContent !== words) {
            bubble.lastElementChild!.textContent = words
        }
        // at the stand from below, so that one still sees the sign, unless there is no room
        const feet = view.over(speaks, -0.25), below = n.spot >= 0 && feet.y + bubble.offsetHeight + 16 < $('deck').getBoundingClientRect().top
        bubble.classList.toggle('below', below)
        put(bubble, below ? {x: feet.x, y: feet.y + bubble.offsetHeight + 12} : view.over(speaks, n.doing === 'home' && NPCS[n.id].seat === 'sits' ? 2.3 : 2.7))
    }
    /** What somebody just earned rises over them */
    const rise = (who: 'you' | number, text: string) => {
        const el = $('tags').appendChild(Object.assign(document.createElement('div'), {className: 'plus', textContent: text})), p = view.over(who, 3.3)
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
            report.innerHTML = `<h2>Day ${daysNow()} is over</h2><ul><li>${icon('cash')}<b>+${earned}</b> cash, ${deals === 1 ? '1 thing' : `${deals} things`} sold</li><li>${icon('worker')}<b>−${hired(game).length * FLOWS.shop.gives.cash!}</b> cash for your workers</li>${what}${got ? `<li>${icon('tv')}<b>${got}</b> old TVs brought in</li>` : ''}</ul>`
            report.hidden = false
        } else report.hidden = true
        if (!at) {
            sound.play('order')
            say(`Day ${daysNow()}. Work begins.`)
        }
    }
    /** How it stands between the companies: once there is a race */
    const race = $('race')
    const showRace = () => {
        const all = sides(game).filter(c => !c.over || c.side === 0)
        race.hidden = all.length < 2 || !all.some(c => c.age) && !isFound(game, BASES[1].garage)
        if (race.hidden) return
        write(race, all.map(c => `<div style="--c:${COLORS[c.side][0]}"><b>${names(c.side).replace(/</g, '&lt;')}</b><span>${AGES[c.age].name}</span><i><u style="width:${Math.min(100, online(c) / ONLINE.wins * 100)}%"></u></i><em>${c.won ? `${online(c)} online, won` : `${online(c)} of ${ONLINE.wins} online`}</em></div>`).join(''))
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
        else if (e === 'over') {
            sound.play('won')
            say(`${names(c.side)} has closed. You have the field for yourself now.`)
        }
    }
    let had = new Set<ResourceId>(), toldOnce = false
    const daysNow = () => Math.floor(clock(game) / DAY) + 1
    const finish = (won: boolean) => {
        sound.play(won ? 'won' : 'lost')
        place()
        hide()
        const all = sides(game).filter(c => c.side === 0 || game.level !== 'alone'), days = daysNow(), first = won && !!game.won && menu.record(game.level, days)
        const homes = (c: Game) => NETS[c.side].routes.filter((_, i) => lineOf(game, i) === c.side).length
        const result: Result = {
            won, goesOn: !game.over, rows: ['People online', 'Buildings connected', 'Things sold', 'Cash earned'],
            title: won ? 'You built the internet!' : game.over ? 'Nothing left to eat' : `${names(1)} was faster`,
            text: won ? `${online(game)} people are online, ${days === 1 ? 'on the first day' : `after ${days} days`}. It began with one garage and four workers.${first ? ' That is your best game so far.' : ''}` : game.over ? `You had no food left, and nothing left in you. You made it to day ${days}. Buy apples in time, or leave it to your routine.` : `${online(sides(game)[1])} people are online with them, ${days === 1 ? 'on the first day' : `after ${days} days`}. Next time get your desktops out earlier, and connect the blocks of flats first.`,
            companies: all.map(c => ({name: names(c.side), color: ['#3fd0cf', '#ff8a5a'][c.side], values: [online(c), homes(c), c.deals, c.earned], line: [...game.log.map(o => o[c.side]?.[0] ?? 0), c.earned]})),
        }
        setTimeout(() => menu.show('end', result), won ? 1600 : 600)
    }
    const react = (e: GameEvent) => {
        if (e === 'routine' || e === 'added' || e === 'skipped') routines = true
        if (e === 'made') sound.play('free')
        else if (e === 'stand' || e === 'put' && game.you.job !== 'fetch') sound.play('hire')
        else if (e === 'age') {
            sound.play('won')
            const {name, news} = AGES[game.age], banner = $('banner')
            banner.innerHTML = `<b>${name}</b><span>${news}</span><button type="button" class="big">Go on</button>`
            banner.hidden = false
            // the picture shows what is new
        } else if (e === 'online') {
            sound.play('won')
            const n = online(game)
            say(`A home is connected! ${n ? `${n === 1 ? '1 person is online now, and pays' : n + ' people are online now, and pay'} you every morning.` : 'Who buys a desktop there is online, and pays you every morning.'}`)
        } else if (e === 'bill') {
            sound.play('sale')
            rise('you', `+${game.bill}`)
        } else if (e === 'told') {
            // once is enough: after that one knows
            if (!toldOnce) say('Your people tell everybody they meet about your stand. Send somebody to all the houses that you find!')
            toldOnce = true
        } else if (e === 'won') finish(true)
        else if (e === 'better') {
            sound.play('won')
            const k = BETTER.filter(o => amount(game.you.has, o)).find(o => !had.has(o))
            if (k) say(`${RESOURCES[k].name}: ${RESOURCES[k].says}`)
            had = new Set(BETTER.filter(o => amount(game.you.has, o)))
        } else if (e === 'asks') sound.play('order')
        else if (e === 'good') sound.play('hire')
        else if (e === 'poor') sound.play('lost')
        else if (e === 'tired') sound.play('lost')
        else if (e === 'over') {
            finish(false)
        } else if (e === 'skipped') {
            const o = ROUTINES[game.you.skipped!], skill = skillFor(o.does as Job)
            if (skill) say(`Your routine ${small(whenOf(o))} was to ${small(RESOURCES[skill[0]].name)}. ${skill[3]()}`)
        } else if (e === 'opened') {
            sound.play('won')
            say({
                canEat: 'You are getting hungry. From now on you can eat, whenever you want.', canSleep: 'It is late. From now on you can go to bed in your garage.', canAdvance: `You have earned a lot. For ${AGES[1]?.costs.cash} cash you can get to the next age. Select yourself to do it.`, canBuy: 'Somebody here sells food. From now on you can buy some.',
                canHire: 'You have earned some cash. From now on you can hire more workers: each tap puts up one job post beside your path.',
            }[game.you.open[game.you.open.length - 1] as string] ?? '')
        } else if (e === 'hired') {
            sound.play('won')
            say(`${hired(game)[hired(game).length - 1].name} works for you now, for ${FLOWS.shop.gives.cash} cash a day. Together that is ${wagesOf(game)} a day. Tap them, and give them a task.`)
        } else if (e === 'paid') rise('you', `−${FLOWS.shop.gives.cash}`)
        else if (e === 'owes') {
            sound.play('lost')
            say('You have no cash for your workers today. They come once more. If they get nothing tomorrow either, they leave.')
        } else if (e === 'quit') {
            sound.play('lost')
            say('A worker got nothing for two days, and does not come back.')
        } else if (e === 'added') {
            const k = game.you.known[game.you.known.length - 1], {when, does} = routineOf(k)
            say(`New routine: ${small(when)}, ${small(does)}. You can pause or remove it.`)
        } else if (e === 'sold') {
            sound.play('sale')
            rise('you', `+${game.sold!.cash}`)
            have[0][1].classList.add('got')
            setTimeout(() => have[0][1].classList.remove('got'), 900)
        } else if (e === 'bought') sound.play('sale')
        else if (e === 'away') {
            say(away())
        } else if (e === 'awake') sound.play('hire')
        else if (!['empty', 'ate', 'left', 'trade', 'home'].includes(e)) sound.play('click')
    }
    // ── one thing after the other ────────────────────────────────────────────────────────────────────────────────────
    /** What comes next at the beginning: until it is so. Who has done all of it knows how it goes */
    const GOALS: [() => string, () => boolean][] = [
        [() => `Look around: ${isTouch() ? 'drag with a finger' : 'move two fingers on the trackpad, or drag with the right mouse button'}`, () => moved],
        [() => 'Tap a worker, and see what they are', () => !!worker() || isBuilt(game)],
        [() => 'Tap yourself to select you', () => isMe() || knowsPeople(game)],
        [() => isNobody() ? 'Tap yourself to select you' : `Follow the path off your land: ${isTouch() ? 'tap' : RIGHT()} where you want to go`, () => knowsPeople(game)],
        [() => 'Build a stand near them', () => isBuilt(game)],
        [() => 'Now your seller has a place to sell. Wait for somebody to come past', () => !!game.sold],
        [() => 'Hire somebody: tap + Hire on the left', () => hired(game).length > WORKERS.start.length || game.age > 0],
        [() => 'Give them a role: tap them, then a picture', () => hired(game).every(w => w.task) || game.age > 0],
        [() => `Send a worker along the paths, past other houses. They tell people about your stand: ${knownBy(game)} of 20 know it`, () => knownBy(game) >= 20 || game.age > 0],
        [() => isMe() ? 'Order something better: tap one of the pictures with a price' : 'Select yourself: you can order something better now', () => BETTER.some(k => amount(game.you.has, k)) || game.age > 0 || cashOf(game.you) < 60],
        [() => `Get to the ${AGES[1]?.name}: you have ${Math.min(cashOf(game.you), agePrice(game))} of ${agePrice(game)} cash${can(game, {type: 'advance'}) ? '. Select yourself, and tap Next age' : ''}`, () => game.age > 0 || AGES.length < 2],
        [() => 'Your builders make desktops now: each takes two programs', () => !!amount(game.you.has, 'canDesktop')],
        [() => 'Sell your first desktop', () => game.sold?.what === 'desktop' || game.age > 1],
        [() => `Get to the ${AGES[2]?.name}: you have ${Math.min(cashOf(game.you), agePrice(game))} of ${agePrice(game)} cash`, () => game.age > 1 || AGES.length < 3],
        [() => 'Make somebody a cable layer', () => team(game).some(u => roleOf(u) === 'layer') || !!game.won],
        [() => 'Put up poles and cable to a home', () => ROUTES.some((_, i) => isConnected(game, i))],
        [() => `Get people online: ${online(game)} of ${ONLINE.wins}. They need a desktop, and cable to their home`, () => !!game.won],
    ]
    let goalAt = 0
    const goalNow = () => {
        while (GOALS[goalAt]?.[1]()) {
            goalAt++
            sound.play('won')
        }
        return GOALS[goalAt] && fit(GOALS[goalAt][0]())
    }
    /** Everything out there, and whether you have found it. In one building live several */
    const PLACES_THERE: [string, Rect][] = [
        ...[...new Set(HOMES.map(h => h.house))].flatMap((house, _, all): [string, Rect][] => all.findIndex(o => o.x === house.x && o.y === house.y) !== all.indexOf(house) ? [] : [[({house: 'a house with a family', block: 'a block of flats, where eight people live', quarters: ''})[NPCS[HOMES.findIndex(h => h.house === house)].building], house]]).filter(([name]) => name),
        ...GARDENS.map((o): [string, Rect] => [({pond: 'a garden with a pond', flowers: 'a garden with flowers', cinema: 'a cinema', cafe: 'a café'})[o.what], o]), ...HEAPS.map((o): [string, Rect] => ['a scrap heap with old TVs', o]), ...BASES.slice(1).map((b): [string, Rect] => ['the garage of the other company', b.garage]),
    ]
    let unknown: typeof PLACES_THERE = []
    const findsPlaces = () => {
        const found = unknown.filter(([, o]) => isFound(game, o))
        if (!found.length) return
        unknown = unknown.filter(o => !found.includes(o))
        sound.play('hire')
        say(`You have found ${found.map(([name]) => name).join(' and ')}.`)
    }
    // ── saving: by itself. In this browser, and where that is not allowed in the address of the page: close it or load it again, and go on ──
    const SAVED = 'age-of-internet', VERSION = 7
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
            const text = game.over || game.tick < 200 ? '' : await pack(JSON.stringify({version: VERSION, code: code_, at, people: NPCS.length, wires: game.wires.length, goalAt, routines, game: {...game, seen: bits(game), others: game.others.map(c => ({...c, seen: bits(c), places: {...c.places, heap: []}}))}}))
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
    const labelOf = (g: Game) => `${AGES[g.age].name}, day ${Math.floor(clock(g) / DAY) + 1}`
    const read = async(text: string) => {
        try {
            return JSON.parse(await unpack(text))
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
                // an empty spot is `undefined`, and that becomes null on the way
                for (const spots of Object.values(c.places)) spots.forEach((k, i) => spots[i] = k ?? undefined)
                c.since = c.since.map(k => k ?? undefined)
                // who works there is the same person as before, with the same things
                for (const w of c.workers) g.npcs[w.id].has = w.has
            }
            fresh(g)
            code_ = itsCode ?? newCode()
            Object.assign(played, {tick: g.tick, at: o.at ?? 0})
            menu.code = itsCode && spelled(itsCode)
            goalAt = o.goalAt
            routines = o.routines
            tapped = moved = true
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
    const fresh = (from?: Game, level: LevelId = 'normal', name = 'Your company') => {
        showing = false
        VIEW.on = true
        // another day, other walks
        game = from ?? createGame(1 + Math.floor(Math.random() * 1e6), level, name)
        place()
        $('banner').hidden = true
        queue = []
        asked = -1
        askedUntil = noteUntil = 0
        had = new Set(BETTER.filter(k => amount(game.you.has, k)))
        offered = new Set()
        known = new Set(things('skills').filter(k => amount(game.you.has, k)))
        for (const o of skillButtons) o.box.hidden = true
        hide()
        routines = false
        phaseWas = phaseAt(hourOf(game))
        report.hidden = true
        document.body.dataset.phase = PHASES[phaseWas].name.toLowerCase()
        goalAt = 0
        landed = seenNow()
        unknown = PLACES_THERE.filter(([, o]) => !isFound(game, o))
        view.reset(game)
        view.stepped(game)
        select([])
        tapped = moved = false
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
        for (const o of GARDENS) rect(o, {pond: '#5fb4cf', flowers: '#c45fb0', cinema: '#7d2f4a', cafe: '#d8567a'}[o.what])
        new Set(HOMES.map(h => h.house)).forEach(o => rect(o, '#8a5a45'))
        for (const o of HEAPS) rect(o, '#5a4632')
        BASES.forEach((b, i) => {
            rect(b.lot, '#ffffff30')
            rect(b.garage, COLORS[i][0])
            rect(b.office, '#fffdf5')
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
        const p = over, mine = p && !placing && !game.over ? view.onMine(game, p.x, p.y) : undefined, job = p && mine === undefined && !placing && !isNobody() ? jobAt(p) : undefined, who = p && mine === undefined && !job && !placing ? view.onNeighbour(p.x, p.y) : -1
        const text = mine !== undefined ? view.selected.has(mine) ? '' : `Click: select ${mine === 'you' ? 'yourself' : nameOf(mine)}` : job ? `Click: ${small(RESOURCES[skillFor(job)![0]].name)}` : who >= 0 ? `Click: talk to ${NPCS[who].name}` : ''
        hint.hidden = !text
        canvas.style.cursor = placing ? 'crosshair' : text ? 'pointer' : 'default'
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
        // the others first, so that yours lies on top
        ;[...sides(game)].reverse().forEach(c => {
            const mine = !c.side, {wires, routes} = NETS[c.side], color = COLORS[c.side][0]
            wires.forEach(({line: way}, i) => c.wires[i] && (mine || way.some(p => isSeen(game, p))) && shape(way.map(p => onMap(p.x, p.y)), undefined, color, 3))
            routes.forEach(({house}, i) => lineOf(game, i) === c.side && (mine || isFound(game, house)) && dot({x: house.x + house.w / 2, y: house.y + house.h / 2}, 3.5, color))
            if (c.stand && (mine || isSeen(game, c.stand))) rect({x: c.stand.x - STAND.w / 2, y: c.stand.y - STAND.h, w: STAND.w, h: STAND.h * 2}, color)
        })
        for (const w of hired(game)) if (!w.away) dot(w, view.selected.has(w.id) ? 3 : 2.3, view.selected.has(w.id) ? '#ffcf1a' : '#0f8a8d')
        if (!game.you.asleep) dot(game.you, 3, view.selected.has('you') ? '#ffcf1a' : '#0f8a8d')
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
        map.setPointerCapture(e.pointerId)
        goThere(e)
    }
    map.onpointermove = e => {
        if (e.buttons) goThere(e)
    }
    // ── all of the controls, for who wants to read them ──────────────────────────────────────────────────────────────
    const help = $('help'), CONTROLS: [string, string, string][] = [
        ['Select somebody', 'Click them, or their name on the left', 'Tap them, or their name on the left'],
        ['Select several', 'Drag a box around them, or click with shift', 'Press long, then drag a box'],
        ['Select nobody', 'Click on empty ground, or press Esc', 'Tap the same person again, or ✕ beside their name'],
        ['Give them work', 'Click the office, a scrap heap, your stand or a picture', 'Tap the office, a scrap heap, your stand or a picture'],
        ['Send them somewhere', 'Right-click. On a trackpad tap with two fingers', 'Tap the ground'],
        ['Move the field', 'Two fingers on a trackpad. Or drag with the right mouse button, the arrow keys, or the map', 'Drag with a finger, or tap the map'],
        ['Zoom', 'Pinch on a trackpad, turn the mouse wheel, or + and −', 'Pinch'],
        ['Back to your land', 'Press H, or the house on the right', 'The house on the right'],
        ['Hire somebody', 'Click + Hire on the left', 'Tap + Hire on the left'],
        ['Take a break', 'Press Esc, or Menu at the top right', 'Menu at the top right'],
        ['Who has no task', 'A red ? shows it. Press . for the next one', 'A red ? shows it'],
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
        sound.play('select')
        home()
    }
    $('banner').onclick = e => {
        if ((e.target as HTMLElement).closest('button')) $('banner').hidden = true
    }
    again.onclick = () => menu.show('new')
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
            Object.assign(c.you.has, {canStand: 1, canDesktop: 1})
            c.stand = c.side ? {x: 183400, y: 117000, open: true} : {x: 74120, y: 27776, open: true}
            c.places.stand.fill('desktop')
            c.places.done.fill('desktop', 0, 3)
            c.places.cables.fill('cable')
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
        start(level, name) {
            keep('')
            fresh(undefined, level, name)
            code_ = newCode()
            stored = 0
            menu.code = undefined
            speed = 1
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
            return o?.version === VERSION && o.people === NPCS.length ? `${AGES[o.game.age].name}, day ${Math.floor((o.game.tick + START * HOUR) / DAY) + 1}` : undefined
        } catch {
            return undefined
        }
    }
    const pause = () => {
        if (menu.screen || showing) return
        void save(true)
        menu.show('pause')
    }
    $('menuButton').onclick = () => {
        sound.play('select')
        pause()
    }
    addEventListener('keydown', e => {
        if (e.key === 'Escape' && menu.screen) {
            menu.back()
            e.stopImmediatePropagation()
        }
    }, true)
    addEventListener('pointerdown', () => settings.music && music.start())
    const slider = $<HTMLInputElement>('speed'), setSpeed = () => {
        speed = Number(slider.value)
        const text = speed ? `${speed}×` : 'Paused'
        $('speedIs').textContent = text
        slider.setAttribute('aria-valuetext', speed ? `${speed} times` : text)
    }
    slider.oninput = setSpeed
    // the arrow keys are for the field
    slider.onchange = () => slider.blur()
    setSpeed()
    fits_()
    if (await load()) {
        // one sees where one was, and goes on with a tap
        menu.saved = `${AGES[game.age].name}, day ${daysNow()}`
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
    // something went wrong in one frame: try again a little later, not never
    view.viewer.addEventListener('renderError' as any, () => setTimeout(() => view.viewer.renderEnabled = true, 500))
    view.viewer.addEventListener('preFrame', () => {
        const now = performance.now(), dt = Math.min(0.1, (now - before) / 1000)
        before = now
        // more ticks for each second of yours: the rules stay the same at any speed. When the work is over the time passes by
        const {times} = PHASES[phaseAt(hourOf(game))], fast = game.over ? 0 : menu.screen ? showing ? times : 0 : speed && Math.max(speed, Math.min(40, speed * times))
        owed += dt * fast
        while (owed >= 1 / TICKS) {
            owed -= 1 / TICKS
            ticks()
        }
        if (!menu.screen) glide(dt)
        // behind the menu the picture wanders slowly from one company to the other
        if (showing) {
            const k = now / 1000 * 0.03
            view.x = 108 + Math.sin(k + 4) * 58
            view.y = 62 + Math.sin(k * 0.8 + 4.2) * 36
            view.zoom = 58 + Math.sin(k * 1.3) * 10
        }
        music.age = game.age
        music.night = hourOf(game) < 6 || hourOf(game) > 20.5
        // legs and hands would only flicker at ten times the speed
        view.draw(game, owed * TICKS, dt * Math.min(3, fast))
        if (!showing) show(now / 1000)
    })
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
