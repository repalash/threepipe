import type {Context, Hono} from 'hono'
import {HTTPException} from 'hono/http-exception'
import {CloudEnv, hex, hmacSha256, logError, requestSender} from './env'
import {callerOf, CatalogEvent, DAILY_COUNTS, dayRows, EVENTS_MAX, optedOut, parseEvents} from './catalogStats'
import {isStaffUser} from './rateLimit'

/**
 * How the catalog's assets are used (for its ranking; the rules: src/catalogStats.ts):
 *
 *   POST /api/v1/catalog/events {events: [{type, asset, place?, list?, position?, seconds?}]} → 204. The /catalog page's own reports
 *        (this origin only), each a data point of ASSET_EVENTS (Workers Analytics Engine, kept three months)
 *   rollCatalogStats, every night (wrangler.jsonc `triggers`): the days since the last one, from ASSET_EVENTS and ASSET_HITS
 *        (the asset links, src/catalog.ts), into threepipe_asset_daily and threepipe_asset_domains (D1, kept)
 *
 * No cookie and no IP is stored: a visitor is a keyed hash of the day and the IP, and is another one the next day.
 * Not of the browser: a script that changes its name would be a new visitor each time. Two people behind one IP count as one. A browser that sends Global Privacy Control is not counted, nor is a bot.
 */
const EVENTS_BODY_MAX = 32 * 1024

/** A visitor for one day (UTC): keyed, as a plain hash of an IPv4 address is reversed by trying all of them */
async function visitorOf(c: Context<CloudEnv>): Promise<string> {
    if (!c.env.REPORTS_RATE_SECRET) throw new Error('REPORTS_RATE_SECRET is not set')
    const day = new Date().toISOString().slice(0, 10)
    return hex(await hmacSha256(c.env.REPORTS_RATE_SECRET, ['catalog-visitor', day, requestSender(c.req.raw)].join('\n'))).slice(0, 16)
}

export function catalogEventRoutes(app: Hono<CloudEnv>) {
    app.post('/api/v1/catalog/events', async c => {
        if (c.req.header('origin') !== new URL(c.req.url).origin) throw new HTTPException(403, {message: 'only the /catalog page sends these'})
        const text = Number(c.req.header('content-length') ?? 0) > EVENTS_BODY_MAX ? '' : await c.req.text()
        let events: CatalogEvent[] | undefined
        // sendBeacon sends the JSON as text/plain
        try { events = text.length > EVENTS_BODY_MAX ? undefined : parseEvents(JSON.parse(text)) } catch { /* below */ }
        if (!events) throw new HTTPException(400, {message: `{events: [{type, asset}]}, at most ${EVENTS_MAX}`})
        if (events.length && !optedOut(c.req.raw.headers) && callerOf(c.req.header('user-agent')) === 'browser') {
            // the session's user, read by the rate limit before every route (src/rateLimit.ts limitApi)
            const auth = c.get('$db').auth, uid = auth?.uid && auth.cid === 'users' ? auth.uid : undefined
            const who = !uid ? '' : await isStaffUser(c, uid) ? 'staff' : 'user'
            const visitor = await visitorOf(c), country = String((c.req.raw as any).cf?.country ?? '')
            for (const e of events) c.env.ASSET_EVENTS?.writeDataPoint({indexes: [e.asset.slice(0, 96)],
                blobs: [e.asset, e.type, visitor, who, e.place, e.list, country], doubles: [1, e.position, e.seconds]})
        }
        return c.body(null, 204, {'cache-control': 'no-store'})
    })
}

/** Days Analytics Engine still has (it keeps three months), and the most one run writes: a run that is behind goes on the next night */
const DAYS_KEPT = 89, DAYS_PER_RUN = 15
const QUERY_ROWS = 10_000, WRITE_ROWS = 500
const DAY_MS = 24 * 60 * 60 * 1000
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10)

/** Every row of an Analytics Engine query (`sql` ends with its ORDER BY), a page at a time */
async function query<T>(env: CloudflareBindings, sql: string): Promise<T[]> {
    const rows: T[] = []
    for (;;) {
        const r = await fetch(env.ANALYTICS_SQL_URL, {method: 'POST', headers: {authorization: `Bearer ${env.ANALYTICS_TOKEN}`},
            body: `${sql} LIMIT ${QUERY_ROWS} OFFSET ${rows.length} FORMAT JSON`})
        if (!r.ok) throw new Error(`Analytics Engine: HTTP ${r.status} ${(await r.text()).slice(0, 300)}`)
        const {data} = await r.json<{data: T[]}>()
        rows.push(...data)
        if (data.length < QUERY_ROWS) return rows
    }
}

/**
 * Adds up the days until yesterday (UTC) that are not in threepipe_asset_daily yet, oldest first. A day can run again: its
 * counts are written over, and a domain's hits are added only for a day after its last one. The last day written runs
 * again each time, as the run that wrote it may have stopped half way. A day that leaves no row (only our own sites, or
 * assets that are gone) doesn't use up the run: it can't be told from a day not run yet, so it would hold back the days
 * after it every night.
 * → the days written
 */
export async function rollCatalogStats(env: CloudflareBindings, now = Date.now()): Promise<string[]> {
    const db = env.PRIMARY_DB
    const last = (await db.prepare('SELECT MAX(day) AS day FROM threepipe_asset_daily').first<{day: string | null}>())?.day ?? ''
    const from = [last, dayOf(now - DAYS_KEPT * DAY_MS)].sort()[1], today = dayOf(now)
    const between = (a: string, b: string) => `timestamp >= toDateTime('${a} 00:00:00') AND timestamp < toDateTime('${b} 00:00:00')`
    // what counts of each dataset. A link hit from before it had its caller (blob10) could be a bot's or our own site's
    const counted = {threepipe_asset_events: 'blob4 != \'staff\'', threepipe_asset_hits: 'blob8 = \'ok\' AND blob10 IN (\'browser\', \'script\')'}
    const days = new Set<string>(), written: string[] = []
    for (const [dataset, where] of Object.entries(counted)) {
        for (const r of await query<{day: string}>(env, `SELECT formatDateTime(timestamp, '%Y-%m-%d') AS day, count() AS n FROM ${dataset} WHERE ${between(from, today)} AND ${where} GROUP BY day ORDER BY day`)) days.add(r.day)
    }
    for (const day of [...days].sort()) {
        if (written.length === DAYS_PER_RUN) break
        const when = between(day, dayOf(Date.parse(day) + DAY_MS))
        const events = await query<{asset: string, type: string, n: string, seconds: string}>(env,
            `SELECT blob1 AS asset, blob2 AS type, count(DISTINCT blob3) AS n, sum(_sample_interval * double3) AS seconds FROM threepipe_asset_events WHERE ${when} AND ${counted.threepipe_asset_events} GROUP BY asset, type ORDER BY asset, type`)
        const links = await query<{asset: string, site: string, caller: string, n: string}>(env,
            `SELECT blob1 AS asset, blob9 AS site, blob10 AS caller, sum(_sample_interval) AS n FROM threepipe_asset_hits WHERE ${when} AND ${counted.threepipe_asset_hits} GROUP BY asset, site, caller ORDER BY asset, site, caller`)
        const {daily, domains} = dayRows(events, links)
        // joined to the catalog: a name nobody has (a made-up event, a deleted asset) leaves no row
        const addDomains = chunks(domains).map(rows => db.prepare(`INSERT INTO threepipe_asset_domains (id, asset, domain, first_day, last_day, hits)
                SELECT lower(hex(randomblob(12))), a.key, j.value ->> 'domain', ?2, ?2, j.value ->> 'hits' FROM json_each(?1) j JOIN threepipe_assets a ON a.key = j.value ->> 'asset' WHERE true
                ON CONFLICT (asset, domain) DO UPDATE SET hits = hits + excluded.hits, last_day = excluded.last_day WHERE excluded.last_day > last_day`).bind(JSON.stringify(rows), day))
        const setDaily = chunks(daily).map(rows => db.prepare(`INSERT INTO threepipe_asset_daily (id, asset, day, ${DAILY_COUNTS.join(', ')})
                SELECT lower(hex(randomblob(12))), a.key, ?2, ${DAILY_COUNTS.map(k => `j.value ->> '${k}'`).join(', ')} FROM json_each(?1) j JOIN threepipe_assets a ON a.key = j.value ->> 'asset' WHERE true
                ON CONFLICT (asset, day) DO UPDATE SET ${DAILY_COUNTS.map(k => `${k} = excluded.${k}`).join(', ')}
                WHERE ${DAILY_COUNTS.map(k => `${k} != excluded.${k}`).join(' OR ')}`).bind(JSON.stringify(rows), day))
        // the domains first: a day counts as written by its rows in threepipe_asset_daily
        for (const s of addDomains) await s.run()
        let rows = 0
        for (const s of setDaily) rows += (await s.run()).meta.changes
        if (rows) written.push(day)
    }
    return written
}
const chunks = <T>(rows: T[]) => Array.from({length: Math.ceil(rows.length / WRITE_ROWS)}, (_, i) => rows.slice(i * WRITE_ROWS, (i + 1) * WRITE_ROWS))

/** The nightly run: a failure is logged for a person (logError), and the next night takes up the days it missed */
export async function catalogStatsCron(env: CloudflareBindings): Promise<void> {
    if (!env.ANALYTICS_TOKEN) return console.log('catalog stats: ANALYTICS_TOKEN is not set, nothing added up')
    try {
        console.log(JSON.stringify({catalog_stats: await rollCatalogStats(env)}))
    } catch (e) { logError('catalog stats', {error: String(e)}) }
}
