import {auth, coverOf, listCharacters, messageOf, openCharacter, removeCharacter, type SavedAs} from '../cloud'
import type {Character} from '../person'
import {h} from './controls'

/** The characters in the drive of the person, to open one. `open` gets a new one too, without where it is saved */
export function charactersDialog(o: {fresh(): Character, open(c: Character, saved?: SavedAs): void, now(): SavedAs | undefined}) {
    const list = h('.character-list'), note = h('p.hint'), dialog = h('dialog.sheet', {'aria-label': 'My characters'}, h('header', {}, h('h2', {}, 'My characters'), h('button.round', {type: 'button', 'aria-label': 'Close', onclick: () => dialog.close()}, '×')), list, note)
    const fail = (e: unknown) => { note.textContent = messageOf(e) }
    const fill = async() => {
        note.textContent = 'Loading'
        list.replaceChildren(h('button.character.new', {type: 'button', onclick: () => {
            o.open(o.fresh())
            dialog.close()
        }}, h('b', {}, '+'), h('span', {}, 'New character')))
        try {
            const items = await listCharacters()
            note.textContent = items.length ? '' : 'Characters that you save are in your threepipe drive, and here.'
            for (const it of items) {
                const card = h('button.character', {type: 'button', 'aria-current': it.id === o.now()?.item ? 'true' : undefined, onclick: async() => {
                        note.textContent = 'Opening ' + it.name
                        try {
                            const {character, saved} = await openCharacter(it.id)
                            o.open(character, saved)
                            dialog.close()
                        } catch (e) { fail(e) }
                    }}, h('span', {}, it.name)), remove = h('button.remove', {type: 'button', title: `Delete ${it.name}`, 'aria-label': `Delete ${it.name}`, onclick: async() => {
                        if (!confirm(`Delete ${it.name} from your drive? This cannot be undone.`)) return
                        try {
                            await removeCharacter(it.id)
                            box.remove()
                        } catch (e) { fail(e) }
                    }}, '×'), box = h('.character-box', {}, card, remove)
                list.append(box)
                coverOf(it.id).then(url => { card.style.backgroundImage = `url("${url}")` }).catch(() => { /* saved without a picture */ })
            }
        } catch (e) { fail(e) }
    }
    dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close() })
    dialog.addEventListener('close', () => dialog.remove())
    document.body.append(dialog)
    dialog.showModal()
    if (auth.signedIn) fill()
    return dialog
}
