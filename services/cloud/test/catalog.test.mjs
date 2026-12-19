import {test} from 'node:test'
import assert from 'node:assert/strict'
import {authorsProblem, generatorProblem, httpUrl, metadataUrlProblem, normTag, pickFile, spdxLicense, tagProblem} from '../src/catalogRules.ts'

test('normTag: trimmed, one space, lower case, NFC', () => {
    assert.equal(normTag('  Pedestrian   crossing '), 'pedestrian crossing')
    assert.equal(normTag('STYLE:Gothic'), 'style:gothic')
    assert.equal(normTag('café'), 'café')
})

test('tagProblem: free tags, the facets of facets.mjs, open facets', () => {
    assert.equal(tagProblem('wood'), '')
    assert.equal(tagProblem('style:gothic'), '')
    assert.equal(tagProblem('rig:rocketbox-female'), '')
    assert.equal(tagProblem('kit:kenney-city-kit-roads'), '')
    assert.match(tagProblem('kit:Bad Kit'), /slug/)
    assert.match(tagProblem('style:not-a-style'), /not a value of style:/)
    assert.match(tagProblem('colour:red'), /not one/)
    assert.match(tagProblem('rig:Bad Rig'), /slug/)
    assert.match(tagProblem(''), /empty/)
    assert.match(tagProblem('x'.repeat(101)), /at most 100/)
})

test('httpUrl: absolute http(s) only, nothing a header would split on', () => {
    for (const u of ['https://example.com/a.glb', 'http://example.com/x?y=1#z']) assert.ok(httpUrl(u), u)
    for (const u of ['javascript:alert(1)', 'data:text/html,x', '/relative.glb', 'ftp://example.com/a', 'https://example.com/a\r\nx: y', 'https://exa mple.com', '', null, 3])
        assert.ok(!httpUrl(u), String(u))
})

test('spdxLicense: SPDX expressions and LicenseRef', () => {
    for (const l of ['CC0-1.0', 'CC-BY-4.0', 'MIT OR Apache-2.0', 'CC0-1.0 AND CC-BY-3.0', 'LicenseRef-CC-BY-SA', 'GPL-3.0-only']) assert.ok(spdxLicense(l), l)
    for (const l of ['CC0-1.0; environment map CC-BY-3.0', 'cc0', 'Public domain', '']) assert.ok(!spdxLicense(l), l)
})

test('authorsProblem: {name, role, kind, url?, credit?}', () => {
    assert.equal(authorsProblem(null), '')
    assert.equal(authorsProblem([{name: 'Poly Haven', role: 'author', kind: 'organisation', url: 'https://polyhaven.com'}, {name: 'EZ-Tree', role: 'tool', kind: 'person', credit: 'EZ-Tree'}]), '')
    assert.match(authorsProblem([1, 'a']), /an object/)
    assert.match(authorsProblem([{evil: true}]), /unknown fields evil/)
    assert.match(authorsProblem([{name: 'x', role: 'boss', kind: 'person'}]), /role/)
    assert.match(authorsProblem([{name: 'x', role: 'author', kind: 'person', url: 'javascript:x'}]), /url/)
})

test('metadataUrlProblem: url and *_url keys at any depth', () => {
    assert.equal(metadataUrlProblem({links: [{label: 'a', url: 'https://a.b'}], generator: {url: 'https://x.y/g.js'}}), '')
    assert.equal(metadataUrlProblem({links: [{label: 'a', url: 'javascript:x'}]}), 'metadata.links[0].url')
    assert.equal(metadataUrlProblem({preview_model: {page_url: '/x'}}), 'metadata.preview_model.page_url')
})

const f = (o) => ({format: 'glb', variant: null, version: null, resolution: null, lod: null, url: 'u', is_default: 0, ...o})
const want = (o) => ({format: '', variant: '', version: '', res: '', lod: '', ...o})

test('pickFile: like the default for what is not asked', () => {
    const files = [f({format: 'hdr', resolution: '2k', url: 'hdr2k', is_default: 1}), f({format: 'exr', resolution: '4k', url: 'exr4k'}), f({format: 'hdr', resolution: '4k', url: 'hdr4k'}),
        f({format: 'exr', resolution: '1k', url: 'exr1k'})]
    assert.equal(pickFile(files, want({res: '4k'})).url, 'hdr4k') // the default's format first
    assert.equal(pickFile(files, want({format: 'exr'})).url, 'exr4k') // the first written of the format
    assert.equal(pickFile(files, want({format: 'exr', res: '1k'})).url, 'exr1k')
    assert.equal(pickFile(files, want({format: 'exr', res: '8k'})), undefined)
})

test('pickFile: variants, levels of detail and versions', () => {
    const files = [f({url: 'v2', version: 'v2', is_default: 1}), f({url: 'draco', variant: 'draco', version: 'v2'}), f({url: 'v10', version: 'v10'}), f({url: 'v1', version: 'v1'}),
        f({url: 'lod1', lod: 1, version: 'v2'}), f({format: 'blend', url: 'blend'})]
    assert.equal(pickFile(files, want({format: 'glb'})).url, 'v2') // the default matches
    assert.equal(pickFile(files, want({variant: 'draco'})).url, 'draco')
    assert.equal(pickFile(files, want({version: 'v1'})).url, 'v1')
    assert.equal(pickFile(files, want({lod: '1'})).url, 'lod1')
    // no default among the matches: plain before a variant, the latest version (numeric order)
    const noDefault = files.map(x => ({...x, is_default: 0}))
    assert.equal(pickFile(noDefault, want({format: 'glb'})).url, 'v10')
    assert.equal(pickFile(files, want({format: 'blend'})).url, 'blend')
})

test('generatorProblem: a module pinned by hash, with its chunks', () => {
    const h = 'a'.repeat(64)
    assert.equal(generatorProblem(undefined), '')
    assert.equal(generatorProblem({url: 'https://files.threepipe.org/a/0123456789abcdef/model-x.js', sha256: h, seed: 1}), '')
    assert.equal(generatorProblem({url: 'https://f/a/m.js', sha256: h, chunks: [{url: 'https://f/a/chunks/c.js', sha256: h}]}), '')
    assert.match(generatorProblem({url: 'https://f/a/m.js'}), /sha256/)
    assert.match(generatorProblem({url: 'https://f/a/m.js', sha256: 'ABC'}), /sha256/)
    assert.match(generatorProblem({url: 'https://f/a/m.js', sha256: h, chunks: [{url: 'https://f/a/c.js'}]}), /chunks/)
    assert.match(generatorProblem('x'), /url, sha256/)
    // on the files host: the module and every chunk in a generator folder (GENERATOR_FOLDERS)
    const folders = ['https://files.threepipe.org/a/d985790a6625dea0/']
    const g = (url, chunk) => ({url, sha256: h, chunks: [{url: chunk, sha256: h}]})
    assert.equal(generatorProblem(g('https://files.threepipe.org/a/d985790a6625dea0/model-x.js', 'https://files.threepipe.org/a/d985790a6625dea0/chunks/c.js'), folders), '')
    assert.match(generatorProblem(g('https://files.threepipe.org/a/0123456789abcdef/model-x.js', 'https://files.threepipe.org/a/d985790a6625dea0/chunks/c.js'), folders), /not in a generator folder/)
    assert.match(generatorProblem(g('https://files.threepipe.org/a/d985790a6625dea0/model-x.js', 'https://files.threepipe.org/a/0123456789abcdef/c.js'), folders), /0123456789abcdef\/c\.js is not/)
    assert.match(generatorProblem(g('https://files.threepipe.org/a/d985790a6625dea0x/model-x.js', 'https://files.threepipe.org/a/d985790a6625dea0/c.js'), folders), /not in a generator folder/)
    // a path that resolves outside the folder (.., %2e%2e), as the browser would load it
    const ok = 'https://files.threepipe.org/a/d985790a6625dea0/chunks/c.js'
    for (const u of ['https://files.threepipe.org/a/d985790a6625dea0/../0123456789abcdef/m.js', 'https://files.threepipe.org/a/d985790a6625dea0/%2e%2e/0123456789abcdef/m.js',
        'https://files.threepipe.org/a/d985790a6625dea0/./m.js', 'https://FILES.threepipe.org/a/d985790a6625dea0/m.js'])
        assert.match(generatorProblem(g(u, ok), folders), /not in a generator folder/, u)
})
