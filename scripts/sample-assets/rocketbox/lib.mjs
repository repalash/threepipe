// The Microsoft Rocketbox import of the sample asset catalog: what the sources hold, and the steps on the glTF files
// (gltf-transform transforms and pure functions, tested in tests/unit/rocketbox-catalog.test.ts). rocketbox.mjs runs them.
//
// Several steps are ported from ch-bas/rocketbox-threejs (MIT, https://github.com/ch-bas/rocketbox-threejs): the face
// shape sets and keepMorphs, the static body split, the morph normals kept as floats through meshopt, the loop seams,
// the clip categories and the avatar list. Each says so where it is.
import crypto from 'node:crypto'
import {compactPrimitive, quantize, reorder} from '@gltf-transform/functions'
import {EXTMeshoptCompression} from '@gltf-transform/extensions'

/** The upstream repository, archived in 2022: every file comes from this commit */
export const UPSTREAM = {
    repository: 'microsoft/Microsoft-Rocketbox',
    commit: '0943055db6ec570bcef9f2c8b41c9e5467c808f9',
    url: 'https://github.com/microsoft/Microsoft-Rocketbox',
}
export const SOURCE = 'microsoft-rocketbox'
export const LICENSE = 'MIT'
export const COPYRIGHT = 'Copyright (c) 2020 Microsoft. Microsoft Rocketbox, MIT License'
/** The authors of every row (authors.mjs): the library, and the converter its pipeline is ported from */
export const AUTHORS = [
    {name: 'Microsoft Rocketbox', role: 'author', kind: 'organisation', url: UPSTREAM.url},
    {name: 'ch-bas/rocketbox-threejs', role: 'tool', kind: 'person', url: 'https://github.com/ch-bas/rocketbox-threejs'},
]
export const sourceUrl = path => `${UPSTREAM.url}/tree/${UPSTREAM.commit}/${path}`

/* ---------- what the sources hold ---------- */

/**
 * The avatars in the repository's file list (paths under Assets/): one per folder with `Export/<Name>.fbx`. Two folders
 * under Professions are stray copies of adults with only a facial FBX (ch-bas' catalog.mjs found them) and are skipped.
 * gender from the name, age from the group, profession from the name's first word under Professions (ch-bas' rules).
 */
export function avatarsOf(paths) {
    const set = new Set(paths)
    const folders = [...new Set(paths.map(p => /^Assets\/Avatars\/([^/]+)\/([^/]+)\//.exec(p)).filter(Boolean).map(m => `${m[1]}/${m[2]}`))].sort()
    return folders.flatMap(folder => {
        const [group, name] = folder.split('/')
        const path = `Assets/Avatars/${folder}`
        if (!set.has(`${path}/Export/${name}.fbx`)) return []
        const gender = /(^|_)Female(_|$)/.test(name) ? 'female' : /(^|_)Male(_|$)/.test(name) ? 'male' : null
        const first = name.split('_')[0]
        return [{
            kind: 'avatar', name, group: group.toLowerCase(), path, gender, age: group === 'Children' ? 'child' : 'adult',
            profession: group === 'Professions' && !/^(Female|Male)$/.test(first) ? first.toLowerCase() : null,
            facial: set.has(`${path}/Export/${name}_facial.fbx`),
            preview: set.has(`${path}/${name}.png`) ? `${path}/${name}.png` : null,
        }]
    })
}

/** The animals: one per folder of Assets/Animals with `Export/<Name>.fbx`; the species is the name's first word(s) */
export function animalsOf(paths) {
    const set = new Set(paths)
    const names = [...new Set(paths.map(p => /^Assets\/Animals\/([^/]+)\//.exec(p)?.[1]).filter(Boolean))].sort()
    return names.filter(name => set.has(`Assets/Animals/${name}/Export/${name}.fbx`)).map(name => {
        const path = `Assets/Animals/${name}`
        return {kind: 'animal', name, path, species: speciesOf(name), preview: set.has(`${path}/${name}.png`) ? `${path}/${name}.png` : null}
    })
}

/** Bird_Chicken_Brown_01 → chicken, Dog_GermanShepard_01 → dog, Horse_Brown_Saddle_01 → horse */
export function speciesOf(name) {
    const words = name.toLowerCase().split('_')
    return words[0] === 'bird' ? words[1] : words[0]
}

export const CLIP_VARIANTS = {
    static: {rootMotion: 'none', note: 'in place: the root motion is extracted on every axis'},
    xy: {rootMotion: 'xy', note: 'the hips travel on the ground (walks, runs); the height is extracted'},
    xyz: {rootMotion: 'xyz', note: 'the hips travel and change height (sit down, stand up, turns)'},
}

/** The animation clips: every FBX in Assets/Animations/all_animations_max_motextr_<variant>/; `f_` clips are made on the female Biped, `m_` on the male one */
export function clipsOf(paths) {
    return paths.map(p => /^Assets\/Animations\/all_animations_max_motextr_(static|xy|xyz)\/([^/]+?)(\.max)?\.fbx$/i.exec(p))
        .filter(Boolean).map(m => {
            // five upstream names have a space (`f_social loafing_left`): the catalog's names and the file names are slugs
            const id = m[2], name = slugOf(id)
            const rig = /^f_/.test(id) ? 'female' : /^m_/.test(id) ? 'male' : null
            return {kind: 'clip', name, id, variant: m[1], path: m[0], rig, category: clipCategory(id)}
        }).sort((a, b) => a.name.localeCompare(b.name))
}

/** A name for the catalog and for paths: letters, digits, dot, dash and underscore (build-catalog's slugOf, for ASCII names) */
export const slugOf = name => name.replace(/[^A-Za-z0-9._-]+/g, '-')

/** A clip's category from its name (ch-bas' catalog.mjs animationCategory) */
export function clipCategory(id) {
    const n = id.replace(/^[fm]_/, '')
    if (/^sit_|^social loafing/.test(n)) return 'sit'
    if (/^(walk|run|turn|waiting_walk)/.test(n)) return 'locomotion'
    if (/^crouch/.test(n)) return 'crouch'
    if (/^dancing/.test(n)) return 'dance'
    if (/^(cell_phone|documents?|documentfile|drink|newspaper|headphones|hold_bag|trolley|umbrella|take_picture|work_)/.test(n)) return 'interaction'
    if (/(knock|listen|try)_door|invite_sit/.test(n)) return 'interaction'
    if (/^idle/.test(n)) return 'idle'
    if (/^gestic_talk|^gestic_presentation|^moderate/.test(n)) return 'talk'
    if (/^gestic_listen/.test(n)) return 'listen'
    if (/^(gestic|cheer|claphands|wave|drunk_gestic)/.test(n)) return 'gesture'
    return 'other'
}

/** The avatar each rig's clips are made on and previewed with (ch-bas' REFERENCE_RIGS) */
export const REFERENCE_AVATARS = {female: 'Female_Adult_01', male: 'Male_Adult_01'}

/** A label from an upstream name: Female_Adult_01 → Female Adult 01, f_walk_neutral_01 → Walk neutral 01 (female) */
export function labelOf(item) {
    if (item.kind !== 'clip') return item.name.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2')
    const words = (item.id ?? item.name).replace(/^[fm]_/, '').replace(/[_ -]+/g, ' ').trim()
    return `${words[0].toUpperCase()}${words.slice(1)} (${item.rig})`
}

/* ---------- face shapes (ch-bas build.mjs) ---------- */

/** The five sets of the 175 face shapes, by prefix; `_Neutral` is the 175th, a no-op */
export const MORPH_SETS = {arkit: /^AK_/, visemes: /^AA_VI_/, facs: /^AU_/, sranipal: /^SR_/, extras: /^HB_/}
/** The default files keep what web face tracking and lip sync use; the facial file keeps all */
export const DEFAULT_MORPHS = ['arkit', 'visemes']

/**
 * Keeps the face shapes whose names match one of `sets` ('all': every one), on every primitive of every mesh, with the
 * mesh's and nodes' weights and the targetNames in step.
 */
export function keepMorphs(sets) {
    return doc => {
        if (sets === 'all') return
        const keep = name => sets.some(set => MORPH_SETS[set].test(name))
        for (const mesh of doc.getRoot().listMeshes()) {
            const prims = mesh.listPrimitives()
            const count = prims[0]?.listTargets().length ?? 0
            if (!count) continue
            const names = mesh.getExtras()?.targetNames
            if (!Array.isArray(names) || names.length !== count) throw new Error(`mesh ${mesh.getName()}: ${count} targets but no matching targetNames`)
            const kept = names.map((name, i) => keep(name) ? i : -1).filter(i => i >= 0)
            if (!kept.length) throw new Error(`mesh ${mesh.getName()}: none of its ${count} face shapes is in ${sets.join(', ')}`)
            if (kept.length === count) continue
            for (const prim of prims) {
                const targets = prim.listTargets()
                if (targets.length !== count) throw new Error(`mesh ${mesh.getName()}: primitives disagree on the target count`)
                targets.forEach((t, i) => { if (!kept.includes(i)) prim.removeTarget(t) })
            }
            const pick = weights => weights.length === count ? kept.map(i => weights[i]) : []
            mesh.setWeights(pick(mesh.getWeights()))
            for (const node of doc.getRoot().listNodes()) if (node.getMesh() === mesh && node.getWeights().length) node.setWeights(pick(node.getWeights()))
            mesh.setExtras({...mesh.getExtras(), targetNames: kept.map(i => names[i])})
        }
    }
}

// Below these a target delta is export noise: 0.01 mm, or a normal turned by 0.06 degrees
const NOISE = {POSITION: 1e-5, NORMAL: 1e-3}
const isStill = target => target.listSemantics().every(sem => {
    const eps = NOISE[sem] ?? 1e-6
    return target.getAttribute(sem).getArray().every(v => Math.abs(v) < eps)
})

/**
 * The face shapes never move the body, yet glTF gives every primitive of a mesh the same targets, and three.js would
 * upload a morph texture for the body too (~16 MB of GPU memory with 175 shapes). Primitives whose targets are all still
 * move into a second mesh, `<mesh>_static`, on a node with the same skin (ch-bas build.mjs splitStaticMorphs).
 */
export function splitStaticMorphs() {
    return doc => {
        for (const node of doc.getRoot().listNodes()) {
            const mesh = node.getMesh()
            const prims = mesh?.listPrimitives() ?? []
            if (!prims[0]?.listTargets().length) continue
            const still = prims.filter(p => p.listTargets().every(isStill))
            if (!still.length || still.length === prims.length) continue
            const staticMesh = doc.createMesh(`${mesh.getName()}_static`)
            for (const p of still) {
                mesh.removePrimitive(p)
                for (const t of p.listTargets()) p.removeTarget(t)
                staticMesh.addPrimitive(p)
            }
            const twin = doc.createNode(`${node.getName()}_static`).setMesh(staticMesh).setSkin(node.getSkin())
                .setTranslation(node.getTranslation()).setRotation(node.getRotation()).setScale(node.getScale())
            const parent = node.getParentNode()
            if (parent) parent.addChild(twin)
            else for (const scene of doc.getRoot().listScenes()) if (scene.listChildren().includes(node)) scene.addChild(twin)
        }
    }
}

/* ---------- levels of detail ---------- */

/**
 * The levels of detail of the avatars and animals. The upstream FBX files hold only the hipoly mesh (the mid, low and
 * ultralow meshes are only in the 3ds Max sources), so lod1 and lod2 are made from it with meshoptimizer, keeping the one
 * skeleton, the skin weights and the face shapes on every level: any clip plays on any level, and the levels can share
 * a skeleton (the same joints and inverse bind matrices, checked by files.mjs and check-rocketbox.mjs).
 * - ratio: the share of triangles asked for; error: the most the surface (and the weighted normals, UVs and face shape
 *   movement) may change, relative to the model's size. The error stops it first on most: over the 115 avatars lod1 has
 *   57% of the triangles and lod2 36% (hair cards stay whole); the animals, low-poly already, 80% and 45%. Picked on
 *   contact sheets (faces with the jaw open and an eye closed, hair, whole bodies): lod1 is hard to tell from lod0 at
 *   arm's length, lod2 is clean at the distance it is for and shows facets only in a close-up of the face.
 * - texture: the largest side of the textures
 */
export const LODS = [
    {lod: 0, texture: 1024},
    {lod: 1, texture: 512, ratio: 0.5, error: 0.005},
    {lod: 2, texture: 256, ratio: 0.25, error: 0.015},
]
/** The extra files of an avatar and an animal: the 2048 px textures of lod0; an avatar's every face shape */
export const VARIANTS = {texture2k: {lod: 0, texture: 2048}, facial: {lod: 0, texture: 1024, morphs: 'all'}}

/** Attribute weights of the simplifier (meshoptimizer simplifyWithAttributes): normals keep shading, UVs keep the textures */
export const SIMPLIFY_WEIGHTS = {normal: 1, uv: 1, morph: 20}
/** The face shapes whose movement the simplifier keeps, as attributes: lips and eyelids must still close */
export const SIMPLIFY_MORPHS = [/JawOpen$/, /EyeBlinkLeft$/, /EyeBlinkRight$/, /MouthSmileLeft$/, /MouthSmileRight$/, /MouthFunnel$/]

const elements = (accessor, count) => accessor ? Array.from({length: count}, (_, i) => accessor.getElement(i, [])) : null

/**
 * The vertices that stay: the extremes of the positions and of the morph target deltas on each axis. The quantize step
 * scales and offsets the positions by these bounds and folds that into the inverse bind matrices, so a level of detail
 * that keeps them has the same skin as lod0. Locking a vertex alone is not enough: the simplifier keeps it in place, but a
 * triangle of it dies when its other two vertices collapse into each other (a hair card's corner has one or two), and a
 * vertex on a seam has twins at its position. So its twins and every vertex of its triangles are locked too.
 * → a Uint8Array, 1 for a locked vertex (meshoptimizer's vertex_lock).
 */
export function lockExtremes(positions, targets, indices) {
    const count = positions.length / 3
    const extremes = new Set()
    const scan = array => {
        for (let axis = 0; axis < 3; axis++) {
            let lo = 0, hi = 0
            for (let i = 1; i < count; i++) {
                if (array[i * 3 + axis] < array[lo * 3 + axis]) lo = i
                if (array[i * 3 + axis] > array[hi * 3 + axis]) hi = i
            }
            extremes.add(lo).add(hi)
        }
    }
    scan(positions)
    for (const t of targets) scan(t)
    // the twins: every vertex at the position of an extreme one
    const key = i => `${positions[i * 3]},${positions[i * 3 + 1]},${positions[i * 3 + 2]}`
    const keys = new Set([...extremes].map(key))
    const core = new Uint8Array(count)
    for (let i = 0; i < count; i++) if (keys.has(key(i))) core[i] = 1
    // and every vertex of their triangles
    const lock = core.slice()
    for (let t = 0; t < indices.length; t += 3) {
        if (core[indices[t]] || core[indices[t + 1]] || core[indices[t + 2]]) lock[indices[t]] = lock[indices[t + 1]] = lock[indices[t + 2]] = 1
    }
    return lock
}

/**
 * Simplifies every mesh of a document to `ratio` of its triangles within `error`, its primitives together: a mesh's
 * primitives (body, head, hair) are one surface cut by their materials, so they are simplified as one index buffer whose
 * material borders are seams (meshoptimizer keeps both sides together; simplified one by one, each border would be an
 * open edge and the neck could crack). Vertices are only removed, never moved: the skin weights, UVs and face shapes of
 * those kept stay exact. The attributes weigh normals, UVs and the movement of a few face shapes (SIMPLIFY_MORPHS), so
 * lips and eyelids keep the vertices they close with. The extremes stay (lockExtremes). `stats` gets the triangles before
 * and after and the largest error.
 */
export function simplifyMeshes({simplifier, ratio, error, weights = SIMPLIFY_WEIGHTS, morphs = SIMPLIFY_MORPHS}, stats = {before: 0, after: 0, error: 0}) {
    return doc => {
        for (const mesh of doc.getRoot().listMeshes()) {
            const prims = mesh.listPrimitives().filter(p => p.getMode() === 4 && p.getIndices())
            if (!prims.length) continue
            const names = mesh.getExtras()?.targetNames ?? []
            const morphIndices = morphs.map(re => names.findIndex(n => re.test(n))).filter(i => i >= 0)
            // one vertex buffer of all primitives
            const counts = prims.map(p => p.getAttribute('POSITION').getCount())
            const offsets = counts.map((_, i) => counts.slice(0, i).reduce((a, b) => a + b, 0))
            const total = counts.reduce((a, b) => a + b, 0)
            const stride = 3 + 2 + morphIndices.length * 3
            const positions = new Float32Array(total * 3), attributes = new Float32Array(total * stride)
            const targetsAll = (prims[0].listTargets().length ? prims[0].listTargets() : []).map(() => new Float32Array(total * 3))
            const indices = []
            prims.forEach((p, pi) => {
                const n = counts[pi], o = offsets[pi]
                const pos = elements(p.getAttribute('POSITION'), n), nor = elements(p.getAttribute('NORMAL'), n), uv = elements(p.getAttribute('TEXCOORD_0'), n)
                const targets = p.listTargets()
                for (let i = 0; i < n; i++) {
                    positions.set(pos[i], (o + i) * 3)
                    const a = (o + i) * stride
                    if (nor) attributes.set(nor[i], a)
                    if (uv) attributes.set(uv[i], a + 3)
                }
                targets.forEach((t, ti) => {
                    const d = t.getAttribute('POSITION')
                    for (let i = 0; i < n; i++) targetsAll[ti].set(d.getElement(i, []), (o + i) * 3)
                })
                morphIndices.forEach((ti, k) => {
                    const d = targets[ti]?.getAttribute('POSITION')
                    if (d) for (let i = 0; i < n; i++) attributes.set(d.getElement(i, []), (o + i) * stride + 5 + k * 3)
                })
                const idx = p.getIndices().getArray()
                for (const v of idx) indices.push(v + o)
            })
            const scale = simplifier.getScale(positions, 3) || 1
            // morph deltas in metres, against positions the simplifier measures relative to the mesh's size
            const attributeWeights = [weights.normal, weights.normal, weights.normal, weights.uv, weights.uv,
                ...morphIndices.flatMap(() => Array(3).fill(weights.morph / scale))]
            const src = new Uint32Array(indices)
            const lock = lockExtremes(positions, targetsAll, src)
            // hair cards, eyelashes and glasses (alpha-blended): their shape is the silhouette of the alpha texture on
            // a few quads, which a collapse cuts or folds, so they stay whole (4 to 9% of an avatar's triangles)
            prims.forEach((p, pi) => {
                if ((p.getMaterial()?.getAlphaMode() ?? 'OPAQUE') !== 'OPAQUE') lock.fill(1, offsets[pi], offsets[pi] + counts[pi])
            })
            const [dst, err] = simplifier.simplifyWithAttributes(src, positions, 3, attributes, stride, attributeWeights, lock,
                Math.floor(ratio * src.length / 3) * 3, error)
            stats.before += src.length / 3
            stats.after += dst.length / 3
            stats.error = Math.max(stats.error, err)
            // back to the primitives: each triangle keeps the primitive of its vertices (seams pair vertices of one side)
            const primOf = v => { let i = offsets.length - 1; while (offsets[i] > v) i--; return i }
            const per = prims.map(() => [])
            for (let t = 0; t < dst.length; t += 3) {
                const pi = primOf(dst[t])
                if (primOf(dst[t + 1]) !== pi || primOf(dst[t + 2]) !== pi) throw new Error(`mesh ${mesh.getName()}: a triangle across two materials after simplifying`)
                per[pi].push(dst[t] - offsets[pi], dst[t + 1] - offsets[pi], dst[t + 2] - offsets[pi])
            }
            prims.forEach((p, pi) => {
                if (!per[pi].length) throw new Error(`mesh ${mesh.getName()}: simplifying removed the primitive of ${p.getMaterial()?.getName()}`)
                const old = p.getIndices()
                p.setIndices(doc.createAccessor().setType('SCALAR').setBuffer(old.getBuffer()).setArray(new Uint32Array(per[pi])))
                if (old.listParents().length === 1) old.dispose()
                compactPrimitive(p)
            })
        }
    }
}

/* ---------- meshopt with the morph normals as floats (ch-bas build.mjs) ---------- */

const MORPH_NORMAL_STEP = 2 ** -10

/**
 * The morph normal deltas rounded to a grid of 2^-10 and zeroed below 1e-3 (export noise), so the floats compress: meshopt
 * at level medium would store them as normalized integers, clamped to [-1, 1], and the raw deltas reach about 2 (a normal
 * that flips): jaw and eyelid normals bent by up to 60 degrees (ch-bas, How the conversion works).
 */
export function roundMorphNormals() {
    return doc => {
        for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) for (const target of prim.listTargets()) {
            const normal = target.getAttribute('NORMAL')
            if (!normal) continue
            const a = normal.getArray().slice()
            for (let i = 0; i < a.length; i += 3) {
                if (Math.hypot(a[i], a[i + 1], a[i + 2]) < NOISE.NORMAL) a[i] = a[i + 1] = a[i + 2] = 0
                else for (let k = i; k < i + 3; k++) a[k] = Math.round(a[k] / MORPH_NORMAL_STEP) * MORPH_NORMAL_STEP
            }
            normal.setArray(a)
        }
    }
}

/**
 * meshopt() with the morph normals left as floats: reorder, quantize (positions 14 bits, normals 10, UVs 12, weights 8;
 * morph positions and UVs too), EXT_meshopt_compression. The quantization volume is the scene's, so every mesh of a file
 * (the face and the static body) gets one transform and the file one set of inverse bind matrices.
 */
export function meshoptKeepMorphNormals(encoder) {
    return async doc => {
        await doc.transform(
            roundMorphNormals(),
            reorder({encoder, target: 'size'}),
            quantize({pattern: /.*/, patternTargets: /^(POSITION|TEXCOORD_\d+)$/, quantizationVolume: 'scene'}),
        )
        doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method: EXTMeshoptCompression.EncoderMethod.QUANTIZE})
    }
}

/* ---------- a file's facts ---------- */

/** Triangles, vertices, the face shape names, the joints and the hashes of the skins (joints and inverse bind matrices) */
export function statsOf(doc) {
    const root = doc.getRoot()
    let triangles = 0, vertices = 0, morphNames = []
    for (const mesh of root.listMeshes()) {
        const names = mesh.getExtras()?.targetNames
        if (Array.isArray(names) && names.length > morphNames.length) morphNames = names
        for (const prim of mesh.listPrimitives()) {
            const pos = prim.getAttribute('POSITION')
            triangles += (prim.getIndices()?.getCount() ?? pos.getCount()) / 3
            vertices += pos.getCount()
        }
    }
    const skins = root.listSkins()
    const skinHashes = [...new Set(skins.map(skinHash))]
    return {triangles, vertices, morphTargets: morphNames.length, morphNames, joints: skins[0]?.listJoints().length ?? 0,
        skins: skinHashes, materials: root.listMaterials().map(m => m.getName()), textures: root.listTextures().length}
}

/** The joints by name and the inverse bind matrices (rounded to 1e-6): equal for skins a skeleton can be shared by */
export function skinHash(skin) {
    const ibm = skin.getInverseBindMatrices()?.getArray() ?? []
    const text = skin.listJoints().map(j => j.getName()).join('|') + '#' + Array.from(ibm, v => Math.round(v * 1e6)).join(',')
    return crypto.createHash('sha256').update(text).digest('hex').slice(0, 16)
}

/* ---------- clips ---------- */

/** Degrees between two unit quaternions (q and -q are one rotation); 4·atan2(|a−b|, |a+b|) stays accurate near 0 (ch-bas loop-seam.mjs) */
export function quatAngleDeg(a, b) {
    const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1
    const diff = Math.hypot(a[0] - s * b[0], a[1] - s * b[1], a[2] - s * b[2], a[3] - s * b[3])
    const sum = Math.hypot(a[0] + s * b[0], a[1] + s * b[1], a[2] + s * b[2], a[3] + s * b[3])
    return 4 * Math.atan2(diff, sum) * 180 / Math.PI
}

const key4 = (v, i) => { const q = [v[4 * i], v[4 * i + 1], v[4 * i + 2], v[4 * i + 3]]; const n = Math.hypot(...q) || 1; return q.map(x => x / n) }

/** Degrees between a quaternion track's last key and its first */
export function rotationSeamDeg(values) {
    const n = values.length / 4
    return n < 2 ? 0 : quatAngleDeg(key4(values, 0), key4(values, n - 1))
}

/** The largest rotation (degrees) of a quaternion track away from its first key */
export function rotationRangeDeg(values) {
    const first = key4(values, 0)
    let worst = 0
    for (let i = 1; i < values.length / 4; i++) worst = Math.max(worst, quatAngleDeg(first, key4(values, i)))
    return worst
}

/** The largest gap between a vector track's last and first key, on the given components */
export function vectorSeam(values, components = [0, 1, 2]) {
    const n = values.length / 3
    return n < 2 ? 0 : Math.max(...components.map(c => Math.abs(values[3 * (n - 1) + c] - values[c])))
}

const mul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
]
const norm4 = q => { const n = Math.hypot(...q) || 1; return q.map(x => x / n) }
/** slerp(identity, q, t) for a unit quaternion with w >= 0 */
function partial(q, t) {
    const half = Math.acos(Math.min(1, Math.max(-1, q[3])))
    const sin = Math.sin(half)
    if (sin < 1e-9) return [q[0] * t, q[1] * t, q[2] * t, 1]
    const k = Math.sin(t * half) / sin
    return norm4([q[0] * k, q[1] * k, q[2] * k, Math.cos(t * half)])
}

/** Frames over which a loop's seam is spread */
export const LOOP_BLEND_FRAMES = 4

/**
 * A quaternion track whose last key is its first: the rotation from the last key to the first is applied in growing parts
 * to the last `frames` keys, so only the seam is spread (ch-bas loop-seam.mjs closeRotationLoop).
 */
export function closeRotationLoop(values, frames = LOOP_BLEND_FRAMES) {
    const out = Float32Array.from(values)
    const n = values.length / 4
    if (n < frames + 2) return out
    const first = key4(values, 0)
    let last = key4(values, n - 1)
    if (first.reduce((s, v, i) => s + v * last[i], 0) < 0) last = last.map(v => -v)
    let fix = norm4(mul(first, [-last[0], -last[1], -last[2], last[3]]))
    if (fix[3] < 0) fix = fix.map(v => -v)
    for (let k = 1; k <= frames; k++) {
        const i = n - 1 - frames + k
        out.set(norm4(mul(partial(fix, k / frames), key4(values, i))), 4 * i)
    }
    const prev = key4(out, n - 2)
    const s = prev.reduce((a, v, i) => a + v * first[i], 0) < 0 ? -1 : 1
    out.set(first.map(v => s * v), 4 * (n - 1))
    return out
}

/** A vector track whose last key matches the first on the given components, the gap spread over the last `frames` keys */
export function closeVectorLoop(values, components = [0, 1, 2], frames = LOOP_BLEND_FRAMES) {
    const out = Float32Array.from(values)
    const n = values.length / 3
    if (n < frames + 2) return out
    for (const c of components) {
        const gap = values[c] - values[3 * (n - 1) + c]
        for (let k = 1; k <= frames; k++) {
            const i = n - 1 - frames + k
            out[3 * i + c] = values[3 * i + c] + gap * k / frames
        }
        out[3 * (n - 1) + c] = values[c]
    }
    return out
}

/**
 * Whether a clip loops: its last frame is its first again, within `maxSeamDeg` on every body bone and `maxSeamM` of the
 * hips (their height only for a clip that travels on the ground, xy), and it doesn't turn (a 90° turn ends elsewhere).
 * ch-bas flagged 25 clips by hand; upstream says nothing, so every clip is measured. A clip of under a second is no loop.
 */
export const LOOP_LIMITS = {maxSeamDeg: 3, maxSeamM: 0.02, maxTurnDeg: 5, minSeconds: 0.5}
export function isLoop({seamDeg, seamM, turnDeg = 0, duration}, limits = LOOP_LIMITS) {
    return duration >= limits.minSeconds && seamDeg <= limits.maxSeamDeg && seamM <= limits.maxSeamM && Math.abs(turnDeg) <= limits.maxTurnDeg
}

/* ---------- a/ folders ---------- */

const utf8 = s => Buffer.from(s.normalize('NFC'), 'utf8')

/**
 * The id of an a/ folder of files on threepipe cloud: the first 8 hex of the sha256 of its manifest, the lines
 * `<path>\t<sha256>\t<size>\n` sorted by the UTF-8 bytes of the path (services/cloud/src/assetFolders.ts manifestOf,
 * cloud PR #327). The files are then at https://files.threepipe.org/a/<id>/<path>.
 */
export function folderId(files) {
    const lines = files.map(f => ({path: f.path.normalize('NFC'), line: `${f.path.normalize('NFC')}\t${f.sha256.toLowerCase()}\t${f.size}\n`}))
        .sort((a, b) => Buffer.compare(utf8(a.path), utf8(b.path)))
    return crypto.createHash('sha256').update(lines.map(l => l.line).join('')).digest('hex').slice(0, 8)
}

export const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex')

/* ---------- catalog rows ---------- */

/** A file's resolution as the catalog writes it: 2k, 1k, 512, 256 */
export const resolutionOf = px => px >= 1024 ? `${px / 1024}k` : String(px)
