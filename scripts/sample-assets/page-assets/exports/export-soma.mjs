// Exports the SOMA wooden mannequin of three-motionbricks (Apache-2.0, https://github.com/repalash/three-motionbricks,
// the character of its park demo) as a GLB: exports/soma-page.ts imports SOMAMannequin from the checkout given with
// --src, builds it with its defaults in headless Chromium, and threepipe exports it; the file is read back and checked.
//
//   git clone --depth 1 https://github.com/repalash/three-motionbricks .repos/three-motionbricks
//   npm run assets -- export-soma --src .repos/three-motionbricks --out <dir> [--index <exports.json>] [--pw /tmp/pw] [--shots]
//
// Writes <out>/soma-mannequin.glb and its entry in --index (default <out>/exports.json; other entries there are kept).
// --shots: a look at the file loaded back (<out>/shots/soma-mannequin.png, software GL).
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {parseArgs} from 'node:util'
import {bundlePage, exportAll, openPage, shootAll} from './page.mjs'
import {verifyGLB} from './verify.mjs'

const {values: args} = parseArgs({options: {
    src: {type: 'string'},
    out: {type: 'string'},
    index: {type: 'string'},
    pw: {type: 'string', default: '/tmp/pw'},
    shots: {type: 'boolean', default: false},
}})
if (!args.src || !args.out) throw new Error('--src <three-motionbricks checkout> and --out <dir> are needed')
const src = path.resolve(args.src)
const out = path.resolve(args.out)
if (!fs.existsSync(path.join(src, 'src/SOMAMannequin.ts'))) throw new Error(`no src/SOMAMannequin.ts in ${src}`)

const git = (...a) => { try { return execFileSync('git', ['-C', src, ...a], {stdio: ['ignore', 'pipe', 'ignore']}).toString().trim() } catch { return null } }
const commit = git('rev-parse', 'HEAD')
const dirty = git('status', '--porcelain', '--', 'src')

console.log(`three-motionbricks from ${src} at ${commit ?? 'unknown commit'}${dirty ? ' (with local changes)' : ''}`)
console.log('bundling the page...')
const bundle = await bundlePage(path.join(import.meta.dirname, 'soma-page.ts'), {'@motionbricks': path.join(src, 'src')})
const {page, close} = await openPage(bundle, args.pw)
let results
try {
    results = await exportAll(page, ['soma-mannequin'], out)
    if (args.shots) await shootAll(page, results, path.join(out, 'shots'))
} finally {
    await close()
    fs.rmSync(bundle, {recursive: true, force: true})
}

const NOTES = [
    'Rigid, not skinned: as SOMAMannequin builds it, one node per joint of NVIDIA\'s SOMA skeleton (77 joints, named as in soma_base_skel_minimal_no_root.usd: Hips, Spine1 ... RightToeEnd) in a parent hierarchy, with the capsules, spheres and boxes parented to the joints they follow. Rotating a joint node poses the figure; there is no glTF skin (no bones, no weights), so engines see a node hierarchy rather than a skeleton.',
    'In the SOMA reference pose (SOMA_SKELETON.reference, the pose the parts are built in), the root (Hips) at its reference height; Y up, metres, facing +Z as in SOMA model space. The park shows it animated by the MotionBricks model (its rest pose is SOMA_BRICKS.rest[0]); no animation is in the file.',
    'Two MeshStandardMaterials as the code makes them (body #f4f2ee roughness 0.55, joints/hands/feet #16171a roughness 0.45), exported as glTF PBR.',
]
const index = path.resolve(args.index ?? path.join(out, 'exports.json'))
const prev = fs.existsSync(index) ? JSON.parse(fs.readFileSync(index, 'utf8')) : []
const entries = new Map(prev.map(e => [e.name, e]))
let failed = 0
for (const r of results) {
    const source = {repo: 'repalash/three-motionbricks', private: false, commit, dirty: !!dirty, file: 'src/SOMAMannequin.ts (src/SOMASkeleton.ts)', function: 'new SOMAMannequin() (defaults)', params: r.info ?? null}
    if (r.error) {
        failed++
        entries.set(r.name, {name: r.name, label: 'SOMA wooden mannequin', file: null, error: r.error, source, notes: NOTES})
        continue
    }
    const v = await verifyGLB(r.file)
    // the joints are nodes: all 77 names must be in the file
    const names = new Set(v.allNodeNames)
    const missing = (r.info?.jointNames ?? []).filter(n => !names.has(n))
    v.jointNodes = (r.info?.jointNames ?? []).length - missing.length
    v.missingJoints = missing
    if (missing.length) v.ok = false
    if (!v.ok) failed++
    console.log(`  ${r.name}: ${v.ok ? 'ok' : 'NOT OK'}, ${v.triangles} triangles, ${v.meshes} meshes, ${v.materials} materials, size ${v.size?.join(' x ')} m, ` +
        `${v.jointNodes} joint nodes${missing.length ? ` (missing ${missing.join(', ')})` : ''}, validator ${v.validator.errors} errors / ${v.validator.warnings} warnings`)
    delete v.allNodeNames
    entries.set(r.name, {
        name: r.name, label: 'SOMA wooden mannequin', file: path.relative(path.dirname(index), r.file), bytes: r.bytes,
        triangles: v.triangles, meshes: v.meshes, materials: v.materials, bounds: v.bounds, verify: v, source, notes: NOTES, license: 'Apache-2.0',
    })
}
fs.mkdirSync(path.dirname(index), {recursive: true})
fs.writeFileSync(index, JSON.stringify([...entries.values()], null, 2))
console.log(`${results.length - failed}/${results.length} exported and verified; list: ${index}`)
process.exit(failed ? 1 : 0)
