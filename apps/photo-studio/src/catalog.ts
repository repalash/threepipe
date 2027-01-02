import {CLOUD} from './endpoint'

// The sample asset catalog of threepipe cloud (website/guide/asset-catalog.md): models, environments and presets to use in
// the studio. A public API, no key.
const API = CLOUD + '/api/v1/catalog'

export type CatalogKind = 'model' | 'environment' | 'preset'
interface CatalogFile {resolution?: string | null, url: string, format: string, load_as?: string}
export interface CatalogCard {
    key: string
    kind: CatalogKind
    label: string
    url: string
    thumb_url: string | null
    license: string
    attribution: number | null
    size: number | null
    authors: {name: string, role: string}[] | null
    files_main: CatalogFile[]
}

async function get<T>(route: string): Promise<T> {
    const res = await fetch(API + route)
    if (!res.ok) throw new Error(res.status === 429 ? 'The catalog is busy. Try again in a minute.' : 'The catalog did not answer.')
    return res.json() as Promise<T>
}

const fileOf = (card: CatalogCard) => card.files_main?.[0]
/** The formats the studio opens: glTF models (its importer), and maps it can read as light. */
const usable: Record<CatalogKind, (card: CatalogCard) => boolean> = {
    model: c => ['glb', 'gltf'].includes(fileOf(c)?.load_as ?? fileOf(c)?.format ?? ''),
    environment: c => !!mapFile(c),
    preset: () => true,
}

/**
 * A page of assets a commercial photo may use (`commercial=1`), the ones the studio can open. A page may have fewer than
 * asked, or none, while `next` is set.
 */
export async function searchCatalog(kind: CatalogKind, q: string, cursor?: string | null): Promise<{items: CatalogCard[], next: string | null}> {
    const query = new URLSearchParams({kind, commercial: '1', limit: '48', order: q ? 'name' : '-created', ...q ? {q} : {}, ...cursor ? {cursor} : {}})
    // an empty search starts with what suits a product photo: the studio environments, and the scanned objects (a watch, a lantern, a radio),
    // the best looking first (`best` is the order of the catalog's page, by votes). The newest models are often buildings and trees
    if (kind === 'environment' && !q) query.set('tag', 'studio')
    if (kind === 'model' && !q) {
        query.set('source', 'poly-haven')
        query.set('order', 'best')
    }
    if (kind === 'preset') query.set('tag', 'photo-studio')
    const page = await get<{items: CatalogCard[], next: string | null}>('/assets?' + query)
    return {items: page.items.filter(usable[kind]), next: page.next}
}

/** The credit under the photo: who made it, and the licence. */
export function creditOf(card: CatalogCard): string {
    const names = (card.authors ?? []).filter(a => a.role !== 'tool').map(a => a.name)
    return [...new Set(names)].slice(0, 3).join(', ') + (card.license ? (names.length ? ' · ' : '') + card.license : '')
}

export const pageOf = (key: string) => `${CLOUD}/catalog?a=${encodeURIComponent(key)}`

/** Whether the catalog has lighting presets for the studio (a cloud older than the kind answers 400: none). */
let presets: Promise<boolean> | undefined
export const hasPresets = () => presets ??= get<{items: unknown[]}>('/assets?kind=preset&tag=photo-studio&limit=1').then(p => p.items.length > 0, () => false)

export async function catalogPreset(key: string): Promise<CatalogCard | undefined> {
    return (await get<{items: CatalogCard[]}>('/assets?key=' + encodeURIComponent(key))).items.find(c => c.kind === 'preset')
}

/** The map to light with: 1k is enough for reflections, and small enough for a phone. */
function mapFile(card: CatalogCard): CatalogFile | undefined {
    const maps = (card.files_main ?? []).filter(f => f.format === 'exr' || f.format === 'hdr')
    const width = (f: CatalogFile) => parseFloat(f.resolution ?? '2') || 2
    return maps.find(f => width(f) === 1) ?? maps.sort((a, b) => width(a) - width(b))[0]
}

export async function environmentFile(key: string): Promise<{url: string, ext: string}> {
    const {items} = await get<{items: CatalogCard[]}>('/assets?key=' + encodeURIComponent(key))
    const file = items[0] && mapFile(items[0])
    if (!file) throw new Error('This environment is not in the catalog any more.')
    return {url: file.url, ext: file.format}
}

export async function catalogModel(key: string): Promise<CatalogCard | undefined> {
    return (await get<{items: CatalogCard[]}>('/assets?key=' + encodeURIComponent(key))).items.find(usable.model)
}
