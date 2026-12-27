import {_testFinish, _testStart} from 'threepipe'
import {Sound} from '../_age-of-internet-fight/sound.js'
import {
    amount, asking, can, canMake, canMove, canPlace, clock, count, createGame, DAY, energyOf, fedOf, Flow, FLOWS, Game, GameEvent, GARAGE, grower, HEAP, HOMES, hourOf, isA, isBuilt, isConvinced, isInside, isLow, isOpen, isOut,
    isResting, isTired, isTooHard, Job, lifeOf, Make, Npc, NPCS, onGrass, onStand, Order, owns, packOf, packs, Person, PIECES, PLACES, planned, Point, priceOf, PLANS, progress, questionOf, ResourceId, RESOURCES, step, stepOf, things, TICKS, trait, TypeId, TYPES, VISITORS, walkSpeed, What,
    wantsMeal, waresOf, workSpeed,
} from './sim.js'
import {GameView} from './view.js'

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
/** Pictures of the skills, and of what everybody can, 48 wide */
const ICONS: Record<string, string> = {
    canBuild: '<rect x="8" y="7" width="32" height="26" rx="4" fill="#e3d9bd"/><rect x="12" y="11" width="24" height="16" rx="2" fill="#0d3a22"/><path d="M15 16h12M15 21h8" stroke="#7dffa8" stroke-width="2.500"/><rect x="5" y="35" width="38" height="7" rx="2.500" fill="#cfc4a2"/>',
    canStand: '<path d="M10 14v27M38 14v27" stroke="#8a5a33" stroke-width="3.500"/><rect x="4" y="5" width="40" height="14" rx="2" fill="#fffdf5" stroke="#c43a2c" stroke-width="2.500"/><path d="M10 12h28" stroke="#c43a2c" stroke-width="4" stroke-dasharray="5 2.500"/><rect x="4" y="27" width="40" height="6" rx="1.500" fill="#d3a062"/>',
    canStock: '<rect x="14" y="17" width="20" height="15" rx="3" fill="#e3d9bd"/><rect x="17" y="20" width="14" height="9" rx="1.500" fill="#0d3a22"/><path d="M24 2v11M18.500 8l5.500 5.500L29.500 8" fill="none" stroke="#2f7d3b" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M10 36v9M38 36v9" stroke="#8a5a33" stroke-width="3.500"/><rect x="4" y="32" width="40" height="6" rx="1.500" fill="#d3a062"/>',
    canFetch: '<path d="M17 4l7 9 7-9" fill="none" stroke="#5a6468" stroke-width="2.500"/><rect x="5" y="13" width="38" height="27" rx="4" fill="#8a5a33"/><rect x="9" y="17" width="23" height="19" rx="4" fill="#5b6f6c"/><circle cx="37.500" cy="21" r="2.500" fill="#efe4c8"/><circle cx="37.500" cy="29" r="2.500" fill="#efe4c8"/>',
    canSell: '<ellipse cx="18" cy="35" rx="13" ry="6" fill="#c98f0c"/><ellipse cx="18" cy="31" rx="13" ry="6" fill="#ffcf1a"/><ellipse cx="18" cy="26" rx="13" ry="6" fill="#c98f0c"/><ellipse cx="18" cy="22" rx="13" ry="6" fill="#ffcf1a"/><path d="M37 20V6M31 12l6-6 6 6" fill="none" stroke="#2f7d3b" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>',
    eat: '<path d="M24 14c-9-6-18 0-16 12 2 11 9 17 16 13 7 4 14-2 16-13 2-12-7-18-16-12z" fill="#c4372a"/><path d="M24 14c0-5 2-8 6-10" fill="none" stroke="#6b4a2a" stroke-width="3" stroke-linecap="round"/>',
    sleep: '<path d="M5 12v28M43 28v12" stroke="#8a5a33" stroke-width="4" stroke-linecap="round"/><rect x="5" y="25" width="38" height="10" rx="2" fill="#3f7fc0"/><rect x="8" y="18" width="13" height="8" rx="3" fill="#fff" stroke="#c9c3ae"/>',
    canBuy: '<circle cx="17" cy="17" r="7" fill="#c4372a"/><circle cx="30" cy="16" r="7" fill="#a9bf3a"/><path d="M8 19h32l-3 23H11z" fill="#d9b98a"/><path d="M8 19h32l-1 5H9z" fill="#c19f6d"/>',
}
const PIECE_SAYS: Record<typeof PIECES[number], string> = {
    board: 'You put in the board with the chips. It does the thinking.',
    power: 'You put in the power supply.',
    screen: 'You put in the screen.',
    case: 'You close the case.',
}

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
    if (u.job === 'stock') return held ? 'You put the computer on the stand.' : 'You get the computer from the grass.'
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
    const asks = asking(g)[0], pays = who('pays'), thinks = who('thinks'), looks = who('looks'), comes = who('comes'), takes = who('fetches', 'brings')
    if (asks) return `What do you tell ${asks.name}?`
    if (pays) return `${pays.name} takes it, and gets out ${PRICE} cash.`
    if (looks) return `${looks.name} looks at what you sell.`
    if (thinks) return isConvinced(thinks) ? `${thinks.name} wants one, but has too little cash.` : `${thinks.name} does not want it. Maybe another day.`
    if (takes) return `Sold for ${PRICE} cash! ${takes.name} takes the computer home.`
    if (comes) return `${comes.name} was out for a walk, and has seen your stand.`
    if (u.job === 'tend') return isOpen(g) ? 'Your stand is open while you stand here. Who walks past will see it, and ask you things.' : 'You go to your stand, to open it.'
    if (held) return `You are holding ${RESOURCES[held].one}. Tap the garage to go on.`
    if (b.ready) return 'A finished computer is on your bench. Tap the garage to carry it out.'
    if (isTired(u)) return 'You are very tired. Rest a while, or go to sleep.'
    if (Object.keys(b.lies).length) return 'What you need lies on your bench. Tap the garage to go on.'
    if (b.work) return 'Your computer is not finished. Tap the garage to go on.'
    if (s && !isBuilt(g)) return 'Your stand is not finished. Tap it to go on.'
    if (onStand(g)) return 'Your stand is closed. People can only buy while you stand there.'
    if (grass) return s ? `Your stand is empty. Put ${grass > 1 ? 'the computers' : 'the computer'} on it, so that people can buy ${grass > 1 ? 'them' : 'it'}.` : 'It works, and here it stands. But nobody knows that it is for sale.'
    if (sold === g.npcs.length) return `Everybody here has a computer now, and earns more with it. You have ${cashOf(u)} cash.`
    if (!tvsOf(g)) return scrapOf(g) ? 'You have no old TVs left. People throw them on the scrap heap: tap it to get more.' : 'There are no old TVs left, not even on the scrap heap.'
    if (!sold) return 'This is you, and this is your garage. Tap the garage to build a computer.'
    return `${g.npcs.length - sold} people here have no computer yet. Tap the garage to build the next one.`
}

/** What somebody says when you tap them at home, in the yard, and once the computer is theirs */
interface Talk {home: string, first: string, wants: string, has: string}
const TALK: Record<string, Talk> = {
    Rosa: {
        home: 'I write books, and people buy them. But after one wrong letter I have to type the whole page again.',
        first: 'A typewriter with a window? What is that?',
        wants: `I just fix the letter? Then I want it! Here is ${PRICE}.`,
        has: 'I fix a letter, and the rest of the page stays. Now I finish a book in less than half the time!',
    },
    Omar: {
        home: 'I sell apples. I write down who still has to pay on bits of paper, and then I lose them.',
        first: 'Could this keep a list for me?',
        wants: `A list that I cannot lose! I take it. Here is ${PRICE}.`,
        has: 'Everybody who buys apples is on my list now. No more looking for paper, more time to pick!',
    },
    Kenji: {
        home: 'I make chess puzzles and sell them. But nobody here plays, so I have to try them out against myself.',
        first: 'What does it do? Does it play chess?',
        wants: `Somebody to play with, and more puzzles too! Here is ${PRICE}.`,
        has: 'It tries out my puzzles with me. I make two in the time of one, and it still beats me!',
    },
    Ada: {
        home: 'I draw maps of the stars and sell them. But the sums for one star take me all day.',
        first: 'A TV with buttons? What is it good for?',
        wants: `One star in a minute, not in a day! I take it. Here is ${PRICE}.`,
        has: 'It does the sums, I draw. I make two maps in the time of one!',
    },
}
/** Somebody without words of their own */
const talkOf = (n: Npc): Talk => TALK[n.name] ?? {
    home: `I make ${RESOURCES[waresOf(n)].one}, and people buy it.`, first: 'What is that?', wants: `That would help me at work! Here is ${PRICE}.`,
    has: 'With the computer I work much faster!',
}
const doesOf = (n: Npc) => FLOWS[NPCS[n.id].craft] as Make
/** 14.5 as 14:30 */
const hours = (hour: number) => `${Math.floor(hour) % 24}:${String(Math.floor(hour % 1 * 60)).padStart(2, '0')}`
/** What somebody is out for */
function outing(n: Npc, g: Game): string {
    const o = n.goal, there = !n.path.length
    if (!o) return isOut(lifeOf(n), hourOf(g)) ? 'Thinks about where to go' : 'Goes home'
    if (o.what === 'garden') return there ? 'Sits in the garden' : 'Goes to the garden'
    if (o.what === 'visit') return `${there ? 'Talks to' : 'Goes to see'} ${NPCS[o.who!].name}`
    return o.what === 'stand' ? there ? 'Finds your stand closed' : 'Goes to your stand, to look once more' : 'Strolls around, just like that'
}
const speedOf = (p: Person) => `${Math.round(workSpeed(p) * 100)}%`
/** What somebody does now, how they are, and the plan of their day */
function day(n: Npc, g: Game): string {
    const life = lifeOf(n), hour = hourOf(g), what = waresOf(n), {does, most} = doesOf(n)
    const now = n.doing === 'sleeps' ? 'Sleeps' : n.doing === 'bed' ? 'Goes to bed' : n.doing === 'eats' ? planned(life, hour) >= life.dinner ? 'Eats dinner' : 'Eats breakfast'
        : n.doing === 'home' ? isResting(life, hour) ? 'Rests after dinner' : n.tired ? 'Is tired, and rests' : packs(n, what) >= most! ? 'Has enough to sell, and waits for buyers' : `${does}: ${Math.floor(progress(n.work) * 100)}%`
            : n.doing === 'strolls' ? outing(n, g) : n.doing === 'shops' || n.doing === 'buys' ? `Buys ${RESOURCES[waresOf(g.npcs[n.to])].one} from ${NPCS[n.to].name}`
                : n.doing === 'back' || n.doing === 'brings' ? 'Goes home' : 'At your stand'
    return `${now}\nFood level ${Math.round(fedOf(n))}, energy ${Math.round(energyOf(n))}, work speed ${speedOf(n)}\nUp ${hours(life.wakes)}, out ${life.out.map(([a, b]) => `${hours(a)} to ${hours(b)}`).join(' and ')}, dinner ${hours(life.dinner)}, bed ${hours(life.sleeps)}`
}
/** `neighbourHas`: who they visit owns a computer */
function talk(n: Npc, asked: boolean, neighbourHas = false): string {
    const t = talkOf(n), own = owns(n, 'computers'), cash = cashOf(n)
    if (n.doing === 'asks') return questionOf(n)!.asks
    if (n.doing === 'pays') return t.wants
    if (n.doing === 'looks') return isConvinced(n) ? 'Here it is again!' : t.first
    if (n.doing === 'thinks') return isConvinced(n) ? `I would like it! But I have only ${cash}, and it costs ${PRICE}. I have to sell more ${RESOURCES[waresOf(n)].name.toLowerCase()} first.` : 'Hm. That does not help me. I will think about it.'
    if (!asked) return ''
    if (n.doing === 'sleeps' || n.doing === 'bed') return 'Zzz…'
    if (n.doing === 'eats') return 'Mmm, apples.'
    if (n.doing === 'strolls' && n.goal?.what === 'garden') return n.path.length ? 'I want to sit in the garden for a while.' : 'It is lovely here.'
    if (n.doing === 'strolls' && n.goal?.who !== undefined && !n.path.length && !own && neighbourHas) return `${NPCS[n.goal.who].name} shows me the new computer. I want to see that stand!`
    if (n.doing === 'strolls' && n.goal?.who !== undefined) return `${n.path.length ? 'I want to see how' : 'We talk about this and that,'} ${NPCS[n.goal.who].name} ${n.path.length ? 'is doing' : 'and I'}.`
    if (n.doing === 'strolls' && n.goal?.what === 'stand' && !n.path.length) return 'Closed? Then I come back another day.'
    if (n.doing === 'strolls') return own ? 'I am just out for a walk.' : n.visits ? 'Out for a walk. I keep thinking about that computer of yours.' : 'My work is done for now. I am just out for a walk.'
    if (n.doing === 'shops' || n.doing === 'buys') return isA(waresOf({...n, id: n.to}), 'food') ? 'I am running out of food.' : `I have some cash to spare, and I like what ${NPCS[n.to].name} makes.`
    if (n.doing === 'back') return n.holds ? `I bought ${RESOURCES[n.holds.what].one}.` : 'That was a nice walk. Now I have work to do.'
    return n.doing === 'home' ? own ? t.has : t.home + (n.visits && cash < PRICE ? ` I have saved ${cash} of ${PRICE} for a computer.` : '') : ''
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
        const inside = isInside(game.you) && (!!game.you.job || game.you.asleep)
        if (inside) return {x: mid.x - 0.6, y: mid.y, zoom: tall() ? 17.5 : 12}
        // somebody at your stand: near, between what is over and under the picture
        const s = game.stand, zoom = 23.5 * canvas.clientHeight / Math.max(1, canvas.clientWidth)
        if (s && game.you.job === 'tend' && game.npcs.some(n => AT_STAND.includes(n.doing))) return {x: s.x / 1000 + 0.6, y: s.y / 1000 + (tall() ? -0.9 : 2.8), zoom: tall() ? 22 : 15}
        if (tall() && game.you.job === 'tend') return {x: s!.x / 1000, y: s!.y / 1000 + 1, zoom}
        if (tall() && game.you.job === 'fetch') return {x: game.you.x / 1000, y: game.you.y / 1000 + 4, zoom}
        // all the houses; on a phone upright the garage and the nearest one, and the others are a drag away
        return tall() ? {x: mid.x - 4, y: mid.y + 5, zoom} : {x: mid.x + 4, y: mid.y + 4.4, zoom: Math.max(30, 36 * canvas.clientHeight / canvas.clientWidth)}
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
    const tired = (job: 'build' | 'stand' | 'fetch' | 'stock') => {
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
        if (view.onStand(game.stand, p.x, p.y) && !(isBuilt(game) && !onGrass(game) && (isOpen(game) || !onStand(game)))) {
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
    const guests = Array.from({length: VISITORS.most}, () => $('tags').appendChild(Object.assign(document.createElement('div'), {className: 'tag guest'})))
    const heapTag = $('tags').appendChild(Object.assign(document.createElement('div'), {className: 'tag'}))
    const need = (type: 'buy' | 'eat' | 'sleep') => () => {
        own = false
        tapped = true
        sound.play('select')
        const u = game.you
        if (can(game, {type})) queue.push({type})
        else {
            note = type === 'buy' ? 'You have no cash for apples yet.' : foodOf(u) ? 'You are full.' : `You have no food left. ${grower(game).name} sells some.`
            noteUntil = performance.now() + 4000
        }
    }
    for (const k of ['buy', 'eat', 'sleep'] as const) $(k).onclick = need(k)
    $('fetch').onclick = () => {
        sound.play('select')
        fetch()
    }
    // ── skills: what you have done once, you can do from here ────────────────────────────────────────────────────────
    const say = (text: string) => {
        note = text
        noteUntil = performance.now() + 5000
    }
    /** For each: can it be done now, why not, and doing it */
    const SKILLS: [ResourceId, () => boolean, () => string, () => void][] = [
        ['canBuild', () => canMake(game), noBuild, build],
        ['canStand', () => !!game.stand && !game.stand.open, () => 'You have a stand already, and there is no more wood for a second one.', () => {
            if (!tired('stand')) queue.push({type: 'stand'})
        }],
        ['canStock', () => can(game, {type: 'stock'}), () => !isBuilt(game) ? 'You need a stand for that.' : onGrass(game) ? 'Your stand is full.' : 'There is no computer on the grass.', () => {
            if (!tired('stock')) queue.push({type: 'stock'})
        }],
        ['canSell', () => can(game, {type: 'tend'}), () => isBuilt(game) ? 'There is nothing on your stand. Put a computer on it first.' : 'You need a stand for that.', tend],
        ['canFetch', () => canMove(game, 'fetch'), () => scrapOf(game) ? 'There is no room for more old TVs in your garage.' : 'There are no old TVs left on the heap.', () => fetch()],
        ['canBuy', () => can(game, {type: 'buy'}), () => 'You have no cash for food.', () => need('buy')()],
    ]
    /** Which job of yours a skill is */
    const jobOf: Partial<Record<ResourceId, string>> = {canBuild: 'build', canStand: 'stand', canStock: 'stock', canFetch: 'fetch', canSell: 'tend', canBuy: 'buy'}
    /** What goes into each job, and what comes out: from the tables */
    const nameOf = (what: string) => {
        const all = things(what as What)
        // a group with one thing in it goes by the name of that
        return all.length === 1 ? RESOURCES[all[0]].name : TYPES[what as TypeId].name
    }
    const pills = (a: Record<string, number>) => Object.entries(a).map(([k, n]) => `<i style="background:${trait(k as What, 'color')};color:${k === 'cash' ? 'var(--ink)' : '#fff'}">${n > 0 ? n + ' ' : ''}${nameOf(k)}</i>`).join('')
    const flowOf = (job: Job) => {
        if (job === 'tend') return `${pills({computer: 1})} → ${pills({cash: PRICE})}`
        if (job === 'sleep') return `→ ${pills({energy: 0})}`
        if (job === 'buy') return `${pills({cash: priceOf(waresOf(grower(game)))})} → ${pills({[waresOf(grower(game))]: packOf(waresOf(grower(game)))})}`
        const f = FLOWS[job] as Flow
        return f.kind === 'move' ? `${pills({[f.what]: 0})} ${PLACES[f.from].name} → ${PLACES[f.to].name}` : `${pills(f.takes as Record<string, number>)} → ${Object.keys(f.gives).length ? pills(f.gives as Record<string, number>) : '<i>The stand</i>'}`
    }
    let shownJob: Job | undefined | '' = ''
    /** The job you are at, and which of its steps */
    const showJob = () => {
        const {job} = game.you, card = $('now')
        card.hidden = !!placing || !tapped
        if (job !== shownJob) {
            shownJob = job
            // what was said before is over
            if (job) noteUntil = 0
            const skill = SKILLS.find(([id]) => jobOf[id] === job)?.[0]
            card.className = job ? '' : 'idle'
            card.innerHTML = job ? `<div><svg viewBox="0 0 48 48" aria-hidden="true">${ICONS[skill ?? job]}</svg><b>${skill ? RESOURCES[skill].name : job === 'eat' ? 'Eat' : 'Sleep'}</b><span>${flowOf(job)}</span></div><ol>${PLANS[job].map(([name]) => `<li>${name}</li>`).join('')}</ol>` : '<div><b></b></div>'
        }
        if (job) card.querySelectorAll('li').forEach((el, i) => {
            const at = stepOf(game, job), is = i < at ? 'done' : i === at ? 'at' : ''
            if (el.className !== is) el.className = is
        })
        else {
            const idle = game.you.path.length ? 'Walking' : 'Waiting for you to choose'
            if (card.textContent !== idle) card.querySelector('b')!.textContent = idle
        }
    }
    const skillButtons = SKILLS.map(([id, now, why, run]) => {
        const {name} = RESOURCES[id], el = $('skills').appendChild(Object.assign(document.createElement('button'), {type: 'button', className: 'paper', hidden: true}))
        el.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true">${ICONS[id]}</svg><span>${name}</span><b></b>`
        el.onclick = () => {
            sound.play('select')
            tapped = true
            own = false
            place()
            noteUntil = 0
            if (now()) run()
            else say(why())
        }
        return el
    })
    /** Tells of a new one, and shows which can be used now */
    const showSkills = () => SKILLS.forEach(([id, now], i) => {
        const el = skillButtons[i], n = amount(game.you.has, id)
        if (el.hidden && n) {
            say(`New skill: ${RESOURCES[id].name.toLowerCase()}. Tap its picture on the left to do it again.`)
            sound.play('won')
        }
        el.hidden = !n
        el.classList.toggle('off', !now())
        el.classList.toggle('on', game.you.job === jobOf[id])
        if (el.lastElementChild!.textContent !== String(n)) el.lastElementChild!.textContent = String(n)
    })
    const fill = $('fill')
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
        const n = placing ? undefined : asking(game)[0], q = n && questionOf(n), key = q ? n.name + q.answers.join() : ''
        answers.hidden = !q
        document.body.classList.toggle('asked', !!q)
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
    const show = (time: number) => {
        const fits = !!placing && canPlace(placing.x, placing.y), text = placing ? 'Where should your stand be? Tap a place. People see it when they walk past, so near a path is good.' : speed ? time * 1000 < noteUntil ? note : says(game) : 'Paused. Move the slider to go on.'
        if (line.textContent !== text) line.textContent = text
        $('tvs').textContent = String(tvsOf(game))
        $('computers').textContent = String(onGrass(game) + onStand(game))
        $('cash').textContent = String(cashOf(game.you))
        const part = game.you.job === 'stand' ? progress(game.stand?.work) : game.you.job !== 'build' ? 0 : game.bench.ready ? 1 : progress(game.bench.work)
        bar.hidden = !part
        ;(bar.firstElementChild as HTMLElement).style.width = part * 100 + '%'
        showAnswers()
        // it goes at normal speed while somebody asks
        const pace = asking(game).length && speed > 1 ? '1× for now' : speed ? `${speed}×` : 'Paused'
        if ($('speedIs').textContent !== pace) $('speedIs').textContent = pace
        const all = game.npcs.every(n => owns(n, 'computers'))
        const hour = hourOf(game), you = game.you, omar = grower(game), sells = waresOf(omar)
        $('clock').textContent = `Day ${Math.floor(clock(game) / DAY) + 1}, ${hours(hour)}`
        $('food').textContent = String(foodOf(you))
        $('eat').classList.toggle('due', foodOf(you) > 0 && wantsMeal(you) && you.job !== 'eat')
        $('sleep').classList.toggle('due', (hour >= 22 || hour < 5 || isLow(you, 'energy')) && you.job !== 'sleep')
        // your body: how full, and how awake
        const slow = Math.round(walkSpeed(you) * 100)
        for (const [id, name, value, half, much] of [['fed', 'Food level', fedOf(you), wantsMeal(you), `work ${speedOf(you)}`], ['energy', 'Energy', energyOf(you), energyOf(you) < 50, `walk ${slow}%`]] as const) {
            const scale = $(id), low = isLow(you, id), says_ = `${name} ${Math.round(value)}${low ? `: ${much}` : ''}`
            scale.className = low ? 'low' : half ? 'half' : ''
            scale.querySelector('u')!.style.width = value + '%'
            if (scale.firstElementChild!.textContent !== says_) scale.firstElementChild!.textContent = says_
        }
        // food: when you ask who sells it, or have one meal left
        const wantsFood = asked === omar.id && time * 1000 < askedUntil || foodOf(you) < 2
        const bag = `Buy a bag of ${RESOURCES[sells].name.toLowerCase()} for ${priceOf(sells)} cash: ${packOf(sells)} meals`
        if ($('buy').textContent !== bag) $('buy').textContent = bag
        $('buy').hidden = !wantsFood || !can(game, {type: 'buy'}) || you.job === 'buy' || !!placing || omar.doing !== 'home'
        // the way on when the garage is empty
        const empty = !tvsOf(game) && canMove(game, 'fetch') && !game.bench.work && !game.bench.ready && !game.you.job && !game.you.holds && !all && !placing
        $('fetch').hidden = !empty
        fill.hidden = !!you.job || !!placing || !can(game, {type: 'stock'})
        offer.hidden = !!you.job || !!placing || !can(game, {type: 'tend'})
        plan.hidden = !!game.stand || !!game.you.job || !onGrass(game)
        const does = !placing ? 'Build a stand' : fits ? 'Build it here' : 'It does not fit here'
        if (plan.textContent !== does) plan.textContent = does
        plan.toggleAttribute('disabled', !!placing && !fits)
        $('later').hidden = !placing
        again.hidden = !!game.you.job || !(all || !canMake(game) && !scrapOf(game) && !(onGrass(game) + onStand(game)) && !game.npcs.some(n => n.spot >= 0 || n.doing === 'brings'))
        // the hand taps the garage when that is what to do next
        const next = !game.you.job && !isTired(game.you) && !game.you.path.length && (empty || canMake(game)) && !all && time * 1000 > askedUntil && !onGrass(game) && !onStand(game) && !placing && !game.npcs.some(n => n.doing === 'brings')
        hand.toggleAttribute('hidden', !next)
        if (next) {
            const at = empty ? view.page(HEAP.x + HEAP.w / 2, HEAP.y + HEAP.h, 0.6) : view.page(GARAGE.x + GARAGE.w * 0.72, GARAGE.y + GARAGE.h, 1.6)
            // off the page there is the button
            if (at.x > innerWidth - 40) hand.toggleAttribute('hidden', true)
            hand.style.transform = `translate(${at.x - 20}px, ${at.y + Math.abs(Math.sin(time * 4)) * 14}px)`
        }
        showSkills()
        showJob()
        me.hidden = tapped
        if (!tapped) put(me, view.over('you', 2.7))
        // everybody's name and cash; and one of them speaks: who you tapped, else who is in the yard for a computer
        const heard = time * 1000 < askedUntil ? asked : -1, speaks = heard >= 0 && talk(game.npcs[heard], true) ? heard : placing ? -1 : AT_STAND.map(d => game.npcs.findIndex(n => n.doing === d)).sort((a, b) => b - a)[0]
        game.npcs.forEach((n, i) => {
            const label = n.doing === 'sleeps' ? `${n.name} sleeps` : `${n.name}: ${cashOf(n)} cash, ${foodOf(n)} food`
            if (tags[i].textContent !== label) tags[i].textContent = label
            tags[i].hidden = i === speaks
            const p = view.over(i, n.doing === 'home' && NPCS[n.id].seat === 'sits' ? 2.3 : 2.7)
            tags[i].style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`
        })
        guests.forEach((el, i) => {
            const v = game.visitors[i]
            el.hidden = !v
            if (!v) return
            const p = view.over(v, 2.7), who = v.doing === 'leaves' ? `Back to town: ${cashOf(v)} cash` : `From town: ${cashOf(v)} cash`
            if (el.textContent !== who) el.textContent = who
            el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`
        })
        const scrap = scrapOf(game), h = view.page(HEAP.x + HEAP.w / 2, HEAP.y + HEAP.h / 2, 2.3), lies = `${PLACES.heap.name}: ${scrap} old TV${scrap === 1 ? '' : 's'}`
        if (heapTag.textContent !== lies) heapTag.textContent = lies
        heapTag.style.transform = `translate(${h.x}px, ${h.y}px) translate(-50%, -100%)`
        bubble.hidden = speaks < 0
        if (speaks < 0) return
        const n = game.npcs[speaks], friend = game.npcs[n.goal?.who ?? -1], words = talk(n, speaks === heard, !!friend && owns(friend, 'computers')), now = day(n, game), nowEl = $('day')
        if (nowEl.textContent !== now) nowEl.textContent = now
        // to you they talk, and that is enough to read
        nowEl.hidden = AT_STAND.includes(n.doing)
        const head = `${n.name}: ${cashOf(n)} cash, ${foodOf(n)} food`
        if (bubble.firstElementChild!.textContent !== head) bubble.firstElementChild!.textContent = head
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
        else if (e === 'sold') {
            sound.play('sale')
            rise('you', `+${PRICE}`)
            $('cash').parentElement!.classList.add('got')
            setTimeout(() => $('cash').parentElement!.classList.remove('got'), 900)
        } else if (e === 'home') sound.play('crowd')
        else if (e === 'trade') sound.play('sale', 0.3)
        else if (e === 'bought') sound.play('sale')
        else if (e === 'away') {
            const seller = grower(game), {wakes, out, sleeps} = lifeOf(seller)
            note = `${seller.name} is not there now. Try between ${hours(wakes)} and ${hours(sleeps)}, but not from ${hours(out[0][0])} to ${hours(out[0][1])}.`
            noteUntil = performance.now() + 6000
        } else if (e === 'awake') sound.play('hire')
        else if (!['empty', 'ate', 'left', 'visitor'].includes(e)) sound.play('click')
    }
    const fresh = () => {
        // another day, other walks
        game = createGame(1 + Math.floor(Math.random() * 1e6))
        place()
        queue = []
        tapped = own = false
        asked = -1
        askedUntil = noteUntil = 0
        for (const el of skillButtons) el.hidden = true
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
        // and while somebody waits for your answer there is time to read
        const fast = speed && game.you.asleep ? Math.max(12, speed) : asking(game).length ? Math.min(1, speed) : speed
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
