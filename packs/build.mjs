// Builds the packs of this folder into packs/dist/<name>/, each a folder of its own that can be uploaded as it is:
// its pack.json and, for a kit or a thing, its modules. Runs after tsc (`npm run build:packs`).
import {copyFileSync, existsSync, mkdirSync, readdirSync} from 'node:fs'
import {join} from 'node:path'

const here = import.meta.dirname
for (const name of readdirSync(here)) {
    const manifest = join(here, name, 'pack.json')
    if (name === 'dist' || !existsSync(manifest)) continue
    mkdirSync(join(here, 'dist', name), {recursive: true})
    copyFileSync(manifest, join(here, 'dist', name, 'pack.json'))
    console.log('packs/dist/' + name)
}
