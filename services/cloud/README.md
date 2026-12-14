# threepipe cloud

Accounts, access links for agents, uploads and the files host. [teenybase](https://github.com/teenybase/teenybase)
(`teenybase.ts`: users, auth, rules, admin panel, migrations) plus Hono routes (`src/`), on one Cloudflare Worker with
D1 and R2.

## Run locally

```bash
cd services/cloud
npm install
cp .dev.vars.example .dev.vars
npm run migrate        # generate and apply migrations to the local D1
npm run dev            # http://localhost:8787 (Swagger /api/v1/doc/ui, admin /api/v1/pocket/)
npm test               # end-to-end: starts the dev server, runs every flow, stops it
npm run test:unit      # unit tests (test/), no server
npm run typecheck
```

Files are served under `/_files/` locally; set `FILES_HOST` (wrangler vars) for `files.threepipe.org`.
Without a GitHub OAuth app, sign in at `/login` with any username and password (`DEV_LOGIN=true` in `.dev.vars`, local
only; a new username is signed up on the first try). teenybase's password routes (sign-up, login, change and reset
password) answer 404 without DEV_LOGIN: a password account with someone's email would be signed in to by their Google
or GitHub sign-in.

## Deploy

On threepipe's account (`account_id` in `wrangler.jsonc`), or your own after changing `account_id`, `routes`, the
bucket names and the URLs in `vars`:

```bash
npx wrangler login               # or CLOUDFLARE_API_TOKEN
npm run init-infra               # the R2 buckets of wrangler.jsonc that do not exist yet
cp .prod.vars.example .prod.vars # fill it in (secrets, OAuth apps, Turnstile)
npm run secrets-upload           # .prod.vars -> Worker secrets
npm run deploy                   # the first one creates the D1 database: commit the database_id it writes
```

- Domains: `cloud.threepipe.org` (API and pages) and `files.threepipe.org` (files host, `FILES_HOST`) are custom-domain
  `routes` in `wrangler.jsonc`, sent by `npm run deploy` (CI leaves them out, below). Locally (`teeny dev`) the Worker sees `http://localhost:8787`, and
  `FILES_HOST=` in `.dev.vars` serves files under `/_files/`. The samples bucket is served by R2 on `samples.threepipe.org` and `asset-samples.threepipe.org`,
  the e2e bucket on `e2e-snapshots.threepipe.org` (R2 custom domains, set in the dashboard).
- `.prod.vars` is the only copy of these values (Cloudflare and GitHub keep them write-only). Back it up after every
  change: `npm run secrets-backup` adds a version of the secret `cloud-prod-vars` in Google Secret Manager (GCP project
  `threepipe`; `gcloud auth login` first), and only if the live Worker accepts its `ADMIN_SERVICE_TOKEN`.
  `npm run secrets-restore` writes the latest version back to `.prod.vars`. With no backup, make new values: the
  database and files don't depend on them, but `JWT_SECRET`, `JWT_SECRET_USERS` and `ADMIN_JWT_SECRET` sign everyone out
  (agents fetch a new key from their access link), a new `ADMIN_SERVICE_TOKEN` also goes in the `cloud-deploy`
  environment on GitHub, a new `FILES_URL_SECRET` ends the signed drive URLs already given out, and the Turnstile, GitHub
  and Google values are copied or rotated in their dashboards. Then `npm run secrets-upload`.
- After the first deploy, migrations go through the Worker (`teeny deploy` calls its admin API with
  `ADMIN_SERVICE_TOKEN`), so later deploys need a token for this Worker only, no D1 access.
- CI (`.github/workflows/deploy-cloud.yml`, release-tools' `deploy.yml`): prod deploys when the `cloud` branch moves
  (`git push origin master:cloud`). The check runs the typecheck, the unit tests and the e2e suite with no secrets;
  Discord gets the approval link, a Claude review and the commits since the last deploy; the deploy runs
  `npm run deploy:ci` once a reviewer approves the `cloud-deploy` environment. Setup, once: the environment
  `cloud-deploy` with Palash as required reviewer, deployments from the `cloud` branch only, and two environment
  secrets, `CLOUDFLARE_API_TOKEN` (an account token: Specified Workers `threepipe-cloud`, Editor) and
  `ADMIN_SERVICE_TOKEN` (the one in `.prod.vars`); the repository secrets `DISCORD_WEBHOOK_URL`,
  `CLAUDE_REVIEW_FIRE_URL`, `CLAUDE_REVIEW_TOKEN` (as for releases). The workflow passes each secret by name: a reusable
  workflow gets an environment's secrets only when its caller passes them. `scripts/deploy-ci.sh` writes
  a `.prod.vars` with only that token and deploys (teenybase uploads secrets only when there is no Worker yet, so the
  others are never touched); it stops when there is no Worker.
- CI deploys with a copy of `wrangler.jsonc` without `routes`, because the token has no zone access: wrangler then leaves
  the domains as they are, and the script checks that both still answer. A new or changed domain is deployed by hand
  (`npm run deploy`). **When updating wrangler:** check that a deploy with no `routes` still does not remove the domains
  (`publishCustomDomains` in its source, and its release notes); if it does, the CI deploy takes both domains down.
- Sample assets: the catalog tables `threepipe_assets` and `threepipe_asset_links` are public to read with teenybase's table API (`GET /api/v1/table/threepipe_assets/select?where=…`) and written only with the admin token, by `scripts/sample-assets` (its README has the steps). Reads are cached at the edge for a day: a script that writes with the admin token calls `POST /api/v1/catalog/purge` when it is done (How files are stored and served, below). How to query them, a row's fields, the file layout and licences: [Sample Asset Catalog](https://threepipe.org/guide/asset-catalog.html) (`website/guide/asset-catalog.md`). Where the files go: the samples bucket keeps only the open-source samples threepipe's examples use and the models already there (Palash, 2026-12-10); every other copy (the catalog's third-party copies, the 3D Viewer's samples, Blender demos) goes to `a/` on the files host, one file as an `a/` file, a model of many files as an `a/` folder (`npm run cloud:upload -- <folder> a/ --folder`, How files are stored and served, below).
- Logs: Workers Logs and traces, and logpush to the account's Workers Logpush job; what needs a person is a
  `console.error` line starting with `[cloud]`. The worker's log lines show an access code and a signed URL's signature as `…`; Cloudflare's own request
  logs still record the full URL.

## Sign-in

- GitHub (`GITHUB_CLIENT_ID`/`_SECRET`) and Google (`GOOGLE_CLIENT_ID`/`_SECRET`; the Google button shows only when it is
  set). OAuth callback URLs: `https://cloud.threepipe.org/api/v1/table/users/auth/oauth/<github|google>/callback`.
  A Google sign-in with the email of an existing account signs in to that account.
- The handle (`users.username`, in every `d/<handle>/` URL) never changes. GitHub gives the login; a new Google account
  has none, so it picks one on its first visit ("Choose your handle", `POST /api/v1/handle`); until then every route but
  `/api/v1/me` answers 403 `{handle: true}` (`src/handle.ts`).
- Not Cloudflare yet: its profile has no email-verified flag, and accounts are linked by email.

## API

| Route | Who | What |
|---|---|---|
| `/api/v1/table/users/auth/...` | anyone | sign-up / login (password, local), GitHub and Google sign-in (`/api/v1/table/users/auth/oauth/<github\|google>`) |
| `GET /api/v1/sign-in-options`, `POST /api/v1/handle` `{handle}` | anyone / a new Google account | the sign-in buttons; pick the handle once |
| `POST /api/v1/access-links` `{name?}` | signed in | → `{id, name, url}`; the url is `/api/v1/access/agents.md#<code>`: the code is never sent in a URL, so no log has it. In a `.env` file, keep it in quotes |
| `GET /api/v1/access/agents.md` | anyone | instructions and the API for agents |
| `POST /api/v1/access/key` with the code as the body | the link | the user's JWT with `meta.link` (30 days); deleting the link revokes it |
| `GET /api/v1/access/<code>/agents.md`, `…/key` | anyone | the old form: 410, one line with the new form (same code) |
| `GET /api/v1/access-links`, `DELETE /api/v1/access-links/<id>` | signed in (not with a key) | your agents' links and connected apps; revoke one (its keys stop at once). teenybase's `/api/v1/table/access_links/…` works too |
| `PUT /api/v1/uploads/<prefix>/<path>` | signed in / key | upload one file (body), max 90 MB → `{url, path, size, sha256, etag, expires_at}` (`expires_at` is always null). `s b p`: `If-Match: <etag>` writes only over that version of the file, `If-Match: *` only over a file that is there, `If-None-Match: *` only where there is none (a removed file counts as none); else 412 |
| `POST /api/v1/uploads/<s\|b\|p>/<name>/` | signed in / key | many files in one multipart request (each part named by its path), max 40 MB and 500 files → `{files: [...]}` |
| `DELETE /api/v1/uploads/<prefix>/<path>` | owner (`s b p`), staff (all) | the path then answers 410 (a file of an `a/` folder goes only with its folder) |
| `POST /api/v1/uploads/a/` `{files: [{path, sha256, size}]}` | signed in / key | declare an `a/` folder → `{id, url, path, files, size, missing, existed}`: `id` is the first 16 hex of the sha256 of its manifest (64 bits), `missing` the paths still to upload (`existed` when none is). Another manifest with the same id: 409; a removed folder: 410 |
| `POST /api/v1/uploads/a/<id>/` (multipart), `PUT /api/v1/uploads/a/<id>/<path>` + `x-content-sha256` | signed in / key | the files of a declared folder: only the paths of its manifest, each with the manifest's size and sha256 (else 400); a file that is there answers `existed` and is never written over |
| `DELETE /api/v1/uploads/a/<id>/` `?reason=` | staff | removes the whole folder: every file answers 410 with the reason → `{files, removed_now, remaining}`; 2000 files per request, so DELETE again while `remaining` > 0, or to finish a removal that was cut short (it writes the tombstones still missing and purges again) |
| `GET /api/v1/drive?folder=<id>`, `GET /api/v1/drive/resolve?path=/a/b` | owner / app key | list a folder, find by path |
| `POST/PATCH/DELETE /api/v1/drive/folders[/<id>]` | owner / app key | folders (labels with fixed ids) |
| `PUT /api/v1/drive/files?folder=&name=` | owner / app key | save a file: a new item |
| `POST /api/v1/drive/items`, `PUT /api/v1/drive/items/<id>/<path>` | owner / app key | a folder item (gltf + bin + textures), file by file |
| `GET/PATCH/DELETE /api/v1/drive/items/<id>` `{name?, folder?, visibility?}` | owner / app key | read, rename, move, share (`link`) or hide (`private`), delete |
| `POST /api/v1/drive/items/<id>/sign` `{ttl?}`, `…/new-id` | owner / app key | signed URL of the whole item; a new id (old URLs stop working) |
| `/drive`, `/reports`, `/account` | browser | the drive, reports (with project settings) and Apps & keys pages (one look, `src/page/ui.css`: the clean mode of the tweakpane plugin, light and dark) |
| `GET /api/v1/me` | signed in (not app keys) | handle, name, role, drive use and quota (the pages' side bar) |
| `GET /api/v1/connect?return=<app url>` | browser | "Sign in with threepipe" for apps (below) |
| `PUT /api/v1/buckets/<samples\|e2e>/<path>` + `x-content-sha256` | staff | write-once upload to the samples / e2e snapshot bucket (R2 serves them on `SAMPLES_URL` / `E2E_URL`); e2e paths are `blobs/<sha256><ext>` |
| `POST /api/v1/buckets/<samples\|e2e>/missing` `{paths}` | staff | which of up to 500 paths are not there yet |

| Prefix | Lifetime | Overwrite | Path |
|---|---|---|---|
| `s` | until deleted | owner | `s/<slug>/…` |
| `a` | permanent | never (`x-content-sha256` required) | `a/<hash8>/<name>`; a folder `a/<id>/<path>` (below) |
| `b` | until cleaned up | owner | `b/<repo>/<pr or sha>/…` |
| `p` | permanent | owner | `p/<name>/…` |

The first segment (`b`: `<repo>/<ref>`) belongs to whoever uploads there first; `d/<handle>` belongs to the user with
that username (it can't be changed). Roles (`member`, `staff`, `admin`) are set by an admin on `users.role`.

## Projects and reports

Report a Problem / feedback for any threepipe app (`src/projects.ts`, `src/reports.ts`). Any member creates up
to 5 projects (slugs starting with `threepipe` are for staff) and adds members as `reader` or `manager`. Members read the
reports on `/reports` (signed in) or through the API.

| Route | Who | What |
|---|---|---|
| `POST /api/v1/projects` `{slug, name}`, `GET /api/v1/projects` | signed in | create, list mine |
| `GET /api/v1/projects/<slug>` | reader | name, your role, owner, whether a Discord webhook is set |
| `PATCH /api/v1/projects/<slug>` `{name?, discord_webhook?}` | manager | a Discord card per report (no user text on it) |
| `GET/POST /api/v1/projects/<slug>/members`, `DELETE …/members/<username>` | reader / manager | members |
| `POST /api/v1/projects/<slug>/reports` | anyone | `Idempotency-Key`; signed in (cookie or key) or `cf-turnstile-response`; JSON or multipart (`report` + up to 3 `file`s) → `{id}` (`R-XXXXXX`) |
| `GET …/reports?status=&type=&q=&before=`, `GET …/reports/<id>`, `…/image`, `…/files/<i>` | reader | list, read |
| `PATCH …/reports/<id>` `{status?, note?}`, `DELETE …/reports/<id>` | manager | the row stays as a tombstone |

The server redacts every field again (query strings, tokens, home-folder user names, other emails). Daily caps per sender
(user id, or a keyed hash of the IP), per project and in total (`REPORTS_*` vars). Anonymous reports need Turnstile
(`TURNSTILE_SECRET`, solved on `TURNSTILE_HOSTNAMES`); signed-in senders skip it.

## Limits

All in `src/limits.ts`: constants (a change is a deploy). agents.md quotes them; `@threepipe/plugin-cloud` keeps a copy of
the report limits (`LIMITS`). Request rates are the `ratelimits` bindings in `wrangler.jsonc` (below).

One user can have other limits: an admin adds a row to `user_limits` (admin panel, or `POST /api/v1/table/user_limits/insert`
with the admin token) with `user_id` and any of `drive_quota` (bytes), `projects` and `reports_daily`; a column left
empty keeps the role's limit, and `note` says why. Users can't read or change the table (it is not in `users`, whose
rows they can edit).

| What | Limit |
|---|---|
| A file upload (uploads, drive, staff buckets) | 90 MB per request |
| Many files in one upload (`POST`, s/ b/ p/) | 40 MB and 500 files per request |
| Files in one drive item | 500 |
| An `a/` folder | 5000 files, a manifest of 1 MB; 90 MB per file |
| `s/` share | until deleted (shares expired after 7 days until 2026-12-04; `?ttl=` is ignored) |
| `b/` build | kept until cleaned up |
| Drive quota | 1 GB members, 50 GB staff and admins |
| Signed drive URL | 1 hour by default, up to 7 days |
| Listing a folder | 1000 folders and 1000 items |
| Access key / app key | 30 days / 24 hours |
| Projects a member owns | 5 (staff: any) |
| A report | JSON 5 MB, screenshot 3 MB, text 10 000 characters, log 500 lines of 1000, environment 8 KB, context 16 KB, 3 files and 10 MB together |
| Reports in 24 hours | 100 per sender, 10000 per project, 50000 in all, 20 GB of files in all |

Request rates (`src/rateLimit.ts`, Workers Rate Limiting bindings in `wrangler.jsonc`): requests per minute, counted in
each Cloudflare location and approximate. Answers from the edge cache never run the Worker and never count. The admin
token (`ADMIN_SERVICE_TOKEN`, the admin panel) has no limit, so the catalog scripts send it on reads too.
`RATE_LIMITS` (wrangler vars) is `log`: a request over a limit gets a `rate_limit` log line (Workers Logs) and goes
through. `enforce` answers it with `429`, `Retry-After: 60` and `no-store`.

| Binding | Counts | Per | Limit / minute |
|---|---|---|---|
| `FILES_RL` | the files host | IP (an IPv6 /64) | 600 |
| `PUBLIC_DB_RL` | anonymous requests to `/api/` (the table API, the catalog) | IP | 120 |
| `USER_RL` | signed-in requests to `/api/` (cookie or key) | user | 600 |
| `STAFF_RL` | staff and admins, after their `USER_RL` | user | 5400 (6000 in all) |
| `AUTH_RL` | sign-in (`/auth/oauth/*`), `POST /api/v1/access/key` (as well as the above) | IP | 20 |
| `REPORT_RL` | `POST /api/v1/projects/<slug>/reports` (as well as the above) | user, or IP | 10 |

## Uploading from the repository

- `npm run cloud:upload -- <file or folder> <remote path>`: any file or folder (skips dotfiles, `node_modules` and what
  `.gitignore` excludes). `drive:/<folder>/` as the remote path makes it one private item in that folder of your drive.
- `npm run cloud:upload -- <folder> a/ --folder`: the folder as one permanent `a/` folder (declares its manifest, uploads
  the files the cloud does not have yet, many per request) and prints its URL, `https://files.threepipe.org/a/<id>/`.
  Run again, it uploads only what is missing: nothing once the folder is complete.
- `npm run cloud:upload-preview -- pr-<n>`: uploads an already built tree (run `npm run build:all` first; that one only
  builds) to `b/threepipe/pr-<n>/` and prints the link.

Key: `TP_CLOUD_KEY` from the environment or `~/.config/threepipe-cloud/.env` (where agents.md says to save it); API: `TP_CLOUD_API`. See `scripts/cloud-upload.mjs`.

## Sign in with threepipe (apps)

An app served from the files host (`p/<name>/`, `d/<handle>/<app>/`, `b/…`, `s/…`) or from `localhost:<port>` while it
is developed can save to the user's drive. There is nothing to register: the app is identified by where it is served from.

1. The app sends the user to `/api/v1/connect?return=<its page url>` (`&access=drive` asks for the whole drive).
   `localhost` and `*.localhost` pages are allowed too, for development.
2. Signed out: the page offers GitHub or Google sign-in. The first time: a consent page names the app, who serves it, and the folder.
3. On Allow, the user comes back to `<return>#tp_cloud_key=…&tp_cloud_user=…&tp_cloud_folder=…&tp_cloud_api=…`.
   Once allowed, step 1 redirects straight back with a new key (no screen).
4. The key (24 h) works only on the drive routes, inside the app's folder `Apps/<app>` (made on the first approval;
   `tp_cloud_folder` is its id; the user may rename or move it) and below, or the whole drive (`*`). The grant is an
   `access_links` row; deleting it revokes the app, and a new approval finds the same folder again.

Pages on the files host run sandboxed (no cookies or storage), so the app gets the key again on each load:

```js
const p = new URLSearchParams(location.hash.slice(1))
const key = p.get('tp_cloud_key')
if (key || p.get('tp_cloud_error')) history.replaceState(null, '', location.pathname + location.search)
else location.href = 'https://cloud.threepipe.org/api/v1/connect?return=' + encodeURIComponent(location.href)
// then: fetch(`${p.get('tp_cloud_api')}/api/v1/drive/files?name=scene.glb`, {method: 'PUT', headers: {Authorization: 'Bearer ' + key}, body})
```

## How files are stored and served

- R2 key = the URL path. Owner, deletion and visibility are in the object's custom metadata, so serving is one
  R2 read and never touches D1 (`src/files.ts`). HTML and SVG get a `sandbox` CSP.
  A `.md` file opened in a browser renders to a page that runs no script (`src/markdown.js`, from ij-share; up to
  2 MB); curl and agents get the file as it is, and `?raw=1` shows it raw.
- Drive (`src/drive.ts`): each upload is an item, R2 keys `d/<handle>/<item id>/<name at upload | relative path>`
  that never change; folders and names are D1 labels (rename/move = one row; a path is one recursive query). A private
  item is read through `files…/t/<exp>.<hmac>/d/<handle>/<item>/…` (covers the whole item, so relative files load; no
  lookup); a `link` item at its URL by anyone (the id cannot be guessed). Visibility is on the objects too. Quota per role.
- `s/ b/ p/ a/` uploads: one D1 read per request (one query: the user, its limits, the key's link, so revoking works
  at once, and who owns the scope `s/<slug>`, `p/<name>`, `b/<repo>/<ref>`, table `scopes`), and a D1 write only to claim
  a new scope (one insert; of two first claims one wins). A scope stays its first owner's. No row per file: the owner
  and deletion are on the R2 object. Folders go many files per request (`POST`, multipart), like ij-share. A link's
  `last_used` is written at most once a day. Nothing expires: `s/`, `b/` and `p/` stay until deleted (until
  2026-12-04 shares expired after 7 days, and an R2 rule removed `s/` after 30; both are gone).
- `a/` folders (`src/assetFolders.ts`): a sealed, content-addressed folder of files that belong together (a glTF with its
  textures, an OBJ with its MTL, a 3D tileset). Its manifest is the sorted lines `<path>\t<sha256>\t<size>\n` (sorted by
  the UTF-8 bytes of the path; paths NFC, checked like every upload path); its id the first 16 hex of the manifest's
  sha256; its files `a/<id>/<path>`, the source's layout. The client declares the manifest (`POST /api/v1/uploads/a/`),
  then uploads the files it lists. The manifest is the folder's row in `scopes` (scope `a/<id>`, owner who declared it,
  column `manifest`), so every folder request reads it with the user in the one D1 query, and a new folder is one
  insert; no row per file. Sealed: a path outside the manifest is refused, every file must have the manifest's size and
  sha256, nothing is written over (R2 `If-None-Match: *`). Anyone signed in may upload a missing file of a declared
  folder (only the manifest's bytes go in). Declaring the same manifest again lists what is missing (an R2 list per 1000
  files). An id has 16 hex characters (`ASSET_FOLDER_ID_HEX`, 64 bits: two folders share one with a chance of about
  n²/2^65, 3e-8 at a million folders), an `a/` file's short hash 8, so a file and a folder never share a prefix. A
  staff removal writes a tombstone at every path of the manifest (uploaded or not), 2000 per request
  (`ASSET_FOLDER_REMOVE_BATCH`; `remaining` says how many are left: DELETE again), and purges the tag `a/<id>` each time.
- `files` (D1) lists the files of drive items (quota, item listing) and the staff buckets.
- Deleting writes a tombstone object at the path (410). Drive items are deleted for real.
- Edge cache (Workers Cache, `cache` in `wrangler.jsonc`, deployed only: `teeny dev` has none): Cloudflare serves a stored
  response without running the Worker. Its key is the path and query, not the host or the cookie, so every response
  without `Cache-Control` gets `private`, and every response it may store gets `Vary: Host` (`src/cache.ts`). Each deploy
  starts with an empty cache (the Worker version is in the key).

  | What | Browser (`Cache-Control`) | Edge (`Cloudflare-CDN-Cache-Control`) | `Cache-Tag` |
  |---|---|---|---|
  | `a/` files | a year, immutable | the same | `a/<hash>/<name>`; a folder's files `a/<id>` |
  | `s/ b/ p/` files | `public, max-age=60` | `max-age=60` | the scope: `s/<slug>`, `p/<name>`, `b/<repo>/<ref>` |
  | a 404 or 410 there | `no-store` | `max-age=60` | the scope |
  | `d/`, `t/` (drive) | `private` | not stored | |
  | `.md` files | + `Vary: Accept, Sec-Fetch-Dest` (a browser gets the rendered page) | | |
  | catalog reads (`/api/v1/table/threepipe_asset*`, anonymous) | `public, max-age=60` | `max-age=86400, stale-while-revalidate=3600` | `catalog` |
  | everything else without its own `Cache-Control` | `private` | not stored | |

  A catalog write purges `catalog`, except writes with the admin token: the importer writes in batches, and calls
  `POST /api/v1/catalog/purge` (the admin token, or a signed-in admin) once at the end. Cloudflare allows 5 purges a minute
  (a burst of 25) per account for Workers Cache, so uploads and deletes don't purge: a changed file shows within a
  minute. Only a staff removal of an `a/` file or folder (kept a year) purges its tag. A failed purge is a `[cloud] cache purge failed` log line.
- Requests with the session cookie that change something must come from the API's own origin (CSRF; `src/auth.ts`).
  Access and app keys are checked against their link on our routes and can't use teenybase's; app keys only the drive.
