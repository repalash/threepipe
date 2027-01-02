import {BIOMES} from '../biomes/index.js'
import type {Bonus, EndReason} from '../game/run.js'

const CSS = `
.pk-hud{position:fixed;inset:0;pointer-events:none;z-index:20;-webkit-touch-callout:none;font:500 16px/1.2 "Avenir Next",Avenir,"Segoe UI",system-ui,sans-serif;color:#f4efe4;
  text-shadow:0 1px 6px rgba(0,0,0,.45);user-select:none;-webkit-user-select:none}
.pk-top{position:absolute;left:calc(env(safe-area-inset-left,0px) + clamp(16px,2.2vw,40px));top:calc(env(safe-area-inset-top,0px) + clamp(14px,2.2vw,30px));display:flex;flex-direction:column;gap:12px}
.pk-stat{display:flex;align-items:center;gap:10px;font-size:clamp(14px,1.3vw,20px);white-space:nowrap}
.pk-stat svg{width:1.35em;height:1.35em;filter:drop-shadow(0 1px 3px rgba(0,0,0,.4))}
.pk-fuel{display:flex;align-items:center;gap:12px}
.pk-fuel svg{width:clamp(20px,1.9vw,30px);height:clamp(20px,1.9vw,30px)}
.pk-gauge{display:flex;gap:2px}
.pk-gauge i{display:block;width:clamp(2px,.28vw,4px);height:clamp(10px,1vw,16px);background:rgba(244,239,228,.28)}
.pk-gauge i.on{background:#f4efe4;box-shadow:0 0 4px rgba(0,0,0,.25)}
.pk-low .pk-gauge i.on{background:#ff8a5c}.pk-low{animation:pkblink 1s ease-in-out infinite}
@keyframes pkblink{50%{opacity:.45}}
.pk-dist{position:absolute;left:0;right:0;text-align:center;top:calc(env(safe-area-inset-top,0px) + clamp(10px,1.7vw,24px));font-size:clamp(20px,2.3vw,36px);font-weight:400;letter-spacing:.01em}
.pk-dist small{display:block;font-size:.42em;font-weight:500;opacity:.75;letter-spacing:.04em}
.pk-progress{width:clamp(90px,12vw,190px);height:2px;margin:7px auto 0;background:rgba(244,239,228,.32);position:relative}
.pk-progress b{position:absolute;left:0;top:0;height:2px;background:#f4efe4}
.pk-pops{position:absolute;left:50%;top:22%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:6px}
.pk-pop{font-size:clamp(17px,1.9vw,28px);font-weight:500;color:#f4efe4;animation:pkpop 1.8s ease-out forwards;white-space:nowrap}
.pk-pop small{display:block;text-align:center;font-size:.62em;color:#fff}
@keyframes pkpop{0%{transform:scale(.4);opacity:0}12%{transform:scale(1.15);opacity:1}22%{transform:scale(1)}80%{opacity:1}100%{transform:translateY(-40px);opacity:0}}
.pk-live{position:absolute;left:50%;top:15%;transform:translateX(-50%);font-size:clamp(14px,1.5vw,20px);color:#f4efe4;opacity:.85}
.pk-pedal{position:absolute;bottom:calc(env(safe-area-inset-bottom,0px) + clamp(18px,3.4vw,54px));width:clamp(64px,6.8vw,116px);aspect-ratio:1;pointer-events:auto;touch-action:none;box-sizing:border-box;
  border-radius:50%;border:2px solid rgba(244,239,228,.85);background:rgba(20,18,12,.16);-webkit-tap-highlight-color:transparent;-webkit-touch-callout:none;transition:transform .08s,background .08s;display:flex;align-items:center;justify-content:center}
.pk-pedal::after{content:'';position:absolute;inset:-28px} /* a thumb needs more than the circle */
.pk-pedal svg{width:46%;height:46%;filter:drop-shadow(0 1px 3px rgba(0,0,0,.35))}
.pk-pedal.down{transform:scale(.93);background:rgba(244,239,228,.3)}
.pk-brake{left:calc(env(safe-area-inset-left,0px) + clamp(18px,2.2vw,44px))}.pk-gas{right:calc(env(safe-area-inset-right,0px) + clamp(18px,2.2vw,44px))}
.pk-btns{position:absolute;top:calc(env(safe-area-inset-top,0px) + clamp(8px,1.3vw,20px));right:calc(env(safe-area-inset-right,0px) + clamp(10px,1.5vw,28px));display:flex;gap:4px}
.pk-btns button{width:44px;height:44px;pointer-events:auto;border:0;background:none;display:flex;align-items:center;justify-content:center;cursor:pointer;-webkit-tap-highlight-color:transparent}
.pk-btns svg{width:26px;height:26px;filter:drop-shadow(0 1px 3px rgba(0,0,0,.45))}
.pk-panel{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(440px,calc(100vw - 32px));box-sizing:border-box;padding:22px 24px;
  border-radius:22px;background:rgba(24,21,14,.62);-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);border:1px solid rgba(244,239,228,.14);box-shadow:0 24px 70px rgba(0,0,0,.45);pointer-events:auto;text-align:center}
.pk-panel h1{margin:0 0 4px;font-size:clamp(28px,6vw,44px);font-weight:400;letter-spacing:.01em;color:#f4efe4}
.pk-panel h2{margin:0 0 14px;font-size:18px;font-weight:600;opacity:.8}
.pk-panel .row{display:flex;justify-content:space-between;margin:6px 0;font-size:18px}
.pk-panel .row span:last-child{font-variant-numeric:tabular-nums}
.pk-panel ul{list-style:none;padding:0;margin:10px 0;max-height:150px;overflow:auto;font-size:15px;font-weight:600;opacity:.9}
.pk-panel button{font:inherit;font-size:17px;margin:10px 5px 0;padding:12px 24px;border:0;border-radius:999px;cursor:pointer;color:#241c10;background:#f0e6d0}
.pk-panel button:hover{background:#fff8e8}.pk-panel button:focus-visible{outline:2px solid #ffb25c;outline-offset:2px}
.pk-panel button.alt{background:rgba(244,239,228,.14);color:#f4efe4}.pk-panel button.alt:hover{background:rgba(244,239,228,.24)}
.pk-panel p{font-size:14px;font-weight:600;opacity:.75;margin:12px 0 0}
.pk-hide{display:none!important}
@media (min-width:760px){.pk-panel.pk-side{left:auto;right:calc(env(safe-area-inset-right,0px) + 5vw);top:44%;transform:translateY(-50%);width:min(380px,40vw)}}
.pk-panel.pk-menu{width:min(760px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:auto;padding:16px 18px}
.pk-section{font-size:13px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;opacity:.6;margin:12px 0 4px;text-align:left}
.pk-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.pk-panel button.pk-card{margin:0;border-radius:14px;background:rgba(244,239,228,.1);color:#f4efe4;border:1px solid rgba(244,239,228,.12);padding:10px 10px 8px;display:flex;flex-direction:column;align-items:flex-start;text-align:left;gap:2px;font-size:16px;min-height:76px}
.pk-card small{font-size:11.5px;font-weight:600;opacity:.75;line-height:1.25}
.pk-card i{font-style:normal;font-size:12px;font-weight:700;margin-top:auto;opacity:.85}
.pk-editor{text-align:left}
.pk-editor h1,.pk-editor h2{text-align:center}
.pk-ed-row{display:grid;grid-template-columns:minmax(96px,30%) 1fr auto;align-items:center;gap:8px;margin:5px 0;font-size:14px}
.pk-ed-row b{min-width:62px;text-align:right;font-size:13px}
.pk-ed-row input[type=range]{width:100%;accent-color:#e0a35a;touch-action:pan-y}
.pk-ed-row input[type=text],.pk-ed-row input[type=number],.pk-ed-row select{font:inherit;font-size:14px;padding:6px 8px;border-radius:8px;border:0;background:#f2f4f6;color:#1d1d1d;min-width:0;-webkit-user-select:text;user-select:text}
.pk-ed-row input[type=text]{grid-column:2 / 4}
.pk-sub{font-size:13px;font-weight:700;opacity:.7;margin:10px 0 2px}
.pk-chips{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0;font-size:13px}
.pk-chips i{font-style:normal;opacity:.65}
.pk-panel button.pk-small,.pk-panel button.pk-chip{font-size:13px;margin:0;padding:6px 10px;border-radius:9px}
.pk-panel button.pk-x{padding:6px 8px;margin-left:-4px}
.pk-ed-actions{display:flex;flex-wrap:wrap;justify-content:center;margin-top:12px}
.pk-ed-link{width:100%;box-sizing:border-box;margin-top:10px;font:inherit;font-size:12px;padding:8px;border-radius:8px;border:0;-webkit-user-select:text;user-select:text}
.pk-panel button.pk-card:hover{background:rgba(244,239,228,.2)}
.pk-panel button.pk-car{min-height:64px}.pk-panel button.pk-car.on{background:#f0e6d0;color:#241c10}
.pk-panel button.pk-go{width:100%;min-height:0;padding:16px 20px;border-radius:16px;background:#f0e6d0;color:#241c10;font-size:20px}.pk-panel button.pk-go:hover{background:#fff8e8}
.pk-bank{white-space:nowrap}.pk-bank svg{width:18px;height:18px;vertical-align:-3px;margin-right:4px}
.pk-panel .credits{font-size:11px;font-weight:500;opacity:.55;margin-top:14px;line-height:1.35}
.pk-help{position:absolute;left:50%;top:calc(env(safe-area-inset-top,0px) + 70px);transform:translateX(-50%);max-width:min(560px,calc(100vw - 32px));box-sizing:border-box;
  padding:12px 18px;border-radius:14px;background:rgba(24,21,14,.5);backdrop-filter:blur(10px);font-size:15px;font-weight:600;line-height:1.5;text-align:center;
  pointer-events:none;transition:opacity .4s}
.pk-help b{font-weight:700}
.pk-help.gone{opacity:0}
`

/** The credits line of the menu: the engine's, then each stage's. */
const CREDITS = ['Rendered with threepipe and its WebGI plugins. Physics: planck.js (MIT).', ...Object.values(BIOMES).map(b => b.credits)].join(' ')

const ink = '#f4efe4'
const COIN = `<svg viewBox="0 0 24 24" fill="none" stroke="${ink}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"><path d="M5.2 10.5c0 5.2 3.4 8.6 6.8 10.6 3.400-2 6.800-5.400 6.800-10.600"/><path d="M4 10.500c-.4-3.600 3-6 8-6s8.400 2.400 8 6z" fill="${ink}"/><path d="M12 4.500c0-1.200.5-2 1.500-2.600"/></svg>`
const FUEL = `<svg viewBox="0 0 24 24" fill="${ink}"><path d="M4 3.500A1.500 1.500 0 0 1 5.500 2h7A1.500 1.500 0 0 1 14 3.500V20h1v2H3v-2h1zM6 4.500V9h6V4.500z"/><path d="M15.500 5.500l3.500 3v9a1 1 0 0 1-2 0V14a2 2 0 0 0-2-2h-1v1.500h.7V17.500a2.300 2.300 0 0 0 4.600 0V8l-3-3.200z"/></svg>`
const chev = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="${ink}" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`
const GAS = chev('M6 5l7 7-7 7M13 5l7 7-7 7'), BRAKE = chev('M18 5l-7 7 7 7M11 5l-7 7 7 7')
const PAUSE = `<svg viewBox="0 0 24 24" fill="${ink}"><rect x="5.500" y="4" width="4.200" height="16" rx="1"/><rect x="14.300" y="4" width="4.200" height="16" rx="1"/></svg>`
const FS = chev('M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5')
const SEGMENTS = 30

export interface MenuMode {
    id: string
    label: string
    sub: string
    /** 'stage' (endless, in a biome) or 'level'. */
    kind?: 'stage' | 'level'
    /** Best distance so far, metres. */
    best?: number
}

/** The HUD (Prime Peaks' top row: coins, distance, stopwatch, segmented fuel gauge), pop-ups, pedals and panels. */
export class Hud {
    readonly el: HTMLDivElement
    private _$ = (s: string) => this.el.querySelector(s) as HTMLElement
    private _segs: HTMLElement[] = []
    private _shown = 0
    readonly gasEl: HTMLElement
    readonly brakeEl: HTMLElement

    constructor() {
        const style = document.createElement('style')
        style.textContent = CSS
        document.head.appendChild(style)
        const el = this.el = document.createElement('div')
        el.className = 'pk-hud'
        el.innerHTML = `
<div class="pk-top">
  <div class="pk-fuel">${FUEL}<div class="pk-gauge">${'<i></i>'.repeat(SEGMENTS)}</div></div>
  <div class="pk-stat">${COIN}<span id="pk-coins">0</span></div>
</div>
<div class="pk-dist"><span id="pk-dist">0 m</span><small id="pk-best"></small><div class="pk-progress pk-hide"><b></b></div></div>
<div class="pk-live" id="pk-live"></div>
<div class="pk-pops" id="pk-pops"></div>
<div class="pk-pedal pk-brake" role="button" aria-label="Brake and reverse">${BRAKE}</div>
<div class="pk-pedal pk-gas" role="button" aria-label="Gas">${GAS}</div>
<div class="pk-btns"><button class="pk-fs" aria-label="Full screen">${FS}</button><button class="pk-pause" aria-label="Pause">${PAUSE}</button></div>
<div class="pk-panel pk-hide" id="pk-panel"></div>`
        document.body.appendChild(el)
        this._segs = Array.from(el.querySelectorAll('.pk-gauge i')) as HTMLElement[]
        this.gasEl = this._$('.pk-gas')
        this.brakeEl = this._$('.pk-brake')
        // full screen (iPadOS and desktop; iPhone Safari has no element full screen: the button hides itself)
        const fsBtn = this._$('.pk-fs')
        if (!fullscreenSupported()) fsBtn.style.display = 'none'
        fsBtn.addEventListener('click', () => toggleFullscreen())
        this._$('.pk-pause').addEventListener('click', () => this.onPause?.())
        const onFs = () => fsBtn.style.opacity = isFullscreen() ? '0.5' : '1'
        document.addEventListener('fullscreenchange', onFs)
        document.addEventListener('webkitfullscreenchange', onFs)
    }

    /** The game's sound, for its button in the pause panel. */
    sound?: {muted: boolean, toggle: () => void}
    refreshSound() { const b = this.el.querySelector('#pk-sound'); if (b) b.textContent = this.sound?.muted ? 'Sound on' : 'Sound off' }
    /** The pause button was pressed. */
    onPause?: () => void
    private _last = ''

    set(o: {coins: number, distance: number, time: number, fuel: number, best: number, progress?: number, gas: boolean, brake: boolean, wheelie: number}) {
        // touch the DOM only when something shown changed
        const key = [o.coins, Math.floor(o.distance), Math.ceil(o.fuel * SEGMENTS - 1e-6), o.fuel < 0.2, Math.floor(o.best),
            o.progress === undefined ? -1 : Math.round(o.progress * 400), o.gas, o.brake, Math.floor(o.wheelie)].join('|')
        if (key === this._last) return
        this._last = key
        this._$('#pk-coins').textContent = o.coins.toLocaleString('en-US')
        this._$('#pk-dist').textContent = Math.floor(o.distance) + ' m'
        const lit = Math.ceil(o.fuel * SEGMENTS - 1e-6)
        this._segs.forEach((e, k) => e.classList.toggle('on', k < lit))
        this._$('.pk-fuel').classList.toggle('pk-low', o.fuel > 0 && o.fuel < 0.2)
        this._$('#pk-best').textContent = o.best > 0 && o.progress === undefined ? `best ${Math.floor(o.best)} m` : ''
        const prog = this._$('.pk-progress')
        prog.classList.toggle('pk-hide', o.progress === undefined)
        if (o.progress !== undefined) (prog.firstElementChild as HTMLElement).style.width = (Math.min(1, Math.max(0, o.progress)) * 100) + '%'
        this.gasEl.classList.toggle('down', o.gas)
        this.brakeEl.classList.toggle('down', o.brake)
        this._$('#pk-live').textContent = o.wheelie >= 3 ? `Wheelie ${Math.floor(o.wheelie)} m` : ''
    }

    /** New bonuses since the last call pop up. */
    pops(bonuses: Bonus[]) {
        for (; this._shown < bonuses.length; this._shown++) {
            const b = bonuses[this._shown]
            const d = document.createElement('div')
            d.className = 'pk-pop'
            d.textContent = b.text
            this._$('#pk-pops').appendChild(d)
            setTimeout(() => d.remove(), 1900)
        }
    }

    /** The HUD as an image (SVG foreignObject), to composite over a canvas capture (stills with the HUD). */
    rasterize(): Promise<HTMLImageElement> {
        const w = innerWidth, h = innerHeight
        const html = new XMLSerializer().serializeToString(this.el)
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject x="0" y="0" width="${w}" height="${h}">` +
            `<div xmlns="http://www.w3.org/1999/xhtml" style="width:${w}px;height:${h}px;position:relative"><style>${CSS.replace(/position:fixed/g, 'position:absolute')}</style>${html}</div></foreignObject></svg>`
        return new Promise((resolve, reject) => {
            const img = new Image()
            img.onload = () => resolve(img)
            img.onerror = reject
            img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
        })
    }

    resetPops() {
        this._shown = 0
        this._$('#pk-pops').innerHTML = ''
    }

    /** Shows the centre panel with this content (menus, the summary, the editor). */
    panel(html: string) {
        // the controls hint is for the road, not over a panel
        this._helpEl?.remove()
        this._helpEl = undefined
        const p = this._$('#pk-panel')
        p.innerHTML = html
        p.classList.remove('pk-hide', 'pk-menu', 'pk-side')
        return p
    }

    hidePanel() {
        this._$('#pk-panel').classList.add('pk-hide')
    }

    private _helpEl?: HTMLElement

    /**
     * The controls, shown over the first run in this browser until the first pedal press (keyboard text on a
     * desktop, the pedals on a touch screen).
     */
    showHelp() {
        let seen = false
        try { seen = localStorage.getItem('peaks.help') === '1' } catch { /* storage blocked: show it */ }
        if (seen || this._helpEl) return
        const touch = matchMedia('(pointer: coarse)').matches
        const el = this._helpEl = document.createElement('div')
        el.className = 'pk-help'
        el.innerHTML = touch
            ? 'Hold the <b>right pedal</b> for gas and the <b>left pedal</b> to brake and reverse.<br>In the air, gas lifts the nose and brake drops it.'
            : '<b>Right / D</b> gas &nbsp; <b>Left / A</b> brake and reverse &nbsp; <b>R</b> restart<br>In the air, gas lifts the nose and brake drops it.'
        this.el.appendChild(el)
    }

    /** Hides the controls hint (call on the first pedal press). */
    hideHelp() {
        const el = this._helpEl
        if (!el || el.classList.contains('gone')) return
        el.classList.add('gone')
        setTimeout(() => el.remove(), 500)
        try { localStorage.setItem('peaks.help', '1') } catch { /* storage blocked */ }
    }

    menu(modes: MenuMode[], bank: number, pick: (id: string) => void,
        garage?: {cars: {id: string, label: string, sub: string}[], car: string, pick: (id: string) => void, editor?: () => void,
            cams?: {id: string, label: string}[], cam?: string, pickCam?: (id: string) => void}) {
        // the controls hint waits for the run (it shows again when one starts)
        this._helpEl?.remove()
        this._helpEl = undefined
        const best = (m: MenuMode) => m.best ? `Best ${Math.floor(m.best).toLocaleString('en-US')} m` : ''
        const card = (m: MenuMode) => `<button class="pk-card" data-id="${m.id}"><b>${m.label}</b><small>${m.sub}</small><i>${best(m)}</i></button>`
        const [first, ...levels] = modes.filter(m => m.kind === 'level'), stages = modes.filter(m => m.kind !== 'level')
        const p = this.panel(`<h1>Peaks</h1><h2>${first?.sub ?? 'Hill climb'} ${bank ? `&nbsp;·&nbsp; <span class="pk-bank">${COIN}${bank.toLocaleString('en-US')}</span>` : ''}</h2>
${first ? `<button class="pk-go" data-id="${first.id}">${first.label}</button>` : ''}
<div class="pk-section">More roads</div><div class="pk-grid">${[...stages, ...levels].map(card).join('')}${garage?.editor ? '<button class="pk-card" data-editor><b>Editor</b><small>Shape a track, tune a car, share a link</small><i></i></button>' : ''}</div>
${garage ? `<div class="pk-section">Car</div><div class="pk-grid pk-cars">${garage.cars.map(c => `<button class="pk-card pk-car${c.id === garage.car ? ' on' : ''}" data-car="${c.id}"><b>${c.label}</b><small>${c.sub}</small></button>`).join('')}</div>` : ''}
<p>Gas: Right or D &nbsp; Brake: Left or A &nbsp; Pause: P &nbsp; Restart: R &nbsp; Sound: M</p>
<p class="credits">${CREDITS}</p>`)
        p.classList.add('pk-menu')
        p.querySelectorAll('button[data-id]').forEach(b => b.addEventListener('click', () => pick((b as HTMLElement).dataset.id!)))
        p.querySelectorAll('button[data-car]').forEach(b => b.addEventListener('click', () => garage?.pick((b as HTMLElement).dataset.car!)))
        p.querySelector('button[data-editor]')?.addEventListener('click', () => garage?.editor?.())
    }

    pausePanel(name: string, resume: () => void, restart: () => void, menu: () => void) {
        const p = this.panel(`<h1>Paused</h1><h2>${name}</h2><button id="pk-go">Keep driving</button><button class="alt" id="pk-again">Restart</button><button class="alt" id="pk-sound"></button><button class="alt" id="pk-menu">Menu</button>`)
        this.refreshSound()
        p.querySelector('#pk-sound')!.addEventListener('click', () => { this.sound?.toggle(); this.refreshSound() })
        p.querySelector('#pk-go')!.addEventListener('click', resume)
        p.querySelector('#pk-again')!.addEventListener('click', restart)
        p.querySelector('#pk-menu')!.addEventListener('click', menu)
    }

    summary(o: {reason: EndReason, distance: number, coins: number, total?: number, time: number, best: number, newBest: boolean, bank: number, bonuses: Bonus[], level?: string, respawns?: number},
        restart: () => void, menu: () => void) {
        const title = {crash: 'Rolled over', fuel: 'Out of fuel', finish: 'Home!', water: 'In the stream'}[o.reason]
        const tricks = o.bonuses.filter(b => b.coins > 0).map(b => b.text), flips = [...new Set(tricks)].map(t => { const c = tricks.filter(x => x === t).length; return c > 1 ? `${t} ×${c}` : t })
        const row = (a: string, b: string) => `<div class="row"><span>${a}</span><span>${b}</span></div>`
        const min = Math.floor(o.time / 60), sec = (o.time % 60).toFixed(1).padStart(min ? 4 : 3, '0')
        const p = this.panel(`<h1>${title}</h1><h2>${o.level ?? ''}</h2>
${row('Distance', `${Math.floor(o.distance)} m${o.newBest && o.reason !== 'finish' ? ' · new best' : ''}`)}${row('Time', min ? `${min}:${sec}` : `${sec} s`)}
${row('Acorns', o.total ? `${o.coins} of ${o.total}` : String(o.coins))}${o.respawns ? row('Back to a checkpoint', `${o.respawns}×`) : ''}
${flips.length ? row('Tricks', flips.slice(0, 4).join(', ')) : ''}
<button id="pk-again">Drive again</button><button class="alt" id="pk-menu">Menu</button>`)
        // home: the door stays in view beside it
        p.classList.toggle('pk-side', o.reason === 'finish')
        p.querySelector('#pk-again')!.addEventListener('click', restart)
        p.querySelector('#pk-menu')!.addEventListener('click', menu)
    }
}

const docEl = () => document.documentElement as any
export const fullscreenSupported = () => !!(docEl().requestFullscreen || docEl().webkitRequestFullscreen)
export const isFullscreen = () => !!(document.fullscreenElement || (document as any).webkitFullscreenElement)

/** Enters full screen (from a user gesture); leaves it when already in it and `toggle` is set. */
export function toggleFullscreen(toggle = true) {
    try {
        if (isFullscreen()) {
            if (toggle) (document.exitFullscreen?.() ?? (document as any).webkitExitFullscreen?.())
            return
        }
        const el = docEl()
        const r = el.requestFullscreen ? el.requestFullscreen({navigationUI: 'hide'}) : el.webkitRequestFullscreen?.()
        r?.catch?.(() => undefined)
        ;(screen.orientation as any)?.lock?.('landscape')?.catch?.(() => undefined)
    } catch { /* not allowed here */ }
}
