import {DatabaseSettings, sqlValue, TableAuthExtensionData, TableRulesExtensionData} from 'teenybase'
import {baseFields, authFields, createdTrigger, updatedTrigger} from 'teenybase/scaffolds/fields'

// The username is the handle, in the URLs of the user's drive (`d/<username>/`), so it is picked once and never changes.
// `handle_set`: when it was picked (src/handle.ts). GitHub gives its login and a password sign-up names it; a Google
// sign-up has none (teenybase makes one from the email), so the user picks it on the first visit. Only the Worker writes it.
const userFields = [
    ...authFields.map(f => f.name === 'username' ? {...f, noUpdate: true} : f),
    {name: 'handle_set', type: 'text', sqlType: 'text', noInsert: true, noUpdate: true},
]

/**
 * threepipe cloud: users (GitHub or Google sign-in), access links for agents and scripts, and the registry of uploaded files.
 * The files themselves are in R2 and served without a database read (src/files.ts); the routes that write them are in src/uploads.ts.
 * `role` is 'member' (default), 'staff', 'admin' or 'blocked' (every route refuses the account), set by an admin. `username` is the handle (account prefix).
 * `users.meta` is writable by the user and goes into their session JWT: only use JWT meta to restrict a token, never to grant.
 */
/** People stay signed in this long. Signing out ends the session before (src/auth.ts, sessionKey). */
const SESSION_SECONDS = 30 * 24 * 3600

export default {
    appName: 'threepipe cloud',
    // a literal URL: teenybase resolves $NAME only in secret fields (an OAuth sign-in returns here when no redirect is given)
    appUrl: 'https://cloud.threepipe.org',
    jwtSecret: '$JWT_SECRET',
    // host-only on cloud.threepipe.org, never on the parent domain. Kept as long as the session in it (jwtTokenDuration)
    authCookie: {name: 'tp_cloud_auth', maxAge: SESSION_SECONDS},
    authProviders: [
        {name: 'github', clientId: '$GITHUB_CLIENT_ID', clientSecret: '$GITHUB_CLIENT_SECRET'},
        // Google: links to an account with the same (verified) email; a new user picks a handle first (src/handle.ts)
        {name: 'google', clientId: '$GOOGLE_CLIENT_ID', clientSecret: '$GOOGLE_CLIENT_SECRET'},
    ],
    tables: [{
        name: 'users',
        autoSetUid: true,
        fields: [...baseFields, ...userFields],
        triggers: [createdTrigger, updatedTrigger],
        extensions: [
            {
                name: 'auth',
                passwordType: 'sha256',
                jwtSecret: '$JWT_SECRET_USERS',
                jwtTokenDuration: SESSION_SECONDS,
                maxTokenRefresh: 5,
                passwordConfirmSuffix: 'Confirm',
            } as TableAuthExtensionData,
            {
                name: 'rules',
                listRule: 'auth.uid == id',
                viewRule: 'auth.uid == id',
                createRule: 'true',
                updateRule: 'auth.uid == id',
                deleteRule: 'auth.uid == id',
            } as TableRulesExtensionData,
        ],
    }, {
        // One per agent/machine, or per app the user connected (src/connect.ts). The code is only in the link the user
        // copies; this table keeps its hash. Created by POST /api/v1/access-links (src/access.ts) and the connect page;
        // the owner lists and deletes (revokes) them here.
        name: 'access_links',
        autoSetUid: true,
        fields: [
            ...baseFields,
            {name: 'owner_id', type: 'relation', sqlType: 'text', notNull: true, foreignKey: {table: 'users', column: 'id'}},
            {name: 'name', type: 'text', sqlType: 'text'},
            {name: 'code_hash', type: 'text', sqlType: 'text', notNull: true, unique: true, noSelect: true},
            {name: 'last_used', type: 'text', sqlType: 'text'},
            // apps only: the app (`p/<name>`, `d/<handle>/<app>`, `localhost:<port>`, ...) and the drive folder its key may use
            {name: 'app', type: 'text', sqlType: 'text'},
            {name: 'scope', type: 'text', sqlType: 'text'},
            // who served the app when it was approved: the grant only applies while the same user owns that scope
            {name: 'app_owner', type: 'text', sqlType: 'text'},
        ],
        indexes: [{fields: ['owner_id']}], // the account page lists a user's links
        triggers: [createdTrigger, updatedTrigger],
        extensions: [{
            name: 'rules',
            listRule: 'auth.uid == owner_id',
            viewRule: 'auth.uid == owner_id',
            createRule: null,
            updateRule: null,
            deleteRule: 'auth.uid == owner_id',
        } as TableRulesExtensionData],
    }, {
        // The files of drive items (src/drive.ts) and of the staff buckets (src/buckets.ts); never read when a file is served.
        // s/ b/ p/ a/ uploads have no rows: their owner is on the R2 objects (src/uploads.ts).
        name: 'files',
        autoSetUid: true,
        fields: [
            ...baseFields,
            {name: 'owner_id', type: 'relation', sqlType: 'text', notNull: true, foreignKey: {table: 'users', column: 'id'}},
            {name: 'bucket', type: 'text', sqlType: 'text', notNull: true},
            {name: 'prefix', type: 'text', sqlType: 'text', notNull: true},
            {name: 'path', type: 'text', sqlType: 'text', notNull: true},
            {name: 'size', type: 'integer', sqlType: 'integer', notNull: true},
            {name: 'sha256', type: 'text', sqlType: 'text'},
            {name: 'content_type', type: 'text', sqlType: 'text'},
            // drive (d/) only: the item the file belongs to, and when R2 stored the version the row describes (two
            // uploads to one path: the newer object's details win, whichever request registers last)
            {name: 'item_id', type: 'text', sqlType: 'text'},
            {name: 'version', type: 'text', sqlType: 'text'},
            {name: 'deleted_at', type: 'text', sqlType: 'text'},
            {name: 'deleted_by', type: 'text', sqlType: 'text'},
            {name: 'deleted_reason', type: 'text', sqlType: 'text'},
        ],
        indexes: [
            {fields: ['bucket', 'path'], unique: true},
            {fields: ['owner_id', 'prefix']},
            {fields: 'item_id', where: {q: 'item_id IS NOT NULL'}},
        ],
        triggers: [createdTrigger, updatedTrigger],
        extensions: [{
            name: 'rules',
            listRule: 'auth.uid == owner_id',
            viewRule: 'auth.uid == owner_id',
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }, {
        // Who owns an upload scope (`s/<slug>`, `p/<name>`, `b/<repo>/<ref>`): claimed by the first upload (the unique
        // index), read with the user in one query (src/auth.ts requireUserAndScope, src/uploads.ts). One row per scope, none per
        // file. `expires_at`: no longer written or read (shares expired until 2026-12-04; a scope now stays its first owner's).
        name: 'scopes',
        autoSetUid: true,
        fields: [
            ...baseFields,
            {name: 'scope', type: 'text', sqlType: 'text', notNull: true, unique: true},
            {name: 'owner_id', type: 'relation', sqlType: 'text', notNull: true, foreignKey: {table: 'users', column: 'id'}},
            {name: 'expires_at', type: 'text', sqlType: 'text'},
            // an a/ folder `a/<id>` (src/assetFolders.ts): its manifest, the sorted lines `<path>\t<sha256>\t<size>\n`
            {name: 'manifest', type: 'text', sqlType: 'text'},
        ],
        // a member's new a/ folders of the last day (src/assetFolders.ts, ASSET_FOLDER_DECLARES_DAILY)
        indexes: [{fields: ['owner_id', 'created']}],
        triggers: [createdTrigger, updatedTrigger],
        extensions: [{
            name: 'rules',
            listRule: 'auth.uid == owner_id',
            viewRule: 'auth.uid == owner_id',
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }, {
        // Drive folders (src/drive.ts): the name is a label, the id never changes, so renaming or moving a folder is one row.
        // parent_id '' is the root. `app` marks the folder made for an app on connect (src/connect.ts), to find it again.
        name: 'drive_folders',
        autoSetUid: true,
        fields: [
            ...baseFields,
            {name: 'owner_id', type: 'relation', sqlType: 'text', notNull: true, foreignKey: {table: 'users', column: 'id'}},
            {name: 'parent_id', type: 'text', sqlType: 'text', notNull: true},
            {name: 'name', type: 'text', sqlType: 'text', notNull: true},
            {name: 'app', type: 'text', sqlType: 'text'},
        ],
        indexes: [{fields: ['owner_id', 'parent_id', 'name'], unique: true}, {fields: ['owner_id', 'app']}],
        triggers: [createdTrigger, updatedTrigger],
        extensions: [{
            name: 'rules',
            listRule: 'auth.uid == owner_id',
            viewRule: 'auth.uid == owner_id',
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }, {
        // Drive items: one upload, a file or a folder of files that belong together. The id is in the R2 keys
        // (d/<handle>/<id>/<name at upload or relative path>) and never changes; name and folder are labels here.
        // visibility: private (signed URLs) | link (anyone with the item URL). entry: the file the item URL opens.
        name: 'drive_items',
        autoSetUid: false,
        fields: [
            baseFields[0], baseFields[1], baseFields[2],
            {name: 'owner_id', type: 'relation', sqlType: 'text', notNull: true, foreignKey: {table: 'users', column: 'id'}},
            {name: 'folder_id', type: 'text', sqlType: 'text', notNull: true},
            {name: 'name', type: 'text', sqlType: 'text', notNull: true},
            {name: 'entry', type: 'text', sqlType: 'text'},
            {name: 'visibility', type: 'text', sqlType: 'text', notNull: true, default: sqlValue('private')},
            // the handle in its files' keys (`d/<handle>/<id>/`): they stay where they are when the owner picks another (src/handle.ts).
            // Empty on items made before 2026-12-30: the owner's
            {name: 'handle', type: 'text', sqlType: 'text'},
        ],
        indexes: [{fields: ['owner_id', 'folder_id', 'name'], unique: true}],
        triggers: [createdTrigger, updatedTrigger],
        extensions: [{
            name: 'rules',
            listRule: 'auth.uid == owner_id',
            viewRule: 'auth.uid == owner_id',
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }, {
        // A user's own limits, above (or below) their role's (src/limits.ts). Set by an admin (admin panel or the admin
        // API); not in users, whose rows the user can edit. A NULL column keeps the role's limit.
        name: 'user_limits',
        autoSetUid: true,
        fields: [
            ...baseFields,
            {name: 'user_id', type: 'relation', sqlType: 'text', notNull: true, unique: true, foreignKey: {table: 'users', column: 'id'}},
            {name: 'drive_quota', type: 'integer', sqlType: 'integer'}, // bytes
            {name: 'projects', type: 'integer', sqlType: 'integer'}, // projects they may own
            {name: 'reports_daily', type: 'integer', sqlType: 'integer'}, // reports they may send in 24 hours
            {name: 'note', type: 'text', sqlType: 'text'}, // why, for the next admin
        ],
        triggers: [createdTrigger, updatedTrigger],
        extensions: [{
            name: 'rules',
            listRule: null,
            viewRule: null,
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }, {
        // Invites (src/invites.ts): a link /invite#<code> that staff give out; signing in with it sets the user's
        // user_limits.drive_quota. Like access_links, only the code's hash is kept. `uses`: the sign-ups it allows, `used`:
        // how many redeemed it (one row each in invite_uses). Revoking sets revoked_at; the quotas it gave stay.
        // Read and changed only through those routes (staff and admins) and the admin token.
        name: 'invites',
        autoSetUid: true,
        fields: [
            ...baseFields,
            {name: 'code_hash', type: 'text', sqlType: 'text', notNull: true, unique: true, noSelect: true},
            {name: 'created_by', type: 'relation', sqlType: 'text', notNull: true, foreignKey: {table: 'users', column: 'id'}},
            {name: 'drive_quota', type: 'integer', sqlType: 'integer', notNull: true}, // bytes
            {name: 'uses', type: 'integer', sqlType: 'integer', notNull: true},
            {name: 'used', type: 'integer', sqlType: 'integer', notNull: true, default: sqlValue(0)},
            {name: 'expires_at', type: 'text', sqlType: 'text'}, // ISO 8601 UTC; empty: never
            {name: 'revoked_at', type: 'text', sqlType: 'text'},
            {name: 'note', type: 'text', sqlType: 'text'}, // who it is for, for the next admin
        ],
        triggers: [createdTrigger, updatedTrigger],
        extensions: [{
            name: 'rules',
            listRule: null,
            viewRule: null,
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }, {
        // Who redeemed an invite: one row per invite and user, so redeeming again takes no other seat.
        name: 'invite_uses',
        autoSetUid: true,
        fields: [
            ...baseFields,
            {name: 'invite_id', type: 'relation', sqlType: 'text', notNull: true, foreignKey: {table: 'invites', column: 'id'}},
            {name: 'user_id', type: 'relation', sqlType: 'text', notNull: true, foreignKey: {table: 'users', column: 'id'}},
        ],
        indexes: [{fields: ['invite_id', 'user_id'], unique: true}],
        triggers: [createdTrigger, updatedTrigger],
        extensions: [{
            name: 'rules',
            listRule: null,
            viewRule: null,
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }, {
        // Projects: where an app's reports go (src/projects.ts). Read and changed only through those routes.
        name: 'projects',
        autoSetUid: true,
        fields: [
            ...baseFields,
            {name: 'slug', type: 'text', sqlType: 'text', notNull: true, unique: true},
            {name: 'name', type: 'text', sqlType: 'text', notNull: true},
            {name: 'owner_id', type: 'relation', sqlType: 'text', notNull: true, foreignKey: {table: 'users', column: 'id'}},
            {name: 'discord_webhook', type: 'text', sqlType: 'text', noSelect: true},
            {name: 'graph', type: 'text', sqlType: 'text'}, // a project of the factory (src/factory.ts): public | private; empty: none
        ],
        indexes: [{fields: ['owner_id']}, {fields: ['graph']}],
        triggers: [createdTrigger, updatedTrigger],
        extensions: [{
            name: 'rules',
            listRule: null,
            viewRule: null,
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }, {
        name: 'project_members',
        autoSetUid: true,
        fields: [
            ...baseFields,
            {name: 'project_id', type: 'relation', sqlType: 'text', notNull: true, foreignKey: {table: 'projects', column: 'id'}},
            {name: 'user_id', type: 'relation', sqlType: 'text', notNull: true, foreignKey: {table: 'users', column: 'id'}},
            {name: 'role', type: 'text', sqlType: 'text', notNull: true}, // reader | member (works on its graph) | manager (the owner is projects.owner_id)
        ],
        indexes: [{fields: ['project_id', 'user_id'], unique: true}, {fields: ['user_id']}],
        triggers: [createdTrigger, updatedTrigger],
        extensions: [{
            name: 'rules',
            listRule: null,
            viewRule: null,
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }, {
        // Threepipe factory (src/factory.ts): the graph of a project (projects.graph). A node is one thing that can be made better by itself.
        // A column is here only when the database looks things up by it; what a node is stands in `data`, so a new kind of project needs no change.
        name: 'graph_nodes',
        autoSetUid: true,
        fields: [
            ...baseFields,
            {name: 'project_id', type: 'relation', sqlType: 'text', notNull: true, foreignKey: {table: 'projects', column: 'id'}},
            {name: 'node', type: 'text', sqlType: 'text', notNull: true}, // its name in the project: bark,
            {name: 'rev', type: 'integer', sqlType: 'integer', notNull: true}, // goes up with each change,
            {name: 'data', type: 'json', sqlType: 'json', notNull: true},
        ],
        indexes: [{fields: ['project_id', 'node'], unique: true}],
        triggers: [createdTrigger, updatedTrigger],
        extensions: [{
            name: 'rules',
            listRule: null,
            viewRule: null,
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }, {
        // The lines from a node to what it is in, uses, is a kind of, is responsible for it: made from its data on each save, so that they can be read backwards.
        name: 'graph_links',
        autoSetUid: true,
        fields: [
            ...baseFields,
            {name: 'project_id', type: 'relation', sqlType: 'text', notNull: true, foreignKey: {table: 'projects', column: 'id'}},
            {name: 'node', type: 'text', sqlType: 'text', notNull: true},
            {name: 'type', type: 'text', sqlType: 'text', notNull: true}, // in | uses | next | family | model | lead | with,
            {name: 'target', type: 'text', sqlType: 'text', notNull: true}, // <project>/<node>, or what the type names: a family, a model, a person,
        ],
        indexes: [{fields: ['project_id', 'node', 'type', 'target'], unique: true}, {fields: ['target', 'type']}],
        triggers: [createdTrigger, updatedTrigger],
        extensions: [{
            name: 'rules',
            listRule: null,
            viewRule: null,
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }, {
        // What happened to a node: never changed. `data` has who did it, what, and the whole node afterwards. The unique rev also keeps two changes from
        // being saved over each other: the second insert fails, and its whole batch with it.
        name: 'graph_events',
        autoSetUid: true,
        fields: [
            ...baseFields,
            {name: 'project_id', type: 'relation', sqlType: 'text', notNull: true, foreignKey: {table: 'projects', column: 'id'}},
            {name: 'node', type: 'text', sqlType: 'text', notNull: true},
            {name: 'rev', type: 'integer', sqlType: 'integer', notNull: true}, // the node's rev afterwards,
            {name: 'at', type: 'integer', sqlType: 'integer', notNull: true}, // ms,
            {name: 'data', type: 'json', sqlType: 'json', notNull: true},
        ],
        indexes: [{fields: ['project_id', 'node', 'rev'], unique: true}, {fields: ['project_id', 'at']}],
        triggers: [createdTrigger, updatedTrigger],
        extensions: [{
            name: 'rules',
            listRule: null,
            viewRule: null,
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }, {
        // How often a person, or that person's agents, looked at a node.
        name: 'graph_looks',
        autoSetUid: true,
        fields: [
            ...baseFields,
            {name: 'project_id', type: 'relation', sqlType: 'text', notNull: true, foreignKey: {table: 'projects', column: 'id'}},
            {name: 'node', type: 'text', sqlType: 'text', notNull: true},
            {name: 'viewer', type: 'text', sqlType: 'text', notNull: true}, // <user id>, or <user id>/agent,
            {name: 'count', type: 'integer', sqlType: 'integer', notNull: true},
            {name: 'last', type: 'integer', sqlType: 'integer', notNull: true}, // ms,
        ],
        indexes: [{fields: ['project_id', 'node', 'viewer'], unique: true}],
        triggers: [createdTrigger, updatedTrigger],
        extensions: [{
            name: 'rules',
            listRule: null,
            viewRule: null,
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }, {
        // Reports (src/reports.ts). The row holds what the list shows and what the caps count; the report
        // itself is reports/<key>/report.json in R2, the screenshot and files beside it. R2 keys use `key`, never the
        // public id. Nothing deletes a row: a delete removes the R2 objects and clears the personal columns.
        name: 'reports',
        autoSetUid: false,
        fields: [
            baseFields[0], // id: the public 'R-' + 6 Crockford base32 characters
            {name: 'project_id', type: 'relation', sqlType: 'text', notNull: true, foreignKey: {table: 'projects', column: 'id'}},
            {name: 'key', type: 'text', sqlType: 'text', notNull: true}, // random uuid; the R2 keys use it
            {name: 'client_key', type: 'text', sqlType: 'text', notNull: true}, // the dialog's Idempotency-Key
            {name: 'created_at', type: 'text', sqlType: 'text', notNull: true}, // ISO 8601 UTC
            {name: 'origin', type: 'text', sqlType: 'text'}, // host of the Origin header
            {name: 'type', type: 'text', sqlType: 'text', notNull: true}, // bug | question | idea | other
            {name: 'surface', type: 'text', sqlType: 'text', notNull: true}, // where the dialog opened: modelling-editor, examples, …
            {name: 'email', type: 'text', sqlType: 'text'}, // as typed, not verified
            {name: 'user_id', type: 'text', sqlType: 'text'}, // the signed-in sender
            {name: 'rate_key', type: 'text', sqlType: 'text', notNull: true}, // u:<user id>, or ip:<keyed hash of the IP>; the daily caps count it
            {name: 'summary', type: 'text', sqlType: 'text'}, // the first 200 characters of the text
            {name: 'cause', type: 'text', sqlType: 'text'},
            {name: 'versions_json', type: 'text', sqlType: 'text', notNull: true},
            {name: 'has_image', type: 'integer', sqlType: 'integer', notNull: true, default: sqlValue(0)},
            {name: 'bundle_bytes', type: 'integer', sqlType: 'integer', notNull: true},
            {name: 'files_count', type: 'integer', sqlType: 'integer', notNull: true, default: sqlValue(0)},
            {name: 'files_bytes', type: 'integer', sqlType: 'integer', notNull: true, default: sqlValue(0)},
            {name: 'status', type: 'text', sqlType: 'text', notNull: true, default: sqlValue('new')}, // new | in_progress | waiting_reporter | closed | spam
            {name: 'status_by', type: 'text', sqlType: 'text'},
            {name: 'status_at', type: 'text', sqlType: 'text'},
            {name: 'note', type: 'text', sqlType: 'text'},
            {name: 'discord_state', type: 'text', sqlType: 'text'}, // sent | failed | off
            {name: 'deleted_at', type: 'text', sqlType: 'text'},
            {name: 'deleted_by', type: 'text', sqlType: 'text'},
        ],
        indexes: [
            {fields: ['key'], unique: true},
            {fields: ['project_id', 'client_key'], unique: true},
            {fields: ['project_id', 'created_at']},
            {fields: ['project_id', 'status', 'created_at']},
            {fields: ['rate_key', 'created_at']},
            {fields: ['created_at']},
        ],
        extensions: [{
            name: 'rules',
            listRule: null,
            viewRule: null,
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }, {
        name: 'report_files',
        autoSetUid: true,
        fields: [
            baseFields[0],
            {name: 'report_id', type: 'relation', sqlType: 'text', notNull: true, foreignKey: {table: 'reports', column: 'id'}},
            {name: 'idx', type: 'integer', sqlType: 'integer', notNull: true}, // 0-based, the order they were attached
            {name: 'name', type: 'text', sqlType: 'text'}, // as sent; NULL after a delete
            {name: 'size', type: 'integer', sqlType: 'integer', notNull: true},
            {name: 'state', type: 'text', sqlType: 'text', notNull: true}, // done | deleted
        ],
        indexes: [{fields: ['report_id', 'idx'], unique: true}],
        extensions: [{
            name: 'rules',
            listRule: null,
            viewRule: null,
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }, {
        // The catalog of sample assets: one row per asset, its files in threepipe_asset_files, its tags in threepipe_asset_tags
        // and what is inside its file (the textures of a model) in threepipe_asset_parts. Read through our endpoints
        // (src/catalog.ts: /api/v1/catalog/...), whose queries each use an index below; the teenybase table API of the catalog
        // tables is admin-only. Written with the admin token through POST /api/v1/catalog/assets (scripts/sample-assets), which
        // writes an asset's row, files, tags and parts in one D1 batch and derives `key`, `files_main` and the tag rows. Only for
        // finding assets: the files are read from their URLs with no database. A URL is where the file is: threepipe's own on
        // files.threepipe.org/p/, copies of third-party files in a/ folders (files.threepipe.org/a/<id>/...), older copies on
        // samples.threepipe.org (examples and old models only), linked files at their source (Poly Haven, ambientCG, GitHub);
        // previews on files.threepipe.org/p/samples/<source>/<name>/. Docs: website/guide/asset-catalog.md
        name: 'threepipe_assets',
        autoSetUid: true,
        fields: [
            ...baseFields,
            // the viewer that shows it (src/catalog.ts CATALOG_KINDS): model (a 3D view: meshes, worlds, point clouds, splats, 3D
            // tiles), material (on a shader ball), environment (lights a scene: hdr, exr, jpg, png, webp), texture (an image),
            // page (an html or md page), animation, link, image (a picture shown as itself, or a sequence of frames), file
            // (anything else, to download), preset (a json file of settings an app applies). Any format can be in any kind: the format only picks the loader (an image's and a
            // file's: scripts/sample-assets/kind-files.mjs). What it is (a world, a test, a generator) is a tag
            {name: 'kind', type: 'text', sqlType: 'text', notNull: true},
            // who made it: threepipe (our own assets), poly-haven, ambientcg, khronos, ... (threepipe_asset_sources).
            // `set_name` before 2026-12-10: the deploy renames the column (lastName), keeping its values
            {name: 'source', lastName: 'set_name', type: 'text', sqlType: 'text', notNull: true},
            {name: 'name', type: 'text', sqlType: 'text', notNull: true}, // a slug, the source's name is in `label`
            {name: 'label', type: 'text', sqlType: 'text', notNull: true},
            // tags, authors, files_main and metadata hold JSON text: teenybase checks it is valid JSON
            // tags: JSON array of what describes it, the same as its rows in threepipe_asset_tags (which the endpoints filter on).
            // How `url` loads, when it is not a file: `page` (a live page) or `recipe` (a JSON recipe, see metadata.recipe).
            // `procedural`: generated by code. Compressed formats and levels of detail: `draco`, `ktx2`, `meshopt`, `quantized`,
            // `lods`. Facets: `style:`, `setting:`, `era:`, `size:`, `material:`, `palette:`, `category:` (scripts/sample-assets/facets.mjs)
            {name: 'tags', type: 'json', sqlType: 'json'},
            // where it comes from and what it may be used for (CC BY asks for a visible credit)
            {name: 'license', type: 'text', sqlType: 'text'}, // SPDX, like `CC-BY-4.0`; empty: not known
            {name: 'authors', type: 'json', sqlType: 'json'}, // JSON array of {name, role, kind, url?, credit?}; empty: not known
            {name: 'source_url', type: 'text', sqlType: 'text'}, // empty: not known
            // full URLs, ours or external; a thumbnail or a video may not exist yet
            {name: 'url', type: 'text', sqlType: 'text', notNull: true}, // the default file to load (a page or a recipe with the tags above)
            {name: 'thumb_url', type: 'text', sqlType: 'text'},
            {name: 'video_url', type: 'text', sqlType: 'text'},
            // measured from the default file, to filter and sort on; empty when it does not apply or until it is measured
            {name: 'size', type: 'integer', sqlType: 'integer'}, // bytes
            {name: 'triangles', type: 'integer', sqlType: 'integer'},
            {name: 'poly', type: 'text', sqlType: 'text'}, // low | mid | high, from `triangles`
            // JSON object, everything else: links [{label, url}], changes, screenshots [{label, url}], views, animations, play,
            // vertices, meshes, materials, textures, extensions, width, height, thumbnails, videos, light, exposure, broken (why
            // the status is broken), license_note, maps (a material's map names), dimensions.
            // version, versions [{version, url, date}]: assets we author keep each version's files (<collection>/v1/...), the row
            // points at the latest. Scenes and procedural assets add: recipe {generator, version, params, seed}, generator
            // {url, sha256, chunks [{url, sha256}], seed} (a module pinned by hash, which RuntimeGeneratorPlugin builds live), params,
            // presets, views [{name, position, target, fov}],
            // times, requires, page_url, code_url, frame_ms. The assets it is made of are rows too, linked in threepipe_asset_links.
            // Its files are not here: threepipe_asset_files (files_main has the default format's resolutions); nor the textures in
            // its file: threepipe_asset_parts.
            {name: 'metadata', type: 'json', sqlType: 'json'},
            // `<source>/<name>`: how the files, tags, parts and links tables name the asset. Set by POST /api/v1/catalog/assets
            // (the only writer); empty only on rows written before the column, until scripts/sample-assets/migrate-schema.mjs
            // writes them again. No CHECK against source and name: teenybase 0.1.1 adds a column before it renames another in
            // the same migration, so a check naming `source` fails the deploy that renames set_name (no such column: source)
            {name: 'key', type: 'text', sqlType: 'text'},
            // src/catalogRules.ts CATALOG_STATUSES, checked there (no CHECK here, so a new status is a code change, not a table
            // rebuild): ok | wip (shows and works, with a known problem; which: metadata.wip) | broken (doesn't load or render
            // right; why: metadata.broken) | hidden (kept, with its key and links, out of the default lists: a duplicate, with a
            // variant_of link) | pending (sent, not reviewed). Only our own markers set it, never a source's tags. Lists show
            // `ok` unless asked; hidden and pending only to admins
            {name: 'status', type: 'text', sqlType: 'text', notNull: true, default: sqlValue('ok')},
            // who may change it: a user id (users.id); empty: threepipe's staff (every row so far). Writes are admin-only now
            {name: 'owner', type: 'text', sqlType: 'text'},
            // from the licence (every part of an AND, either side of an OR): 1 commercial use allowed, 0 not, empty not known
            {name: 'commercial', type: 'integer', sqlType: 'integer', check: 'commercial IN (0, 1)'},
            // 1 when the licence asks for credit (CC BY, MIT, ...) or is not known, 0 when it doesn't (CC0)
            {name: 'attribution', type: 'integer', sqlType: 'integer', notNull: true, default: sqlValue(1), check: 'attribution IN (0, 1)'},
            // JSON array, every resolution of the default file's format (the same format, load_as, maps and lod), smallest first:
            // [{resolution, size, url, format, load_as?}]; the default file alone when it has no resolution; empty when it has no files
            {name: 'files_main', type: 'json', sqlType: 'json'},
            // how good and how used it is, against the other assets of its kind: 0 an average one (order=best). Written every night
            // where it changed (src/votes.ts scoreCatalog), never by the catalog's writers
            {name: 'rank', type: 'number', sqlType: 'real', notNull: true, default: sqlValue(0)},
        ],
        // one per query of src/catalog.ts; `key` last, so a page of a list continues after (value, key) in index order
        indexes: [
            {fields: ['source', 'name'], unique: true},
            {fields: ['key'], unique: true},
            {fields: ['kind', 'status', 'name', 'key']},
            {fields: ['kind', 'status', 'created', 'key']},
            {fields: ['status', 'name', 'key']},
            {fields: ['source', 'status', 'name', 'key']},
            {fields: ['kind', 'status', 'rank', 'key']},
            {fields: ['status', 'rank', 'key']},
            {fields: ['source', 'status', 'rank', 'key']},
        ],
        // `updated` is when the asset changed: a new rank alone doesn't touch it
        triggers: [createdTrigger, {...updatedTrigger, updateOf: ['kind', 'source', 'name', 'label', 'tags', 'license', 'authors', 'source_url', 'url', 'thumb_url', 'video_url', 'size',
            'triangles', 'poly', 'metadata', 'key', 'status', 'owner', 'commercial', 'attribution', 'files_main']}],
        extensions: [{
            name: 'rules',
            listRule: null,
            viewRule: null,
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }, {
        // What an asset's source is called (threepipe_assets.source), one row per source: a new one is a row, not code. A source
        // without one shows its slug. Read in the summary and in an asset, written by staff (src/catalogSources.ts); the table
        // API is admin-only.
        name: 'threepipe_asset_sources',
        autoSetUid: true,
        fields: [
            ...baseFields,
            {name: 'source', type: 'text', sqlType: 'text', notNull: true}, // the slug
            {name: 'label', type: 'text', sqlType: 'text', notNull: true},
            {name: 'url', type: 'text', sqlType: 'text'}, // its home page
            {name: 'note', type: 'text', sqlType: 'text'}, // a line shown with the source's assets
        ],
        indexes: [{fields: ['source'], unique: true}],
        triggers: [createdTrigger, updatedTrigger],
        extensions: [{
            name: 'rules',
            listRule: null,
            viewRule: null,
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }, {
        // The licences with terms of their own (`LicenseRef-...`; what has an SPDX id needs no row): their name, terms and what
        // they allow. threepipe_assets.commercial and .attribution follow: set when an asset with the licence is written, and
        // on all of them when the licence is (src/catalogSources.ts). Admin-only through the table API.
        name: 'threepipe_asset_licenses',
        autoSetUid: true,
        fields: [
            ...baseFields,
            {name: 'license', type: 'text', sqlType: 'text', notNull: true},
            {name: 'label', type: 'text', sqlType: 'text', notNull: true},
            {name: 'url', type: 'text', sqlType: 'text'}, // the terms
            {name: 'commercial', type: 'integer', sqlType: 'integer', check: 'commercial IN (0, 1)'}, // empty: not known
            {name: 'attribution', type: 'integer', sqlType: 'integer', notNull: true, default: sqlValue(1), check: 'attribution IN (0, 1)'},
            {name: 'note', type: 'text', sqlType: 'text'}, // what it allows, in plain words
        ],
        indexes: [{fields: ['license'], unique: true}],
        triggers: [createdTrigger, updatedTrigger],
        extensions: [{
            name: 'rules',
            listRule: null,
            viewRule: null,
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }, {
        // The files of an asset, one row per file: other formats, resolutions, levels of detail, map sets, generator modules,
        // a source .blend next to its GLB. Written with the asset's row (POST /api/v1/catalog/assets replaces them all).
        // Read by /api/v1/catalog/assets/<source>/<name>[/files], in the order they were written: the default first.
        name: 'threepipe_asset_files',
        autoSetUid: true,
        fields: [
            baseFields[0],
            {name: 'asset', type: 'text', sqlType: 'text', notNull: true}, // threepipe_assets.key
            // the extension of the loader that opens it (glb, gltf, hdr, exr, jpg, png, webp, zip, blend, fbx, usdz, mov, ...):
            // what an app passes as fileExtension when the url's own doesn't say; `maps` for a map set (map_urls)
            {name: 'format', type: 'text', sqlType: 'text', notNull: true},
            // what makes it differ from the other files of the same format: draco, meshopt, ktx2, webp, ibl, facial, studio, ...
            // (empty: the plain file). The asset link picks a file by format, variant, resolution, lod and version
            {name: 'variant', type: 'text', sqlType: 'text'},
            {name: 'version', type: 'text', sqlType: 'text'}, // empty: unversioned; an asset link without ?version takes the latest
            {name: 'resolution', type: 'text', sqlType: 'text'}, // 1k, 2k, ... (textures, HDRIs, materials)
            {name: 'lod', type: 'integer', sqlType: 'integer'}, // level of detail, 0 the finest
            {name: 'label', type: 'text', sqlType: 'text'},
            {name: 'url', type: 'text', sqlType: 'text'}, // empty for a map set (map_urls)
            {name: 'size', type: 'integer', sqlType: 'integer'}, // bytes
            {name: 'triangles', type: 'integer', sqlType: 'integer'},
            {name: 'width', type: 'integer', sqlType: 'integer'}, // pixels
            {name: 'height', type: 'integer', sqlType: 'integer'},
            {name: 'load_as', type: 'text', sqlType: 'text'}, // the extension to load it with when the url's doesn't pick the loader: acgzip, phmatgltf, tpgen, tileset
            {name: 'maps', type: 'text', sqlType: 'text'}, // the image format of the maps in a material zip: jpg | png
            {name: 'map_urls', type: 'json', sqlType: 'json'}, // a map set: {color, normal, roughness, displacement, ao, metalness, opacity}
            {name: 'normal_convention', type: 'text', sqlType: 'text'}, // a map set's normal map: opengl | directx
            {name: 'is_default', type: 'integer', sqlType: 'integer', notNull: true, default: sqlValue(0)}, // 1: the asset's `url`
            {name: 'metadata', type: 'json', sqlType: 'json'}, // JSON object, anything else: zip, entry (the file in a zip to open), count
        ],
        indexes: [
            {fields: ['asset']},
            {fields: ['format', 'resolution']},
        ],
        extensions: [{
            name: 'rules',
            listRule: null,
            viewRule: null,
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }, {
        // The tags of an asset, one row per tag: the same list as threepipe_assets.tags, so /api/v1/catalog/assets?tag=... finds
        // assets by tag with an index (several tags: all of them). Written with the asset's row.
        name: 'threepipe_asset_tags',
        autoSetUid: true,
        fields: [
            baseFields[0],
            {name: 'asset', type: 'text', sqlType: 'text', notNull: true}, // threepipe_assets.key
            {name: 'tag', type: 'text', sqlType: 'text', notNull: true},
        ],
        indexes: [
            {fields: ['asset', 'tag'], unique: true},
            {fields: ['tag', 'asset']},
        ],
        extensions: [{
            name: 'rules',
            listRule: null,
            viewRule: null,
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }, {
        // What is inside an asset's file, one row per part and role: for now the textures of a model (its images, by the
        // material slot they fill). Not files of their own: `url` of the asset loads them all, `thumb_url` is a small preview.
        // Written with the asset (POST /api/v1/catalog/assets replaces them all); read in the asset
        // (GET /api/v1/catalog/assets/<source>/<name>) and searched across assets (GET /api/v1/catalog/parts?kind&role&...).
        name: 'threepipe_asset_parts',
        autoSetUid: true,
        fields: [
            baseFields[0],
            {name: 'asset', type: 'text', sqlType: 'text', notNull: true}, // threepipe_assets.key
            {name: 'kind', type: 'text', sqlType: 'text', notNull: true}, // texture (src/catalog.ts PART_KINDS)
            {name: 'name', type: 'text', sqlType: 'text', notNull: true}, // its name in the file (an image's name or URI)
            // what it is used for: a texture's material slot, baseColor | normal | metallicRoughness | occlusion | emissive |
            // extension (a material extension's texture); a texture in two slots (an ORM map) is a row for each
            {name: 'role', type: 'text', sqlType: 'text'},
            {name: 'width', type: 'integer', sqlType: 'integer'}, // pixels
            {name: 'height', type: 'integer', sqlType: 'integer'},
            {name: 'thumb_url', type: 'text', sqlType: 'text'},
            // JSON object, anything else: hash (of the image's bytes, the same image in several assets), size (bytes), mime
            {name: 'metadata', type: 'json', sqlType: 'json'},
        ],
        // the parts of an asset, in the order written; the parts of a kind (and role) across assets, by asset, in the
        // order written (rowid ends every index, so a page continues after (asset, rowid))
        indexes: [
            {fields: ['asset', 'kind']},
            {fields: ['kind', 'role', 'asset']},
            {fields: ['kind', 'asset']},
        ],
        extensions: [{
            name: 'rules',
            listRule: null,
            viewRule: null,
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }, {
        // Links between sample assets, one row per link, read in both directions. The relations (src/catalog.ts
        // CATALOG_RELATIONS, snake_case, checked on write): a world `uses` each model and environment it loads (their
        // licences and credits add up to the world's), an animation is `preview_on` the model its preview and live view play
        // it on (any model with its `rig:` tag plays it), an asset is a `variant_of` another (the same thing in another
        // look), `generated_by` the generator or kit row that builds it, `derived_from` the asset a remix or a seed variant
        // starts from, `optimized_from` its original. Versions, sizes and formats of one asset are its files instead, and the
        // textures in its file its parts (threepipe_asset_parts). An asset is named by its key, `<source>/<name>`. Written
        // with the asset (POST /api/v1/catalog/assets, `links`: its outgoing links replaced); read in an asset's links
        // (GET /api/v1/catalog/assets/<source>/<name>); the table API is admin-only.
        name: 'threepipe_asset_links',
        autoSetUid: true,
        fields: [
            ...baseFields,
            {name: 'from_asset', type: 'text', sqlType: 'text', notNull: true},
            {name: 'relation', type: 'text', sqlType: 'text', notNull: true},
            {name: 'to_asset', type: 'text', sqlType: 'text', notNull: true},
        ],
        indexes: [
            {fields: ['from_asset', 'relation', 'to_asset'], unique: true},
            {fields: ['to_asset', 'relation']},
        ],
        triggers: [createdTrigger, updatedTrigger],
        extensions: [{
            name: 'rules',
            listRule: null,
            viewRule: null,
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }, {
        // How much an asset was used on a day (UTC), one row per asset with any use, for the catalog's ranking. Written every
        // night from Analytics Engine, which keeps three months (src/catalogEvents.ts). From the /catalog page, the number of
        // visitors (without staff and bots) who: saw its card (seen), opened its panel (opened), its live view or page
        // (live), downloaded it, copied its link or code, copied its page's link (shares), came from such a link (arrivals),
        // liked it (likes). Of a game (a page): played it a minute or a whole round (plays: players, not rounds) and for how long, all of them together (play_seconds),
        // left it before that (quits), said after it that they would play again or not (again, not_again).
        // link_hits: the requests to its asset link (/api/v1/assets/<source>/<name>) from browsers, without our own sites;
        // script_hits: those from apps, scripts and agents. Bots are in neither.
        // Admin-only: read in the admin panel or with the admin token.
        name: 'threepipe_asset_daily',
        autoSetUid: true,
        fields: [
            baseFields[0],
            {name: 'asset', type: 'text', sqlType: 'text', notNull: true}, // threepipe_assets.key
            {name: 'day', type: 'text', sqlType: 'text', notNull: true}, // 2026-12-26
            ...(['seen', 'opened', 'live', 'downloads', 'copies', 'shares', 'arrivals', 'likes', 'plays', 'quits', 'again', 'not_again', 'play_seconds', 'link_hits', 'script_hits'] as const)
                .map(name => ({name, type: 'integer' as const, sqlType: 'integer' as const, notNull: true, default: sqlValue(0)})),
        ],
        indexes: [
            {fields: ['asset', 'day'], unique: true},
            {fields: ['day']}, // the last day written
        ],
        extensions: [{
            name: 'rules',
            listRule: null,
            viewRule: null,
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }, {
        // The sites an asset is used on, through its asset link: one row per asset and host name, with the first and the last
        // day (UTC) it was asked for from there and all its requests. Its own table, as days can't be added up into a number
        // of different sites. Written with threepipe_asset_daily; ours and local ones are left out. Admin-only.
        name: 'threepipe_asset_domains',
        autoSetUid: true,
        fields: [
            baseFields[0],
            {name: 'asset', type: 'text', sqlType: 'text', notNull: true}, // threepipe_assets.key
            {name: 'domain', type: 'text', sqlType: 'text', notNull: true}, // shop.example.com
            {name: 'first_day', type: 'text', sqlType: 'text', notNull: true},
            {name: 'last_day', type: 'text', sqlType: 'text', notNull: true},
            {name: 'hits', type: 'integer', sqlType: 'integer', notNull: true, default: sqlValue(0)},
        ],
        indexes: [{fields: ['asset', 'domain'], unique: true}],
        extensions: [{
            name: 'rules',
            listRule: null,
            viewRule: null,
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }, {
        // A vote between two assets of a kind, from /catalog/vote (src/votes.ts): which one is better. One row per voter and pair
        // (a second vote replaces the first). Read every night for the ranking (src/ranking.ts). Admin-only.
        name: 'threepipe_asset_votes',
        autoSetUid: true,
        fields: [
            ...baseFields,
            {name: 'voter', type: 'text', sqlType: 'text', notNull: true}, // u:<user id>, or d:<keyed hash of the day and the IP>
            {name: 'who', type: 'text', sqlType: 'text', notNull: true}, // staff | user | anon, when they voted: what it counts (src/ranking.ts VOTE_WEIGHT)
            {name: 'asset_a', type: 'text', sqlType: 'text', notNull: true}, // threepipe_assets.key: the one shown on the left
            {name: 'asset_b', type: 'text', sqlType: 'text', notNull: true}, // on the right
            {name: 'winner', type: 'text', sqlType: 'text', notNull: true, check: 'winner IN (\'a\', \'b\', \'bad\', \'skip\')'}, // bad: both; skip: can't be compared
            {name: 'origin', type: 'text', sqlType: 'text', notNull: true}, // where it was given: vote or guess (the page's two modes), or game:<the page's key>
        ],
        indexes: [
            {fields: ['voter', 'asset_a', 'asset_b'], unique: true},
            {fields: ['voter', 'created']}, // a voter's votes of the day
        ],
        triggers: [createdTrigger, updatedTrigger],
        extensions: [{
            name: 'rules',
            listRule: null,
            viewRule: null,
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }, {
        // What an asset's rank (threepipe_assets.rank) is made of, one row per asset with votes or use, written every night
        // (src/votes.ts scoreCatalog; the model: src/ranking.ts). Admin-only.
        name: 'threepipe_asset_scores',
        autoSetUid: true,
        fields: [
            baseFields[0],
            {name: 'asset', type: 'text', sqlType: 'text', notNull: true}, // threepipe_assets.key
            {name: 'looks', type: 'number', sqlType: 'real', notNull: true, default: sqlValue(0)}, // from the votes, 0 an average asset
            {name: 'unsure', type: 'number', sqlType: 'real', notNull: true, default: sqlValue(1)}, // of looks: 1 without votes, towards 0
            {name: 'votes', type: 'integer', sqlType: 'integer', notNull: true, default: sqlValue(0)},
            {name: 'liked', type: 'number', sqlType: 'real', notNull: true, default: sqlValue(0)}, // likes by who saw it, 0 an average asset
            {name: 'useful', type: 'number', sqlType: 'real', notNull: true, default: sqlValue(0)}, // from its use, 0 an average asset
        ],
        indexes: [{fields: ['asset'], unique: true}],
        extensions: [{
            name: 'rules',
            listRule: null,
            viewRule: null,
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }, {
        // A vote between two sets of a kind, from /catalog/vote: which one's assets look better (src/votes.ts). A set is a kit
        // (`kit:<name>`) or what a source has outside its kits (`source:<name>`; src/ranking.ts setsOf). One row per voter and pair. Admin-only.
        name: 'threepipe_set_votes',
        autoSetUid: true,
        fields: [
            ...baseFields,
            {name: 'voter', type: 'text', sqlType: 'text', notNull: true}, // as in threepipe_asset_votes, and `who`
            {name: 'who', type: 'text', sqlType: 'text', notNull: true},
            {name: 'kind', type: 'text', sqlType: 'text', notNull: true},
            {name: 'set_a', type: 'text', sqlType: 'text', notNull: true},
            {name: 'set_b', type: 'text', sqlType: 'text', notNull: true},
            {name: 'winner', type: 'text', sqlType: 'text', notNull: true, check: 'winner IN (\'a\', \'b\', \'bad\', \'skip\')'},
        ],
        indexes: [
            {fields: ['voter', 'kind', 'set_a', 'set_b'], unique: true},
            {fields: ['voter', 'created']}, // a voter's votes of the day
        ],
        triggers: [createdTrigger, updatedTrigger],
        extensions: [{
            name: 'rules',
            listRule: null,
            viewRule: null,
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }, {
        // The sets of each kind and their score, the average of their assets' looks: written by each run (src/votes.ts scoreCatalog). Admin-only.
        name: 'threepipe_set_scores',
        autoSetUid: true,
        fields: [
            baseFields[0],
            {name: 'kind', type: 'text', sqlType: 'text', notNull: true},
            {name: 'name', type: 'text', sqlType: 'text', notNull: true},
            {name: 'assets', type: 'integer', sqlType: 'integer', notNull: true},
            {name: 'score', type: 'number', sqlType: 'real', notNull: true, default: sqlValue(0)}, // 0 an average asset
            {name: 'votes', type: 'integer', sqlType: 'integer', notNull: true, default: sqlValue(0)},
        ],
        indexes: [{fields: ['kind', 'name'], unique: true}],
        extensions: [{
            name: 'rules',
            listRule: null,
            viewRule: null,
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }, {
        // The assets a user likes (their list on /catalog, My likes): one row per user and asset (src/likes.ts). What a like says of
        // the asset is counted with the rest of its use (threepipe_asset_daily.likes), anonymous ones too. Admin-only.
        name: 'threepipe_asset_likes',
        autoSetUid: true,
        fields: [
            ...baseFields,
            {name: 'owner_id', type: 'relation', sqlType: 'text', notNull: true, foreignKey: {table: 'users', column: 'id'}},
            {name: 'asset', type: 'text', sqlType: 'text', notNull: true}, // threepipe_assets.key
        ],
        indexes: [{fields: ['owner_id', 'asset'], unique: true}, {fields: ['asset']}],
        triggers: [createdTrigger, updatedTrigger],
        extensions: [{
            name: 'rules',
            listRule: null,
            viewRule: null,
            createRule: null,
            updateRule: null,
            deleteRule: null,
        } as TableRulesExtensionData],
    }],
} satisfies DatabaseSettings
