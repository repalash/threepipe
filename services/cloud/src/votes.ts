import type {Context, Hono} from 'hono'
import {HTTPException} from 'hono/http-exception'
import {base64url, CloudEnv, hex, hmacSha256, jsonBody, logError, randomCode, requestSender} from './env'
import {CATALOG_TAG} from './cache'
import {assertCatalogNew, assertScope, requireUser} from './auth'
import {VOTES_DAILY} from './limits'
import {AssetFacts, crowdOf, featuresOf, fitLooks, heldOutAccuracy, liking, rankOf, round, Use, usefulness, Vote, Winner, WINNERS} from './ranking'

/**
 * Votes on the catalog's assets, two at a time, and the ranking made of them and of the assets' use (the model:
 * src/ranking.ts). The page: /catalog/vote (src/catalogPage.ts).
 *
 *   GET  /api/v1/catalog/pair?kind=model   → {pair: [card, card], ticket, voted}: two assets of a kind that are alike
 *   POST /api/v1/catalog/votes {ticket, winner, guess?} → {voted, crowd?}: `a`, `b`, `bad` (both) or `skip` (can't compare).
 *        `guess`: the voter said which one most people pick; `crowd`: the share the model gives `a`, when both have votes
 *   POST /api/v1/catalog/choices {game, shown: [key], picked} → {counted}: what a player picked in a game of ours
 *   scoreCatalog, every night (wrangler.jsonc `triggers`) → threepipe_asset_scores and threepipe_assets.rank (order=best)
 *
 * Anyone votes, from this origin only. A vote needs the ticket of a pair we gave (signed, an hour), so nobody can send
 * votes for an asset of their choice; a voter's second vote on a pair replaces the first, and a day has a limit. A voter
 * is the signed-in user, or a keyed hash of the day and the IP (never the IP).
 */
const VOTE_KINDS = ['model', 'material', 'environment', 'texture', 'image']
const TICKET_MS = 60 * 60 * 1000
/** Assets drawn for a side of a pair, of which one is taken */
const DRAWS = 6
/** Votes an asset has before its share of the crowd is told, and assets in one choice of a game */
const CROWD_VOTES = 3, SHOWN_MAX = 6
const CARD = 'a.key, a.kind, a.source, a.label, a.tags, a.thumb_url, a.video_url, a.triangles, a.size, a.rank'

interface Card {key: string, kind: string, source: string, label: string, tags: string, thumb_url: string, video_url: string | null, triangles: number | null, size: number | null, rank: number, votes: number | null}

const secretOf = (env: CloudflareBindings) => {
    if (!env.REPORTS_RATE_SECRET) throw new Error('REPORTS_RATE_SECRET is not set')
    return env.REPORTS_RATE_SECRET
}
const sign = async(env: CloudflareBindings, body: string) => base64url(await hmacSha256(secretOf(env), 'catalog-pair\n' + body)).slice(0, 32)

async function voterOf(c: Context<CloudEnv>): Promise<{voter: string, who: 'staff' | 'user' | 'anon'}> {
    // the session's user, read by the rate limit before every route (src/rateLimit.ts limitApi)
    const auth = c.get('$db').auth
    if (auth?.uid && auth.cid === 'users') {
        // the account itself: a blocked one, or a key of a deleted access link, is refused
        const user = await requireUser(c)
        assertScope(user)
        return {voter: 'u:' + user.id, who: user.role === 'member' ? 'user' : 'staff'}
    }
    // without the browser: the same person with another one is the same voter
    const day = new Date().toISOString().slice(0, 10)
    return {voter: 'd:' + hex(await hmacSha256(secretOf(c.env), ['catalog-voter', day, requestSender(c.req.raw)].join('\n'))).slice(0, 24), who: 'anon'}
}
/** A voter's votes in the last 24 hours */
const votedSql = 'SELECT COUNT(*) AS n FROM threepipe_asset_votes WHERE voter = ? AND created >= datetime(\'now\', \'-1 day\')'

/** How many assets each source has, per kind: read once an hour in an isolate */
const sourceCounts = new Map<string, {at: number, list: {source: string, n: number}[]}>()
async function sourcesOf(db: D1Database, kind: string) {
    const known = sourceCounts.get(kind)
    if (known && known.at > Date.now() - 3600_000) return known.list
    const list = (await db.prepare('SELECT source, COUNT(*) AS n FROM threepipe_assets WHERE kind = ? AND status = \'ok\' AND thumb_url IS NOT NULL GROUP BY source').bind(kind).all<{source: string, n: number}>()).results
    if (list.reduce((s, x) => s + x.n, 0) > 1) sourceCounts.set(kind, {at: Date.now(), list})
    return list
}
/** Random assets of a kind: a source by the root of its size (one with thousands doesn't fill every pair), then one of its assets */
function draw(db: D1Database, kind: string, sources: {source: string, n: number}[]): D1PreparedStatement[] {
    const total = sources.reduce((s, x) => s + Math.sqrt(x.n), 0)
    return Array.from({length: DRAWS}, () => {
        let at = Math.random() * total
        const s = sources.find(x => (at -= Math.sqrt(x.n)) <= 0) ?? sources[sources.length - 1]
        return db.prepare(`SELECT ${CARD}, s.votes FROM threepipe_assets a LEFT JOIN threepipe_asset_scores s ON s.asset = a.key
            WHERE a.source = ? AND a.status = 'ok' AND a.kind = ? AND a.thumb_url IS NOT NULL ORDER BY a.name LIMIT 1 OFFSET ?`).bind(s.source, kind, Math.floor(Math.random() * s.n))
    })
}
const tagsOf = (x: Card): string[] => { try { return JSON.parse(x.tags) ?? [] } catch { return [] } }
/** Tags that say how a file is made, not what it shows */
const FILE_TAGS = new Set(['textured', 'draco', 'meshopt', 'quantized', 'ktx2', 'lods', 'specular', 'ior', 'vertex-colors', 'ai-assisted', 'ai-generated'])

/**
 * Two assets to compare: the one with the fewest votes of a few drawn, and one like it (of its `category:` tag when it has
 * one, else the most tags in common), of about the same rank, as a vote between equals tells the most.
 */
async function pickPair(db: D1Database, kind: string): Promise<[Card, Card] | undefined> {
    const sources = await sourcesOf(db, kind)
    if (!sources.length) return undefined
    const rows = (await db.batch<Card>([...draw(db, kind, sources), ...draw(db, kind, sources)])).map(r => r.results[0]).filter(Boolean)
    const first = rows.slice(0, DRAWS).sort((x, y) => (x.votes ?? 0) - (y.votes ?? 0))[0]
    if (!first) return undefined
    const tags = tagsOf(first), category = tags.find(t => t.startsWith('category:'))
    const alike = category ? (await db.prepare(`SELECT ${CARD}, s.votes FROM threepipe_asset_tags t JOIN threepipe_assets a ON a.key = t.asset LEFT JOIN threepipe_asset_scores s ON s.asset = a.key
        WHERE t.tag = ? AND a.kind = ? AND a.status = 'ok' AND a.thumb_url IS NOT NULL AND a.key != ? ORDER BY random() LIMIT ${DRAWS}`).bind(category, kind, first.key).all<Card>()).results : []
    const about = new Set(tags.filter(t => !FILE_TAGS.has(t)))
    const others = (alike.length ? alike : rows).filter(x => x.key !== first.key)
        .map(x => ({x, common: tagsOf(x).filter(t => about.has(t)).length, apart: Math.abs(x.rank - first.rank)}))
        .sort((p, q) => q.common - p.common || p.apart - q.apart)
    // one of the best few: the same two don't always meet
    const second = others[Math.floor(Math.random() * Math.min(others.length, alike.length ? 3 : 2))]?.x
    return second && (Math.random() < 0.5 ? [first, second] : [second, first])
}

export function voteRoutes(app: Hono<CloudEnv>) {
    const noStore = {'cache-control': 'no-store'}
    app.get('/api/v1/catalog/pair', async c => {
        await assertCatalogNew(c)
        const kind = c.req.query('kind') || 'model'
        if (!VOTE_KINDS.includes(kind)) throw new HTTPException(400, {message: `kind: one of ${VOTE_KINDS.join(', ')}`})
        const db = c.env.PRIMARY_DB, {voter} = await voterOf(c)
        const [pair, voted] = await Promise.all([pickPair(db, kind), db.prepare(votedSql).bind(voter).first<{n: number}>()])
        if (!pair) throw new HTTPException(404, {message: `no two ${kind}s to compare`})
        const body = base64url(new TextEncoder().encode(JSON.stringify([pair[0].key, pair[1].key, Date.now() + TICKET_MS])))
        // without the votes and the rank: they would sway the vote
        const cards = pair.map(({key, label, source, thumb_url, video_url, triangles, size}) => ({key, label, source, thumb_url, video_url, triangles, size}))
        return c.json({pair: cards, ticket: `${body}.${await sign(c.env, body)}`, voted: voted?.n ?? 0}, 200, noStore)
    })
    app.post('/api/v1/catalog/votes', async c => {
        await assertCatalogNew(c)
        if (c.req.header('origin') !== new URL(c.req.url).origin) throw new HTTPException(403, {message: 'votes come from /catalog/vote'})
        const {ticket, winner, guess} = await jsonBody<{ticket: string, winner: string, guess: boolean}>(c)
        const [body, signature] = String(ticket ?? '').split('.')
        if (!WINNERS.includes(String(winner))) throw new HTTPException(400, {message: `winner: one of ${WINNERS.join(', ')}`})
        if (!body || signature !== await sign(c.env, body)) throw new HTTPException(400, {message: 'ticket: not one of a pair from /api/v1/catalog/pair'})
        const [a, b, until] = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(body.replace(/-/g, '+').replace(/_/g, '/')), ch => ch.charCodeAt(0)))) as [string, string, number]
        if (until < Date.now()) throw new HTTPException(410, {message: 'this pair is old: ask for another'})
        const db = c.env.PRIMARY_DB, {voter, who} = await voterOf(c)
        const n = (await db.prepare(votedSql).bind(voter).first<{n: number}>())?.n ?? 0
        if (n >= VOTES_DAILY[who]) throw new HTTPException(429, {message: 'that is all the votes for a day: thank you'})
        // the same two the other way round are the same pair
        const [replaced, , scores] = await db.batch([
            db.prepare('DELETE FROM threepipe_asset_votes WHERE voter = ?1 AND ((asset_a = ?2 AND asset_b = ?3) OR (asset_a = ?3 AND asset_b = ?2))').bind(voter, a, b),
            db.prepare('INSERT INTO threepipe_asset_votes (id, voter, who, asset_a, asset_b, winner, origin) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(randomCode(16), voter, who, a, b, winner, guess === true ? 'guess' : 'vote'),
            db.prepare('SELECT asset, looks FROM threepipe_asset_scores WHERE asset IN (?, ?) AND votes >= ?').bind(a, b, CROWD_VOTES),
        ])
        // after the vote, so it can't sway it
        const looks = new Map((scores.results as {asset: string, looks: number}[]).map(r => [r.asset, r.looks]))
        const crowd = looks.size === 2 ? {crowd: Math.round(crowdOf(looks.get(a)!, looks.get(b)!) * 100) / 100} : {}
        return c.json({voted: n + 1 - replaced.meta.changes, ...crowd}, 200, noStore)
    })
    /**
     * A choice between assets inside a game: the one picked beats each of the others. Only a game of ours (a page of the
     * source threepipe), sent by the /catalog page it runs in, and only between assets the catalog says it uses (its
     * `uses` links): it has no ticket, as the game chose what to show.
     */
    app.post('/api/v1/catalog/choices', async c => {
        await assertCatalogNew(c)
        if (c.req.header('origin') !== new URL(c.req.url).origin) throw new HTTPException(403, {message: 'only the /catalog page sends these'})
        const {game, shown, picked} = await jsonBody<{game: string, shown: string[], picked: string}>(c)
        const keys = Array.isArray(shown) ? [...new Set(shown.map(String))] : []
        if (keys.length < 2 || keys.length > SHOWN_MAX || !keys.includes(String(picked))) throw new HTTPException(400, {message: `shown: 2 to ${SHOWN_MAX} assets, picked one of them`})
        const db = c.env.PRIMARY_DB, {voter, who} = await voterOf(c)
        const [known, count] = await db.batch<{n: number}>([
            db.prepare(`SELECT COUNT(*) AS n FROM threepipe_asset_links l JOIN threepipe_assets g ON g.key = l.from_asset JOIN threepipe_assets a ON a.key = l.to_asset
                WHERE l.from_asset = ?1 AND g.kind = 'page' AND g.source = 'threepipe' AND g.status = 'ok' AND a.status = 'ok' AND l.relation = 'uses' AND l.to_asset IN (SELECT value FROM json_each(?2))`).bind(String(game), JSON.stringify(keys)),
            db.prepare(votedSql).bind(voter),
        ])
        if (known.results[0].n !== keys.length) throw new HTTPException(400, {message: 'game: not a game of threepipe that uses these assets'})
        if (count.results[0].n + keys.length > VOTES_DAILY[who]) return c.json({counted: false}, 200, noStore)
        await db.batch(keys.filter(k => k !== picked).flatMap(k => [
            db.prepare('DELETE FROM threepipe_asset_votes WHERE voter = ?1 AND ((asset_a = ?2 AND asset_b = ?3) OR (asset_a = ?3 AND asset_b = ?2))').bind(voter, picked, k),
            db.prepare('INSERT INTO threepipe_asset_votes (id, voter, who, asset_a, asset_b, winner, origin) VALUES (?, ?, ?, ?, ?, \'a\', ?)').bind(randomCode(16), voter, who, picked, k, `game:${game}`),
        ]))
        return c.json({counted: true}, 200, noStore)
    })
}

/** The least change of a rank that is written */
const RANK_STEP = 0.02
/** Rows of a big read or write in one statement; the newest votes a run uses (about 4 s of the Worker's time) */
const READ_ROWS = 5000, WRITE_ROWS = 500, VOTES_USED = 100_000
const chunks = <T>(rows: T[]) => Array.from({length: Math.ceil(rows.length / WRITE_ROWS)}, (_, i) => rows.slice(i * WRITE_ROWS, (i + 1) * WRITE_ROWS))

/**
 * Scores every listed asset, a kind at a time: its looks from the votes, its usefulness from three months of use, and the
 * rank the list sorts by. A row of threepipe_asset_scores only for an asset with votes or use; the rank only where it changed.
 */
export async function scoreCatalog(env: CloudflareBindings): Promise<{votes: number, assets: number, ranked: number, accuracy: Record<string, number>}> {
    const db = env.PRIMARY_DB
    const votes: (Vote & {rowid: number})[] = []
    for (let before = Number.MAX_SAFE_INTEGER; votes.length < VOTES_USED;) {
        const page = (await db.prepare('SELECT rowid, asset_a AS a, asset_b AS b, winner, who, origin FROM threepipe_asset_votes WHERE rowid < ? ORDER BY rowid DESC LIMIT ?')
            .bind(before, READ_ROWS).all<{rowid: number, a: string, b: string, winner: Winner, who: string, origin: string}>()).results
        votes.push(...page)
        if (page.length < READ_ROWS) break
        before = page[page.length - 1].rowid
    }
    const use = new Map((await db.prepare(`SELECT d.asset, SUM(seen) AS seen, SUM(live) AS live, SUM(downloads) AS downloads, SUM(copies) AS copies, SUM(shares) AS shares, SUM(likes) AS likes, SUM(plays) AS plays, SUM(quits) AS quits,
            SUM(play_seconds) AS play_seconds, SUM(again) AS again, SUM(not_again) AS not_again,
            SUM(link_hits) AS link_hits, SUM(script_hits) AS script_hits, (SELECT COUNT(*) FROM threepipe_asset_domains o WHERE o.asset = d.asset) AS sites
        FROM threepipe_asset_daily d WHERE day >= date('now', '-90 days') GROUP BY d.asset`).all<Use & {asset: string}>()).results.map(r => [r.asset, r]))
    const kinds = (await db.prepare('SELECT DISTINCT kind FROM threepipe_assets').all<{kind: string}>()).results
    const old = new Set<string>()
    for (let after = '';;) {
        const page = (await db.prepare('SELECT asset FROM threepipe_asset_scores WHERE asset > ? ORDER BY asset LIMIT ?').bind(after, READ_ROWS).all<{asset: string}>()).results
        for (const r of page) old.add(r.asset)
        if (page.length < READ_ROWS) break
        after = page[page.length - 1].asset
    }
    const result = {votes: votes.length, assets: 0, ranked: 0, accuracy: {} as Record<string, number>}
    for (const {kind} of kinds) {
        const facts: (AssetFacts & {rank: number})[] = []
        for (let after = '';;) {
            const page = (await db.prepare(`SELECT key, source, tags, triangles, size, video_url IS NOT NULL AS video, rank FROM threepipe_assets
                WHERE kind = ? AND status = 'ok' AND key > ? ORDER BY key LIMIT ?`).bind(kind, after, READ_ROWS).all<{key: string, source: string, tags: string, triangles: number | null, size: number | null, video: number, rank: number}>()).results
            for (const r of page) facts.push({...r, tags: tagsOf(r as unknown as Card), video: !!r.video})
            if (page.length < READ_ROWS) break
            after = page[page.length - 1].key
        }
        const features = featuresOf(facts), looks = fitLooks(features, votes)
        const used = new Map(facts.flatMap(f => use.has(f.key) ? [[f.key, use.get(f.key)!] as const] : [])), useful = usefulness(used), liked = liking(used)
        const accuracy = heldOutAccuracy(features, votes)
        if (accuracy !== undefined) result.accuracy[kind] = Math.round(accuracy * 100) / 100
        const ranks: {asset: string, rank: number}[] = [], scores: Record<string, unknown>[] = []
        for (const f of facts) {
            const l = looks.get(f.key)!, u = useful.get(f.key) ?? 0, likes = liked.get(f.key) ?? 0, rank = rankOf(l.score, likes, u)
            // a change too small to see is not worth a write: each vote moves every asset a little
            if (Math.abs(rank - f.rank) >= RANK_STEP) ranks.push({asset: f.key, rank})
            if (l.votes || useful.has(f.key)) scores.push({asset: f.key, looks: round(l.score), unsure: round(l.unsure), votes: l.votes, liked: round(likes), useful: round(u)})
        }
        for (const s of scores) old.delete(s.asset as string)
        for (const rows of chunks(ranks)) await db.prepare('UPDATE threepipe_assets SET rank = j.value ->> \'rank\' FROM json_each(?) j WHERE threepipe_assets.key = j.value ->> \'asset\'').bind(JSON.stringify(rows)).run()
        for (const rows of chunks(scores)) await db.prepare(`INSERT INTO threepipe_asset_scores (id, asset, looks, unsure, votes, liked, useful)
                SELECT lower(hex(randomblob(12))), j.value ->> 'asset', j.value ->> 'looks', j.value ->> 'unsure', j.value ->> 'votes', j.value ->> 'liked', j.value ->> 'useful' FROM json_each(?) j WHERE true
                ON CONFLICT (asset) DO UPDATE SET looks = excluded.looks, unsure = excluded.unsure, votes = excluded.votes, liked = excluded.liked, useful = excluded.useful`).bind(JSON.stringify(rows)).run()
        result.assets += facts.length; result.ranked += ranks.length
    }
    // an asset with no votes or use any more, or no longer listed: it would keep its last score
    for (const rows of chunks([...old])) await db.prepare('DELETE FROM threepipe_asset_scores WHERE asset IN (SELECT value FROM json_each(?))').bind(JSON.stringify(rows)).run()
    return result
}

/** The nightly run, after the use of the day before is added up; lists sorted by rank are read again when it changed */
export async function catalogScoresCron(env: CloudflareBindings, ctx: ExecutionContext): Promise<void> {
    try {
        const result = await scoreCatalog(env)
        console.log(JSON.stringify({catalog_scores: result}))
        const cache = (ctx as {cache?: {purge(o: {tags: string[]}): Promise<unknown>}}).cache
        if (result.ranked && cache) await cache.purge({tags: [CATALOG_TAG]})
    } catch (e) { logError('catalog scores', {error: String(e)}) }
}
