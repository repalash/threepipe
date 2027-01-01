// Builds the catalog of sample models from their sources: one GLB per model and catalog.json with what the table
// holds (`threepipe_assets` in services/cloud/teenybase.ts). It only reads the sources and writes locally; nothing is uploaded.
//
//   npm run assets -- catalog [--src /tmp/models-src] [--out tmp/models] [--group khronos|gltf-research-scenes|bucket] [--only Name[,Name…]] [--list world-assets.json]
//
// An asset has a kind (the viewer that shows it: model, material, environment, texture, page, animation, link, image, file) and a source (who made it:
// threepipe, poly-haven, khronos, ...); it is named <source>/<name>. Its files are in a folder of the buckets, the
// source's name when it was added (threepipe's own are in models, scenes, demos, minimal, tests): `folder`, which doesn't
// change when the source does, so the URLs don't either.
// Files go to <out>/samples/ as in the samples bucket, with the source's file name: `khronos/FlightHelmet.glb`, or a folder for
// a model of several files: `khronos/Box/glTF/Box.gltf`. Thumbnails, videos and screenshots can be redone, so they go to the
// cloud bucket's `p/samples/`, on the path of the model: <out>/p/samples/khronos/FlightHelmet/. The textures in a model are
// its parts (one per texture and material slot, with a thumbnail; the same image in several models of a folder is one
// thumbnail), not assets. `metadata.views` has the model's cameras.
//
// Groups (what --group builds; each row says its own source):
//   khronos                https://github.com/KhronosGroup/glTF-Sample-Assets (licenses in its REUSE.toml)
//   gltf-research-scenes   https://github.com/ErfanMo77/gltf-research-scenes (licenses in each conversion.yaml)
//   bucket                 the models already in the samples bucket (their top folder; source threepipe); the rows link to them where they are
//   poly-haven             models picked from https://polyhaven.com (CC0): the 2k glTF packed to one GLB, textures as WebP
//   poly-haven-models      every model of Poly Haven, from its API (CC0), the same way (--skip-existing, --drop-sources, --limit)
//   kenney, quaternius     the makers' packs listed in kenney-kits.json and quaternius-packs.json, one row per model (--kits)
//   smithsonian            every 3D model of the Smithsonian's Open Access (CC0 per model), the Medium GLB as it is
//   lists                  hand-picked files of any format, in scripts/sample-assets/lists/*.json (the 3D Viewer's samples);
//                          images (a picture, or a sequence's frames: `frames`, `fps`) and files (`preview`: a picture for its card) too
//   poly-haven-hdris, poly-haven-materials, ambientcg-hdris, ambientcg-materials
//                          every HDRI and material of Poly Haven and ambientCG (CC0), linked where they are: each row lists
//                          every resolution and format in metadata.files (--limit N: the first N of each, for a sample run)
//   ambientcg-textures     ambientCG's decals and atlases as textures (kind texture), their maps linked as single files
//   ambientcg-zip-textures ambientCG's brushes and terrains (only in zips): the maps of the smallest JPEG zip copied
//   pixar-128              Pixar One Twenty Eight (CC BY 4.0): each texture's colour, bump and normal TIFFs as PNG
//   solar-system-scope     Solar System Scope's planets, Sun, Moon and sky (CC BY 4.0): the 2k image, and the largest
//   nasa-blue-marble       NASA's Blue Marble: Next Generation, each month of 2004, and GEBCO's elevation and depth
//   physically-based       Physically Based's measured materials (CC0), each a threepipe material file (.pmat)
//   cgbookcase, texturecan PBR sets (CC0): the 1k maps copied to an a/ folder, a .pmat of them in another (mapsMaterial)
//   landmarks              Landmarks (Alex Wohlbruck and contributors, CC0): low-poly models of real buildings, bridges, monuments
//   simready               NVIDIA's SimReady assets (CC BY 4.0), in CodePawl's conversion to GLB: real objects, many with joints
//   scenario               the models of Scenario's 3D collection (CC BY 4.0) listed in scenario-models.json, with their .blend
//   sharetextures          ShareTextures' PBR sets (LicenseRef-ShareTextures), the same way
//   texture-ninja          Texture Ninja's photos (CC0): 2048 px copies (its host has no CORS), the originals linked
//
// Any format: a glTF is read here (counts, cameras, clips, embedded textures). Any other file is copied as it is, or zipped
// when that is clearly smaller or saves requests, and the render page counts what it loads (render-catalog.mjs).
import {execFileSync} from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {parseArgs} from 'node:util'
import {zipSync} from 'three/examples/jsm/libs/fflate.module.js'
import {Extension, getBounds, NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {dedup, meshopt, prune, textureCompress} from '@gltf-transform/functions'
import draco3d from 'draco3dgltf'
import {MeshoptDecoder, MeshoptEncoder} from 'meshoptimizer'
import sharp from 'sharp'
import {ambientcgPreviewFiles} from './ambientcg.mjs'
import {stageFolder} from './a-folders.mjs'
import {BUCKET_FOLDER_TAGS, BUCKET_MODELS, bucketName} from './bucket-models.mjs'
import {extensionOf, singleFileDefault, spdxOf} from './catalog-tables.mjs'
import {aiTags, toAuthors} from './authors.mjs'
import {generatorFile, generatorOf} from './generators.mjs'
import {FACETS, sizeFacet, unknownFacets} from './facets.mjs'
import {fileTags, partsOf, polyClass, sceneTriangles, tagsOf} from './gltf-info.mjs'
import {DONE} from './previews.mjs'

const {values: args} = parseArgs({options: {
    src: {type: 'string', default: '/tmp/models-src'},
    out: {type: 'string', default: 'tmp/models'},
    group: {type: 'string'}, // one group (below) instead of all
    only: {type: 'string'},
    list: {type: 'string'}, // with --group lists: one list file of lists/ (e.g. world-assets.json), not all
    limit: {type: 'string'}, // HDRI and material sets, poly-haven-models: the first N assets of each
    // with --skip-existing in batches: leave out what failed in an earlier batch of this group too (its names are kept in
    // <src>/failed-<group>.json): else they come first in every batch, and a batch of only failures ends the run
    'skip-failed': {type: 'boolean', default: false},
    'skip-existing': {type: 'boolean', default: false}, // poly-haven-models, smithsonian, landmarks, simready, scenario, cgbookcase, sharetextures, texture-ninja: leave out the assets the catalog has (--api)
    'drop-sources': {type: 'boolean', default: false}, // poly-haven-models, smithsonian, cgbookcase, sharetextures, texture-ninja: delete each model's download once it is staged
    api: {type: 'string', default: 'https://cloud.threepipe.org'},
    kits: {type: 'string'}, // kenney, quaternius: some kits or packs only, by name (car-kit,furniture-kit)
}})
/** --only: one name, or several, comma-separated */
const onlyNames = args.only ? new Set(args.only.split(',').map(x => x.trim()).filter(Boolean)) : undefined
// v1.3.0: transmissive materials have KHR_materials_volume (upstream f5cf8a25), so their glass and water are solid
const RESEARCH_TAG = 'v1.4.0'
const SAMPLES = 'https://samples.threepipe.org'
const FILES = 'https://files.threepipe.org'
// Rooms the camera test gets wrong: seen from inside (with no camera in the file), and turned only a little (with one,
// outside the bounds of an open box, where a full turn shows its back).
const INSIDE = new Set(['Sponza', 'sponza-ssgi-ssr', 'cornell-box', 'cornell-caustic', 'house', 'veach-ajar', 'veach-bidir', 'veach-mis'])
const MAX_BYTES = 1024 * 1024 * 1024 // the largest file the cloud takes, in parts over 90 MB (UPLOAD_FILE_MAX_BYTES, services/cloud/src/limits.ts)

/**
 * The views of a model, in the file's coordinates: its cameras, or a view from inside for a room with none. The first is
 * the one to render from; an app can offer them all.
 */
function viewsOf(root, name, saved) {
    const scene = root.getDefaultScene() ?? root.listScenes()[0]
    if (!scene) return []
    const {min, max} = getBounds(scene)
    const center = min.map((v, i) => (v + max[i]) / 2)
    const radius = Math.hypot(...max.map((v, i) => v - min[i])) / 2 || 1
    const views = []
    const xyz = v => [v.x, v.y, v.z]
    if (saved?.position && saved.target) { // the camera the file was saved with in the viewer: it is the view to render from
        const position = xyz(saved.position)
        views.push({
            name: 'saved', saved: true, position, target: xyz(saved.target), yfov: saved.fov ? saved.fov * Math.PI / 180 : undefined,
            inside: INSIDE.has(name) || position.every((v, i) => v > min[i] && v < max[i]),
        })
    }
    for (const node of root.listNodes()) {
        const camera = node.getCamera()
        if (!camera || camera.getType() !== 'perspective') continue
        const position = node.getWorldTranslation()
        const [x, y, z, w] = node.getWorldRotation()
        const forward = [-2 * (x * z + w * y), -2 * (y * z - w * x), -1 + 2 * (x * x + y * y)] // -z, turned by the rotation
        // the turn goes around what it looks at
        const distance = Math.max(forward.reduce((n, v, i) => n + v * (center[i] - position[i]), 0), radius * 0.25)
        views.push({
            name: camera.getName() || node.getName() || 'camera', position,
            target: position.map((v, i) => v + forward[i] * distance),
            yfov: camera.getYFov(), aspect: camera.getAspectRatio() || undefined,
            // inside the model's bounds: a room, where a full turn would go through the walls
            inside: INSIDE.has(name) || position.every((v, i) => v > min[i] && v < max[i]),
        })
    }
    if (!views.length && INSIDE.has(name)) {
        // from one end of the longest side, at a person's height in the room, along the middle
        const size = max.map((v, i) => v - min[i])
        const long = size[0] >= size[2] ? 0 : 2
        const position = [...center]
        position[long] = min[long] + size[long] * 0.22
        position[1] = min[1] + size[1] * 0.2
        const target = [...center]
        target[1] = position[1] + size[1] * 0.08
        views.push({name: 'inside', position, target, yfov: 1.1, inside: true})
    }
    return views
}

/**
 * The clips of a model, and those to play together. glTF doesn't say which play together: clips that move the same
 * property of the same node are alternatives (the walk and the run of a character), so the first one wins; clips that
 * move different things are parts of one scene.
 */
function animationsOf(root) {
    const moved = new Set(), play = []
    const animations = root.listAnimations().map((animation, index) => {
        const name = animation.getName() || `animation_${index}` // the name three.js GLTFLoader gives an unnamed clip
        const targets = animation.listChannels().map(c => `${root.listNodes().indexOf(c.getTargetNode())}|${c.getTargetPath()}`)
        if (!targets.some(t => moved.has(t))) {
            play.push(name)
            targets.forEach(t => moved.add(t))
        }
        const seconds = Math.max(0, ...animation.listSamplers().map(s => s.getInput()?.getMax([])[0] ?? 0))
        return {name, seconds: Math.round(seconds * 1000) / 1000}
    })
    return {animations, play}
}

/** The JSON of a file as it is: gltf-transform leaves out the extensions it doesn't know, like the viewer settings. */
async function rawJson(file) {
    const bytes = Buffer.from(/^https?:/.test(file) ? await (await fetch(file)).arrayBuffer() : fs.readFileSync(file))
    return JSON.parse(bytes.toString('utf8', 0, 4) === 'glTF' ? bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)) : bytes.toString('utf8'))
}

/**
 * A Khronos sample's version as a file: `format` the file's extension, `variant` the version's name without glTF
 * (glTF-Draco → draco, glTF-KTX-BasisU → ktx2, glTF-Binary-KTX-ETC1S-Draco → ktx2-etc1s-draco; glTF and glTF-Binary are
 * the plain files: none).
 */
function khronosFile(version, file) {
    const variant = version.replace(/^glTF(-Binary)?-?/, '').toLowerCase().replace('ktx-basisu', 'ktx2').replace(/^ktx-/, 'ktx2-')
    return {format: path.extname(file).slice(1).toLowerCase(), ...variant ? {variant: variant === 'embedded' ? 'embedded' : variant} : {}}
}

const run = (cmd, ...a) => execFileSync(cmd, a, {stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', maxBuffer: 1 << 28}).trim()
/**
 * Downloads to `dest` through `<dest>.part`, renamed only when the download is whole: the cache of a build is what exists,
 * so an interrupted download (an error, the build stopped) never looks done to the next build.
 */
function saveUrl(url, dest) {
    const part = dest + '.part'
    try {
        run('curl', '-sSLf', '-o', part, url)
    } catch (e) {
        fs.rmSync(part, {force: true})
        throw e
    }
    fs.renameSync(part, dest)
}
/** Unpacks an archive (zip, or 7z: needs 7z, from p7zip) to `dir` through `<dir>.part`, renamed when it is all there. */
function unpack(archive, dir) {
    const part = dir + '.part'
    fs.rmSync(part, {recursive: true, force: true})
    try {
        if (/\.7z$/i.test(archive)) run('7z', 'x', '-y', `-o${part}`, archive)
        else run('unzip', '-q', '-o', archive, '-d', part)
    } catch (e) {
        fs.rmSync(part, {recursive: true, force: true})
        throw e
    }
    // a zip can store read-only files and folders; some disks (a mounted host folder) refuse the change: no matter there
    try { run('chmod', '-R', 'u+rwX', part) } catch { /* left as unpacked */ }
    fs.renameSync(part, dir)
}

function fetchRepo(url, dir, ref) {
    if (fs.existsSync(dir)) return
    run('git', 'clone', '-q', '--depth', '1', ...ref ? ['--branch', ref] : [], url, dir)
}

/** The annotations of a REUSE.toml, by model: {license, authors}. Later entries for a path add to earlier ones. */
function parseReuse(text) {
    const out = {}
    for (const block of text.split('[[annotations]]').slice(1)) {
        const name = /path\s*=\s*"Models\/([^/"*]+)/.exec(block)?.[1]
        if (!name) continue
        const license = /SPDX-License-Identifier"?\s*=\s*"([^"]+)"/.exec(block)?.[1]
        const copy = /SPDX-FileCopyrightText"?\s*=\s*(\[[^\]]*\]|"[^"]*")/s.exec(block)?.[1]
        out[name] = {license, authors: copy ? [...copy.matchAll(/"([^"]+)"/g)].map(m => m[1]) : undefined}
    }
    return out
}

/** The links and author in the Source section of a research scene's README. */
function parseSceneReadme(text) {
    const section = /## Source\n([\s\S]*?)(?:\n## |$)/.exec(text)?.[1] ?? ''
    const links = [...section.matchAll(/^- ([^:\n]+): \[[^\]]*\]\((https?:[^)]+)\)/gm)].map(m => ({label: m[1], url: m[2]}))
    const author = /^- Original author: (.+)$/m.exec(section)?.[1]
    return {links, authors: author ? [author] : undefined}
}

/**
 * A name for paths, the same in both buckets: letters, digits, dot, dash and underscore. The source's name stays in
 * `label`. Accents go; a name with no Latin letters left becomes a hash of itself. Case stays, so a model keeps the name it
 * is known by.
 */
function slugOf(name) {
    const slug = name.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/-{2,}/g, '-').replace(/^[-.]+|[-.]+$/g, '')
    return slug || `asset-${crypto.createHash('sha256').update(name.normalize('NFC')).digest('hex').slice(0, 8)}`
}

const IMAGE = /\.(jpe?g|png|webp|gif)$/i

/** The source's images of a model, as they are in its repository: [{file, label}]. */
const imagesIn = (dir, label) => !fs.existsSync(dir) ? [] : fs.readdirSync(dir).filter(f => IMAGE.test(f)).sort()
    .filter(f => fs.statSync(path.join(dir, f)).size > 1024) // a Git LFS pointer is not an image
    .map(f => ({file: path.join(dir, f), label: label(f)}))

function* khronos() {
    const dir = path.join(args.src, 'glTF-Sample-Assets')
    fetchRepo('https://github.com/KhronosGroup/glTF-Sample-Assets', dir)
    const sha = run('git', '-C', dir, 'rev-parse', 'HEAD')
    const reuse = parseReuse(fs.readFileSync(path.join(dir, 'REUSE.toml'), 'utf8'))
    for (const m of JSON.parse(fs.readFileSync(path.join(dir, 'Models/model-index.json'), 'utf8'))) {
        const glb = m.variants['glTF-Binary']
        const variant = glb ? 'glTF-Binary' : m.variants.glTF ? 'glTF' : Object.keys(m.variants)[0]
        const license = reuse[m.name]
        yield {
            source: 'khronos', name: m.name, label: m.label, tags: m.tags ?? [],
            license: license?.license, authors: license?.authors,
            source_url: `https://github.com/KhronosGroup/glTF-Sample-Assets/tree/${sha}/Models/${encodeURIComponent(m.name)}`, links: [],
            file: path.join(dir, 'Models', m.name, variant, m.variants[variant]),
            changes: null,
            images: imagesIn(path.join(dir, 'Models', m.name, 'screenshot'), f => f.replace(IMAGE, '').replace(/^screenshot-?/, '') || 'screenshot'),
            // the other versions Khronos has (Draco, KTX, ...), read from its repository
            files: Object.entries(m.variants).filter(([v]) => v !== variant).map(([v, f]) => ({
                ...khronosFile(v, f), label: v, url: `https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/${sha}/Models/${encodeURIComponent(m.name)}/${v}/${encodeURIComponent(f)}`,
            })),
        }
    }
}

/**
 * Models that don't load or render right, by their path in the samples bucket: the reason in metadata.broken, which makes
 * the status `broken` (catalog-tables.mjs statusOf; lists show `ok` by default). A list entry says it as `broken`.
 */
const BROKEN = {
    // demos/classic-watch.glb was here (a dead texture threw on load); it renders right since 2026-11-26
}

/** The GLB in a zip, to read it: gltf-transform reads a GLB or a glTF only. */
function unzipped(url, name) {
    const dir = path.join(args.src, 'threepipe-zips', name)
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(path.dirname(dir), {recursive: true})
        saveUrl(url, `${dir}.zip`)
        unpack(`${dir}.zip`, dir)
        fs.rmSync(`${dir}.zip`)
    }
    return path.join(dir, fs.readdirSync(dir).find(f => /\.(glb|gltf)$/.test(f)))
}

/**
 * The models already in the samples bucket (bucket-models.mjs): the rows link to them where they are. threepipe's own
 * are source threepipe; copies of others' models have their maker's source, licence and credit, and a copy of an asset
 * the catalog has from its source is hidden with a `variant_of` link to it. The tag of the folder tells them apart.
 */
function* bucket() {
    for (const b of BUCKET_MODELS) {
        const name = b.name ?? bucketName(b.file)
        const folder = b.file.split('/')[0], tag = BUCKET_FOLDER_TAGS[folder]
        const source = b.source ?? 'threepipe'
        yield {
            relations: b.variant_of ? [['variant_of', b.variant_of]] : undefined,
            source, folder, name, label: name.replaceAll('-', ' '), tags: tag ? [tag] : [],
            license: b.license, authors: b.authors, source_url: b.source_url, license_note: b.license_note, markers: b.hidden ? {hidden: b.hidden} : undefined,
            links: [], file: `${SAMPLES}/${b.file}`, linked: true, read: b.file.endsWith('.zip') ? unzipped(`${SAMPLES}/${b.file}`, name) : undefined, changes: null,
        }
    }
}

/**
 * Models picked from Poly Haven for the examples (CC0, https://polyhaven.com/license), by their Poly Haven id. Each is its 2k
 * glTF packed to one GLB with WebP textures (quality 85): about a quarter of the size, with no visible change in threepipe.
 */
const POLY_HAVEN = ['marble_bust_01', 'horse_statue_01', 'mid_century_lounge_chair', 'Camera_01', 'rubber_duck_toy']
const POLY_HAVEN_RES = '2k'

function* polyHaven() {
    yield* polyHavenModelRows(POLY_HAVEN)
}

/**
 * Every model of Poly Haven (its API, CC0), but the ones the catalog has already (`--skip-existing`: their rows, previews
 * and URLs stay as they are). Copied to an a/ folder each; the source's files are deleted once a model is staged
 * (`--drop-sources`), so a build of all of them needs about the space of one model at a time.
 */
function* polyHavenModels() {
    const ids = Object.keys(JSON.parse(run('curl', '-sSLf', 'https://api.polyhaven.com/assets?t=models'))).sort()
    const have = args['skip-existing'] ? catalogNames('poly-haven') : new Set()
    yield* polyHavenModelRows(limited(ids.filter(id => !have.has(id.toLowerCase()) && !POLY_HAVEN.includes(id))), true)
}

/** The names a source has in the catalog (lower case), read from the public API, page by page */
function catalogNames(source) {
    const names = new Set()
    let next = ''
    do {
        const page = JSON.parse(run('curl', '-sSLf', `${args.api}/api/v1/catalog/assets?source=${source}&status=ok&limit=100${next ? '&cursor=' + next : ''}`))
        for (const a of page.items) names.add(a.name.toLowerCase())
        next = page.next
    } while (next)
    return names
}

// ---- Packs: every model of a maker's kits or packs (Kenney, Quaternius), one row each ----

const HERE = path.dirname(fileURLToPath(import.meta.url))
/**
 * The files a model uses, by the order of the formats a pack has: the GLB, else glTF, else OBJ, else FBX, else 3DS (threepipe
 * loads it with plugin-extra-importers; Quaternius's 5 Low Poly Trees has only 3DS and .blend)
 */
const PACK_FORMATS = ['glb', 'gltf', 'obj', 'fbx', '3ds']
const titleOf = stem => stem.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).trim()

/**
 * What a model file holds: geometry (something to draw) and animation (clips), read from the file. A file with
 * clips and nothing to draw is an animation (Kenney's Animated Characters keep their clips in such FBX files); one with
 * neither is not a model. 3DS is taken as geometry (no clips are read from it).
 */
function fileContents(file) {
    const ext = path.extname(file).slice(1).toLowerCase()
    if (ext === 'glb' || ext === 'gltf') {
        const b = fs.readFileSync(file)
        const json = JSON.parse(ext === 'gltf' ? b.toString('utf8') : b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'))
        return {geometry: (json.meshes ?? []).length > 0, animation: (json.animations ?? []).length > 0}
    }
    if (ext === 'obj') return {geometry: /^f\s/m.test(fs.readFileSync(file, 'utf8')), animation: false}
    if (ext === 'fbx') {
        // binary FBX keeps its node names as ASCII, as an ASCII FBX does: a mesh is a Geometry node, clips AnimationStacks
        const b = fs.readFileSync(file)
        return {geometry: b.includes('Geometry'), animation: b.includes('AnimationStack')}
    }
    return {geometry: true, animation: false}
}

/**
 * A GLB whose materials have no colour map gets `uri` as their colour map, an image file next to it (a link in the GLB's
 * JSON, like the textures of Kenney's other kits; nothing is embedded): Kenney's Animated Characters ship their skins as
 * separate PNGs, and their models are white without one. Returns whether the file changed.
 */
function linkColourMap(glbPath, uri) {
    const b = fs.readFileSync(glbPath)
    const jsonLength = b.readUInt32LE(12)
    const json = JSON.parse(b.subarray(20, 20 + jsonLength).toString('utf8'))
    const plain = (json.materials ?? []).filter(m => !m.pbrMetallicRoughness?.baseColorTexture)
    if (!plain.length) return false
    json.images = [...json.images ?? [], {uri, mimeType: 'image/png'}]
    json.textures = [...json.textures ?? [], {source: json.images.length - 1}]
    for (const m of plain) m.pbrMetallicRoughness = {...m.pbrMetallicRoughness, baseColorTexture: {index: json.textures.length - 1}}
    let text = Buffer.from(JSON.stringify(json), 'utf8')
    text = Buffer.concat([text, Buffer.alloc((4 - text.length % 4) % 4, 0x20)]) // the JSON chunk is padded with spaces
    const rest = b.subarray(20 + jsonLength) // the BIN chunk, as it was
    const header = Buffer.alloc(20)
    header.write('glTF', 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(20 + text.length + rest.length, 8)
    header.writeUInt32LE(text.length, 12); header.write('JSON', 16)
    fs.writeFileSync(glbPath, Buffer.concat([header, text, rest]))
    return true
}

/** The files a model file uses, relative to its folder: a glTF's buffers and images, an OBJ's MTL and its maps */
function usedFiles(file) {
    const dir = path.dirname(file)
    const ext = path.extname(file).slice(1).toLowerCase()
    const local = uri => uri && !/^(data:|[a-z]+:\/\/)/i.test(uri) ? decodeURIComponent(uri) : undefined
    if (ext === 'glb' || ext === 'gltf') {
        let json
        if (ext === 'gltf') json = JSON.parse(fs.readFileSync(file, 'utf8'))
        else {
            const b = fs.readFileSync(file)
            json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'))
        }
        return [...json.buffers ?? [], ...json.images ?? []].map(x => local(x.uri)).filter(Boolean)
    }
    if (ext === 'obj') {
        const libs = [...fs.readFileSync(file, 'utf8').matchAll(/^mtllib\s+(.+)$/gm)].map(m => m[1].trim()).filter(l => fs.existsSync(path.join(dir, l)))
        const maps = libs.flatMap(l => [...fs.readFileSync(path.join(dir, l), 'utf8').matchAll(/^\s*(?:map_\w+|bump|disp|norm)\s+(?:-\S+\s+\S+\s+)*(.+)$/gm)].map(m => m[1].trim()))
        return [...libs, ...maps]
    }
    // FBX, 3DS: the images next to it (their texture paths are often the maker's disk; loaders find them by name)
    return fs.readdirSync(dir).filter(f => /\.(png|jpe?g|tga)$/i.test(f))
}

/** Kenney's 3D kits (CC0, https://kenney.nl), from the zips Kenney posted on OpenGameArt (kenney.nl refuses scripts) */
const kenney = () => packRows({source: 'kenney', list: 'kenney-kits.json', tags: ['kenney', 'low-poly'],
    author: {name: 'Kenney', role: 'author', kind: 'organisation', url: 'https://kenney.nl'}, sourceUrl: kit => kit.kenney})
/** Quaternius's packs (https://quaternius.com), from the zips on OpenGameArt (the site's downloads are Drive folders) */
const quaternius = () => packRows({source: 'quaternius', list: 'quaternius-packs.json', tags: ['quaternius', 'low-poly'],
    author: {name: 'Quaternius', role: 'author', kind: 'person', url: 'https://quaternius.com'}, sourceUrl: kit => kit.oga})

/**
 * A maker's packs, from a list (`kits`: {kit, label, zip, license?, ...}) next to this script: one row per model, named
 * <kit>-<model>, tagged `kit:<source>-<kit>`, with the maker's preview image as its thumbnail until our render; each
 * model's files (its GLB and the textures it uses, or its OBJ, MTL and maps) in an a/ folder.
 */
function* packRows({source, list, tags, author, sourceUrl}) {
    const {kits} = JSON.parse(fs.readFileSync(path.join(HERE, list), 'utf8'))
    const only = args.kits ? new Set(args.kits.split(',')) : undefined
    for (const kit of limited(kits.filter(k => !only || only.has(k.kit)))) {
        const root = path.join(args.src, source, kit.kit)
        try {
            // a pack is one archive, or several unpacked into one folder (Sci-Fi Essentials: its models, then their textures)
            // each archive unpacked to raw/<n>, the folder renamed to raw once all are there (a zip, or a 7z: a few of
            // Quaternius's packs)
            if (!fs.existsSync(path.join(root, 'raw'))) {
                const staging = path.join(root, 'raw-unpacking')
                fs.rmSync(staging, {recursive: true, force: true})
                for (const [i, url] of (kit.zips ?? [kit.zip]).entries()) {
                    const zip = path.join(args.src, source, 'zips', decodeURIComponent(path.basename(new URL(url).pathname)))
                    if (!fs.existsSync(zip)) {
                        fs.mkdirSync(path.dirname(zip), {recursive: true})
                        saveUrl(url, zip)
                    }
                    fs.mkdirSync(staging, {recursive: true})
                    unpack(zip, path.join(staging, String(i)))
                }
                fs.renameSync(staging, path.join(root, 'raw'))
            }
        } catch (e) {
            fs.rmSync(path.join(root, 'raw-unpacking'), {recursive: true, force: true}) // unpacked again next time
            failed.push({source, name: kit.kit, error: `download: ${String(e.message ?? e).slice(0, 120)}`})
            continue
        }
        const all = fs.readdirSync(path.join(root, 'raw'), {recursive: true, withFileTypes: true}).filter(f => f.isFile())
            .map(f => path.join(f.parentPath, f.name))
        const format = PACK_FORMATS.find(ext => all.some(f => f.toLowerCase().endsWith('.' + ext)))
        if (!format) {
            // never left out unseen: a pack with no model we take is a failure of the build
            failed.push({source, name: kit.kit, error: `no model in ${PACK_FORMATS.join(', ')} (${[...new Set(all.map(f => path.extname(f).toLowerCase()))].join(' ')})`})
            continue
        }
        const models = all.filter(f => f.toLowerCase().endsWith('.' + format)).sort()
        const byName = new Map(all.map(f => [path.basename(f).toLowerCase(), f]))
        // Kenney's image of each model: Previews/<model>.png, or in older kits Isometric/<model>_SW.png (one of four views)
        const previews = new Map([
            ...all.filter(f => /isometric\//i.test(f) && /_SW\.png$/i.test(f)).map(f => [path.parse(f).name.replace(/_SW$/i, '').toLowerCase(), f]),
            ...all.filter(f => /previews?\//i.test(f) && /\.png$/i.test(f)).map(f => [path.parse(f).name.toLowerCase(), f]),
        ])
        // a pack can have one model name twice (two folders of the same pack): a copy of a model already taken is left
        // out, another model gets its folder's name in its own
        const seen = new Map()
        const entries = []
        for (const model of models) {
            const base = path.parse(model).name
            const bytes = fs.readFileSync(model)
            const twin = seen.get(base.toLowerCase())
            if (twin?.some(b => b.equals(bytes))) continue
            seen.set(base.toLowerCase(), [...twin ?? [], bytes])
            const contents = fileContents(model)
            if (!contents.geometry && !contents.animation) {
                failed.push({source, name: `${kit.kit}-${base}`, error: 'nothing to draw and no animation in the file'})
                continue
            }
            entries.push({model, stem: twin ? `${path.basename(path.dirname(model))}-${base}` : base, clip: !contents.geometry})
        }
        // clips (files with animation and nothing to draw): animation assets that play on the pack's models, which share
        // their skeleton: every model and clip of the pack gets its rig tag, and a clip's preview plays on the first model
        const target = entries.find(e => !e.clip)
        const rig = entries.some(e => e.clip) ? `rig:${source}-${kit.kit}` : undefined
        // a pack's skins (Kenney's Animated Characters: Skins/*.png, one UV layout for every model): the first is linked as
        // the colour map of a GLB that has none, and every skin goes in the model's folder to swap in
        const skins = all.filter(f => /(^|\/)skins\/[^/]+\.png$/i.test(path.relative(path.join(root, 'raw'), f).replace(/\\/g, '/'))).sort()
        for (const {model, stem, clip} of entries) {
            if (clip && !target) {
                failed.push({source, name: `${kit.kit}-${stem}`, error: 'an animation, and the pack has no model to play it on'})
                continue
            }
            const stage = path.join(root, 'models', slugOf(stem))
            fs.rmSync(stage, {recursive: true, force: true})
            fs.mkdirSync(stage, {recursive: true})
            // each file the model uses, at the path it names; one that is not there is looked up by its name anywhere in the
            // pack (Quaternius's MegaKits keep the textures in their own folder) and put where the model expects it
            const from = rel => fs.existsSync(path.join(path.dirname(model), rel)) ? path.join(path.dirname(model), rel) : byName.get(path.basename(rel).toLowerCase())
            const used = [...new Set(usedFiles(model))].filter(rel => from(rel))
            for (const rel of [path.basename(model), ...used]) {
                const dest = path.join(stage, rel)
                if (!path.resolve(dest).startsWith(path.resolve(stage) + path.sep)) continue // a path outside the model's folder
                fs.mkdirSync(path.dirname(dest), {recursive: true})
                fs.copyFileSync(from(rel), dest)
            }
            let skinned = false
            if (skins.length && format === 'glb' && !clip) {
                skinned = linkColourMap(path.join(stage, path.basename(model)), `Skins/${path.basename(skins[0])}`)
                if (skinned) {
                    fs.mkdirSync(path.join(stage, 'Skins'), {recursive: true})
                    for (const s of skins) fs.copyFileSync(s, path.join(stage, 'Skins', path.basename(s)))
                    used.push(...skins.map(s => `Skins/${path.basename(s)}`))
                }
            }
            const preview = previews.get(stem.toLowerCase())
            yield {
                source, name: `${kit.kit}-${stem}`, label: `${titleOf(stem)} (${kit.label})`,
                tags: [`kit:${source}-${kit.kit}`, ...tags, ...rig ? [rig] : [], ...clip ? ['animation', 'skeletal'] : []],
                ...clip ? {kind: 'animation', relations: [['preview_on', `${source}/${kit.kit}-${target.stem}`]]} : {},
                license: kit.license ?? 'CC0-1.0', authors: [author],
                source_url: sourceUrl(kit), links: [],
                changes: skinned ? `the kit's first skin, Skins/${path.basename(skins[0])}, linked as the colour map (the kit's ${skins.length} skins are in the folder)` : null,
                file: path.join(stage, path.basename(model)),
                // a GLB with the files it uses in a folder (Kenney: the kit's colour map); a glTF packed to one GLB with WebP
                // textures (Quaternius's MegaKits share large trim textures: a folder each would copy them into every model);
                // an OBJ, FBX or 3DS zipped with its files (addOther)
                ...format === 'glb' ? {several: used.length > 0} : format === 'gltf' ? {pack: true, changes: 'packed to one GLB from the glTF, textures to WebP (quality 85)'} : {extra: used},
                images: preview ? [{file: preview, label: 'preview'}] : [], sourceThumb: true,
            }
            if (args['drop-sources']) fs.rmSync(stage, {recursive: true, force: true})
        }
        if (args['drop-sources']) fs.rmSync(path.join(root, 'raw'), {recursive: true, force: true})
    }
}

/** Poly Haven models by id: the 2k glTF packed to one GLB with WebP textures, every resolution's glTF linked */
function* polyHavenModelRows(ids, thumbFromSource = false) {
    const api = id => JSON.parse(run('curl', '-sSLf', `https://api.polyhaven.com/${id}`))
    for (const id of ids) {
        const dir = path.join(args.src, 'poly-haven', id)
        let info, gltfs
        try {
            info = api(`info/${id}`)
            gltfs = api(`files/${id}`).gltf ?? {}
        } catch (e) {
            failed.push({source: 'poly-haven', name: id, error: `Poly Haven's API: ${String(e.message ?? e).slice(0, 120)}`})
            continue
        }
        // 2k, else the nearest resolution it has (a few models have only 1k, or only 4k and up)
        const near = Object.keys(gltfs).sort((a, b) => Math.abs(resolutionOrder(a) - resolutionOrder(POLY_HAVEN_RES)) - Math.abs(resolutionOrder(b) - resolutionOrder(POLY_HAVEN_RES)) || resolutionOrder(a) - resolutionOrder(b))[0]
        if (!near) {
            failed.push({source: 'poly-haven', name: id, error: 'no glTF on Poly Haven'})
            continue
        }
        const chosen = gltfs[near].gltf
        const file = path.join(dir, path.basename(new URL(chosen.url).pathname))
        if (!fs.existsSync(file)) {
            try {
                fs.mkdirSync(dir, {recursive: true})
                for (const [rel, {url}] of Object.entries(chosen.include ?? {})) {
                    const dest = path.join(dir, rel)
                    if (!path.resolve(dest).startsWith(path.resolve(dir) + path.sep)) throw new Error(`${rel} is outside the model folder`)
                    fs.mkdirSync(path.dirname(dest), {recursive: true})
                    saveUrl(url, dest)
                }
                // the glTF last: its file there means every file it uses is
                saveUrl(chosen.url, file)
            } catch (e) {
                fs.rmSync(dir, {recursive: true, force: true})
                failed.push({source: 'poly-haven', name: id, error: `download: ${String(e.message ?? e).slice(0, 120)}`})
                continue
            }
        }
        const thumb = path.join(dir, 'thumbnail.png')
        if (!fs.existsSync(thumb)) {
            try {
                saveUrl(`https://cdn.polyhaven.com/asset_img/thumbs/${id}.png?width=1024&height=1024`, thumb)
            } catch { /* no thumbnail: the row goes without the source's image */ }
        }
        yield {
            source: 'poly-haven', name: id, label: info.name ?? id, tags: (info.categories ?? []).filter(c => !c.startsWith('collection:')),
            license: 'CC0-1.0',
            // {name: role}: All is the author, other roles (Photography, Texturing) co-authors, their words kept as credit
            authors: polyHavenAuthors(info),
            source_url: `https://polyhaven.com/a/${id}`, links: [], file, pack: true,
            changes: `packed to one GLB from the ${near} glTF, textures to WebP (quality 85)`,
            images: fs.existsSync(thumb) && fs.statSync(thumb).size > 1024 ? [{file: thumb, label: 'thumbnail'}] : [],
            files: Object.entries(gltfs).map(([res, v]) => ({format: 'gltf', resolution: res, label: `${res} glTF (original)`, url: v.gltf.url})),
            ...info.dimensions ? {extra: {dimensions_mm: info.dimensions}} : {}, // Poly Haven measures in millimetres
            ...thumbFromSource ? {sourceThumb: true} : {},
        }
        // resumed after the row is built and its copy staged: the source's files are not needed any more
        if (args['drop-sources']) fs.rmSync(dir, {recursive: true, force: true})
    }
}

// ---- Smithsonian: the 3D models of the Smithsonian's Open Access (CC0), one row each ----

/** The Smithsonian's answer to a HEAD of each URL, cached in --src (a rebuild asks again only what it never asked) */
let siHeads
async function siPresent(files) {
    const cache = path.join(args.src, 'smithsonian', 'heads.json')
    siHeads ??= fs.existsSync(cache) ? JSON.parse(fs.readFileSync(cache, 'utf8')) : {}
    const out = []
    for (const f of files) {
        if (siHeads[f.url] === undefined) {
            let status
            for (let attempt = 0; attempt < 4 && (status === undefined || status >= 500 || status === 429); attempt++) {
                if (attempt) await new Promise(r => setTimeout(r, 1000 * 2 ** attempt))
                status = await fetch(f.url, {method: 'HEAD', redirect: 'follow'}).then(r => r.status, () => undefined)
            }
            if (status === undefined) { out.push(f); continue } // no answer: kept (the insert checks it again)
            siHeads[f.url] = status
            fs.mkdirSync(path.dirname(cache), {recursive: true})
            fs.writeFileSync(cache, JSON.stringify(siHeads))
        }
        if (siHeads[f.url] !== 404 && siHeads[f.url] !== 410) out.push(f)
    }
    return out
}

/** The units' natural history collections that are animals or plants: their models get the category facet */
const SI_CATEGORY = {NMNHMAMMALS: 'animal', NMNHINV: 'animal', NMNHPALEO: 'animal', NMNHFISHES: 'animal', NMNHHERPS: 'animal',
    NMNHBIRDS: 'animal', NMNHENTO: 'animal', NMNHBOTANY: 'plant'}
const SI_SEARCH = 'https://api.si.edu/openaccess/api/v1.0/search'
const SI_FILES = 'https://3d-api.si.edu/api/v1.0/content/file/search'

/**
 * Every 3D model in the Smithsonian's Open Access records (https://3d.si.edu): the records come from the Open Access API
 * (the records with a Voyager scene, 1000 a request; its key is SI_API_KEY from api.data.gov, else DEMO_KEY, enough for
 * the few requests of a build), each model's files from the 3D API (no key). Only a model whose own usage is CC0 is taken.
 * The Medium GLB (2k textures, Draco) is copied to an a/ folder as it is; the High (4k) and Low (1k) GLBs and the full
 * resolution scan are linked where they are (the 3D API sends CORS headers). The Smithsonian's scene image is the
 * thumbnail until our render.
 */
async function* smithsonian() {
    const root = path.join(args.src, 'smithsonian')
    const key = process.env.SI_API_KEY || 'DEMO_KEY'
    const records = []
    for (let start = 0; ; start += 1000) {
        const page = path.join(root, `records-${start}.json`)
        if (!fs.existsSync(page)) {
            fs.mkdirSync(root, {recursive: true})
            saveUrl(`${SI_SEARCH}?q=3d_voyager&rows=1000&start=${start}&api_key=${key}`, page)
        }
        const r = JSON.parse(fs.readFileSync(page, 'utf8')).response
        records.push(...r.rows)
        if (start + 1000 >= r.rowCount) break
    }
    const models = records.flatMap(record => (record.content.descriptiveNonRepeating.online_media?.media ?? [])
        .filter(m => m.type === '3d_voyager' && m.usage?.access === 'CC0').map(media => ({record, media})))
    const have = args['skip-existing'] ? catalogNames('smithsonian') : new Set()
    const slug = s => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)
    // one package can be the model of several records (a specimen's and one of its parts'): each package once, the first
    // record's; a name is its label's slug and the package id's first 8 hex, the whole id if two packages would share it
    const byId = new Map()
    for (const m of models) {
        const id = m.media.id.replace(/^3d_package:/, '')
        if (!byId.has(id)) byId.set(id, {...m, id})
    }
    const taken = new Set()
    const named = [...byId.values()].map(m => {
        const label = m.media.resources?.find(r => r.name)?.name ?? m.record.title
        let name = `${slug(label) || 'model'}-${m.id.slice(0, 8)}`
        if (taken.has(name)) name = `${slug(label) || 'model'}-${m.id}`
        taken.add(name)
        return {...m, label, name}
    })
    for (const {record, media, id, label, name} of limited(named.filter(m => !have.has(m.name)))) {
        const dir = path.join(root, id)
        const dn = record.content.descriptiveNonRepeating
        let files
        try {
            const list = path.join(dir, 'files.json')
            if (!fs.existsSync(list)) {
                fs.mkdirSync(dir, {recursive: true})
                saveUrl(`${SI_FILES}?model_url=${id}&rows=100`, list)
            }
            files = JSON.parse(fs.readFileSync(list, 'utf8')).rows.map(r => r.content)
        } catch (e) {
            failed.push({source: 'smithsonian', name, error: `3D API: ${String(e.message ?? e).slice(0, 120)}`})
            continue
        }
        const glb = quality => files.find(f => f.usage === 'Web3D' && f.file_type === 'glb' && f.quality === quality)
        const chosen = glb('Medium') ?? glb('High') ?? glb('Low')
        if (!chosen) {
            failed.push({source: 'smithsonian', name, error: `no Web3D GLB (${files.map(f => `${f.usage} ${f.quality} ${f.file_type}`).join(', ')})`})
            continue
        }
        const file = path.join(dir, path.basename(new URL(chosen.uri).pathname))
        // the scene image: the one the 3D API lists, else (a third of the packages list none, but have them) the record's
        // thumbnail link's high and medium versions, at the same path (scene-image-<quality>.jpg)
        const listed = files.find(f => f.usage === 'Image2D' && f.quality === 'High') ?? files.find(f => f.usage === 'Image2D' && f.quality === 'Medium')
        const images = listed ? [listed.uri] : media.thumbnail ? ['high', 'medium'].map(q => media.thumbnail.replace(/scene-image-thumb\.jpg$/, `scene-image-${q}.jpg`)) : []
        try {
            if (!fs.existsSync(file)) saveUrl(chosen.uri, file)
        } catch (e) {
            failed.push({source: 'smithsonian', name, error: `download: ${String(e.message ?? e).slice(0, 120)}`})
            continue
        }
        let thumb
        for (const url of images) {
            const dest = path.join(dir, path.basename(new URL(url).pathname))
            try {
                if (!fs.existsSync(dest)) saveUrl(url, dest)
                thumb = dest
                break
            } catch { /* the next size */ }
        }
        // the Smithsonian's files, linked: one it no longer has (404, 410) is left out
        const linked = (await siPresent([['High', '4k'], ['Medium', '2k'], ['Low', '1k']].map(([q, resolution]) => [glb(q), resolution])
            .filter(([f]) => f).map(([f, resolution]) => ({format: 'glb', resolution, label: `${f.quality} GLB (${resolution} textures, Draco), the Smithsonian's`, url: f.uri}))))
        const scans = await siPresent((media.resources ?? []).filter(r => r.category === 'Full resolution' && r.url)
            .map(r => ({format: path.extname(r.filename ?? r.url).slice(1).toLowerCase(), label: r.title ?? 'full resolution scan', url: r.url})))
        // several scans of one format (a skull and its mandible): each its own variant, the part its title names
        // ("White-tailed Deer: Mandible (Full resolution 3D mesh, ...)" is `mandible`), else its place
        for (const same of Object.values(Object.groupBy(scans, f => f.format))) {
            if (same.length < 2) continue
            const parts = same.map((f, i) => slugOf(f.label.split(':').pop().replace(/\(.*$/, '').trim().toLowerCase().replace(/\s+/g, '-')).slice(0, 39) || `part-${i + 1}`)
            same.forEach((f, i) => { f.variant = new Set(parts).size === parts.length ? parts[i] : `part-${i + 1}` })
        }
        const unit = dn.unit_code ?? ''
        yield {
            source: 'smithsonian', name, label,
            tags: ['smithsonian', 'scan', unit.toLowerCase(), ...SI_CATEGORY[unit] ? [`category:${SI_CATEGORY[unit]}`] : []].filter(Boolean),
            license: 'CC0-1.0',
            authors: [{name: 'Smithsonian Institution', role: 'author', kind: 'organisation', url: 'https://3d.si.edu', ...dn.data_source ? {credit: dn.data_source} : {}}],
            // the record's permanent link (an ARK: the museum's catalogue entry); 3d.si.edu asks scripts to verify, so its
            // page is not checked here: the Voyager scene of the 3D API is in extra
            source_url: (dn.record_link ?? media.content).replace(/^http:/, 'https:'), links: [], file,
            changes: `the Smithsonian's ${chosen.quality} GLB (2k textures, Draco), as it is`,
            images: thumb && fs.statSync(thumb).size > 1024 ? [{file: thumb, label: 'scene image'}] : [],
            files: [...linked, ...scans],
            extra: {edan_id: record.url ?? record.id, unit, voyager: media.content, ...dn.data_source ? {data_source: dn.data_source} : {},
                ...chosen.gltf_orientation_compliant === false ? {gltf_orientation_compliant: false} : {}},
            sourceThumb: true,
        }
        if (args['drop-sources']) fs.rmSync(dir, {recursive: true, force: true})
    }
}

// ---- Landmarks: low-poly models of real landmarks (CC0), with a coarser level each ----

const LANDMARKS = 'https://github.com/alexwohlbruck/landmarks'
const LANDMARKS_REF = '6090cd7fd59f5cc99b9d8477ec16609a3da2b0d0'
/** Its types as `category:` facets; the type itself is a tag too */
const LANDMARK_CATEGORY = {building: 'building', stadium: 'structure', tower: 'structure', bridge: 'structure', monument: 'structure', infrastructure: 'structure',
    coaster: 'structure', ride: 'structure', fountain: 'structure', sculpture: 'decoration'}
/**
 * Landmarks (https://landmarks.barrelman.dev, CC0-1.0: every model's entry says so): real landmarks at their real size in
 * metres, made from code by people with AI models, from the repository at LANDMARKS_REF. One row per model: its finer GLB
 * (`detail`, at most 40,000 triangles) is the default file, lod 0, and the GLB for maps lod 1, both in one a/ folder; a
 * model without the finer one has only that. The label is its placement's name (with the place when two landmarks share
 * it). The people who made it are its authors and the AI models its tools; the architects and makers of the real thing are
 * in `metadata.depicts`. Where it stands (the coordinates, the OSM elements it replaces) is ODbL data and stays there.
 */
async function* landmarks() {
    const dir = path.join(args.src, 'landmarks')
    if (!fs.existsSync(dir)) {
        const part = dir + '.part'
        fs.rmSync(part, {recursive: true, force: true})
        run('git', 'init', '-q', part)
        run('git', '-C', part, 'fetch', '-q', '--depth', '1', LANDMARKS, LANDMARKS_REF)
        run('git', '-C', part, 'checkout', '-q', 'FETCH_HEAD')
        fs.renameSync(part, dir)
    }
    const read = kind => fs.readdirSync(path.join(dir, 'catalog', kind)).filter(f => f.endsWith('.json')).sort()
        .map(f => JSON.parse(fs.readFileSync(path.join(dir, 'catalog', kind, f), 'utf8')))
    const places = new Map(read('places').map(p => [p.id, p]))
    const placements = read('landmarks')
    const named = Object.groupBy(placements, l => l.name)
    const have = args['skip-existing'] ? catalogNames('alexwohlbruck-landmarks') : new Set()
    for (const model of limited(read('models').filter(m => !have.has(m.id) && (!onlyNames || onlyNames.has(m.id))))) {
        // placed more than once (the Eiffel Tower in Paris, and at half its size in Las Vegas): the one with its own id, at full size
        const placed = placements.filter(l => l.model === model.id)
        const at = placed.find(l => l.id === model.id) ?? placed.find(l => (l.scale ?? 1) === 1) ?? placed[0]
        const place = places.get(at.place)
        const within = []
        for (let p = place; p; p = places.get(p.parent)) within.push(p)
        const file = path.join(dir, model.detail ?? model.file)
        const root = (await io.read(file)).getRoot(), {min, max} = getBounds(root.getDefaultScene() ?? root.listScenes()[0])
        const size = sizeFacet(max.map((v, k) => v - min[k]))
        // who worked on the model: its creators, the maker of a model it is from, and who reworked it (free-form roles:
        // `rework`, `rebuild`, `improvements`), all with a GitHub name; the architects and makers of the real thing have none
        const people = model.credits.filter(c => c.kind !== 'ai' && (c.role === 'creator' || c.role === 'source campus model' || c.github))
        const creators = people.filter(c => c.role === 'creator')
        const made = [...creators.map((c, i) => ({name: c.name, role: i ? 'co-author' : 'author', kind: 'person', url: c.url ?? (c.github && `https://github.com/${c.github}`)})),
            ...people.filter(c => c.role !== 'creator' && c.role !== 'source campus model' && !creators.some(a => a.name === c.name))
                .map(c => ({name: c.name, role: 'co-author', kind: 'person', url: `https://github.com/${c.github}`, credit: c.role})),
            ...people.filter(c => c.role === 'source campus model').map(c => ({name: c.name, role: 'original', kind: 'person', url: c.url ?? (c.github && `https://github.com/${c.github}`), credit: c.role})),
            ...[...new Map(model.credits.filter(c => c.kind === 'ai').map(c => [c.model ?? c.name, c])).values()].map(c => ({name: c.model ?? c.name, role: 'tool', kind: 'ai', credit: c.role}))]
        const depicts = model.credits.filter(c => c.kind !== 'ai' && !people.includes(c)).map(({name, role, url}) => ({name, role, ...url ? {url} : {}}))
        const wikidata = at.wikidata ?? model.wikidata
        yield {
            source: 'alexwohlbruck-landmarks', name: model.id,
            label: new Set(named[at.name].map(l => l.model)).size > 1 && place ? `${at.name}, ${place.name}` : at.name,
            tags: ['landmark', 'low-poly', model.type, ...model.tags, ...within.map(p => p.id), ...LANDMARK_CATEGORY[model.type] ? [`category:${LANDMARK_CATEGORY[model.type]}`] : [],
                ...size ? [size] : [], ...FACETS.material.filter(m => model.tags.includes(m)).map(m => `material:${m}`), ...model.tags.includes('gothic') ? ['style:gothic'] : []],
            license: model.license, authors: made, source_url: `https://landmarks.barrelman.dev/#${at.id}`, links: [], file,
            lods: model.detail ? [{file: path.join(dir, model.file), lod: 1, label: 'the model for maps'}] : [],
            changes: 'the GLBs of its repository, as they are', images: [],
            // a building of a few boxes (a shed, a kiosk) is not listed with the rest; a plain monument (an obelisk) is what it is
            ...model.type === 'building' && sceneTriangles(root) < 100 ? {markers: {wip: 'a plain box, without the detail of the others'}} : {},
            extra: {...model.description ? {description: model.description} : {}, ...place ? {place: within.map(p => p.name).join(', ')} : {}, ...wikidata ? {wikidata} : {},
                ...depicts.length ? {depicts} : {}, source_code_url: `${LANDMARKS}/blob/${LANDMARKS_REF}/${model.source}`},
        }
    }
}

// ---- SimReady: NVIDIA's simulation-ready objects (CC BY 4.0), as GLB ----

const SIMREADY = 'https://huggingface.co/datasets/nvidia/simready-assets'
const SIMREADY_REF = 'c87614185fef57102b9c9dc1d44b5fa7a2a5d844'
const SIMREADY_GLB = 'https://huggingface.co/datasets/codepawl/simready-glb'
const SIMREADY_GLB_REF = 'c8164c030c555b1fac02f4c4eebecb28e028d4d4'
/** Its categories as `category:` facets, where one fits; the category's words are tags too */
const SIMREADY_CATEGORY = {
    furniture: ['bed', 'cabinet', 'chair', 'desk', 'facilityFurniture', 'furniture', 'rack', 'shelve', 'sofa', 'stool', 'table', 'workstation'],
    light: ['lamp', 'light', 'lighting', 'headlight'],
    vehicle: ['cart', 'handTruck', 'palletJack', 'tiltTruck', 'trolley', 'vehicle', 'wheelChair'],
    machine: ['anesthesia', 'appliance', 'conveyor', 'defibrillator', 'device', 'engine', 'engineAssembly', 'hemodialysis', 'laser', 'machine', 'powerTool', 'pump', 'refrigerator', 'robot',
        'robotic', 'robotics', 'testingTool', 'ultrasound', 'ventilation', 'Xray', 'CT'],
    structure: ['scaffold', 'structure', 'barrier'],
    decoration: ['decor'],
}
/**
 * Its categories that are a group, not what the thing is: left out of the label (handTool_pry_bar: Pry bar), while
 * `crate_plywood`, `IV_pole` and `trashCan_office` keep theirs. Food has a second one: food_produce_eggplant.
 */
const SIMREADY_GROUPS = new Set(['accessory', 'appliance', 'bodyPart', 'brakeSystem', 'airSystem', 'cleaning', 'consumable', 'coolingSystem', 'decor', 'device', 'dishware', 'drivetrain',
    'electrical', 'electricalSystem', 'engineAssembly', 'engineComponent', 'environment', 'equipment', 'exhaustSystem', 'facilityEquipment', 'facilityFurniture', 'facilitySystem', 'factory',
    'fireProtection', 'fixture', 'food', 'fuelSystem', 'furniture', 'handTool', 'hardware', 'instrument', 'interiorPart', 'kitchenware', 'lighting', 'medical', 'misc', 'powerTool', 'ppe', 'prop',
    'safety', 'sanitary', 'serviceTool', 'stationary', 'stationery', 'steeringSystem', 'storage', 'storageSystem', 'structure', 'supply', 'suspension', 'testingTool', 'tireTool', 'tool', 'tools',
    'toy', 'utensil', 'utensils', 'vehicle', 'vehicleSupport', 'warehouse', 'wasteManagement', 'wheelAssembly', 'workshopSystem'])
const SIMREADY_FOOD = new Set(['beverage', 'prepared', 'processed', 'produce'])
/** `engineAssembly_v8_engine` in words: engine assembly v8 engine (a word of capitals stays: IV, TV) */
const wordsOf = id => id.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/([A-Z]{2,})([A-Z][a-z])/g, '$1 $2').split(/[_\s]+/).filter(Boolean).map(w => /^[A-Z\d]{2,}$/.test(w) ? w : w.toLowerCase())
/**
 * NVIDIA's SimReady assets (https://huggingface.co/datasets/nvidia/simready-assets, CC BY 4.0: the licence file of each
 * asset too): real objects at their real size, made for simulation. The originals are USD with 4k textures (225 GB); the
 * files here are CodePawl's conversion of them (SIMREADY_GLB_REF): the GLB with textures up to 1024 px as the default, lod 0,
 * and its three simpler levels, all in one a/ folder. A model with joints (a door, a drawer, a wheel) has them, and its
 * masses and colliders, in the file (KHR_physics_rigid_bodies and the nodes' extras): tag `articulated`.
 */
async function* simready() {
    const dir = path.join(args.src, 'simready')
    const get = rel => download(`${SIMREADY_GLB}/resolve/${SIMREADY_GLB_REF}/${rel}`, inside(dir, rel))
    const jsonl = async rel => fs.readFileSync(await get(rel), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))
    const facts = new Map((await jsonl('manifest.jsonl')).map(m => [m.asset, m]))
    const models = (await jsonl('metadata.jsonl')).map(m => {
        const [, id, version] = /^(.*?)(?:_([a-z]\d\d))?$/.exec(m.asset), all = wordsOf(id), category = wordsOf(m.category)
        let own = SIMREADY_GROUPS.has(m.category) && all.length > category.length ? all.slice(category.length) : all
        if (m.category === 'food' && own.length > 1 && SIMREADY_FOOD.has(own[0])) own = own.slice(1)
        const label = words => `${words.join(' ').replace(/^./, c => c.toUpperCase())}${version ? ` ${version.toUpperCase()}` : ''}`
        return {...m, words: all, categoryWords: category, short: label(own), long: label(all)}
    })
    // `utensil_fork_a01` and `kitchenware_fork_a01`: both with their category
    const labels = Object.groupBy(models, m => m.short.toLowerCase())
    const have = args['skip-existing'] ? catalogNames('nvidia-simready') : new Set()
    for (const m of limited(models.filter(x => !have.has(slugOf(x.asset).toLowerCase()) && (!onlyNames || onlyNames.has(x.asset))))) {
        if (m.license !== 'CC-BY-4.0') throw new Error(`simready ${m.asset}: licence ${m.license}`)
        const {bounds: {min, max}, physics} = facts.get(m.asset)
        const size = sizeFacet(max.map((v, k) => v - min[k]))
        const category = Object.keys(SIMREADY_CATEGORY).find(c => SIMREADY_CATEGORY[c].includes(m.category))
        const lods = []
        for (const lod of [1, 2, 3]) lods.push({file: await get(`lods/${m.asset}/${m.asset}_lod${lod}.glb`), lod, label: 'simpler, KTX2 textures'})
        yield {
            source: 'nvidia-simready', name: m.asset, label: labels[m.short.toLowerCase()].length > 1 ? m.long : m.short,
            tags: ['simready', 'real scale', m.categoryWords.join(' '), ...m.words.filter(w => w.length > 2 && !/^\d/.test(w)), ...category ? [`category:${category}`] : [], ...size ? [size] : [],
                ...physics?.joints ? ['articulated'] : []],
            license: 'CC-BY-4.0', authors: [{name: 'NVIDIA', role: 'author', kind: 'organisation', url: SIMREADY}],
            source_url: `${SIMREADY}/tree/${SIMREADY_REF}/${m.asset}`, links: [], file: await get(m.glb), lods, sourceThumb: await get(m.thumbnail),
            changes: `converted from USD to GLB by CodePawl (${SIMREADY_GLB}): textures up to ${facts.get(m.asset).optimized.largestTextureEdge} px (WebP), meshopt compression`,
            extra: {converted_from: SIMREADY_GLB, ...physics ? {physics: {rigid_bodies: physics.rigidBodies, joints: physics.joints}} : {}},
        }
    }
}

// ---- Scenario's 3D collection: models made by AI models (CC BY 4.0), the ones listed ----

const SCENARIO = 'https://huggingface.co/datasets/scenario-labs/3d-collection'
const SCENARIO_REF = '8a63e6f72eb91b28fd7d8b03730681e0c2bb6e63'
/**
 * Scenario's 3D collection (https://huggingface.co/datasets/scenario-labs/3d-collection, CC BY 4.0, "Credit Scenario. All
 * assets are AI-generated"): the ones in scenario-models.json, which names each (the collection has only their prompts) and
 * says which file is which and the AI model it was made with. The GLB is the default file; its Blender file is next to it.
 */
async function* scenario() {
    const list = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'scenario-models.json'), 'utf8'))
    // its files are called output.glb, native.blend or a hash: here by the model's name
    const get = (m, rel) => download(`${SCENARIO}/resolve/${SCENARIO_REF}/${rel}`, inside(path.join(args.src, 'scenario'), `${m.name}/${m.name}${path.extname(rel)}`))
    const have = args['skip-existing'] ? catalogNames('scenario') : new Set()
    for (const m of limited(list.filter(x => !have.has(x.name) && (!onlyNames || onlyNames.has(x.name))))) {
        yield {
            source: 'scenario', name: m.name, label: m.label, tags: ['ai-generated', ...m.tags],
            license: 'CC-BY-4.0', authors: [{name: 'Scenario', role: 'author', kind: 'organisation', url: 'https://www.scenario.com'}, {name: m.made_with, role: 'tool', kind: 'ai'}],
            source_url: `${SCENARIO}/tree/${SCENARIO_REF}/${path.posix.dirname(m.glb)}`, links: [], file: await get(m, m.glb),
            others: m.blend ? [{file: await get(m, m.blend), label: 'the Blender file'}] : [], sourceThumb: await get(m, m.preview),
            ...m.wip ? {markers: {wip: m.wip}} : {},
            changes: 'the files of the collection, as they are', extra: m.prompt ? {prompt: m.prompt} : {},
        }
    }
}

// ---- Pixar One Twenty Eight: 128 tileable textures (CC BY 4.0), each with its bump and normal maps ----

const PIXAR_128 = 'https://assets.renderman.pixar.com/resources/texture_library_128/2846_pixar128_library.zip'
/**
 * Pixar's texture library of 1993 (https://renderman.pixar.com/pixar-one-twenty-eight, CC BY 4.0): each texture a texture
 * (kind texture), its colour, bump and normal TIFFs converted to PNG (browsers open no TIFF), in an a/ folder; the folders
 * of the library (brick, fabric, ...) are tags.
 */
async function* pixar128() {
    const zipDir = path.join(args.src, 'lists', 'zips', crypto.createHash('sha256').update(PIXAR_128).digest('hex').slice(0, 16))
    const zip = await download(PIXAR_128, path.join(zipDir, path.basename(new URL(PIXAR_128).pathname)))
    const unpacked = path.join(zipDir, 'unzipped')
    if (!fs.existsSync(unpacked)) unpack(zip, unpacked)
    const library = path.join(unpacked, 'Pixar128 Library')
    const colours = fs.readdirSync(library, {recursive: true}).map(String).filter(f => /_pxr128\.tif$/i.test(f)).sort()
    for (const rel of limited(colours)) {
        const category = rel.split(path.sep)[0].toLowerCase()
        const stem = path.basename(rel).replace(/_pxr128\.tif$/i, '')
        const stage = path.join(args.src, 'pixar-128', slugOf(stem))
        fs.mkdirSync(stage, {recursive: true})
        const maps = {}
        try {
            for (const [map, suffix] of [['color', ''], ['bump', '_bmp'], ['normal', '_normal']]) {
                const from = path.join(library, path.dirname(rel), `${stem}_pxr128${suffix}.tif`)
                if (!fs.existsSync(from)) continue
                const name = `${stem}${suffix}.png`
                if (!fs.existsSync(path.join(stage, name))) await sharp(from).png().toFile(path.join(stage, name))
                maps[map] = name
            }
        } catch (e) {
            failed.push({source: 'pixar', name: stem, error: `TIFF to PNG: ${String(e.message ?? e).slice(0, 100)}`})
            continue
        }
        if (!maps.color) continue
        const file = path.join(stage, maps.color)
        yield {
            source: 'pixar', kind: 'texture', name: slugOf(stem), label: stem.replace(/_/g, ' '), tags: ['pixar-128', 'tileable', category],
            license: 'CC-BY-4.0', authors: [{name: 'Pixar Animation Studios', role: 'author', kind: 'organisation', url: 'https://renderman.pixar.com/pixar-one-twenty-eight'}],
            source_url: 'https://renderman.pixar.com/pixar-one-twenty-eight', links: [], changes: 'converted from TIFF to PNG',
            file, extra: Object.values(maps).filter(n => n !== maps.color), maps, images: [{file, label: 'the texture'}], sourceThumb: true,
        }
    }
}

// ---- Solar System Scope: the planets, the Sun, the Moon and the sky (CC BY 4.0) ----

const SSS = 'https://www.solarsystemscope.com/textures/'
/**
 * Solar System Scope's textures (https://www.solarsystemscope.com/textures/, CC BY 4.0, based on NASA's data): one texture
 * per map, its 2k image the default file and its largest (4k or 8k) a second file of the folder; the TIFF normal and specular
 * maps of the Earth as PNG. Their download URLs answer with the image when the request comes from their page (Referer).
 */
async function* solarSystemScope() {
    const page = await (await fetch(SSS, {headers: {'User-Agent': 'Mozilla/5.0'}})).text()
    const byMap = new Map()
    for (const [, res, name, ext] of page.matchAll(/download\/(\d+k)_([a-z_]+)\.(jpg|png|tif)/g)) {
        if (!byMap.has(name)) byMap.set(name, new Map())
        byMap.get(name).set(res, ext)
    }
    for (const [name, sizes] of limited([...byMap].sort())) {
        const dir = path.join(args.src, 'solar-system-scope', name)
        fs.mkdirSync(dir, {recursive: true})
        const got = {}
        try {
            for (const [res, ext] of sizes) {
                const remote = `${SSS}download/${res}_${name}.${ext}`
                let local = path.join(dir, `${res}_${name}.${ext}`)
                if (!fs.existsSync(local)) {
                    const r = await fetch(remote, {headers: {'User-Agent': 'Mozilla/5.0', Referer: SSS}})
                    if (!r.ok || !/^image\//.test(r.headers.get('content-type') ?? '')) throw new Error(`${remote}: ${r.status} ${r.headers.get('content-type')}`)
                    fs.writeFileSync(local + '.part', Buffer.from(await r.arrayBuffer())); fs.renameSync(local + '.part', local)
                }
                if (ext === 'tif') { // browsers open no TIFF
                    const png = local.replace(/\.tif$/, '.png')
                    if (!fs.existsSync(png)) await sharp(local).png().toFile(png)
                    local = png
                }
                got[res] = path.basename(local)
            }
        } catch (e) {
            failed.push({source: 'solar-system-scope', name, error: String(e.message ?? e).slice(0, 140)})
            continue
        }
        const order = Object.keys(got).sort((a, b) => parseInt(a) - parseInt(b))
        const main = order.includes('2k') ? '2k' : order[0], largest = order[order.length - 1]
        const file = path.join(dir, got[main])
        const body = name.split('_')[0]
        yield {
            source: 'solar-system-scope', kind: 'texture', name: name.replace(/_/g, '-'), label: name.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
            tags: ['space', body, ...name.includes('fictional') ? ['fictional'] : []], license: 'CC-BY-4.0',
            authors: [{name: 'Solar System Scope', role: 'author', kind: 'organisation', url: SSS, credit: 'based on NASA data'}],
            source_url: SSS, links: [], changes: sizes.has(main) && sizes.get(main) === 'tif' ? 'converted from TIFF to PNG' : null,
            file, resolution: main, extra: largest !== main ? [got[largest]] : [], sizes: largest !== main ? [{resolution: largest, rel: got[largest]}] : [],
            images: [{file, label: 'the texture'}], sourceThumb: true,
        }
    }
}

// ---- Physically Based: measured values of real materials (CC0) ----

const PHYSICALLY_BASED = 'https://api.physicallybased.info/v2/materials'
/** A linear colour as three.js writes it in JSON: the sRGB hex (Color.getHex, clamped to 0..1) */
function hexOfLinear(rgb) {
    const srgb = c => { c = Math.min(1, Math.max(0, c)); return c < 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055 }
    return rgb.reduce((n, c) => n * 256 + Math.round(srgb(c) * 255), 0)
}
/**
 * Physically Based's database (https://physicallybased.info, CC0): each material a threepipe material file (.pmat, a
 * PhysicalMaterial as threepipe's toJSON writes it) with its measured values: the linear colour (srgb-linear), metalness,
 * roughness, IOR; transmission, its depth as the attenuation distance; the dispersion (glTF's 20 / Abbe number); a thin
 * film as iridescence. What three.js's material has no input for is left out and said in the row's changes: a metal's edge
 * tint (Gulbrandsen, F82), the subsurface radius, the diffuse roughness.
 */
async function* physicallyBased() {
    const res = await fetch(PHYSICALLY_BASED)
    if (!res.ok) throw new Error(`${PHYSICALLY_BASED}: ${res.status}`)
    const {data} = await res.json()
    const linear = list => (list ?? []).find(c => c.colorSpace === 'srgb-linear')?.color
    const dir = path.join(args.src, 'physically-based')
    fs.mkdirSync(dir, {recursive: true})
    for (const m of limited(data)) {
        const name = slugOf(m.name.replace(/[()]/g, '').replace(/\s+/g, '-').toLowerCase())
        const color = linear(m.color)
        if (!color) { failed.push({source: 'physically-based', name, error: 'no srgb-linear colour'}); continue }
        const left = [m.specularColor && m.metalness ? 'the edge tint (Gulbrandsen, F82)' : '', m.subsurfaceRadius ? 'the subsurface radius' : '',
            m.diffuseRoughness ? 'the diffuse roughness' : '', Math.max(...color) > 1 ? 'the colour clamped to 1' : ''].filter(Boolean)
        const film = m.thinFilmThickness
        const material = {
            metadata: {version: 4.6, type: 'Material', generator: 'Material.toJSON'}, type: 'PhysicalMaterial', name: m.name,
            color: hexOfLinear(color), roughness: m.roughness, metalness: m.metalness,
            ...m.ior ? {ior: m.ior} : {},
            ...m.transmission ? {transmission: m.transmission} : {},
            ...m.transmission && m.transmissionDepth ? {attenuationColor: hexOfLinear(color), attenuationDistance: m.transmissionDepth} : {},
            ...m.transmissionDispersion ? {dispersion: 20 / m.transmissionDispersion} : {},
            ...film ? {iridescence: 1, iridescenceIOR: m.thinFilmIor ?? 1.3, iridescenceThicknessRange: [film[0], film[1]]} : {},
            userData: {}, textures: [], images: [],
        }
        const file = path.join(dir, `${name}.pmat`)
        fs.writeFileSync(file, JSON.stringify(material, null, 1))
        const reference = (m.images ?? []).find(i => i.format === 'jpeg')?.['600']
        yield {
            source: 'physically-based', kind: 'material', name, label: m.name, file,
            tags: ['measured', ...(m.category ?? []).map(c => c.toLowerCase()), ...(m.tags ?? []).map(t => t.toLowerCase())],
            license: 'CC0-1.0', authors: [{name: 'Physically Based', role: 'author', kind: 'organisation', url: 'https://physicallybased.info'}],
            source_url: 'https://physicallybased.info', links: [],
            // in the metadata: their own render of it (Cycles), where its values come from, and its description
            markers: {...reference ? {reference_render: {url: reference, label: "Physically Based's render (Cycles)"}} : {},
                references: (m.references ?? []).filter(r => /^https?:\/\//.test(r?.url ?? '')).slice(0, 12).map(r => ({url: r.url, ...r.title ? {title: String(r.title).slice(0, 200)} : {}, ...r.author ? {author: String(r.author).slice(0, 200)} : {}})),
                ...m.description ? {description: m.description} : {}},
            changes: `as a threepipe PhysicalMaterial${left.length ? `, without ${left.join(', ')} (no such input in three.js)` : ''}`,
        }
    }
}

// ---- NASA's Blue Marble: Next Generation, the Earth's surface for each month of 2004 (NASA's media terms) ----

const BLUE_MARBLE = 'https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/'
const BLUE_MARBLE_SETS = [
    ['base-map', 'world', 'Blue Marble', ['colour']],
    ['base-topography', 'world.topo', 'Blue Marble with topography', ['colour', 'topography']],
    ['base-topography-bathymetry', 'world.topo.bathy', 'Blue Marble with topography and bathymetry', ['colour', 'topography', 'bathymetry']],
]
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/**
 * NASA's Blue Marble: Next Generation (https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/):
 * the Earth's surface each month of 2004, as equirectangular maps, plain, with topography (shaded relief), and with
 * topography and bathymetry; and GEBCO's elevation and depth as greyscale maps (heightmaps). Each a texture: its 5400 x
 * 2700 JPEG copied to an a/ folder (NASA's images are not copyrighted; its host has moved before), the 21600 x 10800 one
 * linked where NASA has it. The file lists come from each set's page.
 */
async function* nasaBlueMarble() {
    const filesOf = async page => {
        const html = await (await fetch(BLUE_MARBLE + page + '/')).text()
        return [...new Set(html.match(/https:\/\/assets\.science\.nasa\.gov\/content\/dam\/science\/esd\/eo\/images\/bmng\/[^"' )]+\.jpg/g) ?? [])]
    }
    const dir = path.join(args.src, 'nasa-blue-marble')
    fs.mkdirSync(dir, {recursive: true})
    const entries = []
    for (const [page, prefix, label, tags] of BLUE_MARBLE_SETS) {
        const urls = await filesOf(page)
        MONTHS.forEach((month, i) => {
            const stem = `${prefix}.2004${String(i + 1).padStart(2, '0')}.3x`
            const small = urls.find(u => u.endsWith(`/${stem}5400x2700.jpg`)), big = urls.find(u => u.endsWith(`/${stem}21600x10800.jpg`))
            // blue-marble-2004-01, blue-marble-topography-2004-01, blue-marble-topography-bathymetry-2004-01
            if (small) entries.push({name: `blue-marble${page === 'base-map' ? '' : page.slice('base'.length)}-2004-${String(i + 1).padStart(2, '0')}`,
                label: `${label}, ${month} 2004`, tags: [...tags, month.toLowerCase()], small, big})
        })
    }
    const gebco = await filesOf('topography-bathymetry-maps')
    for (const [kind, label, tag] of [['elev', 'Earth elevation (GEBCO, greyscale)', 'topography'], ['bath', 'Ocean depth (GEBCO, greyscale)', 'bathymetry']]) {
        const small = gebco.find(u => u.endsWith(`/gebco_08_rev_${kind}_5400x2700.jpg`)), big = gebco.find(u => u.endsWith(`/gebco_08_rev_${kind}_21600x10800.jpg`))
        if (small) entries.push({name: `gebco-${tag}`, label, tags: [tag, 'heightmap', 'greyscale'], small, big})
    }
    for (const e of limited(entries)) {
        const file = path.join(dir, path.basename(new URL(e.small).pathname))
        try {
            await download(e.small, file)
        } catch (err) {
            failed.push({source: 'nasa', name: e.name, error: String(err.message ?? err).slice(0, 140)})
            continue
        }
        const bigSize = e.big ? Number((await fetch(e.big, {method: 'HEAD'}).catch(() => undefined))?.headers.get('content-length')) || undefined : undefined
        yield {
            source: 'nasa', kind: 'texture', name: e.name, label: e.label, tags: ['earth', 'space', 'blue-marble', 'equirectangular', ...e.tags],
            license: 'LicenseRef-NASA-Media',
            authors: [{name: 'NASA Earth Observatory', role: 'author', kind: 'organisation', url: BLUE_MARBLE, credit: 'Reto Stöckli, NASA Earth Observatory'}],
            source_url: BLUE_MARBLE, links: [], changes: null, file, resolution: '5400x2700',
            images: [{file, label: 'the texture'}], sourceThumb: true,
            files: e.big ? [{format: 'jpg', resolution: '21600x10800', url: e.big, ...bigSize ? {size: bigSize} : {}, label: "the full size, NASA's"}] : [],
        }
    }
}

// ---- a set of maps as a threepipe material file ----

/** A stable uuid from a key (the same maps give the same file, and the same a/ folder) */
const uuidOf = key => {
    const h = crypto.createHash('sha256').update(key).digest('hex')
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`
}
/**
 * A threepipe material file (.pmat: a PhysicalMaterial as its toJSON writes it) of a set of maps at their URLs (an a/
 * folder): each map a texture with its URL as `userData.rootPath`, which threepipe loads it from. Set up as threepipe's
 * ambientCG loader sets up a zip's maps (plugins/extra-importers AmbientCGZipLoader): white, roughness 1, metalness 1
 * only with a metalness map, a DirectX normal map with normalScale (1, -1), the opacity as alphaMap (transparent), the
 * height as displacementMap with displacementScale 0 (its depth depends on the mesh: the app sets it).
 * `maps`: {color, normal, roughness, metalness, ao, height, opacity, emissive}: URLs.
 */
function mapsMaterial(name, maps, {normalDX = false} = {}) {
    const slots = {color: ['map', true], normal: ['normalMap'], roughness: ['roughnessMap'], metalness: ['metalnessMap'], ao: ['aoMap'],
        height: ['displacementMap'], opacity: ['alphaMap'], emissive: ['emissiveMap', true]}
    const textures = [], material = {metadata: {version: 4.6, type: 'Material', generator: 'Material.toJSON'}, uuid: uuidOf(name + '/material'),
        type: 'PhysicalMaterial', name, color: 0xffffff, roughness: 1, metalness: maps.metalness ? 1 : 0}
    for (const [key, url] of Object.entries(maps)) {
        const [slot, srgb] = slots[key] ?? []
        if (!slot || !url) continue
        const uuid = uuidOf(`${name}/${key}`)
        textures.push({metadata: {version: 4.6, type: 'Texture', generator: 'Texture.toJSON'}, uuid, name: path.basename(new URL(url).pathname),
            image: uuidOf(`${name}/${key}/image`), mapping: 300, channel: 0, repeat: [1, 1], offset: [0, 0], center: [0, 0], rotation: 0,
            wrap: [1000, 1000], format: 1023, internalFormat: null, type: 1009, colorSpace: srgb ? 'srgb' : '', minFilter: 1008, magFilter: 1006,
            anisotropy: 1, flipY: true, generateMipmaps: true, premultiplyAlpha: false, unpackAlignment: 4, userData: {rootPath: url}})
        material[slot] = uuid
    }
    if (maps.normal && normalDX) material.normalScale = [1, -1]
    if (maps.height) material.displacementScale = 0
    if (maps.opacity) material.transparent = true
    if (maps.emissive) material.emissive = 0xffffff
    return {...material, userData: {}, textures, images: []}
}

/**
 * A normal map's convention, from its height map: in OpenGL's (three.js's) green follows the height's change down the rows,
 * in DirectX's it is the opposite (checked on ambientCG's NormalGL and NormalDX of one set: +0.94 and -0.94). undefined
 * when it can't tell (no height, a flat map).
 */
async function normalIsDirectX(normalFile, heightFile) {
    if (!heightFile) return undefined
    const size = 256
    const read = async(f, channels) => (await sharp(f).resize(size, size, {fit: 'fill'}).removeAlpha().toColourspace(channels === 1 ? 'b-w' : 'srgb').raw().toBuffer())
    const [n, h] = await Promise.all([read(normalFile, 3), read(heightFile, 1)])
    let sxy = 0, sxx = 0, syy = 0, sx = 0, sy = 0, count = 0
    for (let y = 2; y < size - 2; y++) for (let x = 2; x < size - 2; x++) {
        const g = n[(y * size + x) * 3 + 1] / 255 - 0.5, d = (h[(y + 1) * size + x] - h[(y - 1) * size + x]) / 510
        sxy += g * d; sxx += g * g; syy += d * d; sx += g; sy += d; count++
    }
    const cov = sxy / count - sx / count * (sy / count), sd = Math.sqrt((sxx / count - (sx / count) ** 2) * (syy / count - (sy / count) ** 2))
    const r = sd > 0 ? cov / sd : 0
    return Math.abs(r) < 0.2 ? undefined : r < 0
}

// ---- cgbookcase: PBR materials (CC0) ----

const CGBOOKCASE = 'https://www.cgbookcase.com'
/**
 * cgbookcase's textures (https://www.cgbookcase.com, CC0): each PBR set a material (kind material), the maps of its 1K zip
 * (its CDN answers only with cgbookcase's page as the Referer, so they are copied) in an a/ folder and a threepipe material
 * file of them (mapsMaterial) in another; a plain photo or design a texture. Normal maps are DirectX's (checked on each set
 * with a height map, else taken as DirectX).
 */
async function* cgbookcase() {
    const all = await (await fetch(`${CGBOOKCASE}/api/textures`, {headers: {'User-Agent': 'Mozilla/5.0'}})).json()
    // --skip-existing: the ones the catalog has are left out, so --limit N builds the next N (a batch)
    const have = args['skip-existing'] ? catalogNames('cgbookcase') : new Set(), gone = earlierFailed('cgbookcase')
    const list = all.filter(t => { const n = slugOf(t.title.toLowerCase().replace(/\s+/g, '-')).toLowerCase(); return !have.has(n) && !gone.has(n) })
    const MAP_KEYS = {BaseColor: 'color', Normal: 'normal', Roughness: 'roughness', Metallic: 'metalness', AO: 'ao', Height: 'height', Opacity: 'opacity'}
    for (const t of limited(list)) {
        const base = t.title.replace(/[^A-Za-z0-9]/g, '')
        const name = slugOf(t.title.toLowerCase().replace(/\s+/g, '-'))
        const dir = path.join(args.src, 'cgbookcase', base)
        let files, image
        try {
            const headers = {'User-Agent': 'Mozilla/5.0', Referer: `${CGBOOKCASE}/`}
            // <Name>_1K.zip, or another name its page gives (BrickWall29_MR_4K.zip: then <that name>_1K.zip), or a single
            // image its page links (Tree01%2FTree01_3K.png: Tree01/Tree01_1K.png, a photo or a decal)
            let zip = await download(`https://cgbookcase-volume.b-cdn.net/t/${base}_1K.zip`, path.join(dir, `${base}_1K.zip`), headers).catch(e => e)
            if (zip instanceof Error) {
                const pageHtml = await (await fetch(`${CGBOOKCASE}/textures/${name}`, {headers: {'User-Agent': 'Mozilla/5.0'}})).text()
                const png = pageHtml.match(/thanks\?t=([A-Za-z0-9_%-]+?)_\d+K\.png/)?.[1]
                if (png) image = await download(`https://cgbookcase-volume.b-cdn.net/t/${decodeURIComponent(png)}_1K.png`, path.join(dir, `${base}_1K.png`), headers)
            }
            if (image) files = [image]
            else if (zip instanceof Error) {
                const pageHtml = await (await fetch(`${CGBOOKCASE}/textures/${name}`, {headers: {'User-Agent': 'Mozilla/5.0'}})).text()
                const named = pageHtml.match(/thanks\?t=([A-Za-z0-9_-]+?)_\d+K\.zip/)?.[1] ?? base
                // the page's name, then its words capitalised: the files are 3DCubeTiles01_MR, NetCurtain01Small_MR where the
                // page says 3dCubeTiles01_MR, NetCurtain01small_MR (its own link answers 404)
                const capital = t.title.split(/\s+/).map(w => w.replace(/^(\d*)([a-z])/, (m, d, c) => d + c.toUpperCase())).join('').replace(/[^A-Za-z0-9]/g, '')
                const names = [...new Set([named, capital + named.slice(base.length)])].filter(n => n !== base)
                for (const n of names) {
                    zip = await download(`https://cgbookcase-volume.b-cdn.net/t/${n}_1K.zip`, path.join(dir, `${base}_1K.zip`), headers).catch(e => e)
                    if (!(zip instanceof Error)) break
                }
                if (zip instanceof Error) throw zip
            }
            if (!image) {
                const unpacked = path.join(dir, 'unzipped')
                if (!fs.existsSync(unpacked)) unpack(zip, unpacked)
                files = fs.readdirSync(unpacked).filter(f => /\.(png|jpe?g)$/i.test(f)).map(f => path.join(unpacked, f))
            }
        } catch (e) {
            failed.push({source: 'cgbookcase', name, error: String(e.message ?? e).slice(0, 140)})
            continue
        }
        // <Base>_1K_<Map>.png
        // <Base>_1K_<Map>.png; a double-sided set (leaves) has <Base>_1K_<side>_<Map>.png: its front, else its one side
        const sideOf = f => path.parse(f).name.split('_1K_').pop().split('_').slice(0, -1).join('_')
        const sides = new Set(files.map(sideOf))
        const side = sides.has('') ? '' : sides.has('front') ? 'front' : [...sides][0]
        const byMap = Object.fromEntries(files.filter(f => sideOf(f) === side).map(f => [path.parse(f).name.split('_').pop(), f]))
        const tags = [...new Set([...t.tags ?? [], ...(t.categories ?? []).map(c => c.toLowerCase()), ...t.colors ?? []].map(x => String(x).toLowerCase()))]
        const common = {source: 'cgbookcase', name, label: t.title, license: 'CC0-1.0',
            authors: [{name: 'cgbookcase', role: 'author', kind: 'organisation', url: CGBOOKCASE}],
            source_url: `${CGBOOKCASE}/textures/${name}`, links: []}
        // a plain photo or design, or a set whose download is one image (a decal: droplets, stains, fingerprints): a texture
        if (image || !String(t.oneType).startsWith('pbr')) {
            const file = image ?? byMap.BaseColor ?? files[0]
            if (!file) continue
            yield {...common, kind: 'texture', tags: [...tags, t.oneType], file, images: [{file, label: 'the texture'}], sourceThumb: true,
                changes: image ? "cgbookcase's 1K image, as it is" : "the 1K image of cgbookcase's zip, as it is"}
            continue
        }
        // the maps, in their own a/ folder: the material file names their URLs
        const used = Object.entries(MAP_KEYS).filter(([k]) => byMap[k])
        if (!used.some(([k]) => k === 'BaseColor')) { failed.push({source: 'cgbookcase', name, error: 'no BaseColor map'}); continue }
        const mapsFolder = stageFolder(args.out, used.map(([k]) => ({path: path.basename(byMap[k]), from: byMap[k]})))
        const urls = Object.fromEntries(used.map(([k, key]) => [key, mapsFolder.url(path.basename(byMap[k]))]))
        const dx = byMap.Normal ? (await normalIsDirectX(byMap.Normal, byMap.Height)) ?? true : false
        const pmat = path.join(dir, `${base}.pmat`)
        fs.writeFileSync(pmat, JSON.stringify(mapsMaterial(t.title, urls, {normalDX: dx})))
        if (args['drop-sources']) { fs.rmSync(path.join(dir, `${base}_1K.zip`), {force: true}); fs.rmSync(path.join(dir, 'unzipped'), {recursive: true, force: true}) }
        yield {...common, kind: 'material', tags: [...tags, t.oneType], file: pmat,
            changes: `the 1K maps of cgbookcase's zip, as they are, and a threepipe material of them (normal map ${dx ? 'DirectX: normalScale (1, -1)' : 'OpenGL'})`,
            files: [{format: 'png', variant: 'maps', resolution: '1k', map_urls: urls, label: 'the maps (single files)'}]}
    }
}

// ---- ShareTextures: PBR materials (LicenseRef-ShareTextures) ----

const SHARETEXTURES = 'https://www.sharetextures.com'
// its licence is not CC0-1.0, although it has the name: it adds rules (https://www.sharetextures.com/p/license)
const SHARETEXTURES_LICENCE = {license: 'LicenseRef-ShareTextures', license_note: 'ShareTextures\' "custom CC0-based license": free for personal and commercial use, no attribution required. "No asset redistribution on other websites, in plugins, or as part of collections without our written permission." https://www.sharetextures.com/p/license'}
const SHARETEXTURES_API = 'https://api2.sharetextures.com/api/v0/for-frontend/items'
/**
 * ShareTextures' textures (https://www.sharetextures.com, SHARETEXTURES_LICENCE): each a material, the maps of its 1K zip in an a/ folder
 * and a threepipe material file of them (mapsMaterial) in another, as cgbookcase's. The list comes from the API its pages
 * use (100 a page); the zip is files.sharetextures.com/file/Share-Textures/<slug with _>-1K.zip, else the one its page
 * links. Early-access items (not free yet) are left out; a normal map's convention is read from its height map (else
 * OpenGL's). --skip-existing --limit N: the next N the catalog lacks.
 */
async function* sharetextures() {
    const all = []
    for (let page = 1; ; page++) {
        const res = await fetch(`${SHARETEXTURES_API}?itemType=textures&page=${page}&perPage=100&sortBy=least_recent`, {headers: {'User-Agent': 'Mozilla/5.0'}})
        if (!res.ok) throw new Error(`ShareTextures' list: ${res.status}`)
        const {data} = await res.json()
        all.push(...data.items)
        if (page >= data.pagination.totalPage) break
    }
    const have = args['skip-existing'] ? catalogNames('sharetextures') : new Set(), gone = earlierFailed('sharetextures')
    const items = all.filter(i => !i.isEarlyAccess && i.itemType?.slug === 'textures' && !have.has(i.slug.toLowerCase()) && !gone.has(i.slug.toLowerCase()))
    // the map a file is, by the last word of its name (newer zips: teak_2_basecolor-1K.png; older: plank-diffuse.jpg);
    // an older set's specular map has no metal-roughness counterpart and is left out
    const MAPS = {basecolor: 'color', 'base color': 'color', diffuse: 'color', diffuseoriginal: 'color', albedo: 'color', color: 'color',
        normal: 'normal', roughness: 'roughness', smoothness: 'smoothness', metallic: 'metalness', metalness: 'metalness',
        ambientocclusion: 'ao', 'ambient occlusion': 'ao', ao: 'ao', height: 'height', displacement: 'height', opacity: 'opacity',
        alpha: 'opacity', emissive: 'emissive'}
    const headers = {'User-Agent': 'Mozilla/5.0'}
    for (const item of limited(items)) {
        const name = item.slug, base = name.replace(/-/g, '_')
        const dir = path.join(args.src, 'sharetextures', name)
        const pageUrl = `${SHARETEXTURES}/textures/${item.category?.slug ?? 'textures'}/${name}`
        let byMap
        try {
            let zip = await download(`https://files.sharetextures.com/file/Share-Textures/${base}-1K.zip`, path.join(dir, `${base}-1K.zip`), headers).catch(e => e)
            if (zip instanceof Error) {
                const html = await (await fetch(pageUrl, {headers})).text()
                const link = html.match(/"value":"(https:\/\/files\.sharetextures\.com\/[^"]+-1K\.zip)"/)?.[1]
                if (!link) throw zip
                zip = await download(link, path.join(dir, `${base}-1K.zip`), headers)
            }
            const unpacked = path.join(dir, 'unzipped')
            if (!fs.existsSync(unpacked)) unpack(zip, unpacked)
            byMap = Object.fromEntries(fs.readdirSync(unpacked, {recursive: true}).map(String).filter(f => /\.(png|jpe?g)$/i.test(f))
                .map(f => [path.basename(f).replace(/\.[a-z]+$/i, '').replace(/[-_]1K$/i, '').split(/[-_.]/).pop().toLowerCase(), path.join(unpacked, f)]))
        } catch (e) {
            failed.push({source: 'sharetextures', name, error: String(e.message ?? e).slice(0, 140)})
            continue
        }
        const used = Object.entries(MAPS).filter(([k]) => byMap[k]).filter(([, key], i, list) => list.findIndex(([, k2]) => k2 === key) === i)
        const tags = [...new Set([...item.tagNames ?? [], item.category?.slug, ...item.colorNames ?? []].filter(Boolean).map(t => String(t).toLowerCase()))]
        const credit = {source: 'sharetextures', name, label: item.title, tags, ...SHARETEXTURES_LICENCE,
            authors: [{name: 'ShareTextures', role: 'author', kind: 'organisation', url: SHARETEXTURES}], source_url: pageUrl, links: []}
        // one image and no map names (a decal: dirt, grunge, scratches): a texture of it
        const images = Object.values(byMap)
        if (images.length === 1 && !used.some(([, key]) => key === 'color')) {
            const file = images[0]
            yield {...credit, kind: 'texture', file, images: [{file, label: 'the texture'}], sourceThumb: true, changes: "ShareTextures' 1K image, as it is"}
            continue
        }
        if (!used.some(([, key]) => key === 'color')) { failed.push({source: 'sharetextures', name, error: `no colour map (${Object.keys(byMap).join(', ')})`}); continue }
        // the maps as files: a smoothness map (older sets) becomes a roughness map, 1 - smoothness, when there is no roughness
        const chosen = used.filter(([, key]) => key !== 'smoothness').map(([k, key]) => ({key, file: byMap[k]}))
        const smooth = used.find(([, key]) => key === 'smoothness')
        let fromSmoothness = false
        if (smooth && !chosen.some(c => c.key === 'roughness')) {
            const rough = path.join(dir, `${base}_roughness-from-smoothness.png`)
            if (!fs.existsSync(rough)) await sharp(byMap[smooth[0]]).negate({alpha: false}).png().toFile(rough)
            chosen.push({key: 'roughness', file: rough})
            fromSmoothness = true
        }
        const mapsFolder = stageFolder(args.out, chosen.map(c => ({path: path.basename(c.file), from: c.file})))
        const urls = Object.fromEntries(chosen.map(c => [c.key, mapsFolder.url(path.basename(c.file))]))
        const fileOf = key => chosen.find(c => c.key === key)?.file
        const dx = fileOf('normal') ? (await normalIsDirectX(fileOf('normal'), fileOf('height'))) ?? false : false
        const pmat = path.join(dir, `${base}.pmat`)
        fs.writeFileSync(pmat, JSON.stringify(mapsMaterial(item.title, urls, {normalDX: dx})))
        if (args['drop-sources']) { fs.rmSync(path.join(dir, `${base}-1K.zip`), {force: true}); fs.rmSync(path.join(dir, 'unzipped'), {recursive: true, force: true}) }
        yield {...credit, kind: 'material',
            file: pmat, changes: `the 1K maps of ShareTextures' zip, as they are${fromSmoothness ? ' (its smoothness map inverted into a roughness map)' : ''}, and a threepipe material of them (normal map ${dx ? 'DirectX: normalScale (1, -1)' : 'OpenGL'})`,
            files: [{format: 'png', variant: 'maps', resolution: '1k', map_urls: urls, label: 'the maps (single files)'}]}
    }
}

// ---- Texture Ninja: photo textures (CC0) ----

const TEXTURE_NINJA = 'https://texture.ninja'
const TEXTURE_NINJA_FILES = 'https://texture-ninja.nyc3.cdn.digitaloceanspaces.com/'
/**
 * Texture Ninja's photos (https://texture.ninja, CC0: "released into the public domain"): each a texture. Its files come
 * without CORS headers, so threepipe can't load them from there: a copy at most 2048 px wide or high (JPEG, quality 90)
 * goes to an a/ folder, and the original (5 to 12 MB) is linked, for an image view. The photos shown with another
 * (children) are rows of their own. Categories by name from its API. --skip-existing --limit N --drop-sources as others.
 */
async function* textureNinja() {
    // its API answers a 500 now and then: asked again, up to 4 times
    const get = async p => {
        for (let attempt = 0; ; attempt++) {
            const r = await fetch(TEXTURE_NINJA + p).catch(() => undefined)
            if (r?.ok) return r.json()
            if (attempt >= 3) throw new Error(`${p}: ${r?.status ?? 'no answer'}`)
            await new Promise(res => setTimeout(res, 2000 * 2 ** attempt))
        }
    }
    const [list, cats] = await Promise.all([get('/api/textures'), get('/api/categories')])
    const catName = new Map(cats.map(c => [c.id, c.category]))
    const all = list.flatMap(t => [t, ...(t.children ?? []).map(c => ({...c, tags: t.tags, categories: t.categories}))])
    // two keys can give one name (Wood-2.jpg, wood_2.jpg): the first in the API's order (the one batches took first) keeps
    // it, the others get their Texture Ninja id after it
    const baseName = t => slugOf(t.key.replace(/\.[a-z]+$/i, '').toLowerCase())
    const firstWith = new Map()
    for (const t of all) if (!firstWith.has(baseName(t))) firstWith.set(baseName(t), t)
    const nameOf = t => firstWith.get(baseName(t)) === t ? baseName(t) : `${baseName(t)}-${t.id}`
    const have = args['skip-existing'] ? catalogNames('texture-ninja') : new Set(), gone = earlierFailed('texture-ninja')
    const todo = all.filter(t => !have.has(nameOf(t)) && !gone.has(nameOf(t)))
    for (const t of limited(todo)) {
        const name = nameOf(t)
        const dir = path.join(args.src, 'texture-ninja')
        const original = path.join(dir, 'originals', t.key)
        const ext = path.extname(t.key).toLowerCase() || '.jpg'
        // a resized copy in 2k/, or (an original of at most 2048 px: nothing to make smaller) the original as it is in
        // as-is/, then not linked again; a rerun finds either
        const resized = path.join(dir, '2k', t.key.replace(/\.[a-z]+$/i, '') + '.jpg'), asIs = path.join(dir, 'as-is', t.key)
        let copy = resized, meta, small = false
        try {
            if (fs.existsSync(asIs)) { copy = asIs; small = true }
            else if (!fs.existsSync(resized)) {
                await download(TEXTURE_NINJA_FILES + encodeURIComponent(t.key), original)
                const m = await sharp(original).metadata()
                if (Math.max(m.width ?? 0, m.height ?? 0) <= 2048 && ['.jpg', '.jpeg', '.png'].includes(ext)) {
                    fs.mkdirSync(path.dirname(asIs), {recursive: true})
                    fs.copyFileSync(original, asIs)
                    copy = asIs; small = true
                } else {
                    fs.mkdirSync(path.dirname(resized), {recursive: true})
                    await sharp(original).rotate().resize(2048, 2048, {fit: 'inside', withoutEnlargement: true}).jpeg({quality: 90, mozjpeg: true}).toFile(resized)
                }
            }
            meta = fs.existsSync(original) ? await sharp(original).metadata() : undefined
        } catch (e) {
            failed.push({source: 'texture-ninja', name, error: String(e.message ?? e).slice(0, 140)})
            continue
        }
        const originalSize = fs.existsSync(original) ? fs.statSync(original).size : undefined
        if (args['drop-sources']) fs.rmSync(original, {force: true})
        const size = await sharp(copy).metadata()
        const tags = [...new Set([...(t.tags ?? []).map(x => x.tag), ...(t.categories ?? []).map(id => catName.get(id))].filter(Boolean).map(x => String(x).toLowerCase()))]
        yield {
            source: 'texture-ninja', kind: 'texture', name, label: t.key.replace(/\.[a-z]+$/i, '').replace(/[_-]+/g, ' '), tags: ['photo', ...tags],
            license: 'CC0-1.0', authors: [{name: 'Texture Ninja', role: 'author', kind: 'organisation', url: TEXTURE_NINJA}], source_url: TEXTURE_NINJA, links: [],
            file: copy, resolution: `${size.width}x${size.height}`, images: [{file: copy, label: 'the texture'}], sourceThumb: true,
            changes: small ? 'copied as it is (its host sends no CORS headers)' : `a copy at most 2048 px (JPEG, quality 90) of the original${meta ? ` (${meta.width} x ${meta.height})` : ''}, whose host sends no CORS headers`,
            files: small ? [] : [{format: path.extname(t.key).slice(1).toLowerCase() || 'jpg', resolution: meta ? `${meta.width}x${meta.height}` : 'full', url: TEXTURE_NINJA_FILES + encodeURIComponent(t.key),
                ...originalSize ? {size: originalSize} : {}, label: "the original, Texture Ninja's (no CORS: opens as an image, not in a 3D app)"}],
        }
    }
}

// ---- TextureCan: PBR materials (CC0) ----

const TEXTURECAN = 'https://www.texturecan.com'
const BROWSER_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'
/**
 * TextureCan's textures (https://www.texturecan.com, CC0, each page's tex1:license): each a material, the maps of its 1k
 * zip (the OpenGL normal map of the two it has) in an a/ folder and a threepipe material file of them (mapsMaterial) in
 * another, its name and tags from its page. The pages are /details/<n>/, numbered from 1 (--limit: the first N); a number
 * with no page is skipped. Its site answers 406 to a client without a browser's User-Agent. Its 1k zips are up to 14 MB;
 * the speed depends on where it runs (30 KB/s from India, 27 MB/s from a US cloud machine).
 */
async function* texturecan() {
    const MAPS = {color: 'color', basecolor: 'color', base_color: 'color', normal_opengl: 'normal', roughness: 'roughness', metallic: 'metalness', metalness: 'metalness', ao: 'ao', ambient_occlusion: 'ao',
        height: 'height', opacity: 'opacity', emissive: 'emissive'}
    const last = Number(args.limit) > 0 ? Number(args.limit) : 2000
    let missing = 0
    for (let n = 1; n <= last && missing < 50; n++) {
        const page = `${TEXTURECAN}/details/${n}/`
        const res = await fetch(page, {headers: {'User-Agent': BROWSER_UA, Accept: 'text/html'}}).catch(() => undefined)
        if (!res?.ok) { missing++; continue }
        const html = await res.text()
        const meta = k => html.match(new RegExp(`name="tex1:${k}" content="([^"]*)"`))?.[1]
        if ((meta('license') ?? '').toLowerCase() !== 'cc0') continue
        const zipPath = html.match(/href="(\/downloads\/[^"]+_1k_[^"]+\.zip)"/)?.[1]
        const fullName = meta('name') ?? `TextureCan ${n}`
        const id = zipPath?.split('/')[2]
        // a number with no texture answers a page too, without a zip (so does a 3D model: lists/texturecan-models.json)
        if (!zipPath || !id) { missing++; continue }
        missing = 0
        if (onlyNames && ![...onlyNames].some(o => o.startsWith(id.replace(/_/g, '-')))) continue
        const dir = path.join(args.src, 'texturecan', id)
        // the maps by folder of the zip: most have them at the top; a few have a folder for each part (an edge and a face) or
        // for the parts and all of them together (`combined`: that one)
        const byFolder = {}
        try {
            const zip = await download(TEXTURECAN + zipPath, path.join(dir, path.basename(zipPath)), {'User-Agent': BROWSER_UA})
            const unpacked = path.join(dir, 'unzipped')
            if (!fs.existsSync(unpacked)) unpack(zip, unpacked)
            // <id>_<map>_1k.<ext>, a few without the _1k
            for (const f of fs.readdirSync(unpacked, {recursive: true}).map(String)) {
                const base = path.basename(f)
                if (f.includes('__MACOSX') || !/\.(png|jpe?g)$/i.test(base) || !base.toLowerCase().startsWith(id.toLowerCase() + '_')) continue
                const map = MAPS[base.slice(id.length + 1).replace(/(_1k)?\.[a-z]+$/i, '').toLowerCase()]
                if (map) (byFolder[path.basename(path.dirname(f))] ??= {})[map] ??= path.join(unpacked, f)
            }
        } catch (e) {
            failed.push({source: 'texturecan', name: id, error: String(e.message ?? e).slice(0, 140)})
            continue
        }
        const withColor = Object.entries(byFolder).filter(([, m]) => m.color)
        const sets = byFolder.combined?.color ? [['', byFolder.combined]] : withColor.length > 1 ? withColor : withColor.map(([, m]) => ['', m])
        if (!sets.length) { failed.push({source: 'texturecan', name: id, error: 'no colour map'}); continue }
        const label = fullName.replace(/\s*\([^)]*\)\s*$/, '')
        // its own preview is the thumbnail until our render
        const image = meta('preview-image')
        const preview = image && await download(image, path.join(dir, path.basename(new URL(image).pathname)), {'User-Agent': BROWSER_UA}).catch(() => undefined)
        const tags = (meta('tags') ?? '').split(',').map(t => t.trim().toLowerCase()).filter(Boolean)
        for (const [part, maps] of sets) {
            const mapsFolder = stageFolder(args.out, Object.values(maps).map(from => ({path: path.basename(from), from})))
            const urls = Object.fromEntries(Object.entries(maps).map(([key, from]) => [key, mapsFolder.url(path.basename(from))]))
            const partLabel = part ? `${label} (${part})` : label, name = [id, part].filter(Boolean).join('_')
            const pmat = path.join(dir, `${name}.pmat`)
            fs.writeFileSync(pmat, JSON.stringify(mapsMaterial(partLabel, urls)))
            yield {source: 'texturecan', kind: 'material', name: name.replace(/_/g, '-'), label: partLabel, tags: [...new Set([...tags, meta('type')].filter(Boolean))],
                license: 'CC0-1.0', authors: [{name: 'TextureCan', role: 'author', kind: 'organisation', url: TEXTURECAN}], source_url: page, links: [],
                images: preview ? [{file: preview, label: 'TextureCan\'s preview'}] : [], sourceThumb: true,
                file: pmat, changes: "the 1k maps of TextureCan's zip (its OpenGL normal map), as they are, and a threepipe material of them",
                files: [{format: 'png', variant: 'maps', resolution: '1k', map_urls: urls, label: 'the maps (single files)'}]}
        }
        if (args['drop-sources']) fs.rmSync(dir, {recursive: true, force: true})
    }
}

// ---- lists: hand-picked files of any format ----

const LISTS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'lists')

/** Fetches a URL to a file, once (through `<dest>.part`, as saveUrl: a file that is there is whole). */
/** `url` saved at `dest` (kept: a rerun downloads nothing); `headers` for a site that asks for some (a User-Agent, a Referer) */
async function download(url, dest, headers = undefined) {
    if (fs.existsSync(dest)) return dest
    fs.mkdirSync(path.dirname(dest), {recursive: true})
    // a host that stalls (TextureCan sends at ~30 KB/s) fails after 15 minutes instead of holding the build
    const response = await fetch(url, {...headers ? {headers} : {}, signal: AbortSignal.timeout(15 * 60_000)})
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`)
    fs.writeFileSync(dest + '.part', Buffer.from(await response.arrayBuffer()))
    fs.renameSync(dest + '.part', dest)
    return dest
}

/** A path inside a folder, never outside it (a source's relative path is data). */
function inside(dir, rel) {
    const dest = path.resolve(dir, rel)
    if (!dest.startsWith(path.resolve(dir) + path.sep)) throw new Error(`${rel} is outside ${dir}`)
    return dest
}

/**
 * A binary STL as a Draco file: the vertices welded (STL repeats them per triangle), Edgebreaker, 14-bit positions,
 * the slowest and smallest encode. Ported from tmp/3dviewer-samples/stl2drc.js.
 */
async function stlToDraco(stl, out) {
    if (fs.existsSync(out)) return out
    const b = fs.readFileSync(stl)
    const n = b.readUInt32LE(80)
    if (84 + n * 50 !== b.length) throw new Error(`${stl}: not a binary STL`)
    const ids = new Map(), positions = [], index = new Uint32Array(n * 3)
    for (let i = 0; i < n; i++) {
        for (let v = 0; v < 3; v++) {
            const o = 84 + i * 50 + 12 + v * 12
            const key = `${b.readFloatLE(o)},${b.readFloatLE(o + 4)},${b.readFloatLE(o + 8)}`
            let id = ids.get(key)
            if (id === undefined) {
                id = positions.length / 3
                ids.set(key, id)
                positions.push(b.readFloatLE(o), b.readFloatLE(o + 4), b.readFloatLE(o + 8))
            }
            index[i * 3 + v] = id
        }
    }
    const m = await draco3d.createEncoderModule({})
    const encoder = new m.Encoder(), builder = new m.MeshBuilder(), mesh = new m.Mesh(), data = new m.DracoInt8Array()
    builder.AddFacesToMesh(mesh, n, index)
    builder.AddFloatAttributeToMesh(mesh, m.POSITION, positions.length / 3, 3, new Float32Array(positions))
    encoder.SetSpeedOptions(0, 0)
    encoder.SetAttributeQuantization(m.POSITION, 14)
    encoder.SetEncodingMethod(m.MESH_EDGEBREAKER_ENCODING)
    const length = encoder.EncodeMeshToDracoBuffer(mesh, data)
    const bytes = Buffer.alloc(length)
    for (let i = 0; i < length; i++) bytes[i] = data.GetValue(i)
    for (const o of [encoder, builder, mesh, data]) m.destroy(o)
    fs.writeFileSync(out, bytes)
    return out
}

/** Every file of a 3D tileset, relative to its tileset.json: the tiles' content and the tilesets it links, fetched. */
async function crawlTileset(url, dir) {
    const files = new Set(), queue = [path.basename(new URL(url).pathname)]
    const base = new URL('.', url)
    while (queue.length) {
        const batch = queue.splice(0, 16)
        await Promise.all(batch.map(async rel => {
            if (files.has(rel)) return
            files.add(rel)
            const file = await download(new URL(rel, base).href, inside(dir, rel))
            if (!rel.endsWith('.json')) return
            const tileset = JSON.parse(fs.readFileSync(file, 'utf8'))
            const tiles = [tileset.root]
            while (tiles.length) {
                const tile = tiles.pop()
                for (const content of [tile.content, ...tile.contents ?? []].filter(Boolean)) {
                    const uri = content.uri ?? content.url
                    if (uri && !/^[a-z]+:/i.test(uri)) queue.push(path.posix.normalize(path.posix.join(path.posix.dirname(rel), uri.split(/[?#]/)[0])))
                }
                tiles.push(...tile.children ?? [])
            }
        }))
    }
    return [...files]
}

/**
 * A list entry's status markers: `wip` (shows, but not right yet: a threepipe issue), `broken` (doesn't load or render),
 * `hidden` (left out of lists), each the reason; metadata.<status> on the row sets its status (catalog-tables statusOf)
 */
const markersOf = a => {
    const m = Object.fromEntries(['broken', 'wip', 'hidden'].filter(k => a[k]).map(k => [k, a[k]]))
    return Object.keys(m).length ? m : undefined
}

/** The entries of the lists, fetched to --src: {file, extra: [paths next to it], sourceZip, ...row fields}. */
async function* lists() {
    for (const listFile of fs.readdirSync(LISTS).filter(f => f.endsWith('.json') && (!args.list || f === args.list || f === args.list + '.json')).sort()) {
        const list = JSON.parse(fs.readFileSync(path.join(LISTS, listFile), 'utf8'))
        for (const a of list.assets) {
            if (a.manifest) { // a catalog-shaped manifest published by another session or tool: its rows, as they are
                yield* manifestRows(a, list)
                continue
            }
            // an image sequence (`frames`: the frames' urls, in order) is named by its first frame when it has no name
            const rootUrl = a.url ?? a.zip ?? a.frames?.[0]
            // a file we make from the source (`encode`) takes the source's name with its own extension
            const rootName = a.entry ?? path.basename(new URL(rootUrl).pathname).replace(/\.[^.]+$/, a.encode === 'draco' ? '.drc' : '$&')
            const name = a.name ?? rootName.replace(/(\.[A-Za-z0-9_]+)+$/, '')
            // source: who made it; folder: where its files go in the buckets (the source's name by default)
            const source = a.source, folder = a.folder ?? a.source
            if (!source) throw new Error(`${listFile}: ${name} has no source`)
            const dir = path.join(args.src, 'lists', folder, slugOf(name))
            let file, extra = [], sourceZip, frames
            // a glTF already in our bucket (link): read where it is, like the bucket set. Not a file's (kind file): it is a
            // download, fetched below only to measure it, like any other linked file
            if (a.link && a.kind !== 'file' && /\.(glb|gltf)$/i.test(a.url)) {
                yield {
                    kind: a.kind ?? 'model', source, folder, name, label: a.label ?? name, tags: [...a.tags ?? [], ...list.tag ? [list.tag] : []],
                    license: a.license ?? null, license_note: a.license_note, authors: a.authors, source_url: a.source_url ?? a.url,
                    links: a.links ?? [], changes: a.changes ?? null, file: a.url, linked: true, markers: markersOf(a),
                    // other files of the asset (the source .blend of a converted GLB): metadata.files after the default
                    files: a.alt_files ?? [],
                    // the GLB's bytes, when the list knows them (measured where the file was made)
                    size: a.size,
                    // facts of the asset (its own environment, what is known of its licence); `parts: false`: its textures are
                    // baked for it, no use on their own; `preview`: a picture's URL, the thumbnail until our render
                    extra: a.metadata, ...(a.parts === false ? {parts: false} : {}),
                    ...(a.preview ? {sourceThumb: await download(a.preview, path.join(dir, 'preview', path.basename(new URL(a.preview).pathname)))} : {}),
                }
                continue
            }
            if (a.crawl === 'tileset') {
                const files = await crawlTileset(a.url, dir)
                file = path.join(dir, files[0])
                extra = files.slice(1)
            } else if (a.zip) { // the source is a zip: read the entry in it; the zip itself may be what we keep
                // one download and one unpacking per zip, for every entry of it (a pack of 128 textures is one zip)
                const zipDir = path.join(args.src, 'lists', 'zips', crypto.createHash('sha256').update(a.zip).digest('hex').slice(0, 16))
                sourceZip = await download(a.zip, path.join(zipDir, path.basename(new URL(a.zip).pathname)))
                const unzippedDir = path.join(zipDir, 'unzipped')
                if (!fs.existsSync(unzippedDir)) unpack(sourceZip, unzippedDir)
                file = inside(unzippedDir, a.entry)
            } else if (a.frames) { // an image sequence: each frame fetched, in order, to <dir>/frames/ (their own names, or numbered when two share one)
                if (a.kind !== 'image') throw new Error(`${listFile}: ${name}: frames are an image's (kind image)`)
                if (!Array.isArray(a.frames) || a.frames.length < 2) throw new Error(`${listFile}: ${name}: frames: two urls or more, in order`)
                const names = a.frames.map(u => path.basename(new URL(u).pathname))
                const unique = new Set(names.map(n => n.toLowerCase())).size === names.length
                const local = names.map((n, i) => unique ? n : `${String(i + 1).padStart(4, '0')}-${n}`)
                for (const [i, u] of a.frames.entries()) await download(u, inside(path.join(dir, 'frames'), local[i]))
                file = path.join(dir, 'frames', local[0])
                extra = local.slice(1)
                frames = {urls: a.frames, fps: a.fps ?? 24}
            } else if (a.encode === 'draco') {
                const stl = await download(a.url, path.join(dir, path.basename(new URL(a.url).pathname)))
                file = await stlToDraco(stl, path.join(dir, rootName))
            } else {
                file = await download(a.url, path.join(dir, rootName))
                for (const rel of a.files ?? []) await download(new URL(rel, a.url).href, inside(dir, rel))
                extra = a.files ?? []
            }
            yield {
                kind: a.kind ?? 'model', source, folder, name, label: a.label ?? name, tags: [...a.tags ?? [], ...list.tag ? [list.tag] : []],
                license: a.license ?? null, license_note: a.license_note, authors: a.authors, source_url: a.source_url ?? a.url ?? a.zip,
                // copy: 'entry': the entry alone is the asset's file (one texture of a pack's zip), not the source's whole zip
                links: a.links ?? [], changes: a.changes ?? null, file, extra, sourceZip: a.copy === 'entry' ? undefined : sourceZip, tileset: a.crawl === 'tileset',
                // other files the entry links (other sizes of the same image): after its default file (addOther, m.files)
                ...(a.other_files ? {files: a.other_files} : {}),
                // a texture and an image are their own picture: their thumbnails are made from it (sourceThumbnail; a
                // sequence's from its first frame)
                ...(a.kind === 'texture' || a.kind === 'image' ? {images: [{file, label: a.kind === 'image' ? 'the image' : 'the texture'}], sourceThumb: true} : {}),
                // a file has no render: its card shows its format, or the picture `preview` gives (a zip's cover)
                // the source's picture of a model in its zip: the thumbnail until our render
                ...(a.preview_entry ? {images: [{file: inside(path.join(path.dirname(sourceZip), 'unzipped'), a.preview_entry), label: 'its preview'}], sourceThumb: true} : {}),
                ...(a.kind === 'file' && a.preview ? {images: [{file: await download(a.preview, path.join(dir, 'preview', path.basename(new URL(a.preview).pathname))), label: 'its preview'}], sourceThumb: true} : {}),
                frames,
                // `link`: the row points at the source's own url, nothing is copied (fetched only to measure it)
                link: a.link ? a.url ?? a.frames?.[0] : undefined,
                // `wip`, `broken`, `hidden`: why (metadata.<status>, which sets the row's status)
                markers: markersOf(a),
            }
        }
    }
}

/**
 * Rows from a manifest in the catalog's own shape (e.g. https://files.threepipe.org/p/ssgi-worlds/props/manifest.json:
 * `props` [{kind, set_name, name, label, tags, url, files: [{lod, url, bytes, triangles}], metadata: {recipe}, doc, params, …}]
 * and `catalog`, a row for the gallery page). The list entry can set license and authors for all of them; the list gives
 * their source (who made them) and the folders of the manifest's sets (folders: {theirs: ours}). A manifest's scene is a
 * model with the tag `world` (a kind is the viewer), its gallery a page.
 */
async function* manifestRows(a, list) {
    const manifest = await getJson(a.manifest)
    const source = list.source
    if (!source) throw new Error(`${a.manifest}: the list gives no source`)
    const folderOf = s => list.folders?.[s] ?? s
    const kindOf = k => k === 'scene' ? 'model' : k ?? 'model'
    const worldTag = k => k === 'scene' ? ['world'] : []
    const tag = list.tag ? [list.tag] : []
    const common = {license: a.license ?? manifest.license ?? null, authors: a.authors ?? manifest.authors, linked: true, images: [], links: [], changes: null, source_url: a.source_url ?? manifest.gallery ?? a.manifest}
    const items = manifest.props ?? manifest.assets ?? manifest.items ?? []
    for (const p of items) {
        const files = (p.files ?? []).map(f => ({format: 'glb', lod: f.lod, url: f.url, size: f.bytes, triangles: f.triangles}))
        if (files[0]) files[0] = {default: true, ...files[0]}
        const {recipe, ...metadata} = p.metadata ?? {}
        // a port of someone else's work keeps their credit, as the original (amiens: a port of mrdoob's Codevember 2026 / 18)
        const authors = toAuthors(common.authors, {original: metadata.port_of})
        // the generator module (the list's generators: {base, prefix}): loaded live by threepipe's RuntimeGeneratorPlugin
        // pinned: its URL and the sha256 of it and of the chunks it imports, read where the list's base has them
        const generator = a.generators ? await generatorOf(a.generators, p.name, recipe?.seed) : undefined
        if (generator) files.push(generatorFile(generator))
        // facets (facets.mjs): the manifest's own (style, setting, material...) and the size class from the bounds
        const size = p.bounds?.min && p.bounds?.max ? sizeFacet(p.bounds.max.map((v, i) => v - p.bounds.min[i])) : undefined
        const unknown = unknownFacets(p.tags ?? [])
        if (unknown.length) throw new Error(`${p.name}: tags not in the facet vocabulary (facets.mjs): ${unknown.join(', ')}`)
        yield {
            ...common, authors, fromManifest: true, kind: kindOf(p.kind), source, folder: folderOf(p.set_name), name: p.name, label: p.label ?? p.name,
            tags: [...new Set([...p.tags ?? [], ...worldTag(p.kind), ...size ? [size] : [], ...files.filter(f => f.format === 'glb').length > 1 ? ['lods'] : [], ...generator ? ['generator'] : [], ...tag])], url: p.url,
            size: files[0]?.size ?? null, triangles: files[0]?.triangles ?? p.lods?.[0]?.triangles ?? null, files,
            extra: Object.fromEntries(Object.entries({...metadata, recipe, generator, doc: p.doc, params: p.params, bounds: p.bounds, colliders: p.colliders,
                anchors: p.anchors && Object.keys(p.anchors).length ? p.anchors : undefined, moving: p.moving?.length ? p.moving : undefined,
                lodDistances: p.lodDistances}).filter(([, v]) => v !== undefined)),
        }
    }
    const c = manifest.catalog // the gallery: a page that uses every item
    if (c) {
        const {recipe, ...metadata} = c.metadata ?? {}
        yield {
            ...common, fromManifest: true, kind: 'page', source, folder: folderOf(c.set_name), name: c.name, label: c.label ?? c.name,
            tags: [...new Set([...(c.tags ?? []).filter(t => t !== 'page'), 'gallery', ...tag])], url: c.url, size: null, triangles: null, files: [{default: true, format: extensionOf(c.url) ?? 'html', url: c.url}],
            extra: {...metadata, recipe, page_url: c.url},
            uses: items.map(p => `${source}/${p.name}`),
        }
    }
}

/** A row from a manifest: everything known already (counts, files, recipe); nothing is read or rendered here. */
function manifestRow(m, fields) {
    for (const used of m.uses ?? []) links.add(`${m.source}/${m.name}|uses|${used}`)
    const row = linkedRow(m, {...fields, files: m.files, extra: m.extra})
    row.triangles = m.triangles ?? null
    row.poly = m.triangles ? polyClass(m.triangles) : null
    return row
}

// ---- any format other than glTF ----

/** The format of a file, from its name: `tileset.json` is `tileset`, `x.mpd_Packed.mpd` is `mpd`. */
const formatOf = file => /(^|\/)tileset\.json$/i.test(file) || /_tileset\.json$/i.test(file) ? 'tileset' : path.extname(file).slice(1).toLowerCase()
const TILES = new Set(['tileset', 'b3dm', 'cmpt', 'i3dm', 'pnts'])
const POINTS = new Set(['xyz', 'pcd', 'pnts'])
const SPLATS = new Set(['splat', 'ksplat', 'spz'])
// formats that are already a container or compressed, or that load by URL piece by piece: never zipped
const NO_ZIP = new Set([...TILES, '3mf', 'usdz', 'drc', 'dzi', 'zip', 'ktx2'])
// a zip is kept when it is at most this much of the files, or when it saves requests (more than one file)
const ZIP_RATIO = 0.75
// a fixed date in the zips: the same files make the same zip
const ZIP_DATE = new Date('2026-01-01T00:00:00Z')

/**
 * A file the catalog doesn't read: where it is hosted (as it is, zipped, or a folder with the source's layout), its size
 * and what can be counted without loading it. The render page counts the rest. A copy goes to an a/ folder of its own
 * (`m.hosting` 'a': <out>/a/<id>/, a-folders.mjs) or, for the groups of before, the samples bucket (<out>/samples/).
 */
/** The source's own image as a row's thumbnail until our render, which writes the same thumb-512.webp over it */
async function sourceThumbnail(image, previews) {
    const dir = path.join(args.out, previews)
    fs.mkdirSync(dir, {recursive: true})
    // rendered already (render-catalog's marker, previews.mjs DONE): our still stays, and the render step skips the asset
    // both sizes the page asks for (a card's srcset has thumb-512 and thumb-1024): the 1024 one never larger than the image
    if (!fs.existsSync(path.join(dir, DONE))) for (const size of [512, 1024]) {
        await sharp(image).resize(size, size, {fit: 'inside', withoutEnlargement: size > 512}).webp({quality: 85}).toFile(path.join(dir, `thumb-${size}.webp`))
    }
    return `${FILES}/${previews}/thumb-512.webp`
}

function addOther(m, fields) {
    // a sequence's frames are linked where they are, or copied to an a/ folder of its own
    if (m.frames && !m.link && m.hosting !== 'a') throw new Error(`${m.name}: a sequence's frames are linked (link: true) or in an a/ folder`)
    const format = formatOf(m.file)
    const root = path.basename(m.file)
    const srcDir = path.dirname(m.file)
    const all = [root, ...m.extra]
    const rawSize = all.reduce((n, rel) => n + fs.statSync(path.join(srcDir, rel)).size, 0)
    // what is stored: [{path (in the folder), from | bytes}], and the path of the file to open
    let stored, rootPath, zipped = false, layout = false
    if (m.link) { // linked where it is: nothing to copy
        stored = []
        rootPath = root
    } else if (m.sourceZip && !NO_ZIP.has(format)) { // the source's own zip, as it is
        rootPath = path.basename(m.sourceZip)
        stored = [{path: rootPath, from: m.sourceZip}]
        zipped = true
    } else if (m.tileset || NO_ZIP.has(format) && all.length > 1) { // a folder, with the source's layout
        rootPath = root
        stored = all.map(rel => ({path: rel, from: path.join(srcDir, rel)}))
        layout = true
    } else {
        // a texture and an image stay their pictures, a material and a file their files (the viewers and viewer.load open
        // them as they are, a file is downloaded as it is), never zipped
        const asItIs = m.kind === 'texture' || m.kind === 'material' || m.kind === 'image' || m.kind === 'file'
        const zip = NO_ZIP.has(format) || asItIs ? undefined : Buffer.from(zipSync(Object.fromEntries(all.map(rel =>
            [rel, [fs.readFileSync(path.join(srcDir, rel)), {mtime: ZIP_DATE}]])), {level: 9}))
        if (zip && (all.length > 1 || zip.byteLength <= rawSize * ZIP_RATIO)) {
            rootPath = `${root}.zip`
            stored = [{path: rootPath, bytes: zip}]
            zipped = true
        } else {
            rootPath = root
            // a texture keeps its other maps (bump, normal) as files of its folder, each its own image; an image its other
            // sizes or a sequence's frames, a file the files next to it
            stored = m.kind === 'texture' || m.kind === 'image' || m.kind === 'file' ? all.map(rel => ({path: rel, from: path.join(srcDir, rel)})) : [{path: root, from: m.file}]
        }
    }
    let url, staged
    if (m.link) url = m.link
    else if (m.hosting === 'a') url = (staged = stageFolder(args.out, stored)).url(rootPath)
    else { // the samples bucket: <folder>/<file>, or <folder>/<name>/ for a folder
        const prefix = layout ? `${m.folder}/${m.name}` : m.folder
        const usedPath = `${prefix}/${rootPath}`.toLowerCase()
        if (paths.has(usedPath)) throw new Error(`${prefix}/${rootPath}: this path is already used by ${paths.get(usedPath)}`)
        paths.set(usedPath, m.name)
        for (const f of stored) {
            const to = path.join(args.out, 'samples', prefix, f.path)
            fs.mkdirSync(path.dirname(to), {recursive: true})
            if (f.bytes) fs.writeFileSync(to, f.bytes)
            else fs.copyFileSync(f.from, to)
        }
        url = `${SAMPLES}/${`${prefix}/${rootPath}`.split('/').map(encodeURIComponent).join('/')}`
    }
    const sizes = stored.map(f => f.bytes?.byteLength ?? fs.statSync(f.from).size)
    // a texture's folder also holds its other maps and sizes: its default file (and the row) is the size of its own image
    // (an image's and a file's too); a sequence is all of its frames
    const size = m.link || m.frames ? rawSize : ['texture', 'image', 'file'].includes(m.kind) && all.length > 1 ? fs.statSync(m.file).size : sizes.reduce((n, v) => n + v, 0)
    const tags = new Set(m.tags)
    if (TILES.has(format)) tags.add('tiles3d')
    if (POINTS.has(format)) tags.add('pointcloud')
    if (SPLATS.has(format)) tags.add('splat')
    // a zip says which file in it to open; `count`: how many files it is; `load_as` the extension to load it with, when the
    // url's own doesn't pick the loader (a tileset.json would load as JSON). `format` is the extension of the url.
    // a sequence's default file is its first frame (the row is all of them)
    const frameSize = rel => fs.statSync(path.join(srcDir, rel)).size
    const file = {default: true, format: zipped ? 'zip' : format === 'tileset' ? 'json' : format, url, size: m.frames ? frameSize(root) : size, ...format === 'tileset' ? {load_as: 'tileset'} : {},
        ...zipped ? {zip: true, entry: m.sourceZip ? path.relative(path.join(path.dirname(m.sourceZip), 'unzipped'), m.file) : root} : {},
        ...all.length > 1 && !m.frames ? {count: all.length} : {}}
    const metadata = {
        // a .splat file is 32 bytes per splat (position, scale, colour, rotation)
        ...format === 'splat' ? {splats: Math.floor(fs.statSync(m.file).size / 32)} : {},
        ...m.tileset ? {tiles: m.extra.filter(rel => !rel.endsWith('.json')).length + (root.endsWith('.json') ? 0 : 1)} : {},
        ...m.license_note ? {license_note: m.license_note} : {},
        // an image sequence: how many frames and the frames a second it plays at (its files are the frames, in order)
        ...m.frames ? {frames: {count: all.length, fps: m.frames.fps}} : {},
        ...m.markers,
    }
    // the other frames of a sequence, in order: linked where they are, or files of its folder
    if (m.frames) file.label = 'frame 1'
    const frameFiles = !m.frames ? [] : all.slice(1).map((rel, i) => ({format: formatOf(rel), url: m.link ? m.frames.urls[i + 1] : staged.url(rel), size: frameSize(rel), label: `frame ${i + 2}`}))
    // a texture's maps (m.maps: {colour, bump, normal: path in its folder}) as one file of map_urls, as ambientCG's are
    const maps = m.maps && staged ? {format, variant: 'maps', map_urls: Object.fromEntries(Object.entries(m.maps).map(([k, rel]) => [k, staged.url(rel)])),
        label: 'the maps (single files in the folder)'} : undefined
    // other sizes of the same image (m.sizes: [{resolution, rel}]), files of its folder; the default one's resolution is m.resolution
    if (m.resolution) file.resolution = m.resolution
    const otherSizes = staged ? (m.sizes ?? []).map(({resolution, rel}) => ({format: path.extname(rel).slice(1).toLowerCase(), resolution, url: staged.url(rel),
        size: fs.statSync(path.join(srcDir, rel)).size})) : []
    return {...fields, metadata: JSON.stringify(metadata), screenshots: '[]', tags: JSON.stringify([...tags].sort()), links: JSON.stringify(m.links ?? []),
        // after the default file and the maps: other files the source gave the row (links to its other downloads)
        files: JSON.stringify([file, ...frameFiles, ...maps ? [maps] : [], ...otherSizes, ...m.files ?? []]), kind: m.kind ?? 'model', url, previews: m.hosting === 'a' ? `p/samples/${m.source}/${m.name}` : `p/samples/${m.folder}/${slugOf(m.name)}`, linked: !!m.link, size,
        // counted on the render page, except a tileset (what it loads depends on the view), splats (counted above), and
        // an image or a file (nothing 3D to count)
        triangles: null, poly: null, measure: format !== 'tileset' && !SPLATS.has(format) && m.kind !== 'image' && m.kind !== 'file', over_limit: !m.link && Math.max(0, ...sizes) > MAX_BYTES,
        changes: [m.changes, zipped && !m.sourceZip ? `zipped (${(rawSize / 1e6).toFixed(1)} to ${(size / 1e6).toFixed(1)} MB${all.length > 1 ? `, ${all.length} files in one request` : ''})` : null].filter(Boolean).join('; ') || null}
}

// ---- HDRIs and materials, linked where they are ----

// Poly Haven asks API clients to name themselves (https://github.com/Poly-Haven/Public-API)
const API_HEADERS = {'user-agent': 'threepipe-asset-catalog (https://threepipe.org)'}
/** fetch with retries: a source's API can time out or refuse for a moment under many requests (ambientCG did) */
async function fetchRetry(url, options = {}, tries = 5) {
    for (let i = 1; ; i++) {
        try {
            const response = await fetch(url, options)
            if (response.status !== 429 && response.status < 500) return response
            if (i >= tries) return response
        } catch (e) {
            if (i >= tries) throw e
        }
        await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** i))
    }
}
const getJson = async url => {
    const response = await fetchRetry(url, {headers: API_HEADERS})
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`)
    return response.json()
}
/** Runs fn on every item, `n` at a time, in order of the results. */
async function pool(items, n, fn) {
    const out = new Array(items.length)
    let next = 0
    await Promise.all(Array.from({length: n}, async() => {
        while (next < items.length) {
            const i = next++
            out[i] = await fn(items[i], i)
        }
    }))
    return out
}
const limited = list => args.limit ? list.slice(0, parseInt(args.limit)) : list
const resolutionOrder = r => parseInt(r) || 0
// the default file of each: big enough to light and show a scene, small enough to load quickly
const HDRI_DEFAULT_RES = '2k'
const MATERIAL_DEFAULT_RES = '1k'

/** Poly Haven's HDRIs or textures (materials): {id, info, files} for each, the API's own order (by name). */
async function polyHavenAssets(type) {
    const assets = await getJson(`https://api.polyhaven.com/assets?type=${type}`)
    const ids = limited(Object.keys(assets).sort())
    return pool(ids, 8, async id => ({id, info: assets[id], files: await getJson(`https://api.polyhaven.com/files/${id}`)}))
}

/** Poly Haven's {name: role} as authors: All is the author, other roles co-authors; its words kept as credit */
const polyHavenAuthors = info => Object.entries(info.authors ?? {}).map(([name, role]) => ({name, role: /^all$/i.test(role) ? 'author' : 'co-author', kind: 'person',
    url: `https://polyhaven.com/all?a=${encodeURIComponent(name)}`, credit: role}))

const polyHavenRow = (id, info) => ({
    source: 'poly-haven', name: id, label: info.name ?? id, license: 'CC0-1.0',
    tags: [...new Set([...info.categories ?? [], ...info.tags ?? []])].filter(c => !c.startsWith('collection:')),
    authors: polyHavenAuthors(info),
    source_url: `https://polyhaven.com/a/${id}`, links: [], changes: null, linked: true,
    images: [], remoteImages: [{label: 'thumbnail', url: `https://cdn.polyhaven.com/asset_img/thumbs/${id}.png?width=1024&height=1024`}],
})

async function* polyHavenHdris() {
    for (const {id, info, files} of await polyHavenAssets('hdris')) {
        const list = Object.entries(files.hdri ?? {}).sort(([a], [b]) => resolutionOrder(a) - resolutionOrder(b))
            .flatMap(([res, formats]) => Object.entries(formats).map(([format, f]) => ({format, resolution: res, url: f.url, size: f.size})))
        const main = list.find(f => f.resolution === HDRI_DEFAULT_RES && f.format === 'hdr') ?? list.find(f => f.format === 'hdr')
        if (!main) continue
        const row = polyHavenRow(id, info)
        if (files.tonemapped?.url) row.remoteImages.push({label: 'tonemapped', url: files.tonemapped.url})
        yield {...row, kind: 'environment', url: main.url, size: main.size, files: [{default: true, ...main}, ...list.filter(f => f !== main)],
            width: resolutionOrder(main.resolution) * 1024, height: resolutionOrder(main.resolution) * 512,
            // Poly Haven's own measurements: the brightest light's direction and how bright it is
            extra: {evs: info.evs_cap, whitebalance: info.whitebalance}}
    }
}

async function* polyHavenMaterials() {
    for (const {id, info, files} of await polyHavenAssets('textures')) {
        const gltfs = Object.entries(files.gltf ?? {}).sort(([a], [b]) => resolutionOrder(a) - resolutionOrder(b))
            .map(([res, v]) => ({format: 'gltf', load_as: 'phmatgltf', resolution: res, url: v.gltf.url, size: v.gltf.size + Object.values(v.gltf.include ?? {}).reduce((n, f) => n + f.size, 0)}))
        const main = gltfs.find(f => f.resolution === MATERIAL_DEFAULT_RES) ?? gltfs[0]
        if (!main) continue
        yield {...polyHavenRow(id, info), kind: 'material', url: main.url, size: main.size, files: [{default: true, ...main}, ...gltfs.filter(f => f !== main)],
            // the maps it has (Diffuse, nor_gl, Rough, arm, AO, Displacement, ...), each at every resolution on Poly Haven
            extra: {maps: Object.keys(files).filter(k => !['blend', 'gltf', 'mtlx'].includes(k)).sort(), dimensions: info.dimensions}}
    }
}

/**
 * ambientCG's assets of a type, with their downloads. A download link (`ambientcg.com/get?file=`) redirects without a CORS
 * header, so a page can't load it: the file URL it redirects to is stored. That URL has a code per asset, the same for all
 * of its files, so one redirect is read per asset.
 */
async function ambientcgAssets(type) {
    const found = []
    for (let offset = 0; ; offset += 250) {
        const page = await getJson(`https://ambientcg.com/api/v2/full_json?type=${type}&limit=250&offset=${offset}&sort=Alphabet&include=downloadData,tagData,displayData,imageData,previewData`)
        found.push(...page.foundAssets)
        if (!page.foundAssets.length || found.length >= page.numberOfResults || args.limit && found.length >= parseInt(args.limit)) break
    }
    return pool(limited(found), 4, async a => {
        const downloads = a.downloadFolders?.default?.downloadFiletypeCategories?.zip?.downloads ?? []
        if (!downloads.length) return {a, downloads}
        const response = await fetchRetry(downloads[0].downloadLink, {method: 'HEAD', redirect: 'manual', headers: API_HEADERS})
        const location = response.headers.get('location')
        const base = location ? location.slice(0, location.lastIndexOf('/') + 1) : undefined
        return {a, downloads: downloads.map(d => ({attribute: d.attribute, size: d.size, url: base ? base + d.fileName : d.downloadLink, page: d.downloadLink}))}
    })
}

const ambientcgRow = a => ({
    source: 'ambientcg', name: a.assetId, label: a.displayName ?? a.assetId, license: 'CC0-1.0',
    tags: [...new Set([a.displayCategory, ...a.tags ?? []].filter(Boolean).map(t => String(t).toLowerCase()))].filter(t => !/^\d+$/.test(t)),
    authors: ['ambientCG'], source_url: `https://ambientcg.com/view?id=${a.assetId}`, links: [], changes: null, linked: true, images: [],
    remoteImages: a.previewImage?.['1024-PNG'] ? [{label: 'preview', url: a.previewImage['1024-PNG']}] : [],
})
// the extension of AmbientCGLoadPlugin (@threepipe/plugins-extra-importers, #231), so viewer.load picks it for these zips
const AMBIENTCG_LOAD_AS = 'acgzip'

async function* ambientcgHdris() {
    for (const {a, downloads} of await ambientcgAssets('HDRI')) {
        const list = downloads.sort((x, y) => resolutionOrder(x.attribute) - resolutionOrder(y.attribute))
            .map(d => ({format: 'zip', load_as: AMBIENTCG_LOAD_AS, resolution: d.attribute.toLowerCase(), url: d.url, size: d.size}))
        const zip = list.find(f => f.resolution === HDRI_DEFAULT_RES) ?? list[0]
        if (!zip) continue
        // its preview EXRs too: single files (the downloads are zips). The default is the single EXR nearest 2k (any app's
        // setEnvironmentMap opens it), the zips stay files (catalog-tables singleFileDefault)
        const files = singleFileDefault([{default: true, ...zip}, ...list.filter(f => f !== zip), ...ambientcgPreviewFiles(a)], HDRI_DEFAULT_RES)
        const main = files[0]
        main.size ??= parseInt((await fetchRetry(main.url, {method: 'HEAD', headers: API_HEADERS})).headers.get('content-length')) || undefined
        // ambientCG doesn't normalise its HDRIs (some are 30x darker than others): their previews are exposed from their own brightness
        yield {...ambientcgRow(a), kind: 'environment', autoExposure: true, url: main.url, size: main.size, files,
            width: main.width ?? resolutionOrder(main.resolution) * 1024, height: main.height ?? resolutionOrder(main.resolution) * 512}
    }
}

async function* ambientcgMaterials() {
    for (const {a, downloads} of await ambientcgAssets('Material')) {
        // 1K-JPG, 2K-PNG, ...: the resolution and the image format of the maps
        const list = downloads.sort((x, y) => resolutionOrder(x.attribute) - resolutionOrder(y.attribute) || x.attribute.localeCompare(y.attribute))
            .map(d => ({format: 'zip', load_as: AMBIENTCG_LOAD_AS, resolution: d.attribute.split('-')[0].toLowerCase(), maps: d.attribute.split('-')[1]?.toLowerCase(), url: d.url, size: d.size}))
        const main = list.find(f => f.resolution === MATERIAL_DEFAULT_RES && f.maps === 'jpg') ?? list[0]
        if (!main) continue
        // its preview maps too: single files (the downloads are zips)
        yield {...ambientcgRow(a), kind: 'material', url: main.url, size: main.size, files: [{default: true, ...main}, ...list.filter(f => f !== main), ...ambientcgPreviewFiles(a)],
            extra: {maps: a.maps, dimensions: [a.dimensionX, a.dimensionY, a.dimensionZ].some(Boolean) ? {x: a.dimensionX, y: a.dimensionY, z: a.dimensionZ} : undefined}}
    }
}

/**
 * ambientCG's decals and atlases (photo textures with PBR maps, CC0) as textures (kind texture: the texture viewer). Linked
 * where they are, as its materials are: each map a single JPEG of ambientCG's asset-page viewer (its previewLinks, open
 * CORS), the colour map the default file, and every download zip (its resolutions and map formats). Its brushes and
 * terrains have only zips (no single file to open): not here yet.
 */
async function* ambientcgTextures() {
    for (const type of ['Decal', 'Atlas']) {
        for (const {a, downloads} of await ambientcgAssets(type)) {
            const listed = ambientcgPreviewFiles(a).find(f => f.format === 'maps')
            // the maps its viewer links that are there: some atlases list maps that answer 404
            const there = listed ? Object.fromEntries(await pool(Object.entries(listed.map_urls), 4, async([map, url]) =>
                [map, (await fetchRetry(url, {method: 'HEAD', headers: API_HEADERS})).ok ? url : undefined]).then(e => e.filter(([, url]) => url))) : {}
            if (!there.color) {
                failed.push({source: 'ambientcg', name: a.assetId, error: `${type}: no single-file colour map (only zips)`})
                continue
            }
            const set = {...listed, map_urls: there}
            // the colour map is the default file (one image, what the texture viewer opens); the set of every map is one
            // file of format maps (map_urls), as a material's single-file maps are
            const colour = set.map_urls.color
            const mapFiles = [{format: path.extname(new URL(colour).pathname).slice(1).toLowerCase() || 'jpg', url: colour, label: "colour map (ambientCG's single file)"}, set]
            // 2K-JPG, 2K-PNG, and for some decals 2K-JPG-ANIMATED (a frame sequence): a stable link picks a file by format,
            // variant, resolution and lod, so the PNG maps and the frames are variants (png, animated, png-animated) of the JPG zip
            const zips = downloads.sort((x, y) => resolutionOrder(x.attribute) - resolutionOrder(y.attribute) || x.attribute.localeCompare(y.attribute))
                .map(d => {
                    const [res, maps, extra] = d.attribute.split('-')
                    const variant = [maps?.toLowerCase() === 'png' ? 'png' : '', extra ? extra.toLowerCase() : ''].filter(Boolean).join('-')
                    return {format: 'zip', load_as: AMBIENTCG_LOAD_AS, resolution: res.toLowerCase(), maps: maps?.toLowerCase(), ...variant ? {variant} : {}, url: d.url, size: d.size}
                })
            const row = ambientcgRow(a)
            yield {...row, kind: 'texture', tags: [...row.tags, type.toLowerCase()], url: mapFiles[0].url, files: [{default: true, ...mapFiles[0]}, ...mapFiles.slice(1), ...zips],
                extra: {maps: a.maps, data_type: a.dataType, dimensions: [a.dimensionX, a.dimensionY, a.dimensionZ].some(Boolean) ? {x: a.dimensionX, y: a.dimensionY, z: a.dimensionZ} : undefined}}
        }
    }
}

/**
 * ambientCG's brushes and terrain heightmaps as textures: they have no single files, only zips, so the maps of the smallest
 * JPEG zip are copied to an a/ folder (CC0); the main map is the colour, else the heightmap (displacement), else the opacity.
 * Every zip is linked as a file, as its other textures' are.
 */
async function* ambientcgZipTextures() {
    for (const type of ['Brush', 'Terrain']) {
        for (const {a, downloads} of await ambientcgAssets(type)) {
            const zips = downloads.sort((x, y) => resolutionOrder(x.attribute) - resolutionOrder(y.attribute) || x.attribute.localeCompare(y.attribute))
            const pick = zips.find(d => /-JPG$/i.test(d.attribute)) ?? zips[0]
            if (!pick) continue
            const dir = path.join(args.src, 'ambientcg-zips', a.assetId)
            let maps
            try {
                const zip = await download(pick.url, path.join(dir, path.basename(new URL(pick.url).pathname)))
                const unpacked = path.join(dir, 'unzipped')
                if (!fs.existsSync(unpacked)) unpack(zip, unpacked)
                // <asset>_<res>_<Map>.jpg: the map's name is the last part
                maps = Object.fromEntries(fs.readdirSync(unpacked).filter(f => /\.(jpe?g|png|exr|tiff?)$/i.test(f))
                    .map(f => [path.parse(f).name.split('_').pop().toLowerCase(), path.join(unpacked, f)]))
                // a TIFF (some brushes' masked maps) as PNG: browsers open no TIFF
                for (const [k, f] of Object.entries(maps)) {
                    if (!/\.tiff?$/i.test(f)) continue
                    const png = f.replace(/\.tiff?$/i, '.png')
                    if (!fs.existsSync(png)) await sharp(f).png().toFile(png)
                    maps[k] = png
                }
            } catch (e) {
                failed.push({source: 'ambientcg', name: a.assetId, error: `${type}: ${String(e.message ?? e).slice(0, 100)}`})
                continue
            }
            const main = maps.color ?? maps.displacement ?? maps.opacity ?? Object.values(maps)[0]
            if (!main) { failed.push({source: 'ambientcg', name: a.assetId, error: `${type}: no image in its zip`}); continue }
            const rel = Object.fromEntries(Object.entries(maps).map(([k, f]) => [k, path.basename(f)]))
            const row = ambientcgRow(a)
            yield {...row, kind: 'texture', tags: [...row.tags, type.toLowerCase()], linked: false, remoteImages: undefined,
                file: main, extra: Object.values(rel).filter(f => f !== path.basename(main)), maps: rel, images: [{file: main, label: 'the texture'}], sourceThumb: true,
                changes: `the maps of ambientCG's ${pick.attribute} zip, copied as they are`,
                files: zips.map(d => {
                    const [res, fmt, extra] = d.attribute.split('-')
                    const variant = [fmt?.toLowerCase() === 'png' ? 'png' : '', extra ? extra.toLowerCase() : ''].filter(Boolean).join('-')
                    return {format: 'zip', load_as: AMBIENTCG_LOAD_AS, resolution: res.toLowerCase(), maps: fmt?.toLowerCase(), ...variant ? {variant} : {}, url: d.url, size: d.size}
                })}
        }
    }
}

/** A row for an environment or a material: everything is linked, and the render page makes its previews. */
function linkedRow(m, fields) {
    const {extra, remoteImages, files, width, height, ...rest} = fields
    const metadata = {...Object.fromEntries(Object.entries(extra ?? {}).filter(([, v]) => v !== undefined && v !== null))}
    return {...rest, kind: m.kind, metadata: JSON.stringify(metadata), screenshots: JSON.stringify(remoteImages ?? []), tags: JSON.stringify([...new Set(m.tags)].sort()),
        links: JSON.stringify(m.links ?? []), files: JSON.stringify(files), url: m.url, previews: `p/samples/${m.folder}/${m.name}`, linked: true,
        // the source's own preview until our render replaces it (render-catalog's setUrls)
        thumb_url: remoteImages?.[0]?.url ?? null,
        size: m.size ?? null, triangles: null, poly: null, width, height, over_limit: false}
}

/** A research scene's image is in Git LFS, so the shallow clone has only a pointer to it. */
function researchThumbnail(id) {
    const dir = path.join(args.src, `gltf-research-thumbnails-${RESEARCH_TAG}`)
    const file = path.join(dir, `${id}_thumbnail.png`)
    fs.mkdirSync(dir, {recursive: true})
    // the image is named after the scene's folder, or with its dashes as underscores (sss-dragon: sss_dragon_thumbnail.png)
    for (const name of [...new Set([id, id.replace(/-/g, '_')])]) {
        if (fs.existsSync(file)) break
        try {
            saveUrl(`https://media.githubusercontent.com/media/ErfanMo77/gltf-research-scenes/${RESEARCH_TAG}/scenes/${id}/${name}_thumbnail.png`, file)
        } catch { /* the other name */ }
    }
    if (!fs.existsSync(file)) return []
    return [{file, label: 'thumbnail'}]
}

/** The extensions a GLB requires (its JSON chunk's extensionsRequired) */
function requiredExtensions(file) {
    const b = fs.readFileSync(file)
    return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8')).extensionsRequired ?? []
}
/** Extensions of the research scenes that three.js's GLTFLoader doesn't load (it warns and skips them) */
const THREE_UNSUPPORTED = ['KHR_materials_scatter']
/** Research scenes that show but with a known problem (the row's status wip, the reason in metadata.wip) */
const RESEARCH_WIP = {}

function* research() {
    // the caches are per release: a --src made for another tag is never read as this one's
    const dir = path.join(args.src, `gltf-research-scenes-${RESEARCH_TAG}`)
    fetchRepo('https://github.com/ErfanMo77/gltf-research-scenes', dir, RESEARCH_TAG)
    const zipDir = path.join(args.src, `gltf-research-scenes-glb-${RESEARCH_TAG}`)
    if (!fs.existsSync(zipDir)) {
        const zip = `${zipDir}.zip`
        saveUrl(`https://github.com/ErfanMo77/gltf-research-scenes/releases/download/${RESEARCH_TAG}/gltf_research_scenes_glb.zip`, zip)
        unpack(zip, zipDir)
        fs.rmSync(zip)
    }
    const scenes = path.join(zipDir, 'gltf_research_scenes/scenes')
    // the licenses in the table of the README: a conversion.yaml may only say "see source license file"
    const licenses = Object.fromEntries([...fs.readFileSync(path.join(dir, 'README.md'), 'utf8').matchAll(/^\| \[`([^`]+)`\][^|]*\|[^|]*\| ([^|]+?) \|/gm)].map(m => [m[1], m[2]]))
    for (const id of fs.readdirSync(scenes).sort()) {
        const gltf = path.join(scenes, id, 'gltf')
        if (!fs.existsSync(gltf)) continue // `common`: shared environment maps
        // the extended file has the material extensions threepipe supports; a scene without them has one file. An extended
        // file that requires an extension three.js doesn't load (a draft: KHR_materials_scatter) loses the look it depends
        // on (head's skin is black without it): the core file then (the extended one is on the scene's source page)
        const glbs = fs.readdirSync(gltf).filter(f => f.endsWith('.glb'))
        const extended = glbs.find(f => f.endsWith('_extended.glb'))
        const core = glbs.find(f => f.endsWith('_core.glb'))
        const unloadable = extended && requiredExtensions(path.join(gltf, extended)).some(e => THREE_UNSUPPORTED.includes(e))
        const chosen = (unloadable ? core : extended) ?? glbs.find(f => !f.endsWith('_core.glb')) ?? glbs[0]
        if (!chosen) continue
        const file = path.join(gltf, chosen)
        const yaml = fs.readFileSync(path.join(dir, 'scenes', id, 'gltf/conversion.yaml'), 'utf8')
        const {links, authors} = parseSceneReadme(fs.readFileSync(path.join(dir, 'scenes', id, 'README.md'), 'utf8'))
        // a licence the README writes as a note ("CC0-1.0; environment map CC-BY-3.0"): its SPDX expression, the note kept.
        // A cell in words ("Beeple project terms", "[Stanford 3D Scanning Repository terms](…)"): the scene's own
        // source/LICENSE.txt, its SPDX-License-Identifier or a LicenseRef of the scene, with the file's words as the note
        let {license, note} = spdxOf(licenses[id] ?? /^\s*license:\s*"([^"]+)"/m.exec(yaml)?.[1])
        const licenseFile = path.join(dir, 'scenes', id, 'source/LICENSE.txt')
        if (!license && fs.existsSync(licenseFile)) {
            const text = fs.readFileSync(licenseFile, 'utf8')
            license = /^SPDX-License-Identifier:\s*(\S+)/m.exec(text)?.[1] ?? `LicenseRef-${id}-terms`
            note = text.replace(/^SPDX-License-Identifier:.*\n+/m, '').replace(/\s+/g, ' ').trim().slice(0, 1500)
        }
        // the scene's own environment (conversion.yaml light_mappings: an equirectangular HDR next to the glTF, in glTF's
        // orientation, which is three.js's; and its intensity scale): copied next to the model, metadata.environment
        const envBlock = /^\s+environment_map:\s*\n((?:\s{6,}.*\n)+)/m.exec(yaml)?.[1] ?? ''
        const envName = /^\s+uri:\s*"([^"]+\.(?:hdr|exr))"/m.exec(envBlock)?.[1]
        const envFile = envName && path.join(gltf, envName)
        const environment = envFile && fs.existsSync(envFile) ? {file: envName, intensity: parseFloat(/^\s+intensity_scale:\s*([0-9.]+)/m.exec(envBlock)?.[1] ?? '1'), background: true} : undefined
        yield {
            ...environment ? {environmentFile: envFile, extra: {environment}} : {},
            source: 'gltf-research-scenes', name: id, label: /^# (.+)$/m.exec(fs.readFileSync(path.join(dir, 'scenes', id, 'README.md'), 'utf8'))?.[1] ?? id,
            tags: ['research'], license: license ?? null, license_note: note, authors,
            source_url: `https://github.com/ErfanMo77/gltf-research-scenes/tree/${RESEARCH_TAG}/scenes/${id}`, links, file, changes: null,
            images: researchThumbnail(id),
            ...RESEARCH_WIP[id] ? {markers: {wip: RESEARCH_WIP[id]}} : {},
        }
    }
}

/** Lets a file with an extension the library doesn't know be read, to measure it. The file is copied as it is, never written from this. */
class KnownOnlyByName extends Extension {
    read() { return this }
    write() { return this }
}
class KHRNodeVisibility extends KnownOnlyByName {
    extensionName = 'KHR_node_visibility'
    static EXTENSION_NAME = 'KHR_node_visibility'
}
// a draft (volumetric subsurface scattering; gltf-research-scenes' head and sss-dragon require it): three.js loads the
// file without it, with a warning
class KHRMaterialsScatter extends KnownOnlyByName {
    extensionName = 'KHR_materials_scatter'
    static EXTENSION_NAME = 'KHR_materials_scatter'
}
const UNKNOWN_EXTENSIONS = [KHRNodeVisibility, KHRMaterialsScatter]

/** Under the upload limit: lossless first, then WebP textures, then meshopt geometry (it needs the decoder plugin to load). */
async function shrink(doc) {
    const steps = []
    await doc.transform(dedup(), prune())
    const size = async() => (await io.writeBinary(doc)).byteLength
    if (await size() > MAX_BYTES) {
        await doc.transform(textureCompress({encoder: sharp, targetFormat: 'webp', quality: 85}))
        steps.push('textures to WebP (quality 85)')
    }
    if (await size() > MAX_BYTES) {
        await doc.transform(meshopt({encoder: MeshoptEncoder, level: 'medium'}))
        steps.push('geometry with meshopt')
    }
    return steps
}

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready])
const io = new NodeIO(fetch).setAllowNetwork(true).registerExtensions([...ALL_EXTENSIONS, ...UNKNOWN_EXTENSIONS])
    .registerDependencies({'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder, 'draco3d.decoder': await draco3d.createDecoderModule()})
fs.mkdirSync(args.out, {recursive: true})
const rows = [], failed = []
/** Names that failed in earlier batches of a group (--skip-failed), as `catalogNames` gives them: lower case */
const failedFile = group => path.join(args.src, `failed-${group}.json`)
const earlierFailed = group => new Set(args['skip-failed'] && fs.existsSync(failedFile(group)) ? JSON.parse(fs.readFileSync(failedFile(group), 'utf8')).map(n => String(n).toLowerCase()) : [])
const thumbs = new Map(), links = new Set(), names = new Map(), paths = new Map()
const groups = {khronos, 'gltf-research-scenes': research, bucket, 'poly-haven': polyHaven, 'poly-haven-models': polyHavenModels, kenney, quaternius, smithsonian, landmarks, simready, scenario, lists,
    'poly-haven-hdris': polyHavenHdris, 'poly-haven-materials': polyHavenMaterials, 'ambientcg-hdris': ambientcgHdris, 'ambientcg-materials': ambientcgMaterials, 'ambientcg-textures': ambientcgTextures, 'ambientcg-zip-textures': ambientcgZipTextures, 'pixar-128': pixar128, 'solar-system-scope': solarSystemScope, 'physically-based': physicallyBased, 'nasa-blue-marble': nasaBlueMarble, cgbookcase, texturecan, sharetextures, 'texture-ninja': textureNinja}
/**
 * Where a group's copies go: `a`, an a/ folder of threepipe cloud per asset (the rule for copies of others' files); the
 * groups made before 2026-12-14 keep the samples bucket, so a rebuild gives the URLs their rows have (old models). The
 * research scenes were imported again from v1.3.0 (2026-12-14): their new files go to a/ folders.
 */
const HOSTING = {khronos: 'samples', 'gltf-research-scenes': 'a', 'poly-haven': 'samples', 'poly-haven-models': 'a', kenney: 'a', quaternius: 'a', smithsonian: 'a', landmarks: 'a', simready: 'a', scenario: 'a', 'pixar-128': 'a', 'ambientcg-zip-textures': 'a', 'solar-system-scope': 'a', 'physically-based': 'a', 'nasa-blue-marble': 'a', cgbookcase: 'a', texturecan: 'a', sharetextures: 'a', 'texture-ninja': 'a', lists: 'a'}
for (const [group, list] of Object.entries(groups)) {
    if (args.group && args.group !== group) continue
    for await (const {file, ...m} of list()) {
        m.hosting = HOSTING[group]
        if (onlyNames && !onlyNames.has(m.name) && !onlyNames.has(slugOf(m.name))) continue
        m.label ??= m.name
        m.name = slugOf(m.name)
        m.folder ??= m.source // the folder of its files in the buckets
        const unique = `${m.source}/${m.name.toLowerCase()}`
        if (names.has(unique)) throw new Error(`${m.source}/${m.name}: this name is already used by ${names.get(unique)}`)
        names.set(unique, m.label)
        // links to other assets the source of the row gives: [[relation, key]]
        for (const [relation, to] of m.relations ?? []) links.add(`${m.source}/${m.name}|${relation}|${to}`)
        const {images = [], linked, read, pack, extra, sourceZip, tileset, link, markers, sourceThumb, several: withFiles, environmentFile, frames, lods = [], others = [], ...fields} = m
        delete fields.fromManifest // read below from m
        delete fields.uses
        delete fields.files // a row's files go into metadata, with its default file first
        delete fields.license_note // in metadata, for a file of a list
        delete fields.folder // where its files are in the buckets, in their URLs
        delete fields.hosting
        delete fields.relations
        try {
            if (m.fromManifest) {
                rows.push(manifestRow(m, fields))
                continue
            }
            // an environment or material of a source's API: linked where it is (its url and files). One from a list has a
            // file fetched here: it is hosted like any other file of a list (below), with its kind
            if ((m.kind === 'environment' || m.kind === 'material' || m.kind === 'texture') && file === undefined) {
                rows.push(linkedRow(m, {...fields, files: m.files, extra}))
                continue
            }
            // a linked zip is classified by the file in it (read), and published at its own url (file). A file (kind file) is
            // never read, whatever its format: a GLB there is a download
            if (m.kind === 'file' || !/\.(glb|gltf)$/i.test(read ?? file)) {
                const row = addOther({...m, file, extra: extra ?? [], sourceZip, tileset, link, markers, frames}, fields)
                if (sourceThumb && images[0]) row.thumb_url = await sourceThumbnail(images[0].file, row.previews)
                // an image's size in pixels (a sequence's: its first frame's), in metadata and on its default file
                if (m.kind === 'image') {
                    const {width, height, pageHeight} = await sharp(file, {animated: false}).metadata()
                    Object.assign(row, {width, height: pageHeight ?? height})
                    const files = JSON.parse(row.files)
                    Object.assign(files[0], {width, height: pageHeight ?? height})
                    row.files = JSON.stringify(files)
                }
                rows.push(row)
                continue
            }
            const doc = await io.read(read ?? file)
            // a file saved from the viewer has its settings and camera, and maybe the credit of where it came from (Sketchfab)
            const raw = linked ? await rawJson(read ?? file) : undefined
            const firstScene = raw?.scenes?.[0]
            const saved = firstScene?.extensions?.WEBGI_viewer?.scene?.defaultCamera
            const credit = raw?.nodes?.[firstScene?.nodes?.[0]]?.extras?.gltfAsset?.extras
            if (credit?.license) fields.license = m.license = credit.license.split(' ')[0]
            if (credit?.author) fields.authors = m.authors = [credit.author]
            if (credit?.source) fields.source_url = m.source_url = credit.source
            const root = doc.getRoot()
            // a GLB directly under its folder; the files of a glTF stay together, as in the source. A copy hosted in an a/
            // folder of its own (m.hosting 'a') is made in a staging folder first: its id comes from its files
            // a glTF, or a GLB whose images are files next to it (withFiles: Kenney's kit colour map)
            const several = !linked && !pack && (file.endsWith('.gltf') || !!withFiles)
            const aHosted = !linked && m.hosting === 'a'
            const modelPath = linked ? file.slice(SAMPLES.length + 1) : aHosted ? (several ? path.basename(file) : `${slugOf(path.parse(file).name)}.glb`) : several ?
                `${m.folder}/${m.name}/${path.basename(path.dirname(file))}/${path.basename(file)}` : `${m.folder}/${slugOf(path.parse(file).name)}.glb`
            if (!aHosted) {
                const usedPath = modelPath.toLowerCase() // a case-only difference is one file on a Mac disk
                if (paths.has(usedPath)) throw new Error(`${modelPath}: this path is already used by ${paths.get(usedPath)}`)
                paths.set(usedPath, m.name)
            }
            // the previews: p/samples/<source>/<name>/ for an a/ copy; the model's path in the samples bucket for the others
            // (the URLs they have); a linked file elsewhere, p/samples/<source>/<name>/ too
            const previews = aHosted || linked && !file.startsWith(SAMPLES + '/') ? `p/samples/${m.source}/${m.name}` :
                `p/samples/${modelPath.replace(/(\.glb)?\.[^./]+$/, '').split('/').map(slugOf).join('/')}`
            const staging = path.join(args.out, '.staging', m.source, m.name)
            const dest = aHosted ? path.join(staging, modelPath) : path.join(args.out, 'samples', modelPath)
            if (several) fs.cpSync(path.dirname(file), path.dirname(dest), {recursive: true})
            else if (pack) { // one GLB with WebP textures, from a glTF of several files
                fs.mkdirSync(path.dirname(dest), {recursive: true})
                await doc.transform(dedup(), prune(), textureCompress({encoder: sharp, targetFormat: 'webp', quality: 85}))
                fs.writeFileSync(dest, await io.writeBinary(doc))
            } else if (!linked) {
                fs.mkdirSync(path.dirname(dest), {recursive: true})
                fs.copyFileSync(file, dest)
            }
            // a model's own environment map (a research scene's HDR, metadata.environment.file): in its folder, next to it
            if (environmentFile && aHosted) fs.copyFileSync(environmentFile, path.join(path.dirname(dest), path.basename(environmentFile)))
            // other levels of detail of a model (lods: [{file, lod, label?}]), files of its folder; the default file is lod 0
            // and the model in other formats (others: [{file, label?}]: its .blend), which nothing here reads
            if ((lods.length || others.length) && !aHosted) throw new Error('lods, others: only for a copy in an a/ folder')
            for (const l of [...lods, ...others]) fs.copyFileSync(l.file, path.join(path.dirname(dest), path.basename(l.file)))
            if (!linked && !several && fs.statSync(dest).size > MAX_BYTES) {
                const was = fs.statSync(dest).size
                const steps = await shrink(doc)
                fs.writeFileSync(dest, await io.writeBinary(doc))
                m.changes = fields.changes = `compressed to fit the upload limit, ${(was / 1e6).toFixed(0)} to ${(fs.statSync(dest).size / 1e6).toFixed(0)} MB: ${steps.join(', ')}`
            }
            let url = linked ? file : `${SAMPLES}/${modelPath.split('/').map(encodeURIComponent).join('/')}`
            if (aHosted) {
                const staged = fs.readdirSync(staging, {recursive: true, withFileTypes: true}).filter(f => f.isFile())
                    .map(f => ({path: path.relative(staging, path.join(f.parentPath, f.name)).split(path.sep).join('/'), from: path.join(f.parentPath, f.name)}))
                url = stageFolder(args.out, staged).url(modelPath)
                fs.rmSync(staging, {recursive: true, force: true})
            }
            // a glTF is several files: all of them; a linked one is measured as the same model in one file
            const localFile = aHosted ? path.join(args.out, 'a', new URL(url).pathname.split('/')[2], modelPath) : dest
            const sizes = several ? fs.readdirSync(path.dirname(localFile), {recursive: true, withFileTypes: true}).filter(f => f.isFile()).map(f => fs.statSync(path.join(f.parentPath, f.name)).size) : []
            const size = several ? sizes.reduce((n, v) => n + v, 0) :
                !linked ? fs.statSync(localFile).size : file.endsWith('.gltf') ? (await io.writeBinary(doc)).byteLength :
                    parseInt((await fetch(file, {method: 'HEAD'})).headers.get('content-length'))
            // the upload limit is per file, and a linked model isn't uploaded
            const overLimit = !linked && (several ? Math.max(...sizes) : size) > MAX_BYTES
            const screenshots = images.map(({file: image, label}) => {
                const name = slugOf(path.basename(image))
                fs.mkdirSync(path.join(args.out, previews), {recursive: true})
                fs.copyFileSync(image, path.join(args.out, previews, name))
                return {label, url: `${FILES}/${previews}/${name}`, size: fs.statSync(image).size}
            })
            const triangles = sceneTriangles(root)
            // every file of the asset, the default one first; other versions, levels of detail and formats add entries
            const files = [{default: true, format: file.endsWith('.gltf') && !pack ? 'gltf' : 'glb', ...lods.length ? {lod: 0} : {}, url, size, triangles}, ...m.files ?? []]
            for (const l of lods) files.push({format: path.extname(l.file).slice(1), lod: l.lod, ...l.label ? {label: l.label} : {}, url: new URL(encodeURIComponent(path.basename(l.file)), url).href,
                size: fs.statSync(l.file).size, triangles: sceneTriangles((await io.read(l.file)).getRoot())})
            for (const o of others) files.push({format: path.extname(o.file).slice(1).toLowerCase(), ...o.label ? {label: o.label} : {}, url: new URL(encodeURIComponent(path.basename(o.file)), url).href, size: fs.statSync(o.file).size})
            const status = {...markers, ...BROKEN[modelPath] ? {broken: BROKEN[modelPath]} : {}}
            // its first image, or an image that is only that and no screenshot (sourceThumb: its path)
            const thumb = typeof sourceThumb === 'string' ? sourceThumb : sourceThumb && images[0]?.file
            if (thumb) fields.thumb_url = await sourceThumbnail(thumb, previews)
            const tags = [...new Set([...tagsOf(m.tags, root), ...fileTags(files)])].sort()
            const parts = m.parts === false ? [] : await partsOf(root, m, thumbs, args.out)
            rows.push({...fields, parts, metadata: JSON.stringify({views: viewsOf(root, m.name, saved), ...animationsOf(root), ...status, ...m.license_note ? {license_note: m.license_note} : {},
                // the source's own facts of a model (an object: Poly Haven's dimensions); a list's `extra` is its files' paths
                ...extra && !Array.isArray(extra) ? extra : {}}), screenshots: JSON.stringify(screenshots), tags: JSON.stringify(tags), links: JSON.stringify(m.links), files: JSON.stringify(files), kind: m.kind ?? 'model', url, previews, linked, size, triangles,
                vertices: root.listMeshes().reduce((n, mesh) => n + mesh.listPrimitives().reduce((v, p) => v + (p.getAttribute('POSITION')?.getCount() ?? 0), 0), 0), meshes: root.listMeshes().length, materials: root.listMaterials().length,
                textures: root.listTextures().length, animations: root.listAnimations().length,
                extensions: JSON.stringify(root.listExtensionsUsed().map(e => e.extensionName)), poly: polyClass(triangles), over_limit: overLimit})
        } catch (e) {
            failed.push({source: m.source, name: m.name, error: String(e.message ?? e).slice(0, 160)})
        }
    }
}
const linkRows = [...links].map(l => {
    const [from_asset, relation, to_asset] = l.split('|')
    return {from_asset, relation, to_asset}
})
// what isn't a column goes into `metadata`; `animations` there is the list of clips, so its count stays out
const IN_METADATA = ['links', 'changes', 'screenshots', 'files', 'vertices', 'meshes', 'materials', 'textures', 'extensions', 'width', 'height']
const JSON_VALUES = new Set(['links', 'screenshots', 'files', 'extensions'])
const written = rows.map(({animations: _count, ...row}) => {
    const metadata = JSON.parse(row.metadata ?? '{}')
    for (const key of IN_METADATA) {
        const value = JSON_VALUES.has(key) && row[key] ? JSON.parse(row[key]) : row[key]
        delete row[key]
        if (value !== undefined && value !== null && value !== '' && !(Array.isArray(value) && !value.length)) metadata[key] = value
    }
    // authors as {name, role, kind, url?, credit?} (authors.mjs); an ai author tags the row ai-generated or ai-assisted
    const authors = toAuthors(row.authors)
    // (a source that says its models are AI-generated has the tag already: a studio credited for them doesn't make them ai-assisted)
    const own = JSON.parse(row.tags)
    const tags = authors.length && !own.includes('ai-generated') ? JSON.stringify([...new Set([...own, ...aiTags(authors)])].sort()) : row.tags
    // json columns take JSON text (teenybase 0.1.1 refuses arrays and objects as values)
    return {...row, tags, authors: authors.length ? JSON.stringify(authors) : null, metadata: JSON.stringify(metadata)}
})
fs.writeFileSync(path.join(args.out, 'catalog.json'), JSON.stringify({rows: written, links: linkRows, failed}, null, 2))
// --skip-failed: this batch's failures join the group's list, for the next batch to leave out
if (args['skip-failed'] && args.group && failed.length) {
    const known = fs.existsSync(failedFile(args.group)) ? JSON.parse(fs.readFileSync(failedFile(args.group), 'utf8')) : []
    fs.mkdirSync(args.src, {recursive: true})
    fs.writeFileSync(failedFile(args.group), JSON.stringify([...new Set([...known, ...failed.map(f => f.name)])], null, 1))
}

const tagCounts = {}
for (const r of rows) for (const t of JSON.parse(r.tags)) tagCounts[t] = (tagCounts[t] ?? 0) + 1
console.log('tags', Object.entries(tagCounts).sort((a, b) => b[1] - a[1]).join('  '))
const count = key => Object.entries(rows.reduce((a, r) => (a[r[key]] = (a[r[key]] ?? 0) + 1, a), {})).sort((a, b) => b[1] - a[1])
console.log(`assets ${rows.length}, links ${linkRows.length}, ${(rows.reduce((n, r) => n + r.size, 0) / 1e6).toFixed(0)} MB, failed ${failed.length}`)
const shots = rows.flatMap(r => JSON.parse(r.screenshots ?? '[]'))
console.log(`screenshots ${shots.length}, ${(shots.reduce((n, x) => n + x.size, 0) / 1e6).toFixed(0)} MB, models without any: ${rows.filter(r => r.kind === 'model' && !JSON.parse(r.screenshots).length).map(r => r.name).join(' ') || 'none'}`)
console.log('kinds', count('kind').join('  '))
console.log('sources', count('source').join('  '))
console.log(`parts: ${rows.reduce((n, r) => n + (r.parts?.length ?? 0), 0)} textures in ${rows.filter(r => r.parts?.length).length} models`)
console.log('poly', count('poly').join('  '))
console.log('licenses', count('license').join('  '))
console.log('no license:', rows.filter(r => !r.license).map(r => r.name).join(' ') || 'none')
console.log('over the upload limit:', rows.filter(r => r.over_limit).map(r => `${r.name} ${(r.size / 1e6).toFixed(0)} MB`).join(', ') || 'none')
console.log('failed:', failed.map(f => `${f.name}: ${f.error}`).join('\n  ') || 'none')
