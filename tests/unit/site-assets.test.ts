/**
 * The website's pages take their threepipe cloud URLs from website/.vitepress/theme/home/assets.js. The examples are
 * deployed without the website sources, so the gallery and the studio examples keep copies, and the getting-started
 * snippet writes its URLs out: they must name the same files.
 */
import {describe, expect, it} from 'vitest'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import * as assets from '../../website/.vitepress/theme/home/assets.js'

const root = resolve(import.meta.dirname, '../..')
const read = (file: string) => readFileSync(resolve(root, file), 'utf8')
const folderOf = (url: string) => /files\.threepipe\.org\/a\/([0-9a-f]{16})\//.exec(url)?.[1]

const names = ['courtyard', 'lamp', 'coupe', 'pagoda', 'olive', 'copper']
const known = new Set([
    assets.studio, assets.renderPosters, assets.turntableSheets, assets.shots, assets.editorShot, assets.models,
    ...names.map(assets.sourceModelUrl), ...Object.values(assets.backdrops),
].map(folderOf))

describe('site asset URLs', () => {
    it('assets.js names whole folders', () => {
        expect(known.has(undefined)).toBe(false)
        for (const name of names) expect(assets.modelUrl(name)).toBe(assets.models + name + '.glb')
    })

    it('home.css takes the backdrops from assets.js (--backdrop), not URLs of its own', () => {
        expect(read('website/.vitepress/theme/home/home.css')).not.toMatch(/files\.threepipe\.org/)
        expect(Object.keys(assets.backdrops).sort()).toEqual(['copper', 'coupe', 'lamp', 'olive', 'pagoda'])
    })

    it('the examples gallery keeps the same folders', () => {
        const gallery = read('examples/_index/gallery.mjs')
        const constant = (name: string) => new RegExp(`const ${name} = files \\+ '([0-9a-f]{16})/'`).exec(gallery)?.[1]
        expect(constant('renderPosters')).toBe(folderOf(assets.renderPosters))
        expect(constant('turntableSheets')).toBe(folderOf(assets.turntableSheets))
        expect(constant('shots')).toBe(folderOf(assets.shots))
    })

    it('every cloud URL in the pages, the studio examples and the guides is one of its folders', () => {
        const files = [
            'examples/_index/gallery.mjs', 'examples/studio-lamp/script.ts', 'examples/studio-reflections/script.ts',
            'website/guide/getting-started.md', 'website/guide/editors.md', 'website/plugin/SSGIPlugin.md',
            'website/.vitepress/theme/home/Home.vue', 'website/.vitepress/theme/home/Turntable.vue',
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
