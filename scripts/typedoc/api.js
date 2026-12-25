// TypeDoc handles Ctrl+K and /. Route Command+K to the same search dialog.
document.addEventListener('keydown', (event) => {
    if (event.metaKey && !event.altKey && !event.shiftKey && event.key === 'k') {
        event.preventDefault()
        if (!document.querySelector('#tsd-search[open]')) document.querySelector('#tsd-search-trigger')?.click()
    }
})

// Highlight a deep-linked member in the existing outline, including overload anchors.
function markMember() {
    const outline = document.querySelector('.tsd-page-navigation')
    if (!outline) return
    outline.querySelector('[aria-current]')?.removeAttribute('aria-current')
    const target = document.getElementById(location.hash.slice(1))
    const heading = target?.closest('.tsd-member')?.querySelector(':scope > h3[id]') || target
    if (!heading) return
    const owner = document.querySelector('.tsd-breadcrumb [aria-current="page"]')
    if (owner && heading.matches('.tsd-member > h3')) heading.dataset.owner = owner.textContent
    const link = outline.querySelector(`a[href="#${CSS.escape(heading.id)}"]`)
    link?.setAttribute('aria-current', 'location')
}

window.addEventListener('hashchange', markMember)
markMember()

// Search the current class without leaving the member being read.
function memberSearch(outline) {
    const groups = [...outline.querySelectorAll('.tsd-page-navigation-section')].map(section => ({
        section,
        links: [...section.querySelectorAll('a')].map(link => ({link, name: link.textContent.toLowerCase()})),
    }))
    if (groups.reduce((count, group) => count + group.links.length, 0) < 12) return
    const input = document.createElement('input')
    input.type = 'search'
    input.className = 'member-filter'
    input.placeholder = 'Filter members'
    input.setAttribute('aria-label', 'Filter members on this page')
    const empty = document.createElement('small')
    empty.textContent = 'No matching members'
    empty.hidden = true
    outline.querySelector('.tsd-accordion-details').prepend(input, empty)
    let first
    input.oninput = () => {
        const query = input.value.trim().toLowerCase()
        first = undefined
        for (const group of groups) {
            const {links, section} = group
            let found = false
            for (const {link, name} of links) {
                link.hidden = !name.includes(query)
                if (link.hidden) continue
                found = true
                if (!first || name === query) first = link
            }
            section.hidden = !found
            if (query) {
                group.open ??= section.open
                section.open = found
            } else if (group.open !== undefined) {
                section.open = group.open
                delete group.open
            }
        }
        empty.hidden = !!first
    }
    input.onkeydown = event => {
        if (event.key === 'Enter' && first) first.click()
        if (event.key === 'Escape') {
            event.preventDefault()
            input.value = ''
            input.oninput()
        }
    }
}
const navigation = document.querySelector('.tsd-page-navigation')
if (navigation) memberSearch(navigation)
