import {CustomDef, defaultDef, deleteDef, EDIT_FEATURES, EditFeature, encodeDef, savedDefs, saveDef} from '../game/custom.js'
import type {Hud} from './hud.js'

const LABEL: Record<EditFeature, string> = {flat: 'Flat', hill: 'Hill', climb: 'Climb', descent: 'Descent', bumps: 'Bumps', jump: 'Jump', chasm: 'Chasm'}

interface Slider {key: string, label: string, min: number, max: number, step: number, fmt?: (v: number) => string}

const RULES: Slider[] = [
    {key: 'gravity', label: 'Gravity', min: 2, max: 20, step: 0.1, fmt: v => v.toFixed(1) + ' m/s²'},
    {key: 'friction', label: 'Ground grip', min: 0.05, max: 1.6, step: 0.01, fmt: v => v.toFixed(2)},
    {key: 'restitution', label: 'Bounce', min: 0, max: 0.6, step: 0.01, fmt: v => v.toFixed(2)},
    {key: 'drag', label: 'Mud drag', min: 0, max: 1, step: 0.01, fmt: v => v.toFixed(2)},
]
const x = (v: number) => '×' + v.toFixed(2)
const TRACK: Slider[] = [
    {key: 'slope', label: 'Steepness', min: 0.3, max: 1.8, step: 0.05, fmt: x},
    {key: 'amp', label: 'Hill height', min: 0.3, max: 2.5, step: 0.05, fmt: x},
    {key: 'rough', label: 'Roughness', min: 0, max: 2.5, step: 0.05, fmt: x},
    {key: 'bridges', label: 'Bridges over gaps', min: 0, max: 1, step: 0.05, fmt: v => Math.round(v * 100) + ' %'},
]
const TUNE: Slider[] = [
    {key: 'torque', label: 'Engine', min: 0.4, max: 2.5, step: 0.05, fmt: x},
    {key: 'topSpeed', label: 'Top speed', min: 0.5, max: 2, step: 0.05, fmt: x},
    {key: 'grip', label: 'Tyre grip', min: 0.4, max: 2, step: 0.05, fmt: x},
    {key: 'suspension', label: 'Spring stiffness', min: 0.5, max: 2, step: 0.05, fmt: x},
    {key: 'damping', label: 'Damping', min: 0.5, max: 1.6, step: 0.05, fmt: x},
    {key: 'air', label: 'Air control', min: 0.3, max: 2.5, step: 0.05, fmt: x},
    {key: 'mass', label: 'Weight', min: 0.5, max: 2, step: 0.05, fmt: x},
    {key: 'wheels', label: 'Wheel size', min: 0.7, max: 1.6, step: 0.05, fmt: x},
]

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;'}[c]!))

/**
 * The in-game editor: a stage (a biome's look, a seed, gravity, grip, bounce, mud drag, the track's steepness, hill
 * height, roughness, bridges, a random mix of features or features placed in order) and a car (one of the garage with
 * its engine, top speed, grip, springs, damping, air control, weight and wheel size tuned). Drive tries it, Save keeps it
 * in this browser, Share gives a link that opens it.
 */
export class Editor {
    def!: CustomDef

    constructor(readonly hud: Hud, readonly o: {
        biomes: {id: string, name: string}[], cars: {id: string, name: string}[],
        drive: (d: CustomDef) => void, back: () => void, shareUrl: (encoded: string) => string,
    }) {}

    open(def?: CustomDef) {
        this.def = def ? JSON.parse(JSON.stringify(def)) : defaultDef()
        this._render()
    }

    private _render() {
        const d = this.def
        const slider = (group: 'rules' | 'track' | 'tune', s: Slider, v = (d as any)[group][s.key] as number) => {
            return `<label class="pk-ed-row"><span>${s.label}</span><input type="range" min="${s.min}" max="${s.max}" step="${s.step}" value="${v}" data-g="${group}" data-k="${s.key}">` +
                `<b>${s.fmt ? s.fmt(v) : v}</b></label>`
        }
        const mix = EDIT_FEATURES.map(k => slider('track', {key: 'w:' + k, label: LABEL[k], min: 0, max: 4, step: 0.1, fmt: v => v.toFixed(1)}, d.track.weights[k])).join('')
        const seq = d.track.sequence.map((k, i) => `<button class="pk-chip" data-del="${i}" title="Remove">${LABEL[k]} ×</button>`).join('') || '<i>Empty: the mix above picks the features at random.</i>'
        const saved = savedDefs()
        const p = this.hud.panel(`<h1>Editor</h1><h2>Make a track, tune a car, share the link</h2>
<label class="pk-ed-row"><span>Name</span><input type="text" maxlength="40" value="${esc(d.name)}" data-name></label>
<div class="pk-section">Stage</div>
<label class="pk-ed-row"><span>Look</span><select data-biome>${this.o.biomes.map(b => `<option value="${b.id}"${b.id === d.biome ? ' selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>
<label class="pk-ed-row"><span>Seed</span><input type="number" min="1" max="999999999" value="${d.seed}" data-seed><button class="alt pk-small" data-random>Random</button></label>
${RULES.map(s => slider('rules', s)).join('')}
<div class="pk-section">Track</div>
${TRACK.map(s => slider('track', s)).join('')}
<div class="pk-sub">Feature mix (random order)</div>${mix}
<div class="pk-sub">Placed in order (repeats)</div>
<div class="pk-chips">${seq}</div>
<div class="pk-chips">${EDIT_FEATURES.map(k => `<button class="alt pk-small" data-add="${k}">+ ${LABEL[k]}</button>`).join('')}<button class="alt pk-small" data-clear>Clear</button></div>
<div class="pk-section">Car</div>
<label class="pk-ed-row"><span>Base car</span><select data-car>${this.o.cars.map(c => `<option value="${c.id}"${c.id === d.car ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
${TUNE.map(s => slider('tune', s)).join('')}
<div class="pk-ed-actions"><button data-drive>Drive</button><button class="alt" data-save>Save</button><button class="alt" data-share>Share link</button><button class="alt" data-reset>Reset</button><button class="alt" data-back>Back</button></div>
<input class="pk-ed-link" type="text" readonly data-link style="display:none">
${saved.length ? `<div class="pk-section">Saved in this browser</div><div class="pk-chips">${saved.map((s, i) => `<button class="alt pk-small" data-load="${i}">${esc(s.name)}</button><button class="alt pk-small pk-x" data-drop="${i}" title="Delete">×</button>`).join('')}</div>` : ''}`)
        p.classList.add('pk-menu', 'pk-editor')
        const on = (sel: string, f: (el: HTMLElement) => void, ev = 'click') => p.querySelectorAll<HTMLElement>(sel).forEach(el => el.addEventListener(ev, () => f(el)))
        on('input[type=range]', el => {
            const inp = el as HTMLInputElement, g = inp.dataset.g as 'rules' | 'track' | 'tune', k = inp.dataset.k!, v = +inp.value
            if (k.startsWith('w:')) d.track.weights[k.slice(2) as EditFeature] = v
            else (d as any)[g][k] = v
            const s = [...RULES, ...TRACK, ...TUNE].find(q => q.key === k)
            inp.nextElementSibling!.textContent = s?.fmt ? s.fmt(v) : v.toFixed(1)
        }, 'input')
        on('[data-name]', el => { d.name = (el as HTMLInputElement).value.trim() || 'My track' }, 'input')
        on('[data-seed]', el => { d.seed = Math.max(1, Math.floor(+(el as HTMLInputElement).value) || 1) }, 'change')
        on('[data-random]', () => { d.seed = 1 + Math.floor(Math.random() * 999999); this._render() })
        on('[data-biome]', el => { d.biome = (el as HTMLSelectElement).value })
        on('[data-car]', el => { d.car = (el as HTMLSelectElement).value }, 'change')
        on('[data-add]', el => { if (d.track.sequence.length < 40) d.track.sequence.push(el.dataset.add as EditFeature); this._render() })
        on('[data-del]', el => { d.track.sequence.splice(+el.dataset.del!, 1); this._render() })
        on('[data-clear]', () => { d.track.sequence = []; this._render() })
        on('[data-drive]', () => this.o.drive(JSON.parse(JSON.stringify(d))))
        on('[data-save]', () => { saveDef(d); this._render() })
        on('[data-reset]', () => { this.def = defaultDef(d.biome, d.car); this._render() })
        on('[data-back]', () => this.o.back())
        on('[data-load]', el => { this.def = savedDefs()[+el.dataset.load!]; this._render() })
        on('[data-drop]', el => { deleteDef(savedDefs()[+el.dataset.drop!].name); this._render() })
        on('[data-share]', () => {
            const url = this.o.shareUrl(encodeDef(d))
            const link = p.querySelector<HTMLInputElement>('[data-link]')!
            link.style.display = ''
            link.value = url
            link.select()
            navigator.clipboard?.writeText(url).then(() => { link.title = 'Copied' }).catch(() => undefined)
        })
    }
}
