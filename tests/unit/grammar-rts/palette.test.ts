/**
 * The rts grammars' one material palette (generators/grammars/palettes/rts.json): every rts grammar takes it, each
 * material id has one spec in the page (so a batched town has one batch per material and chunk), every id a grammar
 * names resolves, and a grammar's own materials may not redefine the palette's (the build reader refuses).
 */
import {describe, expect, test} from 'vitest'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {grammarNames, readGrammar} from '../../../generators/build-grammars.mjs'

const dir = join(import.meta.dirname, '../../../generators/grammars/')
const RTS = grammarNames().filter(n => n.startsWith('rts-'))
const palette = JSON.parse(readFileSync(join(dir, 'palettes/rts.json'), 'utf8')).materials as Record<string, unknown>

describe('the rts palette', () => {
    test('every rts grammar takes the palette and defines no material of its own', () => {
        // (16 buildings and 2 siege engines)
        expect(RTS.length).toBe(18)
        for (const name of RTS) {
            const raw = JSON.parse(readFileSync(join(dir, name + '.json'), 'utf8'))
            expect(raw.palette, name).toBe('rts')
            expect(raw.materials, name).toBeUndefined()
        }
    })
    test('one spec per material id over all of them; every Mat("id") resolves', () => {
        const specs = new Map<string, string>()
        for (const name of RTS) {
            const {text, registry} = readGrammar(name)
            expect(registry.palette).toBeUndefined()
            for (const [id, spec] of Object.entries(registry.materials as Record<string, unknown>)) {
                const s = JSON.stringify(spec)
                expect(specs.get(id) ?? s, `${name}: ${id}`).toBe(s)
                specs.set(id, s)
                expect(palette[id], `${name}: ${id} is the palette's`).toBeDefined()
            }
            for (const m of text.matchAll(/Mat\("([A-Za-z0-9_]+)"\)/g)) expect(registry.materials[m[1]], `${name}: Mat("${m[1]}")`).toBeDefined()
        }
        expect(specs.size).toBe(Object.keys(palette).length)
    })
})
