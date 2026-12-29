import {expect, test} from '@playwright/test'

// Gablecrown (examples/grammar-rts) in the browser: a game starts, its town is built from the grammar modules, the
// interface answers, a computer player plays for you for a few minutes of game time, the game saves and loads, and
// nothing logs an error. Software GL is slow: the low settings, a small map. (`npm run build-examples` first: the
// static server serves the built example.)

test.describe.configure({timeout: 600_000})

test('grammar-rts: a game starts, plays, saves and loads without errors', async({page}) => {
    const errors: string[] = []
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
    page.on('pageerror', e => errors.push(e.message))
    await page.goto('/examples/grammar-rts/?start=1&seed=7&size=96&quality=low&ssao=0&shadows=0')
    await page.waitForFunction(() => (window as any).__game?.ready, null, {timeout: 480_000, polling: 1000})
    await expect(page).toHaveTitle(/Gablecrown/)
    const start = await page.evaluate(() => (window as any).__game.summary())
    expect(start.players).toHaveLength(2)
    expect(start.players[0].buildings).toBe(1)
    // the HUD shows the resources and the age
    await expect(page.locator('#gc-top')).toContainText('Hearth Age')
    // the town is grammar buildings in the scene's pools
    const pools = await page.evaluate(() => (window as any).__game.perf().pools)
    expect(pools.meshes).toBeGreaterThan(10)
    // a computer player plays for us for six minutes
    const after = await page.evaluate(() => { const g = (window as any).__game; g.autoplay('normal'); return g.simulate(6) })
    expect(after.time).toBeGreaterThanOrEqual(360)
    expect(after.players[0].pop).toBeGreaterThan(8)
    expect(after.players[0].buildings).toBeGreaterThan(3)
    // a save and its load: the game goes on from the moment saved (it runs while the town is raised again)
    await page.evaluate(() => (window as any).__game.pause(true))
    const saved = await page.evaluate(() => (window as any).__game.summary())
    expect(await page.evaluate(() => (window as any).__game.save('e2e'))).toBe(true)
    await page.evaluate(() => (window as any).__game.load('e2e'))
    await page.waitForFunction(() => (window as any).__game?.ready, null, {timeout: 300_000, polling: 1000})
    const loaded = await page.evaluate(() => (window as any).__game.summary())
    expect(loaded.time).toBeGreaterThanOrEqual(saved.time)
    expect(loaded.time - saved.time).toBeLessThan(180)
    expect(loaded.players[0].buildings).toBeGreaterThanOrEqual(saved.players[0].buildings - 1)
    expect(errors).toEqual([])
})

// The files host serves pages sandboxed (an opaque origin: CSP `sandbox allow-scripts`): touching localStorage throws
// there, so the game keeps its settings and saves in memory and says so. Served here the same way (with CORS, as the
// host sends it: an opaque origin loads modules cross-origin).
test('grammar-rts: under a sandbox CSP it starts, and saves in memory', async({page}) => {
    const errors: string[] = []
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
    page.on('pageerror', e => errors.push(e.message))
    await page.route(u => new URL(u).host === new URL(page.url() || 'http://127.0.0.1').host || /127\.0\.0\.1|localhost/.test(new URL(u).hostname), async route => {
        const res = await route.fetch()
        const headers = {...res.headers(), 'access-control-allow-origin': '*'}
        if (/\/examples\/grammar-rts\/(\?|index\.html|$)/.test(new URL(route.request().url()).pathname + new URL(route.request().url()).search.slice(0, 1))) headers['content-security-policy'] = 'sandbox allow-scripts'
        await route.fulfill({response: res, headers})
    })
    await page.goto('/examples/grammar-rts/?start=1&seed=7&size=96&quality=low&ssao=0&shadows=0')
    expect(await page.evaluate(() => { try { void window.localStorage; return 'readable' } catch { return 'sandboxed' } })).toBe('sandboxed')
    await page.waitForFunction(() => (window as any).__game?.ready, null, {timeout: 480_000, polling: 1000})
    await expect(page.locator('#gc-loading')).toBeHidden()
    expect(await page.evaluate(() => (window as any).__game.save('1'))).toBe(true)
    await page.evaluate(() => (window as any).__game.pause(true))
    await page.keyboard.press('Escape')
    await page.locator('#gc-menu [data-go="saveMenu"]').click()
    await expect(page.locator('#gc-menu')).toContainText('your games last until you close this page')
    expect(errors.filter(e => !/localStorage/.test(e))).toEqual([])
})

// A first visit: the title offers the tutorial first; the guide starts on, marks its targets, skips step by step and
// ends; once seen it is kept (the next new game starts without it). The full playthrough with real input:
// examples/grammar-rts/tools/tutorial.mjs.
test('grammar-rts: the tutorial starts on a first visit, skips and ends', async({page}) => {
    const errors: string[] = []
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
    page.on('pageerror', e => errors.push(e.message))
    await page.goto('/examples/grammar-rts/?demo=0&quality=low&ssao=0&shadows=0')
    const first = page.locator('#gc-menu .col button').first()
    await expect(first).toHaveText('New here? Play the tutorial')
    await first.click()
    await page.waitForFunction(() => (window as any).__game?.ready && (window as any).__game.guide, null, {timeout: 480_000, polling: 1000})
    await expect(page.locator('#gc-tutorial')).toContainText('Look round')
    // the ? card
    await page.keyboard.press('?')
    await expect(page.locator('#gc-controls')).toBeVisible()
    await page.keyboard.press('?')
    await expect(page.locator('#gc-controls')).toBeHidden()
    await expect(page.locator('#gc-controls-hint')).toBeVisible()
    // skip two steps: the third (a box round the Folk), with its arrow on a Folk
    await page.locator('#gc-tutorial .skip').click()
    await page.locator('#gc-tutorial .skip').click()
    await page.waitForFunction(() => (window as any).__game.guide?.step === 'box', null, {timeout: 30_000})
    await expect(page.locator('#gc-tutorial')).toContainText('Drag a box')
    await expect(page.locator('#gc-guide-arrow')).toBeVisible({timeout: 30_000})
    await page.locator('#gc-tutorial .end').click()
    await expect(page.locator('#gc-tutorial')).toHaveCount(0)
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('gablecrown.guide') ?? '{}').seen)).toBe(true)
    expect(errors).toEqual([])
})

// The placement tool draws (the grammar-draw strokes in the game): a field painted with the mouse takes its own tiles
// and outline and costs by its area; a wall drawn along a stroke becomes its pieces; the Folk go to build them.
test('grammar-rts: a field and a wall drawn with the mouse', async({page}) => {
    const errors: string[] = []
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
    page.on('pageerror', e => errors.push(e.message))
    await page.goto('/examples/grammar-rts/?start=1&seed=7&size=96&quality=low&ssao=0&shadows=0')
    await page.waitForFunction(() => (window as any).__game?.ready, null, {timeout: 480_000, polling: 1000})
    const ev = <T>(f: (a: any) => T, a?: any) => page.evaluate(f as any, a) as Promise<T>
    const frames = () => ev(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))
    await ev(() => Object.assign((window as any).__game.world.players[0].res, {food: 3000, wood: 3000, stone: 1000, ore: 1000}))
    const at = await ev(() => {
        const g = (window as any).__game, w = g.world, h = [...w.buildings.values()].find((b: any) => b.owner === 0 && b.type === 'hall') as any
        for (let r = 6; r < 16; r++) for (const [dx, dz] of [[r, -3], [-r - 7, -3], [-3, r], [-3, -r - 7]]) {
            const x = h.tx + dx, z = h.tz + dz, cells: number[] = []
            for (let j = 0; j < 7; j++) for (let i = 0; i < 7; i++) cells.push((z + j) * w.map.w + x + i)
            if (w.checkLot(0, 'farm', cells).ok) return [x, z]
        }
        return null
    })
    expect(at).not.toBeNull()
    const [x0, z0] = at!
    const screen = (x: number, z: number) => ev(([a, b]) => { const g = (window as any).__game; return g.screenOf(a, g.heightAt(a, b), b) as [number, number] }, [x, z])
    const select = async() => {
        const id = await ev(() => { const g = (window as any).__game; const v = [...g.world.units.values()].find((u: any) => u.owner === 0 && u.type === 'folk' && u.inside === undefined) as any; g.camera(v.x, v.z, 40); return v.id })
        await frames()
        const p = await ev(i => (window as any).__game.screenOf(i), id) as [number, number]
        await page.mouse.click(p[0], p[1])
        await page.waitForFunction(() => (window as any).__game.input.selection.size > 0, null, {timeout: 30_000})
    }
    // a field: B, F, back and forth over 7 × 7 tiles
    await select()
    await page.keyboard.press('b')
    await page.keyboard.press('f')
    await page.waitForFunction(() => (window as any).__game.input.placing?.type === 'farm', null, {timeout: 30_000})
    await ev(([x, z]) => (window as any).__game.camera((x + 3.5) * 2, (z + 3.5) * 2, 40), [x0, z0])
    await frames()
    const wood = await ev(() => (window as any).__game.world.players[0].res.wood)
    let p = await screen((x0 + 1) * 2, (z0 + 1) * 2)
    await page.mouse.move(p[0], p[1])
    await page.mouse.down()
    for (let k = 0; k < 6; k++) for (const x of k % 2 ? [(x0 + 6) * 2, (x0 + 1) * 2] : [(x0 + 1) * 2, (x0 + 6) * 2]) {
        p = await screen(x, (z0 + 1) * 2 + k * 2.2)
        await page.mouse.move(p[0], p[1], {steps: 8})
    }
    await page.mouse.up()
    await page.waitForFunction(() => [...(window as any).__game.world.buildings.values()].some((b: any) => b.owner === 0 && b.type === 'farm' && b.cells), null, {timeout: 60_000})
    const field = await ev(() => { const f = [...(window as any).__game.world.buildings.values()].find((b: any) => b.owner === 0 && b.type === 'farm' && b.cells) as any; return {cells: f.cells.length, outline: f.outline.length, paid: f.paid.wood} })
    expect(field.cells).toBeGreaterThan(16)
    expect(field.outline).toBeGreaterThanOrEqual(4)
    expect(await ev(() => (window as any).__game.world.players[0].res.wood)).toBe(wood - field.paid)
    // a wall along an L stroke: B, W
    await select()
    await page.keyboard.press('b')
    await page.keyboard.press('w')
    await page.waitForFunction(() => (window as any).__game.input.placing?.type === 'wall', null, {timeout: 30_000})
    // (a line where the whole L may go: 6 tiles one way, 5 the other)
    const [wx, wz] = await ev(() => {
        const w = (window as any).__game.world, h = [...w.buildings.values()].find((b: any) => b.owner === 0 && b.type === 'hall') as any
        for (let r = 4; r < 20; r++) for (const [dx, dz] of [[r, -8], [-r - 7, -8], [-8, r], [-8, -r - 6], [r, r], [-r - 7, -r - 6]]) {
            const x = h.tx + dx, z = h.tz + dz, path: [number, number][] = []
            for (let i = 0; i <= 6; i++) path.push([x + i, z])
            for (let j = 1; j <= 5; j++) path.push([x + 6, z + j])
            const c = w.checkWall(0, path)
            if (c.ok && c.tiles === path.length) return [x * 2 + 1, z * 2 + 1]
        }
        return [x0 * 2 - 6, z0 * 2 - 4]
    }) as [number, number]
    await ev(([x, z]) => (window as any).__game.camera(x + 6, z + 4, 40), [wx, wz])
    await frames()
    const walls = await ev(() => [...(window as any).__game.world.buildings.values()].filter((b: any) => b.owner === 0 && b.type === 'wall').length)
    p = await screen(wx, wz)
    await page.mouse.move(p[0], p[1])
    await page.mouse.down()
    for (const [x, z] of [[wx + 6, wz + 0.2], [wx + 12, wz - 0.2], [wx + 12.2, wz + 5], [wx + 12, wz + 10]]) { p = await screen(x, z); await page.mouse.move(p[0], p[1], {steps: 10}) }
    await page.mouse.up()
    await page.waitForFunction(n => [...(window as any).__game.world.buildings.values()].filter((b: any) => b.owner === 0 && b.type === 'wall').length > n + 4, walls, {timeout: 60_000})
    expect(errors).toEqual([])
})

// A save as a file (the pause menu's Download save, Load save from file): the file is the match, a wrong file is
// refused in words, and the match loaded from the file plays on exactly as the one saved (both run two minutes on).
test('grammar-rts: a save downloads as a file and loads back from it, playing on alike', async({page}) => {
    const errors: string[] = []
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
    page.on('pageerror', e => errors.push(e.message))
    await page.goto('/examples/grammar-rts/?start=1&seed=7&size=96&quality=low&ssao=0&shadows=0')
    await page.waitForFunction(() => (window as any).__game?.ready, null, {timeout: 480_000, polling: 1000})
    await page.evaluate(() => (window as any).__game.simulate(1))
    await page.locator('#gc-top .menu').click()
    await page.locator('#gc-menu [data-go="downloadSave"]').waitFor()
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#gc-menu [data-go="downloadSave"]').click()])
    expect(download.suggestedFilename()).toMatch(/^gablecrown-.*\.json$/)
    const file = test.info().outputPath('save.json')
    await download.saveAs(file)
    const {readFileSync, writeFileSync} = await import('node:fs')
    const saved = JSON.parse(readFileSync(file, 'utf8'))
    expect(saved.kind).toBe('gablecrown-save')
    const wrong = test.info().outputPath('wrong.json')
    writeFileSync(wrong, JSON.stringify({...saved, v: 99}))
    await page.locator('#gc-menu [data-go="loadMenu"]').click()
    let [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#gc-menu [data-go="loadFile"]').click()])
    await chooser.setFiles(wrong)
    await expect(page.locator('#gc-menu-status')).toContainText('newer version of Gablecrown')
    // (the match loaded from the file, not the one before it: that one stands at the saved tick too until the file is
    // read, and the check once read it, or a match half started, as "the loaded one")
    await page.evaluate(() => { (window as any).__before = (window as any).__game.world })
    ;[chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#gc-menu [data-go="loadFile"]').click()])
    await chooser.setFiles(file)
    await page.waitForFunction(t => { const g = (window as any).__game; return g?.ready && g.world !== (window as any).__before && g.world.tick >= t && document.getElementById('gc-menu')!.style.display === 'none' }, saved.tick, {timeout: 480_000, polling: 500})
    await page.evaluate(() => (window as any).__game.pause(true))
    const strip = (d: any) => { const o = JSON.parse(JSON.stringify(d)); delete o.savedAt; delete o.kind; return o }
    const cur = await page.evaluate(() => (window as any).__game.saveData())
    expect(strip(await page.evaluate(([d, m]) => (window as any).__game.runSave(d, m), [saved, (cur.tick - saved.tick) / 600]))).toEqual(strip(cur))
    expect(strip(await page.evaluate(() => (window as any).__game.runOn(2)))).toEqual(strip(await page.evaluate(d => (window as any).__game.runSave(d, 2), cur)))
    expect(errors).toEqual([])
})
