// The homepage model buttons' thumbnails: each loading preview (assets.js modelPosters, transparent WebGI frames of the models on their own)
// trimmed to the subject and fitted in a 128 px square, so the hero's buttons don't load six full-size previews.
//
//   npm run home:thumbnails                  writes tmp/home-thumbnails/<model>.webp
//
// Then upload the folder with `npm run cloud:upload -- tmp/home-thumbnails a/ --folder` and set its ID as
// `thumbnails` in website/.vitepress/theme/home/assets.js (ASSETS.md lists the folders).
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import {modelPosterUrl} from '../website/.vitepress/theme/home/assets.js'
import {studios} from '../website/.vitepress/theme/home/studios.js'

const size = 128, pad = 6
const out = path.resolve(import.meta.dirname, '../tmp/home-thumbnails')
fs.mkdirSync(out, {recursive: true})

for (const name of Object.keys(studios)) {
    const response = await fetch(modelPosterUrl(name))
    if (!response.ok) throw new Error(`${modelPosterUrl(name)}: ${response.status}`)
    const poster = Buffer.from(await response.arrayBuffer())
    // The courtyard preview is a whole room (opaque): a centred square of it. The studio subjects are cut out: trimmed
    // to their pixels, with a little room around them.
    const image = sharp(poster)
    const {width, height, hasAlpha} = await image.metadata()
    const subject = hasAlpha ? sharp(await image.trim().toBuffer()) : image.extract({
        left: Math.round((width - height) / 2), top: 0, width: height, height,
    })
    const file = path.join(out, name + '.webp')
    const clear = {r: 0, g: 0, b: 0, alpha: 0}
    await subject.resize(size - 2 * pad, size - 2 * pad, {fit: 'contain', background: clear})
        .extend({top: pad, bottom: pad, left: pad, right: pad, background: clear})
        .webp({quality: 82, alphaQuality: 90, effort: 6})
        .toFile(file)
    console.log(file, fs.statSync(file).size, 'bytes')
}
