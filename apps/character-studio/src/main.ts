import '@fontsource-variable/inter-tight/index.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import './styles.css'
import {type Actor, CAST} from './cast'
import {type Character, Desk, readCharacter} from './person'
import {makeStudio, type Studio} from './studio'
import {h, icon} from './ui/controls'
import {castScreen} from './screens/cast'
import {directScreen} from './screens/direct'
import {homeScreen} from './screens/home'
import {sculptScreen} from './screens/sculpt'
import {styleScreen} from './screens/style'

const STORE = 'threepipe-character-studio', $ = (id: string) => document.getElementById(id)!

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

function stored(): Character | undefined {
    try {
        const text = localStorage.getItem(STORE)
        return text ? readCharacter(JSON.parse(text)) : undefined
    } catch (e) {
        console.warn('Character Studio: the saved character could not be read', e)
        return undefined
    }
}

async function start() {
    // a cast of one's own while this is being built: VITE_CAST is the URL of a list like CAST
    const own: Actor[] = import.meta.env.VITE_CAST ? await fetch(import.meta.env.VITE_CAST).then(async r => r.json()).catch(() => []) : [], cast = [...own, ...CAST]
    const desk = new Desk(stored() ?? {format: 'threepipe-character', version: 1, revision: 1, name: cast[0].name, recipe: structuredClone(cast[0].recipe)})
    const loading = $('loading'), bar = loading.querySelector('i')!, text = loading.querySelector('b')!
    const studio = await makeStudio($('view') as HTMLCanvasElement, desk, (share, what) => {
        bar.style.setProperty('--there', String(share))
        text.textContent = what
    })

    let now: Screen | undefined, name: ScreenName = 'home'
    const app: App = {
        desk, studio, cast, toast, pictures: {},
        go: to => { location.hash = to === 'home' ? '' : to },
        save: () => {
            const c = desk.save()
            localStorage.setItem(STORE, JSON.stringify(c))
            toast(`Saved. Version ${String(c.revision).padStart(2, '0')}`)
        },
    }
    // what is on the desk is never lost, saved as a version or not
    desk.onChange(quick => { if (!quick) localStorage.setItem(STORE, JSON.stringify(desk.character)) })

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
                    desk.open(readCharacter(JSON.parse(await pick.files![0].text())))
                } catch (e) { toast((e as Error).message) }
            }
            pick.click()
        }}, 'Open a character file', h('small', {}, 'JSON')))
    const share = h('button.export', {type: 'button', 'aria-haspopup': 'menu', onclick: (e: Event) => {
        e.stopPropagation()
        menu.hidden = !menu.hidden
    }}, 'Export', icon('out') as any)
    document.addEventListener('click', e => { if (!menu.contains(e.target as Node)) menu.hidden = true })
    $('top').append(h('a.brand', {href: '#', title: 'All of this character'}, h('i.mark', {}, h('i'), h('i'), h('i')), h('span', {}, 'threepipe'), h('em', {}, '/'), h('span', {}, 'Character Studio'), h('small', {}, 'Beta')), h('nav', {'aria-label': 'Stages'}, ...tabs), h('.tools', {}, undo, redo, share, menu))

    const show = () => {
        const to = location.hash.slice(1) as ScreenName
        now?.leave?.()
        name = to in SCREENS ? to : 'home'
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
    document.body.classList.add('ready')
    ;(window as any).characterStudio = app
}
start().catch(e => {
    console.error(e)
    $('loading').querySelector('b')!.textContent = 'The studio did not start: ' + e.message
})
