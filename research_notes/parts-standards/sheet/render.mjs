// node render.mjs <dir with sheet.html> <out prefix> : clay, metal and wireframe sheets on this machine's GPU
import {createRequire} from 'node:module'
const require = createRequire(process.env.HOME + '/threepipe-catalog/package.json')
const {chromium} = require('playwright')
const [dir, out] = process.argv.slice(2)
const {spawn} = await import('node:child_process')
const srv = spawn('python3', ['-m', 'http.server', '8833', '--bind', '127.0.0.1'], {cwd: dir, stdio: 'ignore'})
await new Promise(r => setTimeout(r, 800))
const browser = await chromium.launch({args: ['--use-angle=metal', '--ignore-gpu-blocklist']})
try {
  for (const mode of ['clay', 'metal', 'wire']) {
    const page = await browser.newPage({viewport: {width: 1800, height: 1800}, deviceScaleFactor: 1})
    page.on('console', m => { if (m.type() === 'error') console.log('console:', m.text()) })
    page.on('pageerror', e => console.log('pageerror:', e.message))
    await page.goto(`http://127.0.0.1:8833/sheet.html?mode=${mode}`)
    await page.waitForFunction(() => window.DONE === true, null, {timeout: 120000})
    console.log(mode, 'renderer:', await page.evaluate(() => window.RENDERER))
    await page.screenshot({path: `${out}-${mode}.png`, fullPage: true})
    await page.close()
  }
} finally { await browser.close(); srv.kill() }
