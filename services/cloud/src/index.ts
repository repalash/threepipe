import {Hono} from 'hono'
import {$Database, D1Adapter, OpenApiExtension, PocketUIExtension, teenyHono} from 'teenybase/worker'
import config from 'virtual:teenybase'
import {CloudEnv, d1Transient, logError, redactLog} from './env'
import {filesHost} from './files'
import {appHosts} from './studio'
import {accessRoutes} from './access'
import {uploadRoutes} from './uploads'
import {partsRoutes} from './parts'
import {assetFolderRoutes} from './assetFolders'
import {driveRoutes} from './drive'
import {connectRoutes} from './connect'
import {bucketRoutes} from './buckets'
import {devLoginRoutes} from './devLogin'
import {projectRoutes} from './projects'
import {handleRoutes, setHandleOnSignIn} from './handle'
import {pageRoutes} from './page'
import {catalogPageRoutes} from './catalogPage'
import {catalogSeoRoutes} from './catalogSeo'
import {catalogRoutes} from './catalog'
import {catalogSourceRoutes} from './catalogSources'
import {catalogEventRoutes, catalogStatsCron} from './catalogEvents'
import {catalogScoresCron, voteRoutes, VOTES_CRON} from './votes'
import {likeRoutes} from './likes'
import {factoryRoutes} from './factory'
import {guardRequest} from './auth'
import {cacheDefaults, catalogCache} from './cache'
import {inviteRoutes} from './invites'
import {findingRoutes} from './findings'
import {fileListRoutes} from './fileList'

/**
 * threepipe cloud: one Worker for the API (teenybase at /api/v1 plus the routes below), the files host and the hosts of our apps (Light Studio, the factory).
 * See README.md.
 */
const app = new Hono<CloudEnv>()
// first: `private` on every response without a Cache-Control, `Vary: Host` on those the edge cache may store (src/cache.ts)
app.use('*', cacheDefaults)
// Every 5xx, and every sign-in that failed at the provider (a wrong or expired client secret, the provider down, an
// email it would not give), is logged for a person (logError). Cancelling at the provider is not an error.
app.use('*', async(c, next) => {
    await next()
    const status = c.res.status
    const signIn = /\/auth\/oauth\/[^/]+\/callback$/.test(c.req.path)
    if (status < 500 && !(signIn && status >= 400 && c.req.query('error') !== 'access_denied')) return
    const body = await c.res.clone().text().catch(() => '')
    logError(signIn ? 'sign-in failed' : 'server error', {status, method: c.req.method, path: c.req.path, error: body.slice(0, 500),
        exception: status >= 500 && c.error ? String(c.error.stack || c.error) : undefined, ray: c.req.header('cf-ray')})
})
// A D1 error that passes (the database busy, restarting or out of reach: D1_TRANSIENT) is a 503 with Retry-After, not a
// 500 (our own queries) or teenybase's 400 "SQL Error" (its D1Error keeps D1's message in errorMessage and the error in
// cause): the request did nothing it can't repeat (our writes are conditional or keyed), so the client tries again.
app.use('*', async(c, next) => {
    await next()
    if ((c.res.status !== 500 && c.res.status !== 400) || !d1Transient(c.error)) return
    c.res = new Response(JSON.stringify({code: 503, message: 'the database is busy; try again in a few seconds', data: {}}), {status: 503,
        headers: {'content-type': 'application/json', 'retry-after': '5', 'cache-control': 'no-store', 'access-control-allow-origin': '*'}})
})
app.use('*', filesHost) // before teenybase: file reads never touch the database
app.use('*', appHosts) // and nothing of the API answers on the hosts of our apps
app.use('/api/v1/table/*', catalogCache) // the catalog tables' reads cached at the edge, their writes purge it

teenyHono<CloudEnv>(async(c) => {
    const db = new $Database(c, config, new D1Adapter(c.env.PRIMARY_DB))
    db.extensions.push(new OpenApiExtension(db, true))
    db.extensions.push(new PocketUIExtension(db))
    db.onSignIn.push(setHandleOnSignIn(c.env))
    return db
}, app, {logger: line => console.log(redactLog(line)), cors: true}, guardRequest)

accessRoutes(app)
partsRoutes(app) // before the routes that take one file with PUT: a big file's parts (src/parts.ts)
assetFolderRoutes(app) // before uploadRoutes: a/<id>/… is a folder, a/<name> one file
uploadRoutes(app)
driveRoutes(app)
connectRoutes(app)
bucketRoutes(app)
devLoginRoutes(app)
projectRoutes(app)
factoryRoutes(app)
handleRoutes(app)
pageRoutes(app)
catalogPageRoutes(app)
catalogSeoRoutes(app)
catalogRoutes(app)
catalogSourceRoutes(app)
catalogEventRoutes(app)
voteRoutes(app)
likeRoutes(app)
inviteRoutes(app)
findingRoutes(app)
fileListRoutes(app)

export default {
    fetch: app.fetch,
    // once a night, and VOTES_CRON in the day (wrangler.jsonc `triggers`)
    scheduled: async(event, env, ctx) => {
        const day = event.cron === VOTES_CRON
        if (!day) await catalogStatsCron(env)
        await catalogScoresCron(env, ctx, day)
    },
} satisfies ExportedHandler<CloudflareBindings>
