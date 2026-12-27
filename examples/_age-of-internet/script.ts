import {_testFinish, _testStart} from 'threepipe'
import {Sound} from '../_age-of-internet-fight/sound.js'
import {
    can, canFetch, canMake, canPlace, clock, createGame, DAY, Game, GameEvent, GARAGE, Goods, HEAP, HOMES, HOUR, hourOf, isHungry, isInside, isOpen, isOut, likes, MEALS, Name,
    Neighbour, OMAR, onGrass, onStand, Order, PIECES, Point, PRICE, progress, step, TICKS, TIME, VISITORS, waiting,
} from './sim.js'
import {GameView} from './view.js'

/**
 * Age of Internet, from scratch: an empty field, a garage, and you. Tap the garage: you go in, take an old television
 * apart, build a computer from its pieces and carry it out. Then build a stand with a
 * sign. People stroll about in their free time: who walks past it looks, and buys, or not. Nothing happens that you do not
 * see somebody do.
 */
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const PIECE_SAYS: Record<typeof PIECES[number], string> = {
    board: 'You put in the board with the chips. It does the thinking.',
    power: 'You put in the power supply.',
    screen: 'You put in the screen.',
    case: 'You close the case.',
}

/** What happens now, in a sentence */
function says(g: Game): string {
    const u = g.you, b = g.bench, s = g.stand, grass = onGrass(g), who = (...doing: Neighbour['doing'][]) => g.neighbours.find(n => doing.includes(n.doing)), sold = g.neighbours.filter(n => n.has).length
    if (u.job === 'sell') {
        const {name, doing} = g.neighbours[u.to]
        return doing === 'pays' ? `${name} pays you ${PRICE} cash.` : `You go over to ${name}.`
    }
    if (u.job === 'stand' || u.carries === 'wood') {
        if (!s!.wood) return u.carries === 'wood' ? 'You carry the wood to its place.' : 'You get wood from beside the garage.'
        if (!u.busy) return 'You go to the stand.'
        return s!.built < TIME.stand * 0.4 ? 'You build a table.' : 'You put up a sign: for sale.'
    }
    if (u.asleep) return 'You sleep until seven. Tap anything to get up.'
    if (u.job === 'sleep') return 'You go to bed.'
    if (u.job === 'eat') return u.lift ? 'You eat.' : 'You go to your food.'
    if (u.job === 'buy') return u.lift ? 'You buy a bag of apples.' : 'You go to Omar to buy food.'
    if (u.job === 'scrap') return u.carries === 'tv' ? 'You carry the old TV to your garage.' : u.path.length ? 'You walk to the scrap heap.' : 'You pull out an old TV.'
    if (u.job === 'stock') return u.carries ? 'You put the computer on the stand.' : 'You get the computer from the grass.'
    if (u.job === 'make') {
        if (u.carries === 'computer') return isOpen(g) ? 'It works! You bring it to your stand.' : 'It works! You carry it outside.'
        if (u.carries === 'tv') return 'You bring the old TV to your bench.'
        if (b.has === 'nothing') return 'You go and get an old TV.'
        if (b.has === 'computer') return 'It works!'
        if (!u.busy) return 'You go to your bench.'
        if (b.has === 'tv') return 'You take the old TV apart. Its pieces will make a computer.'
        return b.pieces < PIECES.length ? PIECE_SAYS[PIECES[b.pieces]] : 'You switch it on…'
    }
    const wait = waiting(g), looks = who('looks'), comes = who('comes'), takes = who('fetches', 'brings')
    if (wait.length > 1) return `${wait.map(n => n.name).join(' and ').replace(/ and (?=.* and )/, ', ')} want to buy a computer. Tap one of them.`
    if (wait.length) return `${wait[0].name} wants to buy a computer.`
    if (looks) return `${looks.name} looks at what you sell.`
    if (comes) return `${comes.name} was out for a walk, and has seen your stand.`
    if (takes) return `Sold for ${PRICE} cash! ${takes.name} takes the computer home.`
    if (u.carries) return `You are holding ${u.carries === 'tv' ? 'an old TV' : 'a computer'}. Tap the garage to go on.`
    if (b.has === 'computer') return 'A finished computer is on your bench. Tap the garage to carry it out.'
    if (b.has !== 'nothing') return 'Your computer is not finished. Tap the garage to go on.'
    if (s && !isOpen(g)) return 'Your stand is not finished. Tap it to go on.'
    if (grass) return s ? 'A computer still stands on the grass. Tap your stand to put it there.' : 'It works, and here it stands. But nobody knows that it is for sale.'
    if (onStand(g)) return 'Your stand is open. People are out in their free time, and who walks past will see it.'
    if (sold === g.neighbours.length) return `Everybody here has a computer now, and earns more with it. You have ${u.cash} cash.`
    if (!g.tvs) return g.scrap ? 'You have no old TVs left. People throw them on the scrap heap: tap it to get more.' : 'There are no old TVs left, not even on the scrap heap.'
    if (!sold) return 'This is you, and this is your garage. Tap the garage to build a computer.'
    return `${g.neighbours.length - sold} people here have no computer yet. Tap the garage to build the next one.`
}

/** What somebody says when you tap them at home, in the yard, and once the computer is theirs */
const GOODS: Record<Goods, {does: string, one: string}> = {book: {does: 'Writes a book', one: 'a book'}, apples: {does: 'Picks apples', one: 'apples'}, puzzles: {does: 'Makes chess puzzles', one: 'chess puzzles'}, map: {does: 'Draws a star map', one: 'a star map'}}
const TALK: Record<Name, {home: string, first: string, no?: string, wants: string, has: string}> = {
    Rosa: {
        home: 'I write books, and people buy them. But after one wrong letter I have to type the whole page again.',
        first: 'A typewriter with a window? What is that?',
        wants: `One wrong letter, and I type the whole page again. On this I could just fix the letter! I'll give you ${PRICE} for it.`,
        has: 'I fix a letter, and the rest of the page stays. Now I finish a book in less than half the time!',
    },
    Omar: {
        home: 'I sell apples. I write down who still has to pay on bits of paper, and then I lose them.',
        first: 'Could this keep a list for me?',
        wants: `I have sold enough apples now! This will keep my list, and never lose it. Here is ${PRICE}.`,
        has: 'Everybody who buys apples is on my list now. No more looking for paper, more time to pick!',
    },
    Kenji: {
        home: 'I make chess puzzles and sell them. But nobody here plays, so I have to try them out against myself.',
        first: 'What does it do? Does it play chess?',
        no: `It does play chess? Hm. ${PRICE} is a lot of cash for that. I will think about it.`,
        wants: `I kept thinking about it. It could play chess with me! Then the other chair would not matter! I'll give you ${PRICE} for it.`,
        has: 'It tries out my puzzles with me. I make two in the time of one, and it still beats me!',
    },
    Ada: {
        home: 'I draw maps of the stars and sell them. But the sums for one star take me all day.',
        first: 'A TV with buttons? What is it good for?',
        no: 'It does sums? I do not trust a machine with my stars yet. Maybe another day.',
        wants: `I have thought about it. One star in a minute, not in a day! I'll give you ${PRICE} for it.`,
        has: 'It does the sums, I draw. I make two maps in the time of one!',
    },
}
/** 14.5 as 14:30 */
const hours = (hour: number) => `${Math.floor(hour) % 24}:${String(Math.floor(hour % 1 * 60)).padStart(2, '0')}`
/** What somebody is out for */
function outing(n: Neighbour, g: Game): string {
    const o = n.goal, there = !n.path.length
    if (!o) return isOut(HOMES.find(h => h.name === n.name)!.life, hourOf(g)) ? 'Thinks about where to go' : 'Goes home'
    if (o.what === 'garden') return there ? 'Sits in the garden' : 'Goes to the garden'
    if (o.what === 'visit') return `${there ? 'Talks to' : 'Goes to see'} ${HOMES[o.who!].name}`
    return o.what === 'stand' ? 'Goes to your stand, to look once more' : 'Strolls around, just like that'
}
/** What somebody does now, and the plan of their day */
function day(n: Neighbour, g: Game): string {
    const h = HOMES.find(o => o.name === n.name)!, {life} = h, {what, most} = h.craft, all = n.has ? h.craft.with : h.craft.byHand
    const now = n.doing === 'sleeps' ? 'Sleeps' : n.doing === 'bed' ? 'Goes to bed' : n.doing === 'eats' ? n.meals ? 'Eats dinner' : 'Eats breakfast'
        : n.doing === 'home' ? n.meals > 1 && life.evening === 'rests' ? 'Rests after dinner' : n.goods >= most ? 'Has enough to sell, and waits for buyers' : `${GOODS[what].does}: ${Math.floor(n.made / all * 100)}%`
            : n.doing === 'strolls' ? outing(n, g) : n.doing === 'shops' || n.doing === 'buys' ? `Buys ${n.to === OMAR ? 'food' : GOODS[HOMES[n.to].craft.what].one} from ${HOMES[n.to].name}`
                : n.doing === 'back' || n.doing === 'brings' ? 'Goes home' : 'At your stand'
    return `${now}${isHungry(g, n) && n.doing !== 'sleeps' ? '. Hungry!' : ''}\nUp ${hours(life.wakes)}, out ${life.out.map(([a, b]) => `${hours(a)} to ${hours(b)}`).join(' and ')}, dinner ${hours(life.dinner)}, bed ${hours(life.sleeps)}`
}
/** `neighbourHas`: who they visit owns a computer */
function talk(n: Neighbour, asked: boolean, neighbourHas = false): string {
    const t = TALK[n.name]
    if (n.doing === 'waits') return t.wants
    // looks first, then makes up their mind
    if (n.doing === 'looks') return likes(n) || n.wait < TIME.look ? t.first : n.cash < PRICE ? `I would like it! But I have only ${n.cash}, and it costs ${PRICE}. I have to sell more apples first.` : t.no!
    if (!asked) return ''
    if (n.doing === 'sleeps' || n.doing === 'bed') return 'Zzz…'
    if (n.doing === 'eats') return 'Mmm, apples.'
    if (n.doing === 'strolls' && n.goal?.what === 'garden') return n.path.length ? 'I want to sit in the garden for a while.' : 'It is lovely here.'
    if (n.doing === 'strolls' && n.goal?.who !== undefined && !n.path.length && !n.has && neighbourHas) return `${HOMES[n.goal.who].name} shows me the new computer. I want to see that stand!`
    if (n.doing === 'strolls' && n.goal?.who !== undefined) return `${n.path.length ? 'I want to see how' : 'We talk about this and that,'} ${HOMES[n.goal.who].name} ${n.path.length ? 'is doing' : 'and I'}.`
    if (n.doing === 'strolls') return n.has ? 'I am just out for a walk.' : n.visits ? 'Out for a walk. I keep thinking about that computer of yours.' : 'My work is done for now. I am just out for a walk.'
    if (n.doing === 'shops' || n.doing === 'buys') return n.to === OMAR ? 'I am running out of food.' : `I have some cash to spare, and I like what ${HOMES[n.to].name} makes.`
    if (n.doing === 'back') return n.carries ? `I bought ${n.carries in GOODS ? GOODS[n.carries as Goods].one : 'something'}.` : 'That was a nice walk. Now I have work to do.'
    return n.doing === 'home' ? n.has ? t.has : t.home + (n.visits && n.cash < PRICE ? ` I have saved ${n.cash} of ${PRICE} for a computer.` : '') : ''
}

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
        if (tall() && game.you.job === 'scrap') return {x: game.you.x / 1000, y: game.you.y / 1000 + 4, zoom: 23.5 * canvas.clientHeight / Math.max(1, canvas.clientWidth)}
        // all the houses; on a phone upright the garage and the nearest one, and the others are a drag away
        return tall() ? {x: mid.x - 4, y: mid.y + 5, zoom: 23.5 * canvas.clientHeight / Math.max(1, canvas.clientWidth)} : {x: mid.x + 4, y: mid.y + 4.4, zoom: Math.max(30, 36 * canvas.clientHeight / canvas.clientWidth)}
    }
    const follow = (dt: number) => {
        if (own) return
        const to = wanted(), k = 1 - Math.exp(-dt * 3)
        view.x += (to.x - view.x) * k
        view.y += (to.y - view.y) * k
        view.zoom += (to.zoom - view.zoom) * k
    }

    // ── fingers and mouse ────────────────────────────────────────────────────────────────────────────────────────────
    const sell = (to: number) => {
        own = false
        queue.push({type: 'sell', to})
    }
    const fetch = () => {
        own = false
        if (canFetch(game)) queue.push({type: 'scrap'})
        else {
            note = game.scrap ? 'There is no room for more old TVs in your garage. Build a computer first.' : 'There are no old TVs left on the heap.'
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
        if (view.onStand(game.stand, p.x, p.y) && !(isOpen(game) && !onGrass(game))) {
            own = false
            sound.play('select')
            queue.push({type: isOpen(game) ? 'stock' : 'stand'})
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
            queue.push({type: 'make'})
            return
        }
        const who = view.onNeighbour(p.x, p.y)
        if (who >= 0) {
            if (game.neighbours[who].doing === 'waits') sell(who)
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
    const guests = Array.from({length: VISITORS}, () => $('tags').appendChild(Object.assign(document.createElement('div'), {className: 'tag guest'})))
    const heapTag = $('tags').appendChild(Object.assign(document.createElement('div'), {className: 'tag'}))
    const need = (type: 'buy' | 'eat' | 'sleep') => () => {
        own = false
        tapped = true
        sound.play('select')
        const u = game.you
        if (can(game, {type})) queue.push({type})
        else {
            note = type === 'buy' ? 'You have no cash for apples yet.' : u.food ? 'You are not hungry yet.' : 'You have no food left. Omar sells apples.'
            noteUntil = performance.now() + 4000
        }
    }
    for (const k of ['buy', 'eat', 'sleep'] as const) $(k).onclick = need(k)
    $('fetch').onclick = () => {
        sound.play('select')
        fetch()
    }
    /** Who the button sells to: the one you tapped last, else the first who came */
    const buyer = () => game.neighbours[asked]?.doing === 'waits' ? asked : game.neighbours.findIndex(n => n.doing === 'waits')
    offer.onclick = () => {
        sound.play('select')
        if (buyer() >= 0) sell(buyer())
    }
    plan.onclick = () => {
        sound.play('select')
        own = false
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
        $('tvs').textContent = String(game.tvs)
        $('computers').textContent = String(onGrass(game) + onStand(game))
        $('cash').textContent = String(game.you.cash)
        const part = game.you.job === 'stand' && game.stand ? Math.min(1, game.stand.built / TIME.stand) : game.you.job === 'make' ? progress(game.bench) : 0
        bar.hidden = !part
        ;(bar.firstElementChild as HTMLElement).style.width = part * 100 + '%'
        const to = buyer(), all = game.neighbours.every(n => n.has)
        const hour = hourOf(game), you = game.you, since = (clock(game) - you.ate) / HOUR
        $('clock').textContent = `Day ${Math.floor(clock(game) / DAY) + 1}, ${hours(hour)}`
        $('food').textContent = String(you.food)
        $('eat').classList.toggle('due', you.food > 0 && since >= 11 && you.job !== 'eat')
        $('sleep').classList.toggle('due', (hour >= 22 || hour < 5) && you.job !== 'sleep')
        $('hungry').hidden = !isHungry(game, you)
        // apples: when you ask Omar, or have one meal left
        const wantsFood = asked === OMAR && time * 1000 < askedUntil || you.food < 2
        const bag = `Buy a bag of apples for ${HOMES[OMAR].craft.price} cash: ${MEALS} meals`
        if ($('buy').textContent !== bag) $('buy').textContent = bag
        $('buy').hidden = !wantsFood || !can(game, {type: 'buy'}) || you.job === 'buy' || !!placing || game.neighbours[OMAR].doing !== 'home'
        // the way on when the garage is empty
        const empty = !game.tvs && canFetch(game) && game.bench.has === 'nothing' && !game.you.job && !game.you.carries && !all && !placing
        $('fetch').hidden = !empty
        offer.hidden = to < 0 || game.you.job === 'sell' || !!placing
        plan.hidden = !!game.stand || !!game.you.job || !onGrass(game)
        const does = !placing ? 'Build a stand' : fits ? 'Build it here' : 'It does not fit here'
        if (plan.textContent !== does) plan.textContent = does
        plan.toggleAttribute('disabled', !!placing && !fits)
        $('later').hidden = !placing
        const deal = to < 0 ? '' : `Sell it to ${game.neighbours[to].name} for ${PRICE} cash`
        if (to >= 0 && offer.textContent !== deal) offer.textContent = deal
        again.hidden = !!game.you.job || !(all || !canMake(game) && !game.scrap && !(onGrass(game) + onStand(game)) && !game.neighbours.some(n => n.spot >= 0 || n.doing === 'brings'))
        // the hand taps the garage when that is what to do next
        const next = !game.you.job && !game.you.path.length && (empty || canMake(game)) && !all && time * 1000 > askedUntil && !onGrass(game) && !onStand(game) && !placing && !game.neighbours.some(n => n.doing === 'brings')
        hand.toggleAttribute('hidden', !next)
        if (next) {
            const at = empty ? view.page(HEAP.x + HEAP.w / 2, HEAP.y + HEAP.h, 0.6) : view.page(GARAGE.x + GARAGE.w * 0.72, GARAGE.y + GARAGE.h, 1.6)
            // off the page there is the button
            if (at.x > innerWidth - 40) hand.toggleAttribute('hidden', true)
            hand.style.transform = `translate(${at.x - 20}px, ${at.y + Math.abs(Math.sin(time * 4)) * 14}px)`
        }
        me.hidden = tapped
        if (!tapped) put(me, view.over('you', 2.7))
        // everybody's name and cash; and one of them speaks: who you tapped, else who is in the yard for a computer
        const heard = time * 1000 < askedUntil ? asked : -1, speaks = heard >= 0 && talk(game.neighbours[heard], true) ? heard : game.you.job === 'sell' || placing ? -1 : to >= 0 ? to : game.neighbours.findIndex(n => n.doing === 'looks')
        game.neighbours.forEach((n, i) => {
            const label = n.doing === 'sleeps' ? `${n.name} sleeps` : `${n.name}: ${n.cash} cash, ${n.food} food`
            if (tags[i].textContent !== label) tags[i].textContent = label
            tags[i].hidden = i === speaks
            const p = view.over(i, n.doing === 'home' && n.name !== 'Omar' ? 2.3 : 2.7)
            tags[i].style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`
        })
        guests.forEach((el, i) => {
            const v = game.visitors[i]
            el.hidden = !v
            if (!v) return
            const p = view.over(v, 2.7), who = v.doing === 'leaves' ? `Back to town: ${v.cash} cash` : `From town: ${v.cash} cash`
            if (el.textContent !== who) el.textContent = who
            el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`
        })
        const h = view.page(HEAP.x + HEAP.w / 2, HEAP.y + HEAP.h / 2, 2.3), lies = `Scrap heap: ${game.scrap} old TV${game.scrap === 1 ? '' : 's'}`
        if (heapTag.textContent !== lies) heapTag.textContent = lies
        heapTag.style.transform = `translate(${h.x}px, ${h.y}px) translate(-50%, -100%)`
        bubble.hidden = speaks < 0
        if (speaks < 0) return
        const n = game.neighbours[speaks], words = talk(n, speaks === heard, !!game.neighbours[n.goal?.who ?? -1]?.has), now = day(n, game), nowEl = $('day')
        if (nowEl.textContent !== now) nowEl.textContent = now
        const head = `${n.name}: ${n.cash} cash, ${n.food} food`
        if (bubble.firstElementChild!.textContent !== head) bubble.firstElementChild!.textContent = head
        if (bubble.lastElementChild!.textContent !== words) {
            bubble.lastElementChild!.textContent = words
        }
        // at the stand from below, so that one still sees the sign, unless there is no room
        const feet = view.over(speaks, -0.25), below = n.spot >= 0 && feet.y + bubble.offsetHeight + 16 < $('say').offsetTop
        bubble.classList.toggle('below', below)
        put(bubble, below ? {x: feet.x, y: feet.y + bubble.offsetHeight + 12} : view.over(speaks, n.doing === 'home' && n.name !== 'Omar' ? 2.3 : 2.7))
    }
    /** What somebody just earned rises over them */
    const rise = (who: 'you' | number, cash: number) => {
        const el = $('tags').appendChild(Object.assign(document.createElement('div'), {className: 'plus', textContent: `+${cash}`})), p = view.over(who, 3.3)
        el.style.left = p.x + 'px'
        el.style.top = p.y + 'px'
        setTimeout(() => el.remove(), 1500)
    }
    const react = (e: GameEvent) => {
        if (e === 'on') sound.play('free')
        else if (e === 'made' || e === 'stand' || e === 'shelf') sound.play('hire')
        else if (e === 'asks') sound.play('order')
        else if (e === 'sold') {
            sound.play('sale')
            rise('you', PRICE)
            $('cash').parentElement!.classList.add('got')
            setTimeout(() => $('cash').parentElement!.classList.remove('got'), 900)
        } else if (e === 'home') sound.play('crowd')
        else if (e === 'trade') sound.play('sale', 0.3)
        else if (e === 'bought') sound.play('sale')
        else if (e === 'away') {
            note = 'Omar is not at the stand now. He is there from about 5:30 to 13:00, and from 15:30 to 21:00.'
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
        const fast = speed && game.you.asleep ? Math.max(12, speed) : speed
        owed += dt * fast
        while (owed >= 1 / TICKS) {
            owed -= 1 / TICKS
            step(game, queue)
            queue = []
            view.stepped(game)
            game.events.forEach(react)
            for (const o of game.sales) rise(o.by, o.cash)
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
