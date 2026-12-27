import {_testFinish, _testStart} from 'threepipe'
import {Sound} from '../_age-of-internet-fight/sound.js'
import {canMake, createGame, Game, GameEvent, GARAGE, isInside, Order, PIECES, Point, progress, step, TICKS} from './sim.js'
import {GameView} from './view.js'

/**
 * Age of Internet, from scratch: an empty field, a garage, and you. Tap the garage: you go in, take an old television
 * apart, build a computer from its pieces and carry it out. Nothing happens that you do not see somebody do.
 */
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const NUMBERS = ['No', 'One', 'Two', 'Three']
const PIECE_SAYS: Record<typeof PIECES[number], string> = {
    board: 'You put in the board with the chips. It does the thinking.',
    power: 'You put in the power supply.',
    screen: 'You put in the screen.',
    case: 'You close the case.',
}

/** What you are doing now, in a sentence */
function says(g: Game): string {
    const u = g.you, b = g.bench, more = g.tvs ? `${NUMBERS[g.tvs]} old TV${g.tvs > 1 ? 's' : ''} left.` : ''
    if (u.making) {
        if (u.carries === 'computer') return 'It works! You carry it outside.'
        if (u.carries === 'tv') return 'You bring the old TV to your bench.'
        if (b.has === 'nothing') return 'You go and get an old TV.'
        if (b.has === 'computer') return 'It works!'
        if (!u.busy) return 'You go to your bench.'
        if (b.has === 'tv') return 'You take the old TV apart. Its pieces will make a computer.'
        return b.pieces < PIECES.length ? PIECE_SAYS[PIECES[b.pieces]] : 'You switch it on…'
    }
    if (u.carries) return `You are holding ${u.carries === 'tv' ? 'an old TV' : 'a computer'}. Tap the garage to go on.`
    if (b.has === 'computer') return 'A finished computer is on your bench. Tap the garage to carry it out.'
    if (b.has !== 'nothing') return 'Your computer is not finished. Tap the garage to go on.'
    if (!g.computers) return 'This is you, and this is your garage. Tap the garage to build a computer.'
    if (g.tvs) return `${g.computers === 1 ? 'Your first computer!' : 'Two computers.'} ${more} Tap the garage to build another.`
    return 'Three computers, and no old TVs left. But there is nobody here who could buy one.'
}

async function init() {
    const view = new GameView($<HTMLCanvasElement>('mcanvas')), sound = new Sound(), canvas = view.viewer.canvas
    let game = createGame(), queue: Order[] = [], tapped = false

    // ── the camera: near when you work, wider when you are out. Move or zoom it yourself, and it stays yours until the next tap on the garage
    let own = false
    const mid = {x: (GARAGE.x + GARAGE.w / 2) / 1000, y: (GARAGE.y + GARAGE.h / 2) / 1000}
    const tall = () => canvas.clientWidth / Math.max(1, canvas.clientHeight) < 1
    const wanted = () => {
        const inside = isInside(game.you)
        return {x: mid.x + (inside ? -0.6 : 0.2), y: mid.y + (inside ? 0 : 2.4), zoom: (inside ? 12 : 19) * (tall() ? 1.45 : 1)}
    }
    const follow = (dt: number) => {
        if (own) return
        const to = wanted(), k = 1 - Math.exp(-dt * 3)
        view.x += (to.x - view.x) * k
        view.y += (to.y - view.y) * k
        view.zoom += (to.zoom - view.zoom) * k
    }

    // ── fingers and mouse ────────────────────────────────────────────────────────────────────────────────────────────
    const tap = (p: Point) => {
        tapped = true
        if (view.onGarage(p.x, p.y)) {
            own = false
            sound.play('select')
            queue.push({type: 'make'})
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
    const line = $('line'), bar = $('bar'), hand = document.getElementById('hand')!, me = $('me'), again = $('again')
    const show = (time: number) => {
        const text = says(game)
        if (line.textContent !== text) line.textContent = text
        $('tvs').textContent = String(game.tvs)
        $('computers').textContent = String(game.computers)
        const part = progress(game.bench)
        bar.hidden = !part
        ;(bar.firstElementChild as HTMLElement).style.width = part * 100 + '%'
        again.hidden = canMake(game)
        // the hand taps the garage when that is what to do next
        const next = !game.you.making && !game.you.path.length && canMake(game)
        hand.toggleAttribute('hidden', !next)
        if (next) {
            const p = view.page(GARAGE.x + GARAGE.w * 0.72, GARAGE.y + GARAGE.h, 1.6)
            hand.style.transform = `translate(${p.x - 20}px, ${p.y + Math.abs(Math.sin(time * 4)) * 14}px)`
        }
        me.hidden = tapped
        if (!tapped) {
            const p = view.you(2.7)
            me.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`
        }
    }
    const react = (e: GameEvent) => {
        if (e === 'on') sound.play('free')
        else if (e === 'made') sound.play('hire')
        else if (e !== 'empty') sound.play('click')
    }
    const fresh = () => {
        game = createGame()
        queue = []
        tapped = own = false
        view.reset(game)
    }
    again.onclick = fresh
    $('mute').onclick = () => {
        sound.muted = !sound.muted
        $('mute').textContent = sound.muted ? 'Sound off' : 'Sound on'
        $('mute').setAttribute('aria-pressed', String(sound.muted))
    }
    fresh()
    Object.assign(view, wanted())

    // ── the clock ────────────────────────────────────────────────────────────────────────────────────────────────────
    let before = performance.now(), owed = 0
    view.viewer.addEventListener('preFrame', () => {
        const now = performance.now(), dt = Math.min(0.1, (now - before) / 1000)
        before = now
        owed = Math.min(owed + dt, 0.25)
        while (owed >= 1 / TICKS) {
            owed -= 1 / TICKS
            step(game, queue)
            queue = []
            view.stepped(game)
            game.events.forEach(react)
            // the small sound of tools
            if (game.you.busy && game.tick % 9 === 0) sound.play('click')
        }
        follow(dt)
        view.draw(game, owed * TICKS, dt)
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
