import {_testFinish, _testStart} from 'threepipe'
import {Sound} from '../_age-of-internet-fight/sound.js'
import {canMake, canSell, computers, createGame, Game, GameEvent, GARAGE, isInside, Order, PIECES, Point, PRICE, progress, step, TICKS} from './sim.js'
import {GameView} from './view.js'

/**
 * Age of Internet, from scratch: an empty field, a garage, and you. Tap the garage: you go in, take an old television
 * apart, build a computer from its pieces and carry it out. Rosa sees it, comes over, and buys it with cash of her own.
 * Nothing happens that you do not see somebody do.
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
    const u = g.you, b = g.bench, r = g.rosa.doing, out = computers(g)
    if (u.job === 'sell') return r === 'pays' ? `Rosa pays you ${PRICE} cash.` : 'You go over to Rosa.'
    if (u.job === 'make') {
        if (u.carries === 'computer') return 'It works! You carry it outside.'
        if (u.carries === 'tv') return 'You bring the old TV to your bench.'
        if (b.has === 'nothing') return 'You go and get an old TV.'
        if (b.has === 'computer') return 'It works!'
        if (!u.busy) return 'You go to your bench.'
        if (b.has === 'tv') return 'You take the old TV apart. Its pieces will make a computer.'
        return b.pieces < PIECES.length ? PIECE_SAYS[PIECES[b.pieces]] : 'You switch it on…'
    }
    if (r === 'waits') return 'Rosa wants to buy your computer.'
    if (r === 'comes') return 'Rosa has seen your computer. She comes over.'
    if (r === 'fetches' || r === 'brings') return `You sold it for ${PRICE} cash! Rosa takes the computer home.`
    if (u.carries) return `You are holding ${u.carries === 'tv' ? 'an old TV' : 'a computer'}. Tap the garage to go on.`
    if (b.has === 'computer') return 'A finished computer is on your bench. Tap the garage to carry it out.'
    if (b.has !== 'nothing') return 'Your computer is not finished. Tap the garage to go on.'
    if (r === 'uses') return `Rosa writes her book on your computer now. ${out ? `You have ${out} more, but she needs only one` : 'She needs only one'}, and nobody else lives here yet.`
    if (out) return 'Your first computer! Somebody may see it out here.'
    return 'This is you, and this is your garage. Tap the garage to build a computer.'
}

/** What Rosa says: when she wants something, and when you tap her or her house */
function rosaSays(g: Game, asked: boolean): string {
    const r = g.rosa.doing
    if (r === 'waits') return `One wrong letter, and I type the whole page again. On this I could just fix the letter! I'll give you ${PRICE} for it.`
    if (r === 'uses') return asked ? 'I fixed a letter, and the rest of the page stayed. I will finish my book this year!' : ''
    if (r === 'types') return asked ? 'I am writing a book. But after one wrong letter I have to type the whole page again.' : ''
    return ''
}

async function init() {
    const view = new GameView($<HTMLCanvasElement>('mcanvas')), sound = new Sound(), canvas = view.viewer.canvas
    let game = createGame(), queue: Order[] = [], tapped = false, askedUntil = 0, speed = 1

    // ── the camera: near when you work, wider when you are out. Move or zoom it yourself, and it stays yours until the next tap on the garage
    let own = false
    const mid = {x: (GARAGE.x + GARAGE.w / 2) / 1000, y: (GARAGE.y + GARAGE.h / 2) / 1000}
    const tall = () => canvas.clientWidth / Math.max(1, canvas.clientHeight) < 1
    const wanted = () => {
        const inside = isInside(game.you)
        if (inside) return {x: mid.x - 0.6, y: mid.y, zoom: tall() ? 17.5 : 12}
        // the garage and the house, both
        return {x: mid.x - 4.9, y: mid.y + 2.9, zoom: Math.max(20, 23.5 * canvas.clientHeight / Math.max(1, canvas.clientWidth))}
    }
    const follow = (dt: number) => {
        if (own) return
        const to = wanted(), k = 1 - Math.exp(-dt * 3)
        view.x += (to.x - view.x) * k
        view.y += (to.y - view.y) * k
        view.zoom += (to.zoom - view.zoom) * k
    }

    // ── fingers and mouse ────────────────────────────────────────────────────────────────────────────────────────────
    const sell = () => {
        own = false
        queue.push({type: 'sell'})
    }
    const tap = (p: Point) => {
        tapped = true
        if (view.onGarage(p.x, p.y)) {
            own = false
            sound.play('select')
            queue.push({type: 'make'})
            return
        }
        if (view.onRosa(p.x, p.y)) {
            if (canSell(game)) sell()
            else askedUntil = performance.now() + 6000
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
    const line = $('line'), bar = $('bar'), hand = document.getElementById('hand')!, me = $('me'), again = $('again'), offer = $('offer'), rosaTag = $('rosa'), bubble = $('bubble')
    offer.onclick = () => {
        sound.play('select')
        sell()
    }
    const put = (el: HTMLElement, p: Point) => {
        // on the page, whole
        const half = el.offsetWidth / 2 + 8, x = Math.max(half, Math.min(innerWidth - half, p.x)), y = Math.max(el.offsetHeight + 90, p.y)
        el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`
    }
    const show = (time: number) => {
        const text = speed ? says(game) : 'Paused. Move the slider to go on.'
        if (line.textContent !== text) line.textContent = text
        $('tvs').textContent = String(game.tvs)
        $('computers').textContent = String(computers(game))
        $('cash').textContent = String(game.you.cash)
        const part = progress(game.bench)
        bar.hidden = !part
        ;(bar.firstElementChild as HTMLElement).style.width = part * 100 + '%'
        offer.hidden = !canSell(game) || game.you.job === 'sell'
        again.hidden = game.rosa.doing !== 'uses' || !!game.you.job
        // the hand taps the garage when that is what to do next
        const r = game.rosa.doing, next = !game.you.job && !game.you.path.length && canMake(game) && r === 'types' && !computers(game)
        hand.toggleAttribute('hidden', !next)
        if (next) {
            const p = view.page(GARAGE.x + GARAGE.w * 0.72, GARAGE.y + GARAGE.h, 1.6)
            hand.style.transform = `translate(${p.x - 20}px, ${p.y + Math.abs(Math.sin(time * 4)) * 14}px)`
        }
        me.hidden = tapped
        if (!tapped) put(me, view.over('you', 2.7))
        // her name and her own cash, or what she has to say
        const talk = rosaSays(game, time * 1000 < askedUntil)
        bubble.hidden = !talk
        rosaTag.hidden = !!talk
        const tag = `Rosa has ${game.rosa.cash} cash`
        if (rosaTag.textContent !== tag) rosaTag.textContent = tag
        if (talk && bubble.lastElementChild!.textContent !== talk) bubble.lastElementChild!.textContent = talk
        put(talk ? bubble : rosaTag, view.over('rosa', r === 'types' || r === 'uses' ? 2.3 : 2.7))
    }
    const react = (e: GameEvent) => {
        if (e === 'on') sound.play('free')
        else if (e === 'made') sound.play('hire')
        else if (e === 'asks') sound.play('order')
        else if (e === 'sold') {
            sound.play('sale')
            $('cash').parentElement!.classList.add('got')
            setTimeout(() => $('cash').parentElement!.classList.remove('got'), 900)
        } else if (e === 'home') sound.play('crowd')
        else if (e !== 'empty') sound.play('click')
    }
    const fresh = () => {
        game = createGame()
        queue = []
        tapped = own = false
        askedUntil = 0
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
        owed += dt * speed
        while (owed >= 1 / TICKS) {
            owed -= 1 / TICKS
            step(game, queue)
            queue = []
            view.stepped(game)
            game.events.forEach(react)
            // the small sound of tools
            if (game.you.busy && game.tick % 9 === 0) sound.play('click', 0.12)
        }
        follow(dt)
        // legs and hands would only flicker at ten times the speed
        view.draw(game, owed * TICKS, dt * Math.min(3, speed))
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
