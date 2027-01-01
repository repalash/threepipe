import {mainFile} from '../files.js'
import {dayText, el, icon, iconButton, openDialog, sizeText, spacer} from './dom'
import {type Draft, listDrafts} from './draft'
import {messageOf, type StudioDrive} from './drive'
import type {Projects} from './projects'
import {type Provider, PROVIDER_NAMES, providers} from './session'
import type {Studio} from './studio'

export type Tab = 'projects' | 'models' | 'renders'

const TABS: Record<Tab, {label: string, folder: 'Projects' | 'Models' | 'Renders', empty: string}> = {
    projects: {label: 'Projects', folder: 'Projects', empty: 'No projects yet. Press Save to keep this one.'},
    models: {label: 'My models', folder: 'Models', empty: 'Models you open are kept here.'},
    renders: {label: 'Renders', folder: 'Renders', empty: 'Photos and films you export are kept here.'},
}
const HELLO: Record<NonNullable<Draft['then']>, string> = {
    projects: 'Sign in to keep your work', save: 'Sign in to save this project', preset: 'Sign in to save your presets',
}
const isPicture = (name: string) => /\.(png|jpe?g|webp)$/.test(name)
/** A picture bigger than this is not read for its tile. */
const PICTURE_MAX = 4e6

const LOGOS: Partial<Record<Provider, string>> = {
    google: '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>',
    github: '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>',
}

export interface AccountDialogOptions {
    studio: Studio
    projects: Projects
    drive: StudioDrive
    save(): void
    /** Signs in, then does `then`. Called in the click itself. Resolves with what to tell the person when they are not signed in. */
    signIn(provider: Provider, then: NonNullable<Draft['then']>): Promise<string>
    signedOut(): void
    keepAll: {get(): boolean, set(on: boolean): void}
}

/** The one dialog of the account: sign in, the project on screen, and what is kept. The same on a desk, a phone and in Quick edit. */
export class AccountDialog {
    private _box?: HTMLDialogElement
    /** What the dialog shows now: an answer for an older view is dropped. */
    private _view = 0
    private _urls: string[] = []
    /** Opened with Projects, not to sign in: it has the open project signed out too. */
    private _list = false

    constructor(private _o: AccountDialogOptions) {}

    /** `then`: what the person asked for, which needs an account. `list`: they asked for their projects. */
    show(tab: Tab = 'projects', then: NonNullable<Draft['then']> = 'projects', list = !!this._box?.open && this._list) {
        const {drive, projects} = this._o, signedIn = drive.auth.signedIn
        this._list = list
        projects.look()
        const view = ++this._view
        const note = el('p', {className: 'cloudNote'}), grid = el('div', {className: 'cloudGrid'})
        const parts = [this._top(signedIn || list ? 'Projects' : 'Account'), el('div', {className: 'cloudBody'},
            (signedIn || list) && this._current(), signedIn ? this._tabs(tab) : this._hello(then), note, grid), signedIn && this._footer()]
        if (this._box?.open) {
            this._box.replaceChildren(...parts.filter(p => !!p))
            window.lucide.createIcons()
        } else this._open(parts)
        this._box!.classList.toggle('cloudSignIn', !signedIn && !list)
        // not the name: a phone would open its keyboard
        const box = this._box!
        box.tabIndex = -1
        ;(box.querySelector<HTMLElement>('button.primary') ?? box).focus({preventScroll: true})
        void this._fill(tab, grid, note, view)
    }

    close() {
        this._box?.close()
    }

    showStatus() {
        const status = document.getElementById('cloudStatus')
        if (status) status.textContent = this._o.projects.status().text
    }

    private _open(parts: (Node | false)[]) {
        const box = this._box = openDialog('cloudAccount', ...parts)
        box.setAttribute('aria-label', 'Projects')
        box.onclick = e => { if (e.target === box) box.close() }
        box.addEventListener('close', () => {
            if (this._box !== box) return // opened again before this one's event came
            this._box = undefined
            this._view++
            this._urls.splice(0).forEach(u => URL.revokeObjectURL(u))
        })
    }

    // ---- its parts ----

    private _top(title: string) {
        return el('div', {className: 'cloudTop'}, el('h2', {}, title), spacer(), iconButton('x', 'Close', () => this.close()))
    }

    /** The project on screen. */
    private _current() {
        const {projects, drive, studio} = this._o, doc = projects.doc
        if (!doc) return false
        const name = el('input', {type: 'text', value: doc.name, maxLength: 60, className: 'cloudName'})
        name.onchange = () => { name.value = projects.rename(doc, name.value) }
        return el('div', {className: 'cloudRow cloudCurrent'}, el('label', {}, 'This project', name), el('small', {id: 'cloudStatus'}, projects.status().text), spacer(),
            drive.auth.signedIn && el('button', {type: 'button', className: 'primary', onclick: this._o.save}, 'Save'),
            iconButton('plus', 'New project', async() => {
                this.close()
                await projects.startNew()
                studio.toast('New project')
            }, 'New'))
    }

    private _hello(then: NonNullable<Draft['then']>) {
        const row = el('div', {className: 'cloudRow'}), note = el('small', {}, this._o.projects.storage
            ? 'Until then, projects stay on this device.' : 'This page cannot keep projects without it: a reload clears them.')
        void providers().then(all => row.append(...all.map(provider => {
            const b = el('button', {type: 'button', className: 'cloudProvider', onclick: async() => {
                note.textContent = 'Finish signing in in the other window. Closed it? Press the button again.'
                note.textContent = await this._o.signIn(provider, then)
            }})
            b.innerHTML = LOGOS[provider] ?? '' // our own markup, above
            b.append('Continue with ' + PROVIDER_NAMES[provider])
            return b
        })))
        return el('section', {className: 'cloudHello'}, el('h2', {}, HELLO[then]),
            el('p', {}, 'Save a project once and it stays up to date in your account, private to you and free, to open on any device. Models and renders go there too.'), row, note)
    }

    private _tabs(current: Tab) {
        const tabs = el('div', {className: 'cloudTabs'})
        tabs.setAttribute('role', 'tablist')
        for (const tab of Object.keys(TABS) as Tab[]) {
            const b = el('button', {type: 'button', onclick: () => this.show(tab)}, TABS[tab].label)
            b.setAttribute('role', 'tab')
            b.setAttribute('aria-selected', String(tab === current))
            tabs.append(b)
        }
        return tabs
    }

    private _footer() {
        const {studio, drive, keepAll, signedOut} = this._o
        const auto = el('input', {type: 'checkbox', checked: keepAll.get(), onchange: () => keepAll.set(auto.checked)})
        return el('div', {className: 'cloudFoot cloudRow'}, el('span', {}, drive.auth.email), el('small', {id: 'cloudUsage'}),
            el('label', {}, auto, 'Keep the models I open and what I export'), spacer(),
            iconButton('log-out', 'Sign out', () => {
                drive.signOut().catch(() => studio.toast('Signed out here only: threepipe cloud did not answer.'))
                signedOut()
                this.show()
            }, 'Sign out'))
    }

    // ---- its tiles ----

    private async _fill(tab: Tab, grid: HTMLElement, note: HTMLElement, view: number) {
        const stale = () => view !== this._view, signedIn = this._o.drive.auth.signedIn
        try {
            if (tab === 'projects') {
                const drafts = await this._draftTiles(note)
                if (stale()) return
                grid.append(...drafts)
            }
            const pictures = signedIn ? await this._savedTiles(tab, grid, note, stale) : []
            if (stale()) return
            if (signedIn && !grid.childElementCount) note.textContent = TABS[tab].empty
            window.lucide.createIcons()
            for (const load of pictures) {
                if (stale()) return
                await load().catch(() => undefined) // no picture: the icon stays
            }
        } catch (e) { if (!stale()) note.textContent = messageOf(e) }
    }

    /** The projects only this device has, or has newer. */
    private async _draftTiles(note: HTMLElement) {
        const drafts = (await listDrafts()).filter(d => !d.pristine && (!this._o.drive.auth.signedIn || !d.saved || d.unsaved))
        return drafts.map(d => {
            const holder = el('span', {className: 'cloudBlank'}, icon('image')), name = d.project.name
            if (d.cover) this._picture(holder, d.cover)
            return this._tile(note, name, 'On this device · ' + dayText(d.updated), holder, () => this._o.projects.openDraft(d), {
                ask: `Delete “${name}” from this device?`, remove: () => this._o.projects.dropDraft(d.id), tab: 'projects',
            })
        })
    }

    /** What the account has. Returns what loads the pictures, one after the other. */
    private async _savedTiles(tab: Tab, grid: HTMLElement, note: HTMLElement, stale: () => boolean): Promise<(() => Promise<void>)[]> {
        const {drive, projects} = this._o, files = drive.drive
        note.textContent = 'Loading…'
        const items = await drive.list(TABS[tab].folder, true)
        if (stale()) return []
        note.textContent = ''
        const usage = document.getElementById('cloudUsage')
        if (usage && drive.usage) usage.textContent = `${sizeText(drive.usage.used)} of ${sizeText(drive.usage.quota)} used`
        const pictures: (() => Promise<void>)[] = []
        for (const {id, name, updated, size} of items) {
            const holder = el('span', {className: 'cloudBlank'}, icon(tab === 'models' ? 'box' : /\.(mp4|webm)$/.test(name) ? 'clapperboard' : 'image'))
            const open = {projects: () => projects.openSaved(id), models: () => this._openModel(id), renders: () => this._openRender(id)}[tab]
            grid.append(this._tile(note, name, dayText(updated) + ' · ' + sizeText(size), holder, open, {
                ask: `Delete “${name}”?` + (tab === 'models' ? ' Projects that use it will not open any more.' : ''),
                remove: async() => {
                    await files.remove(id)
                    projects.forget(id)
                },
                tab,
            }))
            if (tab === 'projects') pictures.push(async() => this._picture(holder, await drive.cover(id)))
            else if (isPicture(name) && size < PICTURE_MAX) pictures.push(async() => this._picture(holder, await files.read(id)))
        }
        return pictures
    }

    private _picture(holder: HTMLElement, blob: Blob) {
        const url = URL.createObjectURL(blob)
        this._urls.push(url)
        holder.replaceChildren(el('img', {src: url, alt: ''}))
    }

    /** `open`: the dialog closes when it is done, stays with the error, and stays when it answers false. */
    private _tile(note: HTMLElement, name: string, detail: string, picture: HTMLElement, open: () => Promise<boolean>, del: {ask: string, remove: () => Promise<void>, tab: Tab}) {
        const box = this._box!
        const onclick = async() => {
            if (this._o.studio.busy()) return
            note.textContent = 'Opening ' + name + '…'
            box.inert = true
            try {
                if (await open()) box.close()
                else note.textContent = ''
            } catch (e) { note.textContent = messageOf(e) } finally { box.inert = false }
        }
        return el('div', {className: 'cloudTile'},
            el('button', {type: 'button', title: name, onclick}, picture, el('strong', {}, name), el('small', {}, detail)),
            iconButton('trash-2', 'Delete ' + name, async() => {
                if (!confirm(del.ask)) return
                try {
                    await del.remove()
                    if (this._box === box) this.show(del.tab)
                } catch (e) { note.textContent = messageOf(e) }
            }))
    }

    private async _openModel(item: string) {
        const {studio, drive} = this._o, {title, files} = await drive.readModel(item)
        if (!mainFile(files)) throw new Error('This model is not a GLB or glTF.')
        studio.show(studio.addModel({title, files, drive: item}))
        return true
    }

    private async _openRender(item: string) {
        // a tab opened after the answer would be blocked: opened now, sent to the file then
        const tab = window.open('', '_blank')
        try {
            const url = await this._o.drive.drive.fileUrl(item)
            if (tab) tab.location.href = url
            else location.href = url
        } catch (e) {
            tab?.close()
            throw e
        }
        return false
    }
}
