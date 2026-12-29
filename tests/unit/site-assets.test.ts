/**
 * The website's pages take their threepipe cloud URLs from website/.vitepress/theme/home/assets.js. The studio examples
 * are deployed without the website sources, so they keep copies, and the getting-started snippet writes its URLs out:
 * they must name the same files.
 */
import {describe, expect, it} from 'vitest'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import * as assets from '../../website/.vitepress/theme/home/assets.js'
import {stages, studios} from '../../website/.vitepress/theme/home/studios.js'

const root = resolve(import.meta.dirname, '../..')
const read = (file: string) => readFileSync(resolve(root, file), 'utf8')
const folderOf = (url: string) => /files\.threepipe\.org\/a\/([0-9a-f]{16})\//.exec(url)?.[1]

const names = ['courtyard', 'lamp', 'coupe', 'pagoda', 'olive', 'copper', 'shapes', 'watch']
const known = new Set([
    assets.studio, assets.renderPosters, assets.modelPosters, assets.thumbnails, assets.shots, assets.editorShot, assets.tweakpaneShot, assets.models, assets.sets,
    ...names.map(assets.sourceModelUrl), ...Object.values(assets.environments),
].map(folderOf))

describe('site asset URLs', () => {
    it('assets.js names whole folders', () => {
        expect(known.has(undefined)).toBe(false)
        for (const name of names) expect(assets.modelUrl(name)).toBe(assets.models + name + '.glb')
        for (const name of names.slice(1)) expect(assets.setUrl(name)).toBe(assets.sets + name + '.glb')
    })

    it('home.css has no cloud URLs of its own', () => {
        expect(read('website/.vitepress/theme/home/home.css')).not.toMatch(/files\.threepipe\.org/)
    })

    it('every scene but the courtyard, a room of its own, has a set with its light and camera', () => {
        expect(Object.keys(studios).sort()).toEqual([...names].sort())
        expect(Object.keys(stages).sort()).toEqual(names.slice(1).sort())
    })

    it('the examples gallery has no cloud files of its own: its pictures are the catalog\'s example rows', () => {
        expect(read('examples/_index/gallery.mjs')).not.toMatch(/files\.threepipe\.org\/a\//)
    })

    it('every cloud URL in the pages, the studio examples and the guides is one of its folders', () => {
        const files = [
            'examples/_index/gallery.mjs', 'examples/studio-lamp/script.ts', 'examples/studio-reflections/script.ts',
            'website/guide/getting-started.md', 'website/guide/editors.md', 'website/plugin/SSGIPlugin.md',
            'website/.vitepress/theme/home/Home.vue',
            'website/.vitepress/theme/home/viewer.js', 'website/.vitepress/theme/home/docViewer.js',
            'website/.vitepress/theme/components/DocScene.vue', 'website/.vitepress/theme/home/home.css',
        ]
        for (const file of files) {
            for (const [url] of read(file).matchAll(/https:\/\/files\.threepipe\.org\/a\/[0-9a-f]{16}\/[^'"`)\s]*/g)) {
                expect(known.has(folderOf(url)), file + ': ' + url).toBe(true)
            }
        }
    })

    it('the studio examples load the files the homepage folder has, and the getting-started snippet the scene\'s', () => {
        const lamp = read('examples/studio-lamp/script.ts')
        expect(lamp).toContain(assets.sourceModelUrl('lamp'))
        expect(lamp).toContain(assets.environmentUrl)
        const coupe = read('examples/studio-reflections/script.ts')
        expect(coupe).toContain(assets.sourceModelUrl('coupe'))
        expect(coupe).toContain(assets.environmentUrl)
        // the snippet beside the live scene (docViewer.js): the same environment and model, the same load options
        const snippet = /<DocScene asset="lamp">([\s\S]*?)<\/DocScene>/.exec(read('website/guide/getting-started.md'))![1]
        const cdn = /const cdn = '([^']+)'/.exec(snippet)![1]
        const parts = [...snippet.matchAll(/cdn \+ '([^']+)'/g)].map(m => cdn + m[1])
        expect(parts).toEqual([assets.environmentUrl, assets.sourceModelUrl('lamp')])
        expect(snippet).toContain('{ autoCenter: true, autoScale: true }')
        expect(read('website/.vitepress/theme/home/docViewer.js')).toContain('{autoCenter: true, autoScale: true}')
    })
})
