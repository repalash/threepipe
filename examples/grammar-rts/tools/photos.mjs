// The photos of the town's buildings, small: opening a town loaded 195 MB of them, five of 2048 dots a material, and our look
// (looklab/style.ts) reads two. Writes photos/<material>-<colour|relief>.webp and photos/list.json: which address of the catalog is which
// file (null: not read, nothing is loaded). The catalog's own files stay as they are.
//   node examples/grammar-rts/tools/photos.mjs
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import sharp from 'sharp'

const out = new URL('../photos/', import.meta.url), palette = JSON.parse(readFileSync(new URL('../../../generators/grammars/palettes/rts.json', import.meta.url), 'utf8'))
mkdirSync(out, {recursive: true})
const urls = new Set(), names = {}
const walk = o => { if (typeof o === 'string') { if (/^https:\/\/files\.threepipe\.org\//.test(o)) urls.add(o) } else if (o && typeof o === 'object') Object.values(o).forEach(walk) }
walk(palette)
const list = {}, get = async u => { const r = await fetch(u); if (!r.ok) throw new Error(r.status + ' ' + u); return Buffer.from(await r.arrayBuffer()) }
let before = 0, after = 0
const pack = async (url, kind) => {
    const data = await get(url), name = url.split('/').pop().replace(/\.[a-z]+$/i, '').replace(/_(diff|nor_gl|basecolor|normal|color).*$/i, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '-' + kind + '.webp'
    const small = await sharp(data).resize({width: kind === 'relief' ? 512 : 1024, height: kind === 'relief' ? 512 : 1024, fit: 'inside', withoutEnlargement: true}).webp({quality: kind === 'relief' ? 84 : 80}).toBuffer()
    before += data.length; after += small.length; names[name] = (names[name] ?? 0) + 1
    if (names[name] > 1) throw new Error('two are called ' + name)
    writeFileSync(new URL(name, out), small); list[url] = name
}
for (const url of urls) {
    if (/\.(png|jpe?g|webp)$/i.test(url)) { await pack(url, 'colour'); continue }
    // (the material file says which picture is what)
    const m = JSON.parse((await get(url)).toString('utf8')), of = id => m.textures?.find(t => t.uuid === id)?.userData?.rootPath
    for (const [role, kind] of [['map', 'colour'], ['normalMap', 'relief']]) { const u = of(m[role]); if (u && !list[u]) await pack(u, kind) }
    for (const t of m.textures ?? []) { const u = t.userData?.rootPath; if (u && list[u] === undefined) list[u] = null }
}
// the house kit's own (keyart/kit.ts): the first buildings waited for these, 20 s on a slow line
const KIT = 'https://files.threepipe.org/a/896b6bee2af4e5e1/maps/'
for (const name of ['stone', 'slate', 'thatch', 'lime', 'oak', 'brick']) for (const [channel, kind] of [['color', 'colour'], ['normal', 'relief'], ['roughness', 'rough']]) {
    const url = `${KIT}${name}-${channel}-1k.jpg`, data = await get(url), size = kind === 'colour' ? 1024 : 512, small = await sharp(data).resize({width: size, height: size, fit: 'inside', withoutEnlargement: true}).webp({quality: 82}).toBuffer(), file = `kit-${name}-${kind}.webp`
    before += data.length; after += small.length
    writeFileSync(new URL(file, out), small); list[url] = file
}
writeFileSync(new URL('list.json', out), JSON.stringify(list, null, 1) + '\n')
// Gablecrown, the original, reads the others too (how rough, how shaded, how high): 512 dots are enough for those, in a list of its own
const all = {...list}
let more = 0
for (const [url, file] of Object.entries(list)) if (file === null) {
    const name = url.split('/').pop().replace(/\.[a-z]+$/i, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase() + '-small.webp', small = await sharp(await get(url)).resize({width: 512, height: 512, fit: 'inside', withoutEnlargement: true}).webp({quality: 78}).toBuffer()
    if (Object.values(all).includes(name)) throw new Error('two are called ' + name)
    writeFileSync(new URL(name, out), small)
    all[url] = name
    more += small.length
}
writeFileSync(new URL('list-all.json', out), JSON.stringify(all, null, 1) + '\n')
console.log('and for the original', (more / 1e6).toFixed(1), 'MB')
console.log(urls.size, 'materials;', Object.values(list).filter(Boolean).length, 'photos kept,', Object.values(list).filter(v => v === null).length, 'left out;', (before / 1e6).toFixed(0), 'MB ->', (after / 1e6).toFixed(1), 'MB')
