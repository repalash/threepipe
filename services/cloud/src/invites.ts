import type {Context, Hono} from 'hono'
import {HTTPException} from 'hono/http-exception'
import type {CloudEnv} from './env'
import {apiOrigin, jsonBody, randomCode, sha256Hex} from './env'
import {assertScope, isStaff, requireUser} from './auth'
import {DAY, DRIVE_QUOTA, driveQuota, INVITE_DAYS_MAX, INVITE_DRIVE_QUOTA, INVITE_USES_MAX, LABEL_MAX, sizeText} from './limits'

/**
 * Invites: staff and admins make a link that gives the people who sign in with it a bigger drive (user_limits.drive_quota,
 * INVITE_DRIVE_QUOTA unless they set another). As with access links (src/access.ts), the code is the link's fragment,
 * `/invite#<code>`, so no request URL carries it and no log has it; the table keeps its hash.
 *
 *   POST   /api/v1/invites {drive_quota?, uses?, days?, note?}  → {id, url, …}   (staff and admins)
 *   GET    /api/v1/invites                                     → {invites}       (staff and admins)
 *   DELETE /api/v1/invites/<id>                                revokes it: no more sign-ups; the quotas it gave stay
 *   POST   /api/v1/invites/redeem {code}                       → {status: 'redeemed' | 'already', drive: {quota}}
 *   GET    /invite#<code>                                      the page (src/page/invite.html): sign in, then it redeems
 *
 * Redeeming is for any signed-in account, new or not: a sign-up through GitHub or Google makes the account before the
 * page can redeem, so "at sign-up" is "signed in with the link". Each account takes one seat of an invite however often
 * it redeems it. The quota is only ever raised: a user with more (their role's, or their own user_limits) keeps it.
 */
export function inviteRoutes(app: Hono<CloudEnv>) {
    app.post('/api/v1/invites', async c => {
        const user = await staffUser(c)
        const body = await jsonBody<{drive_quota?: unknown, uses?: unknown, days?: unknown, note?: unknown}>(c)
        const quota = body.drive_quota ?? INVITE_DRIVE_QUOTA
        if (!isInt(quota, 1, DRIVE_QUOTA.staff)) throw new HTTPException(400, {message: `drive_quota: bytes, up to ${sizeText(DRIVE_QUOTA.staff)}`})
        const uses = body.uses ?? 1
        if (!isInt(uses, 1, INVITE_USES_MAX)) throw new HTTPException(400, {message: `uses: 1 to ${INVITE_USES_MAX} sign-ups`})
        const days = body.days ?? null
        if (days !== null && !isInt(days, 1, INVITE_DAYS_MAX)) throw new HTTPException(400, {message: `days: 1 to ${INVITE_DAYS_MAX}, or none for an invite that does not expire`})
        const note = typeof body.note === 'string' ? body.note.trim().slice(0, LABEL_MAX) : ''
        const expiresAt = days === null ? null : new Date(Date.now() + days * DAY * 1000).toISOString()
        const code = randomCode(), id = crypto.randomUUID()
        await c.env.PRIMARY_DB.prepare('INSERT INTO invites (id, code_hash, created_by, drive_quota, uses, expires_at, note) VALUES (?, ?, ?, ?, ?, ?, ?)')
            .bind(id, await sha256Hex(code), user.id, quota, uses, expiresAt, note).run()
        return c.json({id, url: `${apiOrigin(c)}/invite#${code}`, drive_quota: quota, uses, used: 0, expires_at: expiresAt, note}, 201)
    })

    app.get('/api/v1/invites', async c => {
        await staffUser(c)
        const {results} = await c.env.PRIMARY_DB.prepare(`SELECT i.id, i.note, i.drive_quota, i.uses, i.used, i.expires_at, i.revoked_at, i.created, u.username AS created_by
                FROM invites i LEFT JOIN users u ON u.id = i.created_by ORDER BY i.created DESC LIMIT 500`).all()
        return c.json({invites: results})
    })

    app.delete('/api/v1/invites/:id', async c => {
        await staffUser(c)
        const r = await c.env.PRIMARY_DB.prepare('UPDATE invites SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL')
            .bind(new Date().toISOString(), c.req.param('id')).run()
        if (!r.meta.changes) throw new HTTPException(404, {message: 'no such invite, or it is revoked already'})
        return c.json({revoked: c.req.param('id')})
    })

    app.post('/api/v1/invites/redeem', async c => {
        const user = await requireUser(c)
        if (user.link || user.scope) throw new HTTPException(403, {message: 'sign in on the invite page to use an invite'})
        const {code} = await jsonBody<{code?: unknown}>(c)
        if (typeof code !== 'string' || !/^[\w-]{16,64}$/.test(code)) throw new HTTPException(400, {message: 'send the code, the part of the invite link after #'})
        const hash = await sha256Hex(code), now = new Date().toISOString(), useId = crypto.randomUUID(), roleQuota = DRIVE_QUOTA[user.role]
        const db = c.env.PRIMARY_DB
        // one batch (a transaction): take a seat while the invite is valid and has one (the user's own row, once per
        // invite), count it, raise the quota with it; then the state, to answer. Two users can't both take the last seat:
        // the check and the count are in the same transaction.
        const results = await db.batch([
            db.prepare(`INSERT INTO invite_uses (id, invite_id, user_id) SELECT ?1, i.id, ?2 FROM invites i
                    WHERE i.code_hash = ?3 AND i.revoked_at IS NULL AND (i.expires_at IS NULL OR i.expires_at > ?4) AND i.used < i.uses
                    ON CONFLICT (invite_id, user_id) DO NOTHING`).bind(useId, user.id, hash, now),
            db.prepare('UPDATE invites SET used = used + 1 WHERE code_hash = ?1 AND EXISTS (SELECT 1 FROM invite_uses WHERE id = ?2)').bind(hash, useId),
            // never lower: only above the role's quota, and above the user's own when they have one
            db.prepare(`INSERT INTO user_limits (id, user_id, drive_quota, note) SELECT ?1, ?2, i.drive_quota, 'invite ' || i.id FROM invites i
                    WHERE i.code_hash = ?3 AND i.drive_quota > ?4 AND EXISTS (SELECT 1 FROM invite_uses WHERE id = ?5)
                    ON CONFLICT (user_id) DO UPDATE SET drive_quota = excluded.drive_quota,
                        note = CASE WHEN user_limits.note IS NULL OR user_limits.note = '' THEN excluded.note ELSE user_limits.note || '; ' || excluded.note END
                    WHERE coalesce(user_limits.drive_quota, ?4) < excluded.drive_quota`).bind(crypto.randomUUID(), user.id, hash, roleQuota, useId),
            db.prepare(`SELECT i.uses, i.used, i.expires_at, i.revoked_at, u.id AS use_id, l.drive_quota
                    FROM invites i LEFT JOIN invite_uses u ON u.invite_id = i.id AND u.user_id = ?2 LEFT JOIN user_limits l ON l.user_id = ?2
                    WHERE i.code_hash = ?1`).bind(hash, user.id),
        ])
        const row = (results[3].results as {uses: number, used: number, expires_at: string | null, revoked_at: string | null, use_id: string | null, drive_quota: number | null}[])[0]
        if (!row) throw new HTTPException(404, {message: 'unknown invite: open the whole link you were given (the part after # is the code)'})
        const quota = driveQuota({role: user.role, limits: row.drive_quota === null ? {} : {drive_quota: row.drive_quota}})
        if (row.use_id) return c.json({status: row.use_id === useId ? 'redeemed' : 'already', drive: {quota}})
        if (row.revoked_at) throw new HTTPException(410, {message: 'this invite was revoked'})
        if (row.expires_at && row.expires_at <= now) throw new HTTPException(410, {message: 'this invite has expired'})
        if (row.used >= row.uses) throw new HTTPException(410, {message: 'this invite has been used up'})
        throw new HTTPException(409, {message: 'the invite could not be used: try again'})
    })
}

/** The signed-in staff member or admin (an access key too; not an app key), or a 403. */
async function staffUser(c: Context<CloudEnv>) {
    const user = await requireUser(c)
    assertScope(user)
    if (!isStaff(user)) throw new HTTPException(403, {message: 'only staff and admins make and see invites'})
    return user
}

const isInt = (v: unknown, min: number, max: number): v is number => Number.isSafeInteger(v) && (v as number) >= min && (v as number) <= max
