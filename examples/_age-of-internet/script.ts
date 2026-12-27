import {_testFinish, _testStart} from 'threepipe'
import {Sound} from '../_age-of-internet-fight/sound.js'
import {
    amount, asking, can, canMake, canMove, canPlace, clock, count, createGame, DAY, energyOf, fedOf, Flow, FLOWS, Game, GameEvent, GARAGE, GARDENS, craftOf, TradeId, EACH, grower, HEAPS, HOMES, hourOf, isA, isBuilt, isConvinced, isInside, isLow, isOn, isOpen, isOut,
    isResting, isTired, isTooHard, Doer, hired, isMine, keeper, postsLeft, Worker, WORKDAY, WORKERS, forSale, canCode, wishOf, Job, lifeOf, lasts, Make, Npc, NPCS, onGrass, onStand, Order, owns, packs, Person, PIECES, PLACES, planned, Point, priceOf, PLANS, progress, questionOf, ResourceId, RESOURCES, RoutineId, ROUTINES, step, stepOf, stuck, things, TICKS, timeLeft, trait, TypeId, TYPES, walkSpeed, What, whenOf,
    wantsMeal, waresOf, workSpeed, yours,
} from './sim.js'
import {GameView} from './view.js'
import {AGAIN, icon} from './icons.js'

/**
 * Age of Internet, from scratch: an empty field, a garage, and you. Tap the garage: you go in, take an old television
 * apart, build a computer from its pieces and carry it out. Then build a stand with a
 * sign. People stroll about in their free time: who walks past it looks, and buys, or not. Nothing happens that you do not
 * see somebody do.
 */
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
/** What a computer costs */
const PRICE = priceOf('computers')
const cashOf = (p: Person) => amount(p.has, 'money'), foodOf = (p: Person) => amount(p.has, 'food'), scrapOf = (g: Game) => count(g.places.heap, 'computerParts'), tvsOf = (g: Game) => count(g.places.garage, 'computerParts')
const PIECE_SAYS: Record<typeof PIECES[number], string> = {
    board: 'You put in the board with the chips. It does the thinking.',
    power: 'You put in the power supply.',
    screen: 'You put in the screen.',
    case: 'You close the case.',
}

/** Somebody with a computer, who would buy a program for it */
const wantsProgram = (g: Game) => g.npcs.find(n => wishOf(n)?.what === 'programs')

/** What happens now, in a sentence */
function says(g: Game): string {
    const u = g.you, held = u.holds?.what, b = g.bench, s = g.stand, grass = onGrass(g), who = (...doing: Npc['doing'][]) => g.npcs.find(n => doing.includes(n.doing)), sold = g.npcs.filter(n => owns(n, 'computers')).length
    if (u.job === 'stand' || held === 'wood') {
        if (!s!.work) return held ? 'You carry the wood to its place.' : 'You get wood from beside the garage.'
        if (!u.busy) return 'You go to the stand.'
        return s!.work.step < 2 ? 'You build a table.' : 'You put up a sign: for sale.'
    }
    if (u.asleep) return `You sleep until ${hourOf(g) >= 7 && hourOf(g) < 20 ? 'you are rested' : 'seven'}. Tap anything to get up.`
    if (u.job === 'sleep') return 'You go to bed.'
    if (u.job === 'eat') return u.lift ? 'You eat.' : 'You go to your food.'
    if (u.job === 'buy') return u.lift ? 'You buy a bag of apples.' : `You go to ${grower(g).name} to buy food.`
    if (u.job === 'fetch') return held === 'tv' ? 'You carry the old TV to your garage.' : u.path.length ? 'You walk to the scrap heap.' : 'You pull out an old TV.'
    if (u.job === 'stock') return held ? `You put ${held === 'computer' ? 'the computer' : 'the disk'} on the stand.` : canMove(g, 'stock') ? 'You get the computer from the grass.' : 'You get the disk from your desk.'
    if (u.job === 'code') {
        if (held) return 'You take this computer inside, and keep it for yourself.'
        if (!count(g.places.desk)) return 'You need a computer of your own to write programs. You go and get one.'
        if (!u.busy) return 'You go to your desk.'
        return ['You think about what the program has to do.', 'You type it in, line by line.', 'You try it out. A mistake! You fix it.', 'It works! You copy it to a disk.'][g.desk.work?.step ?? 0]
    }
    if (u.job === 'build') {
        if (held === 'computer') return 'It works! You carry it outside.'
        if (held) return `You bring ${held === 'tv' ? 'the old TV' : RESOURCES[held].one} to your bench.`
        if (!b.work && !b.ready) return `You go and get what you need for ${RESOURCES.computer.one}.`
        if (b.ready) return 'It works!'
        if (!u.busy) return 'You go to your bench.'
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
    if (u.job === 'tend') return isOpen(g) ? 'Your stand is open while you stand here. Who walks past will see it, and ask you things.' : 'You go to your stand, to open it.'
    if (held) return `You are holding ${RESOURCES[held].one}. Tap the garage to go on.`
    // somebody is at it already
    const helped = g.workers.some(w => w.task?.job === 'build')
    if (b.ready && !helped) return 'A finished computer is on your bench. Tap the garage to carry it out.'
    if (isTired(u)) return 'You are very tired. Rest a while, or go to sleep.'
    if (Object.keys(b.lies).length && !helped) return 'What you need lies on your bench. Tap the garage to go on.'
    if (b.work && !helped) return 'Your computer is not finished. Tap the garage to go on.'
    if (s && !isBuilt(g)) return 'Your stand is not finished. Tap it to go on.'
    if (forSale(g)) return 'Your stand is closed. People can only buy while you stand there.'
    if (grass) return s ? `Your stand is empty. Put ${grass > 1 ? 'the computers' : 'the computer'} on it, so that people can buy ${grass > 1 ? 'them' : 'it'}.` : 'It works, and here it stands. But nobody knows that it is for sale.'
    if (count(g.places.disks ?? [])) return 'A disk lies on your desk. Put it on your stand, so that people can buy it.'
    const eager = wantsProgram(g)
    if (g.npcs.every(n => !wishOf(n))) return `Everybody here has all that they want from you. You have ${cashOf(u)} cash.`
    if (eager && canCode(g)) return `${eager.name} has a computer now. People with a computer would buy programs for it, too.`
    if (!tvsOf(g)) return scrapOf(g) ? 'You have no old TVs left. People throw them on the scrap heap: tap it to get more.' : 'There are no old TVs left, not even on the scrap heap.'
    if (!sold) return 'This is you, and this is your garage. Tap the garage to build a computer.'
    return `${g.npcs.length - sold} people here have no computer yet. Tap the garage to build the next one.`
}

/** What somebody says when you tap them at home, in the yard, and once the computer is theirs */
interface Talk {home: string, first: string, wants: string, has: string}
/** The same about something else that they want from you: everybody says that */
const MORE: Partial<Record<ResourceId, Omit<Talk, 'home'>>> = {
    program: {first: 'Something flat in a paper sleeve? What is that?', wants: 'It works for me while I do something else? I take it!', has: 'The program does a part of my work now. I have never been so fast!'},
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
    const wish = wishOf(n), thing = wish && things(wish.what)[0], price = wish ? priceOf(wish.what) : 0, more = MORE, last = things('programs').findLast(k => owns(n, k))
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
    if (n.doing === 'strolls') return own ? 'I am just out for a walk.' : n.visits ? 'Out for a walk. I keep thinking about that computer of yours.' : 'My work is done for now. I am just out for a walk.'
    if (n.doing === 'shops' || n.doing === 'buys') return isA(waresOf({...n, id: n.to}), 'food') ? 'I am running out of food.' : isA(waresOf({...n, id: n.to}), 'treats') ? 'Today I want to have some fun.' : `I have some cash to spare, and I like what ${NPCS[n.to].name} makes.`
    if (n.doing === 'back') return n.holds ? `I bought ${RESOURCES[n.holds.what].one}.` : 'That was a nice walk. Now I have work to do.'
    return n.doing === 'home' ? own ? t.has : t.home + (thing && n.visits && cash < price ? ` I have saved ${cash} of ${price} for ${RESOURCES[thing].one}.` : '') : ''
}

/** Is before your stand, and has to do with you */
const AT_STAND: Npc['doing'][] = ['looks', 'asks', 'thinks', 'pays']

async function init() {
    const view = new GameView($<HTMLCanvasElement>('mcanvas')), sound = new Sound(), canvas = view.viewer.canvas
    let game = createGame(), queue: Order[] = [], tapped = false, asked = -1, askedUntil = 0, speed = 1, note = '', noteUntil = 0
    /** The place for the stand while you choose it */
    let placing: Point | undefined
    const place = (at?: Point) => {
        placing = at
        view.ghost(at, !!at && canPlace(at.x, at.y))
    }

    // ── the camera: near when you work, wider when you are out. Move or zoom it yourself, and it stays yours until the next tap on the garage
    let own = false
    const mid = {x: (GARAGE.x + GARAGE.w / 2) / 1000, y: (GARAGE.y + GARAGE.h / 2) / 1000}
    const tall = () => canvas.clientWidth / Math.max(1, canvas.clientHeight) < 1
    const wanted = () => {
        // near while you do something in there; with nothing to do you see everything
        const w = worker(), inside = w ? !w.away && isInside(w) : isInside(game.you) && (!!game.you.job || game.you.asleep)
        if (inside) return {x: mid.x - 0.6, y: mid.y, zoom: tall() ? 17.5 : 12}
        // somebody at your stand: near, between what is over and under the picture
        const s = game.stand, zoom = 23.5 * canvas.clientHeight / Math.max(1, canvas.clientWidth)
        if (s && game.you.job === 'tend' && game.npcs.some(n => AT_STAND.includes(n.doing))) return {x: s.x / 1000 + 0.6, y: s.y / 1000 + (tall() ? 1.6 : 2.8), zoom: tall() ? 22 : 15}
        if (tall() && game.you.job === 'tend') return {x: s!.x / 1000, y: s!.y / 1000 + 1, zoom}
        // a long way on foot: with you
        if (['fetch', 'buy'].includes(game.you.job!) && !w) return {x: game.you.x / 1000, y: game.you.y / 1000 + (tall() ? 4 : 2), zoom: tall() ? zoom : 28}
        if (w && !w.away) return {x: w.x / 1000, y: w.y / 1000 + (tall() ? 4 : 2), zoom: tall() ? zoom : 28}
        // all the houses; on a phone upright the garage and the nearest one, and the others are a drag away
        return tall() ? {x: mid.x - 4, y: mid.y + 5, zoom} : {x: mid.x + 3.4, y: mid.y + 8, zoom: Math.max(32, 40 * canvas.clientHeight / canvas.clientWidth)}
    }
    const follow = (dt: number) => {
        if (own) return
        const to = wanted(), k = 1 - Math.exp(-dt * 3)
        view.x += (to.x - view.x) * k
        view.y += (to.y - view.y) * k
        view.zoom += (to.zoom - view.zoom) * k
    }

    // ── fingers and mouse ────────────────────────────────────────────────────────────────────────────────────────────
    const tend = () => {
        own = false
        queue.push({type: 'tend'})
    }
    /** Says so, when you are too tired for a job */
    const tired = (job: 'build' | 'stand' | 'fetch' | 'stock' | 'code' | 'post') => {
        if (!isTooHard(game, job)) return false
        note = 'You are too tired for that. Rest a while, or go to sleep.'
        noteUntil = performance.now() + 5000
        return true
    }
    const build = () => {
        if (tired('build')) return
        if (canMake(game)) return void queue.push({type: 'build'})
        note = noBuild()
        noteUntil = performance.now() + 5000
    }
    /** Why you cannot build one now */
    const noBuild = () => onGrass(game) >= game.places.grass.length ? `There is no room on the grass for another computer. ${game.stand ? 'Put some on your stand' : 'Build a stand'} first.` : 'You need an old TV for that. There are some on the scrap heap.'
    const fetch = () => {
        own = false
        if (tired('fetch')) return
        if (canMove(game, 'fetch')) queue.push({type: 'fetch'})
        else {
            note = scrapOf(game) ? 'There is no room for more old TVs in your garage. Build a computer first.' : 'There are no old TVs left on the heap.'
            noteUntil = performance.now() + 4000
        }
    }
    const tap = (p: Point) => {
        tapped = true
        if (placing) {
            const at = view.ground(p.x, p.y)
            place(at)
            sound.play('click')
            return
        }
        const near = view.onWorker(game, p.x, p.y), w = worker()
        if (near) {
            sound.play('select')
            pick(near.id === chosen ? undefined : near.id)
            return
        }
        // the place where it is done says what they shall do
        if (w) {
            const job: Job | undefined = view.onStand(game.stand, p.x, p.y) && isBuilt(game) ? canMove(game, 'stock') ? 'stock' : 'tend' : view.onHeap(p.x, p.y) ? 'fetch' : view.onGarage(p.x, p.y) ? 'build' : undefined
            sound.play('select')
            if (job && w.task?.job !== job) queue.push({type: 'task', who: w.id, job})
            else if (!job) pick()
            return
        }
        if (view.onStand(game.stand, p.x, p.y) && !(isBuilt(game) && !can(game, {type: 'stock'}) && (isOpen(game) || !forSale(game)))) {
            own = false
            sound.play('select')
            const type = !isBuilt(game) ? 'stand' : can(game, {type: 'stock'}) ? 'stock' : 'tend'
            if (type === 'tend') tend()
            else if (!tired(type)) queue.push({type})
            return
        }
        if (view.onHeap(p.x, p.y)) {
            sound.play('select')
            fetch()
            return
        }
        if (view.onGarage(p.x, p.y)) {
            own = false
            sound.play('select')
            build()
            return
        }
        const who = view.onNeighbour(p.x, p.y)
        if (who >= 0) {
            pick()
            asked = who
            askedUntil = performance.now() + 8000
            sound.play('select')
            return
        }
        const to = view.ground(p.x, p.y)
        queue.push({type: 'go', ...to})
        view.mark(to)
        sound.play('order')
    }
    const pan = (dx: number, dy: number) => {
        const a = view.ground(0, 0), b = view.ground(dx, dy)
        view.x -= (b.x - a.x) / 1000
        view.y -= (b.y - a.y) / 1000
        own = true
    }
    interface Press extends Point {fromX: number, fromY: number, moved: boolean, slack: number}
    const presses = new Map<number, Press>()
    let pinch = 0
    canvas.addEventListener('contextmenu', e => e.preventDefault())
    canvas.addEventListener('pointerdown', e => {
        sound.unlock()
        canvas.setPointerCapture(e.pointerId)
        presses.set(e.pointerId, {x: e.clientX, y: e.clientY, fromX: e.clientX, fromY: e.clientY, moved: false, slack: e.pointerType === 'mouse' ? 6 : 12})
        pinch = 0
        if (presses.size > 1) for (const p of presses.values()) p.moved = true
    })
    canvas.addEventListener('pointermove', e => {
        const p = presses.get(e.pointerId)
        if (!p) return
        const dx = e.clientX - p.x, dy = e.clientY - p.y
        p.x = e.clientX
        p.y = e.clientY
        p.moved ||= Math.hypot(p.x - p.fromX, p.y - p.fromY) > p.slack
        if (!p.moved) return
        pan(dx / presses.size, dy / presses.size)
        if (presses.size < 2) return
        const [a, b] = [...presses.values()], d = Math.hypot(a.x - b.x, a.y - b.y)
        if (pinch) view.zoom *= pinch / d
        pinch = d
    })
    const release = (e: PointerEvent, cancelled: boolean) => {
        const p = presses.get(e.pointerId)
        presses.delete(e.pointerId)
        pinch = 0
        if (p && !p.moved && !cancelled) tap(p)
    }
    canvas.addEventListener('pointerup', e => release(e, false))
    canvas.addEventListener('pointercancel', e => release(e, true))
    canvas.addEventListener('wheel', e => {
        e.preventDefault()
        view.zoom *= Math.exp(e.deltaY * 0.0012)
        own = true
    }, {passive: false})

    // ── the page over the picture ────────────────────────────────────────────────────────────────────────────────────
    const line = $('line'), bar = $('bar'), hand = document.getElementById('hand')!, me = $('me'), again = $('again'), plan = $('plan'), offer = $('offer'), bubble = $('bubble')
    const tags = HOMES.map(() => $('tags').appendChild(Object.assign(document.createElement('div'), {className: 'tag'})))
    const crewTags = Array.from({length: WORKERS.most}, () => $('tags').appendChild(Object.assign(document.createElement('div'), {className: 'tag'})))
    const heapTags = HEAPS.map(() => $('tags').appendChild(Object.assign(document.createElement('div'), {className: 'tag'})))
    /** From further away than this (m) names would only be in the way */
    const NEAR = 62
    $('fetch').onclick = () => {
        sound.play('select')
        fetch()
    }
    // ── skills: what you have done once, you can do from here ────────────────────────────────────────────────────────
    const say = (text: string) => {
        note = text
        noteUntil = performance.now() + 5000
    }
    /** Who sells food is not there */
    const away = () => {
        const n = grower(game), {wakes, out, sleeps} = lifeOf(n)
        return `${n.name} is not there now. Try between ${hours(wakes)} and ${hours(sleeps)}, but not from ${hours(out[0][0])} to ${hours(out[0][1])}.`
    }
    /** For each: can it be done now, why not, and doing it */
    const SKILLS: [ResourceId, () => boolean, () => string, () => void][] = ([
        ['canEat', () => can(game, {type: 'eat'}), () => foodOf(game.you) ? 'You are full.' : `You have no food left. ${grower(game).name} sells some.`, () => queue.push({type: 'eat'})],
        ['canSleep', () => true, () => '', () => queue.push({type: 'sleep'})],
        ['canBuild', () => canMake(game), noBuild, build],
        ['canStand', () => !!game.stand && !game.stand.open, () => 'You have a stand already, and there is no more wood for a second one.', () => {
            if (!tired('stand')) queue.push({type: 'stand'})
        }],
        ['canStock', () => can(game, {type: 'stock'}), () => !isBuilt(game) ? 'You need a stand for that.' : onGrass(game) || count(game.places.disks ?? []) ? 'Your stand is full.' : 'There is nothing to put on it. Build a computer or write a program.', () => {
            if (!tired('stock')) queue.push({type: 'stock'})
        }],
        ['canTend', () => can(game, {type: 'tend'}), () => isBuilt(game) && forSale(game) ? `${hired(game).find(w => w.job === 'tend')?.name ?? 'Somebody'} stands there already.` : isBuilt(game) ? 'There is nothing on your stand. Put something on it first.' : 'You need a stand for that.', tend],
        ['canCode', () => canCode(game), () => count(game.places.disks ?? []) >= game.places.disks.length ? 'There is no room for another disk on your desk. Put some on your stand first.' : 'You need a computer for that. Build one first.', () => {
            if (!tired('code')) queue.push({type: 'code'})
        }],
        ['canHire', () => postsLeft(game) > 0, () => game.places.posts.includes(undefined) ? `${WORKERS.most} is the most that can work for you.` : 'There is no room for another job post.', () => {
            if (!tired('post')) queue.push({type: 'post'})
        }],
        ['canFetch', () => canMove(game, 'fetch'), () => scrapOf(game) ? 'There is no room for more old TVs in your garage.' : 'There are no old TVs left on the heap.', () => fetch()],
        ['canBuy', () => can(game, {type: 'buy'}), () => cashOf(game.you) < priceOf(waresOf(grower(game))) ? 'You have no cash for food.' : away(), () => queue.push({type: 'buy'})],
    ] as [ResourceId, () => boolean, () => string, () => void][]).filter(([id]) => id in RESOURCES)
    /** Which job of yours a skill is */
    const jobOf: Partial<Record<ResourceId, Job>> = {canEat: 'eat', canSleep: 'sleep', canBuild: 'build', canStand: 'stand', canStock: 'stock', canCode: 'code', canFetch: 'fetch', canTend: 'tend', canBuy: 'buy', canHire: 'post'}
    /** What goes into each job, and what comes out: from the tables */
    const pills = (a: Record<string, number>) => Object.entries(a).map(([k, n]) => {
        // a type with one thing in it is shown as that
        const all = things(k as What), {name} = all.length === 1 && k !== 'food' ? RESOURCES[all[0]] : TYPES[k as TypeId]
        return `<i>${icon(all[0])}${n > 0 ? n + ' ' : ''}${name}</i>`
    }).join('')
    const flowOf = (job: Job) => {
        // at the stand: each kind of thing that is there, and its price
        const kindsThere = [...new Set([...game.places.stand, ...game.places.rack ?? []].filter(k => !!k))] as ResourceId[]
        if (job === 'tend' && kindsThere.length) return kindsThere.map(k => `${pills({[k]: 1})} → ${pills({cash: priceOf(k)})}`).join(' &nbsp; ')
        const f = FLOWS[job === 'stock' && !canMove(game, 'stock') && canMove(game, 'show') ? 'show' : job] as Flow
        return f.kind === 'move' ? `${pills({[f.what]: 0})} ${PLACES[f.from].name} → ${PLACES[f.to].name}` : `${f.kind === 'make' && f.using ? `with ${pills(f.using as Record<string, number>)} ` : ''}${pills(f.takes as Record<string, number>)} → ${Object.keys(f.gives).length ? pills(f.gives as Record<string, number>) : '<i>The stand</i>'}${f.kind === 'act' ? `<em>${f.time.toLowerCase()}</em>` : ''}`
    }
    const skillOf = (job: Job) => RESOURCES[SKILLS.find(([id]) => jobOf[id] === job)![0]].name
    /** Why your task cannot go on */
    const waitsFor = (u: Doer = game.you) => {
        const {task, worn} = u
        if (!task) return ''
        return worn || isTooHard(game, task.job, u) ? u === game.you ? 'You rest until you have more energy.' : 'They rest until they have more energy.' : SKILLS.find(([id]) => jobOf[id] === task.job)![2]()
    }
    /** With no food and hardly anything left in you: what is about to happen */
    const danger = () => {
        const left = Math.ceil(fedOf(game.you) / -(trait('fed', 'perHour') as number))
        if (foodOf(game.you) || left > 6) return ''
        const buy = SKILLS.find(([id]) => id === 'canBuy')!
        return `You have no food left. In ${left === 1 ? 'an hour' : `${left} hours`} the game is over! ${buy[1]() ? 'Buy some now.' : buy[2]()}`
    }
    /** How it ended */
    const ending = () => {
        const today = Math.floor(clock(game) / DAY) + 1, sold = game.npcs.reduce((n, o) => n + amount(o.has, 'computers') + amount(o.has, 'programs'), 0)
        return `The game is over. You had no food left, and your food level was 0. You made it to day ${today} and sold ${sold || 'nothing'}${sold ? sold === 1 ? ' thing' : ' things' : ''}.`
    }
    // ── those who work for you: tap one, then what they shall do ─────────────────────────────────────────────────────
    let chosen: number | undefined
    const worker = () => hired(game).find(w => w.id === chosen)
    const pick = (id?: number) => {
        chosen = view.selected = id
        noteUntil = 0
        own = false
        if (id !== undefined) tapped = true
    }
    /** Gives the chosen one a task; the same again takes it away */
    const assign = (job: Job) => {
        const w = worker()!
        queue.push({type: 'task', who: w.id, job: w.task?.job === job ? undefined : job})
    }
    const ALSO: Partial<Record<Job, string>> = {come: 'Comes to the garage', lunch: 'Eats lunch', shop: 'Is out shopping', leave: 'Goes home'}
    const doingOf = (w: Worker) => w.away ? `At home, back at ${WORKDAY[0].when.at}:00` : w.job && ALSO[w.job] || (w.task ? w.job === w.task.job ? skillOf(w.job) : 'Waits' : 'Waits for a task')
    const crew = $('team')
    crew.onclick = e => {
        const id = (e.target as HTMLElement).closest('button')?.dataset.id
        if (id === undefined) return
        sound.play('select')
        pick(Number(id) === chosen ? undefined : Number(id))
    }
    const showTeam = () => {
        if (chosen !== undefined && !worker()) pick()
        const all = hired(game)
        crew.hidden = !all.length || !!game.over
        write(crew, `<b>Workers</b>${all.map(w => `<button type="button" data-id="${w.id}" class="${w.id === chosen ? 'on' : w.task ? '' : 'free'}">${icon('worker')}<span>${w.name}</span>${w.task ? icon(SKILLS.find(([k]) => jobOf[k] === w.task!.job)![0]) : '<i>?</i>'}</button>`).join('')}`)
    }
    let shownJob: string | undefined
    /** The job you are at, and which of its steps */
    const showJob = () => {
        const w = worker(), u = w ?? game.you, {job, task} = u, card = $('now'), skill = SKILLS.find(([id]) => jobOf[id] === job)?.[0], key = `${w?.id} ${job}`
        card.hidden = !!placing || !tapped || !!game.over
        if (key !== shownJob) {
            shownJob = key
            // what was said before is over
            if (job && !w) noteUntil = 0
            card.className = job && skill ? '' : 'idle'
            card.innerHTML = job && skill ? `<div>${icon(w ? 'worker' : skill)}<b>${w ? `${w.name}: ${small(RESOURCES[skill].name)}` : RESOURCES[skill].name}</b><span>${flowOf(job)}</span><em hidden></em></div><ol>${PLANS[job].map(([name]) => `<li>${name}</li>`).join('')}</ol>` : '<div><b></b></div>'
        }
        const by = card.querySelector<HTMLElement>('div > em'), routine = w ? undefined : game.you.routine
        if (by) {
            // why, and what comes after it
            const then = task && task.job !== job ? `then ${small(skillOf(task.job))}` : '', text = [routine && `Routine: ${small(whenOf(ROUTINES[routine]))}`, then].filter(Boolean).join(', ')
            by.hidden = !text
            if (by.textContent !== text) by.textContent = text
        }
        if (job && skill) card.querySelectorAll('li').forEach((el, i) => {
            const at = stepOf(game, job, u), is = i < at ? 'done' : i === at ? 'at' : ''
            if (el.className !== is) el.className = is
        })
        else {
            const idle = w ? `${w.name}: ${small(doingOf(w))}` : u.path.length ? 'Walking' : task ? `Waiting to go on: ${small(skillOf(task.job))}` : 'Waiting for you to choose'
            if (card.textContent !== idle) card.querySelector('b')!.textContent = idle
        }
    }
    /** You are at it, or will go on with it. A tap ends it only while you are at it */
    const isWanted = (job: Job) => game.you.job === job || game.you.task?.job === job || game.you.todo.some(w => w.job === job)
    const button = (className: string, id: string, html: string, onclick: () => void) => Object.assign(document.createElement('button'), {type: 'button', className, id, innerHTML: html, onclick})
    const skillButtons = SKILLS.map(([id, now, why, run]) => {
        const {name} = RESOURCES[id], job = jobOf[id]!, box = $('skills').appendChild(Object.assign(document.createElement('div'), {hidden: true}))
        const press = (doIt: () => void) => {
            sound.play('select')
            tapped = true
            own = false
            place()
            noteUntil = 0
            doIt()
        }
        const main = button('paper', 'do-' + job, `${icon(id)}<span>${name}</span>`, () => press(() => worker() ? assign(job) : game.you.job === job && !(FLOWS[job] as Make).stacks ? queue.push({type: 'stop', job}) : now() ? run() : say(why()))), times = document.createElement('b')
        box.append(main, times)
        // for as long as it goes. Off: this one, and then you stop
        // stands on your task
        const mark = lasts(job) ? Object.assign(document.createElement('i'), {innerHTML: AGAIN, hidden: true}) : undefined
        if (mark) box.append(mark)
        return {box, main, times, mark}
    })
    /** Tells of a new one, and shows which can be used now, and which one your body asks for */
    const showSkills = (due?: ResourceId) => SKILLS.forEach(([id, now], i) => {
        const w = worker()
        if (w) {
            // only what they can go on with, and what you can do yourself
            const {box, main, times, mark} = skillButtons[i], job = jobOf[id]!, is = w.task?.job === job
            box.hidden = !lasts(job) || !amount(game.you.has, id)
            main.classList.remove('due', 'off')
            main.classList.toggle('on', is)
            main.setAttribute('aria-pressed', String(is))
            if (mark) mark.hidden = !is
            if (times.textContent) times.textContent = ''
            return
        }
        const {box, main, times, mark} = skillButtons[i], n = amount(game.you.has, id), inborn = trait(id, 'inborn') || game.you.open.includes(id), on = game.you.job === jobOf[id], label = n ? String(n) : ''
        if (box.hidden && n && !inborn) {
            say(`New skill: ${small(RESOURCES[id].name)}. Its picture is on the left now.`)
            sound.play('won')
        }
        box.hidden = !n && !inborn
        main.classList.toggle('due', id === due)
        main.classList.toggle('off', !on && !now())
        main.classList.toggle('on', on)
        const isTask = game.you.task?.job === jobOf[id]
        main.setAttribute('aria-pressed', String(on || isTask))
        if (mark) mark.hidden = !isTask
        if (times.textContent !== label) times.textContent = label
    })
    // ── routines: what you do by yourself ────────────────────────────────────────────────────────────────────────────
    const auto = $('auto'), panel = $('routines'), ids = Object.keys(ROUTINES) as RoutineId[]
    /** What begins it and what you do then, as pictures and in words */
    const routineOf = (id: RoutineId) => {
        const o = ROUTINES[id], {when, does} = o, skill = SKILLS.find(([k]) => jobOf[k] === does)?.[0]
        const [sign, short] = 'at' in when ? ['clock', `${when.at}:00`] as const : 'low' in when ? [things(when.low)[0], String(when.to)] as const : ['question', ''] as const
        return {short: `${icon(sign)}<span>${short}</span>→${icon(skill ?? 'say')}`, when: whenOf(o), does: skill ? RESOURCES[skill].name : 'Say any answer'}
    }
    auto.onclick = () => {
        sound.play('select')
        panel.hidden = false
        auto.hidden = true
    }
    const hide = () => {
        panel.hidden = true
        auto.hidden = false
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
    const fill = $('fill'), code = $('code')
    code.onclick = () => {
        sound.play('select')
        tapped = true
        own = false
        if (!tired('code')) queue.push({type: 'code'})
    }
    fill.onclick = () => {
        sound.play('select')
        tapped = true
        own = false
        if (!tired('stock')) queue.push({type: 'stock'})
    }
    offer.onclick = () => {
        sound.play('select')
        tapped = true
        tend()
    }
    /** What you can say to who asks, one button each */
    const answers = $('answers')
    let shown = ''
    const showAnswers = () => {
        const n = placing || isOn(game, 'answer') || !isMine(game) ? undefined : asking(game)[0], q = n && questionOf(n), key = q ? n.name + q.answers.join() : ''
        answers.hidden = !q
        document.body.classList.toggle('asked', !!q)
        document.body.classList.toggle('talks', game.npcs.some(o => AT_STAND.includes(o.doing)))
        if (key === shown) return
        shown = key
        answers.replaceChildren(...(q?.answers ?? []).map((textContent, choice) => {
            const el = Object.assign(document.createElement('button'), {type: 'button', className: 'big', textContent})
            el.onclick = () => queue.push({type: 'answer', to: n!.id, choice})
            return el
        }))
    }
    plan.onclick = () => {
        sound.play('select')
        own = false
        if (tired('stand')) return
        if (!placing) return place({x: 28000, y: 29500})
        if (!canPlace(placing.x, placing.y)) return
        queue.push({type: 'stand', ...placing})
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
    const forWorker = (w: Worker) => w.away ? 'They come back in the morning, and go on with their task.' : !w.task ? `What shall ${w.name} do? Pick it on the left, or tap the place where it is done.` :
        w.job === w.task.job ? 'They go on with this until you pick something else.' : w.job && ALSO[w.job] ? 'Then they go on with their task.' : waitsFor(w)
    const letGo = $('letgo'), done = $('done')
    letGo.onclick = () => {
        sound.play('select')
        queue.push({type: 'dismiss', who: chosen!})
        pick()
    }
    done.onclick = () => {
        sound.play('select')
        pick()
    }
    const show = (time: number) => {
        showTeam()
        letGo.hidden = done.hidden = !worker()
        const fits = !!placing && canPlace(placing.x, placing.y), text = game.over ? ending() : worker() && !(time * 1000 < noteUntil) ? forWorker(worker()!) : placing ? 'Where should your stand be? Tap a place. People see it when they walk past, so near a path is good.' : speed ? time * 1000 < noteUntil ? note : !(asking(game).length && isMine(game) && !isOn(game, 'answer')) && danger() || !game.you.job && !game.you.path.length && waitsFor() || says(game) : 'Paused. Move the slider to go on.'
        if (line.textContent !== text) line.textContent = text
        showHave()
        // or how long somebody still waits for what you say
        const asks = isOn(game, 'answer') || !isMine(game) ? undefined : asking(game)[0], part = asks ? timeLeft(asks) : game.you.job === 'stand' ? progress(game.stand?.work) : game.you.job === 'code' ? progress(game.desk.work) : game.you.job !== 'build' ? 0 : game.bench.ready ? 1 : progress(game.bench.work)
        bar.hidden = !part || !!game.over
        ;(bar.firstElementChild as HTMLElement).style.width = part * 100 + '%'
        showAnswers()
        const all = game.npcs.every(n => !wishOf(n))
        const hour = hourOf(game), you = game.you
        $('clock').textContent = `Day ${Math.floor(clock(game) / DAY) + 1}, ${hours(hour)}`
        // your body: how full, and how awake
        for (const [id, value, half, slow] of [['fed', fedOf(you), wantsMeal(you), `work ${speedOf(you)}`], ['energy', energyOf(you), energyOf(you) < 50, `walk ${Math.round(walkSpeed(you) * 100)}%`]] as const) {
            const scale = $(id), low = isLow(you, id)
            scale.className = low ? 'low' : half ? 'half' : ''
            scale.querySelector('u')!.style.width = value + '%'
            write(scale.querySelector('span')!, `${Math.round(value)}${low ? `, ${slow}` : ''}`)
        }
        // the way on when the garage is empty
        const empty = !tvsOf(game) && canMove(game, 'fetch') && !game.bench.work && !game.bench.ready && !game.you.holds && !all && !placing
        // a button until you have done it once: from then on there is the picture on the left
        const first = (k: ResourceId) => !game.over && !worker() && !amount(you.has, k) && !isWanted(jobOf[k]!) && !placing
        $('fetch').hidden = !empty || !first('canFetch')
        code.hidden = !first('canCode') || !wantsProgram(game) || !can(game, {type: 'code'})
        fill.hidden = !first('canStock') || !can(game, {type: 'stock'})
        offer.hidden = !first('canTend') || !can(game, {type: 'tend'})
        plan.hidden = !!game.over || !!worker() || !!game.stand || !onGrass(game)
        const does = !placing ? 'Build a stand' : fits ? 'Build it here' : 'It does not fit here'
        if (plan.textContent !== does) plan.textContent = does
        plan.toggleAttribute('disabled', !!placing && !fits)
        $('later').hidden = !placing
        again.hidden = !game.over && (!all && !!game.you.job || !(all || !canMake(game) && !canCode(game) && !scrapOf(game) && !(onGrass(game) + forSale(game)) && !game.npcs.some(n => n.spot >= 0 || n.doing === 'brings')))
        // the hand taps the garage when that is what to do next
        const next = !game.over && !game.you.job && !isTired(game.you) && !game.you.path.length && (empty || canMake(game)) && !all && time * 1000 > askedUntil && !onGrass(game) && !onStand(game) && !placing && !game.npcs.some(n => n.doing === 'brings')
        hand.toggleAttribute('hidden', !next)
        if (next) {
            const at = empty ? view.page(HEAPS[HEAPS.length - 1].x + 1700, HEAPS[HEAPS.length - 1].y + 2600, 0.6) : view.page(GARAGE.x + GARAGE.w * 0.72, GARAGE.y + GARAGE.h, 1.6)
            // off the page there is the button
            if (at.x > innerWidth - 40) hand.toggleAttribute('hidden', true)
            hand.style.transform = `translate(${at.x - 20}px, ${at.y + Math.abs(Math.sin(time * 4)) * 14}px)`
        }
        // what your body asks for
        document.body.classList.toggle('over', !!game.over)
        showSkills(foodOf(you) < 2 && can(game, {type: 'buy'}) && you.job !== 'buy' ? 'canBuy' : foodOf(you) && wantsMeal(you) && you.job !== 'eat' ? 'canEat' : (hour >= 22 || hour < 5 || isLow(you, 'energy')) && you.job !== 'sleep' ? 'canSleep' : undefined)
        showJob()
        showRoutines()
        me.hidden = tapped
        if (!tapped) put(me, view.over('you', 2.7))
        // everybody's name and cash; and one of them speaks: who you tapped, else who is in the yard for a computer
        const heard = time * 1000 < askedUntil ? asked : -1, speaks = heard >= 0 && talk(game.npcs[heard], true) ? heard : placing ? -1 : AT_STAND.map(d => game.npcs.findIndex(n => n.doing === d)).sort((a, b) => b - a)[0]
        game.npcs.forEach((n, i) => {
            const p = view.over(i, n.doing === 'home' && NPCS[n.id].seat === 'sits' ? 2.3 : 2.7)
            tags[i].hidden = i === speaks || n.doing === 'works' || view.zoom > NEAR || p.x < -80 || p.y < -20 || p.x > innerWidth + 80 || p.y > innerHeight + 60
            if (tags[i].hidden) return
            write(tags[i], n.doing === 'sleeps' ? `${n.name} sleeps` : n.name + purse(n))
            tags[i].style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`
        })
        crewTags.forEach((el, i) => {
            const w = game.workers.filter(o => !o.away)[i]
            el.hidden = !w
            if (!w) return
            write(el, w.name + (w.task ? icon(SKILLS.find(([k]) => jobOf[k] === w.task!.job)![0]) : ' ?'))
            el.classList.add('crew')
            el.classList.toggle('chosen', w.id === chosen)
            const p = view.over(w, 2.7)
            el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`
        })
        heapTags.forEach((el, k) => {
            const o = HEAPS[k], h = view.page(o.x + o.w / 2, o.y + o.h / 2, 2.6), n = count(game.places.heap.slice(k * EACH, (k + 1) * EACH))
            write(el, `Scrap heap${icon('tv')}${n}`)
            el.style.transform = `translate(${h.x}px, ${h.y}px) translate(-50%, -100%)`
            el.hidden = view.zoom > NEAR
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
        const feet = view.over(speaks, -0.25), below = n.spot >= 0 && feet.y + bubble.offsetHeight + 16 < $('say').offsetTop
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
    const react = (e: GameEvent) => {
        if (e === 'made') sound.play('free')
        else if (e === 'stand' || e === 'put' && game.you.job !== 'fetch') sound.play('hire')
        else if (e === 'asks') sound.play('order')
        else if (e === 'good') sound.play('hire')
        else if (e === 'poor') sound.play('lost')
        else if (e === 'tired') sound.play('lost')
        else if (e === 'over') {
            sound.play('lost')
            place()
            hide()
        } else if (e === 'skipped') {
            const o = ROUTINES[game.you.skipped!], skill = SKILLS.find(([id]) => jobOf[id] === o.does)
            if (skill) say(`Your routine ${small(whenOf(o))} was to ${small(RESOURCES[skill[0]].name)}. ${skill[2]()}`)
        } else if (e === 'opened') {
            sound.play('won')
            say('New skill: hire a worker. Each tap puts up one job post beside the path.')
        } else if (e === 'hired') {
            sound.play('won')
            say(`${hired(game)[hired(game).length - 1].name} works for you now, for ${FLOWS.shop.gives.cash} cash a day. Tap them, and give them a task.`)
        } else if (e === 'paid') rise('you', `−${FLOWS.shop.gives.cash}`)
        else if (e === 'quit') {
            sound.play('lost')
            say('You had no cash to pay a worker. They do not come back.')
        } else if (e === 'added') {
            const k = game.you.known[game.you.known.length - 1], {when, does} = routineOf(k)
            say(`New routine: ${small(when)}, ${small(does)}. You can pause or remove it.`)
        } else if (e === 'sold') {
            sound.play('sale')
            rise('you', `+${game.sold!.cash}`)
            have[0][1].classList.add('got')
            setTimeout(() => have[0][1].classList.remove('got'), 900)
        } else if (e === 'home') sound.play('crowd')
        else if (e === 'trade') sound.play('sale', 0.3)
        else if (e === 'bought') sound.play('sale')
        else if (e === 'away') {
            say(away())
        } else if (e === 'awake') sound.play('hire')
        else if (!['empty', 'ate', 'left'].includes(e)) sound.play('click')
    }
    const fresh = () => {
        // another day, other walks
        game = createGame(1 + Math.floor(Math.random() * 1e6))
        place()
        queue = []
        tapped = own = false
        asked = -1
        askedUntil = noteUntil = 0
        pick()
        for (const o of skillButtons) o.box.hidden = true
        hide()
        view.reset(game)
    }
    again.onclick = fresh
    $('mute').onclick = () => {
        sound.muted = !sound.muted
        $('mute').textContent = sound.muted ? 'Sound off' : 'Sound on'
        $('mute').setAttribute('aria-pressed', String(sound.muted))
    }
    const slider = $<HTMLInputElement>('speed'), setSpeed = () => {
        speed = Number(slider.value)
        const text = speed ? `${speed}×` : 'Paused'
        $('speedIs').textContent = text
        slider.setAttribute('aria-valuetext', speed ? `${speed} times` : text)
    }
    slider.oninput = setSpeed
    setSpeed()
    fresh()
    Object.assign(view, wanted())

    // ── the clock ────────────────────────────────────────────────────────────────────────────────────────────────────
    let before = performance.now(), owed = 0
    view.viewer.addEventListener('preFrame', () => {
        const now = performance.now(), dt = Math.min(0.1, (now - before) / 1000)
        before = now
        // more ticks for each second of yours: the rules stay the same at any speed
        // the night goes by quickly while you sleep
        const fast = game.over ? 0 : speed && game.you.asleep ? Math.max(12, speed) : speed
        owed += dt * fast
        while (owed >= 1 / TICKS) {
            owed -= 1 / TICKS
            step(game, queue)
            queue = []
            view.stepped(game)
            game.events.forEach(react)
            for (const o of game.sales) rise(o.by, `+${o.cash}`)
            // the small sound of tools
            if (game.you.busy && game.tick % 9 === 0) sound.play('click', 0.12)
        }
        follow(dt)
        // legs and hands would only flicker at ten times the speed
        view.draw(game, owed * TICKS, dt * Math.min(3, fast))
        show(now / 1000)
    })
    $('wait').hidden = true
    if (new URLSearchParams(location.search).has('debug')) Object.assign(window, {start: {view, get game() {
        return game
    }}})
}

_testStart()
init().catch(e => {
    console.error(e)
    $('wait').textContent = 'It could not start: ' + (e?.message ?? e)
}).finally(_testFinish)
