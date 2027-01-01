import type {Context, Hono} from 'hono'
import {HTTPException} from 'hono/http-exception'
import {auditCatalog, catalogJson, requireCatalogWriter} from './catalog'
import {CATALOG_TAG, purgeCache} from './cache'
import {httpUrl, SOURCE} from './catalogRules'
import {CloudEnv, jsonBody} from './env'

/**
 * What the catalog says of its sources (who made the assets) and of the licences with terms of their own, as rows staff write: a new
 * one needs no code and no deploy (tables in teenybase.ts: threepipe_asset_sources, threepipe_asset_licenses).
 *
 *   GET    /api/v1/catalog/sources             → {items: [{source, label, url, note}]}
 *   POST   /api/v1/catalog/sources {sources: [{source, label, url?, note?}]}      staff or admin (or the admin token): writes them whole
 *   DELETE /api/v1/catalog/sources/<source>    the same: the source shows its slug again; its assets stay
 *   GET    /api/v1/catalog/licenses            → {items: [{license, label, url, commercial, attribution, note}]}
 *   POST   /api/v1/catalog/licenses {licenses: [{license, label, url?, commercial, attribution, note?}]}
 *                                              the same; → {written, assets}: the assets with exactly this licence take its terms
 *   DELETE /api/v1/catalog/licenses/<license>  the same; its assets keep the terms they have
 *
 * A source or a licence without a row shows its id. An asset written with a licence of the table gets the terms of the table (src/catalog.ts).
 */
const WRITE_MAX = 200
/** `LicenseRef-<id>`: what has an SPDX id (CC-BY-4.0, MIT) is known already */
const LICENSE = /^LicenseRef-[A-Za-z0-9.-]{1,100}$/

const bad = (message: string) => new HTTPException(400, {message})
const text = (v: unknown, max: number) => typeof v === 'string' && !!v.trim() && v.length <= max
const optional = (v: unknown, ok: (v: unknown) => boolean) => v === undefined || v === null || ok(v)

/** The rows of a write, each checked; only known fields, so a typo doesn't pass for one left out */
async function rowsOf(c: Context<CloudEnv>, name: 'sources' | 'licenses', fields: string[], check: (r: Record<string, unknown>) => string | undefined) {
    const list = (await jsonBody<Record<string, unknown>>(c))[name]
    if (!Array.isArray(list) || !list.length || list.length > WRITE_MAX) throw bad(`${name}: 1 to ${WRITE_MAX}`)
    list.forEach((r, i) => {
        const unknown = r && typeof r === 'object' ? Object.keys(r).filter(k => !fields.includes(k)) : ['']
        const problem = unknown.length ? `an object of ${fields.join(', ')}` : check(r) ?? (!text(r.label, 120) ? 'label: 1 to 120 characters'
            : !optional(r.url, httpUrl) ? 'url: an http(s) URL' : !optional(r.note, v => text(v, 1000)) ? 'note: up to 1,000 characters' : undefined)
        if (problem) throw bad(`${name}[${i}]: ${problem}`)
    })
    if (new Set(list.map(r => r[fields[0]])).size !== list.length) throw bad(`${name}: one twice`)
    return list as Record<string, string | number | null | undefined>[]
}

export function catalogSourceRoutes(app: Hono<CloudEnv>) {
    app.get('/api/v1/catalog/sources', async c => catalogJson(c,
        {items: (await c.env.PRIMARY_DB.prepare('SELECT source, label, url, note FROM threepipe_asset_sources ORDER BY source').all()).results}))
    app.get('/api/v1/catalog/licenses', async c => catalogJson(c,
        {items: (await c.env.PRIMARY_DB.prepare('SELECT license, label, url, commercial, attribution, note FROM threepipe_asset_licenses ORDER BY license').all()).results}))

    app.post('/api/v1/catalog/sources', async c => {
        const by = await requireCatalogWriter(c)
        const rows = await rowsOf(c, 'sources', ['source', 'label', 'url', 'note'], r => typeof r.source === 'string' && SOURCE.test(r.source) ? undefined : 'source: a slug, like poly-haven')
        await c.env.PRIMARY_DB.prepare(`INSERT INTO threepipe_asset_sources (id, source, label, url, note)
                SELECT lower(hex(randomblob(12))), j.value ->> 'source', trim(j.value ->> 'label'), j.value ->> 'url', trim(j.value ->> 'note') FROM json_each(?) j WHERE true
                ON CONFLICT (source) DO UPDATE SET label = excluded.label, url = excluded.url, note = excluded.note`).bind(JSON.stringify(rows)).run()
        auditCatalog(c, by, 'write', rows.map(r => `source:${r.source}`))
        await purgeCache(c, [CATALOG_TAG])
        return c.json({written: rows.length})
    })
    app.post('/api/v1/catalog/licenses', async c => {
        const by = await requireCatalogWriter(c)
        const rows = await rowsOf(c, 'licenses', ['license', 'label', 'url', 'commercial', 'attribution', 'note'], r => !(typeof r.license === 'string' && LICENSE.test(r.license)) ? 'license: LicenseRef-<id>'
            : ![0, 1, null].includes(r.commercial as number) ? 'commercial: 1, 0, or null when not known' : ![0, 1].includes(r.attribution as number) ? 'attribution: 1 or 0' : undefined)
        const db = c.env.PRIMARY_DB
        const [, assets] = await db.batch([
            db.prepare(`INSERT INTO threepipe_asset_licenses (id, license, label, url, commercial, attribution, note)
                SELECT lower(hex(randomblob(12))), j.value ->> 'license', trim(j.value ->> 'label'), j.value ->> 'url', j.value ->> 'commercial', j.value ->> 'attribution', trim(j.value ->> 'note') FROM json_each(?) j WHERE true
                ON CONFLICT (license) DO UPDATE SET label = excluded.label, url = excluded.url, commercial = excluded.commercial, attribution = excluded.attribution, note = excluded.note`).bind(JSON.stringify(rows)),
            // the filters read the asset's own columns: they follow, where they differ
            db.prepare(`UPDATE threepipe_assets SET commercial = l.commercial, attribution = l.attribution FROM threepipe_asset_licenses l
                WHERE threepipe_assets.license = l.license AND l.license IN (SELECT value ->> 'license' FROM json_each(?))
                    AND (threepipe_assets.commercial IS NOT l.commercial OR threepipe_assets.attribution != l.attribution) RETURNING 1`).bind(JSON.stringify(rows)),
        ])
        const changed = assets.results.length // not meta.changes: it counts what the row's triggers write too
        auditCatalog(c, by, 'write', rows.map(r => `license:${r.license}`))
        await purgeCache(c, [CATALOG_TAG])
        return c.json({written: rows.length, assets: changed})
    })
    for (const [path, column, table] of [['sources', 'source', 'threepipe_asset_sources'], ['licenses', 'license', 'threepipe_asset_licenses']] as const) {
        app.delete(`/api/v1/catalog/${path}/:id`, async c => {
            const by = await requireCatalogWriter(c), id = c.req.param('id') ?? ''
            const r = await c.env.PRIMARY_DB.prepare(`DELETE FROM ${table} WHERE ${column} = ?`).bind(id).run()
            if (!r.meta.changes) throw new HTTPException(404, {message: `no such ${column}`})
            auditCatalog(c, by, 'delete', [`${column}:${id}`])
            await purgeCache(c, [CATALOG_TAG])
            return c.json({deleted: id})
        })
    }
}
