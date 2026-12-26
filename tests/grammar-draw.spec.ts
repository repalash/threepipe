import {expect, test} from '@playwright/test'

// examples/grammar-draw in the browser: a stroke drawn with the mouse becomes an island with an outline and a house
// built on it; a wall drawn along a stroke becomes its modules; raise, undo and redo change what is built; the design
// exports as a GLB; nothing logs an error. (`npm run build-examples` first: the static server serves the built example.)

test.describe.configure({timeout: 600_000})

test('grammar-draw: strokes become islands and spines, built by their grammars, and export as a GLB', async({page}) => {
    const errors: string[] = []
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
    page.on('pageerror', e => errors.push(e.message))
    await page.goto('/examples/grammar-draw/index.html')
    await expect(page).toHaveTitle('Grammar Draw')
    await page.waitForFunction(() => (window as any).__draw, null, {timeout: 300_000})
    // a house island drawn with the mouse: back and forth over a patch of ground in the middle of the view
    const box = (await page.locator('#mcanvas').boundingBox())!
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2
    await page.getByRole('button', {name: /House/}).click()
    await page.mouse.move(cx - 120, cy - 40)
    await page.mouse.down()
    for (let k = 0; k < 6; k++) {
        await page.mouse.move(cx + 120, cy - 40 + k * 16, {steps: 6})
        await page.mouse.move(cx - 120, cy - 32 + k * 16, {steps: 6})
    }
    await page.mouse.up()
    let s = await page.evaluate(() => (window as any).__draw.settled())
    expect(s.islands).toBe(1)
    expect(s.pieces).toBeGreaterThanOrEqual(1)
    const island = await page.evaluate(() => (window as any).__draw.islands[0])
    // the outline: snapped corners on the 8 directions
    for (let i = 0; i < island.corners.length; i++) {
        const a = island.corners[i], b = island.corners[(i + 1) % island.corners.length]
        const ang = Math.atan2(b[1] - a[1], b[0] - a[0])
        expect(Math.abs(Math.round(ang / (Math.PI / 4)) * (Math.PI / 4) - ang)).toBeLessThan(1e-6)
    }
    // a wall along a stroke: its modules
    await page.evaluate(() => (window as any).__draw.stroke([[-18, 16], [-4, 16], [-4, 22]], {family: 'wall', tool: 'draw', brush: 1}))
    s = await page.evaluate(() => (window as any).__draw.settled())
    expect(s.spines).toBe(1)
    expect(s.pieces).toBeGreaterThan(6)
    const before = s.pieces
    // undo takes the wall away, redo brings it back
    await page.getByRole('button', {name: /Undo/}).click()
    s = await page.evaluate(() => (window as any).__draw.settled())
    expect(s.spines).toBe(0)
    await page.getByRole('button', {name: /Redo/}).click()
    s = await page.evaluate(() => (window as any).__draw.settled())
    expect(s.pieces).toBe(before)
    // raise over the island: it is built again in two parts, and while it builds the loading screen does not cover the
    // scene: after the page's own load it is off, so not even its minimized indicator shows
    const overlay = page.evaluate(() => new Promise<number>(resolve => {
        let covered = 0
        const t = setInterval(() => {
            const el = document.getElementById('assetManagerLoadingScreen')
            if (el && el.style.display !== 'none' && el.style.opacity !== '0') covered++ // not even its minimized indicator
        }, 30)
        setTimeout(() => { clearInterval(t); resolve(covered) }, 6000)
    }))
    // (over the island's left third)
    const b = island.bounds, zm = (b.z0 + b.z1) / 2
    await page.evaluate(([x, z]) => (window as any).__draw.stroke([[x + 1.5, z - 1], [x + 3, z + 1]], {tool: 'raise', brush: 2}), [b.x0, zm])
    s = await page.evaluate(() => (window as any).__draw.settled())
    expect(s.pieces).toBeGreaterThan(before)
    expect(await overlay).toBe(0)
    expect(await page.evaluate(() => (window as any).__draw.exportGlb())).toBeGreaterThan(10_000)
    expect(errors).toEqual([])
})
