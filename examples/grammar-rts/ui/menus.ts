import {AGES, BUILDINGS, FOLK, FOLK_IDS, type FolkId, TEAM_COLOURS} from '../sim/defs.js'
import {MAP_KINDS, type MapKind} from '../sim/map.js'
import {readSaveFile, SAVE_VERSION, saveCode, saveCodeText, type SaveData, saveFileName, saveFileText} from '../sim/save.js'
import type {AiLevel, GameOptions, Victory, World} from '../sim/world.js'
import type {Settings} from '../game.js'
import {NATURE_ASSETS} from '../view/nature.js'
import {UNIT_CREDITS} from '../view/units.js'
import {icon} from './icons.js'
import {persistent, readJson, writeJson} from '../storage.js'
import {guideSeen} from './tutorial.js'
import {CLOUD_SLOTS, cloudGet, cloudKey, cloudList, cloudPut, type CloudSave, ensureKey, keepKeyInAddress, keyKept, useKey} from './cloud.js'

// The screens round a match: the title (over a live match of two computer players), a new game's choices, the pause
// menu, saves (three slots and an autosave in the page's storage: storage.ts), settings, how to play, credits, the end of a match with
// its numbers and a chart. The first match's guide, the hints and the controls card: tutorial.ts.

export interface NewGame {folk: FolkId, size: number, kind: MapKind, opponents: number, difficulty: AiLevel, victory: Victory, seed: number, tutorial: boolean, name: string, outlaws?: string}

const SAVE_KEY = 'gablecrown.save.'
export const SLOTS = ['auto', '1', '2', '3']

export function readSave(slot: string): SaveData | null {
    return readJson<SaveData | null>(SAVE_KEY + slot, null)
}

export function writeSave(slot: string, d: SaveData): boolean {
    return writeJson(SAVE_KEY + slot, d)
}

const slotInfo = (slot: string) => {
    const d = readSave(slot)
    if (!d) return 'empty'
    const t = Math.floor(d.tick / 10)
    const me = d.players.find(p => !p.ai)
    return `${me?.name ?? '?'} · ${AGES[me?.age ?? 0].short} Age · ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')} · ${new Date(d.savedAt).toLocaleString()}`
}

/**
 * A text as a downloaded file: a Blob through a link with `download` (iOS Safari saves it to Files, asking first); the
 * link's URL kept a minute (Safari reads it after the click returns)
 */
export function downloadText(name: string, text: string, type = 'application/json') {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([text], {type}))
    a.download = name
    a.rel = 'noopener'
    a.style.display = 'none'
    document.body.appendChild(a)
    a.click()
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 60000)
}

/** iOS or iPadOS (an iPad says it is a Mac, with touch): Safari there opens a download link in a sandboxed page as a page */
export const IOS = typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1))

/**
 * A text copied to the clipboard: the Clipboard API (a promised ClipboardItem where it is, which Safari takes after an
 * await in a tap; else writeText), else a selected text box and execCommand('copy') (the API may be blocked in a
 * sandboxed page). Resolves whether it was copied
 */
export async function copyText(text: string | Promise<string>, box?: HTMLTextAreaElement): Promise<boolean> {
    try {
        const C = (window as any).ClipboardItem
        if (navigator.clipboard?.write && C && typeof text !== 'string') {
            await navigator.clipboard.write([new C({'text/plain': Promise.resolve(text).then(t => new Blob([t], {type: 'text/plain'}))})])
            return true
        }
        if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(await text); return true }
    } catch {
        // blocked (a sandboxed page, no permission): the text box
    }
    const t = await text
    const ta = box ?? Object.assign(document.createElement('textarea'), {value: t})
    if (!box) { ta.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.appendChild(ta) }
    ta.value = t
    ta.readOnly = false
    ta.focus()
    ta.select()
    ta.setSelectionRange(0, t.length)
    let ok = false
    try { ok = document.execCommand('copy') } catch { ok = false }
    if (box) ta.readOnly = true
    else ta.remove()
    return ok
}

export function gameOptions(n: NewGame): GameOptions {
    const others = FOLK_IDS.filter(f => f !== n.folk)
    const names = ['Ashwick', 'Carrow Fen', 'Dunmere', 'Holloway']
    return {
        seed: n.seed, size: n.size, kind: n.kind, victory: n.victory, outlaws: n.outlaws !== 'off',
        players: [
            {name: n.name || 'You', folk: n.folk, ai: null, colour: 0},
            ...Array.from({length: n.opponents}, (_, i) => ({name: names[i], folk: others[i % others.length], ai: n.difficulty, colour: i + 1})),
        ],
    }
}

export class Menus {
    readonly el: HTMLDivElement
    onNew: (n: NewGame) => void = () => {}
    onLoad: (d: SaveData) => void = () => {}
    onResume: () => void = () => {}
    onQuit: () => void = () => {}
    onSave: (slot: string) => boolean = () => false
    /** the match as it is now, for Download save (null without one) */
    onDownload: () => SaveData | null = () => null
    onSettings: (s: Settings) => void = () => {}
    /** the pause menu's Show the guide: the guide again, in this match */
    onGuide: () => void = () => {}
    /** the pause menu's Yield */
    onResign: () => void = () => {}
    settings: Settings
    private _choice: NewGame
    /** whether a computer match plays behind the title (not with ?demo=0) */
    matchBehind = true
    /** the new game's guide: on until it was seen once */
    private _guide = !guideSeen()

    constructor(settings: Settings) {
        this.settings = settings
        this.el = document.createElement('div')
        this.el.id = 'gc-menu'
        document.body.appendChild(this.el)
        const last = readJson<Partial<NewGame> | null>('gablecrown.newgame', null)
        this._choice = {folk: 'meadow', size: 128, kind: 'vale', opponents: 1, difficulty: 'normal', victory: 'conquest', seed: Math.floor(Math.random() * 99999), tutorial: false, name: 'You', ...last ?? {}}
    }

    hide() {
        this.el.style.display = 'none'
        this.el.innerHTML = ''
    }

    private _show(html: string, cls = '') {
        this.el.className = cls
        this.el.style.display = 'flex'
        this.el.innerHTML = `<div class="card">${html}</div>`
        for (const b of this.el.querySelectorAll<HTMLButtonElement>('[data-go]')) b.onclick = () => (this as any)[b.dataset.go!]()
    }

    title() {
        this._guide = !guideSeen()
        const auto = readSave('auto')
        this._show(`<div class="crest">${icon('hall')}</div><h1 class="logo">Gablecrown</h1><p class="sub">Ages of the Emberfold</p><div class="rule"></div>
            <div class="col">
                <button class="${guideSeen() ? '' : 'primary'}" data-go="tutorialGame">New here? Play the tutorial</button>
                <button class="${guideSeen() ? 'primary' : ''}" data-go="newGame">New game</button>
                ${auto ? '<button data-go="continueAuto">Continue</button>' : ''}
                <button data-go="loadMenu">Load</button>
                <button data-go="loadFile">Load save from file</button>
                <button data-go="pasteMenu">Paste save code</button>
                <button data-go="settingsMenu">Settings</button>
                <button data-go="help">How to play</button>
                <button data-go="credits">Credits</button>
            </div><p class="status" id="gc-menu-status"></p>
            <p class="dim small">A settlement and strategy game whose every building is a shape grammar: towns that grow, rebuild themselves age by age, and wear their battles.</p>
            <p class="dim small">A slow computer? Settings → Graphics: Low, or open the page with <code>?quality=low</code>.</p>`, 'title')
        this.el.insertAdjacentHTML('beforeend', `<div class="title-foot">${this.matchBehind ? 'Behind: two towns of the Emberfold, played by the computer · ' : ''}made with threepipe</div>`)
    }

    continueAuto() {
        const d = readSave('auto')
        if (d) this.onLoad(d)
    }

    tutorialGame() {
        this.onNew({...this._choice, tutorial: true, opponents: 1, difficulty: 'easy', size: 112, kind: 'vale'})
    }

    newGame() {
        const c = this._choice
        const folkCards = FOLK_IDS.map(f => `<button class="folk ${c.folk === f ? 'on' : ''}" data-f="${f}"><b>${FOLK[f].name}</b><span>${FOLK[f].blurb}</span></button>`).join('')
        const opt = (name: string, values: [string | number, string][], cur: string | number) => `<label>${name}<select data-k="${name}">${values.map(([v, l]) => `<option value="${v}" ${String(v) === String(cur) ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`
        this._show(`<h2>New game</h2>
            <div class="folks">${folkCards}</div>
            <div class="grid">
                ${opt('size', [[96, 'Small (96)'], [128, 'Medium (128)'], [160, 'Large (160)']], c.size)}
                ${opt('kind', Object.entries(MAP_KINDS).map(([k, v]) => [k, v.split(':')[0]]), c.kind)}
                ${opt('opponents', [[1, 'One rival'], [2, 'Two rivals'], [3, 'Three rivals']], c.opponents)}
                ${opt('difficulty', [['easy', 'Easy'], ['normal', 'Normal'], ['hard', 'Hard']], c.difficulty)}
                ${opt('victory', [['conquest', 'Conquest'], ['lantern', 'Conquest or the Lantern Spire']], c.victory)}
                ${opt('outlaws', [['on', 'Outlaws raid from the wilds'], ['off', 'No outlaws']], c.outlaws ?? 'on')}
                <label>Map seed <input data-k="seed" type="number" value="${c.seed}"></label>
                <label>Your name <input data-k="name" type="text" value="${c.name}" maxlength="18"></label>
                <label class="check"><input data-k="guide" type="checkbox" ${this._guide ? 'checked' : ''}> The guide (a step-by-step tutorial)</label>
            </div>
            <p class="dim small">${MAP_KINDS[c.kind]}. You play ${TEAM_COLOURS.length ? '<span class="sw" style="--c:' + TEAM_COLOURS[0] + '"></span>' : ''}.</p>
            <div class="row"><button data-go="title">Back</button><button class="primary" data-go="start">Begin</button></div>`)
        for (const b of this.el.querySelectorAll<HTMLButtonElement>('.folk')) b.onclick = () => { c.folk = b.dataset.f as FolkId; this.newGame() }
        for (const s of this.el.querySelectorAll<HTMLSelectElement | HTMLInputElement>('[data-k]')) s.onchange = () => {
            if (s.dataset.k === 'guide') { this._guide = (s as HTMLInputElement).checked; return }
            const k = s.dataset.k as keyof NewGame
            const v = s.value
            ;(c as any)[k] = ['size', 'opponents', 'seed'].includes(k) ? Number(v) : v
            if (k === 'kind') this.newGame()
        }
    }

    start() {
        writeJson('gablecrown.newgame', {...this._choice, seed: undefined, tutorial: undefined})
        this.onNew({...this._choice, tutorial: this._guide})
        this._choice.seed = Math.floor(Math.random() * 99999)
    }

    pause() {
        this._show(`<h2>Paused</h2><div class="col">
            <button class="primary" data-go="resume">Resume</button>
            <button data-go="saveMenu">Save</button>
            <button data-go="downloadSave">Save to a file</button>
            <button data-go="copySaveCode">Copy save code</button>
            <button data-go="loadMenu">Load</button>
            <button data-go="settingsMenu">Settings</button>
            <button data-go="help">How to play</button>
            <button data-go="showGuide">Show the tutorial</button>
            <button data-go="resign">Yield the match</button>
            <button data-go="quit">Quit to the title</button></div><textarea id="gc-savecode" readonly hidden></textarea><p class="status" id="gc-menu-status"></p>`)
        this._prepareCode()
        this._back = () => this.pause()
    }

    private _back: () => void = () => this.title()

    showGuide() {
        this.hide()
        this.onGuide()
    }

    resume() {
        this.hide()
        this.onResume()
    }

    resign() {
        if (!confirm('Yield the match? Your settlement lays down its arms.')) return
        this.hide()
        this.onResign()
    }

    quit() {
        this._back = () => this.title()
        this.onQuit()
    }

    saveMenu() {
        this._show(`<h2>Save</h2>${persistent ? '' : '<p class="dim small">This page may not keep data: saves last until you close the page. <b>Download save</b> keeps it as a file.</p>'}<div class="col">${SLOTS.filter(s => s !== 'auto').map(s => `<button data-slot="${s}">Slot ${s}<small>${slotInfo(s)}</small></button>`).join('')}
            <button data-go="downloadSave">Save to a file<small>Files on a phone, Downloads on a computer; Load save from file plays it on</small></button>
            <button data-go="copySaveCode">Copy save code<small>The match as text to paste anywhere; Load → Paste save code plays it on</small></button>
            <button data-go="cloudSaveMenu">Save to cloud<small>Online, on any device with your save key</small></button></div>
            <textarea id="gc-savecode" readonly hidden></textarea>
            <p class="status" id="gc-menu-status"></p>
            <div class="row"><button data-go="goBack">Back</button></div>`)
        this._prepareCode()
        for (const b of this.el.querySelectorAll<HTMLButtonElement>('[data-slot]')) b.onclick = () => {
            const ok = this.onSave(b.dataset.slot!)
            b.querySelector('small')!.textContent = ok ? 'Saved · ' + slotInfo(b.dataset.slot!) : 'Could not save (storage full?)'
        }
    }

    loadMenu() {
        this._show(`<h2>Load</h2>${persistent ? '' : '<p class="dim small">This page may not keep data: saves last until you close the page.</p>'}<div class="col">${SLOTS.map(s => `<button data-slot="${s}" ${readSave(s) ? '' : 'disabled'}>${s === 'auto' ? 'Autosave' : 'Slot ' + s}<small>${slotInfo(s)}</small></button>`).join('')}
            <button data-go="loadFile">Load save from file<small>A save made with Save to a file</small></button>
            <button data-go="pasteMenu">Paste save code<small>A code made with Copy save code</small></button>
            <button data-go="cloudLoadMenu">Load from cloud<small>The saves of your save key</small></button></div>
            <p class="status" id="gc-menu-status"></p>
            <div class="row"><button data-go="goBack">Back</button></div>`)
        for (const b of this.el.querySelectorAll<HTMLButtonElement>('[data-slot]')) b.onclick = () => {
            const d = readSave(b.dataset.slot!)
            if (d) this.onLoad(d)
        }
    }

    // ── Cloud saves (cloud.ts): three slots and the autosave, under the player's save key

    /** A cloud save's line: its name and when */
    private _cloudInfo(c?: CloudSave) {
        return c ? `${c.name || 'a save'} · ${new Date(c.updated.replace(' ', 'T') + 'Z').toLocaleString()} · ${Math.round(c.size / 1024)} kB` : 'empty'
    }

    /** The key's box: show it, use another, keep it in the address where the page keeps nothing */
    private _keyHtml() {
        const k = cloudKey()
        return `<div class="keybox"><p class="dim small">${k ? `Your saves are under your <b>save key</b>. Use it on another device to load them${keyKept() ? '' : '; <b>this page cannot remember it</b>: show it and keep it, or keep it in the address'}.` : 'Your first cloud save makes a <b>save key</b>: it is what finds your saves again, here or on another device.'}</p>
            <div class="row">${k ? '<button data-go="showKey">Show my save key</button>' : ''}<button data-go="useKeyMenu">Use a save key</button>${k && !keyKept() ? '<button data-go="keyToAddress">Keep it in the address</button>' : ''}</div>
            <textarea id="gc-keybox" readonly hidden></textarea></div>`
    }

    showKey() {
        const box = this.el.querySelector<HTMLTextAreaElement>('#gc-keybox')
        const k = cloudKey()
        if (!box || !k) return
        box.hidden = false
        box.value = k
        box.select()
        copyText(k, box).then(ok => this._status(ok ? 'Copied your save key. Keep it private: it opens your saves.' : 'Your save key is selected above: copy it and keep it private.'))
    }

    keyToAddress() {
        keepKeyInAddress()
        this._status('Your save key is in the page\'s address now: bookmark the page to keep it (and do not share that link).')
    }

    useKeyMenu() {
        const back = this._back
        this._show(`<h2>Use a save key</h2><p class="dim small">The save key from another device (Show my save key there). Your saves here will be those of that key.</p>
            <textarea id="gc-usekey" placeholder="32 or more letters and digits"></textarea>
            <div class="row"><button data-go="goBack">Back</button><button class="primary" data-go="applyKey">Use this key</button></div>
            <p class="status" id="gc-menu-status"></p>`)
        this._back = back
    }

    async applyKey() {
        const t = this.el.querySelector<HTMLTextAreaElement>('#gc-usekey')?.value ?? ''
        if (!useKey(t)) { this._status('That is not a save key (32 to 64 letters, digits, - or _).', true); return }
        try {
            const list = await cloudList(cloudKey()!)
            this._status(`Using that key: ${list.length ? `${list.length} cloud save${list.length > 1 ? 's' : ''} found` : 'no saves under it yet'}.`)
        } catch (e) {
            this._status('Key kept. ' + (e as Error).message, true)
        }
    }

    async cloudSaveMenu() {
        const back = this._back
        const k = cloudKey()
        this._show(`<h2>Save to cloud</h2><div class="col">${CLOUD_SLOTS.map((s, i) => `<button data-cloud="${s}">Cloud slot ${i + 1}<small>${k ? 'reading…' : 'empty'}</small></button>`).join('')}</div>
            ${this._keyHtml()}<p class="status" id="gc-menu-status"></p>
            <div class="row"><button data-go="goBack">Back</button></div>`)
        this._back = back
        for (const b of this.el.querySelectorAll<HTMLButtonElement>('[data-cloud]')) b.onclick = () => this._cloudSave(b)
        if (k) this._fillCloud(k)
    }

    private async _fillCloud(k: string) {
        try {
            const list = await cloudList(k)
            for (const b of this.el.querySelectorAll<HTMLButtonElement>('[data-cloud]')) {
                const c = list.find(x => x.slot === b.dataset.cloud)
                b.querySelector('small')!.textContent = this._cloudInfo(c)
                if (b.dataset.load !== undefined) b.disabled = !c
            }
            return list
        } catch (e) {
            for (const b of this.el.querySelectorAll<HTMLButtonElement>('[data-cloud] small')) b.textContent = '?'
            this._status((e as Error).message, true)
            return null
        }
    }

    private async _cloudSave(b: HTMLButtonElement) {
        const d = this.onDownload()
        if (!d) { this._status('No match to save.', true); return }
        const k = ensureKey()
        const me = d.players.find(p => !p.ai), t = Math.floor(d.tick / 10)
        const name = `${me?.name ?? '?'} · ${AGES[me?.age ?? 0].short} Age · ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
        this._status('Saving to the cloud…')
        try {
            const c = await cloudPut(k, b.dataset.cloud!, name, await saveCode(saveFileText(d)), 'save' + SAVE_VERSION)
            b.querySelector('small')!.textContent = this._cloudInfo(c)
            this._status(`Saved to the cloud (${Math.round(c.size / 1024)} kB).${keyKept() ? '' : ' This page cannot remember your save key: Show my save key and keep it.'}`)
            // the key's buttons, now that there is one
            const kb = this.el.querySelector('.keybox')
            if (kb) kb.outerHTML = this._keyHtml()
            for (const x of this.el.querySelectorAll<HTMLButtonElement>('.keybox [data-go]')) x.onclick = () => (this as any)[x.dataset.go!]()
        } catch (e) {
            this._status('Not saved to the cloud: ' + (e as Error).message, true)
        }
    }

    async cloudLoadMenu() {
        const back = this._back
        const k = cloudKey()
        this._show(`<h2>Load from cloud</h2><div class="col">${['auto', ...CLOUD_SLOTS].map((s, i) => `<button data-cloud="${s}" data-load disabled>${s === 'auto' ? 'Cloud autosave' : 'Cloud slot ' + i}<small>${k ? 'reading…' : 'empty'}</small></button>`).join('')}</div>
            ${this._keyHtml()}<p class="status" id="gc-menu-status"></p>
            <div class="row"><button data-go="goBack">Back</button></div>`)
        this._back = back
        for (const b of this.el.querySelectorAll<HTMLButtonElement>('[data-cloud]')) b.onclick = async() => {
            this._status('Loading from the cloud…')
            try {
                const c = await cloudGet(cloudKey()!, b.dataset.cloud!)
                const r = readSaveFile(await saveCodeText(c.data ?? ''))
                if (!r.ok) { this._status(r.why, true); return }
                this.onLoad(r.data)
            } catch (e) {
                this._status('Not loaded: ' + (e as Error).message, true)
            }
        }
        if (k) await this._fillCloud(k)
        else this._status('No save key here yet: save to the cloud first, or Use a save key from another device.')
    }

    goBack() {
        this._back()
    }

    /** A line under the menu's buttons (an error in red) */
    private _status(text: string, error = false) {
        const el = this.el.querySelector<HTMLElement>('#gc-menu-status')
        if (!el) { if (error) alert(text); return }
        el.textContent = text
        el.classList.toggle('error', error)
    }

    /** The match's save code, made when a menu that offers it opens (so that a tap can copy it at once) */
    private _code: {tick: number, code: Promise<string>} | null = null
    private _prepareCode() {
        const d = this.onDownload()
        if (!d) { this._code = null; return }
        if (this._code?.tick === d.tick) return
        this._code = {tick: d.tick, code: saveCode(saveFileText(d))}
    }

    /**
     * Save to a file: the share sheet where it takes files (iOS: Save to Files), else a download link (a computer,
     * Android); on iOS without the share sheet, the save code (a download link there opens the JSON as a page)
     */
    downloadSave() {
        const d = this.onDownload()
        if (!d) { this._status('No match to save.', true); return }
        const name = saveFileName(d), text = saveFileText(d)
        let file: File | undefined
        try { file = new File([text], name, {type: 'application/json'}) } catch { file = undefined }
        // (called in the tap itself: the share sheet needs the tap's activation)
        if (file && navigator.canShare?.({files: [file]}) && navigator.share) {
            this._status('Choose "Save to Files" (or where to keep it)…')
            navigator.share({files: [file], title: 'Gablecrown save'}).then(
                () => this._status(`Saved as ${name}.`),
                (e: Error) => {
                    if (e?.name === 'AbortError') { this._status('Not saved (the share was cancelled). Copy save code keeps it as text.'); return }
                    this._saveFallback(name, text, `the share sheet would not open here (${e?.name ?? 'error'})`)
                })
            return
        }
        this._saveFallback(name, text, IOS ? 'this page cannot save a file on iOS' : '')
    }

    private _saveFallback(name: string, text: string, why: string) {
        if (!IOS) {
            try {
                downloadText(name, text)
                this._status(`Saved as ${name} (your Downloads).${why ? ` (${why})` : ''}`)
                return
            } catch (e) {
                why = (e as Error).message
            }
        }
        this._showCode()
        this._status(`Could not save a file: ${why}. Tap Copy save code, or copy the code below, and keep it (Notes, a message); Load → Paste save code plays it on.`, true)
    }

    /** The save code in the menu's text box, selected */
    private async _showCode(): Promise<HTMLTextAreaElement | null> {
        this._prepareCode()
        const box = this.el.querySelector<HTMLTextAreaElement>('#gc-savecode')
        if (!box || !this._code) return null
        box.hidden = false
        box.value = await this._code.code
        box.focus()
        box.select()
        box.setSelectionRange(0, box.value.length)
        return box
    }

    /** Copy save code: the match as text on the clipboard (and in the box, selected, if the clipboard is blocked) */
    async copySaveCode() {
        this._prepareCode()
        if (!this._code) { this._status('No match to save.', true); return }
        const box = this.el.querySelector<HTMLTextAreaElement>('#gc-savecode') ?? undefined
        const code = this._code.code
        const ok = await copyText(code, box)
        const text = await code
        if (box) { box.hidden = false; box.value = text }
        if (ok) this._status(`Copied (${Math.round(text.length / 1024)} kB of text): paste it somewhere to keep it, then Load → Paste save code plays it on.`)
        else { await this._showCode(); this._status('The browser would not copy: the code is selected below, copy it by hand (Select All, Copy).', true) }
    }

    /** Paste save code: a box to paste into, Load */
    pasteMenu() {
        this._show(`<h2>Paste save code</h2><p class="dim small">Paste a code made with Copy save code (or a save file's text).</p>
            <textarea id="gc-pastecode" placeholder="${'GABLECROWN1:…'}"></textarea>
            <div class="row"><button data-go="pasteClipboard">Paste from the clipboard</button><button class="primary" data-go="loadCode">Load</button></div>
            <p class="status" id="gc-menu-status"></p>
            <div class="row"><button data-go="goBack">Back</button></div>`)
    }

    async pasteClipboard() {
        try {
            const t = await navigator.clipboard.readText()
            this.el.querySelector<HTMLTextAreaElement>('#gc-pastecode')!.value = t
            this._status(t ? 'Pasted.' : 'The clipboard is empty.', !t)
        } catch {
            this._status('The browser would not read the clipboard here: press in the box and Paste.', true)
        }
    }

    async loadCode() {
        const t = this.el.querySelector<HTMLTextAreaElement>('#gc-pastecode')?.value ?? ''
        if (!t.trim()) { this._status('Paste a save code first.', true); return }
        let text: string
        try {
            text = await saveCodeText(t)
        } catch (e) {
            this._status((e as Error).message, true)
            return
        }
        const r = readSaveFile(text)
        if (!r.ok) { this._status(r.why, true); return }
        try {
            this.onLoad(r.data)
        } catch (e) {
            this._status('This save could not be loaded: ' + (e as Error).message, true)
        }
    }

    /** Load save from file: a file picker (an input the page keeps, so a phone's picker can find it), checked first */
    loadFile() {
        let input = document.getElementById('gc-loadfile') as HTMLInputElement | null
        if (!input) {
            input = Object.assign(document.createElement('input'), {type: 'file', id: 'gc-loadfile', accept: '.json,application/json,text/plain'})
            input.style.display = 'none'
            document.body.appendChild(input)
        }
        input.value = ''
        input.onchange = async() => {
            const f = input!.files?.[0]
            if (!f) return
            let text: string
            try {
                text = await f.text()
            } catch (e) {
                this._status(`Could not read ${f.name}: ${(e as Error).message}`, true)
                return
            }
            const r = readSaveFile(text)
            if (!r.ok) { this._status(`${f.name}: ${r.why}`, true); return }
            try {
                this.onLoad(r.data)
            } catch (e) {
                this._status(`${f.name} could not be loaded: ${(e as Error).message}`, true)
            }
        }
        input.click()
    }

    settingsMenu() {
        const s = this.settings
        const chk = (k: keyof Settings, l: string) => `<label class="chk"><input type="checkbox" data-s="${k}" ${s[k] ? 'checked' : ''}> ${l}</label>`
        const rng = (k: keyof Settings, l: string, min: number, max: number, step: number) => `<label>${l}<input type="range" data-s="${k}" min="${min}" max="${max}" step="${step}" value="${s[k]}"></label>`
        this._show(`<h2>Settings</h2><div class="grid">
            <label>Graphics (a slow machine: Low, or <code>?quality=low</code> in the address)<select data-s="quality"><option value="low">Low (faster)</option><option value="medium">Medium</option><option value="high">High</option></select></label>
            ${rng('lodDistance', 'Detail distance (m from the view\'s centre)', 20, 200, 10)}
            <label>Scroll wheel (Auto: a trackpad's two-finger scroll pans and a pinch zooms; a mouse wheel zooms)<select data-s="wheel"><option value="auto">Auto</option><option value="zoom">Zoom</option><option value="pan">Pan</option></select></label>
            ${chk('shadows', 'Shadows')}${chk('ssao', 'Ambient occlusion')}${chk('dayNight', 'Day and night')}${chk('edgePan', 'Pan at the screen\'s edge')}${chk('batching', 'Batched buildings (fewer draw calls; from the next match)')}
            ${rng('volume', 'Volume', 0, 1, 0.05)}${rng('effects', 'Effects', 0, 1, 0.05)}${rng('music', 'Ambience', 0, 1, 0.05)}
            </div><div class="row"><button data-go="goBack">Back</button></div>`)
        const q = this.el.querySelector<HTMLSelectElement>('[data-s="quality"]')!
        q.value = s.quality
        this.el.querySelector<HTMLSelectElement>('[data-s="wheel"]')!.value = s.wheel ?? 'auto'
        for (const i of this.el.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-s]')) i.onchange = i.oninput = () => {
            const k = i.dataset.s as keyof Settings
            ;(s as any)[k] = i instanceof HTMLInputElement && i.type === 'checkbox' ? i.checked : i instanceof HTMLInputElement && i.type === 'range' ? Number(i.value) : i.value
            if (k === 'quality') { s.shadows = s.quality !== 'low'; s.ssao = s.quality === 'high' }
            writeJson('gablecrown.settings', s)
            this.onSettings(s)
        }
    }

    help() {
        this._show(`<h2>How to play</h2><div class="help">
            <p><b>Grow.</b> Folk gather food (berries, deer, fish, Fields), wood (trees), stone and ore (outcrops) and carry it to the Hearthhall or a store (Granary, Sawpit, Quarry Lodge). Homesteads house five each.</p>
            <p><b>Advance.</b> With two buildings of your age and the cost, the Hearthhall leads you into the next age: Hearth → Kiln → Guild → Crown. Every building rebuilds in the new age's style, and houses grow with what is near them.</p>
            <p><b>Fight.</b> Pikewards beat riders, riders beat archers and siege, Yewbows thin out Hewers and Pikewards, Hewers beat infantry and buildings. Gatebreakers and Stonecasters bring walls down.</p>
            <p><b>Shelter.</b> When raiders come, sound the horn at the Hearthhall (N): Folk near a hall, tower or house go inside, heal, and make the hall and towers shoot more arrows. Sound the all-clear and they go back to work. From the tenth minute outlaw bands come out of the wilds for your outlying work.</p>
            <p><b>Win.</b> Destroy the rivals' Hearthhalls (they have two minutes to raise another), or in a Lantern game keep a lit Lantern Spire standing for eight minutes.</p>
            <table>
            <tr><td>Select</td><td>click, shift-click, drag a box; double-click: all of that kind on screen</td></tr>
            <tr><td>Command</td><td>right-click (move, gather, attack, build, repair); shift queues; A then click: attack-move</td></tr>
            <tr><td>Build</td><td>select Folk, B (economy) or V (military), pick, click to place; R turns it; drag for walls</td></tr>
            <tr><td>Camera</td><td>WASD or arrows, the screen's edges, right-drag, middle-drag or space-drag, a trackpad's two-finger scroll; Q / E or Alt-drag to turn; the mouse wheel or a pinch to zoom (Settings: Scroll wheel)</td></tr>
            <tr><td>Groups</td><td>Ctrl+1..9 to set, 1..9 to select, twice to look</td></tr>
            <tr><td>Other</td><td>. next idle Folk · H the hall · Backspace the last alert · X stop · Delete dismiss · P pause · [ ] speed · Esc menu</td></tr>
            <tr><td>Slow?</td><td>Settings → Graphics: Low (no shadows, no ambient occlusion, lower resolution), a shorter Detail distance; or open the page with <code>?quality=low</code></td></tr>
            <tr><td>Touch</td><td>drag: pan (a flick glides) · pinch: zoom · twist: turn · tap: select; tap it again, open ground, Deselect or a two-finger tap: let go · tap a target: work or fight · hold open ground or drag from the selected: move · building: tap a spot, then ✓ · hold a button: what it is</td></tr>
            </table></div><div class="row"><button data-go="goBack">Back</button></div>`)
    }

    credits() {
        const trees = [...NATURE_ASSETS.trees, ...NATURE_ASSETS.lightTrees, ...NATURE_ASSETS.stone, ...NATURE_ASSETS.ore, ...NATURE_ASSETS.berry].map(a => a.key.split('/')[1]).join(', ')
        this._show(`<h2>Credits</h2><div class="help">
            <p><b>Gablecrown</b>: an original game made with <a href="https://threepipe.org" target="_blank">threepipe</a>. Its buildings are shape grammars (generators/grammars, the CGA dialect of symbios-shape, MIT, TheJanusStream; meshed as bevy_symbios_shape, MIT) built live by RuntimeGeneratorPlugin.</p>
            <p><b>People and animals:</b> ${UNIT_CREDITS}. Deer: procedural. Siege engines: shape grammars (generators/grammars/rts-ram, rts-caster).</p>
            <p><b>Trees and rocks:</b> treegen by SamG-Coder (MIT): ${trees}.</p>
            <p><b>Materials:</b> Poly Haven (CC0): rough wood, weathered planks, plasters, rock, reed and thatch, clay roof tiles, grass, dirt, cobblestone; ShareTextures and cgbookcase (CC0).</p>
            <p><b>Meadow (river port, cottage)</b>: Palash Bansal's studies (MIT): the people (their clothes, joints and movements), the cottage (its rules, details, reed and meadow), the clover and meadow grass of the ground, the worn soil of the lanes, the tall grass and flowering bush cards and their drawing.</p>
            <p><b>Sound:</b> synthesised in the browser (WebAudio); no recordings.</p>
            <p><b>Fonts:</b> the system's.</p>
            </div><div class="row"><button data-go="goBack">Back</button></div>`)
    }

    /** The end of a match: who won, everyone's numbers, the score over time */
    end(world: World, me: number, won: boolean) {
        const players = world.players.filter(p => !p.neutral)
        const max = Math.max(1, ...players.flatMap(p => p.stats.history.map(h => h.score)))
        const T = Math.max(60, world.time)
        const lines = players.map(p => {
            const pts = [{t: 0, score: 0}, ...p.stats.history].map(h => `${(20 + h.t / T * 370).toFixed(1)},${(140 - h.score / max * 128).toFixed(1)}`).join(' ')
            return `<polyline points="${pts}" fill="none" stroke="${TEAM_COLOURS[p.colour]}" stroke-width="2.5" stroke-linejoin="round"/>`
        }).join('')
        // the time axis: a tick every five minutes
        const ticks = Array.from({length: Math.floor(T / 300) + 1}, (_, i) => i * 300).map(t => `<line x1="${20 + t / T * 370}" y1="140" x2="${20 + t / T * 370}" y2="144" stroke="#8a7556"/><text x="${20 + t / T * 370}" y="153" font-size="8" text-anchor="middle" fill="#5a4e3e">${t / 60}m</text>`).join('')
        const legend = players.map((p, i) => `<g transform="translate(${26 + i * 92},10)"><rect width="10" height="3" y="3" fill="${TEAM_COLOURS[p.colour]}"/><text x="14" y="8" font-size="8" fill="#2a241c">${p.name}</text></g>`).join('')
        const row = (label: string, f: (p: World['players'][number]) => string | number) => `<tr><td>${label}</td>${players.map(p => `<td>${f(p)}</td>`).join('')}</tr>`
        const t = Math.floor(world.time)
        const mine = world.players[me]
        // a line of the story, and the honours
        const story = won ? `${mine.name}'s ${FOLK[mine.folk].short} held the Emberfold, ${AGES[mine.age].name} at the last.` : `${mine.name}'s settlement fell in the ${AGES[mine.age].name}. The valley remembers its gables.`
        const best = (f: (p: World['players'][number]) => number, what: string) => {
            const p = players.reduce((a, b) => f(b) > f(a) ? b : a, players[0])
            return f(p) > 0 ? `<span class="honour"><b style="color:${TEAM_COLOURS[p.colour]}">${p.name}</b> ${what}</span>` : ''
        }
        const honours = [best(p => Object.values(p.stats.gathered).reduce((a, b) => a + b, 0), 'gathered the most'), best(p => p.stats.killed, 'won the most fights'),
            best(p => p.stats.built, 'built the most'), best(p => p.stats.razed, 'razed the most')].join('')
        this._show(`<h2 class="${won ? 'won' : 'lost'}">${won ? 'Victory' : 'Defeat'}</h2>
            <p class="story">${story}</p>
            <p class="dim">${Math.floor(t / 60)} minutes ${t % 60} seconds · ${MAP_KINDS[world.map.kind].split(':')[0]}</p>
            <div class="honours">${honours}</div>
            <svg viewBox="0 0 400 158" class="chart"><line x1="20" y1="140" x2="390" y2="140" stroke="#8a7556"/>${ticks}${lines}${legend}<text x="4" y="14" font-size="8" fill="#5a4e3e">score</text></svg>
            <table class="stats"><tr><td></td>${players.map(p => `<th style="color:${TEAM_COLOURS[p.colour]}">${p.name}${p.id === me ? ' (you)' : ''}</th>`).join('')}</tr>
            ${row('Folk', p => FOLK[p.folk].short)}
            ${row('Age reached', p => AGES[p.age].short)}
            ${row('Score', p => world.score(p.id))}
            ${row('Food gathered', p => Math.round(p.stats.gathered.food))}
            ${row('Wood gathered', p => Math.round(p.stats.gathered.wood))}
            ${row('Stone and ore', p => Math.round(p.stats.gathered.stone + p.stats.gathered.ore))}
            ${row('Trained', p => p.stats.trained)}
            ${row('Killed / lost', p => `${p.stats.killed} / ${p.stats.lost}`)}
            ${row('Built / razed', p => `${p.stats.built} / ${p.stats.razed}`)}
            ${row('Techs', p => p.stats.techs)}</table>
            <div class="row"><button data-go="title">Title</button><button class="primary" data-go="newGame">New game</button></div>`, 'end ' + (won ? 'won' : 'lost'))
        this._back = () => this.title()
    }
}

export const ICON = icon
export const BUILDING_NAMES = Object.fromEntries(Object.entries(BUILDINGS).map(([k, v]) => [k, v.name]))
