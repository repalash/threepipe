import {expect, test} from '@playwright/test'

// The load goes up while the scene turns, like under a hand on the slider. The plugin once took that for "a lower resolution does not help"
test('AdaptiveResolutionPlugin follows a load that goes up, and still pictures are full', async({page}) => {
    test.setTimeout(90000)
    await page.setViewportSize({width: 700, height: 420})
    await page.goto('/examples/adaptive-resolution/index.html')
    await page.waitForFunction(() => document.body.classList.contains('_testFinish'))
    const state = async() => page.evaluate(() => {
        const viewer = (window as any).threeViewers[0]
        return {motion: viewer.plugins.AdaptiveResolutionPlugin.scale as number, now: viewer.renderManager.renderScale as number}
    })
    const work = async() => page.evaluate(() => (window as any).adaptiveExample.work as number)
    const turn = async(on: boolean) => page.evaluate(v => { (window as any).adaptiveExample.turn = v }, on)

    const full = (await state()).now
    await turn(true)
    // a hand that drags the slider of the card to the right, over some seconds, until software graphics draw about 4 frames a second
    await page.getByRole('button', {name: 'Work per pixel'}).click()
    const slider = (await page.locator('.ucf-popover input[type=range]').boundingBox())!, y = slider.y + slider.height / 2
    await page.mouse.move(slider.x + 4, y)
    await page.mouse.down()
    for (let x = 0; x < slider.width && await work() < 66; x += slider.width / 45) {
        await page.mouse.move(slider.x + 4 + x, y)
        await page.waitForTimeout(80)
    }
    await page.mouse.up()
    expect(await work()).toBeGreaterThan(40)
    await expect.poll(async() => (await state()).motion, {timeout: 15000}).toBeLessThan(1)
    // and it stays there
    await page.waitForTimeout(6000)
    expect(await state()).toMatchObject({motion: expect.not.closeTo(1)})
    expect((await state()).now).toBeLessThan(full)
    await turn(false)
    await expect.poll(async() => (await state()).now, {timeout: 15000}).toBe(full)
})
