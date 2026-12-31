import {auth, messageOf, openFeedback, providers, signIn, signOut} from '../cloud'
import {type Character, readCharacter} from '../person'
import type {Session} from '../session'
import type {Studio} from '../studio'
import {charactersDialog} from './characters'
import {h, icon} from './controls'

interface Item {label: string, small?: string, run(): unknown}

/** A button with a menu under it, which is filled each time it opens */
function menu(button: HTMLButtonElement, items: () => Item[] | Promise<Item[]>, failed: (e: unknown) => void) {
    const list = h('.menu', {hidden: true, role: 'menu'})
    button.setAttribute('aria-haspopup', 'menu')
    button.onclick = async() => {
        if (!list.hidden) return close()
        list.replaceChildren(...(await items()).map(i => h('button', {type: 'button', role: 'menuitem', onclick: async() => {
            close()
            try {
                await i.run()
            } catch (e) { failed(e) }
        }}, i.label, i.small && h('small', {}, i.small))))
        list.hidden = false
        button.setAttribute('aria-expanded', 'true')
    }
    const close = () => {
        list.hidden = true
        button.setAttribute('aria-expanded', 'false')
    }
    document.addEventListener('pointerdown', e => { if (!list.contains(e.target as Node) && !button.contains(e.target as Node)) close() })
    document.addEventListener('keydown', e => { if (e.key === 'Escape') close() })
    return h('.with-menu', {}, button, list)
}

/** The bar at the top: the name, the stages, undo, the account and export */
export function header(o: {session: Session, studio: Studio, stages: readonly string[], fresh(): Character, toast(text: string): void}) {
    const {session, studio, toast} = o, {desk} = session, failed = (e: unknown) => toast(messageOf(e))
    const tabs = o.stages.map(s => h('a', {href: '#' + s}, s[0].toUpperCase() + s.slice(1)))
    const small = (name: 'undo' | 'redo', label: string) => h('button.round', {type: 'button', title: label, 'aria-label': label, onclick: () => desk[name]()}, icon(name) as any), undo = small('undo', 'Undo'), redo = small('redo', 'Redo')

    const give = (blob: Blob | null | undefined, end: string) => {
        if (!blob) throw new Error('That did not work. Please try again')
        const file = (desk.character.name.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase() || 'character') + end, a = h('a', {href: URL.createObjectURL(blob), download: file})
        a.click()
        setTimeout(() => URL.revokeObjectURL(a.href), 1000)
        toast(file)
    }
    const share = menu(h('button.export', {type: 'button', 'aria-label': 'Export'}, h('span', {}, 'Export'), icon('out') as any), () => [
        {label: 'Picture', small: 'PNG', run: async() => give(await studio.picture('image/png'), '.png')},
        {label: '3D character', small: 'GLB', run: async() => {
            toast('Making the GLB')
            give(await studio.glb() as Blob | undefined, '.glb')
        }},
        {label: 'Character file', small: 'JSON', run: () => give(new Blob([JSON.stringify(desk.character, null, 2)], {type: 'application/json'}), '.character.json')},
        {label: 'Open a character file', small: 'JSON', run: () => {
            const pick = h('input', {type: 'file', accept: '.json'})
            pick.onchange = async() => {
                try {
                    await session.open(readCharacter(JSON.parse(await pick.files![0].text())))
                } catch (e) { failed(e) }
            }
            pick.click()
        }},
    ], failed)

    const button = h('button.account', {type: 'button'}), who = () => {
        button.textContent = auth.signedIn ? (auth.email ?? '?')[0].toUpperCase() : 'Sign in'
        button.classList.toggle('in', auth.signedIn)
        button.title = auth.signedIn ? auth.email ?? '' : 'Keep your characters in your threepipe drive'
    }
    const account = menu(button, async() => auth.signedIn ? [
        {label: 'My characters', small: 'Drive', run: () => charactersDialog({fresh: o.fresh, now: () => session.saved, open: async(c, at) => session.open(c, at), deleted: i => session.deleted(i)})},
        {label: 'Sign out', small: auth.email, run: async() => {
            await signOut()
            who()
        }},
    ] : (await providers()).map(p => ({label: `Sign in with ${p === 'google' ? 'Google' : 'GitHub'}`, run: async() => {
        if (await signIn(p) === 'signed-in') toast(`Signed in as ${auth.email}`)
        who()
    }})), failed)
    auth.onChange = who
    who()

    return {
        elements: [
            h('.brand-row', {}, h('a.brand', {href: '#', title: 'All of this character'}, h('i.mark', {}, h('i'), h('i'), h('i')), h('span', {}, 'threepipe'), h('em', {}, '/'), h('span', {}, 'Character Studio')),
                h('button.beta', {type: 'button', title: 'This is a beta. Send feedback', onclick: () => { openFeedback(() => desk.character).catch(failed) }}, 'Beta')),
            h('nav', {'aria-label': 'Stages'}, ...tabs), h('.tools', {}, undo, redo, account, share),
        ],
        who,
        refresh(stage: string) {
            undo.disabled = !desk.canUndo
            redo.disabled = !desk.canRedo
            tabs.forEach((t, i) => o.stages[i] === stage ? t.setAttribute('aria-current', 'page') : t.removeAttribute('aria-current'))
        },
    }
}
