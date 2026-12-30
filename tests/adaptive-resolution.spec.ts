import {expect, test} from '@playwright/test'

// The load goes up while the scene turns, like under a hand on the slider. The plugin once took that for "a lower resolution does not help"
test('AdaptiveResolutionPlugin follows a load that goes up, and still pictures are full', async({page}) => {
    test.setTimeout(90000)
    await page.setViewportSize({width: 320, height: 240})
    await page.goto('/examples/adaptive-resolution/index.html')
    await page.waitForFunction(() => document.body.classList.contains('_testFinish'))
    const state = async() => page.evaluate(() => {
        const viewer = (window as any).threeViewers[0]
        return {motion: viewer.plugins.AdaptiveResolutionPlugin.scale as number, now: viewer.renderManager.renderScale as number}
    })
    const slide = async(value: number) => page.evaluate(v => {
        const work = document.getElementById('ar-work') as HTMLInputElement
        work.value = String(v)
        work.dispatchEvent(new Event('input'))
    }, value)
    const turn = async(on: boolean) => page.evaluate(v => { (document.getElementById('ar-turn') as HTMLInputElement).checked = v }, on)

    const full = (await state()).now
    await turn(true)
    // to a load that software graphics draw at about 4 frames a second, or until it was noticed on a fast GPU
    for (let i = 0; i <= 66 || i <= 100 && (await state()).motion === 1; i += 4) {
        await slide(i)
        await page.waitForTimeout(120)
    }
    await expect.poll(async() => (await state()).motion, {timeout: 15000}).toBeLessThan(1)
    // and it stays there
    await page.waitForTimeout(6000)
    expect(await state()).toMatchObject({motion: expect.not.closeTo(1)})
    expect((await state()).now).toBeLessThan(full)
    await turn(false)
    await expect.poll(async() => (await state()).now, {timeout: 15000}).toBe(full)
})
