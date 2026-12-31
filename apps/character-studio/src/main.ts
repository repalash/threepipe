import '@fontsource-variable/inter-tight/index.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import './styles.css'
import {type Actor, CAST} from './cast'
import {arrive, messageOf} from './cloud'
import type {Character, Desk} from './person'
import {Session} from './session'
import {readDraft} from './store'
import {makeStudio, type Studio} from './studio'
import {header} from './ui/header'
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
    /** Saves a version */
    save(): void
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
    const fresh = (): Character => ({format: 'threepipe-character', version: 1, revision: 1, name: cast[0].name, recipe: structuredClone(cast[0].recipe)})
    const session = new Session(readDraft() ?? {character: fresh()}, toast), {desk} = session, loading = $('loading')
    const studio = await makeStudio($('view') as HTMLCanvasElement, desk, (share, what) => {
        loading.querySelector('i')!.style.setProperty('--there', String(share))
        loading.querySelector('b')!.textContent = what
    })
    const app: App = {desk, studio, cast, toast, go: to => { location.hash = to === 'home' ? '' : to }, save: () => { session.save(studio).catch(e => toast(messageOf(e))) }}
    const top = header({session, studio, stages: STAGES, fresh, toast})
    $('top').append(...top.elements)

    let now: Screen | undefined, name: ScreenName = 'home'
    const refresh = () => {
        top.refresh(name)
        now?.refresh?.()
    }
    const show = () => {
        const to = location.hash.slice(1)
        now?.leave?.()
        document.querySelector('.trio')?.remove()
        name = to in SCREENS ? to as ScreenName : 'home'
        document.body.dataset.screen = name
        now = SCREENS[name](app)
        $('screen').replaceChildren(now.element)
        refresh()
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
    loading.classList.add('gone')
    document.body.classList.add('ready')
    arrive().then(top.who).catch(e => console.warn('Character Studio: not signed in', e))
    ;(window as any).characterStudio = app
}
start().catch(e => {
    console.error(e)
    $('loading').querySelector('b')!.textContent = 'The studio did not start: ' + e.message
})
