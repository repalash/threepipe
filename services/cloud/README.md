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
npm run build:samples  # the /catalog page's scripts (threepipe and two plugins built from this checkout): `npm ci` at the root first
```

`npm run dev` and `npm test` run `build:samples` first when `samples-lib/` has not been built; run it again after changing
threepipe, `plugins/extra-importers`, `plugins/webgi-plugins` or `examples/_render-model/studio.ts`. `npm run migrate`
(`teeny deploy --local`) sends the migrations to whatever answers on `localhost:8787`, another worktree's dev server too:
stop that one first, or set `TEENY_DEV_PORT`.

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
npm run init-infra               # the R2 buckets of wrangler.jsonc that do not exist yet, and the cloud bucket's rule parts-staging (.parts/ cleared after a day)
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
  (`git push origin master:cloud`; also when only the studio, or what the /catalog page's scripts are built from, changed). The check runs
  the `npm ci` of the repository and the studio, the studio's typecheck and unit tests, `build:samples`, the typecheck, the unit tests and the e2e suite with no secrets; the install
  step builds the scripts again before the secrets are set, and the deploy uploads them as the Worker's static assets;
  Discord gets the approval link, a Claude review and the commits since the last deploy (the review is also a comment
  on the PR that merged the deployed commit, and the notify job's log names its session: AGENTS.md); the deploy runs
  `npm run deploy:ci` once a reviewer approves the `cloud-deploy` environment. Setup, once: the environment
  `cloud-deploy` with a required reviewer, deployments from the `cloud` branch only, and two environment
  secrets, `CLOUDFLARE_API_TOKEN` (an account token: Specified Workers `threepipe-cloud`, Editor) and
  `ADMIN_SERVICE_TOKEN` (the one in `.prod.vars`); the repository secrets `DISCORD_WEBHOOK_URL`,
  `CLAUDE_REVIEW_FIRE_URL`, `CLAUDE_REVIEW_TOKEN` (as for releases). The workflow passes each secret by name: a reusable
  workflow gets an environment's secrets only when its caller passes them. `scripts/deploy-ci.sh` writes
  a `.prod.vars` with only that token and deploys (teenybase uploads secrets only when there is no Worker yet, so the
  others are never touched); it stops when there is no Worker.
- CI deploys with a copy of `wrangler.jsonc` without `routes`, because the token has no zone access: wrangler then leaves
  the domains as they are, and the script checks that those that answered before still do. A new domain is added by hand once the
  Worker that serves it is deployed: in the dashboard (the Worker, Settings, Domains & Routes), or with `npm run deploy`. **When updating wrangler:** check that a deploy with no `routes` still does not remove the domains
  (`publishCustomDomains` in its source, and its release notes); if it does, the CI deploy takes the domains down.
- After a change in the dashboard (a secret, a domain), wrangler compares the Worker with `wrangler.jsonc` before it uploads.
  Below 4.156.2 it reads the routes and domains for that, which the CI token may not: the deploy stops with "Unable to
  fetch bindings, routes, or services metadata", after the migrations are applied. Keep wrangler at 4.156.2 or later. The
  deploy keeps secrets; a plain variable set only in the dashboard is removed, so those go in `wrangler.jsonc`.
- **Light Studio** (`apps/photo-studio`) is served by this Worker at `studio.threepipe.org` (`STUDIO_HOST`, `src/studio.ts`): the same
  `build:samples` builds it into `samples-lib/studio/`. It is an origin of its own, where nothing of the API answers, so the studio
  has the key to its own folder and never the session cookie. Another app of ours goes the same way: a host, a folder in
  `samples-lib/`, and its page in `OWN_APPS`. Locally it is http://studio.localhost:8787.
- **Threepipe factory** (`apps/factory`) goes that way at `factory.threepipe.org` (`FACTORY_HOST`; locally http://factory.localhost:8787).
  Its key may also use the routes of projects and the factory (`assertProjects`, `src/auth.ts`), as a person: see Threepipe factory below.
- The /catalog page's scripts: threepipe, `@threepipe/plugins-extra-importers`, `@threepipe/webgi-plugins`, the material
  studio (`examples/_render-model/studio.ts`) and the Draco, Basis and meshopt decoders (from the lockfile's `three`) are
  built from the deployed commit by `npm run build:samples` (`scripts/build-samples.mjs`, into `samples-lib/`) and uploaded
  with the Worker as its static assets (`assets` in `wrangler.jsonc`, binding `ASSETS`, `run_worker_first`: only the Worker
  serves them, at `/catalog/lib/<name>-<hash>` on the API host). `npm run deploy` builds them first; CI builds them in its
  check and install steps (the repository's `npm ci` too), and `deploy:ci` stops when `samples-lib/` is not from the commit
  it deploys. So the page, on the origin with the session cookie, runs no code from a CDN or an upload.
- The asset catalog: browse it at `/catalog` (public; `/samples`, its name before 2026-12-20, redirects there). Anyone reads the catalog through `/api/v1/catalog/…` (below, `src/catalog.ts`). An asset is a kind (the viewer that shows it: `model`, `material`, `environment`, `texture`, `page`, `animation`, `link`, `image`, `file`, `preset`; a `preset` is a json file of settings an app applies, `metadata.preset` `{app, type}`; an `animation` is a skeletal clip: it has its skeleton's `rig:` tag, as the models it plays on do, and one `preview_on` link to the model its preview uses; an `image` is a picture in a browser image format, its files other sizes of it or, with `metadata.frames` `{count, fps}`, a sequence's frames in order (up to 1,000); a `file` is anything else to download, its `format` the extension of its url and `metadata.view` how a browser shows it, set by the Worker: text, markdown, pdf, video, audio or download. The /catalog page shows an image's picture zoomable and plays a sequence; it shows a file's text as text (never run), a PDF framed from the files host, video and audio natively), a source (who made it: `threepipe`, `poly-haven`, ...), a status, tags (facets `prefix:value`), files, links to other assets, and a licence with its credit; it is named `<source>/<name>`. The vocabulary (kinds, statuses, link relations, sources, the facets of `scripts/sample-assets/facets.mjs` and the open ones `rig:` and `kit:`) and the rules of a write are in `src/catalogRules.ts` (an image's and a file's in `scripts/sample-assets/kind-files.mjs`, shared with the scripts): every URL an absolute http(s) URL, the licence an SPDX expression, authors `{name, role, kind, url?, credit?}`, tags trimmed and lower case, a file's `format` the extension of its loader (`variant`: draco, ktx2, ...), exactly one default file (the asset's `url`). Its tables (`threepipe_assets`, one row per asset; `threepipe_asset_files`; `threepipe_asset_tags`; `threepipe_asset_parts`, the textures inside a model's file; `threepipe_asset_links`) are written only with the admin token or a staff member's key (an admin's too), by `scripts/sample-assets` (its README has the steps) through `POST /api/v1/catalog/assets` (and removed with `DELETE`); their teenybase table API is admin-only. A stable link to an asset's file, `GET /api/v1/assets/<source>/<name>[?format=&variant=&res=&lod=&version=]`, redirects (302) to wherever the file is, so links keep working when a file moves (for example when threepipe starts hosting a file it links to); each request, a miss too, is counted in Workers Analytics Engine (dataset `threepipe_asset_hits`, binding `ASSET_HITS`; blobs: key, format, res, lod, country, variant, version, result `ok`, `no-asset` or `no-file`) and is not stored at the edge. Anonymous reads are cached at the edge for a day (tag `catalog`): a script that writes with the admin token calls `POST /api/v1/catalog/purge` when it is done (How files are stored and served, below). Deploying the catalog schema of 2026-12-10 over the table of before (`set_name`, kinds `hdri`, `scene`, `texture`), from the repository root: (1) right before the deploy, `npm run assets -- migrate-schema --export tmp/catalog-prod-<date> --token-file <.prod.vars>` saves every row and link (read-only; with the admin token its reads are neither edge-cached nor rate-limited), and nothing may write the catalog until (3); (2) `npm run deploy` renames `set_name` to `source` keeping its values (`lastName` in teenybase.ts) and adds the columns and tables; (3) `npm run assets -- migrate-schema --from tmp/catalog-prod-<date> --apply --purge --token-file <.prod.vars>` writes the assets in the new shape (kinds, sources, the embedded textures as parts of their models, the links by the new keys), removes the rows it replaced and reads every asset back. Between (2) and (3) the page shows the old kinds and a list's next pages fail (rows without a `key` have no cursor). The key has no CHECK against source and name: teenybase 0.1.1 adds a column before it renames another in the same migration, so such a check fails the deploy (`no such column: source`). How to query them, a row's fields, the file layout and licences: [Sample Asset Catalog](https://threepipe.org/guide/asset-catalog.html) (`website/guide/asset-catalog.md`). Where the files go: the samples bucket keeps only the open-source samples threepipe's examples use and the models already there (Palash, 2026-12-10); every other copy (the catalog's third-party copies, the 3D Viewer's samples, Blender demos) goes to `a/` on the files host, one file as an `a/` file, a model of many files as an `a/` folder (`npm run cloud:upload -- <folder> a/ --folder`, How files are stored and served, below).
- Logs: Workers Logs and traces, and logpush to the account's Workers Logpush job; what needs a person is a
  `console.error` line starting with `[cloud]`. The worker's log lines show an access code and a signed URL's signature as `…`; Cloudflare's own request
  logs still record the full URL.

## Sign-in

- GitHub (`GITHUB_CLIENT_ID`/`_SECRET`) and Google (`GOOGLE_CLIENT_ID`/`_SECRET`; the Google button shows only when it is
  set). OAuth callback URLs: `https://cloud.threepipe.org/api/v1/table/users/auth/oauth/<github|google>/callback`.
  A Google sign-in with the email of an existing account signs in to that account.
- The handle (`users.username`, in the `d/<handle>/` URLs) is picked once. GitHub gives the login; a new Google account
  has none, so it picks one on its first visit ("Choose your handle", `POST /api/v1/handle`); until then every route but
  `/api/v1/me` answers 403 `{handle: true}` (`src/handle.ts`). An account made in one of our own apps has a random one
  (`user-k3x9q2mf`) and may pick another once, on `/account`. A drive item keeps the handle it was made
  under (`drive_items.handle`), so its files and links stay where they are.
- Not Cloudflare yet: its profile has no email-verified flag, and accounts are linked by email.

## API

| Route | Who | What |
|---|---|---|
| `/api/v1/table/users/auth/...` | anyone | sign-up / login (password, local), GitHub and Google sign-in (`/api/v1/table/users/auth/oauth/<github\|google>`) |
| `GET /api/v1/sign-in-options`, `POST /api/v1/handle` `{handle}` | anyone / a new Google account | the sign-in buttons; pick the handle once (a random one counts as not picked) |
| `POST /api/v1/access-links` `{name?}` | signed in | → `{id, name, url}`; the url is `/api/v1/access/agents.md#<code>`: the code is never sent in a URL, so no log has it. In a `.env` file, keep it in quotes |
| `GET /api/v1/access/agents.md` | anyone | instructions and the API for agents |
| `POST /api/v1/access/key` with the code as the body | the link | the user's JWT with `meta.link` (30 days); deleting the link revokes it |
| `GET /api/v1/access/<code>/agents.md`, `…/key` | anyone | the old form: 410, one line with the new form (same code) |
| `GET /api/v1/access-links`, `DELETE /api/v1/access-links/<id>` | signed in (not with a key) | your agents' links and connected apps; revoke one (its keys stop at once). teenybase's `/api/v1/table/access_links/…` works too |
| `PUT /api/v1/uploads/<prefix>/<path>` | signed in / key | upload one file (body), max 90 MB (a bigger one in parts, below) → `{url, path, size, sha256, etag, expires_at}` (`expires_at` is always null). `s b p`: `If-Match: <etag>` writes only over that version of the file, `If-Match: *` only over a file that is there, `If-None-Match: *` only where there is none (a removed file counts as none); else 412 |
| `PUT <url>?upload=start&size=<bytes>`, `PUT <url>?upload=<upload>&part=<n>`, `PUT <url>?upload=<upload>&complete` `{parts: [{part, etag}]}`, `DELETE <url>?upload=<upload>` | as the PUT | a file over 90 MB (up to 1 GB) to any URL that takes one file with PUT (uploads, `a/` folder files, the drive, the staff buckets): start (the PUT's headers and checks, no body) → `{upload, part_size, part_count}` or the PUT's answer when there is nothing to send; each part (50 MB but the last) → `{part, etag}`; complete (the PUT's headers again) → the PUT's answer; DELETE drops the parts (404 for an id that is not one of your uploads; a drop of an upload already dropped or completed answers 200 and leaves the file). R2 joins them into `.parts/<user>/<id>` (never served), which the complete writes to the file as a PUT writes its body (same conditions, sha256 checked by R2), then deletes (src/parts.ts) |
| `POST /api/v1/uploads/<s\|b\|p>/<name>/` | signed in / key | many files in one multipart request (each part named by its path), max 40 MB and 500 files → `{files: [...]}` |
| `DELETE /api/v1/uploads/<prefix>/<path>` | owner (`s b p`), staff (all) | the path then answers 410 (a file of an `a/` folder goes only with its folder) |
| `POST /api/v1/uploads/a/` `{files: [{path, sha256, size}]}` | signed in / key | declare an `a/` folder → `{id, url, path, files, size, missing, existed}`: `id` is the first 16 hex of the sha256 of its manifest (64 bits), `missing` the paths still to upload (`existed` when none is). Another manifest with the same id: 409; a removed folder: 410. A member declares up to 100 new folders a day (429); staff any |
| `POST /api/v1/uploads/a/<id>/` (multipart), `PUT /api/v1/uploads/a/<id>/<path>` + `x-content-sha256` | signed in / key | the files of a declared folder: only the paths of its manifest, each with the manifest's size and sha256 (else 400); a file that is there answers `existed` and is never written over |
| `DELETE /api/v1/uploads/a/<id>/` `?reason=` | staff | removes the whole folder: every file answers 410 with the reason → `{files, removed_now, remaining}`; 2000 files per request, so DELETE again while `remaining` > 0, or to finish a removal that was cut short (it writes the tombstones still missing and purges again) |
| `GET /api/v1/drive?folder=<id>`, `GET /api/v1/drive/resolve?path=/a/b` | owner / app key | list a folder (with `&usage=1` also `usage` `{used, quota}` of the whole drive, which reads every file's row), find by path |
| `POST/PATCH/DELETE /api/v1/drive/folders[/<id>]` | owner / app key | folders (labels with fixed ids) |
| `PUT /api/v1/drive/files?folder=&name=` | owner / app key | save a file: a new item |
| `POST /api/v1/drive/items`, `PUT /api/v1/drive/items/<id>/<path>` | owner / app key | a folder item (gltf + bin + textures), file by file. `If-Match: <etag of the GET>` writes only over the version that was read (else a 412) |
| `GET/PATCH/DELETE /api/v1/drive/items/<id>` `{name?, folder?, visibility?}` | owner / app key | read, rename, move, share (`link`) or hide (`private`), delete |
| `POST /api/v1/drive/items/<id>/sign` `{ttl?}`, `…/new-id` | owner / app key | signed URL of the whole item; a new id (old URLs stop working) |
| `POST /api/v1/invites` `{uses?, days?, note?}` | staff | → `{id, url, …}`; the url is `/invite#<code>` (the code in the fragment, as for access links). Every invite gives a 10 GB drive; `uses`: sign-ups (default 1), `days` until it expires (none: never); no caps |
| `GET /api/v1/invites`, `DELETE /api/v1/invites/<id>` | staff | every invite with its `used` of `uses`; revoke one (no more sign-ups; the space it gave stays) |
| `POST /api/v1/invites/redeem` `{code}` | signed in (not with a key) | → `{status: "redeemed" \| "already", drive: {quota}}`; 404 unknown, 410 revoked, expired or used up. The `/invite` page sends it |
| `/invite#<code>` | browser | an invite: sign in (the code waits in the tab's sessionStorage during the sign-in), then it is redeemed and the new space shown |
| `GET /api/v1/findings[?deleted=1]`, `GET /api/v1/findings/text/<path>` | staff (session or key) | the files under `s/report/` (bug write-ups, plans, notes: `src/findings.ts`), newest first; one as text (text files up to 2 MB, with its ETag) |
| `GET /api/v1/folders?after=`, `…?prefix=a&after=` | staff (session or key) | the upload folders on the files host, **in pages** (since #444; before, one answer had them all): one request is not the whole list, so ask again with `after=<next>` until `next` is `null`. The `s/`, `p/` and `b/` folders with their owner, the last claimed first, 500 a page (`src/fileList.ts`: one D1 query of `scopes`); with `prefix=a` the `a/` files and folders by id, with their summaries (`names`: files of the same bytes, which share an id), about 1000 files a page → `{folders, next}` |
| `GET /api/v1/folders/summary/<folder>`, `GET /api/v1/folders/list/<folder>?cursor=` | staff (session or key) | what is in a folder: files, size, newest upload, kinds, the file to open and a picture (`src/folderSummary.ts`; `more` when it has over 10,000 files); its files, 1000 a page |
| `/drive`, `/reports`, `/files`, `/findings`, `/account` | browser | the drive, reports (with project settings), files (staff: a gallery of what is on the files host), findings (staff: search the `s/report/` files) and Apps & keys pages (one look, `src/page/ui.css`: the clean mode of the tweakpane plugin, light and dark) |
| `/loader.svg`, `/logo-outline.svg` | anyone | the pages' loading state: the logo that fills (`UI.wait(text)` in `src/page/ui.client.js`, for every list and panel that is read; use it for new ones), and what a card has until its picture is there. The catalog's live view has the logo in 3D (`showLogo3D` of threepipe) once threepipe is loaded |
| `/catalog` | anyone | the asset catalog to browse, search and filter (kind tabs; source, licence, sort and the facets in the side bar), with a live 3D view of an asset and the textures inside models on the Textures tab (`src/catalogPage.ts`; its scripts from `/catalog/lib/`, built with the Worker, so its own content-security policy). `/samples` and `/samples/…` redirect (301) to `/catalog…` |
| `GET /api/v1/catalog/assets?kind&source&status&commercial&attribution&tag&not_tag&key&q&order&cursor&limit&count` | anyone | catalog cards (no metadata) → `{items, next, total?}`: `kind` model, material, environment, texture, page, animation, link, image or file, `source` who made it, `status` ok by default (or wip, broken; hidden, pending and all for admins), `tag` repeats (all of them), `not_tag` (none of them), `key` (`<source>/<name>`, up to 100), `q` in the label or name, or a whole tag or facet value (`q=gothic` finds `style:gothic`), `order` name, created, size, triangles (`-` for descending), `limit` up to 100 (50), `cursor` the `next` of the last page, `count=1` adds the number of matches |
| `GET /api/v1/catalog/assets/<source>/<name>`, `…/files` | anyone | one asset with its metadata, files (the default first), tags, parts (the textures in its file) and links (`uses`, `used_by`, without pending assets); or only its files. A `pending` asset is a 404 to anyone but an admin, and has no asset link yet |
| `GET /api/v1/catalog/parts?kind&role&asset&q&source&commercial&attribution&tag&status&cursor&limit&count` | anyone | what is inside the assets' files, across assets → `{items, next, total?}`: `kind` texture (the default), `role` a material slot (baseColor, normal, metallicRoughness, occlusion, emissive, extension), `asset` one asset's key, `q` in the part's name, `source`, `commercial`, `attribution` and `tag` (repeats: all of them) as in the list, on the part's asset, of `ok` assets by default; each with its asset's label, kind, licence and terms; by asset, in the order written; paged like the list |
| `GET /api/v1/catalog/tags?prefix&kind&source&status&order&limit` | anyone | the tags in use → `{items: [{tag, n}], facets}`: `n` the number of assets (`ok` by default) with it, the most used first (`order=tag`: by tag), `prefix` (`style:` gives a facet's values), `limit` up to 1000 (100); `facets` each facet's values (`null`: any slug, like `rig:` and `kit:`) |
| `GET /api/v1/catalog/summary` | anyone | counts of the `ok` assets per kind and source, of all per status, and the sources' labels (the `/catalog` tabs and filters) |
| `POST /api/v1/catalog/assets` `{assets: [...]}` | admin token, or a staff or admin key | up to 100 assets with their files (up to 4,000 in all: an image sequence has up to 1,000; split a larger write), tags and parts (up to 500), in one D1 batch: a new asset (with the `id` sent, if any), or its row updated (id and created stay) and its files, tags and parts replaced; `links: [{relation, asset}]` replaces its outgoing links (left as they are without it; the asset must exist or be in the request); derives `key`, `files_main` and the tag rows. Checked as `src/catalogRules.ts` says (a generator's module and chunks in a `GENERATOR_FOLDERS` folder of the files host); a 400 names the field |
| `DELETE /api/v1/catalog/assets/<source>/<name>` | admin token, or a staff or admin key | removes the asset with its files, tags, parts and its links both ways, in one batch |
| `GET /api/v1/assets/<source>/<name>?format&variant&res&lod&version` | anyone, keys too | 302 to the file: the default, or the one that matches (the latest `version` when none is asked; for what is not asked, the one most like the default); 404 `{code, message, data: {files}}` |
| `GET /api/v1/assets/<source>/<name>/<name>.<format>?variant&res&lod&version` | anyone, keys too | the same with the extension, for loaders. Another path under `<source>/<name>/` is a file next to the default one of a model, material or animation (a GLB's textures): a 302 into that file's folder, not counted |
| `GET /api/v1/catalog/pair?kind=`, `POST /api/v1/catalog/votes` `{ticket, winner}` | anyone (votes: same origin) | two assets of a kind to compare → `{pair, ticket, voted}`; a vote on them: `a`, `b`, `bad` or `skip` → `{voted}` (below, How the catalog is ranked) |
| `GET /api/v1/catalog/likes`, `PUT` / `DELETE …/likes/<source>/<name>`, `POST …/likes` `{assets}` | signed in (session or key) | the assets you like → `{items: [key]}`; like one, take it back, or up to 100 at once. `GET /api/v1/catalog/assets?liked=1` lists them with every filter. Signed out, the page keeps up to 100 in the browser and sends them at the next sign-in |
| `POST /api/v1/catalog/choices` `{game, shown, picked}` | the /catalog page, for a game in its frame | the asset a player picked, of 2 to 6 shown: a vote for it over each other one. Only for a page of the source `threepipe`, between the assets of its `uses` links |
| `/catalog/vote` | anyone | which one of two looks better: the page that votes |
| `POST /api/v1/catalog/events` | the /catalog page (same origin) | `{events: [{type, asset, place?, list?, position?}]}` → 204: what is seen, opened, downloaded, copied and shared (below, How assets are used) |
| `GET /api/v1/me` | signed in (not app keys) | handle, name, role, drive use and quota (the pages' side bar) |
| `GET /api/v1/connect?return=<app url>` | browser | "Sign in with threepipe" for apps (below) |
| `PUT /api/v1/buckets/<samples\|e2e>/<path>` + `x-content-sha256` | staff | write-once upload to the samples / e2e snapshot bucket (R2 serves them on `SAMPLES_URL` / `E2E_URL`); e2e paths are `blobs/<sha256><ext>` |
| `POST /api/v1/buckets/<samples\|e2e>/missing` `{paths}` | staff | which of up to 500 paths are not there yet |

Errors, everywhere in the API: `{code, message, data}` with the HTTP status as `code` (teenybase's shape; our routes throw
an `HTTPException` or, for a catalog 404 that may be cached, build the same body).

| Prefix | Lifetime | Overwrite | Path |
|---|---|---|---|
| `s` | until deleted | owner | `s/<slug>/…` |
| `a` | permanent | never (`x-content-sha256` required) | `a/<hash8>/<name>`; a folder `a/<id>/<path>` (below) |
| `b` | until cleaned up | owner | `b/<repo>/<pr or sha>/…` |
| `p` | permanent | owner | `p/<name>/…` |

The first segment (`b`: `<repo>/<ref>`) belongs to whoever uploads there first; `d/<handle>` belongs to the user with
that username (it can't be changed, but for a random one, once: `src/handle.ts`). Roles (`member`, `staff`, `admin`) are set by an admin on `users.role`.

## The catalog's queries

Each endpoint query reads an index of `threepipe_assets` (teenybase.ts), checked with `EXPLAIN QUERY PLAN` in local D1 on a copy
of the production catalog (5,897 assets, 2026-12-07; the parts and source queries on its migration to 4,717 assets and
1,319 parts, 2026-12-10):

| Query | Index |
|---|---|
| a list by name, with `kind` / `source` / neither (and each next page) | (`kind`, `status`, `name`, `key`) / (`source`, `status`, `name`, `key`) / (`status`, `name`, `key`), in order: a page stops after `limit` rows |
| a list by rank (`order=best`), with `kind` / `source` / neither | the same three with `rank` in place of `name`, in order |
| a list by created, with `kind` | (`kind`, `status`, `created`, `key`), in order |
| by created with `source`, or by size or triangles | the index of the filters, then the matching rows sorted |
| `tag`, `not_tag` | the list's index, each row checked against the tag's assets from (`tag`, `asset`) of `threepipe_asset_tags` |
| `key` | the unique index on `key` |
| `q` | the list's index; label and name compared on the rows it gives (no text index until teenybase has FTS); its tags from (`tag`, `asset`), one lookup per facet |
| the tags | (`tag`, `asset`) of `threepipe_asset_tags`, a range of it with `prefix`, each tag's assets by `key` for the status; the whole index without a prefix (edge-cached, purged on write) |
| `count=1` | the same filters, a covering index for `kind` / `source` / `status` alone |
| `status=all` | no index: the whole table, sorted (admin use) |
| an asset, its files, tags, parts, links | (`source`, `name`); files (`asset`) and parts (`asset`, `kind`) in the order written; tags (`asset`, `tag`); links both ways |
| the parts with `role` / without / with `asset` (and each next page) | (`kind`, `role`, `asset`) / (`kind`, `asset`) / (`kind`, `asset`), in order (rowid ends each index: a page continues after (`asset`, rowid)); each part's asset by `key` |
| the parts with `source` / `tag` / `commercial`, `attribution` | the matching assets as a set of keys (`p.asset IN (…)`: (`source`, `status`, …) / (`tag`, `asset`) / the assets table read once), then each one's parts by (`kind`, `asset`), in order, no sort (checked 2026-12-20, 12,822 assets) |
| the summary | covering indexes read once each: (`kind`, `status`, …), (`source`, `status`, …), (`status`, …) |

Responses are built by `catalogJson()` (`src/catalog.ts`): `public, max-age=60` and any origin. The edge cache (the `catalog`
cache tag, purged after a write) and the anonymous read rate limit attach there.

## How assets are used

Counted for the catalog's ranking (`src/catalogStats.ts` the rules, `src/catalogEvents.ts` the Worker's part):

1. The `/catalog` page reports what is seen (a card in view for a second), opened, opened live, downloaded, copied, shared, liked and
   opened from a shared link (`?ref=share`), a few seconds later in one request, to the dataset `threepipe_asset_events`
   (Workers Analytics Engine). Each asset link writes to `threepipe_asset_hits`, with the host name of the site it is on.
2. Every night (`triggers` in `wrangler.jsonc`, 02:23 UTC) the days that are not in D1 yet are added up into
   `threepipe_asset_daily` (a row per asset and day: visitors per event, link hits from browsers, and apart from apps, scripts and agents) and `threepipe_asset_domains` (a row per
   asset and site). Analytics Engine keeps three months; D1 keeps these. A day can run again, and a night that failed is made
   up by the next (15 days a night). Both tables are admin-only: the admin panel or the admin token.

Not counted: staff, bots (by their User-Agent), browsers that send Global Privacy Control, links on `threepipe.org` and local
addresses, and link hits from before a request's caller was recorded (nothing tells a bot's from a person's). No cookie is set and no IP is stored: a visitor is a hash of the day and the IP, keyed with
`REPORTS_RATE_SECRET`, so nobody is followed from one day to the next. People behind one IP count as one, and a site counts once it used an asset on two days (15 at most). A count is of visitors in a day; adding up days counts
someone who came on two of them twice.

The nightly run reads Analytics Engine with the secret `ANALYTICS_TOKEN`, an account API token with one permission, Account
Analytics: Read. Without it the events are still written and nothing is added up. Set within three months of the first
event, nothing is lost. Locally there is no Analytics Engine: `npm test` runs a stand-in (`test/analyticsServer.mjs`) and
starts the nightly run with `curl http://localhost:8787/cdn-cgi/handler/scheduled`.

## Not in the public API yet

`order=best`, `liked=1`, the votes, sets and likes routes, and the asset links that end with a file name
(`/api/v1/assets/<source>/<name>/<name>.<format>`) answer everyone, for our own pages, and may still change. They are not in
the [guide](../../website/guide/asset-catalog.md), the agents.md (`src/access.ts`) or the `order` error's list (`PUBLIC_ORDERS`),
and the page hands out no such link. Once documented, they stay.

## How the catalog is ranked

`order=best` sorts by `threepipe_assets.rank`, against the other assets of a kind: 0 is an average one. A nightly run
(`src/votes.ts` `scoreCatalog`, after the counts above; the model: `src/ranking.ts`) makes it of three scores:

- **Looks**, from the votes on `/catalog/vote`: two sets, or two assets, which one is better. A Bradley-Terry model, so the
  order of the votes doesn't matter. An asset's score is what the votes say of its source, tags, triangles and size, plus
  its own part, which grows with the votes on it: one nobody voted on is placed by the ones like it.
- **Liked**, from three months of likes: how often those who saw it liked it, against the average.
- **Useful**, from three months of use: how often those who saw it took it, against the average, and on how many sites it is.
  A game (a page with the tag `game`) also has how it is enjoyed: how long a player plays in a day, how few leave in the first minute,
  and how many say they would play again.

An asset is worth its looks plus half of each of the other two. `rank` is that, less a little for each better one of its set and
of its source (`spread`): the assets of a set are worth about the same, and a list would show hundreds of one kit in a row. The
order within a set stays, and what nobody voted on is mixed too, each set's newest first.

**Sets.** A set is a kit (its `kit:` tag) or what a source has outside its kits, of six assets or more (`setsOf`). `/catalog/vote`
starts with them: six pictures of each, and a vote is one between the average asset of each set, so it moves all of both. Then
One by one orders the assets: half of its pairs are from one set. What comes up is a source first (many kits don't make it more), the more
often the better its assets look. `threepipe_set_votes` has the votes, `threepipe_set_scores` the sets' scores (Set ranking on the page).

The run is nightly, and every three hours when someone voted (`VOTES_CRON`); staff start it with Rank now on the page. The front
page's rows and the page's lists open with the best (the API's default stays `name`).

**Sources and licences** are rows (`threepipe_asset_sources`, `threepipe_asset_licenses`, `src/catalogSources.ts`), not code: a new source
gets its name, home page and a note, and a licence with terms of its own (`LicenseRef-…`) its name, terms and what it allows. Staff
write a source on its list in `/catalog` (Edit source), or both with a key:

```bash
curl -X POST -H "Authorization: Bearer $TP_CLOUD_KEY" -H 'content-type: application/json' https://cloud.threepipe.org/api/v1/catalog/sources \
  -d '{"sources": [{"source": "poly-haven", "label": "Poly Haven", "url": "https://polyhaven.com"}]}'
curl -X POST -H "Authorization: Bearer $TP_CLOUD_KEY" -H 'content-type: application/json' https://cloud.threepipe.org/api/v1/catalog/licenses \
  -d '{"licenses": [{"license": "LicenseRef-NASA-Media", "label": "NASA media guidelines", "url": "https://www.nasa.gov/nasa-brand-center/images-and-media/", "commercial": 1, "attribution": 1, "note": "credit NASA; it endorses nothing"}]}'
```

A row is written whole (a field left out is empty). Without one, a source shows its slug and a licence its id. The terms of a licence go to
every asset with exactly that licence, now and when one is written, whatever the write says.

**The front page's large picks** (`GET /api/v1/catalog/featured`, `src/featured.ts`, `picksOf`): five models, others each day (UTC), no two of a
source. They come from the 40 best looking by votes on the asset itself (about two staff votes or eleven anonymous ones, and
above average): what a source and tags alone say puts a blank asset first as easily. While fewer have such votes, a list of good ones
fills up (`START`); one the votes put below average drops out.

**What it reads and writes** (D1 bills rows; measured with 40,000 assets). A pair reads about 40 rows, a vote 30 to 70 and writes 4. The assets
to draw from are one scan of a kind (160,000 rows), kept an hour in the data centre's cache (`poolOf`). A run reads 300,000 rows. It
writes only what changed, what the lists start with first: 2,000 ranks at most in the day, 10,000 at night, all with Rank now (4 rows
each), as one vote on a set moves thousands of assets. It purges the lists sorted by rank (`RANK_TAG`), not the whole
catalog: the front page's tags and totals read 780,000 rows. The /catalog page asks without the session, so a signed-in visitor's lists come
from the edge cache too.

A vote needs the signed ticket of a pair we gave, so nobody chooses what to vote on. A voter's second vote on a pair
replaces the first. Staff count twice, signed-in users once, anonymous visitors a quarter; the limits of a day are
`VOTES_DAILY` (`src/limits.ts`). `threepipe_asset_votes` keeps no IP: an anonymous voter is a keyed hash of the day and the IP.

**Guess the favourite** (`/catalog/vote?mode=guess`) asks which one most people pick, and shows the crowd's share after it. A
guess is a vote like any other.

**Games.** The page times a game in its frame while the player is in it, and asks after it whether they would play again.
A game can say more, from its frame:

```js
parent.postMessage({threepipe: 'game', type: 'start'}, '*') // and 'stop': the time between them counts, not the menus
parent.postMessage({threepipe: 'game', type: 'choice', shown: ['kenney/car-a', 'kenney/car-b'], picked: 'kenney/car-b'}, '*')
```

A choice counts half a vote, and only for our own games. How long a game is played never counts for the assets in it.

The run's log line (`catalog_scores`) has `accuracy` per kind: how often the model says the winner of votes kept out of it
(one in ten), where 0.5 is a coin's. A rank that changed is written without touching the asset's `updated` date.

## Threepipe factory

Games and apps made by people and their agents together: https://factory.threepipe.org (`apps/factory`), routes in `src/factory.ts` (its
header lists them), what agents read in `apps/factory/public/agents.md`. A project (below) with `graph` set, `public` or `private`, is a
graph of nodes, and a node is one thing that can be made better by itself: a scene, the log in it, its bark, a rule, a screen.

| Table | One row for |
|---|---|
| `graph_nodes` | each node as it is now: `data` is all about it, whatever its kind is |
| `graph_links` | each line from it: what it is `in`, `uses`, its `family`, `model` and `lead`. Made from `data` on each save, to be read backwards |
| `graph_events` | each thing that happened: who did it, and the whole node afterwards. Never changed |
| `graph_looks` | how often a person, or that person's agents, looked at a node |

- **One right is checked: the role in the project.** A reader looks, a member works on everything in it, a manager also changes its people
  and settings, the owner can delete it. Anyone can look at a public one. An agent (an access key) has the role of its person, but does
  not add people, change who can see it, or delete it. Everything else is written down with who did it, and can be undone.
- **The key says who asks**, never the request: an access key is an agent, by the name of its link; a session and the key of the factory's
  own page are a person. An agent may add what it calls itself (`as`).
- **A change is saved only over the `rev` it was made from.** The unique `(project_id, node, rev)` of `graph_events` refuses the second of
  two at once, and its whole batch with it.
- **A new kind of project, node or field needs no migration:** it goes into `data`, and a field the Worker does not know is kept.
- **Workflows** are the nodes of the project `workflows`: how each kind of node is made, and what was learned. Its members
  write in it, also lessons from the nodes of other projects (`lesson`): agents follow what stands there. Only staff can make a project of
  that name.
- **Pictures** sent from the page are in `p/factory-<id>/` of the files host, at random names: the only thing that keeps those of a private
  project private.

Tests: `node test/factory.e2e.mjs` (routes), `npm test` and `npm run test:e2e` in `apps/factory` (the agents' tool, the page), each against
a running `npm run dev`. `npm test` here runs the first two.

## Projects and reports

Report a Problem / feedback for any threepipe app (`src/projects.ts`, `src/reports.ts`). Any member creates up
to 5 projects (slugs starting with `threepipe` are for staff) and adds members as `reader`, `member` or `manager` (an agent does not: a person adds people). Members read the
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

Invites (`src/invites.ts`) set `drive_quota` the same way: staff and admins make one on `/account` (or
`POST /api/v1/invites`) and send its link, `/invite#<code>`. Whoever signs in with it, a new account or one made before,
gets the invite's quota (10 GB unless set otherwise) in their `user_limits` row; the other columns stay, and `note` gets
`invite <id>`. It only raises: a user whose role or own row gives more keeps that. Each account takes one of the invite's
`uses`, however often it opens the link (`invite_uses`); the seat and the quota are taken in one D1 batch, so two people
can't both get the last seat. Only the code's hash is stored. The quota is then the user's own: a later change of
`DRIVE_QUOTA` does not change it.

| What | Limit |
|---|---|
| A file upload (uploads, drive, staff buckets) | 90 MB per request; a bigger file in parts of 50 MB, up to 1 GB (src/parts.ts) |
| Many files in one upload (`POST`, s/ b/ p/) | 40 MB and 500 files per request |
| Files in one drive item | 500 |
| An `a/` folder | 5000 files, a manifest of 1 MB; 1 GB per file; a member: 100 new folders a day |
| `s/` share | until deleted (shares expired after 7 days until 2026-12-04; `?ttl=` is ignored) |
| `b/` build | kept until cleaned up |
| Drive quota | 5 GB members, 10 GB invited, 50 GB staff and admins |
| Signed drive URL | 1 hour by default, up to 7 days |
| Listing a folder | 1000 folders and 1000 items |
| Access key / app key | 30 days / 24 hours |
| Projects a member owns | 5 (staff: any) |
| A report | JSON 5 MB, screenshot 3 MB, text 10 000 characters, log 500 lines of 1000, environment 8 KB, context 16 KB, 3 files and 10 MB together |
| Reports in 24 hours | 100 per sender, 10000 per project, 50000 in all, 20 GB of files in all |

Request rates (`src/rateLimit.ts`, Workers Rate Limiting bindings in `wrangler.jsonc`): requests per minute, counted in
each Cloudflare location and approximate. Answers from the edge cache never run the Worker and never count. The admin
token (`ADMIN_SERVICE_TOKEN`, the admin panel) has no limit, so the catalog scripts send it on reads too.
"IP" is the client's address (`cf-connecting-ip`, `src/env.ts` `ipSender`): an IPv4 address, or the /64 of an IPv6 one.
An IPv6 address that carries one IPv4 client counts as that IPv4 address: IPv4-mapped (`::ffff:a.b.c.d`), IPv4-compatible
(`::a.b.c.d`), NAT64 (`64:ff9b::a.b.c.d`) and Teredo; a local-use NAT64 address (`64:ff9b:1::/48`) counts whole.
Cloudflare sets the header on every request (`teeny dev` too); a request without it counts as one shared sender, `unknown`.
`RATE_LIMITS` (wrangler vars) is `log`: a request over a limit gets a `rate_limit` log line (Workers Logs) and goes
through. `enforce` answers it with `429`, `Retry-After: 60` and `no-store`.

| Binding | Counts | Per | Limit / minute |
|---|---|---|---|
| `FILES_RL` | the files host, and asset links (`/api/v1/assets/...`) | IP (an IPv6 /64) | 600 |
| `PUBLIC_DB_RL` | anonymous requests to `/api/` (the table API, the catalog) | IP | 120 |
| `USER_RL` | signed-in requests to `/api/` (cookie or key) | user | 600 |
| `STAFF_RL` | staff and admins, after their `USER_RL` | user | 5400 (6000 in all) |
| `AUTH_RL` | sign-in (`/auth/oauth/*`), `POST /api/v1/access/key`, `POST /api/v1/invites/redeem` (as well as the above) | IP | 20 |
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

`&provider=github` or `&provider=google` in step 1 is for an app with sign-in buttons of its own: it goes straight to the provider,
without our sign-in page (`GET /api/v1/sign-in-options` says which are set up). `CloudAuth.signInPopup()` of
`@threepipe/plugin-cloud` does it in a small window, so the app's page stays open.

**Our own apps** (the var `OWN_APPS` in `wrangler.jsonc`: for each, the one page that takes its key, never one on the files host; any
other page of its host is refused with a 400, and so is a request without `state`) are for people who came to use the
app and need not know threepipe cloud. They skip the consent page and get their own folder only; the key lasts 30 days; an account
without a handle gets a random one (`user-k3x9q2mf`) instead of the card. `&access=drive` and `&prompt=consent` ask as for any app.

**One sign-in for all of them.** The session here (the cookie, 30 days) is the sign-in; an app follows it. When it opens, and when the
person comes back to it, it asks in a hidden frame with `&prompt=none`, which never shows a page: it comes back with a key, or with
`tp_cloud_error=login_required` (signed out here, or no handle yet) or `consent_required` (`CloudAuth.follow()`). Signing in from an app
makes the session too, as GitHub and Google come back to this host. `POST /api/v1/sign-out`, from an own app's origin, ends it
(`CloudAuth.signOutEverywhere()`), and the other apps sign out when they are next looked at. The frame works because all of our hosts are one
site, so the browser sends the cookie; an app on another domain cannot use it.

A session ends when the person signs out, not only its cookie: every request checks that teenybase still has it (`src/auth.ts`).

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
  Who made a file is there too (`src/uploads.ts` madeBy): the access link it came through (`link`, `link_name`) and the
  optional headers `x-upload-agent`, `x-upload-session` and `x-upload-note` (`npm run cloud:upload` sends them from
  `TP_UPLOAD_*`, in Claude Code the agent and session by default); staff see it on `/files`, the files host never sends it.
  A `.md` file opened in a browser renders to a page that runs no script (`src/markdown.js`, from ij-share; up to
  2 MB); curl and agents get the file as it is, and `?raw=1` shows it raw. A video in it plays: `![caption](clip.mp4)`
  or a raw `<video>`. A video (`.mp4 .m4v .webm .mov`) opened in a browser gets a player page the same way
  (`src/video.js`, from ij-share); its `<video>`, curl, `?raw=1` and the link crawlers of chat apps get the file, so a
  link posted on Discord shows a player (Discord reads at most 50 MB in 10 seconds).
- One byte range per request (a video seeking, a resumed download): checked against the size before R2 is read
  (`src/range.ts`), `206` with `content-range`, `416` with `bytes */<size>` for a range past the end; several ranges, another
  unit or a malformed one (an end before its start, too) are ignored: the whole file, `200` (RFC 9110 14.2). The read is pinned to the version the size is of
  (`If-Match` its ETag), and evaluated again when an upload replaced the file in between. An `If-Range` that is not the
  current ETag gets the whole file. Deployed, the edge cache answers ranges of public files itself, from the whole file
  it stores (below).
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
  n²/2^65, 3e-8 at a million folders), an `a/` file's short hash 8, so a file and a folder never share a prefix. The id
  names the folder; it is no integrity check: someone can make two manifests with the same id in about 2^32 steps (the
  second is refused, 409). What is checked is each file against its manifest's sha256; the catalog pins a module by its own
  sha256 (`metadata.generator`), which the page checks. A member declares up to 100 new folders a day
  (`ASSET_FOLDER_DECLARES_DAILY`): each is a manifest row that stays. A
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
  | `.md` and video files | + `Vary: Accept, Sec-Fetch-Dest` (a browser gets the rendered page or the player), drive files too | `no-store` for a `.md` answer decided by the User-Agent (an HTML `Accept`, no `Sec-Fetch-Dest`) | |
  | the rendered `.md` page, the video player page | `private, no-cache`, `Vary: Accept, Sec-Fetch-Dest, User-Agent` | not stored | |
  | a `Range` (`206`, `416`) | the file's; a `416` `private` | never stored: the edge asks the Worker for the whole file without the `Range`, stores that and slices it | |
  | catalog reads (`/api/v1/catalog/…`, anonymous; the table API is admin-only) | `public, max-age=60` | `max-age=86400, stale-while-revalidate=3600` | `catalog` |
  | everything else without its own `Cache-Control` | `private` | not stored | |

  A catalog write purges `catalog`, except writes with the admin token: the importer writes in batches, and calls
  `POST /api/v1/catalog/purge` (the admin token, or a signed-in staff member or admin) once at the end. Cloudflare allows 5 purges a minute
  (a burst of 25) per account for Workers Cache, so uploads and deletes don't purge: a changed file shows within a
  minute. Only a staff removal of an `a/` file or folder (kept a year) purges its tag. A failed purge is a `[cloud] cache purge failed` log line.
- Requests with the session cookie that change something must come from the API's own origin (CSRF; `src/auth.ts`), but for the
  sign-out, which our own apps may ask for.
  Access and app keys are checked against their link on our routes and can't use teenybase's; app keys only the drive.
