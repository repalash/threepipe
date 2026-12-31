import {h} from './controls'

/** Asks something in the design of the studio. The browser's own confirm() does not work in a preview */
export async function ask(question: string, yes: string, no = 'Cancel'): Promise<boolean> {
    return new Promise(done => {
        const dialog = h('dialog.sheet.ask', {'aria-label': question}, h('p', {}, question), h('.row', {}, h('button.quiet', {type: 'button', onclick: () => dialog.close('')}, no), h('button.primary', {type: 'button', onclick: () => dialog.close('yes')}, yes)))
        dialog.addEventListener('close', () => {
            dialog.remove()
            done(dialog.returnValue === 'yes')
        })
        document.body.append(dialog)
        dialog.showModal()
    })
}
