import {describe, expect, test} from 'vitest'
import {existsSync, readdirSync, readFileSync} from 'node:fs'
import {join, resolve} from 'node:path'

// The example pages (examples/*/index.html) load only files that are in the repository: a helper of examples-utils
// that was removed (like simple-code-preview.mjs) gave a 404 and a script error on the page. Build outputs (dist/,
// script.js from script.ts) are checked by their source.

const root = resolve(__dirname, '../..')
const examples = readdirSync(join(root, 'examples'), {withFileTypes: true})
    .filter(d => d.isDirectory() && existsSync(join(root, 'examples', d.name, 'index.html')))
    .map(d => d.name)

/** A local path a page loads (a script src, a stylesheet href, a module in the import map) is in the repository */
function missingFiles(name: string): string[] {
    const dir = join(root, 'examples', name)
    const html = readFileSync(join(dir, 'index.html'), 'utf8')
    const refs = [
        ...[...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map(m => m[1]),
        ...[...html.matchAll(/<link\b[^>]*\brel="stylesheet"[^>]*\bhref="([^"]+)"/g)].map(m => m[1]),
    ]
    const importMap = html.match(/<script type="importmap">([\s\S]*?)<\/script>/)
    if (importMap) {
        try {
            refs.push(...Object.values(JSON.parse(importMap[1]).imports ?? {}) as string[])
        } catch {
            return ['the import map is not JSON']
        }
    }
    const missing: string[] = []
    for (const ref of refs) {
        if (/^(https?:)?\/\//.test(ref) || ref.startsWith('data:')) continue
        const path = resolve(dir, ref.split(/[?#]/)[0])
        if (!path.startsWith(root)) continue
        const rel = path.slice(root.length + 1)
        // build outputs: the package (or the core) whose dist it is must be there; a script.js is built from its
        // script.ts, .tsx or .jsx (examples/tsconfig.json compiles all three)
        const dist = rel.match(/^(?:(plugins\/[^/]+)\/)?dist\//)
        if (dist) {
            if (!existsSync(join(root, dist[1] ?? 'src'))) missing.push(ref)
            continue
        }
        if (rel.endsWith('.js') && ['.ts', '.tsx', '.jsx'].some(ext => existsSync(path.replace(/\.js$/, ext)))) continue
        if (!existsSync(path)) missing.push(ref)
    }
    return missing
}

describe('example pages', () => {
    test('there are example pages', () => {
        expect(examples.length).toBeGreaterThan(100)
    })
    test('each page loads only files that are in the repository', () => {
        const missing = examples.map(n => [n, missingFiles(n)] as const).filter(([, m]) => m.length)
        expect(Object.fromEntries(missing)).toEqual({})
    })
})

