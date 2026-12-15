// Builds the Microsoft Rocketbox assets of the catalog: every avatar (115) and animal (25) as glTF with levels of detail,
// and every animation clip (471), with their catalog rows. It only reads the sources and writes locally; nothing is uploaded.
//
//   npm run assets -- rocketbox [--src tmp/rocketbox/src/upstream] [--work tmp/rocketbox/work] [--out tmp/rocketbox/rows]
//                               [--kinds avatar,animal,clip] [--only Female_Adult_01,f_walk_neutral_01] [--jobs 3] [--force]
//
// --src is a checkout of https://github.com/microsoft/Microsoft-Rocketbox at its last commit (UPSTREAM.commit; the
// repository is archived), with the files this needs (13 GB: the Export FBX files, textures and previews of the avatars,
// the animals, the animations), without the 3ds Max sources:
//   git clone --filter=blob:none --no-checkout --sparse https://github.com/microsoft/Microsoft-Rocketbox.git <src>
//   git -C <src> sparse-checkout set --no-cone '/Assets/Avatars/*/*/Export/*.fbx' '/Assets/Avatars/*/*/Textures/' \
//     '/Assets/Avatars/*/*/*.png' '/Assets/Animals/' '/Assets/Animations/' '/README.md' '/LICENSE*'
//   git -C <src> checkout 0943055db6ec570bcef9f2c8b41c9e5467c808f9
// Blender 4.2 or later (tested with 5.3.1) runs the conversions: $BLENDER or --blender, else `blender` on the PATH.
//
// Steps (each is skipped when its output is newer than its inputs and the scripts; --force redoes them):
// 1. Blender (convert-model.py, convert-clip.py; --jobs at a time): each FBX to a raw GLB in <work>/raw/ and <work>/clips/.
// 2. The files of each asset in <work>/files/<name>/ (lib.mjs):
//    - avatars and animals: <Name>-lod0.glb (1024 px textures, the default), -lod1.glb and -lod2.glb (simplified, smaller
//      textures), -lod0-2k.glb (2048 px textures) and an avatar's -facial.glb (lod0 with all 175 face shapes; the others
//      keep ARKit and the visemes). WebP textures, meshopt geometry: they need the meshopt decoder (threepipe's
//      GLTFMeshOptDecodePlugin);
//    - clips: <clip>.glb, the reference avatar's skeleton (no mesh) and the clip, a rotation track per bone and the
//      pelvis' translation, meshopt-compressed.
//    Every file is checked with the glTF validator (no errors) and the levels of detail must have one skin (the same
//    joints and inverse bind matrices).
// 3. The rows (<out>/catalog.json, the shape build-catalog.mjs writes: render-catalog.mjs and insert-catalog.mjs read
//    it), each asset's files as an a/ folder of threepipe cloud in <out>/a/<id>/ (the id is the hash of the folder's
//    manifest, so the URLs are known before the upload: https://files.threepipe.org/a/<id>/<file>), the thumbnails of the
//    textures and the source's previews in <out>/p/samples/microsoft-rocketbox/. <work>/report.json has the numbers.
//
// Kinds: avatars and animals are `model`; clips are `animation`, played on their rig's reference avatar
// (REFERENCE_AVATARS). Then: render the previews (npm run assets -- render --out <out> ...), upload (npm run assets -- upload),
// write the rows (npm run assets -- insert).
import {spawn, execFileSync} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {parseArgs} from 'node:util'
import {partsOf, polyClass, tagsOf, fileTags} from '../gltf-info.mjs'
import {facet, sizeFacet} from '../facets.mjs'
import {buildClip, buildModel, io, setContext} from './files.mjs'
import {animalsOf, AUTHORS, avatarsOf, clipsOf, DEFAULT_MORPHS, folderId, labelOf, LICENSE, REFERENCE_AVATARS, resolutionOf, sha256, SOURCE, sourceUrl, UPSTREAM} from './lib.mjs'

const {values: args} = parseArgs({options: {
    src: {type: 'string', default: 'tmp/rocketbox/src/upstream'},
    work: {type: 'string', default: 'tmp/rocketbox/work'},
    out: {type: 'string', default: 'tmp/rocketbox/rows'},
    kinds: {type: 'string', default: 'avatar,animal,clip'},
    only: {type: 'string'},
    jobs: {type: 'string', default: '3'},
    force: {type: 'boolean', default: false},
    blender: {type: 'string'},
}})
const FILES = 'https://files.threepipe.org'
const HERE = import.meta.dirname
const SCRIPTS = {model: path.join(HERE, 'convert-model.py'), clip: path.join(HERE, 'convert-clip.py')}
const BLENDER = args.blender ?? process.env.BLENDER ?? 'blender'
const RAW = path.join(args.work, 'raw'), CLIPS = path.join(args.work, 'clips'), BUILT = path.join(args.work, 'files')
const PREVIEWS = `p/samples/${SOURCE}` // the previews of a row: <PREVIEWS>/<name>/, the texture thumbnails <PREVIEWS>/textures/

/* ---------- the sources ---------- */

const git = (...a) => execFileSync('git', ['-c', `safe.directory=${path.resolve(args.src)}`, '-C', args.src, ...a], {encoding: 'utf8', maxBuffer: 1 << 26}).trim()
if (git('rev-parse', 'HEAD') !== UPSTREAM.commit) throw new Error(`${args.src} is not at ${UPSTREAM.repository}@${UPSTREAM.commit}`)
const paths = git('ls-tree', '-r', '--name-only', 'HEAD').split('\n')
const kinds = args.kinds.split(',')
const only = args.only?.split(',')
const all = [...avatarsOf(paths), ...animalsOf(paths), ...clipsOf(paths)]
const chosen = all.filter(i => kinds.includes(i.kind) && (!only || only.includes(i.name)))
// the reference avatars are built with any clip (its row points at its avatar) and any avatar (which clips it plays is
// measured against them); their files are cached, so this costs a run little
const references = new Set(chosen.some(i => i.kind === 'clip' || i.kind === 'avatar') ? Object.values(REFERENCE_AVATARS) : [])
const items = all.filter(i => chosen.includes(i) || i.kind === 'avatar' && references.has(i.name))
const upstream = rel => path.join(args.src, rel)
setContext({built: BUILT, upstream, force: args.force})
console.log(`${items.length} assets: ${['avatar', 'animal', 'clip'].map(k => `${items.filter(i => i.kind === k).length} ${k}s`).join(', ')}`)

/* ---------- step 1: Blender ---------- */

const mtime = f => fs.existsSync(f) ? fs.statSync(f).mtimeMs : -1
const fresh = (outputs, inputs) => !args.force && outputs.every(f => mtime(f) > Math.max(...inputs.map(mtime)))

function runBlender(script, argv, log) {
    return new Promise((resolve, reject) => {
        // without --python-exit-code a Python error still exits with 0
        const child = spawn(BLENDER, ['-b', '--factory-startup', '--python-exit-code', '1', '-P', script, '--', ...argv], {stdio: ['ignore', 'pipe', 'pipe']})
        const chunks = []
        child.stdout.on('data', c => chunks.push(c))
        child.stderr.on('data', c => chunks.push(c))
        child.on('error', reject)
        child.on('close', code => {
            const text = Buffer.concat(chunks).toString('utf8')
            fs.writeFileSync(log, text)
            if (code === 0) resolve(text)
            else reject(new Error(`Blender exited with ${code}: ${text.split('\n').filter(l => l.trim() && !l.includes('User property')).slice(-6).join(' | ')}`))
        })
    })
}

/** The raw GLB of an avatar, an animal or a clip, and Blender's report about it */
async function convert(item) {
    const isClip = item.kind === 'clip'
    const dir = isClip ? CLIPS : RAW
    const glb = path.join(dir, `${item.name}.glb`), json = path.join(dir, `${item.name}.json`)
    const script = isClip ? SCRIPTS.clip : SCRIPTS.model
    const rig = isClip ? upstream(`${avatarsOf(paths).find(a => a.name === REFERENCE_AVATARS[item.rig]).path}/Export/${REFERENCE_AVATARS[item.rig]}.fbx`) : null
    const inputs = [script, isClip ? upstream(item.path) : upstream(`${item.path}/Export/${item.name}.fbx`), ...rig ? [rig] : []]
    if (!fresh([glb, json], inputs)) {
        fs.mkdirSync(dir, {recursive: true})
        for (const f of [glb, json]) fs.rmSync(f, {force: true}) // a stale file never passes for a new one
        const argv = isClip ?
            ['--input', upstream(item.path), '--rig', rig, '--name', item.name, '--output', glb, '--report', json] :
            ['--input', upstream(`${item.path}/Export`), '--name', item.name, '--kind', item.kind, '--output', glb, '--report', json]
        await runBlender(script, argv, path.join(dir, `${item.name}.log`))
    }
    return {glb, report: JSON.parse(fs.readFileSync(json, 'utf8'))}
}

/* ---------- running it ---------- */

async function pool(list, n, fn) {
    let next = 0
    await Promise.all(Array.from({length: Math.min(n, list.length)}, async() => {
        while (next < list.length) {
            const i = next++
            await fn(list[i], i)
        }
    }))
}

const built = new Map(), failed = []
let done = 0
const start = Date.now()
// the reference avatars first: the clips' previews need them
const order = [...items].sort((a, b) => (a.kind === 'clip') - (b.kind === 'clip'))
await pool(order, Math.max(1, parseInt(args.jobs)), async item => {
    const t0 = Date.now()
    let stage = 'blender'
    try {
        const raw = await convert(item)
        if (item.kind !== 'clip' && raw.report.missingColor?.length) throw new Error(`no colour texture for ${raw.report.missingColor.join(', ')}`)
        stage = 'files'
        const files = item.kind === 'clip' ? await buildClip(item, raw) : await buildModel(item, raw)
        built.set(item.name, {item, report: raw.report, files})
        console.log(`[${++done}/${items.length}] ${item.name}: ${((Date.now() - t0) / 1000).toFixed(1)} s, ${files.map(f => `${f.file} ${(f.size / 1e6).toFixed(2)} MB${f.triangles ? ` ${f.triangles} tris` : ''}`).join(', ')}`)
    } catch (e) {
        failed.push({name: item.name, stage, error: String(e.message ?? e)})
        console.log(`[${++done}/${items.length}] ${item.name} FAILED at ${stage}: ${String(e.message ?? e).slice(0, 300)}`)
    }
})
console.log(`built ${built.size}, failed ${failed.length} in ${((Date.now() - start) / 1000).toFixed(0)} s`)

/* ---------- step 3: the rows ---------- */

/** The a/ folder of an asset's files: its id from their manifest, the files copied to <out>/a/<id>/ → {id, urls by file} */
function aFolder(dir, names) {
    const files = names.map(name => {
        const bytes = fs.readFileSync(path.join(dir, name))
        return {path: name, sha256: sha256(bytes), size: bytes.length}
    })
    const id = folderId(files)
    const dest = path.join(args.out, 'a', id)
    fs.mkdirSync(dest, {recursive: true})
    for (const f of files) fs.copyFileSync(path.join(dir, f.path), path.join(dest, f.path))
    return {id, url: name => `${FILES}/a/${id}/${encodeURIComponent(name)}`}
}

/** The source's preview image of an avatar or an animal, as a screenshot of the row */
function screenshotsOf(item) {
    if (!item.preview) return []
    const name = path.basename(item.preview)
    const dir = path.join(args.out, PREVIEWS, item.name)
    fs.mkdirSync(dir, {recursive: true})
    fs.copyFileSync(upstream(item.preview), path.join(dir, name))
    return [{label: 'Rocketbox preview', url: `${FILES}/${PREVIEWS}/${item.name}/${name}`, size: fs.statSync(path.join(dir, name)).size}]
}

const fileLabel = f => f.morphs === 'all' ? `All 175 face shapes (ARKit, visemes, FACS, SRanipal, Headbox), ${f.texture} px textures` :
    f.lod === 0 && f.texture > 1024 ? `${f.texture} px textures` :
        `LOD ${f.lod}${f.ratio ? `, ${Math.round(f.triangles)} triangles` : ''}, ${f.texture} px textures`

/** The facet and plain tags of an avatar or an animal */
function modelTags(item, lod0) {
    const size = [0, 1, 2].map(i => lod0.bounds.max[i] - lod0.bounds.min[i])
    const tags = [sizeFacet(size)]
    if (item.kind === 'avatar') {
        tags.push('avatar', 'human', 'character', facet('category', 'figure'), item.group, item.age, ...item.gender ? [item.gender] : [], ...item.profession ? [item.profession] : [])
        if (lod0.morphTargets) tags.push('face-shapes', 'arkit', 'visemes')
    } else tags.push('animal', facet('category', 'animal'), item.species)
    return tags.filter(Boolean)
}

/** The facet of a Rocketbox rig (facets.mjs `rig`): rig:rocketbox-female, rig:rocketbox-male */
const rigTag = rig => facet('rig', `rocketbox-${rig}`)

const thumbs = new Map(), rows = [], links = []
const writtenReport = {upstream: UPSTREAM, avatars: [], animals: [], clips: [], failed}
fs.mkdirSync(args.out, {recursive: true})
for (const item of all) {
    const b = built.get(item.name)
    if (!b) continue
    const dir = path.join(BUILT, item.name)
    const folder = aFolder(dir, b.files.map(f => f.file))
    const common = {source: SOURCE, name: item.name, label: labelOf(item), license: LICENSE, authors: JSON.stringify(AUTHORS),
        source_url: sourceUrl(item.path), previews: `${PREVIEWS}/${item.name}`, linked: false, over_limit: false}
    if (item.kind === 'clip') {
        const f = b.files[0]
        const reference = REFERENCE_AVATARS[item.rig]
        if (!built.get(reference) || !rows.some(r => r.name === reference)) throw new Error(`${item.name}: its reference avatar ${reference} is not built`)
        const e = f.extras
        const metadata = {
            files: [{default: true, format: 'glb', url: folder.url(f.file), size: f.size, label: `${e.rootMotion === 'none' ? 'In place' : `Root motion ${e.rootMotion}`}, ${e.duration} s`}],
            rig: item.rig, variant: item.variant, root_motion: e.rootMotion, category: item.category, loop: e.loop, duration: e.duration, frames: f.frames, fps: 30,
            ...e.speed !== undefined ? {speed: e.speed} : {}, ...e.turnDeg !== undefined ? {turn_deg: e.turnDeg} : {},
            travel: f.travel, pelvis: f.pelvis, tracks: f.tracks, loop_seam: {deg: f.seamDeg, mm: f.seamMm},
            animations: [{name: item.name, seconds: e.duration}], play: [item.name],
            changes: `converted in Blender onto ${reference}'s rig (ch-bas/rocketbox-threejs' method), sampled at 30 fps, meshopt-compressed${e.loop ? '; the loop seam closed over the last 4 frames' : ''}`,
        }
        rows.push({...common, kind: 'animation', url: metadata.files[0].url, size: f.size, triangles: null, poly: null, parts: [],
            // rig:<id>: it plays on every model with the same rig tag (facets.mjs)
            tags: JSON.stringify([...new Set(['animation', 'skeletal', 'biped', rigTag(item.rig), item.category, e.loop ? 'loop' : 'one-shot',
                e.rootMotion === 'none' ? 'in-place' : 'root-motion', 'meshopt'])].sort()),
            metadata: JSON.stringify(metadata)})
        // what the viewer and the preview play it on: the avatar it was made on (one link; its other bodies share its rig tag)
        links.push({from_asset: `${SOURCE}/${item.name}`, relation: 'preview_on', to_asset: `${SOURCE}/${reference}`})
        writtenReport.clips.push({name: item.name, rig: item.rig, variant: item.variant, category: item.category, loop: e.loop, duration: e.duration, speed: e.speed,
            size: f.size, tracks: f.tracks, seamDeg: f.seamDeg, seamMm: f.seamMm, missingBones: f.missingBones.length, lowestFoot: f.lowestFoot, turnDeg: f.turnDeg})
        continue
    }
    const lod0 = b.files.find(f => f.lod === 0 && f.texture === 1024 && f.morphs !== 'all')
    const files = b.files.map(f => ({...f === lod0 ? {default: true} : {}, format: 'glb', lod: f.lod, resolution: resolutionOf(f.texture), url: folder.url(f.file), size: f.size,
        triangles: f.triangles, label: fileLabel(f), ...f.morphs === 'all' ? {variant: 'facial', morph_targets: f.morphTargets} : {}}))
    files.sort((x, y) => (y.default ? 1 : 0) - (x.default ? 1 : 0))
    const doc = await io.read(path.join(args.out, 'a', folder.id, lod0.file))
    const root = doc.getRoot()
    const parts = await partsOf(root, {folder: SOURCE, label: common.label}, thumbs, args.out)
    const facial = b.files.find(f => f.morphs === 'all')
    const rig = item.kind === 'avatar' ? clipRigOf(b.report.rig, item.gender) : undefined
    // an avatar's rig tag: the clips of that rig play on it (scaled for the children: metadata.rig.clip_scale)
    const tags = [...new Set([...tagsOf(modelTags(item, lod0), root), ...fileTags(files), ...rig ? [rigTag(rig.clips)] : []])].sort()
    const metadata = {
        files, views: [], screenshots: screenshotsOf(item),
        changes: `converted from the Export FBX in Blender (ch-bas/rocketbox-threejs' method: materials rebuilt from the textures, specular to roughness, metres, facing +Z); ` +
            `levels of detail 1 and 2 simplified with meshoptimizer (the skeleton, skin weights${item.kind === 'avatar' ? ' and face shapes' : ''} kept); WebP textures, meshopt geometry`,
        vertices: lod0.vertices, meshes: root.listMeshes().length, materials: root.listMaterials().length, textures: root.listTextures().length,
        extensions: root.listExtensionsUsed().map(e => e.extensionName),
        bounds: lod0.bounds,
        rig: {bones: lod0.joints, ...rig ? {...rig, hip_height: b.report.rig.hipHeight, leg_length: b.report.rig.legLength} : {}},
        ...lod0.morphTargets ? {face_shapes: {sets: DEFAULT_MORPHS, count: lod0.morphTargets, all: facial?.morphTargets ?? null}} : {},
        ...item.kind === 'avatar' ? {gender: item.gender, age: item.age, ...item.profession ? {profession: item.profession} : {}} : {species: item.species},
    }
    rows.push({...common, kind: 'model', url: files[0].url, size: lod0.size, triangles: lod0.triangles, poly: polyClass(lod0.triangles), parts,
        tags: JSON.stringify(tags), metadata: JSON.stringify(metadata)})
    writtenReport[item.kind === 'avatar' ? 'avatars' : 'animals'].push({name: item.name, folder: folder.id, bones: lod0.joints, rig: b.report.rig,
        files: b.files.map(f => ({file: f.file, size: f.size, triangles: f.triangles, vertices: f.vertices, morphTargets: f.morphTargets, textures: f.textures, skins: f.skins, simplified: f.simplified, validation: f.validation}))})
}

/**
 * The clips an avatar plays: those of the rig its skeleton matches, when its leg length is within 0.5% of a reference
 * avatar's (ch-bas' clipSkeletonFor: four women are built on the male skeleton), as they are; else (the children) its
 * gender's, with the pelvis track scaled by its hip height over the reference's (ch-bas' ClipSet.scaleFor).
 */
function clipRigOf(rig, gender) {
    for (const [name, reference] of Object.entries(REFERENCE_AVATARS)) {
        const ref = built.get(reference)?.report.rig
        if (ref && Math.abs(rig.legLength - ref.legLength) / ref.legLength <= 0.005) return {clips: name, clip_scale: 1}
    }
    const ref = built.get(REFERENCE_AVATARS[gender])?.report.rig
    if (!ref) throw new Error(`the reference avatar ${REFERENCE_AVATARS[gender]} is not built`)
    return {clips: gender, clip_scale: Math.round(rig.hipHeight / ref.hipHeight * 1000) / 1000}
}

fs.writeFileSync(path.join(args.out, 'catalog.json'), JSON.stringify({rows, links, failed}, null, 2))
fs.writeFileSync(path.join(args.work, 'report.json'), JSON.stringify(writtenReport, null, 2))
const mb = n => (n / 1e6).toFixed(1)
console.log(`rows ${rows.length} (${['model', 'animation'].map(k => `${rows.filter(r => r.kind === k).length} ${k}`).join(', ')}), links ${links.length}, failed ${failed.length}`)
for (const kind of ['avatars', 'animals']) {
    const list = writtenReport[kind]
    if (!list.length) continue
    const byFile = {}
    for (const a of list) for (const f of a.files) {
        const key = f.file.slice(a.name.length + 1).replace(/\.glb$/, '')
        byFile[key] ??= {n: 0, size: 0, triangles: 0}
        byFile[key].n++
        byFile[key].size += f.size
        byFile[key].triangles += f.triangles
    }
    console.log(`${kind}: ${Object.entries(byFile).map(([k, v]) => `${k} ${v.n} files ${mb(v.size)} MB, ${Math.round(v.triangles / v.n)} tris avg`).join('; ')}`)
}
if (writtenReport.clips.length) console.log(`clips: ${writtenReport.clips.length}, ${mb(writtenReport.clips.reduce((n, c) => n + c.size, 0))} MB, loops ${writtenReport.clips.filter(c => c.loop).length}`)
for (const f of failed) console.log(`failed: ${f.name} (${f.stage}): ${f.error.slice(0, 300)}`)
process.exit(failed.length ? 1 : 0)
