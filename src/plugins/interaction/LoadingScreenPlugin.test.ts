/**
 * LoadingScreenPlugin unit tests: the file list markup and css. No layout engine here, so the tests check what the
 * layout depends on: every file is its own row (state, name and progress in separate elements), and the css keeps a
 * row on one line, truncates only the name and keeps the list inside the screen. The rendered layout at phone and
 * desktop widths was checked in a browser.
 */
import {afterAll, beforeAll, describe, expect, test, vi} from 'vitest'
import {readFileSync} from 'node:fs'

let tp: any

// a cold import of the package entry can take longer than the default 10 s hook timeout
const timeout = 60_000

// the node test setup has a document stub without elements that the plugin can use
const doc = (globalThis as any).document
const createElement = doc.createElement
/** An element with the members that the plugin uses. */
function fakeElement(tagName: string) {
    const classes = new Set<string>(), attributes: Record<string, string> = {}
    return {
        tagName: tagName.toUpperCase(), id: '', innerHTML: '', attributes,
        style: {setProperty(name: string, value: string) {
            (this as any)[name] = value
        }},
        classList: {
            add: (...names: string[]) => names.forEach(n => classes.add(n)), remove: (n: string) => classes.delete(n), contains: (n: string) => classes.has(n),
            toggle: (n: string, on = !classes.has(n)) => on ? classes.add(n) : classes.delete(n),
        },
        setAttribute: (name: string, value: string) => attributes[name] = value,
        prepend: () => undefined, appendChild: () => undefined, remove: () => undefined,
    }
}

beforeAll(async() => {
    // through the package entry: importing the plugin module alone runs into an import cycle
    tp = await import('../../index')
    doc.createElement = fakeElement
}, timeout)
afterAll(() => {
    doc.createElement = createElement
})

const files = new Map<string, {state: string, progress?: number}>([
    ['textures/map-normal-leather.jpg', {state: 'downloading', progress: 8}],
    ['https://example.com/hdr/env_metal_058_b_74127c4d30.exr', {state: 'downloading', progress: 44.4}],
    ['a&b.png', {state: 'adding'}],
])

// importers as AssetImporter has them: the kind of a file is from the mime type of its importer
const importers = [
    {ext: ['png', 'jpg'], mime: ['image/png', 'image/jpeg']},
    {ext: () => ['glb', 'gltf'], mime: ['model/gltf-binary']},
    {ext: ['mtl'], mime: ['model/mtl']},
    {ext: ['pmat'], mime: []},
]
const viewer = {assetManager: {importer: {importers}}, scene: {backgroundColor: null as any}}

/** The html of the file list for the process state. */
function filesHTML(options: Record<string, any> = {}) {
    const p = new tp.LoadingScreenPlugin()
    Object.assign(p, {logoMode: '2d', ...options})
    p._viewer = viewer
    p._updateMainDiv(files, false)
    return {p, html: p.filesElement.innerHTML as string}
}

const entries = (html: string) => html.split('<div class="loadingScreenFileEntry">').slice(1).map(e => e.replace(/<\/div>$/, ''))
const text = (html: string) => html.replace(/<span class="loadingScreen(?:FileStatus|ProcessState)">/g, ' ').replace(/<[^>]*>/g, '').replace(/ +/g, ' ').replace(/&amp;/g, '&')
const span = (cls: string) => new RegExp(`<span class="${cls}">(.*?)</span>`)

/** The declarations of the css rule whose whole selector is `selector` (after a rule, a comment or the start). */
function rule(css: string, selector: string) {
    const m = css.match(new RegExp(`(?:^|\\}|\\*/)\\s*${selector.replace(/[.#]/g, '\\$&')}\\s*\\{([^}]*)\\}`))
    expect(m, selector).toBeTruthy()
    return (m?.[1] ?? '').replace(/\s+/g, ' ')
}

describe('LoadingScreenPlugin file list', {timeout}, () => {
    test('each file is one row element with the state, the name and the progress in separate elements', () => {
        const {html} = filesHTML()
        expect(html).not.toContain('<br>')
        const rows = entries(html)
        expect(rows.length).toBe(files.size)
        expect(rows.map(text)).toEqual([
            'map-normal-leather.jpg 8% downloading',
            'env_metal_058_b_74127c4d30.exr 44% downloading',
            'a&b.png adding',
        ])
        expect(rows[1]).toContain('<span class="loadingScreenProcessState">downloading</span>')
        expect(rows[1].match(span('loadingScreenFileName'))?.[1]).toBe('env_metal_058_b_74127c4d30.exr')
        expect(rows[1].match(span('loadingScreenFileProgress'))?.[1]).toBe('44%')
        // names are escaped, and a file without progress has no progress element
        expect(rows[2].match(span('loadingScreenFileName'))?.[1]).toBe('a&amp;b.png')
        expect(rows[2]).not.toContain('loadingScreenFileProgress')
    })

    test('without process states and progress, a row has only the name', () => {
        const {html} = filesHTML({showProcessStates: false, showProgress: false})
        const rows = entries(html)
        expect(rows.length).toBe(files.size)
        expect(rows.map(text)).toEqual(['map-normal-leather.jpg', 'env_metal_058_b_74127c4d30.exr', 'a&b.png'])
        expect(rows.every(r => !r.includes('loadingScreenFileStatus'))).toBe(true)
    })

    test('css: a row stays on one line, only the name is truncated, and the list fits the screen', () => {
        // read from the file: vitest does not process css, so the imported `styles` string is empty here
        const css = readFileSync(new URL('./LoadingScreenPlugin.css', import.meta.url), 'utf8')
        expect(rule(css, '.loadingScreenFilesElement')).toMatch(/max-width: 100%/)
        // a fixed width with content at both edges: centered for any names
        expect(rule(css, '.loadingScreenFilesElement')).toMatch(/ width: 24rem/)
        const row = rule(css, '.loadingScreenFileEntry')
        expect(row).toMatch(/justify-content: space-between/)
        expect(row).toMatch(/white-space: pre/)
        // a long name does not widen the list or wrap the row
        const name = rule(css, '.loadingScreenFileName')
        expect(name).toMatch(/min-width: 0/)
        expect(name).toMatch(/overflow: hidden/)
        expect(name).toMatch(/text-overflow: ellipsis/)
        expect(rule(css, '.loadingScreenFileStatus')).toMatch(/flex-shrink: 0/)
    })
})

describe('LoadingScreenPlugin grouped file list', {timeout}, () => {
    function setup(options: Record<string, any> = {}) {
        const p = new tp.LoadingScreenPlugin()
        Object.assign(p, {logoMode: '2d', ...options}) // no WebGL here
        p._viewer = viewer
        const state = new Map<string, {state: string, progress?: number}>()
        return {state, rows: () => {
            p._updateMainDiv(state, false)
            return entries(p.filesElement.innerHTML).map(text)
        }}
    }
    const add = (state: Map<string, any>, n: number, name: (i: number) => string, value: any = {state: 'downloading'}) => {
        for (let i = 0; i < n; i++) state.set(name(i), value)
    }

    test('up to maxFileNames files are listed by name, more are one row per kind, and a single file keeps its name', () => {
        const {state, rows} = setup()
        add(state, 8, i => `t/${i}.png`)
        expect(rows().length).toBe(8)
        add(state, 500, i => `t/${i}.png?v=1`)
        state.set('scene.gltf', {state: 'processing'})
        state.set('a.mtl', {state: 'downloading'})
        state.set('b.mtl', {state: 'downloading'})
        state.set('c.pmat', {state: 'downloading'})
        state.set('d.bin', {state: 'downloading'})
        expect(rows()).toEqual(['scene.gltf processing', '+ 508 textures downloading', '+ 2 materials downloading', '+ 2 files downloading'])
    })

    test('the progress counts the finished files, the group stays for the last files, and never shows 100% before the end', () => {
        const {state, rows} = setup()
        add(state, 200, i => `${i}.png`)
        rows()
        for (let i = 0; i < 100; i++) state.delete(`${i}.png`)
        expect(rows()).toEqual(['200 textures 50% downloading'])
        state.set('100.png', {state: 'downloading', progress: 100})
        state.set('101.png', {state: 'downloading', progress: 100})
        expect(rows()).toEqual(['200 textures 51% downloading'])
        for (let i = 100; i < 199; i++) state.delete(`${i}.png`)
        expect(rows()).toEqual(['200 textures 99% downloading'])
        state.clear()
        expect(rows()).toEqual([])
    })

    test('failed files have their own row and do not change the count of the group', () => {
        const {state, rows} = setup()
        add(state, 20, i => `${i}.png`)
        rows()
        state.set('3.png', {state: 'error'})
        expect(rows()).toEqual(['20 textures 5% downloading', '3.png error'])
        state.set('4.png', {state: 'error'})
        expect(rows()).toEqual(['20 textures 10% downloading', '2 textures error'])
        for (let i = 0; i < 20; i++) if (i !== 3 && i !== 4) state.delete(`${i}.png`)
        expect(rows()).toEqual(['2 textures error'])
        // under a file, a group has a plus; a failed file is not one that brings others
        state.set('a.glb', {state: 'processing'})
        state.set('5.png', {state: 'downloading'})
        expect(rows()).toEqual(['a.glb processing', '+ 20 textures 95% downloading', '+ 2 textures error'])
    })

    test('a load after a gap longer than hideDelay starts a new count, a shorter gap does not', () => {
        vi.useFakeTimers()
        try {
            const {state, rows} = setup({hideDelay: 500})
            add(state, 10, i => `a${i}.png`)
            rows()
            state.clear()
            rows()
            vi.advanceTimersByTime(300)
            add(state, 10, i => `b${i}.png`)
            expect(rows()).toEqual(['20 textures 50% downloading'])
            state.clear()
            rows()
            vi.advanceTimersByTime(600)
            add(state, 3, i => `c${i}.png`)
            expect(rows()).toEqual(['c0.png downloading', 'c1.png downloading', 'c2.png downloading'])
        } finally {
            vi.useRealTimers()
        }
    })

    test('maxFileNames 0 always groups, and fileKinds names the kinds', () => {
        const {state, rows} = setup({maxFileNames: 0, fileKinds: {'image': 'images', '': 'items'}})
        add(state, 2, i => `${i}.jpg`)
        add(state, 2, i => `${i}.glb`)
        expect(rows()).toEqual(['2 images downloading', '2 items downloading'])
    })
})

describe('LoadingScreenPlugin loaders and progress', {timeout}, () => {
    function setup() {
        const p = new tp.LoadingScreenPlugin()
        const state = new Map<string, {state: string, progress?: number}>()
        p.logoMode = '2d'
        p._viewer = {assetManager: {...viewer.assetManager, processState: state}, scene: {backgroundColor: null}} // changing a setting refreshes
        const vars: Record<string, string> = {}
        p._mainDiv.style.setProperty = (k: string, v: string) => vars[k] = v
        return {p, state, vars, update: () => {
            p._updateMainDiv(state, false)
            return p.progress as number
        }}
    }

    test('the progress is the mean of the files of the load, 1 at its end, and starts again with the next one', () => {
        const {p, state, vars, update} = setup()
        p.showFileNames = false // the progress does not need the list
        expect(update()).toBe(0)
        state.set('a.glb', {state: 'downloading', progress: 50})
        state.set('b.glb', {state: 'downloading'})
        expect(update()).toBe(0.25)
        expect(vars['--loading-progress']).toBe('0.2500')
        state.set('a.glb', {state: 'processing'})
        expect(update()).toBe(0.5)
        state.set('b.glb', {state: 'error'})
        expect(update()).toBe(1)
        state.delete('a.glb')
        expect(update()).toBe(1)
        state.set('c.png', {state: 'downloading', progress: 10})
        expect(update()).toBeCloseTo(0.1)
    })

    test('addLoader adds and selects a loader, which gets the text and the progress', () => {
        const {p, state, update} = setup()
        const updates: number[] = []
        const other = new tp.LoadingScreenPlugin()
        p.loadingTextHeader = 'Go <1>'
        p.addLoader({name: 'Mine', html: (header: string) => `<i>${header.length}</i>`, update: (e: any, v: number) => {
            updates.push(v)
            e.innerHTML += '!' // kept: the html is only set again when it changes
        }})
        expect(p.loader).toBe('Mine')
        updates.length = 0
        p.loadingElement.innerHTML = p._loaderHTML = ''
        state.set('a.glb', {state: 'downloading', progress: 50})
        update()
        update()
        expect(updates).toEqual([0.5, 0.5])
        expect(p.loadingElement.innerHTML).toBe('<i>6</i>!!')
        p.addLoader({name: 'Mine', html: 'new'}, false)
        expect(p.spinners.filter((s: any) => s.name === 'Mine').length).toBe(1)
        expect(other.spinners.some((s: any) => s.name === 'Mine')).toBe(false)
    })

    test('the default, the index of an old file and an unknown name show the logo', () => {
        const {p, update} = setup()
        for (const loader of [p.loader, 0, 'not here']) {
            p.loader = loader
            update()
            expect(p.loadingElement.innerHTML).toContain('loadingScreenLogoFill')
            expect(p.logoElement.innerHTML).toBe('')
        }
    })

    test('an own logo image, or none, has the progress bar, and the colors that are set', () => {
        const {p, vars, update} = setup()
        for (const [logoImage, loader] of [['mine.png', 'Logo'], ['', 'Logo'], ['mine.png', 0], ['', 'not here']]) { // 0: from an older file
            p.logoImage = logoImage
            p.loader = loader
            p._viewer.scene.backgroundColor = new tp.Color('#101010')
            update()
            expect(p.loadingElement.innerHTML).toBe('<span class="loadingScreenBar"></span>')
            expect(p.logoElement.innerHTML).toBe(logoImage && '<img class="loadingScreenLogoImage" src="mine.png"/>')
            expect(vars['--b-background']).toBe('#ffffff')
            expect(p._mainDiv.style.color).toBe('#222222')
        }
    })

    test('the threepipe logo is over another loader', () => {
        const {p, update} = setup()
        p.loader = 'Progress bar'
        update()
        expect(p.logoElement.innerHTML).toContain('loadingScreenLogoFill')
    })

    test('start is called when the loader is on the screen, and its result when it changes', () => {
        const {p, update} = setup(), log: string[] = []
        p.addLoader({name: 'Mine', html: 'a', start: (element: any, plugin: any) => {
            log.push(element.innerHTML + (plugin === p))
            return () => log.push('stop')
        }})
        update()
        expect(log).toEqual(['atrue'])
        p.loader = 'Progress bar'
        expect(log).toEqual(['atrue', 'stop'])
        p._isHidden = true
        p.loader = 'Mine'
        expect(log.length).toBe(2)
        p.show() // without an update of the files after it
        expect(log.length).toBe(3)
        update()
        expect(log.length).toBe(3)
    })

    test('handwriting has a letter of the text in each span, escaped', () => {
        const {p, update} = setup()
        p.loader = 'Handwriting'
        p.loadingTextHeader = 'A<b'
        update()
        expect([...p.loadingElement.innerHTML.matchAll(/<tspan style="--i: (\d)">(.*?)<\/tspan>/g)].map((m: any) => m[1] + m[2])).toEqual(['0A', '1&lt;', '2b'])
    })

    test('css: the list has a fixed height, so the rows do not move the logo and the loader', () => {
        const css = readFileSync(new URL('./LoadingScreenPlugin.css', import.meta.url), 'utf8')
        const list = rule(css, '.loadingScreenFilesElement')
        expect(list).toMatch(/[^-]height: 4rem/)
        expect(list).toMatch(/flex-shrink: 0/)
    })
})

describe('LoadingScreenPlugin presets', {timeout}, () => {
    function look(options = {}, scene?: string) {
        const p = new tp.LoadingScreenPlugin({logoMode: '2d', ...options})
        p._viewer = {...viewer, scene: {backgroundColor: scene ? new tp.Color(scene) : null}}
        return p.look
    }

    test('every preset is the closest one to its own background, and its text can be read on it', () => {
        const light = (c: string) => new tp.Color(c).getRGB({}, tp.LinearSRGBColorSpace)
        const luminance = (c: string) => (({r, g, b}) => 0.2126 * r + 0.7152 * g + 0.0722 * b)(light(c))
        for (const [name, preset] of Object.entries<any>(tp.logoPresets)) {
            expect(look({}, preset.background).colors, name).toEqual(preset.colors)
            expect(look({preset: name}).background).toBe(preset.background)
            const [a, b] = [luminance(preset.background), luminance(preset.text)].sort((x, y) => y - x)
            expect((a + 0.05) / (b + 0.05), name).toBeGreaterThan(4.5)
        }
    })

    test('without a preset it follows the background of the scene, unless the flag is off', () => {
        expect(look().background).toBe('#ffffff')
        expect(look({}, '#16171b')).toMatchObject({background: '#16171b', text: tp.logoPresets.XYZ.text})
        expect(look({presetFromBackground: false}, '#16171b')).toEqual({...tp.logoPresets['Car paint']})
    })

    test('it follows the background of the scene when that changes, also when no file is loading', () => {
        const p = new tp.LoadingScreenPlugin({logoMode: '2d'}), vars: Record<string, string> = {}
        p._mainDiv.style.setProperty = (k: string, v: string) => vars[k] = v
        p._viewer = {...viewer, assetManager: {...viewer.assetManager, processState: new Map()}, scene: {backgroundColor: new tp.Color('#333333'), modelRoot: {children: []}}}
        p._backgroundChanged()
        expect(vars['--b-background']).toBe('#333333')
    })

    test('a preset with changes', () => {
        const sticker = look({preset: 'Sticker', colors: ['red'], textColor: '#123456'}, '#000000')
        expect(sticker).toEqual({...tp.logoPresets.Sticker, colors: ['red'], text: '#123456'})
        expect(look({background: '#1d1408'}).colors).toEqual(tp.logoPresets.Gold.colors)
    })

    test('the logo starts again for a preset with the same colors, and for another mode', () => {
        const {p} = filesHTML(), html = () => p.loadingElement.innerHTML
        p._viewer = {...viewer, assetManager: {...viewer.assetManager, processState: files}} // changing a setting refreshes
        p._isHidden = true // does not start
        const seen = new Set([html()])
        for (const change of [{preset: 'Paper'}, {preset: 'Sticker'}, {preset: 'Holographic'}, {logoMode: '3d'}]) {
            Object.assign(p, change)
            seen.add(html())
        }
        expect(tp.logoPresets.Paper.colors).toEqual(tp.logoPresets.Sticker.colors)
        expect(seen.size).toBe(5)
    })

    test('it covers a scene that is empty, or with a chosen preset, unless an opacity is set', () => {
        const opacity = (options: any, objects = 0) => {
            const p = new tp.LoadingScreenPlugin({logoMode: '2d', ...options})
            let value = ''
            p._mainDiv.style.setProperty = (k: string, v: string) => k === '--b-opacity' && (value = v)
            p._viewer = {...viewer, scene: {...viewer.scene, modelRoot: {children: Array(objects).fill({})}}}
            p._isHidden = true
            p.show()
            p._stop()
            p._updateMainDiv(files, false)
            return value
        }
        expect(opacity({})).toBe('1')
        expect(opacity({}, 1)).toBe('0.5')
        expect(opacity({preset: 'Gold'}, 1)).toBe('1')
        expect(opacity({preset: 'Gold', backgroundOpacity: 0.3})).toBe('0.3')
        expect(opacity({preset: 'Gold', logoImage: 'mine.png'})).toBe('0.5')
    })

    test('it fades out as it is when all is loaded, and minimizes when more files load', async() => {
        vi.useFakeTimers()
        try {
            const minimized = async(state: Map<string, any>) => {
                const p = new tp.LoadingScreenPlugin({logoMode: '2d', hideDelay: 500})
                const minimize = vi.fn()
                p.minimize = minimize
                p._viewer = {...viewer, assetManager: {...viewer.assetManager, processState: state}, scene: {backgroundColor: null, environment: {}, modelRoot: {children: [{}]}}}
                p._sceneUpdate({hierarchyChanged: true})
                await vi.advanceTimersByTimeAsync(900)
                return minimize.mock.calls.length
            }
            expect(await minimized(new Map())).toBe(0)
            expect(await minimized(new Map([['b.glb', {state: 'downloading'}]]))).toBe(1)
        } finally {
            vi.useRealTimers()
        }
    })

    test('the first argument can still be the container', () => {
        const element = {nodeType: 1}
        expect(new tp.LoadingScreenPlugin(element).container).toBe(element)
        expect(new tp.LoadingScreenPlugin({preset: 'Gold'}, element)).toMatchObject({container: element, preset: 'Gold'})
    })

    test('the colors are escaped: they can be from a file', () => {
        const {p} = filesHTML({colors: ['"><img src=x onerror=alert(1)>']})
        expect(p.loadingElement.innerHTML).not.toContain('<img')
    })
})

describe('LoadingScreenPlugin enabled', () => {
    /** A plugin in a scene with one object, and the files that load now */
    const inScene = (options: Record<string, any> = {}, scene: Record<string, any> = {}) => {
        const p = new tp.LoadingScreenPlugin({logoMode: '2d', ...options}), state = new Map<string, any>()
        p._viewer = {...viewer, assetManager: {...viewer.assetManager, processState: state}, scene: {backgroundColor: null, environment: null, modelRoot: {children: [{}]}, ...scene}}
        return {p, state, update: () => p._updateMainDiv(state)}
    }
    test('disabled during a load it stops its loader, and shows again when it is enabled before the end', () => {
        const {p, state, update} = inScene(), log: string[] = []
        p.addLoader({name: 'Mine', html: 'a', start: () => {
            log.push('start')
            return () => log.push('stop')
        }})
        state.set('a.glb', {state: 'downloading', progress: 10})
        update()
        expect(log).toEqual(['start'])
        p.enabled = false
        expect(log).toEqual(['start', 'stop'])
        update()
        p.show()
        expect([p.visible, p._mainDiv.style.display]).toEqual([false, 'none'])
        p.enabled = true
        expect([p.visible, p._mainDiv.style.display]).toEqual([true, 'flex'])
        expect(log).toEqual(['start', 'stop', 'start'])
        // nothing loads any more: enabling it does not bring it back
        p.enabled = false
        state.clear()
        p.enabled = true
        expect([p.visible, p._mainDiv.style.display]).toEqual([false, 'none'])
    })
    test('the first load covers a scene without an environment, the next ones are small: the scene was seen', async() => {
        vi.useFakeTimers()
        try {
            const {p, state, update} = inScene({hideDelay: 100}), load = () => {
                state.set('a.png', {state: 'downloading'})
                update()
                return p.isMinimized
            }
            p._isHidden = true
            expect(load()).toBe(false)
            state.clear()
            update()
            await vi.advanceTimersByTimeAsync(700)
            expect(p.visible).toBe(false)
            expect(load()).toBe(true)
            expect(p.visible).toBe(true)
            // not when the app does not want it small
            state.clear()
            update()
            await vi.advanceTimersByTimeAsync(700)
            p.minimizeOnSceneObjectLoad = false
            expect(load()).toBe(false)
        } finally {
            vi.useRealTimers()
        }
    })
    test('what comes after the download has no number, and the small box goes when nothing is left', () => {
        const {p, state, update} = inScene()
        state.set('a.glb', {state: 'processing', progress: 100}).set('b.glb', {state: 'downloading', progress: 100})
        update()
        const [a, b] = entries(p.filesElement.innerHTML).map(text)
        expect(a).not.toContain('%')
        expect(a).toContain('processing')
        expect(b).toContain('100%')
        expect(p._mainDiv.classList.contains('loadingScreenDone')).toBe(false)
        state.clear()
        update()
        expect(p._mainDiv.classList.contains('loadingScreenDone')).toBe(true)
    })
    test('a file that failed does not bring it back on each change of the scene, unless errors are to be shown', async() => {
        vi.useFakeTimers()
        try {
            const {p, state, update} = inScene({hideDelay: 100})
            state.set('a.glb', {state: 'downloading'}).set('missing.png', {state: 'error'})
            update()
            expect(p.visible).toBe(true)
            state.delete('a.glb')
            update()
            await vi.advanceTimersByTimeAsync(700)
            expect(p.visible).toBe(false)
            for (let i = 0; i < 3; i++) {
                p._sceneUpdate({hierarchyChanged: true}) // something is added to the scene
                expect(p.visible).toBe(false)
                update()
                expect(p.visible).toBe(false)
            }
            // the next file shows it
            state.set('b.glb', {state: 'downloading'})
            update()
            expect(p.visible).toBe(true)
            state.delete('b.glb')
            p.hideOnOnlyErrors = false
            await vi.advanceTimersByTimeAsync(700)
            update()
            expect(p.visible).toBe(true)
        } finally {
            vi.useRealTimers()
        }
    })
    test('over a scene that was seen it is see-through from its first moment, when it is not small', async() => {
        vi.useFakeTimers()
        try {
            const {p, state, update} = inScene({hideDelay: 100, minimizeOnSceneObjectLoad: false}), {children} = p._viewer.scene.modelRoot
            const [object] = children.splice(0)
            state.set('a.glb', {state: 'downloading'})
            update()
            expect(p._mainDiv.style['--b-opacity']).toBe('1') // the scene is still being made
            children.push(object)
            state.clear()
            update()
            await vi.advanceTimersByTimeAsync(700)
            state.set('b.glb', {state: 'processing'})
            update() // only one, as for work without a progress
            expect([p.visible, p._mainDiv.style['--b-opacity']]).toEqual([true, '0.5'])
        } finally {
            vi.useRealTimers()
        }
    })
    test('an app that hides it itself keeps the small box when all is loaded, and can show it', () => {
        const {p, state, update} = inScene({hideOnFilesLoad: false}), done = () => p._mainDiv.classList.contains('loadingScreenDone')
        state.set('a.glb', {state: 'downloading'})
        update()
        p.minimize()
        state.clear()
        update()
        expect([p.visible, done()]).toEqual([true, false])
        // and with the default, one that is shown by the app
        p.hideOnFilesLoad = true
        update()
        expect(done()).toBe(true)
        p._isHidden = true
        p.show()
        expect([p.visible, done()]).toEqual([true, false])
    })
    test('the loader starts again when it gets small or large: it can be another one there', () => {
        const {p, state, update} = inScene(), log: boolean[] = []
        p.addLoader({name: 'Mine', html: 'a', start: () => {
            log.push(p.isMinimized)
            return () => undefined
        }})
        state.set('a.glb', {state: 'downloading'})
        update()
        p.minimize()
        p.minimize()
        p.maximize()
        expect(log).toEqual([false, true, false])
    })
    test('a name is without the query of its url', () => {
        const {p, state, update} = inScene()
        state.set('https://example.com/a/car.glb?token=1/2#x', {state: 'downloading'})
        update()
        expect(text(p.filesElement.innerHTML)).toContain('car.glb downloading')
    })
    test('it says its progress to screen readers', () => {
        const {p, state, update} = inScene({loadingTextHeader: 'Loading the car'})
        state.set('a.glb', {state: 'downloading', progress: 41.7})
        update()
        expect(p._mainDiv.attributes).toMatchObject({'role': 'progressbar', 'aria-label': 'Loading the car', 'aria-valuenow': '41', 'aria-valuemin': '0', 'aria-valuemax': '100'})
    })
    test('each logo on a page has its own ids: one refers to a part of itself, which a hidden one would not show', () => {
        const id = () => {
            const {p, update} = inScene()
            update()
            const html = p.loadingElement.innerHTML as string, found = /<clipPath id="(\w+)">/.exec(html)![1]
            expect(html).toContain(`url(#${found})`)
            return found
        }
        expect(id()).not.toBe(id())
    })
    test('css: the small box stays in the viewer, and the spinner has the color of the text', () => {
        const css = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8')
        expect(rule(css('./LoadingScreenPlugin.css'), '#assetManagerLoadingScreen.minimizedLoadingScreen')).toMatch(/max-width: 9\d%/)
        expect(rule(css('./LoadingScreenPlugin.css'), '#assetManagerLoadingScreen.minimizedLoadingScreen')).toContain('box-sizing: border-box;')
        expect(rule(css('./loaders/spinner1.css'), '.loader')).toContain('solid currentColor')
    })
    test('a disabled loading screen stays hidden when show() is called (as the scene updates do)', () => {
        const p = new tp.LoadingScreenPlugin()
        p._viewer = {...viewer, assetManager: {...viewer.assetManager, processState: new Map()}, scene: {backgroundColor: null, modelRoot: {children: []}}}
        p.hide()
        p.enabled = false
        expect(p._mainDiv.style.display).toBe('none')
        p.show()
        expect(p._mainDiv.style.display).toBe('none')
        // enabled again, it shows
        p.enabled = true
        p.show()
        expect(p._mainDiv.style.display).toBe('flex')
    })
})

