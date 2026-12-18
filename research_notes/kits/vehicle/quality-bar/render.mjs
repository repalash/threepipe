// node render.mjs <dir> <out.png> [port] [rows]: reference lineup on this machine's GPU
import {createRequire} from 'node:module'
import {writeFileSync} from 'node:fs'
const require = createRequire(process.env.HOME + '/threepipe-catalog/package.json')
const {chromium} = require('playwright')
const [dir, out, port = '8851', rows = ''] = process.argv.slice(2)
const {spawn} = await import('node:child_process')
const srv = spawn('python3', ['-m', 'http.server', port, '--bind', '127.0.0.1'], {cwd: dir, stdio: 'ignore'})
await new Promise(r => setTimeout(r, 800))
const browser = await chromium.launch({args: ['--use-angle=metal', '--ignore-gpu-blocklist']})
try {
  const page = await browser.newPage({viewport: {width: 1680, height: 1200}, deviceScaleFactor: 1})
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.log('console:', m.text()) })
  page.on('pageerror', e => console.log('pageerror:', e.message))
  await page.goto(`http://127.0.0.1:${port}/compare.html${rows ? '?rows=' + rows : ''}`)
  await page.waitForFunction(() => window.DONE === true, null, {timeout: 300000})
  console.log('renderer:', await page.evaluate(() => window.RENDERER))
  const stats = await page.evaluate(() => window.STATS)
  writeFileSync(out.replace(/\.png$/, '.json'), JSON.stringify(stats, null, 1))
  await page.screenshot({path: out, fullPage: true})
} finally { await browser.close(); srv.kill() }
