// node render-scene.mjs <dir with scene.html, the set folders and three/> <out prefix> [port] [shots]: the scene on this GPU
import {createRequire} from 'node:module'
const require = createRequire(process.env.HOME + '/threepipe-catalog/package.json')
const {chromium} = require('playwright')
const [dir, out, port = '8890', shots = 'wide,gate,village,harbour'] = process.argv.slice(2)
const {spawn} = await import('node:child_process')
const srv = spawn('python3', ['-m', 'http.server', port, '--bind', '127.0.0.1'], {cwd: dir, stdio: 'ignore'})
await new Promise(r => setTimeout(r, 800))
const browser = await chromium.launch({args: ['--use-angle=metal', '--ignore-gpu-blocklist']})
try {
  for (const shot of shots.split(',')) {
    const page = await browser.newPage({viewport: {width: 1920, height: 1080}, deviceScaleFactor: 1})
    page.on('console', m => { if (m.type() === 'error') console.log('console:', m.text()) })
    page.on('pageerror', e => console.log('pageerror:', e.message))
    await page.goto(`http://127.0.0.1:${port}/scene.html?shot=${shot}`)
    await page.waitForFunction(() => window.DONE === true, null, {timeout: 600000})
    console.log(shot, JSON.stringify(await page.evaluate(() => window.STATS)))
    await page.screenshot({path: `${out}-${shot}.png`})
    await page.close()
  }
} finally { await browser.close(); srv.kill() }
