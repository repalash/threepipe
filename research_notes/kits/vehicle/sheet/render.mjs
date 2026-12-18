// node render.mjs <dir with sheet.html> <out prefix> [port] : vehicle kit parts and presets sheets on this machine's GPU
import {createRequire} from 'node:module'
const require = createRequire(process.env.HOME + '/threepipe-catalog/package.json')
const {chromium} = require('playwright')
const [dir, out, port = '8842'] = process.argv.slice(2)
const {spawn} = await import('node:child_process')
const srv = spawn('python3', ['-m', 'http.server', port, '--bind', '127.0.0.1'], {cwd: dir, stdio: 'ignore'})
await new Promise(r => setTimeout(r, 800))
const browser = await chromium.launch({args: ['--use-angle=metal', '--ignore-gpu-blocklist']})
try {
  for (const [mode, wire] of [['parts', 0], ['presets', 0], ['detail', 0], ['parts', 1]]) {
    const page = await browser.newPage({viewport: {width: 1800, height: 1800}, deviceScaleFactor: 1})
    page.on('console', m => { if (m.type() === 'error') console.log('console:', m.text()) })
    page.on('pageerror', e => console.log('pageerror:', e.message))
    await page.goto(`http://127.0.0.1:${port}/sheet.html?mode=${mode}&wire=${wire}`)
    await page.waitForFunction(() => window.DONE === true, null, {timeout: 300000})
    console.log(mode, wire, 'renderer:', await page.evaluate(() => window.RENDERER))
    await page.screenshot({path: `${out}-${mode}${wire ? '-wire' : ''}.png`, fullPage: true})
    await page.close()
  }
} finally { await browser.close(); srv.kill() }
