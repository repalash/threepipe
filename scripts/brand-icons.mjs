// The threepipe logo as files: the logo, the favicons, the app icons and the web manifest of the website, and the cloud
// pages' favicon. Generated from the drawing in threepipe (src/plugins/interaction/loaders/logo.ts: logoSvg with the
// warm colours of its presets), never drawn here, so the files follow the drawing when it changes.
//
//   npm run brand:icons                              logo.ts of this checkout
//   npm run brand:icons -- --logo-ref <git ref>      logo.ts of another branch (before it is in this one)
//
// Writes (and overwrites) in website/public: logo.svg, favicon.svg, favicon.ico (16, 32, 48), favicon-16x16.png,
// favicon-32x32.png, apple-touch-icon.png (180, on white), icon-192.png, icon-512.png, icon-maskable-512.png,
// site.webmanifest; and services/cloud/src/page/favicon.svg. The same input gives the same bytes.
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import sharp from 'sharp'

const root = path.resolve(import.meta.dirname, '..')
const LOGO_TS = 'src/plugins/interaction/loaders/logo.ts'
const args = process.argv.slice(2)
const ref = args.includes('--logo-ref') ? args[args.indexOf('--logo-ref') + 1] : undefined

// the module: this checkout's, or a copy of another ref's in tmp/ (gitignored; in the repo so that its import of
// ts-browser-helpers resolves, and outside node_modules, where Node does not strip types)
let file = path.join(root, LOGO_TS)
if (ref) {
    const dir = path.join(root, 'tmp/brand-icons')
    fs.mkdirSync(dir, {recursive: true})
    file = path.join(dir, 'logo.ts')
    fs.writeFileSync(file, execFileSync('git', ['show', `${ref}:${LOGO_TS}`], {cwd: root}))
} else if (!fs.existsSync(file)) {
    console.error(`${LOGO_TS} is not in this checkout: npm run brand:icons -- --logo-ref <a ref that has it>`)
    process.exit(1)
}
const {logoSvg, logoPresets} = await import(pathToFileURL(file).href) // Node strips the types

const colors = logoPresets['Car paint'].colors // the warm ones: '#e00f22', '#ff5a08', '#ffab00'

// logoSvg's colours are CSS color-mix(in srgb-linear, <colour> <p>%, #000): the colour's linear light times p. Worked out
// here, so every renderer (librsvg for the PNGs, old browsers, mail clients) draws the same colours.
const toLinear = c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
const toSrgb = c => c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055
function mix(hex, percent) {
    const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    return '#' + rgb.map(c => Math.round(toSrgb(toLinear(c) * percent / 100) * 255).toString(16).padStart(2, '0')).join('')
}
const resolve = svg => svg.replace(/color-mix\(in srgb-linear, (#[0-9a-f]{6}) ([\d.]+)%, #000\)/gi, (_, hex, p) => mix(hex.toLowerCase(), +p))

// logoSvg gives the loading screen's track and its fill: the logo is the fill
const fill = /<svg class="loadingScreenLogoFill" viewBox="([^"]+)">([\s\S]*?)<\/svg>/.exec(logoSvg(colors))
if (!fill) throw new Error('logoSvg changed: no loadingScreenLogoFill svg in it')
const [, viewBox, drawing] = fill
const content = resolve(drawing).replaceAll('></path>', '/>').replace('id="loadingScreenLogoBack"', 'id="back"').replace('url(#loadingScreenLogoBack)', 'url(#back)')
if (/color-mix/.test(content)) throw new Error('logoSvg uses a colour this script does not work out')
const svg = (box, body, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}">${extra}<title>threepipe</title>${body}</svg>\n`

// the square around what is drawn, with a little room: the favicon's (logoBox has room for the 3D logo's tilt)
async function bounds() {
    const size = 1024, [x, y, w] = viewBox.split(' ').map(Number)
    const {info} = await sharp(Buffer.from(svg(viewBox, content).replace('<svg ', `<svg width="${size}" height="${size}" `))).trim({threshold: 1}).toBuffer({resolveWithObject: true})
    const k = w / size, left = -info.trimOffsetLeft * k + x, top = -info.trimOffsetTop * k + y
    const side = Math.max(info.width, info.height) * k * 1.04
    const cx = left + info.width * k / 2, cy = top + info.height * k / 2
    return [cx - side / 2, cy - side / 2, side, side].map(v => +v.toFixed(1)).join(' ')
}
const mark = await bounds()
// on a dark tab bar the shaded parts of the logo (its colours below full light) are lifted most of the way to full
// light, so the triangle stays whole against the dark
const shades = [...new Set([...drawing.matchAll(/color-mix\(in srgb-linear, (#[0-9a-f]{6}) ([\d.]+)%, #000\)/gi)].filter(m => +m[2] < 100).map(m => m[1].toLowerCase() + ' ' + m[2]))]
const darkStyle = '<style>@media (prefers-color-scheme: dark) {' + shades.map(sh => {
    const [hex, p] = sh.split(' ')
    return `[fill="${mix(hex, +p)}"] {fill: ${mix(hex, +p + (100 - p) * 0.7)}}`
}).join(' ') + '}</style>'

const out = {
    'website/public/logo.svg': svg(viewBox, content),
    'website/public/favicon.svg': svg(mark, content, darkStyle),
    'services/cloud/src/page/favicon.svg': svg(mark, content, darkStyle),
}
for (const [f, text] of Object.entries(out)) fs.writeFileSync(path.join(root, f), text)

/** The mark as a PNG of `size` px: the logo at `scale` of it, centred, over `background` (none: transparent) */
function png(size, {scale = 1, background} = {}) {
    const inner = Math.round(size * scale)
    const image = sharp(Buffer.from(svg(mark, content).replace('<svg ', `<svg width="${inner}" height="${inner}" `)))
    const pad = Math.floor((size - inner) / 2)
    return image.extend({top: pad, left: pad, bottom: size - inner - pad, right: size - inner - pad, background: background ?? {r: 0, g: 0, b: 0, alpha: 0}})
        .flatten(background ? {background} : false).png({compressionLevel: 9}).toBuffer()
}
const pub = f => path.join(root, 'website/public', f)
const write = (f, buf) => fs.writeFileSync(pub(f), buf)
const white = '#ffffff'
write('favicon-16x16.png', await png(16))
write('favicon-32x32.png', await png(32))
write('apple-touch-icon.png', await png(180, {scale: 0.74, background: white}))
write('icon-192.png', await png(192))
write('icon-512.png', await png(512))
// maskable: the logo inside the safe zone (the middle circle of 80%), on a full square
write('icon-maskable-512.png', await png(512, {scale: 0.56, background: white}))

// favicon.ico: 16, 32 and 48 px PNGs in an ICO container (one 6-byte header, a 16-byte entry each)
const frames = await Promise.all([16, 32, 48].map(s => png(s)))
const head = Buffer.alloc(6 + 16 * frames.length)
head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(frames.length, 4)
let offset = head.length
frames.forEach((frame, i) => {
    const s = [16, 32, 48][i], at = 6 + 16 * i
    head.writeUInt8(s, at); head.writeUInt8(s, at + 1); head.writeUInt8(0, at + 2); head.writeUInt8(0, at + 3)
    head.writeUInt16LE(1, at + 4); head.writeUInt16LE(32, at + 6); head.writeUInt32LE(frame.length, at + 8); head.writeUInt32LE(offset, at + 12)
    offset += frame.length
})
write('favicon.ico', Buffer.concat([head, ...frames]))

write('site.webmanifest', JSON.stringify({
    name: 'threepipe', short_name: 'threepipe', start_url: '/', display: 'standalone',
    background_color: white, theme_color: '#111111',
    icons: [
        {src: '/icon-192.png', sizes: '192x192', type: 'image/png'},
        {src: '/icon-512.png', sizes: '512x512', type: 'image/png'},
        {src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable'},
    ],
}, null, 2) + '\n')
console.log('mark', mark, '\n' + [...Object.keys(out), ...['favicon.ico', 'favicon-16x16.png', 'favicon-32x32.png', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'site.webmanifest'].map(f => 'website/public/' + f)].join('\n'))
