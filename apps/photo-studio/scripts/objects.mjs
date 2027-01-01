// The studio's objects as GLBs for the shared inventory of assets (https://files.threepipe.org/p/asset-inventory/board.html).
//   npm run objects -- <folder> [name ...]     <name>.glb, <name>.webp and objects.json in the folder
// In metres, the base at the origin, the front to +Z, and a role on each material (website/guide/asset-rules.md). The parts the
// studio moves are nodes with a name: whoever makes an object better keeps them. Then: npm run assets:families -- submit
import fs from 'node:fs'
import path from 'node:path'
import {Logger, NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {dedup, meshopt, prune, textureCompress, weld} from '@gltf-transform/functions'
import {chromium} from '@playwright/test'
import {MeshoptEncoder} from 'meshoptimizer'
import sharp from 'sharp'
import {createServer} from 'vite'

const [folder, ...only] = process.argv.slice(2)
if (!folder) throw new Error('npm run objects -- <folder> [name ...]')
fs.mkdirSync(folder, {recursive: true})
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
    const names = only.length ? only : await page.evaluate(() => window.names),
        list = {}
    for (const name of names) {
        const {glb, picture, ...info} = await page.evaluate(n => window.exportObject(n), name)
        const doc = await io.readBinary(Buffer.from(glb, 'base64'))
        await doc.transform(
            dedup(),
            prune(),
            weld(),
            textureCompress({encoder: sharp, targetFormat: 'webp', quality: 82}),
            meshopt({encoder: MeshoptEncoder, level: 'medium'})
        )
        const file = Buffer.from(await io.writeBinary(doc))
        fs.writeFileSync(path.join(folder, name + '.glb'), file)
        fs.writeFileSync(path.join(folder, name + '.webp'), Buffer.from(picture, 'base64'))
        list[name] = {...info, bytes: file.length}
        console.log(
            name.padEnd(22),
            String(info.triangles).padStart(7),
            'triangles',
            String(Math.round(file.length / 1024)).padStart(5),
            'KB ',
            info.size.join(' × '),
            'm',
            info.nodes.length ? info.nodes.length + ' parts' : ''
        )
    }
    fs.writeFileSync(path.join(folder, 'objects.json'), JSON.stringify(list, null, 1))
} finally {
    await browser.close()
    await server.close()
}
