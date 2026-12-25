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
