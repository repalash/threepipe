import {expect, test} from '@playwright/test'

// examples/grammar-sandbox in the browser: a flat land with four people; one is picked and told what to do in words, somebody is
// lifted with the mouse and put down elsewhere, and that is taken back; nothing logs an error. No model is loaded. (`npm run build-examples` first.)

test.describe.configure({timeout: 300_000})

test('grammar-sandbox: folk live there, do what they are told, and can be lifted', async({page}) => {
    const errors: string[] = []
    page.on('console', m => { if (m.type() === 'error') errors.push(`${m.text()} ${m.location().url}`) })
    page.on('pageerror', e => errors.push(e.message))
    await page.setViewportSize({width: 900, height: 560})
    await page.goto('/examples/grammar-sandbox/index.html?models=0')
    await page.waitForFunction(() => (window as any).__sandbox && !document.getElementById('loading'), null, {timeout: 200_000, polling: 500})
    await page.evaluate(() => { (window as any).__sandbox.viewer.renderManager.renderScale = 0.35 })
    // a flat land with four people, and nothing on it
    expect(await page.evaluate(() => { const {game, village} = (window as any).__sandbox, s = game.play.state; return [village.souls.size, game.things.all.length, s.houses.length, s.sources.length] })).toEqual([4, 0, 0, 0])
    const id = await page.evaluate(() => { const {village, pick} = (window as any).__sandbox, s = [...village.souls.values()].find((o: any) => o.name === 'Ash') as any; pick(s.id); return s.id as number })
    const does = async() => page.evaluate(i => { const s = (window as any).__sandbox.village.souls.get(i); return s.body.held ? 'held' : s.body.task?.job }, id)
    await expect(page.locator('.f-to')).toHaveText('Ash')
    // the lists are empty: nothing is understood, and it says why
    const say = async(text: string) => { await page.locator('.f-say input').fill(text); await page.keyboard.press('Enter') }
    await say('stop')
    await expect(page.locator('.f-inside li')).toContainText(['There are no jobs yet'])
    expect(await does()).toBe(undefined)
    // a job is written in the list, and counts at once
    await page.locator('.f-from', {hasText: 'Jobs'}).first().click()
    await page.getByRole('button', {name: 'Add a job'}).click()
    const box = (row: number) => page.locator('.f-job :is(input, textarea)').nth(row)
    await box(0).fill('stop')
    await box(1).fill('stop, wait')
    await box(3).fill('wait 60')
    await page.keyboard.press('Tab')
    await expect(page.locator('.f-data summary').first()).toContainText('changed')
    await say('stop')
    await expect.poll(does).toBe('stop')
    // what happens inside is shown, step by step, and what goes on now
    await page.getByRole('button', {name: 'Steps'}).click()
    await expect(page.locator('.f-inside li').first()).toContainText('Who is meant: Ash')
    await expect(page.locator('.f-inside li').last()).toContainText('Step 1 of stop: wait 60')
    await expect(page.locator('.f-now .on')).toHaveText('wait 60')
    // lifted, and put down elsewhere
    await page.evaluate(i => { const {village, controls} = (window as any).__sandbox, {x, z} = village.souls.get(i).body.at; controls.flyTo({x, z, dist: 26}, true) }, id)
    await page.waitForTimeout(2500)
    const at = async() => page.evaluate(i => {
        const {game, viewer, field} = (window as any).__sandbox, cam = viewer.scene.mainCamera, p = game.play.state.people.find((o: any) => o.id === i), v = cam.position.clone().set(p.x, field.land.height(p.x, p.z) + 0.9, p.z).project(cam)
        return {x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight, on: [p.x, p.z] as [number, number]}
    }, id)
    const from = await at()
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    for (let k = 1; k < 6; k++) { await page.mouse.move(from.x + k * 25, from.y - k * 8); await page.waitForTimeout(250) }
    expect(await does()).toBe('held')
    await page.mouse.up()
    await expect.poll(async() => { const {on} = await at(); return Math.hypot(on[0] - from.on[0], on[1] - from.on[1]) }).toBeGreaterThan(1.5)
    await expect(page.getByRole('button', {name: 'Take back'})).toBeEnabled()
    expect(errors).toEqual([])
})
