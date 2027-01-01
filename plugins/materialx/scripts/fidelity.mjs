#!/usr/bin/env node
/**
 * Renders the MaterialX sample library of MTLX Fidelity (https://github.com/bhouston/mtlx-sample-library) with threepipe
 * and the MaterialX plugin, on the setup of its three.js renderer (https://github.com/bhouston/mtlx-fidelity,
 * packages/renderer-threejs/viewer/src/main.tsx): 512 x 512, ShaderBall.glb normalized to a radius of 2, a 45 degree
 * camera at (0, 0, 5), san_giuseppe_bridge_2k.hdr as environment and background rotated -90 degrees, no tone mapping,
 * sRGB output.
 *
 * Each material gets `beauty/threepipe.png` and `beauty/threepipe.json` (status and logs, the folder contract of
 * fidelity-kit) in the library checkout. With `--compare`, a suite of the selected materials is made in `--out`, with the
 * reference renders (MaterialXView GLSL), the renders of `--with` and threepipe's, and fidelity-kit computes the PSNR and
 * delta images of each against the reference. A summary is printed and written to `<out>/threepipe-summary.json`;
 * `npm run materialx:fidelity:view` opens the suite in the viewer of fidelity-kit. The library is not changed otherwise.
 *
 * Usage (built threepipe and plugin: `npm run build`, then `npm run build` in plugins/materialx):
 *   npm run materialx:fidelity -- [--library .repos/mtlx-sample-library] [--materials <filter>] [--skip-existing]
 *     [--no-render] [--compare] [--out .repos/mtlx-fidelity-threepipe] [--with threejs-current] [--gpu]
 * `--materials` matches the material path below `materials/` (a substring, or a regex as `re:<pattern>`); repeat it
 * or separate filters with commas. `--no-render` compares the renders made before.
 */
import {readFile, writeFile, readdir, stat, access, mkdir, rm, symlink} from 'node:fs/promises'
import {spawn} from 'node:child_process'
import {join, resolve, relative, extname, dirname, sep} from 'node:path'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const SIZE = 512 // REFERENCE_IMAGE_WIDTH, REFERENCE_IMAGE_HEIGHT of mtlx-fidelity
const ENVIRONMENT_ROTATION_DEGREES = -90 // VIEWER_ENVIRONMENT_ROTATION_DEGREES of the three.js renderer
const IDEAL_MESH_SPHERE_RADIUS = 2
// as playwright.config.ts: SwiftShader by default, the GPU with --gpu
const BASE_ARGS = ['--no-sandbox', '--disable-dev-shm-usage']
const SOFTWARE_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
const GPU_ARGS = ['--enable-gpu', '--ignore-gpu-blocklist']
const ORIGIN = 'http://fidelity.threepipe.local'
const RENDERER = 'threepipe'
const FIDELITY_KIT = 'fidelity-kit@2.4.0'

function parseArgs(argv) {
    const args = {
        library: join(repoRoot, '.repos/mtlx-sample-library'), materials: [], skipExisting: false, render: true, compare: false,
        out: join(repoRoot, '.repos/mtlx-fidelity-threepipe'), with: ['threejs-current'], gpu: false,
    }
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i]
        const value = () => {
            const v = argv[++i]
            if (v === undefined) throw new Error(`${a} needs a value`)
            return v
        }
        if (a === '--library') args.library = resolve(value())
        else if (a === '--materials') args.materials.push(...value().split(',').filter(Boolean))
        else if (a === '--skip-existing') args.skipExisting = true
        else if (a === '--no-render') args.render = false
        else if (a === '--compare') args.compare = true
        else if (a === '--out') args.out = resolve(value())
        else if (a === '--with') args.with = value().split(',').filter(Boolean)
        else if (a === '--gpu') args.gpu = true
        else if (a === '--help' || a === '-h') {
            console.log('npm run materialx:fidelity -- [--library <dir>] [--materials <filter>] [--skip-existing] [--no-render] [--compare] [--out <dir>] [--with <renderer,...>] [--gpu]')
            process.exit(0)
        } else throw new Error(`Unknown argument ${a}`)
    }
    return args
}

const exists = p => access(p).then(() => true, () => false)

async function findMaterials(dir) {
    const out = []
    for (const entry of await readdir(dir, {withFileTypes: true})) {
        const p = join(dir, entry.name)
        if (entry.isDirectory()) out.push(...await findMaterials(p))
        else if (entry.name.endsWith('.mtlx')) out.push(p)
    }
    return out
}

function matches(rel, filters) {
    if (!filters.length) return true
    return filters.some(f => f.startsWith('re:') ? new RegExp(f.slice(3)).test(rel) : rel.includes(f))
}

const mimeTypes = {
    '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.map': 'application/json', '.json': 'application/json',
    '.mtlx': 'application/xml', '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream', '.exr': 'application/octet-stream',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.tga': 'application/octet-stream', '.webp': 'image/webp',
}

/** The page: threepipe and the plugin from their builds, one viewer on the setup of the mtlx-fidelity three.js renderer */
const pageHtml = `<!DOCTYPE html>
<html><head><meta charset="utf-8">
<script type="importmap">{"imports": {"threepipe": "/threepipe/index.mjs", "@threepipe/plugin-materialx": "/plugin-materialx/index.mjs"}}</script>
<style>html, body {margin: 0; overflow: hidden; background: #000} #c {width: ${SIZE}px; height: ${SIZE}px; display: block}</style>
</head><body><canvas id="c" width="${SIZE}" height="${SIZE}"></canvas>
<script type="module">
import {ThreeViewer, Box3, Vector3, MathUtils} from 'threepipe'
import {MaterialXPlugin} from '@threepipe/plugin-materialx'

let viewer, meshes = [], originals = []
const frames = async n => {
    for (let i = 0; i < n; i++) {
        viewer.setDirty()
        await new Promise(r => viewer.addEventListener('postFrame', r, {once: true}))
    }
}

/** recenterAndNormalizeModel of the three.js renderer: the hierarchy baked into the geometry, then centred and scaled */
function normalize(model) {
    model.updateMatrixWorld(true)
    model.traverse(o => { if (o.isMesh && o.geometry) o.geometry.applyMatrix4(o.matrixWorld) })
    model.traverse(o => {
        o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); o.quaternion.identity(); o.updateMatrix()
    })
    model.updateMatrixWorld(true)
    const box = new Box3().setFromObject(model)
    if (box.isEmpty()) return
    const radius = box.getSize(new Vector3()).length() * 0.5
    if (radius <= 0) return
    const scale = ${IDEAL_MESH_SPHERE_RADIUS} / radius
    model.scale.setScalar(scale)
    model.position.copy(box.getCenter(new Vector3())).multiplyScalar(-scale)
    model.updateMatrixWorld(true)
}

window.__fidelity = {
    async init({model, hdr}) {
        viewer = new ThreeViewer({
            canvas: document.getElementById('c'), msaa: true, rgbm: false, tonemap: false, zPrepass: false, dropzone: false,
            renderScale: 1, plugins: [MaterialXPlugin],
        })
        const camera = viewer.scene.mainCamera
        camera.controlsMode = ''
        camera.autoNearFar = false
        camera.minNearPlane = 0.05
        camera.maxFarPlane = 1000
        camera.fov = 45
        camera.position.set(0, 0, 5)
        camera.target.set(0, 0, 0)
        camera.setDirty()
        await viewer.setEnvironmentMap(hdr)
        viewer.scene.background = 'environment'
        const rotation = MathUtils.degToRad(${ENVIRONMENT_ROTATION_DEGREES})
        viewer.scene.environmentRotation.set(0, rotation, 0)
        viewer.scene.backgroundRotation.set(0, rotation, 0)
        const root = await viewer.load(model, {autoScale: false, autoCenter: false})
        if (!root) throw new Error('ShaderBall did not load')
        // replicatePrimaryUvToSecondaryUv: texcoord index 1
        root.traverse(o => {
            const uv = o.isMesh && o.geometry?.getAttribute('uv')
            if (uv && !o.geometry.getAttribute('uv1')) o.geometry.setAttribute('uv1', uv.clone())
        })
        normalize(root)
        const named = ['Calibration_Mesh', 'Preview_Mesh'].map(n => root.getObjectByName(n)).filter(o => o?.isMesh)
        if (named.length === 2) meshes = named
        else root.traverse(o => { if (o.isMesh) meshes.push(o) })
        originals = meshes.map(m => m.material)
        await frames(2)
    },
    async render(url) {
        const res = await viewer.load(url)
        const material = Array.isArray(res) ? res.find(m => m?.isMaterial) : res
        if (!material?.isMaterial) throw new Error('no material in the document')
        meshes.forEach((m, i) => {
            m.material = material
            m.renderOrder = material.transparent ? i + 1 : 0
        })
        // the material in the logs: its type, maps and factors, to read a render against
        const maps = Object.keys(material).filter(k => /(^m|M)ap$/.test(k) && material[k]?.isTexture)
        const props = ['color', 'metalness', 'roughness', 'ior', 'specularIntensity', 'specularColor', 'emissive', 'emissiveIntensity',
            'clearcoat', 'sheen', 'transmission', 'iridescence', 'opacity', 'transparent', 'alphaTest']
        const summary = Object.fromEntries(props.filter(k => material[k] !== undefined)
            .map(k => [k, material[k]?.isColor ? material[k].toArray().map(v => +v.toFixed(4)) : typeof material[k] === 'number' ? +material[k].toFixed(4) : material[k]]))
        console.info('material ' + JSON.stringify({type: material.type, maps, ...summary}))
        await frames(3)
        const blob = await viewer.getScreenshotBlob({mimeType: 'image/png'})
        meshes.forEach((m, i) => { m.material = originals[i] })
        material.dispose()
        if (!blob) throw new Error('no screenshot')
        const bytes = new Uint8Array(await blob.arrayBuffer())
        let s = ''
        for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
        return {png: btoa(s), generated: !!material.userData?._materialX?.document}
    },
}
window.__fidelityReady = true
</script></body></html>`

async function main() {
    const args = parseArgs(process.argv.slice(2))
    const materialsDir = join(args.library, 'materials')
    const viewerDir = join(args.library, 'viewer')
    if (!await exists(materialsDir) || !await exists(join(viewerDir, 'ShaderBall.glb'))) {
        throw new Error(`No MTLX Fidelity sample library at ${args.library}. Clone it:\n  git clone --depth 1 https://github.com/bhouston/mtlx-sample-library.git ${relative(process.cwd(), args.library) || args.library}`)
    }
    const builds = {threepipe: join(repoRoot, 'dist'), 'plugin-materialx': join(repoRoot, 'plugins/materialx/dist')}
    for (const [name, dir] of Object.entries(builds)) {
        if (!await exists(join(dir, 'index.mjs'))) throw new Error(`${name} is not built: ${join(dir, 'index.mjs')} is missing`)
    }

    const all = (await findMaterials(materialsDir)).sort()
    const selected = all.filter(p => matches(relative(materialsDir, p).split(sep).join('/'), args.materials))
    console.log(`${selected.length} of ${all.length} materials`)
    if (args.render) await render(args, selected, builds)
    if (args.compare) await compare(args, selected.map(p => relative(materialsDir, dirname(p)).split(sep).join('/')))
}

async function render(args, selected, builds) {
    const materialsDir = join(args.library, 'materials')
    const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
    const browser = await chromium.launch({...executablePath ? {executablePath} : {}, args: [...BASE_ARGS, ...args.gpu ? GPU_ARGS : SOFTWARE_ARGS]})
    const context = await browser.newContext({viewport: {width: SIZE, height: SIZE}, deviceScaleFactor: 1})
    const page = await context.newPage()
    let logs = []
    page.on('console', m => {
        if (m.text().includes('GL Driver Message')) return // performance notes of the driver (ReadPixels stalls)
        logs.push({level: m.type() === 'error' ? 'error' : m.type() === 'warning' ? 'warning' : 'info', source: 'browser', message: m.text()})
    })
    page.on('pageerror', e => logs.push({level: 'error', source: 'browser', message: e.message}))
    await page.route(`${ORIGIN}/**`, async route => {
        const path = decodeURIComponent(new URL(route.request().url()).pathname)
        if (path === '/' || path === '/index.html') return route.fulfill({body: pageHtml, contentType: 'text/html'})
        const [, root, ...rest] = path.split('/')
        const base = builds[root] ?? (root === 'library' ? args.library : undefined)
        const file = base && resolve(base, ...rest)
        if (!file || !file.startsWith(base) || !await exists(file) || !(await stat(file)).isFile()) return route.fulfill({status: 404, body: 'not found'})
        return route.fulfill({body: await readFile(file), contentType: mimeTypes[extname(file).toLowerCase()] ?? 'application/octet-stream'})
    })
    await page.goto(`${ORIGIN}/`)
    await page.waitForFunction(() => window.__fidelityReady === true)
    await page.evaluate(o => window.__fidelity.init(o), {model: `${ORIGIN}/library/viewer/ShaderBall.glb`, hdr: `${ORIGIN}/library/viewer/san_giuseppe_bridge_2k.hdr`})

    const counts = {success: 0, error: 0, skipped: 0}
    for (const [i, mtlx] of selected.entries()) {
        const rel = relative(args.library, mtlx).split(sep).join('/')
        const out = join(dirname(mtlx), 'beauty')
        const png = join(out, `${RENDERER}.png`)
        if (args.skipExisting && await exists(png)) {
            counts.skipped++
            continue
        }
        logs = []
        const started = Date.now()
        let result
        try {
            result = await page.evaluate(url => window.__fidelity.render(url), `${ORIGIN}/library/${rel}`)
        } catch (e) {
            result = {error: String(e?.message ?? e).replace(/^page\.evaluate: /, '').split('\n')[0]}
        }
        await mkdir(out, {recursive: true})
        const error = result.error ?? logs.find(l => l.level === 'error')?.message ?? null
        if (result.png) await writeFile(png, Buffer.from(result.png, 'base64'))
        await writeFile(join(out, `${RENDERER}.json`), JSON.stringify({rendererName: RENDERER, status: error ? 'error' : 'success', error, logs}, null, 2) + '\n')
        counts[error ? 'error' : 'success']++
        console.log(`[${i + 1}/${selected.length}] ${error ? 'error' : 'ok'} ${relative(materialsDir, mtlx)} ${Date.now() - started}ms${result.generated ? ' (generated GLSL)' : ''}${error ? ': ' + error.slice(0, 200) : ''}`)
    }
    await browser.close()
    console.log(`done: ${counts.success} rendered, ${counts.error} errors, ${counts.skipped} skipped`)
}

const run = (cmd, cmdArgs) => new Promise((res, rej) => {
    spawn(cmd, cmdArgs, {stdio: 'inherit'}).on('exit', code => code === 0 ? res() : rej(new Error(`${cmd} ${cmdArgs.join(' ')} exited with ${code}`)))
})

/** A fidelity-kit suite of the materials (paths below `materials/`) with the reference, `--with` and threepipe */
async function compare(args, materials) {
    const config = JSON.parse(await readFile(join(args.library, 'materials/fidelity.json'), 'utf8'))
    const reference = config.renderers.find(r => r.reference)
    if (!reference) throw new Error('No reference renderer in fidelity.json')
    const renderers = [reference, ...config.renderers.filter(r => !r.reference && args.with.includes(r.id)),
        {id: RENDERER, label: 'threepipe', category: 'rasterizer'}]
    await rm(args.out, {recursive: true, force: true})
    await mkdir(args.out, {recursive: true})
    await writeFile(join(args.out, 'fidelity.json'), JSON.stringify({...config, title: `${config.title} (threepipe)`, renderers}, null, 2) + '\n')
    for (const m of materials) {
        const src = join(args.library, 'materials', m, 'beauty')
        if (!await exists(src)) continue
        const dst = join(args.out, m, 'beauty')
        await mkdir(dst, {recursive: true})
        for (const f of await readdir(src)) {
            if (renderers.some(r => f.startsWith(r.id + '.')) && /\.(avif|webp|png|jpe?g|json)$/.test(f)) await symlink(join(src, f), join(dst, f))
        }
    }
    await run('npx', ['-y', FIDELITY_KIT, 'process', args.out, '--quiet'])

    // PSNR (dB, over RGB 0-255) of each renderer against the reference, per material
    const {metrics} = JSON.parse(await readFile(join(args.out, 'index.json'), 'utf8'))
    const byMaterial = {}
    for (const [key, value] of Object.entries(metrics)) {
        const [material, file] = key.split('/beauty/')
        const renderer = file.split('.vs-')[0]
        ;(byMaterial[material] ??= {})[renderer] = value.psnr ?? Infinity
    }
    const stats = values => {
        const v = values.filter(Number.isFinite).sort((a, b) => a - b)
        return v.length ? {count: values.length, mean: +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2), median: +v[Math.floor(v.length / 2)].toFixed(2)} : {count: values.length}
    }
    const groups = [...new Set(Object.keys(byMaterial).map(m => m.split('/')[0]))].sort()
    const summary = {reference: reference.id, renderers: {}, groups: {}, materials: byMaterial}
    for (const r of renderers.slice(1)) {
        const all = Object.values(byMaterial).filter(d => r.id in d).map(d => d[r.id])
        summary.renderers[r.id] = stats(all)
        for (const g of groups) (summary.groups[g] ??= {})[r.id] = stats(Object.entries(byMaterial).filter(([m, d]) => m.startsWith(g + '/') && r.id in d).map(([, d]) => d[r.id]))
    }
    await writeFile(join(args.out, 'threepipe-summary.json'), JSON.stringify(summary, null, 2) + '\n')
    console.log(`\nPSNR against ${reference.id} (dB, higher is closer)`)
    console.table(Object.fromEntries(Object.entries(summary.renderers).map(([r, s]) => [r, s])))
    console.table(Object.fromEntries(groups.flatMap(g => Object.entries(summary.groups[g]).map(([r, s]) => [`${g} ${r}`, s]))))
    const other = args.with.find(r => renderers.some(x => x.id === r))
    const worst = Object.entries(byMaterial).filter(([, d]) => RENDERER in d)
        .map(([m, d]) => ({material: m, threepipe: +d[RENDERER].toFixed(2), ...other && other in d ? {[other]: +d[other].toFixed(2), delta: +(d[RENDERER] - d[other]).toFixed(2)} : {}}))
        .sort((a, b) => (a.delta ?? a.threepipe) - (b.delta ?? b.threepipe)).slice(0, 25)
    console.log(other ? `Furthest behind ${other}:` : 'Lowest:')
    console.table(worst)
    console.log(`Suite: ${relative(process.cwd(), args.out) || args.out}. View: npm run materialx:fidelity:view`)
}

main().catch(e => {
    console.error(e.message ?? e)
    process.exit(1)
})
