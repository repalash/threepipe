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
    await page.locator('#gc-menu button', {hasText: 'Save'}).click()
    await expect(page.locator('#gc-menu')).toContainText('saves last until you close the page')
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
