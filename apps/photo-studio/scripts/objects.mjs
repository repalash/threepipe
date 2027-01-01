// The studio's objects as GLBs for the shared inventory of assets (https://files.threepipe.org/p/asset-inventory/board.html).
//   npm run objects -- <folder> [name ...]     the models (light-studio-<name>.glb), their pictures and objects.json in the folder
//   npm run objects -- rows <folder> <url>     once `npm run cloud:upload -- <folder>/models a/ --folder` gave its url: rows.json for
//                                              `npm run assets:families -- submit`, and src/objects.json
// The pictures go to p/samples/threepipe/ (`npm run cloud:upload -- <folder>/pictures p/samples/threepipe/`).
// In metres, the base at the origin, the front to +Z, and a role on each material (website/guide/asset-rules.md). The parts the
// studio moves are nodes with a name, and what shines with its light are materials with one: whoever makes an object better keeps them,
// and the studio shows the new one (src/inventory.js). src/objects.json says which files are the same as what the studio builds.
import fs from 'node:fs'
import path from 'node:path'
import {Logger, NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {dedup, meshopt, prune, textureCompress, weld} from '@gltf-transform/functions'
import {chromium} from '@playwright/test'
import {MeshoptEncoder} from 'meshoptimizer'
import sharp from 'sharp'
import {createServer} from 'vite'

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'))
const about = read(path.join(import.meta.dirname, 'objects/list.json')),
    KNOWN = path.join(import.meta.dirname, '../src/objects.json'),
    PREFIX = 'light-studio-'

async function exportTo(folder, only) {
    const models = path.join(folder, 'models'),
        pictures = path.join(folder, 'pictures'),
        file = path.join(folder, 'objects.json')
    fs.mkdirSync(models, {recursive: true})
    const server = await createServer({
        root: path.resolve(import.meta.dirname, '..'),
        server: {port: 8152, strictPort: true},
        logLevel: 'error',
    })
    await server.listen()
    const browser = await chromium.launch({
        executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined,
        args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    })
    try {
        await MeshoptEncoder.ready
        const io = new NodeIO()
            .setLogger(new Logger(Logger.Verbosity.ERROR))
            .registerExtensions(ALL_EXTENSIONS)
            .registerDependencies({'meshopt.encoder': MeshoptEncoder})
        const page = await browser.newPage()
        page.on('pageerror', e => console.error('page:', e.message))
        await page.goto('http://localhost:8152/scripts/objects/')
        await page.waitForFunction(() => window.names, null, {timeout: 60000})
        const list = fs.existsSync(file) ? read(file) : {}
        for (const name of only.length ? only : await page.evaluate(() => window.names)) {
            if (!about[name]) throw new Error(name + ' is not in scripts/objects/list.json')
            const {glb, picture, ...info} = await page.evaluate(n => window.exportObject(n), name)
            const doc = await io.readBinary(Buffer.from(glb, 'base64'))
            await doc.transform(
                dedup(),
                prune({keepAttributes: true}), // the studio's own materials need the UVs of what shines
                weld(),
                textureCompress({encoder: sharp, targetFormat: 'webp', quality: 82}),
                meshopt({encoder: MeshoptEncoder, level: 'medium'})
            )
            const bytes = Buffer.from(await io.writeBinary(doc))
            fs.writeFileSync(path.join(models, PREFIX + name + '.glb'), bytes)
            fs.mkdirSync(path.join(pictures, PREFIX + name), {recursive: true})
            fs.writeFileSync(path.join(pictures, PREFIX + name, 'thumb-512.webp'), Buffer.from(picture, 'base64'))
            list[name] = {...info, bytes: bytes.length}
            fs.writeFileSync(file, JSON.stringify(list, null, 1))
            console.log(
                name.padEnd(22),
                `${info.triangles} triangles, ${Math.round(bytes.length / 1024)} KB, ${info.size.join(' × ')} m`,
                info.nodes.length ? `, ${info.nodes.length} parts that move` : ''
            )
        }
    } finally {
        await browser.close()
        await server.close()
    }
}

const author = (name, role, kind, url) => ({name, role, kind, url})
const AUTHORS = [
    author('repalash', 'author', 'person', 'https://github.com/repalash'),
    // the model that made it, and where: the name of a product does not say which
    {...author('GPT-6.3 Astra (OpenAI)', 'tool', 'ai', 'https://openai.com/index/introducing-gpt-6-3-astra/'), credit: 'Codex'},
]
/** As in scripts/sample-assets/facets.mjs */
const sizeClass = ([...size]) => {
    const d = Math.max(...size)
    return 'size:' + (d < 0.3 ? 'tiny' : d < 1.2 ? 'small' : d < 4 ? 'medium' : 'large')
}
function writeRows(folder, url) {
    const list = read(path.join(folder, 'objects.json')),
        known = {},
        rows = []
    for (const [name, {size, triangles, bytes, nodes, unit, origin}] of Object.entries(list)) {
        const {family, label, tags, about: text} = about[name],
            file = new URL(PREFIX + name + '.glb', url).href
        known[name] = {url: file, unit, origin, ...(nodes.length ? {parts: nodes} : {})}
        rows.push({
            family,
            name: PREFIX + name,
            label: label + ' (Light Studio)',
            license: 'MIT',
            source_url: 'https://studio.threepipe.org',
            authors: AUTHORS,
            url: file,
            thumb_url: `https://files.threepipe.org/p/samples/threepipe/${PREFIX + name}/thumb-512.webp`,
            size: bytes,
            triangles,
            tags: [...tags, sizeClass(size), 'light-studio', 'procedural', 'ai-assisted'],
            metadata: {
                description: `${text} ${size.map(x => x.toFixed(2)).join(' × ')} m.`,
                project: 'light-studio',
                ...(nodes.length
                    ? {moving_parts: nodes, note: 'Light Studio moves these nodes by name: a better version keeps them.'}
                    : {}),
                recipe: {generator: 'apps/photo-studio/scripts/objects.mjs', params: {name}, seed: 1},
                files: [{format: 'glb', lod: 0, url: file, size: bytes, triangles}],
            },
        })
    }
    fs.writeFileSync(path.join(folder, 'rows.json'), JSON.stringify({rows}, null, 1))
    fs.writeFileSync(
        KNOWN,
        '{\n' +
            Object.entries(known)
                .map(([name, it]) => `    "${name}": ${JSON.stringify(it)}`)
                .join(',\n') +
            '\n}\n'
    )
    console.log(rows.length, 'rows')
}

const [first, ...rest] = process.argv.slice(2)
if (first === 'rows' && rest.length === 2) writeRows(...rest)
else if (first && first !== 'rows') await exportTo(first, rest)
else throw new Error('npm run objects -- <folder> [name ...], or: npm run objects -- rows <folder> <url>')
