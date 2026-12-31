import {expect, test} from '@playwright/test'

// examples/grammar-sandbox in the browser: the camp stands, its folk go about by themselves, one is picked by name and told what to do in words, somebody is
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
    const does = async() => page.evaluate(i => { const s = (window as any).__sandbox.village.souls.get(i); return s.body.held ? 'held' : s.body.task?.act }, id)
    await expect(page.locator('.f-to')).toHaveText('Ash')
    await page.locator('.f-say input').fill('stop')
    await page.keyboard.press('Enter')
    await expect.poll(does).toBe('stop')
    // how somebody decides is shown (here by a judge that likes to dance, in place of the model)
    await page.evaluate(() => { (window as any).__sandbox.village.helps.judge = async(_: string, wishes: string[]) => wishes.map(w => w === 'dance' ? 9 : 0) })
    await page.getByRole('button', {name: 'Think again'}).click()
    await expect(page.locator('.f-options .chosen')).toContainText('dance')
    await expect(page.locator('.f-mind p')).toContainText('Ash is grumpy and lazy, but strong.')
    await page.evaluate(() => { const {village} = (window as any).__sandbox; village.helps.judge = undefined; void village.hear('stop', [...village.souls.values()].find((o: any) => o.name === 'Ash').id) })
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
