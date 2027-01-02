# @threepipe/plugin-cloud Changelog

## [Unreleased]

### Added

- `CloudFeedback` on its own, without a viewer: its dialog does not offer the 3D view and the scene.
- `auth.signInPopup({provider, returnUrl})`: sign in in a small window, so the app's page stays open; `CloudAuth.finishPopup()`
  is all the page at `returnUrl` calls. `auth.signIn({provider})` too goes straight to `github` or `google`, for an app with its
  own buttons.
- `auth.follow({returnUrl})`: signs the app in when the person is signed in to threepipe cloud, and out when they are not, with nothing
  shown. `auth.signOutEverywhere()` signs out of the cloud too, for threepipe's own apps.
- `new CloudAuth(endpoint, {remember: true})` keeps people signed in for the next visit, for an app on its own origin. Signing in or
  out in one tab does so in the others (`auth.onChange`). `auth.email`.
- `drive.readTagged(id, path)` and `drive.write(id, path, blob, {ifMatch})`: save over a file only if nobody else did since.
- `drive.write(id, path, blob)`: writes one file of an item, new or in place of the one there, so an app can save a document
  again under the same item.
- `CloudDriveError`: the drive's errors have the HTTP `status` (404, 409, 413 when the drive is full).
- `drive.list(folder, {usage: true})`: also `usage`, the bytes used and the quota of the person's drive.

## [0.1.1] - 2026-12-27

### Changed

- `drive.save` and `drive.saveFolder` save files up to 1 GB: a file over 90 MB goes up in parts of 50 MB (threepipe cloud's
  part uploads), with the same answer as before.

## [0.1.0] - 2026-12-01

The first version.

### Added

- Initial package: `ThreepipeCloudPlugin`, the client of threepipe cloud (https://cloud.threepipe.org, services/cloud).
  - `auth`: Sign in with threepipe (a key for the app's folder, or the whole drive), kept for the session.
  - `drive`: folders and items of the signed-in person's drive (`save`, `saveFolder`, `share`, `unshare`, `newId`, `remove`, …).
  - `share`: `upload` files as one drive item and get a link anyone can open.
  - `feedback`: the Report a problem dialog (bug, question, idea, other) with a screenshot, the scene, the redacted log
    around `console` and `ThreeViewer.Console`, the environment and `addContext` providers; toasts for problems with
    fingerprints, `reportError`. Signed-in reports skip Turnstile.

### Security

- The redacted log of a report hides threepipe cloud access links in both forms: `/api/v1/access/agents.md#<code>` (the code in the URL fragment, the form the portal gives now) and the older `/api/v1/access/<code>/…`
- `cloud.auth` on a page without storage (the sandboxed pages of files.threepipe.org): a key in the URL is taken only after the person confirms it, in a dialog that names the account the key was issued to (the email in the key, which a link cannot change, unlike `tp_cloud_user`). Such a page cannot keep the `state` of its own sign-in, so it took any key, and a link carrying someone else's key signed the visitor in to that account: their saves, shares and reports went there. `auth.confirmUnverified(account)` replaces the dialog (default `confirm()`; no sign-in where it is not available). Pages with storage check the `state` as before and never ask

### Fixed

- The package builds again and is not built during `npm install`: it writes its declarations with `declarations()` of `scripts/vite-utils.mjs` (as the other packages; `fixDtsImports` and `vite-plugin-dts` are no longer there), into `dist/` (`rootDir` in its tsconfig), and it has no `prepare` script, so a failed build no longer stops `npm ci` of the repository
- `npm run typecheck` checks the code again: TypeScript 7 stopped at `baseUrl` (TS5102, removed) before checking anything. The tsconfig is now the one of the other packages (no `baseUrl` or `paths`, `strict: false`, `types: ["*"]`), with their `src/global.d.ts` for the shader and CSS imports of the core sources it reads
