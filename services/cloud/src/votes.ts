import type {Context, Hono} from 'hono'
import {HTTPException} from 'hono/http-exception'
import {base64url, CloudEnv, hex, hmacSha256, jsonBody, logError, randomCode, requestSender} from './env'
import {RANK_TAG, purgeCache} from './cache'
import {assertScope, isStaff, requireUser} from './auth'
import {CATALOG_KINDS} from './catalogRules'
import {VOTES_DAILY} from './limits'
import {AssetFacts, crowdOf, featuresOf, fitLooks, heldOutAccuracy, inOrderOfSight, liking, rankOf, round, SET_MIN, setsOf, SetVote, spread, Use, usefulness, Vote, Winner, WINNERS} from './ranking'

/**
 * Votes on the catalog's assets, two at a time, and the ranking made of them and of the assets' use (the model:
 * src/ranking.ts). The page: /catalog/vote (src/catalogPage.ts).
 *
 *   GET  /api/v1/catalog/pair?kind=model   → {pair: [card, card], ticket, voted}: two assets of a kind that are alike
 *   POST /api/v1/catalog/votes {ticket, winner, guess?} → {voted, crowd?}: `a`, `b`, `bad` (both) or `skip` (can't compare).
 *        `guess`: the voter said which one most people pick; `crowd`: the share the model gives `a`, when both have votes
 *   GET  /api/v1/catalog/pair?kind=model&of=sets → {sets: [{name, assets, cards: [6]}, …], ticket, voted}: two sets (a kit, or a source)
 *   GET  /api/v1/catalog/sets?kind=model   → {sets: [{name, assets, score, votes}]}, the best first, as of the last run
 *   POST /api/v1/catalog/score             → what the run did: staff, to see their votes now and not at the next run
 *   POST /api/v1/catalog/choices {game, shown: [key], picked} → {counted}: what a player picked in a game of ours
 *   scoreCatalog, every night, and in the day when there are new votes (wrangler.jsonc `triggers`) → threepipe_asset_scores and threepipe_assets.rank (order=best)
 *
 * Anyone votes, from this origin only. A vote needs the ticket of a pair we gave (signed, an hour), so nobody can send
 * votes for an asset of their choice; a voter's second vote on a pair replaces the first, and a day has a limit. A voter
 * is the signed-in user, or a keyed hash of the day and the IP (never the IP).
 */
/** The cron that ranks again in the day (wrangler.jsonc `triggers`) */
export const VOTES_CRON = '53 */3 * * *'
const VOTE_KINDS = ['model', 'material', 'environment', 'texture', 'image']
const TICKET_MS = 60 * 60 * 1000
/** Assets drawn for a side of a pair, of which one is taken */
const DRAWS = 6
/** Votes an asset has before its share of the crowd is told, and assets in one choice of a game */
const CROWD_VOTES = 3, SHOWN_MAX = 6
const CARD = 'a.key, a.kind, a.source, a.label, a.tags, a.thumb_url, a.video_url, a.triangles, a.size'

interface Card {key: string, kind: string, source: string, label: string, tags: string, thumb_url: string, video_url: string | null, triangles: number | null, size: number | null, votes: number | null, looks: number | null}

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
/** The two of ?2 and ?3, either way round, by the voter's index: an OR of the two ways reads every vote of the voter */
const sameTwo = (of: 'asset' | 'set') => `${of}_a IN (?2, ?3) AND ${of}_b IN (?2, ?3)`
/** A voter's votes in the last 24 hours */
const votedSql = `SELECT (SELECT COUNT(*) FROM threepipe_asset_votes WHERE voter = ?1 AND created >= datetime('now', '-1 day'))
    + (SELECT COUNT(*) FROM threepipe_set_votes WHERE voter = ?1 AND created >= datetime('now', '-1 day')) AS n`

/**
 * What a pair is drawn from: a set (src/ranking.ts setsOf), or the few assets of a small source (`set` false). What is a kit is
 * told from all of its assets, as setsOf does, or a vote would be on a set the run doesn't know; `keys`: those with a picture.
 */
interface Group {name: string, source: string, set: boolean, keys: string[], /** the category of each, an index in Pool.categories */ of: number[]}
interface Pool {groups: Group[], categories: string[]}
/**
 * The assets of a kind to draw from. Reading them is a scan of the whole kind (100,000 rows), so it is kept POOL_S seconds in the
 * data centre's cache and in the isolate: a pair then reads only the few assets it may show, by key.
 */
const pools = new Map<string, {at: number, pool: Pool}>()
const POOL_S = 60 * 60
const poolCache = (c: Context<CloudEnv>, kind: string) => ({cache: (globalThis as any).caches?.default as Cache | undefined,
    // a key on this zone's own host (the Cache API keeps only those), never served
    key: new Request(new URL('/_catalog-pool/' + kind, c.req.url))})
async function poolOf(c: Context<CloudEnv>, kind: string, fresh = false): Promise<Pool> {
    const known = pools.get(kind)
    if (!fresh && known && known.at > Date.now() - POOL_S * 1000) return known.pool
    const {cache, key} = poolCache(c, kind)
    let pool = fresh ? undefined : await cache?.match(key).then(x => x?.json<Pool>()).catch(() => undefined)
    if (!pool) {
        const tagged = (prefix: string) => `(SELECT asset, MIN(tag) AS tag FROM threepipe_asset_tags WHERE tag >= '${prefix}:' AND tag < '${prefix};' GROUP BY asset)`
        const rows = (await c.env.PRIMARY_DB.prepare(`SELECT a.key, a.source, k.tag AS kit, g.tag AS category, a.thumb_url IS NOT NULL AS pictured FROM threepipe_assets a
            LEFT JOIN ${tagged('kit')} k ON k.asset = a.key LEFT JOIN ${tagged('category')} g ON g.asset = a.key WHERE a.kind = ? AND a.status = 'ok'`)
            .bind(kind).all<{key: string, source: string, kit: string | null, category: string | null, pictured: number}>()).results
        const kits = new Map<string, number>(), categories = new Map<string, number>(), found = new Map<string, Group>()
        for (const x of rows) if (x.kit) kits.set(x.kit, (kits.get(x.kit) ?? 0) + 1)
        for (const {key: k, source, kit, category, pictured} of rows) {
            if (!pictured) continue
            const name = kit && kits.get(kit)! >= SET_MIN ? kit : 'source:' + source
            let g = found.get(name)
            if (!g) found.set(name, g = {name, source, set: false, keys: [], of: []})
            if (category && !categories.has(category)) categories.set(category, categories.size)
            g.set = g.keys.push(k) >= SET_MIN
            g.of.push(category ? categories.get(category)! : -1)
        }
        pool = {groups: [...found.values()], categories: [...categories.keys()]}
        if (rows.length > 1) c.executionCtx.waitUntil(cache?.put(key, new Response(JSON.stringify(pool), {headers: {'content-type': 'application/json', 'cache-control': `max-age=${POOL_S}`}})) ?? Promise.resolve())
    }
    if (pool.groups.length) pools.set(kind, {at: Date.now(), pool})
    return pool
}
/** The sets' scores as of the last run, read again every few minutes in an isolate, and after a run in it */
const setScores = new Map<string, {at: number, scores: Map<string, {score: number, votes: number}>}>()
const SCORES_MS = 10 * 60 * 1000
async function scoresOf(db: D1Database, kind: string) {
    const known = setScores.get(kind)
    if (known && known.at > Date.now() - SCORES_MS) return known.scores
    const scores = new Map((await db.prepare('SELECT name, score, votes FROM threepipe_set_scores WHERE kind = ?').bind(kind).all<{name: string, score: number, votes: number}>()).results.map(x => [x.name, x]))
    setScores.set(kind, {at: Date.now(), scores})
    return scores
}
type Scores = Awaited<ReturnType<typeof scoresOf>>
/** A random one of `list`, by weight */
function oneOf<T>(list: T[], weight: (x: T) => number): T {
    let at = Math.random() * list.reduce((t, x) => t + weight(x), 0)
    return list.find(x => (at -= weight(x)) <= 0) ?? list[list.length - 1]
}
/** `n` different random ones of `list` */
function some<T>(list: T[], n: number): T[] {
    const at = new Set<number>()
    while (at.size < Math.min(n, list.length)) at.add(Math.floor(Math.random() * list.length))
    return [...at].map(i => list[i])
}
const bySource = (list: Group[]) => [...Map.groupBy(list, g => g.source).values()]
/** How often so many assets of this score come up: by the root of their number (one with thousands doesn't fill every pair), and the more the better they look */
const weightOf = (n: number, score: number) => Math.sqrt(n) * Math.exp(Math.max(-2, Math.min(2, score)))
/** Random assets: a source (as one group of all its assets, with their average score, so many kits don't make it more), one of its groups, then one of its assets */
function draw(list: Group[], scores: Scores, n: number): string[] {
    const score = (g: Group) => scores.get(g.name)?.score ?? 0, sources = bySource(list)
    return Array.from({length: n}, () => {
        const of = oneOf(sources, x => { const all = x.reduce((t, g) => t + g.keys.length, 0); return weightOf(all, x.reduce((t, g) => t + score(g) * g.keys.length, 0) / all) })
        return some(oneOf(of, g => weightOf(g.keys.length, score(g))).keys, 1)[0]
    })
}
/** The cards of these keys that are still listed: one lookup each (the planner can't size a json_each list and would scan the table) */
const cardsOf = async(db: D1Database, keys: string[]) => new Map((await db.prepare(`SELECT ${CARD}, s.votes, s.looks FROM threepipe_assets a INDEXED BY idx_threepipe_assets_key
    LEFT JOIN threepipe_asset_scores s ON s.asset = a.key WHERE a.key IN (SELECT value FROM json_each(?)) AND a.status = 'ok' AND a.thumb_url IS NOT NULL`).bind(JSON.stringify(keys)).all<Card>()).results.map(x => [x.key, x]))
const tagsOf = (x: {tags: string}): string[] => { try { return JSON.parse(x.tags) ?? [] } catch { return [] } }
/** Tags that say how a file is made, not what it shows */
const FILE_TAGS = new Set(['textured', 'draco', 'meshopt', 'quantized', 'ktx2', 'lods', 'specular', 'ior', 'vertex-colors', 'ai-assisted', 'ai-generated'])

/**
 * Two assets to compare: the one with the fewest votes of a few drawn, and one like it: half of the time of its own set,
 * which orders what is in the set, else of its `category:` tag when it has one, else the most tags in common. Of about the
 * same looks, as a vote between equals tells the most.
 */
async function pickPair(c: Context<CloudEnv>, kind: string, fresh = false): Promise<[Card, Card] | undefined> {
    const db = c.env.PRIMARY_DB, [{groups}, scores] = await Promise.all([poolOf(c, kind, fresh), scoresOf(db, kind)])
    if (!groups.length) return undefined
    const drawn = [...new Set(draw(groups, scores, DRAWS))]
    const votes = new Map((await db.prepare('SELECT asset, votes FROM threepipe_asset_scores WHERE asset IN (SELECT value FROM json_each(?))').bind(JSON.stringify(drawn)).all<{asset: string, votes: number}>()).results.map(x => [x.asset, x.votes]))
    const key = drawn.sort((x, y) => (votes.get(x) ?? 0) - (votes.get(y) ?? 0))[0]
    const own = groups.find(g => g.keys.includes(key))!, category = own.of[own.keys.indexOf(key)], inOwn = own.set && (groups.length === 1 || Math.random() < 0.5)
    const like = inOwn || category < 0 ? [] : groups.flatMap(g => g === own ? [] : g.keys.filter((_, i) => g.of[i] === category))
    const others = groups.filter(g => g !== own)
    const second = some((inOwn ? own.keys : like.length ? like : others.length ? draw(others, scores, DRAWS) : own.keys).filter(k => k !== key), DRAWS)
    const cards = await cardsOf(db, [key, ...second]), first = cards.get(key)
    if (first) {
        const about = new Set(tagsOf(first).filter(t => !FILE_TAGS.has(t)))
        // an asset without votes looks as its set does
        const looks = (x: Card) => x.looks ?? scores.get((x === first ? own : groups.find(g => g.keys.includes(x.key)))?.name ?? '')?.score ?? 0
        const near = [...cards.values()].filter(x => x !== first).map(x => ({x, common: tagsOf(x).filter(t => about.has(t)).length, apart: Math.abs(looks(x) - looks(first))}))
            .sort((p, q) => q.common - p.common || p.apart - q.apart)
        // one of the best few: the same two don't always meet
        const other = near[Math.floor(Math.random() * Math.min(near.length, 3))]?.x
        if (other) return Math.random() < 0.5 ? [first, other] : [other, first]
    }
    // assets that are gone since the pool was read
    return fresh ? undefined : pickPair(c, kind, true)
}

/** Two sets to compare: the one this voter and everyone saw least, and one of about its score that the voter didn't compare it with */
async function pickSets(c: Context<CloudEnv>, kind: string, voter: string): Promise<[Group, Group] | undefined> {
    const db = c.env.PRIMARY_DB
    const [{groups}, scores, last] = await Promise.all([poolOf(c, kind), scoresOf(db, kind),
        db.prepare('SELECT set_a AS a, set_b AS b FROM threepipe_set_votes WHERE voter = ? AND kind = ? ORDER BY created DESC LIMIT ?').bind(voter, kind, MINE).all<{a: string, b: string}>()])
    const list = groups.filter(g => g.set), mine = last.results, score = (g: Group) => scores.get(g.name)?.score ?? 0
    if (list.length < 2) return undefined
    const seen = new Map(list.map(g => [g.name, (scores.get(g.name)?.votes ?? 0) + Math.random()]))
    for (const v of mine) for (const k of [v.a, v.b]) if (seen.has(k)) seen.set(k, seen.get(k)! + 1)
    const least = [...list].sort((x, y) => seen.get(x.name)! - seen.get(y.name)!)
    // a source by the root of how many sets it has, then one of its least seen few: a pair asked for early doesn't know of the vote before it
    const of = oneOf(bySource(least), x => Math.sqrt(x.length)), first = of[Math.floor(Math.random() * Math.min(3, of.length))]
    const met = new Set(mine.flatMap(v => v.a === first.name ? [v.b] : v.b === first.name ? [v.a] : []))
    const others = least.filter(g => g !== first), fresh = others.filter(g => !met.has(g.name)), left = fresh.length ? fresh : others
    // of the source's own sets now and then: that orders its kits; else each other source has one of its sets in it, by the same rule
    const inside = left.filter(g => g.source === first.source), outside = bySource(left.filter(g => g.source !== first.source))
    const from = inside.length && (!outside.length || Math.random() < 0.3) ? inside.slice(0, 8)
        : Array.from({length: 6}, () => oneOf(outside, x => Math.sqrt(x.length))).map(x => x[Math.floor(Math.random() * Math.min(3, x.length))])
    const near = from.sort((x, y) => Math.abs(score(x) - score(first)) - Math.abs(score(y) - score(first)))
    const second = near[Math.floor(Math.random() * Math.min(3, near.length))]
    return Math.random() < 0.5 ? [first, second] : [second, first]
}
/** A voter's votes on sets that are looked at for the next two */
const MINE = 300

export function voteRoutes(app: Hono<CloudEnv>) {
    const noStore = {'cache-control': 'no-store'}
    app.get('/api/v1/catalog/pair', async c => {
        const kind = c.req.query('kind') || 'model'
        if (!VOTE_KINDS.includes(kind)) throw new HTTPException(400, {message: `kind: one of ${VOTE_KINDS.join(', ')}`})
        const db = c.env.PRIMARY_DB, {voter} = await voterOf(c)
        const ticketOf = async(a: string, b: string, ...of: string[]) => {
            const body = base64url(new TextEncoder().encode(JSON.stringify([a, b, Date.now() + TICKET_MS, ...of])))
            return `${body}.${await sign(c.env, body)}`
        }
        // without the votes and the rank: they would sway the vote
        const card = ({key, label, source, thumb_url, video_url, triangles, size}: Card) => ({key, label, source, thumb_url, video_url, triangles, size})
        if (c.req.query('of') === 'sets') {
            const sets = await pickSets(c, kind, voter)
            if (!sets) throw new HTTPException(404, {message: `no two sets of ${kind}s to compare`})
            // two more than are shown, for those that are gone since the pool was read
            const drawn = sets.map(g => some(g.keys, SET_MIN + 2)), [cards, voted] = await Promise.all([cardsOf(db, drawn.flat()), db.prepare(votedSql).bind(voter).first<{n: number}>()])
            return c.json({sets: sets.map((g, i) => ({name: g.name, assets: g.keys.length, cards: drawn[i].flatMap(k => cards.get(k) ?? []).slice(0, SET_MIN).map(card)})),
                ticket: await ticketOf(sets[0].name, sets[1].name, kind), voted: voted?.n ?? 0}, 200, noStore)
        }
        const [pair, voted] = await Promise.all([pickPair(c, kind), db.prepare(votedSql).bind(voter).first<{n: number}>()])
        if (!pair) throw new HTTPException(404, {message: `no two ${kind}s to compare`})
        return c.json({pair: pair.map(card), ticket: await ticketOf(pair[0].key, pair[1].key), voted: voted?.n ?? 0}, 200, noStore)
    })
    app.get('/api/v1/catalog/sets', async c => {
        const kind = c.req.query('kind') || 'model'
        if (!VOTE_KINDS.includes(kind)) throw new HTTPException(400, {message: `kind: one of ${VOTE_KINDS.join(', ')}`})
        const [{groups}, scores] = await Promise.all([poolOf(c, kind), scoresOf(c.env.PRIMARY_DB, kind)])
        const sets = groups.filter(g => g.set).map(g => ({name: g.name, assets: g.keys.length, score: scores.get(g.name)?.score ?? 0, votes: scores.get(g.name)?.votes ?? 0}))
        return c.json({sets: sets.sort((x, y) => y.score - x.score || y.assets - x.assets)}, 200, noStore)
    })
    app.post('/api/v1/catalog/score', async c => {
        const user = await requireUser(c)
        assertScope(user)
        if (!isStaff(user)) throw new HTTPException(403, {message: 'staff only'})
        const result = await scoreCatalog(c.env)
        // the pairs that come know of the assets of now
        await Promise.all(VOTE_KINDS.map(k => { const {cache, key} = poolCache(c, k); return cache?.delete(key) }))
        if (result.ranked) await purgeCache(c, [RANK_TAG])
        return c.json(result, 200, noStore)
    })
    app.post('/api/v1/catalog/votes', async c => {
        if (c.req.header('origin') !== new URL(c.req.url).origin) throw new HTTPException(403, {message: 'votes come from /catalog/vote'})
        const {ticket, winner, guess} = await jsonBody<{ticket: string, winner: string, guess: boolean}>(c)
        const [body, signature] = String(ticket ?? '').split('.')
        if (!WINNERS.includes(String(winner))) throw new HTTPException(400, {message: `winner: one of ${WINNERS.join(', ')}`})
        if (!body || signature !== await sign(c.env, body)) throw new HTTPException(400, {message: 'ticket: not one of a pair from /api/v1/catalog/pair'})
        const [a, b, until, setsKind] = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(body.replace(/-/g, '+').replace(/_/g, '/')), ch => ch.charCodeAt(0)))) as [string, string, number, string?]
        if (until < Date.now()) throw new HTTPException(410, {message: 'this pair is old: ask for another'})
        const db = c.env.PRIMARY_DB, {voter, who} = await voterOf(c)
        const n = (await db.prepare(votedSql).bind(voter).first<{n: number}>())?.n ?? 0
        // a vote on a pair voted on before replaces it: one more is not one too many
        const before = () => setsKind ? db.prepare(`SELECT 1 FROM threepipe_set_votes WHERE voter = ?1 AND kind = ?4 AND ${sameTwo('set')}`).bind(voter, a, b, setsKind).first()
            : db.prepare(`SELECT 1 FROM threepipe_asset_votes WHERE voter = ?1 AND ${sameTwo('asset')}`).bind(voter, a, b).first()
        if (n >= VOTES_DAILY[who] && !await before()) throw new HTTPException(429, {message: 'that is all the votes for a day: thank you'})
        if (setsKind) {
            const [again] = await db.batch([
                db.prepare(`DELETE FROM threepipe_set_votes WHERE voter = ?1 AND kind = ?4 AND ${sameTwo('set')}`).bind(voter, a, b, setsKind),
                db.prepare('INSERT INTO threepipe_set_votes (id, voter, who, kind, set_a, set_b, winner) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(randomCode(16), voter, who, setsKind, a, b, winner),
            ])
            return c.json({voted: n + 1 - again.meta.changes}, 200, noStore)
        }
        // the same two the other way round are the same pair
        const [replaced, , scores] = await db.batch([
            db.prepare(`DELETE FROM threepipe_asset_votes WHERE voter = ?1 AND ${sameTwo('asset')}`).bind(voter, a, b),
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
        if (count.results[0].n + keys.length - 1 > VOTES_DAILY[who]) return c.json({counted: false}, 200, noStore)
        await db.batch(keys.filter(k => k !== picked).flatMap(k => [
            db.prepare(`DELETE FROM threepipe_asset_votes WHERE voter = ?1 AND ${sameTwo('asset')}`).bind(voter, picked, k),
            db.prepare('INSERT INTO threepipe_asset_votes (id, voter, who, asset_a, asset_b, winner, origin) VALUES (?, ?, ?, ?, ?, \'a\', ?)').bind(randomCode(16), voter, who, picked, k, `game:${game}`),
        ]))
        return c.json({counted: true}, 200, noStore)
    })
}

/** The least change of a rank that is written: each vote moves many assets a little, and a row has four indexes */
const RANK_STEP = 0.1
/** The least change of a score that is written */
const SCORE_STEP = 0.05
/** The most ranks a run writes, what the lists start with first (inOrderOfSight; the rest in the next): in the day, and at night. Rank now writes all */
const DAY_RANKS = 2000, NIGHT_RANKS = 10_000
/** Rows of a big read or write in one statement; the newest votes a run uses (about 4 s of the Worker's time) */
const READ_ROWS = 5000, WRITE_ROWS = 500, VOTES_USED = 100_000
const chunks = <T>(rows: T[]) => Array.from({length: Math.ceil(rows.length / WRITE_ROWS)}, (_, i) => rows.slice(i * WRITE_ROWS, (i + 1) * WRITE_ROWS))

/**
 * Scores every listed asset, a kind at a time: its looks from the votes, its usefulness from three months of use, and the
 * rank the list sorts by. A row of threepipe_asset_scores only for an asset with votes or use. Only what changed is written, and
 * `most` ranks at most: one vote on a set moves every asset of it, and those like them.
 */
export async function scoreCatalog(env: CloudflareBindings, most = Infinity): Promise<{votes: number, assets: number, ranked: number, waiting: number, accuracy: Record<string, number>}> {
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
            SUM(link_hits) AS link_hits, SUM(script_hits) AS script_hits, (SELECT COUNT(*) FROM threepipe_asset_domains o WHERE o.asset = d.asset AND o.last_day > o.first_day AND o.last_day >= date('now', '-90 days')) AS sites
        FROM threepipe_asset_daily d WHERE day >= date('now', '-90 days') GROUP BY d.asset`).all<Use & {asset: string}>()).results.map(r => [r.asset, r]))
    const setVotes = (await db.prepare('SELECT kind, set_a AS a, set_b AS b, winner, who FROM threepipe_set_votes ORDER BY rowid DESC LIMIT ?').bind(VOTES_USED).all<SetVote & {kind: string}>()).results
    const old = new Set<string>()
    for (let after = '';;) {
        const page = (await db.prepare('SELECT asset FROM threepipe_asset_scores WHERE asset > ? ORDER BY asset LIMIT ?').bind(after, READ_ROWS).all<{asset: string}>()).results
        for (const r of page) old.add(r.asset)
        if (page.length < READ_ROWS) break
        after = page[page.length - 1].asset
    }
    const result = {votes: votes.length, assets: 0, ranked: 0, waiting: 0, accuracy: {} as Record<string, number>}
    const ranks: {asset: string, rank: number, old: number}[] = []
    for (const kind of CATALOG_KINDS) {
        const facts: (AssetFacts & {rank: number, created: string})[] = []
        for (let after = '';;) {
            const page = (await db.prepare(`SELECT key, source, tags, triangles, size, video_url IS NOT NULL AS video, rank, created FROM threepipe_assets
                WHERE kind = ? AND status = 'ok' AND key > ? ORDER BY key LIMIT ?`).bind(kind, after, READ_ROWS).all<{key: string, source: string, tags: string, triangles: number | null, size: number | null, video: number, rank: number, created: string}>()).results
            for (const r of page) facts.push({...r, tags: tagsOf(r as unknown as Card), video: !!r.video})
            if (page.length < READ_ROWS) break
            after = page[page.length - 1].key
        }
        const features = featuresOf(facts), sets = setsOf(facts), ofKind = setVotes.filter(v => v.kind === kind), looks = fitLooks(features, votes, sets, ofKind)
        const used = new Map(facts.flatMap(f => use.has(f.key) ? [[f.key, use.get(f.key)!] as const] : [])), useful = usefulness(used), liked = liking(used)
        const accuracy = heldOutAccuracy(features, votes, undefined, sets, ofKind)
        if (accuracy !== undefined) result.accuracy[kind] = Math.round(accuracy * 100) / 100
        const scores: Record<string, unknown>[] = []
        const setOf = new Map([...sets].flatMap(([name, keys]) => keys.map(k => [k, name] as const)))
        const rankIn = spread(facts.map(f => ({...f, set: setOf.get(f.key), worth: rankOf(looks.get(f.key)!.score, liked.get(f.key) ?? 0, useful.get(f.key) ?? 0)})))
        for (const f of facts) {
            const l = looks.get(f.key)!, u = useful.get(f.key) ?? 0, likes = liked.get(f.key) ?? 0, rank = rankIn.get(f.key)!
            // a change too small to see is not worth a write: each vote moves many assets a little
            if (Math.abs(rank - f.rank) >= RANK_STEP) ranks.push({asset: f.key, rank, old: f.rank})
            if (l.votes || useful.has(f.key)) scores.push({asset: f.key, looks: round(l.score), unsure: round(l.unsure), votes: l.votes, liked: round(likes), useful: round(u)})
        }
        for (const s of scores) old.delete(s.asset as string)
        for (const rows of chunks(scores)) await db.prepare(`INSERT INTO threepipe_asset_scores (id, asset, looks, unsure, votes, liked, useful)
                SELECT lower(hex(randomblob(12))), j.value ->> 'asset', j.value ->> 'looks', j.value ->> 'unsure', j.value ->> 'votes', j.value ->> 'liked', j.value ->> 'useful' FROM json_each(?) j WHERE true
                ON CONFLICT (asset) DO UPDATE SET looks = excluded.looks, unsure = excluded.unsure, votes = excluded.votes, liked = excluded.liked, useful = excluded.useful
                WHERE votes != excluded.votes OR ABS(looks - excluded.looks) >= ${SCORE_STEP} OR ABS(liked - excluded.liked) >= ${SCORE_STEP} OR ABS(useful - excluded.useful) >= ${SCORE_STEP}`).bind(JSON.stringify(rows)).run()
        // a set's score: its average asset's
        const voted = new Map<string, number>()
        for (const v of ofKind) if (v.winner !== 'skip') for (const k of [v.a, v.b]) voted.set(k, (voted.get(k) ?? 0) + 1)
        const setRows = JSON.stringify([...sets].map(([name, keys]) => ({name, assets: keys.length, votes: voted.get(name) ?? 0, score: round(keys.reduce((t, k) => t + looks.get(k)!.score, 0) / keys.length)})))
        await db.batch([db.prepare('DELETE FROM threepipe_set_scores WHERE kind = ?1 AND name NOT IN (SELECT value ->> \'name\' FROM json_each(?2))').bind(kind, setRows),
            db.prepare(`INSERT INTO threepipe_set_scores (id, kind, name, assets, score, votes)
                SELECT lower(hex(randomblob(12))), ?, j.value ->> 'name', j.value ->> 'assets', j.value ->> 'score', j.value ->> 'votes' FROM json_each(?) j WHERE true
                ON CONFLICT (kind, name) DO UPDATE SET assets = excluded.assets, score = excluded.score, votes = excluded.votes
                WHERE votes != excluded.votes OR assets != excluded.assets OR ABS(score - excluded.score) >= 0.01`).bind(kind, setRows)])
        result.assets += facts.length
    }
    if (ranks.length > most) { result.waiting = ranks.length - most; inOrderOfSight(ranks).length = most }
    for (const rows of chunks(ranks)) await db.prepare('UPDATE threepipe_assets SET rank = j.value ->> \'rank\' FROM json_each(?) j WHERE threepipe_assets.key = j.value ->> \'asset\'').bind(JSON.stringify(rows)).run()
    result.ranked = ranks.length
    pools.clear(); setScores.clear()
    // an asset with no votes or use any more, or no longer listed: it would keep its last score
    for (const rows of chunks([...old])) await db.prepare('DELETE FROM threepipe_asset_scores WHERE asset IN (SELECT value FROM json_each(?))').bind(JSON.stringify(rows)).run()
    return result
}

/** Whether anyone voted since the last run in the day (VOTES_CRON, wrangler.jsonc), a little over its interval ago. A skip too: it may have replaced a vote, and a run with nothing new writes nothing */
const newVotes = async(db: D1Database) => (await db.batch<{new: number}>(['threepipe_asset_votes', 'threepipe_set_votes'].map(t =>
    db.prepare(`SELECT created >= datetime('now', '-190 minutes') AS new FROM ${t} ORDER BY rowid DESC LIMIT 1`)))).some(r => r.results[0]?.new)

/** The run, nightly after the use of the day before is added up; in the day (`ifVoted`) only when someone voted. Lists sorted by rank are read again when it changed */
export async function catalogScoresCron(env: CloudflareBindings, ctx: ExecutionContext, ifVoted = false): Promise<void> {
    try {
        if (ifVoted && !await newVotes(env.PRIMARY_DB)) return
        const result = await scoreCatalog(env, ifVoted ? DAY_RANKS : NIGHT_RANKS)
        console.log(JSON.stringify({catalog_scores: result}))
        const cache = (ctx as {cache?: {purge(o: {tags: string[]}): Promise<unknown>}}).cache
        if (result.ranked && cache) await cache.purge({tags: [RANK_TAG]})
    } catch (e) { logError('catalog scores', {error: String(e)}) }
}
