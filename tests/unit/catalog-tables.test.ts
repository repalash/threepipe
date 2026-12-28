/**
 * Unit tests for the catalog scripts' row conversion and checks (scripts/sample-assets/catalog-tables.mjs) and the
 * migration's rules (migrate-schema.mjs migrateRows): the contract of 2026-12-14 (status from our markers only, files
 * with format and variant, normalised tags, snake_case relations, a rerun-safe migration).
 */
import {describe, expect, it} from 'vitest'
// @ts-expect-error a script module without types
import * as tables from '../../scripts/sample-assets/catalog-tables.mjs'
// @ts-expect-error a script module without types
import {migrateRows, relationOf} from '../../scripts/sample-assets/migrate-schema.mjs'
// @ts-expect-error a script module without types
import {generatorOf, importsOf, pinRow} from '../../scripts/sample-assets/generators.mjs'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'

const {toAsset, fileShape, mapsVariants, singleFileDefault, spdxOf, statusOf, normaliseTags, assetProblems, linkProblems, licenceTerms, withLinks, writeBatches} = tables

const row = (over: Record<string, unknown> = {}) => ({
    kind: 'material', source: 'ambientcg', name: 'Tiles137D', label: 'Tiles 137 D', license: 'CC0-1.0',
    authors: JSON.stringify([{name: 'ambientCG', role: 'author', kind: 'organisation'}]), source_url: 'https://ambientcg.com/view?id=Tiles137D',
    url: 'https://example.org/Tiles137D_1K-JPG.zip', tags: JSON.stringify(['broken', 'Damaged ', 'tiles']),
    metadata: JSON.stringify({files: [
        {default: true, format: 'zip', load_as: 'acgzip', resolution: '1k', maps: 'jpg', url: 'https://example.org/Tiles137D_1K-JPG.zip'},
        {format: 'zip', load_as: 'acgzip', resolution: '1k', maps: 'png', url: 'https://example.org/Tiles137D_1K-PNG.zip'},
    ]}),
    ...over,
})

describe('status', () => {
    it('comes from our markers, never from a source tag (B1)', () => {
        const {asset, problems} = toAsset(row())
        expect(problems).toEqual([])
        expect(asset.status).toBe('ok')
        expect(asset.tags).toContain('broken') // the source's own word stays a tag
        expect(statusOf({broken: 'does not parse'})).toBe('broken')
        expect(statusOf({wip: 'framed wrong', hidden: 'a copy'})).toBe('wip')
        expect(statusOf({hidden: 'a copy'})).toBe('hidden')
        expect(statusOf({broken: ''})).toBe('ok')
    })
})

describe('tags', () => {
    it('are trimmed, one space inside, lower-case, once each (S3)', () => {
        expect(normaliseTags([' Rough  ', 'rough', 'pedestrian  crossing ', 'pbrSpecularGlossiness'])).toEqual(['rough', 'pedestrian crossing', 'pbrspecularglossiness'])
        expect(toAsset(row()).asset.tags).toEqual(['broken', 'damaged', 'tiles'])
    })
    it('refuses unknown facets', () => {
        const {problems} = toAsset(row({tags: JSON.stringify(['style:baroque'])}))
        expect(problems.join()).toMatch(/facet vocabulary/)
        expect(toAsset(row({tags: JSON.stringify(['rig:rocketbox-female'])})).problems).toEqual([])
    })
})

describe('files', () => {
    it('format is the extension, variant what tells the file apart (S1)', () => {
        expect(fileShape({format: 'draco', url: 'https://x.org/a/glTF-Draco/Box.gltf'})).toMatchObject({format: 'gltf', variant: 'draco'})
        expect(fileShape({format: 'gltf-embedded', url: 'https://x.org/Box.gltf'})).toMatchObject({format: 'gltf', variant: 'embedded'})
        expect(fileShape({format: 'binary-ktx-etc1s-draco', url: 'https://x.org/Box.glb'})).toMatchObject({format: 'glb', variant: 'ktx2-etc1s-draco'})
        expect(fileShape({format: 'tpgen', load_as: 'tpgen', url: 'https://x.org/model-oak.js'})).toEqual({format: 'js', load_as: 'tpgen', url: 'https://x.org/model-oak.js'})
        expect(fileShape({format: 'page', url: 'https://x.org/worlds2/index.html?scene=props'}).format).toBe('html')
        expect(fileShape({format: 'glb', url: 'https://x.org/temple-lines.glb.zip'})).toEqual({format: 'zip', url: 'https://x.org/temple-lines.glb.zip'})
        expect(fileShape({format: 'maps', map_urls: {color: 'https://x.org/c.jpg'}})).toMatchObject({format: 'jpg', variant: 'maps'})
        expect(fileShape({format: 'glb', variant: 'studio', url: 'https://x.org/s.glb'})).toMatchObject({format: 'glb', variant: 'studio'})
    })
    it('maps tell ambientCG zips apart: the PNG zip is variant png', () => {
        const files = toAsset(row()).asset.files
        expect(files.map((f: any) => f.variant)).toEqual([undefined, 'png'])
        expect(mapsVariants([{is_default: true, format: 'zip', maps: 'jpg', resolution: '2k'}, {format: 'zip', maps: 'jpg', resolution: '1k'}])[1].variant).toBeUndefined()
    })
    it('refuses two files a stable link cannot tell apart', () => {
        const m = JSON.stringify({files: [{default: true, format: 'glb', url: 'https://x.org/a.glb'}, {format: 'glb', url: 'https://x.org/b.glb'}]})
        expect(toAsset(row({kind: 'model', url: 'https://x.org/a.glb', metadata: m, tags: '[]'})).problems.join()).toMatch(/same format, variant/)
    })
    it('an environment that defaults to a zip gets its single EXR nearest 2k (F6)', () => {
        const files = singleFileDefault([
            {default: true, format: 'zip', load_as: 'acgzip', resolution: '2k', url: 'https://x.org/S_2K.zip'},
            {format: 'zip', load_as: 'acgzip', resolution: '1k', url: 'https://x.org/S_1K.zip'},
            {format: 'exr', resolution: '1.5k', width: 1536, height: 768, url: 'https://x.org/S_LQ.exr'},
            {format: 'exr', resolution: '6k', url: 'https://x.org/S_HQ.exr'},
        ])
        expect(files.map((f: any) => [f.url.split('/').pop(), !!f.default])).toEqual([['S_LQ.exr', true], ['S_2K.zip', false], ['S_1K.zip', false], ['S_HQ.exr', false]])
        const hdr = [{default: true, format: 'hdr', resolution: '2k', url: 'https://x.org/a.hdr'}]
        expect(singleFileDefault(hdr)).toBe(hdr)
    })
})

describe('checks (the contract)', () => {
    it('refuses URLs that are not http(s), invalid SPDX and author shapes', () => {
        const {asset} = toAsset(row())
        expect(assetProblems({...asset, url: 'javascript:alert(1)'}).join()).toMatch(/url: an http\(s\) URL/)
        expect(assetProblems({...asset, license: 'CC0-1.0; environment map CC-BY-3.0'}).join()).toMatch(/not an SPDX expression/)
        expect(assetProblems({...asset, authors: [{name: 'x', role: 'painter', kind: 'person'}]}).join()).toMatch(/role painter/)
        expect(assetProblems({...asset, status: 'gone'}).join()).toMatch(/status gone/)
        expect(assetProblems({...asset, metadata: {preview_model: {key: 'a/b', url: 'https://x.org/a.glb'}}}).join()).toMatch(/preview_on link/)
    })
    it('a licence written as a note becomes an SPDX expression (S7)', () => {
        expect(spdxOf('CC0-1.0; environment map CC-BY-3.0')).toEqual({license: 'CC0-1.0 AND CC-BY-3.0', note: 'CC0-1.0; environment map CC-BY-3.0'})
        expect(spdxOf('MIT')).toEqual({license: 'MIT'})
        expect(licenceTerms('GPL-3.0-only')).toEqual({commercial: 1, attribution: 1})
        expect(licenceTerms('LicenseRef-PDL-1.0')).toEqual({commercial: 1, attribution: 1})
        expect(licenceTerms('LicenseRef-NASA-Media')).toEqual({commercial: 1, attribution: 1})
        expect(licenceTerms('LicenseRef-ShareTextures')).toEqual({commercial: 1, attribution: 0})
    })
    it('relations are snake_case from one list (S6)', () => {
        expect(relationOf('plays-on')).toBe('plays_on')
        expect(linkProblems({from_asset: 'a/b', relation: 'preview_on', to_asset: 'a/c'})).toEqual([])
        expect(linkProblems({from_asset: 'a/b', relation: 'plays-on', to_asset: 'a/c'}).join()).toMatch(/relation plays-on/)
        expect(linkProblems({from_asset: 'a/b', relation: 'uses', to_asset: 'a/z'}, new Set(['a/b'])).join()).toMatch(/unknown asset a\/z/)
    })
})

describe('migrateRows', () => {
    const old = (set: string, name: string, over: Record<string, unknown> = {}) => ({id: `${set}-${name}`, created: '2026-12-06 03:11:25', set_name: set, name, label: name, kind: 'model',
        tags: '[]', license: null, authors: null, url: `https://samples.threepipe.org/${set}/${name}.glb`, metadata: JSON.stringify({files: [{default: true, format: 'glb', url: `https://samples.threepipe.org/${set}/${name}.glb`}]}), ...over})
    it('moves a bucket copy of others\' model to its source, hidden with a variant_of link when the source has it (S5)', () => {
        const rows = [
            old('khronos', 'DamagedHelmet', {license: 'CC-BY-4.0 AND CC-BY-NC-4.0'}),
            old('minimal', 'DamagedHelmet', {url: 'https://samples.threepipe.org/minimal/DamagedHelmet/glTF/DamagedHelmet.gltf',
                metadata: JSON.stringify({files: [{default: true, format: 'gltf', url: 'https://samples.threepipe.org/minimal/DamagedHelmet/glTF/DamagedHelmet.gltf'}]})}),
            old('demos', 'webgi-lights-only-env'),
        ]
        const m = migrateRows(rows, [])
        expect(m.problems).toEqual([])
        const copy = m.rows.find((r: any) => r.id === 'minimal-DamagedHelmet')
        expect([copy.source, copy.name, copy.license]).toEqual(['khronos', 'DamagedHelmet-minimal', 'CC-BY-4.0 AND CC-BY-NC-4.0'])
        const {asset} = toAsset(copy, {keepCreated: true})
        expect(asset.status).toBe('hidden')
        expect(asset.tags).toContain('minimal')
        // an added link has an id from what it links (the same on every run)
        expect(m.links).toContainEqual({id: expect.stringMatching(/^[A-Za-z0-9_-]{22}$/), from_asset: 'khronos/DamagedHelmet-minimal', relation: 'variant_of', to_asset: 'khronos/DamagedHelmet'})
        expect(migrateRows(rows, []).links).toEqual(m.links)
        expect(m.rows.find((r: any) => r.id === 'demos-webgi-lights-only-env').source).toBe('threepipe')
    })
    it('turns authors written as plain names into objects', () => {
        const m = migrateRows([old('ambientcg', 'Tiles1', {authors: JSON.stringify(['ambientCG']), license: 'CC0-1.0'})], [])
        expect(JSON.parse(m.rows[0].authors)).toEqual([{name: 'ambientCG', role: 'author', kind: 'organisation'}])
        expect(toAsset(m.rows[0], {keepCreated: true}).problems).toEqual([])
    })
    it('renames relations, drops the texture links and lists the ids it drops', () => {
        const rows = [old('models', 'a'), old('models', 'b'), {...old('models', 'texture-1'), kind: 'texture', tags: JSON.stringify(['embedded', 'baseColor'])}]
        const links = [{id: 'l1', from_asset: 'models/a', relation: 'variant-of', to_asset: 'models/b'}, {id: 'l2', from_asset: 'models/a', relation: 'uses', to_asset: 'models/texture-1'}]
        const m = migrateRows(rows, links)
        expect(m.links).toEqual([{id: 'l1', from_asset: 'threepipe/a', relation: 'variant_of', to_asset: 'threepipe/b'}])
        expect(m.dropLinkIds).toEqual(['l2'])
        expect(m.rows.find((r: any) => r.name === 'a').parts).toHaveLength(1)
    })
})

describe('writing with links', () => {
    const asset = (name: string) => ({source: 's', name, files: [], tags: [], parts: []})
    it('writes a link\'s target first, and a cycle of links in one request', () => {
        const assets = [...Array.from({length: 99}, (_, i) => asset(`a${i}`)), asset('x'), asset('y'), asset('page')]
        const links = [{from_asset: 's/x', relation: 'variant_of', to_asset: 's/y'}, {from_asset: 's/y', relation: 'variant_of', to_asset: 's/x'},
            {from_asset: 's/page', relation: 'uses', to_asset: 's/x'}]
        const written = withLinks(assets, links)
        const order = written.map((a: any) => a.name)
        expect(order.indexOf('page')).toBeGreaterThan(Math.max(order.indexOf('x'), order.indexOf('y')))
        const batches = writeBatches(written)
        const at = (n: string) => batches.findIndex((b: any[]) => b.some(a => a.name === n))
        expect(at('x')).toBe(at('y'))
        expect(batches.every((b: any[]) => b.length <= 100)).toBe(true)
        expect(written.find((a: any) => a.name === 'page').links).toEqual([{relation: 'uses', asset: 's/x'}])
    })
})

describe('generators, pinned by hash', () => {
    it('names the module and every chunk it imports with their sha256', async() => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gen-'))
        fs.mkdirSync(path.join(dir, 'chunks'))
        const files: Record<string, string> = {
            'model-oak.js': 'import { n as e } from "./chunks/prop-A.js";\nexport const generate = e',
            'chunks/prop-A.js': 'import "./util-B.js"; export const n = 1; const lazy = () => import("./lazy-C.js")',
            'chunks/util-B.js': 'export {}', 'chunks/lazy-C.js': 'export {}',
        }
        for (const [f, code] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), code)
        const hash = (f: string) => crypto.createHash('sha256').update(files[f]).digest('hex')
        expect(importsOf(files['chunks/prop-A.js'])).toEqual(['./util-B.js', './lazy-C.js'])
        const g = await generatorOf({base: 'https://files.threepipe.org/a/0123456789abcdef/', prefix: 'model-', dir}, 'oak', 3)
        expect(g).toEqual({url: 'https://files.threepipe.org/a/0123456789abcdef/model-oak.js', sha256: hash('model-oak.js'), load_as: 'tpgen', seed: 3, chunks: [
            {url: 'https://files.threepipe.org/a/0123456789abcdef/chunks/prop-A.js', sha256: hash('chunks/prop-A.js')},
            {url: 'https://files.threepipe.org/a/0123456789abcdef/chunks/util-B.js', sha256: hash('chunks/util-B.js')},
            {url: 'https://files.threepipe.org/a/0123456789abcdef/chunks/lazy-C.js', sha256: hash('chunks/lazy-C.js')},
        ]})
        // a row whose generator is a URL only (p/generators/v1/) gets the build's, and its tpgen file follows
        const oak = {source: 'threepipe', name: 'oak', kind: 'model', label: 'Oak', url: 'https://x.org/oak.glb', tags: '[]', license: 'CC-BY-4.0',
            metadata: JSON.stringify({generator: {url: 'https://files.threepipe.org/p/generators/v1/model-oak.js', load_as: 'tpgen', seed: 2},
                files: [{default: true, format: 'glb', url: 'https://x.org/oak.glb'}, {format: 'js', load_as: 'tpgen', url: 'https://files.threepipe.org/p/generators/v1/model-oak.js'}]})}
        expect(toAsset(oak).problems.join()).toMatch(/metadata.generator: url and sha256/)
        const pinned = await pinRow(oak, {base: 'https://files.threepipe.org/a/0123456789abcdef/', dir})
        const m = JSON.parse(pinned.metadata)
        expect([m.generator.url, m.generator.sha256, m.generator.seed, m.generator.chunks.length]).toEqual(['https://files.threepipe.org/a/0123456789abcdef/model-oak.js', hash('model-oak.js'), 2, 3])
        expect(m.files.filter((f: any) => f.load_as === 'tpgen').map((f: any) => f.url)).toEqual([m.generator.url])
        expect(toAsset(pinned).problems).toEqual([])
    })
})
