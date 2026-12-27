import {_testFinish, _testStart} from 'threepipe'
import {COUNTER, draft as rivalDraft, Level, random, Rival} from './ai.js'
import {
    createFight, CROWD_USERS, defaultStats, Draft, DRAFT, Fight, FightEvent, HALF_H, HALF_W, Kind, KINDS, KindStats, MONOPOLY_TICKS, Order,
    ROUND_TICKS, Side, Stats, step, TICKS, Unit, usersOf,
} from './sim.js'
import {Sound} from './sound.js'
import {FightView, TEAM} from './view.js'

/**
 * Age of Internet, first step: only the fight, in grey boxes. Sales reps beat ads, ads beat open source, open source
 * beats sales reps. Ten short rounds against a rival or a friend on the same screen. The question it answers: does
 * anyone ask for one more?
 */
const ROUNDS = 10
const NAMES: Record<Kind, string> = {sales: 'Sales reps', ads: 'Ad crews', open: 'Open sourcers'}
const SHORT: Record<Kind, string> = {sales: 'Sales', ads: 'Ads', open: 'Open'}
const ABOUT: Record<Kind, string> = {
    sales: 'Fast. A long run makes the next hit a charge.',
    ads: 'Shoot from far. Fall over when touched.',
    open: 'Slow. Standing still, they stop a charge.',
}
const icon = (k: Kind) => `<svg viewBox="0 0 40 40" aria-hidden="true">${{
    sales: '<path d="M6 25h24v5H6z" fill="#4c5654"/><path d="M27 14h4v13h-4zM14 13h9v12h-9z" fill="#8d918b"/><path d="M15 5h7v7h-7z" fill="#5f6a67"/><circle cx="10" cy="32" r="4"/><circle cx="29" cy="32" r="4"/><path d="M2 17h9v7H2z"/>',
    ads: '<path d="M8 15h10v14H8zM9 30h3v6H9zM14 30h3v6h-3z" fill="#8d918b"/><path d="M9 6h8v8H9z" fill="#5f6a67"/><path d="M17 17 36 8v20L17 22z"/>',
    open: '<path d="M8 15h10v14H8zM9 30h3v6H9zM14 30h3v6h-3z" fill="#8d918b"/><path d="M9 6h8v8H9z" fill="#5f6a67"/><path d="M22 3h2v33h-2zM24 3h13v9H24z"/>',
}[k]}</svg>`
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const html = (s: string) => {
    const t = document.createElement('template')
    t.innerHTML = s.trim()
    return t.content.firstElementChild as HTMLElement
}

type Mode = Level | 'two'
interface Match {mode: Mode, round: number, wins: Side[] | (Side | 2)[], drafts: [Draft, Draft], last?: [Draft, Draft], dealt: Fight['dealt'], brought: [Draft, Draft], rand: () => number}
const none = (): Draft => ({sales: 0, ads: 0, open: 0})

async function init() {
    const view = new FightView($<HTMLCanvasElement>('mcanvas')), sound = new Sound()
    const query = new URLSearchParams(location.search)
    let stats: Stats = defaultStats()
    let fight: Fight, rivals: Rival[] = [], match: Match | undefined
    let playing = false, paused = false, ended = 0
    let queue: Order[] = []
    const selected = new Set<number>()
    let matches = 0

    // ── what everybody sees: floating words, the bars, the clock ──────────────────────────────────────────────────────
    const floats = $('float')
    const say = (text: string, x: number, y: number, color: string, size = 17) => {
        if (floats.childElementCount > 16) return
        const p = view.page(x, y, 2.6), b = document.createElement('b')
        b.textContent = text
        b.style.cssText = `left:${p.x}px;top:${p.y}px;color:${color};font-size:${size}px`
        b.onanimationend = () => b.remove()
        floats.append(b)
    }
    const dark = ['#075558', '#b02f12']
    let lastWord = 0, lastShout = 0
    /** The big moments: not more than three a second, over the fight and not on it */
    const shout = (text: string, e: {x: number, y: number}, s: Side) => {
        const now = performance.now()
        if (now - lastShout < 330) return
        lastShout = now
        say(text, e.x, e.y - 1500, dark[s], 21)
    }
    const react = (e: FightEvent) => {
        const now = performance.now()
        if (e.type === 'hit') {
            if (e.charge) {
                sound.play('charge')
                shout('Deal!', e, e.side)
            } else {
                sound.play(e.from === 'sales' ? 'sale' : e.from === 'ads' ? 'click' : 'free')
                if (e.strong && now - lastWord > 260) {
                    lastWord = now
                    say({sales: 'Sold', ads: 'Click', open: 'Free'}[e.from], e.x, e.y, dark[e.side], 15)
                }
            }
        } else if (e.type === 'brace') {
            sound.play('brace')
            shout('No thanks!', e, e.side)
        } else if (e.type === 'shoot') sound.play('shoot', 0.05)
        else if (e.type === 'quit') {
            sound.play('quit')
            say('I quit', e.unit.x, e.unit.y, '#10201f')
        } else if (e.type === 'hire') sound.play('hire')
        else if (e.type === 'crowd' && e.owner !== -1) {
            sound.play('crowd')
            const c = fight.crowds[e.index]
            say(`+${CROWD_USERS} users`, c.x, c.y, dark[e.owner], 26)
        }
    }

    const pips = $('pips'), warn = $('warn')
    const [bar0, bar1] = Array.from($('share').children) as HTMLElement[]
    const showTop = () => {
        const [a, b] = usersOf(fight), all = fight.crowds.length * CROWD_USERS
        bar0.style.width = a / all * 100 + '%'
        bar1.style.width = b / all * 100 + '%'
        $('us0').textContent = `${a} users`
        $('us1').textContent = `${b} users`
        $('clock').textContent = String(Math.max(0, Math.ceil((ROUND_TICKS - fight.tick) / TICKS)))
        const holder = fight.monopoly[0] ? 0 : fight.monopoly[1] ? 1 : -1
        warn.hidden = holder === -1 || fight.winner !== -1
        if (holder !== -1) warn.textContent = `${side(holder as Side)} ${plural(holder as Side) ? 'have' : 'has'} every user. Monopoly in ${Math.ceil((MONOPOLY_TICKS - fight.monopoly[holder]) / TICKS)}`
    }
    const side = (s: Side) => match?.mode === 'two' ? s ? 'Red' : 'Teal' : s ? 'The rival' : 'You'
    const plural = (s: Side) => match?.mode !== 'two' && s === 0

    // ── the buttons under the map ─────────────────────────────────────────────────────────────────────────────────────
    const own = (k?: Kind) => fight.units.filter(u => u.side === 0 && (!k || u.kind === k))
    const select = (units: Unit[], add = false) => {
        if (!add) selected.clear()
        units.forEach(u => selected.add(u.id))
        if (units.length) sound.play('select')
        showHud()
    }
    const squads = $('squads'), hires = [$('hire0'), $('hire1')]
    const makeHud = () => {
        const two = match?.mode === 'two'
        document.body.classList.toggle('two', two)
        squads.hidden = two
        hires[1].hidden = !two
        squads.innerHTML = `<div><p>Select</p><div class="row"><button type="button" class="unit" data-all><b style="font-size:18px">All</b></button>${KINDS.map(k => `<button type="button" class="unit" data-kind="${k}">${icon(k)}<span>${SHORT[k]}</span><em></em></button>`).join('')}</div></div>`
        squads.querySelectorAll<HTMLElement>('button').forEach(b => b.onclick = () => select(own(b.dataset.kind as Kind | undefined)))
        hires.forEach((h, s) => {
            h.innerHTML = `<div><p>Next hire</p><div class="row">${KINDS.map(k => `<button type="button" class="unit" data-kind="${k}">${icon(k)}<span>${SHORT[k]}</span><u></u></button>`).join('')}</div></div>`
            h.querySelectorAll<HTMLElement>('button').forEach(b => b.onclick = () => {
                queue.push({type: 'hire', side: s as Side, kind: b.dataset.kind as Kind})
                sound.play('select')
            })
        })
    }
    const showHud = () => {
        if (!playing) return
        squads.querySelectorAll<HTMLButtonElement>('button').forEach(b => {
            const units = own(b.dataset.kind as Kind | undefined)
            b.disabled = !units.length
            b.setAttribute('aria-pressed', String(units.length > 0 && units.every(u => selected.has(u.id)) && units.length === selected.size))
            const n = b.querySelector('em')
            if (n) n.textContent = String(units.length)
        })
        hires.forEach((h, s) => h.querySelectorAll<HTMLElement>('button').forEach(b => {
            const on = fight.hire[s].kind === b.dataset.kind
            b.setAttribute('aria-pressed', String(on))
            ;(b.querySelector('u') as HTMLElement).style.width = on ? fight.hire[s].progress / 120 * 100 + '%' : '0'
        }))
    }

    // ── orders from the mouse, the keys and fingers ───────────────────────────────────────────────────────────────────
    const canvas = view.viewer.canvas, box = $('box'), lines = document.getElementById('lines')!
    const near = (p: {x: number, y: number}, reach: number, ok: (u: Unit) => boolean) => {
        let best: Unit | undefined, d = reach
        for (const u of fight.units) {
            // a unit stands up from the map: its middle is a little further up the page than its place
            const e = Math.hypot(u.x - p.x, u.y - 700 - p.y)
            if (ok(u) && e < d) {
                d = e
                best = u
            }
        }
        return best
    }
    /** Of the same kind, close together: what a finger means by "these" */
    const squadOf = (u: Unit) => fight.units.filter(o => o.side === u.side && o.kind === u.kind && Math.hypot(o.x - u.x, o.y - u.y) < 6000)
    const command = (s: Side, ids: number[], p: {x: number, y: number}, fightThere = false) => {
        ids = ids.filter(id => fight.units.some(u => u.id === id && u.side === s))
        if (!ids.length) return
        const x = Math.max(-HALF_W, Math.min(HALF_W, p.x)), y = Math.max(-HALF_H, Math.min(HALF_H, p.y))
        const target = near(p, 1500, u => u.side !== s)
        if (target && !fightThere) {
            queue.push({type: 'attack', side: s, ids, target: target.id})
            view.mark(target.x, target.y, TEAM[target.side])
        } else {
            // to a place with enemies: fight the way there; to an empty one: just go
            const enemies = fight.units.some(u => u.side !== s && Math.hypot(u.x - x, u.y - y) < 3200)
            queue.push({type: 'go', side: s, ids, x, y, fight: fightThere || enemies})
            view.mark(x, y, enemies || fightThere ? '#ffcf1a' : '#ffffff')
        }
        sound.play('order')
    }
    interface Press {x: number, y: number, at: number, kind: 'box' | 'pull', side: Side, ids: number[], moved: boolean, line?: SVGLineElement, unit?: Unit}
    const presses = new Map<number, Press>()
    let attackMove = false, lastTap = {at: 0, kind: '' as Kind | ''}
    const active = () => playing && !paused && fight.winner === -1
    canvas.addEventListener('contextmenu', e => e.preventDefault())
    canvas.addEventListener('pointerdown', e => {
        sound.unlock()
        if (!active()) return
        const p = view.ground(e.clientX, e.clientY), two = match!.mode === 'two', mouse = e.pointerType === 'mouse'
        if (mouse && !two && e.button === 2) return command(0, [...selected], p)
        if (e.button) return
        if (mouse && !two && attackMove) {
            attackMove = false
            return command(0, [...selected], p, true)
        }
        const unit = near(p, mouse ? 1300 : 2300, u => two || u.side === 0)
        const pull = unit && (two || !mouse)
        presses.set(e.pointerId, {
            x: e.clientX, y: e.clientY, at: performance.now(), kind: pull ? 'pull' : 'box', side: unit?.side ?? 0, moved: false, unit,
            ids: pull ? (selected.has(unit.id) ? [...selected] : squadOf(unit).map(u => u.id)) : [],
        })
        canvas.setPointerCapture(e.pointerId)
    })
    canvas.addEventListener('pointermove', e => {
        const d = presses.get(e.pointerId)
        if (!d || !active()) return
        if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 12) return
        d.moved = true
        if (d.kind === 'pull') {
            if (!d.line) {
                d.line = document.createElementNS('http://www.w3.org/2000/svg', 'line')
                d.line.setAttribute('stroke', '#fff')
                d.line.setAttribute('stroke-width', '6')
                d.line.setAttribute('stroke-linecap', 'round')
                d.line.setAttribute('stroke-dasharray', '1 14')
                lines.append(d.line)
            }
            const set = (k: string, v: number) => d.line!.setAttribute(k, String(v))
            set('x1', d.x)
            set('y1', d.y)
            set('x2', e.clientX)
            set('y2', e.clientY)
        } else if (match!.mode !== 'two') {
            box.hidden = false
            Object.assign(box.style, {left: Math.min(d.x, e.clientX) + 'px', top: Math.min(d.y, e.clientY) + 'px', width: Math.abs(e.clientX - d.x) + 'px', height: Math.abs(e.clientY - d.y) + 'px'})
        }
    })
    const release = (e: PointerEvent, cancelled: boolean) => {
        const d = presses.get(e.pointerId)
        presses.delete(e.pointerId)
        d?.line?.remove()
        if (d?.kind === 'box') box.hidden = true
        if (!d || !active() || cancelled) return
        const p = view.ground(e.clientX, e.clientY), two = match!.mode === 'two', mouse = e.pointerType === 'mouse'
        if (d.kind === 'pull' && d.moved) {
            if (!two) selectQuietly(d.ids)
            return command(d.side, d.ids, p)
        }
        if (two) return
        if (d.moved) {
            const [x0, x1] = [Math.min(d.x, e.clientX), Math.max(d.x, e.clientX)], [y0, y1] = [Math.min(d.y, e.clientY), Math.max(d.y, e.clientY)]
            return select(own().filter(u => {
                const s = view.page(u.x, u.y, 1)
                return s.x >= x0 && s.x <= x1 && s.y >= y0 && s.y <= y1
            }), e.shiftKey)
        }
        const now = performance.now()
        if (d.unit) {
            const twice = now - lastTap.at < 350 && lastTap.kind === d.unit.kind
            lastTap = {at: now, kind: d.unit.kind}
            return select(twice ? own(d.unit.kind) : mouse ? [d.unit] : squadOf(d.unit), e.shiftKey)
        }
        if (mouse) select([])
        else if (selected.size) command(0, [...selected], p)
    }
    const selectQuietly = (ids: number[]) => {
        selected.clear()
        ids.forEach(id => selected.add(id))
        showHud()
    }
    canvas.addEventListener('pointerup', e => release(e, false))
    canvas.addEventListener('pointercancel', e => release(e, true))
    window.addEventListener('keydown', e => {
        if (!active() || match!.mode === 'two' || e.metaKey || e.ctrlKey || (e.target as HTMLElement).tagName === 'INPUT') return
        const n = ['1', '2', '3'].indexOf(e.key), h = ['q', 'w', 'e'].indexOf(e.key.toLowerCase())
        if (n >= 0) select(own(KINDS[n]))
        else if (h >= 0) queue.push({type: 'hire', side: 0, kind: KINDS[h]})
        else if (e.key === ' ') {
            e.preventDefault()
            select(own())
        } else if (e.key.toLowerCase() === 'a') attackMove = selected.size > 0
        else if (e.key.toLowerCase() === 's') queue.push({type: 'stop', side: 0, ids: [...selected]})
    })

    // ── the sheets: start, draft, result, numbers ─────────────────────────────────────────────────────────────────────
    const sheet = $('sheet')
    const open = (card: HTMLElement | undefined) => {
        sheet.replaceChildren(...card ? [card] : [])
        sheet.hidden = !card
        ;(card?.querySelector('.go') as HTMLElement | null)?.focus({preventScroll: true})
    }
    const triangle = () => `<div class="tri">${KINDS.map(k => `<div>${icon(k)}<b>${NAMES[k]}</b><br>beat ${NAMES[KINDS.find(o => COUNTER[o] === k)!].toLowerCase()}<br>${ABOUT[k]}</div>`).join('')}</div>`

    /** Two rivals fight behind the start sheet */
    const demo = () => {
        match = undefined
        playing = false
        const rand = random(Date.now())
        fight = createFight([rivalDraft('easy', rand), rivalDraft('easy', rand)], stats)
        rivals = [new Rival(0, 'hard', rand), new Rival(1, 'normal', rand)]
        view.reset(fight)
        $('top').hidden = $('hud').hidden = true
        warn.hidden = true
    }

    const start = () => {
        demo()
        const card = html(`<div class="card">
            <div><h1>The fight test</h1><p style="margin-top:8px;font-size:18px">Age of Internet, first step: grey boxes, one map, ten short rounds. Win the users in the three crowds, or make every rival quit.</p></div>
            ${triangle()}
            <div class="wrap"><button type="button" class="go" data-mode="normal">Play a rival</button>
                <button type="button" class="soft" data-mode="easy">Easy rival</button><button type="button" class="soft" data-mode="hard">Hard rival</button>
                <button type="button" class="soft" data-mode="two">Two players, one screen</button></div>
            <p id="how"></p>
            <div class="wrap"><button type="button" class="soft" id="numbers">Change the numbers</button></div></div>`)
        const touch = matchMedia('(pointer: coarse)').matches
        card.querySelector('#how')!.innerHTML = touch ?
            '<b>Controls.</b> Drag from a unit to send its squad. Or tap a squad, then tap where it goes. Drag over empty ground to select many.' :
            '<b>Controls.</b> Drag to select, right click to send. 1, 2, 3 select a kind, space selects all, Q, W, E choose the next hire. A then click fights the way there, S stops.'
        card.querySelectorAll<HTMLElement>('[data-mode]').forEach(b => b.onclick = () => {
            sound.unlock()
            match = {mode: b.dataset.mode as Mode, round: 0, wins: [], drafts: [{sales: 4, ads: 4, open: 4}, {sales: 4, ads: 4, open: 4}], dealt: [none(), none()], brought: [none(), none()], rand: random(Date.now())}
            draftSheet()
        })
        ;(card.querySelector('#numbers') as HTMLElement).onclick = numbers
        open(card)
    }

    const draftSheet = () => {
        const m = match!, two = m.mode === 'two'
        const card = html(`<div class="card"><div><h2>Round ${m.round + 1} of ${ROUNDS}</h2><p style="margin-top:4px">Pick twelve. ${m.last && !two ? `Last time the rival brought ${KINDS.filter(k => m.last![1][k]).map(k => `${m.last![1][k]} ${SHORT[k].toLowerCase()}`).join(', ')}.` : 'Each side starts with twelve units.'}</p></div>
            <div class="drafts"></div><div class="wrap"><button type="button" class="go">Fight</button><button type="button" class="soft" data-even>Four of each</button><button type="button" class="soft" data-quit>Menu</button></div></div>`)
        const go = card.querySelector('.go') as HTMLButtonElement, columns = card.querySelector('.drafts')!
        const refresh: (() => void)[] = []
        const total = (d: Draft) => d.sales + d.ads + d.open
        for (const s of (two ? [0, 1] : [0]) as Side[]) {
            const d = m.drafts[s]
            const col = html(`<div class="col"><h3 style="color:var(${s ? '--b' : '--a'});font-size:20px">${two ? side(s) : 'Your army'}: <span></span></h3></div>`)
            for (const k of KINDS) {
                const row = html(`<div class="pick">${icon(k)}<div><b>${NAMES[k]}</b><small>beat ${NAMES[KINDS.find(o => COUNTER[o] === k)!].toLowerCase()}</small></div><button type="button" aria-label="One less: ${NAMES[k]}">−</button><output></output><button type="button" aria-label="One more: ${NAMES[k]}">+</button></div>`)
                const [less, more] = Array.from(row.querySelectorAll('button'))
                less.onclick = () => {
                    d[k]--
                    refresh.forEach(r => r())
                }
                more.onclick = () => {
                    // over twelve: the kind there is most of gives one
                    if (total(d) === DRAFT) d[KINDS.filter(o => o !== k).reduce((a, b) => d[b] > d[a] ? b : a)]--
                    d[k]++
                    refresh.forEach(r => r())
                }
                refresh.push(() => {
                    row.querySelector('output')!.textContent = String(d[k])
                    less.disabled = !d[k]
                    more.disabled = d[k] === DRAFT
                })
                col.append(row)
            }
            refresh.push(() => {
                col.querySelector('h3 span')!.textContent = `${total(d)} of ${DRAFT}`
            })
            columns.append(col)
        }
        refresh.push(() => {
            go.disabled = m.drafts.slice(0, two ? 2 : 1).some(d => total(d) !== DRAFT)
        })
        ;(card.querySelector('[data-even]') as HTMLElement).onclick = () => {
            m.drafts.forEach(d => Object.assign(d, {sales: 4, ads: 4, open: 4}))
            refresh.forEach(r => r())
        }
        ;(card.querySelector('[data-quit]') as HTMLElement).onclick = start
        go.onclick = begin
        refresh.forEach(r => r())
        open(card)
    }

    const begin = () => {
        const m = match!
        if (m.mode !== 'two') m.drafts[1] = rivalDraft(m.mode, m.rand, m.last?.[0])
        const drafts = m.drafts.map(d => ({...d})) as [Draft, Draft]
        fight = createFight(drafts, stats)
        rivals = m.mode === 'two' ? [] : [new Rival(1, m.mode, m.rand)]
        m.last = drafts
        for (const s of [0, 1]) for (const k of KINDS) m.brought[s][k] += drafts[s][k]
        queue = []
        selected.clear()
        presses.clear()
        ended = 0
        view.reset(fight)
        view.stepped(fight)
        playing = true
        paused = false
        $('top').hidden = $('hud').hidden = false
        pips.innerHTML = Array.from({length: ROUNDS}, (_, i) => `<i style="background:${m.wins[i] === undefined ? '' : m.wins[i] === 2 ? '#fff' : TEAM[m.wins[i]]}"></i>`).join('')
        makeHud()
        if (m.mode !== 'two') own().forEach(u => selected.add(u.id))
        showHud()
        showTop()
        open(undefined)
    }

    const result = () => {
        const m = match!, w = fight.winner as Side | 2
        m.wins.push(w as any)
        m.round++
        for (const s of [0, 1]) for (const k of KINDS) m.dealt[s][k] += fight.dealt[s][k]
        const score = [0, 1].map(s => m.wins.filter(x => x === s).length)
        const why = {quit: m.mode === 'two' ? 'Everyone on the other side quit.' : w ? 'Everyone on your side quit.' : 'Every rival quit.', monopoly: 'Every user was held for ten seconds.', time: 'More users when the time ran out.'}[fight.reason!]
        const last = m.round >= ROUNDS
        sound.play(m.mode === 'two' || w === 0 ? 'won' : 'lost')
        const word = w === 2 ? 'A draw' : m.mode === 'two' ? `${side(w)} wins` : w ? 'The rival wins' : 'You win'
        const card = html(`<div class="card" style="width:min(620px,100%)"><div><h2>${last ? `${score[0]} to ${score[1]}${score[0] === score[1] ? ', a tie' : m.mode === 'two' ? `, ${side(score[0] > score[1] ? 0 : 1)} wins the match` : score[0] > score[1] ? ', you win the match' : ', the rival wins the match'}` : word}</h2>
            <p style="margin-top:4px">${last ? `Last round: ${word.toLowerCase()}. ` : ''}${w === 2 ? '' : why} ${last ? '' : `${score[0]} to ${score[1]} after ${m.round}.`}</p></div></div>`)
        if (last) {
            matches++
            const row = (name: string, s: number, of: Draft[]) => `<tr><td>${name}</td>${KINDS.map(k => `<td>${of[s][k]}</td>`).join('')}</tr>`
            card.append(html(`<table><thead><tr><th>Ten rounds</th>${KINDS.map(k => `<th>${SHORT[k]}</th>`).join('')}</tr></thead><tbody>
                ${[0, 1].map(s => row(`${side(s as Side)}: brought`, s, m.brought) + row(`${side(s as Side)}: damage`, s, m.dealt)).join('')}</tbody></table>`))
        }
        const actions = html(`<div class="wrap"><button type="button" class="go">${last ? 'One more match' : 'Next round'}</button><button type="button" class="soft">Menu</button></div>`)
        const [next, menu] = Array.from(actions.querySelectorAll('button'))
        next.onclick = () => {
            if (last) Object.assign(m, {round: 0, wins: [], dealt: [none(), none()], brought: [none(), none()]})
            draftSheet()
        }
        menu.onclick = start
        card.append(actions)
        open(card)
    }

    /** The numbers of the units, to change between rounds; saved in this browser when it allows that */
    const FIELDS: [keyof KindStats, string, number][] = [['health', 'Health', 1], ['damage', 'Damage', 1], ['bonus', 'Extra against its prey', 1], ['every', 'Seconds between hits', 1 / TICKS], ['range', 'Reach (m)', 0.001], ['speed', 'Speed (m/s)', TICKS / 1000], ['charge', 'Charge', 1]]
    const save = (s?: Stats) => {
        try {
            if (s) localStorage.setItem('aoi-fight-stats', JSON.stringify(s))
            else localStorage.removeItem('aoi-fight-stats')
        } catch {/* a page that may not save starts from the defaults */}
    }
    try {
        const s = JSON.parse(localStorage.getItem('aoi-fight-stats') ?? 'null')
        if (s) for (const k of KINDS) for (const [f] of FIELDS) if (Number.isInteger(s[k]?.[f])) (stats[k][f] as number) = s[k][f]
    } catch {/* the defaults */}
    const setNumber = (k: Kind, f: keyof KindStats, value: number) => {
        const v = Math.round(value)
        if (Number.isFinite(v) && v >= (f === 'health' || f === 'every' ? 1 : 0)) (stats[k][f] as number) = v
        save(stats)
    }
    const numbers = () => {
        const card = html(`<div class="card"><div><h2>The numbers</h2><p style="margin-top:4px">They count from the next round. Keep the ones that feel right.</p></div><div style="overflow-x:auto"><table><thead><tr><th></th>${KINDS.map(k => `<th>${NAMES[k]}</th>`).join('')}</tr></thead><tbody></tbody></table></div>
            <div class="wrap"><button type="button" class="go">Done</button><button type="button" class="soft">Back to the first numbers</button></div></div>`)
        for (const [f, label, unit] of FIELDS) {
            const tr = html(`<table><tbody><tr><td>${label}</td></tr></tbody></table>`).querySelector('tr')!
            for (const k of KINDS) {
                const td = document.createElement('td'), input = document.createElement('input')
                input.type = 'number'
                input.min = '0'
                input.step = String(unit === 1 ? 1 : 0.05)
                input.setAttribute('aria-label', `${NAMES[k]}: ${label}`)
                input.value = String(Math.round((stats[k][f] as number) * unit * 100) / 100)
                input.onchange = () => setNumber(k, f, Number(input.value) / unit)
                td.append(input)
                tr.append(td)
            }
            card.querySelector('tbody')!.append(tr)
        }
        const [done, back] = Array.from(card.querySelectorAll<HTMLElement>('.wrap button'))
        done.onclick = start
        back.onclick = () => {
            stats = defaultStats()
            save()
            numbers()
        }
        open(card)
    }

    $('menu').onclick = () => {
        paused = true
        const card = html('<div class="card" style="width:min(460px,100%)"><h2>Paused</h2><div class="wrap"><button type="button" class="go">Go on</button><button type="button" class="soft">Leave the match</button></div></div>')
        const [on, leave] = Array.from(card.querySelectorAll('button'))
        on.onclick = () => {
            paused = false
            open(undefined)
        }
        leave.onclick = start
        open(card)
    }
    $('mute').onclick = () => {
        sound.muted = !sound.muted
        $('mute').textContent = sound.muted ? 'Sound off' : 'Sound on'
        $('mute').setAttribute('aria-pressed', String(sound.muted))
    }

    // ── the clock: whole steps of the fight, as many as the time asks for, and a picture between two of them ──────────
    let before = performance.now(), owed = 0
    const slice = 1 / TICKS
    const advance = () => {
        step(fight, [...queue, ...rivals.flatMap(r => r.think(fight))])
        queue = []
    }
    const tick = (dt: number) => {
        if (!paused) owed = Math.min(owed + dt, 0.25)
        while (owed >= slice) {
            owed -= slice
            advance()
            view.stepped(fight)
            if (playing) {
                fight.events.forEach(react)
                for (const e of fight.events) if (e.type === 'quit') selected.delete(e.unit.id)
                showTop()
                showHud()
            }
        }
        view.draw(fight, owed / slice, paused ? 0 : dt, selected)
        if (fight.winner === -1) return
        ended += dt
        if (playing && ended > 1.4) {
            playing = false
            selected.clear()
            $('hud').hidden = true
            result()
        } else if (!match && ended > 2.5) {
            ended = 0
            demo()
        }
    }
    start()
    view.viewer.addEventListener('preFrame', () => {
        const now = performance.now(), dt = Math.min(0.1, (now - before) / 1000)
        before = now
        tick(dt)
    })
    // a hidden page stops the round
    document.addEventListener('visibilitychange', () => {
        if (document.hidden && active()) $('menu').click()
    })
    if (query.has('debug')) Object.assign(window, {fightTest: {view, get fight() {
        return fight
    }, get match() {
        return match
    }, get matches() {
        return matches
    }, selected}})
}

_testStart()
init().finally(_testFinish)
