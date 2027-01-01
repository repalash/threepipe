// Builds the grammars of generators/grammars (<name>.cga, the CGA text, and <name>.json, its registry) as
// RuntimeGeneratorPlugin modules: generators/dist/model-grammar-<name>.js, a module of a few lines that calls
// grammarModule of model-grammar.js with the text and the registry, and generators/dist/grammars.json (their names).
// It runs after tsc (`npm run build:generators`): each grammar is parsed and its registry checked with the built
// engine, so a bad one fails the build, not the page.
import {readdirSync, readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'

const here = import.meta.dirname
const grammars = join(here, 'grammars')
const dist = join(here, 'dist')

/** The names of the grammars (the .cga files, each with its .json) */
export function grammarNames() {
    return readdirSync(grammars).filter(f => f.endsWith('.cga')).map(f => f.slice(0, -4)).sort()
}

/**
 * The text and registry of a grammar. A registry with `"palette": "<name>"` gets the materials of
 * grammars/palettes/<name>.json that its text names (any quoted id: `Mat("Tile")`, or an id passed to a rule that sets
 * it), so a family of grammars (the rts-* buildings) shares one spec per material id: one material instance in the page
 * (the engine's caches are by spec) and one batch per material and chunk in a batched town. The registry's own
 * `materials` may add ids, not redefine the palette's.
 */
export function readGrammar(name) {
    const text = readFileSync(join(grammars, name + '.cga'), 'utf8')
    const registry = JSON.parse(readFileSync(join(grammars, name + '.json'), 'utf8'))
    if (registry.palette) {
        const palette = JSON.parse(readFileSync(join(grammars, 'palettes', registry.palette + '.json'), 'utf8')).materials
        const own = registry.materials ?? {}
        const clash = Object.keys(own).filter(id => id in palette)
        if (clash.length) throw new Error(`generators/grammars/${name}.json: ${clash.join(', ')} redefine the ${registry.palette} palette's materials`)
        // (and the ids a post stage's `materials` option gives its roles: they are not in the text)
        const named = new Set([...text.matchAll(/"([A-Za-z][A-Za-z0-9_]*)"/g)].map(m => m[1]))
        for (const e of registry.post ?? []) if (typeof e === 'object') for (const id of Object.values(e.materials ?? {})) named.add(id)
        registry.materials = {...Object.fromEntries(Object.entries(palette).filter(([id]) => named.has(id))), ...own}
        delete registry.palette
    }
    return {text, registry}
}

/** The module of a grammar; `engine` is the specifier of model-grammar.js (`./model-grammar.js` beside it) */
export function grammarModuleSource(name, text, registry, engine = './model-grammar.js') {
    const credit = /^\s*\/\/\s*@credit\s+(.*?)\s*$/m.exec(text)?.[1]
    return `// The grammar ${name} as a RuntimeGeneratorPlugin module, built by generators/build-grammars.mjs from
// generators/grammars/${name}.cga and ${name}.json.${credit ? `\n// ${credit}` : ''}
import {grammarModule} from ${JSON.stringify(engine)}

export const {generator, generate} = grammarModule(${JSON.stringify(text)}, ${JSON.stringify(registry)}, {name: ${JSON.stringify('model-grammar-' + name)}})
`
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
    const lib = await import(pathToFileURL(join(dist, 'lib/grammar/index.js')).href)
    const {grammarStages} = await import(pathToFileURL(join(dist, 'model-grammar.js')).href)
    const names = grammarNames(), pieces = {}, materials = {}
    for (const name of names) {
        const {text, registry} = readGrammar(name)
        try {
            lib.parseGrammarText(text)
            grammarStages(lib.parseGrammarRegistry(registry))
        } catch (e) {
            throw new Error(`generators/grammars/${name}: ${e.message}`)
        }
        writeFileSync(join(dist, `model-grammar-${name}.js`), grammarModuleSource(name, text, registry))
        // what is made with what: a piece's (its mesh id's) shape and a material, and the grammars that use them
        const used = new Set([...text.matchAll(/"([A-Za-z][A-Za-z0-9_]*)"/g)].map(m => m[1]))
        for (const [id, p] of Object.entries(registry.pieces ?? {})) if (used.has(id)) (pieces[id] ??= {shape: p.gen ?? 'model', in: []}).in.push(name)
        for (const id of Object.keys(registry.materials ?? {})) if (used.has(id)) (materials[id] ??= {in: []}).in.push(name)
    }
    writeFileSync(join(dist, 'grammars.json'), JSON.stringify(names.map(n => 'model-grammar-' + n), null, 1) + '\n')
    writeFileSync(join(dist, 'grammar-parts.json'), JSON.stringify({pieces, materials}, null, 1) + '\n')
    console.log(`${names.length} grammar modules in generators/dist: ${names.join(', ')}`)
}
