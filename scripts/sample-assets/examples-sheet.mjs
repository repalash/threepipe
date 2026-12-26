// A contact sheet of the examples' previews (render-examples.mjs), to look at every still and video before an upload:
//
//   npm run assets -- examples-sheet --out <dir> [--only a,b] [--per 8]
//
// Writes <out>/sheet/:
//   index.html      every example: its still, four frames of its video, the video, and what its render found (ready or
//                   timed out, page errors, the assets it loaded, the recipe); the previews by their files.threepipe.org
//                   URLs (--local: by their paths in <out>, before the upload)
//   sheet-NN.jpg    the same as images, --per examples each (a still and four frames a row), to look at quickly
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {parseArgs} from 'node:util'
import sharp from 'sharp'
import {DONE} from './previews.mjs'

const {values: args} = parseArgs({options: {
    out: {type: 'string', default: 'tmp/examples'},
    only: {type: 'string'},
    per: {type: 'string', default: '8'},
    local: {type: 'boolean', default: false},
    ffmpeg: {type: 'string', default: 'ffmpeg'},
}})
const FILES = 'https://files.threepipe.org'
// the examples' rows as the list has them (catalog.json may not be written yet: a render still running)
const catalog = {rows: JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'lists/examples.json'), 'utf8')).assets
    .map(a => ({...a, previews: `p/samples/${a.source}/${a.name}`}))}
const only = args.only?.split(',').map(s => s.trim()).map(s => s.startsWith('example-') ? s : `example-${s}`)
const sheet = path.join(args.out, 'sheet')
fs.mkdirSync(path.join(sheet, 'frames'), {recursive: true})
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c])
const TIMES = [0.15, 0.4, 0.65, 0.9] // of the video's length

const items = []
for (const row of catalog.rows) {
    if (only && !only.includes(row.name)) continue
    const dir = path.join(args.out, row.previews)
    if (!fs.existsSync(path.join(dir, DONE))) { items.push({row, missing: true}); continue }
    const marker = JSON.parse(fs.readFileSync(path.join(dir, DONE), 'utf8'))
    const still = fs.readdirSync(dir).find(f => /^thumb-\d+x\d+\.webp$/.test(f))
    const video = fs.existsSync(path.join(dir, 'video-1024.mp4')) ? 'video-1024.mp4' : fs.existsSync(path.join(dir, 'video-512.mp4')) ? 'video-512.mp4' : undefined
    const frames = []
    if (video) {
        const seconds = marker.frames / marker.fps
        for (const [i, t] of TIMES.entries()) {
            const f = path.join(sheet, 'frames', `${row.name}-${i}.jpg`)
            execFileSync(args.ffmpeg, ['-v', 'error', '-y', '-ss', String(t * seconds), '-i', path.join(dir, video), '-frames:v', '1', '-vf', 'scale=400:-2', '-q:v', '3', f])
            frames.push(f)
        }
    }
    items.push({row, marker, still: still && path.join(dir, still), video, frames})
}

// the HTML sheet
const src = (row, file) => args.local ? path.relative(sheet, path.join(args.out, row.previews, file)) : `${FILES}/${row.previews}/${file}`
const card = ({row, marker, still, video, frames, missing}) => missing ? `<section class="missing"><h2>${esc(row.label)} <code>${esc(row.name)}</code></h2><p>not rendered</p></section>` : `
<section id="${esc(row.name)}" class="${marker.ready === 'timeout' || marker.errors?.length ? 'warn' : ''}">
  <h2>${esc(row.label)} <code>${esc(row.name)}</code> <a href="${esc(row.url)}" target="_blank">page</a> <a href="${esc(row.source_url)}" target="_blank">source</a></h2>
  <div class="media">
    ${still ? `<img loading="lazy" src="${esc(src(row, path.basename(still)))}" alt="still">` : '<p>no still</p>'}
    ${video ? `<video muted loop playsinline controls preload="none" poster="${esc(src(row, path.basename(still ?? '')))}" src="${esc(src(row, video))}"></video>` : '<p>no video</p>'}
    <div class="frames">${frames.map(f => `<img loading="lazy" src="frames/${esc(path.basename(f))}">`).join('')}</div>
  </div>
  <p class="meta">ready: ${esc(marker.ready)} in ${marker.seconds} s · ${marker.frames} frames · recipe: ${esc(marker.recipe)} · ${marker.assets?.length ?? 0} assets loaded${marker.errors?.length ? ` · <b>${marker.errors.length} errors</b>: ${esc(marker.errors.slice(0, 3).join(' | ').slice(0, 400))}` : ''}</p>
</section>`
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>threepipe examples: previews</title>
<style>
body { font: 14px/1.4 system-ui, sans-serif; margin: 24px; background: #16181c; color: #e8e8e8 }
a { color: #8ab4ff } code { color: #aaa; font-size: 12px }
section { border-top: 1px solid #333; padding: 12px 0 } section.warn h2::after { content: ' ⚠'; color: #ffb74d }
h2 { font-size: 15px; margin: 0 0 8px } .media { display: flex; gap: 8px; flex-wrap: wrap; align-items: flex-start }
.media > img, video { width: 400px; aspect-ratio: 16 / 9; background: #000 } .frames { display: grid; grid-template-columns: repeat(2, 200px); gap: 4px }
.frames img { width: 200px; aspect-ratio: 16 / 9 } .meta { color: #aaa; font-size: 12px; margin: 6px 0 0 }
</style></head><body>
<h1>threepipe examples: previews (${items.filter(i => !i.missing).length} of ${items.length} rendered)</h1>
<p>Each example: its still (1600 × 900), its video (1024 × 576; hover or play), and four frames of the video. ⚠: the page
didn't say it was ready in time, or it logged errors.</p>
${items.map(card).join('\n')}
<script>for (const v of document.querySelectorAll('video')) { v.onmouseenter = () => v.play(); v.onmouseleave = () => v.pause() }</script>
</body></html>`
fs.writeFileSync(path.join(sheet, 'index.html'), html)

// the image sheets: a row per example, its still (400 x 225) and its frames (2 x 2, 200 x 112), with its name
const W = 820, ROW = 250
const per = parseInt(args.per)
const done = items.filter(i => !i.missing)
let n = 0
for (let i = 0; i < done.length; i += per) {
    const group = done.slice(i, i + per)
    const layers = []
    for (const [k, it] of group.entries()) {
        const y = k * ROW
        const label = `${it.row.name}${it.marker.ready === 'timeout' ? ' (not ready)' : ''}${it.marker.errors?.length ? ` (${it.marker.errors.length} errors)` : ''}`
        layers.push({input: Buffer.from(`<svg width="${W}" height="22"><text x="4" y="16" font-family="sans-serif" font-size="14" fill="#fff">${esc(label)}</text></svg>`), left: 0, top: y})
        if (it.still) layers.push({input: await sharp(it.still).resize(400, 225).toBuffer(), left: 0, top: y + 22})
        for (const [j, f] of it.frames.entries()) layers.push({input: await sharp(f).resize(200, 112).toBuffer(), left: 410 + (j % 2) * 205, top: y + 22 + Math.floor(j / 2) * 113})
    }
    const file = path.join(sheet, `sheet-${String(++n).padStart(2, '0')}.jpg`)
    await sharp({create: {width: W, height: group.length * ROW, channels: 3, background: '#202226'}}).composite(layers).jpeg({quality: 82}).toFile(file)
}
console.log(`${done.length} examples on ${n} image sheets and ${path.join(sheet, 'index.html')}; not rendered: ${items.filter(i => i.missing).length}`)
