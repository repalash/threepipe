import {NAME, SOURCE} from './catalogRules.ts'

/**
 * How the catalog's assets are used, for its ranking: what the /catalog page reports, who asks for an asset link, and how a
 * day of both becomes the rows of threepipe_asset_daily and threepipe_asset_domains (teenybase.ts). Pure functions, no
 * Worker API (the unit tests import this module alone, test/catalogStats.test.mjs); the Worker's part: src/catalogEvents.ts.
 */

/**
 * What the page reports of an asset, and the column of threepipe_asset_daily it is counted in:
 *   seen      its card was in view for a second
 *   open      its panel was opened
 *   live      its live view, its page or the editor was opened by a press (not one that opens by itself)
 *   download  a file of it was downloaded
 *   copy      its link or its code was copied
 *   share     the link to its page was copied, or its share sheet opened
 *   arrive    the page was opened from a shared link of it (counted as `open` too)
 *   like      it was liked (not when a like is taken back)
 *   play      a game was played, a minute or more or a round to its end, with how long (`seconds`)
 *   quit      a game was left before that
 *   again, not_again   the answer to "play it again?" after a game
 */
export const EVENT_COLUMNS = {seen: 'seen', open: 'opened', live: 'live', download: 'downloads', copy: 'copies', share: 'shares', arrive: 'arrivals', like: 'likes', play: 'plays', quit: 'quits', again: 'again', not_again: 'not_again'} as const
export type EventType = keyof typeof EVENT_COLUMNS
/** Where on the page it was: the front page, a list, a search, a texture inside a model, a link of another asset, a shared link, the address bar, back or forward */
const EVENT_PLACES = ['home', 'list', 'search', 'part', 'linked', 'share', 'direct', 'history']
/** Events of one request: under Analytics Engine's 250 data points a request */
export const EVENTS_MAX = 100
export interface CatalogEvent {type: EventType, asset: string, place: string, /** the list it was in: what was seen together */ list: string, /** its place in it, from 0; -1: in none */ position: number, /** of a play */ seconds: number}
/** The most seconds of one play that count: a game left open says no more */
const PLAY_SECONDS_MAX = 3600

/** The events of a request's body: undefined when it isn't `{events: [...]}`. An event this version doesn't know is left out (a page open since an older or a newer deploy). */
export function parseEvents(body: unknown): CatalogEvent[] | undefined {
    const list = (body as {events?: unknown} | null)?.events
    if (!Array.isArray(list) || list.length > EVENTS_MAX) return undefined
    return list.flatMap((e: any) => {
        const [source, name, ...more] = String(e?.asset ?? '').split('/')
        if (typeof e?.type !== 'string' || !Object.hasOwn(EVENT_COLUMNS, e.type) || more.length || !SOURCE.test(source) || !NAME.test(name ?? '')) return []
        return [{type: e.type as EventType, asset: `${source}/${name}`, place: EVENT_PLACES.includes(e.place) ? e.place as string : '',
            list: /^[\w-]{1,16}$/.test(e.list) ? e.list as string : '', position: Number.isInteger(e.position) && e.position >= 0 && e.position < 1e6 ? e.position as number : -1,
            seconds: e.type === 'play' && e.seconds > 0 ? Math.min(PLAY_SECONDS_MAX, Math.round(Number(e.seconds))) || 0 : 0}]
    })
}

/** What kind of program sent a request, from its User-Agent: `browser`, `bot` (a crawler or a link preview; CUBOT is a phone) or `script` (an app, a tool, an agent) */
export function callerOf(userAgent: string | undefined): 'browser' | 'bot' | 'script' {
    const ua = userAgent ?? ''
    if (/(?<!cu)bot\b|crawl|spider|slurp|preview|facebookexternalhit|embedly|headlesschrome|lighthouse/i.test(ua)) return 'bot'
    return /^Mozilla\/5\.0 /.test(ua) ? 'browser' : 'script'
}

/** Whether the browser asks not to be counted (Global Privacy Control): then nothing of the request is recorded */
export const optedOut = (headers: {get(name: string): string | null}) => headers.get('sec-gpc')?.trim() === '1'

/**
 * The site an asset link is used on: the host of `Origin` (every cross-origin fetch has it), else of `Referer` (an image, a
 * frame), lower case. Never the page's path. Empty when there is none (an app, a script, a page that hides it).
 */
export function linkSite(headers: {get(name: string): string | null}): string {
    for (const name of ['origin', 'referer']) {
        try {
            const url = new URL(headers.get(name) ?? '')
            if (url.protocol === 'http:' || url.protocol === 'https:') return url.hostname.toLowerCase().slice(0, 253)
        } catch { /* none, or `null` (a sandboxed page): the next one */ }
    }
    return ''
}

/** Whether a site is ours or a developer's machine: its use of an asset says nothing of the asset */
export const ownSite = (site: string) => /(^|\.)threepipe\.org$/.test(site) || /(^|\.)(localhost|local|test|internal)$/.test(site)
    || /^(127|10|192\.168|172\.(1[6-9]|2\d|3[01])|169\.254)(\.\d{1,3})+$/.test(site) || site.startsWith('[') || site === '0.0.0.0'

/** The columns of threepipe_asset_daily that are counts: the events, and the requests of the asset's link from browsers and from scripts (callerOf) */
export const DAILY_COUNTS = [...Object.values(EVENT_COLUMNS), 'play_seconds', 'link_hits', 'script_hits'] as const
export type DailyRow = {asset: string} & Record<typeof DAILY_COUNTS[number], number>
export interface DomainRow {asset: string, domain: string, hits: number}

/**
 * A day's rows from what Analytics Engine answers (its numbers may be text): the visitors of each asset and event, and the
 * requests of each asset's link from each site and caller. Ours are left out. A browser's request with no site (a page that
 * hides it) is a hit without a domain; a script's or an app's is counted apart, and its site, if it says one, is not kept.
 */
export function dayRows(events: {asset: string, type: string, n: number | string, seconds?: number | string}[], links: {asset: string, site: string, caller: string, n: number | string}[]): {daily: DailyRow[], domains: DomainRow[]} {
    const daily = new Map<string, DailyRow>(), domains: DomainRow[] = []
    const row = (asset: string) => {
        let r = daily.get(asset)
        if (!r) daily.set(asset, r = {asset, ...Object.fromEntries(DAILY_COUNTS.map(k => [k, 0]))} as DailyRow)
        return r
    }
    for (const e of events) {
        if (!Object.hasOwn(EVENT_COLUMNS, e.type)) continue
        row(e.asset)[EVENT_COLUMNS[e.type as EventType]] += Math.round(Number(e.n))
        if (e.type === 'play') row(e.asset).play_seconds += Math.round(Number(e.seconds ?? 0))
    }
    for (const l of links) {
        const hits = Math.round(Number(l.n))
        if (ownSite(l.site) || !(hits > 0)) continue
        const browser = l.caller === 'browser'
        row(l.asset)[browser ? 'link_hits' : 'script_hits'] += hits
        if (browser && l.site) domains.push({asset: l.asset, domain: l.site, hits})
    }
    return {daily: [...daily.values()], domains}
}
