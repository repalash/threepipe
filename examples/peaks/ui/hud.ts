import {BIOMES} from '../biomes/index.js'
import type {Bonus, EndReason} from '../game/run.js'

const CSS = `
.pk-hud{position:fixed;inset:0;pointer-events:none;z-index:20;-webkit-touch-callout:none;font:700 16px/1.1 "Trebuchet MS",system-ui,sans-serif;color:#fff;
  text-shadow:0 2px 3px rgba(0,0,0,.55);user-select:none;-webkit-user-select:none}
.pk-top{position:absolute;left:calc(env(safe-area-inset-left,0px) + 16px);right:calc(env(safe-area-inset-right,0px) + 64px);top:calc(env(safe-area-inset-top,0px) + 14px);display:flex;align-items:center;gap:clamp(10px,3vw,34px);flex-wrap:wrap}
.pk-stat{display:flex;align-items:center;gap:8px;font-size:clamp(17px,2.4vw,28px);white-space:nowrap}
.pk-stat svg{width:1.35em;height:1.35em;filter:drop-shadow(0 2px 2px rgba(0,0,0,.45))}
.pk-fuel{display:flex;align-items:center;gap:6px}
.pk-gauge{display:flex;gap:2px;padding:3px 4px;border-radius:9px;background:rgba(20,22,24,.55);box-shadow:inset 0 1px 2px rgba(0,0,0,.6),0 1px 0 rgba(255,255,255,.25)}
.pk-gauge i{display:block;width:clamp(9px,1.6vw,20px);height:clamp(10px,1.4vw,16px);border-radius:3px;background:rgba(255,255,255,.12)}
.pk-gauge i.on{box-shadow:inset 0 -3px 0 rgba(0,0,0,.18),inset 0 2px 0 rgba(255,255,255,.35)}
.pk-low .pk-gauge{animation:pkblink .5s steps(2) infinite}
@keyframes pkblink{50%{background:rgba(220,40,20,.7)}}
.pk-best{margin-left:auto;font-size:clamp(12px,1.5vw,16px);opacity:.85}
.pk-progress{position:absolute;left:16px;right:16px;top:4px;height:3px;background:rgba(255,255,255,.35);border-radius:2px}
.pk-progress b{position:absolute;top:-7px;width:16px;height:16px;margin-left:-8px;border-radius:50%;background:#ff7a1a;box-shadow:0 1px 3px rgba(0,0,0,.5)}
.pk-pops{position:absolute;left:50%;top:22%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:6px}
.pk-pop{font-size:clamp(20px,3vw,34px);color:#ffe14a;animation:pkpop 1.8s ease-out forwards;white-space:nowrap}
.pk-pop small{display:block;text-align:center;font-size:.62em;color:#fff}
@keyframes pkpop{0%{transform:scale(.4);opacity:0}12%{transform:scale(1.15);opacity:1}22%{transform:scale(1)}80%{opacity:1}100%{transform:translateY(-40px);opacity:0}}
.pk-live{position:absolute;left:50%;top:15%;transform:translateX(-50%);font-size:clamp(16px,2.2vw,24px);color:#bff36a}
.pk-pedal{position:absolute;bottom:calc(env(safe-area-inset-bottom,0px) + clamp(12px,3vh,30px));width:clamp(92px,19vmin,190px);aspect-ratio:1/1.25;pointer-events:auto;
  touch-action:none;box-sizing:border-box;border-radius:18% 18% 22% 22%;-webkit-tap-highlight-color:transparent;-webkit-touch-callout:none;-webkit-user-select:none;user-select:none;
  background:radial-gradient(circle,rgba(20,22,26,.55) 0 26%,transparent 32%) 0 0/25% 20% repeat,
    linear-gradient(165deg,rgba(250,250,252,.62) 0%,rgba(190,194,200,.5) 45%,rgba(236,238,240,.55) 60%,rgba(150,155,162,.55) 100%);
  border:2px solid rgba(255,255,255,.55);box-shadow:0 5px 0 rgba(60,64,70,.55),0 10px 22px rgba(0,0,0,.35);transition:transform .05s,box-shadow .05s;
  display:flex;align-items:center;justify-content:center}
.pk-pedal svg{width:46%;height:46%;filter:drop-shadow(0 2px 2px rgba(0,0,0,.4))}
.pk-pedal.down{transform:translateY(5px) scale(.96);box-shadow:0 0 0 rgba(60,64,70,.55),0 4px 10px rgba(0,0,0,.35);border-color:#ffd23f}
.pk-brake{left:calc(env(safe-area-inset-left,0px) + clamp(12px,3vw,44px))}.pk-gas{right:calc(env(safe-area-inset-right,0px) + clamp(12px,3vw,44px))}
.pk-fs{position:absolute;top:calc(env(safe-area-inset-top,0px) + 10px);right:calc(env(safe-area-inset-right,0px) + 12px);width:40px;height:40px;border-radius:10px;
  pointer-events:auto;border:0;background:rgba(20,24,28,.4);display:flex;align-items:center;justify-content:center;cursor:pointer;-webkit-tap-highlight-color:transparent}
.pk-fs svg{width:24px;height:24px}
.pk-brake{left:clamp(14px,3vw,48px)}.pk-gas{right:clamp(14px,3vw,48px)}
.pk-panel{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(440px,calc(100vw - 32px));box-sizing:border-box;padding:22px 24px;
  border-radius:18px;background:rgba(22,26,30,.82);backdrop-filter:blur(8px);box-shadow:0 18px 50px rgba(0,0,0,.5);pointer-events:auto;text-align:center}
.pk-panel h1{margin:0 0 4px;font-size:clamp(28px,6vw,44px);letter-spacing:.02em;color:#ffcf3a}
.pk-panel h2{margin:0 0 14px;font-size:18px;font-weight:600;opacity:.8}
.pk-panel .row{display:flex;justify-content:space-between;margin:6px 0;font-size:18px}
.pk-panel .row span:last-child{color:#ffe14a}
.pk-panel ul{list-style:none;padding:0;margin:10px 0;max-height:150px;overflow:auto;font-size:15px;font-weight:600;opacity:.9}
.pk-panel button{font:inherit;font-size:18px;margin:8px 6px 0;padding:12px 18px;border:0;border-radius:12px;cursor:pointer;color:#1d1d1d;
  background:linear-gradient(#ffd84a,#f2a81c);box-shadow:0 4px 0 #b06e0a}
.pk-panel button.alt{background:linear-gradient(#e8eef2,#b8c4cc);box-shadow:0 4px 0 #6f7c86}
.pk-panel p{font-size:14px;font-weight:600;opacity:.75;margin:12px 0 0}
.pk-hide{display:none!important}
.pk-panel.pk-menu{width:min(760px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:auto;padding:16px 18px}
.pk-section{font-size:13px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;opacity:.6;margin:12px 0 4px;text-align:left}
.pk-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.pk-panel button.pk-card{margin:0;padding:10px 10px 8px;display:flex;flex-direction:column;align-items:flex-start;text-align:left;gap:2px;font-size:16px;min-height:76px}
.pk-card small{font-size:11.5px;font-weight:600;opacity:.75;line-height:1.25}
.pk-card i{font-style:normal;font-size:12px;font-weight:700;margin-top:auto;opacity:.85}
.pk-editor{text-align:left}
.pk-editor h1,.pk-editor h2{text-align:center}
.pk-ed-row{display:grid;grid-template-columns:minmax(96px,30%) 1fr auto;align-items:center;gap:8px;margin:5px 0;font-size:14px}
.pk-ed-row b{min-width:62px;text-align:right;color:#ffe14a;font-size:13px}
.pk-ed-row input[type=range]{width:100%;accent-color:#ffcf3a;touch-action:pan-y}
.pk-ed-row input[type=text],.pk-ed-row input[type=number],.pk-ed-row select{font:inherit;font-size:14px;padding:6px 8px;border-radius:8px;border:0;background:#f2f4f6;color:#1d1d1d;min-width:0;-webkit-user-select:text;user-select:text}
.pk-ed-row input[type=text]{grid-column:2 / 4}
.pk-sub{font-size:13px;font-weight:700;opacity:.7;margin:10px 0 2px}
.pk-chips{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0;font-size:13px}
.pk-chips i{font-style:normal;opacity:.65}
.pk-panel button.pk-small,.pk-panel button.pk-chip{font-size:13px;margin:0;padding:6px 10px;border-radius:9px}
.pk-panel button.pk-x{padding:6px 8px;margin-left:-4px}
.pk-ed-actions{display:flex;flex-wrap:wrap;justify-content:center;margin-top:12px}
.pk-ed-link{width:100%;box-sizing:border-box;margin-top:10px;font:inherit;font-size:12px;padding:8px;border-radius:8px;border:0;-webkit-user-select:text;user-select:text}
.pk-panel button.pk-car{min-height:64px;background:linear-gradient(#eef2f5,#c3ccd3);box-shadow:0 4px 0 #6f7c86}
.pk-panel button.pk-car.on{background:linear-gradient(#ffe46b,#f5b81c);box-shadow:0 4px 0 #a86e0a,0 0 0 3px #fff6}
.pk-bank{white-space:nowrap}.pk-bank svg{width:18px;height:18px;vertical-align:-3px;margin-right:4px}
.pk-panel .credits{font-size:11px;font-weight:500;opacity:.55;margin-top:14px;line-height:1.35}
.pk-help{position:absolute;left:50%;top:calc(env(safe-area-inset-top,0px) + 70px);transform:translateX(-50%);max-width:min(560px,calc(100vw - 32px));box-sizing:border-box;
  padding:12px 18px;border-radius:14px;background:rgba(22,26,30,.72);backdrop-filter:blur(6px);font-size:15px;font-weight:600;line-height:1.5;text-align:center;
  pointer-events:none;transition:opacity .4s}
.pk-help b{color:#ffd84a}
.pk-help.gone{opacity:0}
`

/** The credits line of the menu: the engine's, then each stage's. */
const CREDITS = ['Rendered with threepipe and its WebGI plugins. Physics: planck.js (MIT).', ...Object.values(BIOMES).map(b => b.credits)].join(' ')

const COIN = `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#f2b51d"/><circle cx="12" cy="12" r="8.2" fill="#ffd34a" stroke="#d68f0c" stroke-width="1.2"/>
<path d="M12 6.2l1.7 3.6 3.9.4-2.9 2.6.8 3.9L12 14.8l-3.5 1.9.8-3.9-2.9-2.6 3.9-.4z" fill="#e39a12"/></svg>`
const ROAD = '<svg viewBox="0 0 24 24"><path d="M7 3h10l5 18H2z" fill="#6c6f8a"/><path d="M11.3 4h1.4l.3 3h-2zM10.9 9h2.2l.4 4h-3zM10.4 15h3.2l.5 5h-4.2z" fill="#fff"/></svg>'
const WATCH = `<svg viewBox="0 0 24 24"><circle cx="12" cy="13.5" r="9" fill="#e5484d"/><circle cx="12" cy="13.5" r="6.6" fill="#fff"/><rect x="10.5" y="1.5" width="3" height="3" rx="1" fill="#e5484d"/>
<path d="M12 13.5V9" stroke="#e5484d" stroke-width="2" stroke-linecap="round"/></svg>`
const CAN = `<svg viewBox="0 0 24 24"><path d="M5 5h9l5 4v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" fill="#e0261b"/><path d="M6 9l9 10M15 9l-9 10" stroke="#a5140c" stroke-width="1.6"/>
<rect x="6" y="1.5" width="5" height="3" rx="1" fill="#2a2a2a"/></svg>`

const GAS = '<svg viewBox="0 0 24 24"><path d="M5 4l9 8-9 8zM12 4l9 8-9 8z" fill="#2fbf3a" stroke="#0d5a14" stroke-width="1.2" stroke-linejoin="round"/></svg>'
const BRAKE = '<svg viewBox="0 0 24 24"><path d="M19 4l-9 8 9 8zM12 4l-9 8 9 8z" fill="#e2412b" stroke="#6e130a" stroke-width="1.2" stroke-linejoin="round"/></svg>'
const FS = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>'

const gaugeColor = (i: number) => i < 3 ? '#e2321e' : i < 5 ? '#f2c21c' : '#4ccf2e'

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
<div class="pk-progress pk-hide"><b></b></div>
<div class="pk-top">
  <div class="pk-stat">${COIN}<span id="pk-coins">0</span></div>
  <div class="pk-stat">${ROAD}<span id="pk-dist">0</span></div>
  <div class="pk-stat">${WATCH}<span id="pk-time">0.0</span></div>
  <div class="pk-stat pk-fuel">${CAN}<div class="pk-gauge">${'<i></i>'.repeat(10)}</div></div>
  <div class="pk-best" id="pk-best"></div>
</div>
<div class="pk-live" id="pk-live"></div>
<div class="pk-pops" id="pk-pops"></div>
<div class="pk-pedal pk-brake">${BRAKE}</div>
<div class="pk-pedal pk-gas">${GAS}</div>
<button class="pk-fs" title="Full screen">${FS}</button>
<div class="pk-panel pk-hide" id="pk-panel"></div>`
        document.body.appendChild(el)
        this._segs = Array.from(el.querySelectorAll('.pk-gauge i')) as HTMLElement[]
        this.gasEl = this._$('.pk-gas')
        this.brakeEl = this._$('.pk-brake')
        // full screen (iPadOS and desktop; iPhone Safari has no element full screen: the button hides itself)
        const fsBtn = this._$('.pk-fs')
        if (!fullscreenSupported()) fsBtn.style.display = 'none'
        fsBtn.addEventListener('click', () => toggleFullscreen())
        const onFs = () => fsBtn.style.opacity = isFullscreen() ? '0.5' : '1'
        document.addEventListener('fullscreenchange', onFs)
        document.addEventListener('webkitfullscreenchange', onFs)
    }

    private _last = ''

    set(o: {coins: number, distance: number, time: number, fuel: number, best: number, progress?: number, gas: boolean, brake: boolean, wheelie: number}) {
        // touch the DOM only when something shown changed
        const key = [o.coins, Math.floor(o.distance), o.time.toFixed(1), Math.ceil(o.fuel * 10 - 1e-6), o.fuel < 0.2, Math.floor(o.best),
            o.progress === undefined ? -1 : Math.round(o.progress * 400), o.gas, o.brake, Math.floor(o.wheelie)].join('|')
        if (key === this._last) return
        this._last = key
        this._$('#pk-coins').textContent = o.coins.toLocaleString('en-US')
        this._$('#pk-dist').textContent = Math.floor(o.distance) + ' m'
        this._$('#pk-time').textContent = o.time.toFixed(1)
        const lit = Math.ceil(o.fuel * 10 - 1e-6)
        this._segs.forEach((s, i) => {
            const on = i < lit
            s.classList.toggle('on', on)
            s.style.background = on ? gaugeColor(i) : ''
        })
        this._$('.pk-fuel').classList.toggle('pk-low', o.fuel > 0 && o.fuel < 0.2)
        this._$('#pk-best').textContent = o.best > 0 ? `Best ${Math.floor(o.best)} m` : ''
        const prog = this._$('.pk-progress')
        prog.classList.toggle('pk-hide', o.progress === undefined)
        if (o.progress !== undefined) (prog.firstElementChild as HTMLElement).style.left = (Math.min(1, Math.max(0, o.progress)) * 100) + '%'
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
            d.innerHTML = `${b.text}${b.coins ? `<small>+${b.coins.toLocaleString('en-US')}</small>` : ''}`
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
        p.classList.remove('pk-hide', 'pk-menu')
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
            ? 'Hold the <b>right pedal</b> for gas and the <b>left pedal</b> to brake and reverse.<br>In the air, gas tilts the jeep back and brake tilts it forward.'
            : '<b>Right / D</b> gas &nbsp; <b>Left / A</b> brake and reverse &nbsp; <b>R</b> restart<br>In the air, gas tilts the jeep back and brake tilts it forward.'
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
        const card = (m: MenuMode) => `<button class="pk-card" data-id="${m.id}"><b>${m.label}</b><small>${m.sub}</small>` +
            `<i>${m.best ? 'Best ' + Math.floor(m.best).toLocaleString('en-US') + ' m' : 'Not driven yet'}</i></button>`
        const stages = modes.filter(m => m.kind !== 'level'), levels = modes.filter(m => m.kind === 'level')
        const p = this.panel(`<h1>PEAKS</h1><h2>Hill climb in WebGI &nbsp;·&nbsp; <span class="pk-bank">${COIN}${bank.toLocaleString('en-US')}</span></h2>
${garage ? `<div class="pk-section">Car</div><div class="pk-grid pk-cars">${garage.cars.map(c =>
    `<button class="pk-card pk-car${c.id === garage.car ? ' on' : ''}" data-car="${c.id}"><b>${c.label}</b><small>${c.sub}</small><i>${c.id === garage.car ? 'Driving' : 'Pick'}</i></button>`).join('')}</div>` : ''}
${garage?.cams ? `<div class="pk-section">Camera</div><div class="pk-chips">${garage.cams.map(c =>
    `<button class="pk-small${c.id === garage.cam ? '' : ' alt'}" data-cam="${c.id}">${c.label}</button>`).join('')}</div>` : ''}
<div class="pk-section">Stages (endless)</div><div class="pk-grid">${stages.map(card).join('')}</div>
${levels.length ? `<div class="pk-section">Levels</div><div class="pk-grid">${levels.map(card).join('')}</div>` : ''}
${garage?.editor ? '<div class="pk-section">Make your own</div><div class="pk-grid"><button class="pk-card pk-car" data-editor><b>Editor</b><small>Shape a track, set the gravity and grip, tune a car, share a link</small><i>Open</i></button></div>' : ''}
<p>Gas: Right / D &nbsp; Brake, reverse: Left / A &nbsp; Restart: R &nbsp; In the air, gas flips back and brake flips forward.</p>
<p class="credits">${CREDITS}</p>`)
        p.classList.add('pk-menu')
        p.querySelectorAll('button[data-id]').forEach(b => b.addEventListener('click', () => pick((b as HTMLElement).dataset.id!)))
        p.querySelectorAll('button[data-car]').forEach(b => b.addEventListener('click', () => garage?.pick((b as HTMLElement).dataset.car!)))
        p.querySelector('button[data-editor]')?.addEventListener('click', () => garage?.editor?.())
        p.querySelectorAll('button[data-cam]').forEach(b => b.addEventListener('click', () => garage?.pickCam?.((b as HTMLElement).dataset.cam!)))
    }

    summary(o: {reason: EndReason, distance: number, coins: number, time: number, best: number, newBest: boolean, bank: number, bonuses: Bonus[], level?: string, respawns?: number},
        restart: () => void, menu: () => void) {
        const title = {crash: 'Rolled over', fuel: 'Out of fuel', finish: 'Home!', water: 'In the stream'}[o.reason]
        const list = o.bonuses.filter(b => b.coins > 0).slice(-12).map(b => `<li>${b.text} +${b.coins.toLocaleString('en-US')}</li>`).join('')
        const p = this.panel(`<h1>${title}</h1><h2>${o.level ?? ''}</h2>
<div class="row"><span>Distance</span><span>${Math.floor(o.distance)} m${o.newBest ? ' (best!)' : ''}</span></div>
<div class="row"><span>Time</span><span>${o.time.toFixed(1)} s</span></div>
${o.respawns ? `<div class="row"><span>Checkpoint restarts</span><span>${o.respawns}</span></div>` : ''}
<div class="row"><span>Coins this run</span><span>${o.coins.toLocaleString('en-US')}</span></div>
<div class="row"><span>Best</span><span>${Math.floor(o.best)} m</span></div>
${list ? `<ul>${list}</ul>` : ''}
<button id="pk-again">Drive again (R)</button><button class="alt" id="pk-menu">Menu</button>
<p>Coins banked: ${o.bank.toLocaleString('en-US')}</p>`)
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
