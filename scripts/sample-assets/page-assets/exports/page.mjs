// Shared by the export scripts of code-built game assets (export-peaks.mjs, export-soma.mjs): bundles a page script
// (a .ts next to this file) with Vite's build API against this checkout's threepipe source (src/, as the examples are
// served), opens it in headless Chromium (software GL: the builders only need a WebGL context, nothing is looked at)
// and runs its window.__export(names): each asset built by its game's own code and exported by threepipe as a GLB.
// The game's source is not copied: the page imports it from the checkout given to the script, through `aliases`.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {createRequire} from 'node:module'
import {build} from 'vite'
import {glsl} from '../../../vite-utils.mjs'

const repo = path.resolve(import.meta.dirname, '../../../..')

/**
 * Bundles `entry` (a page script) into a temporary folder: threepipe from src/, three from node_modules, the game's
 * modules through `aliases` (prefix → folder or file). `glslRoots`: folders whose .glsl files are imported.
 */
export async function bundlePage(entry, aliases, glslRoots = []) {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-page-export-'))
    try {
        await build({
            configFile: false,
            root: path.dirname(entry),
            logLevel: 'error',
            mode: 'production',
            define: {'process.env.NODE_ENV': '"production"'},
            resolve: {
                alias: {
                    ...aliases,
                    'three': path.join(repo, 'node_modules/three/'),
                    'threepipe': path.join(repo, 'src/index.ts'),
                },
            },
            // rollup-plugin-glsl filters relative to the working directory: absolute globs for every root
            plugins: [glsl({include: [path.join(repo, 'src/**/*.glsl'), ...glslRoots.map(r => path.join(r, '**/*.glsl'))]})],
            build: {
                outDir,
                emptyOutDir: true,
                target: 'es2022',
                minify: false,
                sourcemap: false,
                modulePreload: false,
                chunkSizeWarningLimit: 100_000,
                rollupOptions: {input: entry, output: {format: 'es', entryFileNames: 'entry.js', chunkFileNames: '[name]-[hash].js'}},
            },
        })
    } catch (e) {
        fs.rmSync(outDir, {recursive: true, force: true})
        throw e
    }
    return outDir
}

const PAGE = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>export</title></head><body style="margin:0">' +
    '<canvas id="mcanvas" style="width:640px;height:480px;display:block"></canvas>' +
    '<script type="module" src="./entry.js"></script></body></html>'

/**
 * Opens the bundle in headless Chromium (Playwright from `pw`, as the other catalog scripts) on a made-up origin served
 * from the folder; other requests (texture downloads the builders make) go to the network. Returns {page, close}.
 */
export async function openPage(bundleDir, pw = '/tmp/pw', log = console.log) {
    const {chromium} = createRequire(import.meta.url)(path.resolve(pw, 'node_modules/playwright'))
    const browser = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']})
    const page = await browser.newPage()
    page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') log(`  [page ${m.type()}] ${m.text().slice(0, 300)}`) })
    page.on('pageerror', e => log(`  [page error] ${e.message}`))
    const origin = 'http://page-export.local'
    await page.route(origin + '/**', route => {
        const file = new URL(route.request().url()).pathname.slice(1) || 'index.html'
        if (file === 'index.html') return route.fulfill({contentType: 'text/html', body: PAGE})
        const p = path.join(bundleDir, file)
        if (!p.startsWith(bundleDir) || !fs.existsSync(p)) return route.fulfill({status: 404, body: 'not found'})
        return route.fulfill({contentType: 'text/javascript', body: fs.readFileSync(p)})
    })
    await page.goto(origin + '/index.html')
    await page.waitForFunction(() => window.__ready === true || window.__failed, null, {timeout: 120_000})
    const failed = await page.evaluate(() => window.__failed)
    if (failed) throw new Error('the page failed: ' + failed)
    const renderer = await page.evaluate(() => window.__renderer)
    log(`  WebGL: ${renderer}`)
    return {page, close: () => browser.close()}
}

/**
 * Runs window.__export(name) for each name: the page answers {glb: base64, info} (or {error}). Writes <out>/<name>.glb
 * and returns [{name, file, bytes, info}] (failures with `error`).
 */
export async function exportAll(page, names, out, log = console.log) {
    fs.mkdirSync(out, {recursive: true})
    const results = []
    for (const name of names) {
        const t0 = Date.now()
        const r = await page.evaluate(n => window.__export(n), name).catch(e => ({error: String(e?.message ?? e)}))
        if (r.error) {
            log(`  ${name}: FAILED ${r.error}`)
            results.push({name, error: r.error, info: r.info})
            continue
        }
        const bytes = Buffer.from(r.glb, 'base64')
        const file = path.join(out, name + '.glb')
        fs.writeFileSync(file, bytes)
        log(`  ${name}: ${bytes.length} bytes in ${((Date.now() - t0) / 1000).toFixed(1)} s`)
        results.push({name, file, bytes: bytes.length, info: r.info})
    }
    return results
}

/** With --shots: each written GLB loaded back by the page (shot.ts) and the canvas saved as <dir>/<name>.png. */
export async function shootAll(page, results, dir, log = console.log) {
    fs.mkdirSync(dir, {recursive: true})
    for (const r of results) {
        if (!r.file) continue
        try {
            await page.evaluate(b64 => window.__shot(b64), fs.readFileSync(r.file).toString('base64'))
            await page.locator('#mcanvas').screenshot({path: path.join(dir, r.name + '.png')})
        } catch (e) {
            log(`  shot of ${r.name} failed: ${e.message}`)
        }
    }
}
