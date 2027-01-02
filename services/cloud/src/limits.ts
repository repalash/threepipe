/**
 * Every limit of threepipe cloud, in one place: constants in the code (a change is a deploy). agents.md (src/access.ts)
 * and the README quote these.
 * An admin can give one user other limits in the user_limits table (teenybase.ts): see {@link UserLimits}.
 * Request rates are not here: they are the `ratelimits` bindings in wrangler.jsonc (limit per 60 s), checked in
 * src/rateLimit.ts, logged or enforced by the RATE_LIMITS var.
 */

const MB = 1024 * 1024
const GB = 1024 * MB
const HOUR = 60 * 60
/** Seconds in a day. */
export const DAY = 24 * HOUR

// ---- uploads (src/uploads.ts, src/drive.ts, src/buckets.ts) ----
/** One file per PUT, streamed through the Worker (Cloudflare takes at most 100 MB in one request on our plan). */
export const UPLOAD_MAX_BYTES = 90 * MB
/**
 * A bigger file goes up in parts (src/parts.ts), each UPLOAD_PART_BYTES but the last, up to UPLOAD_FILE_MAX_BYTES: the
 * largest file anywhere (s/ b/ p/ a/, the drive, the staff buckets). R2 takes parts of 5 MB at least (but the last).
 */
export const UPLOAD_FILE_MAX_BYTES = GB
export const UPLOAD_PART_BYTES = 50 * MB
/** Many files per POST (multipart, read into the Worker's memory, 128 MB): bytes and files per request. */
export const UPLOAD_BATCH_BYTES = 40 * MB
export const UPLOAD_BATCH_FILES = 500
/**
 * An a/ folder (src/assetFolders.ts): its files, and the bytes of its manifest (a D1 row, which takes up to 2 MB). A
 * removal writes a tombstone per file in one request, well inside the 10,000 subrequests of a request.
 */
export const ASSET_FOLDER_FILES = 5000
export const ASSET_FOLDER_MANIFEST_BYTES = 1024 * 1024
/**
 * New a/ folders a member declares in 24 hours (staff: no limit): each is a D1 row of up to ASSET_FOLDER_MANIFEST_BYTES
 * that stays (only staff remove a folder).
 */
export const ASSET_FOLDER_DECLARES_DAILY = 100
/**
 * Hex characters of an a/ folder's id (the start of its manifest's sha256): 64 bits. With n folders two share an id with
 * a chance of about n² / 2^65: 3e-8 at a million folders, 3e-4 at a hundred million (8 characters, 32 bits, gave 1% at
 * ten thousand and 50% at 77,000). Also never the length of an a/ file's short hash (8), so the two never meet. A URL
 * keeps its id forever: never shortened.
 */
export const ASSET_FOLDER_ID_HEX = 16
/** Tombstones one DELETE of an a/ folder writes (R2 puts are subrequests); a bigger folder: DELETE again until `remaining` is 0. */
export const ASSET_FOLDER_REMOVE_BATCH = 2000
/** A .md file bigger than this is served as it is, not rendered (the worker's CPU time). */
export const MARKDOWN_RENDER_BYTES = 2 * 1024 * 1024
/** POST /api/v1/buckets/<bucket>/missing: paths per call. */
export const MISSING_PATHS_MAX = 500

// ---- edge cache (src/cache.ts, src/files.ts) ----
// `Cache-Control` is what browsers keep; `Cloudflare-CDN-Cache-Control` what Cloudflare's cache in front of the Worker
// keeps (Workers Cache, wrangler.jsonc `cache`). Uploads and deletes don't purge the files host: Workers Cache purges
// are limited to 5 a minute (a burst of 25) per account, and one upload is many requests. A changed or deleted file
// shows within a minute at the edge (and another in a browser that has it); the catalog is purged on write instead.
/** s/ b/ p/ files: a minute in browsers and at the edge. */
export const FILES_BROWSER_CACHE = 'public, max-age=60'
export const FILES_EDGE_CACHE = 'max-age=60'
/** a/ files never change (the name has the hash, a folder's id the hash of its manifest): a year, in browsers and at the
 * edge (a staff removal purges it). */
export const ASSET_CACHE = 'public, max-age=31536000, immutable'
/** A 404 or 410 of a public path: never in browsers, a minute at the edge (the upload that adds the file shows then). */
export const MISSING_EDGE_CACHE = 'max-age=60'
/** The catalog through teenybase's table API: a minute in browsers; a day at the edge, purged on catalog writes (then
 * 1 hour stale while it refreshes). */
export const CATALOG_BROWSER_CACHE = 'public, max-age=60'
export const CATALOG_EDGE_CACHE = 'max-age=86400, stale-while-revalidate=3600'

// ---- keys (src/access.ts, src/connect.ts) ----
/** An access key of an agent (from its access link); the link gives a new one. */
export const ACCESS_KEY_SECONDS = 30 * DAY
/** An app key (Sign in with threepipe); the app asks again, silently once approved. */
export const APP_KEY_SECONDS = DAY
/** The app key of one of our own apps (OWN_APPS): people stay signed in there, as in any app they use. */
export const OWN_APP_KEY_SECONDS = 30 * DAY

// ---- drive (src/drive.ts) ----
/** The sum of a user's drive files, per role. */
export const DRIVE_QUOTA: Record<'member' | 'staff' | 'admin', number> = {member: 5 * GB, staff: 50 * GB, admin: 50 * GB}
/** Signed URLs of private items: the default and the longest. */
export const SIGN_DEFAULT_SECONDS = HOUR
export const SIGN_MAX_SECONDS = 7 * DAY
/**
 * Files in one drive item. A share, an unshare or a new id rewrites each file in one request (R2 has no metadata update):
 * a read and a write per file, well inside the 10,000 subrequests of a request.
 */
export const ITEM_FILES_MAX = 500
/** `name (2)` … `name (99)`: the free names tried for a new folder or item. */
export const NAME_COPIES_MAX = 100
/** Folders and items listed per folder. */
export const DRIVE_LIST_MAX = 1000
/** Folder depth followed when resolving a path. */
export const FOLDER_DEPTH_MAX = 64

// ---- invites (src/invites.ts) ----
/** The drive quota an invite gives (a member's is DRIVE_QUOTA.member). No caps on an invite's sign-ups or days. */
export const INVITE_DRIVE_QUOTA = 10 * GB

/** Names people give a project, an access link or an invite: characters kept. */
export const LABEL_MAX = 100

// ---- projects and reports (src/projects.ts, src/reports.ts) ----
/** Projects a member owns (staff: no limit). */
export const PROJECTS_MAX = 5
/** The report JSON, with the screenshot inline as a data URL. */
export const REPORT_MAX = 5 * MB
/** Files sent with a report (multipart/form-data), and their bytes together. */
export const REPORT_FILES_MAX = 3
export const REPORT_FILES_BYTES_MAX = 10 * MB
/** The whole request: the report and the files, with room for the multipart framing. */
export const REPORT_BODY_MAX = REPORT_MAX + REPORT_FILES_BYTES_MAX + 64 * 1024
export const REPORT_IMAGE_MAX = 3 * MB
export const REPORT_TEXT_MAX = 10_000
export const REPORT_LOG_LINES_MAX = 500
export const REPORT_LOG_LINE_MAX = 1000
export const REPORT_ENVIRONMENT_MAX = 8 * 1024
export const REPORT_CONTEXT_MAX = 16 * 1024
export const REPORT_VERSIONS_MAX = 24
export const REPORT_NOTE_MAX = 2000
/** Reports listed per page. */
export const REPORTS_LIST_MAX = 200
/** Reports over the last 24 hours. */
export const REPORTS_DAILY = {
    /** per sender (user, or a hash of the IP address) */
    perSender: 100,
    perProject: 10000,
    all: 50000,
    /** bytes of attached files, all reports */
    fileBytes: 20 * GB,
}

// ---- the factory (src/factory.ts) ----
/** Nodes in one project: it is loaded whole. Peaks has 238, Everytown 367. */
export const FACTORY_NODES_MAX = 3000
/** One node's data, and the body of one change (many nodes). */
export const FACTORY_NODE_BYTES = 100 * 1024
export const FACTORY_BODY_BYTES = MB
/** Changes of one project in 24 hours, as they are kept. Moving in Everytown, 394 nodes, is 1 MB. */
export const FACTORY_DAILY_BYTES = 50 * MB
/** Lessons of a workflow or a tool: the newest stay (the older ones are in its history). Agents are told to keep ten. */
export const FACTORY_LESSONS = 50
/** A picture sent from the page. */
export const FACTORY_PICTURE_BYTES = 20 * MB
/** Rows of a list: projects, events of a node, events of a project per page, links that lead to one thing. */
export const FACTORY_LIST_MAX = 200

// ---- votes on the catalog's assets (src/votes.ts) ----
/** Votes in 24 hours, by who votes: anonymous ones per IP address (a school or an office shares one). */
export const VOTES_DAILY: Record<'staff' | 'user' | 'anon', number> = {staff: 5000, user: 1000, anon: 300}

/** Assets a user can like (src/likes.ts). */
export const LIKES_MAX = 5000

// ---- per user ----
/** A user's row of user_limits (set by an admin): each one set replaces the role's limit. */
export interface UserLimits {
    /** bytes, instead of DRIVE_QUOTA */
    drive_quota?: number
    /** projects they may own, instead of PROJECTS_MAX (or no limit for staff) */
    projects?: number
    /** reports they may send in 24 hours, instead of the per-sender cap */
    reports_daily?: number
}
interface LimitedUser {role: keyof typeof DRIVE_QUOTA, limits: UserLimits}

export const driveQuota = (u: LimitedUser) => u.limits.drive_quota ?? DRIVE_QUOTA[u.role]
export const projectsMax = (u: LimitedUser) => u.limits.projects ?? (u.role === 'member' ? PROJECTS_MAX : Infinity)
export const reportsDaily = (u: LimitedUser) => u.limits.reports_daily ?? REPORTS_DAILY.perSender

/** `90 MB`, `1 GB`: a limit in bytes for messages. */
export const sizeText = (bytes: number) => bytes >= GB ? `${+(bytes / GB).toFixed(2)} GB` : `${Math.round(bytes / MB)} MB`
