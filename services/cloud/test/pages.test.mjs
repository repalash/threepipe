// The pages' shared parts (src/page/): the bar that is there from the first paint, one set of colours, and what signs the bar out
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import vm from 'node:vm'

const dir = path.join(import.meta.dirname, '../src/page')
const read = f => fs.readFileSync(path.join(dir, f), 'utf8')
const PAGES = ['catalog', 'vote', 'drive', 'reports', 'files', 'findings', 'account']

test('every page has the bar, drawn by a script that is not deferred', () => {
    for (const p of PAGES) {
        const html = read(p + '.html')
        assert.match(html, new RegExp(`<cloud-nav id="side"[^>]* page="${p}"></cloud-nav>`), p)
        assert.match(html, /<script src="\/ui\.js"><\/script>/, p)
    }
})

test('the colours are in ui.css alone: no page has a background of its own', () => {
    for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.css') && x !== 'ui.css'))
        assert.doesNotMatch(read(f), /--(bg|canvas|accent|line|field|selected)\s*:/, f)
})

test('Safari knows only -webkit-user-select: each user-select has it', () => {
    for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.css'))) {
        const css = read(f), all = css.match(/user-select:/g)?.length ?? 0, prefixed = css.match(/-webkit-user-select:/g)?.length ?? 0
        assert.equal(all, prefixed * 2, f)
    }
})

/** ui.client.js in a page with a bar and nothing else; `answer(path)` is the API's: a status, a body, or an error it throws */
function load(answer, saved) {
    const store = new Map(Object.entries(saved)), bar = {innerHTML: '', querySelector: () => null, closest: () => null, getAttribute: () => 'drive'}
    const document = {documentElement: {setAttribute() {}, removeAttribute() {}}, addEventListener() {}, getElementById: id => id === 'side' ? bar : null}
    let Nav
    const context = vm.createContext({document, navigator: {userAgent: ''}, matchMedia: () => ({matches: false}), window: {addEventListener() {}}, HTMLElement: class {},
        customElements: {define: (_, c) => { Nav = c }},
        localStorage: {getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k)},
        fetch: async p => { const {status = 200, body} = answer(p); return {ok: status < 400, status, json: async() => body} }})
    vm.runInContext(read('ui.client.js') + '\nglobalThis.UI = UI', context)
    Nav.prototype.connectedCallback.call(bar)
    return {UI: context.UI, bar, store}
}
const ME = {username: 'ann', name: 'Ann', role: 'member', drive: {used: 1, quota: 2}}
const SAVED = {'tp-cloud-signed-in': '1', 'tp-cloud-bar': JSON.stringify({me: ME, projects: []})}

test('the bar shows the account it knew before the API answers', () => {
    const {bar} = load(() => assert.fail('no request yet'), SAVED)
    assert.match(bar.innerHTML, /@ann/)
    assert.match(bar.innerHTML, /href="\/reports"/)
})

test('a request cut off by leaving the page is not a sign-out; a 401 is', async() => {
    const cut = load(() => { throw new TypeError('Failed to fetch') }, SAVED)
    await cut.UI.side('drive', '')
    assert.match(cut.bar.innerHTML, /@ann/)
    assert.equal(cut.store.get('tp-cloud-signed-in'), '1')
    const ended = load(() => ({status: 401}), SAVED)
    await ended.UI.side('catalog', '', false, true)
    assert.match(ended.bar.innerHTML, /data-sign-in/)
    assert.equal(ended.store.has('tp-cloud-bar'), false)
})
