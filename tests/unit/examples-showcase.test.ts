/**
 * Unit tests for the showcase examples (scripts/sample-assets/showcase.mjs, used by add-example and fork-example): the
 * check that a page's threepipe imports are released versions and stay in its folder, and the list's update (a rerun
 * with the same name replaces the entry; a repo example's name is refused).
 */
import {describe, expect, it} from 'vitest'
// @ts-expect-error a script module without types
import {codeRefs, packagesIn, releaseProblems, showcaseEntry, upsertEntry} from '../../scripts/sample-assets/showcase.mjs'

const versions = {
    'threepipe': {versions: ['0.6.0', '0.7.0', '0.7.0-next.0'], latest: '0.7.0'},
    '@threepipe/plugin-tweakpane': {versions: ['0.5.0'], latest: '0.5.0'},
}
const map = (imports: Record<string, string>) => `<script type="importmap">${JSON.stringify({imports})}</script>`
const page = (imports: Record<string, string>, body = '<script type="module" src="./script.js"></script>') =>
    `<!doctype html><html><head>${map(imports)}${body}</head><body></body></html>`
const script = 'import {ThreeViewer} from "threepipe"\nimport {TweakpaneUiPlugin} from "@threepipe/plugin-tweakpane"\nimport {card} from "./utils/card.js"\n'

describe('releaseProblems', () => {
    it('passes a page whose threepipe imports are released versions on a CDN', () => {
        const files = {
            'index.html': page({
                'threepipe': 'https://cdn.jsdelivr.net/npm/threepipe@0.7.0/dist/index.mjs',
                '@threepipe/plugin-tweakpane': 'https://unpkg.com/@threepipe/plugin-tweakpane@0.5.0/dist/index.mjs',
            }),
            'script.js': script,
            'utils/card.js': 'import {UiConfigForm} from "threepipe"',
        }
        expect(packagesIn(files)).toEqual(['@threepipe/plugin-tweakpane', 'threepipe'])
        expect(releaseProblems(files, versions)).toEqual([])
    })

    it('says what is wrong: the repo\'s build, no version, a tag, a version npm lacks, the site\'s build, no map', () => {
        const problems = releaseProblems({
            'index.html': page({
                'threepipe': './../../dist/index.mjs',
                '@threepipe/plugin-tweakpane': 'https://cdn.jsdelivr.net/npm/@threepipe/plugin-tweakpane/dist/index.mjs',
                'a': 'https://cdn.jsdelivr.net/npm/threepipe@latest/dist/index.mjs',
                'b': 'https://cdn.jsdelivr.net/npm/threepipe@0.9.9/dist/index.mjs',
                'c': 'https://threepipe.org/dist/index.mjs',
            }),
            'script.js': 'import {x} from "@threepipe/plugin-svg-renderer"\nimport {y} from "../examples-utils/example-card.js"',
        }, versions)
        expect(problems.join('\n')).toMatch(/"threepipe" points outside the folder \(\.\/\.\.\/\.\.\/dist\/index\.mjs\): use a released build/)
        expect(problems.join('\n')).toMatch(/names no version of @threepipe\/plugin-tweakpane/)
        expect(problems.join('\n')).toMatch(/threepipe@latest, not an exact version/)
        expect(problems.join('\n')).toMatch(/threepipe@0\.9\.9, which is not on npm \(the latest: 0\.7\.0\)/)
        expect(problems.join('\n')).toMatch(/threepipe\.org's own build/)
        expect(problems.join('\n')).toMatch(/no import map names @threepipe\/plugin-svg-renderer/)
        expect(problems.join('\n')).toMatch(/\.\.\/examples-utils\/example-card\.js" points outside the folder/)
        expect(problems).toHaveLength(7)
    })

    it('needs an index.html and some threepipe', () => {
        expect(releaseProblems({'main.html': '<html></html>'}, versions)).toEqual([
            'no index.html at the top of the folder',
            'the page loads no threepipe: a showcase example is a threepipe page',
        ])
    })

    it('leaves out what comments say (a commented-out script or import)', () => {
        const files = {'index.html': '<!--<script src="https://unpkg.com/threepipe"></script>-->'
            + '<script src="https://cdn.jsdelivr.net/npm/threepipe@0.7.0/dist/index.js"></script>'
            + '<script type="module">\n// import {ThreeViewer} from "./../../dist/index.mjs"\n/* import "threepipe" */\nconsole.log(1)</script>'}
        expect(releaseProblems(files, versions)).toEqual([])
    })

    it('reads inline modules and a broken import map', () => {
        const refs = codeRefs({'index.html': '<script type="module">import {a} from "threepipe"; import("./b.js")</script>'})
        expect(refs.map((r: {ref: string}) => r.ref)).toEqual(['threepipe', './b.js'])
        expect(releaseProblems({'index.html': '<script type="importmap">{nope</script>'}, versions)[0]).toMatch(/import map is not JSON/)
    })
})

describe('the showcase list', () => {
    const entry = (folder: string, label = 'Popmotion, forked') => showcaseEntry({
        slug: 'popmotion-forked', source: 'threepipe', label, category: 'Animation', tags: ['Popmotion-Plugin', ' '],
        license: 'Apache-2.0', authors: [{name: 'repalash', role: 'author', kind: 'person'}], forkOf: 'threepipe/example-popmotion-plugin',
    }, folder)

    it('makes a page row of the a/ folder, derived from what it was forked from', () => {
        const e = entry('https://files.threepipe.org/a/0123456789abcdef/')
        expect(e).toMatchObject({
            name: 'example-popmotion-forked', kind: 'page', url: 'https://files.threepipe.org/a/0123456789abcdef/index.html',
            tags: ['example', 'showcase', 'animation', 'popmotion-plugin'],
            metadata: {source: 'https://files.threepipe.org/a/0123456789abcdef/', category: 'Animation', fork_of: 'threepipe/example-popmotion-plugin'},
            relations: [['derived_from', 'threepipe/example-popmotion-plugin']],
        })
        expect(() => showcaseEntry({slug: 'Not A Slug', label: 'x', category: 'y'}, 'https://x/')).toThrow(/a slug/)
        expect(() => showcaseEntry({slug: 'example-demo', label: 'x', category: 'y'}, 'https://x/')).toThrow(/without "example-"/)
    })

    it('adds an entry, and a rerun with the same name replaces it (the new a/ folder)', () => {
        const first = upsertEntry({builder: 'render-examples', assets: []}, entry('https://files.threepipe.org/a/0000000000000001/'))
        expect(first.updated).toBe(false)
        expect(first.list.builder).toBe('render-examples')
        const other = upsertEntry(first.list, {...entry('https://files.threepipe.org/a/0000000000000002/'), name: 'example-other', slug: 'other'})
        const again = upsertEntry(other.list, entry('https://files.threepipe.org/a/0000000000000003/', 'Popmotion, again'))
        expect(again.updated).toBe(true)
        expect(again.list.assets.map((a: {name: string}) => a.name)).toEqual(['example-popmotion-forked', 'example-other'])
        expect(again.list.assets[0]).toMatchObject({label: 'Popmotion, again', url: 'https://files.threepipe.org/a/0000000000000003/index.html'})
    })

    it('refuses a slug another source has: the slug picks the one row add-example renders and writes', () => {
        const first = upsertEntry({assets: []}, entry('https://files.threepipe.org/a/0000000000000001/'))
        expect(() => upsertEntry(first.list, {...entry('https://files.threepipe.org/a/0000000000000002/'), source: 'someone'})).toThrow(/is threepipe\/example-popmotion-forked's/)
    })

    it('refuses the name of an example in the repo', () => {
        expect(() => upsertEntry({assets: []}, entry('https://x/'), new Set(['threepipe/example-popmotion-forked']))).toThrow(/an example in the repo/)
    })
})
