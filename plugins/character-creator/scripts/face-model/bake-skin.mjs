// Bakes the skin of "nobody" into maps, on a GPU: node bake-skin.mjs <age> <folder>
// BAKE_URL is the page of a build of it with nobody-bake.patch.
import {mkdirSync, writeFileSync} from 'node:fs'
import {crc32, deflateSync} from 'node:zlib'
import {chromium} from 'playwright'

const [age, folder] = process.argv.slice(2), SIZE = 4096, TILE = 2048
// what the page can bake: its number, then scale, offset and power for 8 bits
const MAPS = {
    color: [0, [1, 1, 1, 1], [0, 0, 0, 0], 1 / 2.2],
    slope: [1, [0.25, 0.25, 1, 0.5], [0.5, 0.5, 0.5, 0], 1],
    rough: [2, [1, 1, 1, 1], [0, 0, 0, 0], 1],
}

/** A PNG of some channels of RGBA pixels */
function png(pixels, channels) {
    const row = SIZE * channels.length + 1, raw = Buffer.alloc(SIZE * row)
    for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) channels.forEach((c, k) => { raw[y * row + 1 + x * channels.length + k] = pixels[4 * (y * SIZE + x) + c] })
    }
    const chunk = (type, data) => {
        const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8)
        out.writeUInt32BE(data.length)
        body.copy(out, 4)
        out.writeUInt32BE(crc32(body), body.length + 4)
        return out
    }
    const head = Buffer.alloc(13)
    head.writeUInt32BE(SIZE)
    head.writeUInt32BE(SIZE, 4)
    head.set([8, channels.length === 1 ? 0 : 2], 8)
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

const browser = await chromium.launch({args: ['--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-webgpu']}), page = await browser.newPage()
await page.goto(`${process.env.BAKE_URL}?kayit=1&alet=0&lang=en&yas=${age}`)
await page.waitForFunction(() => window.nobody?.durum?.evre === 'isik' && !!window.nobody.durum.sure.dokunulur, null, {timeout: 180000})
await page.waitForTimeout(25000) // the last maps of the page come after it says that it is ready
mkdirSync(folder, {recursive: true})
for (const [name, how] of Object.entries(MAPS)) {
    const all = Buffer.alloc(4 * SIZE * SIZE), tiles = SIZE / TILE
    for (let j = 0; j < tiles; j++) {
        for (let i = 0; i < tiles; i++) {
            const text = await page.evaluate(async([[kind, scale, offset, power], x, y, w, size]) => {
                const url = await window.nobody.cagri('pisir', kind, x, y, w, size, scale, offset, power).then(v => new Promise(resolve => {
                    const reader = new FileReader()
                    reader.onload = () => resolve(reader.result)
                    reader.readAsDataURL(new Blob([v]))
                }))
                return url.split(',')[1]
            }, [how, i / tiles, j / tiles, 1 / tiles, TILE])
            const tile = Buffer.from(text, 'base64')
            for (let r = 0; r < TILE; r++) tile.copy(all, 4 * ((j * TILE + r) * SIZE + i * TILE), 4 * r * TILE, 4 * (r + 1) * TILE)
        }
    }
    writeFileSync(`${folder}/${name}_rgb.png`, png(all, [0, 1, 2]))
    writeFileSync(`${folder}/${name}_a.png`, png(all, [3]))
}
await browser.close()
