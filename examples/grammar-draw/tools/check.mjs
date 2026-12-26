// Grammar Draw in headless Chromium (software GL: slow, for checking that it works, not how it looks): islands of each
// family and spines drawn through the page's handle (window.__draw.stroke, the same path as the pointer), each
// stroke's outline and build timed, a raise and an erase, the GLB's size, a screenshot, console errors.
// node examples/grammar-draw/tools/check.mjs [out.png]   (a static server of the repo root; BASE overrides)
import {chromium} from 'playwright'

const base = process.env.BASE ?? 'http://127.0.0.1:9232/'
const out = process.argv[2] ?? '/tmp/grammar-draw.png'
const browser = await chromium.launch({args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']})
const page = await browser.newPage({viewport: {width: 1400, height: 860}})
const errors = []
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text().split('\n')[0].slice(0, 300)) })
page.on('pageerror', e => errors.push('[pageerror] ' + e.message))
await page.goto(base + 'examples/grammar-draw/index.html', {timeout: 120000})
await page.waitForFunction(() => window.__draw, null, {timeout: 300000})
const ev = (f, a) => page.evaluate(f, a)
// a filled shape: rows of strokes across it
const rows = (x0, x1, z0, z1, step = 1.2) => { const s = []; for (let z = z0; z <= z1 + 1e-6; z += step) s.push([[x0, z], [x1, z]]); return s }
const strokes = [
    ['house', rows(-16, -6, -12, -5)],
    ['cottage', [...rows(-2, 6, -12, -9), ...rows(-2, 1, -9, -4)]],
    ['field', rows(-16, -4, 2, 10, 1.6)],
    ['yard', rows(6, 14, 2, 8)],
    ['wall', [[[-18, 14], [-2, 14], [-2, 20]]]],
    ['road', [[[0, 16], [10, 16], [16, 22]]]],
    ['train', [Array.from({length: 30}, (_, i) => [18 + Math.cos(i / 29 * Math.PI) * 8, -6 + Math.sin(i / 29 * Math.PI) * 8])]],
]
const times = []
for (const [family, list] of strokes) {
    const t0 = Date.now()
    for (const pts of list) await ev(([p, f]) => window.__draw.stroke(p, {family: f, tool: 'draw', brush: 1.2}), [pts, family])
    const s = await ev(() => window.__draw.settled())
    times.push({family, strokes: list.length, ms: Date.now() - t0, ...s})
    console.log(family, JSON.stringify(s), (Date.now() - t0) + ' ms in all')
}
// a raise over half the house, an erase across the field
await ev(() => window.__draw.stroke([[-15, -11], [-12, -11], [-12, -6], [-15, -6]], {tool: 'raise', brush: 1.6}))
console.log('raise', JSON.stringify(await ev(() => window.__draw.settled())))
await ev(() => window.__draw.stroke([[-10, 0], [-10, 12]], {tool: 'erase', brush: 0.8}))
console.log('erase', JSON.stringify(await ev(() => window.__draw.settled())))
// warm rebuilds: twelve strokes growing the house island, each one's time from its end until it is built
const before = (await ev(() => window.__draw.buildTimes)).length
for (let k = 0; k < 12; k++) {
    await ev(i => window.__draw.stroke([[-16 + i * 0.3, -4.5], [-16 + i * 0.3, -3]], {family: 'house', tool: 'draw', brush: 1.2}), k)
    await ev(() => window.__draw.settled())
}
const warm = (await ev(() => window.__draw.buildTimes)).slice(before).sort((a, b) => a - b)
console.log('warm rebuild ms per stroke (n, min, median, max)', warm.length, warm[0]?.toFixed(0), warm[Math.floor(warm.length / 2)]?.toFixed(0), warm[warm.length - 1]?.toFixed(0))
console.log('glb bytes', await ev(() => window.__draw.exportGlb()))
await page.evaluate(() => new Promise(r => setTimeout(r, 4000)))
await page.screenshot({path: out, timeout: 240000})
console.log('errors', errors.length, [...new Set(errors)].slice(0, 12))
await browser.close()
