// The studio's built-in lighting rigs as presets of the asset catalog (kind `preset`): a json file and a still of each, and the
// assets to write. Needs a build (`npm run build`).
//   npm run presets                  writes dist-presets/ (<name>.json, <name>.webp, catalog.json)
//   npm run presets -- --publish     then uploads them as an a/ folder and writes the assets to the catalog, with the staff key
//                                    in TP_CLOUD_KEY. The cloud must know the kind (services/cloud, deployed)
import {execFileSync, spawn} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {chromium} from '@playwright/test'
import {BUILT_IN, recipe, recommended, rigs} from '../src/recipes.js'

const app = path.resolve(import.meta.dirname, '..'), out = path.join(app, 'dist-presets'), PORT = 8146
const slug = title => title.toLowerCase().replace(/[^a-z0-9]+/g, '-')
const SUITS = {aster: 'fragrance', car: 'automotive', watch: 'watch', portrait: 'portrait', shoe: 'footwear', ring: 'jewelry'}
/** The sample a rig is shown on: the one it was made for (first in its list), else the bottle */
function modelOf(i) {
    const best = Object.keys(SUITS).map(id => [id, recommended[id].indexOf(i)]).filter(([, at]) => at >= 0).sort((a, b) => a[1] - b[1])[0]
    return best ? best[0] : 'aster'
}

fs.rmSync(out, {recursive: true, force: true})
fs.mkdirSync(out)
const all = Array.from({length: BUILT_IN}, (_, i) => ({i, title: rigs[i][0], name: slug(rigs[i][0]), model: modelOf(i)}))
for (const {i, title, name} of all)
    fs.writeFileSync(path.join(out, name + '.json'), JSON.stringify({format: 'threepipe-photo-studio-preset', version: 1, type: 'lighting', title, lighting: {...recipe(i), solo: -1}}, null, 1) + '\n')

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', 'localhost'], {cwd: app, stdio: 'ignore', detached: true})
const browser = await chromium.launch({executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']})
try {
    for (let i = 0; i < 50; i++) if (await fetch(`http://localhost:${PORT}/`).then(r => r.ok, () => false)) break; else await new Promise(r => setTimeout(r, 200))
    const models = [...new Set(all.map(p => p.model))]
    const shoot = async model => {
        const page = await browser.newPage({viewport: {width: 1000, height: 640}})
        await page.goto(`http://localhost:${PORT}/?model=${model}`)
        await page.waitForFunction(() => document.getElementById('load').hidden && document.querySelector('#shots button'), null, {timeout: 120000})
        // square, with the whole subject in it
        await page.evaluate(() => {
            const aspect = document.getElementById('aspect')
            aspect.value = '1:1'
            aspect.dispatchEvent(new Event('change'))
            document.getElementById('compose').click()
        })
        for (const {i, name} of all.filter(p => p.model === model)) {
            const still = await page.evaluate(async rig => {
                const pick = document.getElementById('rigPick')
                pick.value = rig
                pick.dispatchEvent(new Event('change'))
                // the studio draws in its own animation frame: after a few of them this light is on the canvas, however slow it is
                for (let n = 0; n < 4; n++) await new Promise(r => requestAnimationFrame(r))
                const from = document.getElementById('beauty'), to = Object.assign(document.createElement('canvas'), {width: 512, height: 512})
                const side = Math.min(from.width, from.height)
                to.getContext('2d').drawImage(from, (from.width - side) / 2, (from.height - side) / 2, side, side, 0, 0, 512, 512)
                return to.toDataURL('image/webp', .86)
            }, i)
            fs.writeFileSync(path.join(out, name + '.webp'), Buffer.from(still.split(',')[1], 'base64'))
        }
        await page.close()
    }
    // two at a time: each page renders on this machine's CPU
    await Promise.all([0, 1].map(async() => { while (models.length) await shoot(models.shift()) }))
} finally {
    await browser.close()
    process.kill(-server.pid)
}

// two rigs never give the same picture: one that does was taken before its light was drawn
const pictures = new Map()
for (const {name} of all) {
    const bytes = fs.readFileSync(path.join(out, name + '.webp')).toString('base64')
    if (pictures.has(bytes)) throw new Error(`${name} has the picture of ${pictures.get(bytes)}`)
    pictures.set(bytes, name)
}

const assets = base => all.map(({i, title, name, model}) => ({
    kind: 'preset', source: 'threepipe', name: 'photo-studio-' + name, label: title, license: 'CC0-1.0', commercial: 1, attribution: 0, status: 'ok',
    authors: [{name: 'threepipe', role: 'author', kind: 'organisation'}], url: `${base}${name}.json`, thumb_url: `${base}${name}.webp`,
    size: fs.statSync(path.join(out, name + '.json')).size, tags: ['photo-studio', 'lighting', SUITS[model], `${rigs[i][3].length} lights`],
    metadata: {preset: {app: 'photo-studio', type: 'lighting'}}, files: [{format: 'json', url: `${base}${name}.json`, size: fs.statSync(path.join(out, name + '.json')).size, is_default: true}],
}))
if (!process.argv.includes('--publish')) {
    fs.writeFileSync(path.join(out, 'catalog.json'), JSON.stringify({assets: assets('https://files.threepipe.org/a/<folder>/')}, null, 1))
    console.log(`${all.length} presets in dist-presets/ (not published)`)
} else {
    const key = process.env.TP_CLOUD_KEY
    if (!key) throw new Error('TP_CLOUD_KEY: a staff key of threepipe cloud')
    const said = execFileSync('npm', ['run', '-s', 'cloud:upload', '--', out, 'a/', '--folder'], {cwd: path.resolve(app, '../..'), encoding: 'utf8'})
    const base = said.match(/https:\/\/files\.threepipe\.org\/a\/[0-9a-f]{16}\//)?.[0]
    if (!base) throw new Error('no folder in: ' + said)
    const res = await fetch('https://cloud.threepipe.org/api/v1/catalog/assets', {method: 'POST', headers: {authorization: `Bearer ${key}`, 'content-type': 'application/json'}, body: JSON.stringify({assets: assets(base)})})
    console.log(res.status, (await res.text()).slice(0, 500))
    if (!res.ok) process.exit(1)
}
