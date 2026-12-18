// node render.mjs <dir with sheet.html> <out prefix> : the rocket kit's parts and presets sheets on this machine's GPU
import {createRequire} from 'node:module'
const require = createRequire(process.env.HOME + '/threepipe-catalog/package.json')
const {chromium} = require('playwright')
const [dir, out] = process.argv.slice(2)
const {spawn} = await import('node:child_process')
const srv = spawn('python3', ['-m', 'http.server', '8841', '--bind', '127.0.0.1'], {cwd: dir, stdio: 'ignore'})
await new Promise(r => setTimeout(r, 800))
const browser = await chromium.launch({args: ['--use-angle=metal', '--ignore-gpu-blocklist']})
const jobs = process.argv[4] ? JSON.parse(process.argv[4]) : [
  ['parts-clay', 'set=parts&mode=clay&cols=4&cw=420&ch=420', 1680],
  ['parts-wire', 'set=parts&mode=wire&cols=4&cw=420&ch=420', 1680],
  ['presets-clay', 'set=presets&mode=clay&cols=4&cw=480&ch=1300&elev=0.3', 1920],
  ['presets-metal', 'set=presets&mode=metal&cols=4&cw=480&ch=1300&elev=0.3', 1920],
]
try {
  for (const [name, qs, w] of jobs) {
    const page = await browser.newPage({viewport: {width: w, height: 1000}, deviceScaleFactor: 1})
    page.on('console', m => { if (m.type() === 'error') console.log('console:', m.text()) })
    page.on('pageerror', e => console.log('pageerror:', e.message))
    await page.goto(`http://127.0.0.1:8841/sheet.html?${qs}`)
    await page.waitForFunction(() => window.DONE === true, null, {timeout: 180000})
    console.log(name, 'renderer:', await page.evaluate(() => window.RENDERER))
    await page.screenshot({path: `${out}-${name}.png`, fullPage: true})
    await page.close()
  }
} finally { await browser.close(); srv.kill() }
