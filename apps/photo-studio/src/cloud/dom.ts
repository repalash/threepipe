// Small helpers for the account and catalog dialogs. Text goes in as text, never as HTML.
import {cleanName} from '../setup.js'
import {messageOf} from './drive'

type Child = Node | string | null | false | undefined
type Props<K extends keyof HTMLElementTagNameMap> = Partial<Omit<HTMLElementTagNameMap[K], 'type'>> & {type?: string}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props<K> = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
    const node = Object.assign(document.createElement(tag), props)
    node.append(...children.filter((c): c is Node | string => !!c))
    return node
}

/** A Lucide icon: call `window.lucide.createIcons()` once it is in the page. */
export function icon(name: string) {
    const i = document.createElement('i')
    i.dataset.lucide = name
    return i
}

export function iconButton(name: string, title: string, onclick: () => void, text = '') {
    const b = el('button', {type: 'button', title, onclick}, icon(name), text)
    b.setAttribute('aria-label', title)
    return b
}

export const spacer = () => el('span', {className: 'spacer'})

/** A dialog that removes itself when it closes. */
export function openDialog(className: string, ...children: Child[]) {
    const box = el('dialog', {className: 'cloudDialog ' + className}, ...children)
    box.addEventListener('close', () => box.remove())
    document.body.append(box)
    window.lucide.createIcons()
    box.showModal()
    return box
}

/** Asks for a name; stays open with the message when `done` fails. */
export function askName(title: string, value: string, done: (name: string) => Promise<void>) {
    const input = el('input', {type: 'text', value, maxLength: 60, required: true}), note = el('p', {className: 'cloudNote'})
    input.setAttribute('aria-label', 'Name')
    const save = el('button', {type: 'submit', className: 'primary'}, 'Save')
    const form = el('form', {}, el('h2', {}, title), input, note,
        el('div', {className: 'cloudRow'}, spacer(), el('button', {type: 'button', onclick: () => box.close()}, 'Cancel'), save))
    form.onsubmit = async e => {
        e.preventDefault()
        const name = cleanName(input.value, '')
        if (!name) { note.textContent = 'Type a name.'; return }
        save.disabled = true
        try {
            await done(name)
            box.close()
        } catch (err) { note.textContent = messageOf(err) } finally { save.disabled = false }
    }
    const box = openDialog('cloudSmall', form)
    input.select()
}

/** As the cloud counts its quota: 1 GB is 1024 MB. */
export const sizeText = (bytes: number) => bytes >= 2 ** 30 ? +(bytes / 2 ** 30).toFixed(1) + ' GB' : +Math.max(.1, bytes / 2 ** 20).toFixed(bytes < 1e7 ? 1 : 0) + ' MB'

/** A date of the drive (UTC, `2026-12-29 07:24:41`) or of this device (ms). */
export const dayText = (when: string | number) => new Date(typeof when === 'number' || /Z|[+-]\d\d:?\d\d$/.test(when) ? when : when.replace(' ', 'T') + 'Z')
    .toLocaleString(undefined, {day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit'})
