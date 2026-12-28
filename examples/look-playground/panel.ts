import {EVEN, type Layer, LAYER_IDS, LAYERS, type Look, option, type Preset, PRESETS, type Tune, TUNES} from './looks.js'

// The controls: which game, which preset, each layer on its own, how strong. Plain DOM; it holds no state of its own
// but what is open, and says every change through `on`.

export interface PanelState {
    game: string
    look: Look
    tune: Tune
    /** the preset the look started from */
    preset?: Preset
    /** how many layers are laid on (all of them: 9) */
    layers: number
    locked: Set<Layer>
}
export interface PanelEvents {
    game(id: string): void
    preset(p: Preset): void
    layer(l: Layer, id: string): void
    layers(n: number): void
    tune(k: keyof Tune, v: number): void
    lock(l: Layer): void
    shuffle(): void
    mix(): void
    copy(what: 'link' | 'sheet'): void
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] => {
    const e = document.createElement(tag)
    Object.assign(e, props)
    e.append(...children)
    return e
}
const stripes = (id: string) => {
    const {colours: c, paper} = option('palette', id), s = el('span', {className: 'stripes'})
    s.style.background = `linear-gradient(90deg, ${[paper, c.ground, c.path, c.block, c.hero, c.pickup].map((v, i) => `${v} ${i / 6 * 100}% ${(i + 1) / 6 * 100}%`).join(', ')})`
    return s
}

export function createPanel(root: HTMLElement, games: {id: string, name: string}[], on: PanelEvents) {
    let state: PanelState
    const open = new Set<Layer>()

    const tabs = el('div', {className: 'tabs', role: 'group', ariaLabel: 'Game'}, ...games.map(g => el('button', {type: 'button', textContent: g.name, onclick: () => on.game(g.id)})))
    const presets = el('div', {className: 'presets'}, ...PRESETS.map(p => el('button', {type: 'button', title: p.signature, onclick: () => on.preset(p)}, stripes(p.look.palette), el('span', {textContent: p.name}))))
    const title = el('h2'), signature = el('p', {className: 'signature'}), after = el('p', {className: 'after'})
    const build = el('input', {type: 'range', min: '0', max: String(LAYER_IDS.length), step: '1', id: 'build', oninput: () => on.layers(Number(build.value))}), builtTo = el('span', {className: 'value'})
    const rows = el('div', {className: 'layers'}), tunes = el('div', {className: 'tunes'}), said = el('span', {className: 'said', role: 'status'})

    const layerRows = new Map(LAYER_IDS.map(l => {
        const {name, asks, options} = LAYERS[l], now = el('span', {className: 'now'}), code = el('span', {className: 'code'})
        const go = (d: number) => { const i = options.findIndex(o => o.id === state.look[l]); on.layer(l, options[(i + d + options.length) % options.length].id) }
        const list = el('div', {className: 'options', hidden: true}, el('p', {textContent: asks}), ...options.map(o => el('button', {type: 'button', onclick: () => on.layer(l, o.id)},
            ...l === 'palette' ? [stripes(o.id)] : [], el('b', {textContent: o.name}), el('small', {textContent: o.note}))))
        const head = el('button', {type: 'button', className: 'head', ariaExpanded: 'false', onclick: () => { if (open.has(l)) open.delete(l); else open.add(l); show() }}, el('span', {className: 'name', textContent: name}), now, code)
        const lock = el('button', {type: 'button', className: 'lock', title: `Keep ${name.toLowerCase()} when shuffling`, ariaLabel: `Keep ${name.toLowerCase()} when shuffling`, onclick: () => on.lock(l)})
        const row = el('div', {className: 'layer'}, el('div', {className: 'line'}, head, el('button', {type: 'button', className: 'step', ariaLabel: `Previous ${name.toLowerCase()}`, textContent: '‹', onclick: () => go(-1)}),
            el('button', {type: 'button', className: 'step', ariaLabel: `Next ${name.toLowerCase()}`, textContent: '›', onclick: () => go(1)}), lock), list)
        rows.append(row)
        return [l, {row, now, code, list, head, lock}] as const
    }))
    const tuneRows = new Map((Object.keys(TUNES) as (keyof Tune)[]).map(k => {
        const range = el('input', {type: 'range', min: '0', max: '2', step: '0.05', id: 'tune-' + k, oninput: () => on.tune(k, Number(range.value))}), value = el('span', {className: 'value'})
        tunes.append(el('label', {htmlFor: 'tune-' + k, textContent: TUNES[k]}), range, value)
        return [k, {range, value}] as const
    }))
    const button = (text: string, run: () => void, note: string) => el('button', {type: 'button', textContent: text, title: note, onclick: run})
    root.append(
        tabs,
        el('section', {}, el('h3', {textContent: 'Looks'}), presets),
        el('section', {className: 'about'}, title, signature, after),
        el('section', {}, el('div', {className: 'build'}, el('label', {htmlFor: 'build', textContent: 'Layers on'}), build, builtTo), rows,
            el('div', {className: 'actions'}, button('Shuffle', on.shuffle, 'A new choice in every layer that is not kept'), button('Cross two looks', on.mix, 'Each layer from this look or from another one'))),
        el('section', {}, el('h3', {textContent: 'Strengths'}), tunes),
        el('section', {}, el('div', {className: 'actions'}, button('Copy link', () => on.copy('link'), 'This game in this look'), button('Copy as text', () => on.copy('sheet'), 'The look written down, for a person or a coding agent')), said),
    )

    function show(next: PanelState = state) {
        state = next
        games.forEach((g, i) => tabs.children[i].setAttribute('aria-pressed', String(g.id === state.game)))
        const same = (p: Preset) => LAYER_IDS.every(l => p.look[l] === state.look[l]), exact = state.preset && same(state.preset) && Object.keys(EVEN).every(k => state.tune[k as keyof Tune] === 1)
        PRESETS.forEach((p, i) => presets.children[i].setAttribute('aria-pressed', String(p === state.preset && same(p))))
        title.textContent = state.preset ? exact ? state.preset.name : `${state.preset.name}, changed` : 'Your own mix'
        signature.textContent = state.preset?.signature ?? 'Write its signature: the two or three things that make it recognisable.'
        after.textContent = state.preset ? `Learned from: ${state.preset.after}` : ''
        build.value = String(state.layers)
        builtTo.textContent = `${state.layers} of ${LAYER_IDS.length}`
        LAYER_IDS.forEach((l, i) => {
            const r = layerRows.get(l)!, o = option(l, state.look[l]), kept = state.locked.has(l)
            r.now.textContent = o.name
            r.code.textContent = o.code
            r.row.classList.toggle('off', i >= state.layers)
            r.list.hidden = !open.has(l)
            r.head.ariaExpanded = String(open.has(l))
            r.lock.setAttribute('aria-pressed', String(kept))
            r.lock.textContent = kept ? 'Kept' : 'Keep'
            LAYERS[l].options.forEach((x, k) => r.list.children[k + 1].setAttribute('aria-pressed', String(x.id === o.id)))
        })
        for (const [k, {range, value}] of tuneRows) { range.value = String(state.tune[k]); value.textContent = '×' + state.tune[k].toFixed(2).replace(/0$/, '') }
    }
    let quiet = 0
    const say = (text: string) => { said.textContent = text; clearTimeout(quiet); quiet = window.setTimeout(() => { said.textContent = '' }, 2500) }
    return {show, say}
}
