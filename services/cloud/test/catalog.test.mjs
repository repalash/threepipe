import {test} from 'node:test'
import assert from 'node:assert/strict'
import {authorsProblem, CATALOG_KINDS, fileView, FRAMES_MAX, generatorProblem, httpUrl, kindFilesProblem, linkFileName, linkPath, metadataUrlProblem, normTag, pickFile, siblingUrl, spdxLicense, tagProblem} from '../src/catalogRules.ts'
import {CATALOG_KINDS as SCRIPT_KINDS, assetProblems, toAsset, writeBatches} from '../../../scripts/sample-assets/catalog-tables.mjs'
import fs from 'node:fs'
import {FILE_VIEWS as SHARED_VIEWS, IMAGE_FORMATS as SHARED_IMAGES} from '../../../scripts/sample-assets/kind-files.mjs'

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
    assert.equal(tagProblem('family:garage-door'), '')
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

// the image and file kinds (scripts/sample-assets/kind-files.mjs, shared by the Worker and the catalog scripts)
const img = (url, o) => ({format: url.split('.').pop(), url: `https://files.threepipe.org/a/x/${url}`, is_default: false, ...o})
const frames = n => Array.from({length: n}, (_, i) => img(`frame_${String(i + 1).padStart(4, '0')}.png`, i ? {} : {is_default: true}))

test('kinds: the Worker and the catalog scripts know the same ones, image and file among them', () => {
    assert.deepEqual([...CATALOG_KINDS], SCRIPT_KINDS)
    for (const k of ['image', 'file']) assert.ok(CATALOG_KINDS.includes(k), k)
})

test('kindFilesProblem: an image is a picture in a browser image format', () => {
    for (const fmt of ['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif', 'svg']) assert.equal(kindFilesProblem('image', [img('a.' + fmt, {is_default: true})], {}), '', fmt)
    // other sizes of one picture
    assert.equal(kindFilesProblem('image', [img('a.png', {is_default: true}), img('a-2048.webp', {resolution: '2048'})], {width: 4096, height: 2048}), '')
    assert.match(kindFilesProblem('image', [img('a.hdr', {is_default: true})], {}), /format hdr: an image is png, jpg/)
    assert.match(kindFilesProblem('image', [img('a.png', {is_default: true}), img('a.psd')], {}), /files\[1\]: format psd/)
    assert.match(kindFilesProblem('image', [{format: 'png', map_urls: {color: 'https://x/c.png'}, is_default: true}], {}), /with its url/)
    // the other kinds are not checked here
    assert.equal(kindFilesProblem('texture', [img('a.hdr', {is_default: true})], {}), '')
    assert.equal(kindFilesProblem('animation', [img('a.glb', {is_default: true})], {frames: 120, fps: 30}), '')
})

test('kindFilesProblem: a preset is a json file for an app', () => {
    const json = (o = {}) => [{format: 'json', url: 'https://files.threepipe.org/a/x/dark-field.json', is_default: true, ...o}]
    assert.equal(kindFilesProblem('preset', json(), {preset: {app: 'photo-studio', type: 'lighting'}}), '')
    assert.match(kindFilesProblem('preset', json({format: 'zip'}), {preset: {app: 'photo-studio', type: 'lighting'}}), /a preset is a json file/)
    assert.match(kindFilesProblem('preset', json(), {}), /metadata\.preset: \{app, type\}/)
    assert.match(kindFilesProblem('preset', json(), {preset: {app: 'Photo Studio', type: 'lighting'}}), /metadata\.preset/)
    assert.match(kindFilesProblem('preset', json(), {preset: {app: 'photo-studio', type: 'lighting', lights: 3}}), /preset\.lights: not a field/)
})

test('kindFilesProblem: a sequence is its frames in order, metadata.frames {count, fps}', () => {
    assert.equal(kindFilesProblem('image', frames(112), {frames: {count: 112, fps: 24}}), '')
    assert.ok(FRAMES_MAX >= 1000)
    assert.match(kindFilesProblem('image', frames(12), {frames: {count: 11, fps: 24}}), /count: the number of frames, its files \(12\)/)
    assert.match(kindFilesProblem('image', frames(12), {frames: {count: 12}}), /fps/)
    assert.match(kindFilesProblem('image', frames(12), {frames: {count: 12, fps: 0}}), /fps/)
    assert.match(kindFilesProblem('image', frames(12), {frames: {count: 12, fps: 24, loop: true}}), /frames\.loop: not a field/)
    assert.match(kindFilesProblem('image', frames(12), {frames: 12}), /\{count, fps\}/)
    assert.match(kindFilesProblem('image', frames(1), {frames: {count: 1, fps: 24}}), /two frames or more/)
    // the first frame is the default: the files' order is the frames'
    const late = frames(3).map((x, i) => ({...x, is_default: i === 2}))
    assert.match(kindFilesProblem('image', late, {frames: {count: 3, fps: 24}}), /first frame is its default/)
})

test('kindFilesProblem and fileView: a file is any format, the extension of its url', () => {
    const file = (url, format = url.split('.').pop()) => [{format, url: `https://files.threepipe.org/a/x/${url}`, is_default: true}]
    for (const u of ['apply.py', 'README.md', 'bundle.zip', 'crash.mp4', 'crash-stereo.wav', 'scene.blend', 'scene.blend1', 'map_info.json', 'index.html', 'shot.png']) assert.equal(kindFilesProblem('file', file(u), {}), '', u)
    assert.equal(kindFilesProblem('file', file('photo.jpeg', 'jpg'), {}), '') // the scripts write jpg for .jpeg
    assert.equal(kindFilesProblem('file', [{format: 'bin', url: 'https://example.com/download', is_default: true}], {}), '') // no extension: any format
    assert.match(kindFilesProblem('file', file('bundle.zip', 'glb'), {}), /format glb: a file's format is the extension of its url \(zip\)/)
    assert.match(kindFilesProblem('file', [{format: 'zip', map_urls: {a: 'https://x/a.zip'}, is_default: true}], {}), /a download with its url/)
    // metadata.view comes from the format: one sent is not checked (a write replaces it), so a stale one doesn't refuse a row
    assert.equal(kindFilesProblem('file', file('crash.mp4'), {view: 'video'}), '')
    assert.equal(kindFilesProblem('file', file('bundle.zip'), {view: 'text'}), '')
    assert.deepEqual(['md', 'py', 'html', 'svg', 'json', 'pdf', 'mp4', 'webm', 'mp3', 'wav', 'zip', 'blend', 'psd', undefined].map(fileView),
        ['markdown', 'text', 'text', 'text', 'text', 'pdf', 'video', 'video', 'audio', 'audio', 'download', 'download', 'download', 'download'])
})

test('assetProblems (the catalog scripts): an image sequence of 112 frames, a file; a wrong format', () => {
    const base = {source: 'e2e', name: 'x', label: 'X', status: 'ok', tags: [], license: 'MIT', authors: null, metadata: {}}
    const seq = frames(112)
    assert.deepEqual(assetProblems({...base, kind: 'image', url: seq[0].url, files: seq, metadata: {frames: {count: 112, fps: 24}}}), [])
    // without metadata.frames, 112 files are over the limit, and the frames are files a stable link can't tell apart
    const plain = assetProblems({...base, kind: 'image', url: seq[0].url, files: seq})
    assert.ok(plain.some(x => /files: up to 100/.test(x)) && plain.some(x => /two files with the same format/.test(x)), plain.join('; '))
    const zip = [{format: 'zip', url: 'https://files.threepipe.org/a/x/b.zip', is_default: true}]
    assert.deepEqual(assetProblems({...base, kind: 'file', url: zip[0].url, files: zip}), [])
    assert.ok(assetProblems({...base, kind: 'image', url: zip[0].url, files: zip}).some(x => /format zip: an image/.test(x)))
})

test('toAsset (the catalog scripts): a file\'s stored metadata.view is replaced by its format\'s', () => {
    const row = {kind: 'file', source: 'e2e', name: 'b', label: 'B', url: 'https://files.threepipe.org/a/x/b.zip', license: 'MIT', tags: '[]',
        metadata: JSON.stringify({view: 'text', files: [{default: true, format: 'zip', url: 'https://files.threepipe.org/a/x/b.zip'}]})}
    const {asset, problems} = toAsset(row)
    assert.deepEqual(problems, [])
    assert.equal(asset.metadata.view, 'download')
})

test('the /catalog page\'s copies of IMAGE_FORMATS and FILE_VIEWS are kind-files.mjs\'s (it is a plain script: it keeps its own)', () => {
    const page = fs.readFileSync(new URL('../src/page/catalog.client.js', import.meta.url), 'utf8')
    const images = /^const IMAGE_FORMATS = new Set\((\[[^\]]*\])\)$/m.exec(page)
    const views = /^const FILE_VIEWS = (\{[\s\S]*?\n\})$/m.exec(page)
    assert.ok(images && views, 'the page declares IMAGE_FORMATS and FILE_VIEWS as before')
    // the literals only: arrays and an object of arrays of strings
    const value = text => new Function('return (' + text + ')')()
    assert.deepEqual([...value(images[1])].sort(), [...SHARED_IMAGES].sort())
    assert.deepEqual(value(views[1]), SHARED_VIEWS)
})

test('writeBatches (the catalog scripts): a request of at most 4,000 files, as the Worker takes', () => {
    const seq = n => ({source: 'e2e', name: 'long' + n, files: Array.from({length: 1000}, () => ({})), tags: [], parts: []})
    const batches = writeBatches([0, 1, 2, 3, 4, 5, 6].map(seq))
    assert.deepEqual(batches.map(b => b.reduce((t, a) => t + a.files.length, 0)), [3000, 3000, 1000]) // 800 statements: 3 a request
    const small = Array.from({length: 100}, (_, n) => ({source: 'e2e', name: 's' + n, files: Array.from({length: 45}, () => ({})), tags: [], parts: []}))
    assert.ok(writeBatches(small).every(b => b.reduce((t, a) => t + a.files.length, 0) <= 4000))
})

test('linkPath: the asset by its name and a format it has, else a file next to it', () => {
    const files = [f({format: 'glb', url: 'https://x.y/helmet-1a2b.glb'}), f({format: 'gltf', url: 'https://x.y/h.gltf'}), f({format: 'zip', url: null})]
    assert.deepEqual(linkPath('Helmet', 'Helmet.glb', files), {format: 'glb'})
    assert.deepEqual(linkPath('Helmet', 'Helmet.gltf', files), {format: 'gltf'})
    for (const p of ['Helmet.bin', 'Helmet.zip', 'helmet-1a2b.glb', 'Textures/colormap.png', 'Textures/Helmet.glb', 'Helmet'])
        assert.deepEqual(linkPath('Helmet', p, files), {sibling: p}, p)
    assert.equal(linkFileName('cottage.zip', 'zip'), 'cottage.zip')
    assert.deepEqual(linkPath('cottage.zip', 'cottage.zip', [f({format: 'zip'})]), {format: 'zip'})
})

test('siblingUrl: in the default file\'s folder, never out of it', () => {
    const u = 'https://files.threepipe.org/a/f7cd/present-a.glb?v=1'
    assert.equal(siblingUrl(u, 'Textures/colormap.png'), 'https://files.threepipe.org/a/f7cd/Textures/colormap.png')
    assert.equal(siblingUrl(u, 'wood grain#1.png'), 'https://files.threepipe.org/a/f7cd/wood%20grain%231.png')
    assert.equal(siblingUrl(u, '%2e%2e/x.png'), 'https://files.threepipe.org/a/f7cd/%252e%252e/x.png')
    for (const p of ['', '..', '../x.png', 'a/../../x.png', './x.png', '/x.png', '//evil.example/x', 'a//b', 'a\\..\\b', 'a/', 'x\r\ny', 'x'.repeat(501)])
        assert.equal(siblingUrl(u, p), undefined, p)
    assert.equal(siblingUrl('https://evil.example/a/https:', 'https:/other.example/x'), 'https://evil.example/a/https%3A/other.example/x')
    // a file at a host's root: next to it is the whole host
    assert.equal(siblingUrl('https://example.com/car.glb', 'login'), undefined)
})
