import {$} from './page.js'

/**
 * The search over everything (/ or Ctrl K). `entries(add)` calls `add(type, name, go, image, words)` for each thing there is to
 * find: `go` is what choosing it does, `words` are more to find it by. Returns what opens it.
 */
export function finder(entries) {
    const dialog = $('finderDialog'),
        input = $('query'),
        results = $('results')
    let at = 0
    function refresh() {
        const query = input.value.trim().toLowerCase().split(/\s+/)
        at = 0
        results.replaceChildren()
        entries((type, name, go, image = '', words = '') => {
            const key = (type + ' ' + name + ' ' + words).toLowerCase()
            if (query.every(word => key.includes(word))) results.append(row(type, name, go, image))
        })
        if (!results.childElementCount) results.textContent = 'No matches. Try a subject, light or surface.'
        results.scrollTop = 0
        results.firstElementChild?.classList.add('on')
    }
    function row(type, name, go, image) {
        const b = document.createElement('button'),
            label = document.createElement('small')
        b.type = 'button'
        if (image) b.append(Object.assign(new Image(), {src: image, alt: ''}))
        label.textContent = type
        b.append(name, label)
        b.onclick = () => {
            dialog.close()
            go()
        }
        return b
    }
    $('dismissSearch').onclick = () => dialog.close()
    dialog.onclick = e => {
        if (e.target === dialog) dialog.close()
    }
    input.oninput = refresh
    input.onkeydown = e => {
        const rows = results.children
        if (!rows.length || !['Enter', 'ArrowDown', 'ArrowUp'].includes(e.key)) return
        e.preventDefault()
        if (e.key === 'Enter') return rows[at].click()
        rows[at].classList.remove('on')
        at = (at + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length
        rows[at].classList.add('on')
        rows[at].scrollIntoView({block: 'nearest'})
    }
    return () => {
        input.value = ''
        refresh()
        dialog.showModal()
        input.focus()
    }
}
