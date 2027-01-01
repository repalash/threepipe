import {test} from 'node:test'
import assert from 'node:assert/strict'
import {kindOf, summarize, THUMB_BYTES_MAX} from '../src/folderSummary.ts'

const f = (path, size = 10, uploaded = '2026-12-01T00:00:00.000Z') => ({path, size, uploaded})

test('kindOf', () => {
    for (const [path, kind] of [['a/index.html', 'page'], ['Fox.GLB', 'model'], ['x.usdz', 'model'], ['r.png', 'image'], ['sky.hdr', 'image'],
        ['v.mp4', 'video'], ['notes.md', 'doc'], ['app.js', 'other'], ['LICENSE', 'other'], ['png', 'other']]) assert.equal(kindOf(path), kind, path)
})

test('a folder without files (all deleted) has no summary', () => assert.equal(summarize([]), undefined))

test('count, size and the newest upload', () => {
    const s = summarize([f('a.png', 5, '2026-12-01T00:00:00.000Z'), f('b.png', 7, '2026-12-03T00:00:00.000Z'), f('c.png', 1, '2026-12-02T00:00:00.000Z')])
    assert.deepEqual([s.files, s.size, s.updated, s.more], [3, 13, '2026-12-03T00:00:00.000Z', undefined])
    assert.equal(summarize([f('a.png')], true).more, true)
})

test('a site is a page: its scripts, textures and models do not count, files next to it do', () => {
    const s = summarize([f('examples/index.html'), f('examples/fox/index.html'), f('examples/fox/fox.glb'), f('examples/fox/tex/wood.png'), f('demo.mp4')])
    assert.deepEqual(s.kinds, ['page', 'video'])
    assert.deepEqual([s.entry, s.entry_kind], ['examples/index.html', 'page'])
    assert.equal(s.thumb, undefined, 'a texture of the site is no picture of it')
})

test('the entry: page, model, video, write-up, image; README.md before other write-ups', () => {
    assert.equal(summarize([f('about.html'), f('index.html')]).entry, 'index.html')
    assert.equal(summarize([f('shot.png'), f('notes.md'), f('lamp.glb')]).entry, 'lamp.glb')
    assert.equal(summarize([f('a.md'), f('README.md'), f('z.png')]).entry, 'README.md')
    assert.equal(summarize([f('data.bin')]).entry_kind, 'other')
})

test('a licence page is not what a model\'s folder opens, a demo page is', () => {
    assert.equal(summarize([f('LICENSE.html'), f('lamp.glb')]).entry, 'lamp.glb')
    assert.equal(summarize([f('demo.html'), f('lamp.glb')]).entry, 'demo.html')
    assert.equal(summarize([f('license.html')]).entry, 'license.html')
})

test('a model with separate textures is not pictured by one of them', () => {
    const files = [f('scene.gltf'), f('scene.bin'), f('normal.png'), f('textures/a.png')]
    assert.equal(summarize(files).thumb, undefined)
    assert.equal(summarize([...files, f('scene.png')]).thumb, 'scene.png')
    assert.equal(summarize([...files, f('renders/preview.png')]).thumb, 'renders/preview.png')
    assert.equal(summarize([f('lamp.glb'), f('render.png')]).thumb, 'render.png', 'a .glb has its textures inside')
})

test('kinds: `other` only when there is nothing else', () => {
    assert.deepEqual(summarize([f('lamp.gltf'), f('lamp.bin')]).kinds, ['model'])
    assert.deepEqual(summarize([f('lamp.bin')]).kinds, ['other'])
})

test('the thumbnail: a preview by name, then the topmost image; never one too big or not shown by browsers', () => {
    assert.equal(summarize([f('a.png'), f('deep/screenshot-1.jpg')]).thumb, 'deep/screenshot-1.jpg')
    assert.equal(summarize([f('x/a.png'), f('z.png')]).thumb, 'z.png')
    assert.equal(summarize([f('index.html'), f('assets/og.png'), f('assets/b.png')]).thumb, 'assets/og.png')
    assert.equal(summarize([f('index.html'), f('render.png')]).thumb, 'render.png')
    assert.equal(summarize([f('index.html'), f('media/Screenshot 2026-12-25 at 10.00.png')]).thumb, 'media/Screenshot 2026-12-25 at 10.00.png')
    assert.equal(summarize([f('a.png', 3e6), f('b.png', 2e5)]).thumb, 'b.png', 'the lighter of two alike')
    assert.equal(summarize([f('fog.png'), f('a.png')]).thumb, 'a.png', '`og` is a whole word')
    assert.equal(summarize([f('big.png', THUMB_BYTES_MAX + 1), f('sky.exr')]).thumb, undefined)
})
