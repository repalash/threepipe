# Contributing to Threepipe

We welcome contributions to Threepipe. Please read the following guidelines to start working on the code and creating pull request.

## Setting up the project

Requires Node.js `^20.19` or `>=22.12` (Vite 8) and npm 10 or newer.

1. Clone the repository
2. Run `npm install`
3. Run `npm start`

The repository is an npm workspace: one install at the root sets up the core and every package in `plugins/` (one `package-lock.json`, hoisted `node_modules`). Nothing is built during install, `npm start` runs the examples from the sources.

## Development

1. Run `npm start` (same as `npm run dev`). It starts the vite dev server and opens the examples at
   http://localhost:5173/examples/index.html. No build is needed.
2. Pick the example you are working on. The examples use the sources of the core and the plugins, so a change in
   `src/`, `plugins/*/src` or `examples/` reloads the page.

OR, to work on the built files (as the deployed site and the e2e tests use them):
1. Run `npm run build:all` once to build the core, all plugins and the examples.
2. If changing the `src/` folder - Run `npm run watch` to rebuild the core on every change
3. If changing the `plugins/` folder - `cd` to the plugin directory and run `npm run watch` to rebuild the package on every change.
4. Run `npm run watch-examples` to start the examples build in watch mode and run `npm run serve` to start the development server, and navigate to http://localhost:9229/index.html

## Commands

Run them in the repository root, unless the table says otherwise.

| Command | What it does | When |
|---|---|---|
| `npm install` | Installs the dependencies of the core and of every plugin (npm workspace), builds nothing | After cloning, and after pulling changes to dependencies |
| `npm start` / `npm run dev` | Examples dev server (vite) on http://localhost:5173, opens `/examples/index.html` | Day to day: run and edit the examples, the core and the plugins |
| `npm run vite` | Same as `npm run dev` (the old name) | — |
| `npm run watch` | Rebuilds the core bundle (`dist/`) on every change. In a plugin folder: rebuilds that plugin's `dist/` | When another project links this build |
| `npm run build` | Builds the core into `dist/` and `lib/` | Before publishing, or to test the built files |
| `npm run build-plugins` | Builds every plugin (turbo, in dependency order, cached) | To test the built plugins |
| `npm run build:all` | Builds the core, every plugin and the examples (turbo, cached) | To test everything as it is deployed |
| `npm run build-examples` / `npm run watch-examples` | Compiles the examples to JavaScript (once / on change), for `npm run serve` | To test the examples as they are deployed |
| `npm run serve` | Static server for the built files on http://localhost:9229 | With `build:all`, `build-examples` or `watch-examples` |
| `npm run lint` | Oxlint with the rules in `.oxlintrc.json` (every rule is an error, the code passes them all), and `scripts/check-target-dispose.mjs`: a render target is disposed with `renderManager.disposeTarget()` or an explicit `dispose(false)`, not `dispose()` | Before a pull request |
| `npm run typecheck` | Type-checks the core (TypeScript 7) | Before a pull request |
| `npm run test:unit` | Unit tests (vitest) | Before a pull request |
| `npm run test:e2e` | Browser tests (playwright), against the built files | Before a pull request that changes rendering |
| `npm run check-bundles` | Checks the built bundles: every import is declared, no package is bundled twice | After `build:all`, when a vite config or a dependency changes |
| `npm run website:dev` | The website (vitepress) | Docs changes |
| `npm run docs` / `npm run docs-all` | API docs of the core and the website build / the same plus the API docs of every plugin | Docs changes |

Check manually, the linter cannot: a function that returns a Promise is `async` (a sync `throw` in it then rejects the Promise instead of throwing to the caller).

Different from other projects:
- `dev` starts the dev server (as in vite projects); the watch build of the library is `watch`. Before this change,
  `dev` was the watch build and `vite` the dev server.

For website(vitepress) development -
- Run `npm run website:dev` to start the website server.

**Note**: If you see `Cannot access 'X' before initialization` errors after adding or moving source files, delete the `.vite/` cache folder and reload. Vite's transform cache can become stale when the module graph changes.

Some examples requires env variables.
- Run `cp examples/sample.env examples/.env` and set the required tokens/keys in the `examples/.env` file, and build the examples again.

To add a dependency to a plugin, run `npm install <package> -w plugins/<plugin-name>` from the root (`-D` for a devDependency).

## Testing

- `npm run test:unit` runs the unit tests (vitest), from source.
- `npm run test:e2e` runs the example tests (playwright) against the built bundles, run `npm run build:all` first.
  The screenshots it compares against are not in this repository. On a fresh clone the first run writes them to
  `tests/snapshots/` and reports each test as failed; the next run compares against them.
- `npm run test:types` type-checks the published declarations as a consumer, run `npm run build` first.
- `npm run check-bundles` checks the built bundles of the core and every plugin, run `npm run build:all` first. It fails
  on an import that is not `threepipe` or a peerDependency (a bare `three` that the examples cannot resolve), and on a
  package bundled twice from different `node_modules` folders (fix: `resolve.dedupe` in that plugin's vite config).
  After a cache restore, a stale file from an earlier build can remain in `dist/`; `npx turbo run build --force` rebuilds.

No workflow runs on pull requests. Before a pull request, run `test:unit`, and for build or dependency changes
`build:all`, `check-bundles` and `test:types`.

Every pull request that changes or adds an example has a preview link to that example's page in its description. So does one that changes rendering. Two separate steps:

1. `npm run build:all`: builds the core, the plugins and the examples (nothing is uploaded).
2. `npm run cloud:upload-preview -- pr-<number>`: uploads what step 1 built (`dist/`, `examples/`, `plugins/*/dist/`)
   to threepipe cloud and prints the link, then a list of links to the examples the branch adds or changes since
   `origin/master` (`--base <ref>` for a stacked pull request), ready for the Try it section of the pull request
   (`https://files.threepipe.org/b/threepipe/pr-<number>/examples/<example>/index.html`). The preview stays until cleaned up.

Step 2 needs a threepipe cloud key (`TP_CLOUD_KEY`): sign in at https://cloud.threepipe.org with GitHub, create an access
link, and follow it. See `services/cloud/README.md`.

## Branches and sites

- `master` is the one branch: pull requests are based on it and squash merged into it. `lane/rNNN` is a three.js
  upgrade and `next` the prereleases of `master` (see Prereleases); `cloud` deploys cloud.threepipe.org, studio.threepipe.org and factory.threepipe.org
  (`git push origin master:cloud`). These three are never merged back into `master`.
- A `version` in a `package.json` changes only in a release pull request (see Publishing): a push to `master` publishes
  every version that is not on npm yet. A change adds its entry under `## [Unreleased]` in the `CHANGELOG.md` of each
  package it changes.
- https://dev.threepipe.org is the site, examples and docs of `master`, deployed by Cloudflare Pages on every push.
  Each deployment also stays at its own `https://<hash>.threepipe.pages.dev`, to find when something changed; the
  address is on the commit's `Cloudflare Pages` check on GitHub. Pull requests are not deployed there: use the preview
  above.
- https://threepipe.org is the released site (GitHub Pages, `.github/workflows/deploy-pages.yml`). A push to `master`
  deploys it only when a version changed since the commit it shows: the site's own, in `website/package.json`, or a
  package's. A changed package version must be on npm first, so the API docs show what can be installed: a release
  deploys when its publish run ends. To put a change to the guide, the articles or the examples on threepipe.org, raise
  the patch version in `website/package.json` in its pull request. A manual run of the workflow (Actions, Build docs
  and deploy to github pages, Run workflow) deploys `master` as it is.

## Pull requests

- Base it on `master` (`lane/rNNN` for a three.js upgrade). Leave the `version` fields alone (see Branches and sites).
- The title names the class or package first, then the change: `CascadedShadowsPlugin: mark materials dirty only when
  the CSM defines change`. Pull requests are squash merged, so the title becomes the commit message.
- The description follows the template (`.github/pull_request_template.md`), written for a reader who has not seen the
  work: what was wrong or missing and what it does now, links to try it, steps to test with what each should show, then
  the changes and how they were checked.
- **Try it:** pages a reviewer opens and uses with clicks only, each showing the change, with what to do and see there.
  Not a code snippet to paste (a preview page has no console `viewer`) and not the examples index alone. A change to
  an example, to rendering or to anything else that shows on screen has a preview (see Testing).
  `npm run cloud:upload-preview -- pr-<number>` prints a list of links to the examples the branch changes, to paste
  into the description; add what to look at or click on each. Screenshots and videos go to
  `b/threepipe/pr-<number>/` (`npm run cloud:upload -- shot.png b/threepipe/pr-<number>/shot.png`), linked there too.
- **Demo pages:** when no example shows the change (a fix in the core or a plugin, a material setting, a click, a
  timing bug), a demo page is required: a small page that shows only the change, before and after side by side,
  linked in Try it. Start from a copy of `scripts/pr-demo/`: `index.html` puts `before.html`
  and `after.html` side by side, and both run the same `scene.js`. `before.html` imports the released threepipe
  (`https://cdn.jsdelivr.net/npm/threepipe@<version>/dist/index.mjs`) and `after.html` this pull request's build
  (`../../dist/index.mjs`, a plugin `../../plugins/<name>/dist/index.mjs`), so upload the copy next to the preview:
  `npm run cloud:upload -- my-demo/ b/threepipe/pr-<number>/demo/<name>/`. They are two pages because one page can
  load only one copy of threepipe and three.js. Keep the copy out of the repository unless it should become an example.
- **What to test:** numbered steps a reviewer can do on the Try it pages, each with the result to expect, and what
  the change could break outside its own diff (other plugins, serialization, phones, WebGPU, Node.js). Before opening
  the pull request, and after changing it, open each Try it link and do the steps there: the description says only
  what they show.
- A fix has a test that fails without it. A user-facing change adds an entry under `## [Unreleased]` in the
  `CHANGELOG.md` of each package it changes, and updates the docs of an API it changes.
- One that needs another pull request first is based on its branch and starts with `Stacked on #N`. Once #N is
  merged, merge `master` into it and retarget it to `master`.
- The milestone is the release it is for. Labels: `lane` (three.js upgrade), `stacked`, `blocked` (waits on something
  outside the repository), `later` (not planned yet).

### Assets

No images, videos, models, HDRIs, fonts or other binary files in git, also not for tests: every clone downloads them for
good, whatever is deleted later. Put them on threepipe cloud and use the URL:

- What an app, an example or a test loads: a sealed folder, `npm run cloud:upload -- <folder> a/ --folder`. It never changes;
  a new version is a new folder.
- A sample other people can use too: the [asset catalog](website/guide/asset-catalog.md), if it isn't there already.
- A picture or a video for a pull request: `npm run cloud:upload -- demo.mp4 b/threepipe/pr-<number>/demo.mp4`.

The website's own icons and pictures in `website/public` are the exception. Check with
`git diff --numstat origin/master...HEAD | grep '^-'`: it lists the binary files a branch adds, and should be empty.

## Building

Builds run through [Turborepo](https://turborepo.com): packages build in parallel in dependency order, and a package whose inputs did not change is restored from the cache in `.turbo/` instead of being built again.

1. Run `npm run build` to build the core (`dist/` and `lib/`), or in a specific package directory to build the package
2. Run `npm run build-plugins` to build all the plugins
3. Run `npm run build-examples` to compile the examples (`tsc`, against the built bundles)
4. Run `npm run build:all` to build the core, plugins and examples
5. Run `npm run website:build` to build the website
6. Run `npm run docs` to build the API docs and the website, `npm run docs-all` to also build the API docs of every plugin

Turbo options can be passed through, for example `npx turbo run build --filter=@threepipe/plugin-tweakpane` builds one plugin and what it depends on, `--force` ignores the cache.

## Publishing

A release is one pull request into `master`. For the core and for each package in it -
- Update the package version in `package.json`, and turn its `## [Unreleased]` entries into a `## [<version>]` section of its `CHANGELOG.md`. Raise the peer ranges on it in the packages that need the new version.
- Merge it. The "Publish packages to npm" workflow ([repalash/release-tools](https://github.com/repalash/release-tools)) builds and checks every package whose version is not on npm, posts to Discord with the approval link and a Claude review (also a comment on the release PR; the run's notify job log names the review session), waits for the `npm-publish` environment approval, publishes with npm trusted publishing, and pushes the release tags (`v0.0.1` for core, `@threepipe/plugin-name-0.0.1` for a plugin).
- When the run ends, threepipe.org is deployed with the new versions (see Branches and sites).
- Each package builds with its docs (`npm run build && npm run docs`), in dependency order. A package whose build fails is left out of that release, with the packages that depend on it; the notice lists them and the others are published. `npm run test:types` must pass for any release (it checks the core with plugin-tweakpane); the examples' type check only warns.

### Prereleases

Two branches publish prereleases through the same workflow, with the same checks and approval, under their own npm dist-tag. `latest` does not change, and a range like `^0.6.0` never picks a prerelease.

| Branch | Version | `publishConfig.tag` | Install |
| --- | --- | --- | --- |
| `next` | `0.7.0-next.0`, `0.7.0-next.1`, ... | `next` | `npm i threepipe@next` |
| `lane/rNNN` (a three.js upgrade) | `0.7.0-r172.1`, ... | `three-r172` | `npm i threepipe@three-r172` |

- A prerelease of `master`: merge `master` into `next`, set the prerelease version and `"publishConfig": {"tag": "next"}` in each package to publish, add a `## [<version>]` section to that package's own `CHANGELOG.md` (the root one for the core, `plugins/<name>/CHANGELOG.md` for a plugin; the workflow checks it), and push `next`.
- Every package whose version is not on npm yet must fit the branch, or the run stops before the build: a prerelease with the branch's tag on `next` and `lane/rNNN`, a release version without `publishConfig.tag` on `master`. So `next` and the lanes are never merged back: their version bumps and tags would stop the next release from `master`.
- A merge of `master` while its release waits for approval brings along versions that are not on npm yet. Each such package has to become a prerelease with the branch's tag in the same push (or be `private`), else the run stops: merge `master` once its release is published.
- Any other branch (a manual run on a feature branch) publishes nothing.
- npm never counts a prerelease as matching a range like `>=0.6.0`, and every plugin has such a peer range on `threepipe`. A project that installs `threepipe@next` (or a lane) with a plugin needs `"overrides": {"threepipe": "$threepipe"}` in its `package.json`, else `npm install` fails with `ERESOLVE` (pnpm and yarn install it as is). See the [FAQ](https://threepipe.org/guide/faq.html#prereleases).
- After a release from `master`, the dist-tag `next` still points at the last prerelease, which is now older than `latest`. Publish the next prerelease (`0.8.0-next.0`) or move the tag: `npm dist-tag add threepipe@0.7.0 next` (and for each plugin that has a `next`).

## Creating a Core Plugin

Checklist 
- Create a class in a subfolder at `./src/plugins`
- Inherit from `AViewerPluginSync`
- Set a unique `PluginType`
- Write plugin
- If the plugin adds DOM UI over the canvas, pick its `z-index` from [UI layers](#ui-layers-z-index)
- Add jsdoc comments to the class
- If the plugin loads a library or a file at runtime from a URL (a CDN), keep the URL in a static property that a user can set (like `DRACOLoader2.DRACO_LIBRARY_PATH`), and add it to `./website/notes/dynamically-loaded-files.md`
- Export classes, functions in `./src/plugins/index.ts`
- Optionally, use plugin in `./examples/tweakpane-editor/script.ts`
- Optionally, use plugin in `./examples/model-viewer/script.ts`
- Optionally, use plugin in `threepipe-blueprint-editor`
- Create an example in `./examples` by duplicating any existing one
- Add example to `./examples/index.html`
- Add example and any other tests to `tests/`
- Add info to `README.md`
- Add info to `./website/guide/core-plugins.md`
- Add info to `./website/plugin/PluginName.md`
- Add entry to sidebar in `./website/.vitepress/config.ts`
- Update CHANGELOG.md

## UI layers (z-index)

Plugins that add DOM elements over the canvas use these layers, so the UI stacks the same way with any set of plugins. Use the lowest layer that fits, and do not go above the menu layer.

| z-index | Layer | Examples |
|---|---|---|
| `auto` to 49 | Overlays drawn on the canvas | selection overlay, `Object3DWidgetsPlugin` DOM icons (8), `PerfPanelPlugin` pill (12), editor camera frame (40) |
| 50 | Loading screen | `LoadingScreenPlugin` |
| 100 to 199 | Viewer UI over the scene | `GridItemList` (100), editor camera pill and card (120), toasts of the viewer dialog in the editor (130), sticky notes and open `PerfPanelPlugin` card (150 + `--ui-raise`: the one pressed last is in front, see `raiseOnPress`) |
| 200 to 999 | Panels and bars | tweakpane editor `.button-bar` (200), editor frame mode bar (200) and title or status bar (210) |
| 1000 to 1999 | Floating tools | `TimelineUiPlugin`, `RenderTargetPreviewPlugin`, `GeometryUVPreviewPlugin` (1000) |
| 2000 to 9998 | Popups and dropdown menus | editor layout menu (2000), sticky notes menus (2000) |
| 9999 and up | Context menus | `CustomContextMenu` |

Floating panels in the same layer that can overlap (the sticky notes and the open perf card in the same corner) register with `raiseOnPress(element)` (core `utils`) and use `z-index: calc(<layer base> + var(--ui-raise, 0))` in their CSS: a press on one brings it in front of the others, and all stay in their layer.

A layer counts only between elements in the same stacking context: an element inside a parent with its own `z-index` (or `transform`, `filter`, `opacity` below 1) stacks inside that parent.

## Creating a Package/Plugin package

Checklist
- Duplicate a template plugin from `plugins/` folder - `plugin-template-vite`
- Change `name`, `description`, `repository.directory`, `dependencies` and any other relevant fields in `package.json`
- Run `npm install` at the root, every folder in `plugins/` (except `plugin-template-*`) is a workspace package
- Change `name` in `typedoc.json`
- Update link in plugin's `CHANGELOG.md` and `README.md`
- Check `globals` in `vite.config.js`
- Write plugin/package
- If the plugin adds DOM UI over the canvas, pick its `z-index` from [UI layers](#ui-layers-z-index)
- Add jsdoc comments to the classes
- If the plugin loads a library or a file at runtime from a URL (a CDN), keep the URL in a static property that a user can set (like `DRACOLoader2.DRACO_LIBRARY_PATH`), and add it to `./website/notes/dynamically-loaded-files.md`
- Export classes, functions in `index.ts`
- Optionally, use plugin in `./examples/tweakpane-editor/script.ts`
- Optionally, use plugin in `./examples/model-viewer/script.ts`
- Optionally, use plugin in `threepipe-blueprint-editor`
- Create an example in `./examples` by duplicating any existing one. Ideally one example for each exported plugin/utility.
- Add example to `./examples/index.html`
- Add example and any other tests to `tests/`
- Add info to `README.md`
- Add info to `./website/guide/threepipe-packages.md`
- Add info to `./website/package/plugin-name.md`
- Add entry to sidebar in `./website/.vitepress/config.ts`
- `npm run build` and test with example
- Publish with a release pull request into `master` (see Publishing). The workflow pushes the tag, like `@threepipe/plugin-name-0.0.1`
- Update core CHANGELOG.md with link to new package. 
