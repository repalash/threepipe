import type {Hono} from 'hono'
import {HTTPException} from 'hono/http-exception'
import type {CloudEnv} from './env'
import {assertScope, requireUser} from './auth'
import {CATALOG_TAG, purgeCache} from './cache'

/**
 * The sample asset catalog's own routes. Its tables are read through teenybase's table API, cached at the edge
 * (src/cache.ts catalogCache).
 */
export function catalogRoutes(app: Hono<CloudEnv>) {
    /**
     * Purges the catalog responses from the edge cache. Writes with the admin token don't purge each request (the
     * importer writes in batches of 50 rows): a script that writes the catalog calls this once at the end.
     * The admin token, or a signed-in admin. 503 with Retry-After when Cloudflare refused the purge (its rate limit).
     */
    app.post('/api/v1/catalog/purge', async(c) => {
        const db = c.get('$db')
        await db.initAuth()
        if (!db.auth?.superadmin) {
            const user = await requireUser(c)
            assertScope(user)
            if (user.role !== 'admin') throw new HTTPException(403, {message: 'admins only'})
        }
        const result = await purgeCache(c, [CATALOG_TAG])
        if (result.errors) return c.json({tags: [CATALOG_TAG], ...result}, 503, {'retry-after': '60'})
        // purged: false with no errors: no edge cache here (local dev)
        return c.json({tags: [CATALOG_TAG], ...result})
    })
}
