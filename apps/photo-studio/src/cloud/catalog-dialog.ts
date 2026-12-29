import {type CatalogCard, type CatalogKind, creditOf, pageOf, searchCatalog} from '../catalog'
import {CLOUD} from '../endpoint'
import {el, icon, iconButton, openDialog} from './dom'
import {messageOf} from './drive'
import {readPreset} from './project'
import type {Studio} from './studio'

/** Fewer tiles than this, and the next page is read too: a page can be all formats the studio does not open. */
const TILES_MIN = 12
const PAGES_MAX = 4
/** A new word reads the catalog's database; one searched before comes from its cache. So not for each letter. */
const TYPING_MS = 500

export const addCatalogModel = (studio: Studio, card: CatalogCard) => studio.addModel({
    title: card.label, catalog: card.key, url: card.url, cover: card.thumb_url ?? undefined, byline: creditOf(card), source: pageOf(card.key),
})

/** Puts an asset of the catalog in the photo. */
export async function useCard(studio: Studio, card: CatalogCard) {
    const key = 'catalog:' + card.key
    if (card.kind === 'model') studio.show(addCatalogModel(studio, card))
    else if (card.kind === 'environment') {
        studio.addRoom(key, card.label, card.thumb_url)
        await studio.setRoom(key)
    } else {
        const res = await fetch(card.url)
        if (!res.ok) throw new Error('This preset could not be loaded.')
        studio.usePreset(studio.addPreset(readPreset(await res.json()).lighting, {key, from: 'catalog'}))
    }
}

const TITLES: Record<CatalogKind, [title: string, placeholder: string]> = {
    model: ['Models', 'Search models: chair, helmet, plant…'],
    environment: ['Environments', 'Search environments: studio, sunset, forest…'],
    preset: ['Lighting presets', 'Search presets: watch, dark, sunlight…'],
}

/** The catalog, to pick a model, an environment or a lighting preset from. */
export function browseCatalog(studio: Studio, kind: CatalogKind) {
    const [title, placeholder] = TITLES[kind]
    const query = el('input', {type: 'search', placeholder}), grid = el('div', {className: 'cloudGrid'}), note = el('p', {className: 'cloudNote'})
    query.setAttribute('aria-label', placeholder)
    const more = el('button', {type: 'button', className: 'cloudMore', hidden: true, onclick: () => void load(true)}, 'Show more')
    const catalog = el('a', {href: `${CLOUD}/catalog?kind=${kind}`, target: '_blank', rel: 'noopener'}, 'threepipe catalog ↗')
    const box = openDialog('cloudCatalog',
        el('div', {className: 'cloudTop'}, el('h2', {}, title), query, iconButton('x', 'Close', () => box.close())),
        el('div', {className: 'cloudBody'}, note, grid, more),
        el('p', {className: 'cloudFoot'}, 'Licensed for commercial photos. Some ask for a credit, shown under the photo. From the ', catalog, '.'))

    let search = 0, next: string | null = null, timer = 0
    async function load(append: boolean) {
        const mine = ++search
        if (!append) {
            grid.replaceChildren()
            next = null
        }
        note.textContent = 'Searching…'
        more.hidden = true
        try {
            let found = 0, pages = 0
            do {
                const page = await searchCatalog(kind, query.value.trim(), next)
                if (mine !== search) return // another search began, or the dialog closed
                next = page.next
                grid.append(...page.items.map(tile))
                found += page.items.length
            } while (next && found < TILES_MIN && ++pages < PAGES_MAX)
            window.lucide.createIcons()
            note.textContent = grid.childElementCount ? '' : 'Nothing found. Try another word.'
            more.hidden = !next
        } catch (e) {
            if (mine === search) note.textContent = messageOf(e)
        }
    }
    const tile = (card: CatalogCard) => el('button', {
        type: 'button', title: [card.label, creditOf(card)].filter(Boolean).join(' · '),
        onclick: async() => {
            note.textContent = 'Loading ' + card.label + '…'
            box.inert = true
            try {
                await useCard(studio, card)
                box.close()
            } catch (e) { note.textContent = messageOf(e) } finally { box.inert = false }
        },
    }, card.thumb_url ? el('img', {src: card.thumb_url, alt: '', loading: 'lazy'}) : el('span', {className: 'cloudBlank'}, icon('image')),
    el('strong', {}, card.label), el('small', {}, creditOf(card)))

    query.oninput = () => {
        clearTimeout(timer)
        if (query.value.trim().length !== 1) timer = window.setTimeout(() => void load(false), TYPING_MS)
    }
    box.onclick = e => { if (e.target === box) box.close() }
    box.addEventListener('close', () => {
        search++
        clearTimeout(timer)
    })
    query.focus()
    void load(false)
}
