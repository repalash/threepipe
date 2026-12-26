// TypeDoc handles Ctrl+K and /. Route Command+K to the same search dialog.
document.addEventListener('keydown', (event) => {
    if (event.metaKey && !event.altKey && !event.shiftKey && event.key === 'k') {
        event.preventDefault()
        if (!document.querySelector('#tsd-search[open]')) document.querySelector('#tsd-search-trigger')?.click()
    }
})

// Highlight a deep-linked member in the existing outline, including overload anchors.
function markMember(target, reveal = false) {
    const outline = document.querySelector('.tsd-page-navigation')
    if (!outline) return
    outline.querySelector('[aria-current]')?.removeAttribute('aria-current')
    const heading = target?.closest('.tsd-member')?.querySelector(':scope > h3[id]') || target
    if (!heading) return
    const owner = document.querySelector('.tsd-breadcrumb [aria-current="page"]')
    if (reveal && owner && heading.matches('.tsd-member > h3')) heading.dataset.owner = owner.textContent
    const link = outline.querySelector(`a[href="#${CSS.escape(heading.id)}"]`)
    if (!link) return
    link.setAttribute('aria-current', 'location')
    // Only scroll the outline on explicit navigation. Leave it alone when
    // someone is reading, filtering, or scrolling the article.
    const menu = outline.closest('.page-menu')
    if (reveal && menu && menu.scrollHeight > menu.clientHeight && link.offsetHeight) {
        const delta = link.getBoundingClientRect().top - menu.getBoundingClientRect().top
        if (delta < 0 || delta + link.offsetHeight > menu.clientHeight) menu.scrollTop += delta - menu.clientHeight / 2
    }
}

function showAnchor() {
    markMember(document.getElementById(location.hash.slice(1)), true)
}
window.addEventListener('hashchange', showAnchor)
showAnchor()

// Track the member crossing the reading line without polling the layout of
// every method on large classes or adding entries to browser history.
if (window.IntersectionObserver) {
    let observer
    const members = document.querySelectorAll('.tsd-member')
    const trackMembers = () => {
        observer?.disconnect()
        const line = Math.min(120, Math.floor(innerHeight / 3))
        observer = new IntersectionObserver(entries => {
            for (const entry of entries) {
                if (entry.isIntersecting) markMember(entry.target)
            }
        }, {rootMargin: '-' + line + 'px 0px -' + (innerHeight - line - 1) + 'px 0px'})
        for (const member of members) observer.observe(member)
    }
    if (members.length) {
        trackMembers()
        // The reading line depends on the window height only. Rebuild once a resize settles, and only when it moved.
        let height = innerHeight, settle
        window.addEventListener('resize', () => {
            clearTimeout(settle)
            settle = setTimeout(() => {
                if (innerHeight === height) return
                height = innerHeight
                trackMembers()
            }, 150)
        })
    }
}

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
