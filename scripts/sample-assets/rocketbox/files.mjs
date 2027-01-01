// The files of the Rocketbox assets (rocketbox.mjs step 2), from Blender's raw exports: an avatar's or an animal's levels
// of detail and variants, a clip's file. A file is made again when the raw export, this module or lib.mjs is newer.
import fs from 'node:fs'
import path from 'node:path'
import {Document, getBounds, Logger, NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS, EXTMeshoptCompression} from '@gltf-transform/extensions'
import {dedup, prune, textureCompress} from '@gltf-transform/functions'
import {MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier} from 'meshoptimizer'
import sharp from 'sharp'
import validator from 'gltf-validator'
import {
    closeRotationLoop, closeVectorLoop, CLIP_VARIANTS, COPYRIGHT, DEFAULT_MORPHS, isLoop, keepMorphs, LODS, meshoptKeepMorphNormals,
    REFERENCE_AVATARS, rotationRangeDeg, rotationSeamDeg, simplifyMeshes, splitStaticMorphs, statsOf, VARIANTS, vectorSeam,
} from './lib.mjs'

// a change to these makes the files again
const BUILD_SCRIPTS = [path.join(import.meta.dirname, 'lib.mjs'), path.join(import.meta.dirname, 'files.mjs')]
// WebP quality: normal maps a bit higher, their errors show as light (ch-bas' values)
const QUALITY = {normal: 90, color: 85}
/** A face bone's track is kept when it turns more than this from its first key (ch-bas: the face's own rest pose stays) */
const FACE_MOVES_DEG = 0.5
const PELVIS = 'Bip01 Pelvis', HEAD = 'Bip01 Head'

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready])
export const io = new NodeIO().setLogger(new Logger(Logger.Verbosity.WARN)).registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder})

/** Where the files go and what they come from: {built: <work>/files, upstream: rel => path in the sources, force} */
let ctx = {built: '', upstream: rel => rel, force: false}
export function setContext(c) { ctx = c }
const mtime = f => fs.existsSync(f) ? fs.statSync(f).mtimeMs : -1
const fresh = (outputs, inputs) => !ctx.force && outputs.every(f => mtime(f) > Math.max(...inputs.map(mtime)))

/** The validator's report of a file: errors fail the build, warnings are kept in the report */
export async function validate(file) {
    const result = await validator.validateBytes(new Uint8Array(fs.readFileSync(file)), {uri: path.basename(file), maxIssues: 50})
    const {numErrors, numWarnings, numInfos, messages} = result.issues
    if (numErrors) throw new Error(`${path.basename(file)}: ${numErrors} validation errors: ${messages.filter(m => m.severity === 0).slice(0, 3).map(m => `${m.code} ${m.pointer ?? ''}`).join(', ')}`)
    return {errors: numErrors, warnings: numWarnings, infos: numInfos, codes: [...new Set(messages.filter(m => m.severity <= 1).map(m => m.code))]}
}

/** The files of an avatar or an animal: the levels of detail, then the variants (VARIANTS) */
export function modelFiles(item) {
    const largest = textureSizeOf(item)
    const files = LODS.map(l => ({...l, file: `${item.name}-lod${l.lod}.glb`, morphs: DEFAULT_MORPHS}))
    // the 2048 px variant only when the sources have bigger textures than lod0's (the birds' are 1024)
    if (largest > files[0].texture) files.push({...VARIANTS.texture2k, file: `${item.name}-lod0-2k.glb`, morphs: DEFAULT_MORPHS})
    if (item.kind === 'avatar' && item.facial) files.push({...VARIANTS.facial, file: `${item.name}-facial.glb`})
    return files
}

/** The largest side of the source textures of a model (they are TGA: the header has the size) */
function textureSizeOf(item) {
    const dir = ctx.upstream(`${item.path}/Textures`)
    return Math.max(0, ...fs.readdirSync(dir).filter(f => /\.tga$/i.test(f)).map(f => {
        const header = Buffer.alloc(18)
        const fd = fs.openSync(path.join(dir, f), 'r')
        fs.readSync(fd, header, 0, 18, 0)
        fs.closeSync(fd)
        return Math.max(header.readUInt16LE(12), header.readUInt16LE(14))
    }))
}

export async function buildModel(item, raw) {
    const dir = path.join(ctx.built, item.name)
    const cache = path.join(dir, 'files.json')
    const files = modelFiles(item)
    if (fresh([cache, ...files.map(f => path.join(dir, f.file))], [raw.glb, ...BUILD_SCRIPTS])) return JSON.parse(fs.readFileSync(cache, 'utf8'))
    fs.rmSync(dir, {recursive: true, force: true})
    fs.mkdirSync(dir, {recursive: true})
    const out = []
    for (const f of files) {
        const doc = await io.read(raw.glb)
        doc.getRoot().getAsset().copyright = COPYRIGHT
        const simplified = {before: 0, after: 0, error: 0}
        await doc.transform(keepMorphs(f.morphs), dedup(), prune(),
            ...f.ratio ? [simplifyMeshes({simplifier: MeshoptSimplifier, ratio: f.ratio, error: f.error}, simplified)] : [],
            splitStaticMorphs())
        // in metres before the quantization (its scale goes into the skin): the root and the mesh nodes are identity
        const {min, max} = getBounds(doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0])
        await doc.transform(
            textureCompress({encoder: sharp, targetFormat: 'webp', resize: [f.texture, f.texture], quality: QUALITY.normal, slots: /^normalTexture$/}),
            textureCompress({encoder: sharp, targetFormat: 'webp', resize: [f.texture, f.texture], quality: QUALITY.color, slots: /^(baseColorTexture|metallicRoughnessTexture)$/}),
            meshoptKeepMorphNormals(MeshoptEncoder), prune())
        const file = path.join(dir, f.file)
        await io.write(file, doc)
        const stats = statsOf(await io.read(file))
        out.push({...f, size: fs.statSync(file).size, ...stats, bounds: {min, max}, ...f.ratio ? {simplified} : {}, validation: await validate(file)})
    }
    // the levels of detail share one skeleton: one skin, the same in each file (the facial file may differ: its face
    // shapes reach further, so its quantization volume can be bigger)
    const skins = new Set(out.filter(f => f.morphs !== 'all').flatMap(f => f.skins))
    if (skins.size > 1) throw new Error(`${item.name}: the levels of detail have ${skins.size} different skins`)
    fs.writeFileSync(cache, JSON.stringify(out, null, 2))
    return out
}

/** Copies the reference rig's node tree (names, rest transforms) into `doc`: the nodes by name */
function copyRig(source, doc) {
    const byName = new Map()
    const copy = node => {
        const n = doc.createNode(node.getName()).setTranslation(node.getTranslation()).setRotation(node.getRotation()).setScale(node.getScale())
        byName.set(node.getName(), n)
        for (const child of node.listChildren()) n.addChild(copy(child))
        return n
    }
    const scene = doc.createScene(source.getRoot().listScenes()[0].getName() || 'Scene')
    for (const root of source.getRoot().listScenes()[0].listChildren()) scene.addChild(copy(root))
    doc.getRoot().setDefaultScene(scene)
    return {scene, byName}
}

/** The names of the nodes under `Bip01 Head` (the face) */
function faceBones(doc) {
    const out = new Set()
    const walk = n => { for (const c of n.listChildren()) { out.add(c.getName()); walk(c) } }
    const head = doc.getRoot().listNodes().find(n => n.getName() === HEAD)
    if (head) walk(head)
    return out
}

/**
 * A clip's file: the reference rig's nodes and one animation (ch-bas' build-anims.mjs addClip): a rotation track per body
 * bone, a face bone's only when it moves, the pelvis' translation (the travel; every other bone keeps the avatar's own
 * length), no scale. A clip whose last frame is its first (isLoop) gets its seam closed. The clip's facts go in its extras.
 */
export async function buildClip(item, raw) {
    const dir = path.join(ctx.built, item.name)
    const cache = path.join(dir, 'files.json')
    const file = path.join(dir, `${item.name}.glb`)
    if (fresh([cache, file], [raw.glb, ...BUILD_SCRIPTS])) return JSON.parse(fs.readFileSync(cache, 'utf8'))
    fs.rmSync(dir, {recursive: true, force: true})
    fs.mkdirSync(dir, {recursive: true})
    const src = await io.read(raw.glb)
    const [anim] = src.getRoot().listAnimations()
    if (!anim) throw new Error(`${item.name}: no animation in the raw export`)
    const face = faceBones(src)
    const {rootMotion} = CLIP_VARIANTS[item.variant]
    const tracks = []
    for (const channel of anim.listChannels()) {
        const name = channel.getTargetNode()?.getName(), target = channel.getTargetPath()
        if (!name || target === 'scale' || target === 'weights') continue
        if (target === 'translation' && name !== PELVIS) continue
        const sampler = channel.getSampler()
        const values = sampler.getOutput().getArray()
        if (target === 'rotation' && face.has(name) && rotationRangeDeg(values) <= FACE_MOVES_DEG) continue
        tracks.push({name, target, times: sampler.getInput().getArray(), values, face: face.has(name)})
    }
    // the seam: the largest over the body's rotations, and the pelvis (its height only for a clip that travels)
    const pelvis = tracks.find(t => t.name === PELVIS && t.target === 'translation')
    const heightOnly = rootMotion === 'xy' ? [1] : [0, 1, 2]
    const seamDeg = Math.max(0, ...tracks.filter(t => t.target === 'rotation' && !t.face).map(t => rotationSeamDeg(t.values)))
    const seamM = pelvis ? vectorSeam(pelvis.values, heightOnly) : 0
    const r = raw.report
    const loop = isLoop({seamDeg, seamM, turnDeg: r.turnDeg, duration: r.duration})
    const doc = new Document()
    const buffer = doc.createBuffer()
    const {scene, byName} = copyRig(src, doc)
    const speed = rootMotion === 'xy' && r.duration > 0 ? Math.round(r.travel / r.duration * 1000) / 1000 : null
    const extras = {rig: item.rig, variant: item.variant, rootMotion, category: item.category, loop, duration: r.duration, ...speed !== null ? {speed} : {},
        ...rootMotion === 'xyz' && Math.abs(r.turnDeg) > 5 ? {turnDeg: Math.round(r.turnDeg)} : {}, source: path.basename(item.path)}
    const out = doc.createAnimation(item.name).setExtras(extras)
    let input
    for (const t of tracks) {
        const values = !loop ? t.values : t.target === 'rotation' ? closeRotationLoop(t.values) : closeVectorLoop(t.values, heightOnly)
        input ??= doc.createAccessor().setType('SCALAR').setArray(new Float32Array(t.times)).setBuffer(buffer)
        const output = doc.createAccessor().setType(t.target === 'rotation' ? 'VEC4' : 'VEC3').setArray(new Float32Array(values)).setBuffer(buffer)
        const sampler = doc.createAnimationSampler().setInput(input).setOutput(output).setInterpolation('LINEAR')
        out.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(byName.get(t.name)).setTargetPath(t.target).setSampler(sampler))
    }
    // the rig's facts, for an app that scales the pelvis track to another body (ch-bas' ClipSet: hip height over the rig's)
    scene.setExtras({rocketbox: {rig: item.rig, reference: REFERENCE_AVATARS[item.rig], restPelvisHeight: r.restPelvisHeight}})
    doc.getRoot().getAsset().copyright = COPYRIGHT
    // rotations as 16-bit quaternions, the translation with the exponential filter: meshopt's filters
    doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method: EXTMeshoptCompression.EncoderMethod.FILTER})
    await io.write(file, doc)
    const result = [{lod: null, file: path.basename(file), size: fs.statSync(file).size, extras,
        tracks: {rotation: tracks.filter(t => t.target === 'rotation').length, translation: tracks.filter(t => t.target === 'translation').length, face: tracks.filter(t => t.face).length},
        frames: r.frames, seamDeg: Math.round(seamDeg * 1000) / 1000, seamMm: Math.round(seamM * 1e4) / 10, missingBones: r.missingBones,
        pelvis: {start: r.pelvisStart, end: r.pelvisEnd, min: r.pelvisMinHeight, max: r.pelvisMaxHeight}, lowestFoot: r.lowestFoot, travel: r.travel, turnDeg: r.turnDeg,
        validation: await validate(file)}]
    fs.writeFileSync(cache, JSON.stringify(result, null, 2))
    return result
}
