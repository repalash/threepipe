// The logo of the pages' loading state (src/page/loader.svg, logo-outline.svg) is a copy of the drawing in threepipe
// (src/plugins/interaction/loaders/logo.ts): the worker has no build step to make it from there. This fails when they drift.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {test} from 'node:test'

const cloud = path.resolve(import.meta.dirname, '..'), read = f => fs.readFileSync(path.join(cloud, f), 'utf8')
const source = read('../../src/plugins/interaction/loaders/logo.ts')
const text = name => new RegExp(`const ${name} = '([^']+)'`).exec(source)[1]

test('the loading logo is threepipe\'s: the outline, the back and the bands, in their order', () => {
    const under = text('under'), bands = [...source.matchAll(/\['(M[^']+)'( \+ under)?, \d, [\d.]+\]/g)].map(m => m[1] + (m[2] ? under : ''))
    assert.equal(bands.length, 4)
    const outline = text('logoOutline'), paths = [...read('src/page/loader.svg').matchAll(/ d="([^"]+)"/g)].map(m => m[1])
    // the grey track, then the logo: its back in two parts, and the bands over it
    assert.deepEqual(paths, [outline, outline, text('logoBack'), outline, ...bands])
    assert.ok(read('src/page/logo-outline.svg').includes(`d="${outline}"`))
})
