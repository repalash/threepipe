import type {Context, Hono} from 'hono'
import {HTTPException} from 'hono/http-exception'
import {assertCatalogNew, assertScope, requireUser} from './auth'
import {NAME, SOURCE} from './catalogRules'
import {CloudEnv, jsonBody, randomCode} from './env'
import {LIKES_MAX} from './limits'

/**
 * The assets a signed-in user likes (threepipe_asset_likes): their own list on /catalog. Without signing in the page keeps
 * its likes in the browser, and sends them here at the next sign-in.
 *
 *   GET    /api/v1/catalog/likes                    → {items: [key]}, the newest first
 *   PUT    /api/v1/catalog/likes/<source>/<name>    → {liked: true}; 404 for no such asset
 *   DELETE /api/v1/catalog/likes/<source>/<name>    → {liked: false}
 *   POST   /api/v1/catalog/likes {assets: [key]}    → {added, full}: several at once, those that exist, until the list is full
 *   GET    /api/v1/catalog/assets?liked=1           the list of them, with every filter and order (src/catalog.ts)
 */
export const LIKED_SQL = 'key IN (SELECT asset FROM threepipe_asset_likes WHERE owner_id = ?)'

const me = async(c: Context<CloudEnv>) => { await assertCatalogNew(c); const user = await requireUser(c); assertScope(user); return user.id }
const keyOf = (c: Context<CloudEnv>) => {
    const source = c.req.param('source')!, name = c.req.param('name')!
    if (!SOURCE.test(source) || !NAME.test(name)) throw new HTTPException(404, {message: 'no such asset'})
    return `${source}/${name}`
}
/** Likes the assets of a list that are there and not hidden, up to LIKES_MAX in all */
const like = (c: Context<CloudEnv>, owner: string, keys: string[]) => c.env.PRIMARY_DB.prepare(`INSERT INTO threepipe_asset_likes (id, owner_id, asset)
        SELECT ?1 || '-' || j.key, ?2, a.key FROM json_each(?3) j JOIN threepipe_assets a ON a.key = j.value
        WHERE a.status IN ('ok', 'wip') AND NOT EXISTS (SELECT 1 FROM threepipe_asset_likes l WHERE l.owner_id = ?2 AND l.asset = a.key)
        LIMIT max(0, ?4 - (SELECT COUNT(*) FROM threepipe_asset_likes WHERE owner_id = ?2))
        ON CONFLICT (owner_id, asset) DO NOTHING`).bind(randomCode(12), owner, JSON.stringify(keys), LIKES_MAX).run()

export function likeRoutes(app: Hono<CloudEnv>) {
    const noStore = {'cache-control': 'no-store'}
    app.get('/api/v1/catalog/likes', async c => {
        const rows = (await c.env.PRIMARY_DB.prepare('SELECT asset FROM threepipe_asset_likes WHERE owner_id = ? ORDER BY created DESC, rowid DESC').bind(await me(c)).all<{asset: string}>()).results
        return c.json({items: rows.map(r => r.asset)}, 200, noStore)
    })
    app.post('/api/v1/catalog/likes', async c => {
        const owner = await me(c), {assets} = await jsonBody<{assets: unknown[]}>(c)
        if (!Array.isArray(assets) || assets.length > 100) throw new HTTPException(400, {message: 'assets: up to 100 keys, <source>/<name>'})
        const added = (await like(c, owner, assets.map(String))).meta.changes
        const row = await c.env.PRIMARY_DB.prepare('SELECT COUNT(*) AS n FROM threepipe_asset_likes WHERE owner_id = ?').bind(owner).first<{n: number}>()
        return c.json({added, full: (row?.n ?? 0) >= LIKES_MAX}, 200, noStore)
    })
    app.put('/api/v1/catalog/likes/:source/:name', async c => {
        const owner = await me(c), key = keyOf(c)
        await like(c, owner, [key])
        const row = await c.env.PRIMARY_DB.prepare('SELECT (SELECT 1 FROM threepipe_asset_likes WHERE owner_id = ?1 AND asset = ?2) AS liked, (SELECT 1 FROM threepipe_assets WHERE key = ?2 AND status IN (\'ok\', \'wip\')) AS there')
            .bind(owner, key).first<{liked: number | null, there: number | null}>()
        if (!row?.there) throw new HTTPException(404, {message: 'no such asset'})
        if (!row.liked) throw new HTTPException(409, {message: `your list is full: ${LIKES_MAX} assets`})
        return c.json({liked: true}, 200, noStore)
    })
    app.delete('/api/v1/catalog/likes/:source/:name', async c => {
        await c.env.PRIMARY_DB.prepare('DELETE FROM threepipe_asset_likes WHERE owner_id = ? AND asset = ?').bind(await me(c), keyOf(c)).run()
        return c.json({liked: false}, 200, noStore)
    })
}
