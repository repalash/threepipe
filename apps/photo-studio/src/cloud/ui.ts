import {mainFile, pathOf, withPath} from '../files.js'
import {cleanName, NAME} from '../setup.js'
import {type CatalogCard, type CatalogKind, catalogModel, catalogPreset, creditOf, hasPresets, pageOf, searchCatalog} from '../catalog'
import {CLOUD} from '../endpoint'
import './cloud.css'
import {type Draft, dropDraft, hasStorage, keepDraft, keepFiles, listDrafts, pruneDrafts, readFiles, type SavedAs} from './draft'
import {ChangedElsewhere, messageOf, StudioDrive} from './drive'
import {type ModelRef, readPreset, type StudioState, writePreset, writeProject} from './project'

/** A model in the studio's list (app.js `models`) */
interface StudioModel {id: string, title: string, files?: File[], catalog?: string, drive?: string, cover?: string}
/** What the studio gives (app.js `studio`) */
export interface Studio {
    toast(text: string): void
    busy(): boolean
    subject(): StudioModel
    state(): StudioState | null
    lighting(): any
    picture(size?: number): Promise<Blob | null>
    addModel(spec: Partial<StudioModel> & {title: string, url?: string, byline?: string, source?: string}): number
    sample(id: string): number
    show(i: number): void
    open(i: number, state: StudioState): Promise<boolean>
    fresh(i: number): Promise<boolean>
    addPreset(lighting: any, info: {key: string, from: 'mine' | 'catalog', item?: string, credit?: string}): number
    removePreset(i: number): void
    usePreset(i: number): void
    rigInfo(i: number): {key: string, from: string, item?: string} | undefined
    addRoom(id: string, name: string, thumb: string | null): void
    setRoom(id: string): Promise<void>
    onExport(fn: (blob: Blob, file: string) => void): void
}

/** The project of one model on screen. Another model is another project: its shots never replace a saved one's. */
interface Doc {
    id: string
    name: string
    model: StudioModel
    state: StudioState
    /** `state` as text: what is on screen, what this device has, and what the drive has. */
    now: string
    kept: string
    sent: string | null
    saved: SavedAs | null
    /** Nothing was changed since it opened. */
    pristine: boolean
    filesKept: boolean
    /** Someone else saved it: autosave waits for the person's choice. */
    conflict: boolean
    /** The time before which autosave does not try again. */
    waitUntil: number
    /** When the drive last got its picture. */
    coverAt: number
}

/** Between two autosaves: each upload makes the server add up the person's files. This device has every change within seconds. */
const AUTOSAVE_MS = 20000
/** The picture in the Projects list is saved again at most this often, and on Save. */
const COVER_MS = 180000
const RETRY_MS = 60000

type Child = Node | string | null | false | undefined
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<Omit<HTMLElementTagNameMap[K], 'type'>> & {type?: string} = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
    const node = Object.assign(document.createElement(tag), props)
    node.append(...children.filter((c): c is Node | string => !!c))
    return node
}
const icon = (name: string) => {
    const i = document.createElement('i')
    i.dataset.lucide = name
    return i
}
const iconButton = (name: string, title: string, onclick: () => void, text = '') => {
    const b = el('button', {type: 'button', title, onclick}, icon(name), text)
    b.setAttribute('aria-label', title)
    return b
}
/** As the cloud counts its quota: 1 GB is 1024 MB */
const mb = (bytes: number) => bytes >= 2 ** 30 ? +(bytes / 2 ** 30).toFixed(1) + ' GB' : +Math.max(.1, bytes / 2 ** 20).toFixed(bytes < 1e7 ? 1 : 0) + ' MB'
const day = (when: string | number) => new Date(typeof when === 'string' ? when.replace(' ', 'T') + (/Z|[+-]\d\d:?\d\d$/.test(when) ? '' : 'Z') : when).toLocaleDateString(undefined, {day: 'numeric', month: 'short', year: 'numeric'})

export function connect(studio: Studio) {
    const drive = new StudioDrive(), docs = new Map<StudioModel, Doc>()
    let doc: Doc | null = null, ready = false, opening = false, saving: Promise<boolean> | null = null, failure = ''
    let storage = true, uploading = false
    void hasStorage().then(can => { storage = can })
    const signedIn = () => drive.auth.signedIn
    const keepAll = () => localStorageGet('photo-studio-autokeep') !== 'off'

    // ---- the project on screen ----

    const refOf = (m: StudioModel): ModelRef => m.catalog ? {type: 'catalog', key: m.catalog, title: m.title}
        : m.files ? {type: 'file', title: m.title, ...m.drive ? {item: m.drive} : {}} : {type: 'sample', id: m.id}

    /** Reads the studio: the model on screen, and what changed. */
    function look() {
        const state = studio.state()
        if (!state || opening) return
        const model = studio.subject(), now = JSON.stringify(state)
        if (doc?.model !== model) {
            // the project of the model before it, with what it last was
            if (doc && doc.now !== doc.kept) void keep(doc)
            if (doc?.saved && doc.now !== doc.sent && signedIn() && !doc.conflict) void save(doc)
            doc = docs.get(model) ?? null
            if (!doc) {
                doc = {id: crypto.randomUUID(), name: model.title, model, state, now, kept: model.files ? '' : now, sent: null, saved: null, pristine: true, filesKept: false, conflict: false, waitUntil: 0, coverAt: 0}
                docs.set(model, doc)
            }
            failure = ''
        }
        if (now !== doc.now) {
            doc.state = state
            doc.now = now
            doc.pristine = false
        }
        // the person's own model is work to keep, before any change to the photo
        if (model.files) doc.pristine = false
    }

    async function keep(d: Doc, then?: Draft['then']) {
        const now = d.now
        if (d.model.files && !d.filesKept) {
            d.filesKept = true
            storage = await keepFiles(d.id, d.model.files.map(f => ({path: pathOf(f), blob: f})))
        }
        const cover = d === doc ? await studio.picture(320).catch(() => null) : null
        const draft: Draft = {
            id: d.id, project: writeProject(d.state, refOf(d.model), d.name), cover, saved: d.saved, unsaved: d.sent !== d.now,
            updated: Date.now(), ...then ? {then} : {}, ...d.pristine ? {pristine: true} : {},
        }
        if (await keepDraft(draft)) d.kept = now
        else storage = false
        return storage
    }

    async function tick() {
        look()
        if (doc && !doc.pristine && storage && doc.now !== doc.kept) await keep(doc)
        if (doc && signedIn() && keepAll() && doc.model.files && !doc.model.drive && !uploading && Date.now() > doc.waitUntil) void upload(doc)
        if (doc?.saved && doc.now !== doc.sent && signedIn() && !doc.conflict && !saving && !studio.busy() && Date.now() > doc.waitUntil) void save(doc)
        paint()
    }

    async function upload(d: Doc) {
        uploading = true
        paint()
        try {
            await modelItem(d.model)
            if (d === doc) d.kept = '' // the draft names the drive's copy from now on
            studio.toast('Saved ' + d.model.title + ' to your models')
        } catch (e) {
            d.waitUntil = Date.now() + RETRY_MS
            studio.toast(d.model.title + ' is not in your drive yet. ' + messageOf(e))
        } finally {
            uploading = false
            paint()
        }
    }

    /** The model's item in the drive, uploaded once however many ask for it. */
    const uploads = new Map<StudioModel, Promise<string>>()
    function modelItem(m: StudioModel): Promise<string> {
        if (m.drive) return Promise.resolve(m.drive)
        let going = uploads.get(m)
        if (!going) uploads.set(m, going = drive.saveModel(m.title, m.files!).then(item => m.drive = item).finally(() => uploads.delete(m)))
        return going
    }

    // ---- save ----

    function save(d: Doc, o: {copy?: boolean, told?: boolean} = {}): Promise<boolean> {
        if (saving) return saving.then(() => d.sent === d.now && !o.copy ? true : save(d, o))
        saving = (async() => {
            paint()
            try {
                if (d.model.files) await modelItem(d.model)
                const now = d.now, project = writeProject(d.state, refOf(d.model), d.name)
                const cover = d === doc && (o.told || o.copy || !d.saved || Date.now() - d.coverAt > COVER_MS) ? await studio.picture().catch(() => null) : null
                d.saved = await drive.saveProject(project, cover, o.copy ? null : d.saved)
                d.sent = now
                if (cover) d.coverAt = Date.now()
                d.conflict = false
                failure = ''
                d.waitUntil = Date.now() + AUTOSAVE_MS
                await keep(d)
                if (o.told) studio.toast('Saved to your drive')
                return true
            } catch (e) {
                console.error(e)
                d.waitUntil = Date.now() + RETRY_MS
                if (e instanceof ChangedElsewhere) {
                    d.conflict = true
                    conflictDialog(d)
                } else if ((e as {status?: number}).status === 404 && d.saved) {
                    d.saved = null
                    failure = 'This project was deleted in your drive. Save to add it again.'
                    studio.toast(failure)
                } else {
                    failure = messageOf(e)
                    if (o.told) studio.toast(failure)
                }
                return false
            } finally {
                saving = null
                paint()
            }
        })()
        return saving
    }

    /** Save, asked by the person: signed out, it is what happens after they sign in. */
    function saveAsked() {
        look()
        if (!doc) return studio.toast('Wait for the model to load.')
        if (!signedIn()) return void show('projects', 'save')
        if (doc.conflict) return conflictDialog(doc)
        void save(doc, {told: true})
    }

    async function signIn(then: Draft['then'] = 'projects') {
        look()
        const kept = !doc || await keep(doc, then)
        if (!kept && doc && !doc.pristine && !confirm('This page cannot keep your project while you sign in. Continue without it?')) return
        drive.auth.signIn()
    }

    // ---- open ----

    /** Opens a project of the drive or of this device. `files`: the person's model, when this device has it. */
    async function openProject(from: {project: ReturnType<typeof writeProject>, id?: string, saved: SavedAs | null, files?: File[] | null, sent?: boolean}): Promise<boolean> {
        const {project} = from, ref = project.model
        look()
        if (doc && !doc.pristine && doc.now !== doc.kept) await keep(doc)
        opening = true
        try {
            let i = -1
            if (ref.type === 'sample') i = studio.sample(ref.id)
            else if (ref.type === 'catalog') {
                const card = await catalogModel(ref.key)
                if (card) i = addCatalogModel(card)
            } else {
                let files = from.files
                if (!files?.length && ref.item) {
                    if (!signedIn()) throw new Error('Sign in to open this project: its model is in your drive.')
                    files = (await drive.readModel(ref.item)).files
                }
                if (files?.length) i = studio.addModel({title: ref.title, files, drive: ref.item})
            }
            if (i < 0) throw new Error('The model of this project is not available any more.')
            if (!await studio.open(i, project)) return false
            const model = studio.subject(), state = studio.state()!, now = JSON.stringify(state)
            doc = {
                id: from.id ?? crypto.randomUUID(), name: project.name, model, state, now, kept: '', sent: from.sent === false ? null : now,
                saved: from.saved, pristine: true, filesKept: false, conflict: false, waitUntil: 0, coverAt: Date.now(),
            }
            if (from.id) doc.kept = now // it came from this device
            docs.set(model, doc)
            failure = ''
            return true
        } finally {
            opening = false
            paint()
        }
    }

    async function openDraft(draft: Draft) {
        const {readProject} = await import('./project')
        const files = (await readFiles(draft.id))?.map(f => withPath(f.blob, f.path)) ?? null
        return openProject({project: readProject(draft.project), id: draft.id, saved: draft.saved, files, sent: !draft.unsaved})
    }

    async function newProject() {
        look()
        if (!doc) return
        if (doc.now !== doc.kept && !doc.pristine) await keep(doc)
        if (doc.saved && doc.now !== doc.sent && signedIn()) await save(doc)
        docs.delete(doc.model)
        const i = doc.model.catalog || doc.model.files ? studio.addModel(doc.model) : studio.sample(doc.model.id)
        opening = true
        doc = null
        try { await studio.fresh(i) } finally { opening = false }
        dialog.close()
        studio.toast('New project')
    }

    // ---- the catalog ----

    const addCatalogModel = (card: CatalogCard) => studio.addModel({
        title: card.label, catalog: card.key, url: card.url, cover: card.thumb_url ?? undefined, byline: creditOf(card), source: pageOf(card.key),
    })

    async function useCard(card: CatalogCard) {
        if (card.kind === 'model') studio.show(addCatalogModel(card))
        else if (card.kind === 'environment') {
            studio.addRoom('catalog:' + card.key, card.label, card.thumb_url)
            await studio.setRoom('catalog:' + card.key)
        } else {
            const res = await fetch(card.url)
            if (!res.ok) throw new Error('This preset could not be loaded.')
            const {lighting} = readPreset(await res.json())
            studio.usePreset(studio.addPreset(lighting, {key: 'catalog:' + card.key, from: 'catalog', credit: creditOf(card)}))
        }
    }

    const CATALOG_TITLES: Record<CatalogKind, [string, string]> = {
        model: ['Models', 'Search models: chair, helmet, plant…'],
        environment: ['Environments', 'Search environments: studio, sunset, forest…'],
        preset: ['Lighting presets', 'Search presets: watch, dark, sunlight…'],
    }
    function browse(kind: CatalogKind) {
        const [title, placeholder] = CATALOG_TITLES[kind]
        const box = el('dialog', {className: 'cloudDialog', id: 'catalogDialog'})
        const query = el('input', {type: 'search', placeholder}), grid = el('div', {className: 'cloudGrid'}), note = el('p', {className: 'cloudNote'})
        query.setAttribute('aria-label', placeholder)
        const more = el('button', {type: 'button', className: 'cloudMore', hidden: true}, 'Show more')
        let ticket = 0, next: string | null = null
        async function load(append: boolean) {
            const mine = ++ticket
            if (!append) { grid.replaceChildren(); next = null }
            note.textContent = 'Searching…'
            more.hidden = true
            try {
                // a page can be all formats the studio does not open: read on until there is something to show
                let found = 0, pages = 0
                do {
                    const page = await searchCatalog(kind, query.value.trim(), next)
                    if (mine !== ticket) return
                    next = page.next
                    for (const card of page.items) grid.append(cardTile(card))
                    found += page.items.length
                } while (next && found < 12 && ++pages < 4)
                note.textContent = grid.childElementCount ? '' : 'Nothing found. Try another word.'
                more.hidden = !next
            } catch (e) {
                if (mine === ticket) note.textContent = messageOf(e)
            }
        }
        function cardTile(card: CatalogCard) {
            const b = el('button', {type: 'button', title: [card.label, creditOf(card)].filter(Boolean).join(' · ')},
                card.thumb_url ? el('img', {src: card.thumb_url, alt: '', loading: 'lazy'}) : el('span', {className: 'cloudBlank'}, icon('image')),
                el('strong', {}, card.label), el('small', {}, creditOf(card)))
            b.onclick = async() => {
                note.textContent = 'Loading ' + card.label + '…'
                box.inert = true
                try {
                    await useCard(card)
                    box.close()
                } catch (e) { note.textContent = messageOf(e) } finally { box.inert = false }
            }
            return b
        }
        let timer = 0
        // a new word reads the catalog's list, an old one comes from its cache: not for each letter
        query.oninput = () => {
            clearTimeout(timer)
            if (query.value.trim().length !== 1) timer = window.setTimeout(() => void load(false), 500)
        }
        more.onclick = () => void load(true)
        const catalog = el('a', {href: `${CLOUD}/catalog?kind=${kind}`, target: '_blank', rel: 'noopener'}, 'threepipe catalog ↗')
        box.append(el('div', {className: 'cloudTop'}, el('h2', {}, title), query, iconButton('x', 'Close', () => box.close())),
            el('div', {className: 'cloudBody'}, note, grid, more), el('p', {className: 'cloudFoot'}, 'Licensed for commercial photos. Some ask for a credit, shown under the photo. From the ', catalog, '.'))
        box.onclose = () => { ticket++; box.remove() }
        box.onclick = e => { if (e.target === box) box.close() }
        document.body.append(box)
        window.lucide.createIcons()
        box.showModal()
        query.focus()
        void load(false)
    }

    // ---- presets of the person ----

    async function loadPresets() {
        for (const {item, preset} of await drive.presets()) studio.addPreset(preset.lighting, {key: 'drive:' + item, from: 'mine', item})
    }
    function savePreset() {
        if (!signedIn()) return void show('projects', 'preset')
        ask('Save lighting', 'Name this lighting', cleanName(studio.lighting().title + ' edit'), async name => {
            const preset = writePreset(name, studio.lighting()), item = await drive.savePreset(preset)
            studio.usePreset(studio.addPreset(preset.lighting, {key: 'drive:' + item.id, from: 'mine', item: item.id}))
            studio.toast('Saved to My presets')
        })
    }
    async function deletePreset(i: number) {
        const item = studio.rigInfo(i)?.item
        if (!item || !confirm('Delete this preset from your drive? Shots that use it keep their lights.')) return
        try {
            await drive.drive.remove(item)
            studio.removePreset(i)
        } catch (e) { studio.toast(messageOf(e)) }
    }

    /** A small dialog that asks for a name. */
    function ask(title: string, label: string, value: string, done: (name: string) => Promise<void>) {
        const input = el('input', {type: 'text', value, maxLength: 60, required: true}), note = el('p', {className: 'cloudNote'})
        input.setAttribute('aria-label', label)
        const go = el('button', {type: 'submit', className: 'primary'}, 'Save')
        const form = el('form', {}, el('h2', {}, title), input, note, el('div', {className: 'cloudRow'}, el('span', {className: 'spacer'}), el('button', {type: 'button', onclick: () => box.close()}, 'Cancel'), go))
        const box = el('dialog', {className: 'cloudDialog cloudSmall'}, form)
        form.onsubmit = async e => {
            e.preventDefault()
            const name = cleanName(input.value, '')
            if (!NAME.test(name)) { note.textContent = 'Type a name.'; return }
            go.disabled = true
            try {
                await done(name)
                box.close()
            } catch (err) { note.textContent = messageOf(err) } finally { go.disabled = false }
        }
        box.onclose = () => box.remove()
        document.body.append(box)
        box.showModal()
        input.select()
    }

    function conflictDialog(d: Doc) {
        if (document.getElementById('cloudConflict')) return
        const act = (fn: () => Promise<unknown>) => async() => {
            box.close()
            try { await fn() } catch (e) { studio.toast(messageOf(e)) }
        }
        const box = el('dialog', {className: 'cloudDialog cloudSmall', id: 'cloudConflict'},
            el('h2', {}, 'This project changed elsewhere'),
            el('p', {}, `“${d.name}” was saved in another tab or on another device after you opened it here. Nothing was overwritten.`),
            el('div', {className: 'cloudRow'}, el('button', {type: 'button', onclick: act(async() => openSaved(d.saved!.item))}, 'Open the other version'),
                el('span', {className: 'spacer'}),
                el('button', {type: 'button', className: 'primary', onclick: act(async() => {
                    d.name = cleanName(d.name.slice(0, 54) + ' copy')
                    await save(d, {copy: true, told: true})
                })}, 'Save mine as a copy')))
        box.onclose = () => box.remove()
        document.body.append(box)
        box.showModal()
    }

    async function openSaved(item: string) {
        const {project, saved} = await drive.readProject(item)
        return openProject({project, saved})
    }

    // ---- the Projects dialog: the same one on a desk, on a phone and in Quick edit ----

    const dialog = el('dialog', {className: 'cloudDialog', id: 'cloudDialog'})
    dialog.setAttribute('aria-label', 'Projects')
    dialog.onclick = e => { if (e.target === dialog) dialog.close() }
    document.body.append(dialog)
    let tab: 'projects' | 'models' | 'renders' = 'projects', listing = 0
    const urls: string[] = []
    dialog.onclose = () => { listing++; urls.splice(0).forEach(u => URL.revokeObjectURL(u)) }

    function show(which: typeof tab = 'projects', then?: Draft['then']) {
        look()
        tab = which
        listing++
        const top = el('div', {className: 'cloudTop'})
        const body = el('div', {className: 'cloudBody'})
        if (doc) {
            const name = el('input', {type: 'text', value: doc.name, maxLength: 60, className: 'cloudName'}), d = doc
            name.setAttribute('aria-label', 'Project name')
            name.onchange = () => {
                d.name = name.value = cleanName(name.value, d.name)
                d.kept = ''
                d.pristine = false
                if (d.saved) d.sent = null
                void tick()
            }
            top.append(name, el('small', {id: 'cloudStatus'}, statusText()), el('span', {className: 'spacer'}))
            if (signedIn()) top.append(el('button', {type: 'button', className: 'primary', onclick: () => saveAsked()}, 'Save'))
            top.append(iconButton('plus', 'New project', () => void newProject(), 'New'))
        }
        top.append(iconButton('x', 'Close', () => dialog.close()))
        const note = el('p', {className: 'cloudNote'})
        if (!signedIn()) {
            body.append(el('section', {className: 'cloudHello'},
                el('h2', {}, then === 'save' ? 'Sign in to save this project' : then === 'preset' ? 'Sign in to save your presets' : 'Keep your work in your drive'),
                el('p', {}, 'Projects, models and renders go to your threepipe drive, private to you, with free storage. Open them on any device.'),
                el('button', {type: 'button', className: 'primary', onclick: () => void signIn(then)}, 'Sign in with threepipe'),
                el('small', {}, storage ? 'Until then, projects stay on this device.' : 'This page cannot keep projects without it: a reload clears them.')))
        } else {
            const tabs = el('div', {className: 'cloudTabs'})
            tabs.setAttribute('role', 'tablist')
            for (const [id, label] of [['projects', 'Projects'], ['models', 'My models'], ['renders', 'Renders']] as const) {
                const b = el('button', {type: 'button', onclick: () => show(id)}, label)
                b.setAttribute('role', 'tab')
                b.setAttribute('aria-selected', String(tab === id))
                tabs.append(b)
            }
            body.append(tabs)
        }
        body.append(note)
        const grid = el('div', {className: 'cloudGrid'})
        body.append(grid)
        dialog.replaceChildren(top, body, footer())
        window.lucide.createIcons()
        if (!dialog.open) dialog.showModal()
        // not the name: a phone would open its keyboard
        dialog.querySelector<HTMLElement>('button.primary')?.focus({preventScroll: true})
        void fill(grid, note, listing)
    }

    function footer() {
        const foot = el('div', {className: 'cloudFoot cloudRow'})
        if (!signedIn()) return foot
        const auto = el('input', {type: 'checkbox', checked: keepAll()})
        auto.onchange = () => localStorageSet('photo-studio-autokeep', auto.checked ? 'on' : 'off')
        const usage = el('small', {id: 'cloudUsage'})
        foot.append(el('span', {}, '@' + drive.auth.user), usage, el('label', {}, auto, 'Keep opened models and exports in my drive'), el('span', {className: 'spacer'}),
            el('a', {href: CLOUD + '/drive', target: '_blank', rel: 'noopener'}, 'Open drive ↗'),
            iconButton('log-out', 'Sign out', () => {
                drive.signOut()
                paint()
                show('projects')
            }, 'Sign out'))
        return foot
    }

    async function fill(grid: HTMLElement, note: HTMLElement, ticket: number) {
        const stale = () => ticket !== listing, which = tab
        const covers: [string, HTMLElement][] = []
        const picture = (holder: HTMLElement, blob: Blob | null) => {
            if (!blob) return
            const url = URL.createObjectURL(blob)
            urls.push(url)
            holder.replaceChildren(el('img', {src: url, alt: ''}))
        }
        /** Closes the dialog once the project or the model is open; an error stays in it. */
        const opens = (label: string, fn: () => Promise<unknown>) => async() => {
            if (studio.busy()) return
            note.textContent = 'Opening ' + label + '…'
            dialog.inert = true
            try {
                if (await fn() !== false) dialog.close()
                else note.textContent = 'Could not open ' + label + '.'
            } catch (e) { note.textContent = messageOf(e) } finally { dialog.inert = false }
        }
        const tile = (label: string, detail: string, cover: HTMLElement, open: () => void, remove?: () => Promise<void>) => {
            const t = el('div', {className: 'cloudTile'}, el('button', {type: 'button', title: label, onclick: open}, cover, el('strong', {}, label), el('small', {}, detail)))
            if (remove) t.append(iconButton('trash-2', 'Delete ' + label, async() => {
                try {
                    await remove()
                    if (!stale()) show(which)
                } catch (e) { note.textContent = messageOf(e) }
            }))
            return t
        }
        const blank = (name: string) => el('span', {className: 'cloudBlank'}, icon(name))
        try {
            if (which === 'projects') {
                const drafts = (await listDrafts()).filter(d => !d.pristine).filter(d => !signedIn() || !d.saved || d.unsaved)
                if (stale()) return
                for (const d of drafts) {
                    const holder = blank('image')
                    picture(holder, d.cover)
                    grid.append(tile(d.project.name, 'On this device · ' + day(d.updated), holder, opens(d.project.name, () => openDraft(d)),
                        async() => { if (confirm(`Delete “${d.project.name}” from this device?`)) await dropDraft(d.id) }))
                }
            }
            if (signedIn()) {
                note.textContent = 'Reading your drive…'
                const items = await drive.list(which === 'projects' ? 'Projects' : which === 'models' ? 'Models' : 'Renders', true)
                if (stale()) return
                note.textContent = ''
                for (const it of items) {
                    const holder = blank(which === 'projects' ? 'image' : which === 'models' ? 'box' : /\.(mp4|webm)$/.test(it.name) ? 'clapperboard' : 'image')
                    const open = which === 'projects' ? opens(it.name, () => openSaved(it.id))
                        : which === 'models' ? opens(it.name, async() => {
                            const {title, files} = await drive.readModel(it.id)
                            if (!mainFile(files)) throw new Error('This model is not a GLB or glTF.')
                            studio.show(studio.addModel({title, files, drive: it.id}))
                        }) : async() => {
                            // a tab opened after the answer would be blocked: opened now, sent to the file then
                            const w = window.open('', '_blank')
                            try {
                                const url = await drive.drive.fileUrl(it.id)
                                if (w) w.location.href = url
                                else location.href = url
                            } catch (e) { w?.close(); note.textContent = messageOf(e) }
                        }
                    grid.append(tile(it.name, day(it.updated) + ' · ' + mb(it.size), holder, open, async() => {
                        if (!confirm(`Delete “${it.name}” from your drive?` + (which === 'models' ? ' Projects that use it will not open any more.' : ''))) return
                        await drive.drive.remove(it.id)
                        for (const d of docs.values()) if (d.saved?.item === it.id) { d.saved = null; d.sent = null }
                        for (const m of docs.keys()) if (m.drive === it.id) m.drive = undefined
                    }))
                    if (which === 'projects' || /\.(png|jpe?g|webp)$/.test(it.name) && it.size < 4e6) covers.push([it.id, holder])
                }
                const usage = document.getElementById('cloudUsage')
                if (usage && drive.usage) usage.textContent = `${mb(drive.usage.used)} of ${mb(drive.usage.quota)} used`
            }
            if (!grid.childElementCount) note.textContent = !signedIn() ? '' : {projects: 'No projects yet. Press Save to keep this one.', models: 'Models you open are kept here.', renders: 'Photos and films you export are kept here.'}[which]
            window.lucide.createIcons()
            for (const [id, holder] of covers) {
                if (stale()) return
                try { picture(holder, await (which === 'projects' ? drive.cover(id) : drive.drive.read(id))) } catch { /* no picture: the icon stays */ }
            }
        } catch (e) { if (!stale()) note.textContent = messageOf(e) }
    }

    // ---- the buttons ----

    const saveButton = iconButton('cloud-upload', 'Save project (Ctrl or Command + S)', saveAsked)
    saveButton.id = 'saveProject'
    const projectsButton = iconButton('folder', 'Projects', () => show('projects'))
    projectsButton.id = 'projects'
    const account = el('button', {type: 'button', id: 'account', onclick: () => show('projects')})
    // Save and Projects next to the project's name, the account at the end
    document.getElementById('project')!.after(saveButton, projectsButton)
    document.querySelector('header .right')!.append(account)
    const statusText = () => !doc ? '' : saving ? 'Saving…' : uploading ? 'Uploading the model…' : doc.conflict ? 'Changed elsewhere' : failure ? 'Not saved: ' + failure
        : doc.saved && doc.sent === doc.now ? 'Saved to your drive' : doc.saved ? 'Saving soon' : doc.pristine ? '' : storage ? 'On this device' : 'Not saved'
    let painted = ''
    function paint() {
        const text = statusText(), state = !doc ? '' : saving || uploading ? 'busy' : failure || doc.conflict || !storage && !doc.pristine && !doc.saved ? 'bad' : doc.saved && doc.sent === doc.now ? 'saved' : ''
        const key = [text, state, signedIn(), drive.auth.user].join('|')
        if (key === painted) return
        painted = key
        for (const b of document.querySelectorAll<HTMLElement>('#saveProject,#easySaveProject')) {
            b.dataset.state = state
            b.title = 'Save project (Ctrl or Command + S)' + (text ? ' · ' + text : '')
        }
        for (const b of document.querySelectorAll<HTMLElement>('#account,#easyAccount')) {
            b.classList.toggle('signedIn', signedIn())
            b.textContent = signedIn() ? (drive.auth.user ?? '?').slice(0, 1).toUpperCase() : 'Sign in'
            b.title = signedIn() ? '@' + drive.auth.user : 'Sign in with threepipe'
            b.setAttribute('aria-label', b.title)
        }
        const status = document.getElementById('cloudStatus')
        if (status) status.textContent = text
    }
    // before the app's own keys: Save works in every view
    document.addEventListener('keydown', e => {
        if (!(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== 's') return
        e.preventDefault()
        if (!e.repeat && ready) saveAsked()
    }, true)

    studio.onExport((blob, file) => {
        if (!signedIn() || !keepAll() || !/\.(png|jpe?g|mp4|webm|exr)$/i.test(file)) return
        drive.saveRender(file, blob).then(() => studio.toast('Saved to your renders'), e => studio.toast('Not in your drive: ' + messageOf(e)))
    })
    // what the last seconds changed, when the tab goes away
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden || !ready) return
        if (doc) doc.waitUntil = 0
        void tick()
    })
    window.addEventListener('beforeunload', e => { if (doc && !doc.pristine && !storage && doc.sent !== doc.now) e.preventDefault() })

    return {
        browse, savePreset, deletePreset, show, save: saveAsked, hasPresets,
        /** A preset of the catalog by its key: a link from the catalog's page (`?preset=`). */
        async applyPreset(key: string) {
            try {
                const card = await catalogPreset(key)
                if (!card) throw new Error('This preset is not in the catalog.')
                await useCard(card)
            } catch (e) { studio.toast(messageOf(e)) }
        },
        /** Quick edit's own buttons. */
        quickButtons(before: Element) {
            const s = iconButton('cloud-upload', 'Save project', saveAsked)
            s.id = 'easySaveProject'
            const a = el('button', {type: 'button', id: 'easyAccount', onclick: () => show('projects')})
            before.before(s, a)
            painted = ''
            paint()
        },
        keep() { look(); if (doc && !doc.pristine) void keep(doc) },
        /** The project of the last visit, or the one the person was on when they left to sign in. */
        async resume(draft: Draft): Promise<boolean> {
            resumed = draft
            try {
                return await openDraft(draft)
            } catch (e) {
                console.error(e)
                studio.toast(messageOf(e))
                return false
            }
        },
        /** The studio is on screen: from here on changes are the person's. */
        start() {
            ready = true
            look()
            paint()
            void (resumed?.pristine ? dropDraft(resumed.id) : Promise.resolve()).then(pruneDrafts)
            window.setInterval(() => void tick(), 1500)
            if (!signedIn()) return
            loadPresets().catch(e => studio.toast('Your presets did not load. ' + messageOf(e)))
            const then = resumed?.then
            if (then === 'save') saveAsked()
            else if (then === 'preset') savePreset()
            else if (then === 'projects') show('projects')
            if (then && doc && !doc.pristine) void keep(doc) // asked once
        },
    }
}
let resumed: Draft | null = null

function localStorageGet(key: string): string | null {
    try { return localStorage.getItem(key) } catch { return null }
}
function localStorageSet(key: string, value: string) {
    try { localStorage.setItem(key, value) } catch { /* no storage: for this visit only */ }
}
