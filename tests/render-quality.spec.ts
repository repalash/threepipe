import {expect, Page, test} from '@playwright/test'

// RenderQualityPlugin beside the plugins and settings of an app, in a real viewer: what the app added or set stays as it is, at
// every level, and the plugin turned off or removed leaves nothing behind. In the page of its example, whose script is blanked.

const SETUP = `
const T = await import('threepipe'), W = await import('@threepipe/webgi-plugins'), errors = []
const canvas = document.getElementById('mcanvas') ?? document.querySelector('canvas')
canvas.style.width = '120px'; canvas.style.height = '80px'
const make = plugins => { const v = new T.ThreeViewer({canvas, msaa: true, plugins}); v.console.error = (...a) => { errors.push(String(a[0]?.message ?? a[0])) }
    const box = new T.Mesh2(new T.BoxGeometry(2, 2, 2), new T.PhysicalMaterial()), floor = new T.Mesh2(new T.PlaneGeometry(20, 20), new T.PhysicalMaterial()); floor.rotation.x = -Math.PI / 2; floor.position.y = -1
    v.scene.addObject(box); v.scene.addObject(floor); return v }
const sun = (v, o = {}) => { const s = Object.assign(new T.DirectionalLight2(0xffffff, 3), {castShadow: true}, o); s.position.set(3, 6, 2); s.lookAt(0, 0, 0); v.scene.addObject(s, {addToRoot: true}); return s }
const frames = async(v, n = 3) => { let drawn = 0; for (let i = 0; i < n; i++) { v.setDirty(); await Promise.race([v.doOnce('postRender').then(() => drawn++), new Promise(r => setTimeout(r, 2000))]) } return drawn }
const Q = W.RenderQualityPlugin
`
async function run(page: Page, code: string) {
    await page.route(/examples\/render-quality-plugin\/script\.js/, r => r.fulfill({body: '', contentType: 'application/javascript'}))
    await page.goto('examples/render-quality-plugin/')
    return page.evaluate(c => (0, eval)(`(async() => { ${c} })()`), SETUP + code)
}

test('a plugin of the app stays the app\'s, given with it, listed after it or added later', async({page}) => {
    expect(await run(page, `
        const v = make([Q, T.SSAOPlugin]); await frames(v)
        const ssao = v.getPlugin(T.SSAOPlugin), taa = new W.TemporalAAPlugin(); v.addPluginSync(taa); await frames(v)
        const q = v.getPlugin(Q); for (const l of ['medium', 'low', 'high', 'low']) { q.quality = l; await frames(v) }
        return {ssao: !!ssao && v.getPlugin(T.SSAOPlugin) === ssao, taa: v.getPlugin(W.TemporalAAPlugin) === taa, drawn: await frames(v), errors}
    // (the viewer says so itself when a plugin takes the place of another)
    `)).toEqual({ssao: true, taa: true, drawn: 3, errors: [expect.stringContaining('Plugin of type TAA already exists')]})
})

test('what a plugin of the app needs, itself or through another one, stays at every level', async({page}) => {
    expect(await run(page, `
        const v = make([new Q('medium')]); await frames(v); v.addPluginSync(new W.SSReflectionPlugin(false)); await frames(v)
        v.getPlugin(Q).quality = 'low'; await frames(v)
        return {progressive: !!v.getPlugin(T.ProgressivePlugin), ssaa: !!v.getPlugin(T.SSAAPlugin), errors}
    `)).toEqual({progressive: true, ssaa: true, errors: []})
})

test('a render scale or size set by something else is kept', async({page}) => {
    expect(await run(page, `
        const v = make([new Q('medium')]); await frames(v); v.renderManager.renderScale = 3; const scale = v.renderManager.renderScale
        v.renderManager.renderScale = 1; v.setRenderSize({width: 500, height: 300}); await frames(v)
        return {scale, size: [v.canvas.width, v.canvas.height]}
    `)).toEqual({scale: 3, size: [500, 300]})
})

test('off, disabled or removed, all is as before: plugins, scale, the sun and its own shadow settings', async({page}) => {
    expect(await run(page, `
        const v = make([]), own = {cascades: 4, shadowMapSize: 512}, s = sun(v, {userData: {CascadedShadowsPlugin: {...own}}}); await frames(v)
        const state = () => JSON.stringify([Object.keys(v.plugins).filter(k => k !== Q.PluginType).sort(), v.renderManager.renderScale, v.renderManager.stableNoise, s.visible, s.castShadow, s.userData.CascadedShadowsPlugin])
        const before = state(), q = v.addPluginSync(new Q('ultra')), out = []; await frames(v); out.push(state() !== before)
        q.enabled = false; await frames(v); out.push(state() === before); q.enabled = true; await frames(v); out.push(state() !== before)
        q.disable('test'); await frames(v); out.push(state() === before); q.enable('test'); await frames(v); out.push(state() !== before)
        v.removePluginSync(q); await frames(v); out.push(state() === before)
        return {out, errors}
    `)).toEqual({out: [true, true, true, true, true, true], errors: []})
})

test('a sun that the app has hidden stays dark, and gets its shadows when it shines', async({page}) => {
    expect(await run(page, `
        const v = make([new Q('medium')]), s = sun(v, {visible: false}); await frames(v); const c = v.getPlugin(T.CascadedShadowsPlugin), dark = !c.light && !s.visible
        s.visible = true; await frames(v); return {dark, shines: c.light === s}
    `)).toEqual({dark: true, shines: true})
})
