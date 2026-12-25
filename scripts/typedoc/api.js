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
