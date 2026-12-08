// PROTOTYPE (2026-12-05): checks built generator modules in Node (no rendering): each loads, builds with its defaults,
// every preset and a few parameter changes; geometry is finite; the same parameters and seed give the same geometry
// (a hash), another seed changes it. Plan: issues/open/catalog-generators-plan-2026-12-05.md.
//
//   THREEPIPE_DIST=<threepipe dist/index.mjs> node scripts/check-generators.mjs <out dir> [name regex]
//
// Prints one line per module: name, triangles per level, the geometry hash, build ms; problems after it. Exit code 1
// when a module fails.
import fs from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'

const [out, filter] = process.argv.slice(2)
if (!out || !process.env.THREEPIPE_DIST) throw new Error('usage: THREEPIPE_DIST=<dist/index.mjs> check-generators.mjs <out dir> [name regex]')

// just enough of a browser for threepipe's ES build to import and for canvas sprites to be drawn into nothing
const g = globalThis
const stub = () => new Proxy(function() {}, {
    get: (t, k) => k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : k in t ? t[k] : stub(),
    apply: () => stub(), construct: () => stub(), set: () => true,
})
g.window = g
g.self = g
g.ImageData = class ImageData { constructor(d, w, h) { this.data = d; this.width = w; this.height = h ?? d.length / 4 / w } }
g.document = {createElement: () => ({width: 1, height: 1, style: {}, getContext: () => stub(), addEventListener() {}, toDataURL: () => ''}), createElementNS: () => stub(), body: stub(), addEventListener() {}, head: stub()}
g.navigator ??= {userAgent: 'node'}
for (const k of ['HTMLCanvasElement', 'HTMLImageElement', 'HTMLVideoElement', 'ImageBitmap', 'OffscreenCanvas']) g[k] ??= class {}
g.requestAnimationFrame = f => setTimeout(f, 16)
g.cancelAnimationFrame = clearTimeout
g.localStorage = {getItem: () => null, setItem() {}, removeItem() {}}
g.matchMedia = () => ({matches: false, addEventListener() {}, removeEventListener() {}})
g.addEventListener = () => {}
g.removeEventListener = () => {}

const threepipe = await import(pathToFileURL(path.resolve(process.env.THREEPIPE_DIST)).href)
g.__threepipeGenerators = {threepipe}

/** A hash of every mesh's geometry under the object (positions, normals, index, colours) and the material names. */
function hashObject(object) {
    const h = createHash('sha1')
    object.traverse(o => {
        if (!o.geometry) return
        h.update(o.name + '|' + (o.material?.name ?? ''))
        for (const k of ['position', 'normal', 'color', 'grain', 'uv']) {
            const a = o.geometry.attributes[k]
            if (a) h.update(Buffer.from(a.array.buffer, a.array.byteOffset, a.array.byteLength))
        }
        const i = o.geometry.index
        if (i) h.update(Buffer.from(i.array.buffer, i.array.byteOffset, i.array.byteLength))
    })
    return h.digest('hex').slice(0, 12)
}

function inspect(object) {
    const levels = [], problems = []
    const lod = object.isLOD ? object : null
    const roots = lod ? lod.levels.map(l => l.object) : [object]
    for (const r of roots) {
        let tris = 0
        r.traverse(o => {
            if (!o.geometry) return
            const p = o.geometry.attributes.position
            for (let i = 0; i < p.array.length; i++) if (!Number.isFinite(p.array[i])) { problems.push(`${o.name}: non-finite position`); break }
            const n = o.geometry.attributes.normal
            if (n) for (let i = 0; i < n.count; i++) {
                const l = Math.hypot(n.getX(i), n.getY(i), n.getZ(i))
                if (!Number.isFinite(l)) { problems.push(`${o.name}: non-finite normal`); break }
            }
            tris += (o.geometry.index ? o.geometry.index.count : p.count) / 3
        })
        levels.push(tris)
    }
    const box = new threepipe.Box3().setFromObject(object)
    return {levels, problems, size: box.isEmpty() ? [0, 0, 0] : box.getSize(new threepipe.Vector3()).toArray().map(v => +v.toFixed(2))}
}

const files = fs.readdirSync(out).filter(f => f.endsWith('.js') && (!filter || new RegExp(filter).test(f))).sort()
// ISOLATE=1: each module in its own process, so a model that uses another family's material keys without registering
// them fails here (in one process an earlier model may have registered them)
if (process.env.ISOLATE) {
    const {spawnSync} = await import('node:child_process')
    let bad = 0
    for (const f of files) {
        const r = spawnSync(process.execPath, [new URL(import.meta.url).pathname, out, '^' + f.replace(/[.]/g, '\\.') + '$'], {env: {...process.env, ISOLATE: ''}, encoding: 'utf8'})
        process.stdout.write(r.stdout + r.stderr)
        if (r.status !== 0 || /\n\s+! /.test(r.stdout)) bad++
    }
    process.exit(bad ? 1 : 0)
}
let failed = 0
for (const f of files) {
    const name = f.replace(/\.js$/, '')
    const issues = []
    try {
        const mod = await import(pathToFileURL(path.resolve(out, f)).href)
        const info = mod.generator
        if (!info?.params || typeof mod.generate !== 'function') throw new Error('not a generator')
        const defaults = Object.fromEntries(Object.entries(info.params).map(([k, s]) => [k, s.default]))
        for (const [k, s] of Object.entries(info.params)) {
            if (!s.doc) issues.push(`param ${k}: no doc`)
            if (s.type === 'number' && (s.min === undefined || s.max === undefined)) issues.push(`param ${k}: no range`)
            if (s.type === 'color' && !/^#[0-9a-f]{6}$/.test(String(s.default))) issues.push(`param ${k}: colour default ${s.default}`)
            if (s.options && !s.options.includes(s.default)) issues.push(`param ${k}: default not an option`)
            if (s.type === 'number' && (s.default < s.min || s.default > s.max)) issues.push(`param ${k}: default out of range`)
        }
        for (const [pn, pv] of Object.entries(info.presets ?? {})) for (const k of Object.keys(pv)) if (!(k in info.params)) issues.push(`preset ${pn}: unknown param ${k}`)
        // conventions (threepipe-webgi props/README.md): docs, angles in degrees, counts as integers, colour names
        if (info.doc && !/^(A|An) .*\.$/.test(info.doc.trim())) issues.push('doc: one sentence "A ..." ending with a full stop')
        for (const [k, s] of Object.entries(info.params)) {
            if (s.doc && !/^[A-Z0-9].*\.$/.test(s.doc.trim())) issues.push(`param ${k}: doc should start with a capital and end with a full stop`)
            if (s.type === 'number' && /(angle|pitch|lean|tilt|yaw|open|phase|twist)$/i.test(k) && s.max !== undefined && s.max <= 6.3 && !/\(0\.\.1\)|share|fraction/i.test(s.doc ?? '')) issues.push(`param ${k}: an angle in degrees? (max ${s.max})`)
            if (s.type === 'color' && !/Color$/.test(k)) issues.push(`param ${k}: a colour parameter's name ends in Color`)
            if (/storey/i.test(k)) issues.push(`param ${k}: floors, not storeys`)
        }
        const build = async(params, seed = 1) => {
            const t = performance.now()
            const r = await mod.generate({params: {...defaults, ...params}, seed})
            const ms = performance.now() - t
            const res = {hash: hashObject(r.object), ms, ...inspect(r.object)}
            // a coloured material instance (name with '#') is the result's own: dispose must release it
            const coloured = new Set()
            r.object.traverse(o => { if (o.material?.name?.includes('#')) coloured.add(o.material) })
            const disposed = new Set()
            for (const m of coloured) m.addEventListener('dispose', () => disposed.add(m))
            r.dispose()
            res.leaked = [...coloured].filter(m => !disposed.has(m)).map(m => m.name)
            const pr = r.object.userData?.prop
            if (pr?.lodDistances?.length && pr.bounds) {
                const d = Math.hypot(...pr.bounds.max.map((v, i) => v - pr.bounds.min[i]))
                if (d > 0) res.lodRatio = pr.lodDistances[0] / d
            }
            return res
        }
        const a = await build({})
        const b = await build({})
        const c = await build({}, 7)
        if (a.hash !== b.hash) issues.push('not deterministic: same params and seed, different geometry')
        if (a.leaked.length) issues.push('coloured materials not disposed: ' + a.leaked.slice(0, 3).join(', '))
        // LOD distances scaled to the model: the first switch between 0.4 and 12 bounding diagonals
        if (a.lodRatio !== undefined && (a.lodRatio < 0.4 || a.lodRatio > 12)) issues.push(`LOD 1 at ${a.lodRatio.toFixed(2)} bounding diagonals (expected 0.4-12)`)
        if (a.problems.length) issues.push(...a.problems.slice(0, 4))
        if (a.levels.some(t => t === 0)) issues.push('an empty level')
        const seedNote = a.hash === c.hash ? ' (seed 7 same geometry)' : ''
        // each preset, low and high detail, one level, and each slot colour builds
        const variants = {...Object.fromEntries(Object.entries(info.presets ?? {}).map(([k, v]) => ['preset ' + k, v])),
            'detail 0.25': {detail: 0.25}, 'detail 2': {detail: 2}, 'lods 1': {lods: 1}}
        for (const [k, s] of Object.entries(info.params)) {
            if (s.type === 'color') variants[k] = {[k]: '#3366aa'}
            // every material a slot offers (a key from another family must be registered by the model itself)
            if (s.options && /Material$/.test(k)) for (const o of s.options) { if (o !== s.default) variants[k + ' ' + o] = {[k]: o} }
            else if (s.options && s.options.length > 1) variants[k + ' ' + s.options.at(-1)] = {[k]: s.options.at(-1)}
        }
        const vs = []
        for (const [vn, vp] of Object.entries(variants)) {
            try {
                const v = await build(vp)
                if (v.problems.length) issues.push(`${vn}: ${v.problems[0]}`)
                if (vn === 'lods 1' && v.levels.length !== 1) issues.push('lods 1 gave ' + v.levels.length + ' levels')
                if (vn.startsWith('preset ') && v.hash === a.hash && Object.keys(vp).some(k => vp[k] !== defaults[k])) issues.push(`${vn}: same geometry as the default`)
                vs.push(`${vn} ${v.levels[0]}`)
            } catch (e) {
                issues.push(`${vn}: ${e.message}`)
            }
        }
        console.log(`${name}: tris ${a.levels.join('/')} size ${a.size.join('x')} hash ${a.hash} ${a.ms.toFixed(0)} ms${seedNote}`)
        if (process.env.VERBOSE) console.log('   ', vs.join('; '))
    } catch (e) {
        issues.push('FAILED: ' + (e.stack || e.message).split('\n').slice(0, 4).join(' | '))
        failed++
    }
    for (const i of issues) console.log(`   ! ${name}: ${i}`)
}
process.exit(failed ? 1 : 0)
