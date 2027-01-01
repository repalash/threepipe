import {forgetLink} from '../page.js'
import {type CatalogKind, catalogPreset, hasPresets} from '../catalog'
import {cleanName} from '../setup.js'
import {AccountDialog} from './account-dialog'
import {browseCatalog, useCard} from './catalog-dialog'
import './cloud.css'
import {askName, el, icon, iconButton, openDialog, spacer} from './dom'
import type {Draft} from './draft'
import {messageOf, StudioDrive} from './drive'
import {writePreset} from './project'
import {loadFeedback, openFeedback} from './feedback'
import {type Doc, Projects} from './projects'
import {follow, type Provider, signIn} from './session'
import type {Studio} from './studio'

/** Whether opened models and exports go to the account by themselves: the person's choice, on this device. */
const KEEP_ALL = 'photo-studio-autokeep'
const keepAll = {
    get() { try { return localStorage.getItem(KEEP_ALL) !== 'off' } catch { return true } },
    set(on: boolean) { try { localStorage.setItem(KEEP_ALL, on ? 'on' : 'off') } catch { /* no storage: for this visit only */ } },
}

/** Adds the account, projects and the catalog to the studio (app.js): its buttons, its dialogs, and saving. */
export function connect(studio: Studio) {
    const drive = new StudioDrive(), signedIn = () => drive.auth.signedIn
    const projects = new Projects(studio, drive, {changed() {
        paint()
        if (projects.doc && !projects.doc.pristine) forgetLink()
    }, conflict: conflictDialog, keepAll: keepAll.get})
    const dialog = new AccountDialog({studio, projects, drive, save, signIn: signInThen, signedOut, keepAll})
    drive.auth.onChange = accountChanged // in another tab
    let ready = false, resumed: Draft | null = null

    // ---- sign in ----

    async function signInThen(provider: Provider, then: NonNullable<Draft['then']>): Promise<string> {
        projects.look()
        const doc = projects.doc
        const result = await signIn(provider, async() => {
            const kept = !doc || await projects.keep(doc, then)
            return kept || !!doc?.pristine || confirm('This page cannot keep your project while you sign in. Continue without it?')
        })
        if (result === 'signed-in') {
            welcome(then)
            return ''
        }
        return result === 'denied' ? 'You were not signed in.' : ''
    }

    function accountChanged() {
        if (signedIn()) welcome()
        else signedOut()
    }

    /** Asks threepipe cloud who is signed in, when the studio opens and when the person comes back to it, once a minute at most. */
    let asked = -Infinity
    async function look() {
        if (document.hidden || performance.now() - asked < 60000) return
        asked = performance.now()
        if (await follow()) accountChanged()
    }

    function signedOut() {
        for (const i of mine.splice(0)) studio.removePreset(i)
        paint()
    }

    /** Signed in: the person's presets, and what they were about to do. */
    function welcome(then?: Draft['then']) {
        paint()
        loadPresets().catch(e => studio.toast('Your presets did not load. ' + messageOf(e)))
        if (!then) return
        if (then === 'projects') return dialog.show()
        dialog.close()
        if (then === 'save') save()
        else savePreset()
    }

    // ---- save ----

    /** Save, asked by the person. Signed out, it is what happens after they sign in. */
    function save() {
        projects.look()
        const doc = projects.doc
        if (!doc) studio.toast('Wait for the model to load.')
        else if (!signedIn()) dialog.show('projects', 'save')
        else if (doc.conflict) conflictDialog(doc)
        else void projects.save(doc, {told: true})
    }

    function conflictDialog(doc: Doc) {
        if (document.querySelector('.cloudConflict')) return
        const choice = (text: string, act: () => Promise<unknown>, className = '') => el('button', {type: 'button', className, onclick: () => {
            box.close()
            act().catch(e => studio.toast(messageOf(e)))
        }}, text)
        const box = openDialog('cloudSmall cloudConflict',
            el('h2', {}, 'This project changed elsewhere'),
            el('p', {}, `“${doc.name}” was saved in another tab or on another device after you opened it here. Nothing was overwritten.`),
            el('div', {className: 'cloudRow'}, choice('Open the other version', () => projects.openSaved(doc.saved!.item)), spacer(),
                choice('Save mine as a copy', () => {
                    doc.name = cleanName(doc.name.slice(0, 54) + ' copy')
                    return projects.save(doc, {copy: true, told: true})
                }, 'primary')))
    }

    studio.onExport((blob, file) => {
        if (!signedIn() || !keepAll.get() || !/\.(png|jpe?g|mp4|webm|exr)$/i.test(file)) return
        drive.saveRender(file, blob).then(() => studio.toast('Saved to your renders'), e => studio.toast('Not in your renders: ' + messageOf(e)))
    })

    // ---- presets ----

    /** The person's presets in the studio's list. */
    const mine: number[] = []
    function addMine(item: string, lighting: any) {
        const i = studio.addPreset(lighting, {key: 'drive:' + item, from: 'mine', item})
        mine.push(i)
        return i
    }
    async function loadPresets() {
        const account = drive.auth.email, presets = await drive.presets()
        if (account !== drive.auth.email) return
        for (const i of mine.splice(0)) studio.removePreset(i)
        for (const {item, preset} of presets) addMine(item, preset.lighting)
    }

    function savePreset() {
        if (!signedIn()) return dialog.show('projects', 'preset')
        askName('Save lighting', cleanName(studio.lighting().title + ' edit'), async name => {
            const preset = writePreset(name, studio.lighting()), item = (await drive.savePreset(preset)).id
            studio.usePreset(addMine(item, preset.lighting))
            studio.toast('Saved to My presets')
        })
    }

    async function deletePreset(i: number) {
        const item = studio.rigInfo(i)?.item
        if (!item || !confirm('Delete this preset? Shots that use it keep their lights.')) return
        try {
            await drive.drive.remove(item)
            studio.removePreset(i)
        } catch (e) { studio.toast(messageOf(e)) }
    }

    // ---- the buttons ----

    const saveButton = (id: string) => Object.assign(iconButton('save', 'Save project', save), {id})
    const accountButton = (id: string) => el('button', {type: 'button', id, onclick: () => dialog.show()}, icon('user'), el('span'))
    // Save and Projects next to the project's name, the account at the end
    document.getElementById('project')!.after(saveButton('saveProject'), Object.assign(iconButton('folder', 'Projects', () => dialog.show('projects', 'projects', true)), {id: 'projects'}))
    document.querySelector('header .right')!.append(accountButton('account'))

    function paint() {
        const {text, state} = projects.status(), email = drive.auth.email ?? drive.auth.user ?? ''
        for (const b of document.querySelectorAll<HTMLElement>('#saveProject,#easySaveProject')) {
            b.dataset.state = state
            b.title = 'Save project (Ctrl or Command + S)' + (text ? ' · ' + text : '')
        }
        for (const b of document.querySelectorAll<HTMLElement>('#account,#easyAccount')) {
            b.classList.toggle('signedIn', signedIn())
            b.querySelector('span')!.textContent = signedIn() ? (email[0] ?? '?').toUpperCase() : 'Sign in'
            b.title = signedIn() ? email : 'Sign in to keep your work'
            b.setAttribute('aria-label', b.title)
        }
        dialog.showStatus()
    }

    // before the app's own keys: Save works in every view
    document.addEventListener('keydown', e => {
        if (!(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== 's') return
        e.preventDefault()
        if (!e.repeat && ready) save()
    }, true)

    // the Beta badge, in every layout
    document.addEventListener('click', e => {
        if (!(e.target as Element).closest('button.beta')) return
        openFeedback(() => ({model: studio.subject().id.startsWith('local-') ? 'own file' : studio.subject().id, lighting: studio.lighting().title, layout: document.body.className}), () => studio.picture(1024))
            .catch(err => studio.toast(messageOf(err)))
    })

    return {
        savePreset, deletePreset, hasPresets,
        browse: (kind: CatalogKind) => browseCatalog(studio, kind),
        /** A preset of the catalog by its key: a link from the catalog's page (`?preset=`). */
        async applyPreset(key: string) {
            try {
                const card = await catalogPreset(key)
                if (!card) throw new Error('This preset is not in the catalog.')
                await useCard(studio, card)
            } catch (e) { studio.toast(messageOf(e)) }
        },
        /** Quick edit's own buttons. */
        quickButtons(before: Element) {
            before.before(saveButton('easySaveProject'), accountButton('easyAccount'))
            paint()
        },
        /** Whether nobody changed anything since it opened: then it is kept nowhere. */
        untouched: () => projects.doc?.pristine ?? true,
        /** Keeps the project from now on, as if something had changed. */
        touch: () => projects.touch(),
        /** Keeps the project on this device now, before something takes the page away; done when it is written. */
        keep() {
            projects.look()
            const doc = projects.doc
            return doc && !doc.pristine && doc.now !== doc.kept ? projects.keep(doc) : projects.kept()
        },
        /** Opens the project of the last visit, or the one the person was on when they left to sign in. */
        async resume(draft: Draft): Promise<boolean> {
            resumed = draft
            try {
                return await projects.openDraft(draft)
            } catch (e) {
                console.error(e)
                studio.toast(messageOf(e))
                return false
            }
        },
        /** The studio is on screen. */
        start() {
            ready = true
            loadFeedback().catch(e => console.warn('studio: no feedback dialog', e))
            projects.start()
            paint()
            void look()
            document.addEventListener('visibilitychange', look)
            if (!signedIn()) return
            welcome(resumed?.then)
            if (resumed?.then && projects.doc && !projects.doc.pristine) void projects.keep(projects.doc) // without `then`: it is done once
        },
    }
}
