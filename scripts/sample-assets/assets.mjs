// The sample asset catalog's scripts, as one npm script: `npm run assets -- <command> [options]`.
// `npm run assets` alone lists the commands. Each command runs its own script; its options are in the script's header.
import {spawnSync} from 'node:child_process'
import path from 'node:path'

const here = import.meta.dirname
/** command → [script, what it does] */
const COMMANDS = {
    'catalog': ['build-catalog.mjs', 'build catalog.json (and the copies of third-party files) from the sources and lists, locally'],
    'page-assets': ['page-assets/inventory-lists.mjs', 'the assets the catalog\'s pages use (the researched inventory) as lists/page-assets-*.json, and the pages\' uses links'],
    'bake-variants': ['bake-variants.mjs', 'bake curated recipes of the catalog\'s generators (variants/*.json) as rows of their own, on a GPU browser'],
    'render': ['render-catalog.mjs', 'render each row\'s previews (stills, turntable videos), on a browser with a real GPU'],
    'render-hdris': ['render-hdris.mjs', 'render environment previews as Poly Haven\'s look (panorama, four spheres), on a GPU browser'],
    'hdri-views': ['hdri-views.mjs', 'flat views of an HDRI from its pixels (panorama band, tiny planet, sky with the sun), no GPU'],
    'hevc-batch': ['hevc-batch.mjs', 'make the Safari videos (HEVC with alpha) of rendered assets on a Mac, in batches'],
    'rocketbox': ['rocketbox/rocketbox.mjs', 'build the Microsoft Rocketbox assets (avatars, animals, clips) and their rows'],
    'rocketbox-check': ['rocketbox/check-rocketbox.mjs', 'load the Rocketbox files in Node and check them (skins, LODs, clips on every avatar)'],
    'game-assets-archive': ['page-assets/archive-lists.mjs', 'Palash\'s game asset archive (p/game-assets-archive-2026-12-25) as lists: its 3D rows, its images and files, its page; then page-assets'],
    'share-lists': ['page-assets/share-lists.mjs', 'Palash\'s cottage and river-port share folders (s/…) as lists: their pages, images, textures and files, linked where they are'],
    'simready': ['simready/simready-list.mjs', 'NVIDIA SimReady Assets (Hugging Face, CC BY 4.0) as lists/simready.json: a row per asset, its root USD linked, NVIDIA\'s render its cover'],
    'vehicle-grammar': ['vehicle-grammar/vehicle-grammar-list.mjs', 'Palash\'s managed vehicle grammar (p/model-grammars/managed-vehicle-grammar) as lists/vehicle-grammar.json: vehicles, images, files and pages, linked where they are'],
    'model-grammars': ['vehicle-grammar/model-grammars-list.mjs', 'Codex\'s Model grammars project (p/model-grammars) as lists/model-grammars.json: mechanisms, the pier kit, editors and demos, images and files, linked'],
    'stage-exports': ['page-assets/stage-exports.mjs', 'stage the code-built models\' GLB exports (export-peaks, export-soma) as a/ folders, their URLs in exports.json'],
    'previews-from-catalog': ['previews-from-catalog.mjs', 'fetch the previews the catalog has of a rebuild\'s rows into its folders (a rebuild made where their render isn\'t)'],
    'upload': ['upload-folders.mjs', 'upload a build\'s copied files (a/ folders) and previews (p/samples/) to threepipe cloud'],
    'insert': ['insert-catalog.mjs', 'write catalog.json\'s rows (files, tags, parts, links) to a catalog, local or remote'],
    'migrate-schema': ['migrate-schema.mjs', 'convert the catalog\'s rows of before 2026-12-10 to the current schema (the deploy\'s migration)'],
    'patch-generators': ['patch-generators.mjs', 'pin the generator modules of procedural assets by hash (a/ URL, sha256) in their rows'],
    'rename-source': ['rename-source.mjs', 'rename a source in the catalog tables, keeping everything else of its assets'],
    'patch-ambientcg': ['patch-ambientcg-files.mjs', 'add ambientCG\'s single files to rows already in the tables (new builds have them)'],
    'patch-material-parts': ['patch-material-parts.mjs', 'give the materials in the tables their maps as parts (thumbnails uploaded, then the rows written)'],
    'migrate-authors': ['migrate-authors.mjs', 'rewrite rows\' authors as objects (new builds write objects)'],
    'export-peaks': ['page-assets/exports/export-peaks.mjs', 'export the Peaks game\'s code-built models (cars, landmarks, trees, props) as GLBs from a threepipe-webgi checkout'],
    'export-soma': ['page-assets/exports/export-soma.mjs', 'export the SOMA wooden mannequin of three-motionbricks (its joint hierarchy, rest pose) as a GLB from a checkout'],
}

const [command, ...args] = process.argv.slice(2)
if (!command || !COMMANDS[command]) {
    if (command) console.error(`unknown command: ${command}\n`)
    console.log('npm run assets -- <command> [options]\n')
    for (const [name, [, doc]] of Object.entries(COMMANDS)) console.log(`  ${name.padEnd(18)} ${doc}`)
    process.exit(command ? 1 : 0)
}
const r = spawnSync(process.execPath, [path.join(here, COMMANDS[command][0]), ...args], {stdio: 'inherit'})
process.exit(r.status ?? 1)
