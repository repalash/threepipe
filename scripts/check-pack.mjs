// Checks a pack before it is handed over, and takes pictures of it for a person to judge:
//
//   npm run check-pack -- <folder>                 the folder with its pack.json (and, built, its modules): packs/dist/forest-wood
//     --look <folder>   the look of the second pictures (default packs/dist/painted)
//     --out <folder>    where the pictures go (default tmp/check-pack/<name>)
//     --no-pictures     only the checks
//
// It runs in a browser with the built threepipe and @threepipe/plugin-packs (`npm run build`, then `npm run build` in
// plugins/packs), as a game does. It ends with code 1 when a check fails. The checks are in plugins/packs/src/checkPack.ts.
import http from 'node:http'
import {existsSync, mkdirSync, readFileSync, statSync} from 'node:fs'
import {extname, join, relative, resolve, sep} from 'node:path'
import {parseArgs} from 'node:util'

const root = resolve(import.meta.dirname, '..')
const {values, positionals} = parseArgs({allowPositionals: true, options: {look: {type: 'string', default: join(root, 'packs/dist/painted')}, out: {type: 'string'}, 'no-pictures': {type: 'boolean'}}})
const folder = positionals[0] && resolve(positionals[0]), look = resolve(values.look)
const stop = message => {
    console.error(message)
    process.exit(1)
}
if (!folder) stop('Which pack? npm run check-pack -- <folder with a pack.json>')
if (!existsSync(join(folder, 'pack.json'))) stop(`There is no pack.json in ${folder}`)
for (const [file, how] of [['dist/index.mjs', 'npm run build'], ['plugins/packs/dist/index.mjs', 'npm run build --prefix plugins/packs']]) if (!existsSync(join(root, file))) stop(`${file} is not built: ${how}`)

const TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg'}
const PAGE = `<!DOCTYPE html><script type="importmap">{"imports": {"threepipe": "/repo/dist/index.mjs", "@threepipe/plugin-packs": "/repo/plugins/packs/dist/index.mjs"}}</script>
<style>body{margin:0}#v{width:960px;height:600px}canvas{width:100%;height:100%;display:block}</style><div id="v"><canvas id="c"></canvas></div>`
const serve = {'/repo/': root, '/pack/': folder, '/look/': look}
const server = http.createServer((request, response) => {
    const url = decodeURIComponent(request.url.split('?')[0])
    if (url === '/') return response.setHeader('content-type', 'text/html').end(PAGE)
    const [at, dir] = Object.entries(serve).find(([k]) => url.startsWith(k)) ?? [], file = at && join(dir, url.slice(at.length))
    if (!file || relative(dir, file).startsWith('..' + sep) || !existsSync(file) || !statSync(file).isFile()) return response.writeHead(404).end()
    response.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream').end(readFileSync(file))
})
await new Promise(r => server.listen(0, '127.0.0.1', r))

const {chromium} = await import('playwright').catch(() => import('@playwright/test'))
const browser = await chromium.launch({args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], ...existsSync('/opt/pw-browsers/chromium') ? {executablePath: '/opt/pw-browsers/chromium'} : {}})
let code = 0
try {
    const page = await browser.newPage({viewport: {width: 960, height: 600}})
    page.on('pageerror', e => console.log('  page error: ' + e.message))
    page.on('console', m => { if (m.type() === 'warning' && /^(forest-wood|PackPlugin|.*did not load)/.test(m.text())) console.log('  ' + m.text()) })
    await page.goto(`http://127.0.0.1:${server.address().port}/`)
    const {name, label, version, type, findings, items, error} = await page.evaluate(async() => {
        const tp = await import('threepipe'), packs = await import('@threepipe/plugin-packs')
        const viewer = new tp.ThreeViewer({canvas: document.getElementById('c'), msaa: true, renderScale: 1, plugins: [packs.PackPlugin]})
        const plugin = viewer.getPlugin(packs.PackPlugin), generators = viewer.getPlugin('RuntimeGeneratorPlugin')
        Object.assign(window, {tp, viewer, plugin})
        try {
            const manifest = packs.parsePack(await (await fetch('/pack/pack.json')).text()), {name, label, version, type} = manifest
            if (type === 'look') return {name, label, version, type, findings: [], items: []}
            await plugin.add('/pack/')
            const findings = await packs.checkPack(manifest, {
                viewer, module: async file => generators.module('/pack/' + file),
                model: async file => viewer.import('/pack/' + file),
            })
            return {name, label, version, type, findings, items: Object.keys(manifest.items)}
        } catch (e) {
            return {error: e.message}
        }
    })
    if (error) {
        console.log('✗ ' + error)
        code = 1
    } else {
        console.log(`${label} ${version} (${type} ${name})`)
        // the same fault at many settings is one line
        const groups = new Map()
        for (const f of findings) {
            const key = [f.item, f.level, f.check, f.message.replace(/-?\d+(\.\d+)?/g, '#')].join('|')
            groups.has(key) ? groups.get(key).more.push(f.at) : groups.set(key, {...f, more: []})
        }
        for (const item of items) {
            const own = [...groups.values()].filter(f => f.item === item)
            if (!own.length) console.log('✓ ' + item)
            for (const f of own) console.log(`${f.level === 'error' ? '✗' : '!'} ${item}: ${f.message} (${f.at}${f.more.length ? `, and ${f.more.length} more` : ''})`)
        }
        if (type === 'look') console.log('✓ its pack.json')
        if (findings.some(f => f.level === 'error')) code = 1
        if (!values['no-pictures'] && items.length) {
            const out = resolve(values.out ?? join(root, 'tmp/check-pack', name))
            mkdirSync(out, {recursive: true})
            await page.evaluate(async() => {
                // a neutral place: daylight, a pale ground, a person's height to compare with
                const sun = new tp.DirectionalLight2(0xfff1dc, 5)
                sun.castShadow = true
                sun.shadow.mapSize.set(2048, 2048)
                sun.shadow.bias = -0.0005
                viewer.scene.addObject(sun)
                viewer.scene.addObject(new tp.HemisphereLight2(0xdbe9ff, 0x8a7f66, 2.4))
                viewer.scene.backgroundColor = new tp.Color('#c9d6de')
                const ground = new tp.Mesh2(new tp.PlaneGeometry(400, 400), new tp.PhysicalMaterial({color: '#b9b2a0', roughness: 1}))
                ground.rotation.x = -Math.PI / 2
                ground.receiveShadow = true
                viewer.scene.addObject(ground)
                Object.assign(window, {sun, ground})
            })
            for (const item of items) for (const [as, url] of [['own', undefined], ['dressed', '/look/']]) {
                await page.evaluate(async([name, url]) => {
                    await plugin.setLook(url)
                    window.shown?.dispose()
                    const o = window.shown = await plugin.make(name), box = new tp.Box3().setFromObject(o), size = box.getSize(new tp.Vector3()), c = box.getCenter(new tp.Vector3()), r = size.length() / 2
                    // what hangs over a gap or goes into the ground is seen without it
                    ground.visible = box.min.y > -r * 0.05 || plugin.items[name].sinks === undefined
                    sun.position.set(c.x + r * 1.6, c.y + r * 2.6, c.z + r * 1.8)
                    sun.lookAt(c)
                    Object.assign(sun.shadow.camera, {left: -r * 1.3, right: r * 1.3, top: r * 1.3, bottom: -r * 1.3, near: r * 0.1, far: r * 8})
                    sun.shadow.camera.updateProjectionMatrix()
                    const camera = viewer.scene.mainCamera, d = r / Math.tan(camera.fov * Math.PI / 360) * 0.76
                    camera.position.set(c.x + d * 0.42, c.y + d * 0.36, c.z + d * 0.84)
                    camera.target.copy(c)
                    camera.setDirty()
                    viewer.renderManager.resetShadows()
                    viewer.setDirty()
                }, [name + '/' + item, url])
                await page.waitForTimeout(700)
                await page.screenshot({path: join(out, `${item}-${as}.png`)})
            }
            console.log(`Pictures, in its own materials and dressed as ${look.split(sep).at(-1)}: ${relative(process.cwd(), out)}`)
        }
    }
} finally {
    await browser.close()
    server.close()
}
process.exit(code)
