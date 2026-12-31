import '@fontsource-variable/inter-tight/index.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import './styles.css'
import {type Actor, CAST} from './cast'
import {arrive, auth, ChangedElsewhere, messageOf, openFeedback, providers, saveCharacter, type SavedAs, signIn, signOut} from './cloud'
import {type Character, Desk, readCharacter} from './person'
import {readDraft, writeDraft} from './store'
import {makeStudio, type Studio} from './studio'
import {charactersDialog} from './ui/characters'
import {h, icon} from './ui/controls'
import {castScreen} from './screens/cast'
import {directScreen} from './screens/direct'
import {homeScreen} from './screens/home'
import {sculptScreen} from './screens/sculpt'
import {styleScreen} from './screens/style'

const $ = (id: string) => document.getElementById(id)!

/** What the screens work with */
export interface App {
    desk: Desk
    studio: Studio
    cast: Actor[]
    go(to: ScreenName): void
    toast(text: string): void
    save(): void
    /** Pictures of the stages, made when one leaves them */
    pictures: Partial<Record<ScreenName, string>>
}
export interface Screen {element: HTMLElement, refresh?(): void, leave?(): void}
export const SCREENS = {home: homeScreen, cast: castScreen, sculpt: sculptScreen, style: styleScreen, direct: directScreen} satisfies Record<string, (app: App) => Screen>
export type ScreenName = keyof typeof SCREENS
export const STAGES = ['cast', 'sculpt', 'style', 'direct'] as const

let hide: ReturnType<typeof setTimeout>
const toast = (text: string) => {
    const t = $('toast')
    t.textContent = text
    t.hidden = false
    clearTimeout(hide)
    hide = setTimeout(() => { t.hidden = true }, 3200)
}

async function start() {
    // a cast of one's own while this is being built: VITE_CAST is the URL of a list like CAST
    const own: Actor[] = import.meta.env.VITE_CAST ? await fetch(import.meta.env.VITE_CAST).then(async r => r.json()).catch(() => []) : [], cast = [...own, ...CAST]
    const fresh = (): Character => ({format: 'threepipe-character', version: 1, revision: 1, name: cast[0].name, recipe: structuredClone(cast[0].recipe)}), draft = readDraft()
    const desk = new Desk(draft?.character ?? fresh())
    /** Where it is in the drive */
    let saved: SavedAs | undefined = draft?.saved
    const loading = $('loading'), bar = loading.querySelector('i')!, text = loading.querySelector('b')!
    const studio = await makeStudio($('view') as HTMLCanvasElement, desk, (share, what) => {
        bar.style.setProperty('--there', String(share))
        text.textContent = what
    })

    let now: Screen | undefined, name: ScreenName = 'home'
    const app: App = {
        desk, studio, cast, toast, pictures: {},
        go: to => { location.hash = to === 'home' ? '' : to },
        save: () => { save().catch(e => toast(messageOf(e))) },
    }
    // what is on the desk is never lost, saved as a version or not
    const keep = () => writeDraft({character: desk.character, saved})
    desk.onChange(quick => { if (!quick) keep() })
    let saving: Promise<void> = Promise.resolve()
    const save = async() => saving = saving.catch(() => { /* it was told */ }).then(async() => {
        const c = desk.save(), version = `Version ${String(c.revision).padStart(2, '0')}`
        if (!auth.signedIn) return toast(keep() ? `Saved on this device. ${version}` : 'Sign in to keep your characters. This preview forgets them')
        toast('Saving')
        try {
            const still = await studio.still(4, 2), size = 480, k = document.createElement('canvas'), side = Math.min(still.width, still.height)
            k.width = k.height = size
            k.getContext('2d')!.drawImage(still, Math.min(still.width - side, Math.max(0, still.width * (innerWidth > 760 ? 0.66 : 0.5) - side / 2)), (still.height - side) / 2, side, side, 0, 0, size, size)
            still.close()
            saved = await saveCharacter(c, await new Promise<Blob | null>(done => k.toBlob(done, 'image/jpeg', 0.85)), saved)
            keep()
            toast(`Saved to your drive. ${version}`)
        } catch (e) {
            if (!(e instanceof ChangedElsewhere)) throw e
            // never over what someone else saved: this one becomes a character of its own
            saved = await saveCharacter({...c, name: c.name + ' (copy)'}, null, undefined)
            desk.rename(c.name + ' (copy)')
            toast(e.message + ' Yours was saved as a copy')
        }
    })

    const tabs = STAGES.map(s => h('a', {href: '#' + s}, s[0].toUpperCase() + s.slice(1)))
    const undo = h('button.round', {type: 'button', title: 'Undo', 'aria-label': 'Undo', onclick: () => desk.undo()}, icon('undo') as any), redo = h('button.round', {type: 'button', title: 'Redo', 'aria-label': 'Redo', onclick: () => desk.redo()}, icon('redo') as any)
    const give = (blob: Blob | null | undefined, file: string) => {
        if (!blob) return toast('That did not work. Please try again')
        const a = h('a', {href: URL.createObjectURL(blob), download: file})
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 1000)
        toast(file)
    }
    const file = (end: string) => desk.character.name.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase() + end
    const menu = h('.menu', {hidden: true, role: 'menu'},
        ...([['Picture', 'PNG', async() => give(await studio.picture('image/png'), file('.png'))], ['3D character', 'GLB', async() => {
            toast('Making the GLB')
            give(await studio.glb() as any, file('.glb'))
        }], ['Character file', 'JSON', async() => give(new Blob([JSON.stringify(desk.character, null, 2)], {type: 'application/json'}), file('.character.json'))]] as const).map(([label, kind, run]) => h('button', {type: 'button', role: 'menuitem', onclick: () => {
            menu.hidden = true
            run().catch(e => toast(e.message))
        }}, label, h('small', {}, kind))),
        h('button', {type: 'button', role: 'menuitem', onclick: () => {
            menu.hidden = true
            const pick = h('input', {type: 'file', accept: '.json'})
            pick.onchange = async() => {
                try {
                    saved = undefined
                    desk.open(readCharacter(JSON.parse(await pick.files![0].text())))
                } catch (e) { toast((e as Error).message) }
            }
            pick.click()
        }}, 'Open a character file', h('small', {}, 'JSON')))
    const share = h('button.export', {type: 'button', 'aria-haspopup': 'menu', onclick: (e: Event) => {
        e.stopPropagation()
        menu.hidden = !menu.hidden
    }}, 'Export', icon('out') as any)
    // the account: signing in, one's characters, signing out
    const person = h('.menu', {hidden: true, role: 'menu'}), account = h('button.account', {type: 'button', 'aria-haspopup': 'menu', onclick: async(e: Event) => {
            e.stopPropagation()
            menu.hidden = true
            const item = (label: string, run: () => unknown, small = '') => h('button', {type: 'button', role: 'menuitem', onclick: () => {
                person.hidden = true
                run()
            }}, label, small && h('small', {}, small))
            person.replaceChildren(...auth.signedIn ? [item('My characters', () => charactersDialog({fresh, now: () => saved, open: (c, at) => {
                saved = at
                desk.open(c)
            }}), 'Drive'), item('Sign out', async() => {
                await signOut()
                who()
            }, auth.email)] : (await providers()).map(p => item(`Sign in with ${p === 'google' ? 'Google' : 'GitHub'}`, async() => {
                if (await signIn(p) === 'signed-in') toast(`Signed in as ${auth.email}`)
                who()
            })))
            person.hidden = !person.hidden
        }}), who = () => {
            account.textContent = auth.signedIn ? (auth.email ?? '?')[0].toUpperCase() : 'Sign in'
            account.classList.toggle('in', auth.signedIn)
            account.title = auth.signedIn ? auth.email ?? '' : 'Keep your characters in your threepipe drive'
        }
    auth.onChange = who
    who()
    document.addEventListener('click', e => {
        if (!menu.contains(e.target as Node)) menu.hidden = true
        if (!person.contains(e.target as Node)) person.hidden = true
    })
    $('top').append(h('.brand-row', {}, h('a.brand', {href: '#', title: 'All of this character'}, h('i.mark', {}, h('i'), h('i'), h('i')), h('span', {}, 'threepipe'), h('em', {}, '/'), h('span', {}, 'Character Studio')), h('button.beta', {type: 'button', title: 'This is a beta. Send feedback', onclick: () => { openFeedback(() => desk.character).catch(e => toast(messageOf(e))) }}, 'Beta')), h('nav', {'aria-label': 'Stages'}, ...tabs), h('.tools', {}, undo, redo, account, share, menu, person))

    const show = () => {
        const to = location.hash.slice(1) as ScreenName
        now?.leave?.()
        name = to in SCREENS ? to : 'home'
        document.querySelector('.trio')?.remove()
        document.body.dataset.screen = name
        tabs.forEach((t, i) => STAGES[i] === name ? t.setAttribute('aria-current', 'page') : t.removeAttribute('aria-current'))
        now = SCREENS[name](app)
        $('screen').replaceChildren(now.element)
    }
    const refresh = () => {
        undo.disabled = !desk.canUndo
        redo.disabled = !desk.canRedo
        now?.refresh?.()
    }
    desk.onChange(refresh)
    window.addEventListener('hashchange', show)
    window.addEventListener('keydown', e => {
        if ((e.target as HTMLElement).closest('input, textarea') || !(e.ctrlKey || e.metaKey)) return
        const k = e.key.toLowerCase()
        if (k === 'z') e.shiftKey ? desk.redo() : desk.undo()
        else if (k === 'y') desk.redo()
        else if (k === 's') app.save()
        else return
        e.preventDefault()
    })
    show()
    refresh()
    loading.classList.add('gone')
    arrive().then(who).catch(e => console.warn('Character Studio: not signed in', e))
    document.body.classList.add('ready')
    ;(window as any).characterStudio = app
}
start().catch(e => {
    console.error(e)
    $('loading').querySelector('b')!.textContent = 'The studio did not start: ' + e.message
})
