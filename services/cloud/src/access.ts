import type {Context, Hono} from 'hono'
import {HTTPException} from 'hono/http-exception'
import type {CloudEnv} from './env'
import {apiOrigin, filesOrigin, jsonBody, randomCode, sha256Hex} from './env'
import {mintKey, requireUser, touchLink} from './auth'
import {ACCESS_KEY_SECONDS, DAY, LABEL_MAX, sizeText, UPLOAD_BATCH_BYTES, UPLOAD_BATCH_FILES, UPLOAD_FILE_MAX_BYTES, UPLOAD_MAX_BYTES, UPLOAD_PART_BYTES} from './limits'

/**
 * Access links: a signed-in user creates one per agent/machine and copies its URL. The code is the URL's fragment, so
 * no request URL carries it and no log has it. The agent reads agents.md from the URL, which says how to get the key.
 * The key is the user's JWT with `meta.link`; deleting the link revokes it (src/auth.ts).
 *
 *   POST   /api/v1/access-links {name?}   → {id, name, url}         (signed in, not with a key)
 *   GET    /api/v1/access-links           → {links}: agents' links and the apps you connected (src/connect.ts)
 *   DELETE /api/v1/access-links/<id>      revokes it: its keys stop working at once
 *   GET  /api/v1/access/agents.md#<code>                              (the code is the credential)
 *   POST /api/v1/access/key  <code>     → the key, text/plain
 *   GET  /api/v1/access/<code>/agents.md or /key (the old form) → 410, one line with the new form
 *
 * The /account page lists and revokes them. (teenybase's /api/v1/table/access_links/… works too, owner only.)
 */
export function accessRoutes(app: Hono<CloudEnv>) {
    app.post('/api/v1/access-links', async(c) => {
        const user = await requireUser(c)
        if (user.link) throw new HTTPException(403, {message: 'an access key cannot create access links'})
        const body = await jsonBody<{name?: unknown}>(c)
        const name = typeof body.name === 'string' ? body.name.slice(0, LABEL_MAX) : ''
        const code = randomCode()
        const id = crypto.randomUUID()
        await c.env.PRIMARY_DB.prepare('INSERT INTO access_links (id, owner_id, name, code_hash) VALUES (?, ?, ?, ?)')
            .bind(id, user.id, name, await sha256Hex(code)).run()
        return c.json({id, name, url: `${apiOrigin(c)}/api/v1/access/agents.md#${code}`})
    })

    app.get('/api/v1/access-links', async(c) => {
        const user = await requireUser(c)
        if (user.link) throw new HTTPException(403, {message: 'an access key cannot list access links'})
        const {results} = await c.env.PRIMARY_DB.prepare(`SELECT l.id, l.name, l.app, l.scope, l.created, l.last_used, o.username AS app_owner, f.name AS folder_name
                FROM access_links l LEFT JOIN users o ON o.id = l.app_owner LEFT JOIN drive_folders f ON f.id = l.scope AND f.owner_id = l.owner_id
                WHERE l.owner_id = ? ORDER BY l.created DESC`).bind(user.id)
            .all<{id: string, name: string | null, app: string | null, scope: string | null, created: string, last_used: string | null, app_owner: string | null, folder_name: string | null}>()
        return c.json({links: results.map(l => ({id: l.id, name: l.name || '', created: l.created, last_used: l.last_used,
            ...l.app ? {app: l.app, app_owner: l.app_owner, access: l.scope === '*' ? 'drive' : 'folder', folder: l.scope === '*' ? null : {id: l.scope, name: l.folder_name}} : {}}))})
    })

    app.delete('/api/v1/access-links/:id', async(c) => {
        const user = await requireUser(c)
        if (user.link) throw new HTTPException(403, {message: 'an access key cannot revoke access links'})
        const r = await c.env.PRIMARY_DB.prepare('DELETE FROM access_links WHERE id = ? AND owner_id = ?').bind(c.req.param('id'), user.id).run()
        if (!r.meta.changes) throw new HTTPException(404, {message: 'no such access link'})
        return c.json({deleted: c.req.param('id')})
    })

    app.get('/api/v1/access/agents.md', c => {
        const origin = apiOrigin(c)
        return c.text(agentsMd(origin, filesOrigin(c.env, origin)), 200, {'content-type': 'text/markdown; charset=utf-8', 'cache-control': 'no-store'})
    })

    app.post('/api/v1/access/key', async(c) => {
        const code = (await c.req.text()).trim()
        const link = await c.env.PRIMARY_DB.prepare('SELECT l.id, l.owner_id, u.email FROM access_links l JOIN users u ON u.id = l.owner_id WHERE l.code_hash = ? AND l.app IS NULL')
            .bind(await sha256Hex(code)).first<{id: string, owner_id: string, email: string}>()
        if (!link) throw new HTTPException(404, {message: 'unknown or revoked access link: send only the code, the part of the link after # (no # means the link was cut off)'})
        const key = await mintKey(c, {id: link.owner_id, email: link.email}, link.id, ACCESS_KEY_SECONDS)
        touchLink(c, link.id)
        return c.text(key, 200, {'cache-control': 'no-store'})
    })

    const moved = (c: Context<CloudEnv>) => c.text(`This link's format has changed: it is now ${apiOrigin(c)}/api/v1/access/agents.md#<code>, with the same code. Update it wherever you saved it.\n`, 410, {'cache-control': 'no-store'})
    app.get('/api/v1/access/:code/agents.md', moved)
    app.get('/api/v1/access/:code/key', moved)
}

function agentsMd(api: string, files: string): string {
    return `# threepipe cloud

Your access link ends in \`#<code>\`. Get your key with \`printf %s '<code>' | curl -sS --data-binary @- ${api}/api/v1/access/key\` and save it as \`TP_CLOUD_KEY=<key>\` in \`~/.config/threepipe-cloud/.env\`, readable only by you (\`chmod 600\`). The link, its code and the key are credentials: never print them, commit them or put them in shared folders like \`/tmp\`. In a \`.env\` file, keep the link in quotes: some parsers drop the part after \`#\`. Send the key with every request as \`Authorization: Bearer $TP_CLOUD_KEY\`. It acts as the user who made the link and is valid for ${ACCESS_KEY_SECONDS / DAY} days; get a new one the same way when it expires.

## Upload

- One file: \`PUT ${api}/api/v1/uploads/<prefix>/<path>\` with the file as the body (max ${sizeText(UPLOAD_MAX_BYTES)}). The answer is JSON with the public \`url\`.
- A bigger file (up to ${sizeText(UPLOAD_FILE_MAX_BYTES)}), to any URL that takes one file with PUT (here, the drive): in parts. \`PUT <url>?upload=start&size=<bytes>\` with the PUT's headers and no body answers \`{upload, part_size, part_count}\` (or the PUT's own answer when there is nothing to send); send each part, \`PUT <url>?upload=<upload>&part=<n>\` (n from 1, ${sizeText(UPLOAD_PART_BYTES)} each but the last), keep the \`etag\` of each answer, then \`PUT <url>?upload=<upload>&complete\` with the PUT's headers again and the body \`{"parts": [{"part": 1, "etag": "…"}, …]}\`: the answer is the PUT's. \`DELETE <url>?upload=<upload>\` drops the parts. The repository's \`npm run cloud:upload\` does this by itself.
- Replace a file only if nobody changed it since you read it: send \`If-Match: <the ETag header it was served with>\` (or \`If-None-Match: *\` to write only where there is no file yet); a 412 means it changed: read it again. Read it past the one-minute cache with any \`?query\`. \`s\`, \`b\`, \`p\`, one file per PUT.
- A folder: one \`POST ${api}/api/v1/uploads/<prefix>/<name>/\` (multipart), each file a part named by its path in the folder: \`-F "index.html=@index.html" -F "js/app.js=@js/app.js"\` (max ${sizeText(UPLOAD_BATCH_BYTES)} and ${UPLOAD_BATCH_FILES} files per request; \`s\`, \`b\`, \`p\`). The answer lists each file's \`url\`.
- A permanent folder (a glTF with its textures, an OBJ with its MTL): declare its files first, \`POST ${api}/api/v1/uploads/a/\` \`{"files": [{"path": "scene.gltf", "sha256": "<hex>", "size": <bytes>}, ...]}\`. The answer has its \`id\`, its \`url\` (\`${files}/a/<id>/\`) and the paths still \`missing\`; upload those to \`${api}/api/v1/uploads/a/<id>/\` as above (multipart), or one with \`PUT …/a/<id>/<path>\` and \`x-content-sha256\`. Only the declared files, with their size and sha256, go in; nothing is replaced. The same folder again: \`existed: true\`. A member declares up to 100 new folders a day (429). The repository's \`npm run cloud:upload -- <folder> a/ --folder\` does all of it.
- Say who made it (optional; staff see it on ${api}/files): \`x-upload-agent\` (e.g. \`Claude Code, Opus 5.5\`), \`x-upload-session\` (a link to your chat or transcript) and \`x-upload-note\` (what it is) on any upload, percent-encoded for text outside Latin-1.

| prefix | for | lifetime | overwrite | path |
|---|---|---|---|---|
| \`s\` | shares | until deleted | yes, owner | \`s/<slug>/<file path>\` |
| \`a\` | permanent assets (docs images, videos, models) | permanent | never | \`a/<file name>\`, send \`x-content-sha256: <hex sha256 of the file>\`; a folder \`a/<id>/<path>\` (above) |
| \`b\` | builds and previews of a PR or commit | kept until cleaned up | yes, owner | \`b/<repo>/<pr-123 or sha>/<file path>\` |
| \`p\` | permanent named pages | permanent | yes, owner | \`p/<name>/<file path>\` |

The first part of the path after \`s\`, \`p\` (and \`<repo>/<ref>\` after \`b\`) belongs to whoever uploads there first.
Files are served at \`${files}/<prefix>/<path>\`; a folder URL ending in \`/\` serves its \`index.html\`.

\`\`\`bash
set -a; . ~/.config/threepipe-cloud/.env; set +a
curl -sS -X PUT -H "Authorization: Bearer $TP_CLOUD_KEY" --data-binary @render.png ${api}/api/v1/uploads/s/my-render/render.png
curl -sS -H "Authorization: Bearer $TP_CLOUD_KEY" -F "index.html=@site/index.html" -F "app.js=@site/app.js" ${api}/api/v1/uploads/s/my-demo/
curl -sS -X PUT -H "Authorization: Bearer $TP_CLOUD_KEY" -H "x-content-sha256: $(sha256sum diagram.png | cut -d' ' -f1)" --data-binary @diagram.png ${api}/api/v1/uploads/a/diagram.png
\`\`\`

## Delete a file

\`DELETE ${api}/api/v1/uploads/<prefix>/<path>\` (your own \`s\`, \`b\`, \`p\` files).

## Findings (staff)

Bug write-ups, plans and notes go in \`s/report/<name>.md\` (an upload like any other). Staff list them with \`GET ${api}/api/v1/findings\` (path, url, size, date) and read one as text with \`GET ${api}/api/v1/findings/text/<path>\`; people search them on ${api}/findings.

## What is uploaded (staff)

People browse the files host on ${api}/files. \`GET ${api}/api/v1/folders\` lists the \`s\`, \`p\` and \`b\` folders, the newest first, 500 a page: one answer is not the whole list, so ask again with \`?after=<next>\` until \`next\` is \`null\` (\`?prefix=a\`: the \`a\` files and folders, in pages the same way: \`&after=<next>\`), \`GET ${api}/api/v1/folders/summary/<prefix>/<folder>\` says what is in one (files, size, kinds, the file to open, a picture), \`GET ${api}/api/v1/folders/list/<prefix>/<folder>\` lists its files.

## Drive

Your own files, private unless you share them (quota). Each upload is an **item** (a file, or a folder of files that belong together) with a fixed id; folders and names are labels you can change.

- Save a file: \`PUT ${api}/api/v1/drive/files?name=<name>&folder=<folder id>\` with the file as the body (no folder: the top). The answer is the item.
- A folder of files (a .gltf with its .bin and textures): \`POST ${api}/api/v1/drive/items\` \`{"name": "lamp", "entry": "lamp.gltf"}\`, then \`PUT ${api}/api/v1/drive/items/<id>/<relative path>\` for each file.
- List: \`GET ${api}/api/v1/drive?folder=<id>\`. By path: \`GET ${api}/api/v1/drive/resolve?path=/folder/name\`. New folder: \`POST ${api}/api/v1/drive/folders\` \`{"name", "parent"}\`.
- Rename, move, share: \`PATCH ${api}/api/v1/drive/items/<id>\` \`{"name"?, "folder"?, "visibility": "link" | "private"}\`. With \`link\`, the item's \`url\` works for anyone.
- Read a private item: \`POST ${api}/api/v1/drive/items/<id>/sign\` \`{"ttl": <seconds>}\` gives a URL ending in \`/\`; add the file path (relative files load too).
- Delete: \`DELETE ${api}/api/v1/drive/items/<id>\`. New id (old URLs stop working): \`POST ${api}/api/v1/drive/items/<id>/new-id\`.

## Sample assets

Free 3D models, environments, materials, images, files and more, each with its licence and credit (no key needed; browse them at ${api}/catalog).
Find them with \`GET ${api}/api/v1/catalog/assets?kind=model&tag=style:gothic&q=chair\` (the tags and facets in use: \`GET ${api}/api/v1/catalog/tags\`), one with \`GET ${api}/api/v1/catalog/assets/<source>/<name>\`, and load a file by its stable link \`${api}/api/v1/assets/<source>/<name>/<name>.<format>\` (\`?variant=&res=&lod=\`; without the last part, the default file, for one with no files next to it). Check \`license\` before using one in public work. Guide: https://threepipe.org/guide/asset-catalog.html
`
}
