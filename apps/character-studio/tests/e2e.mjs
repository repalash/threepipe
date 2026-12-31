// Uses each control of the built studio as a person would, and looks at the character: npm run build && npm run test:e2e
// Needs playwright with Chromium. Software graphics do: the picture is not drawn while the controls are used
import fs from 'node:fs'
import http from 'node:http'
import {createRequire} from 'node:module'
import path from 'node:path'

const {chromium} = createRequire(path.resolve(import.meta.dirname, '../../../package.json'))('@playwright/test')
const dist = path.resolve(import.meta.dirname, '../dist'), TYPES = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2'}
if (!fs.existsSync(dist)) throw new Error('No dist/: npm run build first')
const server = http.createServer((q, r) => {
    const file = path.join(dist, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'))
    if (!file.startsWith(dist) || !fs.existsSync(file)) return r.writeHead(404).end()
    r.writeHead(200, {'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream'}).end(fs.readFileSync(file))
}).listen(0)
await new Promise(done => server.once('listening', done))

let failed = 0
const errors = [], check = (name, good, more = '') => {
    if (!good) failed++
    console.log(good ? 'ok  ' : 'FAIL', name, more)
}
const browser = await chromium.launch({args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'], executablePath: process.env.CHROMIUM || undefined})
const page = await browser.newPage({viewport: {width: 1280, height: 720}})
page.on('pageerror', e => errors.push(e.message))
page.on('console', m => m.type() === 'error' && errors.push(m.text()))
const open = async() => {
    await page.waitForFunction(() => window.characterStudio, null, {timeout: 200000})
    await page.evaluate(() => { characterStudio.studio.viewer.renderEnabled = false })
}
const draw = on => page.evaluate(v => {
    const {viewer} = characterStudio.studio
    viewer.renderManager.renderScale = 0.05
    viewer.renderEnabled = v
}, on)
const now = () => page.evaluate(() => characterStudio.desk.character)
const drag = async(what, fx, fy, tx, ty) => {
    const b = await page.locator(what).first().boundingBox(), at = (x, y) => page.mouse.move(b.x + b.width * x, b.y + b.height * y)
    await at(fx, fy)
    await page.mouse.down()
    await at((fx + tx) / 2, (fy + ty) / 2)
    await at(tx, ty)
    await page.mouse.up()
    await page.waitForTimeout(300)
}
const go = stage => page.click(`nav a >> text=${stage}`), part = name => page.click(`.parts >> text=${name}`)

try {
    await page.goto(`http://localhost:${server.address().port}/index.html?quality=phone`)
    await open()
    await page.fill('.name', 'Zoe')
    await page.keyboard.press('Enter')
    check('rename', (await now()).name === 'Zoe')

    await go('Cast')
    await drag('.triangle-field', 0.5, 0.005, 0.5, 0.6)
    check('blend faces', (await now()).recipe.modes?.length === 170, (await page.$$eval('.corner output', e => e.map(x => x.textContent))).join())
    await drag('.ruler-line', 0.1, 0.5, 0.6, 0.5)
    check('age', Math.abs((await now()).recipe.age - 64) < 3, (await now()).recipe.age)

    await go('Sculpt')
    await page.click('.areas >> text=Mouth')
    await drag('.dial-face', 0.5, 0.05, 0.95, 0.5)
    const lips = (await now()).recipe.shape.lips
    check('dial', lips > 1, lips)
    await page.focus('.dial-face')
    await page.keyboard.press('ArrowLeft')
    check('dial by the keyboard', (await now()).recipe.shape.lips < lips)
    await page.click('[title=Undo]')
    await page.click('[title=Undo]')
    check('undo', Math.abs((await now()).recipe.shape.lips ?? 0) < 0.01)

    await go('Style')
    await page.click('.options >> text=Long, parted')
    check('haircut', (await now()).recipe.hair.length === 260)
    await page.click('text=Compare three')
    await draw(true)
    await page.waitForFunction(() => document.querySelectorAll('.option').length === 3 && !document.querySelector('.option.making'), null, {timeout: 240000})
    await draw(false)
    check('three haircuts', await page.$$eval('.option', e => e.every(x => x.style.backgroundImage)))
    const second = await page.locator('.option span >> nth=1').textContent()
    await page.click('.option >> nth=1')
    await page.click('.trio .primary')
    check('apply one of them', await page.locator('.options [aria-pressed=true]').textContent() === second, second)
    await part('Iris')
    await page.click('.swatches [title=green]')
    check('iris', (await now()).recipe.eyes.color === 'green')
    await part('Top')
    await page.click('.segments >> text=crew')
    check('top', (await now()).recipe.top.style === 'crew')
    await page.click('.foot .primary')
    check('save a version', (await now()).revision === 2)

    await go('Direct')
    await page.click('.segments >> text=Golden')
    await drag('.controls .ruler >> nth=1 >> .ruler-line', 0.02, 0.5, 0.8, 0.5)
    check('smile', await page.evaluate(() => characterStudio.studio.mood.smile) > 0.7)
    await draw(true)
    await page.click('.bottom .primary', {timeout: 90000})
    await page.waitForSelector('.shots a', {timeout: 60000})
    await draw(false)
    check('take a picture', await page.locator('.shots a').count() === 1)

    await page.click('.export')
    const [file] = await Promise.all([page.waitForEvent('download', {timeout: 60000}), page.click('.menu >> text=Character file')])
    check('character file', file.suggestedFilename() === 'zoe.character.json', file.suggestedFilename())
    await page.click('.export')
    const [glb] = await Promise.all([page.waitForEvent('download', {timeout: 240000}), page.click('.menu >> text=3D character')]), bytes = fs.readFileSync(await glb.path())
    check('GLB', bytes.subarray(0, 4).toString() === 'glTF' && bytes.length > 5e6, `${glb.suggestedFilename()} ${(bytes.length / 1e6).toFixed(1)} MB`)

    await page.reload()
    await open()
    const kept = await now()
    check('kept after a reload', kept.name === 'Zoe' && kept.recipe.eyes.color === 'green')

    // like on the files host: no storage at all
    const bare = await (await browser.newContext()).newPage()
    bare.on('pageerror', e => errors.push('without storage: ' + e.message))
    await bare.addInitScript(() => Object.defineProperty(window, 'localStorage', {get() { throw new DOMException('no storage', 'SecurityError') }}))
    await bare.goto(`http://localhost:${server.address().port}/index.html?quality=phone`)
    await bare.waitForFunction(() => window.characterStudio, null, {timeout: 200000})
    check('without storage', await bare.evaluate(() => {
        characterStudio.studio.viewer.renderEnabled = false
        characterStudio.desk.change({age: 50})
        return !document.querySelector('[title=Undo]').disabled
    }))
    check('no errors', !errors.length, errors.join(' | ').slice(0, 600))
} catch (e) {
    check('stopped', false, e.message.slice(0, 600))
}
await browser.close()
server.close()
process.exit(failed ? 1 : 0)
