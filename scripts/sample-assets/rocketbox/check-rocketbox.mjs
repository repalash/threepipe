// Loads the Rocketbox files rocketbox.mjs made with three.js' GLTFLoader (threepipe's three) in Node and checks them:
//
//   npm run assets -- rocketbox-check [--work tmp/rocketbox/work] [--out tmp/rocketbox/rows] [--only Female_Adult_01] [--clips all|sample]
//
// - every file: the skin binds (a SkinnedMesh, its skeleton has the skin's joints), the face shape names (ARKit and the
//   visemes, 67, on the default files; all 175 on the facial file), the triangles of each level of detail as the
//   report says, the bounds in metres, the feet on y = 0, facing +Z (the nose, or the toes, in front of the head's or
//   the foot's joint; an animal's head in front of its pelvis);
// - the levels of detail share a skeleton: the same bones and inverse bind matrices;
// - the clips: each plays on every avatar of its rig, at every level of detail (--clips all; the default plays every
//   clip on its reference avatar and three other bodies of its rig, and six clips on every avatar of the rig): the
//   tracks of bones a body lacks (Female_Adult_16 has no face bones, Police_Female_01 and Police_Male_02 no mouth bones)
//   are the only ones that don't bind, and the posed body stays whole (no vertex further than 1.5 m from the pelvis) with
//   its lowest point near the ground in the clips that keep the root's height.
import fs from 'node:fs'
import path from 'node:path'
import {parseArgs} from 'node:util'
import * as THREE from 'three'
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'meshoptimizer'
import {DEFAULT_MORPHS, MORPH_SETS, REFERENCE_AVATARS} from './lib.mjs'

const {values: args} = parseArgs({options: {
    work: {type: 'string', default: 'tmp/rocketbox/work'},
    out: {type: 'string', default: 'tmp/rocketbox/rows'},
    only: {type: 'string'},
    clips: {type: 'string', default: 'sample'},
}})

// the files' textures are not needed here: an empty texture for each image, and an Image for GLTFLoader's WebP check
globalThis.self ??= globalThis
globalThis.Image ??= class { set src(_v) { this.height = 1; queueMicrotask(() => this.onload?.()) } }
THREE.TextureLoader.prototype.load = function(_url, onLoad) {
    const t = new THREE.Texture()
    queueMicrotask(() => onLoad?.(t))
    return t
}
await MeshoptDecoder.ready
// three warns for each track whose bone a body lacks: the check counts those itself (unbound)
const warn = console.warn
console.warn = (...a) => { if (!String(a[0]).includes('No target node found for track')) warn(...a) }
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const load = file => new Promise((resolve, reject) => {
    const bytes = fs.readFileSync(file)
    loader.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '', resolve, reject)
})

const catalog = JSON.parse(fs.readFileSync(path.join(args.out, 'catalog.json'), 'utf8'))
const report = JSON.parse(fs.readFileSync(path.join(args.work, 'report.json'), 'utf8'))
const only = args.only?.split(',')
const problems = []
const fail = (what, text) => problems.push(`${what}: ${text}`)
const local = url => path.join(args.out, 'a', decodeURIComponent(url.slice('https://files.threepipe.org/a/'.length)))
const defaultMorphs = 52 + 15 // ARKit and the visemes (lib.mjs DEFAULT_MORPHS)
if (DEFAULT_MORPHS.join() !== 'arkit,visemes') throw new Error('update the expected face shapes here')

/** The bind pose: skeleton matrices updated, then the skinned vertices' bounds and the bones by name */
function measure(scene) {
    scene.updateMatrixWorld(true)
    const skinned = []
    scene.traverse(o => { if (o.isSkinnedMesh) { o.skeleton.update(); skinned.push(o) } })
    const box = new THREE.Box3()
    for (const m of skinned) box.union(new THREE.Box3().setFromObject(m, true))
    const bones = new Map()
    scene.traverse(o => { if (o.isBone) bones.set(o.name, o) })
    return {skinned, box, bones}
}
const at = (bones, re) => [...bones.entries()].find(([n]) => re.test(n))?.[1]?.getWorldPosition(new THREE.Vector3())

/** The nodes' transforms as loaded, to come back to after a clip */
const rests = new WeakMap()
function keepRest(scene) {
    const list = []
    scene.traverse(o => list.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]))
    rests.set(scene, list)
}
function restore(scene) {
    for (const [o, p, q, s] of rests.get(scene)) { o.position.copy(p); o.quaternion.copy(q); o.scale.copy(s) }
}
// with --only clips, their bodies too: the reference avatars and the rigs with fewer bones (report.json)
const onlyClips = only && catalog.rows.some(r => r.kind === 'animation' && only.includes(r.name))
const clipBodies = new Set(onlyClips ? [...Object.values(REFERENCE_AVATARS), ...report.avatars.filter(a => a.bones < 80).map(a => a.name)] : [])
const models = catalog.rows.filter(r => r.kind === 'model' && (!only || only.includes(r.name) || clipBodies.has(r.name)))
const loaded = new Map() // name → [{lod, scene, file}]
for (const row of models) {
    const metadata = JSON.parse(row.metadata)
    const entry = [...report.avatars, ...report.animals].find(a => a.name === row.name)
    const isAvatar = report.avatars.includes(entry)
    const levels = []
    for (const f of metadata.files) {
        const what = `${row.name} ${path.basename(f.url)}`
        const gltf = await load(local(f.url))
        const {skinned, box, bones} = measure(gltf.scene)
        if (!skinned.length) { fail(what, 'no skinned mesh'); continue }
        for (const m of skinned) if (m.skeleton.bones.length !== metadata.rig.bones) fail(what, `${m.name}: ${m.skeleton.bones.length} bones, not ${metadata.rig.bones}`)
        let triangles = 0
        gltf.scene.traverse(o => { if (o.isMesh) triangles += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 })
        if (triangles !== f.triangles) fail(what, `${triangles} triangles, the row says ${f.triangles}`)
        const names = new Set(skinned.flatMap(m => Object.keys(m.morphTargetDictionary ?? {})))
        const expected = !isAvatar ? 0 : f.morph_targets ? 175 : defaultMorphs
        if (names.size !== expected) fail(what, `${names.size} face shapes, not ${expected}`)
        if (isAvatar && !f.morph_targets && [...names].some(n => !DEFAULT_MORPHS.some(s => MORPH_SETS[s].test(n)))) fail(what, 'a face shape outside ARKit and the visemes')
        const size = box.getSize(new THREE.Vector3())
        if (isAvatar && (size.y < 0.9 || size.y > 2.2)) fail(what, `${size.y.toFixed(2)} m tall`)
        if (Math.abs(box.min.y) > 0.02) fail(what, `the lowest point is at y = ${box.min.y.toFixed(3)} m`)
        // facing +Z
        const front = isAvatar ? at(bones, /MNose$/) ?? at(bones, /L_Toe0$/) : at(bones, /Head$/)
        const back = isAvatar ? at(bones, /MNose$/) ? at(bones, /Neck$/) : at(bones, /L_Foot$/) : at(bones, /Pelvis$/)
        if (!(front && back && front.z > back.z)) fail(what, 'does not face +Z')
        keepRest(gltf.scene)
        levels.push({file: f, scene: gltf.scene, skinned, triangles, height: size.y})
    }
    // one skeleton for the levels of detail: the same bones and inverse bind matrices
    const lods = levels.filter(l => !l.file.morph_targets)
    const ref = lods[0]?.skinned[0]?.skeleton
    for (const l of lods) for (const m of l.skinned) {
        const s = m.skeleton
        if (s.bones.map(b => b.name).join() !== ref.bones.map(b => b.name).join()) fail(`${row.name} lod${l.file.lod}`, 'other bones than lod0')
        const worst = Math.max(...s.boneInverses.flatMap((b, i) => b.elements.map((v, k) => Math.abs(v - ref.boneInverses[i].elements[k]))))
        if (worst > 1e-5) fail(`${row.name} lod${l.file.lod} ${l.file.resolution}`, `inverse bind matrices differ from lod0's by ${worst}`)
    }
    if (lods.length && lods.some((l, i) => i && l.file.lod > lods[i - 1].file.lod && l.triangles >= lods[i - 1].triangles)) fail(row.name, 'a level of detail is not smaller than the one before')
    loaded.set(row.name, {row, levels: lods, isAvatar, rig: metadata.rig})
}
console.log(`${models.length} models, ${[...loaded.values()].reduce((n, m) => n + m.levels.length, 0)} level files loaded`)

/* ---------- clips ---------- */

// --only: the clips named, and those of the rigs of the avatars named (an avatar plays its rig's clips: metadata.rig.clips)
const onlyRigs = new Set(catalog.rows.filter(r => r.kind === 'model' && only?.includes(r.name)).map(r => JSON.parse(r.metadata).rig?.clips).filter(Boolean))
const clips = catalog.rows.filter(r => r.kind === 'animation' && (!only || only.includes(r.name) || onlyRigs.has(JSON.parse(r.metadata).rig)))
const clipCache = new Map()
async function clipOf(row) {
    if (!clipCache.has(row.name)) clipCache.set(row.name, (await load(local(row.url))).animations[0])
    return clipCache.get(row.name)
}
/** Plays a clip on a body: the tracks that don't bind, and the worst of the posed body over the clip */
function play(clip, scene) {
    const mixer = new THREE.AnimationMixer(scene)
    const action = mixer.clipAction(clip)
    action.play()
    // the tracks whose node this body lacks (PropertyBinding finds no node)
    const nodes = new Set()
    scene.traverse(o => nodes.add(o.name))
    const unbound = clip.tracks.map(t => THREE.PropertyBinding.parseTrackName(t.name).nodeName).filter(n => !nodes.has(n))
    let far = 0, lowest = Infinity
    for (let i = 0; i <= 8; i++) {
        mixer.setTime(clip.duration * i / 8)
        const {box, bones} = measure(scene)
        const pelvis = at(bones, /Pelvis$/)
        far = Math.max(far, ...[box.min, box.max].map(p => Math.hypot(p.x - pelvis.x, p.z - pelvis.z)), box.max.y - pelvis.y, pelvis.y - box.min.y)
        lowest = Math.min(lowest, box.min.y)
    }
    action.stop()
    mixer.uncacheRoot(scene)
    // the rest pose again for the next clip: the nodes' own transforms as loaded. Not skeleton.pose(): it rebuilds the
    // bones from the inverse bind matrices, which carry the meshes' dequantization (KHR_mesh_quantization) here, so it
    // would move every bone
    restore(scene)
    return {unbound, far, lowest}
}
// every avatar plays the clips of its rig (children: their gender's, with the pelvis scaled: rig.clip_scale)
const avatarsByRig = {female: [], male: []}
for (const m of loaded.values()) if (m.isAvatar) avatarsByRig[m.rig.clips].push(m)
let plays = 0
const SAMPLE_CLIPS = ['idle_neutral_01', 'walk_neutral_01', 'sit_down_chair_01', 'gestic_talk_neutral_01', 'cell_phone_talk_01', 'run_fast_01']
for (const row of clips) {
    const metadata = JSON.parse(row.metadata)
    const clip = await clipOf(row)
    if (!clip) { fail(row.name, 'no clip in the file'); continue }
    if (Math.abs(clip.duration - metadata.duration) > 0.02) fail(row.name, `${clip.duration} s, the row says ${metadata.duration}`)
    const bodies = avatarsByRig[metadata.rig]
    if (!bodies.length) { fail(row.name, `no body of the ${metadata.rig} rig was loaded to play it on`); continue }
    const sample = args.clips === 'all' || SAMPLE_CLIPS.includes(row.name.slice(2))
    // the reference avatar first, the bodies without face bones, and two more
    const picked = sample ? bodies : [...new Set([bodies.find(b => b.row.name === REFERENCE_AVATARS[metadata.rig]), ...bodies.filter(b => b.rig.bones < 80), ...bodies.slice(0, 2)].filter(Boolean))]
    for (const body of picked) for (const level of sample ? body.levels : body.levels.slice(0, 1).concat(body.levels.slice(-1))) {
        const what = `${row.name} on ${body.row.name} lod${level.file.lod}${level.file.resolution === '2k' ? ' 2k' : ''}`
        const {unbound, far, lowest} = play(clip, level.scene)
        plays++
        // only the bones this rig lacks may be missing: they are face bones of the 80-bone rig
        const unexpected = unbound.filter(n => !/^Bip01_[MLR][A-Z]/.test(n))
        if (unexpected.length) fail(what, `tracks of missing body bones: ${unexpected.slice(0, 4).join(', ')}`)
        if (body.rig.bones === 80 && unbound.length) fail(what, `${unbound.length} tracks do not bind on the full rig`)
        if (far > 1.5 * Math.max(1, level.height / 1.7)) fail(what, `a vertex ${far.toFixed(2)} m from the pelvis`)
        // a child plays the adult clip as it is here: its hips at an adult's height (an app scales the pelvis track by rig.clip_scale)
        if (metadata.root_motion !== 'xyz' && body.rig.clip_scale === 1 && Math.abs(lowest) > 0.1) fail(what, `the lowest point at y = ${lowest.toFixed(2)} m`)
    }
}
console.log(`${clips.length} clips, ${plays} plays`)
fs.writeFileSync(path.join(args.work, 'check.json'), JSON.stringify({problems, plays, models: models.length, clips: clips.length}, null, 1))
if (problems.length) {
    // by kind of problem (numbers and names out), then the first of them
    const kinds = new Map()
    for (const p of problems) { const k = p.replace(/^[^:]*: /, '').replace(/-?\d+(\.\d+)?/g, 'N'); kinds.set(k, (kinds.get(k) ?? 0) + 1) }
    console.log([...kinds].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${String(n).padStart(6)}  ${k}`).join('\n'))
    console.log(problems.slice(0, 80).join('\n'))
    console.log(`${problems.length} problems`)
    process.exit(1)
}
console.log('no problems')
